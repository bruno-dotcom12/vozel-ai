// Páginas de exemplo (dados de mentira, sem conta): em produção só existem com EXEMPLOS_ENABLED=1.

/** No desenvolvimento, sempre; em produção, só com EXEMPLOS_ENABLED=1 (ou "true"). */
export function exemplosLigados(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== "production") return true;
  return ["1", "true"].includes(env.EXEMPLOS_ENABLED?.trim().toLowerCase() ?? "");
}
