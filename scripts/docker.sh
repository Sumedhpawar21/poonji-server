#!/usr/bin/env bash
# Docker helpers that work for the deploy user or via passwordless sudo.

docker_bin() {
  if docker info >/dev/null 2>&1; then
    echo docker
  elif sudo -n docker info >/dev/null 2>&1; then
    echo "sudo -n docker"
  else
    echo "Docker is not available for this user." >&2
    exit 1
  fi
}

DOCKER="${DOCKER:-$(docker_bin)}"

compose() {
  $DOCKER compose "$@"
}
