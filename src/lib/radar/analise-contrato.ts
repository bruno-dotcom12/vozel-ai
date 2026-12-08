import { qualidadeModeloSchema } from "./modelos-duraveis";
// Contrato da análise por IA dos virais do radar (Rodada 6, parte 2): o que o Haiku com visão devolve sobre cada
// viral novo do nicho (tabela nicho_analises, uma linha por post de nicho_posts). O catálogo vivo e o motor (Forja),
// o cartão do post (Vitral) e Resultados (Ocre) leem daqui: tipos, listas fechadas e os rótulos em português simples.
// Sem dependência de servidor: as telas podem importar.
import { z } from "zod";
import type { Formato, Nicho, TipoGancho } from "@/lib/types";

export const BUCKET_RADAR = "radar";
/** Lado maior da miniatura guardada (webp) para o "Ver virais parecidos". */
export const LADO_MINIATURA = 320;

/** Os 8 formatos do catálogo e "video" (Reels): o catálogo vivo ignora "video" até a Rodada 7. */
export const FORMATOS_ANALISE = [
  "carrossel", "imagem-unica", "print-tweet", "citacao", "lista", "antes-depois", "dado-impacto", "bastidor-founder", "video",
] as const satisfies readonly (Formato | "video")[];
export type FormatoAnalise = (typeof FORMATOS_ANALISE)[number];

export const TIPOS_GANCHO = [
  "numero", "contraintuitivo", "pergunta", "historia-pessoal", "erro-comum", "promessa", "polemica", "prova-social", "curiosidade",
] as const satisfies readonly TipoGancho[];

/** Por que alguém salva o post. */
export const GATILHOS_SALVAR = ["checklist", "passo_a_passo", "dado_surpreendente", "modelo_para_copiar", "referencia", "nenhum"] as const;
export type GatilhoSalvar = (typeof GATILHOS_SALVAR)[number];

/** Por que alguém manda o post para outra pessoa. */
export const GATILHOS_COMPARTILHAR = ["identidade", "mande_para_quem", "humor_do_nicho", "opiniao_forte", "nenhum"] as const;
export type GatilhoCompartilhar = (typeof GATILHOS_COMPARTILHAR)[number];

export const EMOCOES = ["curiosidade", "identificacao", "surpresa", "humor", "inspiracao", "indignacao", "alivio", "orgulho", "urgencia"] as const;
export type Emocao = (typeof EMOCOES)[number];

/**
 * Do que o post trata. Sorteio, promoção e notícia viralizam por motivo que não se copia: entram no radar, mas
 * serve_de_modelo sai false e o catálogo vivo não conta.
 */
export const TIPOS_CONTEUDO = ["educativo", "opiniao", "historia", "humor", "bastidor", "prova", "noticia", "sorteio", "promocao", "outro"] as const;
export type TipoConteudo = (typeof TIPOS_CONTEUDO)[number];

/** Tipos de conteúdo que um founder replica: só estes podem virar "modelo". */
export const TIPOS_MODELO = ["educativo", "opiniao", "historia", "bastidor", "prova"] as const satisfies readonly TipoConteudo[];

/** Do que o post depende para funcionar e um founder com celular e editor de arte não tem. */
export const DEPENDE_DE = ["producao_cara", "celebridade", "parceria_paga", "estilo_de_vida_marca", "nenhum"] as const;
export type DependeDe = (typeof DEPENDE_DE)[number];

/**
 * Versão atual da análise: análises de versão anterior voltam para a fila e são refeitas. 2: três níveis (modelo);
 * 3: "produção cara" julga como o post foi feito, não o assunto (foto de celular de um caso real não é produção cara);
 * 4: modelo exige o tema do nicho e nenhuma desinformação (reauditoria N1: "lua cheia", oração, viagem, recital);
 * 5: o tema é o assunto do post, não o perfil (viagem, mudança de vida e passeio cultural ficam fora);
 * 6: temperatura 0 na análise (a mesma resposta a cada reanálise);
 * 7: todas as lâminas do carrossel (até 10) e a capa sem texto em campo próprio (Rodada 9);
 * 8: a receita do viral (mecanismo, dor, capa, lâminas com ponte, legenda), para cada post nascer de um viral (R13).
 */
