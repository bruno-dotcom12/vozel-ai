import { templateDaSequencia } from "@/lib/render/lista-carrossel";
// Converte os 8 modelos de src/lib/render/templates.tsx numa Cena em camadas (src/lib/editor/cena.ts), lâmina por
// lâmina, para o editor. O visual segue o desenho atual: mesmas cores do tema, destaque, fontes da marca e a mesma
// conta de tamanho de fonte (caber). Os modelos são flexbox; aqui a posição de cada caixa sai da mesma conta de
// altura do texto (alturaTexto) e do mesmo "space-between" das molduras. O que não se decompõe bem vira bloco
// (autor, marca, progresso, cabeçalho do print). Puro: roda no servidor e no navegador.
import { luminance, mix } from "@/lib/color";
import { familiaDoTitulo } from "@/lib/render/familia";
import { focoDoRecorte, type Caixa, type Ponto } from "@/lib/midias/contrato";
import { adaptarSlides } from "@/lib/render/adaptar";
import { subDaCapa } from "@/lib/render/capa-viral";
import { planoDaCapaViral, posicoesDoGrupo, type PlanoCapa } from "@/lib/render/plano-capa";
import { TAMANHOS, tamanhoPadrao, temaDaMarca, type Tamanho, type Tema } from "@/lib/render/tema";
import { arrobaDoNomeCurta, caixasDoMeio, caixasDoPrint, fonteDaCaixa, geometria, laminaParaDesenho, type CaixaTexto } from "@/lib/render/caixas";
import { corpoDaCausa } from "@/lib/render/causa";
import { semLinkRepetido } from "@/lib/render/link-da-acao";
import { alturaTexto, caber, dominioVisivel, handleDe, laminaDoSlide, ladoDoAntesDepois, limpar, totalDeImagens } from "@/lib/render/templates";
import { planoDoCarrossel, type MoldeSlide } from "@/lib/render/visual";
import { dnaDoPost } from "@/lib/render/planta";
import { cenaDoDna } from "@/lib/render/pecas/cena";
import type { BrandProfile, IconeSlide, PostGerado, TemplateId } from "@/lib/types";
import {
  cenaSchema,
  LARGURA_REFERENCIA,
  type Camada,
  type CamadaBloco,
  type CamadaForma,
  type CamadaImagem,
  type CamadaTexto,
  type Cena,
  type Fundo,
  type Lamina,
  type Vinculo,
} from "./cena";

/** Nome de família aceitável: letras, números, espaço e hífen (o que o Google Fonts usa), até 60. */
export const NOME_DE_FAMILIA = /^[\p{L}\p{N}][\p{L}\p{N} -]{0,59}$/u;

