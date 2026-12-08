// Rodada 15 (docs/rodada-15-visao-humana.md, F1): o acervo de escrita humana. Textos reais que viralizaram no radar
// (legenda + texto das lâminas) e a FICHA de escrita de cada um: como o gancho provoca, como as frases se ligam, como
// fecha, o registro e o vício que não se copia. A escrita do motor recebe essas fichas como referência de tom, nunca
// como frase a copiar. A ficha é lida pelo Gemini Flash; o contrato aqui é a única porta: campo fora da lista vira o
// padrão seguro, e o que diz ser literal (gancho, exemplos de ligação, fecho) é conferido contra o texto original.
import { z } from "zod";

export const VERSAO_FICHA = 1;

export const FORMATOS_ACERVO = ["carrossel", "imagem", "reels"] as const;
export type FormatoAcervo = (typeof FORMATOS_ACERVO)[number];

/** Como o gancho prende (pode ser mais de um). "dado" e "nenhum" existem para a busca poder evitar o gancho que narra. */
export const PROVOCACOES = ["pergunta_direta", "confissao", "contradicao", "curiosidade", "promessa", "cena", "voce", "dado", "nenhuma"] as const;
export const PESSOAS = ["eu", "voce", "nos", "ele", "impessoal"] as const;
export const EMOCOES = [
  "curiosidade", "identificacao", "surpresa", "humor", "inspiracao", "indignacao", "alivio", "orgulho", "urgencia", "desejo", "medo", "afeto",
  "nostalgia",
] as const;
export const OBJETIVOS = ["desejo_produto", "educar", "historia", "opiniao", "humor", "prova", "comunidade", "venda_direta"] as const;
export const FECHOS = ["pergunta", "chamada_acao", "frase_de_efeito", "resumo", "convite_comunidade", "venda", "sem_fecho"] as const;
export const NIVEIS = ["informal", "neutro", "formal"] as const;
export const ORALIDADES = ["baixa", "media", "alta"] as const;
export const EMOJIS = ["nenhum", "pouco", "muito"] as const;
export const LEGENDA_X_ARTE = [
  "sem_texto_na_arte", "arte_conta_legenda_resume", "legenda_conta_arte_chama", "as_duas_contam_o_mesmo", "legenda_aprofunda_arte", "legenda_alheia_a_arte",
] as const;
export const VICIOS = [
  "isca_de_comentario", "comenta_palavra", "promessa_vazia", "link_na_bio", "hashtag_em_excesso", "caixa_alta_gritando", "autoelogio", "clickbait",
  "pede_like_ou_seguir", "publi", "nenhum",
] as const;

/** Quem fala: decide se o texto serve de referência para a empresa (uma marca de erva aprende com marca de consumo). */
export const TIPOS_CONTA = ["marca_produto", "servico_local", "plataforma_saas", "criador_especialista", "founder_pessoal", "midia_noticia", "vagas", "outro"] as const;
export type TipoConta = (typeof TIPOS_CONTA)[number];

export type Provocacao = (typeof PROVOCACOES)[number];
export type Pessoa = (typeof PESSOAS)[number];
export type Emocao = (typeof EMOCOES)[number];
export type Objetivo = (typeof OBJETIVOS)[number];
export type Fecho = (typeof FECHOS)[number];
export type Nivel = (typeof NIVEIS)[number];
export type Vicio = (typeof VICIOS)[number];

// ---------- O texto do corpus ----------

