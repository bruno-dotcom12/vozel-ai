// Coleta do radar: lê os perfis de referência mais atrasados pela fonte de coleta (Meta ou simulada), calcula o normal
// de cada perfil (medianas), o múltiplo de cada post sobre esse normal, quais são virais e o idioma, e grava. Cada
// perfil é lido no máximo uma vez a cada ~20 h, dentro de um orçamento de chamadas por execução (a Meta limita ~200 por
// hora) e de um prazo. Falha de um perfil não derruba a coleta; limite da Meta, token vencido ou app bloqueado param a
// execução (sem contar falha nos perfis).
import { capacidadeRadar, ehViral, ErroFonte, NICHOS_RADAR_NOVOS, type CotaMeta, type DetalhePost, type FonteRadar, type Idioma, type LeituraPerfil, type PostLido } from "./contrato";
import { POSTS_POR_PERFIL, POSTS_RELEITURA } from "./fontes/meta";
import type { RepositorioRadar, PerfilParaColetar } from "./banco";
import { precisaMidiaNova, TETO_ANTIGO_LAMINAS } from "./analise-lote";
import { IDS_NICHO, type Nicho } from "@/lib/types";
import { guardarMidiaDaColeta } from "./analise-banco";
import { selecionarMidiaComparativa, type ResumoMidiaComparativa } from "./midia-comparativa-cron";
import { dnaLigado, guardarReelsLigado } from "./dna";

export interface PostCalculado extends PostLido {
  fonte: "meta-business-discovery" | "simulada";
  /** Curtidas + comentários (sem peso), o número que o founder reconhece. */
  engajamento: number | null;
  /** Com que posts do perfil ele foi comparado: Reels com Reels, feed (foto e carrossel) com feed. */
  tipo_medida: "reels" | "feed";
  /** Sorteio, promoção ou cupom: viraliza por motivo que não se copia; nunca é viral nem modelo. */
  promocional: boolean;
  seguidores_na_leitura: number | null;
  multiplo: number | null;
  viral: boolean;
  idioma: Idioma | null;
}

export interface LeituraCalculada {
  perfil: { ig_id: string | null; nome: string | null; seguidores: number | null; mediana_engajamento: number | null; mediana_visualizacoes: number | null; posts_lidos: number };
  posts: PostCalculado[];
}