/** A fonte da marca vem do site ("Georgia, serif", com aspas...): na cena, só um nome de família de verdade. */
export function familiaSegura(nome: string | null | undefined, reserva = "Inter"): string {
  const limpo = (nome ?? "").split(",")[0].replace(/["']/g, "").trim();
  return NOME_DE_FAMILIA.test(limpo) ? limpo : reserva;
}

export interface OpcoesModelo {
  /** Tom de voz da análise: escolhe a fonte do título quando a da marca é genérica (como a arte faz). */
  tom?: string;
  /** Cor primária trocada pelo founder no cartão. */
  cor?: string | null;
  /** Foco da foto (0 a 1) já calculado. Quando vem, vale no lugar do cálculo por fotoInfo. */
  focoFoto?: { x: number; y: number } | null;
  /**
   * Foto real da biblioteca: medidas do arquivo e rosto e foco da análise. Com ela, o recorte de cada caixa sai da
   * mesma conta do cartão (focoDoRecorte), e o rosto fica inteiro no editor como na arte.
   */
  fotoInfo?: FotoInfo | null;
}

/** Medidas, rosto e foco de uma foto da biblioteca (o mesmo que /api/render passa para a arte). */
export interface FotoInfo {
  largura: number;
  altura: number;
  rosto: Caixa | null;
  foco: Ponto;
}

/** Foco (object-position, 0 a 1) da foto numa caixa em px, pela mesma conta do cartão. */
export function focoNaCaixa(info: FotoInfo | null | undefined, caixa: { w: number; h: number }): { x: number; y: number } | null {
  return info ? focoDoRecorte({ w: info.largura, h: info.altura }, info, caixa) : null;
}

type Slide = { titulo: string; texto: string };

// Proporções dos blocos, as mesmas que o LaminaCena usa para desenhar por dentro deles.
/**
 * Autor: avatar (lado = altura do bloco), nome e @. `cor` é a do nome; `corSecundaria` é a do avatar sem logo; o @
 * sai da cor do nome misturada ao fundo da lâmina (como o texto de apoio dos modelos).
 */
export const BLOCO_AUTOR = { nome: 30 / 76, handle: 27 / 76, gap: 20 / 76, apagarHandle: 0.3 } as const;
/** Progresso: linha "1 / 5  DESLIZE →", espaço e barra. Altura total = 24 * 1,2 + 14 + 6. */
export const BLOCO_PROGRESSO = { altura: 48.8, texto: 24, gap: 14, barra: 6 } as const;
/** Cabeçalho do print: avatar (lado = altura), nome e @. */
export const BLOCO_PRINT = { nome: 40 / 104, handle: 32 / 104, gap: 24 / 104 } as const;

/** Monta as camadas de uma lâmina em pixels do tamanho real e guarda em frações (o formato da cena). */
class Montador {
  camadas: Camada[] = [];
  readonly u: number;
  private n = 0;

  constructor(
    readonly w: number,
    readonly h: number,
    private readonly vincular: boolean,
  ) {
    this.u = Math.min(w, h) / 1080;
  }

  private id(prefixo: string) {
    return `${prefixo}${++this.n}`;
  }

  /** Tamanho de fonte da cena: px na largura de referência de 1080. */
  private ref(px: number) {
    return Math.round(((px * LARGURA_REFERENCIA) / this.w) * 10) / 10;
  }

  private caixa(x: number, y: number, w: number, h: number) {
    const f = (v: number, d: number) => Math.round((v / d) * 10000) / 10000;
    return { x: f(x, this.w), y: f(y, this.h), w: Math.max(0.02, f(w, this.w)), h: Math.max(0, f(h, this.h)), rotacao: 0, opacidade: 1, travada: false };
  }

  /** Caixa de texto. Devolve a altura estimada em px (a mesma conta do caber). */
  texto(o: {
    x: number;
    y: number;
    w: number;
    texto: string;
    fonte: "titulo" | "corpo";
    px: number;
    peso?: 400 | 500 | 700 | 800;
    cor: string;
    entrelinha: number;
    /** Espaçamento entre letras em px (o do modelo); vira fração do tamanho. */
    espacamentoPx?: number;
    alinhamento?: CamadaTexto["alinhamento"];
    destaque?: { trecho: string; cor: string; estilo?: "marca-texto" | "cor" | "sublinhado" | "caixa"; naCor?: string } | null;
    fundo?: string | null;
    /** Rodada 13: fundo por linha (legenda) e caixa alta, da capa pelo viral. */
    legenda?: string | null;
    maiusculas?: boolean;
    vinculo?: Vinculo | null;
    opacidade?: number;
    larguraChar?: number;
    riscado?: boolean;
    id?: string;
  }): number {
    const altura = alturaTexto(o.texto, o.w, o.px, o.entrelinha, o.larguraChar ?? (o.fonte === "titulo" ? 0.54 : 0.5));
    const espacamento = Math.max(-0.1, Math.min(0.5, Math.round(((o.espacamentoPx ?? 0) / o.px) * 1000) / 1000));
    const camada: CamadaTexto = {
      ...this.caixa(o.x, o.y, o.w, altura),
      id: o.id ?? this.id("t"),
      tipo: "texto",
      texto: o.texto.slice(0, 1200),
      fonte: o.fonte,
      tamanho: Math.max(8, Math.min(400, this.ref(o.px))),
      peso: o.peso ?? (o.fonte === "titulo" ? 800 : 400),
      italico: false,
      cor: o.cor,
      alinhamento: o.alinhamento ?? "esquerda",
      entrelinha: Math.max(0.7, Math.min(2.5, o.entrelinha)),
      espacamento,
      maiusculas: o.maiusculas ?? false,
      riscado: o.riscado ?? false,
      destaque: o.destaque?.trecho
        ? { trecho: o.destaque.trecho.slice(0, 160), cor: o.destaque.cor, ...(o.destaque.estilo ? { estilo: o.destaque.estilo } : {}), ...(o.destaque.naCor ? { naCor: o.destaque.naCor } : {}) }
        : null,
      fundo: o.fundo ?? null,
      ...(o.legenda ? { legenda: o.legenda } : {}),
      vinculo: this.vincular ? (o.vinculo ?? null) : null,
    };
    if (o.opacidade !== undefined) camada.opacidade = o.opacidade;
    this.camadas.push(camada);
    return altura;
  }

  forma(o: { x: number; y: number; w: number; h: number; forma: CamadaForma["forma"]; cor: string; raioPx?: number; borda?: { cor: string; px: number } | null; opacidade?: number; rotacao?: number; sombra?: { cor: string; opacidade: number; xPx: number; yPx: number; desfoquePx: number } | null }) {
    const ref = (px: number) => Math.round(((px * LARGURA_REFERENCIA) / this.w) * 10) / 10;
    const menor = Math.max(1, Math.min(o.w, o.h));
    this.camadas.push({
      ...this.caixa(o.x, o.y, o.w, o.h),
      id: this.id("f"),
      tipo: "forma",
      forma: o.forma,
      cor: o.cor,
      raio: o.forma === "circulo" ? 0.5 : Math.min(0.5, Math.round(((o.raioPx ?? 0) / menor) * 1000) / 1000),
      borda: o.borda ? { cor: o.borda.cor, largura: Math.min(40, ref(o.borda.px)) } : null,
      sombra: o.sombra
        ? { cor: o.sombra.cor, opacidade: o.sombra.opacidade, x: Math.max(-60, Math.min(60, ref(o.sombra.xPx))), y: Math.max(-60, Math.min(60, ref(o.sombra.yPx))), desfoque: Math.min(120, ref(o.sombra.desfoquePx)) }
        : null,
      ...(o.opacidade !== undefined ? { opacidade: o.opacidade } : {}),
      ...(o.rotacao ? { rotacao: o.rotacao } : {}),
    });
  }

  imagem(o: { x: number; y: number; w: number; h: number; src: string; foco?: { x: number; y: number } | null; rotacao?: number; recorte?: CamadaImagem["recorte"] }) {
    // Ícone dos moldes (public/icones-slide) entra como elemento gráfico (logo: true), igual à logo: "troque a foto"
    // e o arrumar procuram só fotos e não podem trocar o ícone do passo pela foto nova.
    const icone = o.src.startsWith("/icones-slide/");
    const c: CamadaImagem = { ...this.caixa(o.x, o.y, o.w, o.h), id: this.id("i"), tipo: "imagem", src: o.src, recorte: o.recorte ?? (icone ? "conter" : "cobrir"), foco: o.foco ?? { x: 0.5, y: 0.5 }, raio: 0, logo: icone };
    if (o.rotacao) c.rotacao = o.rotacao;
    this.camadas.push(c);
  }

  bloco(o: { x: number; y: number; w: number; h: number; bloco: CamadaBloco["bloco"]; cor: string; corSecundaria?: string | null }) {
    this.camadas.push({ ...this.caixa(o.x, o.y, o.w, o.h), id: this.id("b"), tipo: "bloco", bloco: o.bloco, cor: o.cor, corSecundaria: o.corSecundaria ?? null });
  }
}

/**
 * Posições de 3 grupos numa coluna com justify-content: space-between entre `topo` e `base`. Se não couber, empilha
 * com o espaço mínimo (o modelo também transborda nesse caso).
 */
function espalhar(alturas: number[], topo: number, base: number): number[] {
  const soma = alturas.reduce((s, a) => s + a, 0);
  const vaos = Math.max(0, (base - topo - soma) / Math.max(1, alturas.length - 1));
  const ys: number[] = [];
  let y = topo;
  for (const a of alturas) {
    ys.push(y);
    y += a + vaos;
  }
  return ys;
}

/** Cor de um texto com transparência sobre um fundo, já misturada (a cena só guarda hex). */
const sobre = (cor: string, fundo: string, alfa: number) => mix(fundo, cor, alfa);

interface Ctx {
  post: PostGerado;
  brand: BrandProfile;
  tema: Tema;
  w: number;
  h: number;
  u: number;
  pad: number;
  paisagem: boolean;
  foto: string | null;
  focoFoto: { x: number; y: number } | null;
  fotoInfo: FotoInfo | null;
  slides: Slide[];
  vincular: boolean;
  handle: string;
}

/** Largura estimada do bloco de autor (avatar, nome e @). */
function larguraAutor(c: Ctx, tamanho: number) {
  const u = c.u * tamanho;
  const nome = limpar(c.brand.nome);
  return 76 * u + 20 * u + Math.max(nome.length * 0.62 * 30 * u, c.handle.length * 0.6 * 27 * u) + 24 * u;
}

/** Bloco do autor: `cor` é a do nome, `corAvatar` a do avatar sem logo. */
function autor(m: Montador, c: Ctx, x: number, y: number, tamanho: number, cor: string, corAvatar: string) {
  m.bloco({ x, y, w: Math.min(c.w - x - c.pad, larguraAutor(c, tamanho)), h: 76 * c.u * tamanho, bloco: "autor", cor, corSecundaria: corAvatar });
  return 76 * c.u * tamanho;
}

function progresso(m: Montador, c: Ctx, y: number, cor: string, barra: string, x = c.pad) {
  m.bloco({ x, y, w: c.w - x - c.pad, h: BLOCO_PROGRESSO.altura * c.u, bloco: "progresso", cor, corSecundaria: barra });
}

/** Faixa de cor da marca no topo. */
function faixaTopo(m: Montador, c: Ctx, largura: number) {
  m.forma({ x: 0, y: 0, w: largura, h: 14 * c.u, forma: "retangulo", cor: c.tema.primaria });
}

/** Onde a imagem da IA fica: faixa de cima (retrato e quadrado) ou metade esquerda (paisagem). */
function faixaDaFoto(c: Ctx, fracao: number) {
  return c.paisagem ? { w: Math.round(c.w * 0.44), h: c.h, paisagem: true } : { w: c.w, h: Math.round(c.h * fracao), paisagem: false };
}

/** Imagem na faixa com a faixa de cor por cima; devolve a área onde o conteúdo começa. */
function fotoNaFaixa(m: Montador, c: Ctx, f: { w: number; h: number; paisagem: boolean }) {
  m.imagem({ x: 0, y: 0, w: f.w, h: f.h, src: c.foto!, foco: c.focoFoto ?? focoNaCaixa(c.fotoInfo, { w: f.w, h: f.h }) });
  faixaTopo(m, c, f.w);
  return f.paisagem ? { x: f.w + 60 * c.u, topo: c.pad } : { x: c.pad, topo: f.h + 44 * c.u };
}

const vinc = (campo: "titulo" | "texto", i: number): Vinculo => `slides.${i}.${campo}`;

// ---------------------------------------------------------------- capa-gancho

function capaGancho(c: Ctx, i: number): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u, pad, paisagem } = c;
  const m = new Montador(w, h, c.vincular);
  const s = c.slides[i];
  const areaW = w - (paisagem ? 120 : 168) * u;
  const base = h - pad;

  if (i === 0) {
    const titulo = limpar(s.titulo || post.gancho);
    const vTitulo: Vinculo = s.titulo ? vinc("titulo", 0) : "gancho";
    const sub = subDaCapa(limpar(s.texto));
    const f = c.foto ? faixaDaFoto(c, 0.5) : null;
    const textoW = f?.paisagem ? w - f.w - 120 * u : areaW;
    const fs = f ? caber(titulo, textoW, f.paisagem ? h * 0.42 : h * 0.22, 104 * u, 44 * u, 0.98) : caber(titulo, areaW, h * (paisagem ? 0.46 : 0.42), 150 * u, 56 * u, 0.98);
    const fsSub = caber(sub, textoW * 0.92, h * (f ? 0.07 : 0.1), (f ? 34 : 40) * u, 24 * u, 1.3, 0.5);
    const naPrimaria = !f;
    const corTitulo = naPrimaria ? tema.naPrimaria : tema.tintaNoPapel;
    const corSub = naPrimaria ? tema.mutedNaPrimaria : tema.mutedNoPapel;
    const inicio = f ? fotoNaFaixa(m, c, f) : { x: pad, topo: pad };
    if (f) faixaTopo(m, c, w);
    const tamAutor = f ? 0.85 : 1;
    const gap = (f ? 18 : 26) * u;
    const hTitulo = alturaTexto(titulo, textoW, fs, 0.98);
    const hSub = sub ? alturaTexto(sub, textoW * 0.92, fsSub, 1.3, 0.5) : 0;
    const hMeio = hTitulo + (sub ? gap + hSub : 0);
    const [yAutor, yMeio, yProg] = espalhar([76 * u * tamAutor, hMeio, BLOCO_PROGRESSO.altura * u], inicio.topo, base);
    autor(m, c, inicio.x, yAutor, tamAutor, corTitulo, naPrimaria ? tema.naPrimaria : tema.primaria);
    m.texto({ x: inicio.x, y: yMeio, w: textoW, texto: titulo, fonte: "titulo", px: fs, cor: corTitulo, entrelinha: 0.98, espacamentoPx: -fs * 0.035, destaque: post.destaque ? { trecho: post.destaque, cor: naPrimaria ? tema.marcaNaPrimaria : tema.marcaTexto } : null, vinculo: vTitulo });
    if (sub) m.texto({ x: inicio.x, y: yMeio + hTitulo + gap, w: textoW * 0.92, texto: sub, fonte: "corpo", px: fsSub, cor: corSub, entrelinha: 1.3, vinculo: vinc("texto", 0) });
    const corProg = naPrimaria ? tema.naPrimaria : tema.tintaNoPapel;
    progresso(m, c, yProg, corProg, naPrimaria ? tema.naPrimaria : tema.primaria, inicio.x);
    return { fundo: { tipo: "cor", cor: naPrimaria ? tema.primaria : tema.papel }, camadas: m.camadas };
  }

  const plano = planoDoCarrossel(c.slides.length ? { slides: c.slides } : post);
  if (plano[i]?.tipo === "fim") {
    const acao = dominioVisivel(c.brand) || c.handle;
    // R17 (banca cega do rosto): a pílula leva o link; o texto da lâmina não repete.
    const titulo = semLinkRepetido(limpar(s.titulo), acao) || limpar(s.titulo);
    const texto = semLinkRepetido(limpar(s.texto), acao);
    const fs = caber(titulo, areaW, h * 0.3, 100 * u, 44 * u, 1.02);
    const fsTexto = texto ? caber(texto, areaW, h * 0.14, 38 * u, 26 * u, 1.35, 0.5) : 0;
    const pxAcao = 30 * u;
    const hTitulo = titulo ? alturaTexto(titulo, areaW, fs, 1.02) : 0;
    const hTexto = texto ? alturaTexto(texto, areaW, fsTexto, 1.35, 0.5) : 0;
    const hBotao = pxAcao * 1.2 + 32 * u;
    const hMeio = hTitulo + (texto ? 28 * u + hTexto : 0) + 28 * u + hBotao;
    const [yAutor, yMeio, yProg] = espalhar([76 * u * 0.85, hMeio, BLOCO_PROGRESSO.altura * u], pad, base);
    autor(m, c, pad, yAutor, 0.85, tema.naPrimaria, tema.naPrimaria);
    let y = yMeio;
    if (titulo) {
      m.texto({ x: pad, y, w: areaW, texto: titulo, fonte: "titulo", px: fs, cor: tema.naPrimaria, entrelinha: 1.02, espacamentoPx: -fs * 0.035, vinculo: vinc("titulo", i) });
      y += hTitulo + 28 * u;
    }
    if (texto) {
      m.texto({ x: pad, y, w: areaW, texto, fonte: "corpo", px: fsTexto, cor: tema.mutedNaPrimaria, entrelinha: 1.35, vinculo: vinc("texto", i) });
      y += hTexto + 28 * u;
    }
    // Botão da chamada: etiqueta com fundo, do tamanho do texto.
    m.texto({ x: pad, y, w: Math.min(areaW, acao.length * 0.56 * pxAcao + 68 * u), texto: acao, fonte: "corpo", peso: 700, px: pxAcao, cor: tema.primaria, entrelinha: 1.2, fundo: tema.naPrimaria });
    progresso(m, c, yProg, tema.naPrimaria, tema.naPrimaria);
    return { fundo: { tipo: "cor", cor: tema.primaria }, camadas: m.camadas };
  }

  return meioCarrossel(c, i, plano[i] as MoldeSlide);
}

