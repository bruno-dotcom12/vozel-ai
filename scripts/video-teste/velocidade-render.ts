// Velocidade do render (Rodada 7, antes do deploy): o render de hoje contra variantes mais rápidas, no mesmo 4K, com
// tempo E qualidade. Qualidade: VMAF, SSIM e PSNR de cada saída contra uma referência cara (lanczos, preset slow,
// crf 16) com os mesmos cortes e a mesma legenda. Tudo local, com o ffmpeg do projeto; --threads imita os 4 vCPU do
// VPS (Hetzner CX33). Tempo: CPU (usuário + sistema, pelo /usr/bin/time), que não muda com a máquina ocupada por outros
// processos; o relógio vai junto só como referência. Não usa rede nem IA.
//
//   npx tsx --tsconfig tsconfig.json scripts/video-teste/velocidade-render.ts "video-teste/IMG_2614 2.MOV" [--threads 4] [--so atual,rapido]
import { execFile } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import type { EdicaoVideo, Transcricao } from "../../src/lib/video/contrato";
import { legendaAss } from "../../src/lib/video/legenda";
import { argumentosRender, binarioFfmpeg, lerDuracao } from "../../src/lib/video/tarefa-midia";

const rodar = promisify(execFile);
const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };

/** Variante: troca opções de entrada, a escala e o encoder sobre os argumentos do render de hoje. */
interface Variante {
  nome: string;
  entrada?: string[];
  escala?: string;
  preset?: string;
  crf?: string;
}

const VARIANTES: Variante[] = [
  { nome: "atual" },
  { nome: "sem-deblock", entrada: ["-skip_loop_filter", "all"] },
  { nome: "escala-bilinear", escala: "bilinear" },
  { nome: "superfast", preset: "superfast" },
  { nome: "deblock+bilinear", entrada: ["-skip_loop_filter", "all"], escala: "bilinear" },
  { nome: "deblock+bilinear+superfast", entrada: ["-skip_loop_filter", "all"], escala: "bilinear", preset: "superfast", crf: "23" },
  { nome: "ultrafast", entrada: ["-skip_loop_filter", "all"], escala: "bilinear", preset: "ultrafast", crf: "23" },
];

function aplicar(base: string[], v: Variante, threads: string): string[] {
  const a = [...base];
  const i = a.indexOf("-i");
  a.splice(i, 0, "-threads", threads, ...(v.entrada ?? []));
  const fc = a.indexOf("-filter_complex");
  if (v.escala) a[fc + 1] = a[fc + 1].replace(/(scale=\d+:\d+:force_original_aspect_ratio=increase)/, `$1:flags=${v.escala}`);
  if (v.preset) a[a.indexOf("-preset") + 1] = v.preset;
  if (v.crf) a[a.indexOf("-crf") + 1] = v.crf;
  // Threads do encoder e dos filtros também presos ao número do VPS.
  a.splice(a.indexOf("-c:v"), 0, "-filter_threads", threads, "-threads", threads);
  return a;
}

