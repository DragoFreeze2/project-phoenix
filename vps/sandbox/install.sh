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
  VPS_TOKEN="$(grep '^VPS_TOKEN=' .env | cut -d= -f2-)"
else
  VPS_TOKEN="$(openssl rand -hex 24)"
fi

cat > .env <<EOF
VPS_DOMAIN=${VPS_DOMAIN}
VPS_TOKEN=${VPS_TOKEN}
EOF
chmod 600 .env

echo "=== 3/4 Pre-pulling sandbox runner images (Python, Node, Bash, Java) ==="
sudo docker pull python:3.12-slim
sudo docker pull node:22-alpine
sudo docker pull alpine:3.20
sudo docker pull eclipse-temurin:21-jdk-alpine

echo "=== 4/4 Starting Phoenix Sandbox + 24/7 Moodle Slide Indexer + HTTPS (Caddy) ==="
sudo docker compose up -d --build

echo ""
echo "=================================================="
echo "PHOENIX VPS STACK IS LIVE!"
echo "VPS URL:   https://${VPS_DOMAIN}"
echo "VPS TOKEN: ${VPS_TOKEN}"
echo "Services:  AI Code Sandbox + 24/7 Moodle Slide Indexer"
echo "=================================================="
echo "Paste both into Project Phoenix -> Settings -> VPS Sandbox."