// ---------------------------------------------------------------- moldes do meio do carrossel (Rodada 10)

/** Ícone gerado em public/icones-slide (scripts/icones-slide.ts), branco ou escuro conforme o fundo. */
const srcIcone = (icone: IconeSlide, fundo: string) => `/icones-slide/${icone}-${textoSobre(fundo) === "#ffffff" ? "branco" : "escuro"}.svg`;
const UUID = /^[0-9a-f-]{36}$/;

/** Vínculo só quando o texto da caixa está igual no campo do post (o molde pode ter tirado número ou rótulo). */
function vincSe(c: Ctx, texto: string, vinculo: Vinculo): Vinculo | null {
  const [, k, campo] = vinculo.split(".");
  const valor = vinculo === "gancho" ? c.post.gancho : (c.slides[Number(k)]?.[campo as "titulo" | "texto"] ?? "");
  return texto && limpar(valor).includes(texto) ? vinculo : null;
}

interface Peca {
  h: number;
  desenhar: (y: number) => void;
}

function meioCarrossel(c: Ctx, i: number, moldePlano: MoldeSlide): { fundo: Fundo; camadas: Camada[] } {
  const { tema, w, h, u, pad } = c;
  const m = new Montador(w, h, c.vincular);
  // R16 (opção A): a continuação do divisor sem o título da origem, como a arte (render/caixas.ts, laminaParaDesenho).
  const s = laminaParaDesenho(c.slides[i]);
  const g = geometria(w, h);
  const total = c.slides.length;
  const fotoSrc = moldePlano.tipo === "foto" && UUID.test(moldePlano.midia_id) ? `midia:${moldePlano.midia_id}` : null;
  const molde: MoldeSlide = moldePlano.tipo === "foto" && !fotoSrc ? { tipo: "grifo", trecho: moldePlano.grifo || limpar(s.texto).split(" ").slice(0, 6).join(" ") } : moldePlano;
  const L = laminaDoSlide(tema, molde, i, !!fotoSrc);
  // R16: a causa e a continuação dela com a caixa da causa, como a arte (render/causa.ts).
  const cx = caixasDoMeio(g, molde, s, corpoDaCausa(c.slides, i)) as Record<string, CaixaTexto>;
  const x = pad;
  const areaW = g.areaW;

  const texto = (k: CaixaTexto, o: { fonte: "titulo" | "corpo"; cor: string; peso?: 400 | 700 | 800; vinculo?: Vinculo | null; destaque?: { trecho: string; cor: string } | null; texto?: string; xOff?: number }): Peca => {
    const t = o.texto ?? k.texto;
    const px = fonteDaCaixa({ ...k, texto: t });
    const larg = k.largura;
    return {
      h: alturaTexto(t, larg, px, k.lh, k.lc),
      desenhar: (y) => m.texto({ x: x + (o.xOff ?? 0), y, w: larg, texto: t, fonte: o.fonte, peso: o.peso, px, cor: o.cor, entrelinha: k.lh, larguraChar: k.lc, espacamentoPx: o.fonte === "titulo" ? -px * 0.035 : 0, destaque: o.destaque, vinculo: o.vinculo ?? null }),
    };
  };
  const filete: Peca = { h: 8 * u, desenhar: (y) => m.forma({ x, y, w: 120 * u, h: 8 * u, forma: "retangulo", cor: L.forte ? L.marca : tema.primaria, raioPx: 4 * u }) };
  const pecas: Peca[] = [];
  let gap = 30 * u;

  switch (molde.tipo) {
    case "numero": {
      gap = 26 * u;
      if (cx.entrada.texto) pecas.push(texto(cx.entrada, { fonte: "corpo", cor: L.tinta, vinculo: vincSe(c, cx.entrada.texto, vinc("titulo", i)) }));
      pecas.push(texto(cx.destaque, { fonte: "titulo", cor: L.acento }));
      if (cx.forte.texto && cx.forte.texto !== cx.destaque.texto) pecas.push(texto(cx.forte, { fonte: "titulo", cor: L.tinta, vinculo: vincSe(c, cx.forte.texto, vinc("titulo", i)) }));
      pecas.push(filete);
      if (cx.texto.texto) pecas.push(texto(cx.texto, { fonte: "corpo", cor: L.muted, vinculo: vinc("texto", i) }));
      break;
    }
    case "passo": {
      const numero = String(molde.numero);
      const fsNum = 200 * u;
      const larguraNum = numero.length * 0.62 * fsNum;
      const lado = 132 * u;
      const hLinha = Math.max(fsNum * 0.82, lado);
      pecas.push({
        h: hLinha,
        desenhar: (y) => {
          m.texto({ x, y: y + (hLinha - fsNum * 0.82) / 2, w: larguraNum, texto: numero, fonte: "titulo", px: fsNum, cor: L.acento, entrelinha: 0.82, espacamentoPx: -8 * u });
          const xs = x + larguraNum + 30 * u;
          const ys = y + (hLinha - lado) / 2;
          m.forma({ x: xs, y: ys, w: lado, h: lado, forma: "circulo", cor: L.selo });
          m.imagem({ x: xs + lado * 0.25, y: ys + lado * 0.25, w: lado * 0.5, h: lado * 0.5, src: srcIcone(molde.icone ?? "check", L.selo), recorte: "conter" });
        },
      });
      const tituloPasso = cx.titulo.texto ? cx.titulo.texto.charAt(0).toUpperCase() + cx.titulo.texto.slice(1) : "";
      if (tituloPasso) pecas.push(texto(cx.titulo, { fonte: "titulo", cor: L.tinta, texto: tituloPasso, vinculo: vincSe(c, tituloPasso, vinc("titulo", i)) }));
      if (cx.texto.texto) pecas.push(texto(cx.texto, { fonte: "corpo", cor: L.muted, vinculo: vinc("texto", i) }));
      if (i < total - 1) {
        const pw = 132 * u, ph = 68 * u;
        pecas.push({
          h: ph,
          desenhar: (y) => {
            m.forma({ x, y: y + ph / 2 - 1.5 * u, w: areaW - pw, h: 3 * u, forma: "retangulo", cor: sobre(L.tinta, L.bg, 0.35) });
            m.forma({ x: x + areaW - pw, y, w: pw, h: ph, forma: "retangulo", cor: L.bg, raioPx: ph / 2, borda: { cor: L.tinta, px: 3 * u } });
            m.imagem({ x: x + areaW - pw / 2 - 20 * u, y: y + ph / 2 - 20 * u, w: 40 * u, h: 40 * u, src: srcIcone("seta", L.bg), recorte: "conter" });
          },
        });
      }
      break;
    }
    case "checklist": {
      gap = 36 * u;
      if (cx.titulo.texto) pecas.push(texto(cx.titulo, { fonte: "titulo", cor: L.tinta, vinculo: vinc("titulo", i), destaque: c.post.destaque ? { trecho: c.post.destaque, cor: L.marca } : null }));
      const itens = Object.keys(cx).filter((k) => k.startsWith("item")).map((k) => cx[k]).slice(0, 6);
      const pxItem = Math.min(...itens.map((k) => fonteDaCaixa(k)));
      const caixa = 58 * u;
      const linhas = itens.map((k) => ({ k, h: Math.max(caixa, alturaTexto(k.texto, k.largura, pxItem, k.lh, k.lc)) }));
      pecas.push({
        h: linhas.reduce((a, l) => a + l.h, 0) + 22 * u * Math.max(0, linhas.length - 1),
        desenhar: (y0) => {
          let y = y0;
          for (const { k, h: hl } of linhas) {
            const yc = y + (hl - caixa) / 2;
            m.forma({ x, y: yc, w: caixa, h: caixa, forma: "retangulo", cor: L.bg, raioPx: 14 * u, borda: { cor: L.acento, px: 5 * u } });
            m.imagem({ x: x + caixa * 0.19, y: yc + caixa * 0.19, w: caixa * 0.62, h: caixa * 0.62, src: srcIcone("check", L.bg), recorte: "conter" });
            m.texto({ x: x + caixa + 28 * u, y: y + (hl - alturaTexto(k.texto, k.largura, pxItem, k.lh, k.lc)) / 2, w: k.largura, texto: k.texto, fonte: "corpo", peso: 700, px: pxItem, cor: L.tinta, entrelinha: k.lh, larguraChar: k.lc });
            y += hl + 22 * u;
          }
        },
      });
      break;
    }
    case "comparacao": {
      if (cx.titulo.texto) pecas.push(texto(cx.titulo, { fonte: "titulo", cor: L.tinta, vinculo: vinc("titulo", i) }));
      const painel = (k: CaixaTexto, rotulo: string, depois: boolean): Peca => {
        const px = fonteDaCaixa(k);
        const t = k.texto.charAt(0).toUpperCase() + k.texto.slice(1);
        const hT = alturaTexto(t, k.largura, px, k.lh, k.lc);
        const hP = 36 * u * 2 + 24 * u * 1.2 + 16 * u + hT;
        const bg = depois ? L.selo : sobre(L.tinta, L.bg, 0.07);
        const cor = depois ? L.naSelo : L.muted;
        return {
          h: hP,
          desenhar: (y) => {
            m.forma({ x, y, w: areaW, h: hP, forma: "retangulo", cor: bg, raioPx: 28 * u });
            m.texto({ x: x + 48 * u, y: y + 36 * u, w: areaW - 96 * u, texto: rotulo, fonte: "corpo", peso: 700, px: 24 * u, cor, entrelinha: 1.2, espacamentoPx: 3 * u });
            m.texto({ x: x + 48 * u, y: y + 36 * u + 24 * u * 1.2 + 16 * u, w: k.largura, texto: t, fonte: "titulo", px, cor, entrelinha: k.lh, larguraChar: k.lc });
          },
        };
      };
      const antes = painel(cx.antes, "ANTES", false);
      const depois = painel(cx.depois, "DEPOIS", true);
      pecas.push({
        h: antes.h + 28 * u + depois.h,
        desenhar: (y) => {
          antes.desenhar(y);
          depois.desenhar(y + antes.h + 28 * u);
          const lado = 76 * u;
          const xc = x + areaW / 2 - lado / 2, yc = y + antes.h + 14 * u - lado / 2;
          m.forma({ x: xc, y: yc, w: lado, h: lado, forma: "circulo", cor: L.bg, borda: { cor: L.selo, px: 4 * u } });
          m.imagem({ x: xc + lado * 0.26, y: yc + lado * 0.26, w: lado * 0.48, h: lado * 0.48, src: srcIcone("seta", L.bg), recorte: "conter", rotacao: 90 });
        },
      });
      break;
    }
    case "grifo": {
      if (cx.titulo.texto) pecas.push(texto(cx.titulo, { fonte: "corpo", cor: L.muted, vinculo: vinc("titulo", i) }));
      if (cx.texto.texto) pecas.push(texto(cx.texto, { fonte: "corpo", cor: L.tinta, vinculo: vinc("texto", i), destaque: { trecho: molde.trecho, cor: L.marca } }));
      break;
    }
    case "foto": {
      const f = faixaDaFoto(c, 0.5);
      m.imagem({ x: 0, y: 0, w: f.w, h: f.h, src: fotoSrc! });
      faixaTopo(m, c, f.w);
      const inicio = f.paisagem ? { x: f.w + 60 * u, topo: pad } : { x: pad, topo: f.h + 44 * u };
      const largura = f.paisagem ? w - f.w - 120 * u : areaW;
      const tit = { ...cx.titulo, largura }, tex = { ...cx.texto, largura };
      const pxT = fonteDaCaixa(tit), pxX = fonteDaCaixa(tex);
      const hT = tit.texto ? alturaTexto(tit.texto, largura, pxT, tit.lh, tit.lc) : 0;
      const hX = tex.texto ? alturaTexto(tex.texto, largura, pxX, tex.lh, tex.lc) : 0;
      const [yMeio, yProg] = espalhar([hT + (hX ? 22 * u + hX : 0), BLOCO_PROGRESSO.altura * u], inicio.topo, h - pad);
      if (tit.texto) m.texto({ x: inicio.x, y: yMeio, w: largura, texto: tit.texto, fonte: "titulo", px: pxT, cor: L.tinta, entrelinha: tit.lh, espacamentoPx: -pxT * 0.035, destaque: molde.grifo ? { trecho: molde.grifo, cor: L.marca } : null, vinculo: vinc("titulo", i) });
      if (tex.texto) m.texto({ x: inicio.x, y: yMeio + hT + 22 * u, w: largura, texto: tex.texto, fonte: "corpo", px: pxX, cor: L.muted, entrelinha: tex.lh, vinculo: vinc("texto", i) });
      progresso(m, c, yProg, L.tinta, L.barra, inicio.x);
      return { fundo: { tipo: "cor", cor: L.bg }, camadas: m.camadas };
    }
    default: {
      if (cx.titulo.texto) pecas.push(texto(cx.titulo, { fonte: "titulo", cor: L.tinta, vinculo: vinc("titulo", i) }));
      if (cx.titulo.texto && cx.texto.texto) pecas.push(filete);
      if (cx.texto.texto) pecas.push(texto(cx.texto, { fonte: "corpo", cor: L.muted, vinculo: vinc("texto", i) }));
    }
  }

  if (!L.forte) faixaTopo(m, c, w);
  const hMeio = pecas.reduce((a, p) => a + p.h, 0) + gap * Math.max(0, pecas.length - 1);
  const [yAutor, yMeio, yProg] = espalhar([76 * u * 0.75, hMeio, BLOCO_PROGRESSO.altura * u], pad, h - pad);
  autor(m, c, pad, yAutor, 0.75, L.tinta, L.forte ? tema.naPrimaria : tema.primaria);
  let y = yMeio;
  for (const p of pecas) {
    p.desenhar(y);
    y += p.h + gap;
  }
  progresso(m, c, yProg, L.tinta, L.barra);
  return { fundo: { tipo: "cor", cor: L.bg }, camadas: m.camadas };
}

