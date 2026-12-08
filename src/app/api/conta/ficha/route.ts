import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import type { Scope } from "@/lib/assinatura/contrato";
import { supabaseMemoriaRepository } from "@/lib/memoria";
import type { FichaFounder } from "@/lib/memoria/ficha";
import { carregarContexto } from "@/lib/workspace/contexto";
import { listarPerfis } from "@/lib/workspace/perfis";

export const runtime = "nodejs";

// Rodada 10: a ficha fixa do founder (tabela ficha_founder, migração 202610020110). O founder lê e edita aqui, em Sobre
// você; a gravação vai pela RPC salvar_ficha_founder com p_so_vazios = false (fonte "founder"), e o motor, que só
// preenche campo vazio, nunca mais mexe nela. O acesso liberado vem do proxy (/api/conta); o dono, da sessão e da RPC.

/** Texto opcional: vazio (ou só espaço) vira apagado. */
const texto = (max: number) =>
  z
    .string()
    .max(max * 2)
    .nullable()
    .optional()
    .transform((v) => (v ?? "").trim().replace(/\s+/g, " "))
    .refine((v) => v.length <= max);

const fichaSchema = z
  .object({
    nome: texto(120),
    ano_inicio: z.number().int().min(1900).nullable().optional().refine((v) => v == null || v <= new Date().getFullYear()),
    origem: texto(600),
  })
  .strict();

/** O "Seu nome" que o onboarding pediu: o do contexto (perfil escolhido no "Para quem") e, sem ele, o do perfil do founder. */
async function nomeDoOnboarding(scope: Scope): Promise<string | null> {
  const { dados } = await carregarContexto(scope);
  const doContexto = dados?.founder?.nome?.trim() || dados?.perfis?.founder?.nome?.trim();
  if (doContexto) return doContexto;
  const founder = (await listarPerfis(scope)).find((p) => p.tipo === "founder");
  return founder?.perfil.nome?.trim() || null;
}

/**
 * Auditoria da noite (A6): a ficha ainda sem nome (e não editada pelo founder) recebe o nome do onboarding, gravado só
 * nos vazios (fonte "memoria"), para "Sua história" não pedir de novo o que o founder já disse. Erro aqui não segura a
 * leitura: volta a ficha como estava.
 */
async function comNomeDoOnboarding(scope: Scope, ficha: FichaFounder | null): Promise<FichaFounder | null> {
  if (ficha?.fonte === "founder" || ficha?.nome || !supabaseMemoriaRepository.salvarFicha) return ficha;
  try {
    const nome = await nomeDoOnboarding(scope);
    if (!nome) return ficha;
    return (await supabaseMemoriaRepository.salvarFicha(scope, { nome: nome.replace(/\s+/g, " ").slice(0, 120) }, true)) ?? ficha;
  } catch (e) {
    console.error(`[ficha] nome do onboarding indisponível: ${e instanceof Error ? e.name : "erro"}`);
    return ficha;
  }
}

export async function GET() {
  try {
    const scope = await requireConta();
    const ficha = (await supabaseMemoriaRepository.carregarFicha?.(scope)) ?? null;
    return privateJson({ ficha: await comNomeDoOnboarding(scope, ficha) });
  } catch (error) {
    return privateError(error);
  }
}

export async function PUT(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    const parsed = fichaSchema.safeParse(await privateBody(request, 4000));
    if (!parsed.success) return privateJson({ codigo: "invalid_ficha", erro: "Confira os campos: nome até 120 letras, ano entre 1900 e hoje e história até 600." }, 400);
    const { nome, ano_inicio, origem } = parsed.data;
    const ficha = await supabaseMemoriaRepository.salvarFicha?.(
      scope,
      { ...(nome ? { nome } : {}), ...(ano_inicio ? { ano_inicio } : {}), ...(origem ? { origem } : {}) },
      false,
    );
    if (!ficha) return privateJson({ codigo: "dependency_unavailable", erro: "Não deu para salvar agora. Tente de novo." }, 503);
    return privateJson({ ficha });
  } catch (error) {
    return privateError(error);
  }
}
