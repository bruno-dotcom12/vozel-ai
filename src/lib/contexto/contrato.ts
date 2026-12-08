import { destinoInformacaoSchema } from "@/lib/auditoria-r22/contrato";
import { z } from "zod";
import { IDS_NICHO } from "@/lib/types";
import { fichaMarcaSchema } from "@/lib/brand/ficha";

export const MAX_MATERIAIS = 5;
export const MAX_CONTEXTO = 30_000;
export const hexSchema = z.string().regex(/^#[0-9a-f]{6}$/i, "Use uma cor hexadecimal, como #0055AA.");
// "planilha", "google", "link" e "logo" são materiais montados no cliente (sem IA): a leitura automática
// desses ainda não existe, então eles chegam com fatos/cores vazios e um aviso. "logo" também pode vir da
// leitura por IA (mesmo caminho de "arquivo"), quando o upload é marcado como logo da empresa.
export const origemMaterialSchema = z.enum(["arquivo", "notion", "granola", "outro", "planilha", "google", "link", "logo"]);
export const fatosSchema = z.array(z.object({
  destino: destinoInformacaoSchema.optional(), literal_obrigatorio: z.boolean().optional(),
  campo: z.enum(["negocio", "publico", "oferta", "diferencial", "tom", "regra", "proibicao", "referencia_visual", "tipografia"]),
  texto: z.string().trim().min(1).max(500),
  evidencia: z.string().trim().max(250),
}).refine(f => f.destino !== "so_contexto" || !f.literal_obrigatorio, "Só contexto não pode exigir publicação literal.")).max(24);
export const extracaoSchema = z.object({
  fatos: fatosSchema,
  cores: z.array(z.object({ hex: hexSchema, origem: z.enum(["declarada", "estimada"]), evidencia: z.string().max(250) })).max(8),
  avisos: z.array(z.string().max(250)).max(8),
});
export const materialSchema = extracaoSchema.extend({
  id: z.string().min(1).max(80), nome: z.string().trim().min(1).max(160), origem: origemMaterialSchema,
  texto_manual: z.string().trim().min(1).max(20_000).optional(),
});
export const materiaisSchema = z.array(materialSchema).max(MAX_MATERIAIS).refine(
  m => new Set(m.map(x => x.id)).size === m.length, "Há materiais repetidos.",
);
export const entendimentoSchema = z.object({
  negocio: z.string().trim().min(1).max(1200), segmento: z.string().trim().max(200), publico: z.string().trim().max(300),
  nicho: z.enum([...IDS_NICHO, "outro"]),
  evidencias: z.array(z.object({ fonte: z.string().max(80), trecho: z.string().max(250) })).max(8),
  duvidas: z.array(z.string().max(250)).max(8), fonte: z.enum(["ia", "manual"]),
  /** Rodada 10: ficha da marca (brand/ficha.ts). Contextos salvos antes não têm. */
  ficha: fichaMarcaSchema.optional(),
  /** Rodada 10: só com nicho "outro", o nicho da lista que atende o mesmo público (virais dele valem). Sem isso, nada emprestado. */
  nicho_vizinho: z.enum(IDS_NICHO).optional(),
});
/** Tipo da conta numa rede, nas palavras do dono (muda quais músicas ele pode usar no Instagram e no TikTok). */
export const TIPOS_CONTA = ["pessoal", "criador", "empresa"] as const;
export const tipoContaSchema = z.enum(TIPOS_CONTA);
export const tipoContaRedesSchema = z.object({ instagram: tipoContaSchema.optional(), tiktok: tipoContaSchema.optional() });
export const contextoConfirmadoSchema = z.object({
  versao: z.literal(1), empresa: z.string().min(1).max(300), revisao: z.number().int().nonnegative(),
  entendimento: entendimentoSchema, materiais: materiaisSchema,
  paleta: z.object({ primaria: hexSchema, secundaria: hexSchema, destaque: hexSchema }).optional(),
  /** Mostrar o @ no topo dos posts. Ausente: sem @ (o padrão). */
  mostrar_arroba: z.boolean().optional(),
  tipo_conta: tipoContaRedesSchema.optional(),
  /** De onde veio a cor da marca (cor.ts). Ausente: perfil antigo, sem informação. */
  origem_cor: z.enum(["declarada", "estimada", "confirmada"]).optional(),
}).refine(c => JSON.stringify(c).length <= MAX_CONTEXTO, "Contexto extenso demais. Remova materiais ou reduza as regras antes de confirmar.");
export type Material = z.infer<typeof materialSchema>;
export type Entendimento = z.infer<typeof entendimentoSchema>;
export type ContextoConfirmado = z.infer<typeof contextoConfirmadoSchema>;
export type OrigemMaterial = z.infer<typeof origemMaterialSchema>;
export function validarOrcamento(c: unknown): ContextoConfirmado { return contextoConfirmadoSchema.parse(c); }
