// "Pedir ajuste": o founder diz, por texto ou voz, o que quer mudar no post, e o motor devolve o post ajustado.
// Rota POST /api/conta/posts/ajustar (conta ligada). O post novo entra pelo mesmo caminho da edição à mão
// (personalização do cartão) e vira a decisão "editado" com antes e depois, que alimenta as regras.
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { creditoDoErro } from "./creditos";
import type { PostGerado, Rede } from "@/lib/types";
import type { EdicaoPost } from "./artes";
import { ErroConta, pedirConta } from "./conta";

/** Mesmo teto da rota. */
export const LIMITE_INSTRUCAO = 1000;

export type ResultadoAjuste =
  | { status: "ok"; post: PostGerado; mudancas: string[]; refazer_capa: boolean }
  | { status: "pergunta"; pergunta: string };

export async function pedirAjuste(analiseId: string, post: PostGerado, instrucao: string): Promise<ResultadoAjuste> {
  const r = await pedirConta<Partial<{ status: string; post: PostGerado; mudancas: unknown; refazer_capa: unknown; pergunta: unknown }>>(
    "/api/conta/posts/ajustar",
    { method: "POST", body: JSON.stringify({ analise_id: analiseId, post_id: post.id, post, instrucao: instrucao.trim().slice(0, LIMITE_INSTRUCAO) }) },
  );
  if (r.status === "pergunta" && typeof r.pergunta === "string" && r.pergunta.trim()) return { status: "pergunta", pergunta: r.pergunta.trim() };
  if (r.status === "ok" && r.post && typeof r.post === "object") {
    const mudancas = Array.isArray(r.mudancas) ? r.mudancas.filter((m): m is string => typeof m === "string" && m.trim() !== "").map((m) => m.trim()) : [];
    return { status: "ok", post: r.post, mudancas, refazer_capa: r.refazer_capa === true };
  }
  throw new ErroConta(502, "resposta_invalida", "O ajuste não voltou direito. Tente de novo.");
}

/**
 * A resposta de uma pergunta do motor vira uma instrução só: o pedido de antes, a pergunta e a resposta.
 * Cabe no teto da rota (o pedido original é o que encurta).
 */
export function instrucaoComResposta(pedido: string, pergunta: string, resposta: string): string {
  const fim = `\n\nVocê perguntou: ${pergunta.trim()}\nMinha resposta: ${resposta.trim()}`;
  const espaco = Math.max(0, LIMITE_INSTRUCAO - fim.length);
  return (pedido.trim().slice(0, espaco) + fim).slice(0, LIMITE_INSTRUCAO);
}

/**
 * O post ajustado como edição do cartão, comparando com o post como foi gerado: só entram gancho, slides e
 * legendas que ficaram diferentes. Nada diferente, null (volta ao original).
 */
export function edicaoDoAjuste(original: PostGerado, novo: PostGerado): EdicaoPost | null {
  const e: EdicaoPost = {};
  if (typeof novo.gancho === "string" && novo.gancho !== original.gancho) e.gancho = novo.gancho;
  if (Array.isArray(novo.slides)) {
    const slides = novo.slides.map((s) => ({ titulo: String(s?.titulo ?? ""), texto: String(s?.texto ?? "") }));
    if (JSON.stringify(slides) !== JSON.stringify(original.slides.map((s) => ({ titulo: s.titulo, texto: s.texto })))) e.slides = slides;
  }
  for (const [rede, texto] of Object.entries(novo.legendas ?? {}) as [Rede, unknown][]) {
    if (typeof texto === "string" && texto !== original.legendas[rede]) (e.legendas ??= {})[rede] = texto;
  }
  return Object.keys(e).length ? e : null;
}

/** Erro do ajuste para a tela, sem jargão. */
export function mensagemDoAjuste(e: unknown): string {
  // Créditos do piloto (Rodada 11): sem crédito, a frase com o contato.
  const credito = creditoDoErro(e);
  if (credito) return credito;
  if (!(e instanceof ErroConta)) return "Não deu para ajustar agora. Tente de novo.";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para pedir ajustes.";
  if (e.status === 404) return "Pedir ajuste ainda não está disponível. Use Customizar para mudar o texto.";
  if (e.status === 429) return "Muitos ajustes seguidos. Espere um minuto e tente de novo.";
  if (e.status === 400) return "Não entendemos o pedido. Diga em uma ou duas frases o que quer mudar.";
  // O servidor explica em português quando não conseguiu ajustar ou o ajuste está desligado.
  if ((e.status === 502 || e.status === 503) && e.codigo !== "resposta_invalida" && e.message) return e.message;
  return "Não deu para ajustar agora. Tente de novo em instantes.";
}

