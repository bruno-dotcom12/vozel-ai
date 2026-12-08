// Rodada 15B, H (prompt do Bruno, "Identidade visual por marca"): dois clientes saíam com o layout idêntico (a mesma
// faixa no topo, o mesmo "1 / 7  DESLIZE →" com a barra, o mesmo título em Schibsted quando a fonte da marca é genérica).
// Cada marca tem agora um conjunto próprio: paleta, fonte de título e elemento gráfico de assinatura (como o carrossel diz
// "tem mais", a chamada, a base clara ou escura e a capa sem foto). Sem identidade configurada, gera uma variação a partir
// do nicho e das cores da marca (as do site ou do feed) e grava em `brand.identidade` para reutilizar.
// Rodada 15C, Fase 2: a identidade nasce de 2 ou 3 fichas das referências do Bruno compatíveis com o nicho e o tom
// (fichas-design.ts), não de variação aleatória: a fonte do título, o estilo do grifo, a composição (foto atrás do texto),
// o alinhamento e o elemento de assinatura vêm delas; a semente só desempata. Cada marca nova difere das existentes em pelo
// menos 3 campos de categoria (afastar).
// Puro (sem Node, só zod): o servidor usa ao desenhar, o editor e o cliente usam no navegador.
import { z } from "zod";
import { colorDistance, contrastRatio, hexToRgb, luminance, mix, rgbToHsl } from "@/lib/color";
import { familiaVisualDoNicho } from "@/lib/brand/paletas-nicho";
import { fonteComPersonalidade, fonteGenerica } from "./familia";
import { canetaPermitida, categoriaDaFonte, fichasParaMarca, fonteDaFicha, pediuOutraFonte, type FichaDesign } from "./fichas-design";

/** Como o carrossel assina cada lâmina e diz que tem mais. */
export const ASSINATURAS = ["barra", "pontos", "numero", "fio", "canto"] as const;
export type Assinatura = (typeof ASSINATURAS)[number];

/** O convite para passar a lâmina (sem travessão; em caixa alta pequena, como rodapé). */
export const CHAMADAS = ["DESLIZE →", "ARRASTA →", "CONTINUA →", "TEM MAIS →", "→"] as const;

/** A base das lâminas do meio: papel claro no tom da marca ou escuro puxado para a marca. */
export const BASES = ["claro", "escuro"] as const;
/**
 * A capa sem foto: a cor da marca inteira, o escuro da marca, o papel com o título na tinta ou a cor secundária inteira
 * (só quando ela dá leitura e não é quase a primária).
 */
export const CAPAS = ["cor", "escuro", "papel", "secundaria"] as const;

/** O desenho de antes ("barra" e a seta sozinha) fica para quem não tem identidade; a gerada é sempre outra. */
const ASSINATURAS_GERADAS = ASSINATURAS.filter((a) => a !== "barra");
const CHAMADAS_GERADAS = CHAMADAS.filter((c) => c !== "→" && c !== "DESLIZE →");

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** O estilo do grifo da marca (um por marca, no máximo um por lâmina; 04 e D3). */
export const GRIFOS = ["marcador", "palavra_cor", "caixa_invertida", "sublinhado"] as const;
/** Onde a foto da capa entra: atrás do texto, cheia e visível (D9, o padrão das referências), ou na faixa de cima. */
export const COMPOSICOES = ["foto_atras", "foto_faixa"] as const;
export const ALINHAMENTOS = ["esquerda", "centro"] as const;

export const identidadeSchema = z.object({
  versao: z.union([z.literal(1), z.literal(2)]),
  /** "marca": o founder configurou; "gerada": nasceu das fichas pelo nicho e pelas cores, gravada para reutilizar. */
  origem: z.enum(["marca", "gerada"]),
  paleta: z.object({ primaria: hex, secundaria: hex, destaque: hex }),
  fonte_titulo: z.string().trim().min(1).max(60),
  assinatura: z.enum(ASSINATURAS),
  chamada: z.enum(CHAMADAS),
  base: z.enum(BASES),
  capa: z.enum(CAPAS),
  /** A cor do elemento de assinatura (faixa, pontos, número, fio, canto): a primária ou a secundária da marca. */
  acento: z.enum(["primaria", "secundaria"]).default("primaria"),
  // R15C (versão 2): os tokens de composição que vêm das fichas. Os padrões são o desenho de antes.
  grifo: z.enum(GRIFOS).default("marcador"),
  composicao: z.enum(COMPOSICOES).default("foto_faixa"),
  alinhamento: z.enum(ALINHAMENTOS).default("esquerda"),
  arquetipo: z.string().max(30).nullable().default(null),
  /** As fichas das referências do Bruno de que a identidade nasceu (ref_id). */
  referencias: z.array(z.string().max(40)).max(3).default([]),
});
export type IdentidadeVisual = z.infer<typeof identidadeSchema>;

