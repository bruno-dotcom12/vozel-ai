// Zona livre do gancho (Rodada 22, G5): o gancho na tela não pode cobrir o que o vídeo de origem já tem naquele lugar
// (vinheta, faixa de nome, título gráfico: na banca da Onda 1 a caixa branca tampou a vinheta de um vídeo). Mede a
// ocupação das duas posições que o gancho pode ter ("topo", logo abaixo da área segura, e "centro", a 40% da altura)
// nos primeiros 3 s e escolhe a mais livre. Medida por quadro, sem IA: densidade de bordas (edgedetect) na faixa
// de cada posição, no quadro já recortado em 1080x1920. Quem executa é local (scripts e prévia); no site a medida precisa
// vir do servidor de vídeo (contrato da tarefa, que é da Forja), e até lá o gancho segue a posição do estilo.
import { RENDER, type EdicaoVideo } from "./contrato";
import { rodar } from "./ffmpeg";

export interface EnergiaDasBandas {
  topo: number;
  centro: number;
}

/** Acima disto (média de bordas, 0 a 255) a banda tem texto ou gráfico próprio. Calibrado em 11 vídeos da banca de 11/10 (medidas de 0,0 a 7,2; só o `ia-dev`, com vinheta no topo, passou de 5 no topo: 5,9 contra 4,3 no centro). Amostra pequena: revisar com mais vídeos. */
export const LIMITE_OCUPADA = 5;
/** A outra banda só ganha se for bem mais livre: pelo menos esta fração da ocupada. */
const FOLGA_PARA_TROCAR = 0.75;

export function escolherPosicaoDoGancho(energia: EnergiaDasBandas | null, atual: "topo" | "centro"): "topo" | "centro" {
  if (!energia || !Number.isFinite(energia.topo) || !Number.isFinite(energia.centro)) return atual;
  const minha = atual === "topo" ? energia.topo : energia.centro;
  const outra = atual === "topo" ? energia.centro : energia.topo;
  if (minha < LIMITE_OCUPADA) return atual;
  if (outra < LIMITE_OCUPADA && outra <= minha * FOLGA_PARA_TROCAR) return atual === "topo" ? "centro" : "topo";
  return atual;
}

const media = (saida: string): number | null => {
  const v = [...saida.matchAll(/lavfi\.signalstats\.YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

/** A saída do `metadata=print` do ffmpeg para cada banda: a média de YAVG de cada uma, ou null se alguma não mediu. */
export function lerEnergiaDasBandas(saidaTopo: string, saidaCentro: string): EnergiaDasBandas | null {
  const topo = media(saidaTopo);
  const centro = media(saidaCentro);
  return topo === null || centro === null ? null : { topo, centro };
}

const ALTURA_DA_BANDA = 300;
const RECORTE = `scale=${RENDER.largura}:${RENDER.altura}:force_original_aspect_ratio=increase,crop=${RENDER.largura}:${RENDER.altura}`;

/** O filtro de uma banda (y = topo da faixa no quadro 1080x1920). */
export function filtroDaBanda(y: number, fps = 2): string {
  return `fps=${fps},${RECORTE},crop=${RENDER.largura}:${ALTURA_DA_BANDA}:0:${y},edgedetect=low=0.08:high=0.2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`;
}

/** As faixas das duas posições, em px do quadro 1080x1920: o topo abaixo da área segura e o centro a 40% da altura. */
export const BANDAS_DO_GANCHO = { topo: RENDER.area_segura.topo, centro: Math.round(RENDER.altura * 0.4 - ALTURA_DA_BANDA / 2) } as const;

/** Mede as duas bandas nos primeiros `ate_ms` do vídeo de origem. null se o ffmpeg falhar (a posição de hoje fica). */
export async function medirBandasDoGancho(arquivo: string, ffmpeg: string, op: { ate_ms?: number } = {}): Promise<EnergiaDasBandas | null> {
  const t = String(((op.ate_ms ?? 3000) / 1000).toFixed(2));
  const uma = async (y: number) => {
    const r = await rodar(ffmpeg, ["-hide_banner", "-v", "error", "-i", arquivo, "-t", t, "-vf", filtroDaBanda(y), "-an", "-f", "null", "-"], { timeoutMs: 60_000 });
    return r.stdout;
  };
  try {
    return lerEnergiaDasBandas(await uma(BANDAS_DO_GANCHO.topo), await uma(BANDAS_DO_GANCHO.centro));
  } catch {
    return null;
  }
}

/** Troca só a posição do gancho no estilo de edição. A escolha do founder (origem "founder") e a edição sem estilo ficam como estão. */
export function aplicarPosicaoLivre(edicao: EdicaoVideo, energia: EnergiaDasBandas | null): EdicaoVideo {
  const ee = edicao.estilo_edicao;
  if (!ee || ee.origem === "founder") return edicao;
  const posicao = escolherPosicaoDoGancho(energia, ee.gancho.posicao);
  return posicao === ee.gancho.posicao ? edicao : { ...edicao, estilo_edicao: { ...ee, gancho: { ...ee.gancho, posicao } } };
}
