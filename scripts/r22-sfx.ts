// Rodada 22, banca 13 (Bruno: "efeitos sonoros discretos opcionais, o founder liga e desliga"): a camada de SFX é SEPARADA do vídeo. Gera F-sfx.mp4 a partir do F.mp4 (vídeo copiado, só o áudio é remixado) com um "pop" curto na
// entrada de cada elemento, um "whoosh" suave na entrada de cada imagem e no jump cut; o F.mp4 fica sem efeito. Sons sintetizados pelo ffmpeg (sem arquivo de terceiros), volume baixo (-24 dB o pop, -26 o whoosh).
// Também grava sfx.json com os instantes (o produto pode ligar/desligar a camada e remixar). Sem API, sem custo.
//   R22_DADOS=<repo principal> npx tsx --tsconfig tsconfig.json scripts/r22-sfx.ts [pasta-do-lote] [--so slug,slug]
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";

const D = process.env.R22_DADOS ?? "/Users/brunoarantes/Hackton-Ai/social.Ai-1";
const lote = path.join(D, "data/qualidade/r22", process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "banca-imagens-13");
const so = process.argv.includes("--so") ? process.argv[process.argv.indexOf("--so") + 1].split(",") : null;
const sons = path.join(D, "data/qualidade/r22/sfx");
const ff = caminhoFfmpeg();
const sh = (args: string[]) => execFileSync(ff, ["-hide_banner", "-loglevel", "error", "-y", ...args]);

function sintetizar() {
  mkdirSync(sons, { recursive: true });
  // pop: seno de 1,1 kHz com queda rápida (100 ms)
  sh(["-f", "lavfi", "-i", "sine=f=1100:d=0.12", "-af", "afade=t=in:d=0.004,afade=t=out:st=0.02:d=0.1,volume=-24dB", path.join(sons, "pop.wav")]);
  // whoosh: ruído rosa filtrado, sobe e desce em 260 ms
  sh(["-f", "lavfi", "-i", "anoisesrc=d=0.26:c=pink:a=0.6:r=44100", "-af", "highpass=f=500,lowpass=f=4200,afade=t=in:d=0.12,afade=t=out:st=0.12:d=0.14,volume=-26dB", path.join(sons, "whoosh.wav")]);
}

function eventosDe(dir: string): { t: number; som: "pop" | "whoosh"; quem: string }[] {
  const ev: { t: number; som: "pop" | "whoosh"; quem: string }[] = [];
  const b = existsSync(path.join(dir, "broll.json")) ? JSON.parse(readFileSync(path.join(dir, "broll.json"), "utf8")) : {};
  for (const e of (b.elementos ?? []) as { ini_ms: number; elemento: { modelo: string; texto?: string } }[]) ev.push({ t: e.ini_ms, som: "pop", quem: `${e.elemento.modelo} ${e.elemento.texto ?? ""}`.trim() });
  for (const i of (b.insercoes ?? []) as { ini_ms: number; palavra?: string }[]) ev.push({ t: i.ini_ms, som: "whoosh", quem: `imagem ${i.palavra ?? ""}`.trim() });
  const jc = existsSync(path.join(dir, "jump-cuts.json")) ? (JSON.parse(readFileSync(path.join(dir, "jump-cuts.json"), "utf8")) as { ini_ms: number }[]) : [];
  for (const s of jc) ev.push({ t: s.ini_ms, som: "whoosh", quem: "jump cut" });
  // sem som em cima de outro a menos de 120 ms
  ev.sort((a, b) => a.t - b.t);
  return ev.filter((e, i) => i === 0 || e.t - ev[i - 1].t >= 120).slice(0, 60);
}

sintetizar();
for (const slug of readdirSync(path.join(lote, "V"))) {
  if (so && !so.includes(slug)) continue;
  const dir = path.join(lote, "V", slug);
  const f = path.join(dir, "F.mp4");
  if (!existsSync(f)) continue;
  const ev = eventosDe(dir);
  writeFileSync(path.join(dir, "sfx.json"), JSON.stringify({ volume_db: { pop: -24, whoosh: -26 }, eventos: ev }, null, 1));
  if (!ev.length) { console.log(`${slug.slice(0, 24)}: sem eventos`); continue; }
  const entradas = ev.flatMap((e) => ["-i", path.join(sons, `${e.som}.wav`)]);
  const filtros = ev.map((e, i) => `[${i + 1}:a]adelay=${e.t}|${e.t}[s${i}]`).join(";");
  const mix = `[0:a]${ev.map((_, i) => `[s${i}]`).join("")}amix=inputs=${ev.length + 1}:normalize=0:duration=first[a]`;
  sh(["-i", f, ...entradas, "-filter_complex", `${filtros};${mix}`, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", path.join(dir, "F-sfx.mp4")]);
  console.log(`${slug.slice(0, 24)}: F-sfx.mp4 com ${ev.filter((e) => e.som === "pop").length} pops e ${ev.filter((e) => e.som === "whoosh").length} whooshes`);
}
