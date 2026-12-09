"""Dedicated evaluation queue worker using PostgreSQL FOR UPDATE SKIP LOCKED leases.

Run from backend/: `python -m app.worker`
"""
import logging
import signal
import threading
from collections.abc import Callable
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait

from sqlalchemy.orm import Session

from ai.embedding.model import get_embedder
from ai.llm.client import check_llm_config
from app.core.config import settings
from app.db.session import SessionLocal
from app.services import evaluation_service

log = logging.getLogger("careersync.worker")


def drain_once(session_factory: Callable[[], Session], *, max_jobs: int = 10) -> int:
    """Claim and process up to `max_jobs` pending evaluations synchronously (used by tests and CLI helpers)."""
    processed = 0
    while processed < max_jobs:
        db = session_factory()
        try:
            claimed = evaluation_service.claim_next_pending(db)
        finally:
            db.close()
        if claimed is None:
            break
        evaluation_id, token = claimed
        evaluation_service.run_in_background(session_factory, evaluation_id, token)
        processed += 1
    return processed


def run_worker(
    session_factory: Callable[[], Session] = SessionLocal,
    *,
    stop_event: threading.Event | None = None,
    max_workers: int | None = None,
    poll_seconds: float | None = None,
) -> None:
    """Poll `evaluations` for queued rows and run them across a bounded worker pool until stopped."""
    stop = stop_event or threading.Event()
    concurrency = max(1, max_workers or settings.EVALUATION_WORKER_CONCURRENCY)
    interval = max(0.05, poll_seconds or settings.EVALUATION_WORKER_POLL_SECONDS)

    active: set[Future[None]] = set()
    with ThreadPoolExecutor(max_workers=concurrency, thread_name_prefix="eval-worker") as pool:
        while not stop.is_set() or active:
            done = {f for f in active if f.done()}
            for fut in done:
                active.discard(fut)
                try:
                    fut.result()
                except Exception:  # noqa: BLE001
                    log.exception("evaluation worker future raised unexpectedly")

            while not stop.is_set() and len(active) < concurrency:
                db = session_factory()
                try:
                    claimed = evaluation_service.claim_next_pending(db)
                finally:
                    db.close()
                if claimed is None:
                    break
                evaluation_id, token = claimed
                active.add(pool.submit(evaluation_service.run_in_background, session_factory, evaluation_id, token))

            if stop.is_set():
                if active:
                    wait(active, timeout=0.25, return_when=FIRST_COMPLETED)
                continue

            if len(active) >= concurrency:
                wait(active, timeout=interval, return_when=FIRST_COMPLETED)
            elif active:
                wait(active, timeout=min(interval, 0.2), return_when=FIRST_COMPLETED)
            else:
                stop.wait(interval)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    mode = check_llm_config()
    try:
        get_embedder()
    except Exception:  # noqa: BLE001
        log.exception("embedder warm-up failed in worker")
    stop = threading.Event()

    def _handle_signal(signum, _frame) -> None:
        log.info("received signal %s; draining active evaluations", signum)
        stop.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, _handle_signal)
        except ValueError:
            pass

    log.info("evaluation worker starting (AI_MODE=%s, concurrency=%s)", mode, settings.EVALUATION_WORKER_CONCURRENCY)
    run_worker(SessionLocal, stop_event=stop)
    log.info("evaluation worker stopped")


if __name__ == "__main__":
    main()
