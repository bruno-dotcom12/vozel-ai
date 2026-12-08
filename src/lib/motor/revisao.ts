// Nível de cada item de revisão de uma peça (Rodada 8.1, decisão do Bruno): "bloqueia" só o que não pode sair sem a
// founder (dado faltando, trecho que uma guarda tirou e precisa ser reescrito, número ou fato sem fonte); o resto é
// "sugestao". Só "bloqueia" tira a peça das prontas. Puro, sem dependência de servidor: o motor marca as peças novas,
// a leitura da pauta marca as antigas (humanizarAnalise) e a tela pode chamar direto. Não muda o que a IA escreve.
// Também limpa texto de sistema que vazou para um item ("conferi o id errado"), frase por frase.
import { AVISO_IMOVEIS, AVISO_JURIDICO, AVISO_SAUDE, AVISO_SEGUROS } from "@/lib/aprendizado/avisos-guardas";

export type NivelRevisao = "bloqueia" | "sugestao";

export interface ItemRevisao {
  texto: string;
  nivel: NivelRevisao;
}

/** O que a tela e o motor leem de uma peça (post ou roteiro). */
export interface PecaRevisavel {
  fidelidade_publicacao?: { estado: "aprovado" | "bloqueado"; motivos: string[] };
  precisa_revisao?: string[];
  revisao?: ItemRevisao[];
  // Post
  gancho?: string;
  slides?: { titulo?: string; texto?: string }[];
  legendas?: Record<string, string | undefined>;
  chamada_final?: string;
  // Roteiro
  titulo?: string;
  gancho_tela?: string;
  cenas?: { fala?: string; tela?: string; como_gravar?: string }[];
  legenda?: string;
  dica_gravacao?: string;
  /** Foto da biblioteca que o motor pôs na capa do post (sem personalização). */
  midia_id?: string | null;
}

/**
 * O que a tela e a leitura da pauta sabem da capa (Rodada 8.2): a foto que está nela agora (a da personalização,
 * "midia:<id>" ou o id; null = capa sem foto; ausente = a do motor, midia_id) e as fotos da conta que não combinam com
 * o negócio pelo critério da Lente (foraDoNegocio em src/lib/midias, que já respeita o "Usar mesmo assim").
 */
export interface ContextoRevisao {
  fotoDaCapa?: string | null;
  fotosForaDoNegocio?: Iterable<string>;
}

