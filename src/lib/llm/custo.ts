// Custo em dólar a partir das linhas de uso da IA ("[ia] ..." e "[imagem] openai ...") que o servidor escreve no log
// e que o livro de custos grava (custos_ia). Preço por ID EXATO de modelo (o sufixo de data que a API devolve, como
// claude-haiku-4-5-20251001, é tirado antes); modelo fora da tabela entra em `desconhecidos` e aparece no /admin.
// Confira nas páginas de preço antes de uma validação paga. Por milhão de tokens:
// - Claude (preço da API da Anthropic): Sonnet 5.5 e Sonnet 5: US$ 2 entrada, 10 saída; Haiku 4.5: 1 e 5; Opus 5.5:
//   4 e 20. Cache lido: 10% da entrada; gravado: 125% (5 minutos) ou 200% (1 hora). Busca na web: US$ 10 por mil.
// - Gemini (só a análise dos Reels do radar): tabela de gemini-video.ts, aqui por ID.
// - gpt-image-2 (arte): 5 por milhão de entrada e 40 por milhão de saída de imagem. O rosto (gpt-image-2 com
//   referências) já sai com o custo na linha (usd=), calculado em rosto/provedor.ts.
// - Reserva da capa pelo Gemini (imagem/gemini.ts): gemini-3.1-flash-image 0,50 de entrada e 60 de saída (a imagem
//   1K são 1.120 tokens, US$ 0,067); a versão lite, 0,25 e 30. Conferido em 01/10/2026.

export interface PrecoTexto {
  entrada: number;
  saida: number;
  /**
   * Preço por faixa do pedido (Haiku 5.5): um pedido com mais de `ate` tokens (entrada mais cache lido e gravado) paga
   * `acima` em tudo, inclusive no cache. Sem este campo, o preço é um só.
   */
  faixa?: { ate: number; acima: { entrada: number; saida: number } };
}

/** Modelos de texto e visão, por ID exato. */
export const PRECOS_TEXTO: Record<string, PrecoTexto> = {
  "claude-sonnet-5-5": { entrada: 2, saida: 10 },
  "claude-sonnet-5": { entrada: 2, saida: 10 },
  "claude-haiku-4-5": { entrada: 1, saida: 5 },
  // 07/10/2026 (platform.claude.com/docs/en/about-claude/pricing): até 100 mil tokens no pedido 0,10 e 0,50; acima, 0,50 e
  // 2,50. Cache lido 10% da entrada, gravado 125% (5 minutos) ou 200% (1 hora), como nos outros modelos.
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, faixa: { ate: 100_000, acima: { entrada: 0.5, saida: 2.5 } } },
  "claude-opus-5-5": { entrada: 4, saida: 20 },
  // Promocional até 31/12/2026; a partir de 01/01/2027, 1,50 / 7,50 (gemini-video.ts).
  "gemini-3.8-flash": { entrada: 0.75, saida: 3.75 },
  "gemini-3.7-flash": { entrada: 0.75, saida: 3.75 },
  "gemini-3.6-flash": { entrada: 0.75, saida: 3.75 },
  "gemini-3.5-flash-lite": { entrada: 0.3, saida: 2.5 },
  "gemini-3.5-flash": { entrada: 1.5, saida: 9 },
  "gemini-3.1-pro": { entrada: 2, saida: 12 },
  "gemini-2.5-pro": { entrada: 1.25, saida: 10 },
  "gemini-2.5-flash": { entrada: 0.3, saida: 2.5 },
};

/** Imagem da arte (OpenAI e, na reserva, o Gemini), por ID exato. */
export const PRECOS_IMAGEM: Record<string, PrecoTexto> = {
  "gpt-image-2": { entrada: 5, saida: 40 },
  "gemini-3.1-flash-image": { entrada: 0.5, saida: 60 },
  "gemini-3.1-flash-lite-image": { entrada: 0.25, saida: 30 },
};

