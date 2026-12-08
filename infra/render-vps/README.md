# Render server (VPS)

Generates the final video and extracts the audio from uploaded videos, outside Vercel. Decision from Round 7 (made by the founder): ffmpeg runs
on a dedicated VPS (Hetzner, Ubuntu 24.04).

## How it works

1. The site sends the task to `POST https://<vps>/tarefas`, signed with HMAC (`RENDER_VPS_SECRET`, header
   `x-vozel-assinatura`). The task carries signed R2 links to read the original and write the result.
2. The VPS responds 202 and puts the task in a queue. `CONCORRENCIA` (1 or 2) sets how many run at the same time, and
   `FILA_MAX` how many can wait. With a full queue, it responds 429.
3. When finished, it notifies the site at `/api/render/pronto`, also signed. The notice carries the time spent, the time in the queue and,
   on failure, a short message for the screen. The site changes the video state as usual: `transcrevendo` becomes
   `editando`/`pronto`, and `renderizando` becomes `renderizado` or `erro`.

There are two task types:

- **`audio`**: extracts mono audio (16 kHz), finds the silences and measures the energy every 20 ms. The site transcribes and does
  the automatic edit.
- **`render`**: generates the 1080x1920 MP4 with captions (the .ass file comes ready from the site) at -14 LUFS, plus the cover.

The ffmpeg logic lives in `src/lib/video/tarefa-midia.ts`, the same as the site's local mode. `app/tarefa-midia.ts` and
`app/fontes` are symbolic links to that file and to `assets/fonts`; `empacotar.sh` turns them into regular files.

Security:

- The VPS only reads and writes to `*.r2.cloudflarestorage.com` (`HOSTS_ARQUIVOS`).
- It only sends the notice to the origins in `RETORNO_ORIGENS`.
- It rejects a signature older than 5 min.
- The log does not store links, captions or secrets.

## Install or update

In the repository:

```bash
bash infra/render-vps/empacotar.sh
scp infra/render-vps/build/render-vps.tgz root@<IP>:/root/
ssh root@<IP> 'rm -rf /root/render-vps && mkdir -p /root/render-vps && tar -xzf /root/render-vps.tgz -C /root/render-vps \
  && RENDER_VPS_SECRET=<segredo> RETORNO_ORIGENS=https://vozel.ai,https://<preview>.vercel.app bash /root/render-vps/instalar.sh'
```

`instalar.sh` can be rerun as many times as needed. It:

- installs Docker and ufw (opens only 22, 80 and 443);
- creates 2 GB of swap;
- copies the files to `/opt/vozel-render`;
- writes the `.env` (chmod 600);
- brings up the render service and Caddy with `docker compose`.

HTTPS comes up on its own at `<ip-with-dashes>.sslip.io`. With your own domain, pass `DOMINIO=render.vozel.ai` (point the DNS
at the IP first).

At the end, the script prints the `RENDER_VPS_URL` for Vercel. Use the same `RENDER_VPS_SECRET` on both sides. Generate the
secret with `openssl rand -hex 32`.

## Reinstall for Round 14B (zoom, 10 s sample and new fonts)

The VPS installed on 09/30 has the Round 7 contract. Until it is reinstalled, the site reads `/saude`, does not find the new
features and degrades on its own: the render comes out without punch-in, the hook uses a similar font the VPS already has (Anton and
Oswald become Montserrat; Caveat becomes Inter; Courier Prime becomes Space Mono; Playfair Display becomes DM Serif Display) and
the 10 s sample is not requested. Nothing breaks.

The new package carries:

- `tarefa-midia.ts` with the zoompan (4-frame ramp, the scale of each zoom) and `amostra_ms`;
- `servidor.ts` with `contrato: 2` and `recursos: ["zooms", "amostra", "fontes-r14b"]` in `/saude`;
- 52 fonts, including Anton, Oswald, Caveat, Caveat Brush, Courier Prime, Playfair Display, Source Serif 4, Fraunces,
  Bricolage Grotesque and Unbounded (`empacotar.sh` stops with an error if any is missing);
- the Dockerfile, which only builds the image if Debian's ffmpeg can run zoompan with the time variable.

On the Mac, in the repository folder (with the branch already on main):

```bash
bash infra/render-vps/empacotar.sh
scp infra/render-vps/build/render-vps.tgz root@<IP>:/root/
ssh root@<IP> 'rm -rf /root/render-vps && mkdir -p /root/render-vps && tar -xzf /root/render-vps.tgz -C /root/render-vps \
  && RENDER_VPS_SECRET=<o mesmo da Vercel> RETORNO_ORIGENS=https://vozel.ai,https://<preview>.vercel.app bash /root/render-vps/instalar.sh'
curl -s https://<dominio>/saude
```

