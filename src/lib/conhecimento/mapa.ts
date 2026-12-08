// O mapa do nicho compacto que vai no CONTEXTO do motor (Rodada 9), no prefixo em cache: a persona do post (pelo
// público que o founder escreveu), dores, objeções, consciência, modelos de gancho, temas que salvam, compartilham e
// vendem, e as regras do nicho completas. Orçamento de ~900 tokens: o que passa é cortado, nunca as regras. Mais os
// princípios de guarda do cânone como uma lista curta de "evite".
import type { MapaNicho, NivelConsciencia, Persona, Principio } from "./contrato";

/** O que o conhecimento acrescenta ao prefixo (mapa do nicho e instruções): ~900 tokens, fora as regras do nicho. */
export const ORCAMENTO_MAPA_TOKENS = 900;
export const ORCAMENTO_POST_TOKENS = 120;
/** As instruções de como usar (COMO_USAR_CONHECIMENTO, prompt-motor.ts) cabem nisso. */
export const ORCAMENTO_INSTRUCOES_TOKENS = 160;

/**
 * Tokens de um texto em português no tokenizador do Claude: cerca de 2,3 caracteres por token em JSON com acento
 * (medido na banca da Rodada 9: 4.080 caracteres a mais no prefixo viraram 1.748 tokens no livro de custos).
 */
export function estimarTokens(texto: string): number {
  return Math.ceil(texto.length / 2.3);
}

/** A primeira frase, até `max` caracteres (cortada na última vírgula ou palavra que couber). */
export function fraseCurta(t: string, max: number): string {
  const primeira = (t.trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? t.trim()).trim();
  if (primeira.length <= max) return primeira;
  const corte = primeira.slice(0, max);
  const k = Math.max(corte.lastIndexOf(", "), corte.lastIndexOf("; "));
  return `${(k > max * 0.5 ? corte.slice(0, k) : corte.slice(0, corte.lastIndexOf(" "))).trim()}.`;
}

export interface MapaNichoMotor {
  nicho: string;
  tipo: "b2b" | "b2c" | "misto";
  persona: { nome: string; quem: string; dores: string[]; objecoes: string[]; nivel_consciencia: NivelConsciencia; gatilho_de_compra: string };
  /** Modelos de gancho do nicho. */
  ganchos: string[];
  /** Temas que salvam, que compartilham e que vendem no nicho. */
  salvam: string[];
  compartilham: string[];
  vendem: string[];
  /** Conselho ou lei do nicho, o que é proibido e o que pede cuidado: sempre completos. */
  regras: { conselho_ou_lei: string; proibido: string[]; cuidado: string[] };
  /** Princípios de guarda do cânone (tipo_regra "guarda"), na frase curta: valem para todo post. */
  evite: string[];
}

const palavras = (t: string) => new Set(t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4));

/** A persona que mais divide palavras com o público que o founder escreveu; sem nenhuma em comum, a primeira. */
export function personaDoPublico(mapa: MapaNicho, publico: string | null | undefined): Persona {
  const alvo = palavras(publico ?? "");
  if (!alvo.size) return mapa.personas[0];
  let melhor = mapa.personas[0];
  let nota = 0;
  for (const p of mapa.personas) {
    const n = [...palavras(`${p.nome} ${p.quem}`)].filter((w) => alvo.has(w)).length;
    if (n > nota) {
      nota = n;
      melhor = p;
    }
  }
  return melhor;
}

/**
 * O mapa do nicho do tamanho do orçamento. Corta, nesta ordem e uma lista por vez: temas, modelos de gancho, dores e
 * objeções (até 1 de cada) e o "quem" da persona. Regras e "evite" nunca saem.
 */
export function mapaNichoCompacto(mapa: MapaNicho, publico: string | null | undefined, guardas: readonly Principio[], orcamento = ORCAMENTO_MAPA_TOKENS - ORCAMENTO_INSTRUCOES_TOKENS): MapaNichoMotor {
  const p = personaDoPublico(mapa, publico);
  const m: MapaNichoMotor = {
    nicho: mapa.nicho,
    tipo: mapa.b2b_ou_b2c,
    persona: { nome: p.nome, quem: p.quem, dores: p.dores.slice(0, 3), objecoes: p.objecoes.slice(0, 3), nivel_consciencia: p.nivel_consciencia, gatilho_de_compra: p.gatilho_de_compra },
    ganchos: mapa.o_que_distribui.ganchos.slice(0, 4),
    salvam: mapa.o_que_distribui.temas_que_salvam.slice(0, 3),
    compartilham: mapa.o_que_distribui.temas_que_compartilham.slice(0, 3),
    vendem: mapa.o_que_distribui.temas_que_vendem.slice(0, 3),
    regras: { conselho_ou_lei: mapa.regras_e_riscos.conselho_ou_lei, proibido: [...mapa.regras_e_riscos.proibido], cuidado: [...mapa.regras_e_riscos.cuidado] },
    evite: guardas.filter((g) => g.tipo_regra === "guarda" && !g.etiquetas.evitar_em.includes(mapa.nicho)).map((g) => fraseCurta(g.instrucao_motor, 60)),
  };
  const cabe = () => estimarTokens(JSON.stringify(m)) <= orcamento;
  const cortes: (() => boolean)[] = [
    () => tirar(m.vendem, 1), () => tirar(m.compartilham, 1), () => tirar(m.salvam, 1),
    () => tirar(m.ganchos, 2), () => tirar(m.persona.dores, 2), () => tirar(m.persona.objecoes, 2),
    () => encurtar(m.persona, "quem", 120), () => encurtar(m.persona, "gatilho_de_compra", 100),
    () => tirar(m.vendem, 0), () => tirar(m.compartilham, 0), () => tirar(m.persona.dores, 1),
    () => tirar(m.persona.objecoes, 1), () => tirar(m.ganchos, 1), () => tirar(m.salvam, 0),
    () => encurtar(m.persona, "quem", 70),
  ];
  for (const cortar of cortes) {
    while (!cabe() && cortar()) {
      /* corta até caber ou até o limite daquela lista */
    }
    if (cabe()) break;
  }
  return m;
}

/** Encurta um texto da persona para a primeira frase de até `max` caracteres. */
function encurtar(p: MapaNichoMotor["persona"], campo: "quem" | "gatilho_de_compra", max: number): boolean {
  if (p[campo].length <= max) return false;
  p[campo] = fraseCurta(p[campo], max);
  return true;
}

/** Tira o último item da lista se ela tem mais que `minimo`. */
function tirar(xs: string[], minimo: number): boolean {
  if (xs.length <= minimo) return false;
  xs.pop();
  return true;
}

/** As linhas dos princípios do post, para o pedido (fora do cache): id e a frase curta. */
export function linhasDosPrincipios(ps: readonly { id: string; instrucao: string }[]): string {
  return ps.map((p) => `${p.id}: ${p.instrucao}`).join(" | ");
}

/**
 * Os princípios do post como vão no pedido: a instrução curta (até 110 caracteres) e, se os dois juntos passarem de
 * ORCAMENTO_POST_TOKENS, só o primeiro.
 */
export function principiosDoPedido(ps: readonly Principio[]): { id: string; instrucao: string }[] {
  const curtos = ps.map((p) => ({ id: p.id, instrucao: fraseCurta(p.instrucao_motor, 110) }));
  return curtos.length > 1 && estimarTokens(linhasDosPrincipios(curtos)) > ORCAMENTO_POST_TOKENS ? curtos.slice(0, 1) : curtos;
}
