// Rodada 14: a cena do editor (src/lib/editor/cena.ts) de um post com DNA, feita do MESMO diagrama que a arte pinta
// (pecas/lamina.ts). Assim o editor e a publicação (que desenha a cena) mostram a estrutura do viral, e não o desenho
// antigo. Caixa vira forma, imagem vira imagem (ou o fundo, quando sangra a lâmina), texto vira caixa de texto ligada
// ao campo do post, e os traços (logo do X, selo, silhueta, setas, ícones) viram os arquivos equivalentes de public/.
// O que a cena não tem fica no mais próximo: degradê vira véu da foto ou cor chapada, sombra de texto some, e o grifo
// "negrito" e "círculo" usam os estilos que a cena aceita. Puro (sem Node, sem React): roda no servidor e no navegador.
import { luminance } from "@/lib/color";
import { cenaSchema, LARGURA_REFERENCIA, MAX_CAMADAS, srcImagemSchema, type Camada, type Cena, type Fundo, type Lamina, type Vinculo } from "@/lib/editor/cena";
import type { DnaVisual } from "@/lib/radar/dna-contrato";
import type { BrandProfile, PostGerado, TemplateId } from "@/lib/types";
import { focoDoRecorte } from "@/lib/midias/contrato";
import { ehFio, fotoEscolhidaDaLamina, fotoGeradaDaLamina, marcaDoBrand, plantaDoPost, type Planta, type PostDaPlanta } from "../planta";
import type { FotoInfoArte } from "../templates";
import { TAMANHOS, type Tamanho } from "../tema";
import type { Diagrama, Elemento, TextoDesenho } from "./diagrama";
import { medidasDaImagem } from "../medidas-imagem";
import { comCorpoUnico, diagramaDaLamina } from "./lamina";

export interface EntradaCenaDna {
  post: PostGerado & Pick<PostDaPlanta, "autor" | "fotos_laminas">;
  brand: BrandProfile;
  template: TemplateId;
  dna: DnaVisual;
  tamanho: Tamanho;
  /** Imagem da capa (URL pública ou midia:<id>). */
  foto?: string | null;
  /** Liga as caixas de texto aos campos do post (só quando o modelo é o do próprio post). */
  vincular: boolean;
  /** Cor primária trocada pelo founder no cartão. */
  cor?: string | null;
  /** Foco já calculado da capa escolhida (0 a 1); vale no lugar do cálculo pelo rosto. */
  focoFoto?: { x: number; y: number } | null;
  /** Medidas e rosto da capa escolhida (foto da biblioteca): o recorte de cada caixa segue o rosto, como na arte. */
  fotoInfo?: FotoInfoArte | null;
}

const fr = (v: number, d: number) => Math.round((v / d) * 10000) / 10000;
const valida = (s: string | null | undefined): s is string => !!s && srcImagemSchema.safeParse(s).success;

/** "rgba(r, g, b, a)" em hex e opacidade. */
function rgba(cor: string): { hex: string; alfa: number } | null {
  const m = cor.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/);
  if (!m) return null;
  const h = (n: string) => Number(n).toString(16).padStart(2, "0");
  return { hex: `#${h(m[1])}${h(m[2])}${h(m[3])}`, alfa: m[4] === undefined ? 1 : Number(m[4]) };
}

/**
 * As imagens da cena por chave do diagrama (só as que a cena aceita: https, /public ou midia:). Mesma precedência da
 * arte (A3/A4): a capa escolhida (`foto`) e a foto real escolhida para a lâmina (`visual.foto`) ganham da gerada
 * (`fotos_laminas`), que só preenche onde o founder não escolheu.
 */
