# Servidor de render do vozel.ai: Node 24 (roda o TypeScript direto) + ffmpeg do Debian (com libass, loudnorm, x264).
FROM node:24-bookworm-slim

# Rodada 18 (B-roll): o Chrome do HyperFrames precisa destas bibliotecas (Debian bookworm). O render de hoje continua sendo só o ffmpeg.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates tesseract-ocr tesseract-ocr-por \
    fonts-liberation libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libxshmfence1 \
  && rm -rf /var/lib/apt/lists/*

# A imagem só sai se o ffmpeg tiver o que o render usa: legenda (ass), volume (loudnorm), silêncio, punch-in (zoompan,
# Rodada 14B; o degrau do enquadre no corte com gte/lt, Rodada 15), H.264, AAC e MP3.
RUN ffmpeg -hide_banner -filters | grep -q " ass " \
  && ffmpeg -hide_banner -filters | grep -q " zoompan " \
  && ffmpeg -hide_banner -filters | grep -q " loudnorm " \
  && ffmpeg -hide_banner -filters | grep -q " silencedetect " \
  && ffmpeg -hide_banner -encoders | grep -q " libx264 " \
  && ffmpeg -hide_banner -encoders | grep -q " aac " \
  && ffmpeg -hide_banner -encoders | grep -q " libmp3lame " \
  && ffmpeg -hide_banner -loglevel error -f lavfi -i color=s=64x64:d=0.2 -vf "zoompan=z='1+0.1*clip(it/0.1\,0\,1)+0.1*gte(it\,0.1)*lt(it\,0.15)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=64x64:fps=30" -f null -

# Rodada 18: o HyperFrames, na versão fixa (a saída muda de pixel entre versões), sem telemetria. Se a instalação falhar (rede), a imagem sai mesmo assim e o servidor
# não declara o recurso "hyperframes": o vídeo de hoje segue funcionando. Quem decide é o render de teste que o servidor faz na subida (conferirHyperframes).
RUN npm install -g hyperframes@0.8.140 \
  && (hyperframes telemetry disable || true) \
  || echo "[aviso] HyperFrames não instalado: o recurso hyperframes ficará desligado."

WORKDIR /app
COPY app/ /app/
# Rodada 22: o detector de rosto (YuNet em ONNX, rodado por onnxruntime-node, só CPU, binário pronto para Linux x64/arm64). O modelo (app/yunet.onnx, 230 KB, MIT) vem no pacote.
# Se a instalação falhar (rede), a imagem sai mesmo assim e o /saude não declara o recurso "rosto" (o servidor confere a biblioteca e o modelo na subida).
RUN (cd /app && npm install --omit=dev --no-audit --no-fund) \
  || echo "[aviso] onnxruntime-node não instalado: o recurso rosto ficará desligado."

ENV NODE_ENV=production PORTA=8080 FONTES_DIR=/app/fontes DO_NOT_TRACK=1
USER node
# O Chrome do HyperFrames (chrome-headless-shell, cerca de 150 MB) fica no cache do usuário node.
RUN (hyperframes browser ensure || echo "[aviso] Chrome do HyperFrames não instalado: o recurso hyperframes ficará desligado.")
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:8080/saude').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "servidor.ts"]
