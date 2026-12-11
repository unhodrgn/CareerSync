"""FastAPI entrypoint."""
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ai.embedding.model import configured_model, get_embedder
from ai.llm.client import check_llm_config, llm_model, llm_provider
from app.api.v1 import applications, auth, career, companies, criteria, cv, internal_interview, interview_sessions, jobs, preferences, recommendations, talent, users
from app.core import no_store, validation_errors
from app.core.config import check_dev_secrets, settings
from app.core.errors import AppError

# uvicorn configures only its own loggers, so INFO lines reach the console through this one
log = logging.getLogger("uvicorn.error")


def warm_up_embedder(mode: str) -> None:
    """Load the embedding model once and say which one scores. Runs off the startup path: the first e5 load can
    download about 1 GB, longer than the Compose healthcheck waits. A fallback to hashing in llm mode is an
    error in the log; the backend keeps running."""
    try:
        name, wanted = get_embedder().name, configured_model()
    except Exception:  # noqa: BLE001  (a warm-up failure must not end silently)
        log.exception("Embedding model warm-up failed")
        return
    if name == wanted:
        log.info("Embedding model ready: %s", name)
    elif mode == "llm":
        log.error("Embedding model %s is not available; scoring uses %s (AI_MODE=llm)", wanted, name)
    else:
        log.warning("Embedding model %s is not available; scoring uses %s", wanted, name)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Fail fast: an invalid AI_MODE, or AI_MODE=llm without a key, stops startup (no silent fallback)
    mode = check_llm_config()
    if mode == "llm":
        log.info("AI_MODE=llm, LLM_MODEL=%s, LLM_PROVIDER=%s", llm_model(), llm_provider())  # never the key
    else:
        log.info("AI_MODE=rules (no LLM calls)")
    # One line, names only, never the values; with APP_ENV=production a dev secret stops the start instead (D126)
    if names := check_dev_secrets():
        log.warning(
            "Built-in dev secret in use for %s (local development only; set a long random value for anything shared)",
            ", ".join(names),
        )
    threading.Thread(target=warm_up_embedder, args=(mode,), name="embedder-warm-up", daemon=True).start()
    yield


app = FastAPI(title="CareerSync API", lifespan=lifespan)
if settings.CORS_ALLOW_ORIGINS:  # none by default: the frontend calls /api on its own origin (D109)
    app.add_middleware(
        CORSMiddleware, allow_origins=list(settings.CORS_ALLOW_ORIGINS), allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type"],
    )

app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(companies.router, prefix="/api")
app.include_router(criteria.router, prefix="/api")
app.include_router(jobs.router, prefix="/api")
app.include_router(cv.router, prefix="/api")
app.include_router(applications.router, prefix="/api")
app.include_router(preferences.router, prefix="/api")
app.include_router(recommendations.router, prefix="/api")
app.include_router(talent.router, prefix="/api")
app.include_router(career.router, prefix="/api")
app.include_router(interview_sessions.router, prefix="/api")
app.include_router(internal_interview.router, prefix="/api")  # the Interview Agent only (M5, D80)


@app.exception_handler(AppError)
def _app_error(_: Request, exc: AppError) -> JSONResponse:
    headers = (
        {"Retry-After": str(exc.extra["retry_after"])}
        if exc.status_code == 429 and "retry_after" in exc.extra
        else None
    )
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "message": exc.message, **exc.extra},
        headers=headers,
    )


@app.get("/health", tags=["meta"])
def health() -> dict:
    return {"status": "ok"}


# Last, after every handler is registered: a 422 on an interview path carries no submitted value (D68), and every interview response has
# Cache-Control: no-store (D67); every other path keeps the handlers and the responses it had
validation_errors.install(app)
no_store.install(app)