export const VERSAO_ANALISE = 8;

/** Rótulos curtos para a tela (sem jargão). "nenhum" não aparece. */
export const ROTULO_GATILHO_SALVAR: Record<GatilhoSalvar, string> = {
  checklist: "Checklist",
  passo_a_passo: "Passo a passo",
  dado_surpreendente: "Dado surpreendente",
  modelo_para_copiar: "Modelo para copiar",
  referencia: "Para consultar depois",
  nenhum: "",
};
export const ROTULO_GATILHO_COMPARTILHAR: Record<GatilhoCompartilhar, string> = {
  identidade: "Quem lê se reconhece",
  mande_para_quem: "Dá vontade de mandar para alguém",
  humor_do_nicho: "Humor de quem é da área",
  opiniao_forte: "Opinião forte",
  nenhum: "",
};
export const ROTULO_EMOCAO: Record<Emocao, string> = {
  curiosidade: "Curiosidade",
  identificacao: "Identificação",
  surpresa: "Surpresa",
  humor: "Humor",
  inspiracao: "Inspiração",
  indignacao: "Indignação",
  alivio: "Alívio",
  orgulho: "Orgulho",
  urgencia: "Urgência",
};
export const ROTULO_DEPENDE_DE: Record<DependeDe, string> = {
  producao_cara: "Depende de produção cara",
  celebridade: "Depende de celebridade",
  parceria_paga: "Parceria paga ou collab com influenciador",
  estilo_de_vida_marca: "Estilo de vida aspiracional da marca",
  nenhum: "",
};

/** Formato em português simples (o mesmo dos mockups). */
export const ROTULO_FORMATO: Record<FormatoAnalise, string> = {
  carrossel: "Carrossel",
  "imagem-unica": "Imagem única",
  "print-tweet": "Opinião curta",
  citacao: "Frase em destaque",
  lista: "Lista",
  "antes-depois": "Antes e depois",
  "dado-impacto": "Número em destaque",
  "bastidor-founder": "Bastidores",
  video: "Vídeo",
};

/** Idioma do texto do post (filtro "idioma" do FiltroRadar). */
export const IDIOMAS = ["pt", "en", "es", "outro"] as const;
export type Idioma = (typeof IDIOMAS)[number];

export const padraoVisualSchema = z.object({
  /** O fundo em poucas palavras ("sólido escuro", "foto de pessoa", "print de conversa"). */
  fundo: z.string().trim().min(1).max(80),
  contraste: z.enum(["alto", "medio", "baixo"]),
  densidade_texto: z.enum(["baixa", "media", "alta"]),
  uso_rosto: z.boolean(),
  /** O estilo da arte em uma linha ("título enorme em caixa alta, uma cor de destaque"). */
  estilo: z.string().trim().max(140),
});
export type PadraoVisual = z.infer<typeof padraoVisualSchema>;

/**
 * Rodada 13 ("cada post nasce de um viral real", docs/rodada-13-motor-de-virais.md): o desenho da capa do viral. O
 * motor passa ao post e a arte escolhe o molde por ele (acabou o "metade foto, metade texto" fixo).
 * - foto-cheia: foto ocupa a capa toda, texto por cima (com sombra ou faixa)
 * - foto-metade: foto numa parte, texto na outra
 * - so-tipografia: fundo liso ou textura, só o texto grande
 * - numero-gigante: um número enorme é o centro da capa
 * - print: print de tweet, conversa, comentário ou notificação
 * - pessoa-falando: rosto de pessoa em destaque com o texto (balão, legenda ou título)
 * - colagem: várias imagens ou recortes juntos
 * - objeto: um produto ou objeto em destaque com pouco texto
 */