export function srcsDaCena(e: Pick<EntradaCenaDna, "post" | "brand" | "foto">): Record<string, string> {
  const out: Record<string, string> = {};
  const n = Math.max(e.post.slides.length, ...Object.keys(e.post.fotos_laminas ?? {}).map((k) => (/^\d+$/.test(k) ? Number(k) + 1 : 0)));
  for (let i = 0; i < Math.min(n, 20); i++) {
    const src = [i === 0 ? e.foto : null, fotoEscolhidaDaLamina(e.post, i), fotoGeradaDaLamina(e.post as PostDaPlanta, i)].find(valida);
    if (src) out[`lamina:${i}`] = src;
  }
  if (valida(e.post.autor?.foto)) out.autor = e.post.autor!.foto!;
  if (valida(e.brand.logo)) out.logo = e.brand.logo!;
  return out;
}

const claro = (cor: string) => luminance(cor) > 0.5;

/** O arquivo de public/ que faz o papel do traço. */
function srcDoTraco(e: Extract<Elemento, { tipo: "svg" }>): string | null {
  const n = e.nome;
  if (n === "x") return `/r14/x-${claro(e.cor) ? "claro" : "escuro"}.svg`;
  // O menu de três pontos do print (R15, volta final: no lugar do logo do X). Pontos claros vão no fundo escuro.
  if (n === "menu") return `/r15/menu-${claro(e.cor) ? "claro" : "escuro"}.svg`;
  if (n === "selo") return "/r14/selo.svg";
  if (n === "silhueta") return `/r14/silhueta-${claro(e.cor) ? "claro" : "escuro"}.svg`;
  if (n === "tiques") return "/r14/tiques.svg";
  if (n === "voltar") return `/r14/voltar-${claro(e.cor) ? "claro" : "escuro"}.svg`;
  if (n === "seta") return `/icones-slide/seta-${claro(e.cor) ? "branco" : "escuro"}.svg`;
  if (n.startsWith("icone:")) return `/icones-slide/${n.slice(6)}-${claro(e.cor) ? "branco" : "escuro"}.svg`;
  return null;
}

/** Vínculo só quando o texto da caixa está no campo do post. */
function vinculoSe(post: PostGerado, t: TextoDesenho): string | null {
  if (!t.vinculo) return null;
  const [, k, campo] = t.vinculo.split(".");
  const valor = t.vinculo === "gancho" ? post.gancho : (post.slides[Number(k)]?.[campo as "titulo" | "texto"] ?? "");
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  return t.original && norm(valor).includes(norm(t.original).slice(0, 40)) ? t.vinculo : null;
}

/** Foco de uma imagem da cena: já calculado, ou as medidas e o rosto para calcular pela caixa. */
export type FocosDaCena = Record<string, { x: number; y: number } | FotoInfoArte>;

