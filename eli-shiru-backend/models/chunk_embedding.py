# eli-shiru-backend/models/chunk_embedding.py
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Column, LargeBinary
from sqlmodel import SQLModel, Field


class ChunkEmbedding(SQLModel, table=True):
    """
    The embedding vector for one Chunk.

    CORE CONCEPT: an embedding is a fixed-length list of numbers that
    represents the *meaning* of the chunk's text. Similar meanings give
    vectors that point in similar directions, which is what lets P0-08
    find relevant chunks without keyword matching.

    Design notes:
    - Stored in its own table (not as a column on Chunk) so the existing
      database picks it up automatically via create_all, with no migration.
    - `model` and `dimensions` are saved with every vector. Vectors from
      different embedding models are NOT comparable, so retrieval must be
      able to detect and skip/refresh mismatched rows.
    - `document_id` is denormalized on purpose: re-indexing and delete can
      remove all of a document's vectors with one simple query.
    - `vector` is float32 bytes (4 bytes per number), see
      services/embedding.py for the pack/unpack helpers.
    """

    id: Optional[int] = Field(default=None, primary_key=True)
    chunk_id: int = Field(foreign_key="chunk.id", index=True, unique=True)
    document_id: int = Field(foreign_key="document.id", index=True)

    model: str
    dimensions: int
    vector: bytes = Field(sa_column=Column(LargeBinary, nullable=False))

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
