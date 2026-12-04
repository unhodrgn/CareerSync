"""LLMClient: the only way the app calls an LLM, so the provider or model can be swapped without touching callers.

The mode is chosen only by `AI_MODE` (`rules`, the default in code, or `llm`); an API key alone never
enables the LLM. `get_llm_client()` returns None in `rules` mode. Every caller has a rule-based
fallback for that case, so the app and the tests run without network access.
"""
import asyncio
import json
import logging
import os
import random
import re
import threading
import time
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from functools import lru_cache
from typing import Any, Protocol, TypeVar
from weakref import WeakKeyDictionary

from pydantic import BaseModel, ValidationError

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

LLM_PROVIDERS = ("groq", "anthropic")
DEFAULT_PROVIDER = "groq"
DEFAULT_MODELS: dict[str, str] = {
    "groq": "openai/gpt-oss-120b",
    "anthropic": "claude-sonnet-5-5",
}
DEFAULT_MODEL = DEFAULT_MODELS[DEFAULT_PROVIDER]
DEFAULT_EFFORT = "low"

AI_MODES = ("rules", "llm")
DEFAULT_AI_MODE = "rules"

GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions"
# Seconds per request; retries handle transient 429/5xx/network failures without blocking endlessly
LLM_TIMEOUT_SECONDS = 30.0
LLM_MAX_RETRIES = 2
MAX_RETRY_DELAY_SECONDS = 30.0
CIRCUIT_FAILURE_THRESHOLD = 5
CIRCUIT_COOLDOWN_SECONDS = 30.0
_RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})
# A response is usable only when the model finished on its own; refusal, truncation, pause_turn and a full
# context window are failures
_ANTHROPIC_FINISHED = ("end_turn", "stop_sequence")
_FENCE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$", re.IGNORECASE)


class LLMError(RuntimeError):
    """The model call failed or returned nothing usable (refusal, truncation, invalid JSON)."""


class LLMConfigError(RuntimeError):
    """AI_MODE is invalid, or AI_MODE=llm without LLM_API_KEY. Not an LLMError: callers must not fall back."""


def _parse_retry_after(header: str | None) -> float | None:
    """Parse HTTP Retry-After header (seconds or RFC 7231 date), clamped to [0, MAX_RETRY_DELAY_SECONDS]."""
    if not header or not header.strip():
        return None
    raw = header.strip()
    try:
        seconds = float(raw)
    except ValueError:
        try:
            target = parsedate_to_datetime(raw)
        except (TypeError, ValueError):
            return None
        if target.tzinfo is None:
            target = target.replace(tzinfo=UTC)
        seconds = (target - datetime.now(UTC)).total_seconds()
    return min(MAX_RETRY_DELAY_SECONDS, max(0.0, seconds))


def _backoff_delay(attempt: int, base: float, retry_after: float | None = None) -> float:
    """Retry delay honoring `Retry-After` if provided, otherwise exponential backoff with jitter."""
    if retry_after is not None:
        return min(MAX_RETRY_DELAY_SECONDS, max(0.0, retry_after))
    if base <= 0:
        return 0.0
    exp = base * (2 ** attempt)
    return min(MAX_RETRY_DELAY_SECONDS, exp * random.uniform(0.5, 1.5))


class _CircuitBreaker:
    """Thread-safe consecutive-failure circuit breaker to shed load when a provider is down or rate-limited."""

    def __init__(
        self,
        failure_threshold: int = CIRCUIT_FAILURE_THRESHOLD,
        cooldown_seconds: float = CIRCUIT_COOLDOWN_SECONDS,
    ) -> None:
        self.failure_threshold = max(1, failure_threshold)
        self.cooldown_seconds = max(0.0, cooldown_seconds)
        self._lock = threading.Lock()
        self._failures = 0
        self._opened_until = 0.0

    def before_call(self) -> None:
        with self._lock:
            if self._opened_until and time.monotonic() < self._opened_until:
                raise LLMError("LLM circuit breaker is open")

    def record_success(self) -> None:
        with self._lock:
            self._failures = 0
            self._opened_until = 0.0

    def record_failure(self) -> None:
        with self._lock:
            self._failures += 1
            if self._failures >= self.failure_threshold:
                self._opened_until = time.monotonic() + self.cooldown_seconds


