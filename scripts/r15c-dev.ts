// Rodada 15C (Fase 2): ensaio do avaliador no conjunto de DESENVOLVIMENTO (pares de setembro,
// data/referencias-bruno/dados/pares-historicos-r8b.json, só texto). É aqui que o prompt se ajusta, olhando os erros;
// o teste congelado (scripts/r15c-teste-congelado.ts) só mostra o número. Nenhuma peça das âncoras entra.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-dev.ts [--pares 12] [--notas 4] [--semente 3]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR15c, conferirTeto, gastoR15c } from "./r15c-gasto";

const RAIZ = process.cwd();
const arg = (n: string, d: number) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};

interface Nota { item_id: string; nota: number; item: { formato: string; nicho: string; post?: { gancho?: string; slides?: { titulo?: string; texto?: string }[] }; roteiro?: { gancho?: string; cenas?: { fala?: string }[] } } }

function texto(n: Nota): string {
  const it = n.item;
  if (it.roteiro) return [`Primeira fala: ${it.roteiro.gancho ?? ""}`, ...(it.roteiro.cenas ?? []).map((c) => `- ${c.fala ?? ""}`)].join("\n");
  const p = it.post ?? {};
  return [`Capa: ${p.gancho ?? ""}`, ...(p.slides ?? []).map((s, i) => `${i + 1}. ${s.titulo ?? ""} / ${s.texto ?? ""}`)].join("\n");
}

async function main() {
  const { compararPosts, avaliarPeca, formatoDoPar } = await import("@/lib/qualidade/avaliador");
  const { ANCORAS } = await import("@/lib/qualidade/avaliador/ancoras");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const notas = new Map((JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/notas-bruno-r8b.json"), "utf8")) as Nota[]).map((n) => [n.item_id, n]));
  const ancoras = new Set(ANCORAS.pares.flatMap((p) => [p.bom.id, p.ruim.id]));
  const todos = (JSON.parse(readFileSync(path.join(RAIZ, "data/referencias-bruno/dados/pares-historicos-r8b.json"), "utf8")) as { pares: { formato: string; vence: string; perde: string; nota_vence: number; nota_perde: number }[] }).pares
    .filter((p) => !ancoras.has(p.vence) && !ancoras.has(p.perde) && p.formato !== "roteiro" && p.nota_vence - p.nota_perde >= 3);
  // Amostra com semente, sem repetir peça.
  let s = arg("--semente", 3);
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const usados = new Set<string>();
  const pares = [...todos].sort(() => rnd() - 0.5).filter((p) => (usados.has(p.vence) || usados.has(p.perde) ? false : (usados.add(p.vence), usados.add(p.perde), true))).slice(0, arg("--pares", 12));

  conferirTeto(0.5);
  const linhas: string[] = [];
  let certos = 0, decididos = 0, dol = 0;
  for (const [k, p] of pares.entries()) {
    const a = notas.get(p.vence)!, b = notas.get(p.perde)!;
    // Metade com o melhor como A, metade como B.
    const [x, y] = k % 2 === 0 ? [a, b] : [b, a];
    const r = await compararPosts(
      { id: x.item_id, formato: formatoDoPar(x.item.formato), texto: texto(x), nicho: x.item.nicho },
      { id: y.item_id, formato: formatoDoPar(y.item.formato), texto: texto(y), nicho: y.item.nicho },
      { rotacao: Math.floor(k / 4) },
    );
    anotarR15c(`dev:par:${k}`, MODELO_AVALIADOR, r.dolares);
    dol += r.dolares;
    const venceu = r.vencedor === "empate" ? "empate" : r.vencedor === "a" ? x.item_id : y.item_id;
    if (venceu !== "empate") {
      decididos++;
      if (venceu === p.vence) certos++;
    }
    linhas.push(`${p.formato} ${p.vence}(${p.nota_vence}) x ${p.perde}(${p.nota_perde}): ${venceu === "empate" ? "EMPATE" : venceu === p.vence ? "certo" : "ERRADO"} | ${r.ordens.map((o) => `${o.escolha}/${o.certeza}: ${o.motivo}`).join(" || ")}`);
  }
  // Notas absolutas de algumas peças (as melhores e as piores dos pares).
  const absolutos: string[] = [];
  for (const [k, id] of pares.slice(0, Math.ceil(arg("--notas", 4) / 2)).flatMap((p) => [p.vence, p.perde]).entries()) {
    const n = notas.get(id)!;
    const r = await avaliarPeca({ texto: texto(n), contexto: `Nicho: ${n.item.nicho}` }, [], { rotacao: k });
    anotarR15c(`dev:nota:${k}`, MODELO_AVALIADOR, r.dolares);
    dol += r.dolares;
    const soma = Object.entries(r.notas).reduce((t, [c, v]) => t + (v.nota / 10) * ({ gancho: 25, compartilhavel: 20, utilidade: 15, historia: 15, imagem: 15, voz: 5, chamada: 5 } as Record<string, number>)[c], 0);
    absolutos.push(`${id} Bruno ${n.nota} | juiz ${soma.toFixed(0)} | ${Object.entries(r.notas).map(([c, v]) => `${c} ${v.nota}`).join(", ")}${r.portao.length ? " | portão voz_ia" : ""}`);
  }
  const resumo = [`Pares: ${certos} certos de ${decididos} decididos (${pares.length} pares, ${pares.length - decididos} empates).`, `Custo: US$ ${dol.toFixed(3)} (Fase 2 até aqui: US$ ${gastoR15c().toFixed(2)}).`];
  console.log([...linhas, "", ...absolutos, "", ...resumo].join("\n"));
  mkdirSync(path.join(RAIZ, "data/qualidade/r15c/dev"), { recursive: true });
  writeFileSync(path.join(RAIZ, `data/qualidade/r15c/dev/ensaio-${Date.now()}.txt`), [...linhas, "", ...absolutos, "", ...resumo].join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
