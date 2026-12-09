"""Durable evaluation queue worker and persisted CV chunk vector tests."""
from datetime import UTC, datetime, timedelta

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from ai.tests.helpers import SAMPLE_CV, make_pdf
from app import worker
from app.core.config import settings
from app.models import CvDocumentChunk, Evaluation
from app.models.application import EvaluationStatus
from app.services import ai_runtime, evaluation_service


def _apply_ready(client, world):
    assert client.put(
        f"/api/jobs/{world['job'].id}/criteria",
        headers=world["recruiter"],
        json={"items": [{"name": "Java", "description": "Java backend", "category": "skill", "weight": 100}]},
    ).status_code == 200
    assert client.post(f"/api/jobs/{world['job'].id}/publish", headers=world["recruiter"]).status_code == 200
    upload = client.post(
        "/api/cv",
        headers=world["seeker"],
        files={"file": ("cv.pdf", make_pdf(SAMPLE_CV), "application/pdf")},
    )
    assert upload.status_code == 201, upload.json()
    cv = upload.json()
    assert client.put(f"/api/cv/{cv['id']}", headers=world["seeker"], json={"profile": cv["profile"], "confirm": True}).status_code == 200
    return cv["id"]


def test_worker_mode_leaves_pending_for_worker_and_drains(client, world, db, monkeypatch):
    monkeypatch.setattr(settings, "EVALUATION_QUEUE_MODE", "worker")
    cv_id = _apply_ready(client, world)

    ev = evaluation_service.ensure(db, world["job"].id, cv_id)
    token = evaluation_service.claim(db, ev, reset_attempts=True)
    db.commit()
    assert token is not None

    bg = BackgroundTasks()
    evaluation_service.queue(bg, db, ev.id, token)
    assert len(bg.tasks) == 0

    db.expire_all()
    assert db.get(Evaluation, ev.id).status == EvaluationStatus.PENDING

    factory = sessionmaker(bind=db.get_bind(), autoflush=False, expire_on_commit=False)
    processed = worker.drain_once(factory, max_jobs=5)
    assert processed == 1

    db.expire_all()
    done = db.get(Evaluation, ev.id)
    assert done.status == EvaluationStatus.DONE
    assert done.worker_lease_until is None
    assert len(done.scores) == 1


def test_stale_worker_lease_is_reclaimed(client, world, db):
    cv_id = _apply_ready(client, world)
    ev = evaluation_service.ensure(db, world["job"].id, cv_id)
    token = evaluation_service.claim(db, ev, reset_attempts=True)
    assert token is not None
    ev.worker_lease_until = datetime.now(UTC) + timedelta(minutes=5)
    db.commit()

    # Actively leased row is skipped
    assert evaluation_service.claim_next_pending(db) is None

    # Expired lease becomes claimable again
    ev.worker_lease_until = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    claimed = evaluation_service.claim_next_pending(db)
    assert claimed is not None
    claimed_id, claimed_token = claimed
    assert claimed_id == ev.id

    evaluation_service.evaluate(db, db.get(Evaluation, ev.id), claimed_token)
    db.expire_all()
    assert db.get(Evaluation, ev.id).status == EvaluationStatus.DONE


def test_cv_upload_persists_chunk_vectors_reused_by_evaluation(client, world, db, monkeypatch):
    real_embedder = ai_runtime.embedder()
    passage_calls: list[list[str]] = []

    class SpyEmbedder:
        name = real_embedder.name

        def embed(self, texts, kind="query"):
            if kind == "passage":
                passage_calls.append(list(texts))
            return real_embedder.embed(texts, kind=kind)

    spy = SpyEmbedder()
    monkeypatch.setattr(ai_runtime, "embedder", lambda: spy)

    text = (
        "김지원\n010-1234-5678\njw@example.com\n"
        "기술\nJava, Spring Boot\n"
        "프로젝트\n2023.01 ~ 2024.01 결제 MSA 구축\nKafka와 Spring Boot 기반 결제 이벤트 파이프라인 구현\n"
        "기타\n팀 기술 세미나 발표 및 장애 대응 프로세스 문서화\n"
    )
    upload = client.post(
        "/api/cv",
        headers=world["seeker"],
        files={"file": ("cv.pdf", make_pdf(text), "application/pdf")},
    )
    assert upload.status_code == 201, upload.json()
    doc_id = upload.json()["document_id"]
    cv_id = upload.json()["id"]
    assert client.put(f"/api/cv/{cv_id}", headers=world["seeker"], json={"profile": upload.json()["profile"], "confirm": True}).status_code == 200

    chunk_count = db.scalar(select(func.count()).select_from(CvDocumentChunk).where(CvDocumentChunk.cv_document_id == doc_id))
    assert chunk_count >= 1
    assert len(passage_calls) == 1

    # Add a "project" / "other" criterion and run evaluation without re-embedding CV passages
    client.put(
        f"/api/jobs/{world['job'].id}/criteria",
        headers=world["recruiter"],
        json={"items": [{"name": "결제 시스템 프로젝트", "description": "Kafka 결제 파이프라인", "category": "project", "weight": 100}]},
    )
    client.post(f"/api/jobs/{world['job'].id}/publish", headers=world["recruiter"])

    passage_calls.clear()
    ev = evaluation_service.ensure(db, world["job"].id, cv_id)
    token = evaluation_service.claim(db, ev, reset_attempts=True)
    db.commit()
    evaluation_service.evaluate(db, ev, token)

    db.expire_all()
    assert db.get(Evaluation, ev.id).status == EvaluationStatus.DONE
    assert passage_calls == []