export function mediana(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const PALAVRAS: Record<Exclude<Idioma, "outro">, string[]> = {
  pt: ["que", "não", "você", "para", "com", "uma", "isso", "como", "mais", "seu", "sua", "está", "são", "também", "pra", "quem", "dos", "das", "nos", "muito", "então", "já", "quando", "empresa"],
  en: ["the", "and", "you", "your", "that", "with", "this", "for", "are", "how", "what", "why", "is", "it", "to", "of", "my", "we", "don't", "can"],
  es: ["que", "los", "las", "una", "para", "con", "cómo", "qué", "está", "tu", "más", "por", "del", "pero", "muy", "también", "empresa", "hay", "esto", "usted"],
};

/** Idioma do texto por palavras frequentes. null com pouco texto. */
export function idiomaDoTexto(t: string): Idioma | null {
  const palavras = t.toLowerCase().replace(/[#@]\S+/g, " ").match(/[\p{L}']+/gu) ?? [];
  if (palavras.length < 4) return null;
  const conta = (Object.keys(PALAVRAS) as (keyof typeof PALAVRAS)[]).map((k) => {
    const set = new Set(PALAVRAS[k]);
    return [k, palavras.filter((p) => set.has(p)).length] as const;
  });
  // Acento de português e de espanhol desempatam ("ção", "ñ").
  const bonus = { pt: /ção|ções|ão\b|õe/.test(t) ? 2 : 0, es: /ñ|ción\b|¿|¡/.test(t) ? 2 : 0, en: 0 };
  const [melhor, n] = conta.map(([k, v]) => [k, v + bonus[k]] as const).sort((a, b) => b[1] - a[1])[0];
  return n >= 2 ? melhor : "outro";
}

const ehVideo = (p: Pick<PostLido, "media_type" | "media_product_type">) => p.media_type === "VIDEO" || p.media_product_type === "REELS";

// ---------- Regras do múltiplo e do viral (decisões do Maestro, 29/09) ----------

/** Posts do MESMO tipo no perfil para existir um normal confiável. Menos que isso, o post não tem múltiplo nem é viral. */
export const MINIMO_POSTS_DO_TIPO = 5;
/**
 * Peso de um comentário no múltiplo: meia curtida. Sorteio e "comente EU QUERO" enchem os comentários sem o post
 * circular; a curtida é o sinal mais limpo de que o conteúdo agradou.
 */
export const PESO_COMENTARIO = 0.5;
/** Piso de um viral de feed: curtidas + comentários de pelo menos 200 ou 0,5% dos seguidores (o que for maior). */
export const PISO_ENGAJAMENTO_FEED = 200;
export const PISO_ENGAJAMENTO_FRACAO_SEGUIDORES = 0.005;
/**
 * Piso de um Reels viral: pelo menos 10 mil visualizações ou 2x os seguidores (o que for maior), com a parte dos
 * seguidores limitada a 1 milhão: conta gigante (13 milhões de seguidores) não precisa de 26 milhões de visualizações.
 */
export const PISO_VISUALIZACOES_REELS = 10_000;
export const PISO_VISUALIZACOES_POR_SEGUIDOR = 2;
export const TETO_PISO_VISUALIZACOES = 1_000_000;

/**
 * Sorteio: vale em qualquer parte da legenda ("concorra a", "para concorrer", "marque 3 amigos", regulamento). Não pega
 * "concorrer com grandes marcas" nem "marque um amigo que precisa ver isso" (convite legítimo a compartilhar).
 */
const SORTEIO = [
  /\bsorte(io|ios|ando|ad[oa]s?)\b/i,
  /\bconcorr(a|e|am|er|endo)\s+(a|ao|à|aos|às)\s/i,
  /\bpara\s+concorrer\b/i,
  /\bmarqu?e\s+(\d+|dois|duas|tr[eê]s|quatro|cinco|seus|suas|os|as)\s+(amig[oa]s|pessoas|perfis)\b/i,
  /\bregulamento\b/i,
  /\bgiveaway\b/i,
];
/**
 * Oferta (cupom, desconto, promoção): só conta na abertura da legenda, onde está o assunto do post. Um "use meu cupom"
 * no fim de um post de rotina ou de opinião não faz dele uma promoção.
 */
const OFERTA = [
  /\bcupo(m|ns)\b/i,
  /\bc[oó]digo\s+de\s+desconto\b/i,
  /\bpromo[cç][aã]o\s+(v[aá]lida|exclusiva|rel[aâ]mpago)\b/i,
  /\b\d{1,2}\s*%\s*(off|de\s+desconto)\b/i,
  /\bat[eé]\s+\d{1,2}\s*%/i,
];
/** Tamanho da abertura da legenda em que uma oferta faz do post uma promoção. */
export const ABERTURA_OFERTA = 160;

/** Sorteio ou promoção: viraliza por motivo que não se copia (nunca é viral nem modelo). */
export function ehPromocional(legenda: string | null | undefined): boolean {
  const t = legenda ?? "";
  return SORTEIO.some((r) => r.test(t)) || OFERTA.some((r) => r.test(t.slice(0, ABERTURA_OFERTA)));
}

/** Curtidas + comentários com o comentário valendo meia curtida. null quando a conta esconde as curtidas. */
function engajamentoPonderado(p: Pick<PostLido, "curtidas" | "comentarios">): number | null {
  return p.curtidas === null ? null : p.curtidas + (p.comentarios ?? 0) * PESO_COMENTARIO;
}

/** O post passa do piso absoluto do tipo dele (com os seguidores do perfil). */
export function passaDoPiso(p: Pick<PostLido, "curtidas" | "comentarios" | "visualizacoes">, medida: "reels_visualizacoes" | "engajamento", seguidores: number | null): boolean {
  const s = seguidores ?? 0;
  if (medida === "reels_visualizacoes")
    return (p.visualizacoes ?? 0) >= Math.max(PISO_VISUALIZACOES_REELS, Math.min(PISO_VISUALIZACOES_POR_SEGUIDOR * s, TETO_PISO_VISUALIZACOES));
  return (p.curtidas ?? 0) + (p.comentarios ?? 0) >= Math.max(PISO_ENGAJAMENTO_FEED, PISO_ENGAJAMENTO_FRACAO_SEGUIDORES * s);
}

/**
 * Normal do perfil e múltiplo de cada post, comparando cada post só com os do MESMO tipo: Reels com Reels pelas
 * visualizações (ou pelo engajamento, quando a Meta não deu visualizações), feed (foto e carrossel) com feed pelo
 * engajamento (curtidas + meio comentário). Sem 5 posts do tipo, sem múltiplo. Viral: a regra de ehViral, mais o
 * piso absoluto do tipo e nunca sorteio ou promoção.
 */
export function calcularLeitura(l: LeituraPerfil, fonte: PostCalculado["fonte"], agora = Date.now()): LeituraCalculada {
  const reels = l.posts.filter(ehVideo);
  const feed = l.posts.filter((p) => !ehVideo(p));
  const valores = (ps: PostLido[], f: (p: PostLido) => number | null) => ps.map(f).filter((x): x is number => x !== null);
  const vistas = valores(reels, (p) => p.visualizacoes);
  const engReels = valores(reels, engajamentoPonderado);
  const engFeed = valores(feed, engajamentoPonderado);
  const med = (xs: number[]) => (xs.length >= MINIMO_POSTS_DO_TIPO ? mediana(xs) : null);
  const medVis = med(vistas);
  const medEngReels = med(engReels);
  const medEngFeed = med(engFeed);
  const posts = l.posts.map((p): PostCalculado => {
    const video = ehVideo(p);
    // Reels: visualizações quando o post e o perfil têm; senão, engajamento contra o dos outros Reels.
    const porVistas = video && p.visualizacoes !== null && !!medVis;
    const medida = porVistas ? "reels_visualizacoes" : "engajamento";
    const valor = porVistas ? p.visualizacoes : engajamentoPonderado(p);
    const normal = porVistas ? medVis : video ? medEngReels : medEngFeed;
    const razao = valor !== null && normal ? valor / normal : null;
    const multiplo = razao !== null && Number.isFinite(razao) ? Math.round(razao * 100) / 100 : null;
    const promocional = ehPromocional(p.legenda);
    return {
      ...p,
      fonte,
      engajamento: p.curtidas === null ? null : p.curtidas + (p.comentarios ?? 0),
      tipo_medida: video ? "reels" : "feed",
      promocional,
      seguidores_na_leitura: l.seguidores,
      multiplo,
      viral: !promocional && passaDoPiso(p, medida, l.seguidores) && ehViral(multiplo, l.seguidores, p.publicado_em, agora),
      idioma: idiomaDoTexto(p.legenda),
    };
  });
  return {
    perfil: { ig_id: l.ig_id, nome: l.nome, seguidores: l.seguidores, mediana_engajamento: medEngFeed, mediana_visualizacoes: medVis, posts_lidos: l.posts.length },
    posts,
  };
}

export interface OpcoesColeta {
  fonte: FonteRadar;
  repositorio: RepositorioRadar;
  /** Chamadas à fonte nesta execução (RADAR_CHAMADAS_HORA, padrão 150: abaixo das ~200 por hora da Meta). */
  orcamentoChamadas?: number;
  /** Tempo máximo da coleta, para sobrar prazo para a análise. */
  prazoMs?: number;
  /** Perfis lidos há menos que isso ficam para depois (nichos de antes; padrão 20 h). */
  intervaloHoras?: number;
  /** O mesmo para os nichos da Rodada 7 (padrão: capacidadeRadar().horasNichoNovo, 36 h). */
  intervaloHorasNovos?: number;
  /** Só perfis deste nicho (admin: "coletar agora"). */
  nicho?: string;
  agora?: () => number;
  /**
   * Chamado depois de cada nicho que ganhou posts (a análise da Lente entra aqui); sem nicho tocado, uma vez com null
   * (análises que ficaram pendentes). Devolve quantos analisou e quanto custou.
   */
  depoisDoNicho?: (nicho: string | null) => Promise<{ analisados: number; custo_usd: number } | void>;
  /**
   * Rodada 14: guarda no bucket a mídia dos virais desta leitura (os links da Meta vencem em dias). Padrão: com
   * RADAR_DNA=1 (ou, R22, RADAR_GUARDAR_REELS=1, só o vídeo dos Reels), guardarMidiaDaColeta; sem as variáveis, nada. Recebe os virais e até quando pode trabalhar.
   */
  guardarMidia?: ((virais: (PostCalculado & { nicho: string })[], ate: number) => Promise<number>) | null;
  /** R15: guardar a legenda dos acima da média (padrão: legendaAcimaLigada(), RADAR_LEGENDA_ACIMA=1). */
  legendaAcima?: boolean;
  /** Exclusivo do cron, passado explicitamente; admin/rotas não ganham armazenamento ou detalhes extras. */
  midiaComparativa?: { reaproveitarIds?: string[]; guardar: (posts: PostCalculado[], perfil: PerfilParaColetar, ate: number) => Promise<ResumoMidiaComparativa> };
}

export interface ResumoColeta {
  coleta_id: string | null;
  fonte: string;
  nichos: string[];
  perfis_lidos: number;
  chamadas: number;
  posts_novos: number;
  virais_novos: number;
  falhas: number;
  /** Consultas de detalhe (legenda e mídias só dos perfis com candidato a viral). */
  detalhes: number;
  /** Pico do uso da cota do app nesta execução (0 a 100 por medida). */
  cota: CotaMeta | null;
  /** total_time médio que cada consulta somou (0 a 100). */
  tempo_por_consulta: number | null;
  analisados: number;
  custo_usd: number;
  /** Rodada 13: carrosséis com as lâminas cortadas que a releitura trouxe com mais de 3 lâminas. */
  laminas_relidas?: number;
  /** Rodada 14 (RADAR_DNA=1): virais com a mídia guardada no bucket nesta execução. */
  midia_guardada?: number;
  midia_comparativa?: ResumoMidiaComparativa;
  /** Reserva conservadora quando uma sequência ON falha antes de devolver a contagem de chamadas. */
  chamadas_nao_confirmadas_reservadas?: number;
  /** R15 (RADAR_LEGENDA_ACIMA=1): consultas só de legenda dos acima da média. */
  legendas_acima?: number;
  /** Por que parou antes de ler todos os perfis na fila (limite, token, prazo, orçamento). */
  parou: string | null;
}

const maisRecentes = (a: PostLido, b: PostLido) => String(b.publicado_em ?? "").localeCompare(String(a.publicado_em ?? ""));

// ---------- Rodada 13: lâminas cortadas (defeito 3 da auditoria da cadeia) ----------

/**
 * Parte do orçamento de chamadas da hora que a releitura das lâminas cortadas pode usar: o resto fica para a rotação.
 * Com 150 chamadas, 18 perfis por hora (varredura + detalhe), o de maior múltiplo primeiro.
 */
export const FRACAO_ORCAMENTO_LAMINAS = 0.25;
/** Chamadas de um perfil relido por este critério: a varredura leve e o detalhe. */
const CHAMADAS_POR_RELEITURA = 2;
/** Folga na posição de um post fora da varredura leve (o banco pode não ter visto todos os posts do perfil, ou há fixados). */
const FOLGA_POSICAO = 5;
/** Teto de posts num detalhe (a fonte da Meta corta em 50). */
const MAX_POSTS_DETALHE = 50;

/**
 * R15: múltiplo a partir do qual o detalhe busca a legenda mesmo sem candidato a viral (texto humano acima da média do
 * perfil, para o acervo de escrita). O mesmo corte do corpus do acervo (scripts/r15-acervo.ts).
 */
export const MULTIPLO_LEGENDA = 1.5;
/** R15: a consulta só de legenda usa no máximo esta fração do orçamento de chamadas da hora. */
export const FRACAO_ORCAMENTO_LEGENDAS = 0.15;
/** R15: a consulta só de legenda só sai com a cota do app abaixo disto (a coleta inteira para em 85). */
export const COTA_MAXIMA_LEGENDAS = 70;
/** R15: a legenda dos acima da média só com RADAR_LEGENDA_ACIMA=1 (desligada por padrão; ligar aos poucos). */
export const legendaAcimaLigada = (env: Record<string, string | undefined> = process.env) => env.RADAR_LEGENDA_ACIMA?.trim() === "1";

/** Um post relido por este critério: o detalhe que a fonte trouxe, ou null (fora do alcance da consulta). */
export type LaminasRelidas = { id: string; detalhe: DetalhePost | null };

/**
 * Leitura de um perfil em duas etapas, para gastar pouco da cota do app:
 * 1. varredura leve (só números) de 12 posts, com nome e bio só na primeira leitura. O normal de cada tipo usa os 30
 *    posts mais recentes, juntando os que já estão no banco (acumulam a cada dia); sem 5 do tipo, sem múltiplo.
 * 2. detalhe (legenda e mídias) só se houver candidato a viral: um post que passou do múltiplo e do piso e ainda não
 *    tem legenda, ou que acabou de virar viral (a análise precisa das mídias frescas). Pede só até o candidato mais
 *    antigo. Com a legenda, o sorteio e a promoção são checados antes de marcar viral.
 * 3. R13: com perfil.relerLaminas (carrosséis com as lâminas cortadas em 3), o detalhe vai até a posição deles (no
 *    máximo 50 posts) e devolve em `relidas` o que veio (todas as lâminas, até 20), para gravar e marcar; sem
 *    candidato a viral, só se ainda couber uma chamada no orçamento (chamadasRestantes).
 * 4. R15 (só com op.legendaAcima, RADAR_LEGENDA_ACIMA=1): post que acabou de passar de MULTIPLO_LEGENDA (novo, ou
 *    guardado abaixo disso) e está sem legenda ganha a legenda numa consulta só de legenda (id e caption, a mais leve
 *    que traz texto), uma vez: na releitura ele já está guardado acima do corte e não pede de novo, mesmo se a legenda
 *    for vazia de verdade. Nunca aprofunda o detalhe dos candidatos.
 * Fonte sem leitura leve: leitura completa, como antes. Devolve só os posts desta leitura para gravar.
 */
export async function lerUmPerfil(
  f: FonteRadar,
  repo: RepositorioRadar,
  perfil: PerfilParaColetar,
  fonte: PostCalculado["fonte"],
  agora: number,
  op: { chamadasRestantes?: number; legendaAcima?: boolean; midiaComparativa?: boolean; reaproveitarIds?: string[]; ate?: number; agora?: () => number } = {},
): Promise<{ calc: LeituraCalculada; chamadas: number; detalhes: number; legendas?: number; relidas?: LaminasRelidas[] }> {
  const alvos = perfil.relerLaminas ?? [];
  if (!f.varrer || !f.detalhar) {
    const leitura = op.midiaComparativa && op.ate !== undefined ? await f.lerPerfil(perfil.usuario, { sinal: AbortSignal.timeout(Math.max(1, op.ate - (op.agora ?? Date.now)())) }) : await f.lerPerfil(perfil.usuario);
    // A leitura completa já traz as lâminas (children) dos posts que alcança.
    const relidas = alvos.map((id): LaminasRelidas => {
      const p = leitura.posts.find((x) => x.id === id);
      return { id, detalhe: p ? { legenda: p.legenda, media_url: p.media_url, thumbnail_url: p.thumbnail_url, filhos_urls: p.filhos_urls } : null };
    });
    return { calc: calcularLeitura(leitura, fonte, agora), chamadas: leitura.chamadas, detalhes: 0, ...(alvos.length ? { relidas } : {}) };
  }
  const primeira = perfil.primeira !== false;
  // 12 posts em toda leitura (a primeira inclusive); nome e bio só na primeira.
  const leve = await f.varrer(perfil.usuario, { limitePosts: POSTS_RELEITURA, comPerfil: primeira, ...(op.midiaComparativa && op.ate !== undefined ? { sinal: AbortSignal.timeout(Math.max(1, Math.min(20_000, op.ate - (op.agora ?? Date.now)()))) } : {}) });
  let chamadas = leve.chamadas;
  const guardados = await repo.postsDoPerfil(perfil.id, POSTS_POR_PERFIL + POSTS_RELEITURA);
  const porId = new Map(guardados.map((g) => [g.id, g]));
  // Os números novos com o que já se sabe de cada post (legenda e mídias de uma leitura detalhada anterior).
  let novos: PostLido[] = leve.posts.map((p) => {
    const g = porId.get(p.id);
    return g ? { ...p, legenda: g.legenda, media_url: g.media_url, thumbnail_url: g.thumbnail_url, filhos_urls: g.filhos_urls } : p;
  });
  const idsNovos = new Set(novos.map((p) => p.id));
  let historico: PostLido[] = guardados.filter((g) => !idsNovos.has(g.id));
  const contar = () => {
    const janela = [...novos, ...historico].sort(maisRecentes).slice(0, POSTS_POR_PERFIL);
    return { janela, calc: calcularLeitura({ ...leve, posts: janela }, fonte, agora) };
  };
  let { janela, calc } = contar();
  const viralAgora = new Set(calc.posts.filter((p) => p.viral).map((p) => p.id));
  const candidatos = novos
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => {
      if (!viralAgora.has(p.id)) return false;
      const g = porId.get(p.id);
      // R10: viral sem análise ok com o link da mídia vencido (a releitura leve não renova a mídia) pede o detalhe de novo.
      return !p.legenda.trim() || !g?.viral || precisaMidiaNova(g, new Date(agora));
    });
  // R13: lâminas cortadas. A posição do carrossel no perfil: exata na varredura leve; fora dela, estimada pelos posts
  // guardados (mais recentes primeiro) com folga. Fora do alcance do detalhe (50 posts): marcado sem detalhe.
  const ordenados = [...novos, ...historico].sort(maisRecentes);
  const alcance = alvos.map((id) => {
    const i = novos.findIndex((p) => p.id === id);
    if (i >= 0) return { id, ate: i + 1 };
    const j = ordenados.findIndex((p) => p.id === id);
    const ate = j >= 0 ? j + 1 + FOLGA_POSICAO : null;
    return { id, ate: ate !== null && ate <= MAX_POSTS_DETALHE ? ate : null };
  });
  const ateAlvos = Math.max(0, ...alcance.map((a) => a.ate ?? 0));
  const compararIds = op.midiaComparativa ? new Set(selecionarMidiaComparativa(calc.posts, op.reaproveitarIds).map((p) => p.id)) : new Set<string>();
  const ateComparacao = op.midiaComparativa ? Math.max(0, ...ordenados.map((p, i) => compararIds.has(p.id) ? Math.min(i + 1 + (idsNovos.has(p.id) ? 0 : FOLGA_POSICAO), MAX_POSTS_DETALHE) : 0)) : 0;
  const cotaDepoisDaLeve = op.midiaComparativa ? f.ultimoUsoDaCota?.() : undefined;
  const podeDetalharComparacao = !op.midiaComparativa || ((op.chamadasRestantes ?? Infinity) - chamadas >= 2 && (cotaDepoisDaLeve === null || cotaDepoisDaLeve === undefined || cotaDepoisDaLeve < 85) && (op.ate === undefined || (op.agora ?? Date.now)() + 1_000 < op.ate));
  // Dentro do orçamento: o detalhe só para a releitura precisa de uma chamada que ainda caiba; sem ela, o post fica
  // para a próxima hora (sem marcar). Com candidato a viral o detalhe sai de qualquer jeito e só vai mais fundo.
  const releitura = alvos.length > 0 && (candidatos.length > 0 || op.chamadasRestantes === undefined || op.chamadasRestantes - chamadas >= 1);
  let relidas: LaminasRelidas[] | undefined;
  let detalhes = 0;
  if (podeDetalharComparacao && (candidatos.length || (releitura && ateAlvos > 0) || ateComparacao > 0)) {
    const ateCandidatos = candidatos.length ? Math.max(...candidatos.map((c) => c.i)) + 1 : 0;
    const ate = Math.min(MAX_POSTS_DETALHE, Math.max(ateCandidatos, releitura ? ateAlvos : 0, ateComparacao));
    const d = await f.detalhar(perfil.usuario, { limitePosts: ate, ...(op.midiaComparativa && op.ate !== undefined ? { sinal: AbortSignal.timeout(Math.max(1, Math.min(20_000, op.ate - (op.agora ?? Date.now)()))) } : {}) });
    chamadas += d.chamadas;
    detalhes = 1;
    novos = novos.map((p) => {
      const x = d.detalhes.get(p.id);
      return x ? { ...p, ...x } : p;
    });
    if (op.midiaComparativa) historico = historico.map((p) => {
      const x = compararIds.has(p.id) ? d.detalhes.get(p.id) : undefined;
      return x ? { ...p, ...x } : p;
    });
    ({ janela, calc } = contar());
    if (releitura) relidas = alcance.map(({ id }) => ({ id, detalhe: d.detalhes.get(id) ?? null }));
  } else if (releitura) {
    relidas = alcance.map(({ id }) => ({ id, detalhe: null }));
  }
  // R15: a legenda dos que acabaram de passar de MULTIPLO_LEGENDA (posição na varredura leve; a consulta pede os N mais
  // recentes). Uma vez por post: "acabou de passar" é não estar guardado, ou estar guardado abaixo do corte.
  let legendas = 0;
  const podeLegendaComparativa = !op.midiaComparativa || ((f.ultimoUsoDaCota?.() ?? 0) < 85 && (op.ate === undefined || (op.agora ?? Date.now)() + 1_000 < op.ate));
  if (podeLegendaComparativa && op.legendaAcima && f.legendas && (op.chamadasRestantes === undefined || op.chamadasRestantes - chamadas >= 1)) {
    const multiplos = new Map(calc.posts.map((p) => [p.id, p.multiplo]));
    const alvosLegenda = novos
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => !p.legenda.trim() && (multiplos.get(p.id) ?? 0) >= MULTIPLO_LEGENDA && (porId.get(p.id)?.multiplo ?? 0) < MULTIPLO_LEGENDA);
    if (alvosLegenda.length) {
      const l = await f.legendas(perfil.usuario, { limitePosts: Math.max(...alvosLegenda.map((x) => x.i)) + 1, ...(op.midiaComparativa && op.ate !== undefined ? { sinal: AbortSignal.timeout(Math.max(1, Math.min(20_000, op.ate - (op.agora ?? Date.now)()))) } : {}) });
      chamadas += l.chamadas;
      legendas = l.chamadas;
      novos = novos.map((p) => (!p.legenda.trim() && l.legendas.get(p.id) ? { ...p, legenda: l.legendas.get(p.id)! } : p));
      ({ janela, calc } = contar());
    }
  }
  return {
    calc: {
      perfil: { ...calc.perfil, ig_id: leve.ig_id, nome: leve.nome, posts_lidos: janela.length },
      posts: calc.posts.filter((p) => idsNovos.has(p.id) || (op.midiaComparativa && op.reaproveitarIds?.includes(p.id))),
    },
    chamadas,
    detalhes,
    legendas,
    ...(relidas ? { relidas } : {}),
  };
}

/** Perfil sem nenhum post lido com sucesso volta à fila depois destas horas (não toda hora). */
export const HORAS_NUNCA_LIDO = 3;

/**
 * Rodada 13 (Lente): nicho com menos modelos que isto é fraco. Os perfis dele vão na frente da fila (depois dos nunca
 * lidos), o de menos modelos primeiro, e são relidos a cada HORAS_NICHO_FRACO, até o nicho ter modelos próprios (até
 * lá o motor usa viral emprestado de nicho vizinho).
 */
export const MIN_MODELOS_NICHO = 3;
export const HORAS_NICHO_FRACO = 12;

/** Os nichos fracos, o de menos modelos primeiro; nicho sem análise conta como zero. */
export function nichosFracos(modelos: Partial<Record<Nicho, number>>): Nicho[] {
  return IDS_NICHO.filter((n) => (modelos[n] ?? 0) < MIN_MODELOS_NICHO).sort((a, b) => (modelos[a] ?? 0) - (modelos[b] ?? 0));
}

export function orcamentoPadrao(): number {
  const n = Number(process.env.RADAR_CHAMADAS_HORA || 150);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 190) : 150;
}

