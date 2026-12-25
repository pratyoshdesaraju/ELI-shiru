# eli-shiru-backend/services/indexing.py
"""
Background indexing orchestration (P0-04), driving real extraction
(P0-05), paragraph-based chunking (P0-06), and local embeddings (P0-07).

This module owns the *pipeline trigger and status tracking* for turning an
uploaded Document into an indexed one.

Design notes (why it's built this way):
- Runs via FastAPI's BackgroundTasks, so it executes after the HTTP response
  is already sent to the client. Because of that, it CANNOT reuse the
  request-scoped session from Depends(get_session) -- that session's lifetime
  is tied to the request, not to this task. So this module opens its own
  Session directly from the shared engine.
- Status is committed in two separate steps (UPLOADED -> INDEXING, then
  INDEXING -> INDEXED/FAILED) so the INDEXING state is actually observable
  by the frontend while work is happening, not just a value that flashes by.
- Single-user, local-first app -> BackgroundTasks is the pragmatic choice
  over a persistent job queue. The tradeoff we're accepting: if the app
  process dies mid-index, the Document row stays stuck on INDEXING with no
  automatic recovery. Document.status/error_message are the durable record
  P1-01 (re-index and retry) will read from later.
- P0-05 note: extraction failures (PDFExtractionError) flow through the same
  FAILED path with a real error message instead of a special case.
- P0-06 note: chunking is a pure in-memory transformation
  (services/chunking.py) that does not touch the database.
- P0-07 note: embeddings are generated BEFORE any database changes. If
  Ollama is down or the model is missing, EmbeddingError propagates, nothing
  is written, the document is marked FAILED, and any previously indexed
  chunks and vectors stay intact. On success, old chunks and their vectors
  are replaced together in a single commit, so re-indexing never leaves
  orphaned vectors or chunks without vectors.
"""

from sqlmodel import Session, select

from database import engine
from models import Document, DocumentStatus, Chunk, ChunkEmbedding
from config import EMBEDDING_MODEL
from services.storage import get_file_path
from services.extraction import extract_pages, PDFExtractionError
from services.chunking import chunk_pages
from services.embedding import embed_documents, vector_to_bytes


def index_document(document_id: int) -> None:
    """
    Entry point handed to BackgroundTasks. Owns its own DB session because
    it runs after the request/response cycle that created the original
    session has already ended.
    """
    with Session(engine) as session:
        document = session.get(Document, document_id)
        if document is None:
            return

        document.status = DocumentStatus.INDEXING
        document.error_message = None
        session.add(document)
        session.commit()

        try:
            _run_pipeline(document, session)
        except Exception as e:
            session.rollback()
            document.status = DocumentStatus.FAILED
            document.error_message = f"Indexing failed: {e}"
            session.add(document)
            session.commit()
            return

        document.status = DocumentStatus.INDEXED
        session.add(document)
        session.commit()


def _run_pipeline(document: Document, session: Session) -> None:
    """
    P0-05: extract page-aware text from the stored PDF.
    P0-06: split extracted pages into paragraph-based chunks.
    P0-07: embed every chunk locally, then replace this document's old
    chunks and vectors with the new ones in a single commit.
    """
    file_path = get_file_path(
        collection_id=document.collection_id,
        document_id=document.id,
        filename=document.filename,
    )

    pages = extract_pages(file_path)
    chunk_records = chunk_pages(pages)

    # Embed first: if this fails, the database has not been touched yet.
    vectors = embed_documents([record["text"] for record in chunk_records])
    if len(vectors) != len(chunk_records):
        raise RuntimeError("Embedding count does not match chunk count.")

    # Re-indexing safety: remove old vectors and chunks together.
    old_embeddings = session.exec(
        select(ChunkEmbedding).where(ChunkEmbedding.document_id == document.id)
    ).all()
    for old_embedding in old_embeddings:
        session.delete(old_embedding)

    old_chunks = session.exec(
        select(Chunk).where(Chunk.document_id == document.id)
    ).all()
    for old_chunk in old_chunks:
        session.delete(old_chunk)
    session.flush()

    new_chunks = []
    for record in chunk_records:
        chunk = Chunk(
            document_id=document.id,
            text=record["text"],
            page_start=record["page_start"],
            page_end=record["page_end"],
            chunk_index=record["chunk_index"],
        )
        session.add(chunk)
        new_chunks.append(chunk)
    session.flush()  # assigns chunk.id values

    for chunk, vector in zip(new_chunks, vectors):
        session.add(
            ChunkEmbedding(
                chunk_id=chunk.id,
                document_id=document.id,
                model=EMBEDDING_MODEL,
                dimensions=len(vector),
                vector=vector_to_bytes(vector),
            )
        )

    session.commit()
