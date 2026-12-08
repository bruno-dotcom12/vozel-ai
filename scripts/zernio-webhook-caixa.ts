// Rodada 8 (onda B): acrescenta ao webhook do vozel na Zernio os eventos da caixa e da conta (comment.received,
// message.received, account.disconnected, account.connected), mantendo os de post. Só no deploy: antes dele, a
// produção não sabe tratar esses eventos (decisão 3 da noite em docs/rodada-8-distribuicao.md).
// Sem --aplicar, só mostra o que mudaria (GET). Com --aplicar, faz o PUT /v1/webhooks/settings. Nunca imprime a chave
// nem o segredo do webhook.
//   npx tsx --tsconfig tsconfig.json scripts/zernio-webhook-caixa.ts            (só mostra)
//   npx tsx --tsconfig tsconfig.json scripts/zernio-webhook-caixa.ts --aplicar  (no deploy, com o Bruno)
import { readFileSync } from "node:fs";

const NOVOS = ["comment.received", "message.received", "account.disconnected", "account.connected"];
const URL_DO_WEBHOOK = /\/api\/webhooks\/zernio$/;

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  carregarEnv();
  const chave = process.env.ZERNIO_API_KEY;
  if (!chave) throw new Error("ZERNIO_API_KEY ausente");
  const base = (process.env.ZERNIO_API_URL || "https://zernio.com/api/v1").replace(/\/+$/, "");
  const cab = { Authorization: `Bearer ${chave}`, Accept: "application/json", "Content-Type": "application/json" };
  const lidos = (await (await fetch(`${base}/webhooks/settings`, { headers: cab })).json()) as { webhooks?: { _id: string; name?: string; url?: string; events?: string[]; isActive?: boolean }[] };
  const nosso = (lidos.webhooks ?? []).find((w) => URL_DO_WEBHOOK.test(w.url ?? ""));
  if (!nosso) throw new Error("webhook do vozel (/api/webhooks/zernio) não encontrado na Zernio");
  const eventos = [...new Set([...(nosso.events ?? []), ...NOVOS])];
  console.log(`webhook "${nosso.name ?? "-"}" (${nosso.isActive ? "ativo" : "inativo"}) em ${nosso.url}`);
  console.log(`hoje: ${(nosso.events ?? []).join(", ")}`);
  console.log(`depois: ${eventos.join(", ")}`);
  if (!process.argv.includes("--aplicar")) return console.log("\nSó leitura. Rode com --aplicar no deploy.");
  const r = await fetch(`${base}/webhooks/settings`, { method: "PUT", headers: cab, body: JSON.stringify({ _id: nosso._id, events: eventos }) });
  console.log(`PUT: HTTP ${r.status}`);
  if (!r.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