const PREENCHER = /\[PREENCHER/i;
const sem = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * O que bloqueia, em texto sem acento e em minúsculas, em duas classes:
 * - Enquanto houver [PREENCHER] num texto visível da peça (dado faltando): as quatro guardas (saúde, OAB, Susep e
 *   imóveis: "Tirei uma frase que prometia..."), os números tirados por falta de fonte ("Tirei números que não estavam
 *   nas fontes", que deixa [PREENCHER] onde não dava), e o pedido de dado ("[PREENCHER", "Preencha", "precisa
 *   informar", "complete/inclua/acrescente ... antes de publicar" sem "se quiser"). Quando a founder completa o texto,
 *   o item vira sugestão sozinho.
 * - Sempre: número ou fato sem fonte ("sem fonte", "não está na sua memória"), nome técnico do sistema no texto,
 *   regra do conselho do nicho ("Regra do CFO: ...", guarda-nicho.ts, Rodada 9) e o portão de qualidade da Rodada 10
 *   ("Antes de publicar, confira: ..."; nas pautas antigas, "Não passou na conferência de qualidade (...)"): o texto
 *   não muda, a founder revê.
 */
const DEPENDE_DE_PREENCHER: RegExp[] = [
  /^tirei (uma frase que prometia|numeros que nao estavam nas fontes)/,
  /\[preencher/,
  /\bpreencha\b/,
  /\bprecisa (informar|preencher|completar)\b/,
];
const SEMPRE: RegExp[] = [
  /nome tecnico do sistema/,
  // Rodada 10: o portão de qualidade (qualidade/portao.ts, PREFIXO_PORTAO) reprovou duas vezes; o post não sai assim.
  // Pauta de verificação da R13: o texto novo, em português simples; o antigo continua nas pautas guardadas.
  /^nao passou na conferencia de qualidade\b/,
  /^antes de publicar, confira\b/,
  /^regra d[oa] (cfo|cfn|cfp|cfm)\b/,
  /\b(sem fonte|nao esta na sua memoria|nao encontrei (a|uma) fonte)\b/,
];
/**
 * Rodada 16 (suíte da Fase 2): o aviso de cada guarda (saúde, OAB, Susep, imóveis) é reconhecido pela própria constante,
 * não pelo começo da frase: o aviso da OAB mudou de texto e passou a sair como sugestão com o trecho apagado. Mudar o
 * texto de uma guarda não muda mais o nível.
 */
const AVISOS_DE_GUARDA = [AVISO_SAUDE, AVISO_JURIDICO, AVISO_SEGUROS, AVISO_IMOVEIS].map((a) => sem(a.trim()));
const COMPLETAR_ANTES = /\b(complete|inclua|acrescente)\b.*\bantes de (publicar|gravar|postar)\b/;
const OPCIONAL = /\bse (quiser|preferir|tiver)\b/;

/**
 * O nível de um item de revisão pelo texto. `temPreencher`: se algum texto visível da peça ainda tem [PREENCHER] (sem
 * saber, conta que tem). Função pura: a tela usa nas pautas antigas e com o post editado.
 */
export function nivelDoItem(texto: string, temPreencher = true): NivelRevisao {
  const t = sem(texto.trim());
  if (SEMPRE.some((re) => re.test(t))) return "bloqueia";
  const dado = AVISOS_DE_GUARDA.includes(t) || DEPENDE_DE_PREENCHER.some((re) => re.test(t)) || (COMPLETAR_ANTES.test(t) && !OPCIONAL.test(t));
  return dado && temPreencher ? "bloqueia" : "sugestao";
}

/**
 * Texto de sistema que não pode chegar à tela (a auditoria da Rodada 8 achou "A memória que usei é a da cliente, mas
 * conferi o id errado"): id, nome de campo, CONTEXTO, prompt, JSON, seção do sistema.
 */
const SISTEMA = /\b(id|ids|uuid|post_id|memoria_usada|memoria_founder|memória que usei|item da memória|contexto do motor|prompt|json|campo [a-z]+_[a-z_]+|seção \d+|padrao_referencia|em_alta_no_nicho|gatilho_(salvar|compartilhar)|trilho|enderecamento)\b/i;

/** Tira do item as frases com texto de sistema. null quando não sobra nada. */
export function limparItemRevisao(texto: string): string | null {
  const frases = texto.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const boas = frases.filter((f) => !SISTEMA.test(f));
  const t = boas.join(" ").trim();
  return t.length >= 8 ? t : null;
}

/** Todos os textos que vão ao ar ou à tela da peça. */
export function textosVisiveis(p: PecaRevisavel): string[] {
  return [
    p.gancho, p.titulo, p.gancho_tela, p.chamada_final, p.legenda, p.dica_gravacao,
    ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto]),
    ...Object.values(p.legendas ?? {}),
    ...(p.cenas ?? []).flatMap((c) => [c.fala, c.tela, c.como_gravar]),
  ].filter((t): t is string => typeof t === "string" && !!t);
}

export const ITEM_PREENCHER = "Falta um dado seu no texto (onde está [PREENCHER]). Complete antes de publicar.";
export const ITEM_FOTO_FORA = "A foto da capa não combina com o seu negócio. Troque a foto ou use a capa sem foto.";

/** "midia:<id>" ou o id puro; outro endereço (foto de fora da biblioteca) não é foto da conta. */
const idDaMidia = (f: string | null | undefined) => (f ? (/^midia:/i.test(f) ? f.slice(6) : /^[0-9a-f-]{36}$/i.test(f) ? f : null) : null);

/**
 * A capa usa foto que não combina com o negócio? Com o contexto, decide por ele; sem, vale o que o servidor já disse
 * (o item em `revisao`). Itens derivados (foto e [PREENCHER]) nunca vêm de precisa_revisao.
 */
function capaForaDoNegocio(p: PecaRevisavel, ctx?: ContextoRevisao): boolean {
  if (ctx?.fotosForaDoNegocio) {
    const fora = new Set(ctx.fotosForaDoNegocio);
    const capa = ctx.fotoDaCapa !== undefined ? idDaMidia(ctx.fotoDaCapa) : (p.midia_id ?? null);
    return !!capa && fora.has(capa);
  }
  return !!p.revisao?.some((i) => i.texto === ITEM_FOTO_FORA);
}

/**
 * Os itens de revisão da peça com o nível. Usa `revisao` se a peça já trouxer; senão, deriva de `precisa_revisao`
 * (limpo de texto de sistema). Em qualquer caso, [PREENCHER] num texto visível bloqueia: sem nenhum item que bloqueie,
 * entra ITEM_PREENCHER.
 */
export function itensDeRevisao(p: PecaRevisavel, ctx?: ContextoRevisao): ItemRevisao[] {
  // O nível é sempre recalculado com o texto de agora (a founder pode ter completado o [PREENCHER] no post editado);
  // o nível guardado em `revisao` não vale sozinho.
  const temPreencher = textosVisiveis(p).some((t) => PREENCHER.test(t));
  const textos = p.revisao?.length ? p.revisao.map((i) => i.texto) : (p.precisa_revisao ?? []);
  const avisoFidelidade = (t: string) => (t.startsWith("Rascunho bloqueado: ") && t.endsWith(" Edite e salve o texto para conferir novamente.")) || t === "Antes de publicar, corrija os fatos apontados e salve o texto para conferir novamente.";
  const vistos = new Set<string>();
  const itens: ItemRevisao[] = textos
    .map(limparItemRevisao)
    .filter((t): t is string => !!t && !(p.fidelidade_publicacao && avisoFidelidade(t)) && t !== ITEM_PREENCHER && t !== ITEM_FOTO_FORA && (vistos.has(t) ? false : (vistos.add(t), true)))
    .map((texto) => ({ texto, nivel: nivelDoItem(texto, temPreencher) }));
  // Se um item já bloqueia (a guarda que deixou o [PREENCHER], o dado que falta), ele explica: não repete.
  if (temPreencher && !itens.some((i) => i.nivel === "bloqueia")) {
    itens.unshift({ texto: ITEM_PREENCHER, nivel: "bloqueia" });
  }
  // Rodada 8.2: na pauta antiga, a capa pode ter ficado com a foto de catálogo que a tela já põe em "Não combinam".
  if (capaForaDoNegocio(p, ctx)) itens.unshift({ texto: ITEM_FOTO_FORA, nivel: "bloqueia" });
  if (p.fidelidade_publicacao?.estado === "bloqueado") {
    itens.unshift({ texto: `Rascunho bloqueado: ${p.fidelidade_publicacao.motivos.join(" ")} Edite e salve o texto para conferir novamente.`, nivel: "bloqueia" });
  }
  return itens;
}

/** A peça pode ser aprovada sem abrir: nenhum item que bloqueia (as sugestões não contam). */
export function pecaPronta(p: PecaRevisavel, ctx?: ContextoRevisao): boolean {
  return !itensDeRevisao(p, ctx).some((i) => i.nivel === "bloqueia");
}

/** A peça com `precisa_revisao` limpo e `revisao` preenchido (o motor e a leitura da pauta usam). */
export function comRevisao<P extends PecaRevisavel>(p: P, ctx?: ContextoRevisao): P {
  const revisao = itensDeRevisao({ ...p, revisao: undefined }, ctx);
  return { ...p, precisa_revisao: revisao.filter((i) => i.texto !== ITEM_PREENCHER && i.texto !== ITEM_FOTO_FORA).map((i) => i.texto), revisao };
}
