// Mockups no fim do onboarding (Rodada 5, parte 5): 6 a 8 tipos de post desenhados com a marca, a partir dos padrões
// curados da biblioteca de virais do nicho e de frases-modelo preenchidas com o que o onboarding extraiu. Nenhuma
// chamada de LLM nem de imagem. A pessoa marca "gostei" ou "não quero" (ou nada), as escolhas vão em
// preferencias.mockups e o motor usa na primeira pauta e nas seguintes. Sem dependência de servidor: a tela importa daqui.
import { z } from "zod";
import type { Cena } from "@/lib/editor/cena";
import type { ViralParecido } from "@/lib/radar/contrato";
import type { Formato, Rede, TemplateId, TipoGancho } from "@/lib/types";

export const MIN_MOCKUPS = 6;
export const MAX_MOCKUPS = 8;

/**
 * O que o mockup mostra (R10): o molde da lâmina de destaque (passo, checklist, comparação, número, grifo), o print de
 * opinião, o bastidor, o antes e depois (só com duas fotos reais) e o vídeo curto com a frase escrita na tela.
 */
export const MOLDES_MOCKUP = ["passo", "checklist", "comparacao", "numero", "opiniao", "frase", "bastidor", "antes-depois", "roteiro"] as const;
export type MoldeMockup = (typeof MOLDES_MOCKUP)[number];

export const OPINIOES_MOCKUP = ["gostei", "nao_quero"] as const;
export type OpiniaoMockup = (typeof OPINIOES_MOCKUP)[number];

/** Um tipo de post para a pessoa ver com a marca dela. */
export interface Mockup {
  /** Igual a padrao_id: o padrão da biblioteca de virais (formato + tipo de abertura). */
  id: string;
  padrao_id: string;
  /** Formato da biblioteca (carrossel, lista, citacao, antes-depois...); "video" no vídeo curto. */
  formato: Formato | "video";
  /** O molde que o exemplo mostra (um de cada na tela). */
  molde: MoldeMockup;
  /** A lâmina que mostra o molde (0: a capa; 1: o passo, o checklist ou a comparação do carrossel). */
  lamina_destaque: number;
  /**
   * Por que este tipo de post funciona, em português simples: o porquê do viral de referência do radar quando há um;
   * senão, o do molde (sem número nem fato).
   */
  por_que_funciona: string;
  /** Só no vídeo curto: a frase escrita na tela nos 3 primeiros segundos (até 42 caracteres). */
  roteiro?: { gancho_tela: string };
  /** Nome do formato para a tela ("Carrossel", "Citação"...). */
  formato_nome: string;
  /** Tipo de abertura (gancho) do padrão e o nome dele ("Pergunta", "Número"...). */
  tipo_gancho: TipoGancho;
  abertura_nome: string;
  /** Nome em português simples ("Carrossel que abre com uma pergunta"), sem jargão. */
  nome_simples: string;
  /** Uma frase para o founder, em português simples, sem jargão (sem gancho, slide, CTA nem tweet). */
  descricao: string;
  rede: Rede;
  template: TemplateId;
  /** A frase de abertura preenchida (o texto grande da capa). */
  frase: string;
  /** De onde veio a frase: palavras da pessoa no onboarding, o site, ou só o modelo do formato. */
  frase_origem: "voce" | "site" | "modelo";
  /** Cena em camadas com as cores, fontes e logo da marca: desenhe a lâmina 0 (capa) com o LaminaCena. */
  cena: Cena;
  /**
   * Um post real do nicho com este padrão, para provar que ele funciona: do radar (múltiplo sobre o normal do perfil,
   * miniatura, porquê) ou, sem radar, da base curada (o número que o post mostrava). null quando não há exemplo com
   * link. Mesmo tipo do "Ver virais parecidos": a tela usa textoDoNumero e o link.
   */
  prova?: ViralParecido | null;
}

/** O padrão de vídeo mais forte do nicho no radar (padroesDeVideoDoNicho), com a prova; null sem vídeo no radar. */
export interface VideoDosMockups {
  padrao_id: string;
  tipo_gancho: TipoGancho;
  prova?: ViralParecido | null;
}

/** Corpo de POST /api/mockups. O mesmo brand e as mesmas preferências que o onboarding manda para /api/analyze. */
export interface PedidoMockups {
  brand: unknown;
  preferencias?: unknown;
  /** De 6 a 8 (padrão 8). */
  quantidade?: number;
}

export interface RespostaMockups {
  mockups: Mockup[];
}

/** Uma escolha guardada: o que o motor precisa para preferir ou evitar o padrão. */
export const escolhaMockupSchema = z.object({
  padrao_id: z.string().trim().min(1).max(80),
  formato: z.string().trim().min(1).max(40),
  tipo_gancho: z.string().trim().min(1).max(40),
  template: z.string().trim().min(1).max(40),
  /** R10: o molde que a pessoa viu (passo, checklist...). Escolhas antigas vêm sem. */
  molde: z.enum(MOLDES_MOCKUP).optional().catch(undefined),
});
export type EscolhaMockup = z.infer<typeof escolhaMockupSchema>;

/**
 * preferencias.mockups: vai junto nas preferências da geração (sem conta) e no contexto salvo da conta
 * (PUT /api/conta/contexto, o mesmo objeto). "Sem opinião" não entra em nenhuma lista.
 */
export const escolhasMockupsSchema = z.object({
  gostei: z.array(escolhaMockupSchema).max(MAX_MOCKUPS * 2).default([]),
  nao_quero: z.array(escolhaMockupSchema).max(MAX_MOCKUPS * 2).default([]),
});
export type EscolhasMockups = z.infer<typeof escolhasMockupsSchema>;

/** A escolha de um mockup, pronta para ir para preferencias.mockups. */
export function escolhaDoMockup(m: Pick<Mockup, "padrao_id" | "formato" | "tipo_gancho" | "template"> & Partial<Pick<Mockup, "molde">>): EscolhaMockup {
  return { padrao_id: m.padrao_id, formato: m.formato, tipo_gancho: m.tipo_gancho, template: m.template, ...(m.molde ? { molde: m.molde } : {}) };
}
