"""The three images run as a non-root user (item 2.8), and the backend's Hugging Face cache volume is mounted where that user's
cache is. Static checks; `docker compose build` and a first `up` are the real test."""
import re

import yaml

from .markdown import ROOT

DOCKERFILES = ("backend/Dockerfile", "frontend/Dockerfile", "interview_agent/Dockerfile")


def last_user(path: str) -> str | None:
    users = re.findall(r"^USER\s+(\S+)", (ROOT / path).read_text(encoding="utf-8"), re.M)
    return users[-1] if users else None


def test_every_image_ends_on_a_non_root_user():
    for path in DOCKERFILES:
        assert last_user(path) not in (None, "root", "0"), path


def test_the_model_cache_volume_is_the_backend_users_hf_home():
    text = (ROOT / "backend/Dockerfile").read_text(encoding="utf-8")
    hf_home = re.search(r"HF_HOME=(\S+)", text).group(1)
    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    mounts = compose["services"]["backend"]["volumes"]
    assert any(m.split(":", 1)[1] == hf_home for m in mounts), mounts
