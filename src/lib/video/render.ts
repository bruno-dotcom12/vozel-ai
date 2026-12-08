// Render local (scripts e testes): o mesmo ffmpeg das tarefas do VPS (./tarefa-midia), com o arquivo devolvido em
// memória em vez de gravado no R2. O site não chama isto: ele manda a tarefa para o VPS (ou o modo local das tarefas).
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { trechosFinais, type EdicaoVideo, type Transcricao } from "./contrato";
import { capaParaArquivo, ErroTarefa, MAX_DURACAO_FINAL_MS, renderizarParaArquivo } from "./tarefa-midia";
import { tarefaDeAmostra, tarefaDeRender, type VideoDaTarefa } from "./tarefas";

export { argumentosRender, expressaoDosTrechos, janelaDeLeitura, lerLufs } from "./tarefa-midia";
export { fonteDoVideo } from "./tarefas";

export interface ResultadoRender {
  bytes: Uint8Array;
  ms: number;
  duracao_ms: number;
  lufs: number | null;
}

const FONTES = () => path.join(process.cwd(), "assets", "fonts");

/** A legenda .ass e a da capa, montadas como na tarefa do site (sem links: um cliente R2 de mentira). */
function montar(edicao: EdicaoVideo, t: Transcricao) {
  const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as unknown as Parameters<typeof tarefaDeRender>[1];
  const v: VideoDaTarefa = { id: "local", conta_id: "local", r2_key: "local", edicao, transcricao: t };
  return tarefaDeRender(v, falso, { mp4: "local", capa: "local" }, { retorno: "https://local/", segredo: "local" }).render!;
}

async function naPasta<T>(fn: (pasta: string) => Promise<T>): Promise<T> {
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), `vozel-render-${randomUUID().slice(0, 8)}-`));
  try { return await fn(pasta); } finally { await fs.rm(pasta, { recursive: true, force: true }).catch(() => {}); }
}

/** MP4 final a partir de um caminho local ou link https. */
export async function renderizarVideo(entrada: string, edicao: EdicaoVideo, t: Transcricao, op: { fontes?: string } = {}): Promise<ResultadoRender> {
  const trechos = trechosFinais(edicao);
  if (!trechos.length) throw new ErroTarefa("O vídeo ficou sem nenhum trecho.");
  const r = montar(edicao, t);
  const inicio = Date.now();
  return naPasta(async (pasta) => {
    const { arquivo, lufs } = await renderizarParaArquivo({ entrada: /^https:\/\//i.test(entrada) ? entrada : path.resolve(entrada), ass: r.ass, trechos, pasta, fontes: op.fontes ?? FONTES(), zooms: r.zooms });
    const bytes = await fs.readFile(arquivo);
    const duracao_ms = Math.min(trechos.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0), MAX_DURACAO_FINAL_MS);
    return { bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), ms: Date.now() - inicio, duracao_ms, lufs };
  });
}

/**
 * Amostra de 10 s (Rodada 14B) a partir de um caminho local ou link https: a mesma tarefa que o site manda ao VPS
 * (tarefaDeAmostra: legenda, gancho e punch-in do estilo, 720x1280). `threads` limita o ffmpeg (Mac do Bruno: 2).
 */
export async function renderizarAmostra(entrada: string, edicao: EdicaoVideo, t: Transcricao, op: { fontes?: string; threads?: number } = {}): Promise<ResultadoRender & { zooms: number }> {
  const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as unknown as Parameters<typeof tarefaDeAmostra>[1];
  const v: VideoDaTarefa = { id: "local", conta_id: "local", r2_key: "local", edicao, transcricao: t };
  const r = tarefaDeAmostra(v, falso, "local", { retorno: "https://local/", segredo: "local" }).render!;
  const inicio = Date.now();
  return naPasta(async (pasta) => {
    const { arquivo, lufs } = await renderizarParaArquivo({
      entrada: /^https:\/\//i.test(entrada) ? entrada : path.resolve(entrada), ass: r.ass, trechos: r.trechos, pasta, fontes: op.fontes ?? FONTES(),
      zooms: r.zooms, amostra_ms: r.amostra_ms, threads: op.threads,
    });
    const bytes = await fs.readFile(arquivo);
    return { bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), ms: Date.now() - inicio, duracao_ms: r.amostra_ms ?? 0, lufs, zooms: r.zooms?.length ?? 0 };
  });
}

/** Capa do Reels (JPEG 1080x1920) a partir de um caminho local ou link https. */
export async function renderizarCapa(entrada: string, edicao: EdicaoVideo, t: Transcricao, op: { fontes?: string } = {}): Promise<Uint8Array> {
  const r = montar(edicao, t);
  return naPasta(async (pasta) => {
    const jpg = await capaParaArquivo({ entrada: /^https:\/\//i.test(entrada) ? entrada : path.resolve(entrada), quadro_ms: edicao.capa.quadro_ms, ass: r.capa!.ass, pasta, fontes: op.fontes ?? FONTES() });
    if (!jpg) throw new ErroTarefa("Não deu para gerar a capa.");
    const b = await fs.readFile(jpg);
    return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  });
}
