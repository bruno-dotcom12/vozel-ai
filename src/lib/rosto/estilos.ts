/**
 * Fotos novas do founder criadas por IA a partir das fotos dele (Rodada 5). Contrato entre a tela (Vitral) e o
 * servidor (Lente): os estilos prontos, a versão do texto de consentimento e o formato de cada foto criada.
 *
 * Guardas (docs/rodada-5-rosto-do-founder.md): nunca o rosto de outra pessoa real; o do founder só com consentimento
 * explícito e revogável; referência só de foto marcada "Sou eu"; nada que invente fato (palco, evento, cliente na
 * cena, logo de outra marca, antes e depois, ambiente médico se ele não for da saúde); toda criada fica marcada e só
 * entra num post depois de aprovada.
 */

/** Muda quando o texto de consentimento muda: o servidor guarda qual versão a pessoa aceitou. */
export const VERSAO_CONSENTIMENTO = "2026-09-29";

/** Para que post o estilo serve (a tela agrupa por isso: o founder escolhe pensando no post). */
export type UsoEstilo = "opiniao" | "tutorial" | "capa";

export interface EstiloRosto {
  id: string;
  /** Nome curto para o botão. */
  nome: string;
  /** Uma linha para a pessoa entender o resultado. */
  descricao: string;
  bomPara: readonly UsoEstilo[];
  // Partes da cena para o prompt (em inglês). Cada estilo tem as suas, para as fotos de um pedido não saírem iguais
  // (Rodada 10: no teste cego, as 6 saíram com o mesmo sorriso e a mesma luz). Só a pessoa, sem marca, sem evento.
  enquadramento: string;
  expressao: string;
  cenario: string;
  luz: string;
  /**
   * Rodada 10 (banca 3 do Prisma): a expressão e o ângulo que o estilo pede. "neutra" só com uma foto "Sou eu" sem
   * sorrir, "perfil" só com uma de lado (sem elas, o gerador inventa o rosto e envelhece a pessoa). "qualquer": o rosto
   * sai pequeno e espontâneo.
   */
  expressao_alvo: "sorriso" | "neutra" | "qualquer";
  angulo_alvo: "frente" | "tres_quartos" | "perfil";
  /**
   * Rodada 17 (acervo de founders do Ocre, padroes.md): serve de capa no registro que mais rende, o rosto perto ou da
   * cintura para cima, em foto espontânea de celular, luz natural e lugar de trabalho (rende 1,3 da mediana do perfil; a de
   * estúdio, 0,7; o rosto pequeno, 0,4). O corpo inteiro de longe e o retrato de fundo liso de estúdio não são de capa. Só
   * orienta (a tela e o teste real escolhem por ela); `bomPara` e o agrupamento da tela não mudam.
   */
  paraCapa: boolean;
  /**
   * Rodada 18 (variedade do rosto): o estilo pede rosto sério, sem sorriso. As referências são todas de sorriso e o gerador as
   * segue: sem esta ordem no prompt, até o estilo calmo saía sorrindo (3 de 5 fotos na prova de 07/10). Fala, risada e sorriso
   * leve não levam a marca.
   */
  sem_sorriso?: true;
}

