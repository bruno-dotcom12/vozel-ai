import { z } from "zod";
import { adminOk, erro, json, lerJson, MSG_SENHA, options } from "@/lib/http";
import { ESTADOS_REGRA, type EstadoRegra } from "@/lib/regras-motor/contrato";
import {
  armazemRegras,
  contagemDe,
  decidirRegra,
  EntradaInvalida,
  listarRegras,
  RegraNaoEncontrada,
  SemBanco,
  SemTabela,
  SobMedidaReprovou,
  TransicaoInvalida,
  type Decisao,
} from "@/lib/regras-motor/repositorio";

export const runtime = "nodejs";
export const OPTIONS = options;

const AVISO_LOCAL = "As regras estão num arquivo local (sem banco): só valem neste computador.";

/** O erro do repositório como resposta, sempre `{ erro }` em português; 409 leva a regra como está e 422 os achados da trava. */
function respostaDoErro(e: unknown) {
  if (e instanceof EntradaInvalida) return erro(e.message, 400);
  if (e instanceof RegraNaoEncontrada) return erro(e.message, 404);
  if (e instanceof TransicaoInvalida) return erro(e.message, 409, { regra: e.regra });
  if (e instanceof SobMedidaReprovou) return erro(e.message, 422, { achados: e.achados });
  if (e instanceof SemTabela || e instanceof SemBanco) return erro(e.message, 503);
  console.error(`[admin/regras] falhou ${e instanceof Error ? e.name : "erro"}`);
  return erro("Não deu para falar com o banco agora. Tente de novo.", 503);
}

/**
 * GET [?estado=proposta|aprovada|ligada|recusada|reprovada_na_prova|desligada]: as regras (a mais nova primeiro), a
 * contagem de TODOS os estados (o número em cada aba, mesmo com o filtro), onde elas ficam ("banco" ou "local") e um aviso.
 */
export async function GET(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const pedido = new URL(req.url).searchParams.get("estado");
  if (pedido && !(ESTADOS_REGRA as readonly string[]).includes(pedido)) return erro("Esse estado de regra não existe.", 400);
  const armazem = armazemRegras();
  if (!armazem) return erro(new SemBanco().message, 503);
  try {
    const todas = await listarRegras();
    return json({
      regras: pedido ? todas.filter((r) => r.estado === (pedido as EstadoRegra)) : todas,
      contagem: contagemDe(todas),
      armazenamento: armazem.tipo,
      aviso: armazem.tipo === "local" ? AVISO_LOCAL : "",
    });
  } catch (e) {
    return respostaDoErro(e);
  }
}

const corpoSchema = z.object({
  id: z.string().uuid(),
  acao: z.enum(["aprovar", "editar_e_aprovar", "recusar", "desligar"]),
  principio: z.string().optional(),
  // O conteúdo (limites do contrato) quem confere é o repositório; null tira a pergunta, ausente mantém.
  pergunta: z.unknown().optional(),
  comentario: z.string().optional(),
});

/** POST { id, acao, principio?, pergunta?, comentario? }: o Bruno decide numa regra. Devolve { regra } já no novo estado. */
export async function POST(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const corpo = corpoSchema.safeParse(await lerJson(req));
  if (!corpo.success) return erro("Pedido incompleto: faltou o número da regra ou a ação (aprovar, editar e aprovar, recusar ou desligar).", 400);
  const { id, ...decisao } = corpo.data;
  try {
    return json({ regra: await decidirRegra(id, decisao as Decisao) });
  } catch (e) {
    return respostaDoErro(e);
  }
}