export const textoDoCorpusSchema = z.object({
  id: z.string().min(1),
  nicho: z.string().min(1),
  usuario: z.string().min(1),
  formato: z.enum(FORMATOS_ACERVO),
  permalink: z.string().nullable(),
  publicado_em: z.string().nullable(),
  multiplo: z.number().nullable(),
  viral: z.boolean(),
  curtidas: z.number().nullable(),
  comentarios: z.number().nullable(),
  visualizacoes: z.number().nullable(),
  seguidores: z.number().nullable(),
  legenda: z.string().min(1),
  /** O texto de cada lâmina, na ordem (vazio: post sem lâmina lida ou sem texto na arte). */
  laminas: z.array(z.string()),
  /** De onde veio o texto das lâminas: o DNA da R14 (indice.json) ou a leitura nova do Gemini. */
  fonte_laminas: z.enum(["dna", "gemini"]).nullable(),
  /** A leitura do radar (nicho_analises), quando houver: ajuda a busca, não substitui a ficha. */
  radar: z
    .object({ formato: z.string().nullable(), tipo_gancho: z.string().nullable(), emocao: z.string().nullable(), tipo_conteudo: z.string().nullable() })
    .nullable(),
});
export type TextoDoCorpus = z.infer<typeof textoDoCorpusSchema>;

export const corpusSchema = z.object({ descricao: z.string(), lido_em: z.string(), textos: z.array(textoDoCorpusSchema) });
export type CorpusAcervo = z.infer<typeof corpusSchema>;

// ---------- A ficha de escrita ----------

/** Medidas que o código calcula (nunca o modelo). */
export const tamanhoSchema = z.object({
  palavras_legenda: z.number().int().nonnegative(),
  palavras_laminas: z.number().int().nonnegative(),
  laminas_com_texto: z.number().int().nonnegative(),
  frases: z.number().int().nonnegative(),
  palavras_por_frase: z.number().nonnegative(),
  paragrafos: z.number().int().nonnegative(),
});
export type Tamanho = z.infer<typeof tamanhoSchema>;

export const fichaSchema = z.object({
  id: z.string().min(1),
  versao: z.literal(VERSAO_FICHA),
  tipo_de_conta: z.enum(TIPOS_CONTA),
  /**
   * false: não serve de referência de escrita (notícia, política, vaga, sorteio, institucional sem voz, anúncio puro,
   * texto que não ensina nada). Fica fora da busca.
   */
  serve_de_referencia: z.boolean(),
  motivo_referencia: z.string(),
  /** A frase que abre, literal (da capa quando a arte tem texto; senão, da legenda). */
  gancho: z.string(),
  gancho_de: z.enum(["lamina", "legenda"]),
  /** O gancho com lacunas: "Ninguém te conta que [coisa comum] custa [preço escondido]". */
  molde: z.string(),
  provoca: z.array(z.enum(PROVOCACOES)).min(1),
  pessoa: z.enum(PESSOAS),
  emocao: z.enum(EMOCOES),
  objetivo: z.enum(OBJETIVOS),
  /** A única afirmação que o post carrega, em uma frase (content-engine: um post, uma afirmação). */
  afirmacao: z.string(),
  costura: z.object({
    /** Como as frases se ligam, em uma frase. */
    como: z.string(),
    /** Conectivos e viradas literais ("só que", "e aí", "por isso"). */
    conectivos: z.array(z.string()),
    /** 1-2 trechos literais curtos em que a ligação aparece. */
    exemplos: z.array(z.string()),
  }),
  fecho: z.object({ tipo: z.enum(FECHOS), texto: z.string() }),
  registro: z.object({
    nivel: z.enum(NIVEIS),
    oralidade: z.enum(ORALIDADES),
    giria: z.boolean(),
    pra: z.boolean(),
    emoji: z.enum(EMOJIS),
  }),
  tamanho: tamanhoSchema,
  legenda_x_arte: z.enum(LEGENDA_X_ARTE),
  /** O que NÃO se copia deste texto (isca, "comenta X", promessa vazia). */
  vicios: z.array(z.enum(VICIOS)).min(1),
  /** O porquê do vício em poucas palavras ("pede 'EU QUERO' nos comentários"); vazio sem vício. */
  vicio_detalhe: z.string(),
  /** Trechos que a leitura disse serem literais e não estavam no texto (descartados). Prova de que a ficha não inventa. */
  descartados: z.array(z.string()),
  modelo: z.string(),
  lido_em: z.string(),
});
export type FichaDeEscrita = z.infer<typeof fichaSchema>;