// ---------------------------------------------------------------- lista e checklist

function lista(c: Ctx, check: boolean): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u, pad, paisagem } = c;
  const m = new Montador(w, h, c.vincular);
  faixaTopo(m, c, w);
  const [cab, ...itens] = c.slides;
  const titulo = limpar(cab?.titulo || post.gancho);
  const itensLista = itens.slice(0, 6);
  const larguraItem = paisagem ? (w - 120 * u) / 2 - 24 * u : w - 168 * u;
  const fsTitulo = caber(titulo, w - 168 * u, h * (paisagem ? 0.24 : 0.22), 92 * u, 40 * u, 1.0);
  const hTitulo = alturaTexto(titulo, w - 168 * u, fsTitulo, 1.0);
  const hTopo = 76 * u * 0.75 + 24 * u + hTitulo;
  const icone = check ? 60 * u : 64 * u;
  const textoW = larguraItem - icone - 26 * u;
  const gapLinha = (paisagem ? 16 : 24) * u;
  const colunas = paisagem ? 2 : 1;
  const hRodape = 24 * u * 1.2;
  const alturaDoItem = (it: Slide, fs: number) => {
    const hT = alturaTexto(limpar(it.titulo), textoW, fs, 1.15, 0.52);
    const hX = it.texto ? 4 * u + alturaTexto(limpar(it.texto), textoW, fs * 0.7, 1.3, 0.5) : 0;
    return { hT, hX, total: Math.max(icone, hT + hX) };
  };
  const medirLista = (fs: number) => {
    const alturas = itensLista.map((it) => alturaDoItem(it, fs).total);
    const linhas: number[] = [];
    for (let k = 0; k < alturas.length; k += colunas) linhas.push(Math.max(...alturas.slice(k, k + colunas)));
    return { linhas, altura: linhas.reduce((s, a) => s + a, 0) + gapLinha * Math.max(0, linhas.length - 1) };
  };
  // A fonte dos itens é a do modelo; se a lista não couber na lâmina (itens com texto longo), diminui até caber.
  let fsItem = Math.min(44 * u, ...itensLista.map((it) => caber(it.titulo, larguraItem - 110 * u, 110 * u, 44 * u, 26 * u, 1.15, 0.52)));
  while (fsItem > 20 * u && hTopo + medirLista(fsItem).altura + hRodape > h - 2 * pad + 40 * u) fsItem -= 2 * u;
  const { linhas, altura: hLista } = medirLista(fsItem);
  const [yTopo, yLista, yRodape] = espalhar([hTopo, hLista, hRodape], pad, h - pad);
  autor(m, c, pad, yTopo, 0.75, tema.tintaNoPapel, tema.primaria);
  m.texto({ x: pad, y: yTopo + 76 * u * 0.75 + 24 * u, w: w - 168 * u, texto: titulo, fonte: "titulo", px: fsTitulo, cor: tema.tintaNoPapel, entrelinha: 1.0, espacamentoPx: -fsTitulo * 0.035, destaque: post.destaque ? { trecho: post.destaque, cor: tema.marcaTexto } : null, vinculo: cab?.titulo ? vinc("titulo", 0) : "gancho" });
  let yLinha = yLista;
  itensLista.forEach((it, k) => {
    const coluna = k % colunas;
    const linha = Math.floor(k / colunas);
    if (coluna === 0 && linha > 0) yLinha += linhas[linha - 1] + gapLinha;
    const x = pad + coluna * (larguraItem + 48 * u);
    const { hT, hX, total: alturaItem } = alturaDoItem(it, fsItem);
    const yIcone = yLinha + (alturaItem - icone) / 2;
    if (check) {
      m.forma({ x, y: yIcone, w: icone, h: icone, forma: "retangulo", cor: tema.papel, raioPx: 14 * u, borda: { cor: tema.primariaNoPapel, px: 5 * u } });
      // O visto: duas linhas, a curta e a longa, como o L girado do modelo.
      m.forma({ x: x + icone * 0.22, y: yIcone + icone * 0.52, w: icone * 0.26, h: 6 * u, forma: "linha", cor: tema.primariaNoPapel, rotacao: 45 });
      m.forma({ x: x + icone * 0.34, y: yIcone + icone * 0.45, w: icone * 0.46, h: 6 * u, forma: "linha", cor: tema.primariaNoPapel, rotacao: -50 });
    } else {
      m.forma({ x, y: yIcone, w: icone, h: icone, forma: "circulo", cor: tema.primaria });
      m.texto({ x, y: yIcone + (icone - 32 * u * 1.1) / 2, w: icone, texto: String(k + 1), fonte: "titulo", px: 32 * u, cor: tema.naPrimaria, entrelinha: 1.1, alinhamento: "centro" });
    }
    const xTexto = x + icone + 26 * u;
    const yTexto = yLinha + (alturaItem - (hT + hX)) / 2;
    m.texto({ x: xTexto, y: yTexto, w: textoW, texto: limpar(it.titulo), fonte: "corpo", peso: 700, px: fsItem, cor: tema.tintaNoPapel, entrelinha: 1.15, vinculo: vinc("titulo", k + 1) });
    if (it.texto) m.texto({ x: xTexto, y: yTexto + hT + 4 * u, w: textoW, texto: limpar(it.texto), fonte: "corpo", px: fsItem * 0.7, cor: tema.mutedNoPapel, entrelinha: 1.3, vinculo: vinc("texto", k + 1) });
  });
  const rodape = { fonte: "corpo" as const, peso: 700 as const, px: 24 * u, cor: tema.mutedNoPapel, entrelinha: 1.2, espacamentoPx: 2 * u };
  m.texto({ ...rodape, x: pad, y: yRodape, w: (w - 2 * pad) / 2, texto: c.handle });
  m.texto({ ...rodape, x: w / 2, y: yRodape, w: (w - 2 * pad) / 2, texto: "SALVE PARA CONSULTAR", alinhamento: "direita" });
  return { fundo: { tipo: "cor", cor: tema.papel }, camadas: m.camadas };
}

