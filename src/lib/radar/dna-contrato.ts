// Rodada 14 ("o motor que clona o viral", docs/rodada-14-motor-viral.md): o DNA visual de um viral do radar e a
// leitura do vídeo dos Reels. Contrato compartilhado entre a análise (radar), o casamento, a escrita, a imagem e a
// arte. A regra do Bruno (03/10): "estrutura do viral + contexto da empresa; um motor racional onde as duas peças se
// encaixam". O DNA guarda a ESTRUTURA (composição de cada lâmina, posição e tamanho do texto, grifo, tipo de foto,
// quem aparece, moldura, papéis de cor, estilo da letra); a IDENTIDADE (cores e fonte de verdade) vem da marca e é
// traduzida pelo render papel por papel. Nada aqui é frase de um caso: são atributos que qualquer viral tem.
import { z } from "zod";

export const VERSAO_DNA = 1;

/** Como uma lâmina se organiza. O render tem uma peça de desenho para cada uma. */
export const COMPOSICOES = [
  "texto-sobre-foto", // foto ocupa a lâmina, texto por cima
  "foto-topo-texto-base",
  "texto-topo-foto-base",
  "foto-lado-texto",
  "so-texto", // fundo liso, papel ou gradiente, só tipografia
  "cartao", // cartão (caixa branca/colorida) sobre um fundo de cor, texto e às vezes imagem dentro do cartão
  "numero-gigante",
  "lista", // itens numerados ou com marcador
  "comparacao", // dois lados (antes/depois, certo/errado, opção 1/opção 2)
  "print-post", // print de tweet / post de rede social
  "print-conversa", // print de WhatsApp, DM, e-mail, comentário, notificação
  "ilustracao-com-texto", // ilustração, ícone grande, 3D ou gráfico com texto
  "grafico", // gráfico, tabela, linha do tempo
  "colagem", // várias fotos ou recortes
  "foto-sem-texto", // só a foto (bastidor, produto)
  "citacao", // frase entre aspas com autor
] as const;
export type Composicao = (typeof COMPOSICOES)[number];

export const POSICOES = ["topo", "centro", "base", "esquerda", "direita"] as const;
export const TAMANHOS = ["enorme", "grande", "medio", "pequeno"] as const;
/** Como a palavra que importa é marcada. */
export const GRIFOS = ["marca-texto", "cor", "caixa", "sublinhado", "negrito", "circulo", "nenhum"] as const;
export const ESTILOS_FONTE = [
  "sans-condensada", // alta e estreita (Bebas, Oswald, Anton)
  "sans-geometrica", // redonda (Montserrat, Poppins)
  "sans-grotesca", // neutra (Inter, Helvetica)
  "serifa-editorial", // serifa de revista (Playfair, DM Serif)
  "serifa-texto",
  "manuscrita", // letra à mão / marcador
  "maquina", // monoespaçada / máquina de escrever
  "sistema-rede", // a fonte da própria rede (print de tweet, de WhatsApp)
] as const;
export type EstiloFonte = (typeof ESTILOS_FONTE)[number];
export const PESOS = ["regular", "medio", "negrito", "black"] as const;

export const TIPOS_IMAGEM = [
  "nenhuma",
  "pessoa", // gente (rosto, meio corpo, mãos) que não é print
  "produto",
  "lugar", // ambiente, fachada, cenário
  "objeto",
  "bastidor", // rotina, trabalho acontecendo
  "print", // captura de tela
  "ilustracao", // desenho plano, 3D, ícone grande
  "grafico",
  "documento", // papel, nota, contrato, caderno, escrito à mão
] as const;
export type TipoImagem = (typeof TIPOS_IMAGEM)[number];
/** Quem aparece. "criador" = o dono do perfil (no nosso motor vira o founder; nunca a pessoa do viral). */
export const QUEM = ["ninguem", "criador", "pessoa-generica", "cliente", "famoso", "personagem"] as const;
export type Quem = (typeof QUEM)[number];
export const ENQUADRAMENTOS = ["close-rosto", "meio-corpo", "corpo-inteiro", "maos", "plano-aberto", "detalhe"] as const;
export const OCUPA = ["cheia", "metade", "terco", "pequena"] as const;
export const PROPORCOES = ["so-texto", "mais-texto", "equilibrado", "mais-imagem", "so-imagem"] as const;
/** Papel de cor: o render troca o hex do viral pela cor da marca que cumpre o mesmo papel. */
export const TONS_FUNDO = ["claro", "escuro", "cor-viva", "foto"] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const curto = (max: number) => z.string().trim().max(max);