class LLMClient(Protocol):
    model: str

    def complete_json(self, system: str, user: str, schema: type[T], max_tokens: int = 4000) -> T:
        """One request; the response is validated against `schema` (a Pydantic model)."""
        ...


class AnthropicClient:
    """Claude through the official SDK, with structured JSON output.

    Every failure leaves `complete_json` / `acomplete_json` as an LLMError, so each caller falls back cleanly.
    """

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_MODELS["anthropic"],
        effort: str = DEFAULT_EFFORT,
        timeout: float = LLM_TIMEOUT_SECONDS,
    ):
        import anthropic

        self._anthropic = anthropic
        self._api_key = api_key
        self._timeout = timeout
        self._client = anthropic.Anthropic(api_key=api_key, timeout=timeout, max_retries=LLM_MAX_RETRIES)
        self._async_clients: WeakKeyDictionary[asyncio.AbstractEventLoop, Any] = WeakKeyDictionary()
        self.model = model
        self.effort = effort

    def _get_async_client(self):
        loop = asyncio.get_running_loop()
        client = self._async_clients.get(loop)
        if client is None:
            client = self._anthropic.AsyncAnthropic(
                api_key=self._api_key, timeout=self._timeout, max_retries=LLM_MAX_RETRIES
            )
            self._async_clients[loop] = client
        return client

    def _handle_exception(self, e: BaseException) -> LLMError:
        sdk = self._anthropic
        if isinstance(e, sdk.APIStatusError):
            return LLMError(f"LLM API error {type(e).__name__} {e.status_code}: {e.message}")
        if isinstance(e, sdk.APIConnectionError):
            return LLMError(f"LLM connection error {type(e).__name__}")
        if isinstance(e, sdk.AnthropicError):
            return LLMError(f"LLM client error {type(e).__name__}: {e}")
        if isinstance(e, ValueError):
            return LLMError(f"LLM output failed validation: {e}")
        log.exception("unexpected error from the LLM client")
        return LLMError(f"LLM client failed unexpectedly: {type(e).__name__}: {e}")

    @staticmethod
    def _extract_output(response: Any, schema: type[T]) -> T:
        if response.stop_reason not in _ANTHROPIC_FINISHED or response.parsed_output is None:
            raise LLMError(f"LLM returned no usable output (stop_reason={response.stop_reason})")
        return response.parsed_output  # type: ignore[return-value]

    def complete_json(self, system: str, user: str, schema: type[T], max_tokens: int = 4000) -> T:
        try:
            response = self._client.messages.parse(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": user}],
                output_config={"effort": self.effort},
                output_format=schema,
            )
        except Exception as e:  # noqa: BLE001
            raise self._handle_exception(e) from e
        return self._extract_output(response, schema)

    async def acomplete_json(self, system: str, user: str, schema: type[T], max_tokens: int = 4000) -> T:
        client = self._get_async_client()
        try:
            response = await client.messages.parse(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": user}],
                output_config={"effort": self.effort},
                output_format=schema,
            )
        except Exception as e:  # noqa: BLE001
            raise self._handle_exception(e) from e
        return self._extract_output(response, schema)

    def close(self) -> None:
        self._client.close()

    async def aclose(self) -> None:
        for client in list(self._async_clients.values()):
            await client.close()
        self._async_clients.clear()


