// Rodada 22: elementos animados sobre a fala, desenhados pelo HyperFrames (princípio 6 do Bruno): aba de comentários, notificação, barra de busca, ponto de interrogação, número que
// sobe, gráfico, check, seta e ícone. Cor e fonte da marca. O texto vem da fala ou da DÚVIDA que a fala cria (pergunta anônima), nunca nome nem foto de pessoa, nunca cliente nem
// depoimento inventado, nunca número que a fala não disse. A IA nunca escreve HTML: este modelo em código recebe só texto, números e nomes de modelo, e escapa tudo.
// Todo elemento nasce VISÍVEL no HTML (o estado final) e a animação o esconde e o traz com GSAP: o mesmo HTML serve para a prévia estática em PNG e para o vídeo.

import { createHash } from "node:crypto";

export const MODELOS_ELEMENTO = ["comentarios", "interrogacao", "busca", "numero_sobe", "grafico", "check", "seta", "notificacao", "icone", "lista", "palavra_chave", "antes_depois", "riscado", "tela_cheia", "cartao", "entidade", "item", "trilha", "numeral", "chips", "indice", "seta_ligada"] as const;
/** Banca 3 do Bruno: lista de até 3 tópicos que a fala cita, palavra-chave grande e selo antes/depois com 2 palavras da fala. Só entram no plano com o OK dele (planejarElementos { novos: true }). */
export const MODELOS_NOVOS = ["lista", "palavra_chave", "antes_depois"] as const;
/**
 * Banca 5 (12/10, notas do Bruno e Reel do Luka Choi): `riscado` (a palavra que a fala NEGA, com o traço desenhado por cima), `tela_cheia` (a frase da fala digitada sobre a cor da marca,
 * o quadro inteiro, sem rosto por baixo) e `cartao` (nome da marca e uma métrica que o founder cadastrou; sem o dado do contexto, não nasce).
 */
export const MODELOS_BANCA_5 = ["riscado", "tela_cheia", "cartao"] as const;
export type ModeloDeElemento = (typeof MODELOS_ELEMENTO)[number];
export const ESTILOS_ELEMENTO = ["app", "marca", "vidro"] as const;
export type EstiloDeElemento = (typeof ESTILOS_ELEMENTO)[number];
export const ICONES = ["dinheiro", "relogio", "coracao", "estrela", "local", "telefone", "raio", "alvo", "grafico_caindo", "urna", "calendario", "escudo", "balao", "seta_descendo"] as const;
export type Icone = (typeof ICONES)[number];

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tamanho natural de cada modelo (px no quadro de 1080x1920): o planejador procura onde cabe sem cobrir o rosto. */
export const TAMANHO_DO_ELEMENTO: Record<ModeloDeElemento, { w: number; h: number }> = {
  comentarios: { w: 840, h: 300 },
  interrogacao: { w: 300, h: 300 },
  busca: { w: 880, h: 130 },
  numero_sobe: { w: 648, h: 330 }, // banca 12: cartão de 42 a 60% da largura (<= 648 px)
  grafico: { w: 640, h: 380 },
  check: { w: 560, h: 190 },
  seta: { w: 300, h: 300 },
  seta_ligada: { w: 300, h: 300 }, // o tamanho real vem da curva (caixa justa da seta)
  notificacao: { w: 900, h: 170 },
  icone: { w: 240, h: 240 }, // banca 12 (auditoria da 11): ícone >= 240 px (22% da largura); os 170 px (16%) eram pequenos
  lista: { w: 840, h: 430 },
  palavra_chave: { w: 648, h: 240 },
  antes_depois: { w: 900, h: 260 },
  riscado: { w: 648, h: 240 },
  tela_cheia: { w: 1080, h: 1920 },
  cartao: { w: 900, h: 300 },
  entidade: { w: 648, h: 300 },
  item: { w: 648, h: 200 },
  trilha: { w: 648, h: 560 }, // banca 12: 3 linhas (ícone + palavra de 72 px) ligadas por setas desenhadas, em coluna (cartão <= 60% da largura)
  numeral: { w: 648, h: 340 }, // receita 2: número gigante (1 por item, curto) + o nome do item
  chips: { w: 648, h: 400 }, // receita 3: cartão com chips que entram um a um na palavra (altura segue o número de itens)
  indice: { w: 648, h: 400 }, // receita 4: índice digitado com bolinhas coloridas
};

