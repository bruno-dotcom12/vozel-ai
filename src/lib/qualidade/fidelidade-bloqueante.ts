import { imagensDoPost } from "@/lib/auditoria-r22/fidelidade";
import { auditoriaR22Ligada } from "@/lib/auditoria-r22/contrato";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { createHash } from "node:crypto";
import type { PostGerado } from "@/lib/types";
import type { ResultadoDoJuiz } from "./fidelidade-juiz";
import { textosDoPost } from "./fidelidade";
import { frasesDoPost } from "./fidelidade-estavel-r21";

export const fidelidadeBloqueanteLigada = () => process.env.FIDELIDADE_BLOQUEANTE === "1" || auditoriaR22Ligada();
export const AVISO_FIDELIDADE_BLOQUEADA = "Antes de publicar, corrija os fatos apontados e salve o texto para conferir novamente.";
export interface EstadoFidelidadePublicacao {
  estado: "aprovado" | "bloqueado";
  texto_hash: string;
  fontes_hash: string;
  motivos: string[];
  diagnostico?: { fase: "juiz_inicial" | "reescrita" | "juiz_final"; concluida: boolean; duracao_ms: number; prazo_ms: number; erro?: string };
  caminho: "editar_texto_e_salvar";
  /** R21: frases (texto corrido) que esta avaliação aprovou, para o juiz não reabri-las com as mesmas fontes. */
  frases_aprovadas?: string[];
}
export const hashDasFontesFieis = (fontes: readonly (string | null | undefined)[]) => createHash("sha256").update(JSON.stringify(fontes.filter(Boolean))).digest("hex");
/** Todas as legendas contam: trocar a rede não contorna a conferência. */
export function hashDoPostFiel(p: PostGerado): string {
  const canonico = { ...p, legendas: Object.fromEntries(Object.entries(p.legendas).sort(([a], [b]) => a.localeCompare(b))) } as PostGerado;
  return createHash("sha256").update(JSON.stringify([textosDoPost(canonico), p.hashtags, ...(auditoriaR22Ligada() ? [imagensDoPost(p)] : [])])).digest("hex");
}
/** Recebe apenas o carimbo guardado pelo servidor, jamais dados enviados pelo cliente. */
export function aplicarFidelidadeGuardada(p: PostGerado, carimbo?: EstadoFidelidadePublicacao, fontesHash?: string, substituiConferenciaAnterior = false): PostGerado {
  if (!fidelidadeBloqueanteLigada()) return p;
  const atual = { ...p, fidelidade_publicacao: carimbo };
  if (!substituiConferenciaAnterior || !carimbo || carimbo.estado !== "aprovado" || carimbo.texto_hash !== hashDoPostFiel(atual) || (fontesHash !== undefined && carimbo.fontes_hash !== fontesHash)) return atual;
  return { ...atual,
    ...(atual.avaliacao ? { avaliacao: { ...atual.avaliacao, portao: (atual.avaliacao.portao ?? []).filter(x => x.regra !== "fidelidade") } } : {}),
    precisa_revisao: (atual.precisa_revisao ?? []).filter(x => x !== AVISO_FIDELIDADE_BLOQUEADA),
  };
}
export function motivoDoBloqueioFiel(p: PostGerado, fontesHash?: string): string | null {
  if (!fidelidadeBloqueanteLigada()) return null;
  const f = p.fidelidade_publicacao;
  if (!f) return "Este rascunho ainda não foi conferido contra suas fontes. Edite e salve para conferir.";
  if (f.estado !== "aprovado") return f.motivos.join(" ") || AVISO_FIDELIDADE_BLOQUEADA;
  if (f.texto_hash !== hashDoPostFiel(p) || (fontesHash !== undefined && f.fontes_hash !== fontesHash)) return "O texto ou as fontes mudaram depois da conferência. Salve o texto para conferir novamente.";
  // Um portão aberto jamais é substituído por uma marca de aprovação antiga.
  const abertas = p.avaliacao?.portao?.filter(x => x.regra === "fidelidade") ?? [];
  return abertas.length ? abertas.map(x => x.motivo).join(" ") : null;
}

