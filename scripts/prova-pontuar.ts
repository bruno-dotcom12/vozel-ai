// Prova da pontuação de volta (src/lib/video/pontuar.ts) numa transcrição real de .teste-video sem ponto.
//   npx tsx --tsconfig tsconfig.json scripts/prova-pontuar.ts .teste-video/banca-video/8b50e98b/transcricao.json
import { readFileSync } from "node:fs";

async function main() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const { provedorConfigurado } = await import("@/lib/llm");
  const { pontuarSeFaltar } = await import("@/lib/video/pontuar");
  const { frasesDaFala } = await import("@/lib/video/encurtar");
  const bruto = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const t = bruto.transcricao ?? bruto;
  const t0 = Date.now();
  const r = await pontuarSeFaltar(t, provedorConfigurado("rapido"));
  console.log(JSON.stringify({ pontuou: r.pontuou, usd: r.dolares, ms: Date.now() - t0, frases_antes: frasesDaFala(t).length, frases_depois: frasesDaFala(r.transcricao).length }));
  console.log(r.transcricao.texto);
}
main().catch((e) => { console.error(e); process.exit(1); });
