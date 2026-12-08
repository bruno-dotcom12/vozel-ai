// R21, princípios 21 a 23 (nota do Bruno na prova inédita, 11/10): "você está fazendo posts muito semelhantes com esse blur, com essa fonte;
// tem que tomar cuidado para o perfil da empresa não ficar totalmente igual em todos os posts". Um REPERTÓRIO VISUAL por lote: cada post
// ganha um "look" com (a) formato da lâmina (foto atrás do texto ou meia tela), (b) tratamento da foto (véu mínimo, sem sombra, faixa
// sólida, caixa), (c) a fonte de apoio (a principal da marca fixa; o corpo alterna entre a da marca e 1 a 2 que combinam), (d) o destaque
// (estilo do grifo) e a base, o alinhamento e a assinatura. É tudo variação SOBRE a identidade da marca (`brandComEstilo`): cor, logo e
// fonte do título nunca mudam. Reaproveita as peças que a arte já tem (composição, grifo, base, alinhamento, assinatura da identidade).
// Regra do lote (22): nunca 2 seguidos iguais; no máximo 2 iguais em 8 (com os 3 looks aprovados pela banca de 12/10, a distribuição pareada: ver LOOKS). Chave própria REPERTORIO_VISUAL_R21=1 (além de R20+R21): cada
// variação passa por conferência visual, fidelidade e banca antes de virar padrão (23).
import type { BrandProfile, PostGerado } from "@/lib/types";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { categoriaDaFonte } from "./fichas-design";
import type { Assinatura } from "./identidade";

export const repertorioLigado = () => decisoesBrunoR21Ligada() && process.env.REPERTORIO_VISUAL_R21 === "1";

/** Como a foto entra: véu só no que a leitura pede, nenhuma sombra (só em foto que já lê), faixa de cor sólida atrás do texto, caixa sólida. */
export const TRATAMENTOS = ["veu_minimo", "sem_sombra", "faixa_solida", "caixa"] as const;
export type Tratamento = (typeof TRATAMENTOS)[number];
type Grifo = "marcador" | "palavra_cor" | "caixa_invertida" | "sublinhado";

/** Um look do repertório. `null` = o que a identidade da marca já define (o look "marca" é a identidade como o founder a configurou). */
export interface EstiloDoLote {
  id: string;
  composicao: "foto_atras" | "foto_faixa" | null;
  tratamento: Tratamento;
  grifo: Grifo | null;
  alinhamento: "esquerda" | "centro" | null;
  base: "claro" | "escuro" | null;
  assinatura: Assinatura | null;
  /** 0 = o corpo da marca; 1 e 2 = fontes de apoio que combinam com o título dela. */
  corpo: 0 | 1 | 2;
}

/** O catálogo inteiro dos 8 looks auditados (galeria `repertorio-teste`): só serve de histórico e de folha de auditoria; o lote NÃO sorteia daqui. */
export const CATALOGO_LOOKS: readonly EstiloDoLote[] = [
  { id: "marca", composicao: null, tratamento: "veu_minimo", grifo: null, alinhamento: null, base: null, assinatura: null, corpo: 0 },
  { id: "limpa", composicao: "foto_atras", tratamento: "sem_sombra", grifo: "palavra_cor", alinhamento: "esquerda", base: null, assinatura: "fio", corpo: 1 },
  { id: "meia_tela", composicao: "foto_faixa", tratamento: "veu_minimo", grifo: "marcador", alinhamento: "esquerda", base: "claro", assinatura: "numero", corpo: 0 },
  { id: "caixa", composicao: "foto_atras", tratamento: "caixa", grifo: "caixa_invertida", alinhamento: "centro", base: null, assinatura: "pontos", corpo: 2 },
  { id: "faixa_solida", composicao: "foto_atras", tratamento: "faixa_solida", grifo: "sublinhado", alinhamento: "esquerda", base: null, assinatura: "canto", corpo: 1 },
  { id: "escuro", composicao: "foto_faixa", tratamento: "veu_minimo", grifo: "palavra_cor", alinhamento: "esquerda", base: "escuro", assinatura: "fio", corpo: 2 },
  { id: "centro", composicao: "foto_atras", tratamento: "veu_minimo", grifo: "marcador", alinhamento: "centro", base: null, assinatura: "barra", corpo: 0 },
  { id: "claro_centro", composicao: "foto_faixa", tratamento: "veu_minimo", grifo: "sublinhado", alinhamento: "centro", base: "claro", assinatura: "pontos", corpo: 1 },
];

