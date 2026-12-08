// Rodada 15B: contrato comum do avaliador de 100 pontos, dos arquétipos e da origem dos números.
// Prisma implementa o avaliador (objetivo em código + subjetivo numa chamada Sonnet separada); Forja grava `arquetipo`
// e `origem_numeros` no post e roda o ciclo gerar → avaliar → reescrever; Vitral grava `estilo_visual` e a identidade.
// Contrato: docs/rodada-15b/contrato-avaliador.md. Mudar algo aqui: avise o Maestro antes.
import type { RegraMotor } from "@/lib/regras-motor/contrato";

/**
 * Os cinco arquétipos em rotação por marca. Sem caso real cadastrado, só "cena_do_grupo", "erro_comum" ou "confronto".
 * Rodada 15C (decisão do Bruno, 05/10): "cena_do_grupo" (um grupo do público se reconhece numa cena que todos viveram,
 * com ou sem humor de nicho) é o quinto e abre a rotação: é o mecanismo dos posts de nota mais alta dele.
 */
export const ARQUETIPOS = ["cena_do_grupo", "historia", "numero", "erro_comum", "confronto"] as const;
export type Arquetipo = (typeof ARQUETIPOS)[number];

/** Arquétipos que dependem de caso ou número real das fontes da marca. */
export const ARQUETIPOS_COM_DADO: readonly Arquetipo[] = ["historia", "numero"];

/** De onde veio um número do post (as fontes que `checar-numeros.ts` já conhece). */
export type FonteNumero = "site" | "respostas" | "memoria" | "materiais" | "noticias" | "pesquisa" | "conta_instagram";

export interface OrigemNumero {
  /** O número como está no texto ("14%", "R$ 312", "vinte clientes"). */
  numero: string;
  fonte: FonteNumero;
  /** O trecho da fonte que contém o número (até ~160 caracteres), para auditoria. */
  trecho: string;
  /** Quando o número é conta de dois números próximos da mesma fonte. */
  conta?: "soma" | "diferenca" | "porcentagem";
}

/** O estilo da imagem do carrossel (um só por post). */
export type EstiloVisual = "foto_real" | "foto_ia_realista" | "tipografia";

/**
 * Pesos da régua do Bruno (somam 100). Rodada 15C (Fase 2, aprovada pelo Bruno): pela regressão das notas dele
 * (data/referencias-bruno/dados/regressao-subnotas.md), "mandaria para alguém" entra com o maior peso depois do gancho,
 * "salvaria" ganha critério próprio e a voz cai para 5. Pontuação e variação saem dos pontos e viram portão em código.
 */
export const PESOS = {
  gancho: 25,
  /** Mandaria para alguém: identificação de grupo, destinatário concreto, emoção ou humor que se mostra a outra pessoa. */
  compartilhavel: 20,
  /** Salvaria: algo concreto para guardar e usar depois. */
  utilidade: 15,
  historia: 15,
  /** Imagem e design. */
  imagem: 15,
  voz: 5,
  /** A chamada final. */
  chamada: 5,
} as const;
export type Criterio = keyof typeof PESOS;

/**
 * Portão em código: não dá nem tira ponto; a peça não sai como está. "pontuacao" (o pontuador do motor muda o texto),
 * "variacao" (arquétipo igual ao último da marca), "voz_ia" (o avaliador viu cara de IA: reescrever a voz) e, na Rodada 16,
 * "humor_contra_cliente" (o humor ri do cliente que a marca quer atrair, com a frase citada) e "texto_confuso" (K1 ou K2
 * "não", com a frase citada: quem não conhece a marca se perde ou o post segue mais de um fio; a K4 e a K5 só tiram
 * ponto e orientam a cirurgia, decisão do Bruno de 06/10) e, na Rodada 18 (FIDELIDADE=1), "fidelidade" (o juiz de
 * fidelidade cita a frase que as fontes da conta não sustentam). O número sem origem continua em `zerado`.
 */
export type RegraPortao = "pontuacao" | "variacao" | "voz_ia" | "humor_contra_cliente" | "texto_confuso" | "fidelidade";
export interface Portao {
  regra: RegraPortao;
  motivo: string;
}

/** Uma imagem da peça para o avaliador ver (lâmina renderizada ou mídia do radar), em base64. */
export interface ImagemPeca {
  media_type: "image/jpeg" | "image/png" | "image/webp";
  data: string;
  /** A lâmina (1 é a capa), quando se sabe. */
  lamina?: number;
}

