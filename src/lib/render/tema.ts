import { primariaNaArte, primariaLegivel, faixaDaPrimaria } from "./primaria";
import { bestTextOn, colorDistance, contrastRatio, ensureContrast, luminance, mix, parseColor } from "@/lib/color";
import type { BrandProfile, Rede } from "@/lib/types";

export const TAMANHOS = {
  feed: { w: 1080, h: 1350, nome: "Instagram e Facebook (1080x1350)" },
  quadrado: { w: 1080, h: 1080, nome: "Quadrado (1080x1080)" },
  linkedin: { w: 1200, h: 627, nome: "LinkedIn (1200x627)" },
  x: { w: 1600, h: 900, nome: "X (1600x900)" },
} as const;

export type Tamanho = keyof typeof TAMANHOS;

/**
 * Rodada 14: com o DNA do viral, o quadro é o do viral (o print de tweet 4:5 do viral não vira paisagem só porque o post
 * vai para o LinkedIn: LinkedIn e X aceitam imagem vertical). Sem DNA, o tamanho pela rede, como antes.
 */
export function tamanhoPadrao(rede: Rede, carrossel: boolean, quadro?: string | null): Tamanho {
  if (quadro === "4:5" || quadro === "9:16") return "feed";
  if (quadro === "1:1") return "quadrado";
  if (carrossel) return "feed"; // carrossel de LinkedIn também é vertical (documento)
  if (rede === "linkedin") return "linkedin";
  if (rede === "x") return "x";
  return "feed";
}

export interface Tema {
  /** P0-C: título na primária exata quando ela lê no papel. Ausente com chave desligada. */
  tituloNoPapel?: string;
  primaria: string;
  naPrimaria: string; // texto sobre a primária
  destaqueNaPrimaria: string;
  claro: string; // fundo claro levemente tingido
  tintaNoClaro: string; // texto principal no fundo claro
  mutedNoClaro: string;
  primariaNoClaro: string; // primária legível sobre o claro
  escuro: string;
  naEscuro: string;
  destaqueNoEscuro: string;
  secundaria: string;
  naSecundaria: string;
  papel: string; // fundo "papel" do estilo creator, levemente quente e tingido da marca
  tintaNoPapel: string;
  mutedNoPapel: string;
  primariaNoPapel: string; // primária legível no papel (números, aspas)
  marcaTexto: string; // cor clara atrás do trecho de destaque do título
  mutedNaPrimaria: string; // texto de apoio sobre a primária (capa e chamada final)
  marcaNaPrimaria: string; // marca-texto do título quando o fundo é a primária
  /** R15B: a cor do elemento de assinatura no papel (faixa, pontos, número, fio, canto), pela identidade da marca. */
  assinatura: string;
}

