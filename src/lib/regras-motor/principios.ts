import { decisoesBrunoR20Ligada, principioConflitaComJargao } from "@/lib/motor/decisoes-bruno";
// Os princípios aprovados no prompt (Rodada 17, Frente A; Forja): o motor lê as regras ligadas e põe só o princípio, no
// pedido de cada etapa (estrategista, post, legenda e roteiro). Nunca o porquê, a origem, a pergunta nem o comentário do
// Bruno: o que vai ao modelo é o que ele aprovou como regra geral. Puro e leve (sem zod do motor nem rede): quem monta o
// pedido (paralelo.ts, estrategista.ts) chama daqui, e sem regra aplicável nada muda (o pedido é o de hoje, byte a byte).
import type { FormatoMotor } from "@/lib/motor/constantes";
import { regrasParaEtapa, type Etapa, type RegraMotor } from "./contrato";

/** O formato da peça como o motor a conhece (o "fio" é o carrossel de prints; "roteiro" é o vídeo). */
export type FormatoDaPeca = FormatoMotor | "fio" | "roteiro";

const FORMATO_DA_REGRA: Record<FormatoDaPeca, string> = {
  estatico: "imagem-unica",
  carrossel: "carrossel",
  noticia_comentada: "imagem-unica",
  print_de_tweet: "print-tweet",
  citacao: "citacao",
  dado_de_impacto: "dado-impacto",
  bastidor: "bastidor-founder",
  fio: "carrossel",
  roteiro: "roteiro",
};

/** O nome de formato que o alcance da regra usa (os de Formato em lib/types, mais "roteiro"). */
export const formatoDaRegra = (f: FormatoDaPeca): string => FORMATO_DA_REGRA[f];

/** Os formatos que o alcance de uma regra aceita: o proponente não propõe outro nome. */
export const FORMATOS_DO_ALCANCE: readonly string[] = [
  "carrossel", "imagem-unica", "print-tweet", "citacao", "lista", "antes-depois", "dado-impacto", "bastidor-founder", "roteiro",
];

export const CABECALHO_DOS_PRINCIPIOS =
  "PRINCÍPIOS APROVADOS (valem para esta peça, junto das regras do sistema; se um deles pedir algo que uma regra de fatos, de saúde ou de publicidade proíbe, a proibição vence):";
export const CABECALHO_DA_SECAO =
  "# Princípios aprovados (valem para escolher assunto, forma e gancho de cada vaga, junto das regras acima; a proibição de fatos, saúde e publicidade vence)";

/** As ligadas que servem a alguma das etapas e a algum dos formatos, sem repetir, da mais antiga para a mais nova. */
function regrasDoPedido(regras: readonly RegraMotor[] | undefined, etapas: readonly Etapa[], formatos: readonly string[]): RegraMotor[] {
  if (!regras?.length) return [];
  const achadas = new Map<string, RegraMotor>();
  for (const e of etapas) for (const f of formatos) for (const r of regrasParaEtapa(regras, e, f)) { if (!decisoesBrunoR20Ligada() || !principioConflitaComJargao(r.principio)) achadas.set(r.id, r); }
  const quando = (r: RegraMotor) => r.ligada_em ?? r.criada_em;
  return [...achadas.values()].sort((a, b) => quando(a).localeCompare(quando(b)) || a.id.localeCompare(b.id));
}

const umaLinha = (t: string) => t.replace(/\s*\n\s*/g, " ").trim();

/** Onde o princípio vale no post: nada quando é das lâminas e da legenda, senão o lugar entre parênteses. */
function ondeValeNoPost(r: RegraMotor): string {
  const lamina = r.alcance.etapas.includes("escritor");
  const legenda = r.alcance.etapas.includes("legenda");
  return lamina && legenda ? "" : legenda ? "(na legenda) " : "(nas lâminas) ";
}

/**
 * O bloco de princípios do pedido de uma peça: "post" (lâminas e legenda, que o mesmo pedido escreve) ou "roteiro".
 * Vazio quando nenhuma regra ligada serve. Cada princípio diz onde vale quando é só das lâminas ou só da legenda.
 */
export function linhasDosPrincipiosDaPeca(regras: readonly RegraMotor[] | undefined, peca: "post" | "roteiro", formato: string): string[] {
  const doPedido = regrasDoPedido(regras, peca === "post" ? ["escritor", "legenda"] : ["roteiro"], [formato]);
  if (!doPedido.length) return [];
  return [CABECALHO_DOS_PRINCIPIOS, ...doPedido.map((r, i) => `${i + 1}. ${peca === "post" ? ondeValeNoPost(r) : ""}${umaLinha(r.principio)}`)];
}

export const CABECALHO_DA_REESCRITA =
  "PRINCÍPIOS APROVADOS (o texto foi escrito com eles; a correção pedida não os desfaz. Se a correção pedida ou uma regra de fatos, saúde ou publicidade chocar com um deles, a correção e a proibição vencem):";

/**
 * Rodada 17: o bloco de princípios do pedido de uma REESCRITA (tiques, portão, ciclo, cirurgia, roteiros). A peça foi
 * escrita com as regras da etapa dela; a reescrita que não as conhece as desfaz (R16). Mesmas regras, mesma ordem e só o
 * princípio, com o cabeçalho de quem corrige. `formatos` vale para os posts de um pedido só (os trechos de vários posts);
 * `legenda: false` é a cirurgia que não mexe na legenda. Vazio quando nenhuma regra ligada serve: o pedido é o de hoje.
 */
export function linhasDosPrincipiosDaReescrita(
  regras: readonly RegraMotor[] | undefined,
  peca: "post" | "roteiro",
  formatos: readonly string[],
  op: { legenda?: boolean } = {},
): string[] {
  const etapas: Etapa[] = peca === "roteiro" ? ["roteiro"] : op.legenda === false ? ["escritor"] : ["escritor", "legenda"];
  const doPedido = regrasDoPedido(regras, etapas, formatos);
  if (!doPedido.length) return [];
  return [CABECALHO_DA_REESCRITA, ...doPedido.map((r, i) => `${i + 1}. ${peca === "post" ? ondeValeNoPost(r) : ""}${umaLinha(r.principio)}`)];
}

/** O mesmo bloco como texto para o pedido da reescrita ("" quando não há regra que sirva). */
export function blocoDosPrincipiosDaReescrita(...args: Parameters<typeof linhasDosPrincipiosDaReescrita>): string {
  return linhasDosPrincipiosDaReescrita(...args).join("\n");
}

/**
 * A seção do estrategista: as regras da etapa que servem a algum formato do lote (a regra sem formato serve a todos), e
 * uma linha em branco no fim, no estilo das outras seções do pedido dele.
 */
export function secaoDosPrincipiosDoLote(regras: readonly RegraMotor[] | undefined, formatos: readonly string[]): string[] {
  const doPedido = regrasDoPedido(regras, ["estrategista"], formatos);
  if (!doPedido.length) return [];
  return [CABECALHO_DA_SECAO, ...doPedido.map((r, i) => `${i + 1}. ${umaLinha(r.principio)}`), ""];
}