/** Banca do Bruno (12/10): aprovou só estes 3; meia_tela, caixa, faixa_solida, escuro e claro_centro foram reprovados e saem do lote. */
export const LOOKS_APROVADOS = ["marca", "limpa", "centro"] as const;
/** Os looks que o lote usa. Com 3 looks, "no máximo 2 iguais em 8" não cabe (8 posts em 3 looks dá 3 de um deles): vale nunca 2 seguidos iguais e a distribuição mais pareada possível (uma volta embaralhada de 3 por vez). */
export const LOOKS: readonly EstiloDoLote[] = CATALOGO_LOOKS.filter((l) => (LOOKS_APROVADOS as readonly string[]).includes(l.id));

/** Fontes de apoio (todas embutidas) que combinam com cada família de título: a da marca fica sempre como a opção 0. */
const APOIOS: Record<string, readonly string[]> = {
  serifa_display: ["Inter", "Manrope"],
  serifa_texto: ["Inter", "Manrope"],
  geometrica: ["Inter", "Manrope"],
  grotesca: ["Manrope", "Montserrat"],
  condensada: ["Inter", "Montserrat"],
  manuscrita: ["Inter", "Montserrat"],
};

const hash = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h >>> 0; };

/**
 * Dá a cada post do lote um look, na ordem de uma permutação da semente: lote de até 8 usa looks todos diferentes; acima disso, uma
 * permutação nova por volta, sem repetir o look na emenda. `anterior` (o último look do lote de antes) não abre o lote. Desligado: devolve
 * a MESMA lista (nada muda sem a chave).
 */
export function atribuirRepertorio<P extends PostGerado>(posts: P[], brand: BrandProfile, op: { semente?: string; anterior?: string } = {}): P[] {
  if (!repertorioLigado() || !posts.length) return posts;
  const semente = op.semente ?? `${brand.dominio ?? brand.nome ?? ""}|${posts[0]?.id ?? ""}`;
  // Cada post leva o look menos usado no lote até ali (depois, nos 7 posts de antes), nunca o do post anterior (nem o `anterior` do lote de
  // antes); o empate sai de um embaralhado da semente. Assim nenhum look passa de 3 em 8 e nunca há dois seguidos iguais.
  const sequencia: EstiloDoLote[] = [];
  for (let i = 0; i < posts.length; i++) {
    const ultimo = sequencia.at(-1)?.id ?? op.anterior;
    const todos = sequencia.map((l) => l.id), recentes = todos.slice(-7);
    const candidatos = LOOKS.filter((l) => l.id !== ultimo);
    const uso = (l: EstiloDoLote) => recentes.filter((x) => x === l.id).length;
    const total = (l: EstiloDoLote) => todos.filter((x) => x === l.id).length;
    candidatos.sort((x, y) => total(x) - total(y) || uso(x) - uso(y) || hash(`${semente}|${i}|${x.id}`) - hash(`${semente}|${i}|${y.id}`) || x.id.localeCompare(y.id));
    sequencia.push(candidatos[0]);
  }
  return posts.map((p, i) => ({ ...p, estilo_lote: sequencia[i] }));
}

/**
 * A marca com o look aplicado: composição, grifo, alinhamento, base e assinatura da identidade, e o corpo de apoio. Cor, logo e a fonte
 * do título NUNCA mudam. Sem look, a mesma marca.
 */
export function brandComEstilo(brand: BrandProfile, estilo: EstiloDoLote | null | undefined): BrandProfile {
  if (!estilo) return brand;
  const id = brand.identidade;
  const identidade = id ? {
    ...id,
    ...(estilo.composicao ? { composicao: estilo.composicao } : {}),
    ...(estilo.grifo ? { grifo: estilo.grifo } : {}),
    ...(estilo.alinhamento ? { alinhamento: estilo.alinhamento } : {}),
    ...(estilo.base ? { base: estilo.base } : {}),
    ...(estilo.assinatura ? { assinatura: estilo.assinatura } : {}),
  } : undefined;
  const titulo = id?.fonte_titulo ?? brand.fontes?.titulo ?? "Inter";
  const doCorpo = brand.fontes?.corpo ?? "Inter";
  const opcoes = [...new Set([doCorpo, ...(APOIOS[categoriaDaFonte(titulo)] ?? APOIOS.grotesca)])].slice(0, 3);
  const corpo = opcoes[estilo.corpo % opcoes.length];
  return { ...brand, ...(identidade ? { identidade } : {}), fontes: { ...brand.fontes, corpo } };
}