/** Banca 8: a barra de busca com texto de mais de uma linha cresce (o Bruno viu a frase TRUNCADA com o cursor no meio): duas linhas a 44 px cabem até ~56 caracteres. */
export const BUSCA_UMA_LINHA = 27;
export const BUSCA_MAX_CARACTERES = 56;
export function tamanhoDoElemento(e: Pick<ElementoDeTela, "modelo" | "texto"> & { itens?: string[]; curva?: ElementoDeTela["curva"] }): { w: number; h: number } {
  if (e.modelo === "seta_ligada" && e.curva) return { w: e.curva.w, h: e.curva.h };
  if (e.modelo === "busca" && (e.texto ?? "").length > BUSCA_UMA_LINHA) return { w: 880, h: 220 };
  if (e.modelo === "chips" || e.modelo === "indice") return { w: 648, h: 44 + Math.max(2, Math.min(5, (e as { itens?: string[] }).itens?.length ?? 3)) * 104 };
  return TAMANHO_DO_ELEMENTO[e.modelo];
}
/** Corpo (px na escala natural) que o texto do elemento usa, e se ele CABE inteiro (sem cortar, sem passar da caixa). Estimativa por largura média da letra; é a mesma conta do CSS. */
/** Auditoria da 14: pontuação solta nas pontas do texto ("LinkedIn -", "- MANDA") nunca vai para o cartão. */
export const limpaPontuacaoSolta = (t: string): string => t.trim().replace(/^[\s\-–—·•|:;,.]+|[\s\-–—·•|:;,]+$/g, "").trim();
/** Cartão sem texto nem imagem não existe: elemento que precisa de texto e veio vazio é bloqueado antes do render (o cinza vazio aos 18 s da img2614). */
const PRECISA_DE_TEXTO = new Set(["entidade", "item", "palavra_chave", "riscado", "tela_cheia", "cartao", "numeral", "busca", "comentarios", "notificacao"]);
export const elementoVazio = (e: Pick<ElementoDeTela, "modelo" | "texto" | "itens" | "logo">): boolean => PRECISA_DE_TEXTO.has(e.modelo) && !limpaPontuacaoSolta(e.texto ?? "") && !(e.itens ?? []).length && !e.logo;
/** Banca 14 (repositório da Prisma): o que a entidade é decide o desenho. Número/ano = número gigante SEM ícone (E5); CTA = chamada manuscrita (E10); sem logo = palavra com contorno (E1); logo = adesivo (E9). */
export type TipoDeEntidade = "numero" | "cta" | "retrato" | "adesivo" | "logo" | "palavra";
export function tipoDaEntidade(e: Pick<ElementoDeTela, "texto" | "logo" | "retrato" | "cta">): TipoDeEntidade {
  const t = (e.texto ?? "").trim();
  if (e.retrato) return "retrato";
  if (e.cta) return "cta";
  if (/\d/.test(t) && t.length <= 12 && /^[\d.,:/%\s$+\-–·hHR]*$/.test(t)) return "numero";
  // logo de marca em PNG/JPEG (já traz o nome escrito): vira ADESIVO sozinho, sem repetir o nome; símbolo em SVG (glifo) fica ao lado do nome
  if (e.logo && !/^data:image\/svg/.test(e.logo)) return "adesivo";
  return e.logo ? "logo" : "palavra";
}
/** A partir de quantas letras a palavra do item ocupa a caixa inteira (numeral em cima). */
/** Largura média de uma letra em caixa alta ExtraBold (Montserrat 800), em em. */
export const LARGURA_CAIXA_ALTA_EM = 0.8;
export const ITEM_PALAVRA_LONGA = 10;
export function ajusteDoTexto(e: Pick<ElementoDeTela, "modelo" | "texto" | "itens" | "valor"> & Partial<Pick<ElementoDeTela, "logo" | "retrato">>): { fonte: number; linhas: number; cabe: boolean } {
  const t = (e.texto ?? "").trim();
  const n = t.length;
  switch (e.modelo) {
    case "busca": return { fonte: n > BUSCA_UMA_LINHA ? 44 : 48, linhas: n > BUSCA_UMA_LINHA ? 2 : 1, cabe: n <= BUSCA_MAX_CARACTERES };
    case "palavra_chave":
    case "riscado": { const f = Math.max(56, Math.min(130, Math.floor(560 / (Math.max(n, 1) * 0.78)))); return { fonte: f, linhas: 1, cabe: n * f * 0.78 <= 570 }; }
    case "entidade": {
      const tipo = tipoDaEntidade(e);
      const maior = Math.max(0, ...t.split(/\s+/).map((w) => w.length));
      // folga lateral de 6% da largura do cartão (648) de cada lado e a largura real da letra (caixa alta ExtraBold ~0,80 em; número ~0,62; manuscrita ~0,48 em)
      if (tipo === "numero") { const f = Math.min(230, Math.floor(570 / Math.max(1, n * 0.62))); return { fonte: f, linhas: 1, cabe: f >= 72 }; }
      if (tipo === "adesivo") return { fonte: 72, linhas: 1, cabe: true };
      if (tipo === "cta") {
        const f = Math.min(124, Math.floor(570 / Math.max(1, maior * 0.6)));
        const porLinha = Math.floor(570 / (f * 0.6));
        const linhas = Math.ceil(n / Math.max(porLinha, 1));
        return { fonte: f, linhas, cabe: f >= 72 && linhas <= 2 };
      }
      // com o logo/retrato EM CIMA do nome, a altura de 300 px é dividida: o corpo desce para o texto nunca passar da caixa (banca 11: “E GNT” saía cortado)
      const comImagem = !!e.logo && !e.retrato;
      const f0 = comImagem ? (n <= 10 ? 84 : 72) : n <= 9 ? 110 : 96;
      const util = comImagem ? 380 : 570;
      const f = Math.min(f0, Math.floor(util / Math.max(1, maior * LARGURA_CAIXA_ALTA_EM)));
      const porLinha = Math.floor(util / (f * 0.62));
      const linhas = Math.ceil(n / Math.max(porLinha, 1));
      return { fonte: f, linhas, cabe: f >= 72 && linhas <= 2 && (!comImagem || linhas * f * 1.05 <= 250) };
    }
    case "lista": {
      const maior = Math.max(0, ...(e.itens ?? []).map((x) => x.length));
      const f = maior <= 16 ? 62 : maior <= 22 ? 52 : 44;
      const porLinha = Math.floor(640 / (f * 0.52));
      const linhas = (e.itens ?? []).reduce((a, x) => a + Math.ceil(x.length / Math.max(porLinha, 1)), 0);
      return { fonte: f, linhas, cabe: linhas * f * 1.12 + (e.itens ?? []).length * 18 <= 370 };
    }
    // banca 12: o nome do item tem >= 72 px (numeral de 168 px ao lado); a coluna do texto tem ~620 px
    case "item": {
      // a palavra nunca se parte ("empreende/dorismo"): a maior palavra tem de caber na largura do texto; palavra longa passa o numeral para cima do texto (coluna) e usa a caixa toda
      const maior = Math.max(0, ...t.split(/\s+/).map((w) => w.length));
      const larguraUtil = maior > ITEM_PALAVRA_LONGA ? 648 - 24 : 648 - 24 - 170 - 26;
      // simula a quebra em linhas (palavra inteira): o item cabe em NO MÁXIMO 2 linhas; com 3 o sublinhado cruzava a última (auditoria da v3.3)
      const cpl = Math.max(1, Math.floor(larguraUtil / (72 * (((t.match(/[A-ZÀ-Ú]/g) ?? []).length / Math.max(1, (t.match(/[A-Za-zÀ-ú]/g) ?? []).length)) > 0.4 ? 0.66 : 0.54))));
      let linhasN = 1, atual = 0;
      for (const w of t.split(/\s+/).filter(Boolean)) { const c = atual ? atual + 1 + w.length : w.length; if (c > cpl && atual) { linhasN++; atual = w.length; } else atual = c; }
      return { fonte: n <= 8 ? 80 : 72, linhas: Math.min(linhasN, 3), cabe: n <= 24 && maior * 0.54 * 72 <= larguraUtil && linhasN <= 2 };
    }
    // Banca 12 (Reel DeK988mxoYq): 3 ícones com seta desenhada entre eles e a palavra embaixo de cada um (mínimo de 40 px)
    case "trilha": { const maior = Math.max(0, ...(e.itens ?? []).map((x) => x.length)); return { fonte: 72, linhas: 1, cabe: (e.itens ?? []).length === 3 && maior <= 11 }; }
    // banca 12, receita 2: o nome do item (72 px) embaixo do numeral gigante, numa linha só
    case "numeral": return { fonte: 72, linhas: 1, cabe: n >= 2 && n <= 15 };
    // banca 12, receitas 3 e 4: uma linha de 72 px por item (até 14 caracteres cada, 2 a 5 itens)
    case "chips":
    case "indice": { const maior = Math.max(0, ...(e.itens ?? []).map((x) => x.length)); const q = (e.itens ?? []).length; return { fonte: 72, linhas: q, cabe: q >= 2 && q <= 5 && maior <= 14 }; }
    case "notificacao": return { fonte: 44, linhas: Math.ceil(n / 30), cabe: n <= 54 };
    case "comentarios": return { fonte: 46, linhas: Math.ceil(n / 29), cabe: n <= 75 };
    case "check": return { fonte: 50, linhas: 1, cabe: n <= 24 };
    default: return { fonte: 0, linhas: 1, cabe: true };
  }
}

export interface ElementoDeTela {
  modelo: ModeloDeElemento;
  /** Texto da fala ou da dúvida (até 80 caracteres). `comentarios`, `busca`, `notificacao`, `check`. */
  texto?: string;
  /** Número alvo do `numero_sobe` (só dígitos, até 9) e a unidade que a fala diz ("mil reais"). */
  valor?: string;
  unidade?: string;
  icone?: Icone;
  /** Banca 12: `trilha`, os 3 ícones (um por item, na mesma ordem de `itens`). */
  icones?: Icone[];
  /** `lista` (1 a 3 tópicos) e `antes_depois` (exatamente 2 palavras ou frases curtas da fala). */
  itens?: string[];
  /** Banca 6: quando cada item da `lista` entra (ms depois do começo do elemento), o instante da palavra dele na fala; sem isto, entram a cada 0,45 s. */
  entradas_ms?: number[];
  /** Banca 7: `busca` digitada na velocidade da fala (ms que a pessoa leva para dizer o trecho). */
  digita_ms?: number;
  /** Banca 8: o logo da entidade (data URI png, jpeg ou svg, até 80 mil caracteres; nunca link). Sem ele, o NOME escrito em destaque. */
  logo?: string;
  /** Banca 11: o `logo` é o RETRATO de uma pessoa pública (foto ligada a ela no Wikidata/Commons, com licença registrada): aparece redondo ao lado do nome. */
  retrato?: boolean;
  /** Banca 14: a entidade é uma chamada final (CTA): sem ícone, em letra manuscrita (Caveat) com contorno. */
  cta?: boolean;
  /** Banca 11: o crédito OBRIGATÓRIO da foto (licença CC BY): "Foto: Arezzo Brasil / CC BY 3.0", visível sob o nome. Sem couber, o retrato não entra (nome em serifa + selo). */
  credito?: string;
  /** Banca 14: `seta_ligada`, a seta desenhada de um cartão até a pessoa (px dentro da caixa do elemento: w x h e os dois extremos). Nunca cobre o rosto: termina fora dele. */
  curva?: { w: number; h: number; x1: number; y1: number; x2: number; y2: number };
}

