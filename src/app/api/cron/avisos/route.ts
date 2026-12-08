import { cronAutorizado } from "@/lib/cron";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// A reunião de até 10 contas (1 chamada curta ao Haiku cada) e os avisos do momento.
export const maxDuration = 300;

/**
 * Avisos por e-mail da Rodada 8 (Worker da Cloudflare, de 10 em 10 minutos): o segundo aviso da primeira hora, a
 * reunião de sexta (só na sexta, a partir das 16h de Brasília) e o lembrete dos perfis-alvo do LinkedIn (dia útil, a
 * partir das 8h). Cada parte tem a própria trava, então chamar de novo não repete e-mail. Resposta só com contagens.
 */
export async function GET(request: Request) {
  marcarCusto({ rota: "cron/avisos" });
  if (!cronAutorizado(request)) return new Response("Não autorizado.", { status: 401 });
  const [primeiraHora, reuniao, perfis] = await Promise.all([
    import("@/lib/alertas/primeira-hora").then((m) => m.rodarSegundoAvisoPrimeiraHora()).catch(() => null),
    import("@/lib/reuniao").then((m) => m.rodarReuniaoSexta()).catch(() => null),
    import("@/lib/alertas/perfis-alvo").then((m) => m.rodarLembretePerfisAlvo()).catch(() => null),
  ]);
  const contar = (r: { processadas: { resultado: { status: string } }[]; motivo?: string } | null) =>
    r ? { enviadas: r.processadas.filter((p) => p.resultado.status === "enviado").length, falhas: r.processadas.filter((p) => p.resultado.status === "falhou").length, ...(r.motivo ? { motivo: r.motivo } : {}) } : { erro: true };
  return Response.json({ primeira_hora: primeiraHora ?? { erro: true }, reuniao: contar(reuniao), perfis_alvo: perfis ?? { erro: true } });
}