class GroqClient:
    """OpenAI-compatible Groq chat completions via `httpx`, with Retry-After backoff, circuit breaker & async I/O.

    Every failure raises LLMError so callers fall back cleanly to rules or templates.
    """

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_MODELS["groq"],
        effort: str = DEFAULT_EFFORT,
        timeout: float = LLM_TIMEOUT_SECONDS,
        max_retries: int = LLM_MAX_RETRIES,
        circuit_failure_threshold: int = CIRCUIT_FAILURE_THRESHOLD,
        circuit_cooldown_seconds: float = CIRCUIT_COOLDOWN_SECONDS,
    ):
        import httpx

        self._httpx = httpx
        self._client = httpx.Client(timeout=timeout)
        self._async_client_override: Any = None
        self._async_clients: WeakKeyDictionary[asyncio.AbstractEventLoop, Any] = WeakKeyDictionary()
        self.model = model
        self.effort = effort
        self.timeout = timeout
        self.max_retries = max_retries
        self._retry_backoff = 0.5
        self._breaker = _CircuitBreaker(circuit_failure_threshold, circuit_cooldown_seconds)
        self._headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

    def _get_async_client(self):
        if self._async_client_override is not None:
            return self._async_client_override
        loop = asyncio.get_running_loop()
        client = self._async_clients.get(loop)
        if client is None:
            client = self._httpx.AsyncClient(timeout=self.timeout)
            self._async_clients[loop] = client
        return client

    def _build_payload(self, system: str, user: str, schema: type[T], max_tokens: int) -> dict[str, Any]:
        schema_json = json.dumps(schema.model_json_schema(), ensure_ascii=False)
        system_with_schema = (
            f"{system}\n\n"
            "Respond with a single valid JSON object matching this JSON Schema (no markdown fences, no commentary):\n"
            f"{schema_json}"
        )
        payload: dict[str, Any] = {
            "model": self.model,
            "max_completion_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_with_schema},
                {"role": "user", "content": user},
            ],
        }
        if self.model.startswith("openai/gpt-oss") and self.effort in ("low", "medium", "high"):
            payload["reasoning_effort"] = self.effort
        return payload

    @staticmethod
    def _parse_response(response: Any, schema: type[T]) -> T:
        try:
            data = response.json()
        except ValueError as e:
            raise LLMError("LLM returned invalid JSON response envelope") from e

        choices = data.get("choices") if isinstance(data, dict) else None
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            raise LLMError("LLM returned no usable output (missing choices)")

        choice = choices[0]
        finish_reason = choice.get("finish_reason")
        message = choice.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if finish_reason != "stop" or not isinstance(content, str) or not content.strip():
            raise LLMError(f"LLM returned no usable output (finish_reason={finish_reason})")

        cleaned = _FENCE.sub("", content.strip()).strip()
        try:
            return schema.model_validate_json(cleaned)
        except (ValidationError, ValueError) as e:
            raise LLMError(f"LLM output failed validation: {e}") from e

    def complete_json(self, system: str, user: str, schema: type[T], max_tokens: int = 4000) -> T:
        self._breaker.before_call()
        payload = self._build_payload(system, user, schema, max_tokens)
        httpx = self._httpx
        response = None
        for attempt in range(self.max_retries + 1):
            try:
                response = self._client.post(GROQ_CHAT_COMPLETIONS_URL, headers=self._headers, json=payload)
            except (httpx.TimeoutException, httpx.RequestError) as e:
                if attempt < self.max_retries:
                    time.sleep(_backoff_delay(attempt, self._retry_backoff))
                    continue
                self._breaker.record_failure()
                raise LLMError(f"LLM connection error {type(e).__name__}") from e
            except Exception as e:  # noqa: BLE001
                log.exception("unexpected error from the LLM client")
                raise LLMError(f"LLM client failed unexpectedly: {type(e).__name__}: {e}") from e

            if response.status_code in _RETRYABLE_STATUS:
                if attempt < self.max_retries:
                    retry_after = _parse_retry_after(response.headers.get("retry-after"))
                    time.sleep(_backoff_delay(attempt, self._retry_backoff, retry_after))
                    continue
                self._breaker.record_failure()
                raise LLMError(f"LLM API error HTTPStatusError {response.status_code}")
            if response.status_code >= 400:
                raise LLMError(f"LLM API error HTTPStatusError {response.status_code}")
            break

        assert response is not None
        self._breaker.record_success()
        return self._parse_response(response, schema)

    async def acomplete_json(self, system: str, user: str, schema: type[T], max_tokens: int = 4000) -> T:
        self._breaker.before_call()
        payload = self._build_payload(system, user, schema, max_tokens)
        httpx = self._httpx
        client = self._get_async_client()
        response = None
        for attempt in range(self.max_retries + 1):
            try:
                response = await client.post(GROQ_CHAT_COMPLETIONS_URL, headers=self._headers, json=payload)
            except (httpx.TimeoutException, httpx.RequestError) as e:
                if attempt < self.max_retries:
                    await asyncio.sleep(_backoff_delay(attempt, self._retry_backoff))
                    continue
                self._breaker.record_failure()
                raise LLMError(f"LLM connection error {type(e).__name__}") from e
            except Exception as e:  # noqa: BLE001
                log.exception("unexpected error from the LLM client")
                raise LLMError(f"LLM client failed unexpectedly: {type(e).__name__}: {e}") from e

            if response.status_code in _RETRYABLE_STATUS:
                if attempt < self.max_retries:
                    retry_after = _parse_retry_after(response.headers.get("retry-after"))
                    await asyncio.sleep(_backoff_delay(attempt, self._retry_backoff, retry_after))
                    continue
                self._breaker.record_failure()
                raise LLMError(f"LLM API error HTTPStatusError {response.status_code}")
            if response.status_code >= 400:
                raise LLMError(f"LLM API error HTTPStatusError {response.status_code}")
            break

        assert response is not None
        self._breaker.record_success()
        return self._parse_response(response, schema)

    def close(self) -> None:
        self._client.close()

    async def aclose(self) -> None:
        if self._async_client_override is not None:
            await self._async_client_override.aclose()
        for client in list(self._async_clients.values()):
            await client.aclose()
        self._async_clients.clear()


