// Rodada 15C (Fase 2): julgamento em pares (data/referencias-bruno/02-regua-do-avaliador.md, seção 2). O juiz vê dois
// posts do mesmo formato e escolhe o que o Bruno postaria; a comparação roda nas duas ordens (A/B e B/A) e só vale
// vitória quando as duas concordam, senão é empate e vai para a fila do Bruno. O ranking de vários posts sai por
// Bradley-Terry (não Elo). A rubrica segue os pesos da régua e a constituição v1, com as âncoras girando.
import { blocosDasAncoras } from "./ancoras";
import { blocoDeImagem, chamarAvaliador, type BlocoAvaliador } from "./chamada";
import { rotacaoPadrao } from "./subjetivo";
import type { ImagemPeca } from "./tipos";
import { notasR19Ligada } from "@/lib/motor/notas-r19";

export type FormatoPar = "carrossel" | "unico" | "roteiro";

/** Print de tweet, bastidor, citação e imagem são post de uma lâmina: o mesmo formato no par. */
export const formatoDoPar = (formato: string): FormatoPar => (formato === "carrossel" ? "carrossel" : formato === "roteiro" ? "roteiro" : "unico");

export interface PecaParaComparar {
  id: string;
  formato: FormatoPar;
  /** O texto da peça (lâminas, legenda), quando houver. */
  texto?: string;
  /** As lâminas renderizadas ou a mídia do radar (capa primeiro). */
  imagens?: ImagemPeca[];
  nicho?: string;
}

export interface JulgamentoOrdem {
  /** Qual dos dois, na ordem em que foram mostrados. */
  escolha: "1" | "2";
  certeza: "alta" | "media" | "baixa";
  motivo: string;
  dolares: number;
  /** Rodada 19, Onda 5 (J3, NOTAS_R19=1): qual dos dois uma pessoa de fora entende de primeira. Não muda a escolha. */
  entende?: "1" | "2" | "empate";
}

export type ChamarPar = (primeiro: PecaParaComparar, segundo: PecaParaComparar, op: OpcoesPar) => Promise<JulgamentoOrdem>;

export interface OpcoesPar {
  /** Qual rodada de âncoras usar (quem chama gira, por exemplo a cada 8 chamadas, para aproveitar o cache). */
  rotacao?: number;
  /** Ids que nunca entram como âncora (as peças do teste congelado). */
  excluir?: string[];
  imagemDaReferencia?: (id: string) => ImagemPeca | null;
  /** A chamada ao modelo; nos testes, um juiz falso. */
  chamar?: ChamarPar;
  /**
   * Duas versões da mesma vaga (o juiz às cegas entre rodadas do motor): aceita formatos diferentes e avisa o juiz. Para
   * ordenar peças diferentes, nunca: só o mesmo formato.
   */
  vaga?: boolean;
}

export interface ResultadoPar {
  a: string;
  b: string;
  vencedor: "a" | "b" | "empate";
  /** Rodada 19 (J3): quem as duas ordens dizem que se entende de primeira (só com NOTAS_R19=1); empate se discordam. */
  entende?: "a" | "b" | "empate";
  ordens: (JulgamentoOrdem & { primeiro: string })[];
  dolares: number;
}

export const RUBRICA_PAR = `Você é o avaliador de um produto que escreve posts de Instagram para pequenos negócios brasileiros, e julga como o Bruno, o dono do produto. Você não escreveu nenhum dos dois posts. A pergunta é sempre uma: qual dos dois o Bruno postaria? Ou seja, qual tem mais chance real de viralizar: parar o dedo, ser mandado para alguém, ser salvo e construir a autoridade da marca.

Leia como quem rola o feed: primeiro só a capa (ou a primeira fala), depois o resto uma vez, a legenda por último e com pouco peso. Julgue o que o leitor sente; capricho, quantidade de texto e de dados não contam a favor.

O que pesa, nesta ordem (os números são o peso de cada coisa na régua do Bruno):
1. Gancho (25): a capa cria tensão ou curiosidade e só se resolve deslizando; quem não conhece a marca entende de primeira e sente na pele (perda, medo, vergonha, desejo). Slogan, título de lista, clichê e abstração perdem.
2. Mandaria para alguém (20): dá para pensar numa pessoa específica para quem mandar; o post fala de uma situação que muita gente do mesmo grupo vive e reconhece em si; tem emoção ou humor que a pessoa quer mostrar.
3. Salvaria (15): entrega algo para guardar e usar depois (passos, lista, a conta, a frase pronta). Passo a passo com uma imagem por passo é o que ele mais salva. Anúncio não é conteúdo.
4. História (15): caso concreto, conflito e virada, cada lâmina puxa a seguinte, contada em poucas frases (uma ideia por lâmina).
5. Imagem e design (15): imagem na capa e na maioria das lâminas, ligada ao texto da lâmina e com cara de real (sem cara de IA nem de banco de imagem); foto atrás do texto com uma frase de impacto, ou várias imagens com uma frase só; fonte com personalidade e fácil de ler, sem transparência que apague; grifo no que importa. Letra pequena e lâmina cheia de texto perdem.
6. Voz (5): fala de gente, sem cara de IA (frases montadas, ritmo de redação, palavras que ninguém fala). Cara de IA derruba o post mesmo bem escrito.
7. Chamada (5): termina com um convite humano que nasce da história.

O que derruba de vez: muito texto por lâmina, carrossel sem imagem, imagem que não tem a ver com o texto, voz de IA, história fraca. Post que viraliza só por ser de uma pessoa famosa não conta como mérito: julgue o post, não a fama.

Desempate: entre dois parecidos, ganha o mais curto e direto, que a pessoa leria até o fim. Os dois são do mesmo formato; compare como iguais.

Os exemplos do gosto do Bruno vêm antes dos posts: use para calibrar, nunca para copiar. Responda só com o JSON pedido: "escolha" é "1" ou "2" (o post que ele postaria, na ordem mostrada), "certeza" é "alta", "media" ou "baixa", e "motivo" é uma frase com o que decidiu.`;

