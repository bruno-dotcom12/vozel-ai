import { brandComEstilo, repertorioLigado, type EstiloDoLote } from "./repertorio-r21";
import { promises as fs } from "node:fs";
import path from "node:path";
import { familiaDoTitulo } from "./familia";
import { dnaDoPost, familiasDaPlanta, fontesDaPlanta, type MarcaDaPlanta, type PostDaPlanta } from "./planta";

export interface FonteCarregada {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700 | 800 | 900;
  style: "normal" | "italic";
  /** A família de verdade por trás do nome ("Titulo" e "Corpo" são apelidos). O Satori ignora; os testes conferem. */
  familia?: string;
}

// Fontes embutidas no repositório: garantem arte bonita sem internet (modo demo). Rodada 14: mais a lista curada dos
// títulos pelo DNA do viral (planta.ts, FONTES_CURADAS), todas do Google Fonts com licença OFL.
type PesoArquivo = 400 | 500 | 600 | 700 | 800 | 900;
export const FONTES_EMBUTIDAS: Record<string, Partial<Record<PesoArquivo, string>>> = {
  Inter: { 400: "Inter-400.ttf", 500: "Inter-500.ttf", 600: "Inter-600.ttf", 700: "Inter-700.ttf", 800: "Inter-800.ttf" },
  "Plus Jakarta Sans": { 400: "PlusJakartaSans-400.ttf", 800: "PlusJakartaSans-800.ttf" },
  "Space Grotesk": { 400: "SpaceGrotesk-400.ttf", 700: "SpaceGrotesk-700.ttf" },
  "DM Serif Display": { 400: "DMSerifDisplay-400.ttf" },
  "Bricolage Grotesque": { 800: "BricolageGrotesque-800.ttf" },
  Fraunces: { 800: "Fraunces-800.ttf" },
  Montserrat: { 400: "Montserrat-400.ttf", 500: "Montserrat-500.ttf", 600: "Montserrat-600.ttf", 700: "Montserrat-700.ttf", 800: "Montserrat-800.ttf", 900: "Montserrat-900.ttf" },
  Oswald: { 400: "Oswald-400.ttf", 500: "Oswald-500.ttf", 700: "Oswald-700.ttf" },
  Anton: { 400: "Anton-400.ttf" },
  Caveat: { 500: "Caveat-500.ttf", 700: "Caveat-700.ttf" },
  "Caveat Brush": { 400: "CaveatBrush-400.ttf" },
  "Courier Prime": { 400: "CourierPrime-400.ttf", 700: "CourierPrime-700.ttf" },
  "Source Serif 4": { 400: "SourceSerif4-400.ttf", 600: "SourceSerif4-600.ttf", 700: "SourceSerif4-700.ttf" },
  "Playfair Display": { 700: "PlayfairDisplay-700.ttf" },
  // Já estavam no repositório (marcas da banca): fonte de marca comum que não precisa ir ao Google (A10).
  Barlow: { 600: "Barlow-600.ttf", 700: "Barlow-700.ttf" },
  "DM Sans": { 400: "DMSans-400.ttf", 500: "DMSans-500.ttf" },
  Manrope: { 400: "Manrope-400.ttf", 600: "Manrope-600.ttf", 700: "Manrope-700.ttf" },
  Poppins: { 400: "Poppins-400.ttf", 600: "Poppins-600.ttf", 700: "Poppins-700.ttf" },
  Raleway: { 400: "Raleway-400.ttf", 500: "Raleway-500.ttf", 600: "Raleway-600.ttf" },
  Sora: { 600: "Sora-600.ttf", 700: "Sora-700.ttf", 800: "Sora-800.ttf" },
  "Space Mono": { 400: "SpaceMono-400.ttf", 700: "SpaceMono-700.ttf" },
  Syne: { 400: "Syne-400.ttf", 500: "Syne-500.ttf" },
  Unbounded: { 600: "Unbounded-600.ttf" },
  // Rodada 15: as fontes dos pares testados (planta.ts, PARES_DE_FONTE). A Newsreader é a instância de título (opsz 72).
  "Barlow Condensed": { 600: "BarlowCondensed-600.ttf", 700: "BarlowCondensed-700.ttf", 800: "BarlowCondensed-800.ttf" },
  "Schibsted Grotesk": { 700: "SchibstedGrotesk-700.ttf", 800: "SchibstedGrotesk-800.ttf" },
  "Instrument Sans": { 400: "InstrumentSans-400.ttf", 500: "InstrumentSans-500.ttf", 600: "InstrumentSans-600.ttf" },
  "Instrument Serif": { 400: "InstrumentSerif-400.ttf" },
  Newsreader: { 500: "Newsreader-500.ttf" },
  // R15C (pares do 04 e fontes das referências do Bruno): cor chapada e cartaz condensado.
  "Archivo Black": { 400: "ArchivoBlack-400.ttf" },
  "Bebas Neue": { 400: "BebasNeue-400.ttf" },
};
// A licença OFL de cada família embutida mora em assets/fonts/LICENCAS/<Familia sem espaço>-OFL.txt (a OFL pede a
// licença junto quando a fonte é redistribuída).