// ---------- Roteiro de vídeo ----------

/** Partes do roteiro que o founder pode mudar à mão ou pedir para ajustar. */
export const CAMPOS_ROTEIRO = ["titulo", "gancho", "cenas", "chamada_final", "legenda", "dica_gravacao"] as const;
export type EdicaoRoteiro = Partial<Pick<RoteiroVideo, (typeof CAMPOS_ROTEIRO)[number]>>;

/** Tetos dos campos na edição à mão (o motor escreve bem abaixo disso). */
export const LIMITES_ROTEIRO = { titulo: 200, gancho: 300, fala: 600, tela: 200, como_gravar: 300, chamada_final: 300, legenda: 2200, dica_gravacao: 300 } as const;

export type ResultadoAjusteRoteiro = { status: "ok"; roteiro: RoteiroVideo; mudancas: string[] } | { status: "pergunta"; pergunta: string };

export async function pedirAjusteRoteiro(analiseId: string, roteiro: RoteiroVideo, instrucao: string): Promise<ResultadoAjusteRoteiro> {
  const r = await pedirConta<Partial<{ status: string; roteiro: RoteiroVideo; mudancas: unknown; pergunta: unknown }>>("/api/conta/roteiros/ajustar", {
    method: "POST",
    body: JSON.stringify({ analise_id: analiseId, roteiro_id: roteiro.id, roteiro, instrucao: instrucao.trim().slice(0, LIMITE_INSTRUCAO) }),
  });
  if (r.status === "pergunta" && typeof r.pergunta === "string" && r.pergunta.trim()) return { status: "pergunta", pergunta: r.pergunta.trim() };
  if (r.status === "ok" && r.roteiro && typeof r.roteiro === "object") {
    const mudancas = Array.isArray(r.mudancas) ? r.mudancas.filter((m): m is string => typeof m === "string" && m.trim() !== "").map((m) => m.trim()) : [];
    return { status: "ok", roteiro: r.roteiro, mudancas };
  }
  throw new ErroConta(502, "resposta_invalida", "O ajuste não voltou direito. Tente de novo.");
}

const cenasLimpas = (cenas: RoteiroVideo["cenas"] | undefined) =>
  (cenas ?? []).map((c) => ({
    fala: String(c?.fala ?? ""),
    ...(c?.tela?.trim() ? { tela: String(c.tela) } : {}),
    ...(c?.como_gravar?.trim() ? { como_gravar: String(c.como_gravar) } : {}),
  }));

/** O roteiro com a edição aplicada. Sem edição, o próprio roteiro. */
export function roteiroEditado(r: RoteiroVideo, e: EdicaoRoteiro | null | undefined): RoteiroVideo {
  return e ? { ...r, ...e } : r;
}

/**
 * Um roteiro novo (editado à mão ou ajustado pelo motor) como edição sobre o original: só os campos que ficaram
 * diferentes. Nada diferente, null (volta ao original).
 */
export function edicaoDoRoteiro(original: RoteiroVideo, novo: Partial<RoteiroVideo>): EdicaoRoteiro | null {
  const e: EdicaoRoteiro = {};
  for (const campo of ["titulo", "gancho", "chamada_final", "legenda"] as const) {
    const v = novo[campo];
    if (typeof v === "string" && v !== original[campo]) e[campo] = v;
  }
  if (typeof novo.dica_gravacao === "string" && novo.dica_gravacao !== (original.dica_gravacao ?? "")) e.dica_gravacao = novo.dica_gravacao;
  if (Array.isArray(novo.cenas)) {
    const cenas = cenasLimpas(novo.cenas);
    if (JSON.stringify(cenas) !== JSON.stringify(cenasLimpas(original.cenas))) e.cenas = cenas;
  }
  return Object.keys(e).length ? e : null;
}