// ---------------------------------------------------------------- citação

function citacao(c: Ctx): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u, pad } = c;
  const m = new Montador(w, h, c.vincular);
  const s = c.slides[0];
  const frase = limpar(s.texto || post.gancho);
  const autorNome = limpar(s.titulo || "").toLowerCase() === limpar(c.brand.nome).toLowerCase() || !s.titulo ? null : limpar(s.titulo);
  const f = c.foto ? faixaDaFoto(c, 0.42) : null;
  const inicio = f ? fotoNaFaixa(m, c, f) : { x: pad, topo: pad };
  faixaTopo(m, c, w);
  const areaW = f?.paisagem ? w - f.w - 120 * u : w - 168 * u;
  const fs = caber(frase, areaW, f ? (f.paisagem ? h * 0.46 : h * 0.3) : h * 0.5, (f ? 84 : 100) * u, 38 * u, 1.1);
  const hAspas = (f ? 60 : 100) * u;
  const hFrase = alturaTexto(frase, areaW, fs, 1.1);
  const hAutorNome = autorNome ? 26 * u + 30 * u * 1.2 : 0;
  const [yAspas, yMeio, yAutor] = espalhar([hAspas, hFrase + hAutorNome, 76 * u * 0.8], inicio.topo, h - pad);
  const pxAspas = (f ? 140 : 220) * u;
  m.texto({ x: inicio.x, y: yAspas, w: pxAspas, texto: "“", fonte: "titulo", px: pxAspas, cor: tema.primariaNoPapel, entrelinha: 0.7 });
  m.texto({ x: inicio.x, y: yMeio, w: areaW, texto: frase, fonte: "titulo", px: fs, cor: tema.tintaNoPapel, entrelinha: 1.1, espacamentoPx: -fs * 0.035, destaque: post.destaque ? { trecho: post.destaque, cor: tema.marcaTexto } : null, vinculo: s.texto ? vinc("texto", 0) : "gancho" });
  if (autorNome) {
    const yNome = yMeio + hFrase + 26 * u;
    m.forma({ x: inicio.x, y: yNome + (30 * u * 1.2 - 6 * u) / 2, w: 60 * u, h: 6 * u, forma: "retangulo", cor: tema.primaria });
    m.texto({ x: inicio.x + 78 * u, y: yNome, w: areaW - 78 * u, texto: autorNome, fonte: "corpo", peso: 700, px: 30 * u, cor: tema.tintaNoPapel, entrelinha: 1.2, vinculo: vinc("titulo", 0) });
  }
  autor(m, c, inicio.x, yAutor, 0.8, tema.tintaNoPapel, tema.primaria);
  return { fundo: { tipo: "cor", cor: tema.papel }, camadas: m.camadas };
}

