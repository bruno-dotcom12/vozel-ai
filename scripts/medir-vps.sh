#!/bin/bash
# Medida do VPS de vídeo (só leitura). Uso: bash scripts/medir-vps.sh <IP>
IP="$1"; [ -z "$IP" ] && { echo "Uso: bash scripts/medir-vps.sh <IP do servidor>"; exit 1; }
ssh root@"$IP" 'echo "== núcleos"; nproc; echo "== memória"; free -m; echo "== disco"; df -h /; echo "== sistema"; . /etc/os-release; echo "$PRETTY_NAME"; echo "== docker"; docker ps --format "{{.Names}} {{.Image}} {{.Status}}"; echo "== ffmpeg"; docker exec $(docker ps -q | head -1) ffmpeg -hide_banner -filters 2>/dev/null | grep -E " (zscale|tonemap|loudnorm|sidechaincompress) " || echo "sem ffmpeg no contêiner"' 
echo "== /saude"; curl -s "https://$(echo "$IP" | tr . -).sslip.io/saude"; echo
