# eli-shiru-backend/config.py
import os
from pathlib import Path

# Anchor every path to this file's location so behavior never
# depends on which directory you happened to run uvicorn from.
BACKEND_ROOT = Path(__file__).resolve().parent

UPLOAD_ROOT = BACKEND_ROOT / "uploads"
UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)

# --- P0-07: local embedding settings (all overridable via environment) ---
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
EMBEDDING_MODEL = os.getenv("ELI_EMBEDDING_MODEL", "nomic-embed-text")
EMBEDDING_BATCH_SIZE = int(os.getenv("ELI_EMBEDDING_BATCH_SIZE", "16"))
EMBEDDING_TIMEOUT_SECONDS = float(os.getenv("ELI_EMBEDDING_TIMEOUT_SECONDS", "120"))