// ---------------------------------------------------------------- dado de impacto

function dadoImpacto(c: Ctx): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u, pad } = c;
  const m = new Montador(w, h, c.vincular);
  const s = c.slides[0];
  const numero = limpar(s.titulo || "");
  const texto = limpar(s.texto || post.gancho);
  const f = c.foto ? faixaDaFoto(c, 0.4) : null;
  const inicio = f ? fotoNaFaixa(m, c, f) : { x: pad, topo: pad };
  faixaTopo(m, c, w);
  const areaW = f?.paisagem ? w - f.w - 120 * u : w - 168 * u;
  const fsNum = caber(numero, areaW, h * (f ? 0.22 : 0.36), (f ? 300 : 380) * u, 96 * u, 1, 0.56);
  const fsTexto = caber(texto, areaW, h * (f ? 0.14 : 0.2), 48 * u, 28 * u, 1.3, 0.5);
  const hRotulo = 28 * u * 1.2;
  const hNum = numero ? alturaTexto(numero, areaW, fsNum, 0.9, 0.56) : 0;
  const hTexto = alturaTexto(texto, areaW, fsTexto, 1.3, 0.5);
  const [yRotulo, yMeio, yAutor] = espalhar([hRotulo, hNum + 20 * u + hTexto, 76 * u * 0.8], inicio.topo, h - pad);
  m.forma({ x: inicio.x, y: yRotulo + (hRotulo - 16 * u) / 2, w: 16 * u, h: 16 * u, forma: "circulo", cor: tema.primaria });
  m.texto({ x: inicio.x + 30 * u, y: yRotulo, w: areaW - 30 * u, texto: "EM NÚMEROS", fonte: "corpo", peso: 700, px: 28 * u, cor: tema.mutedNoPapel, entrelinha: 1.2, espacamentoPx: 4 * u });
  if (numero) m.texto({ x: inicio.x, y: yMeio, w: areaW, texto: numero, fonte: "titulo", px: fsNum, cor: tema.primariaNoPapel, entrelinha: 0.9, espacamentoPx: -fsNum * 0.04, larguraChar: 0.56, vinculo: vinc("titulo", 0) });
  m.texto({ x: inicio.x, y: yMeio + hNum + 20 * u, w: areaW, texto, fonte: "corpo", px: fsTexto, cor: tema.tintaNoPapel, entrelinha: 1.3, vinculo: s.texto ? vinc("texto", 0) : "gancho" });
  autor(m, c, inicio.x, yAutor, 0.8, tema.tintaNoPapel, tema.primaria);
  return { fundo: { tipo: "cor", cor: tema.papel }, camadas: m.camadas };
}

// ---------------------------------------------------------------- print estilo post de X

function printX(c: Ctx): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u, brand } = c;
  const m = new Montador(w, h, c.vincular);
  const handle = brand.handles.x ?? brand.handles.instagram ?? (dominioVisivel(brand) ? "@" + brand.dominio.split(".")[0] : arrobaDoNomeCurta(brand.nome));
  const cx = caixasDoPrint(geometria(w, h), c.slides[0]?.texto || post.gancho, limpar(brand.nome), handle);
  const texto = cx.texto.texto;
  const cartaoW = cx.cartaoW;
  const fs = fonteDaCaixa(cx.texto);
  const e = cx.e;
  // Fundo liso na cor da marca (ou a foto): sem círculos nem faixa solta atrás do cartão, como na arte.
  const fundo: Fundo = c.foto
    ? { tipo: "imagem", src: c.foto, foco: c.focoFoto ?? focoNaCaixa(c.fotoInfo, { w, h }) ?? { x: 0.5, y: 0.5 }, veu: 0.18, corVeu: tema.escuro }
    : { tipo: "cor", cor: tema.primaria };
  const temDominio = !!dominioVisivel(brand);
  const hTexto = alturaTexto(texto, cx.texto.largura, fs, cx.texto.lh, cx.texto.lc);
  const hCartao = 60 * e + 104 * e + 36 * e + hTexto + (temDominio ? 36 * e + 28 * e * 1.2 : 0) + 60 * e;
  const x = (w - cartaoW) / 2;
  const y = (h - hCartao) / 2;
  m.forma({ x, y, w: cartaoW, h: hCartao, forma: "retangulo", cor: "#ffffff", raioPx: 40 * e, sombra: { cor: "#000000", opacidade: 0.18, xPx: 0, yPx: 24 * u, desfoquePx: 60 * u } });
  const dentroX = x + 60 * e;
  const dentroW = cx.texto.largura;
  m.bloco({ x: dentroX, y: y + 60 * e, w: dentroW, h: 104 * e, bloco: "cabecalho-print", cor: "#0f1419", corSecundaria: tema.primaria });
  const yTexto = y + 60 * e + 104 * e + 36 * e;
  m.texto({ x: dentroX, y: yTexto, w: dentroW, texto, fonte: "corpo", px: fs, cor: "#0f1419", entrelinha: cx.texto.lh, destaque: post.destaque ? { trecho: post.destaque, cor: tema.marcaTexto } : null, vinculo: c.slides[0]?.texto ? vinc("texto", 0) : "gancho" });
  if (temDominio) m.texto({ x: dentroX, y: yTexto + hTexto + 36 * e, w: dentroW, texto: brand.dominio, fonte: "corpo", px: 28 * e, cor: "#536471", entrelinha: 1.2 });
  return { fundo, camadas: m.camadas };
}

