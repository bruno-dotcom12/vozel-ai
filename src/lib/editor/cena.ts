import { z } from "zod";

/**
 * Cena: a arte de um post como documento em camadas, para o editor estilo Canva (Rodada 4).
 * O mesmo JSON é desenhado no navegador (editor, DOM) e no servidor (Satori, para baixar), pelo mesmo
 * componente <LaminaCena>, então o que a pessoa vê é o que ela baixa.
 *
 * Coordenadas em fração da lâmina (0 a 1), para a cena valer em qualquer tamanho. Tamanhos de fonte em px
 * na largura de referência de 1080 (o desenho multiplica por largura/1080).
 * Caixa de texto tem largura fixa e altura automática, como no Canva: `h` guarda a última altura medida
 * no editor só para seleção e guias; o desenho não depende dela.
 */

export const LARGURA_REFERENCIA = 1080;
export const MAX_LAMINAS = 10;
export const MAX_CAMADAS = 40;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const fracao = z.number().min(-1).max(2);
const id = z.string().min(1).max(40);

/**
 * Imagem da camada ou do fundo. `midia:<uuid>` aponta para a biblioteca de mídias da conta (bucket privado): só o
 * servidor resolve, e só para o dono. Os outros são URLs públicas (bucket "posts", public/ do site ou https).
 */
export const srcImagemSchema = z
  .string()
  .max(2048)
  .regex(/^(midia:[0-9a-f-]{36}|\/[\w./-]+|https:\/\/.+)$/);

/** Ponto de foco da imagem ao recortar (0 a 1). A análise da mídia preenche com o centro do rosto. */
const focoSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

/**
 * Liga uma caixa de texto a um campo do post. Editar a caixa atualiza a edição do post (e o aprendizado vê o
 * antes e depois); o "Pedir ajuste" do cartão que muda o campo atualiza a caixa.
 */
export const vinculoSchema = z.union([
  z.literal("gancho"),
  z.string().regex(/^slides\.\d+\.(titulo|texto)$/),
]);

const base = {
  id,
  x: fracao,
  y: fracao,
  w: z.number().min(0.02).max(2),
  h: z.number().min(0).max(2),
  rotacao: z.number().min(-180).max(180).default(0),
  opacidade: z.number().min(0).max(1).default(1),
  travada: z.boolean().default(false),
};

export const camadaTextoSchema = z.object({
  ...base,
  tipo: z.literal("texto"),
  texto: z.string().max(1200),
  /** "titulo" e "corpo" são as fontes da marca; outro valor é o nome de uma família do Google Fonts da lista. */
  fonte: z.string().min(1).max(60),
  tamanho: z.number().min(8).max(400),
  peso: z.union([z.literal(400), z.literal(500), z.literal(700), z.literal(800)]).default(400),
  italico: z.boolean().default(false),
  cor: hex,
  alinhamento: z.enum(["esquerda", "centro", "direita"]).default("esquerda"),
  entrelinha: z.number().min(0.7).max(2.5).default(1.15),
  espacamento: z.number().min(-0.1).max(0.5).default(0),
  maiusculas: z.boolean().default(false),
  riscado: z.boolean().default(false),
  /**
   * Trecho do texto pintado com outra cor (o "destaque" dos modelos). Rodada 13: `estilo` segue o viral de origem
   * (ausente = marca-texto); `naCor` é a do texto por cima da faixa ou da caixa. Rodada 14 (arte pelo DNA): "negrito"
   * (o trecho no peso forte) e "circulo" (o trecho circulado na cor).
   */
  destaque: z
    .object({ trecho: z.string().max(160), cor: hex, estilo: z.enum(["marca-texto", "cor", "sublinhado", "caixa", "negrito", "circulo"]).optional(), naCor: hex.optional() })
    .nullable()
    .default(null),
  /** Rodada 13: fundo atrás de cada linha, como legenda de vídeo (capa "pessoa falando"). */
  legenda: hex.nullable().optional(),
  /** Fundo atrás do texto (etiqueta, faixa). */
  fundo: hex.nullable().default(null),
  vinculo: vinculoSchema.nullable().default(null),
});

export const camadaImagemSchema = z.object({
  ...base,
  tipo: z.literal("imagem"),
  src: srcImagemSchema,
  recorte: z.enum(["cobrir", "conter"]).default("cobrir"),
  foco: focoSchema.default({ x: 0.5, y: 0.5 }),
  /** Aproximação da imagem dentro da caixa (ausente = 1, cobrir sem aproximar), centrada no foco. */
  zoom: z.number().min(1).max(3).optional(),
  raio: z.number().min(0).max(0.5).default(0),
  /** Logo da marca: o editor oferece trocar pela logo nova se a marca mudar. */
  logo: z.boolean().default(false),
});

