// Rodada 13 (motor automático, não roteiro por empresa): o caso que o post apresenta como real (o tipo de cliente e o
// negócio dele, o cenário, o nome de uma empresa) só vale se estiver nas fontes da marca (memória, conhecimento do
// founder, site, materiais, Instagram). Regra geral, para qualquer nicho, no lugar da lista fixa de "cenários batidos"
// (a "distribuidora de bebidas" das notas da r10). O nome de pessoa fica com a regra do nome inventado (portao.ts).
// Módulo puro: o portão dos posts, o dos roteiros e a auditoria da cadeia usam.
import { radical } from "@/lib/radar/semelhanca";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O trecho conta um caso acontecido: cliente, atendimento, alguém que procurou, um tempo passado. Texto sem acento. */
const CASO = /\b(clientes?|pacientes?|alun[oa]s?|atend(emos|i|eu|ia|iamos)|ajud(amos|ei|ou)|acompanh(ei|amos|ou)|assessor(amos|ei|ou)|receb(emos|i)|conheci|procurou|ligou|chamou|escreveu|semana passada|mes passado|ano passado|outro dia|esses dias|certa vez|ontem)\b/;

const FRASE = "([a-z]+(?:\\s+[a-z]+){0,4})";
/** "dono de uma X" (só num trecho de caso: "se você é dono de uma X" fala com o leitor). */
const DONO_DE = new RegExp(`\\b(?:dono|dona|donos|donas|socio|socia|gerente|proprietari[oa]s?|responsavel)\\s+d[aeo]s?\\s+(?:um|uma)\\s+${FRASE}`, "g");
/** "atendemos uma X", "ajudei um X". */
const VERBO_DE_CASO = new RegExp(`\\b(?:atendemos|atendi|ajudamos|ajudei|acompanhei|acompanhamos|assessoramos|assessorei|recebemos|recebi|conheci|visitei|visitamos)\\s+(?:um|uma)\\s+${FRASE}`, "g");
/** "uma X me procurou", "um X nos ligou". */
const PROCUROU = /\b(?:um|uma)\s+([a-z]+(?:\s+[a-z]+){0,3}?)\s+(?:me|nos)\s+(?:procurou|ligou|chamou|escreveu|mandou)\b/g;

/** Onde a frase do cenário acaba. */
const CORTE = new Set(
  "que com e em no na nos nas ha foi era estava tinha tem me se nos ao aos pelo pela para pra por quando onde porque mas ou o a os as um uma lhe ja so nao muito mais".split(" "),
);
const LIGA = new Set(["de", "do", "da", "dos", "das"]);
/** Palavra que não faz cenário: o papel da pessoa ou o porte, sem dizer o negócio. */
const GENERICO = new Set(
  `cliente clientes paciente pacientes aluno aluna alunos alunas pessoa pessoas empresa empresas negocio negocios
  empresario empresaria empreendedor empreendedora familia mae pai amigo amiga senhora senhor moca rapaz casal
  profissional colega caso dono dona marca time equipe pequena pequeno pequenas pequenos grande grandes media medio
  nova novo familiar local outra outro certa certo amiga conhecida conhecido`.split(/\s+/).filter(Boolean),
);
/** Adjetivo que completa o tipo ("clínica veterinária", "loja virtual"); verbo ("perdia", "fechou") não entra. */
const ADJETIVO = /(ari[ao]s?|al|ais|ar|ic[ao]s?|os[ao]s?|iv[ao]s?|ense|an[ao]s?|eir[ao]s?|ent[ae]s?|il|eis|ual)$/;

/** O cenário depois do artigo: o tipo, com "de X" ou um adjetivo. */
function cenarioDa(frase: string): string[] | null {
  const t = frase.split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < t.length && GENERICO.has(t[i]) && !CORTE.has(t[i + 1] ?? "") && t[i + 1] && !LIGA.has(t[i + 1])) i++;
  const head = t[i];
  if (!head || CORTE.has(head)) return null;
  const partes = [head];
  const prox = t[i + 1];
  if (prox && LIGA.has(prox) && t[i + 2] && !CORTE.has(t[i + 2])) partes.push(prox, t[i + 2]);
  else if (prox && !CORTE.has(prox) && ADJETIVO.test(prox)) partes.push(prox);
  return partes;
}

/** Negócios que, seguidos de um nome com maiúscula, apresentam uma empresa ("a loja Bella Moda"). */
const CABECAS = new Set(
  `empresa loja clinica escritorio restaurante padaria academia distribuidora fabrica oficina farmacia consultorio agencia
  escola startup construtora transportadora imobiliaria mercado supermercado salao studio estudio petshop confeitaria
  hamburgueria pizzaria cafeteria hotel pousada lanchonete industria fazenda`.split(/\s+/).filter(Boolean),
);
const NOME_DE_EMPRESA = /(\p{L}+)\s+(\p{Lu}[\p{L}'&]+(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'&]+){0,3})/gu;
const NAO_E_EMPRESA = new Set(["instagram", "linkedin", "facebook", "whatsapp", "google", "brasil", "sus", "anvisa", "pix", "receita"]);

/**
 * Os cenários e as empresas que o texto apresenta como caso real e que não estão nas fontes (sem acento, sem repetir).
 * `ignorar`: palavras da marca e do founder (sem acento). Sem fontes, nada (a regra não roda).
 */
export function cenariosInventados(texto: string, fontes: string, ignorar: Iterable<string> = []): string[] {
  if (!fontes.trim()) return [];
  return cenarios(texto, fontes, ignorar);
}

/**
 * Todos os cenários e empresas que o texto apresenta como caso real, estejam ou não nas fontes (a auditoria da cadeia
 * conta os que se repetem entre marcas).
 */
export function cenariosDoTexto(texto: string, ignorar: Iterable<string> = []): string[] {
  return cenarios(texto, null, ignorar);
}

function cenarios(texto: string, fontes: string | null, ignorar: Iterable<string>): string[] {
  if (!texto.trim()) return [];
  const radicais = new Set(semAcento(fontes ?? "").split(/[^a-z0-9]+/).filter(Boolean).map(radical));
  const fontesPlanas = ` ${semAcento(fontes ?? "").replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const ign = new Set([...ignorar].map(semAcento));
  const out = new Set<string>();
  for (const trecho of texto.split(/(?<=[.!?…])\s+|\n+/)) {
    const s = semAcento(trecho);
    const frases = [
      ...(CASO.test(s) ? [...s.matchAll(DONO_DE)].map((m) => m[1]) : []),
      ...[...s.matchAll(VERBO_DE_CASO)].map((m) => m[1]),
      ...[...s.matchAll(PROCUROU)].map((m) => m[1]),
    ];
    for (const f of frases) {
      const partes = cenarioDa(f);
      if (!partes) continue;
      const conteudo = partes.filter((p) => !LIGA.has(p) && p.length >= 3);
      if (!conteudo.length || conteudo.every((p) => GENERICO.has(p))) continue;
      if (conteudo.some((p) => !GENERICO.has(p) && !radicais.has(radical(p)))) out.add(partes.join(" "));
    }
    for (const m of trecho.matchAll(NOME_DE_EMPRESA)) {
      if (!CABECAS.has(semAcento(m[1]))) continue;
      const nome = semAcento(m[2]).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      const palavras = nome.split(" ").filter((w) => w.length >= 2 && !LIGA.has(w));
      if (!palavras.length || palavras.every((w) => NAO_E_EMPRESA.has(w) || ign.has(w))) continue;
      if (!fontesPlanas.includes(` ${nome} `)) out.add(`${semAcento(m[1])} ${nome}`);
    }
  }
  return [...out];
}