/**
 * Fontes de título por tom do nicho, para quando nenhuma ficha compatível mostra a fonte (reserva). Todas embutidas
 * (assets/fonts, familia.ts FONTES_DE_TITULO); o tamanho do título segue a largura real de cada uma (escalaDeLargura).
 */
export const FONTES_POR_TOM = {
  // R16 (piso de personalidade, familia.ts): a serifa fina (Instrument Serif) saiu; a serifa editorial é de display.
  editorial: ["Fraunces", "DM Serif Display", "Playfair Display"],
  forte: ["Archivo Black", "Bricolage Grotesque", "Space Grotesk", "Sora", "Oswald"],
  caloroso: ["Bricolage Grotesque", "Sora", "DM Serif Display", "Plus Jakarta Sans"],
} as const;
export type TomVisual = keyof typeof FONTES_POR_TOM;

const TOM_DA_FAMILIA: Record<string, TomVisual> = {
  tech: "forte",
  financas: "forte",
  criativo: "forte",
  varejo: "forte",
  industria: "forte",
  fitness: "forte",
  servicos: "forte",
  saude: "editorial",
  "bem-estar": "editorial",
  beleza: "editorial",
  juridico: "editorial",
  casa: "editorial",
  pets: "caloroso",
  comida: "caloroso",
  educacao: "caloroso",
  viagem: "caloroso",
};

export function tomVisualDoNicho(nicho: string | null | undefined): TomVisual {
  return TOM_DA_FAMILIA[familiaVisualDoNicho(nicho) ?? ""] ?? "forte";
}

