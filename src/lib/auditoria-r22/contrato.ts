import { z } from "zod";
/** Um único opt-in do servidor. Ausente, vazio e 0 mantêm o comportamento anterior. */
export const auditoriaR22Ligada = () => process.env.R22_AUDITORIA === "1";
export const destinoInformacaoSchema = z.enum(["fala_texto", "imagem", "so_contexto"]);
export const informacaoFounderSchema = z.object({
    id: z.string().trim().min(1).max(160), texto: z.string().trim().min(1).max(6000),
    destino: destinoInformacaoSchema, literal_obrigatorio: z.boolean().default(false),
    origem: z.string().trim().min(1).max(80), fontes_ids: z.array(z.string().min(1).max(160)).max(24).default([]),
}).refine(i => i.destino !== "so_contexto" || !i.literal_obrigatorio, "Só contexto não pode exigir publicação literal.");
const frase = z.string().trim().min(1).max(500);
export const limitesOfertaSchema = z.object({
    incluido: z.array(frase).max(20).default([]), preco: frase.optional(), prazo: frase.optional(),
    resultados: z.array(frase).max(20).default([]), nao_prometer: z.array(frase).max(20).default([]),
});
export const auditoriaFounderSchema = z.object({
    informacoes: z.array(informacaoFounderSchema).max(256).default([]), limites_oferta: limitesOfertaSchema.optional(),
}).refine(a => new Set(a.informacoes.map(i => i.id)).size === a.informacoes.length, "Identificadores de informação repetidos.").refine(a => JSON.stringify(a).length <= 80000, "Informações extensas demais; revise antes de gerar.");
export type InformacaoFounder = z.infer<typeof informacaoFounderSchema>;
export type AuditoriaFounder = z.infer<typeof auditoriaFounderSchema>;
export type LimitesOferta = z.infer<typeof limitesOfertaSchema>;
export const entradaPropostaRegraSchema = z.object({ regra: z.string().trim().min(3).max(200), perfil: z.enum(["founder", "empresa"]), origem_id: z.string().trim().min(1).max(160), condicao: z.string().trim().min(1).max(300).default("Todos os posts deste perfil e desta marca") });
export const propostaRegraSchema = entradaPropostaRegraSchema.extend({ id: z.string().min(1), empresa: z.string().max(300), estado: z.enum(["pendente", "aceita", "recusada"]), revisao: z.number().int().nonnegative(), confirmado_por: z.uuid().optional(), confirmado_em: z.iso.datetime().optional() }).refine(p => p.estado !== "aceita" || !!(p.confirmado_por && p.confirmado_em), "Aceite precisa de autor e data do servidor.");
export const respostaPropostaSchema = z.discriminatedUnion("acao", [
    z.object({ acao: z.literal("aceitar"), revisao: z.number().int().nonnegative() }),
    z.object({ acao: z.literal("recusar"), revisao: z.number().int().nonnegative() }),
    z.object({ acao: z.literal("editar"), revisao: z.number().int().nonnegative(), regra: z.string().trim().min(3).max(200), condicao: z.string().trim().min(1).max(300).optional() }),
]);
export type PropostaRegraFounder = z.infer<typeof propostaRegraSchema>;
export type EntradaPropostaRegra = z.input<typeof entradaPropostaRegraSchema>;
export type RespostaProposta = z.infer<typeof respostaPropostaSchema>;
export const ACOES_CONFIRMACAO = [{ acao: "aceitar", rotulo: "Aceitar" }, { acao: "recusar", rotulo: "Recusar" }, { acao: "editar", rotulo: "Editar" }] as const;
export const propostaParaTela = (p: PropostaRegraFounder) => ({ ...p, pergunta: "Aplico em todos os posts?" as const, acoes: ACOES_CONFIRMACAO });
