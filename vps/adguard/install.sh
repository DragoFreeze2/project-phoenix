#!/usr/bin/env bash
set -euo pipefail

TS_IP="$(tailscale ip -4 2>/dev/null | head -n 1 | tr -d '[:space:]')"
if [ -z "$TS_IP" ]; then
  echo "ERROR: Tailscale IP not found. Make sure Tailscale is running first (sudo tailscale status)."
  exit 1
fi

echo "=== Installing AdGuard Home bound privately to Tailscale IP: ${TS_IP} ==="
sudo docker rm -f phoenix-adguard >/dev/null 2>&1 || true

sudo docker run -d \
  --name phoenix-adguard \
  --restart unless-stopped \
  -p "${TS_IP}:53:53/tcp" \
  -p "${TS_IP}:53:53/udp" \
  -p "${TS_IP}:3000:3000/tcp" \
  -p "${TS_IP}:8080:8080/tcp" \
  -v adguard_work:/opt/adguardhome/work \
  -v adguard_conf:/opt/adguardhome/conf \
  adguard/adguardhome:latest

echo ""
echo "=================================================="
echo "ADGUARD HOME IS RUNNING (PRIVATE TO TAILSCALE)!"
echo "1. Open in Safari (with Tailscale ON): http://${TS_IP}:3000"
echo "2. In setup wizard:"
echo "   - Admin Web Interface port: change 80 -> 8080"
echo "   - DNS Server port: keep 53"
echo "   - Create a username & password"
echo "3. After setup, open Tailscale Admin Console -> DNS:"
echo "   - Nameservers -> Add nameserver -> Custom -> ${TS_IP}"
echo "   - Turn ON 'Override DNS servers'"
echo "Future admin URL: http://${TS_IP}:8080"
echo "=================================================="
