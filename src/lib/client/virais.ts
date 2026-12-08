// "Ver virais parecidos" do cartão: exemplos reais do nicho (radar ou base curada) que seguem o padrão do post.
// Rota da Forja (GET /api/virais/parecidos), sem conta: a demo também mostra. O tipo é o de src/lib/radar/contrato.ts.
import type { RespostaVirais, RotuloNumero, ViralParecido } from "@/lib/radar/contrato";
import type { Nicho, PostGerado, Rede } from "@/lib/types";

export interface PedidoParecidos {
  nicho: Nicho;
  /** formato--tipo_gancho do post. */
  padrao?: string;
  /** Virais que o motor usou de referência: vêm primeiro. */
  ids?: string[];
  /** Virais que nunca aparecem (o viral de origem do post: o founder não vê o @ dele). */
  excluir?: string[];
  limite?: number;
}

/** O pedido do cartão: o nicho da pauta, o padrão e as referências do post. */
export function pedidoDoPost(nicho: Nicho, post: PostGerado, limite = 3): PedidoParecidos {
  const refs = (post as { virais_ref?: unknown }).virais_ref;
  // O viral de origem fica de fora mesmo na pauta antiga que o guardou em virais_ref.
  const origem = typeof post.viral_origem?.id === "string" && post.viral_origem.id ? post.viral_origem.id : null;
  const ids = Array.isArray(refs) ? refs.filter((x): x is string => typeof x === "string" && !!x.trim() && x !== origem).slice(0, 6) : [];
  const padrao = /^[a-z-]+--[a-z-]+$/.test(post.padrao_inspirador ?? "") ? post.padrao_inspirador : undefined;
  return { nicho, ...(padrao ? { padrao } : {}), ...(ids.length ? { ids } : {}), ...(origem ? { excluir: [origem] } : {}), limite };
}

export function urlParecidos(p: PedidoParecidos): string {
  const q = new URLSearchParams({ nicho: p.nicho });
  if (p.padrao) q.set("padrao", p.padrao);
  if (p.ids?.length) q.set("ids", p.ids.join(","));
  if (p.excluir?.length) q.set("sem", p.excluir.join(","));
  q.set("limite", String(p.limite ?? 3));
  return `/api/virais/parecidos?${q}`;
}

// Os mesmos virais servem a todos os cartões do mesmo padrão nesta visita. A miniatura é um link assinado que dura
// horas: a lembrança some ao recarregar a página, bem antes disso.
const lembrados = new Map<string, Promise<RespostaVirais>>();

/** Busca os virais parecidos. Falhou: lança com a mensagem para a tela e esquece, para "Tentar de novo" pedir outra vez. */
export function buscarParecidos(p: PedidoParecidos): Promise<RespostaVirais> {
  const url = urlParecidos(p);
  const lembrado = lembrados.get(url);
  if (lembrado) return lembrado;
  const pedido = pedirVirais(url);
  lembrados.set(url, pedido);
  pedido.catch(() => lembrados.delete(url));
  return pedido;
}

/** Só para os testes: esquece o que já foi buscado. */
export function esquecerParecidos() {
  lembrados.clear();
}

async function pedirVirais(url: string): Promise<RespostaVirais> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: "same-origin" });
  } catch {
    throw new Error("Sem conexão agora. Confira a internet e tente de novo.");
  }
  let corpo: unknown = null;
  try {
    corpo = await res.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!res.ok) {
    if (res.status === 429) throw new Error("Muitos pedidos seguidos. Espere um minuto e tente de novo.");
    const erro = (corpo as { erro?: unknown } | null)?.erro;
    throw new Error(typeof erro === "string" && erro ? erro : "Não deu para buscar os exemplos agora.");
  }
  return lerResposta(corpo);
}

/** Aceita só o que a tela sabe mostrar: link https e gancho com texto. O resto do item é conferido campo a campo. */
export function lerResposta(corpo: unknown): RespostaVirais {
  const c = (corpo ?? {}) as Partial<RespostaVirais>;
  const virais = Array.isArray(c.virais) ? c.virais.filter(viralMostravel) : [];
  return {
    virais,
    origem: c.origem === "radar" ? "radar" : "curadoria",
    radar_ligado: c.radar_ligado === true,
    frase_nicho: typeof c.frase_nicho === "string" && c.frase_nicho.trim() ? c.frase_nicho.trim() : null,
  };
}

