// Regras do motor a partir das notas do Bruno (Rodada 17, Frente A). Contrato comum da Forja (proponente, migração e
// leitura no motor), da Prisma (validação, pergunta no avaliador e prova curta) e da Vitral (página da amostra e
// /admin/regras). Desenho: docs/rodada-17/plano.md e docs/rodada-17/contrato-regras.md. Mudou aqui, mude a migração.
//
// Caminho de uma nota até o motor:
//   nota na página da amostra (arquivo "notas-pagina-v1") → proponente → validação → estado "proposta"
//   → o Bruno aprova, edita ou recusa em /admin/regras → "aprovada" → prova curta (juiz às cegas com e sem a regra)
//   → "ligada" (não piorou) ou "reprovada_na_prova" → o motor lê as ligadas a cada pauta, sem deploy.
// A regra é do motor inteiro (todas as contas), nunca de uma marca: é princípio geral, nunca frase, nicho ou caso da
// nota (memória motor-automatico-nao-sob-medida). A regra por conta continua em aprendizado/regras.ts.
import { z } from "zod";

export const LIMITE_FRASE_NOTA = 2000;
export const LIMITE_PRINCIPIO = 400;
export const LIMITE_PERGUNTA = 600;

// ---------- 1. A nota do Bruno, como sai da página da amostra ("Baixar notas") ----------

export const BALDES = ["postaria", "editaria", "jogaria"] as const;
export type Balde = (typeof BALDES)[number];

export const notaSchema = z.object({
  /** Único por nota: "<amostra>-<post_id>" basta. */
  id: z.string().min(1).max(120),
  /** O id do post na amostra (o mesmo da pasta pautas/ e do nome das artes). */
  post_id: z.string().min(1).max(120),
  vaga: z.number().int().nonnegative().optional(),
  nicho: z.string().max(60),
  formato: z.string().max(40),
  balde: z.enum(BALDES),
  /** 0 a 10, opcional (o Bruno nem sempre dá número). */
  nota: z.number().min(0).max(10).optional(),
  /** O que ele disse sobre o post inteiro. */
  frase: z.string().max(LIMITE_FRASE_NOTA).default(""),
  /** O que ele disse de uma lâmina (ou fala do roteiro) em particular; n começa em 1. */
  laminas: z.array(z.object({ n: z.number().int().positive(), frase: z.string().max(LIMITE_FRASE_NOTA) })).default([]),
  /** ☆ referência de design (e do que gostou). */
  referencia_design: z.boolean().default(false),
});
export type Nota = z.infer<typeof notaSchema>;

export const arquivoNotasSchema = z.object({
  versao: z.literal("notas-pagina-v1"),
  /** Pasta da amostra, relativa à raiz (ex.: "data/qualidade/r17/amostra"): o proponente lê o post de lá. */
  amostra: z.string().min(1),
  dado_em: z.string(),
  quem: z.string().default("Bruno"),
  /** Comentário geral da rodada, se houver. */
  geral: z.string().max(LIMITE_FRASE_NOTA).default(""),
  notas: z.array(notaSchema),
});
export type ArquivoNotas = z.infer<typeof arquivoNotasSchema>;

// ---------- 2. A regra proposta ----------

/** Onde o princípio entra. O motor só põe a regra no prompt das etapas e formatos marcados. */
export const ETAPAS = ["estrategista", "escritor", "roteiro", "legenda", "arte", "imagem"] as const;
export type Etapa = (typeof ETAPAS)[number];

export const alcanceSchema = z.object({
  etapas: z.array(z.enum(ETAPAS)).min(1),
  /** Vazio = todos os formatos. Os nomes são os de Formato em lib/types. */
  formatos: z.array(z.string().max(40)).default([]),
  /**
   * Rodada 19 (regras como repertório): por padrão a regra é repertório, e o estrategista escolhe em quais vagas ela entra.
   * `sempre: true` a mantém em toda vaga que o alcance cobre (para uma regra que o Bruno quer fixa). Aditivo, sem migração.
   */
  sempre: z.boolean().optional(),
});
export type Alcance = z.infer<typeof alcanceSchema>;

