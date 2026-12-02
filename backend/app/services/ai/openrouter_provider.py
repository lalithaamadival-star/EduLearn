from typing import Any, Dict, List, Optional
import httpx
from app.core.config import settings
from app.core.logging import logger
from app.services.ai.base import AIProvider


class OpenRouterProvider(AIProvider):
    provider_name = "openrouter"

    def __init__(self):
        self.api_key = settings.OPENROUTER_API_KEY
        self.model = settings.OPENROUTER_MODEL
        self.endpoint = "https://openrouter.ai/api/v1/chat/completions"
        self._client: Optional[httpx.AsyncClient] = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=35.0)
        return self._client

    async def close(self):
        if self._client is not None and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def generate_chat_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: str,
        temperature: float = 0.4,
        max_tokens: int = 1500,
    ) -> Dict[str, Any]:
        if not self.api_key:
            raise ValueError("OpenRouter API key not configured")

        formatted_messages = [{"role": "system", "content": system_prompt}] + messages
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "HTTP-Referer": "https://accessed.edu",
            "X-Title": "AccessEd Inclusive Learning",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": formatted_messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        client = self._get_client()
        response = await client.post(self.endpoint, headers=headers, json=payload)
        if response.status_code != 200:
            logger.error(f"OpenRouter API error {response.status_code}: {response.text[:300]}")
            raise RuntimeError(f"OpenRouter invocation returned HTTP {response.status_code}")

        data = response.json()
        choices = data.get("choices") or []
        if not choices or not isinstance(choices[0], dict):
            raise RuntimeError("OpenRouter returned empty choices payload")
        content = ((choices[0].get("message") or {}).get("content") or "").strip()
        if not content:
            raise RuntimeError("OpenRouter returned empty message content")

        tokens = data.get("usage", {}).get("total_tokens", 0)
        return {
            "content": content,
            "provider": "OpenRouter (NVIDIA Nemotron Super VL)",
            "model": self.model,
            "tokens": tokens,
        }
