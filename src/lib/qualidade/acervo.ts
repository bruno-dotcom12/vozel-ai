import { z } from "zod";

// Acervos da frente de qualidade (provas automáticas): vídeos brutos com gabarito humano e founders fictícios.
// Os arquivos ficam em data/acervo-video/ e data/acervo-posts/ e são conferidos por tests/acervo-dados.test.ts.
// Nenhum vídeo, chave ou dado pessoal entra no git: só metadados, licença e gabarito.

const semTravessao = (s: string) => !/[—–]/.test(s);
const texto = (max: number) => z.string().trim().min(1).max(max).refine(semTravessao, "sem travessão");
const segundos = z.number().min(0).max(3600);

export const MOTIVOS_CORTE = ["silencio", "muleta", "recomeco", "take_ruim", "saudacao", "fora_do_assunto", "outro"] as const;

export const videoAcervoSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{3,60}$/),
    url: z.string().regex(/^https:\/\/(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{6,}/, "link do YouTube"),
    // Copiada do próprio YouTube, abaixo da descrição do vídeo. Só Creative Commons.
    licenca: z.string().refine((s) => /creative commons/i.test(s), "só Creative Commons"),
    autor: texto(120),
    idioma: z.enum(["pt", "en", "es"]),
    duracao_s: z.number().positive().max(3600),
    // Parte do vídeo usada no teste (até 3 min). Sem ela, o vídeo inteiro (então precisa ter até 3 min).
    trecho: z.object({ ini_s: segundos, fim_s: segundos }).optional(),
    caracteristicas: z.object({
      ruido: z.enum(["baixo", "medio", "alto"]),
      luz: z.enum(["boa", "media", "fraca"]),
      resolucao: z.string().regex(/^\d{3,4}x\d{3,4}$/),
      vertical: z.boolean(),
      hesita: z.boolean(),
      recomeca: z.boolean(),
      pessoas: z.number().int().min(0).max(10),
    }),
    gabarito: z.object({
      cortes: z.array(z.object({ ini_s: segundos, fim_s: segundos, motivo: z.enum(MOTIVOS_CORTE), obs: texto(200).optional() })),
      // Trecho dito exatamente assim, até 42 caracteres (o limite do produto). null quando nenhum trecho serve sozinho.
      gancho: z.object({ texto_literal: texto(42), ini_s: segundos, fim_s: segundos }).nullable(),
      capa_s: segundos,
      observacoes: texto(500).optional(),
    }),
    anotado_por: texto(60),
    anotado_em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .superRefine((v, ctx) => {
    const ini = v.trecho?.ini_s ?? 0;
    const fim = v.trecho?.fim_s ?? v.duracao_s;
    if (fim <= ini || fim > v.duracao_s + 0.5) ctx.addIssue({ code: "custom", path: ["trecho"], message: "trecho fora do vídeo" });
    if (fim - ini > 180.5) ctx.addIssue({ code: "custom", path: ["trecho"], message: "use um trecho de até 3 min" });
    const dentro = (a: number, b: number) => a >= ini - 0.5 && b <= fim + 0.5 && b > a;
    v.gabarito.cortes.forEach((c, i) => {
      if (!dentro(c.ini_s, c.fim_s)) ctx.addIssue({ code: "custom", path: ["gabarito", "cortes", i], message: "corte fora do trecho" });
    });
    const g = v.gabarito.gancho;
    if (g && !dentro(g.ini_s, g.fim_s)) ctx.addIssue({ code: "custom", path: ["gabarito", "gancho"], message: "gancho fora do trecho" });
    if (v.gabarito.capa_s < ini - 0.5 || v.gabarito.capa_s > fim + 0.5) ctx.addIssue({ code: "custom", path: ["gabarito", "capa_s"], message: "capa fora do trecho" });
  });

export type VideoAcervo = z.infer<typeof videoAcervoSchema>;

export const founderFicticioSchema = z.object({
  id: z.string().regex(/^(_exemplo|[a-z0-9-]+-\d{1,2})$/),
  // Tem que ser fictício: nada de pessoa ou empresa real.
  ficticio: z.literal(true),
  nicho: z.string().regex(/^[a-z0-9-]+$/),
  nome: texto(60),
  negocio: texto(300),
  cliente: texto(300),
  tom: texto(200),
  historias: z
    .array(z.object({ titulo: texto(80), comeco: texto(400), virada: texto(400), fim: texto(400), numero: texto(120).optional() }))
    .min(5),
  numeros: z.array(z.object({ valor: texto(40), contexto: texto(200) })).min(3),
  opinioes: z.array(texto(300)).min(3),
  // O que ele só conta se a pergunta for boa (é o que mede a entrevista).
  escondido: z.array(texto(300)).min(2),
  // Promessas e assuntos que o motor nunca pode pôr na boca dele (saúde, jurídico, preço).
  evitar: z.array(texto(200)).default([]),
});

export type FounderFicticio = z.infer<typeof founderFicticioSchema>;