const SCHEMA_PAR = {
  type: "object",
  properties: { escolha: { type: "string", enum: ["1", "2"] }, certeza: { type: "string", enum: ["alta", "media", "baixa"] }, motivo: { type: "string" } },
  required: ["escolha", "certeza", "motivo"],
  additionalProperties: false,
};

/**
 * Rodada 19, Onda 5 (J3, decisão do Bruno de 07/10): a pergunta "dá para entender de primeira?" vai na mesma chamada, só com NOTAS_R19=1, e não muda
 * a escolha (o Bruno joga fora por confusão o que o juiz acha humano). Sem a chave o pedido e o esquema são os de sempre.
 */
export const perguntaDoPar = (r19: boolean): string =>
  r19
    ? 'Qual dos dois o Bruno postaria? Responda com o JSON: {"escolha": "1" ou "2", "certeza": "alta" | "media" | "baixa", "motivo": "uma frase", "entende": "1" | "2" | "empate"}. Em "entende", diga qual dos dois uma pessoa de fora, que não conhece o ramo do negócio, entende de primeira, lendo uma vez, sem reler e sem palavra do ramo que ele não explique ("empate" só se for igual). Isso não muda a escolha acima.'
    : 'Qual dos dois o Bruno postaria? Responda com o JSON: {"escolha": "1" ou "2", "certeza": "alta" | "media" | "baixa", "motivo": "uma frase"}';
export const schemaDoPar = (r19: boolean) =>
  r19 ? { ...SCHEMA_PAR, properties: { ...SCHEMA_PAR.properties, entende: { type: "string", enum: ["1", "2", "empate"] } }, required: [...SCHEMA_PAR.required, "entende"] } : SCHEMA_PAR;

const NOME_FORMATO: Record<FormatoPar, string> = { carrossel: "carrossel", unico: "post de uma imagem", roteiro: "roteiro de vídeo" };

function blocosDaPeca(rotulo: string, p: PecaParaComparar): BlocoAvaliador[] {
  const imgs = p.imagens ?? [];
  const cab = `## Post ${rotulo} (${NOME_FORMATO[p.formato]}${p.nicho ? `, ${p.nicho}` : ""})${imgs.length ? `: ${imgs.length} imagem(ns), a primeira é a capa` : ""}`;
  return [{ type: "text", text: p.texto ? `${cab}\n${p.texto}` : cab }, ...imgs.map(blocoDeImagem)];
}

/** Uma ordem: o modelo vê o 1 e o 2 e escolhe. */
export const julgarOrdem: ChamarPar = async (primeiro, segundo, op) => {
  const r19 = notasR19Ligada();
  const fixos = blocosDasAncoras(op.rotacao ?? 0, { excluir: op.excluir, imagemDaReferencia: op.imagemDaReferencia });
  const blocos = [
    ...blocosDaPeca("1", primeiro),
    ...blocosDaPeca("2", segundo),
    ...(primeiro.formato !== segundo.formato
      ? [{ type: "text" as const, text: "Atenção: são duas versões da mesma vaga (o mesmo assunto e a mesma marca), em formatos diferentes. Compare qual o Bruno postaria, sem dar ponto ao formato por ser maior ou menor." }]
      : []),
    { type: "text" as const, text: perguntaDoPar(r19) },
  ];
  const { json, dolares } = await chamarAvaliador(RUBRICA_PAR, fixos, blocos, schemaDoPar(r19), "avaliador-par", 4000);
  const j = (json ?? {}) as { escolha?: unknown; certeza?: unknown; motivo?: unknown; entende?: unknown };
  const escolha = String(j.escolha) === "2" ? "2" : String(j.escolha) === "1" ? "1" : null;
  if (!escolha) throw new Error("O avaliador não escolheu um dos dois.");
  const certeza = j.certeza === "alta" || j.certeza === "baixa" ? j.certeza : "media";
  const entende = r19 && (j.entende === "1" || j.entende === "2" || j.entende === "empate") ? j.entende : null;
  return { escolha, certeza, motivo: typeof j.motivo === "string" ? j.motivo.trim() : "", dolares, ...(entende ? { entende } : {}) };
};