/** Embeddings da memória, por milhão de tokens. A Voyage não cobra os primeiros 200 milhões da família 4. */
export const PRECOS_EMBEDDINGS: Record<string, number> = {
  "voyage-4-large": 0.12,
  "voyage-4": 0.06,
  "voyage-4-lite": 0.02,
  "text-embedding-3-small": 0.02,
};

/**
 * Transcrição, por minuto de áudio. OpenAI: gpt-transcribe US$ 0,0045, gpt-4o-mini-transcribe 0,003,
 * gpt-4o-transcribe e whisper-1 0,006. ElevenLabs Scribe: US$ 0,22 por hora mais 0,05 por hora com termos (a rota do
 * áudio sempre manda) = 0,0045 por minuto.
 */
export const TRANSCRICAO_POR_MINUTO: Record<string, number> = {
  "gpt-4o-mini-transcribe": 0.003,
  "gpt-4o-transcribe": 0.006,
  "gpt-transcribe": 0.0045,
  "whisper-1": 0.006,
  scribe_v1: 0.0045,
  scribe_v2: 0.0045,
};

const BUSCA = 0.01;
const M = 1e6;

/** ID sem prefixo de provedor ("claude:", "models/") e sem o sufixo de data da API (-20251001). */
export function modeloNormal(modelo: string): string {
  return modelo.trim().toLowerCase().replace(/^(claude:|gemini:|models\/)/, "").replace(/[-@]\d{8}$/, "");
}

export interface ItemCusto {
  /** Tipo da linha: gerar, pesquisar, anexos, transcricao, embeddings, imagem, rosto, video... */
  tipo: string;
  modelo: string;
  dolares: number;
}

/** Item com os números da linha, para o livro de custos. */
export interface ItemDoLivro extends ItemCusto {
  entrada: number;
  saida: number;
  extras: Record<string, number | boolean>;
  /** Modelo fora da tabela: custo estimado por um preço padrão e marcado para o /admin. */
  desconhecido: boolean;
}

/** Tokens de uma chamada de texto, separados como a API os devolve (o cache lido e o gravado não entram na entrada). */
export interface UsoDeTexto {
  entrada: number;
  saida: number;
  cacheLeitura?: number;
  cacheEscrita?: number;
  cacheEscrita1h?: number;
}

/**
 * Dólares de uma chamada de texto, por ID exato (a fonte única: o livro de custos e o avaliador usam esta conta). Modelo
 * fora da tabela paga o preço do Sonnet 5.5 e volta marcado como `desconhecido`. A faixa por tamanho do pedido (Haiku 5.5)
 * olha o pedido inteiro: entrada mais cache lido e gravado.
 */
export function dolaresDeTexto(modelo: string, u: UsoDeTexto): { dolares: number; desconhecido: boolean } {
  const preco = PRECOS_TEXTO[modeloNormal(modelo)];
  const base = preco ?? PRECOS_TEXTO["claude-sonnet-5-5"];
  const lido = u.cacheLeitura ?? 0;
  const grav = u.cacheEscrita ?? 0;
  const grav1h = u.cacheEscrita1h ?? 0;
  const p = base.faixa && u.entrada + lido + grav + grav1h > base.faixa.ate ? base.faixa.acima : base;
  return { dolares: (u.entrada * p.entrada + u.saida * p.saida + lido * p.entrada * 0.1 + grav * p.entrada * 1.25 + grav1h * p.entrada * 2) / M, desconhecido: !preco };
}

const numero = (resto: string, ...nomes: string[]) => Number(nomes.map((n) => resto.match(new RegExp(`\\b${n}=(\\d+(?:\\.\\d+)?)`))?.[1]).find(Boolean) ?? 0);
const tempo = (resto: string) => Number(resto.match(/\b(\d+)ms\b/)?.[1] ?? 0);

