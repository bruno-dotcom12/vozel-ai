/**
 * R21, notas do Bruno na revisão 7: roda SÓ o juiz barato (Haiku, ~US$ 0,003 por post) nas peças de uma pasta e conta quantas
 * lâminas ele sinaliza (apoio que não soma, fraqueza da marca, fecho sem atributos). Não reescreve nada.
 *   DECISOES_BRUNO_R20=1 DECISOES_BRUNO_R21=1 npx tsx scripts/r21-marca-juiz.ts data/qualidade/r21/automatico-revisao7
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

for (const l of readFileSync("/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const MARCAS = ["sax-coffee", "atelie-ise", "pilates-harmonia", "b2f-comercial"];
async function main() {
  const pasta = process.argv[2] ?? "data/qualidade/r21/automatico-revisao7";
  const { provedorConfigurado } = await import("../src/lib/llm");
  const { julgarMarcaR21, operacionalParaLegenda } = await import("../src/lib/qualidade/marca-r21");
  const juiz = provedorConfigurado("rapido");
  if (!juiz) throw new Error("sem provedor rápido");
  const saida: unknown[] = []; let total = 0;
  for (const marca of MARCAS) {
    const a = JSON.parse(readFileSync(join(pasta, marca, "analise.json"), "utf8")).analise;
    for (const [k, p] of (a.posts as never[]).entries()) {
      const antes = p as { slides: { titulo: string; texto: string }[] };
      const depois = operacionalParaLegenda(p);
      const r = await julgarMarcaR21(juiz, depois, a.fontes_fidelidade.textos);
      total += r?.dolares ?? 0;
      const v = r?.veredito;
      const sinal = {
        marca, post: k + 1, laminas: antes.slides.length,
        operacional_movido: depois !== p,
        apoio_nao_soma: v?.laminas.filter((l) => !l.apoio_soma).map((l) => l.i) ?? null,
        fraqueza: v?.laminas.filter((l) => l.alvo === "empresa").map((l) => ({ i: l.i, motivo: l.motivo })) ?? null,
        fecho_cita_atributos: v?.fecho_cita_atributos ?? null, atributos: v?.atributos ?? null,
      };
      saida.push(sinal); console.log(JSON.stringify(sinal));
    }
  }
  console.log(`custo do juiz: US$ ${total.toFixed(4)}`);
  writeFileSync(join(pasta, "marca-r21-juiz.json"), JSON.stringify({ custo_usd: total, pecas: saida }, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
