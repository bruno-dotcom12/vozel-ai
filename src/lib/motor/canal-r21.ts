// R21, regra geral nascida da Vegpet p2 e da Papelaria p1 (11/10): o plano de chamadas recomendado só atribui "direct" a um post
// quando as fontes mostram um canal de conversa; sem evidência, a vaga cai para o link da loja (ou para compartilhar, sem site).
// Duas de duas lojas online sem canal nas fontes inventaram "chame no direct para escolher/montar...". Ligado só com R20+R21.
import type { PlanoDaPauta } from "./chamadas";
import { decisoesBrunoR21Ligada } from "./decisoes-bruno-r21";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O que mostra que a empresa conversa com o cliente por algum canal (nunca o horário de atendimento sozinho). */
const CANAL = new RegExp([
  String.raw`\bwhats\s?app\b`, String.raw`\bzap\b`, String.raw`\bdirect\b`, String.raw`\bdm\b`, String.raw`\binbox\b`, String.raw`\bchat\b`,
  String.raw`\btelefone\b`, String.raw`\btel\.`, String.raw`\(\d{2}\)\s?\d{4,5}[-\s]?\d{4}`,
  String.raw`\bfale\s+(?:conosco|com\s+(?:a\s+gente|um\s+(?:atendente|consultor|especialista)))\b`,
  String.raw`\batendimento\s+(?:via|por|pelo|pela|no|na|online\s+por)\s+\w+`,
  String.raw`\b(?:chame|chama|mande\s+(?:uma\s+)?mensagem|entre\s+em\s+contato|agende|agendamento|solicite\s+(?:um\s+)?or[cç]amento)\b`,
].join("|"), "i");

/** As fontes (texto do site, páginas, ficha) mostram um canal de conversa? Uma só ocorrência basta. */
export function temCanalDeConversa(textos: readonly (string | null | undefined)[]): boolean {
  return textos.some((t) => !!t && CANAL.test(semAcento(t)));
}

/**
 * Troca o direct do plano recomendado quando não há canal nas fontes: o primeiro vira link (se a empresa tem site e o plano ainda não
 * tem link), o resto vira compartilhar. O plano que o founder escolheu, ou com oferta no direct, não é tocado.
 */
export function semDirectSemCanal(plano: PlanoDaPauta, op: { temCanal: boolean; temSite: boolean }): { plano: PlanoDaPauta; trocados: number } {
  if (!decisoesBrunoR21Ligada() || plano.modo !== "recomendado" || plano.oferta || op.temCanal) return { plano, trocados: 0 };
  const noDirect = plano.chamadas.find((c) => c.tipo === "direct");
  if (!noDirect) return { plano, trocados: 0 };
  const n = noDirect.quantidade;
  const jaTemLink = plano.chamadas.some((c) => c.tipo === "link");
  const paraLink = op.temSite && !jaTemLink ? 1 : 0;
  const somar = (lista: PlanoDaPauta["chamadas"], tipo: "link" | "compartilhar", q: number) => {
    if (q <= 0) return lista;
    const ja = lista.find((c) => c.tipo === tipo);
    return ja ? lista.map((c) => (c === ja ? { ...c, quantidade: c.quantidade + q } : c)) : [...lista, { tipo, quantidade: q }];
  };
  let chamadas = plano.chamadas.filter((c) => c.tipo !== "direct");
  chamadas = somar(chamadas, "link", paraLink);
  chamadas = somar(chamadas, "compartilhar", n - paraLink);
  return { plano: { ...plano, chamadas }, trocados: n };
}
