// Rodada 18 (Lente), Frente D, etapa 1: o ritmo dos virais em números. O Gemini assiste a cada Reels e devolve uma lista de segmentos (rosto, imagem,
// vídeo, texto) com a relação de cada imagem com a fala; aqui a leitura é validada e resumida. Os números viram os limites do plano de B-roll
// (src/lib/video/broll/plano.ts). Só treino interno: o acervo é de terceiros e nada dele vai para post.
import { z } from "zod";

export const TIPOS_SEGMENTO = ["rosto", "broll_imagem", "broll_video", "grafico_texto", "outro"] as const;
export const COBERTURAS = ["tela_cheia", "meia_tela", "cantinho"] as const;
export const RELACOES = ["na_palavra", "antes_da_palavra", "depois_da_palavra", "sem_relacao"] as const;
export const CATEGORIAS_BROLL = ["objeto_ou_lugar", "numero_ou_dado", "cena_contada", "resultado", "tela_de_produto", "pessoa_ou_reacao", "outro"] as const;

const num = z.preprocess((v) => (typeof v === "string" && v.trim() ? Number(v) : v), z.number().finite().min(0).max(3600));
const opcional = <T extends z.ZodTypeAny>(e: T) => z.preprocess((v) => (v === "" || v === undefined ? null : v), e.nullable()).catch(null);

const segmentoSchema = z.object({
  ini_s: num,
  fim_s: num,
  tipo: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.enum(TIPOS_SEGMENTO)).catch("outro"),
  cobertura: opcional(z.enum(COBERTURAS)).optional(),
  relacao_com_fala: opcional(z.enum(RELACOES)).optional(),
  categoria: opcional(z.enum(CATEGORIAS_BROLL)).optional(),
  palavra: opcional(z.string().trim().max(60)).optional(),
  mostra: opcional(z.string().trim().max(160)).optional(),
});
export type SegmentoRitmo = z.infer<typeof segmentoSchema>;

const analiseSchema = z.object({
  duracao_s: num.refine((n) => n > 0),
  locutor_visivel: z.boolean().catch(true),
  legenda_na_tela: z.boolean().catch(false),
  segmentos: z.array(z.unknown()).min(1),
});
export type AnaliseRitmo = { duracao_s: number; locutor_visivel: boolean; legenda_na_tela: boolean; segmentos: SegmentoRitmo[] };

/** A leitura do Gemini, validada: segmento com tempo impossível (fim antes do início) sai; tipo desconhecido vira "outro"; sem segmentos, null. */
export function lerAnaliseRitmo(bruto: unknown): AnaliseRitmo | null {
  const a = analiseSchema.safeParse(bruto);
  if (!a.success) return null;
  const segmentos = a.data.segmentos.flatMap((s) => {
    const r = segmentoSchema.safeParse(s);
    return r.success && r.data.fim_s > r.data.ini_s ? [r.data] : [];
  });
  if (!segmentos.length) return null;
  return { duracao_s: a.data.duracao_s, locutor_visivel: a.data.locutor_visivel, legenda_na_tela: a.data.legenda_na_tela, segmentos };
}

/** Percentil p (0 a 100) por interpolação linear; null sem valores. */
export function percentil(valores: readonly number[], p: number): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const pos = ((v.length - 1) * p) / 100;
  const i = Math.floor(pos);
  return i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * (pos - i) : v[i];
}

const resumo = (v: number[]) => ({ mediana: percentil(v, 50), p25: percentil(v, 25), p75: percentil(v, 75), min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null });
const fracoes = <K extends string>(chaves: readonly K[], valores: (K | null | undefined)[]): Record<K, number> => {
  const lidos = valores.filter((x): x is K => !!x);
  return Object.fromEntries(chaves.map((k) => [k, lidos.length ? lidos.filter((x) => x === k).length / lidos.length : 0])) as Record<K, number>;
};

const ehBroll = (s: SegmentoRitmo) => s.tipo === "broll_imagem" || s.tipo === "broll_video";

