"""Interview retention runs on its own under Compose (D53, item 2.8): a `retention` service runs scripts/purge_interviews.py every hour.
Static checks of docker-compose.yml; the script itself is tested in backend/tests."""
import yaml

from .markdown import ROOT


def services() -> dict:
    return yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))["services"]


def test_retention_runs_the_purge_script_every_hour_after_the_migrations():
    service = services()["retention"]
    assert service["build"] == services()["backend"]["build"]  # the backend image: the script imports app.*
    assert service["command"] == ["sh", "-c", "while true; do python /app/scripts/purge_interviews.py; sleep 3600; done"]
    assert service["depends_on"]["init"]["condition"] == "service_completed_successfully"
    assert service["restart"] == "unless-stopped" and "ports" not in service
