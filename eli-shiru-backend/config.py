# eli-shiru-backend/config.py
import os
from pathlib import Path

# Anchor every path to this file's location so behavior never
# depends on which directory you happened to run uvicorn from.
BACKEND_ROOT = Path(__file__).resolve().parent

UPLOAD_ROOT = BACKEND_ROOT / "uploads"
UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)

# --- Provider selection -------------------------------------------------
# "ollama"        -> local-first default, fully offline
# "openai_compat" -> any hosted OpenAI-compatible API (Groq, Gemini,
#                    Cloudflare Workers AI, OpenRouter, ...) for the
#                    free hosted demo
LLM_PROVIDER = os.getenv("ELI_LLM_PROVIDER", "ollama")
EMBEDDING_PROVIDER = os.getenv("ELI_EMBEDDING_PROVIDER", "ollama")

# --- Ollama (local) -----------------------------------------------------
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
OLLAMA_CHAT_MODEL = os.getenv("OLLAMA_CHAT_MODEL", "llama3")

# --- Hosted chat model (OpenAI-compatible) ------------------------------
# Example (Groq): ELI_LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_BASE_URL = os.getenv("ELI_LLM_BASE_URL", "").rstrip("/")
LLM_API_KEY = os.getenv("ELI_LLM_API_KEY", "")
LLM_MODEL = os.getenv("ELI_LLM_MODEL", "")
LLM_TIMEOUT_SECONDS = float(os.getenv("ELI_LLM_TIMEOUT_SECONDS", "120"))

# --- Embeddings ---------------------------------------------------------
# Hosted embeddings use their own base URL/key because the chat provider
# (e.g. Groq) may not offer an embeddings endpoint.
EMBEDDING_API_BASE_URL = os.getenv("ELI_EMBEDDING_BASE_URL", "").rstrip("/")
EMBEDDING_API_KEY = os.getenv("ELI_EMBEDDING_API_KEY", "")
EMBEDDING_MODEL = os.getenv("ELI_EMBEDDING_MODEL", "nomic-embed-text")
EMBEDDING_BATCH_SIZE = int(os.getenv("ELI_EMBEDDING_BATCH_SIZE", "16"))
EMBEDDING_TIMEOUT_SECONDS = float(os.getenv("ELI_EMBEDDING_TIMEOUT_SECONDS", "120"))

# --- Web --------------------------------------------------------------
# Comma-separated list of allowed frontend origins.
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ELI_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]