// ---------------------------------------------------------------- bastidor do founder

function bastidor(c: Ctx): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u, pad } = c;
  const m = new Montador(w, h, c.vincular);
  const s = c.slides[0];
  const titulo = limpar(s.titulo || post.gancho);
  const texto = limpar(s.texto);
  const f = c.foto ? faixaDaFoto(c, 0.42) : null;
  const inicio = f ? fotoNaFaixa(m, c, f) : { x: pad, topo: pad };
  faixaTopo(m, c, w);
  const areaW = f?.paisagem ? w - f.w - 120 * u : w - 168 * u;
  const fs = caber(titulo, areaW, f ? h * 0.26 : h * 0.42, 108 * u, 44 * u, 1.02);
  const fsTexto = texto ? caber(texto, areaW, h * 0.18, 40 * u, 26 * u, 1.38, 0.5) : 0;
  const hRotulo = 24 * u * 1.2;
  const hTitulo = alturaTexto(titulo, areaW, fs, 1.02);
  const hTexto = texto ? alturaTexto(texto, areaW, fsTexto, 1.38, 0.5) : 0;
  const [yRotulo, yMeio, yAutor] = espalhar([hRotulo, hTitulo + (texto ? 24 * u + hTexto : 0), 76 * u * 0.8], inicio.topo, h - pad);
  const larguraRotulo = "BASTIDORES".length * (0.62 * 24 * u + 5 * u);
  m.texto({ x: inicio.x, y: yRotulo, w: larguraRotulo, texto: "BASTIDORES", fonte: "corpo", peso: 700, px: 24 * u, cor: tema.primariaNoPapel, entrelinha: 1.2, espacamentoPx: 5 * u });
  m.forma({ x: inicio.x + larguraRotulo + 16 * u, y: yRotulo + (hRotulo - 3 * u) / 2, w: 120 * u, h: 3 * u, forma: "retangulo", cor: tema.primariaNoPapel });
  m.texto({ x: inicio.x, y: yMeio, w: areaW, texto: titulo, fonte: "titulo", px: fs, cor: tema.tintaNoPapel, entrelinha: 1.02, espacamentoPx: -fs * 0.035, destaque: post.destaque ? { trecho: post.destaque, cor: tema.marcaTexto } : null, vinculo: s.titulo ? vinc("titulo", 0) : "gancho" });
  if (texto) m.texto({ x: inicio.x, y: yMeio + hTitulo + 24 * u, w: areaW, texto, fonte: "corpo", px: fsTexto, cor: tema.mutedNoPapel, entrelinha: 1.38, vinculo: vinc("texto", 0) });
  autor(m, c, inicio.x, yAutor, 0.8, tema.tintaNoPapel, tema.primaria);
  return { fundo: { tipo: "cor", cor: tema.papel }, camadas: m.camadas };
}

// ---------------------------------------------------------------- antes e depois

function antesDepois(c: Ctx): { fundo: Fundo; camadas: Camada[] } {
  const { tema, post, w, h, u } = c;
  const m = new Montador(w, h, c.vincular);
  const deitado = w / h > 1.1;
  const lados: { rotulo: "antes" | "depois"; s: Slide; indice: number }[] = [
    { rotulo: "antes", s: c.slides[0] ?? { titulo: "", texto: "" }, indice: 0 },
    { rotulo: "depois", s: c.slides[1] ?? { titulo: "", texto: post.gancho }, indice: 1 },
  ];
  const cinza = mix(tema.papel, "#000000", 0.07);
  const metadeW = deitado ? w / 2 : w;
  const metadeH = deitado ? h : h / 2;
  // Mesmo desenho da arte sem fotos (o editor não tem as duas fotos do antes e depois).
  for (const { rotulo, s, indice } of lados) {
    const depois = rotulo === "depois";
    const x0 = depois && deitado ? w / 2 : 0;
    const y0 = depois && !deitado ? h / 2 : 0;
    const bg = depois ? tema.primaria : cinza;
    const cor = depois ? tema.naPrimaria : tema.tintaNoPapel;
    const corApoio = depois ? tema.mutedNaPrimaria : tema.mutedNoPapel;
    m.forma({ x: x0, y: y0, w: metadeW, h: metadeH, forma: "retangulo", cor: bg });
    const largura = metadeW - 152 * u;
    const { manchete, itens } = ladoDoAntesDepois(s, rotulo);
    const desfeito = (t: string) => t.replace(/\u00a0/g, " ");
    const mancheteT = desfeito(manchete);
    const itensT = itens.slice(0, 4).map(desfeito);
    const caixaM = { campo: "titulo" as const, texto: mancheteT, largura, altura: metadeH * 0.3, max: 104 * u, min: 34 * u, lh: 1.05, lc: 0.54 };
    const caixaT = { campo: "texto" as const, texto: itensT.join(" "), largura, altura: metadeH * 0.32, max: 50 * u, min: 26 * u, lh: 1.3, lc: 0.5 };
    const fsM = fonteDaCaixa(caixaM);
    const fsT = fonteDaCaixa(caixaT);
    const comIcone = itensT.length > 1;
    const larguraItem = largura - (comIcone ? fsT * 0.95 + 14 * u : 0);
    const hSelo = 24 * u * 1.2 + 20 * u;
    const hM = mancheteT ? alturaTexto(mancheteT, largura, fsM, 1.05) : 0;
    const hItens = itensT.map((t) => alturaTexto(t, larguraItem, fsT, 1.3, 0.5));
    const partes = [hSelo, ...(hM ? [hM] : []), ...(itensT.length ? [hItens.reduce((a, b) => a + b, 0) + 10 * u * (itensT.length - 1)] : [])];
    let y = y0 + (metadeH - (partes.reduce((a, b) => a + b, 0) + 18 * u * (partes.length - 1))) / 2;
    const xt = x0 + 76 * u;
    const rot = depois ? "DEPOIS" : "ANTES";
    m.texto({ x: xt, y, w: rot.length * 0.7 * 24 * u + 44 * u, texto: rot, fonte: "corpo", peso: 700, px: 24 * u, cor: depois ? tema.primaria : tema.papel, entrelinha: 1.2, espacamentoPx: 3 * u, fundo: depois ? tema.naPrimaria : tema.tintaNoPapel });
    y += hSelo + 18 * u;
    if (mancheteT) {
      m.texto({ x: xt, y, w: largura, texto: mancheteT, fonte: "titulo", px: fsM, cor, entrelinha: 1.05, espacamentoPx: -fsM * 0.03, vinculo: vincSe(c, mancheteT, vinc("titulo", indice)) ?? vincSe(c, mancheteT, vinc("texto", indice)) });
      y += hM + 18 * u;
    }
    itensT.forEach((t, k) => {
      if (comIcone) m.imagem({ x: xt, y: y + fsT * 0.2, w: fsT * 0.95, h: fsT * 0.95, src: srcIcone(depois ? "check" : "alerta", bg), recorte: "conter" });
      m.texto({ x: xt + (comIcone ? fsT * 0.95 + 14 * u : 0), y, w: larguraItem, texto: t, fonte: "corpo", px: fsT, cor: corApoio, entrelinha: 1.3, vinculo: vincSe(c, t, vinc("texto", indice)) });
      y += hItens[k] + 10 * u;
    });
  }
  const lado = 100 * u;
  const xs = deitado ? w / 2 - lado / 2 : w - 76 * u - lado;
  m.forma({ x: xs, y: h / 2 - lado / 2, w: lado, h: lado, forma: "circulo", cor: tema.escuro });
  m.imagem({ x: xs + lado * 0.26, y: h / 2 - lado * 0.24, w: lado * 0.48, h: lado * 0.48, src: srcIcone("seta", tema.escuro), recorte: "conter", rotacao: deitado ? 0 : 90 });
  const pxMarca = 38 * u * 0.9;
  const larguraMarca = Math.min(w * 0.5, limpar(c.brand.nome).length * 0.58 * pxMarca + 10 * u);
  m.bloco({ x: w - 60 * u - larguraMarca, y: h - 48 * u - pxMarca * 1.2, w: larguraMarca, h: pxMarca * 1.2, bloco: "marca", cor: tema.naPrimaria });
  faixaTopo(m, c, w);
  return { fundo: { tipo: "cor", cor: tema.papel }, camadas: m.camadas };
}

