// Contrato da base de conhecimento (Rodada 9): o cânone de princípios e o mapa de nichos de data/conhecimento/, com
// esquema zod e tipos. Sem dependência de servidor. Curadoria em data/conhecimento/COMO_CURAR.md.
import { z } from "zod";

const txt = z.string().trim().min(1);
const lista = z.array(z.string().trim().min(1));

export const FORCAS = ["alta", "media", "baixa"] as const;
export type ForcaEvidencia = (typeof FORCAS)[number];
export const TIPOS_REGRA = ["escrita", "guarda", "pauta"] as const;
export type TipoRegra = (typeof TIPOS_REGRA)[number];
export const NIVEIS_CONSCIENCIA = ["inconsciente", "consciente_do_problema", "consciente_da_solucao", "consciente_do_produto", "muito_consciente"] as const;
export type NivelConsciencia = (typeof NIVEIS_CONSCIENCIA)[number];

/** O que o motor usa para escolher o princípio no código, sem IA. */
export const etiquetasSchema = z.object({
  redes: lista,
  formatos: lista,
  objetivos: lista,
  parte: lista,
  consciencia: z.array(z.enum(NIVEIS_CONSCIENCIA)),
  /** Nichos em que o princípio não deve ser usado (conselho, lei ou risco). */
  evitar_em: lista,
});
export type Etiquetas = z.infer<typeof etiquetasSchema>;

const fonteSchema = z.object({
  autores: z.string(),
  ano: z.union([z.number().int(), z.string()]).nullable().optional(),
  titulo: txt,
  veiculo: z.string().optional(),
  url: z.string().url(),
  tipo: txt,
}).passthrough();

export const principioSchema = z.object({
  /** Slug estável (o mesmo id que o post devolve em principio_aplicado). */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  principio: txt,
  fonte: fonteSchema,
  achado: txt,
  mecanismo: txt,
  como_aplicar_post: txt,
  quando_funciona: txt,
  quando_nao_funciona: txt,
  forca_evidencia: z.enum(FORCAS),
  verificado: z.boolean(),
  camada: z.enum(["ciencia", "classicos", "criadores", "plataformas"]),
  fontes_extras: z.array(fonteSchema).optional(),
  aplicacoes_extras: lista.optional(),
  etiquetas: etiquetasSchema,
  /** A frase curta que vai no pedido do post. */
  instrucao_motor: txt,
  tipo_regra: z.enum(TIPOS_REGRA),
});
export type Principio = z.infer<typeof principioSchema>;

export const canoneSchema = z.array(principioSchema).min(1).superRefine((xs, ctx) => {
  const vistos = new Set<string>();
  for (const [i, p] of xs.entries()) {
    if (vistos.has(p.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `id repetido: ${p.id}` });
    vistos.add(p.id);
  }
});

export const personaSchema = z.object({
  nome: txt,
  quem: txt,
  dores: lista,
  objecoes: lista,
  desejos: lista,
  nivel_consciencia: z.enum(NIVEIS_CONSCIENCIA),
  gatilho_de_compra: txt,
  onde_esta: txt,
});
export type Persona = z.infer<typeof personaSchema>;

export const mapaNichoSchema = z.object({
  nicho: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  nome: txt,
  personas: z.array(personaSchema).min(1),
  b2b_ou_b2c: z.enum(["b2b", "b2c", "misto"]),
  o_que_distribui: z.object({
    formatos: lista,
    ganchos: lista,
    temas_que_salvam: lista,
    temas_que_compartilham: lista,
    temas_que_vendem: lista,
    frequencia_e_horario: z.unknown().optional(),
  }),
  regras_e_riscos: z.object({
    conselho_ou_lei: z.string(),
    /** Nunca cortado para caber no orçamento do prompt. */
    proibido: z.array(z.string()),
    cuidado: z.array(z.string()),
  }),
  erros_comuns: lista,
  referencias_br: z.array(z.string()),
  fontes: z.array(z.object({ titulo: txt, url: z.string().url() }).passthrough()),
  confianca: z.enum(FORCAS),
  /** Norma que não foi conferida na fonte oficial (COMO_CURAR.md). */
  nota_verificacao: z.string().optional(),
});
export type MapaNicho = z.infer<typeof mapaNichoSchema>;

export const nichosSchema = z.array(mapaNichoSchema).min(1).superRefine((xs, ctx) => {
  const vistos = new Set<string>();
  for (const [i, n] of xs.entries()) {
    if (vistos.has(n.nicho)) ctx.addIssue({ code: "custom", path: [i, "nicho"], message: `nicho repetido: ${n.nicho}` });
    vistos.add(n.nicho);
  }
});
