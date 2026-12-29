#!/usr/bin/env bash
# Build the BlockOps web + backend images and push them to Docker Hub.
# Run from Git Bash on Windows, or any bash shell:
#   ./scripts/build-and-push.sh
#   ./scripts/build-and-push.sh 1.0.1

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Compose treats DOCKER_HOST as "where is the Docker daemon?"
unset DOCKER_HOST || true

if [[ ! -f compose.yml ]]; then
  echo "compose.yml not found in $ROOT" >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

if [[ -f .env ]]; then
  # shellcheck disable=SC1091
  set -a
  source .env
  set +a
fi

if [[ -n "${1:-}" ]]; then
  export IMAGE_TAG="$1"
fi

DOCKERHUB_USER="${DOCKERHUB_USER:-nicknats}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
export DOCKERHUB_USER IMAGE_TAG

echo "Building ${DOCKERHUB_USER}/block-ops-web:${IMAGE_TAG}"
echo "Building ${DOCKERHUB_USER}/block-ops-backend:${IMAGE_TAG}"

docker compose build web backend
docker compose push web backend

echo
echo "Pushed:"
echo "  ${DOCKERHUB_USER}/block-ops-web:${IMAGE_TAG}"
echo "  ${DOCKERHUB_USER}/block-ops-backend:${IMAGE_TAG}"
echo
echo "On the other machine:"
echo "  docker compose pull"
echo "  docker compose up -d --no-build"