// ---------------------------------------------------------------- capa pelo viral de origem (Rodada 13)

/** A capa pelo plano do viral (src/lib/render/plano-capa.ts), o mesmo que a arte desenha. */
function capaViral(c: Ctx, plano: PlanoCapa): { fundo: Fundo; camadas: Camada[] } {
  const { tema, w, h } = c;
  const m = new Montador(w, h, c.vincular);
  const cheia = plano.foto && plano.foto.w >= w && plano.foto.h >= h;
  let fundo: Fundo = { tipo: "cor", cor: plano.cor };
  if (plano.foto && c.foto) {
    const foco = c.focoFoto ?? focoNaCaixa(c.fotoInfo, { w: plano.foto.w, h: plano.foto.h });
    if (cheia) {
      const v = plano.veu;
      fundo = {
        tipo: "imagem",
        src: c.foto,
        foco: foco ?? { x: 0.5, y: 0.5 },
        veu: v ? Math.min(0.85, v.alfa) : 0,
        corVeu: v?.cor ?? tema.escuro,
        ...(v && v.lado !== "inteiro" ? { degrade: { lado: v.lado, parada: v.parada } } : {}),
      };
    } else m.imagem({ ...plano.foto, src: c.foto, foco });
  }
  if (plano.faixaTopo) faixaTopo(m, c, plano.faixaTopo);
  for (const g of plano.grupos) {
    const { ys, yGrupo, hGrupo } = posicoesDoGrupo(g);
    const dx = g.cartao?.pad ?? 0;
    if (g.cartao) m.forma({ x: g.x, y: yGrupo, w: g.w, h: hGrupo, forma: "retangulo", cor: g.cartao.cor, raioPx: g.cartao.raio, sombra: { cor: "#000000", opacidade: 0.16, xPx: 0, yPx: 18 * c.u, desfoquePx: 48 * c.u } });
    g.itens.forEach((it, k) => {
      const x = g.x + dx + (g.centrado && it.tipo !== "bloco" ? Math.max(0, (g.w - it.w) / 2) : 0);
      const y = ys[k];
      if (it.tipo === "texto") {
        m.texto({
          x,
          y,
          w: it.w,
          texto: it.texto,
          fonte: it.fonte,
          peso: it.peso,
          px: it.fs,
          cor: it.cor,
          entrelinha: it.lh,
          larguraChar: it.lc,
          espacamentoPx: it.espacamento,
          alinhamento: it.alinhamento,
          destaque: it.destaque ? { trecho: it.destaque.trecho, cor: it.destaque.cor, estilo: it.destaque.estilo, naCor: it.destaque.naCor } : null,
          legenda: it.legenda,
          maiusculas: it.caixaAlta,
          vinculo: it.vinculo ? vincSe(c, it.texto, it.vinculo) : null,
        });
      } else if (it.tipo === "filete") {
        m.forma({ x, y, w: it.w, h: it.h, forma: "retangulo", cor: it.cor, raioPx: it.h / 2 });
      } else if (it.bloco === "autor") {
        autor(m, c, x, y, it.tamanho, it.cor, it.naPrimaria ? tema.naPrimaria : tema.primaria);
      } else if (it.bloco === "progresso") {
        progresso(m, c, y, it.cor, it.corSecundaria, x);
      } else {
        m.bloco({ x, y, w: it.w, h: it.h, bloco: "cabecalho-print", cor: it.cor, corSecundaria: it.corSecundaria });
      }
    });
  }
  return { fundo, camadas: m.camadas };
}

// ---------------------------------------------------------------- cena

/**
 * A cena de um post num modelo e tamanho, lâmina por lâmina. `foto` é a imagem da capa (URL pública ou midia:<id>).
 * Com o modelo do próprio post, as caixas de texto do gancho e dos slides levam vínculo; com outro modelo, o texto é
 * adaptado (como na arte) e sai sem vínculo, porque não corresponde mais aos campos do post.
 */
export function cenaDoModelo(post: PostGerado, brand: BrandProfile, template: TemplateId, tamanho?: Tamanho, foto?: string | null, opcoes: OpcoesModelo = {}): Cena {
  const daSequencia = templateDaSequencia(template, post);
  if (daSequencia !== template) { template = daSequencia; post = { ...post, template }; }
  const tam: Tamanho = tamanho ?? tamanhoPadrao(post.rede_principal, template === "capa-gancho", (post.viral_origem as { dna?: { quadro?: string } } | undefined)?.dna?.quadro);
  const { w, h } = TAMANHOS[tam];
  const u = Math.min(w, h) / 1080;
  const paisagem = w / h > 1.3;
  const slidesBase = post.slides.length ? post.slides : [{ titulo: post.gancho, texto: "" }];
  const mesmo = template === post.template;
  const slides = mesmo ? slidesBase : adaptarSlides({ ...post, slides: slidesBase }, template);
  const postModelo: PostGerado = { ...post, template, slides };
  // Rodada 14: com o DNA do viral de origem, a cena sai do mesmo diagrama que a arte pinta (estrutura do viral com a
  // identidade da marca), para o editor e a publicação mostrarem o mesmo que /api/render.
  const dna = dnaDoPost(postModelo);
  if (dna) return cenaDoDna({ post: postModelo, brand, template, dna, tamanho: tam, foto: foto ?? null, vincular: mesmo, cor: opcoes.cor ?? null, focoFoto: opcoes.focoFoto ?? null, fotoInfo: opcoes.fotoInfo ?? null });
  const c: Ctx = {
    post: postModelo,
    brand,
    tema: temaDaMarca(brand, opcoes.cor),
    w,
    h,
    u,
    pad: (paisagem ? 60 : 84) * u,
    paisagem,
    foto: foto ?? null,
    focoFoto: opcoes.focoFoto ?? null,
    fotoInfo: opcoes.fotoInfo ?? null,
    slides,
    vincular: mesmo,
    handle: handleDe(brand, post),
  };
  const total = Math.max(1, totalDeImagens(template, postModelo));
  // Rodada 13: com viral de origem, a capa segue o desenho dele (o mesmo plano da arte).
  const plano = planoDaCapaViral({ post: postModelo, template, tema: c.tema, w, h, foto: !!c.foto, rosto: !!(c.foto && c.fotoInfo?.rosto), nome: brand.nome, fontesCitacao: brand.paragrafos, dominio: dominioVisivel(brand) });
  const laminas: Lamina[] = [];
  for (let i = 0; i < total; i++) {
    const r =
      plano && i === 0 ? capaViral(c, plano)
      : template === "capa-gancho" ? capaGancho(c, Math.min(i, slides.length - 1))
      : template === "lista" ? lista(c, false)
      : template === "checklist" ? lista(c, true)
      : template === "citacao" ? citacao(c)
      : template === "dado-impacto" ? dadoImpacto(c)
      : template === "print-x" ? printX(c)
      : template === "bastidor" ? bastidor(c)
      : antesDepois(c);
    laminas.push({ id: `l${i + 1}`, fundo: r.fundo, camadas: r.camadas.slice(0, 40) });
  }
  return cenaSchema.parse({
    versao: 1,
    tamanho: tam,
    modelo: template,
    fontes: { titulo: familiaSegura(familiaDoTitulo(familiaSegura(brand.fontes?.titulo), opcoes.tom ?? "", brand.identidade)), corpo: familiaSegura(brand.fontes?.corpo) },
    laminas,
  });
}

/** Texto claro ou escuro sobre uma cor (o avatar sem logo). */
export function textoSobre(cor: string): string {
  return luminance(cor) > 0.45 ? "#121212" : "#ffffff";
}
