import logging

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.auth import get_current_user
from app.models.chat import ChatRequest, ChatResponse, MessageItem, ThreadSummary
from app.models.db_models import ChatMessage, ChatThread, User
from app.services.document_service import get_context_from_pdf, process_pdf
from app.services.llm_service import generate_response
from app.services.query_router import classify_query
from app.services.rag_service import search_college_documents

router = APIRouter()
threads_router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/upload")
def upload_document(
    file: UploadFile = File(...),
    thread_id: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if thread_id:
        thread = db.scalar(
            select(ChatThread).where(
                ChatThread.id == thread_id,
                ChatThread.user_id == current_user.id,
            )
        )
        if thread is None:
            raise HTTPException(status_code=404, detail="Chat thread not found.")
    else:
        thread = ChatThread(user_id=current_user.id)
        db.add(thread)
        try:
            db.flush()
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=500,
                detail="Could not create the chat thread.",
            ) from exc

    try:
        process_pdf(file, thread.id)
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        db.rollback()
        logger.exception("PDF upload failed for thread %s", thread.id)
        raise HTTPException(
            status_code=500,
            detail="Could not process the PDF.",
        ) from exc
    finally:
        file.file.close()

    return {
        "message": "PDF uploaded and processed successfully.",
        "thread_id": thread.id,
        "document_id": thread.id,
    }


@router.post("/", response_model=ChatResponse)
def chat_endpoint(
    request: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatResponse:
    if request.document_id and (
        not request.thread_id or request.document_id != request.thread_id
    ):
        raise HTTPException(
            status_code=400,
            detail="The document does not belong to this chat thread.",
        )

    if request.thread_id:
        thread = db.scalar(
            select(ChatThread).where(
                ChatThread.id == request.thread_id,
                ChatThread.user_id == current_user.id,
            )
        )
        if thread is None:
            raise HTTPException(status_code=404, detail="Chat thread not found.")
    else:
        thread = ChatThread(user_id=current_user.id)
        db.add(thread)

    try:
        db.flush()
        if thread.title == "New Chat":
            thread.title = request.question.strip()[:80] or "New Chat"
        db.add(
            ChatMessage(
                thread_id=thread.id,
                role="user",
                content=request.question,
            )
        )
        db.commit()
        db.refresh(thread)
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the chat message.",
        ) from exc

    context = ""
    sources: list[str] = []
    temperature = 0.6

    if request.document_id:
        try:
            context = get_context_from_pdf(thread.id, request.question)
        except Exception as exc:
            logger.exception("Could not retrieve PDF context for thread %s", thread.id)
            raise HTTPException(
                status_code=503,
                detail="Could not retrieve the uploaded document.",
            ) from exc
        query_type = "DOCUMENT"
        temperature = 0.1
        if not context.strip():
            answer = "I couldn't find this in the document."
        else:
            prompt = (
                "You are a helpful assistant. Answer the user's question ONLY using "
                "the following context. If the answer is not in the context, say "
                "'I don't know based on the document.' Do not use outside knowledge. "
                f"Context: {context} Question: {request.question}"
            )
    else:
        query_type = classify_query(request.question)

    if not request.document_id and query_type == "COLLEGE":
        rag_result = search_college_documents(request.question)
        if rag_result["found"]:
            context = rag_result["context"]
            sources = rag_result["sources"]

    if not request.document_id:
        prompt = (
            f"Context:\n{context}\n\n"
            f"User Question: {request.question}\n\n"
            "Answer:"
        )

        try:
            answer = generate_response(prompt, temperature=temperature)
        except RuntimeError as exc:
            raise HTTPException(
                status_code=503,
                detail="The AI service is currently unavailable.",
                headers={"X-Thread-Id": thread.id},
            ) from exc
    elif context.strip():
        try:
            answer = generate_response(prompt, temperature=temperature)
        except RuntimeError as exc:
            raise HTTPException(
                status_code=503,
                detail="The AI service is currently unavailable.",
                headers={"X-Thread-Id": thread.id},
            ) from exc

    db.add(
        ChatMessage(
            thread_id=thread.id,
            role="ai",
            content=answer,
        )
    )
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the assistant response.",
        ) from exc

    return ChatResponse(
        answer=answer,
        source=query_type.lower(),
        sources=sources,
        thread_id=thread.id,
    )


@threads_router.get("/threads", response_model=list[ThreadSummary])
def list_threads(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChatThread]:
    return list(
        db.scalars(
            select(ChatThread)
            .where(ChatThread.user_id == current_user.id)
            .order_by(ChatThread.created_at.desc())
        )
    )


@threads_router.get(
    "/threads/{thread_id}/messages",
    response_model=list[MessageItem],
)
def list_thread_messages(
    thread_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChatMessage]:
    thread_exists = db.scalar(
        select(ChatThread.id).where(
            ChatThread.id == thread_id,
            ChatThread.user_id == current_user.id,
        )
    )
    if thread_exists is None:
        raise HTTPException(status_code=404, detail="Chat thread not found.")

    return list(
        db.scalars(
            select(ChatMessage)
            .where(ChatMessage.thread_id == thread_id)
            .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
        )
    )