/**
 * R13: os perfis com carrosséis de lâminas cortadas vão na frente da fila (antes até dos nunca lidos: são poucos e
 * têm teto), o de maior múltiplo primeiro, até FRACAO_ORCAMENTO_LAMINAS das chamadas da hora; cada um leva os ids a
 * reler. O perfil que não estava na vez da rotação entra só por isso. Sem o recurso no repositório, ou com erro (antes
 * da migração 202610020190), a fila é a de sempre.
 */
async function comLaminasCortadas(op: OpcoesColeta, fila: PerfilParaColetar[], orcamento: number): Promise<PerfilParaColetar[]> {
  const maxPerfis = Math.floor((orcamento * FRACAO_ORCAMENTO_LAMINAS) / CHAMADAS_POR_RELEITURA);
  if (!op.repositorio.carrosseisCortados || maxPerfis < 1) return fila;
  let cortados: Awaited<ReturnType<NonNullable<RepositorioRadar["carrosseisCortados"]>>>;
  try {
    cortados = await op.repositorio.carrosseisCortados({ limite: 200, ...(op.nicho ? { nicho: op.nicho } : {}) });
  } catch (e) {
    console.warn(`[radar] lâminas cortadas indisponíveis (${e instanceof Error ? e.message.slice(0, 60) : "erro"})`);
    return fila;
  }
  const porPerfil = new Map<string, PerfilParaColetar & { relerLaminas: string[] }>();
  for (const c of cortados) {
    if (op.nicho && c.nicho !== op.nicho) continue;
    const ja = porPerfil.get(c.perfil_id);
    if (ja) {
      ja.relerLaminas.push(c.post_id);
      continue;
    }
    if (porPerfil.size >= maxPerfis) continue;
    const naFila = fila.find((p) => p.id === c.perfil_id);
    porPerfil.set(c.perfil_id, { ...(naFila ?? { id: c.perfil_id, nicho: c.nicho, usuario: c.usuario, primeira: false, ultima_coleta: null }), relerLaminas: [c.post_id] });
  }
  if (!porPerfil.size) return fila;
  return [...porPerfil.values(), ...fila.filter((p) => !porPerfil.has(p.id))].slice(0, orcamento);
}