// Os ids antigos continuam (fotos já criadas guardam o id do estilo).
export const ESTILOS_ROSTO: readonly EstiloRosto[] = [
  {
    id: "falando-camera", nome: "Falando para a câmera", descricao: "Como num vídeo, no meio de uma frase.", bomPara: ["opiniao"],
    enquadramento: "chest-up at eye level, like a frame from a video call", expressao: "speaking mid-sentence, mouth naturally open, one hand gesturing, direct eye contact",
    cenario: "their own ordinary workspace behind them, with a shelf, a door and a window in view", luz: "room light mixed with daylight from a window on one side",
    expressao_alvo: "neutra", angulo_alvo: "frente", paraCapa: true,
  },
  {
    id: "pensando", nome: "Pensando", descricao: "Olhar para o lado, mão perto do queixo.", bomPara: ["opiniao", "tutorial"],
    enquadramento: "medium close-up, slightly from the side", expressao: "thinking, hand resting near the chin, eyes looking slightly off-camera",
    cenario: "a calm everyday room with shelves, a door and a lamp in view behind", luz: "cool soft daylight, low contrast",
    expressao_alvo: "neutra", angulo_alvo: "tres_quartos", paraCapa: false, sem_sorriso: true,
  },
  {
    id: "fundo-liso-serio", nome: "Sério, fundo liso", descricao: "Expressão séria, firme.", bomPara: ["opiniao"],
    enquadramento: "chest-up, centred, straight to camera", expressao: "serious and firm, lips closed, steady eye contact",
    cenario: "an ordinary office wall painted a dark colour, with a door frame at the edge of the picture", luz: "overhead room light with a little window light from the side",
    expressao_alvo: "neutra", angulo_alvo: "frente", paraCapa: false, sem_sorriso: true,
  },
  {
    id: "perfil-janela", nome: "Olhando a janela", descricao: "De perfil, luz natural da janela.", bomPara: ["opiniao"],
    enquadramento: "true side profile, chest-up, the person on one third of the frame", expressao: "quiet and reflective, eyes on the distance",
    cenario: "a neutral room beside a large window", luz: "low warm sunlight through the window, soft shadows",
    expressao_alvo: "neutra", angulo_alvo: "perfil", paraCapa: false, sem_sorriso: true,
  },
  {
    id: "explicando", nome: "Explicando algo", descricao: "Gesticulando como quem explica um passo.", bomPara: ["tutorial"],
    enquadramento: "waist-up, frontal, both hands visible", expressao: "explaining a point, eyebrows raised, hands open in an explaining gesture",
    cenario: "a plain light-colored wall with nothing on it", luz: "bright ordinary indoor light from ceiling lamps and a window",
    expressao_alvo: "neutra", angulo_alvo: "frente", paraCapa: false,
  },
  {
    id: "mesa-trabalho", nome: "Na mesa de trabalho", descricao: "Escrevendo num caderno, mesa simples.", bomPara: ["tutorial"],
    enquadramento: "high-angle medium shot over the desk", expressao: "concentrating, eyes down on the notebook",
    cenario: "a simple wooden desk with a plain notebook and pen, tidy neutral background", luz: "warm desk lamp light with a cool window fill",
    expressao_alvo: "neutra", angulo_alvo: "tres_quartos", paraCapa: false, sem_sorriso: true,
  },
  {
    id: "cafe-notebook", nome: "No café", descricao: "Sentado com o notebook, café neutro.", bomPara: ["tutorial"],
    enquadramento: "seated at a small table, medium shot from across the table", expressao: "focused on the laptop, lips slightly pressed together",
    cenario: "a quiet neutral cafe, plain unbranded laptop and cup, no other people", luz: "warm indoor light mixed with daylight from a side window",
    expressao_alvo: "neutra", angulo_alvo: "tres_quartos", paraCapa: false, sem_sorriso: true,
  },
  {
    id: "meio-corpo-escritorio", nome: "No escritório", descricao: "Meio corpo, escritório claro ao fundo.", bomPara: ["capa", "tutorial"],
    enquadramento: "waist-up, three-quarter angle, slightly off-centre", expressao: "calm and attentive, mouth relaxed",
    cenario: "a bright ordinary workspace behind, plain walls, a plant and a desk with a closed laptop, no other people", luz: "diffuse daylight from large windows",
    expressao_alvo: "neutra", angulo_alvo: "tres_quartos", paraCapa: true, sem_sorriso: true,
  },
  {
    id: "rindo", nome: "Rindo de verdade", descricao: "Risada espontânea, olhos apertados.", bomPara: ["capa"],
    enquadramento: "waist-up candid frame, slightly tilted horizon", expressao: "a genuine laugh caught mid-moment, eyes crinkled, head slightly tilted back",
    cenario: "an outdoor terrace with greenery, a railing and the building wall in view", luz: "bright open shade with warm bounce light",
    expressao_alvo: "sorriso", angulo_alvo: "frente", paraCapa: true,
  },
  {
    id: "retrato-sorrindo", nome: "Sorriso leve", descricao: "De frente, sorriso leve, fundo liso.", bomPara: ["capa"],
    enquadramento: "head-and-shoulders portrait at eye level, facing the camera", expressao: "relaxed, warm natural smile, the same smile the person shows in the reference photos",
    cenario: "a plain warm-grey wall at home with a door frame at the edge of the picture", luz: "daylight from a window on the left, the other side a little darker",
    expressao_alvo: "sorriso", angulo_alvo: "frente", paraCapa: false,
  },
  {
    id: "bracos-cruzados-rua", nome: "Na rua", descricao: "Em pé, braços cruzados, rua ao fundo.", bomPara: ["capa"],
    enquadramento: "waist-up, standing, arms loosely crossed, the face large enough to read on a phone", expressao: "confident and composed, direct gaze",
    cenario: "a quiet tree-lined city sidewalk with buildings and trees in clear view, no signage, no other people", luz: "overcast daylight, even and soft",
    expressao_alvo: "neutra", angulo_alvo: "frente", paraCapa: true, sem_sorriso: true,
  },
  {
    id: "caminhando-rua", nome: "Caminhando", descricao: "Andando na rua, foto espontânea.", bomPara: ["capa"],
    enquadramento: "full body mid-stride, from a distance with a long lens", expressao: "natural and unposed, looking ahead",
    cenario: "a quiet residential street, no signage, no other people", luz: "early morning sun, long soft shadows",
    expressao_alvo: "qualquer", angulo_alvo: "tres_quartos", paraCapa: false,
  },
] as const;

