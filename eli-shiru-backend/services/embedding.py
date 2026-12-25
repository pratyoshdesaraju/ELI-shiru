# eli-shiru-backend/services/embedding.py
"""
Local embedding generation via Ollama (P0-07).

CORE CONCEPT (understand this one): an embedding model turns text into a
vector (list of floats). Texts with similar meaning land close together.
Retrieval (P0-08) will embed the learner's question the same way and rank
chunks by how close their vectors are.

BOILERPLATE: the HTTP call, batching, and byte packing.

Notes:
- nomic-embed-text expects a task prefix: "search_document: " for stored
  text and "search_query: " for questions. Skipping it measurably hurts
  retrieval quality. Other models get no prefix.
- Vectors are stored as little-endian float32 bytes using only the standard
  library, so no numpy dependency is needed yet.
"""

import array
import sys
from typing import List

import httpx

from config import (
    OLLAMA_BASE_URL,
    EMBEDDING_MODEL,
    EMBEDDING_BATCH_SIZE,
    EMBEDDING_TIMEOUT_SECONDS,
)


class EmbeddingError(Exception):
    """Raised when embeddings cannot be generated reliably."""


def _uses_nomic_prefixes() -> bool:
    return "nomic" in EMBEDDING_MODEL.lower()


def _with_prefix(text: str, kind: str) -> str:
    if _uses_nomic_prefixes():
        return f"search_{kind}: {text}"
    return text


def _embed_batch(texts: List[str]) -> List[List[float]]:
    try:
        response = httpx.post(
            f"{OLLAMA_BASE_URL}/api/embed",
            json={"model": EMBEDDING_MODEL, "input": texts},
            timeout=EMBEDDING_TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as e:
        raise EmbeddingError(
            f"Could not reach Ollama at {OLLAMA_BASE_URL}: {e}"
        ) from e

    if response.status_code == 404:
        raise EmbeddingError(
            f"Embedding model '{EMBEDDING_MODEL}' not found. "
            f"Run: ollama pull {EMBEDDING_MODEL}"
        )
    if response.status_code != 200:
        raise EmbeddingError(
            f"Ollama embedding request failed ({response.status_code}): "
            f"{response.text[:200]}"
        )

    embeddings = response.json().get("embeddings")
    if not embeddings or len(embeddings) != len(texts):
        raise EmbeddingError(
            "Ollama returned a different number of embeddings than inputs."
        )
    return embeddings


def _embed_many(texts: List[str], kind: str) -> List[List[float]]:
    prepared = [_with_prefix(t, kind) for t in texts]
    vectors: List[List[float]] = []
    for start in range(0, len(prepared), EMBEDDING_BATCH_SIZE):
        vectors.extend(_embed_batch(prepared[start:start + EMBEDDING_BATCH_SIZE]))

    if vectors:
        dims = len(vectors[0])
        if dims == 0 or any(len(v) != dims for v in vectors):
            raise EmbeddingError("Embedding vectors have inconsistent lengths.")
    return vectors


def embed_documents(texts: List[str]) -> List[List[float]]:
    """Embed chunk texts for storage. Returns one vector per input, in order."""
    if not texts:
        return []
    return _embed_many(texts, "document")


def embed_query(text: str) -> List[float]:
    """Embed a learner's question (used by retrieval in P0-08)."""
    return _embed_many([text], "query")[0]


def vector_to_bytes(vector: List[float]) -> bytes:
    packed = array.array("f", vector)
    if sys.byteorder == "big":
        packed.byteswap()
    return packed.tobytes()


def bytes_to_vector(data: bytes) -> List[float]:
    packed = array.array("f")
    packed.frombytes(data)
    if sys.byteorder == "big":
        packed.byteswap()
    return packed.tolist()
