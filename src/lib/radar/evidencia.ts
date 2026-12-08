// Evidência da análise do radar: o que a IA de fato viu de cada post (imagem, carrossel inteiro ou parcial, só a capa
// do vídeo, o vídeo inteiro), as limitações e o retrato dos números no dia. Desenho de Artur Castro (PR #31, "Proposta
// complementar: evidências e cobertura do radar"), trazido na Rodada 10 só no registro: o servidor monta, o modelo
// nunca preenche, e a coluna nicho_analises.evidencia guarda (migração 202610020102). Análise antiga fica sem
// evidência (cobertura não registrada); nunca é promovida.
import { z } from "zod";

const numero = z.number().finite().nonnegative().nullable();
const data = z.iso.datetime({ offset: true }).nullable();
const fonteSchema = z.enum(["meta-business-discovery", "curadoria", "simulada"]);

export const COBERTURAS = ["imagem", "carrossel_parcial", "carrossel_completo", "video_enviado_com_audio", "capa_de_video", "nao_registrada"] as const;
export type Cobertura = (typeof COBERTURAS)[number];
export const LIMITACOES = ["limite_amostra", "midia_indisponivel", "prazo_insuficiente", "falha_provedor", "recurso_desativado", "registro_antigo"] as const;
export type Limitacao = (typeof LIMITACOES)[number];
/** Cobertura que viu o post inteiro: a imagem, todas as lâminas ou o vídeo com áudio. */
export const COBERTURAS_COMPLETAS: readonly Cobertura[] = ["imagem", "carrossel_completo", "video_enviado_com_audio"];

export const evidenciaSchema = z
  .object({
    versao: z.literal(1),
    fonte: fonteSchema,
    publicado_em: data,
    coletado_em: data,
    analisado_em: data,
    cobertura: z.enum(COBERTURAS),
    imagens: z.object({
      quantidade: z.number().int().nonnegative(),
      posicoes: z.array(z.number().int().positive()).nullable(),
      total: z.number().int().positive().nullable(),
    }).strict(),
    limitacoes: z.array(z.enum(LIMITACOES)),
    metricas: z.object({ curtidas: numero, comentarios: numero, visualizacoes: numero, salvamentos: numero, compartilhamentos: numero }).strict(),
  })
  .strict()
  .superRefine((e, ctx) => {
    const { quantidade, posicoes, total } = e.imagens;
    if (
      (total !== null && quantidade > total) ||
      (posicoes !== null && (posicoes.length !== quantidade || new Set(posicoes).size !== quantidade || posicoes.some((p) => total !== null && p > total))) ||
      (e.cobertura === "carrossel_completo" && (total === null || quantidade !== total || posicoes === null))
    ) {
      ctx.addIssue({ code: "custom", path: ["imagens"], message: "Cobertura incompatível com as imagens registradas" });
    }
  });

export type EvidenciaRadar = z.infer<typeof evidenciaSchema>;

/** Ausência ou contrato desconhecido nunca promovem uma análise antiga: null. */
export function lerEvidencia(valor: unknown): EvidenciaRadar | null {
  const r = evidenciaSchema.safeParse(valor);
  return r.success ? r.data : null;
}

/** Em português simples, para relatório e admin. */
export function resumoCobertura(e: EvidenciaRadar | null): string {
  if (!e || e.cobertura === "nao_registrada") return "Cobertura da análise não registrada.";
  switch (e.cobertura) {
    case "imagem":
      return "Imagem vista inteira pela IA.";
    case "capa_de_video":
      return "Só a capa do vídeo. A fala e a edição não foram analisadas.";
    case "video_enviado_com_audio":
      return "Vídeo inteiro, com áudio, enviado à IA.";
    case "carrossel_completo":
      return `Carrossel inteiro: as ${e.imagens.quantidade} lâminas.`;
    case "carrossel_parcial":
      return `${e.imagens.quantidade} lâminas vistas${e.imagens.total === null ? "; total não informado." : ` de ${e.imagens.total}.`}`;
  }
}
