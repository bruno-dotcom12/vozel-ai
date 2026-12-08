import { timingSafeEqual } from "node:crypto";

/** Rotas de cron: Authorization: Bearer <CRON_SECRET>, comparado em tempo constante. Sem o segredo, nada roda. */
export function cronAutorizado(request: Request): boolean {
  const segredo = process.env.CRON_SECRET?.trim();
  if (!segredo) return false;
  const esperado = Buffer.from(`Bearer ${segredo}`);
  const recebido = Buffer.from(request.headers.get("authorization") ?? "");
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}
