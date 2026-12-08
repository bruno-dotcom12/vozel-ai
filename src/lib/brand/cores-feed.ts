// Rodada 13: cores da marca tiradas das imagens do feed do Instagram, sem IA (sharp). Vale para a marca com Instagram e
// sem paleta do site: quem não tem site (onboarding "Não tenho site") e o site que não mostrou cor nenhuma. Antes,
// essas marcas caíam numa paleta só ("todos estão com a mesma paleta", nota do Bruno). Só servidor (sharp e rede).
import sharp from "sharp";
import { colorDistance, hexToRgb, isNeutral, luminance, rgbToHex, rgbToHsl } from "@/lib/color";
import { fetchLimited, type Buscar } from "./fetch";

export interface CorDoFeed {
  hex: string;
  /** Fração das imagens que a cor ocupa (cada imagem pesa igual). */
  peso: number;
}

/** Lado da miniatura que a conta lê: pouco pixel basta para a cor dominante. */
const LADO = 48;

/**
 * Cores de cada imagem em baldes de 16 tons por canal (a média do balde, não o canto do cubo), somadas com o mesmo
 * peso por imagem. Imagem que não abre fica de fora.
 */
export async function coresDeImagens(imagens: Buffer[]): Promise<CorDoFeed[]> {
  const baldes = new Map<number, { r: number; g: number; b: number; n: number; peso: number }>();
  let validas = 0;
  for (const img of imagens) {
    let px: Buffer;
    try {
      px = await sharp(img).resize(LADO, LADO, { fit: "cover" }).removeAlpha().raw().toBuffer();
    } catch {
      continue;
    }
    validas++;
    const total = px.length / 3;
    for (let i = 0; i < px.length; i += 3) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const balde = baldes.get(k) ?? { r: 0, g: 0, b: 0, n: 0, peso: 0 };
      balde.r += r;
      balde.g += g;
      balde.b += b;
      balde.n++;
      balde.peso += 1 / total;
      baldes.set(k, balde);
    }
  }
  if (!validas) return [];
  return [...baldes.values()]
    .map((c) => ({ hex: rgbToHex({ r: Math.round(c.r / c.n), g: Math.round(c.g / c.n), b: Math.round(c.b / c.n) }), peso: c.peso / validas }))
    .sort((a, b) => b.peso - a.peso);
}

/** Cor com corpo: nem neutra (branco, preto, cinza) nem quase branca. */
const comCorpo = (hex: string) => !isNeutral(hex) && luminance(hex) > 0.015 && luminance(hex) < 0.8;

/**
 * Paleta da marca pelo feed: a cor viva que mais aparece (primária) e até duas outras bem diferentes dela. Tons
 * parecidos se juntam antes da escolha. Feed só de neutros, ou cor viva rara demais (menos de 3% das imagens): null,
 * e a marca fica com a paleta do nicho.
 */
export function paletaDoFeed(cores: CorDoFeed[]): string[] | null {
  const grupos: { hex: string; peso: number }[] = [];
  for (const c of cores.filter((x) => comCorpo(x.hex))) {
    const perto = grupos.find((g) => colorDistance(g.hex, c.hex) < 48);
    if (perto) perto.peso += c.peso;
    else grupos.push({ ...c });
  }
  grupos.sort((a, b) => b.peso - a.peso);
  const fortes = grupos.filter((g) => g.peso >= 0.03);
  if (!fortes.length) return null;
  const escolhidas = [fortes[0].hex];
  for (const g of fortes.slice(1)) {
    if (escolhidas.length >= 3) break;
    if (escolhidas.every((e) => colorDistance(e, g.hex) > 80)) escolhidas.push(g.hex);
  }
  return escolhidas;
}

/** Baixa as imagens (até 6, leves) e devolve a paleta do feed; qualquer falha vira null. */
export async function coresDoFeed(urls: (string | null | undefined)[], buscar: Buscar = fetchLimited): Promise<string[] | null> {
  const validas = urls.filter((u): u is string => !!u && /^https:\/\//.test(u)).slice(0, 6);
  if (!validas.length) return null;
  const baixadas = await Promise.allSettled(validas.map((u) => buscar(u, { timeoutMs: 5000, maxBytes: 2_500_000, accept: "image/*" })));
  const imagens = baixadas.flatMap((r) => (r.status === "fulfilled" && r.value.body.length > 100 ? [r.value.body] : []));
  if (!imagens.length) return null;
  return paletaDoFeed(await coresDeImagens(imagens));
}

/**
 * Tom de pele (e de cenário quente parecido): matiz laranja-avermelhado, saturação e luz médias. Em foto de pessoa
 * é a cor que mais aparece e não é a da marca. Só vale para cor tirada de foto, nunca do CSS ou do logo.
 */
export function tomDePele(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const { h, s, l } = rgbToHsl(rgb);
  return h >= 8 && h <= 42 && s >= 0.18 && s <= 0.62 && l >= 0.3 && l <= 0.82;
}

/**
 * A foto de perfil é um logo (poucas cores chapadas, com uma cor viva que ocupa boa parte) e não uma foto de pessoa
 * ou de cenário. Logo manda na cor da marca; foto não.
 */
export function fotoEhMarca(cores: CorDoFeed[]): boolean {
  if (!cores.length) return false;
  const top3 = cores.slice(0, 3).reduce((s, c) => s + c.peso, 0);
  const viva = cores.some((c) => comCorpo(c.hex) && !tomDePele(c.hex) && c.peso >= 0.12);
  return top3 >= 0.55 && viva;
}

/** Cores de foto sem tom de pele: o que sobra é roupa, objeto, fundo pintado, arte do post. */
export function semPele(cores: CorDoFeed[]): CorDoFeed[] {
  return cores.filter((c) => !tomDePele(c.hex));
}
