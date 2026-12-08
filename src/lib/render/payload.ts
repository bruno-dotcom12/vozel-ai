import { z } from "zod";
import { templateValido } from "@/lib/engine/schema";
import { templateDaSequencia } from "./lista-carrossel";
import type { ViralOrigem } from "@/lib/motor/contrato";
import { capaReceitaSchema } from "@/lib/radar/analise-contrato";
import { dnaVisualSchema } from "@/lib/radar/dna-contrato";
import type { BrandProfile, PostGerado } from "@/lib/types";
import { formatoSchema, redeSchema } from "@/lib/virais/schema";
import { identidadeSchema } from "./identidade";
import { visualSchema } from "./visual";

// Post e marca que o cliente manda para desenhar a arte (?d= de /api/render) e para criar a imagem (/api/imagem).
// Mora aqui, fora das rotas, porque as duas usam o mesmo formato.

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const texto = (n: number) => z.string().max(n).default("");

/**
 * Rodada 14, para a frente de texto: quem FALA no post. `nome` e `arroba` da pessoa (o founder, nunca a empresa quando
 * é ele quem fala; o @ pode faltar); `foto` do rosto (URL ou "midia:<uuid>"); `selo` de verificado. Sem `autor`, a
 * arte usa a marca.
 */
export const autorSchema = z.object({
  nome: z.string().trim().min(1).max(80),
  // Pode faltar (ou vir vazio): o código nunca inventa o @ de uma pessoa; sem ele, o print mostra só o nome.
  arroba: z.string().trim().max(40).optional(),
  foto: z.string().max(2000).optional(),
  selo: z.boolean().optional(),
});

/**
 * Rodada 14, para a frente de imagem: a imagem de cada lâmina, pela posição (0 = capa, como string ou número). A lâmina
 * cuja composição pede imagem e não tem aqui é desenhada na variante sem foto da mesma composição.
 */
export const fotosLaminasSchema = z.record(z.string().regex(/^\d{1,2}$/), z.string().min(1).max(2000));

/** Valida tudo e aplica padrões, para o Satori e a IA nunca receberem lixo. */
export const payloadSchema = z.object({
  post: z.object({
    id: z.string().max(80),
    rede_principal: redeSchema,
    formato: formatoSchema,
    template: z.string().max(30),
    gancho: texto(300),
    // R15: `cena` (inglês) é a imagem anexada ao tweet do fio (contrato-fio.md); fora do fio, a arte ignora.
    slides: z.array(z.object({ titulo: texto(300), texto: texto(700), visual: visualSchema.optional(), cena: z.string().trim().max(900).optional().catch(undefined) })).min(1).max(10),
    hashtags: z.array(z.string().max(40)).max(12).default([]),
    padrao_inspirador: texto(80),
    por_que: texto(400),
    destaque: z.string().max(160).optional(),
    direcao_capa: z.object({ cena: z.string().max(900), estilo: z.enum(["fotografia", "ilustracao-3d", "ilustracao-flat"]) }).optional(),
    // Rodada 13: o viral de origem (a arte só usa o desenho da capa). Quebrado, sai sem ele e a capa fica a de sempre.
    // Rodada 14: com `dna` (DNA visual do viral), a arte segue a estrutura dele em toda lâmina; DNA quebrado sai sozinho
    // e a arte volta ao desenho pela `capa`. O cliente manda só o `id` (semDnaNoPayload) e a rota resolve o DNA no
    // servidor; o `dna` no payload continua aceito (URLs antigas).
    viral_origem: z.object({ capa: capaReceitaSchema, dna: dnaVisualSchema.optional().catch(undefined) }).passthrough().optional().catch(undefined),
    // Rodada 14: quem fala no post (print de tweet, print de conversa, cabeçalho de perfil). Ver AutorPost em planta.ts.
    autor: autorSchema.optional().catch(undefined),
    // R21 (repertório visual): o look do post; quebrado, sai sem ele e a arte volta à identidade da marca.
    estilo_lote: z.object({
      id: z.string().max(30),
      composicao: z.enum(["foto_atras", "foto_faixa"]).nullable(),
      tratamento: z.enum(["veu_minimo", "sem_sombra", "faixa_solida", "caixa"]),
      grifo: z.enum(["marcador", "palavra_cor", "caixa_invertida", "sublinhado"]).nullable(),
      alinhamento: z.enum(["esquerda", "centro"]).nullable(),
      base: z.enum(["claro", "escuro"]).nullable(),
      assinatura: z.enum(["barra", "pontos", "numero", "fio", "canto"]).nullable(),
      corpo: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    }).optional().catch(undefined),
    // R15: carrossel de prints (fio), um tweet por lâmina, com template print-x (contrato-fio.md).
    fio: z.literal(true).optional().catch(undefined),
    // Rodada 14: a imagem de cada lâmina, pelo índice (0 = capa): URL https, /public ou "midia:<uuid>".
    fotos_laminas: fotosLaminasSchema.optional().catch(undefined),
    // Rodada 17 (Frente C): o rosto de quem conta que o engine gravou no post. A rota de imagem confere (a foto é da conta,
    // as travas passam) antes de aplicar. `null`: a pessoa tirou o rosto deste post.
    rosto_midia_id: z.uuid().nullable().optional().catch(undefined),
    rosto_fecho_midia_id: z.uuid().optional().catch(undefined),
    pedido_rosto: z.enum(["sem_foto", "foto_pequena"]).optional().catch(undefined),
  }),
  brand: z.object({
    nome: z.string().min(1).max(80),
    dominio: z.string().max(120).default(""),
    url: z.string().max(300).default(""),
    logo: z.string().max(2000).nullable().default(null),
    handles: z.record(z.string(), z.string().max(120).optional()).default({}),
    paleta: z.object({ primaria: hex, secundaria: hex, destaque: hex, fundo: hex, texto: hex }),
    fontes: z.object({ titulo: z.string().max(60).default("Inter"), corpo: z.string().max(60).default("Inter") }).default({ titulo: "Inter", corpo: "Inter" }),
    // R15B: a identidade visual gravada da marca (assinatura, chamada, base, capa e fonte). Quebrada, sai sem ela e a arte
    // fica com o desenho de antes.
    identidade: identidadeSchema.optional().catch(undefined),
    // R21: o perfil (nome e @) no topo das lâminas é opcional; padrão sem.
    mostrar_arroba: z.boolean().optional().catch(undefined),
  }),
});

export type Payload = z.infer<typeof payloadSchema>;

export { semDnaNoPayload } from "./sem-dna";

/** Completa o que o payload não traz (legendas, paleta.todas) para virar post e marca de verdade. */
export function doPayload({ post, brand }: Payload): { post: PostGerado; brand: BrandProfile } {
  return {
    post: {
      ...post,
      template: templateDaSequencia(templateValido(post.template, post.formato), post),
      legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
      viral_origem: post.viral_origem as ViralOrigem | undefined,
      // Sem @ de quem fala: string vazia (a arte mostra só o nome).
      autor: post.autor ? { ...post.autor, arroba: post.autor.arroba ?? "" } : undefined,
    },
    brand: { ...brand, paleta: { ...brand.paleta, todas: [] } } as unknown as BrandProfile,
  };
}
