// Rodada 20, onda 1: a paleta da marca a partir dos votos (CSS por papel, theme-color, logo, ícones, imagens) e a
// escolha das fontes. Funções puras, sem rede: o leitor (index.ts) junta os votos e a bateria fixa testa o resultado.
import type { BrandColor, BrandProfile, NivelConfianca } from "@/lib/types";
import { bestTextOn, colorDistance, contrastRatio, hexToRgb, hue, isNeutral, luminance, rgbToHsl, shade } from "@/lib/color";
import { ehPadraoDeFramework, forcaDaCor, type ClasseFonte, type ContagemPapeis, type LeituraCss } from "./papeis";
import { fonteSuportada, isFonteDeIcone, sugerirPar } from "./fonts";

export type OrigemVoto = "css" | "theme-color" | "logo" | "icone" | "og-image" | "instagram-print";

export interface Voto {
  hex: string;
  papeis: ContagemPapeis;
  /** Força vinda de imagens e meta tags, por origem. */
  extras: Partial<Record<OrigemVoto, number>>;
}

export type Votos = Map<string, Voto>;

export function novoVotos(): Votos {
  return new Map();
}

export function votarCss(votos: Votos, leitura: Pick<LeituraCss, "cores">) {
  for (const [hex, papeis] of leitura.cores) {
    const v = votos.get(hex) ?? { hex, papeis: {}, extras: {} };
    for (const [p, n] of Object.entries(papeis) as [keyof ContagemPapeis, number][]) v.papeis[p] = (v.papeis[p] ?? 0) + n;
    votos.set(hex, v);
  }
}

export function votarExtra(votos: Votos, hex: string, origem: OrigemVoto, peso: number) {
  const v = votos.get(hex) ?? { hex, papeis: {}, extras: {} };
  v.extras[origem] = (v.extras[origem] ?? 0) + peso;
  votos.set(hex, v);
}

// Cor padrão de framework só vale o que as imagens e o theme-color dizem dela.
const forca = (v: Voto) =>
  forcaDaCor(v.papeis) * (ehPadraoDeFramework(v.hex) && !v.papeis.marca ? 0.15 : 1) + Object.values(v.extras).reduce((s, n) => s + (n ?? 0), 0);
/** Tom pastel (muito claro, ou claro e pouco saturado): serve de fundo, nunca de cor principal. */
const pastel = (hex: string) => {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const { s, l } = rgbToHsl(rgb);
  return l > 0.78 || (luminance(hex) > 0.6 && s < 0.6);
};

/** Cor de estado (verde de ok, amarelo de aviso, vermelho de erro) que não é também cor de ação, de marca ou do logo. */
function soEstado(v: Voto): boolean {
  return (v.papeis.estado ?? 0) > 0 && !v.papeis.cta && !v.papeis.acao && !v.papeis.marca && !v.extras.logo && !v.extras.icone && !v.extras["theme-color"];
}

/** Junta tons quase iguais (o hover do botão, o mesmo azul em rgb e hex) no mais forte. */
function agrupar(votos: Voto[]): Voto[] {
  const ordenados = [...votos].sort((a, b) => forca(b) - forca(a));
  const grupos: Voto[] = [];
  for (const v of ordenados) {
    const g = grupos.find((x) => isNeutral(x.hex) === isNeutral(v.hex) && colorDistance(x.hex, v.hex) < 40);
    if (!g) {
      grupos.push({ hex: v.hex, papeis: { ...v.papeis }, extras: { ...v.extras } });
      continue;
    }
    for (const [p, n] of Object.entries(v.papeis) as [keyof ContagemPapeis, number][]) g.papeis[p] = (g.papeis[p] ?? 0) + n;
    for (const [o, n] of Object.entries(v.extras) as [OrigemVoto, number][]) g.extras[o] = (g.extras[o] ?? 0) + n;
  }
  return grupos;
}

const fonteDoVoto = (v: Voto): BrandColor["fonte"] => {
  const ex = Object.entries(v.extras).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
  if (ex && (ex[1] ?? 0) > forcaDaCor(v.papeis)) return ex[0] === "icone" ? "logo" : (ex[0] as BrandColor["fonte"]);
  return "css";
};

export interface PaletaLida {
  paleta: BrandProfile["paleta"];
  confianca: NivelConfianca;
}

/**
 * Paleta pela força de cada cor como cor da marca. A primária é a cor de ação (botão, link, título, ícone, logo);
 * cromática clara (pastel, l > 0,85) só serve de fundo; cor de estado só entra se também for de ação. Marca
 * monocromática (botões pretos, nenhuma cor viva com papel) fica com o neutro de ação.
 */
