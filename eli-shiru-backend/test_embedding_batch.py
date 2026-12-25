# eli-shiru-backend/test_embedding_batch.py
"""
Manual check for P0-07. Run from eli-shiru-backend with Ollama running:

    ollama pull nomic-embed-text
    python test_embedding_batch.py

Part 1 sanity-checks the embedding model: a related sentence pair should
score higher similarity than an unrelated pair.
Part 2 reports how many chunks in your local database have vectors.
"""

import math

from sqlmodel import Session, select

from config import EMBEDDING_MODEL
from database import engine, init_db
from models import Chunk, ChunkEmbedding
from services.embedding import embed_documents, embed_query, bytes_to_vector


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb)


def main():
    print(f"Model: {EMBEDDING_MODEL}")

    docs = embed_documents([
        "A for loop repeats a block of code once for each item in a sequence.",
        "Bananas are rich in potassium and grow in tropical climates.",
    ])
    query = embed_query("How do loops work in Python?")
    related = cosine(query, docs[0])
    unrelated = cosine(query, docs[1])
    print(f"Vector length: {len(query)}")
    print(f"Related similarity:   {related:.3f}")
    print(f"Unrelated similarity: {unrelated:.3f}")
    print("PASS" if related > unrelated else "FAIL: related text should score higher")

    init_db()
    with Session(engine) as session:
        chunks = session.exec(select(Chunk)).all()
        embeddings = session.exec(select(ChunkEmbedding)).all()
        with_vectors = {e.chunk_id for e in embeddings}
        missing = [c.id for c in chunks if c.id not in with_vectors]
        print(f"Chunks: {len(chunks)}, vectors: {len(embeddings)}")
        if embeddings:
            sample = bytes_to_vector(embeddings[0].vector)
            print(f"Stored vector length matches: {len(sample) == embeddings[0].dimensions}")
        if missing:
            print(f"Chunks without vectors (re-index these documents): {missing[:10]}")


if __name__ == "__main__":
    main()
