#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$HOME/phoenix-vps"
REPO_URL="https://github.com/DragoFreeze2/project-phoenix.git"

echo "=== 1/4 Syncing Project Phoenix VPS files ==="
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone --depth 1 "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR/vps/sandbox"

echo "=== 2/4 Configuring HTTPS domain & secret token ==="
PUBLIC_IP="$(curl -fsSL https://api.ipify.org)"
VPS_DOMAIN="${PUBLIC_IP}.sslip.io"

if [ -f .env ] && grep -q '^VPS_TOKEN=' .env; then
  VPS_TOKEN="$(grep '^VPS_TOKEN=' .env | head -n 1 | cut -d= -f2-)"
else
  VPS_TOKEN="$(openssl rand -hex 24)"
fi

if [ -f .env ]; then
  EXTRA_ENV="$(grep -vE '^(VPS_DOMAIN|VPS_TOKEN)=' .env || true)"
else
  EXTRA_ENV=""
fi

{
  printf 'VPS_DOMAIN=%s\n' "${VPS_DOMAIN}"
  printf 'VPS_TOKEN=%s\n' "${VPS_TOKEN}"
  if [ -n "${EXTRA_ENV}" ]; then
    printf '%s\n' "${EXTRA_ENV}"
  fi
} > .env
chmod 600 .env

echo "=== 3/4 Pre-pulling sandbox runner images (Python, Node, Bash, Java) ==="
sudo docker pull python:3.12-slim
sudo docker pull node:22-alpine
sudo docker pull alpine:3.20
sudo docker pull eclipse-temurin:21-jdk-alpine

echo "=== 4/4 Starting Phoenix Sandbox + Moodle Indexer + Telegram/Cinema (/media/*) + HTTPS (Caddy) ==="
sudo docker compose up -d --build
sudo docker exec phoenix-caddy caddy reload --config /etc/caddy/Caddyfile || true

echo ""
echo "=================================================="
echo "PHOENIX VPS STACK IS LIVE!"
echo "VPS URL:   https://${VPS_DOMAIN}"
echo "VPS TOKEN: ${VPS_TOKEN}"
echo "Services:  AI Code Sandbox + Moodle Slide Indexer + Telegram/Cinema (/media/*)"
echo "=================================================="
echo "Paste both into Project Phoenix -> Settings -> VPS Sandbox."
