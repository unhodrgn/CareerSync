"""The frontend image's Nginx keeps up with the backend (item 2.8): uploads the backend accepts are not cut off by Nginx, the longest
request (interview creation) is not timed out, and the security headers reach every location. Static checks; a Compose run is the real test."""
import re

import yaml

from ai.parsing.pdf import MAX_BYTES
from app.core.config import settings
from app.services.poster_service import MAX_IMAGE_BYTES

from .markdown import ROOT

NGINX = (ROOT / "frontend/nginx.conf").read_text(encoding="utf-8")
HEADERS = (ROOT / "frontend/security-headers.inc").read_text(encoding="utf-8")


def test_nginx_accepts_every_upload_the_backend_accepts():
    megabytes = int(re.search(r"client_max_body_size\s+(\d+)m;", NGINX).group(1))
    assert megabytes * 1024 * 1024 > max(MAX_BYTES, MAX_IMAGE_BYTES)


def test_nginx_waits_longer_than_the_interview_planning_lease():
    seconds = int(re.search(r"proxy_read_timeout\s+(\d+)s;", NGINX).group(1))
    assert seconds > settings.INTERVIEW_PLAN_LEASE_SECONDS


def test_every_location_carries_the_security_headers():
    # An add_header inside a location drops the server-level ones, so each location includes the file itself.
    locations = re.findall(r"location\s+\S+\s*\{(.*?)\n    \}", NGINX, re.S)
    assert len(locations) == 3
    assert all("include /etc/nginx/conf.d/security-headers.inc;" in body for body in locations)
    for directive in ("default-src 'self'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'none'"):
        assert directive in HEADERS
    assert "Strict-Transport-Security" not in HEADERS + NGINX  # plain HTTP on localhost (D7)


def test_the_policy_lets_only_the_google_sign_in_button_in():
    """Sign in with Google (D107) needs its script, stylesheet, iframe and calls, and nothing wider from Google. Its script injects
    inline styles, so styles may be inline; scripts never are."""
    for directive in (
        "script-src 'self' https://accounts.google.com/gsi/client;",
        "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;",
        "frame-src 'self' https://accounts.google.com/gsi/;",
    ):
        assert directive in HEADERS
    assert re.search(r"connect-src [^;]*https://accounts\.google\.com/gsi/;", HEADERS)
    assert "https://accounts.google.com;" not in HEADERS and "*.google.com" not in HEADERS
    assert re.search(r"script-src[^;]*'unsafe-(inline|eval)'", HEADERS) is None


def test_compose_points_the_host_port_at_nginx():
    frontend = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))["services"]["frontend"]
    assert "environment" not in frontend  # VITE_API_TARGET was the dev server's; Nginx forwards /api itself
    assert [p.rsplit(":", 1)[1] for p in frontend["ports"]] == ["8080"]
    assert "listen 8080;" in NGINX
