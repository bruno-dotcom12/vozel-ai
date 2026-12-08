import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { reuniaoDaConta } from "@/lib/reuniao";

export const runtime = "nodejs";

/**
 * Reunião de sexta na aba Resultados: { reuniao: ReuniaoSexta | null, enviada_em, previa }. A da semana (ou a última que
 * saiu); sem nenhuma guardada, a desta semana montada agora, sem IA e sem e-mail (previa: true).
 */
export async function GET() {
  try {
    return privateJson(await reuniaoDaConta(await requireConta()));
  } catch (error) { return privateError(error); }
}