export const LAYOUTS_CAPA = ["foto-cheia", "foto-metade", "so-tipografia", "numero-gigante", "print", "pessoa-falando", "colagem", "objeto"] as const;
export type LayoutCapa = (typeof LAYOUTS_CAPA)[number];
export const POSICOES_TEXTO = ["topo", "centro", "base"] as const;
export const TAMANHOS_TEXTO_CAPA = ["enorme", "grande", "medio"] as const;
/** Como o texto da capa marca a palavra que importa. */
export const DESTAQUES_CAPA = ["cor", "marca-texto", "sublinhado", "caixa", "nenhum"] as const;
export const FUNDOS_CAPA = ["escuro", "claro", "cor-viva", "foto"] as const;

export const capaReceitaSchema = z.object({
  layout: z.enum(LAYOUTS_CAPA),
  posicao_texto: z.enum(POSICOES_TEXTO),
  tamanho_texto: z.enum(TAMANHOS_TEXTO_CAPA),
  caixa_alta: z.boolean(),
  destaque: z.enum(DESTAQUES_CAPA),
  fundo: z.enum(FUNDOS_CAPA),
  /** Elementos que fazem a capa (até 4, curtos): "seta", "logo de marca conhecida", "emoji", "selo", "print de conversa". */
  elementos: z.array(z.string().trim().min(2).max(40)).max(4),
  /** Palavras do texto grande da capa (0 quando não há texto). */
  palavras: z.number().int().min(0).max(80),
});
export type CapaReceita = z.infer<typeof capaReceitaSchema>;

/** Uma lâmina (ou momento do vídeo) da receita: a função, o que diz, e como puxa a próxima. */
export const laminaReceitaSchema = z.object({
  /** A função da lâmina para outra empresa seguir ("abre a ferida: o custo que o leitor paga sem perceber"). */
  funcao: z.string().trim().min(3).max(140),
  /** O texto visível, resumido em até 140 caracteres, em português (dado do viral; o motor nunca copia). */
  texto: z.string().trim().max(140),
  /** Como esta lâmina puxa a próxima ("termina com pergunta", "promete o número na seguinte"); "" na última. */
  ponte: z.string().trim().max(120),
});
export type LaminaReceita = z.infer<typeof laminaReceitaSchema>;

/**
 * A receita do viral (VERSAO_ANALISE 8): tudo o que outra empresa precisa para fazer um post com o mesmo mecanismo,
 * o mesmo esqueleto e a mesma capa, com o assunto e as palavras dela. Coluna nicho_analises.receita.
 */
export const receitaViralSchema = z.object({
  qualidade_modelo: qualidadeModeloSchema.optional(),
  /** Proveniência registrada pelo servidor, nunca aceita diretamente da resposta da IA. */
  comparacao_modelo: z.object({ versao: z.literal(1), ids: z.array(z.string().min(1).max(100)).max(5), alvo_id: z.string().min(1).max(100) }).optional(),
  /** O mecanismo em uma frase: a tensão que prende e o que entrega ("pergunta que o dono não sabe responder, e a conta"). */
  mecanismo: z.string().trim().min(10).max(200),
  /** A dor do leitor que o post toca e como ela aparece; null quando o post não trabalha dor. */
  dor: z.object({ qual: z.string().trim().min(3).max(140), como_aparece: z.string().trim().min(3).max(160) }).nullable(),
  capa: capaReceitaSchema,
  /** Lâmina por lâmina (carrossel), uma só (imagem única, print), ou início, meio e fim (vídeo). */
  laminas: z.array(laminaReceitaSchema).min(1).max(12),
  legenda: z.object({
    /** Como a legenda abre ("continua a história da capa", "repete o gancho", "pergunta"). */
    abre_com: z.string().trim().min(3).max(120),
    tamanho: z.enum(["curta", "media", "longa"]),
    /** O post (capa ou lâmina) manda ler a legenda ou deixa algo em aberto que só a legenda fecha. */
    puxa_para_legenda: z.boolean(),
    /** O convite final como é ("comenta X que eu mando", "salva", "marca alguém"); "" sem convite. */
    convite: z.string().trim().max(120),
  }),
});
export type ReceitaViral = z.infer<typeof receitaViralSchema>;