async function main() {
  const entrada = process.argv[2];
  if (!entrada) throw new Error("Passe o caminho do vídeo.");
  const threads = arg("--threads") ?? "4";
  const so = arg("--so")?.split(",");
  const bin = binarioFfmpeg();
  const pasta = path.join(".teste-video", "velocidade", path.basename(entrada).replace(/\W+/g, "_"));
  await mkdir(pasta, { recursive: true });

  const info = await rodar(bin, ["-hide_banner", "-i", entrada], { maxBuffer: 1 << 24 }).catch((e: { stderr: string }) => e);
  const duracao = Math.round((lerDuracao((info as { stderr: string }).stderr) ?? 47) * 1000);
  // Fala falsa (uma palavra a cada 450 ms) e três trechos com dois cortes, como uma edição automática comum.
  const palavras = Array.from({ length: Math.floor(duracao / 450) }, (_, k) => ({ texto: k % 7 === 0 ? "Clínica" : "palavra", ini_ms: k * 450, fim_ms: k * 450 + 380 }));
  const t: Transcricao = { provedor: "whisper-1", idioma: "pt", texto: palavras.map((p) => p.texto).join(" "), palavras };
  const d = duracao;
  const trechos = [{ ini_ms: 0, fim_ms: Math.round(d * 0.4) }, { ini_ms: Math.round(d * 0.4) + 800, fim_ms: Math.round(d * 0.8) }, { ini_ms: Math.round(d * 0.8) + 600, fim_ms: d - 100 }];
  const edicao: EdicaoVideo = {
    versao: 1, trechos, gancho_tela: { texto: "O erro que eu mais vejo", ini_ms: 0, fim_ms: 2500 },
    legenda: { estilo: "destaque", cor_destaque: "#FFD400", fonte: "Inter", palavras_por_bloco: 3, correcoes: [] },
    duracao_alvo_s: 90, capa: { quadro_ms: 1000, texto: "O erro" }, aparar: { inicio_ms: 0, fim_ms: d },
  };
  const ass = path.join(pasta, "legenda.ass");
  await writeFile(ass, legendaAss(edicao, t), "utf8");
  const fontes = path.join(process.cwd(), "assets", "fonts");
  const base = (saida: string) => argumentosRender({ entrada, ass, fontes, saida, trechos, remoto: false });

  // Referência cara, uma vez só.
  const ref = path.join(pasta, "referencia.mp4");
  if (!(await stat(ref).catch(() => null))) {
    console.log("referência (lanczos, slow, crf 16)...");
    await rodar(bin, aplicar(base(ref), { nome: "ref", escala: "lanczos", preset: "slow", crf: "16" }, "8"), { maxBuffer: 1 << 24 });
  }

  // Tempo: rodadas intercaladas (a máquina é compartilhada), mediana de cada variante. Qualidade: uma vez, à parte.
  const rodadas = Number(arg("--rodadas") ?? 3);
  const escolhidas = VARIANTES.filter((x) => !so || so.includes(x.nome));
  const tempos = new Map<string, number[]>();
  const relogio = new Map<string, number[]>();
  for (let r = 0; r < rodadas; r++) {
    for (const v of [...escolhidas].sort(() => Math.random() - 0.5)) {
      const saida = path.join(pasta, `${v.nome}.mp4`);
      const t0 = Date.now();
      const x = await rodar("/usr/bin/time", ["-p", bin, ...aplicar(base(saida), v, threads)], { maxBuffer: 1 << 24 });
      const cpu = Number(x.stderr.match(/user\s+([\d.]+)/)?.[1] ?? 0) + Number(x.stderr.match(/sys\s+([\d.]+)/)?.[1] ?? 0);
      tempos.set(v.nome, [...(tempos.get(v.nome) ?? []), cpu * 1000]);
      relogio.set(v.nome, [...(relogio.get(v.nome) ?? []), Date.now() - t0]);
      console.log(`rodada ${r + 1}: ${v.nome} CPU ${cpu.toFixed(1)} s, relógio ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
  }
  const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const tempoAtual = mediana(tempos.get("atual") ?? [0]);
  const linhas: string[] = [`Vídeo: ${entrada} (${(d / 1000).toFixed(1)} s), threads ${threads}, ${rodadas} rodadas (mediana)`, "", "| Variante | CPU | x atual | Relógio (máquina ocupada) | Tamanho | VMAF | SSIM | PSNR |", "|---|---|---|---|---|---|---|---|"];
  for (const v of escolhidas) {
    const saida = path.join(pasta, `${v.nome}.mp4`);
    const ms = mediana(tempos.get(v.nome)!);
    const q = await rodar(bin, ["-hide_banner", "-i", saida, "-i", ref, "-lavfi", "[0:v][1:v]libvmaf=n_subsample=3:n_threads=8;[0:v][1:v]ssim;[0:v][1:v]psnr", "-f", "null", "-"], { maxBuffer: 1 << 26 })
      .then((x) => x.stderr, (e: { stderr: string }) => e.stderr);
    const vmaf = q.match(/VMAF score: ([\d.]+)/)?.[1] ?? "-";
    const ssim = q.match(/SSIM .*All:([\d.]+)/)?.[1] ?? "-";
    const psnr = q.match(/PSNR .*average:([\d.]+)/)?.[1] ?? "-";
    const mb = ((await stat(saida)).size / 1e6).toFixed(1);
    linhas.push(`| ${v.nome} | ${(ms / 1000).toFixed(1)} s | ${tempoAtual ? (tempoAtual / ms).toFixed(2) : "-"}x | ${(mediana(relogio.get(v.nome)!) / 1000).toFixed(1)} s | ${mb} MB | ${Number(vmaf).toFixed(2)} | ${ssim} | ${Number(psnr).toFixed(2)} |`);
    console.log(linhas.at(-1));
  }
  await writeFile(path.join(pasta, `RESULTADO-t${threads}.md`), linhas.join("\n") + "\n");
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
