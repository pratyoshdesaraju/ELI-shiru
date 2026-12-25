# eli-shiru-backend/main.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from config import CORS_ORIGINS, LLM_PROVIDER, EMBEDDING_PROVIDER
from database import init_db
from models import Collection, Document, DocumentStatus, Chunk, ChunkEmbedding
from routers.collections import router as collections_router
from services.llm import generate, LLMError


class ExplainRequest(BaseModel):
    question: str
    level: str


class ExplainResponse(BaseModel):
    level: str
    question: str
    explanation: str


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(collections_router)


@app.on_event("startup")
def on_startup():
    init_db()


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "eli-shiru-backend",
        "llm_provider": LLM_PROVIDER,
        "embedding_provider": EMBEDDING_PROVIDER,
    }


def build_prompt(question: str, level: str) -> str:
    if level == "ELI1":
        style_instruction = (
            "Explain this to someone with about 1 year of experience in the relevant "
            "field. Assume they know the basics and common terminology, but still need "
            "simple, direct explanations and one concrete example."
        )
    elif level == "ELI5":
        style_instruction = (
            "Explain this to someone with about 5 years of experience in the relevant "
            "field. Assume they are comfortable with core concepts and standard "
            "terminology. Give a practical explanation, include important details, and "
            "show how it is used in real work."
        )
    elif level == "ELI10":
        style_instruction = (
            "Explain this to someone with about 10 years of experience in the relevant "
            "field. Use precise professional language, discuss design considerations, "
            "and connect the concept to deeper implementation details, trade-offs, or "
            "architecture."
        )
    elif level == "ELI15":
        style_instruction = (
            "Explain this to someone with about 15 years of experience in the relevant "
            "field. Assume deep professional expertise. Focus on subtleties, edge "
            "cases, trade-offs, failure modes, and how experts reason about this "
            "concept in practice."
        )
    else:
        style_instruction = "Explain this clearly based on the experience level requested."

    prompt = (
        f"{style_instruction}\n\n"
        f"Topic: {question}\n\n"
        "Infer the professional field from the question. "
        "For example, if the question is about arrays, treat the field as "
        "software engineering/computer science. "
        "Adjust the explanation to match the requested years of experience in "
        "that field. Write one cohesive explanation at the requested level."
    )
    return prompt


@app.post("/explain", response_model=ExplainResponse)
async def explain(req: ExplainRequest):
    prompt = build_prompt(req.question, req.level)
    try:
        explanation = await generate(prompt)
    except LLMError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))
    return ExplainResponse(level=req.level, question=req.question, explanation=explanation)
