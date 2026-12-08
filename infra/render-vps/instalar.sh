#!/usr/bin/env bash
# Instala (ou atualiza) o servidor de render do vozel.ai num VPS Ubuntu 24.04. Idempotente: rodar de novo só atualiza
# os arquivos, o .env e reconstrói o que mudou. Rode como root, de dentro da pasta extraída do render-vps.tgz:
#
#   RENDER_VPS_SECRET=<mesmo segredo da Vercel> \
#   RETORNO_ORIGENS=https://vozel.ai,https://<preview>.vercel.app \
#   [DOMINIO=render.vozel.ai] [CONCORRENCIA=1] [FILA_MAX=30] bash instalar.sh
#
# Sem DOMINIO, usa <ip>.sslip.io (HTTPS automático pelo Caddy). O segredo nunca é impresso.
set -euo pipefail

DESTINO=/opt/vozel-render
ORIGEM="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

falhar() { echo "ERRO: $*" >&2; exit 1; }
passo() { echo; echo "==> $*"; }

[ "$(id -u)" -eq 0 ] || falhar "rode como root (sudo bash instalar.sh)."
[ -f "$ORIGEM/compose.yaml" ] && [ -f "$ORIGEM/app/servidor.ts" ] || falhar "rode de dentro da pasta extraída do render-vps.tgz."
[ -f "$ORIGEM/app/tarefa-midia.ts" ] && [ ! -L "$ORIGEM/app/tarefa-midia.ts" ] || falhar "app/tarefa-midia.ts ausente ou link simbólico: gere o pacote com empacotar.sh."
: "${RENDER_VPS_SECRET:?defina RENDER_VPS_SECRET (o mesmo da Vercel)}"
: "${RETORNO_ORIGENS:?defina RETORNO_ORIGENS (origens https do site, separadas por vírgula)}"
[ "${#RENDER_VPS_SECRET}" -ge 32 ] || falhar "RENDER_VPS_SECRET precisa ter pelo menos 32 caracteres."
CONCORRENCIA="${CONCORRENCIA:-1}"
FILA_MAX="${FILA_MAX:-30}"

passo "Pacotes (Docker e firewall)"
export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  apt-get update -q
  apt-get install -y -q docker.io docker-compose-v2 ufw curl
fi
command -v ufw >/dev/null 2>&1 || apt-get install -y -q ufw
command -v curl >/dev/null 2>&1 || apt-get install -y -q curl
systemctl enable --now docker >/dev/null

passo "Firewall: só SSH, 80 e 443"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw status | grep -q "Status: active" || ufw --force enable >/dev/null
ufw status | sed -n '1,8p'

passo "Swap de 2 GB (o render de vídeo 4K usa memória)"
if ! swapon --show | grep -q .; then
  [ -f /swapfile ] || { fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null; }
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon --show

passo "Domínio"
if [ -z "${DOMINIO:-}" ]; then
  IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") print $(i + 1)}')"
  [ -n "$IP" ] || IP="$(curl -4 -fsS https://api.ipify.org)"
  [ -n "$IP" ] || falhar "não achei o IP público; passe DOMINIO=..."
  DOMINIO="${IP//./-}.sslip.io"
fi
echo "$DOMINIO"

passo "Arquivos em $DESTINO"
mkdir -p "$DESTINO"
# Copia tudo menos o .env (que é escrito abaixo).
tar -C "$ORIGEM" --exclude=./.env -cf - . | tar -C "$DESTINO" -xf -
chmod 755 "$DESTINO"

umask 077
NOVO_ENV="$(mktemp)"
cat > "$NOVO_ENV" <<EOF
RENDER_VPS_SECRET=${RENDER_VPS_SECRET}
RETORNO_ORIGENS=${RETORNO_ORIGENS}
CONCORRENCIA=${CONCORRENCIA}
FILA_MAX=${FILA_MAX}
DOMINIO=${DOMINIO}
EOF
if ! cmp -s "$NOVO_ENV" "$DESTINO/.env" 2>/dev/null; then
  mv "$NOVO_ENV" "$DESTINO/.env"
  echo ".env atualizado (segredo não impresso)."
else
  rm -f "$NOVO_ENV"
  echo ".env sem mudança."
fi
chmod 600 "$DESTINO/.env"

passo "Construindo e subindo (render + Caddy)"
cd "$DESTINO"
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null || true

passo "Conferindo https://$DOMINIO/saude (o primeiro certificado leva até 1 min)"
for i in $(seq 1 40); do
  if SAUDE="$(curl -fsS --max-time 5 "https://$DOMINIO/saude" 2>/dev/null)"; then
    echo "$SAUDE"
    echo
    echo "Pronto. Na Vercel (Production e Preview):"
    echo "  RENDER_VPS_URL=https://$DOMINIO"
    echo "  RENDER_VPS_SECRET=<o mesmo segredo usado aqui>"
    exit 0
  fi
  sleep 3
done
echo "Não respondeu ainda. Veja: cd $DESTINO && docker compose ps && docker compose logs --tail=50" >&2
exit 1