def ai_mode() -> str:
    """`AI_MODE`, case-insensitive; unset or empty means `rules`."""
    mode = (os.getenv("AI_MODE") or "").strip().lower() or DEFAULT_AI_MODE
    if mode not in AI_MODES:
        raise LLMConfigError(f"Invalid AI_MODE={os.getenv('AI_MODE')!r}; expected one of: {', '.join(AI_MODES)}")
    return mode


def llm_provider() -> str:
    """`LLM_PROVIDER`, case-insensitive; unset or empty means `DEFAULT_PROVIDER` (`groq`)."""
    provider = (os.getenv("LLM_PROVIDER") or "").strip().lower() or DEFAULT_PROVIDER
    if provider not in LLM_PROVIDERS:
        raise LLMConfigError(
            f"Invalid LLM_PROVIDER={os.getenv('LLM_PROVIDER')!r}; expected one of: {', '.join(LLM_PROVIDERS)}"
        )
    return provider


def _api_key(provider: str) -> str:
    # LLM_API_KEY takes precedence; when provider is groq, fall back to GROQ_API_KEY (D91).
    # ANTHROPIC_API_KEY is deliberately never read (doc issue 1).
    key = (os.getenv("LLM_API_KEY") or "").strip()
    if key or provider != "groq":
        return key
    return (os.getenv("GROQ_API_KEY") or "").strip()


def llm_model() -> str:
    """The model `llm` mode calls (`LLM_MODEL`; unset, empty or whitespace means the active provider's default)."""
    explicit = os.getenv("LLM_MODEL")
    if explicit and explicit.strip():
        return explicit.strip()
    return DEFAULT_MODELS[llm_provider()]


def _checked_config() -> tuple[str, str, str]:
    mode = ai_mode()
    provider = llm_provider()
    key = _api_key(provider)
    if mode == "llm" and not key:
        if provider == "groq":
            raise LLMConfigError("AI_MODE=llm with LLM_PROVIDER=groq requires LLM_API_KEY or GROQ_API_KEY")
        raise LLMConfigError("AI_MODE=llm with LLM_PROVIDER=anthropic requires LLM_API_KEY")
    return mode, provider, key


def check_llm_config() -> str:
    """Validate the AI settings at startup; returns the mode. Raises LLMConfigError."""
    mode, _provider, key = _checked_config()
    if mode == "rules" and key:
        log.info("AI_MODE=rules: API key is set but ignored")
    return mode


from functools import lru_cache


@lru_cache(maxsize=8)
def _cached_client(client_cls: type[GroqClient] | type[AnthropicClient], api_key: str, model: str, effort: str) -> LLMClient:
    return client_cls(api_key=api_key, model=model, effort=effort)


def get_llm_client() -> LLMClient | None:
    """The configured client in `llm` mode, None in `rules` mode (even when a key is set)."""
    mode, provider, key = _checked_config()
    if mode == "rules":
        return None
    effort = (os.getenv("LLM_EFFORT") or "").strip() or DEFAULT_EFFORT
    client_cls = GroqClient if provider == "groq" else AnthropicClient
    return _cached_client(client_cls, key, llm_model(), effort)
