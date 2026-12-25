# eli-shiru-backend/services/llm.py
"""
Chat-model access behind one function, generate().

BOILERPLATE: this is plumbing. It lets the same app talk to local Ollama
(offline, default) or to any hosted OpenAI-compatible API (free hosted
demo) by changing environment variables only.
"""

import httpx

from config import (
    LLM_PROVIDER,
    OLLAMA_BASE_URL,
    OLLAMA_CHAT_MODEL,
    LLM_BASE_URL,
    LLM_API_KEY,
    LLM_MODEL,
    LLM_TIMEOUT_SECONDS,
)


class LLMError(Exception):
    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


async def generate(prompt: str) -> str:
    if LLM_PROVIDER == "ollama":
        return await _generate_ollama(prompt)
    if LLM_PROVIDER == "openai_compat":
        return await _generate_openai_compat(prompt)
    raise LLMError(f"Unknown ELI_LLM_PROVIDER '{LLM_PROVIDER}'.", 500)


async def _generate_ollama(prompt: str) -> str:
    try:
        async with httpx.AsyncClient(timeout=LLM_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{OLLAMA_BASE_URL}/api/generate",
                json={"model": OLLAMA_CHAT_MODEL, "prompt": prompt, "stream": False},
            )
    except httpx.HTTPError as e:
        raise LLMError(f"Error talking to Ollama: {e}") from e

    if resp.status_code != 200:
        raise LLMError(
            f"Ollama returned {resp.status_code}: {resp.text[:200]}", resp.status_code
        )
    text = (resp.json().get("response") or "").strip()
    if not text:
        raise LLMError("Ollama returned an empty response.", 500)
    return text


async def _generate_openai_compat(prompt: str) -> str:
    if not LLM_BASE_URL or not LLM_MODEL:
        raise LLMError(
            "Hosted LLM is not configured. Set ELI_LLM_BASE_URL and ELI_LLM_MODEL.", 500
        )
    headers = {"Authorization": f"Bearer {LLM_API_KEY}"} if LLM_API_KEY else {}
    try:
        async with httpx.AsyncClient(timeout=LLM_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers=headers,
                json={
                    "model": LLM_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
    except httpx.HTTPError as e:
        raise LLMError(f"Error talking to the hosted model: {e}") from e

    if resp.status_code == 429:
        raise LLMError(
            "The free demo has hit its model usage limit. Please try again shortly.", 429
        )
    if resp.status_code != 200:
        raise LLMError(
            f"Hosted model returned {resp.status_code}: {resp.text[:200]}", 502
        )
    try:
        text = (resp.json()["choices"][0]["message"]["content"] or "").strip()
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise LLMError("Hosted model returned an unexpected response shape.", 502) from e
    if not text:
        raise LLMError("Hosted model returned an empty response.", 502)
    return text