export const laminaDnaSchema = z.object({
  /** 1 = capa. */
  n: z.number().int().min(1).max(20),
  papel: z.enum(["capa", "miolo", "fecho"]),
  composicao: z.enum(COMPOSICOES),
  texto: z.object({
    posicao: z.enum(POSICOES),
    alinhamento: z.enum(["esquerda", "centro"]),
    tamanho_titulo: z.enum(TAMANHOS),
    palavras_titulo: z.number().int().min(0).max(80),
    palavras_corpo: z.number().int().min(0).max(200),
    caixa_alta: z.boolean(),
    grifo: z.enum(GRIFOS),
    /** Que tipo de palavra leva o grifo ("o número", "a dor", "o verbo da ação"); "" sem grifo. */
    onde_grifo: curto(80),
  }),
  imagem: z.object({
    tipo: z.enum(TIPOS_IMAGEM),
    quem: z.enum(QUEM),
    enquadramento: z.enum(ENQUADRAMENTOS).nullable(),
    ocupa: z.enum(OCUPA).nullable(),
    /** A imagem sem nomes nem marcas ("mão segurando cuia sobre mesa de madeira, luz de janela"); "" sem imagem. */
    descricao: curto(180),
  }),
  proporcao: z.enum(PROPORCOES),
  /** R14 (pedido da arte): o tom do fundo DESTA lâmina e o tom do texto sobre ele (o viral alterna). Opcional: DNA antigo não tem. */
  fundo: z.enum(TONS_FUNDO).optional(),
  texto_tom: z.enum(["claro", "escuro"]).optional(),
  /** A função da lâmina para outra empresa seguir. */
  funcao: curto(140),
  /** O texto visível resumido (dado do viral; o motor nunca copia). */
  texto_visivel: curto(200),
});
export type LaminaDna = z.infer<typeof laminaDnaSchema>;

export const dnaVisualSchema = z.object({
  versao: z.literal(VERSAO_DNA),
  quadro: z.enum(["4:5", "1:1", "9:16", "outro"]),
  identidade: z.object({
    /** As cores reais lidas (hex). O render usa só os PAPÉIS; os hex servem para medir contraste e saturação. */
    cores: z.object({ fundo: hex, texto: hex, destaque: hex, apoio: hex.nullable() }),
    tom_fundo: z.enum(TONS_FUNDO),
    /** Quantas cores fortes o post usa (1 = monocromático com um destaque; 3+ = colorido). */
    cores_fortes: z.number().int().min(1).max(6),
    fonte_titulo: z.object({ estilo: z.enum(ESTILOS_FONTE), peso: z.enum(PESOS) }),
    fonte_corpo: z.object({ estilo: z.enum(ESTILOS_FONTE), peso: z.enum(PESOS) }),
    textura: z.enum(["lisa", "papel", "gradiente", "foto", "granulada", "padrao"]),
  }),
  moldura: z.object({
    /** O que se repete no topo de toda lâmina. */
    cabecalho: z.enum(["nenhum", "aba-titulo", "perfil", "logo", "titulo-serie"]),
    rodape: z.enum(["nenhum", "logo", "arroba", "numero-pagina", "seta", "chamada"]),
    seta_deslize: z.boolean(),
    numeracao: z.boolean(),
    borda: z.enum(["nenhuma", "cartao", "moldura-cor"]),
  }),
  /** O elemento que se repete e dá unidade ao post ("aba azul com o título em toda lâmina"); null sem um. */
  motivo_recorrente: curto(160).nullable(),
  laminas: z.array(laminaDnaSchema).min(1).max(20),
  /** O ritmo do carrossel numa linha ("capa com objeto 3D, 8 cartões brancos com aba e ilustração, fecho com convite"). */
  ritmo: curto(200),
  /** O que este viral EXIGE que a empresa tenha para ser copiado (foto do founder, foto de cliente, antes/depois real, print real); [] se nada. */
  exige: z.array(z.enum(["foto-founder", "foto-cliente", "antes-depois-real", "print-real", "video-founder", "produto-fisico"])).max(4),
  /**
   * Rodada 15C (Ocre, radar/referencia.ts): as respostas do modelo às regras R1 a R4 do radar ("sim", "nao", "nao_sei").
   * Ausente nos DNAs lidos antes: aí só o código decide.
   */
  referencia: z
    .object({
      vive_da_pessoa: z.enum(["sim", "nao", "nao_sei"]),
      temporario: z.enum(["sim", "nao", "nao_sei"]),
      historia_dos_criadores_sem_design: z.enum(["sim", "nao", "nao_sei"]),
      cara_de_ia: z.enum(["sim", "nao", "nao_sei"]),
      design_serve: z.enum(["sim", "nao", "nao_sei"]),
    })
    .optional(),
});
export type DnaVisual = z.infer<typeof dnaVisualSchema>;