/** Deriva um tema legível da paleta da marca. Todo par texto/fundo passa por checagem de contraste. */
export function temaDaMarca(brand: BrandProfile, corOverride?: string | null): Tema {
  const pal = brand.paleta;
  const primaria = (corOverride && parseColor(corOverride)) || pal.primaria;
  const secundaria = pal.secundaria;
  const destaque = pal.destaque;
  const tinta = luminance(pal.texto) < 0.08 ? pal.texto : "#121212";

  const claroBase = luminance(pal.fundo) > 0.85 ? pal.fundo : "#ffffff";
  const claro = mix(claroBase, primaria, 0.05);
  // Escuro puxado para a marca, sem perder o contraste com o texto branco.
  const escuro = ensureContrast(luminance(tinta) < 0.03 ? mix(tinta, primaria, 0.22) : "#111014", "#ffffff", 12);

  const naPrimaria = bestTextOn(primaria, ["#ffffff", tinta]);
  const destaqueNaPrimaria = [secundaria, destaque].find((c) => contrastRatio(c, primaria) >= 3) ?? naPrimaria;

  // Papel no tom da marca: o fundo claro do site (quando tem cor) ou branco, tingido pela primária o bastante
  // para cada marca ter o seu papel, e não um creme igual para todas.
  const fundoSite = luminance(pal.fundo) > 0.85 ? pal.fundo : "#ffffff";
  // R15B (identidade visual por marca): a marca de base escura tem o "papel" escuro puxado para a cor dela, com a tinta
  // clara. Todo par texto/fundo continua passando pela checagem de contraste.
  const baseEscura = brand.identidade?.base === "escuro";
  const papel = baseEscura ? ensureContrast(mix("#121214", primaria, 0.16), "#ffffff", 13) : mix(fundoSite, primaria, 0.09);
  const tintaNoPapel = baseEscura ? ensureContrast(mix("#ffffff", primaria, 0.04), papel, 12) : ensureContrast(tinta, papel, 7);
  // Marca-texto: a primária clareada até o texto escuro ficar legível por cima dela (na base escura, escurecida até o
  // texto claro ficar legível).
  const rumo = baseEscura ? "#000000" : "#ffffff";
  let marcaTexto = mix(primaria, rumo, baseEscura ? 0.35 : 0.55);
  for (let k = 0; k < 8 && contrastRatio(tintaNoPapel, marcaTexto) < 4.5; k++) marcaTexto = mix(marcaTexto, rumo, 0.25);

  // Marca-texto sobre a primária: a secundária ou o destaque, se o texto continuar legível e a cor se destacar
  // do fundo; senão, a própria primária mais escura (texto claro) ou mais clara (texto escuro).
  const marcaNaPrimaria =
    [secundaria, destaque].find((c) => contrastRatio(naPrimaria, c) >= 4.5 && colorDistance(c, primaria) > 80) ??
    (() => {
      let m = mix(primaria, naPrimaria === "#ffffff" ? "#000000" : "#ffffff", 0.3);
      for (let k = 0; k < 6 && contrastRatio(naPrimaria, m) < 4.5; k++) m = mix(m, naPrimaria === "#ffffff" ? "#000000" : "#ffffff", 0.2);
      return m;
    })();

  return {
    ...(primariaNaArte() ? { tituloNoPapel: primariaLegivel(primaria, papel, tintaNoPapel) } : {}),
    primaria,
    naPrimaria,
    mutedNaPrimaria: ensureContrast(mix(naPrimaria, primaria, 0.22), primaria, 4.5),
    marcaNaPrimaria,
    destaqueNaPrimaria,
    claro,
    tintaNoClaro: ensureContrast(tinta, claro, 7),
    mutedNoClaro: ensureContrast(mix(tinta, claro, 0.35), claro, 4.5),
    primariaNoClaro: ensureContrast(primaria, claro, 3),
    escuro,
    naEscuro: "#ffffff",
    destaqueNoEscuro: [primaria, destaque, secundaria].find((c) => contrastRatio(c, escuro) >= 3.2) ?? ensureContrast(primaria, escuro, 3.2),
    secundaria,
    naSecundaria: bestTextOn(secundaria, ["#ffffff", tinta]),
    papel,
    tintaNoPapel,
    mutedNoPapel: ensureContrast(mix(tintaNoPapel, papel, 0.35), papel, 4.5),
    primariaNoPapel: ensureContrast(primaria, papel, 3),
    marcaTexto: primariaNaArte() ? faixaDaPrimaria(primaria, [primariaLegivel(primaria, papel, tintaNoPapel), tintaNoPapel]) : marcaTexto,
    // Sem identidade gravada, a faixa de antes (a primária). Com ela, a cor que se vê no papel (contraste 3 com ele, também
    // na base escura, onde a primária crua sumia: revisão da Prisma).
    assinatura: !brand.identidade ? primaria : brand.identidade.acento === "secundaria" && contrastRatio(secundaria, papel) >= 2.2 ? ensureContrast(secundaria, papel, 3) : ensureContrast(primaria, papel, 3),
  };
}
