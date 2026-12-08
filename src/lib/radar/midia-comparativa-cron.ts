// Exclusivo do cron: a coleta entrega links frescos; este módulo não chama a Graph API nem o banco.
import { createHash } from "node:crypto";
import { createR2, credenciaisR2, type ClienteR2 } from "@/lib/video/r2";
import type { PostCalculado } from "./coleta";
import type { PerfilParaColetar } from "./banco";

export const midiaComparativaLigada = () => process.env.RADAR_MIDIA_COMPARATIVA === "1";
/** Sem configuração válida o cron não deve aprofundar consultas que não poderão ser preservadas. */
export const configuracaoMidiaComparativaPronta = () => !!credenciaisR2()
  && inteiroPositivo(process.env.RADAR_MIDIA_TETO_GLOBAL_BYTES) !== null
  && inteiroPositivo(process.env.RADAR_MIDIA_TETO_SEMANAL_BYTES) !== null;
export const MAX_IDS_REAPROVEITAR = 40;
export const MAX_LAMINAS_COMPARATIVAS = 20;
const PREFIXO = "radar/comparativos/";
const seguro = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
export function idsParaReaproveitar(valor = process.env.RADAR_MIDIA_REAPROVEITAR_IDS): string[] {
  return [...new Set((valor ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-zA-Z0-9_-]{1,120}$/.test(s)))].slice(0, MAX_IDS_REAPROVEITAR);
}
export function formatoDaMidia(p: Pick<PostCalculado, "media_type" | "media_product_type">): string {
  return p.media_type === "VIDEO" || p.media_product_type === "REELS" ? "reels" : p.media_type === "CAROUSEL_ALBUM" ? "carrossel" : "imagem";
}
/** Faixa próxima ao normal do perfil, NÃO uma mediana estatística de qualidade. */
export function selecionarMidiaComparativa(posts: PostCalculado[], reaproveitar: readonly string[] = []): PostCalculado[] {
  const alvos = posts.filter((p) => !p.promocional && (p.viral || reaproveitar.includes(p.id)));
  const tipos = new Set(alvos.map(formatoDaMidia));
  const medianos = [...tipos].flatMap((tipo) => posts.filter((p) => !p.promocional && !p.viral && p.multiplo !== null && p.multiplo >= 0.7 && p.multiplo <= 1.3 && formatoDaMidia(p) === tipo && !alvos.some((a) => a.id === p.id)).slice(0, 2));
  return [...alvos, ...medianos];
}
export interface ResumoMidiaComparativa {
  posts: number; completos: number; arquivos_novos: number; bytes_novos: number;
  uso_global_radar_bytes: number | null; uso_semanal_bytes: number | null;
  alertas: string[]; custo_storage_usd: null;
}
type Nuvem = Pick<ClienteR2, "listar" | "tamanho" | "gravar">;
export interface OpMidiaComparativa {
  nuvem?: Nuvem | null; agora?: () => number;
  tetoGlobalBytes?: number; tetoSemanalBytes?: number;
  maxImagemBytes?: number; maxVideoBytes?: number;
  baixar?: (url: string, op: { maxBytes: number; timeoutMs: number; video: boolean }) => Promise<{ bytes: Buffer; tipo: string }>;
}
function inteiroPositivo(n: unknown): number | null { const x = Number(n); return Number.isSafeInteger(x) && x > 0 ? x : null; }
function semana(agora: number): string {
  const d = new Date(agora); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function linkPublicoPost(valor: string | null): string | null {
  try { const u = new URL(valor ?? ""); return u.protocol === "https:" && u.hostname === "www.instagram.com" && /^\/(p|reel|reels)\//.test(u.pathname) ? `${u.origin}${u.pathname}` : null; } catch { return null; }
}
function urlDaCdn(url: string): URL {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.username || u.password || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname) || (u.port && u.port !== "443")) throw new Error("midia_fora_da_cdn");
  return u;
}
/** Não usa fetchLimited, que permite truncar HTML; mídia truncada nunca é guardada como completa. */
export async function baixarMidiaComparativa(url: string, op: { maxBytes: number; timeoutMs: number; video: boolean }): Promise<{ bytes: Buffer; tipo: string }> {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), op.timeoutMs);
  try {
    let u = urlDaCdn(url); let resposta: Response | undefined;
    for (let i = 0; i < 4; i++) {
      resposta = await fetch(u, { signal: ctrl.signal, redirect: "manual" });
      if (resposta.status < 300 || resposta.status >= 400) break;
      const destino = resposta.headers.get("location"); await resposta.body?.cancel();
      if (!destino || i === 3) throw new Error("redirecionamento_midia"); u = urlDaCdn(new URL(destino, u).toString());
    }
    if (!resposta?.ok || !resposta.body) throw new Error("midia_indisponivel");
    const tipo = (resposta.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (op.video ? tipo !== "video/mp4" : !["image/jpeg", "image/png", "image/webp"].includes(tipo)) throw new Error("tipo_midia_invalido");
    const declarados = Number(resposta.headers.get("content-length") ?? 0);
    if (declarados > op.maxBytes) { await resposta.body.cancel(); throw new Error("midia_grande"); }
    const reader = resposta.body.getReader(); const partes: Uint8Array[] = []; let total = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; if (total > op.maxBytes) { await reader.cancel(); throw new Error("midia_grande"); } partes.push(value); }
    if (!total || (declarados > 0 && total !== declarados)) throw new Error("midia_incompleta");
    return { bytes: Buffer.concat(partes), tipo };
  } finally { clearTimeout(timer); }
}
/** Limites globais de TODOS objetos radar/, e semana desta frente; nunca inferem a quota do bucket inteiro. */
export async function guardarMidiaComparativaCron(posts: PostCalculado[], perfil: PerfilParaColetar, ate: number, op: OpMidiaComparativa = {}): Promise<ResumoMidiaComparativa> {
  const resumo: ResumoMidiaComparativa = { posts: 0, completos: 0, arquivos_novos: 0, bytes_novos: 0, uso_global_radar_bytes: null, uso_semanal_bytes: null, alertas: [], custo_storage_usd: null };
  if (!midiaComparativaLigada()) return resumo;
  const agora = op.agora ?? Date.now;
  const cred = op.nuvem === undefined ? credenciaisR2() : null;
  const nuvem = op.nuvem !== undefined ? op.nuvem : cred ? createR2(cred, {
    agora: () => new Date(agora()),
    fetch: (url, init) => {
      const restante = ate - agora() - 1_000;
      if (restante <= 0) return Promise.reject(new Error("prazo_r2"));
      const sinal = AbortSignal.timeout(Math.max(1, Math.min(15_000, restante)));
      return fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, sinal]) : sinal });
    },
  }) : null;
  const tetoGlobal = inteiroPositivo(op.tetoGlobalBytes ?? process.env.RADAR_MIDIA_TETO_GLOBAL_BYTES);
  const tetoSemana = inteiroPositivo(op.tetoSemanalBytes ?? process.env.RADAR_MIDIA_TETO_SEMANAL_BYTES);
  if (!nuvem || !tetoGlobal || !tetoSemana) { resumo.alertas.push("R2 ou tetos explícitos ausentes: gravação fechada"); return resumo; }
  resumo.alertas.push("Limites por listagem/HEAD não são atômicos entre crons concorrentes; manter cron único antes de ativar");
  const prefixoSemana = `${PREFIXO}${semana(agora())}/`;
  const maxImagem = Math.min(inteiroPositivo(op.maxImagemBytes) ?? 8_000_000, 8_000_000);
  const maxVideo = Math.min(inteiroPositivo(op.maxVideoBytes) ?? 45_000_000, 45_000_000);
  const baixar = op.baixar ?? baixarMidiaComparativa;
  try {
    if (agora() + 5_000 >= ate) { resumo.alertas.push("Prazo de mídia esgotado"); return resumo; }
    const listados = await nuvem.listar("radar/", { exigirCompleta: true });
    if (listados.some((x) => !Number.isSafeInteger(x.bytes) || x.bytes < 0)) throw new Error("listagem_sem_tamanho");
    let global = listados.reduce((s, x) => s + x.bytes, 0); let semanal = listados.filter((x) => x.key.startsWith(prefixoSemana)).reduce((s, x) => s + x.bytes, 0);
    const existe = new Map(listados.map((x) => [x.key, x.bytes]));
    resumo.uso_global_radar_bytes = global; resumo.uso_semanal_bytes = semanal;
    for (const p of posts) {
      if (agora() + 5_000 >= ate) { resumo.alertas.push("Prazo de mídia esgotado"); break; }
      const formato = formatoDaMidia(p); const urls = formato === "reels" ? [p.thumbnail_url, p.media_url] : formato === "carrossel" ? p.filhos_urls : [p.media_url];
      if (!urls.length || urls.length > MAX_LAMINAS_COMPARATIVAS || urls.some((u) => !u)) { resumo.alertas.push(`Post ${seguro(p.id)} sem mídia completa recebida`); continue; }
      const arquivos: { caminho: string; bytes: number; sha256: string | null; tipo: string; reutilizado: boolean }[] = [];
      let falha: string | null = null;
      const sufixo = `${seguro(perfil.nicho)}/${seguro(perfil.usuario)}/${seguro(p.id)}/`;
      for (const [i, url] of urls.entries()) {
        if (agora() + 5_000 >= ate) { falha = "prazo"; break; }
        try {
          const video = formato === "reels" && i === 1; const nome = `${String(i + 1).padStart(2, "0")}.${video ? "mp4" : "imagem"}`;
          const anterior = [...existe.keys()].find((key) => key.startsWith(PREFIXO) && key.endsWith(`${sufixo}${nome}`));
          const caminho = anterior ?? `${prefixoSemana}${sufixo}${nome}`;
          const tamanho = await nuvem.tamanho(caminho);
          if (tamanho !== null && tamanho > 0) { arquivos.push({ caminho, bytes: tamanho, sha256: null, tipo: video ? "video/mp4" : "imagem", reutilizado: true }); continue; }
          const restante = Math.min(video ? maxVideo : maxImagem, tetoGlobal - global, tetoSemana - semanal);
          if (restante <= 0) { falha = "teto_de_bytes"; break; }
          const m = await baixar(url!, { maxBytes: restante, timeoutMs: Math.min(video ? 45_000 : 12_000, ate - agora() - 5_000), video });
          if (!m.bytes.length || m.bytes.length > restante || agora() + 5_000 >= ate) { falha = "mídia_grande_ou_prazo"; break; }
          await nuvem.gravar(caminho, m.bytes, m.tipo); global += m.bytes.length; semanal += m.bytes.length; existe.set(caminho, m.bytes.length);
          resumo.arquivos_novos++; resumo.bytes_novos += m.bytes.length;
          arquivos.push({ caminho, bytes: m.bytes.length, sha256: createHash("sha256").update(m.bytes).digest("hex"), tipo: m.tipo, reutilizado: false });
        } catch { falha = "falha_midia"; break; }
      }
      const completo = arquivos.length === urls.length && !falha;
      const manifesto = Buffer.from(JSON.stringify({ versao: 1, coletado_em: new Date(agora()).toISOString(), nicho: perfil.nicho, perfil: perfil.usuario, post_id: p.id, formato, publicado_em: p.publicado_em, papel: p.viral ? "candidato_viral" : "faixa_normal_perfil", multiplo: p.multiplo, link_post: linkPublicoPost(p.permalink), urls_recebidas: urls.length, completo_das_urls_recebidas: completo, cobertura_origem: "nao_verificada", falha, arquivos, uso_global_radar_bytes: global, uso_semanal_bytes: semanal, teto_global_bytes: tetoGlobal, teto_semanal_bytes: tetoSemana, custo_storage_usd: null, limite_atomico: false }, null, 2));
      const chaveManifesto = `${prefixoSemana}${sufixo}manifesto.json`; const antigo = await nuvem.tamanho(chaveManifesto) ?? 0;
      const adicional = Math.max(0, manifesto.length - antigo);
      if (agora() + 5_000 < ate && global + adicional <= tetoGlobal && semanal + adicional <= tetoSemana) {
        await nuvem.gravar(chaveManifesto, manifesto, "application/json"); global += manifesto.length - antigo; semanal += manifesto.length - antigo; resumo.bytes_novos += adicional;
        resumo.posts++; if (completo) resumo.completos++;
      } else resumo.alertas.push(`Manifesto ${seguro(p.id)} sem espaço ou prazo; arquivos não certificados`);
      if (falha) resumo.alertas.push(`Post ${seguro(p.id)}: ${falha}`);
      resumo.uso_global_radar_bytes = global; resumo.uso_semanal_bytes = semanal;
    }
  } catch { resumo.alertas.push("Falha ao conferir R2: gravação interrompida"); }
  return resumo;
}