/** Pergunta nova para o avaliador (mesmo formato de qualidade/avaliador/perguntas.ts, sem o id fixo). */
export const perguntaSchema = z.object({
  texto: z.string().min(10).max(LIMITE_PERGUNTA),
  criterio: z.string().max(40),
  /** true quando "sim" é o defeito (como a H12). */
  ruim_se_sim: z.boolean().default(false),
});
export type PerguntaProposta = z.infer<typeof perguntaSchema>;

export const propostaSchema = z.object({
  /** O princípio geral, como vai ao prompt: o que fazer e por quê, sem frase, nicho, marca ou caso da nota. */
  principio: z.string().min(20).max(LIMITE_PRINCIPIO),
  /** Para o Bruno (nunca vai ao prompt): como a nota levou a este princípio. */
  por_que: z.string().max(800),
  alcance: alcanceSchema,
  pergunta: perguntaSchema.nullable().default(null),
  /** Quando dá para conferir em código (sem modelo): a descrição do portão. Não liga sozinho: vira pedido à Forja. */
  portao_em_codigo: z.string().max(800).nullable().default(null),
  /** Regras do motor que já cobrem a nota, no todo ou em parte (REGRA_* da régua, ids de pergunta, ids de regras ligadas). */
  ja_coberto_por: z.array(z.string().max(120)).default([]),
});
export type Proposta = z.infer<typeof propostaSchema>;

/** Resposta do proponente para uma nota: uma regra nova, ou nenhuma (já coberta, ou a nota é gosto daquele post só). */
export const respostaProponenteSchema = z.object({
  nota_id: z.string(),
  propostas: z.array(propostaSchema).max(3),
  /** Quando não propõe nada: por quê ("já coberto pela REGRA_DO_PAPEL", "elogio sem regra a tirar"). */
  sem_regra_porque: z.string().max(400).nullable().default(null),
});
export type RespostaProponente = z.infer<typeof respostaProponenteSchema>;

// ---------- 3. As travas e a validação (antes de chegar ao Bruno) ----------

/** Trava em código (Forja): a proposta não pode trazer pedaço da nota, do post, nome de marca, nicho ou pessoa. */
export const sobMedidaSchema = z.object({
  passou: z.boolean(),
  /** Cada achado diz o trecho e de onde veio ("3 palavras seguidas da frase da nota", "nome da marca"). */
  achados: z.array(z.object({ trecho: z.string(), de_onde: z.string() })).default([]),
});
export type SobMedida = z.infer<typeof sobMedidaSchema>;

/** Validação (Prisma). Os campos são o mínimo; a Prisma pode acrescentar medidas em `extra`. */
export const validacaoSchema = z.object({
  /** Regra que já existe e diz o mesmo (id), se houver. */
  duplicata_de: z.string().nullable().default(null),
  /** Regras que esta contradiz (ids), com o porquê. */
  conflitos: z.array(z.object({ regra: z.string(), porque: z.string() })).default([]),
  /** A pergunta proposta rodada no gabarito das notas (Ocre): quantas acertou o lado do Bruno, em quantas. */
  pergunta_no_gabarito: z.object({ acertos: z.number().int(), total: z.number().int() }).nullable().default(null),
  /** Posts que o Bruno pôs em "postaria" e que a regra (ou a pergunta) reprovaria. */
  quebra_aprovados: z.array(z.string()).default([]),
  /** Quantos dos 210 textos humanos a pergunta ou o portão reprovaria (falso positivo). */
  falso_positivo_acervo: z.object({ reprovados: z.number().int(), total: z.number().int() }).nullable().default(null),
  /** "seguir" vai ao Bruno; "segurar" vai ao Bruno com o aviso em destaque; nunca descarta sozinha. */
  parecer: z.enum(["seguir", "segurar"]),
  motivo: z.string().max(800),
  custo_usd: z.number().nonnegative().default(0),
  extra: z.record(z.string(), z.unknown()).default({}),
});
export type Validacao = z.infer<typeof validacaoSchema>;

