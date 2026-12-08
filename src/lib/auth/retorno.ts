// Volta do link de login que chega por e-mail. Só aceita caminhos do próprio app, para o link não virar
// um redirecionamento aberto para outro site.

/** Rota que recebe o link do e-mail (src/app/auth/confirmar/route.ts). */
export const CAMINHO_CONFIRMAR = "/auth/confirmar";

/** Caminho de volta seguro: "/app" ou algo dentro dele ("/app?url=..."). Qualquer outra coisa vira "/app". */
export function voltaSegura(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  if (!t || t.length > 1000 || /[\\\s]/.test(t) || t.startsWith("//")) return "/app";
  if (t === "/app" || t.startsWith("/app?") || t.startsWith("/app/")) return t;
  return "/app";
}

/** Mesma volta com um aviso para a tela (ex.: entrar=falhou), sem perder os parâmetros que já estavam lá. */
export function voltaComAviso(volta: string, chave: string, valor: string): string {
  const [caminho, busca = ""] = volta.split("?");
  const q = new URLSearchParams(busca);
  q.set(chave, valor);
  return `${caminho}?${q.toString()}`;
}

/** Tela de entrar (e-mail e senha, Google, criar conta). Fica fora do /app: com a criação fechada, o /app pede convite. */
export const CAMINHO_ENTRAR = "/entrar";

/** Página onde a pessoa define a senha nova depois do link de "Esqueci a senha". */
export const CAMINHO_NOVA_SENHA = "/auth/nova-senha";

/** Tela de entrar com um aviso e a volta para o app (quando não é o /app puro). */
export function entrarCom(aviso: Record<string, string>, volta = "/app"): string {
  const q = new URLSearchParams(aviso);
  const segura = voltaSegura(volta);
  if (segura !== "/app") q.set("volta", segura);
  const busca = q.toString();
  return busca ? `${CAMINHO_ENTRAR}?${busca}` : CAMINHO_ENTRAR;
}

/**
 * Endereço do link que vai no e-mail (ou da volta do Google): /auth/confirmar no domínio do app, com a volta do app e,
 * na recuperação de senha, type=recovery (o Supabase acrescenta o code e mantém o resto da busca).
 */
export function linkDeConfirmar(origem: string, volta?: string | null, tipo?: "recovery"): string {
  const url = new URL(CAMINHO_CONFIRMAR, origem);
  const segura = voltaSegura(volta);
  if (segura !== "/app") url.searchParams.set("volta", segura);
  if (tipo) url.searchParams.set("type", tipo);
  return url.toString();
}
