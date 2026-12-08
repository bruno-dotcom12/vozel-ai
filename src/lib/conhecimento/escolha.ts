// Escolha dos princípios por post (Rodada 9): no código, sem chamada de IA. De 1 a 2 princípios de escrita do cânone,
// filtrados pelas etiquetas (rede, formato, objetivo, consciência), tirando os que têm o nicho em evitar_em e os usados
// nas últimas pautas da conta, preferindo força alta e média, no máximo 2 posts do lote com o mesmo princípio, e o
// segundo cobrindo outra parte do post. Determinístico com semente (id da pauta e índice do post): para teste e banca.
import type { NivelConsciencia, Principio } from "./contrato";

export interface PedidoPrincipios {
  rede: string;
  /** Formato do motor (carrossel, estatico, citacao...) ou "video" para roteiro. */
  formato: string;
  /** Objetivo do motor (gerar_clientes, autoridade_founder...). */
  objetivo?: string | null;
  nicho?: string | null;
  /** Nível de consciência da persona do post (mapa do nicho). */
  consciencia?: NivelConsciencia | null;
  /** O post precisa de um motivo concreto para salvar (pauta do lote). */
  salvar?: boolean;
  /** Ids usados nas últimas pautas da conta: ficam de fora (se sobrar algum). */
  recentes?: Iterable<string>;
  /** Quantos posts do lote já levaram cada id (no máximo 2 por id). */
  noLote?: ReadonlyMap<string, number>;
  /** Id da pauta e índice do post: a mesma semente, a mesma escolha. */
  semente: string;
  /** 1 ou 2 (padrão 2). */
  limite?: number;
}

export const MAX_POR_POST = 2;
export const MAX_REPETICOES_NO_LOTE = 2;

const IMAGEM_UNICA = new Set(["estatico", "citacao", "dado_de_impacto", "print_de_tweet", "bastidor", "noticia_comentada", "imagem-unica", "print-tweet", "dado-impacto", "bastidor-founder"]);

/** Os formatos das etiquetas que o formato do motor aceita, na rede do post. null: sem filtro de formato (vídeo). */
export function formatosDaEtiqueta(formato: string, rede: string): string[] | null {
  if (formato === "video") return null;
  const linkedin = rede === "linkedin";
  if (formato === "carrossel") return linkedin ? ["carrossel", "documento_linkedin"] : ["carrossel"];
  if (IMAGEM_UNICA.has(formato)) return linkedin ? ["estatico", "texto_linkedin"] : ["estatico"];
  return null;
}

/** Os objetivos das etiquetas que servem ao objetivo do motor. Vazio: qualquer um. */
export function objetivosDaEtiqueta(objetivo: string | null | undefined, salvar = false): string[] {
  const base: Record<string, string[]> = {
    autoridade_founder: ["autoridade", "alcance", "compartilhar"],
    gerar_clientes: ["gerar_clientes", "salvar"],
    lancar_produto: ["gerar_clientes", "alcance"],
    contratar: ["alcance", "autoridade"],
    atrair_investidor: ["autoridade"],
    comunidade: ["comentar", "compartilhar"],
  };
  const xs = objetivo ? (base[objetivo] ?? []) : [];
  return salvar ? [...new Set(["salvar", ...xs])] : xs;
}

/** Partes do post que um roteiro de vídeo tem (o cânone não tem formato de vídeo). */
const PARTES_DO_VIDEO = new Set(["gancho", "estrutura", "cta", "tom"]);
const PESO_FORCA: Record<Principio["forca_evidencia"], number> = { alta: 3, media: 2, baixa: 0.5 };

/** Hash FNV-1a de 32 bits, em [0, 1): desempate estável pela semente. */
export function sorteio(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

export function escolherPrincipios(p: PedidoPrincipios, base: readonly Principio[]): Principio[] {
  const limite = Math.max(1, Math.min(MAX_POR_POST, p.limite ?? MAX_POR_POST));
  const formatos = formatosDaEtiqueta(p.formato, p.rede);
  const objetivos = objetivosDaEtiqueta(p.objetivo, p.salvar);
  const recentes = new Set(p.recentes ?? []);
  const cabe = (x: Principio) =>
    x.tipo_regra === "escrita"
    && (!p.nicho || !x.etiquetas.evitar_em.includes(p.nicho))
    && (x.etiquetas.redes.length === 0 || !["instagram", "linkedin"].includes(p.rede) || x.etiquetas.redes.includes(p.rede))
    && (formatos === null ? x.etiquetas.parte.some((pt) => PARTES_DO_VIDEO.has(pt)) : x.etiquetas.formatos.some((f) => formatos.includes(f)))
    && (!p.consciencia || x.etiquetas.consciencia.length === 0 || x.etiquetas.consciencia.includes(p.consciencia))
    && (p.noLote?.get(x.id) ?? 0) < MAX_REPETICOES_NO_LOTE;
  const nota = (x: Principio) => {
    const objetivo = objetivos.length ? x.etiquetas.objetivos.filter((o) => objetivos.includes(o)).length : 0;
    const consciencia = p.consciencia && x.etiquetas.consciencia.includes(p.consciencia) ? 1 : 0;
    const salvar = p.salvar && x.etiquetas.objetivos.includes("salvar") ? 1 : 0;
    return PESO_FORCA[x.forca_evidencia] + 1.5 * Math.min(objetivo, 2) + consciencia + salvar + sorteio(`${p.semente}|${x.id}`);
  };
  let candidatos = base.filter(cabe);
  // Sem repetir o que a conta viu nas últimas pautas, se ainda sobrar princípio; senão, vale repetir.
  const novos = candidatos.filter((x) => !recentes.has(x.id));
  if (novos.length) candidatos = novos;
  // Força alta e média primeiro; baixa só se não houver outra.
  const fortes = candidatos.filter((x) => x.forca_evidencia !== "baixa");
  if (fortes.length) candidatos = fortes;
  const ordem = candidatos.map((x) => ({ x, n: nota(x) })).sort((a, b) => b.n - a.n || a.x.id.localeCompare(b.x.id));
  const escolhidos: Principio[] = [];
  for (const { x } of ordem) {
    if (escolhidos.length >= limite) break;
    // O segundo cobre outra parte do post (capa e estrutura, gancho e CTA), para não pedir a mesma coisa duas vezes.
    if (escolhidos.some((e) => e.etiquetas.parte.every((pt) => x.etiquetas.parte.includes(pt)) || x.etiquetas.parte.every((pt) => e.etiquetas.parte.includes(pt)))) continue;
    escolhidos.push(x);
  }
  return escolhidos;
}

/** Os princípios de cada peça do lote, em ordem, contando as repetições entre as peças (no máximo 2 por id). */
export function escolherDoLote(pedidos: Omit<PedidoPrincipios, "noLote">[], base: readonly Principio[]): Principio[][] {
  const noLote = new Map<string, number>();
  return pedidos.map((pedido) => {
    const r = escolherPrincipios({ ...pedido, noLote }, base);
    for (const x of r) noLote.set(x.id, (noLote.get(x.id) ?? 0) + 1);
    return r;
  });
}
