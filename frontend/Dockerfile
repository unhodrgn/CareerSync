# Local demo (docs/DECISIONS.md D7): builds the app, then Nginx serves it on :8080 and forwards /api to the backend.
# Build context is the repo root (docker-compose.yml). For hot reload during development use `npm run dev` instead.
FROM node:22-alpine AS build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/security-headers.inc /etc/nginx/conf.d/security-headers.inc
COPY --from=build /app/frontend/dist /usr/share/nginx/html
# The base image's non-root nginx user
USER 101
EXPOSE 8080