export interface Desconto {
  criterio: Criterio;
  pontos: number;
  /** O motivo em uma frase, para o founder e para a reescrita ("O gancho tem 15 palavras; o teto é 12."). */
  motivo: string;
  /** "codigo" (checagem objetiva) ou "modelo" (rubrica subjetiva). */
  por: "codigo" | "modelo";
}

export interface ResultadoAvaliacao {
  /** 0 a 100. Zero quando `zerado`. */
  nota: number;
  /** Pontos ganhos por critério (cada um até o peso dele). */
  criterios: Record<Criterio, number>;
  descontos: Desconto[];
  /** Número sem origem nas fontes da marca: zera o post, independente da nota. */
  zerado: boolean;
  motivo_zero?: string;
  /** Critérios que perderam ponto, na ordem do maior desconto: é o que a reescrita ataca. */
  reescrever: Criterio[];
  /** Regras de portão que a peça quebrou (vazio: passou). Com portão, a peça não sai como está, mesmo com nota alta. */
  portao: Portao[];
  /** Custo da chamada subjetiva (0 quando só código). */
  dolares: number;
  /**
   * Rodada 16 (conserto cirúrgico da Forja): as respostas do modelo por pergunta (id, sim/não/não sei, motivo), para o
   * conserto saber qual lâmina a U7 e a H11 reprovaram. Ausente quando só o código avaliou.
   */
  respostas?: { id: string; r: "sim" | "nao" | "nao_sei"; motivo: string }[];
  /**
   * Rodada 16 (texto claro): o resumo cego que o modelo escreve lendo só as lâminas (quem, o que aconteceu e por quê, com
   * as causas), para o motor comparar com o fio da pauta (fio.ts: fioBate, causasDemais). Ausente quando só o código.
   */
  resumo?: { frase: string; quem: string; causas: string[] };
}

/** O que o avaliador precisa além do post. */
export interface EntradaAvaliacao {
  /** Os textos das fontes da marca (o mesmo de `textosDasFontes`), para conferir número sem origem. */
  fontes: (string | null | undefined)[];
  /** Arquétipos recentes da marca, o mais novo primeiro (para o critério de variação). */
  arquetipos_recentes: Arquetipo[];
  /** Nicho, para regras de saúde (psicologia, fitness) e para a rubrica. */
  nicho: string;
  /** Regionalismo configurado na marca ("gaúcho", ...) ou null: sem ele, "teu", "bah", "tri" descontam. */
  regionalismo: string | null;
  /** Objetivo da pessoa obtido do contexto (autoridade, viralização, vendas): ajusta o que conta como bom gatilho. */
  objetivo: string | null;
  /** Sem chamada ao modelo (só a parte objetiva; testes e ciclo sem orçamento). */
  so_codigo?: boolean;
  /**
   * Rodada 18 (fidelidade aos fatos): a conta e, se quiser, o modelo do juiz de fidelidade. Só roda com FIDELIDADE=1 e sem
   * so_codigo; sem `llm`, usa o modelo escolhido por usoDoJuiz (o dos posts). Sem este campo, nada muda.
   */
  fidelidade?: { conta: import("./../fidelidade-juiz").ContaDoJuiz; llm?: import("@/lib/llm").LLM };
  /** As imagens da peça (lâminas renderizadas), quando houver: o avaliador vê a arte além do texto. */
  imagens?: ImagemPeca[];
  /**
   * Rodada 17: as regras do motor (as ligadas; as outras são ignoradas) cuja pergunta o avaliador também faz, com id
   * RM-<8 do uuid>. Só tiram ponto, nunca abrem portão. Quem chama passa a lista (o avaliador não lê o banco); sem ela,
   * o avaliador é o de sempre.
   */
  regras?: readonly RegraMotor[];
}

/** Nota de um gancho candidato (passo 2 do ciclo): 0 a 25, mesma régua do critério "gancho". */
export interface NotaGancho {
  texto: string;
  arquetipo: Arquetipo;
  nota: number;
  motivos: string[];
  /**
   * Rodada 16 (prevenção, a H12 nos ganchos): o gancho ri do cliente que a marca quer atrair (dá a ele um defeito de
   * caráter, ou faz o "você" de bobo). O ciclo troca esse gancho antes de virar post.
   */
  ri_do_cliente?: boolean;
}

/** Aviso quando o ciclo não chega a 80 depois das voltas. */
export const NOTA_MINIMA = 80;