function viralMostravel(v: unknown): v is ViralParecido {
  const x = v as Partial<ViralParecido> | null;
  return !!x && typeof x.id === "string" && typeof x.gancho === "string" && !!x.gancho.trim() && linkSeguro(x.link) !== null;
}

/** Só https (ou http) sai como link: nada de javascript: vindo de uma legenda lida. */
export function linkSeguro(url: unknown): string | null {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
}

const DOMINIOS: Record<Rede, RegExp> = {
  instagram: /(^|\.)instagram\.com$/,
  linkedin: /(^|\.)linkedin\.com$/,
  x: /(^|\.)(x|twitter)\.com$/,
  facebook: /(^|\.)(facebook|fb)\.com$/,
};
const NOME_DA_REDE: Record<Rede, string> = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" };

/**
 * O texto do link: "Ver no Instagram" só quando o link é do post na rede. Na base curada, parte dos exemplos aponta
 * para a matéria onde o post foi citado: aí é "Ver a fonte", para ninguém esperar o post e cair num artigo.
 */
export function rotuloDoLink(v: Pick<ViralParecido, "link" | "rede">): string {
  try {
    const host = new URL(v.link).hostname.toLowerCase();
    if (DOMINIOS[v.rede]?.test(host)) return `Ver no ${NOME_DA_REDE[v.rede]}`;
  } catch {
    /* link inválido: a lista já descarta */
  }
  return "Ver a fonte";
}

// ---------- Números em português simples ----------

/** 6.2 → "6,2"; 7 → "7". */
function umaCasa(n: number): string {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

/** 850 → "850"; 12400 → "12,4 mil"; 1250000 → "1,3 mi". */
export function numeroCurto(n: number): string {
  if (n >= 1_000_000) return `${umaCasa(Math.round(n / 100_000) / 10)} mi`;
  if (n >= 1_000) return `${umaCasa(Math.round(n / 100) / 10)} mil`;
  return n.toLocaleString("pt-BR");
}

/** "6,2x" (o múltiplo sozinho, para o selo da miniatura). null sem múltiplo que valha mostrar. */
export function multiploCurto(v: Pick<ViralParecido, "multiplo">): string | null {
  return typeof v.multiplo === "number" && Number.isFinite(v.multiplo) && v.multiplo >= 1 ? `${umaCasa(Math.round(v.multiplo * 10) / 10)}x` : null;
}

/**
 * Abaixo disso, o número absoluto não mostra força nenhuma ("49 curtidas") e só tira a credibilidade do exemplo:
 * o item aparece sem número. Cada métrica tem a sua escala.
 */
export const MINIMO_PARA_MOSTRAR: Record<RotuloNumero, number> = { curtidas: 1_000, comentários: 100, compartilhamentos: 100, visualizações: 10_000 };

/** O número do viral numa frase: "6,2x o normal do perfil", senão "12,4 mil curtidas", senão null. */
export function textoDoNumero(v: Pick<ViralParecido, "multiplo" | "numero">): string | null {
  const m = multiploCurto(v);
  if (m) return `${m} o normal do perfil`;
  const n = v.numero;
  if (n && Number.isFinite(n.valor) && n.valor >= (MINIMO_PARA_MOSTRAR[n.rotulo] ?? 1)) return `${numeroCurto(n.valor)} ${n.rotulo}`;
  return null;
}

/** "hoje", "há 12 dias", "há 3 meses": o quanto o exemplo é recente. null sem data. */
export function haQuanto(data: string | null, agora = Date.now()): string | null {
  if (!data) return null;
  const t = Date.parse(`${data.slice(0, 10)}T12:00:00`);
  if (!Number.isFinite(t)) return null;
  const dias = Math.max(0, Math.floor((agora - t) / 86_400_000));
  if (dias === 0) return "hoje";
  if (dias === 1) return "ontem";
  if (dias < 60) return `há ${dias} dias`;
  const meses = Math.round(dias / 30);
  return meses < 24 ? `há ${meses} meses` : `há ${Math.round(dias / 365)} anos`;
}