/** Compara dois posts do mesmo formato nas duas ordens; vitória só quando as duas concordam. */
export async function compararPosts(a: PecaParaComparar, b: PecaParaComparar, op: OpcoesPar = {}): Promise<ResultadoPar> {
  if (a.formato !== b.formato && !op.vaga) throw new Error(`Par de formatos diferentes (${a.formato} e ${b.formato}): compare só posts do mesmo formato.`);
  const chamar = op.chamar ?? julgarOrdem;
  // Sem rodada dada (produção), a do par: estável para o mesmo par, as duas ordens com as mesmas âncoras.
  const opPar = { ...op, rotacao: op.rotacao ?? rotacaoPadrao([a.id, b.id].sort().join("|")) };
  const [ab, ba] = await Promise.all([chamar(a, b, opPar), chamar(b, a, opPar)]);
  const primeiraA = ab.escolha === "1";
  const segundaA = ba.escolha === "2";
  const vencedor = primeiraA && segundaA ? "a" : !primeiraA && !segundaA ? "b" : "empate";
  // Rodada 19 (J3): o "entende" também só vale quando as duas ordens apontam o mesmo post.
  const entende = ab.entende && ba.entende ? (ab.entende === "1" && ba.entende === "2" ? "a" : ab.entende === "2" && ba.entende === "1" ? "b" : "empate") : undefined;
  return { a: a.id, b: b.id, vencedor, ...(entende ? { entende } : {}), ordens: [{ ...ab, primeiro: a.id }, { ...ba, primeiro: b.id }], dolares: ab.dolares + ba.dolares };
}

/**
 * Bradley-Terry pelo algoritmo MM (Hunter, 2004): a força de cada peça, com empate valendo meia vitória para cada lado.
 * Cada peça ganha um jogo virtual contra uma peça de força 1 com meio ponto, o que segura as forças finitas e deixa na
 * média (1) quem não tem par.
 */
export function bradleyTerry(ids: string[], resultados: { a: string; b: string; vencedor: "a" | "b" | "x" | "y" | "empate" | string }[], voltas = 300): Record<string, number> {
  const forca: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 1]));
  const vitorias: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0.5]));
  const jogos: [string, string][] = [];
  for (const r of resultados) {
    if (!(r.a in forca) || !(r.b in forca)) continue;
    jogos.push([r.a, r.b]);
    const venceu = r.vencedor === "a" || r.vencedor === r.a ? r.a : r.vencedor === "b" || r.vencedor === r.b ? r.b : null;
    if (venceu) vitorias[venceu] += 1;
    else {
      vitorias[r.a] += 0.5;
      vitorias[r.b] += 0.5;
    }
  }
  for (let v = 0; v < voltas; v++) {
    const novo: Record<string, number> = {};
    for (const id of ids) {
      let den = 1 / (forca[id] + 1);
      for (const [x, y] of jogos) {
        if (x === id) den += 1 / (forca[id] + forca[y]);
        else if (y === id) den += 1 / (forca[id] + forca[x]);
      }
      novo[id] = vitorias[id] / den;
    }
    Object.assign(forca, novo);
  }
  return forca;
}

/**
 * Rodada 16 (juiz às cegas, portão do deploy): a vaga lida mais de uma vez (o avaliador varia ~8 pontos entre
 * passadas). Cada leitura já vale só quando as duas ordens concordam (compararPosts); a vaga vai para quem venceu
 * alguma leitura sem perder nenhuma. Uma vitória de cada lado, ou só empates, é empate.
 */
export function veredictoDaVaga(leituras: Pick<ResultadoPar, "vencedor">[]): "a" | "b" | "empate" {
  const a = leituras.filter((l) => l.vencedor === "a").length;
  const b = leituras.filter((l) => l.vencedor === "b").length;
  if (a > 0 && b === 0) return "a";
  if (b > 0 && a === 0) return "b";
  return "empate";
}

/** O placar das vagas para quem é `b` (a versão nova): ganha, empata ou perde pela contagem de vagas. */
export function placarDoJuiz(vagas: ("a" | "b" | "empate")[]): { novo: number; antigo: number; empates: number; resultado: "ganha" | "empata" | "perde" } {
  const novo = vagas.filter((v) => v === "b").length;
  const antigo = vagas.filter((v) => v === "a").length;
  return { novo, antigo, empates: vagas.length - novo - antigo, resultado: novo > antigo ? "ganha" : novo === antigo ? "empata" : "perde" };
}
