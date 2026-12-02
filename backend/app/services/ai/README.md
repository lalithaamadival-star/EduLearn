# AI Services

## Overview
Multi-provider conversational AI and pedagogical assistance package for EduLearn (`backend/app/services/ai`). Defines the abstract `AIProvider` contract, concrete Groq and OpenRouter async HTTP providers, and `AIOrchestrator` for prompt construction, action-based provider routing, failover, and local pedagogical fallback.

## Interface
- `[base.py:AIProvider]` — Abstract base class (`ABC`) declaring class attribute `provider_name: str` and abstract async method `generate_chat_response(self, messages: List[Dict[str, str]], system_prompt: str, temperature: float = 0.4, max_tokens: int = 1500) -> Dict[str, Any]`.
- `[groq_provider.py:GroqProvider]` — Concrete `AIProvider` subclass (`provider_name = "groq"`) implementing `__init__(self)` and `async generate_chat_response(...)` against `https://api.groq.com/openai/v1/chat/completions`.
- `[openrouter_provider.py:OpenRouterProvider]` — Concrete `AIProvider` subclass (`provider_name = "openrouter"`) implementing `__init__(self)` and `async generate_chat_response(...)` against `https://openrouter.ai/api/v1/chat/completions`.
- `[orchestrator.py:AIOrchestrator]` — Coordinator class implementing `__init__(self)`, `build_system_prompt(self, context: Optional[AIChatContext], role_type: str = "student") -> str`, and `async get_response(self, messages: List[Dict[str, str]], context: Optional[AIChatContext] = None, action: str = "chat", system_prompt_override: Optional[str] = None) -> Dict[str, Any]`.
- `[orchestrator.py:ai_orchestrator]` — Module-level singleton instance `AIOrchestrator()`.

## Invariants
- `[base.py:AIProvider.generate_chat_response]` Enforces an `@abstractmethod` async signature with defaults `temperature: float = 0.4` and `max_tokens: int = 1500`, expecting a return dictionary with keys `content`, `provider`, `model`, and `tokens`.
- `[groq_provider.py:GroqProvider.generate_chat_response]` Raises `ValueError("Groq API key not configured")` if `self.api_key` is falsy before issuing an HTTP request; raises `RuntimeError` if `response.status_code != 200`, reads `data["choices"][0]["message"]["content"]`, defaults missing `usage.total_tokens` to `0`, and returns `"provider": "Groq"`.
- `[openrouter_provider.py:OpenRouterProvider.generate_chat_response]` Raises `ValueError("OpenRouter API key not configured")` if `self.api_key` is falsy before issuing an HTTP request; sends `HTTP-Referer: https://accessed.edu` and `X-Title: AccessEd Inclusive Learning` headers, raises `RuntimeError` if `response.status_code != 200`, reads `data["choices"][0]["message"]["content"]`, defaults missing `usage.total_tokens` to `0`, and returns `"provider": "OpenRouter (NVIDIA Nemotron Super VL)"`.
- `[orchestrator.py:AIOrchestrator.build_system_prompt]` Truncates `context.lesson_content` to `[:1200]`, omits `Preferred Response Language` when `context.selected_language` is `"en"` or falsy, appends accessibility notes only when `context.accessibility_mode` equals `"screen-reader"` or `"simplified"`, and ignores `role_type` during prompt construction.
- `[orchestrator.py:AIOrchestrator.get_response]` Resolves `system_prompt` as `system_prompt_override or self.build_system_prompt(context)` and calls `provider.generate_chat_response(messages, system_prompt)` using each provider's default `temperature=0.4` and `max_tokens=1500`.
- `[orchestrator.py:AIOrchestrator.get_response]` Enforces provider selection order: `action == "simplify"` tries Groq then OpenRouter; `action in ("summarize", "deep_explain", "pedagogy")` tries OpenRouter then Groq; all other actions (including default `"chat"`) alternate based on `_request_counter % 2 == 1` (odd tries Groq then OpenRouter; even tries OpenRouter then Groq).
- `[orchestrator.py:AIOrchestrator.get_response]` Catches any `Exception` on primary dispatch to fail over to the secondary provider; if both fail, returns a local fallback dict (`"provider": "AccessEd Assistive Intelligence Engine (Local Fallback)"`, `"model": "accessed-pedagogical-v1"`, `"tokens": 120`) derived from `messages[-1]["content"]` (defaulting to `"Help me understand this lesson."` when empty) and `context.lesson_title` (defaulting to `"the current educational topic"`).

## Side Effects
- `[groq_provider.py:GroqProvider.__init__]` Reads `settings.GROQ_API_KEY` and `settings.GROQ_MODEL` on instantiation.
- `[groq_provider.py:GroqProvider.generate_chat_response]` Executes outbound async HTTP POST requests via `httpx.AsyncClient(timeout=30.0)` to `https://api.groq.com/openai/v1/chat/completions` and emits `logger.error` when `response.status_code != 200`.
- `[openrouter_provider.py:OpenRouterProvider.__init__]` Reads `settings.OPENROUTER_API_KEY` and `settings.OPENROUTER_MODEL` on instantiation.
- `[openrouter_provider.py:OpenRouterProvider.generate_chat_response]` Executes outbound async HTTP POST requests via `httpx.AsyncClient(timeout=35.0)` to `https://openrouter.ai/api/v1/chat/completions` and emits `logger.error` when `response.status_code != 200`.
- `[orchestrator.py:AIOrchestrator.get_response]` Increments `self._request_counter` (`+= 1`) per invocation, logs via `logger.info` on dispatch and `logger.warning` on provider failure, and delegates outbound HTTP calls to `groq_provider` and/or `openrouter_provider`.
- `[orchestrator.py:ai_orchestrator]` Instantiates `AIOrchestrator()` at module import time, triggering `GroqProvider.__init__` and `OpenRouterProvider.__init__` and reading `settings`.

## Verification
- Run: `<test-command>`
