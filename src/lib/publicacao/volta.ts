// A página do app para onde o founder volta depois do OAuth da rede (com url=, pauta=, aba=...). Só caminho interno do
// app: nunca URL externa (open redirect). Conferida no começo da conexão e de novo na volta, porque a URL de retorno
// passa pela Zernio e pelo navegador.

const BASE = "https://interno.invalid";
export const VOLTA_PADRAO = "/app?aba=memoria";

/** O caminho (pathname + search) se for /app ou /app/..., senão null. Descarta o #. */
export function voltaInterna(v: unknown): string | null {
  if (typeof v !== "string" || !v || v.length > 1000) return null;
  // Começa por /app, sem "//" (outro host), sem contrabarra nem espaço ou controle (navegadores tratam \ como /).
  if (!v.startsWith("/app") || v.startsWith("//") || /[\\\s\u0000-\u001f\u007f]/.test(v)) return null;
  let u: URL;
  try {
    u = new URL(v, BASE);
  } catch {
    return null;
  }
  // Depois de resolver (../, %2e, @): continua no mesmo lugar e dentro de /app.
  if (u.origin !== BASE || (u.pathname !== "/app" && !u.pathname.startsWith("/app/"))) return null;
  return `${u.pathname}${u.search}`;
}

/** A volta com o resultado da conexão (redes=ok|erro, rede, motivo), trocando os que já estivessem. */
export function voltaComResultado(volta: string, resultado: Record<string, string>): string {
  const u = new URL(voltaInterna(volta) ?? VOLTA_PADRAO, BASE);
  for (const k of ["redes", "rede", "motivo"]) u.searchParams.delete(k);
  for (const [k, v] of Object.entries(resultado)) u.searchParams.set(k, v);
  return `${u.pathname}${u.search}`;
}
