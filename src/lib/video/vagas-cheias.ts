// Rodada 22, banca 14 (Bruno: "pode": trecho cheio curto cobre o rosto; vagas preenchidas por elementos em TELA CHEIA, nunca B-roll de ambiente): cada vaga de cobertura (cobertura-alvo.ts) vira uma
// frase-chave da PRÓPRIA fala em tela cheia (as 2 a 4 palavras que carregam o sentido da vaga, em caixa alta, a palavra de destaque ou o número primeiro). Nada inventado: tudo copiado da fala. Puro.
import type { PalavraFinal } from "./legenda";
import type { Vaga } from "./cobertura-alvo";
import { ehLigacao } from "./legenda-catalogo";

const MAX_CARACTERES = 34;
/** Auditoria da 14 (a tela de cor foi vetada): a frase-chave vira CARTÃO de 45-60% da largura no lugar livre, com letra de pelo menos 96 px: cabem ~17 caracteres (1 a 2 palavras). */
export const FRASE_DO_CARTAO = { maxCaracteres: 17, maxPalavras: 2 } as const;
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Palavras que sozinhas não carregam sentido (pronomes, auxiliares, conectores, verbos de ligação): nunca abrem nem fecham a frase-chave. */
const FRACAS = new Set(["isso", "essa", "esse", "esta", "este", "aqui", "ali", "entao", "porque", "tambem", "ainda", "muito", "mais", "como", "mas", "que", "tipo", "coisa", "gente", "voce", "voces", "eu", "nos", "nosso", "nossa", "dele", "dela", "deles", "tal", "tem", "tinha", "foi", "era", "vai", "vem", "ser", "estar", "esta", "estava", "passa", "fazem", "faz", "fazer", "pode", "podem", "podia", "tambem", "agora", "depois", "antes", "sobre", "para", "pra", "mesmo", "assim", "ate", "ele", "ela", "eles", "elas", "meu", "minha", "seu", "sua", "ter", "tenho", "temos", "disso", "nisso", "desse", "dessa", "aquele", "aquela", "quando", "onde", "ficou", "fica", "so", "ja", "vez", "algo", "tudo"]);
const NOTA_MINIMA = 9;

export interface ElementoDeVaga { ini_ms: number; fim_ms: number; estilo: "marca"; elemento: { modelo: "tela_cheia"; texto: string }; rect: { x: number; y: number; w: number; h: number }; fundo_cheio: true; frase_da_fala: string }

/** A frase-chave de uma vaga: a sequência de 2 a 4 palavras de conteúdo mais carregada (destaque, número ou palavra longa), como foi dita. null se a vaga só tem ligação e palavra fraca. */
export function fraseDaVaga(vaga: Vaga, palavras: readonly PalavraFinal[], destaques: ReadonlySet<number> = new Set(), op: { maxCaracteres?: number; maxPalavras?: number } = {}): string | null {
  return melhorFrase(vaga, palavras, destaques, op)?.frase ?? null;
}

/** A nota da melhor frase da vaga (null se não há frase boa): quem escolhe as vagas prefere as de nota alta e descarta as sem sentido ("TEM", "PASSA"). */
export function notaDaVaga(vaga: Vaga, palavras: readonly PalavraFinal[], destaques: ReadonlySet<number> = new Set(), op: { maxCaracteres?: number; maxPalavras?: number } = {}): number | null {
  const m = melhorFrase(vaga, palavras, destaques, op);
  return m && m.nota >= NOTA_MINIMA ? m.nota : null;
}

function melhorFrase(vaga: Vaga, palavras: readonly PalavraFinal[], destaques: ReadonlySet<number>, op: { maxCaracteres?: number; maxPalavras?: number } = {}): { frase: string; nota: number; indice: number } | null {
  const maxC = op.maxCaracteres ?? MAX_CARACTERES, maxP = op.maxPalavras ?? 4;
  const dentro = palavras.filter((p) => p.ini_ms >= vaga.ini_ms && p.fim_ms <= vaga.fim_ms);
  const util = (p: PalavraFinal) => !ehLigacao(p.texto) && !FRACAS.has(norm(p.texto)) && (norm(p.texto).length >= 4 || /\d/.test(p.texto));
  let melhor: PalavraFinal[] = [];
  let nota = -1;
  for (let i = 0; i < dentro.length; i++) {
    for (let n = op.maxPalavras ? 1 : 2; n <= maxP && i + n <= dentro.length; n++) {
      const g = dentro.slice(i, i + n);
      if (!util(g[0]) || !util(g[g.length - 1])) continue;
      const t = g.map((p) => p.texto.replace(/[,.;:!?…]+$/, "")).join(" ");
      if (t.length > maxC) continue;
      const pontos = g.reduce((s, p) => s + (destaques.has(p.indice) ? 6 : 0) + (/\d/.test(p.texto) ? 5 : 0) + (util(p) ? Math.min(5, norm(p.texto).length / 2) : -1), 0) + (n === 2 || n === 3 ? 1 : 0);
      if (pontos > nota) { nota = pontos; melhor = g; }
    }
  }
  if (!melhor.length) {
    const u = dentro.filter(util).sort((a, b) => norm(b.texto).length - norm(a.texto).length)[0];
    if (!u) return null;
    melhor = [u];
    nota = (destaques.has(u.indice) ? 6 : 0) + (/\d/.test(u.texto) ? 5 : 0) + Math.min(5, norm(u.texto).length / 2);
  }
  const t = melhor.map((p) => p.texto.replace(/[,.;:!?…]+$/, "")).join(" ").toLocaleUpperCase("pt-BR");
  return t.length >= 3 && t.length <= maxC ? { frase: t, nota, indice: melhor[0].indice } : null;
}

/** O pedido de cartão de uma vaga (modelo entidade sem logo: a frase-chave em wordmark, 648 px de largura, sobe de baixo); o planejador acha o lugar livre ou descarta. */
export function pedidoDeCartaoDaVaga(vaga: Vaga, palavras: readonly PalavraFinal[], destaques?: ReadonlySet<number>): { palavra_indice: number; modelo: "entidade"; texto: string } | null {
  const m = melhorFrase(vaga, palavras, destaques ?? new Set(), FRASE_DO_CARTAO);
  return m ? { palavra_indice: m.indice, modelo: "entidade", texto: m.frase } : null;
}

export function elementosDasVagas(vagas: readonly Vaga[], palavras: readonly PalavraFinal[], destaques?: ReadonlySet<number>): ElementoDeVaga[] {
  const out: ElementoDeVaga[] = [];
  for (const v of vagas) {
    const frase = fraseDaVaga(v, palavras, destaques);
    if (!frase) continue;
    out.push({ ini_ms: v.ini_ms, fim_ms: v.fim_ms, estilo: "marca", elemento: { modelo: "tela_cheia", texto: frase }, rect: { x: 0, y: 0, w: 1080, h: 1920 }, fundo_cheio: true, frase_da_fala: frase });
  }
  return out;
}