/** A leitura do vídeo de um Reels viral: o que é falado e o que segura (o roteiro herda isso). */
export const videoLidoSchema = z.object({
  versao: z.literal(VERSAO_DNA),
  duracao_s: z.number().min(0).max(3600),
  /** A fala inteira, na língua original, sem timestamps (até ~4.000 caracteres). */
  transcricao: curto(4000),
  primeiros_3s: z.object({ fala: curto(240), texto_tela: curto(160), imagem: curto(200) }),
  /** Cena típica do vídeo. */
  cena: z.enum(["pessoa-falando-camera", "voz-sobre-imagens", "tela-tutorial", "vlog-bastidor", "entrevista-dupla", "texto-sobre-video", "outro"]),
  cortes_por_10s: z.number().min(0).max(30),
  texto_na_tela: z.object({ tem: z.boolean(), estilo: curto(120), grifa_palavra: z.boolean() }),
  tom: curto(120),
  /** As viradas que seguram a audiência: o segundo e o que acontece. */
  viradas: z.array(z.object({ s: z.number().min(0).max(3600), o_que: curto(160) })).max(6),
  /** Por que o vídeo segura, numa frase (a regra que o roteiro herda). */
  por_que_segura: curto(240),
});
export type VideoLido = z.infer<typeof videoLidoSchema>;

/** Onde a mídia do viral ficou guardada no bucket `radar` (os links da Meta vencem). */
export const midiaGuardadaSchema = z.object({
  laminas: z.array(z.string()).max(20),
  video: z.string().nullable(),
});
export type MidiaGuardada = z.infer<typeof midiaGuardadaSchema>;

/** O registro por viral (arquivo data/radar/dna/<id>.json até a migração 0200; depois, colunas em nicho_analises). */
export const dnaRegistroSchema = z.object({
  post_id: z.string(),
  nicho: z.string(),
  dna: dnaVisualSchema.nullable(),
  video: videoLidoSchema.nullable(),
  midia: midiaGuardadaSchema,
  modelo: z.string(),
  dolares: z.number().min(0),
  lido_em: z.string(),
});
export type DnaRegistro = z.infer<typeof dnaRegistroSchema>;

/** Um viral de apoio do casamento: confirma o padrão do principal (mesmo nicho, mesma forma). */
export interface ViralApoio {
  id: string;
  nicho: string;
  numero: string | null;
  miniatura: string | null;
  /** O que este confirma do principal, numa frase curta ("mesma capa com pergunta em caixa alta"). */
  confirma: string;
}
