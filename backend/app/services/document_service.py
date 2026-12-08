import logging
import shutil
import tempfile
from pathlib import Path

from fastapi import UploadFile
from langchain_community.document_loaders import PyPDFLoader
from langchain_community.vectorstores import Chroma
from langchain_ollama import OllamaEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.config import settings

logger = logging.getLogger(__name__)

embeddings = OllamaEmbeddings(model="nomic-embed-text:latest")


def process_pdf(file: UploadFile, thread_id: str) -> None:
    """Extract and index a PDF in the Chroma collection for its chat thread."""
    filename = file.filename or ""
    if Path(filename).suffix.lower() != ".pdf":
        raise ValueError("Only PDF files can be uploaded.")

    with tempfile.TemporaryDirectory() as temporary_directory:
        temporary_path = Path(temporary_directory) / "upload.pdf"
        try:
            with temporary_path.open("wb") as temporary_file:
                file.file.seek(0)
                shutil.copyfileobj(file.file, temporary_file)

            documents = PyPDFLoader(str(temporary_path)).load()
            chunks = RecursiveCharacterTextSplitter(
                chunk_size=1000,
                chunk_overlap=200,
            ).split_documents(documents)
            if not chunks:
                raise ValueError("The PDF does not contain any readable text.")

            for chunk in chunks:
                chunk.metadata["filename"] = Path(filename).name

            Chroma.from_documents(
                documents=chunks,
                embedding=embeddings,
                collection_name=thread_id,
                persist_directory=settings.CHROMA_DB_PATH,
            )
        except ValueError:
            raise
        except Exception:
            logger.exception("Failed to process PDF for thread %s", thread_id)
            raise


def get_context_from_pdf(thread_id: str, query: str) -> str:
    """Return the three most relevant chunks from the thread's PDF collection."""
    vector_store = Chroma(
        collection_name=thread_id,
        embedding_function=embeddings,
        persist_directory=settings.CHROMA_DB_PATH,
    )
    documents = vector_store.similarity_search(query, k=3)
    return "\n\n".join(document.page_content for document in documents)