export function montarPaleta(votos: Votos, pagina: { fundo?: string | null; texto?: string | null } = {}): PaletaLida {
  const grupos = agrupar([...votos.values()]);
  const neutros = grupos.filter((v) => isNeutral(v.hex));
  const claros = neutros.filter((v) => luminance(v.hex) > 0.85).sort((a, b) => (b.papeis.superficie ?? 0) - (a.papeis.superficie ?? 0));
  const fundo = pagina.fundo ?? claros[0]?.hex ?? "#ffffff";

  const cromaticas = grupos.filter((v) => !isNeutral(v.hex));
  const candidatas = cromaticas.filter((v) => !pastel(v.hex) && luminance(v.hex) > 0.012 && !soEstado(v)).sort((a, b) => forca(b) - forca(a));
  const melhor = candidatas[0];

  // Neutro que é a cor de ação (botão preto da loja, botão claro no site escuro), visível sobre o fundo.
  const neutroDeAcao = neutros
    .filter((v) => (v.papeis.cta ?? 0) + (v.papeis.acao ?? 0) > 0 && contrastRatio(v.hex, fundo) >= 3)
    .sort((a, b) => forca(b) - forca(a))[0];
  const temApoio = (v: Voto) => !!(v.papeis.cta || v.papeis.acao || v.papeis.marca || v.papeis.titulo || v.extras.logo || v.extras.icone || v.extras["theme-color"]);
  const monocromatica = !!neutroDeAcao && (!melhor || (!temApoio(melhor) && forca(melhor) < forca(neutroDeAcao) * 1.5));

  let primaria: string;
  let confianca: NivelConfianca;
  let escolhido: Voto | undefined;
  if (monocromatica) {
    primaria = neutroDeAcao!.hex;
    escolhido = neutroDeAcao;
    confianca = (neutroDeAcao!.papeis.cta ?? 0) + (neutroDeAcao!.papeis.acao ?? 0) >= 2 ? "media" : "baixa";
  } else if (melhor) {
    primaria = melhor.hex;
    escolhido = melhor;
    let pontos = 0;
    if (melhor.papeis.cta || melhor.papeis.acao) pontos += 2;
    if (melhor.papeis.marca || melhor.extras["theme-color"]) pontos += 1;
    if (melhor.papeis.titulo) pontos += 1;
    if (melhor.extras.logo || melhor.extras.icone) pontos += 2;
    if (melhor.extras["instagram-print"]) pontos += 1;
    confianca = pontos >= 3 ? "alta" : pontos >= 1 ? "media" : "baixa";
  } else {
    primaria = "#4f46e5";
    confianca = "baixa";
  }

  // Secundária e destaque: cores com corpo, de matiz diferente da primária quando houver.
  const outras = candidatas.filter((v) => v !== escolhido && luminance(v.hex) < 0.7);
  const secundaria =
    outras.find((c) => {
      const d = Math.abs(hue(c.hex) - hue(primaria));
      return Math.min(d, 360 - d) > 25;
    })?.hex ??
    outras[0]?.hex ??
    shade(primaria, luminance(primaria) > 0.4 ? -0.25 : -0.12);
  const destaque = outras.find((c) => c.hex !== secundaria)?.hex ?? shade(primaria, luminance(primaria) > 0.4 ? -0.35 : 0.22);

  const escuros = neutros.filter((v) => luminance(v.hex) < 0.08).sort((a, b) => (b.papeis.texto ?? 0) - (a.papeis.texto ?? 0));
  let texto = pagina.texto && contrastRatio(pagina.texto, fundo) >= 4.5 ? pagina.texto : null;
  if (!texto) {
    const daMarca = (luminance(fundo) > 0.4 ? escuros : claros).find((v) => contrastRatio(v.hex, fundo) >= 7);
    texto = daMarca?.hex ?? bestTextOn(fundo, ["#111111", "#f7f7f7"]);
  }

  const todas: BrandColor[] = grupos
    .map((v) => ({ hex: v.hex, fonte: fonteDoVoto(v), peso: Math.round(forca(v) * 10) / 10 }))
    .sort((a, b) => b.peso - a.peso)
    .slice(0, 16);
  return { paleta: { primaria, secundaria, destaque, fundo, texto, todas }, confianca };
}

export interface FontesLidas {
  fontes: BrandProfile["fontes"];
  confianca: NivelConfianca;
}

/**
 * Fontes: a do título vem das regras de título (h1, h2, .title e as classes dos títulos do HTML), depois das Google
 * Fonts linkadas, depois do resto do CSS. Cada nome real vira a família suportada mais próxima e o nome fica guardado.
 * O par sugerido pela cor só entra quando não há nada para ler, e vem marcado.
 */