/** Hash estável (FNV-1a) da marca: o mesmo domínio dá sempre a mesma identidade. */
function semente(s: string): number {
  const t = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** Uma escolha da lista por uma "fatia" diferente da semente (as escolhas não andam juntas). */
const escolha = <T,>(lista: readonly T[], h: number, sal: number): T => lista[(Math.imul(h ^ (sal * 0x9e3779b9), 0x85ebca6b) >>> 0) % lista.length];

/**
 * R19 (Bruno, serviços locais no B1: "amarelo e vermelho passam desconfiança", "descaracterizou a paleta"): amarelo, laranja ou vermelho vivos
 * (matiz de 0 a 70 graus ou de 345 em diante, saturação de 60% ou mais, luz média ou alta). Cor assim fica de acento (marca-texto, barra), nunca de fundo
 * inteiro de capa ou de fecho.
 */
export function quenteSaturado(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const { h, s, l } = rgbToHsl(rgb);
  return (h <= 70 || h >= 345) && s >= 0.6 && l >= 0.3 && l <= 0.8;
}

/** O que a identidade precisa saber da marca. */
export interface MarcaDaIdentidade {
  nome: string;
  dominio?: string;
  /** `todas`: as cores que a leitura do site ou do feed achou. Vazia: a paleta é a sugerida do nicho (marca sem site). Ausente: não se sabe (vale como antes). */
  paleta: { primaria: string; secundaria: string; destaque: string; todas?: readonly unknown[] };
  fontes?: { titulo?: string };
  nicho_informado?: string | null;
  identidade?: unknown;
}

const GRIFO_DA_FICHA: Record<string, IdentidadeVisual["grifo"]> = {
  palavra_cor: "palavra_cor",
  italico_serifa: "palavra_cor",
  caixa_invertida: "caixa_invertida",
  sublinhado: "sublinhado",
  marcador: "marcador",
  circulo_a_mao: "marcador",
};
const ASSINATURA_DA_NAVEGACAO: Record<string, IdentidadeVisual["assinatura"]> = { numero_pagina: "numero", seta: "canto", barra_progresso: "pontos" };

/** O valor mais comum entre as fichas (empate: o da ficha mais compatível, que vem antes). */
function maisComum<T>(vals: (T | null | undefined)[]): T | null {
  const c = new Map<T, number>();
  for (const v of vals) if (v !== null && v !== undefined) c.set(v, (c.get(v) ?? 0) + 1);
  let melhor: T | null = null;
  for (const [v, n] of c) if (melhor === null || n > c.get(melhor)!) melhor = v;
  return melhor;
}

/**
 * Gera a identidade da marca, sem IA, a partir das fichas: a paleta é a da marca (site, feed ou a do nicho que o
 * onboarding deu); a fonte do título é a da marca quando ela tem uma de verdade, senão a da ficha mais compatível (a que o
 * Bruno pediu para trocar não empresta a fonte); grifo, composição, alinhamento e assinatura saem do que as fichas mostram.
 * Estável: a mesma marca gera a mesma identidade. `existentes`: as identidades das outras marcas (afastar).
 */
export function gerarIdentidade(brand: MarcaDaIdentidade, nicho?: string | null, existentes: readonly IdentidadeVisual[] = []): IdentidadeVisual {
  const chave = (brand.dominio || brand.nome).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  const h = semente(chave);
  const n = nicho ?? brand.nicho_informado;
  const tom = tomVisualDoNicho(n);
  const fichas = fichasParaMarca(n, chave);
  const daMarca = brand.fontes?.titulo?.trim();
  // A letra de caneta só em marca de tom leve (decisão do Bruno): nas outras, a ficha de caneta não empresta a fonte.
  // R16 (Bruno, amostra v2: pets e fitness "simples demais"): a ficha só empresta fonte de título com personalidade.
  const fonteServe = (f: string | null): f is string => !!f && fonteComPersonalidade(f) && (canetaPermitida(n) || categoriaDaFonte(f) !== "manuscrita");
  const daFicha = fichas.filter((f) => !pediuOutraFonte(f)).map(fonteDaFicha).find(fonteServe) ?? null;
  const fonte = daMarca && !fonteGenerica(daMarca) ? daMarca : daFicha ?? escolha(FONTES_POR_TOM[tom], h, 1);
  const grifo = maisComum(fichas.map((f) => (f.grifo_estilo ? GRIFO_DA_FICHA[f.grifo_estilo] : null))) ?? "palavra_cor";
  const fotoAtras = (f: FichaDesign) => f.tokens?.includes("foto_atras_do_texto") || f.fundo_tipo === "foto_cheia";
  const composicao: IdentidadeVisual["composicao"] = fichas.filter(fotoAtras).length * 2 >= fichas.length ? "foto_atras" : "foto_faixa";
  const alinhamento = maisComum(fichas.map((f) => (f.grade?.alinhamento === "centro" || f.grade?.alinhamento === "esquerda" ? f.grade.alinhamento : null))) ?? "esquerda";
  const assinatura = maisComum(fichas.map((f) => (f.navegacao ? ASSINATURA_DA_NAVEGACAO[f.navegacao] : null))) ?? escolha(ASSINATURAS_GERADAS, h, 2);
  const chamada: IdentidadeVisual["chamada"] = fichas.some((f) => f.navegacao === "seta") ? "ARRASTA →" : escolha(CHAMADAS_GERADAS, h, 3);
  // A base escura aparece em 1 de 3 marcas de tom forte e em 1 de 5 nas outras (saúde e acolhimento pedem mais papel).
  const base: IdentidadeVisual["base"] = (h >>> 7) % (tom === "forte" ? 3 : 5) === 0 ? "escuro" : "claro";
  const { primaria, secundaria } = brand.paleta;
  // A secundária vira capa quando o texto lê nela (claro ou escuro) e ela não é quase a primária nem quase branca/preta. R19 (A2): e só quando a paleta
  // é da marca (a do nicho que o onboarding sugeriu para quem não tem site não é a cor dela) e a secundária não é um quente saturado; e ela entra na lista
  // uma vez só (antes duas: metade das marcas elegíveis caía nela).
  const lum = luminance(secundaria);
  const paletaDaMarca = !Array.isArray(brand.paleta.todas) || brand.paleta.todas.length > 0;
  const capaSecundaria = paletaDaMarca && !quenteSaturado(secundaria) && colorDistance(secundaria, primaria) > 110 && lum > 0.06 && lum < 0.8 && Math.max(contrastRatio(secundaria, "#ffffff"), contrastRatio(secundaria, "#16130f")) >= 4.5;
  const capas = base === "escuro" ? (["cor", "escuro"] as const) : capaSecundaria ? (["secundaria", "papel", "cor"] as const) : (["cor", "escuro", "papel"] as const);
  const capa = escolha(capas, h, 4);
  // A secundária assina quando ela se vê no papel e não é quase a primária (marcas de cor base parecida se separam aí).
  const papel = base === "escuro" ? "#18181b" : mix("#ffffff", primaria, 0.09);
  const secundariaServe = contrastRatio(secundaria, papel) >= 2.2 && colorDistance(secundaria, primaria) > 110;
  const acento: IdentidadeVisual["acento"] = secundariaServe && (h >>> 11) % 2 === 0 ? "secundaria" : "primaria";
  const id: IdentidadeVisual = {
    versao: 2,
    origem: "gerada",
    paleta: { primaria: primaria.toLowerCase(), secundaria: secundaria.toLowerCase(), destaque: brand.paleta.destaque.toLowerCase() },
    fonte_titulo: fonte,
    assinatura: assinatura === "barra" ? "pontos" : assinatura,
    chamada,
    base,
    capa,
    acento,
    grifo,
    composicao,
    alinhamento,
    arquetipo: fichas[0]?.arquetipo ?? null,
    referencias: fichas.map((f) => f.ref_id),
  };
  // As fontes de reserva para a distância: as das outras fichas compatíveis, depois as do tom (a da marca não muda).
  const fontes = daMarca && !fonteGenerica(daMarca) ? [fonte] : [...new Set([fonte, ...fichas.map(fonteDaFicha).filter(fonteServe), ...FONTES_POR_TOM[tom]])];
  return afastar(id, existentes, { capas, secundariaServe, h, fontes });
}

// ---------------------------------------------------------------- distância entre marcas (04, regra 1)

/** Os campos de categoria que contam na distância entre duas marcas. */
export const CAMPOS_DISTANCIA = ["categoria_fonte", "grifo", "composicao", "assinatura", "alinhamento", "base", "capa"] as const;

type Categorias = Record<(typeof CAMPOS_DISTANCIA)[number], string>;
const categorias = (x: IdentidadeVisual): Categorias => ({
  categoria_fonte: categoriaDaFonte(x.fonte_titulo),
  grifo: x.grifo,
  composicao: x.composicao,
  assinatura: x.assinatura,
  alinhamento: x.alinhamento,
  base: x.base,
  capa: x.capa,
});
const diferencas = (a: Categorias, b: Categorias) => CAMPOS_DISTANCIA.filter((c) => a[c] !== b[c]).length;

/** Em quantos campos de categoria duas identidades diferem. */
export function distancia(a: IdentidadeVisual, b: IdentidadeVisual): number {
  return diferencas(categorias(a), categorias(b));
}

export const DISTANCIA_MINIMA = 3;

/**
 * Os campos que se veem de longe, no grid do perfil (a crítica da folha da R15C: duas marcas que só mudavam assinatura,
 * alinhamento e capa ainda pareciam o mesmo sistema). Entre os 3 campos diferentes, pelo menos um é destes.
 */
const VISIVEIS = ["categoria_fonte", "grifo", "composicao"] as const;
const afastadas = (a: Categorias, b: Categorias) => diferencas(a, b) >= DISTANCIA_MINIMA && VISIVEIS.some((c) => a[c] !== b[c]);

/** Duas identidades estão afastadas: 3 campos diferentes, um deles visível de longe (fonte, grifo ou composição). */
export function afastadasEntreSi(a: IdentidadeVisual, b: IdentidadeVisual): boolean {
  return afastadas(categorias(a), categorias(b));
}

/**
 * Muda a identidade o mínimo para ela ficar a pelo menos 3 campos de cada marca existente: troca a base, a capa, o
 * alinhamento, o grifo e a assinatura entre as opções válidas e fica com a primeira combinação que passa (ou, sem
 * nenhuma, com a que mais se afasta). A fonte (de outra ficha compatível ou do tom) e a composição, que vêm das fichas
 * do Bruno, só mudam quando o resto não basta; a fonte que a marca já tem nunca muda.
 */
export function afastar(id: IdentidadeVisual, existentes: readonly IdentidadeVisual[], op: { capas: readonly IdentidadeVisual["capa"][]; secundariaServe: boolean; h: number; fontes?: readonly string[] }): IdentidadeVisual {
  const outras = existentes.filter((e) => e !== id).map(categorias);
  // A nota de uma candidata: a menor distância às outras (com 1 a menos quando nenhum campo visível difere).
  const pior = (x: IdentidadeVisual) => {
    const cx = categorias(x);
    let m: number = CAMPOS_DISTANCIA.length;
    for (const o of outras) {
      m = Math.min(m, afastadas(cx, o) ? diferencas(cx, o) : Math.min(diferencas(cx, o), DISTANCIA_MINIMA - 1));
      if (m < DISTANCIA_MINIMA) break;
    }
    return m;
  };
  if (pior(id) >= DISTANCIA_MINIMA) return id;
  // A ordem das alternativas começa no valor atual e gira pela semente: marcas parecidas não caem todas na mesma troca.
  const giro = <T,>(lista: readonly T[], atual: T, sal: number): T[] => {
    const k = (Math.imul(op.h ^ (sal * 0x9e3779b9), 0x85ebca6b) >>> 0) % lista.length;
    return [atual, ...[...lista.slice(k), ...lista.slice(0, k)].filter((x) => x !== atual)];
  };
  let melhor = id;
  let melhorD = pior(id);
  // A fonte e a composição só mudam quando as outras trocas não bastam (são as que vêm das fichas do Bruno).
  for (const composicao of [id.composicao, ...COMPOSICOES.filter((c) => c !== id.composicao)]) {
  for (const fonte_titulo of op.fontes?.length ? op.fontes : [id.fonte_titulo]) {
  for (const assinatura of giro(ASSINATURAS_GERADAS, id.assinatura, 7)) {
    for (const grifo of giro(GRIFOS, id.grifo, 8)) {
      for (const alinhamento of giro(ALINHAMENTOS, id.alinhamento, 9)) {
        for (const capa of giro(op.capas, id.capa, 10)) {
          for (const base of giro(BASES, id.base, 11)) {
            if (base === "escuro" && capa !== "cor" && capa !== "escuro") continue;
            const c = { ...id, composicao, fonte_titulo, assinatura, grifo, alinhamento, capa, base };
            const d = pior(c);
            if (d >= DISTANCIA_MINIMA) return c;
            if (d > melhorD) [melhor, melhorD] = [c, d];
          }
        }
      }
    }
  }
  }
  }
  return melhor;
}

/** A identidade gravada na marca (válida) ou, sem ela, a gerada agora pela mesma regra. */
export function identidadeDaMarca(brand: MarcaDaIdentidade, nicho?: string | null, existentes: readonly IdentidadeVisual[] = []): IdentidadeVisual {
  const gravada = identidadeSchema.safeParse(brand.identidade);
  return gravada.success ? gravada.data : gerarIdentidade(brand, nicho, existentes);
}

/**
 * A marca com a identidade gravada (para a análise salva reutilizar a mesma em toda pauta). A que já existe fica; a
 * gerada acompanha a paleta da marca na hora de gravar (a cor que o founder confirmou no contexto vale).
 */
export function comIdentidade<B extends MarcaDaIdentidade>(brand: B, nicho?: string | null, existentes: readonly IdentidadeVisual[] = []): B & { identidade: IdentidadeVisual } {
  const gravada = identidadeSchema.safeParse(brand.identidade);
  // A gerada da versão 1 (variação pela semente, R15B) dá lugar à que nasce das fichas (R15C); a do founder fica.
  if (!gravada.success || (gravada.data.origem === "gerada" && gravada.data.versao === 1)) return { ...brand, identidade: gerarIdentidade(brand, nicho, existentes) };
  // A gerada guarda a paleta em uso: se o founder trocou a cor no contexto, a nova vale (o resto da identidade fica).
  const paleta = { primaria: brand.paleta.primaria.toLowerCase(), secundaria: brand.paleta.secundaria.toLowerCase(), destaque: brand.paleta.destaque.toLowerCase() };
  return { ...brand, identidade: gravada.data.origem === "gerada" ? { ...gravada.data, paleta } : gravada.data };
}