export interface NumerosDoRitmo {
  videos: number;
  com_broll: number;
  n_insercoes: number;
  imagens_por_minuto: { mediana_com_broll: number | null; p25_com_broll: number | null; p75_com_broll: number | null; geral: number | null };
  duracao_s: ReturnType<typeof resumo>;
  primeira_entrada_s: ReturnType<typeof resumo>;
  /** Trechos contínuos de rosto sozinho entre dois B-rolls (e o último até o fim), em segundos. */
  rosto_sem_broll_s: ReturnType<typeof resumo>;
  /** Só o intervalo entre duas imagens seguidas: sem o gancho do começo e sem o final do vídeo. */
  rosto_entre_brolls_s: ReturnType<typeof resumo>;
  fracao_do_tempo_em_broll: ReturnType<typeof resumo>;
  relacao_com_fala: Record<(typeof RELACOES)[number], number>;
  cobertura: Record<(typeof COBERTURAS)[number], number>;
  tipo: { broll_imagem: number; broll_video: number };
  categoria: Record<(typeof CATEGORIAS_BROLL)[number], number>;
}

/** Os números do ritmo de um conjunto de Reels de founder falando (só os que mostram quem fala). */
export function resumirRitmo(analises: readonly AnaliseRitmo[]): NumerosDoRitmo {
  const lidas = analises.filter((a) => a.locutor_visivel);
  const comBroll = lidas.filter((a) => a.segmentos.some(ehBroll));
  const inserts = comBroll.flatMap((a) => a.segmentos.filter(ehBroll));
  const porMinuto = comBroll.map((a) => (a.segmentos.filter(ehBroll).length / a.duracao_s) * 60);
  const minutosTotais = lidas.reduce((s, a) => s + a.duracao_s, 0) / 60;
  const trechosDeRosto = comBroll.flatMap((a) => {
    const brolls = [...a.segmentos].filter(ehBroll).sort((x, y) => x.ini_s - y.ini_s);
    const pontos = [0, ...brolls.flatMap((b) => [b.ini_s, b.fim_s]), a.duracao_s];
    const out: number[] = [];
    for (let i = 0; i < pontos.length; i += 2) if (pontos[i + 1] - pontos[i] > 0.05) out.push(pontos[i + 1] - pontos[i]);
    return out;
  });
  return {
    videos: lidas.length,
    com_broll: comBroll.length,
    n_insercoes: inserts.length,
    imagens_por_minuto: {
      mediana_com_broll: percentil(porMinuto, 50),
      p25_com_broll: percentil(porMinuto, 25),
      p75_com_broll: percentil(porMinuto, 75),
      geral: minutosTotais ? lidas.reduce((s, a) => s + a.segmentos.filter(ehBroll).length, 0) / minutosTotais : null,
    },
    duracao_s: resumo(inserts.map((s) => s.fim_s - s.ini_s)),
    primeira_entrada_s: resumo(comBroll.map((a) => Math.min(...a.segmentos.filter(ehBroll).map((s) => s.ini_s)))),
    rosto_sem_broll_s: resumo(trechosDeRosto),
    rosto_entre_brolls_s: resumo(comBroll.flatMap((a) => {
      const b = [...a.segmentos].filter(ehBroll).sort((x, y) => x.ini_s - y.ini_s);
      return b.slice(1).map((x, i) => x.ini_s - b[i].fim_s).filter((g) => g > 0.05);
    })),
    fracao_do_tempo_em_broll: resumo(comBroll.map((a) => a.segmentos.filter(ehBroll).reduce((s, x) => s + (x.fim_s - x.ini_s), 0) / a.duracao_s)),
    relacao_com_fala: fracoes(RELACOES, inserts.map((s) => s.relacao_com_fala)),
    cobertura: fracoes(COBERTURAS, inserts.map((s) => s.cobertura)),
    tipo: {
      broll_imagem: inserts.length ? inserts.filter((s) => s.tipo === "broll_imagem").length / inserts.length : 0,
      broll_video: inserts.length ? inserts.filter((s) => s.tipo === "broll_video").length / inserts.length : 0,
    },
    categoria: fracoes(CATEGORIAS_BROLL, inserts.map((s) => s.categoria)),
  };
}
