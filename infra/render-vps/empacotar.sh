#!/usr/bin/env bash
# Gera build/render-vps.tgz para mandar ao VPS: o servidor, o tarefa-midia.ts do site e as fontes (os links simbólicos
# de app/ viram arquivos de verdade), o Dockerfile, o compose, o Caddyfile e o instalar.sh. Rode no repositório.
set -euo pipefail
# Sem os arquivos ._ de metadados do macOS dentro do pacote.
export COPYFILE_DISABLE=1
cd "$(dirname "${BASH_SOURCE[0]}")"

[ -e app/tarefa-midia.ts ] && [ -d app/fontes ] || { echo "ERRO: app/tarefa-midia.ts ou app/fontes não encontrados." >&2; exit 1; }
# Rodada 14B: as letras do gancho no estilo do viral (estilos-edicao.ts FONTE_DO_ESTILO) e as da marca (tarefas.ts
# FAMILIAS_VIDEO) precisam ir no pacote; sem elas o libass cai numa fonte qualquer, em silêncio. Rodada 15: os pares de
# fonte da arte (estilos-edicao.ts TITULO_DO_PAR).
for f in Anton-400 Oswald-400 Oswald-700 Caveat-500 Caveat-700 CaveatBrush-400 CourierPrime-400 CourierPrime-700 \
  PlayfairDisplay-700 SourceSerif4-400 SourceSerif4-700 Fraunces-800 BricolageGrotesque-800 Unbounded-600 DMSerifDisplay-400 \
  Montserrat-500 Montserrat-800 Montserrat-900 Inter-400 Inter-500 Inter-700 Inter-800 PlusJakartaSans-800 Syne-500 SpaceMono-700 \
  BarlowCondensed-700 BarlowCondensed-800 SchibstedGrotesk-700 SchibstedGrotesk-800 Newsreader-500 InstrumentSerif-400 \
  InstrumentSans-400 InstrumentSans-600; do
  [ -f "app/fontes/$f.ttf" ] || { echo "ERRO: falta a fonte app/fontes/$f.ttf (assets/fonts)." >&2; exit 1; }
done
# O contrato novo (zoompan com rampa, amostra_ms, /saude com os recursos e, na Rodada 15, o enquadre que troca no
# corte, "zoom-seco") tem de estar no tarefa-midia.ts do pacote.
# Cada recurso que o site pode pedir ao servidor tem de estar na lista RECURSOS_MIDIA do pacote (a lista cresce a cada rodada; conferir um por um evita abortar por ordem ou por recurso novo).
LISTA=$(grep -E '^export const RECURSOS_MIDIA = ' app/tarefa-midia.ts || true)
[ -n "$LISTA" ] || { echo "ERRO: app/tarefa-midia.ts sem RECURSOS_MIDIA." >&2; exit 1; }
for r in zooms amostra fontes-r14b zoom-seco fontes-r15 hyperframes musica rosto; do
  case "$LISTA" in *"\"$r\""*) ;; *) echo "ERRO: app/tarefa-midia.ts sem o recurso \"$r\" em RECURSOS_MIDIA (Rodadas 14B a 22)." >&2; exit 1 ;; esac
done
# Rodada 18: o gsap que a composição do B-roll carrega (o HyperFrames renderiza sem rede).
[ -f app/broll/elementos.ts ] || { echo "ERRO: falta app/broll/elementos.ts (link para src/lib/video/broll/elementos.ts, importado pelo tarefa-midia.ts)." >&2; exit 1; }
[ -s app/vendor/gsap.min.js ] || { echo "ERRO: falta app/vendor/gsap.min.js (npm i gsap no repositório)." >&2; exit 1; }
# Rodada 22: o detector de rosto (rosto-onnx.ts) e o modelo dele (yunet.onnx, 230 KB) vão no pacote; o onnxruntime-node entra por app/package.json (npm install na imagem).
[ -e app/rosto-onnx.ts ] && [ -s app/yunet.onnx ] || { echo "ERRO: falta app/rosto-onnx.ts ou app/yunet.onnx (links para src/lib/video/rosto-onnx.ts e tools/rosto-onnx/yunet.onnx)." >&2; exit 1; }
mkdir -p build
# -h segue os links simbólicos (tarefa-midia.ts e fontes).
tar -czhf build/render-vps.tgz app Dockerfile .dockerignore compose.yaml Caddyfile instalar.sh README.md
echo "build/render-vps.tgz ($(du -h build/render-vps.tgz | cut -f1), $(tar -tzf build/render-vps.tgz | grep -c '^app/fontes/.*\.ttf$') fontes)"
echo
echo "No VPS (como root):"
echo "  scp infra/render-vps/build/render-vps.tgz root@<IP>:/root/"
echo "  ssh root@<IP> 'rm -rf /root/render-vps && mkdir -p /root/render-vps && tar -xzf /root/render-vps.tgz -C /root/render-vps \\"
echo "    && RENDER_VPS_SECRET=<segredo> RETORNO_ORIGENS=https://vozel.ai,https://<preview>.vercel.app bash /root/render-vps/instalar.sh'"
echo "Depois: curl -s https://<dominio>/saude deve mostrar \"contrato\":2 e \"recursos\":[\"zooms\",\"amostra\",\"fontes-r14b\",\"zoom-seco\",\"fontes-r15\",\"hyperframes\",\"musica\",\"rosto\"] (\"rosto\" só se o detector de rosto passa no teste da subida, e \"rosto_faltam\" diz o que falta; \"hyperframes\" só depois do render de teste da subida, uns 10 s; se faltar, \"hyperframes_faltam\" diz o que). Antes de testar a música: subir os 15 MP3 ao R2 (banco/musica/) e conferir \"musica\" aqui no /saude."