export const fichasSchema = z.object({ descricao: z.string(), versao: z.literal(VERSAO_FICHA), fichas: z.array(fichaSchema) });

// ---------- Medidas e conferência literal ----------

const palavrasDe = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** Frases: corte em . ! ? … e em quebra de linha (legenda de Instagram usa a linha como frase). */
export const frasesDe = (t: string) =>
  t
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => palavrasDe(s) > 0);

export function medirTamanho(legenda: string, laminas: string[]): Tamanho {
  const comTexto = laminas.filter((l) => palavrasDe(l) > 0);
  const tudo = [legenda, ...comTexto].join("\n");
  const frases = frasesDe(tudo);
  const palavras = palavrasDe(tudo);
  return {
    palavras_legenda: palavrasDe(legenda),
    palavras_laminas: comTexto.reduce((s, l) => s + palavrasDe(l), 0),
    laminas_com_texto: comTexto.length,
    frases: frases.length,
    palavras_por_frase: frases.length ? Math.round((palavras / frases.length) * 10) / 10 : 0,
    paragrafos: legenda.split(/\n\s*\n/).filter((p) => palavrasDe(p) > 0).length,
  };
}

/** Normaliza para conferir literalidade: minúsculas, sem emoji nem pontuação, espaços únicos. Acento fica. */
export function normalizar(t: string): string {
  return t
    .toLowerCase()
    .replace(/[“”«»"]/g, "")
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}'%$]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** O trecho está no texto original (comparando sem pontuação, emoji nem caixa)? */
export function ehLiteral(trecho: string, fonte: string): boolean {
  const t = normalizar(trecho);
  return t.length > 0 && normalizar(fonte).includes(t);
}

/**
 * Vícios de engajamento que se acham por regra (a auditoria de 20 fichas viu o modelo perder "Deixe seu like", "Segue
 * pra mais" e publi). Somam aos que a leitura achou; nunca tiram.
 */
const REGRAS_VICIO: [Vicio, RegExp][] = [
  ["pede_like_ou_seguir", /\b(deix[ae]\s+(o\s+)?seu\s+like|curt[ae]\s*,?\s*(comente|compartilh|salv)|d[eê]\s+(um|o)\s+like|segu[ea]\s+(o\s+|a\s+)?(@\S+|perfil|a gente|nossa p[aá]gina)|segue\s+(pra|para)\s+mais|siga\s+(o\s+|a\s+)?(@\S+|perfil|p[aá]gina)|siga\s+(o\s+|a\s+)?@?[\w.]+\s+(para|pra)\s+(estar|ficar|acompanhar|mais|n[aã]o\s+perder)|ativ[ae]\s+(o\s+|as\s+)?(sininho|notifica[cç][õo]es))/i],
  ["comenta_palavra", /\b[Cc]oment[ae]\s+["“']?[A-ZÀ-Ú]{2,}(\s+[A-ZÀ-Ú]{2,})*["”']?(\s|$|[.!,])/],
  ["link_na_bio", /\blink\s+(na|da)\s+bio\b/i],
  ["publi", /(#publi\b|#publicidade\b|\bpubli\b|\bparceria\s+paga\b|#ad\b)/i],
];

export function viciosPorRegra(fonte: string): Vicio[] {
  return REGRAS_VICIO.filter(([, r]) => r.test(fonte)).map(([v]) => v);
}

/**
 * Gancho que a leitura colou de várias linhas (o pedido mostra as linhas da lâmina separadas por " / ") ou cortou no
 * meio da palavra vira a primeira linha real que o contém. Devolve o gancho certo, ou null se não dá para consertar.
 */
export function consertarGancho(gancho: string, fonte: string): string | null {
  const linhas = fonte.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  // Gancho sem palavra nenhuma (um telefone, um código, um marcador da máscara): a primeira linha real com 3 palavras.
  // Gancho curto de verdade ("Vote!", "Fica a dica!") fica.
  const palavras = (t: string) => (t.replace(/\[[^\]]*\]/g, " ").match(/\p{L}{2,}/gu) ?? []).length;
  if (palavras(gancho) === 0) return linhas.find((l) => palavras(l) >= 3) ?? null;
  if (gancho.includes(" / ")) {
    const primeira = gancho.split(" / ")[0].trim();
    return linhas.find((l) => normalizar(l).includes(normalizar(primeira))) ?? null;
  }
  const g = normalizar(gancho);
  const f = normalizar(fonte);
  const i = f.indexOf(g);
  if (i >= 0 && /[\p{L}\p{N}]/u.test(f[i + g.length] ?? "")) {
    return frasesDe(fonte).find((x) => normalizar(x).includes(g)) ?? null;
  }
  return gancho;
}

/** As correções por regra numa ficha já lida (vale também para as fichas antigas, sem chamar a IA de novo). */
export function revisarFicha(f: FichaDeEscrita, texto: Pick<TextoDoCorpus, "legenda" | "laminas">): FichaDeEscrita {
  const fonte = `${texto.laminas.join("\n")}\n${texto.legenda}`;
  const porRegra = viciosPorRegra(fonte);
  const vicios = [...new Set([...f.vicios.filter((v) => v !== "nenhum"), ...porRegra])];
  const gancho = consertarGancho(f.gancho, fonte);
  const out: FichaDeEscrita = { ...f, vicios: vicios.length ? vicios : ["nenhum"] };
  if (gancho && gancho !== f.gancho) {
    out.gancho = gancho.slice(0, 300);
    out.descartados = [...f.descartados, f.gancho];
  }
  return out;
}

const valorDe = <T extends string>(lista: readonly T[], v: unknown, padrao: T): T => (typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : padrao);
const listaDe = <T extends string>(lista: readonly T[], v: unknown, padrao: T): T[] => {
  const xs = (Array.isArray(v) ? v : [v]).filter((x): x is T => typeof x === "string" && (lista as readonly string[]).includes(x));
  return xs.length ? [...new Set(xs)] : [padrao];
};
const textoDe = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Lê a resposta crua de uma ficha (tolerante) e confere o que diz ser literal contra o texto original: o gancho que não
 * está no texto é trocado pela primeira frase real; exemplo de ligação ou fecho inventado é descartado (e anotado).
 * null quando a resposta não é um objeto.
 */
export function lerFicha(bruto: unknown, texto: TextoDoCorpus, op: { modelo: string; lido_em?: string }): FichaDeEscrita | null {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const b = bruto as Record<string, unknown>;
  const fonteLaminas = texto.laminas.join("\n");
  const fonte = `${fonteLaminas}\n${texto.legenda}`;
  const descartados: string[] = [];

  const ganchoDe = valorDe(["lamina", "legenda"] as const, b.gancho_de, texto.laminas.some((l) => l.trim()) ? "lamina" : "legenda");
  let gancho = textoDe(b.gancho, 300);
  if (!gancho || !ehLiteral(gancho, fonte)) {
    if (gancho) descartados.push(gancho);
    const primeira = frasesDe(ganchoDe === "lamina" && fonteLaminas.trim() ? fonteLaminas : texto.legenda)[0] ?? "";
    gancho = primeira.slice(0, 300);
  }
  const literais = (v: unknown, max: number) =>
    (Array.isArray(v) ? v : [])
      .map((x) => textoDe(x, max))
      .filter((x) => {
        if (!x) return false;
        if (ehLiteral(x, fonte)) return true;
        descartados.push(x);
        return false;
      });
  const c = (b.costura ?? {}) as Record<string, unknown>;
  const f = (b.fecho ?? {}) as Record<string, unknown>;
  const r = (b.registro ?? {}) as Record<string, unknown>;
  let fechoTexto = textoDe(f.texto, 300);
  if (fechoTexto && !ehLiteral(fechoTexto, fonte)) {
    descartados.push(fechoTexto);
    fechoTexto = "";
  }
  const fechoTipo = valorDe(FECHOS, f.tipo, "sem_fecho");
  const vicios = listaDe(VICIOS, b.vicios, "nenhum");
  const semArte = !texto.laminas.some((l) => palavrasDe(l) > 0);
  const legendaPra = /\bpra\b|\bpro\b|\bpros\b|\bpras\b/i.test(fonte);

  const ficha: FichaDeEscrita = {
    id: texto.id,
    versao: VERSAO_FICHA,
    tipo_de_conta: valorDe(TIPOS_CONTA, b.tipo_de_conta, "outro"),
    serve_de_referencia: b.serve_de_referencia === true,
    motivo_referencia: textoDe(b.motivo_referencia, 200),
    gancho,
    gancho_de: ganchoDe,
    molde: textoDe(b.molde, 300),
    provoca: listaDe(PROVOCACOES, b.provoca, "nenhuma"),
    pessoa: valorDe(PESSOAS, b.pessoa, "impessoal"),
    emocao: valorDe(EMOCOES, b.emocao, "identificacao"),
    objetivo: valorDe(OBJETIVOS, b.objetivo, "educar"),
    afirmacao: textoDe(b.afirmacao, 300),
    costura: {
      como: textoDe(c.como, 300),
      conectivos: (Array.isArray(c.conectivos) ? c.conectivos : [])
        .map((x) => textoDe(x, 40))
        .filter((x) => x && normalizar(fonte).includes(normalizar(x)))
        .slice(0, 8),
      exemplos: literais(c.exemplos, 240).slice(0, 2),
    },
    fecho: { tipo: fechoTipo, texto: fechoTexto },
    registro: {
      nivel: valorDe(NIVEIS, r.nivel, "neutro"),
      oralidade: valorDe(ORALIDADES, r.oralidade, "media"),
      giria: r.giria === true,
      // "pra" se mede no texto, não se pergunta.
      pra: legendaPra,
      emoji: valorDe(EMOJIS, r.emoji, "nenhum"),
    },
    tamanho: medirTamanho(texto.legenda, texto.laminas),
    legenda_x_arte: semArte ? "sem_texto_na_arte" : valorDe(LEGENDA_X_ARTE, b.legenda_x_arte, "as_duas_contam_o_mesmo"),
    vicios: vicios.length > 1 ? vicios.filter((v) => v !== "nenhum") : vicios,
    vicio_detalhe: textoDe(b.vicio_detalhe, 200),
    descartados,
    modelo: op.modelo,
    lido_em: op.lido_em ?? new Date().toISOString(),
  };
  const ok = fichaSchema.safeParse(revisarFicha(ficha, texto));
  return ok.success ? ok.data : null;
}

/**
 * O tipo de conta é da conta, não do post: cada ficha lê só um texto e pode errar. Vale o tipo mais votado entre as
 * fichas da mesma conta (empate: o da ficha do post de maior múltiplo). Devolve as fichas com o tipo harmonizado.
 */
export function harmonizarTipos(fichas: FichaDeEscrita[], textos: Pick<TextoDoCorpus, "id" | "usuario" | "multiplo">[]): FichaDeEscrita[] {
  const porId = new Map(textos.map((t) => [t.id, t]));
  const votos = new Map<string, Map<TipoConta, { n: number; melhor: number }>>();
  for (const f of fichas) {
    const t = porId.get(f.id);
    if (!t) continue;
    const v = votos.get(t.usuario) ?? new Map();
    const x = v.get(f.tipo_de_conta) ?? { n: 0, melhor: -1 };
    v.set(f.tipo_de_conta, { n: x.n + 1, melhor: Math.max(x.melhor, t.multiplo ?? 0) });
    votos.set(t.usuario, v);
  }
  const tipo = new Map(
    [...votos].map(([u, v]) => [u, [...v].sort((a, b) => b[1].n - a[1].n || b[1].melhor - a[1].melhor)[0][0]] as const),
  );
  return fichas.map((f) => {
    const u = porId.get(f.id)?.usuario;
    const t = u ? tipo.get(u) : undefined;
    return t && t !== f.tipo_de_conta ? { ...f, tipo_de_conta: t } : f;
  });
}
