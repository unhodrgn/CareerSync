## Summary

<!-- Briefly describe what this pull request changes and why. -->

## Type of change

- [ ] Bug fix
- [ ] New feature or enhancement
- [ ] Documentation update
- [ ] Refactoring or maintenance

## Related decision or issue

<!-- Reference any related GitHub issue (e.g. Closes #12) or decision ID (e.g. D124). -->

## Verification checklist

- [ ] `pytest` passes from the repository root (including `backend/tests/docs`)
- [ ] Frontend checks pass when `frontend/` is modified (`npm run lint`, `npm run format:check`, `npm test`, `npm run build`)
- [ ] `pytest interview_agent/tests -q` passes when `interview_agent/` is modified
- [ ] `PROJECT_DOCUMENTATION.md` is updated in the same PR for any added/changed tables, endpoints, pages, env vars, constants, or tree entries
- [ ] No `.env`, API keys, or real CVs are included (synthetic data only)