`/saude` must show `"contrato":2` and `"recursos":["zooms","amostra","fontes-r14b"]`. The site caches `/saude`
for 5 minutes: after that, new renders come out with zoom and with the viral fonts. `<IP>`, `<dominio>` and the
secret are the ones from the 09/30 installation (Vercel's `RENDER_VPS_URL` is the domain).

## Reinstall for Round 15 (framing that switches on the cut)

The Round 15 package includes everything 14B brought (zoom, 10 s sample, new fonts) plus the `zoom-seco` feature: the
framing alternates between the wide and the tight shot on the frame of each speech cut, with no ramp. A VPS without the
feature does a short ramp at the same point (nothing breaks). It also adds `fontes-r15`: the fonts for the art's font pairs
(Barlow Condensed, Schibsted Grotesk, Newsreader, Instrument Serif, Instrument Sans); without it, the site sends a similar font
the VPS has. `/saude` still reports `"contrato":2`.

Step by step (the founder runs this; `<IP>`, `<dominio>` and the secret are the ones from the 09/30 installation):

1. On the Mac, in the repository folder, with the round's branch:
   `bash infra/render-vps/empacotar.sh`
   It must end with `build/render-vps.tgz (… 62 fontes)`. If it reports a missing font or RECURSOS_MIDIA, stop.
2. Send the package: `scp infra/render-vps/build/render-vps.tgz root@<IP>:/root/`
3. Install (the same `RENDER_VPS_SECRET` as Vercel; `instalar.sh` can be rerun safely):

   ```bash
   ssh root@<IP> 'rm -rf /root/render-vps && mkdir -p /root/render-vps && tar -xzf /root/render-vps.tgz -C /root/render-vps \
     && RENDER_VPS_SECRET=<o mesmo da Vercel> RETORNO_ORIGENS=https://vozel.ai,https://<preview>.vercel.app bash /root/render-vps/instalar.sh'
   ```

   Docker rebuilds the image and only accepts it if Debian's ffmpeg can run zoompan with both a ramp and a step.
4. Check: `curl -s https://<dominio>/saude` shows `"ok":true`, `"faltam":[]`, `"contrato":2` and
   `"recursos":["zooms","amostra","fontes-r14b","zoom-seco","fontes-r15"]`.
5. Wait 5 minutes (the site caches `/saude`) and request a 10 s sample on the video screen ("Ver amostra de 10 s").
   If something goes wrong: `cd /opt/vozel-render && docker compose logs -f render`.

## Reinstall for Round 18 (B-roll with HyperFrames)

The Round 18 package includes everything 14B and 15 brought plus the `hyperframes` feature: images (the founder's library or AI scenes) that come in over the speech, through a short MP4 that
HyperFrames draws and ffmpeg overlays on the video (before the captions). The Dockerfile installs HyperFrames at the pinned version 0.8.140, turns off its telemetry and downloads headless Chrome
(about 150 MB) for the `node` user. A VPS without the feature never receives B-roll: the site reads `/saude`, does not see `"hyperframes"` and sends the video as it does today (nothing breaks).

The server only declares `hyperframes` in `/saude` after checking, at startup, that the CLI exists, that Chrome exists and that a 1 s test render works. If the HyperFrames installation fails while
building the image (network, for example), the image is still produced and `/saude` shows `"hyperframes_faltam":[...]` instead of the feature.

Step by step (the founder runs this; `<IP>`, `<dominio>` and the secret are the ones from the 09/30 installation):

1. On the Mac, in the repository folder, with the round's branch:
   `bash infra/render-vps/empacotar.sh`
   It must end with `build/render-vps.tgz (… fontes)`. If it reports RECURSOS_MIDIA or a missing `gsap.min.js`, stop.
2. Send the package: `scp infra/render-vps/build/render-vps.tgz root@<IP>:/root/`
3. Install (the same `RENDER_VPS_SECRET` as Vercel; `instalar.sh` can be rerun safely):

   ```bash
   ssh root@<IP> 'rm -rf /root/render-vps && mkdir -p /root/render-vps && tar -xzf /root/render-vps.tgz -C /root/render-vps \
     && RENDER_VPS_SECRET=<o mesmo da Vercel> RETORNO_ORIGENS=https://vozel.ai,https://<preview>.vercel.app bash /root/render-vps/instalar.sh'
   ```

   Building the image takes a few minutes longer (Chrome libraries, HyperFrames and Chrome).
4. Check: `curl -s https://<dominio>/saude` shows `"ok":true`, `"contrato":2`, `"hyperframes":"0.8.140"` and
   `"recursos":["zooms","amostra","fontes-r14b","zoom-seco","fontes-r15","hyperframes"]`. On the first check, right after startup, `/saude` waits up to 3 s for the HyperFrames test.
5. Wait 5 minutes (the site caches `/saude`).
5b. Round 22, `rosto` (face) feature: the per-frame face detector (YuNet in ONNX, CPU only, no GPU; onnxruntime-node and the 230 KB model, both MIT) replaces Apple Vision, which only exists on the Mac. The server
   only declares `"rosto"` in `/saude` after loading the library and the model and passing a black image through the test; if something is missing, `/saude` shows `"rosto_faltam":[...]` and the site does not send work that depends on faces.
6. If `hyperframes_faltam` appears: `cd /opt/vozel-render && docker compose logs render | head -60` and `docker compose exec render hyperframes doctor`.

**Time and memory.** On the Mac (M2), a 27 s video with 4 images of 2.5 s took 36 s in total (HyperFrames 23 s + ffmpeg 13 s; today's video takes 12 s). HyperFrames costs about 2.5 s fixed plus 2 s per second
of B-roll, and runs with 1 worker. On the VPS expect 2 to 3 times that (shared CPU): 1 to 2 minutes more per video in the style with the most images, less in the others. Estimate, not yet measured: Chrome uses about 1 GB of memory
while it runs (there is 2 GB of swap); the server queue is unchanged. The real VPS number comes from the log of the first task (`docker compose logs render`): note it down and adjust the deadline if needed.

## Operating

- Health: `curl https://<dominio>/saude` shows ffmpeg, what is missing, the queue and the running tasks.
- Logs: `cd /opt/vozel-render && docker compose logs -f render`.
- Restart: `docker compose restart render`. Tasks that were in the queue are lost; after 20 min, the site
  shows them as an error and the founder asks again.
- Without `RENDER_VPS_URL` on Vercel, the site uses local mode (the machine's ffmpeg). Local mode is for development;
  Vercel has no ffmpeg.

## OCR (R22)
The on-frame text check uses `tesseract`. The image installs `tesseract-ocr` and `tesseract-ocr-por` (Dockerfile); on a manual install, `apt-get install tesseract-ocr tesseract-ocr-por`.
