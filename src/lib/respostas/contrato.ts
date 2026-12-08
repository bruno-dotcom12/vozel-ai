// Respostas a comentários e DMs (Rodada 8, onda B): a mensagem que entra na caixa, a classe que a Lente dá a ela e o
// rascunho na voz do founder. A Forja traz a mensagem da Zernio (webhook e leitura da caixa) e manda a resposta com as
// guardas de envio; a Lente classifica e escreve o rascunho. Nesta rodada tudo começa em "aprovar em um toque": o modo
// automático existe aqui, mas só liga depois da banca cega de 30 respostas (decisão do Bruno, 01/10).
import { z } from "zod";

export const REDES_CAIXA = ["instagram", "linkedin"] as const;
export type RedeCaixa = (typeof REDES_CAIXA)[number];

export const TIPOS_MENSAGEM = ["comentario", "dm"] as const;
export type TipoMensagem = (typeof TIPOS_MENSAGEM)[number];

export const CLASSES = ["elogio", "pergunta", "possivel_cliente", "critica", "spam", "outro"] as const;
export type ClasseMensagem = (typeof CLASSES)[number];

/** Como a classe aparece na tela. */
export const NOME_DA_CLASSE: Record<ClasseMensagem, string> = {
  elogio: "Elogio",
  pergunta: "Pergunta",
  possivel_cliente: "Possível cliente",
  critica: "Crítica",
  spam: "Spam",
  outro: "Outro",
};

/** automatico: a resposta sai sozinha; aprovar: o founder aprova em um toque; nunca: não responde (spam). */
export const MODOS = ["automatico", "aprovar", "nunca"] as const;
export type ModoResposta = (typeof MODOS)[number];

/** Tetos de tamanho do que entra (texto de terceiro: corta antes de ir ao modelo). */
export const MAX_TEXTO_MENSAGEM = 2000;
export const MAX_FIO = 6;

export const mensagemCaixaSchema = z.object({
  id: z.string().min(1).max(200),
  rede: z.enum(REDES_CAIXA),
  tipo: z.enum(TIPOS_MENSAGEM),
  texto: z.string().max(MAX_TEXTO_MENSAGEM * 2).transform((t) => t.slice(0, MAX_TEXTO_MENSAGEM)),
  autor: z.object({
    nome: z.string().max(200).default(""),
    usuario: z.string().max(200).optional(),
    id_externo: z.string().max(200).optional(),
  }),
  recebida_em: z.string().max(40),
  /** O post em que o comentário entrou (ou de onde a DM veio), para o rascunho saber do que se fala. */
  post: z.object({
    id_externo: z.string().max(200).optional(),
    analise_id: z.string().max(200).optional(),
    legenda: z.string().max(4000).optional(),
    gancho: z.string().max(400).optional(),
    link: z.string().max(2000).optional(),
  }).optional(),
  /** Últimas mensagens da conversa (DM ou fio do comentário), mais antiga primeiro. */
  fio: z.array(z.object({ de: z.enum(["founder", "pessoa"]), texto: z.string().max(MAX_TEXTO_MENSAGEM * 2) })).max(50).optional(),
});
export type MensagemCaixa = z.infer<typeof mensagemCaixaSchema>;

/** O que a Lente devolve para cada mensagem. */
export interface ResultadoResposta {
  classe: ClasseMensagem;
  /** 0 a 1. Abaixo de CONFIANCA_MINIMA a classe vai para "aprovar" mesmo que o modo da classe seja automático. */
  confianca: number;
  /** Rascunho na voz do founder; null para spam, para "nunca" e quando não deu para escrever com segurança. */
  rascunho: string | null;
  modo: ModoResposta;
  /** Avisos em português simples para o founder (por que precisa aprovar, o que a guarda tirou). */
  avisos: string[];
  /** Ids dos itens da memória que o rascunho usou. */
  memoria_usada: string[];
  /** A memória responde a pergunta com segurança (só então uma pergunta pode ir no automático). */
  memoria_responde: boolean;
  /**
   * A memória não tem o fato que a pessoa perguntou: a pergunta curta para a founder (sem rascunho). A caixa marca a
   * mensagem como "precisa de você"; a resposta dela vira a resposta e entra na memória (responderComFounder).
   */
  pergunta_founder: string | null;
}

export const CONFIANCA_MINIMA = 0.75;

/** Escolha do founder por rede e por classe. */
export type ModosDaConta = Partial<Record<RedeCaixa, Partial<Record<ClasseMensagem, ModoResposta>>>>;

/**
 * Padrão desta rodada: tudo em "aprovar", spam em "nunca". O padrão do prompt (elogio e pergunta respondida pela
 * memória no automático) é MODOS_DEPOIS_DA_BANCA e só vale quando AUTOMATICO_LIBERADO for true.
 */
export const MODOS_PADRAO: Record<ClasseMensagem, ModoResposta> = {
  elogio: "aprovar",
  pergunta: "aprovar",
  possivel_cliente: "aprovar",
  critica: "aprovar",
  spam: "nunca",
  outro: "aprovar",
};

export const MODOS_DEPOIS_DA_BANCA: Record<ClasseMensagem, ModoResposta> = {
  ...MODOS_PADRAO,
  elogio: "automatico",
  pergunta: "automatico",
};

/** O modo automático só liga depois da banca cega de 30 respostas. Mudar para true é decisão do Bruno. */
export const AUTOMATICO_LIBERADO = false;
