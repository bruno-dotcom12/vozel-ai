// Mede a transcrição de vídeo com tempo por palavra (src/lib/video/transcricao.ts) em fala real em português.
// Uso: npx tsx scripts/medir-transcricao-video.ts [video-ou-audio ...]
// Sem argumentos: um Reels real da pasta .teste-video (sem texto de referência, só conferência a olho) e um áudio
// de ~40 s gerado pelo `say -v Luciana` do macOS (voz sintética pt-BR) com texto conhecido, para o WER.
// Roda os provedores que tiverem chave no .env.local (nada é impresso dele). Para antes se o custo estimado
// passar de US$ 0,10.
import { execFileSync } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { PROVEDORES_TRANSCRICAO_VIDEO, type Palavra, type ProvedorTranscricaoVideo } from "../src/lib/video/contrato";
import { caminhoFfprobe, PRECO_MINUTO_USD, transcreverVideo } from "../src/lib/video/transcricao";

const TETO_USD = 0.1;

const REFERENCIA =
  "Quando eu abri a minha primeira loja, eu achava que o problema era o preço. Passei meses baixando a margem e " +
  "nada mudava. Um dia uma cliente me disse que nunca tinha ouvido falar da gente, mesmo morando na mesma rua. " +
  "Foi aí que eu entendi que ninguém compra o que não conhece. Comecei a gravar vídeos curtos contando os " +
  "bastidores, mostrando como a gente escolhe cada fornecedor e por que a entrega demora um pouco mais. Em poucas " +
  "semanas o movimento mudou. Hoje metade dos pedidos chega pelo Instagram, e a maioria das pessoas fala que " +
  "confiou na marca por causa das histórias.";

/** Reels de saúde em pt-BR, 46 s de fala para a câmera. */
const REELS_PADRAO = ".teste-video/17974111941082060/video.mp4";

function normalizar(t: string): string[] {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ").split(/\s+/).filter(Boolean);
}

/** WER por distância de edição entre palavras (sem acento, sem pontuação, minúsculas). */
function wer(referencia: string, hipotese: string): number {
  const r = normalizar(referencia);
  const h = normalizar(hipotese);
  let ant = Array.from({ length: h.length + 1 }, (_, j) => j);
  for (let i = 1; i <= r.length; i++) {
    const atual = [i];
    for (let j = 1; j <= h.length; j++) {
      atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
    }
    ant = atual;
  }
  return r.length ? ant[h.length] / r.length : 0;
}

function trecho(palavras: Palavra[], de: number, n = 8): string {
  const s = palavras.slice(de, de + n);
  if (!s.length) return "";
  const t = (ms: number) => (ms / 1000).toFixed(2);
  return `[${t(s[0].ini_ms)}s-${t(s.at(-1)!.fim_ms)}s] ${s.map((p) => `${p.texto}(${t(p.ini_ms)})`).join(" ")}`;
}

function duracao(arquivo: string): number {
  const s = execFileSync(caminhoFfprobe(), ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", arquivo]).toString();
  return Number.parseFloat(s.trim()) || 0;
}

async function main() {
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  const provedores = PROVEDORES_TRANSCRICAO_VIDEO.filter((p) => (p === "whisper-1" ? process.env.OPENAI_API_KEY : process.env.ELEVENLABS_API_KEY));
  const faltando = PROVEDORES_TRANSCRICAO_VIDEO.filter((p) => !provedores.includes(p));
  if (faltando.length) console.log(`sem chave (pulando): ${faltando.join(", ")}`);
  if (!provedores.length) throw new Error("Nenhuma chave de transcrição no ambiente.");

  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), "vozel-medir-"));
  const casos: { nome: string; arquivo: string; referencia?: string }[] = [];
  const args = process.argv.slice(2);
  if (args.length) {
    for (const a of args) casos.push({ nome: path.basename(a), arquivo: path.resolve(a) });
  } else {
    if (existsSync(REELS_PADRAO)) casos.push({ nome: "Reels real (pt-BR)", arquivo: path.resolve(REELS_PADRAO) });
    const sintetico = path.join(pasta, "luciana.aiff");
    execFileSync("say", ["-v", "Luciana", "-r", "165", "-o", sintetico, REFERENCIA]);
    casos.push({ nome: "voz sintética (say -v Luciana)", arquivo: sintetico, referencia: REFERENCIA });
  }

  // Custo estimado antes de chamar qualquer provedor.
  const precoMin = (p: ProvedorTranscricaoVideo) => (p === "whisper-1" ? PRECO_MINUTO_USD["whisper-1"] : PRECO_MINUTO_USD.scribe);
  const estimado = casos.reduce((s, c) => s + provedores.reduce((t, p) => t + (duracao(c.arquivo) / 60) * precoMin(p), 0), 0);
  console.log(`custo estimado: US$ ${estimado.toFixed(4)}`);
  if (estimado > TETO_USD) throw new Error(`Custo estimado passa de US$ ${TETO_USD}.`);

  let total = 0;
  try {
    for (const c of casos) {
      console.log(`\n=== ${c.nome}`);
      for (const p of provedores) {
        const r = await transcreverVideo(c.arquivo, { provedor: p, termos: ["Instagram"] });
        total += r.custo_usd;
        const ps = r.transcricao.palavras;
        const invertidas = ps.filter((w, i) => w.fim_ms < w.ini_ms || (i > 0 && w.ini_ms < ps[i - 1].ini_ms)).length;
        const semDuracao = ps.filter((w) => w.fim_ms === w.ini_ms).length;
        console.log(
          `${p} (${r.modelo}): duração ${r.duracao_s.toFixed(1)}s, áudio ${(r.bytes_audio / 1024).toFixed(0)} KB, ` +
            `custo US$ ${r.custo_usd.toFixed(5)}, extração ${r.ms_extracao} ms, transcrição ${r.ms_transcricao} ms, ` +
            `${ps.length} palavras (${invertidas} fora de ordem, ${semDuracao} com duração zero), ` +
            `última palavra termina em ${((ps.at(-1)?.fim_ms ?? 0) / 1000).toFixed(2)}s`,
        );
        if (c.referencia) console.log(`  WER: ${(wer(c.referencia, r.transcricao.texto) * 100).toFixed(1)}%`);
        for (const de of [0, Math.floor(ps.length / 2), Math.max(0, ps.length - 8)]) console.log(`  ${trecho(ps, de)}`);
      }
    }
  } finally {
    await fs.rm(pasta, { recursive: true, force: true });
  }
  console.log(`\ncusto total: US$ ${total.toFixed(5)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
