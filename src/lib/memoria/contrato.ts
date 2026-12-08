// Memória do founder: itens atômicos com as palavras dele (tabela memoria_itens) e sinais de estilo por perfil
// (memoria_estilo). Mesmos valores das migrações 202609280002 e 202609290001: mudou aqui, mude lá.
import { z } from "zod";

export const PERFIS_MEMORIA = ["founder", "empresa"] as const;
export type PerfilMemoria = (typeof PERFIS_MEMORIA)[number];

export const TIPOS_MEMORIA = ["historia", "opiniao", "prova", "cliente", "objecao", "frase", "bastidor", "dado"] as const;
export type TipoMemoria = (typeof TIPOS_MEMORIA)[number];

/** De onde veio o texto. O WhatsApp (Fase 4) usa as mesmas fontes whatsapp_audio e whatsapp_texto. */
export const FONTES_MEMORIA = ["onboarding", "fala", "material", "whatsapp_audio", "whatsapp_texto", "entrevista", "site", "manual"] as const;
export type FonteMemoria = (typeof FONTES_MEMORIA)[number];

/** Tetos de tamanho, iguais aos checks das migrações 202609280002 e 202609290001. */
export const LIMITE_TEXTO_ITEM = 400;
/** História e caso de cliente guardam começo, virada e fim: cabem mais. */
export const LIMITE_TEXTO_NARRADO = 700;
export const LIMITE_TEXTO_ORIGINAL = 1500;

/** Tipos que guardam uma história inteira (situação, virada, resultado), com o teto maior. */
export const TIPOS_NARRADOS: readonly TipoMemoria[] = ["historia", "cliente"];

/** Teto do texto de um item pelo tipo: 700 para história e cliente, 400 para os demais. */
export function limiteDoTexto(tipo: TipoMemoria): number {
  return TIPOS_NARRADOS.includes(tipo) ? LIMITE_TEXTO_NARRADO : LIMITE_TEXTO_ITEM;
}

/** Item como a conta guarda e mostra (sem o embedding). */
export interface ItemMemoria {
  id: string;
  perfil: PerfilMemoria;
  tipo: TipoMemoria;
  texto: string;
  texto_original: string | null;
  fonte: FonteMemoria;
  fonte_id: string | null;
  usado_em_posts: number;
  ultimo_uso: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

/** Item que a busca devolve para o motor. similaridade é null quando não houve embedding. */
export interface ItemBuscado {
  id: string;
  perfil: PerfilMemoria;
  tipo: TipoMemoria;
  texto: string;
  fonte: FonteMemoria;
  usado_em_posts: number;
  similaridade: number | null;
  /** Chave da história ("h1"): itens com a mesma chave contam a mesma história com outras palavras. */
  historia?: string;
}

/** Sinais de estilo de um perfil. Cresce a cada fala ou texto do próprio founder. */
export const estiloMemoriaSchema = z.object({
  tom: z.string().trim().max(200).nullable().default(null),
  palavras_que_usa: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  palavras_proibidas: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  ganchos_preferidos: z.array(z.string().trim().min(1).max(160)).max(12).default([]),
  tamanho_frase: z.enum(["curta", "media", "longa"]).nullable().default(null),
  emojis: z.boolean().nullable().default(null),
});
export type EstiloMemoria = z.infer<typeof estiloMemoriaSchema>;

/** Teto de palavras_que_usa depois da mescla (o schema aceita 40 por causa do que já foi gravado antes). */
export const MAX_PALAVRAS_QUE_USA = 15;

/**
 * Estilo como fica no banco: o público mais `candidatas`, a contagem de expressões vistas uma vez só.
 * Uma expressão só vai para palavras_que_usa quando aparece em 2 extrações diferentes. Campo interno:
 * não vai para o motor nem para a tela.
 */
export const estiloGuardadoSchema = estiloMemoriaSchema.extend({
  candidatas: z.record(z.string().min(1).max(60), z.number().int().min(1)).default({}),
});
export type EstiloGuardado = z.infer<typeof estiloGuardadoSchema>;

/** Tira os campos internos: o que o motor e a tela recebem. */
export function estiloPublico(e: EstiloGuardado | EstiloMemoria): EstiloMemoria {
  return estiloMemoriaSchema.parse(e);
}

/** O que o motor recebe da memória: itens escolhidos para este lote e o estilo de cada perfil. */
export interface MemoriaMotor {
  itens: ItemBuscado[];
  estilo: Partial<Record<PerfilMemoria, EstiloMemoria>>;
}