/** O que a IA devolve sobre um viral, já validado. */
export const analiseViralSchema = z.object({
  formato: z.enum(FORMATOS_ANALISE),
  tipo_gancho: z.enum(TIPOS_GANCHO),
  /** O texto de abertura como aparece na capa (ou nos primeiros segundos do vídeo), em português. */
  texto_gancho: z.string().trim().min(3).max(200),
  /**
   * A capa não tem texto legível (Rodada 9): aí texto_gancho é a primeira linha da legenda, não o texto da capa.
   * Ausente nas análises antes da versão 7.
   */
  capa_sem_texto: z.boolean().optional(),
  /** Uma linha por lâmina ("Lâmina 1: número grande com o resultado"); vídeo, uma por momento. */
  estrutura: z.array(z.string().trim().min(2).max(160)).min(1).max(12),
  padrao_visual: padraoVisualSchema,
  gatilho_salvar: z.enum(GATILHOS_SALVAR),
  gatilho_compartilhar: z.enum(GATILHOS_COMPARTILHAR),
  emocao: z.enum(EMOCOES),
  tipo_conteudo: z.enum(TIPOS_CONTEUDO),
  /**
   * Modelo (nível 2 dos três níveis): um founder com celular e editor de arte consegue replicar. Calculado por
   * avaliarModelo (tipo de conteúdo, depende_de, gatilhos e o voto da IA), nunca só pela palavra da IA.
   */
  serve_de_modelo: z.boolean(),
  /** Do que o post depende; ["nenhum"] quando nada que um founder não tenha. */
  depende_de: z.array(z.enum(DEPENDE_DE)).min(1).max(5),
  /** Por que não é modelo, curto (para o admin); null quando é modelo. */
  motivo_nao_modelo: z.string().trim().min(3).max(160).nullable(),
  /**
   * O post fala do negócio, do produto, do cliente, da profissão ou de um problema do público do nicho. Fé, vida
   * pessoal, viagem, evento, lazer e relacionamento: false.
   */
  tema_do_nicho: z.boolean(),
  /** Afirma algo sem base: em saúde, contra a medicina, milagre, cura, dieta ou ritual sem evidência. */
  desinformacao: z.boolean(),
  idioma: z.enum(IDIOMAS),
  /** Uma frase para o founder, em português simples, sem jargão: por que este post foi tão salvo ou compartilhado. */
  por_que: z.string().trim().min(10).max(220),
  /** A receita (versão 8). Ausente nas análises antigas: o motor só escolhe como origem viral com receita. */
  receita: receitaViralSchema.optional(),
});
export type AnaliseViral = z.infer<typeof analiseViralSchema>;

/** Estilo da legenda queimada no Reels (os 5 do editor do vozel.ai, mais sem legenda e outro). */
export const ESTILOS_LEGENDA_REEL = ["destaque", "frase", "caixa", "salta", "discreta", "sem_legenda", "outro"] as const;
export const RITMOS_REEL = ["lento", "medio", "rapido"] as const;

/**
 * O que só assistindo ao Reels se sabe (Rodada 7): a análise pelo Gemini com o vídeo inteiro (imagem e áudio) guarda
 * isto em nicho_analises.video; a análise só pela capa deixa null. Para o motor: o padrão de Reels comprovado no
 * nicho (gancho falado, ritmo, legenda, onde vira).
 */
export const analiseVideoReelSchema = z.object({
  /** "gemini" (assistiu ao vídeo). */
  fonte: z.literal("gemini"),
  duracao_s: z.number().min(0).max(3600).nullable(),
  /** O que é DITO nos 3 primeiros segundos, na língua original; null sem fala. */
  gancho_fala: z.string().trim().max(200).nullable(),
  /** Texto escrito na tela nos 3 primeiros segundos que não é a legenda da fala; null sem texto. */
  texto_tela_3s: z.string().trim().max(200).nullable(),
  estilo_legenda: z.enum(ESTILOS_LEGENDA_REEL),
  ritmo: z.enum(RITMOS_REEL).nullable(),
  /** Segundo em que o vídeo muda de chave (revelação, resultado); null sem virada clara. */
  virada_s: z.number().min(0).max(3600).nullable(),
});
export type AnaliseVideoReel = z.infer<typeof analiseVideoReelSchema>;