/** Uma lâmina do diagrama em camadas da cena. */
export function laminaDaCena(d: Diagrama, pl: Planta, srcs: Record<string, string>, i: number, post: PostGerado, vincular: boolean, focos: FocosDaCena = {}): Lamina {
  const { w: W, h: H } = d;
  const ref = (px: number) => Math.round(((px * LARGURA_REFERENCIA) / W) * 10) / 10;
  let n = 0;
  const base = (e: { x: number; y: number; w: number; h: number }, prefixo: string) => ({
    id: `${prefixo}${++n}`,
    x: fr(e.x, W),
    y: fr(e.y, H),
    w: Math.max(0.02, Math.min(2, fr(e.w, W))),
    h: Math.max(0, Math.min(2, fr(e.h, H))),
    rotacao: 0,
    opacidade: 1,
    travada: false,
  });
  const cheia = (e: { x: number; y: number; w: number; h: number }) => e.x <= 0.5 && e.y <= 0.5 && e.w >= W - 1 && e.h >= H - 1;
  let fundo: Fundo = { tipo: "cor", cor: /^#[0-9a-f]{6}$/i.test(d.fundo) ? d.fundo : "#ffffff" };
  const camadas: Camada[] = [];
  d.elementos.forEach((e, k) => {
    if (e.tipo === "caixa") {
      if (k === 0 && cheia(e)) return; // o fundo da lâmina
      if (e.degrade && cheia(e) && fundo.tipo === "imagem" && e.degrade.includes("rgba(0,0,0")) {
        // Véu da foto: degradê do lado do texto, ou véu leve na foto inteira.
        const lado = e.degrade.includes("to top") ? "base" : e.degrade.includes("to bottom") ? "topo" : null;
        fundo = { ...fundo, veu: lado ? 0.62 : 0.38, corVeu: "#000000", ...(lado ? { degrade: { lado, parada: 0.38 } } : {}) };
        return;
      }
      const cores = e.degrade ? [...e.degrade.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0]) : [];
      const solida = e.cor ? (rgba(e.cor) ?? (/^#[0-9a-f]{6}$/i.test(e.cor) ? { hex: e.cor, alfa: 1 } : null)) : cores.length ? { hex: cores[cores.length - 1], alfa: 1 } : null;
      if (!solida) return;
      if (k <= 1 && cheia(e) && solida.alfa === 1) {
        fundo = { tipo: "cor", cor: solida.hex };
        return;
      }
      const menor = Math.max(1, Math.min(e.w, e.h));
      camadas.push({
        ...base(e, "f"),
        tipo: "forma",
        forma: e.raio && e.raio >= menor / 2 - 0.5 && Math.abs(e.w - e.h) < 1 ? "circulo" : "retangulo",
        cor: solida.hex,
        opacidade: solida.alfa,
        raio: e.raio ? Math.min(0.5, Math.round((e.raio / menor) * 1000) / 1000) : 0,
        borda: e.borda ? { cor: e.borda.cor, largura: Math.min(40, ref(e.borda.largura)) } : null,
        sombra: e.sombra ? { cor: "#000000", opacidade: 0.16, x: 0, y: ref(8), desfoque: ref(26) } : null,
      });
      return;
    }
    if (e.tipo === "imagem") {
      const src = srcs[e.chave];
      if (!src) return;
      const f = focos[e.chave];
      const calculado = f ? ("x" in f ? f : focoDoRecorte({ w: f.largura, h: f.altura }, f, { w: e.w, h: e.h })) : null;
      const [fx, fy] = calculado ? [calculado.x, calculado.y] : (e.foco ?? "50% 50%").split(" ").map((v) => Math.max(0, Math.min(1, parseFloat(v) / 100)));
      if (cheia(e) && camadas.length === 0 && fundo.tipo === "cor") {
        fundo = { tipo: "imagem", src, foco: { x: fx, y: fy }, veu: 0, corVeu: "#000000" };
        return;
      }
      const menor = Math.max(1, Math.min(e.w, e.h));
      camadas.push({ ...base(e, "i"), tipo: "imagem", src, recorte: e.ajuste === "contain" ? "conter" : "cobrir", foco: { x: fx, y: fy }, raio: e.raio ? Math.min(0.5, Math.round((e.raio / menor) * 1000) / 1000) : 0, logo: e.chave === "logo" });
      return;
    }
    if (e.tipo === "svg") {
      if (e.nome === "aspas") {
        camadas.push({ ...base(e, "t"), tipo: "texto", texto: "“", fonte: "titulo", tamanho: Math.max(8, Math.min(400, ref(e.h * 1.5))), peso: 800, italico: false, cor: e.cor, alinhamento: "esquerda", entrelinha: 0.8, espacamento: 0, maiusculas: false, riscado: false, destaque: null, fundo: null, vinculo: null });
        return;
      }
      const src = srcDoTraco(e);
      if (src) camadas.push({ ...base(e, "i"), tipo: "imagem", src, recorte: "conter", foco: { x: 0.5, y: 0.5 }, raio: 0, logo: true });
      return;
    }
    // Texto.
    const t = e;
    const fonte = t.familia === pl.fontes.titulo.familia ? "titulo" : t.familia === pl.fontes.corpo.familia ? "corpo" : t.familia;
    const peso = t.peso >= 800 ? 800 : t.peso >= 600 ? 700 : t.peso >= 500 ? 500 : 400;
    const g = t.grifo;
    const destaque = g ? { trecho: g.trecho.slice(0, 160), cor: g.cor, estilo: g.estilo, naCor: g.naCor } : null;
    const vinculo = vincular ? vinculoSe(post, t) : null;
    camadas.push({
      ...base(t, "t"),
      tipo: "texto",
      texto: (t.caixaAlta ? t.original : t.paragrafos.join("\n")).slice(0, 1200),
      fonte,
      tamanho: Math.max(8, Math.min(400, ref(t.fs))),
      peso,
      italico: false,
      cor: t.cor,
      alinhamento: t.alinhamento,
      entrelinha: Math.max(0.7, Math.min(2.5, t.lh)),
      espacamento: Math.max(-0.1, Math.min(0.5, Math.round((t.espacamento / t.fs) * 1000) / 1000)),
      maiusculas: t.caixaAlta,
      riscado: false,
      destaque,
      fundo: null,
      vinculo: vinculo as Vinculo | null,
    });
  });
  return { id: `l${i + 1}`, fundo, camadas: camadas.slice(0, MAX_CAMADAS) };
}

/** A cena inteira do post pelo DNA. */
export function cenaDoDna(e: EntradaCenaDna): Cena {
  const { w, h } = TAMANHOS[e.tamanho];
  const srcs = srcsDaCena(e);
  const brand = e.cor ? { ...e.brand, paleta: { ...e.brand.paleta, primaria: e.cor } } : e.brand;
  // O foco da capa escolhida (rosto inteiro, como na arte); as outras imagens ficam no foco do diagrama.
  const focos: FocosDaCena = valida(e.foto) ? (e.focoFoto ? { "lamina:0": e.focoFoto } : e.fotoInfo ? { "lamina:0": e.fotoInfo } : {}) : {};
  // As medidas da foto, como a arte final (auditoria R15, item 10): a da capa escolhida pela biblioteca (fotoInfo) e a
  // que já vem em data URI; a foto pequena demais sai da foto cheia aqui também, e o editor mostra o mesmo que o PNG.
  const medidasDaFoto = (i: number) => {
    if (i === 0 && valida(e.foto) && e.fotoInfo) return { w: e.fotoInfo.largura, h: e.fotoInfo.altura };
    return medidasDaImagem(srcs[`lamina:${i}`] ?? null);
  };
  // O corpo único do carrossel (R15), o mesmo da arte.
  const planta = comCorpoUnico(plantaDoPost({ ...e.post, template: e.template } as PostDaPlanta, e.dna, marcaDoBrand(brand as unknown as Parameters<typeof marcaDoBrand>[0], e.post.rede_principal, !!srcs.logo), { temFoto: (i) => !!srcs[`lamina:${i}`], medidasDaFoto, rostoDaFoto: (i) => (i === 0 && valida(e.foto) && e.fotoInfo?.rosto ? e.fotoInfo.rosto : null) }), w, h, { tem: (k) => !!srcs[k] });
  const total = e.template === "capa-gancho" || ehFio({ ...e.post, template: e.template }) ? Math.max(1, e.post.slides.length) : 1;
  const laminas: Lamina[] = [];
  for (let i = 0; i < Math.min(total, 10); i++) {
    const d = diagramaDaLamina(planta, i, w, h, { tem: (k) => !!srcs[k] });
    laminas.push(laminaDaCena(d, planta, srcs, i, e.post, e.vincular, focos));
  }
  return cenaSchema.parse({ versao: 1, tamanho: e.tamanho, modelo: e.template, fontes: { titulo: planta.fontes.titulo.familia, corpo: planta.fontes.corpo.familia }, laminas });
}