/** Uma execução da coleta. Nunca lança: o resumo diz o que aconteceu. */
export async function coletarRadar(op: OpcoesColeta): Promise<ResumoColeta> {
  const agora = op.agora ?? Date.now;
  const inicio = agora();
  const orcamento = op.orcamentoChamadas ?? orcamentoPadrao();
  const prazo = op.prazoMs ?? 150_000;
  const fonte = op.fonte.id === "curadoria" ? null : (op.fonte.id as PostCalculado["fonte"]);
  const resumo: ResumoColeta = { coleta_id: null, fonte: op.fonte.id, nichos: [], perfis_lidos: 0, chamadas: 0, posts_novos: 0, virais_novos: 0, falhas: 0, detalhes: 0, cota: null, tempo_por_consulta: null, analisados: 0, custo_usd: 0, laminas_relidas: 0, parou: null };
  if (!fonte) return { ...resumo, parou: "a curadoria não se coleta" };
  const disp = op.fonte.disponivel();
  if (!disp.ok) return { ...resumo, parou: disp.motivo };

  let fila: PerfilParaColetar[] = [];
  try {
    resumo.coleta_id = await op.repositorio.abrirColeta(fonte);
    // Duas faixas: os nichos de antes relidos a cada 20 h e os da Rodada 7 a cada 36 h (config), juntos na ordem da
    // leitura mais antiga. Nunca lido vai primeiro.
    const antesDe = (horas: number) => new Date(inicio - horas * 3_600_000).toISOString();
    const horasAntigos = op.intervaloHoras ?? 20;
    const horasNovos = op.intervaloHorasNovos ?? capacidadeRadar().horasNichoNovo;
    const novos = NICHOS_RADAR_NOVOS as readonly string[];
    // R10: quem nunca foi lido com sucesso (a queda da Meta de 30/09 deixou 14 nichos sem nenhum post, e a falha conta
    // como coleta) vai na frente, a cada HORAS_NUNCA_LIDO, sem esperar as 20 ou 36 h.
    const nuncaLidos = await op.repositorio.perfisParaColetar({ antesDe: antesDe(HORAS_NUNCA_LIDO), limite: orcamento, nuncaLidos: true, ...(op.nicho ? { nicho: op.nicho } : {}) });
    if (op.nicho) {
      fila = await op.repositorio.perfisParaColetar({ antesDe: antesDe(novos.includes(op.nicho) ? horasNovos : horasAntigos), limite: orcamento, nicho: op.nicho });
    } else {
      const [antigos, deNovos] = await Promise.all([
        op.repositorio.perfisParaColetar({ antesDe: antesDe(horasAntigos), limite: orcamento, nichos: IDS_NICHO.filter((n) => !novos.includes(n)) }),
        op.repositorio.perfisParaColetar({ antesDe: antesDe(horasNovos), limite: orcamento, nichos: novos }),
      ]);
      fila = [...antigos, ...deNovos]
        .sort((a, b) => String(a.ultima_coleta ?? "").localeCompare(String(b.ultima_coleta ?? "")))
        .slice(0, orcamento);
      // R13: os nichos fracos na frente, relidos mais vezes. Sem a contagem de modelos, a fila é a de sempre.
      let modelos: Partial<Record<Nicho, number>> | null = null;
      try {
        modelos = (await op.repositorio.modelosPorNicho?.()) ?? null;
      } catch {
        modelos = null;
      }
      const fracos = modelos ? nichosFracos(modelos) : [];
      if (fracos.length) {
        const ordem = new Map(fracos.map((n, i) => [n, i]));
        const deFracos = (await op.repositorio.perfisParaColetar({ antesDe: antesDe(HORAS_NICHO_FRACO), limite: orcamento, nichos: fracos }))
          .sort((a, b) => (ordem.get(a.nicho) ?? 0) - (ordem.get(b.nicho) ?? 0) || String(a.ultima_coleta ?? "").localeCompare(String(b.ultima_coleta ?? "")));
        const ja = new Set(deFracos.map((p) => p.id));
        fila = [...deFracos, ...fila.filter((p) => !ja.has(p.id))].slice(0, orcamento);
      }
    }
    const naFrente = new Set(nuncaLidos.map((p) => p.id));
    fila = [...nuncaLidos, ...fila.filter((p) => !naFrente.has(p.id))].slice(0, orcamento);
  } catch (e) {
    return { ...resumo, parou: `banco indisponível (${e instanceof Error ? e.name : "erro"})` };
  }
  fila = await comLaminasCortadas(op, fila, orcamento);

  const tocados = new Map<string, number>();
  const guardarMidia = op.guardarMidia === undefined ? (dnaLigado() || guardarReelsLigado() ? (v: (PostCalculado & { nicho: string })[], ate: number) => guardarMidiaDaColeta(v as never, { ate }) : null) : op.guardarMidia;
  const virais: (PostCalculado & { nicho: string })[] = [];
  const comLegendaAcima = op.legendaAcima ?? legendaAcimaLigada();
  const tetoLegendas = Math.floor(orcamento * FRACAO_ORCAMENTO_LEGENDAS);
  for (const perfil of fila) {
    if (op.midiaComparativa && orcamento - resumo.chamadas - (resumo.chamadas_nao_confirmadas_reservadas ?? 0) < 4) { resumo.parou = "orçamento reservado para varredura/detalhe comparativo"; break; }
    if (resumo.chamadas >= orcamento) { resumo.parou = "orçamento de chamadas da hora"; break; }
    if (agora() - inicio > prazo) { resumo.parou = "prazo da execução"; break; }
    const cota = (op.fonte as { ultimoUsoDaCota?: () => number | null }).ultimoUsoDaCota?.();
    if (cota !== null && cota !== undefined && cota >= 85) { resumo.parou = `cota da Meta em ${Math.round(cota)}%`; break; }
    try {
      // R15: a consulta só de legenda com freio próprio: variável ligada, teto de fração do orçamento e cota abaixo de 70.
      const legendaAcima =
        comLegendaAcima && (resumo.legendas_acima ?? 0) < tetoLegendas && (cota === null || cota === undefined || cota < COTA_MAXIMA_LEGENDAS);
      const lido = await lerUmPerfil(op.fonte, op.repositorio, perfil, fonte, agora(), { chamadasRestantes: orcamento - resumo.chamadas - (resumo.chamadas_nao_confirmadas_reservadas ?? 0), legendaAcima, ...(op.midiaComparativa ? { midiaComparativa: true, reaproveitarIds: op.midiaComparativa.reaproveitarIds, ate: inicio + prazo, agora } : {}) });
      resumo.chamadas += lido.chamadas;
      resumo.detalhes += lido.detalhes;
      if (lido.legendas) resumo.legendas_acima = (resumo.legendas_acima ?? 0) + lido.legendas;
      const r = await op.repositorio.gravarLeitura(perfil.id, lido.calc);
      if (op.midiaComparativa) {
        const selecionados = selecionarMidiaComparativa(lido.calc.posts, op.midiaComparativa.reaproveitarIds);
        if (selecionados.length) {
          try {
            const m = await op.midiaComparativa.guardar(selecionados, perfil, inicio + prazo);
            const anterior = resumo.midia_comparativa;
            resumo.midia_comparativa = anterior ? { ...m, posts: anterior.posts + m.posts, completos: anterior.completos + m.completos, arquivos_novos: anterior.arquivos_novos + m.arquivos_novos, bytes_novos: anterior.bytes_novos + m.bytes_novos, alertas: [...new Set([...anterior.alertas, ...m.alertas])].slice(0, 100) } : m;
          } catch { console.warn("[radar] mídia comparativa indisponível; coleta preservada"); }
        }
      }
      if (guardarMidia) virais.push(...lido.calc.posts.filter((p) => p.viral).map((p) => ({ ...p, nicho: perfil.nicho })));
      if (lido.relidas?.length && op.repositorio.gravarLaminasRelidas) {
        try {
          await op.repositorio.gravarLaminasRelidas(lido.relidas);
          resumo.laminas_relidas = (resumo.laminas_relidas ?? 0) + lido.relidas.filter((x) => (x.detalhe?.filhos_urls.length ?? 0) > TETO_ANTIGO_LAMINAS).length;
        } catch (e) {
          console.error(`[radar] lâminas relidas de ${perfil.usuario}: ${e instanceof Error ? e.message : "erro"}`);
        }
      }
      resumo.perfis_lidos++;
      resumo.posts_novos += r.novos;
      resumo.virais_novos += r.virais_novos;
      tocados.set(perfil.nicho, (tocados.get(perfil.nicho) ?? 0) + r.novos + r.virais_novos);
    } catch (e) {
      resumo.chamadas++;
      if (op.midiaComparativa) resumo.chamadas_nao_confirmadas_reservadas = (resumo.chamadas_nao_confirmadas_reservadas ?? 0) + 3;
      if (e instanceof ErroFonte && (e.tipo === "limite" || e.tipo === "token_invalido" || e.tipo === "app_bloqueado" || e.tipo === "sem_token")) {
        resumo.parou = e.message;
        break;
      }
      resumo.falhas++;
      const definitiva = e instanceof ErroFonte && (e.tipo === "nao_profissional" || e.tipo === "perfil_nao_encontrado");
      await op.repositorio.falhaPerfil(perfil.id, e instanceof ErroFonte ? e.message : "Falha ao ler o perfil.", definitiva).catch(() => undefined);
    }
  }
  // Rodada 14: a mídia dos virais desta leitura (imagens no bucket; o vídeo no R2 só com tempo de sobra), antes da
  // análise, no máximo 20 s além do prazo da coleta, conferindo o prazo antes de cada post (auditoria, achado 12: a
  // análise, que é paga, precisa da janela dela).
  if (guardarMidia && virais.length) {
    try {
      resumo.midia_guardada = await guardarMidia(virais, inicio + prazo + 20_000);
    } catch (e) {
      console.error(`[radar] mídia dos virais: ${e instanceof Error ? e.message : "erro"}`);
    }
  }
  resumo.nichos = [...tocados.keys()];
  resumo.cota = op.fonte.picoDaCota?.() ?? null;
  resumo.tempo_por_consulta = op.fonte.tempoPorConsulta?.() ?? null;
  if (op.depoisDoNicho) {
    for (const nicho of resumo.nichos.length ? resumo.nichos : [null]) {
      if (agora() - inicio > prazo + 60_000) break;
      try {
        const r = await op.depoisDoNicho(nicho);
        if (r) {
          resumo.analisados += r.analisados;
          resumo.custo_usd = Math.round((resumo.custo_usd + r.custo_usd) * 10000) / 10000;
        }
      } catch (e) {
        console.error(`[radar] análise de ${nicho ?? "pendentes"} falhou: ${e instanceof Error ? e.name : "erro"}`);
      }
    }
  }
  if (resumo.coleta_id) {
    await op.repositorio
      .fecharColeta(resumo.coleta_id, {
        nichos: resumo.nichos, perfis_lidos: resumo.perfis_lidos, chamadas: resumo.chamadas, posts_novos: resumo.posts_novos,
        virais_novos: resumo.virais_novos, falhas: resumo.falhas, analisados: resumo.analisados, custo_usd: resumo.custo_usd, erro: resumo.parou,
        detalhes: resumo.detalhes, cota: resumo.cota, tempo_por_consulta: resumo.tempo_por_consulta,
      })
      .catch(() => undefined);
  }
  return resumo;
}