export function escolherFontes(
  leitura: Pick<LeituraCss, "fontesTitulo" | "fontesCorpo" | "classeDaFonte" | "googleImports" | "declaraFonte"> &
    Partial<Pick<LeituraCss, "fontePagina" | "tituloHerdado">> | null,
  googleFonts: string[],
  primaria: string,
  extra: { precarregadas?: string[]; todasAsFolhasLidas?: boolean } = {},
): FontesLidas {
  const ordem = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
  let titulos = leitura ? ordem(leitura.fontesTitulo) : [];
  const precarregadas = extra.precarregadas ?? [];
  const familiaDe = (n: string) => fonteSuportada(n, leitura?.classeDaFonte.get(n) ?? null)?.familia ?? n;
  const pontos = (n: string) => leitura?.fontesTitulo.get(n) ?? 0;
  const topo = titulos.length ? pontos(titulos[0]) : 0;
  // A fonte que o site pré-carrega é a da primeira tela: entre títulos de força parecida, ela ganha; título fraco
  // (nem h1 nem grande) cede para ela.
  const preFamilias = new Set(precarregadas.map(familiaDe));
  const comPre = titulos.find((t) => pontos(t) >= topo * 0.5 && preFamilias.has(familiaDe(t)));
  if (comPre) titulos = [comPre, ...titulos.filter((t) => t !== comPre)];
  else if (precarregadas.length && topo < 4) titulos = [...precarregadas, ...titulos];
  else if (leitura?.fontePagina && (leitura.tituloHerdado ?? 0) > topo && leitura.classeDaFonte.get(leitura.fontePagina) !== "sistema" && !/^(arial|helvetica|times|georgia|verdana|tahoma|segoe ui|roboto)/i.test(leitura.fontePagina))
    // O título mais forte não diz a família: herda a da página (body), quando ela é uma escolha da marca.
    titulos = [leitura.fontePagina, ...titulos.filter((t) => t !== leitura.fontePagina)];
  const corpo = leitura ? ordem(leitura.fontesCorpo) : [];
  const imports = leitura?.googleImports ?? [];
  const classe = (nome: string): ClasseFonte | null => leitura?.classeDaFonte.get(nome) ?? null;
  const util = (n: string) => !!n && n.length <= 60 && !isFonteDeIcone(n) && !/^(inherit|initial|unset|var\()/i.test(n);
  const mapear = (lista: string[]) => {
    for (const nome of lista.filter(util)) {
      const s = fonteSuportada(nome, classe(nome));
      if (s) return { nome, ...s };
    }
    return null;
  };
  const encontradas = [...new Set([...titulos, ...googleFonts, ...imports, ...precarregadas, ...corpo].filter(util))].slice(0, 6);

  const tituloLido = mapear(titulos) ?? mapear(googleFonts) ?? mapear(imports) ?? mapear(precarregadas) ?? mapear(corpo);
  const corpoLido =
    mapear(corpo.filter((f) => f !== tituloLido?.nome)) ??
    mapear(googleFonts.filter((f) => f !== tituloLido?.nome)) ??
    mapear(precarregadas.filter((f) => f !== tituloLido?.nome)) ??
    tituloLido;

  if (!tituloLido) {
    // Site lido, mas sem fonte declarada: o navegador mostra a serifada padrão.
    if (leitura && !leitura.declaraFonte && !googleFonts.length && !precarregadas.length && extra.todasAsFolhasLidas) {
      return {
        fontes: { titulo: "Lora", corpo: "Lora", encontradas: [], sugeridas: false, aproximada: true, original: { titulo: "padrão do navegador" } },
        confianca: "baixa",
      };
    }
    const par = sugerirPar(primaria);
    return { fontes: { titulo: par.titulo, corpo: par.corpo, encontradas, sugeridas: true }, confianca: "baixa" };
  }
  const exataDeTitulo = !tituloLido.aproximada && (titulos.includes(tituloLido.nome) || googleFonts.includes(tituloLido.nome) || precarregadas.includes(tituloLido.nome));
  return {
    fontes: {
      titulo: tituloLido.familia,
      corpo: corpoLido?.familia ?? tituloLido.familia,
      encontradas,
      sugeridas: false,
      aproximada: tituloLido.aproximada,
      original: { titulo: tituloLido.nome, ...(corpoLido ? { corpo: corpoLido.nome } : {}) },
    },
    confianca: exataDeTitulo ? "alta" : "media",
  };
}
