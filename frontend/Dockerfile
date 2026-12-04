# Local demo only (docs/DECISIONS.md D7): runs the Vite dev server on :3000.
# Build context is the repo root (docker-compose.yml); VITE_API_TARGET is set by Compose.
FROM node:22-alpine
WORKDIR /app/frontend
# The image's own non-root `node` user owns the app and node_modules (Vite writes its cache there).
RUN chown node:node /app/frontend
USER node
COPY --chown=node:node frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY --chown=node:node frontend ./
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
