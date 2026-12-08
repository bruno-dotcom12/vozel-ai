import { z } from "zod";
import { materiaisSchema } from "@/lib/contexto/contrato";
import { conhecimentoFounderSchema } from "@/lib/motor/contrato";
import { brandParaInferencia } from "@/lib/motor/inferir";
import { provedorConfigurado } from "@/lib/llm";
import { MSG_CRIACAO_FECHADA } from "@/lib/criacao";
import { criacaoLiberada } from "@/lib/auth/acesso-sessao";
import { erro } from "@/lib/http";
import { entenderEmpresa } from "@/lib/contexto/entender";
import { ErroContexto, respostaErro } from "@/lib/contexto/erros";
import { lerCorpoLimitado, protegerOrigem, reservarContexto } from "@/lib/contexto/requisicao";
import { marcarCusto } from "@/lib/llm/medidor";
import { contaLigada } from "@/lib/auth/conta";
import { requireConta } from "@/lib/auth/scope";
export const runtime = "nodejs";
export const maxDuration = 60;
const entrada = z.object({ brand: z.record(z.string(), z.unknown()), founder: conhecimentoFounderSchema.default({}), materiais: materiaisSchema.default([]), descricaoManual: z.string().trim().max(1200).optional(), publico: z.string().trim().max(300).optional() });
export async function POST(req: Request) {
  marcarCusto({ rota: "contexto" });
  // Criação fechada: só quem tem acesso liberado (convite) passa.
  if (!(await criacaoLiberada())) return erro(MSG_CRIACAO_FECHADA, 503);
  let liberar: (() => void) | undefined;
  try {
    protegerOrigem(req); liberar = reservarContexto(process.env.VERCEL ? req.headers.get("x-real-ip") ?? "local" : "local");
    const bytes = await lerCorpoLimitado(req, 150_000);
    let value: unknown; try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new ErroContexto("Contexto inválido."); }
    const parsed = entrada.safeParse(value);
    if (!parsed.success) throw new ErroContexto("Revise os dados e os limites dos materiais antes de analisar.");
    const brand = brandParaInferencia(parsed.data.brand);
    if (!brand) throw new ErroContexto("O perfil da empresa está incompleto. Volte e preencha a descrição.");
    const llm = provedorConfigurado("contexto");
    // Créditos (auditoria da noite, A1): ler o negócio faz parte do onboarding, que é um custo só (a primeira pauta,
    // cobrada no Gerar). Aqui não cobra; a conta só entra no livro de custos.
    const conta = llm && contaLigada() ? await requireConta().catch(() => null) : null;
    if (conta) marcarCusto({ workspaceId: conta.workspaceId, rota: "contexto" });
    const entendimento = await entenderEmpresa({ ...parsed.data, brand }, llm);
    return Response.json({ entendimento }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return respostaErro(e);
  } finally { liberar?.(); }
}