/** Lê uma linha de uso. null: não é linha de uso (falha, aviso, texto qualquer). */
export function itemDaLinha(linha: string): ItemDoLivro | null {
  const t = linha.match(/\[ia\] transcricao (\S+) segundos=([\d.]+)(.*)$/);
  if (t) {
    const id = modeloNormal(t[1]);
    const preco = TRANSCRICAO_POR_MINUTO[id];
    const segundos = Number(t[2]);
    const ms = tempo(t[3]);
    return { tipo: "transcricao", modelo: id, dolares: (segundos / 60) * (preco ?? 0.006), entrada: 0, saida: 0, extras: { segundos, ...(ms ? { ms } : {}) }, desconhecido: preco === undefined };
  }
  const e = linha.match(/\[ia\] embeddings (\S+) tokens=(\d+)(.*)$/);
  if (e) {
    const id = modeloNormal(e[1]);
    const preco = PRECOS_EMBEDDINGS[id];
    const ms = tempo(e[3]);
    return { tipo: "embeddings", modelo: id, dolares: (+e[2] * (preco ?? 0.12)) / M, entrada: +e[2], saida: 0, extras: ms ? { ms } : {}, desconhecido: preco === undefined };
  }
  const r = linha.match(/\[ia\] rosto (\S+) .*?entrada_img=(\d+) saida=(\d+) usd=([\d.]+)(.*)$/);
  if (r) {
    const ms = tempo(r[5]);
    return { tipo: "rosto", modelo: modeloNormal(r[1]), dolares: Number(r[4]), entrada: +r[2], saida: +r[3], extras: ms ? { ms } : {}, desconhecido: false };
  }
  const c = linha.match(/\[ia\] (\S+) (\S+) entrada=(\d+) saida=(\d+)(.*)$/);
  if (c) {
    const [, tipo, bruto, ent, sai, resto] = c;
    const id = modeloNormal(bruto);
    // Campos opcionais em qualquer ordem; o cache já foi logado como cache_lido/cache_gravado e como cache_leitura/cache_escrita.
    const lido = numero(resto, "cache_leitura", "cache_lido");
    const grav = numero(resto, "cache_escrita", "cache_gravado");
    const grav1h = numero(resto, "cache_escrita_1h");
    const buscas = numero(resto, "buscas");
    const texto = dolaresDeTexto(id, { entrada: +ent, saida: +sai, cacheLeitura: lido, cacheEscrita: grav, cacheEscrita1h: grav1h });
    const dolares = texto.dolares + buscas * BUSCA;
    const extras: Record<string, number | boolean> = {};
    if (lido) extras.cache_leitura = lido;
    if (grav) extras.cache_escrita = grav;
    if (grav1h) extras.cache_escrita_1h = grav1h;
    if (buscas) extras.buscas = buscas;
    if (/\bpensou\b/.test(resto)) extras.pensou = true;
    const ms = tempo(resto);
    if (ms) extras.ms = ms;
    return { tipo, modelo: id, dolares, entrada: +ent, saida: +sai, extras, desconhecido: texto.desconhecido };
  }
  const i = linha.match(/\[imagem\] (?:openai|gemini) (\S+) \S+ entrada=(\d+) saida=(\d+)(.*)$/);
  if (i) {
    const id = modeloNormal(i[1]);
    const preco = PRECOS_IMAGEM[id];
    const p = preco ?? PRECOS_IMAGEM["gpt-image-2"];
    const ms = tempo(i[4]);
    return { tipo: "imagem", modelo: id, dolares: (+i[2] * p.entrada + +i[3] * p.saida) / M, entrada: +i[2], saida: +i[3], extras: ms ? { ms } : {}, desconhecido: !preco };
  }
  return null;
}

export function custoDoLog(texto: string): { total: number; itens: ItemCusto[]; desconhecidos: string[] } {
  const itens: ItemCusto[] = [];
  const desconhecidos: string[] = [];
  for (const linha of texto.split("\n")) {
    const item = itemDaLinha(linha);
    if (!item) continue;
    if (item.desconhecido) desconhecidos.push(item.modelo);
    itens.push({ tipo: item.tipo, modelo: item.modelo, dolares: item.dolares });
  }
  return { total: itens.reduce((s, x) => s + x.dolares, 0), itens, desconhecidos };
}
