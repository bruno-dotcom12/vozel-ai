// Rodada 22, banca 11 (auditoria da Prisma sobre a banca 10): regras de código para o gancho, sem custo. O gancho (a) só é pergunta se o founder a DIZ; (b) nunca insinua fraqueza da marca; (c) é um trecho
// que ele disse e que ABRE a fala (começa nos primeiros segundos); (d) se sustenta sozinho na tela. Quando o gancho atual falha, o código acha o primeiro trecho da abertura da fala que passa em tudo.
import { acharTrecho } from "./broll/ancoras";
import { MAX_CARACTERES_GANCHO, trechoSeSustenta, limparGancho } from "./gancho";
import { semFatoNovo } from "./gancho-reescrito";
import type { PalavraFinal } from "./legenda";

/** Quantas palavras do começo da fala contam como "abrir a fala" (uns 10 a 12 s de fala). */
export const PALAVRAS_DA_ABERTURA = 32;
/** Insinuar fraqueza ou fracasso da marca ("o protocolo não vende nada", "nada funciona", "erro", "prejuízo"). */
export const FRAQUEZA = /\b(n[aã]o (vende|vendem|funciona|funcionam|resolve|resolvem|adianta|serve|serve para nada)|nada (funciona|vende|resolve|adianta)|fracass\w*|falh\w*|prejuízo|prejuizo|desastre|quebr\w*|ninguém compra|ninguem compra|perd(i|emos|eu) (tudo|dinheiro|cliente\w*))\b/i;
const tira = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function regrasDoGancho(texto: string, palavras: readonly PalavraFinal[]): string[] {
  const motivos: string[] = [];
  const limpo = texto.replace(/[?!.…]+$/g, "").trim();
  if (!limpo) return ["vazio"];
  const pos = acharTrecho(limpo, palavras, 0, palavras.length);
  if (pos !== null) {
    if (pos > PALAVRAS_DA_ABERTURA) motivos.push("não abre a fala");
  } else if (/\?\s*$/.test(texto)) {
    motivos.push("pergunta que ele não diz"); // pergunta só se ele a diz, palavra por palavra
  } else {
    // gancho reescrito (permitido pelo Bruno): sem fato novo e feito das palavras da ABERTURA da fala
    const f = semFatoNovo(limpo, palavras.map((p) => p.texto).join(" "));
    if (!f.ok) motivos.push(`não é o que ele disse (${f.motivo})`);
    else {
      const conteudo = tira(limpo).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4);
      const abertura = new Set(palavras.slice(0, PALAVRAS_DA_ABERTURA).map((p) => tira(p.texto).replace(/[^a-z0-9]/g, "").slice(0, 5)));
      const achadas = conteudo.filter((w) => abertura.has(w.slice(0, 5))).length;
      if (conteudo.length && achadas / conteudo.length < 0.6) motivos.push("não abre a fala");
    }
  }
  if (FRAQUEZA.test(tira(texto)) || FRAQUEZA.test(texto)) motivos.push("insinua fraqueza da marca");
  const s = trechoSeSustenta(texto);
  if (!s.ok && s.motivo) motivos.push(s.motivo);
  return motivos;
}

/** Candidatos da abertura da fala: orações inteiras (entre pontuações) de 4 a 12 palavras (até 60 caracteres), sozinhas ou duas seguidas, as mais cedo primeiro; nunca cortadas no meio de uma ideia. */
export function candidatosDaAbertura(palavras: readonly PalavraFinal[]): string[] {
  const fim = Math.min(palavras.length, PALAVRAS_DA_ABERTURA + 8);
  const oracoes: string[][] = [];
  let atual: string[] = [];
  for (let k = 0; k < fim; k++) {
    atual.push(palavras[k].texto);
    if (/[.?!;:,]$/.test(palavras[k].texto) || k === fim - 1) { oracoes.push(atual); atual = []; }
  }
  const out: string[] = [];
  const limpa = (ws: string[]) => limparGancho(ws.join(" "), MAX_CARACTERES_GANCHO);
  for (let i = 0; i < oracoes.length; i++) {
    for (const ws of [oracoes[i], i + 1 < oracoes.length ? [...oracoes[i], ...oracoes[i + 1]] : null]) {
      if (!ws || ws.length < 4 || ws.length > 12) continue;
      const t = limpa(ws);
      // só vale a oração inteira (limparGancho não pode ter cortado palavras)
      if (t.length >= 14 && t.split(/\s+/).length === ws.length && !out.includes(t)) out.push(t);
    }
  }
  return out;
}

export interface GanchoEscolhido { texto: string; trocado: boolean; motivos: string[]; antes: string }

/** Mantém o gancho se passa nas regras; senão, o primeiro candidato da abertura que passa (todos ditos pelo founder); sem nenhum, mantém o atual e devolve os motivos. */
export function ganchoSeguro(atual: string, palavras: readonly PalavraFinal[]): GanchoEscolhido {
  const motivos = regrasDoGancho(atual, palavras);
  if (!motivos.length) return { texto: atual, trocado: false, motivos: [], antes: atual };
  for (const c of candidatosDaAbertura(palavras)) {
    if (regrasDoGancho(c, palavras).length === 0) return { texto: c.replace(/^\p{Ll}/u, (m) => m.toLocaleUpperCase("pt-BR")), trocado: true, motivos, antes: atual };
  }
  return { texto: atual, trocado: false, motivos, antes: atual };
}