export const camadaFormaSchema = z.object({
  ...base,
  tipo: z.literal("forma"),
  forma: z.enum(["retangulo", "circulo", "linha"]),
  cor: hex,
  raio: z.number().min(0).max(0.5).default(0),
  borda: z.object({ cor: hex, largura: z.number().min(0).max(40) }).nullable().default(null),
  /** Sombra projetada (o cartão do print de post). Deslocamento e desfoque em px na largura de 1080. */
  sombra: z
    .object({ cor: hex, opacidade: z.number().min(0).max(1), x: z.number().min(-60).max(60), y: z.number().min(-60).max(60), desfoque: z.number().min(0).max(120) })
    .nullable()
    .default(null),
});

/**
 * Bloco pronto dos modelos que se move e redimensiona inteiro (não se edita por dentro): assinatura da marca,
 * autor com avatar, barra de progresso do carrossel, cabeçalho do print de post.
 */
export const camadaBlocoSchema = z.object({
  ...base,
  tipo: z.literal("bloco"),
  bloco: z.enum(["marca", "autor", "progresso", "cabecalho-print"]),
  cor: hex,
  corSecundaria: hex.nullable().default(null),
});

export const camadaSchema = z.discriminatedUnion("tipo", [camadaTextoSchema, camadaImagemSchema, camadaFormaSchema, camadaBlocoSchema]);

export const fundoSchema = z.union([
  z.object({ tipo: z.literal("cor"), cor: hex }),
  z.object({
    tipo: z.literal("imagem"),
    src: srcImagemSchema,
    foco: focoSchema.default({ x: 0.5, y: 0.5 }),
    /** Aproximação da foto do fundo (ausente = 1, cobrir sem aproximar), centrada no foco. */
    zoom: z.number().min(1).max(3).optional(),
    /** Véu escuro por cima da foto para o texto ler (0 a 0,85). */
    veu: z.number().min(0).max(0.85).default(0),
    corVeu: hex.default("#000000"),
    /** Rodada 13: o véu sobe de um lado (degradê), cheio até `parada` (fração da altura), em vez de cobrir tudo. */
    degrade: z.object({ lado: z.enum(["topo", "base"]), parada: z.number().min(0).max(1) }).optional(),
  }),
]);

export const laminaSchema = z.object({
  id,
  fundo: fundoSchema,
  /** Em ordem de desenho: a primeira fica atrás. */
  camadas: z.array(camadaSchema).max(MAX_CAMADAS),
});

export const cenaSchema = z.object({
  versao: z.literal(1),
  /** Tamanho da arte, o mesmo de src/lib/render/tema.ts (TAMANHOS). */
  tamanho: z.enum(["feed", "quadrado", "linkedin", "x"]),
  /** Modelo de onde a cena nasceu (só informativo; a cena não volta a depender dele). */
  modelo: z.string().max(30),
  fontes: z.object({ titulo: z.string().max(60), corpo: z.string().max(60) }),
  laminas: z.array(laminaSchema).min(1).max(MAX_LAMINAS),
});

export type SrcImagem = z.infer<typeof srcImagemSchema>;
export type Vinculo = z.infer<typeof vinculoSchema>;
export type CamadaTexto = z.infer<typeof camadaTextoSchema>;
export type CamadaImagem = z.infer<typeof camadaImagemSchema>;
export type CamadaForma = z.infer<typeof camadaFormaSchema>;
export type CamadaBloco = z.infer<typeof camadaBlocoSchema>;
export type Camada = z.infer<typeof camadaSchema>;
export type Fundo = z.infer<typeof fundoSchema>;
export type Lamina = z.infer<typeof laminaSchema>;
export type Cena = z.infer<typeof cenaSchema>;

/** Fontes do Google que o editor oferece além das da marca. O desenho do servidor carrega só as usadas. */
export const FONTES_EDITOR = [
  "Inter",
  "Poppins",
  "Montserrat",
  "Bricolage Grotesque",
  "Schibsted Grotesk",
  "Barlow Condensed",
  "Instrument Sans",
  "DM Sans",
  "Manrope",
  "Space Grotesk",
  "Archivo Black",
  "Anton",
  "Bebas Neue",
  "Playfair Display",
  "Instrument Serif",
  "DM Serif Display",
  "Newsreader",
  "Fraunces",
  "Lora",
  "Caveat",
] as const;