const sujo = (v: unknown, max: number): boolean => typeof v !== "string" || !v.trim() || v.length > max || /[\u0000-\u001f\u007f]/.test(v);
/** Valida um elemento vindo de fora (a tarefa do site para o servidor): modelo, ícone, texto curto sem controle e número só com dígitos. null se algo não bate. */
export function validarElemento(bruto: unknown): ElementoDeTela | null {
  const e = bruto as Record<string, unknown> | null;
  if (!e || typeof e !== "object" || !(MODELOS_ELEMENTO as readonly unknown[]).includes(e.modelo)) return null;
  const out: ElementoDeTela = { modelo: e.modelo as ModeloDeElemento };
  if (e.texto !== undefined) {
    if (sujo(e.texto, 80)) return null;
    out.texto = (e.texto as string).trim();
  }
  if (e.valor !== undefined) {
    if (typeof e.valor !== "string" || !/^\d{1,9}$/.test(e.valor)) return null;
    out.valor = e.valor;
  }
  if (e.unidade !== undefined) {
    if (sujo(e.unidade, 24)) return null;
    out.unidade = (e.unidade as string).trim();
  }
  if (e.icone !== undefined) {
    if (!(ICONES as readonly unknown[]).includes(e.icone)) return null;
    out.icone = e.icone as Icone;
  }
  if (e.icones !== undefined) {
    if (!Array.isArray(e.icones) || e.icones.length !== 3 || e.icones.some((x) => !(ICONES as readonly unknown[]).includes(x))) return null;
    out.icones = e.icones as Icone[];
  }
  if (e.itens !== undefined) {
    const maxItens = e.modelo === "chips" || e.modelo === "indice" ? 5 : 3;
    if (!Array.isArray(e.itens) || e.itens.length < 1 || e.itens.length > maxItens || e.itens.some((x) => sujo(x, 28))) return null;
    out.itens = (e.itens as string[]).map((x) => x.trim());
  }
  if (e.entradas_ms !== undefined) {
    if (!Array.isArray(e.entradas_ms) || e.entradas_ms.length > 5 || e.entradas_ms.some((x) => !Number.isInteger(x) || (x as number) < 0 || (x as number) > 6000)) return null;
    out.entradas_ms = e.entradas_ms as number[];
  }
  if (e.digita_ms !== undefined) {
    if (!Number.isInteger(e.digita_ms) || (e.digita_ms as number) < 300 || (e.digita_ms as number) > 8000) return null;
    out.digita_ms = e.digita_ms as number;
  }
  if (e.logo !== undefined) {
    if (typeof e.logo !== "string" || e.logo.length > 80_000 || !/^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(e.logo)) return null;
    out.logo = e.logo;
  }
  if (e.credito !== undefined) {
    if (sujo(e.credito, 60) || !out.logo) return null;
    out.credito = (e.credito as string).trim();
  }
  if (e.curva !== undefined) {
    const c = e.curva as Record<string, unknown>;
    const ok = c && ["w", "h", "x1", "y1", "x2", "y2"].every((k) => typeof c[k] === "number" && Number.isFinite(c[k] as number) && (c[k] as number) >= 0 && (c[k] as number) <= 1920);
    if (!ok || (c.w as number) < 20 || (c.h as number) < 20) return null;
    out.curva = { w: c.w as number, h: c.h as number, x1: c.x1 as number, y1: c.y1 as number, x2: c.x2 as number, y2: c.y2 as number };
  }
  if (out.modelo === "seta_ligada" && !out.curva) return null;
  if (e.cta === true && out.modelo === "entidade") out.cta = true;
  if (e.retrato !== undefined) {
    if (e.retrato !== true || !out.logo) return null;
    out.retrato = true;
  }
  if (out.modelo === "entidade" && (!out.texto || out.texto.length > 30)) return null;
  if (out.modelo === "item" && (!out.texto || out.texto.length > 48 || !out.valor || Number(out.valor) < 1 || Number(out.valor) > 99)) return null;
  // Os modelos novos precisam do que mostram.
  if (out.modelo === "lista" && !out.itens) return null;
  if (out.modelo === "numeral" && (!out.texto || out.texto.length > 28 || !out.valor || Number(out.valor) < 1 || Number(out.valor) > 99)) return null;
  if ((out.modelo === "chips" || out.modelo === "indice") && (!out.itens || out.itens.length < 2)) return null;
  if (out.modelo === "trilha" && (out.itens?.length !== 3 || out.icones?.length !== 3)) return null;
  if (out.modelo === "antes_depois" && out.itens?.length !== 2) return null;
  if (out.modelo === "palavra_chave" && (!out.texto || out.texto.length > 30)) return null;
  if (out.modelo === "riscado" && (!out.texto || out.texto.length > 24)) return null;
  if (out.modelo === "tela_cheia" && (!out.texto || out.texto.length > 60)) return null;
  if (out.modelo === "cartao" && (!out.texto || out.texto.length > 30)) return null;
  return out;
}

export const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const num = (n: number) => Number(n.toFixed(3));

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const luz = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Contraste WCAG entre duas cores #RRGGBB (1 a 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const TINTA = "#16130f";
/** O texto sobre a cor da marca: branco, ou o tom escuro quando o branco não chega a 4,5:1. */
export function textoSobre(cor: string): string {
  return contraste("#ffffff", cor) >= 4.5 ? "#ffffff" : TINTA;
}
const rgba = (hex: string, a: number) => `rgba(${rgb(hex).join(",")},${a})`;

/** O elemento cabe inteiro no quadro? */
export const cabeNoQuadro = (r: Retangulo, largura = 1080, altura = 1920): boolean => r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && r.x + r.w <= largura && r.y + r.h <= altura;

/** A família da fonte da marca entra só se for letra, número e espaço. */
/** Ponto de troca da fonte dos cartões: null = a fonte da marca (Montserrat embutida, peso 800); com o repositório de fontes da Prisma, trocar por uma família já carregada no @font-face. */
export const FONTE_DO_CARTAO: string | null = null;
export const PESO_DO_CARTAO = 800;
export const CONTORNO_CARTAO = "-webkit-text-stroke: 4px rgba(15,19,22,.9); paint-order: stroke fill;";
/** A família da palavra com contorno: Archivo Black nas marcas arredondadas/de energia alta (pets), Inter Tight 800 no padrão (repositório da Prisma, §6). */
export const FONTE_DA_PALAVRA = (p: Personalidade): string => (p.raio >= 28 ? '"Archivo Black", "Inter Tight", Arial, sans-serif' : '"Inter Tight", Arial, sans-serif');
/** Fontes extras dos cartões (assets/fonts, OFL; o render copia para a pasta da composição). */
export const FONTES_DOS_CARTOES = [
  { familia: "Inter Tight", arquivo: "InterTight-wght.ttf", peso: "100 900", estilo: "normal" },
  { familia: "Serifa Itálica", arquivo: "InstrumentSerif-Italic-400.ttf", peso: "400", estilo: "italic" },
  { familia: "Archivo Black", arquivo: "ArchivoBlack-400.ttf", peso: "400", estilo: "normal" },
  { familia: "Caveat", arquivo: "Caveat-700.ttf", peso: "700", estilo: "normal" },
] as const;
export const facesDosCartoes = (): string => FONTES_DOS_CARTOES.map((f) => `@font-face { font-family: "${f.familia}"; src: url("${f.arquivo}"); font-weight: ${f.peso}; font-style: ${f.estilo}; }`).join("\n  ");
export const fonteSegura = (f: string): string => (/^[\p{L}\p{N} ]{1,40}$/u.test(f) ? f : "Arial");

const SVG: Record<Icone, string> = {
  dinheiro: '<circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" stroke-width="8"/><path d="M50 26v48M38 38c0-8 24-8 24 0 0 8-24 8-24 18 0 8 24 8 24 0" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>',
  relogio: '<circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" stroke-width="8"/><path d="M50 28v24l16 10" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>',
  coracao: '<path d="M50 80C20 58 14 40 24 28c9-9 22-5 26 6 4-11 17-15 26-6 10 12 4 30-26 52z" fill="currentColor"/>',
  estrela: '<path d="M50 14l11 24 26 3-19 18 5 26-23-13-23 13 5-26-19-18 26-3z" fill="currentColor"/>',
  local: '<path d="M50 88C30 62 24 50 24 38a26 26 0 0152 0c0 12-6 24-26 50z" fill="currentColor"/><circle cx="50" cy="38" r="9" fill="#fff"/>',
  telefone: '<rect x="30" y="10" width="40" height="80" rx="10" fill="none" stroke="currentColor" stroke-width="8"/><circle cx="50" cy="78" r="4" fill="currentColor"/>',
  raio: '<path d="M56 8L22 56h24l-6 36 38-50H54z" fill="currentColor"/>',
  grafico_caindo: '<rect x="12" y="16" width="16" height="66" rx="3" fill="currentColor"/><rect x="34" y="34" width="16" height="48" rx="3" fill="currentColor"/><rect x="56" y="52" width="16" height="30" rx="3" fill="currentColor"/><rect x="78" y="68" width="14" height="14" rx="3" fill="currentColor"/>',
  urna: '<rect x="12" y="28" width="76" height="50" rx="7" fill="none" stroke="currentColor" stroke-width="7"/><rect x="22" y="38" width="30" height="20" rx="2" fill="currentColor"/><circle cx="64" cy="40" r="4" fill="currentColor"/><circle cx="76" cy="40" r="4" fill="currentColor"/><circle cx="64" cy="52" r="4" fill="currentColor"/><circle cx="76" cy="52" r="4" fill="currentColor"/><circle cx="64" cy="64" r="4" fill="currentColor"/><circle cx="76" cy="64" r="4" fill="currentColor"/><path d="M30 86h40" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>',
  calendario: '<rect x="12" y="22" width="76" height="64" rx="9" fill="none" stroke="currentColor" stroke-width="7"/><path d="M12 42h76M32 12v18M68 12v18" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><circle cx="34" cy="62" r="5" fill="currentColor"/><circle cx="50" cy="62" r="5" fill="currentColor"/><circle cx="66" cy="62" r="5" fill="currentColor"/>',
  escudo: '<path d="M50 10l34 12v26c0 22-16 36-34 44-18-8-34-22-34-44V22z" fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/><path d="M35 50l11 11 20-23" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>',
  balao: '<path d="M18 20h64a8 8 0 018 8v32a8 8 0 01-8 8H46L28 88V68H18a8 8 0 01-8-8V28a8 8 0 018-8z" fill="currentColor"/><circle cx="34" cy="44" r="5" fill="#fff"/><circle cx="50" cy="44" r="5" fill="#fff"/><circle cx="66" cy="44" r="5" fill="#fff"/>',
  seta_descendo: '<path d="M50 12v66M24 54l26 28 26-28" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>',
  alvo: '<circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="50" cy="50" r="22" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="50" cy="50" r="7" fill="currentColor"/>',
};