/** Uma conferência final, no máximo um conserto e outra conferência. Sem execução não há aprovação. */
export async function finalizarFidelidadeBloqueante(p: PostGerado, op: {
  fontes: readonly (string | null | undefined)[];
  avaliar: (p: PostGerado) => Promise<ResultadoDoJuiz>;
  consertar?: (p: PostGerado, r: ResultadoDoJuiz) => Promise<PostGerado | null>;
  prazoMs?: number;
}): Promise<PostGerado> {
  if (!fidelidadeBloqueanteLigada()) return p;
  const fontesHash = hashDasFontesFieis(op.fontes);
  const temFontes = op.fontes.some(f => !!f?.trim());
  if (temFontes && p.fidelidade_publicacao && !motivoDoBloqueioFiel(p, fontesHash)) return p;
  const inicio = Date.now();
  let fase: "juiz_inicial" | "reescrita" | "juiz_final" = "juiz_inicial";
  let erro: string | undefined;
  let atual = p;
  let r: ResultadoDoJuiz | null = null;
  let falha = "Não foi possível conferir os fatos deste rascunho. Edite e salve para tentar novamente.";
  const fim = Date.now() + Math.max(0, op.prazoMs ?? 60_000);
  async function noPrazo<T>(f: () => Promise<T>): Promise<T> {
    const sobra = fim - Date.now();
    if (sobra <= 0) throw new Error("prazo da fidelidade");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([Promise.resolve().then(f), new Promise<never>((_, rejeitar) => { timer = setTimeout(() => rejeitar(new Error("prazo da fidelidade")), sobra); })]); }
    finally { if (timer) clearTimeout(timer); }
  }
  try {
    r = temFontes ? await noPrazo(() => op.avaliar(atual)) : { portao: [], achados: [], critica: "", dolares: 0, verificacao: "indisponivel" };
    if (r.verificacao === "concluida" && r.portao.length && op.consertar && fim > Date.now()) {
      fase = "reescrita";
      const candidato = await noPrazo(() => op.consertar!(atual, r!));
      if (candidato) {
        atual = candidato;
        r = null; // Falha da reavaliação não herda aprovação nem julgamento do texto anterior.
        fase = "juiz_final";
        r = await noPrazo(() => op.avaliar(atual));
      }
    }
  } catch (e) { erro = (e as Error).message; falha = "A conferência dos fatos não terminou. Edite e salve o rascunho para conferir novamente."; }
  const diagnostico = { fase, concluida: !erro && r?.verificacao === "concluida", duracao_ms: Date.now() - inicio, prazo_ms: op.prazoMs ?? 60_000, ...(erro ? { erro } : {}) };
  if (decisoesBrunoR21Ligada()) console.info(`[fidelidade-final] ${JSON.stringify({ post: p.id, ...diagnostico })}`);
  const aprovado = r?.verificacao === "concluida" && r.portao.length === 0;
  const motivos = aprovado ? [] : r?.portao.length ? r.portao.map(x => x.motivo) : [falha];
  const avaliacao = atual.avaliacao ? { ...atual.avaliacao, portao: [...(atual.avaliacao.portao ?? []).filter(x => x.regra !== "fidelidade"), ...(r?.portao ?? [])] } : undefined;
  const precisa_revisao = (atual.precisa_revisao ?? []).filter(x => x !== AVISO_FIDELIDADE_BLOQUEADA);
  return { ...atual, ...(avaliacao ? { avaliacao } : {}), precisa_revisao: aprovado ? precisa_revisao : [...precisa_revisao, AVISO_FIDELIDADE_BLOQUEADA], fidelidade_publicacao: { estado: aprovado ? "aprovado" : "bloqueado", texto_hash: hashDoPostFiel(atual), fontes_hash: fontesHash, motivos, ...(decisoesBrunoR21Ligada() ? { diagnostico } : {}), ...(decisoesBrunoR21Ligada() && aprovado ? { frases_aprovadas: frasesDoPost(atual) } : {}), caminho: "editar_texto_e_salvar" } };
}