const DIR = path.join(process.cwd(), "assets", "fonts");
/**
 * Fontes carregadas, por família e peso. Teto pequeno (LRU): a cena pode pedir famílias diferentes, e o cache não
 * pode crescer sem limite numa instância que fica de pé.
 */
export const MAX_FONTES_EM_CACHE = 48;
const cache = new Map<string, Promise<ArrayBuffer | null>>();
/**
 * Falha guardada (família e peso que não carregaram: peso que a família não tem, Google fora): nada de ir ao Google a
 * cada lâmina e esperar até 4 s antes de cair na reserva (auditoria A10). Tenta de novo depois de alguns minutos.
 */
export const FALHA_DE_FONTE_MS = 10 * 60_000;
const falhas = new Map<string, number>();

const toAB = (b: Buffer): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function daPasta(familia: string, peso: number): Promise<ArrayBuffer | null> {
  const arq = FONTES_EMBUTIDAS[familia]?.[peso as PesoArquivo];
  if (!arq) return null;
  try {
    return toAB(await fs.readFile(path.join(DIR, arq)));
  } catch {
    return null;
  }
}

/** Baixa o TTF de uma família do Google Fonts. Sem user-agent moderno, o Google devolve truetype. */
export async function baixarGoogleFont(familia: string, peso: number, italico = false): Promise<ArrayBuffer | null> {
  const eixo = italico ? `ital,wght@1,${peso}` : `wght@${peso}`;
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(familia).replace(/%20/g, "+")}:${eixo}`;
  try {
    const css = await (await fetch(url, { signal: AbortSignal.timeout(4000) })).text();
    const src = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/)?.[1];
    if (!src) return null;
    const res = await fetch(src, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

function carregar(familia: string, peso: number, italico = false): Promise<ArrayBuffer | null> {
  const k = `${familia}@${peso}${italico ? "i" : ""}`;
  const falhou = falhas.get(k);
  if (falhou !== undefined) {
    if (Date.now() - falhou < FALHA_DE_FONTE_MS) return Promise.resolve(null);
    falhas.delete(k);
  }
  const guardada = cache.get(k);
  if (guardada) {
    // Usada agora: vai para o fim da fila (a mais antiga sai primeiro quando passar do teto).
    cache.delete(k);
    cache.set(k, guardada);
    return guardada;
  }
  while (cache.size >= MAX_FONTES_EM_CACHE) cache.delete(cache.keys().next().value!);
  const nova = (async () => (italico ? null : await daPasta(familia, peso)) ?? (await baixarGoogleFont(familia, peso, italico)))().then((r) => {
    if (!r) {
      cache.delete(k);
      if (falhas.size >= 200) falhas.delete(falhas.keys().next().value!);
      falhas.set(k, Date.now()); // não tenta de novo por alguns minutos
    }
    return r;
  });
  cache.set(k, nova);
  return nova;
}

/** Quantas fontes estão no cache agora (testes). */
export const fontesEmCache = () => cache.size;
/** Esquece as falhas guardadas (testes). */
export const esquecerFalhasDeFonte = () => falhas.clear();

async function primeiroQueCarrega(familia: string, pesos: number[]) {
  for (const p of pesos) {
    const data = await carregar(familia, p);
    if (data) return { data, peso: p };
  }
  return null;
}

// A escolha da fonte do título mora em familia.ts (puro, sem Node), para o editor usar no navegador.
export { familiaDoTitulo } from "./familia";

/**
 * Monta a lista de fontes para o Satori com os nomes "Titulo" e "Corpo".
 * Se a fonte da marca não carregar, cai para Inter embutida.
 */
/**
 * Os pesos a tentar no negrito do corpo (auditoria curta, R16): família da pasta, o negrito embutido mais perto de 700
 * (sem nenhum, lista vazia: o regular dela faz o papel, sem ida ao Google); família fora da pasta, só o 700 do Google, uma
 * vez (antes eram 700, 600 e 800, um depois do outro, com o cache frio).
 */
function pesosDoNegrito(familia: string): number[] {
  const chave = Object.keys(FONTES_EMBUTIDAS).find((k) => k.toLowerCase() === familia.trim().toLowerCase());
  if (!chave) return [700];
  return ([700, 600, 800] as const).filter((p) => FONTES_EMBUTIDAS[chave][p]).slice(0, 1);
}

export async function fontesDaMarca(titulo: string, corpo: string, tom = "", identidade?: { fonte_titulo?: string } | null): Promise<FonteCarregada[]> {
  const familiaT = familiaDoTitulo(titulo, tom, identidade);
  const negrito = pesosDoNegrito(corpo);
  const [t, c, cForte, fbTitulo, fbCorpo] = await Promise.all([
    primeiroQueCarrega(familiaT, [800, 700, 900, 600, 400]),
    primeiroQueCarrega(corpo, [400, 500]),
    negrito.length ? primeiroQueCarrega(corpo, negrito) : Promise.resolve(null),
    carregar("Inter", 800),
    carregar("Inter", 400),
  ]);
  // A Inter 700 só quando o corpo não carregou (ela é a reserva do negrito, não mais uma fonte em toda arte).
  const fbCorpoForte = c ? null : await carregar("Inter", 700);
  const out: FonteCarregada[] = [];
  const tituloData = t?.data ?? fbTitulo;
  const corpoData = c?.data ?? fbCorpo;
  if (tituloData) out.push({ name: "Titulo", data: tituloData, weight: 800, style: "normal", familia: t ? familiaT : "Inter" });
  if (corpoData) out.push({ name: "Corpo", data: corpoData, weight: 400, style: "normal", familia: c ? corpo : "Inter" });
  // Corpo em negrito (o grifo no meio da frase, nome, rótulos): o negrito da MESMA família do corpo. R16 (Bruno, 06/10,
  // imobiliário: "fontes mudando ao longo dos posts"): antes era o arquivo do título, e a palavra grifada trocava de letra
  // no meio da frase. Sem negrito na família do corpo, o regular dela (o grifo segue marcado pela cor ou pela faixa).
  const forte = c ? (cForte ? { data: cForte.data, familia: corpo } : { data: c.data, familia: corpo }) : fbCorpoForte ? { data: fbCorpoForte, familia: "Inter" } : corpoData ? { data: corpoData, familia: "Inter" } : null;
  if (forte) out.push({ name: "Corpo", data: forte.data, weight: 700, style: "normal", familia: forte.familia });
  return out;
}

/** Uma família com os pesos (e o itálico) que a cena usa. */
export interface FonteDaCena {
  familia: string;
  pesos: number[];
  italico?: boolean;
  /** Família que entra (com o nome desta) se esta não carregar: o título do par da fonte da marca (R15). */
  reserva?: string;
}

/**
 * Fontes para desenhar uma cena no Satori, registradas com o nome da própria família (é o que o LaminaCena escreve
 * em fontFamily). Peso que não existe na família vira o mais próximo que carregar; família que não carrega cai para
 * a Inter embutida com o mesmo nome, para o Satori nunca ficar sem a fonte pedida.
 */
export async function fontesDaCena(familias: FonteDaCena[]): Promise<FonteCarregada[]> {
  const out: FonteCarregada[] = [];
  const pesoValido = (p: number): FonteCarregada["weight"] => ([400, 500, 600, 700, 800, 900].includes(p) ? (p as FonteCarregada["weight"]) : 400);
  await Promise.all(
    familias.map(async ({ familia, pesos, italico, reserva }) => {
      for (const peso of [...new Set(pesos)]) {
        const ordem = [peso, ...[800, 700, 600, 500, 400, 900].filter((x) => x !== peso).sort((a, b) => Math.abs(a - peso) - Math.abs(b - peso))];
        const achado =
          (await primeiroQueCarrega(familia, ordem).then((a) => a && { ...a, de: familia })) ??
          (reserva ? await primeiroQueCarrega(reserva, ordem).then((a) => a && { ...a, de: reserva }) : null) ??
          (await primeiroQueCarrega("Inter", peso >= 600 ? [800, 400] : [400, 800]).then((a) => a && { ...a, de: "Inter" }));
        if (achado) out.push({ name: familia, data: achado.data, weight: pesoValido(peso), style: "normal", familia: achado.de });
        if (italico) {
          const it = await carregar(familia, peso, true).catch(() => null);
          if (it) out.push({ name: familia, data: it, weight: pesoValido(peso), style: "italic" as FonteCarregada["style"] });
        }
      }
    }),
  );
  return out;
}

/**
 * Rodada 14: as fontes da arte de um post. Sem DNA, as da marca ("Titulo" e "Corpo", o desenho de antes). Com o DNA do
 * viral de origem, só as famílias da planta (título curado no estilo do viral ou o da marca, corpo da marca, fonte de
 * sistema dos prints) registradas pelo nome: o desenho pelo DNA não usa "Titulo"/"Corpo", e carregar as duas era passar
 * fontes à toa ao Satori em toda lâmina (A10). Quem desenha a arte (rota, PDF, scripts) chama esta e não precisa saber
 * do DNA.
 */
export async function fontesDaArte(post: Pick<PostDaPlanta, "template" | "viral_origem"> & { estilo_lote?: EstiloDoLote }, brand0: MarcaDaPlanta, tom = ""): Promise<FonteCarregada[]> {
  // R21 (repertório visual): a fonte de apoio do look do post (o título da marca não muda).
  const brand = repertorioLigado() && post.estilo_lote ? (brandComEstilo(brand0 as never, post.estilo_lote) as unknown as MarcaDaPlanta) : brand0;
  const dna = dnaDoPost(post);
  if (!dna) return fontesDaMarca(brand.fontes?.titulo ?? "Inter", brand.fontes?.corpo ?? "Inter", tom, (brand as { identidade?: { fonte_titulo?: string } }).identidade);
  return fontesDaCena(familiasDaPlanta({ fontes: fontesDaPlanta(dna, brand) }));
}