export interface ResumoRecalculo {
  perfis: number;
  posts: number;
  virais_depois: number;
  promocionais: number;
}

/**
 * Refaz múltiplo e viral dos posts já coletados com as regras atuais (mesma conta da coleta, sem chamar a Meta):
 * lê os posts de cada perfil e regrava pela mesma RPC da leitura. Serve quando a regra muda.
 */
export async function recalcularRadar(op: { repositorio: RepositorioRadar; nicho?: Nicho; agora?: number; postsPorPerfil?: number }): Promise<ResumoRecalculo> {
  const agora = op.agora ?? Date.now();
  const resumo: ResumoRecalculo = { perfis: 0, posts: 0, virais_depois: 0, promocionais: 0 };
  for (const perfil of await op.repositorio.perfisComPosts({ nicho: op.nicho })) {
    const posts = await op.repositorio.postsDoPerfil(perfil.id, op.postsPorPerfil ?? 60);
    if (!posts.length) continue;
    const porFonte = new Map<PostCalculado["fonte"], typeof posts>();
    for (const p of posts) porFonte.set(p.fonte, [...(porFonte.get(p.fonte) ?? []), p]);
    for (const [fonte, lista] of porFonte) {
      const calc = calcularLeitura({ usuario: perfil.usuario, ig_id: perfil.ig_id, nome: perfil.nome, seguidores: perfil.seguidores, posts: lista, chamadas: 0 }, fonte, agora);
      await op.repositorio.gravarLeitura(perfil.id, calc);
      resumo.posts += calc.posts.length;
      resumo.virais_depois += calc.posts.filter((p) => p.viral).length;
      resumo.promocionais += calc.posts.filter((p) => p.promocional).length;
    }
    resumo.perfis++;
  }
  return resumo;
}