/** O ícone como imagem (data URI, cor fixa): usado como o símbolo ao lado do texto do CTA e do selo de data (modelo entidade). */
export function iconeComoImagem(icone: Icone, cor: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" color="${cor}">${SVG[icone]}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
const LUPA = '<svg viewBox="0 0 100 100" width="64" height="64"><circle cx="42" cy="42" r="26" fill="none" stroke="currentColor" stroke-width="10"/><path d="M62 62l26 26" stroke="currentColor" stroke-width="12" stroke-linecap="round"/></svg>';
const SINO = '<svg viewBox="0 0 100 100" width="72" height="72"><path d="M50 12c-16 0-26 12-26 28v18l-10 14h72L74 58V40C74 24 66 12 50 12z" fill="currentColor"/><circle cx="50" cy="84" r="8" fill="currentColor"/></svg>';

/**
 * Alerta do Bruno (11/10): "tem muita gente usando HyperFrames; cuidado para não ficar com cara de IA e genérico". Cada empresa recebe, além da cor e da fonte, uma FORMA (raio dos cantos), um
 * TRAÇO (espessura das linhas desenhadas) e um RITMO (velocidade e curva de entrada), derivados da marca e do vídeo, dentro de faixas de edição humana (CapCut e Reels nativo): sem brilho,
 * partícula, gradiente, vidro nem sombra desfocada; no máximo uma sombra chapada deslocada.
 */
export interface Personalidade {
  raio: number;
  traco: number;
  /** Multiplica as durações das animações (0,82 a 1,22). */
  ritmo: number;
  easing: string;
  sombra: string;
}
const SERIFADA = /playfair|fraunces|serif|newsreader|garamond|georgia|times|lora|merriweather/i;
const MONO = /mono|courier|code/i;
const ARREDONDADA = /bricolage|montserrat|poppins|nunito|quicksand|unbounded|syne|dm sans|rubik|inter\b/i;
const EASINGS = ["power3.out", "power2.out", "expo.out", "circ.out", "back.out(1.1)"] as const;
const SOMBRAS = ["none", "0 6px 0 rgba(0,0,0,.2)", "0 4px 0 rgba(0,0,0,.14)"] as const;
const hash = (t: string) => parseInt(createHash("sha256").update(t).digest("hex").slice(0, 8), 16);
export function personalidadeDaMarca(marca: { cor: string; fonte: string }, semente = ""): Personalidade {
  const m = hash(`${marca.cor.toLowerCase()}|${marca.fonte.toLowerCase()}`);
  const v = hash(`${marca.cor.toLowerCase()}|${marca.fonte.toLowerCase()}|${semente}`);
  const raios = SERIFADA.test(marca.fonte) || MONO.test(marca.fonte) ? [8, 12, 14] : ARREDONDADA.test(marca.fonte) ? [28, 36, 44] : [16, 22, 28];
  return {
    raio: raios[m % 3],
    traco: 5 + ((m >> 4) % 9),
    ritmo: Math.round((0.82 + ((v >> 3) % 41) / 100) * 100) / 100,
    easing: EASINGS[(v >> 9) % EASINGS.length],
    sombra: SOMBRAS[(m >> 8) % SOMBRAS.length],
  };
}

/** O CSS comum dos elementos: um pacote de variáveis por estilo (app claro, marca chapada ou vidro escuro) sobre a cor e a fonte da marca. */
export function cssDosElementos(marca: { cor: string; fonte: string }, p: Personalidade = personalidadeDaMarca(marca)): string {
  const f = fonteSegura(marca.fonte);
  const fg = textoSobre(marca.cor);
  const accApp = contraste(marca.cor, "#ffffff") >= 3 ? marca.cor : TINTA; // a cor sobre o branco precisa ler (cor clara demais cai no tom escuro)
  const accVidro = contraste(marca.cor, "#0e0e16") >= 3 ? marca.cor : "#ffffff";
  return `
  .el { position: absolute; box-sizing: border-box; font-family: "${f}", Arial, sans-serif; font-weight: 700; --raio: ${p.raio}px; --sombra: ${p.sombra}; --traco: ${p.traco}px; }
  .el.app { --bg: #ffffff; --fg: #15151c; --sub: #6b6b78; --acc: ${accApp}; --bolha: #f1f1f5; }
  .el.marca { --bg: ${marca.cor}; --fg: ${fg}; --sub: ${rgba(fg, 0.78)}; --acc: ${fg}; --bolha: ${rgba(fg, 0.16)}; }
  .el.vidro { --bg: #15151c; --fg: #ffffff; --sub: rgba(255,255,255,.7); --acc: ${accVidro}; --bolha: rgba(255,255,255,.14); --ctn: ${contraste(accVidro, "#0F1316") >= 4.5 ? "rgba(15,19,22,.92)" : "rgba(255,255,255,.95)"}; }
  .el .painel { width: 100%; height: 100%; background: var(--bg); color: var(--fg); border-radius: ${p.raio}px; box-shadow: var(--sombra); box-sizing: border-box; }
  .el .t { font-size: 46px; line-height: 1.18; }
  .el .cab { display: flex; align-items: center; justify-content: space-between; padding: 30px 40px 12px; font-size: 40px; color: var(--fg); }
  .el .cab small { font-size: 44px; font-weight: 600; color: var(--sub); }
  .el .linha { height: 2px; background: var(--bolha); margin: 0 40px; }
  .el .bolha { margin: 22px 40px 0; padding: 22px 30px; background: var(--bolha); border-radius: calc(var(--raio) * 0.7); font-size: 46px; line-height: 1.2; font-weight: 600; }
  .el .bolha.b2 { margin-left: 120px; background: var(--acc); color: var(--bg); }
  .el.busca .painel { display: flex; align-items: center; gap: 24px; padding: 0 40px; border-radius: calc(var(--raio) * 1.8); font-size: 48px; }
  .el.busca .painel .q { flex: 1; font-weight: 600; white-space: normal; overflow-wrap: anywhere; line-height: 1.15; }
  .el.busca .painel .q .r { visibility: hidden; }
  .el.busca .cursor { display: inline-block; width: 4px; height: 56px; background: var(--acc); margin-left: 6px; vertical-align: middle; }
  .el.interrogacao .painel { display: flex; align-items: center; justify-content: center; border-radius: ${p.raio >= 28 ? "50%" : "calc(var(--raio) * 1.4)"}; font-size: 220px; line-height: 1; color: var(--acc); }
  .el.numero_sobe .painel { padding: 28px 44px; display: flex; flex-direction: column; justify-content: center; }
  .el.numero_sobe .n { font-size: 210px; line-height: 1; letter-spacing: -6px; color: var(--acc); }
  .el.numero_sobe .u { font-size: 64px; line-height: 1.1; color: var(--fg); margin-top: 6px; }
  .el.grafico .painel { display: flex; align-items: flex-end; gap: 28px; padding: 44px 56px; }
  .el.grafico .barra { flex: 1; background: var(--acc); border-radius: calc(var(--raio) * 0.5) calc(var(--raio) * 0.5) 4px 4px; }
  .el.check .painel { display: flex; align-items: center; gap: 28px; padding: 0 36px; border-radius: calc(var(--raio) * 2.2); font-size: 50px; }
  .el.check .bola { width: 120px; height: 120px; border-radius: ${p.raio >= 28 ? "50%" : "calc(var(--raio) * 1.2)"}; background: var(--acc); display: flex; align-items: center; justify-content: center; flex: none; }
  .el.notificacao .painel { display: flex; align-items: center; gap: 28px; padding: 0 36px; }
  .el.notificacao .ic { color: var(--acc); flex: none; display: flex; }
  .el.notificacao .tx b { display: block; font-size: 44px; color: var(--sub); font-weight: 600; }
  .el.notificacao .tx span { font-size: 44px; line-height: 1.15; }
  .el.lista .painel { padding: 30px 44px; display: flex; flex-direction: column; justify-content: center; gap: 18px; }
  .el.lista .item { display: flex; align-items: center; gap: 24px; font-size: var(--lf, 62px); line-height: 1.1; }
  .el.lista .item span:last-child { white-space: normal; overflow-wrap: anywhere; }
  .el.lista .num { flex: none; width: 76px; height: 76px; border-radius: ${p.raio >= 28 ? "50%" : "calc(var(--raio) * 0.8)"}; background: var(--acc); color: var(--bg); display: flex; align-items: center; justify-content: center; font-size: 44px; }
  .el.palavra_chave .painel { display: flex; align-items: center; justify-content: center; padding: 0 40px; font-size: 130px; line-height: 1; letter-spacing: -2px; text-transform: uppercase; color: var(--acc); white-space: nowrap; overflow: hidden; }
  .el.palavra_chave .painel { position: relative; }
  .el.palavra_chave .sub { position: absolute; left: 10%; right: 10%; bottom: 16%; height: ${Math.max(8, p.traco)}px; background: var(--acc); border-radius: 4px; opacity: .85; }
  .el.antes_depois .lado.a { position: relative; }
  .el.antes_depois .lado.a i { position: absolute; left: 8%; right: 8%; top: 56%; height: ${p.traco}px; background: #e5484d; border-radius: 3px; }
  .el.antes_depois .painel { display: flex; align-items: stretch; gap: 0; overflow: hidden; }
  .el.antes_depois .lado { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 8px; padding: 0 20px; font-size: 54px; text-align: center; }
  .el.antes_depois .lado b { font-size: 44px; font-weight: 600; color: var(--sub); text-transform: uppercase; letter-spacing: 4px; }
  .el.antes_depois .lado.d { background: var(--acc); color: var(--bg); }
  .el.antes_depois .lado.d b { color: var(--bg); opacity: .8; }
  .el.riscado .painel { display: flex; align-items: center; justify-content: center; padding: 0 40px; font-size: 130px; line-height: 1; letter-spacing: -2px; text-transform: uppercase; color: var(--fg); white-space: nowrap; position: relative; }
  .el.entidade .painel { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 0 36px; text-align: center; }
  /* sem logo, o nome vira wordmark: a fonte e a cor da marca (decisão do Bruno na banca 13), nunca um ícone genérico */
  .el.entidade .nome { line-height: 1.02; letter-spacing: -1px; color: var(--acc); font-family: "${f}", Arial, sans-serif; font-weight: 800; }
  .el.entidade .logo { max-height: 150px; max-width: 560px; object-fit: contain; background: #fff; padding: 12px 20px; border-radius: 16px; box-shadow: 0 4px 18px rgba(0,0,0,.45); }
  .el.entidade .painel.com-icone .sub { display: none; }
  .el.entidade .painel.com-icone { flex-direction: row; gap: 26px; }
  .el.entidade .painel.com-icone .logo { height: 120px; width: 120px; max-height: none; max-width: none; flex: none; background: transparent; padding: 0; box-shadow: none; }
  /* v3: logo escuro (simple-icons pintado #15151c) some no cartão escuro e deixava um vão (LinkedIn): vai numa placa branca */
  .el.entidade .painel.com-icone .logo.placa { background: #fff; padding: 14px; border-radius: 18px; box-sizing: border-box; object-fit: contain; }
  .el.entidade .painel.com-icone .nome { text-align: left; }
  .el.entidade .painel.com-retrato { flex-direction: row; gap: 28px; }
  .el.entidade .logo.retrato { max-height: none; max-width: none; width: 190px; height: 190px; border-radius: 50%; object-fit: cover; flex: none; border: 6px solid var(--acc); }
  .el.entidade .cred { font-size: 30px; font-weight: 500; color: var(--sub); letter-spacing: 0; opacity: .92; }
  .el.entidade .kick { font-size: 44px; font-weight: 600; letter-spacing: 6px; color: var(--sub); text-transform: uppercase; }
  .el.entidade .sub { display: block; width: 70%; height: ${Math.max(8, p.traco)}px; background: var(--acc); border-radius: 4px; }
  .el.item .painel { background: transparent; box-shadow: none; display: flex; align-items: center; gap: 26px; padding: 0 12px; text-shadow: 0 3px 16px rgba(0,0,0,.6), 0 1px 3px rgba(0,0,0,.7); }
  .el.item .num { flex: none; font-family: "Serifa Itálica", "Instrument Serif", Georgia, serif; font-style: italic; font-weight: 400; font-size: 150px; line-height: 1; color: var(--acc); min-width: 170px; }
  .el.item .txt { font-size: var(--tf, 62px); line-height: 1.08; color: var(--fg); overflow-wrap: normal; word-break: normal; hyphens: none; }
  .el.item .painel.longo { flex-direction: column; align-items: flex-start; justify-content: center; gap: 0; }
  .el.item .painel.longo .num { font-size: 100px; min-width: 0; line-height: .95; }
  .el.item .fio { position: absolute; left: 12px; right: 12px; bottom: 4px; height: ${Math.max(5, p.traco - 2)}px; background: var(--acc); border-radius: 3px; opacity: .9; box-shadow: 0 2px 8px rgba(0,0,0,.45); }
  .el.riscado .traco { position: absolute; left: 6%; right: 6%; top: 50%; height: 0; }
  /* Banca 14 (Bruno, 13/10): cartão SEM caixa. O texto vai direto sobre o vídeo, com contorno + sombra suaves; o contraste vem deles, não de um fundo. */
  .el.vidro .painel, .el.vidro.sobre.seta, .el.vidro.sobre.icone { background: transparent; box-shadow: none; }
  .el.vidro { ${CONTORNO_CARTAO} text-shadow: 0 3px 14px rgba(0,0,0,.6), 0 1px 3px rgba(0,0,0,.75); }
  .el.vidro.chips .chip { background: transparent; }
  .el.vidro svg { filter: drop-shadow(0 3px 10px rgba(0,0,0,.7)); }
  .el.vidro .logo { -webkit-text-stroke: 0; }
  .el.vidro .nome, .el.vidro .txt, .el.vidro .n { font-weight: ${PESO_DO_CARTAO}; ${FONTE_DO_CARTAO ? `font-family: ${FONTE_DO_CARTAO}, "${f}", Arial, sans-serif;` : ""} }
  /* Banca 14 (repositório da Prisma): palavra com contorno (E1), número gigante (E5), CTA manuscrita (E10), logo como adesivo (E9); nada de caixa */
  .el.entidade .nome { font-family: ${FONTE_DA_PALAVRA(p)}; font-weight: 800; text-transform: none; ${CONTORNO_CARTAO.replace("rgba(15,19,22,.9)", "var(--ctn)")} }
  .el.entidade .painel.numero .nome { font-family: "Inter Tight", "${f}", Arial, sans-serif; font-weight: 800; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; line-height: 1; }
  .el.entidade .painel.numero .sub, .el.entidade .painel.cta .sub { display: none; }
  .el.entidade .painel.cta .nome { font-family: "Caveat", "${f}", cursive; font-weight: 700; line-height: 1; letter-spacing: 0; transform: rotate(-3deg); }
  .el.entidade .painel.adesivo .nome, .el.entidade .painel.adesivo .sub { display: none; }
  .el.entidade .painel.adesivo .logo { height: 250px; width: 250px; max-height: none; max-width: none; object-fit: contain; }
  .el.entidade .painel.adesivo .logo, .el.entidade .painel.logo .logo, .el.entidade .painel.com-icone .logo.placa { background: #fff; padding: 14px; border: 8px solid #fff; border-radius: 22px; box-shadow: 0 6px 20px rgba(0,0,0,.45); box-sizing: border-box; }
  .el.tela_cheia, .el.fundo { border-radius: 0; }
  .el.fundo { background: var(--bg); }
  .el.tela_cheia .painel { border-radius: 0; display: flex; align-items: center; justify-content: center; padding: 0 90px; font-size: 104px; line-height: 1.08; letter-spacing: -2px; text-align: left; box-shadow: none; }
  .el.tela_cheia .cursor { display: inline-block; width: 8px; height: 100px; background: var(--acc); margin-left: 8px; vertical-align: middle; }
  .el.cartao .painel { display: flex; align-items: center; gap: 36px; padding: 0 44px; }
  .el.cartao .av { flex: none; width: 150px; height: 150px; border-radius: 50%; background: var(--acc); color: var(--bg); display: flex; align-items: center; justify-content: center; font-size: 72px; }
  .el.cartao .nome { font-size: 52px; line-height: 1.1; }
  .el.cartao .met { font-size: 44px; font-weight: 600; color: var(--sub); margin-top: 6px; }
  .el.cartao .seg { margin-left: auto; flex: none; padding: 16px 30px; border-radius: calc(var(--raio) * 0.8); background: var(--acc); color: var(--bg); font-size: 44px; }
  .el.trilha .painel { display: flex; align-items: center; justify-content: center; gap: 14px; padding: 0 28px; }
  .el.trilha .col { display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--acc); }
  .el.trilha .col span { color: var(--fg); line-height: 1.05; text-align: center; font-weight: 700; }
  .el.trilha .seta3 { flex: none; color: var(--acc); }
  .el.trilha .painel { flex-direction: column; gap: 0; padding: 18px 28px; }
  .el.trilha .col { flex-direction: row; gap: 22px; justify-content: flex-start; width: 100%; }
  .el.trilha .col span { text-align: left; }
  .el.trilha .seta3 { transform: rotate(90deg); margin: 4px 0 4px 22px; align-self: flex-start; }
  .el.numeral .painel { background: transparent; box-shadow: none; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; padding: 0 12px; text-shadow: 0 3px 18px rgba(0,0,0,.65), 0 1px 3px rgba(0,0,0,.75); }
  .el.numeral .gnum { font-family: "Serifa Itálica", "Instrument Serif", Georgia, serif; font-style: italic; font-weight: 400; font-size: 240px; line-height: 0.95; color: var(--acc); }
  .el.numeral .glab { font-size: 72px; line-height: 1.05; color: var(--fg); white-space: nowrap; }
  .el.chips .painel { background: transparent; box-shadow: none; display: flex; flex-direction: column; justify-content: center; gap: 8px; padding: 0 6px; }
  .el.chips .chip { align-self: flex-start; padding: 6px 28px; border-radius: 999px; background: var(--bg); color: var(--fg); font-size: 72px; line-height: 1.15; white-space: nowrap; box-shadow: var(--sombra); border: 3px solid var(--acc); }
  .el.indice .painel { display: flex; flex-direction: column; justify-content: center; gap: 8px; padding: 0 30px; }
  .el.indice .lin { display: flex; align-items: center; gap: 22px; font-size: 72px; line-height: 1.2; white-space: nowrap; }
  .el.indice .bol { flex: none; width: 40px; height: 40px; border-radius: 50%; }
  .el.seta, .el.icone, .el.seta_ligada { color: var(--acc); }
  .el.sobre.seta, .el.sobre.icone { background: var(--bg); border-radius: var(--raio); padding: 14px; box-shadow: var(--sombra); }
  .el.icone .painel { display: flex; align-items: center; justify-content: center; border-radius: calc(var(--raio) * 1.4); color: var(--acc); }
  `;
}

/** As cores das bolinhas do índice (uma por papel, como nos virais): contraste alto sobre o fundo escuro do vidro. */
const BOLINHAS = ["#FFD43B", "#FFFFFF", "#69DB7C", "#FF6B6B", "#74C0FC"];

function interior(e: ElementoDeTela, id: number, p: Personalidade): string {
  const t = esc(limpaPontuacaoSolta(e.texto ?? ""));
  switch (e.modelo) {
    case "comentarios":
      return `<div class="painel"><div class="cab"><span>Comentários</span><small>&#10005;</small></div><div class="linha"></div><div class="bolha" id="c${id}a">${t}</div></div>`;
    case "interrogacao":
      return `<div class="painel" id="q${id}">?</div>`;
    case "busca":
      return `<div class="painel"><span style="color:var(--acc);display:flex">${LUPA}</span><span class="q" style="font-size:${ajusteDoTexto(e).fonte}px"><span id="s${id}">${t}</span><span class="r" id="sr${id}"></span><span class="cursor"></span></span></div>`;
    case "numero_sobe":
      return `<div class="painel"><div class="n" id="n${id}" data-alvo="${esc(e.valor ?? "")}">${esc(e.valor ?? "")}</div>${e.unidade ? `<div class="u">${esc(e.unidade)}</div>` : ""}</div>`;
    case "grafico":
      return `<div class="painel">${[0.34, 0.5, 0.42, 0.7, 0.94].map((a, k) => `<div class="barra" id="g${id}_${k}" style="height:${Math.round(a * 100)}%"></div>`).join("")}</div>`;
    case "check":
      return `<div class="painel"><div class="bola"><svg viewBox="0 0 100 100" width="80" height="80"><path d="M24 52l18 18 34-38" fill="none" style="stroke:var(--bg)" stroke-width="${p.traco + 3}" stroke-linecap="round" stroke-linejoin="round" id="k${id}"/></svg></div><span class="t">${t}</span></div>`;
    case "seta_ligada": {
      const c = e.curva!;
      // a linha parte do cartão (x1,y1) e termina em (x2,y2), fora do rosto; a ponta é desenhada na direção do trecho final
      const dx = c.x2 - c.x1, dy = c.y2 - c.y1, L = Math.max(1, Math.hypot(dx, dy)), ux = dx / L, uy = dy / L;
      const ponta = 34, ax = c.x2 - ux * ponta, ay = c.y2 - uy * ponta;
      const l1 = `${(ax - uy * 18).toFixed(1)} ${(ay + ux * 18).toFixed(1)}`, l2 = `${(ax + uy * 18).toFixed(1)} ${(ay - ux * 18).toFixed(1)}`;
      return `<svg viewBox="0 0 ${c.w} ${c.h}" width="${c.w}" height="${c.h}" style="overflow:visible"><path id="a${id}" d="M${c.x1} ${c.y1}L${c.x2} ${c.y2}" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/><path id="ap${id}" d="M${l1}L${c.x2} ${c.y2}L${l2}" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    case "seta":
      return `<svg viewBox="0 0 100 100" width="100%" height="100%"><path id="a${id}" d="M16 22C40 14 76 26 70 66" fill="none" stroke="currentColor" stroke-width="${p.traco}" stroke-linecap="round"/><path d="M52 60l18 14 12-20" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case "notificacao":
      return `<div class="painel"><span class="ic" id="b${id}">${SINO}</span><span class="tx"><b>Nova notificação</b><span>${t}</span></span></div>`;
    case "icone":
      return `<div class="painel"><svg viewBox="0 0 100 100" width="120" height="120">${SVG[e.icone ?? "estrela"]}</svg></div>`;
    case "trilha": {
      const f = ajusteDoTexto(e).fonte;
      const col = (e.itens ?? []).map((x, k) => `<div class="col" id="tr${id}_${k}"><svg viewBox="0 0 100 100" width="120" height="120">${SVG[(e.icones ?? [])[k] ?? "estrela"]}</svg><span style="font-size:${f}px">${esc(x)}</span></div>`);
      const seta = (k: number) => `<svg class="seta3" viewBox="0 0 100 40" width="90" height="36"><path id="ta${id}_${k}" d="M4 20H82M66 6l16 14-16 14" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      return `<div class="painel">${col[0] ?? ""}${seta(0)}${col[1] ?? ""}${seta(1)}${col[2] ?? ""}</div>`;
    }
    case "numeral":
      return `<div class="painel"><span class="gnum" id="gn${id}">${String(Math.min(99, Math.max(1, Number(e.valor) || 1))).padStart(2, "0")}</span><span class="glab" id="gl${id}">${t}</span></div>`;
    case "chips":
      return `<div class="painel">${(e.itens ?? []).map((x, k) => `<span class="chip" id="ch${id}_${k}">${esc(x)}</span>`).join("")}</div>`;
    case "indice":
      return `<div class="painel">${(e.itens ?? []).map((x, k) => `<div class="lin" id="ix${id}_${k}"><i class="bol" style="background:${BOLINHAS[k % BOLINHAS.length]}"></i><span id="ixt${id}_${k}">${esc(x)}</span></div>`).join("")}</div>`;
    case "lista":
      return `<div class="painel" style="--lf:${ajusteDoTexto(e).fonte}px">${(e.itens ?? []).map((x, k) => `<div class="item" id="l${id}_${k}"><span class="num">${k + 1}</span><span>${esc(x)}</span></div>`).join("")}</div>`;
    case "palavra_chave":
      return `<div class="painel" style="font-size:${ajusteDoTexto(e).fonte}px"><span id="p${id}">${t}</span><i class="sub" id="pl${id}"></i></div>`;
    case "riscado":
      return `<div class="painel"><span id="r${id}t" style="font-size:${ajusteDoTexto(e).fonte}px">${t}</span><svg class="traco" viewBox="0 0 100 10" preserveAspectRatio="none" width="88%" height="40" style="left:6%;top:calc(50% - 20px)"><path id="r${id}" d="M0 8L100 2" fill="none" stroke="var(--acc)" stroke-width="${p.traco + 3}" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></div>`;
    case "tela_cheia":
      return `<div class="painel"><span id="tc${id}">${t}</span><span class="cursor"></span></div>`;
    case "cartao": {
      const nome = (e.texto ?? "").trim();
      return `<div class="painel"><div class="av">${esc(nome.slice(0, 1).toUpperCase())}</div><div><div class="nome">${esc(nome)}</div>${e.valor ? `<div class="met"><span id="cm${id}" data-alvo="${esc(e.valor)}">${esc(e.valor)}</span>${e.unidade ? ` ${esc(e.unidade)}` : ""}</div>` : ""}</div><div class="seg" id="cs${id}">Seguir</div></div>`;
    }
    case "item": {
      const n = Math.min(99, Math.max(1, Number(e.valor) || 1));
      const longo = Math.max(0, ...t.split(/\s+/).map((w) => w.length)) > ITEM_PALAVRA_LONGA;
      return `<div class="painel${longo ? " longo" : ""}" style="--tf:${ajusteDoTexto(e).fonte}px;position:relative"><span class="num" id="in${id}" data-alvo="${n}">${String(n).padStart(2, "0")}</span><span class="txt" id="it${id}">${t}</span><i class="fio" id="if${id}"></i></div>`;
    }
    case "entidade": {
      const a = ajusteDoTexto(e);
      const tipo = tipoDaEntidade(e);
      const escuro = !!e.logo && !e.retrato && /^data:image\/svg\+xml;base64,/.test(e.logo) && atob(e.logo.split(",")[1] ?? "").includes("#15151c");
      // número gigante e CTA manuscrita não levam ícone nem logo (o texto já diz tudo)
      const logo = e.logo && tipo !== "numero" && tipo !== "cta" ? `<img class="logo${e.retrato ? " retrato" : ""}${escuro ? " placa" : ""}" id="lg${id}" alt="" src="${esc(e.logo)}">` : "";
      const texto = t;
      return `<div class="painel${e.retrato ? " com-retrato" : logo ? " com-icone" : ""} ${tipo}">${logo}<span class="nome" id="nm${id}" style="font-size:${a.fonte}px">${texto}</span><i class="sub" id="nu${id}"></i></div>`;
    }
    case "antes_depois":
      return `<div class="painel"><div class="lado a" id="ad${id}_0"><b>Antes</b><span>${esc(e.itens?.[0] ?? "")}</span><i id="ax${id}"></i></div><div class="lado d" id="ad${id}_1"><b>Depois</b><span>${esc(e.itens?.[1] ?? "")}</span></div></div>`;
  }
}

/**
 * O bloco do elemento (HTML) e as animações dele (linhas de GSAP) no instante `t0` (s) por `dur` (s). `estatico`: sem animação (a prévia em PNG mostra o estado final).
 */
export function elementoDeTela(id: number, e: ElementoDeTela, r: Retangulo, estilo: EstiloDeElemento, t0: number, dur: number, p: Personalidade = personalidadeDaMarca({ cor: "#000000", fonte: "Arial" }), sobre = false, fundo = false): { html: string; tweens: string[] } {
  if (!cabeNoQuadro(r)) throw new Error("elementoDeTela: fora do quadro.");
  if (elementoVazio(e)) throw new Error(`elementoDeTela: cartão ${e.modelo} sem texto nem imagem (bloqueado).`);
  // Reduzido (cabe numa faixa baixa): o elemento é desenhado no tamanho natural e encolhido por inteiro, sem estourar o texto.
  const nat = tamanhoDoElemento(e);
  const k = Math.min(1, r.w / nat.w);
  const dentro = k < 0.995 ? `<div style="width:${nat.w}px;height:${nat.h}px;transform:scale(${num(k)});transform-origin:0 0">${interior(e, id, p)}</div>` : interior(e, id, p);
  // Fundo cheio (modo A, Reel do guia): o elemento sem espaço livre ao lado do rosto vira um corte seco para o quadro inteiro na cor da marca, com o elemento no centro, maior.
  if (fundo) {
    const kk = Math.min(1.25, 920 / nat.w);
    const w = Math.round(nat.w * kk);
    const h = Math.round(nat.h * kk);
    const miolo = `<div class="el marca ${e.modelo}" style="left:${Math.round((1080 - w) / 2)}px;top:${Math.round((1920 - h) / 2)}px;width:${nat.w}px;height:${nat.h}px;transform:scale(${num(kk)});transform-origin:0 0">${interior(e, id, p)}</div>`;
    const html = `  <div id="e${id}" class="el marca fundo clip" data-start="${num(t0)}" data-duration="${num(dur)}" style="left:0px;top:0px;width:1080px;height:1920px">${miolo}</div>`;
    const tw = [`  tl.fromTo("#e${id}", { opacity: 0 }, { opacity: 1, duration: 0.06, ease: "none" }, ${num(t0)});`, `  tl.to("#e${id}", { opacity: 0, duration: 0.06, ease: "none" }, ${num(Math.max(t0, t0 + dur - 0.06))});`];
    return { html, tweens: [...tw, ...animacoes(id, e, t0, dur, p)] };
  }
  const html = `  <div id="e${id}" class="el ${estilo} ${e.modelo}${sobre ? " sobre" : ""} clip" data-start="${num(t0)}" data-duration="${num(dur)}" style="left:${Math.round(r.x)}px;top:${Math.round(r.y)}px;width:${Math.round(r.w)}px;height:${Math.round(r.h)}px">${dentro}</div>`;
  const saida = Math.max(t0, t0 + dur - 0.2);
  const tw: string[] = e.modelo === "tela_cheia"
    ? [`  tl.fromTo("#e${id}", { opacity: 0 }, { opacity: 1, duration: 0.06, ease: "none" }, ${num(t0)});`, `  tl.to("#e${id}", { opacity: 0, duration: 0.06, ease: "none" }, ${num(Math.max(t0, t0 + dur - 0.06))});`]
    : movimentoDoElemento(id, e.modelo, t0, dur, saida, p);
  tw.push(...animacoes(id, e, t0, dur, p));
  return { html, tweens: tw };
}

/**
 * Banca 7 (Bruno: "não usou de verdade os motions e o HyperFrames de forma animada"): cada elemento tem ENTRADA (uma de cinco, escolhida pelo número dele e pelo ritmo da marca, aparece
 * no instante da palavra e já está inteiro em ~0,25 s), MOVIMENTO enquanto fica (deriva lenta e leve respiração de escala, nunca parado) e SAÍDA (sai para o lado oposto ao da entrada).
 */
const ENTRADAS = [
  { de: "{ scale: 0.88, opacity: 0 }", sai: "{ opacity: 0, scale: 1.06 }" }, // pop seco
  { de: "{ y: 22, scale: 0.92, opacity: 0 }", sai: "{ y: -14, opacity: 0 }" }, // pop com subida curta
  { de: "{ scale: 1.12, opacity: 0 }", sai: "{ opacity: 0, scale: 0.94 }" }, // aperta no lugar
  { de: "{ x: -26, scale: 0.94, opacity: 0 }", sai: "{ x: 18, opacity: 0 }" }, // entra pela esquerda, curto
  { de: "{ x: 26, scale: 0.94, opacity: 0 }", sai: "{ x: -18, opacity: 0 }" }, // entra pela direita, curto
] as const;
/** Banca 14 (Bruno amou os elementos que fluem para cima, 3 de 3 "copiar"): a ENTRADA PADRÃO é subir de baixo (curta, com sobra de escala) e a saída segue para cima; as cinco entradas antigas ficam para quem pedir. */
export const ENTRADA_PADRAO = { de: "{ y: 150, scale: 0.94, opacity: 0 }", sai: "{ y: -70, opacity: 0 }", entradaS: 0.3 } as const;
function movimentoDoElemento(id: number, modelo: ModeloDeElemento, t0: number, dur: number, saida: number, p: Personalidade, antigas = false): string[] {
  const v = antigas ? ENTRADAS[(id + (modelo.length % 3) + Math.round(p.ritmo * 10)) % ENTRADAS.length] : ENTRADA_PADRAO;
  const ent = num(antigas ? 0.12 * p.ritmo : ENTRADA_PADRAO.entradaS); // banca 7 (Prisma, regra 39): entrada seca, em até ~0,1 s; o movimento vem depois, enquanto o elemento fica
  const deriva = (id % 2 === 0 ? 1 : -1) * 12;
  const dentro = Math.max(0.2, saida - (t0 + ent));
  return [
    `  tl.fromTo("#e${id}", ${v.de}, { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, duration: ${ent}, ease: "${p.easing}" }, ${num(t0)});`,
    // movimento enquanto fica: deriva lenta e respiração
    `  tl.to("#e${id}", { x: ${antigas ? deriva * 2 : 0}, y: ${antigas ? -deriva : -22}, scale: 1.05, duration: ${num(dentro)}, ease: "sine.inOut" }, ${num(t0 + ent)});`,
    `  tl.to("#e${id}", { ...${v.sai}, duration: ${num(0.14 * p.ritmo)}, ease: "power2.in" }, ${num(saida)});`,
  ];
}

/** As animações próprias de cada modelo (linhas de GSAP) a partir do instante `t0` (s). */
function animacoes(id: number, e: ElementoDeTela, t0: number, dur: number, p: Personalidade): string[] {
  const tw: string[] = [];
  if (e.modelo === "interrogacao") tw.push(`  tl.fromTo("#q${id}", { rotation: -14 }, { rotation: 8, duration: ${num(Math.max(0.4, dur - 0.3))}, ease: "sine.inOut", yoyo: true, repeat: 1 }, ${num(t0 + 0.2)});`);
  if (e.modelo === "numero_sobe" && /^\d{1,9}$/.test(e.valor ?? "")) {
    const alvo = Number(e.valor);
    tw.push(`  { const o = { v: 0 }; tl.to(o, { v: ${alvo}, duration: 0.3, ease: "power2.out", onUpdate: () => { document.getElementById("n${id}").textContent = Math.round(o.v).toLocaleString("pt-BR"); } }, ${num(t0 + 0.15)}); }`);
  }
  if (e.modelo === "icone") tw.push(`  tl.fromTo("#e${id} svg", { rotation: -12, scale: 0.7 }, { rotation: 0, scale: 1.12, duration: 0.45, ease: "elastic.out(1,0.5)", yoyo: true, repeat: 1 }, ${num(t0 + 0.05)});`);
  if (e.modelo === "grafico") for (let k = 0; k < 5; k++) tw.push(`  tl.from("#g${id}_${k}", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.5, ease: "power3.out" }, ${num(t0 + 0.12 + k * 0.1)});`);
  if (e.modelo === "check") tw.push(`  tl.from("#k${id}", { strokeDasharray: 120, strokeDashoffset: 120, duration: 0.4, ease: "power2.out" }, ${num(t0 + 0.1)});`);
  if (e.modelo === "seta_ligada") {
    tw.push(`  tl.from("#a${id}", { strokeDasharray: 1200, strokeDashoffset: 1200, duration: 0.4, ease: "power2.out" }, ${num(t0 + 0.05)});`);
    tw.push(`  tl.from("#ap${id}", { opacity: 0, duration: 0.12, ease: "none" }, ${num(t0 + 0.38)});`);
  }
  if (e.modelo === "seta") tw.push(`  tl.from("#a${id}", { strokeDasharray: 140, strokeDashoffset: 140, duration: 0.6, ease: "power2.out" }, ${num(t0 + 0.1)});`);
  if (e.modelo === "notificacao") tw.push(`  tl.fromTo("#b${id}", { rotation: -18 }, { rotation: 18, duration: 0.12, yoyo: true, repeat: 5, ease: "none" }, ${num(t0 + 0.3)});`);
  if (e.modelo === "busca") {
    // digita o texto INTEIRO letra a letra (o resto fica invisível, sem mexer na quebra de linha): nunca termina cortado
    const total = (e.texto ?? "").length;
    const durD = e.digita_ms ? Math.min(e.digita_ms / 1000, dur * 0.8) : Math.min(1.2, dur * 0.55);
    tw.push(`  { const o = { n: 0 }; const T = ${JSON.stringify(e.texto ?? "")}; tl.to(o, { n: ${total}, duration: ${num(Math.max(0.3, durD))}, ease: "none", onUpdate: () => { const k = Math.round(o.n); document.getElementById("s${id}").textContent = T.slice(0, k); document.getElementById("sr${id}").textContent = T.slice(k); } }, ${num(t0 + 0.08)}); }`);
  }
  if (e.modelo === "item") {
    // v3: o numeral já nasce com o número final (o count-up deixava "02" sozinho ~0,3 s no lugar do "03") e o texto entra JUNTO, sem atraso; o fio se desenha embaixo
    tw.push(`  tl.from("#it${id}", { x: -40, duration: 0.2, ease: "power3.out" }, ${num(t0)});`);
    tw.push(`  tl.from("#if${id}", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.45, ease: "power3.out" }, ${num(t0 + 0.3)});`);
  }
  if (e.modelo === "entidade") {
    tw.push(`  tl.fromTo("#nm${id}", { scale: 1.12 }, { scale: 1, duration: 0.22, ease: "back.out(1.6)" }, ${num(t0)});`);
    tw.push(`  tl.from("#nu${id}", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.35, ease: "power3.out" }, ${num(t0 + 0.2)});`);
    if (e.logo) tw.push(`  tl.fromTo("#lg${id}", { scale: 0.4, opacity: 0, rotation: -8 }, { scale: 1, opacity: 1, rotation: 0, duration: 0.3, ease: "back.out(1.8)" }, ${num(t0)});`);
  }
  if (e.modelo === "trilha") (e.itens ?? []).forEach((_, k) => {
    const t1 = t0 + (e.entradas_ms?.[k] !== undefined ? e.entradas_ms[k] / 1000 : 0.12 + k * 0.45);
    tw.push(`  tl.from("#tr${id}_${k}", { scale: 0.5, opacity: 0, y: 24, duration: 0.32, ease: "back.out(1.7)" }, ${num(t1)});`);
    if (k > 0) tw.push(`  tl.from("#ta${id}_${k - 1}", { strokeDasharray: 120, strokeDashoffset: 120, duration: 0.3, ease: "power2.out" }, ${num(t1 - 0.28)});`);
  });
  if (e.modelo === "numeral") {
    tw.push(`  tl.fromTo("#gn${id}", { scale: 0.55, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: "back.out(1.5)" }, ${num(t0 + 0.02)});`);
    tw.push(`  tl.to("#gn${id}", { scale: 1.1, duration: ${num(Math.max(0.3, dur - 0.4))}, ease: "sine.inOut" }, ${num(t0 + 0.3)});`);
    tw.push(`  tl.from("#gl${id}", { x: -50, opacity: 0, duration: 0.25, ease: "power3.out" }, ${num(t0 + 0.12)});`);
  }
  if (e.modelo === "chips") (e.itens ?? []).forEach((_, k) => tw.push(`  tl.from("#ch${id}_${k}", { scale: 0.6, opacity: 0, x: -30, duration: 0.25, ease: "back.out(1.8)" }, ${num(t0 + (e.entradas_ms?.[k] !== undefined ? e.entradas_ms[k] / 1000 : 0.1 + k * 0.5))});`));
  if (e.modelo === "indice") (e.itens ?? []).forEach((x, k) => {
    const t1 = t0 + (e.entradas_ms?.[k] !== undefined ? e.entradas_ms[k] / 1000 : 0.1 + k * 0.6);
    tw.push(`  tl.from("#ix${id}_${k}", { opacity: 0, duration: 0.05 }, ${num(t1)});`);
    tw.push(`  { const o = { n: 0 }; const T = ${JSON.stringify(x)}; tl.to(o, { n: ${x.length}, duration: ${num(Math.min(0.5, 0.05 * x.length + 0.1))}, ease: "none", onUpdate: () => { document.getElementById("ixt${id}_${k}").textContent = T.slice(0, Math.round(o.n)); } }, ${num(t1)}); }`);
  });
  if (e.modelo === "lista") (e.itens ?? []).forEach((_, k) => tw.push(`  tl.from("#l${id}_${k}", { x: -60, opacity: 0, duration: 0.35, ease: "power3.out" }, ${num(t0 + (e.entradas_ms?.[k] !== undefined ? e.entradas_ms[k] / 1000 : 0.12 + k * 0.4))});`));
  if (e.modelo === "palavra_chave") tw.push(`  tl.fromTo("#p${id}", { scale: 1.35 }, { scale: 1, duration: 0.35, ease: "${p.easing}" }, ${num(t0 + 0.05)});
    tl.from("#pl${id}", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.3, ease: "power3.out" }, ${num(t0 + 0.25)});`);
  if (e.modelo === "antes_depois") {
    tw.push(`  tl.from("#ax${id}", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.3, ease: "power3.out" }, ${num(t0 + 0.2 + Math.min(1, dur * 0.4) - 0.15)});`);
    tw.push(`  tl.from("#ad${id}_0", { x: -80, opacity: 0, duration: 0.35, ease: "power3.out" }, ${num(t0 + 0.2)});`);
    tw.push(`  tl.from("#ad${id}_1", { x: 80, opacity: 0, duration: 0.35, ease: "power3.out" }, ${num(t0 + 0.2 + Math.min(1, dur * 0.4))});`);
  }
  if (e.modelo === "riscado") tw.push(`  tl.from("#r${id}", { strokeDasharray: 1600, strokeDashoffset: 1600, duration: 0.35, ease: "power2.out" }, ${num(t0 + Math.min(0.6, dur * 0.35))});`);
  if (e.modelo === "tela_cheia") tw.push(`  tl.from("#tc${id}", { clipPath: "inset(0 100% 0 0)", duration: ${num(Math.min(1.1, dur * 0.55))}, ease: "steps(${Math.max(8, Math.min(40, (e.texto ?? "").length))})" }, ${num(t0 + 0.1)});`);
  if (e.modelo === "cartao") {
    if (/^\d{1,9}$/.test(e.valor ?? "")) tw.push(`  { const o = { v: 0 }; tl.to(o, { v: ${Number(e.valor)}, duration: ${num(Math.min(1.3, dur * 0.6))}, ease: "power2.out", onUpdate: () => { document.getElementById("cm${id}").textContent = Math.round(o.v).toLocaleString("pt-BR"); } }, ${num(t0 + 0.2)}); }`);
    tw.push(`  tl.from("#cs${id}", { scale: 0.7, opacity: 0, duration: 0.3, ease: "back.out(1.4)" }, ${num(t0 + Math.min(0.9, dur * 0.45))});`);
  }
  if (e.modelo === "comentarios") tw.push(`  tl.from("#c${id}a", { y: 40, opacity: 0, scale: 0.9, duration: 0.3, ease: "back.out(1.3)" }, ${num(t0 + 0.12)});`);
  return tw;
}
