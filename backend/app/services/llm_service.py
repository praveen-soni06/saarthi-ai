
import logging

from langchain_core.messages import HumanMessage
from langchain_ollama import ChatOllama

logger = logging.getLogger(__name__)

MODEL_NAME = "deepseek-r1:1.5b"
DEFAULT_TEMPERATURE = 0.6
llm = ChatOllama(model=MODEL_NAME, temperature=DEFAULT_TEMPERATURE)


def generate_response(prompt: str, temperature: float = DEFAULT_TEMPERATURE) -> str:
    try:
        model = (
            llm
            if temperature == DEFAULT_TEMPERATURE
            else ChatOllama(model=MODEL_NAME, temperature=temperature)
        )
        response = model.invoke([HumanMessage(content=prompt)])
    except Exception as exc:
        logger.exception("Failed to generate a response with Ollama")
        raise RuntimeError("The language model is currently unavailable.") from exc

    if not isinstance(response.content, str):
        logger.error("Ollama returned a non-text response")
        raise RuntimeError("The language model returned an invalid response.")

    return response.content