export const STATUS_ANALISE = ["ok", "falhou"] as const;
export type StatusAnalise = (typeof STATUS_ANALISE)[number];

/** Uma linha de nicho_analises. */
export interface AnaliseViralGuardada extends Partial<AnaliseViral> {
  post_id: string;
  nicho: Nicho;
  status: StatusAnalise;
  tentativas: number;
  /** formato--tipo_gancho (coluna gerada no banco); null enquanto não há análise ok. */
  padrao_id: string | null;
  /** Caminho no bucket BUCKET_RADAR (<nicho>/<post_id>.webp), nunca URL; null sem imagem. */
  miniatura: string | null;
  modelo: string | null;
  /** Versão do pedido que gerou a análise (VERSAO_ANALISE). */
  versao: number;
  /** Reels analisado assistindo ao vídeo (Gemini); null quando a análise foi só pela capa. */
  video?: AnaliseVideoReel | null;
  custo_usd: number;
  erro: string | null;
  criado_em: string;
  atualizado_em: string;
}

/** Quantas vezes um viral é tentado antes de desistir. */
export const MAX_TENTATIVAS = 3;
/** Teto diário padrão em dólar (RADAR_ANALISE_TETO_DIA_USD troca). */
export const TETO_DIA_PADRAO_USD = 1;

export function caminhoMiniatura(nicho: string, postId: string): string {
  return `${nicho}/${postId.replace(/[^\w-]/g, "_")}.webp`;
}

export function padraoDaAnalise(a: Pick<AnaliseViral, "formato" | "tipo_gancho">): string {
  return `${a.formato}--${a.tipo_gancho}`;
}

const MOTIVO_TIPO: Partial<Record<TipoConteudo, string>> = {
  sorteio: "Sorteio",
  promocao: "Promoção ou venda",
  noticia: "Notícia do dia",
  humor: "Humor sem lição que se replique",
  outro: "Não é conteúdo que um founder replica",
};

/**
 * A regra final de "modelo" (três níveis, decisão do Bruno de 29/09, e reauditoria N1): do tema do nicho; sem
 * desinformação; tipo educativo, opinião, história, bastidor ou prova; não depende de produção cara, celebridade,
 * parceria paga nem estilo de vida da marca; tem gatilho de salvar ou de compartilhar; e a IA não viu motivo contra.
 * O primeiro motivo que falha vira motivo_nao_modelo.
 */
export function avaliarModelo(a: {
  tipo_conteudo: TipoConteudo;
  depende_de: readonly DependeDe[];
  gatilho_salvar: GatilhoSalvar;
  gatilho_compartilhar: GatilhoCompartilhar;
  /** O voto da IA; false com o motivo dela. */
  modelo_ia: boolean;
  motivo_ia?: string | null;
  /** Ausente conta como fora do tema: sem a confirmação, não é modelo. */
  tema_do_nicho?: boolean;
  desinformacao?: boolean;
}): { serve_de_modelo: boolean; motivo_nao_modelo: string | null } {
  const nao = (motivo: string) => ({ serve_de_modelo: false, motivo_nao_modelo: motivo.slice(0, 160) });
  if (a.desinformacao) return nao("Afirmação sem base (desinformação)");
  if (a.tema_do_nicho !== true) return nao(a.motivo_ia?.trim() ? `Fora do tema do nicho: ${a.motivo_ia.trim()}` : "Fora do tema do nicho");
  if (!(TIPOS_MODELO as readonly string[]).includes(a.tipo_conteudo)) return nao(MOTIVO_TIPO[a.tipo_conteudo] ?? "Tipo de conteúdo que não se replica");
  const depende = a.depende_de.find((d) => d !== "nenhum");
  if (depende) return nao(ROTULO_DEPENDE_DE[depende]);
  if (a.gatilho_salvar === "nenhum" && a.gatilho_compartilhar === "nenhum") return nao("Sem motivo claro para salvar ou compartilhar");
  if (!a.modelo_ia) return nao(a.motivo_ia?.trim() || "A análise viu algo que um founder não replica");
  return { serve_de_modelo: true, motivo_nao_modelo: null };
}
