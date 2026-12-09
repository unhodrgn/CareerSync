"""Consent to store a practice-interview transcript (M4 S2): the approved draft wording, pinned to its version, and the check.
The check is exercised in the create flow in test_interview_create.py (order, and no side effect when it fails)."""
import hashlib
import json

import pytest

from app.core.config import settings
from app.core.errors import AppError
from app.schemas.application import AI_NOTICE
from app.services import interview_consent_service as consent

# SHA-256 of the consent text (version, title, retention days and every item). Changing a word fails this test; a new wording
# needs a new `INTERVIEW_CONSENT_VERSION` and a new pin, so a stored consent always names the text that was shown.
PINNED = "97ed27ff67cfc00b02f194713d4c934813f1847958bf47220a1c27d416a77390"


def digest(text) -> str:
    payload = {"version": text.version, "title": text.title, "retention_days": text.retention_days, "items": [[i.key, i.text] for i in text.items]}
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def test_the_wording_is_pinned_to_its_version():
    text = consent.current()
    assert text.version == settings.INTERVIEW_CONSENT_VERSION == "2026-12-09"
    assert digest(text) == PINNED, "the consent text changed: bump INTERVIEW_CONSENT_VERSION and re-pin"


def test_the_text_says_what_the_consent_requires():
    text = consent.current()
    items = {i.key: i.text for i in text.items}
    assert list(items) == ["processing", "processors", "purpose", "retention", "access", "deletion", "separate"]
    assert text.retention_days == settings.INTERVIEW_RETENTION_DAYS == 30
    assert "stored only as text" in items["processing"] and "Audio and video are not stored" in items["processing"]
    assert "not perfect" in items["processing"]  # masking is best effort, and the text says so
    for party in ("LiveKit", "Deepgram", "Cartesia", "Simli", "Groq"):  # every processor of Q35 is named (D123)
        assert party in items["processors"], party
    assert "cannot be masked" in items["processors"]
    assert "feedback report" in items["purpose"]
    assert "30 days" in items["retention"] and "subject to deletion" in items["retention"]
    assert "Only you" in items["access"] and "Companies cannot" in items["access"]
    assert "delete it yourself" in items["deletion"]
    assert "separate from AI analysis consent" in items["separate"]


def test_the_text_does_not_promise_automatic_deletion_or_claim_approval():
    """Deletion needs a scheduler that no deployment has configured yet, and the wording is a draft."""
    everything = " ".join([consent.current().title, *(i.text for i in consent.current().items)]).lower()
    for claim in ("automatic", "immediate", "legal", "approv", "certif", "guarantee"):
        assert claim not in everything, claim


def test_the_consent_is_separate_from_the_ai_notice():
    everything = " ".join(i.text for i in consent.current().items)
    assert AI_NOTICE not in everything and "for reference" not in everything
    assert not hasattr(consent.current(), "notice")


def test_the_retention_sentence_follows_the_setting(monkeypatch):
    monkeypatch.setattr(settings, "INTERVIEW_RETENTION_DAYS", 7)
    text = consent.current()
    assert text.retention_days == 7 and "7 days" in {i.key: i.text for i in text.items}["retention"]
    assert digest(text) != PINNED  # a different text: it would need a new version


# ── The check ──


def test_an_explicit_consent_to_the_current_version_passes():
    consent.require(True, "2026-12-09")


@pytest.mark.parametrize("given", [None, False, "true", 1, 0, "", [], {"consent": True}])
def test_anything_but_an_explicit_true_is_refused(given):
    with pytest.raises(AppError) as error:
        consent.require(given, "2026-12-09")
    assert (error.value.status_code, error.value.code) == (409, "INTERVIEW_CONSENT_REQUIRED")
    assert error.value.extra == {"current_version": "2026-12-09"}


@pytest.mark.parametrize("version", [None, "", "2026-11-16", "2026-11-25", "2026-11-26", "2026-12-09 ", 20261209, "v1"])
def test_only_the_exact_current_version_passes(version):
    with pytest.raises(AppError) as error:
        consent.require(True, version)
    assert (error.value.status_code, error.value.code) == (409, "INTERVIEW_CONSENT_OUTDATED")
    assert error.value.extra == {"current_version": "2026-12-09"}


def test_the_missing_consent_is_reported_before_the_version():
    with pytest.raises(AppError) as error:
        consent.require(False, "an old version")
    assert error.value.code == "INTERVIEW_CONSENT_REQUIRED"


def test_the_version_comes_from_the_setting(monkeypatch):
    monkeypatch.setattr(settings, "INTERVIEW_CONSENT_VERSION", "2027-01-01")
    consent.require(True, "2027-01-01")
    with pytest.raises(AppError) as error:
        consent.require(True, "2026-12-09")
    assert error.value.code == "INTERVIEW_CONSENT_OUTDATED" and error.value.extra == {"current_version": "2027-01-01"}


def test_the_interface_shows_the_same_items_in_its_three_languages():
    """The page shows each item from frontend/src/i18n (D99, D123); its English must be the pinned text, word for word."""
    import re
    from pathlib import Path

    i18n = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n"
    text = consent.current()
    for language in ("en", "ko", "vi"):
        source = (i18n / f"{language}.ts").read_text(encoding="utf-8")
        # Prettier may wrap a value onto the next line and pick either quote
        pairs = re.findall(r"""'interview\.consent\.(\w+)':\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")""", source)
        found = {key: single or double for key, single, double in pairs}
        assert set(found) == {i.key for i in text.items}, language
        if language == "en":
            for item in text.items:
                shown = re.sub(r"\\(.)", r"\1", found[item.key]).replace("{days}", str(text.retention_days))
                assert shown == item.text, item.key
