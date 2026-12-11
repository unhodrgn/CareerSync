# Security Policy

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately using GitHub Private Vulnerability Reporting:

- https://github.com/unhodrgn/CareerSync/security/advisories/new

This is a capstone prototype repository, so reports are reviewed and acknowledged on a best-effort basis. Please include steps to reproduce, the affected component, and any relevant configuration details (excluding secrets or personal data).

## Supported Scope

Security fixes apply to the latest commit on the `main` branch.

## Security and Privacy Boundaries

CareerSync is built as a local demo prototype (D7) and enforces strict boundaries around personal data and secrets:

- **PII masking before LLM calls:** Uploaded CVs are masked before any model call so raw PDFs, email addresses, phone numbers, URLs, and personal identifiers never reach an external LLM. Details: [Privacy and legal](docs/explanation/privacy-and-legal.md).
- **No secrets or real CVs in Git:** Never commit `.env`, API keys, or real CVs. Use `.env.example` and synthetic data (`data/demo/demo_cv.pdf`) only.
- **Demo secrets:** Built-in development secrets log a startup warning, and with `APP_ENV=production` the backend refuses to start on them (D126). They must be replaced with strong random values for `JWT_SECRET_KEY` and `TALENT_ID_SECRET` before sharing any running instance.
- **Local-only prototype:** Do not expose the local Docker Compose stack directly to the public internet without proper TLS termination, secret rotation, and network hardening.
