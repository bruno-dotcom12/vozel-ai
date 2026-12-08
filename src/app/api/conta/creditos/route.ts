import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { CONTATO_CREDITOS, ehAcaoCreditada, lerCreditos, precosDosCreditos, type RespostaCreditos } from "@/lib/creditos";

export const runtime = "nodejs";

// Rodada 11: créditos do piloto para a tela do founder (saldo discreto no menu e o custo antes de ação cara, "esta
// pauta usa 10 créditos"). Contrato em src/lib/creditos/contrato.ts (RespostaCreditos). saldo null: os créditos ainda
// não estão ligados (migração 202610020120 não aplicada ou banco fora); a tela não mostra nada. O acesso liberado vem
// do proxy (/api/conta); o dono, da sessão e da RPC creditos_ler, que dá à conta sem linha o valor mensal na 1ª leitura.

/** GET /api/conta/creditos[?acao=pauta_nova] -> RespostaCreditos. */
export async function GET(request: Request) {
  try {
    const acao = new URL(request.url).searchParams.get("acao");
    if (acao !== null && !ehAcaoCreditada(acao)) return privateJson({ erro: "Ação desconhecida.", codigo: "acao_invalida" }, 400);
    const scope = await requireConta();
    const [saldo, precos] = await Promise.all([lerCreditos(scope), precosDosCreditos()]);
    const resposta: RespostaCreditos = {
      saldo,
      precos,
      contato: CONTATO_CREDITOS,
      ...(acao && ehAcaoCreditada(acao) ? { acao: { acao, creditos: precos[acao].creditos, cabe: !saldo || saldo.saldo >= precos[acao].creditos } } : {}),
    };
    return privateJson(resposta);
  } catch (error) {
    return privateError(error);
  }
}
