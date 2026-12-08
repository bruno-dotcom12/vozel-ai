/**
 * Teste de conexão barato antes de qualquer geração paga (decisão do Bruno, 11/10): os três provedores que a amostra usa.
 * Anthropic: contagem de tokens (sem custo) e, com --gerar, uma chamada real de 1 token no Haiku (menos de US$ 0,0001).
 * OpenAI e Gemini: só listar modelos (sem custo). Sai com código 1 se algum falhar. Nada é gravado no ledger da amostra.
 *   npx tsx scripts/r21-teste-conexao.ts [--gerar]
 */
import { readFileSync } from "node:fs";

for (const l of readFileSync("/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const gerar = process.argv.includes("--gerar");
async function tentar(nome: string, fn: () => Promise<Response>) {
  for (let t = 1; t <= 3; t++) {
    const ini = Date.now();
    try {
      const r = await fn();
      console.log(`${r.ok ? "ok " : "FALHOU"} ${nome} HTTP ${r.status} ${Date.now() - ini}ms (tentativa ${t})`);
      if (r.ok) return true;
      if (r.status >= 400 && r.status < 500 && r.status !== 429) return false;
    } catch (e) { console.log(`FALHOU ${nome} ${(e as Error).message} ${Date.now() - ini}ms (tentativa ${t})`); }
    await new Promise((r) => setTimeout(r, 1500 * t));
  }
  return false;
}
const alvo = AbortSignal.timeout.bind(AbortSignal);
const A = { "content-type": "application/json", "anthropic-version": "2023-06-01", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "" };
async function main() {
const resultados = [
  await tentar("anthropic count_tokens", () => fetch("https://api.anthropic.com/v1/messages/count_tokens", { method: "POST", headers: A, signal: alvo(20_000), body: JSON.stringify({ model: "claude-sonnet-5-5", messages: [{ role: "user", content: "ok" }] }) })),
  ...(gerar ? [await tentar("anthropic haiku 1 token", () => fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: A, signal: alvo(30_000), body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }) }))] : []),
  await tentar("openai models", () => fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` }, signal: alvo(20_000) })),
  await tentar("gemini models", () => fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" }, signal: alvo(20_000) })),
];
console.log(resultados.every(Boolean) ? "CONEXÃO OK" : "CONEXÃO FALHOU: não gerar");
process.exitCode = resultados.every(Boolean) ? 0 : 1;
}
main();
