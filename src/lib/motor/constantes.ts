// Listas do onboarding, sem zod, para poderem ir ao navegador sem pesar o bundle.

export const OBJETIVOS = [
  { id: "autoridade_founder", nome: "Ser referência no assunto" },
  { id: "gerar_clientes", nome: "Gerar clientes" },
  { id: "lancar_produto", nome: "Lançar produto" },
  { id: "contratar", nome: "Contratar gente boa" },
  { id: "atrair_investidor", nome: "Atrair investidor" },
  { id: "comunidade", nome: "Construir comunidade" },
] as const;
export type ObjetivoId = (typeof OBJETIVOS)[number]["id"];

export const FORMATOS_MOTOR = [
  { id: "estatico", nome: "Post estático" },
  { id: "carrossel", nome: "Carrossel" },
  { id: "noticia_comentada", nome: "Notícia comentada" },
  { id: "print_de_tweet", nome: "Print de tweet" },
  { id: "citacao", nome: "Citação" },
  { id: "dado_de_impacto", nome: "Dado de impacto" },
  { id: "bastidor", nome: "Bastidor" },
] as const;
export type FormatoMotor = (typeof FORMATOS_MOTOR)[number]["id"];

/**
 * Rodada 15 (plano de chamadas, docs/rodada-15/plano-de-chamadas.md): como o público responde a cada post. O founder
 * escolhe antes de cada geração (ou aceita o recomendado); o motor distribui pelas vagas e escreve uma chamada só por
 * post, do tipo combinado. Sem zod: vai ao navegador.
 */
export const TIPOS_CHAMADA = [
  { id: "salvar", nome: "Salvar para depois", pede: "guardar para usar depois", tende: "salvamentos" },
  { id: "compartilhar", nome: "Mandar para alguém", pede: "mandar para alguém que precisa ver", tende: "alcance (envios)" },
  { id: "comentar", nome: "Comentar", pede: "responder uma pergunta ou dar opinião", tende: "comentários" },
  { id: "material_dm", nome: "Material no direct", pede: "comentar a palavra e receber o material no direct", tende: "comentários, conversa e contatos" },
  { id: "direct", nome: "Chamar no direct", pede: "chamar no direct", tende: "conversa e clientes" },
  { id: "link", nome: "Ir ao link", pede: "ir ao link da bio ou ao site", tende: "cliques" },
  { id: "sem_chamada", nome: "Sem chamada", pede: "nada: só a história", tende: "identificação" },
] as const;
export type TipoChamada = (typeof TIPOS_CHAMADA)[number]["id"];
/**
 * Rodada 15, volta final (decisão do Bruno): "O que você pode mandar no direct?". Sem material, o material no direct não
 * aparece nem é recomendado; "produto" faz a chamada de direct apresentar o produto. Vai ao navegador.
 */
export const OFERTAS_DIRECT = [
  { id: "nada", nome: "Nada por enquanto" },
  { id: "material", nome: "Um material (descreva)" },
  { id: "produto", nome: "Apresentar o produto" },
] as const;
export type OfertaDirect = (typeof OFERTAS_DIRECT)[number]["id"];
/** Até quantos caracteres a descrição do material que o founder manda no direct. */
export const MAX_DESCRICAO_MATERIAL = 200;
/** Até quantos caracteres a observação livre do founder sobre as chamadas. */
export const MAX_OBSERVACAO_CHAMADAS = 500;

/**
 * Frequência por estágio (Rodada 8, docs/pesquisa/frequencia-ideal.md, seção 5.1): peças por semana em cada rede, e
 * não um número só para todas. Os ids seguem os de antes, porque as contas guardaram "leve", "constante" e "intenso".
 * Rede fora da tabela (X, Facebook) segue o número do LinkedIn. Stories e a página da empresa não contam.
 */
export const FREQUENCIAS = [
  { id: "leve", nome: "Começando", porSemana: 4, porRede: { instagram: 2, linkedin: 2 }, mix: "Instagram: 1 Reel e 1 carrossel. LinkedIn: 2 posts.", tempo: "25 a 35 min por semana" },
  { id: "constante", nome: "Constante", porSemana: 7, porRede: { instagram: 4, linkedin: 3 }, mix: "Instagram: 3 Reels e 1 carrossel. LinkedIn: 3 posts.", tempo: "50 a 70 min por semana" },
  { id: "intenso", nome: "Acelerando", porSemana: 9, porRede: { instagram: 5, linkedin: 4 }, mix: "Instagram: 4 Reels e 1 carrossel. LinkedIn: 4 posts.", tempo: "1h30 a 2h por semana" },
] as const;
export type Frequencia = (typeof FREQUENCIAS)[number]["id"];

/** Estágio sugerido pelas duas perguntas do onboarding, com o que mostrar ao lado. */
export interface EstagioSugerido {
  frequencia: Frequencia;
  /** Não grava: o carrossel ocupa o lugar do Reel (a pauta sai sem roteiros de vídeo). */
  sem_reel: boolean;
  mix: string;
  tempo: string;
  /** Uma frase curta do porquê; vazia sem resposta. */
  porque: string;
}

/**
 * O estágio pelas duas perguntas (docs/pesquisa/frequencia-ideal.md, 5.3 e 6). Puro, vai ao navegador. Quem não grava
 * começa em "Começando" com carrossel no lugar do Reel; até 30 min, "Começando"; 1 hora, mais de 1 hora ou sem
 * resposta, "Constante" (o padrão). Ninguém começa em "Acelerando": subir de degrau só depois de 8 semanas firmes, pelo
 * ajuste de 4 semanas da reunião de sexta.
 */
export function estagioSugerido({ tempo_semana, grava_video }: { tempo_semana?: "ate_30" | "ate_1h" | "mais_1h"; grava_video?: "sim" | "nao" }): EstagioSugerido {
  const leve = FREQUENCIAS[0];
  const constante = FREQUENCIAS[1];
  if (grava_video === "nao")
    return {
      frequencia: leve.id,
      sem_reel: true,
      mix: "Instagram: 2 carrosséis. LinkedIn: 2 posts.",
      tempo: leve.tempo,
      porque: "Sem vídeo por enquanto: comece no Começando, com carrossel no lugar do Reel.",
    };
  if (tempo_semana === "ate_30")
    return { frequencia: leve.id, sem_reel: false, mix: leve.mix, tempo: leve.tempo, porque: "Com até 30 minutos, o Começando cabe na semana sem perder o ritmo." };
  return {
    frequencia: constante.id,
    sem_reel: false,
    mix: constante.mix,
    tempo: constante.tempo,
    porque: tempo_semana || grava_video ? "Comece no Constante; com 8 semanas firmes, a gente sugere subir." : "",
  };
}

/** Réguas de 0 a 1. 0 = lado esquerdo (formal, técnico, sério, cauteloso). */
export const REGUAS_TOM = [
  { id: "formal_descontraido", esquerda: "formal", direita: "descontraído" },
  { id: "tecnico_simples", esquerda: "técnico", direita: "simples" },
  { id: "serio_humor", esquerda: "sério", direita: "bem-humorado" },
  { id: "cauteloso_provocador", esquerda: "cauteloso", direita: "provocador" },
] as const;