/** Roupas neutras e lisas, uma por foto do mesmo pedido (antes, todas saíam com a mesma camisa clara). */
export const ROUPAS_ROSTO: readonly string[] = [
  "a dark navy crew-neck knit sweater",
  "a charcoal t-shirt under an open unstructured blazer",
  "an olive green casual button-up shirt with sleeves rolled up",
  "a black fine-knit turtleneck",
  "a mid-blue denim shirt",
  "a terracotta crew-neck t-shirt",
  "an oatmeal knit sweater",
  "a deep burgundy knit polo",
];

export function estiloPorId(id: string): EstiloRosto | undefined {
  return ESTILOS_ROSTO.find((e) => e.id === id);
}

/** Estilos que servem para um tipo de post. */
export function estilosPara(uso: UsoEstilo): EstiloRosto[] {
  return ESTILOS_ROSTO.filter((e) => e.bomPara.includes(uso));
}

/** "Criar variação desta" pede { estilos: [], base_midia_id }: o servidor cria esta quantidade de variações da foto. */
export const VARIACOES_POR_BASE = 2;

/** Quantos estilos dá para pedir de uma vez. */
export const MAX_ESTILOS_POR_PEDIDO = 3;

/**
 * O que a tela diz de cada código de erro de uma foto criada (o servidor guarda o código; o founder lê a frase). Rodada 18: entram os dois
 * do portão de idade e parecença, e os de antes ganham frase (a tela mostrava o código).
 */
const TEXTOS_DE_ERRO_DA_FOTO: Record<string, string> = {
  sem_referencia: "Não achamos uma foto sua marcada como Sou eu para servir de referência.",
  fila_cheia: "O criador de fotos está cheio agora. Tente de novo em alguns minutos.",
  limite_provedor: "O criador de fotos está cheio agora. Tente de novo em alguns minutos.",
  recusada_provedor: "O gerador recusou esta foto. Tente outro estilo.",
  sem_chave: "A criação de fotos com IA não está ligada agora.",
  interrompida: "A criação foi interrompida. Tente de novo.",
  falhou: "Não deu para criar esta foto agora. Tente de novo.",
  envelheceu: "A foto saiu com mais idade do que a sua, mesmo depois de tentar de novo. Seus créditos voltaram. Tente de novo ou mande uma foto sua séria.",
  nao_parecida: "A foto não ficou parecida com você, mesmo depois de tentar de novo. Seus créditos voltaram. Tente outro estilo.",
};
export function textoDoErroDaFoto(codigo: string | null | undefined): string | null {
  if (!codigo) return null;
  return TEXTOS_DE_ERRO_DA_FOTO[codigo] ?? TEXTOS_DE_ERRO_DA_FOTO.falhou;
}

export type EstadoGerada = "gerando" | "pendente" | "aprovada" | "recusada" | "erro";

/** Uma foto criada com IA (é uma mídia da biblioteca com origem "gerada_ia"). */
export interface Gerada {
  id: string;
  url: string;
  /** Rodada 10: a foto original usada de referência (link assinado), para comparar lado a lado; null sem ela. */
  referencia_url?: string | null;
  estilo: string;
  estado: EstadoGerada;
  erro: string | null;
  /** Rodada 18: a frase pronta do erro (a tela mostra esta, não o código). */
  erro_texto?: string;
  /** Foto de onde saiu a variação ("Criar variação desta"), ou null. */
  base_midia_id: string | null;
  /** Rodada 18: aviso de idade, quando o estilo pedia foto séria ou de perfil que as referências não tinham (texto pronto). */
  aviso?: string;
  largura: number;
  altura: number;
  criado_em: string;
}

export interface Consentimento {
  dado: boolean;
  em: string | null;
  versao: string | null;
}

/** Enquanto alguma foto está sendo criada (leva de 30 s a 2 min), a tela consulta de novo a cada tanto. */
export const INTERVALO_CONSULTA_MS = 4000;

export interface EstadoRosto {
  consentimento: Consentimento;
  /** Os estilos que a tela mostra. Rodada 18: todos (a trava de estilo virou aviso, decisão do Bruno de 07/10). */
  estilos_liberados?: string[];
  /** Rodada 18: estilo que pede foto séria ou de perfil que ainda não há, com o aviso de idade (texto pronto) para mostrar ao escolhê-lo. */
  avisos_de_estilo?: Record<string, string>;
  /** Uma linha do que mandar para as fotos sérias e de perfil saírem mais parecidas, ou null quando não falta nada (o nome vem da R10, quando era trava). */
  falta_para_liberar?: string | null;
  /**
   * Passo único que alguns provedores pedem antes da primeira foto (montar o "personagem" com as referências).
   * Ausente: o provedor não precisa.
   */
  preparo?: "preparando" | "pronto" | "erro" | null;
  /** Quantas fotos marcadas "Sou eu" servem de referência. */
  referencias: number;
  limites: { por_hora: number; por_mes: number; usados_mes: number };
  geradas: Gerada[];
}
