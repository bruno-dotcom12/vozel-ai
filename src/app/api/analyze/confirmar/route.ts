import { z } from "zod";
import { contaLigada } from "@/lib/auth/conta";
import { requireConta } from "@/lib/auth/scope";
import { ehAMarcaDaConta, ligacoesDaConta, marcaDeclarada } from "@/lib/engine/conta";
import { confirmarPauta } from "@/lib/engine/antecipada";
import { debitarCreditos, estornarCreditos, extrasSemCreditos, SemCreditos, type Debito } from "@/lib/creditos";
import { erro, json, lerJson, options } from "@/lib/http";
import { store } from "@/lib/store";
import { carregarContexto } from "@/lib/workspace/contexto";

// O clique em "Gerar" confirma a pauta antecipada (src/lib/engine/antecipada.ts): conta no uso, registra o lote na
// conta e marca a memória usada, uma vez só. Rodada 20: com sessão, a pauta de outro site também entra na conta.

const Entrada = z.object({
  analise_id: z.string().trim().min(3).max(80),
  // A antecipada de "Gerar pauta nova" com "Ajustar antes" é pauta nova; a do onboarding é a primeira pauta.
  nova: z.boolean().optional(),
  email: z.string().email().max(200).optional(),
});

export const OPTIONS = options;

export async function POST(req: Request) {
  const body = Entrada.safeParse(await lerJson(req));
  if (!body.success) return erro("Envie { analise_id } da pauta antecipada.", 400);
  const { analise_id, email, nova } = body.data;
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const sessao = contaLigada() ? await requireConta().catch(() => null) : null;
  const salvas = sessao ? await carregarContexto(sessao).then((c) => c.dados).catch(() => null) : null;
  const ligacoes = sessao ? ligacoesDaConta(sessao) : null;
  // Créditos do piloto (Rodada 11): a pauta antecipada é cobrada aqui, no clique, uma vez só (referência da pauta).
  let debito: Debito | null = null;
  if (sessao) {
    try { debito = await debitarCreditos(sessao, nova ? "pauta_nova" : "primeira_pauta", { referencia: `pauta:${analise_id}` }); }
    catch (e) {
      if (e instanceof SemCreditos) return erro(e.message, 402, extrasSemCreditos(e));
      throw e;
    }
  }
  // Rodada 20: o lote que não entrou na conta sobe como 503 e a tela tenta de novo. Sem estorno: o débito é por pauta
  // (referência), então a nova tentativa não cobra outra vez, e a pauta não fica de graça se o estorno viesse antes.
  let r: Awaited<ReturnType<typeof confirmarPauta>>;
  try {
    r = await confirmarPauta(analise_id, [`ip:${ip}`, ...(email ? [email.toLowerCase()] : [])], {
      buscarAnalise: (id) => store.buscarAnalise(id),
      contarUso: (k) => store.contarUso(k),
      registrarUso: (k, url) => store.registrarUso(k, url),
      conta: sessao && ligacoes
        ? {
            ehDaMarca: (dominio) => ehAMarcaDaConta(dominio, marcaDeclarada(salvas, null)),
            registrarLote: (id, info) => ligacoes.aprendizado.registrarLote(id, info),
            marcarUsados: (ids) => ligacoes.memoria.marcarUsados(ids),
          }
        : null,
    });
  } catch (e) {
    console.error(`[analyze] confirmação não registrou o lote: ${e instanceof Error ? e.name : "erro"}`);
    return erro("Não consegui guardar a pauta na sua conta agora. Tente de novo em instantes.", 503, { codigo: "pauta_nao_guardada" });
  }
  if (r.status === "nao_encontrada") {
    if (sessao && debito?.cobrado) await estornarCreditos(sessao, debito.referencia, "pauta não encontrada");
    return erro("Pauta não encontrada.", 404, { codigo: "pauta_nao_encontrada" });
  }
  return json({ ok: true, confirmada: true, ja_confirmada: r.status === "ja_confirmada" });
}