// ---------- 4. A prova curta (depois da aprovação, antes de ligar) ----------

export const provaSchema = z.object({
  /** Cada par: a mesma pauta feita com e sem a regra, lida pelo juiz às cegas nas duas ordens. */
  pares: z.array(
    z.object({
      pauta: z.string(),
      formato: z.string(),
      vencedor: z.enum(["com", "sem", "empate"]),
      certeza: z.enum(["baixa", "media", "alta"]).optional(),
      porque: z.string().max(800),
    }),
  ),
  /** "liga" quando a versão com a regra ganha ou empata em todos os pares (regra da banca cega). */
  resultado: z.enum(["liga", "reprova"]),
  custo_usd: z.number().nonnegative(),
  em: z.string(),
});
export type Prova = z.infer<typeof provaSchema>;

// ---------- 5. A regra guardada (tabela regras_motor) ----------

export const ESTADOS_REGRA = [
  "proposta", // validada, esperando o Bruno
  "recusada", // o Bruno recusou
  "aprovada", // o Bruno aprovou (com ou sem edição); falta a prova curta
  "ligada", // passou na prova: o motor usa
  "reprovada_na_prova", // a versão com a regra perdeu em algum par
  "desligada", // o Bruno desligou depois de ligada
] as const;
export type EstadoRegra = (typeof ESTADOS_REGRA)[number];

/**
 * Uma citação da nota que levou à regra: a frase geral da nota (sem `lamina`) ou a de uma lâmina (com `lamina`). Os
 * campos opcionais (aditivos, da Forja a pedido da Vitral) são o que a tela mostra de onde a regra veio e o que a trava
 * da edição usa para conferir sem ler o post (a Vercel não leva data/qualidade): `termos` são a marca, os nomes próprios
 * e os números do caso.
 */
export const origemSchema = z.object({
  nota_id: z.string(),
  post_id: z.string(),
  frase: z.string(),
  amostra: z.string(),
  nicho: z.string().max(60).optional(),
  formato: z.string().max(40).optional(),
  balde: z.enum(BALDES).optional(),
  /** A nota de 0 a 10 que o Bruno deu ao post, quando deu. */
  nota: z.number().min(0).max(10).optional(),
  /** n da lâmina cuja frase é a citada (começa em 1). */
  lamina: z.number().int().positive().optional(),
  termos: z.array(z.string().max(120)).max(60).optional(),
});
export type Origem = z.infer<typeof origemSchema>;

export const regraMotorSchema = z.object({
  id: z.string().uuid(),
  estado: z.enum(ESTADOS_REGRA),
  /** O princípio vigente (o editado pelo Bruno, quando ele editou). */
  principio: z.string().min(20).max(LIMITE_PRINCIPIO),
  pergunta: perguntaSchema.nullable(),
  alcance: alcanceSchema,
  /** As notas de origem, com a frase dele, para a tela mostrar de onde veio. */
  origem: z.array(origemSchema),
  /** A proposta como saiu do proponente (antes da edição), a trava e a validação. */
  proposta: propostaSchema,
  sob_medida: sobMedidaSchema,
  validacao: validacaoSchema.nullable(),
  prova: provaSchema.nullable(),
  /** O que o Bruno escreveu ao editar ou recusar. */
  comentario_bruno: z.string().max(LIMITE_FRASE_NOTA).nullable(),
  criada_em: z.string(),
  decidida_em: z.string().nullable(),
  ligada_em: z.string().nullable(),
});
export type RegraMotor = z.infer<typeof regraMotorSchema>;

/** O que o motor recebe: só as ligadas, filtradas pela etapa e pelo formato. */
export function regrasParaEtapa(regras: readonly RegraMotor[], etapa: Etapa, formato: string): RegraMotor[] {
  return regras.filter(
    (r) =>
      r.estado === "ligada" &&
      r.alcance.etapas.includes(etapa) &&
      (r.alcance.formatos.length === 0 || r.alcance.formatos.includes(formato)),
  );
}
