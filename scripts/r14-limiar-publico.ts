// Rodada 14 (auditoria independente, achado 8): o limiar do "mesmo público" pela semelhança semântica. Mede o cosseno
// entre o público de cada empresa dos founders fictícios (data/qualidade/founders-ficticios/*.json: público, dor e
// objeção do cliente) e o público de cada modelo do radar (a dor da receita, como ela aparece, o porquê e o gancho;
// nicho_analises pela service role, só SELECT), com os MESMOS textos do motor (radar/origem.ts). Pares reais:
// mesmo nicho (o viral fala com o público da empresa) x nicho distante (fora do anel de vizinhos). O limiar é o menor
// cosseno que deixa passar no máximo 5% dos pares distantes; o relatório diz quanto dos pares do mesmo nicho passa e
// confere o exemplo da auditoria ("Ninguém sabe a dor de ser mãe de primeira viagem" x o SaaS de conciliação).
// Custo: uma chamada de embeddings por modelo (~US$ 0,001), no livro como prova:r14-limiar-publico.
//
//   npx tsx --env-file=.env.local scripts/r14-limiar-publico.ts [--gravar]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { cosseno, textoDoPublicoDaEmpresa, textoDoPublicoDoViral, VIZINHOS_NICHO, type PerfilDaEmpresa } from "../src/lib/radar/origem";
import type { ReceitaViral } from "../src/lib/radar/analise-contrato";
import type { Nicho } from "../src/lib/types";

const PASTA_FICTICIOS = path.resolve("data/qualidade/founders-ficticios");
const ARQ_RELATORIO = path.resolve("data/qualidade/r14/limiar-publico.json");
const ARQ_TABELA = path.resolve("src/lib/radar/limiar-publico.ts");
/** Fração máxima dos pares de nicho distante que o limiar deixa passar. */
const MAX_DISTANTES = 0.05;
const args = process.argv.slice(2);

interface Empresa {
  nicho: Nicho;
  nome: string;
  perfil: PerfilDaEmpresa;
}
interface Modelo {
  id: string;
  nicho: Nicho;
  texto_gancho: string;
  porque: string | null;
  receita: ReceitaViral;
}

function empresas(): Empresa[] {
  return readdirSync(PASTA_FICTICIOS)
    .filter((n) => n.endsWith(".json") && n !== "gasto.json")
    .map((n) => JSON.parse(readFileSync(path.join(PASTA_FICTICIOS, n), "utf8")))
    .filter((d) => d.nicho && (d.entendimento?.publico || d.publico_alvo))
    .map((d) => ({
      nicho: d.nicho as Nicho,
      nome: String(d.empresa?.nome ?? d.nicho),
      perfil: { publico: d.entendimento?.publico || d.publico_alvo, dores: [d.conhecimento?.problema_cliente, d.conhecimento?.objecao_cliente].filter(Boolean).join(". ") },
    }));
}

async function modelos(): Promise<Modelo[]> {
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const out: Modelo[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await c.from("nicho_analises").select("post_id, nicho, texto_gancho, por_que, receita").eq("status", "ok").eq("serve_de_modelo", true).not("receita", "is", null).order("post_id").range(de, de + 999);
    if (error) throw new Error(`nicho_analises: ${error.code ?? error.message}`);
    for (const r of (data ?? []) as { post_id: string; nicho: Nicho; texto_gancho: string | null; por_que: string | null; receita: ReceitaViral }[]) {
      out.push({ id: r.post_id, nicho: r.nicho, texto_gancho: r.texto_gancho ?? "", porque: r.por_que, receita: r.receita });
    }
    if (!data || data.length < 1000) return out;
  }
}

/** O anel do nicho: ele, os vizinhos e os vizinhos dos vizinhos (nada disso conta como "distante"). */
function anel(n: Nicho): Set<Nicho> {
  const v = VIZINHOS_NICHO[n] ?? [];
  return new Set([n, ...v, ...v.flatMap((x) => VIZINHOS_NICHO[x] ?? [])]);
}

async function embeddar(provedor: "voyage" | "openai", textos: string[]): Promise<{ modelo: string; vetores: number[][] } | null> {
  process.env.EMBEDDINGS_PROVIDER = provedor;
  const { gerarEmbeddings, provedorEmbeddings } = await import("../src/lib/memoria/embeddings");
  const p = provedorEmbeddings();
  if (!p) return null;
  const vetores = await gerarEmbeddings(textos, "documento");
  return vetores ? { modelo: p.modelo, vetores } : null;
}

const percentil = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))] : 0;
};
const r3 = (n: number) => Math.round(n * 1000) / 1000;

async function main() {
  const es = empresas();
  const ms = (await modelos()).filter((m) => m.receita?.mecanismo);
  // O exemplo da auditoria: um viral de maternidade casando com o SaaS de conciliação por 3 palavras genéricas.
  const exemplo: Modelo = { id: "exemplo-mae", nicho: "maternidade-infantil" as Nicho, texto_gancho: "Ninguém sabe a dor de ser mãe de primeira viagem", porque: "Fala com a mãe que se sente sozinha nos primeiros meses do bebê.", receita: { dor: { qual: "a mãe de primeira viagem que se sente sozinha e insegura", como_aparece: "noites sem dormir com o bebê chorando" } } as unknown as ReceitaViral };
  const textos = [...es.map((e) => textoDoPublicoDaEmpresa(e.perfil)), ...ms.map(textoDoPublicoDoViral), textoDoPublicoDoViral(exemplo)];
  console.log(`empresas ${es.length}, modelos ${ms.length}, textos ${textos.length}`);
  const relatorio: Record<string, unknown> = { gerado_em: new Date().toISOString(), empresas: es.length, modelos: ms.length, max_distantes: MAX_DISTANTES, por_modelo: {} };
  const limiares: Record<string, number> = {};
  for (const provedor of ["voyage", "openai"] as const) {
    const r = await embeddar(provedor, textos);
    if (!r) {
      console.warn(`${provedor}: sem embeddings (chave ou erro)`);
      continue;
    }
    const ve = r.vetores.slice(0, es.length);
    const vm = r.vetores.slice(es.length, es.length + ms.length);
    const vx = r.vetores[r.vetores.length - 1];
    const mesmo: number[] = [];
    const distante: number[] = [];
    es.forEach((e, i) => {
      const a = anel(e.nicho);
      ms.forEach((m, j) => {
        const c = cosseno(ve[i], vm[j]);
        if (m.nicho === e.nicho) mesmo.push(c);
        else if (!a.has(m.nicho)) distante.push(c);
      });
    });
    const limiar = r3(percentil(distante, 1 - MAX_DISTANTES) + 0.0005);
    const passa = (xs: number[]) => r3(xs.filter((x) => x >= limiar).length / Math.max(1, xs.length));
    const conciliai = es.findIndex((e) => /concilia/i.test(e.nome) || e.nicho === "saas-b2b");
    const mae = conciliai >= 0 ? r3(cosseno(ve[conciliai], vx)) : null;
    // O caso real da r13: o viral do "emprego no Canadá" (ia-dev) emprestado ao SaaS de conciliação.
    const canada = ms.findIndex((m) => /canad/i.test(`${m.texto_gancho} ${m.porque ?? ""}`));
    const canadaNota = conciliai >= 0 && canada >= 0 ? r3(cosseno(ve[conciliai], vm[canada])) : null;
    limiares[r.modelo] = limiar;
    (relatorio.por_modelo as Record<string, unknown>)[r.modelo] = {
      provedor,
      limiar,
      pares_mesmo_nicho: mesmo.length,
      pares_distantes: distante.length,
      mediana_mesmo_nicho: r3(percentil(mesmo, 0.5)),
      mediana_distantes: r3(percentil(distante, 0.5)),
      passa_mesmo_nicho: passa(mesmo),
      passa_distantes: passa(distante),
      exemplo_mae_x_conciliacao: { cosseno: mae, passa: mae !== null && mae >= limiar },
      canada_x_conciliacao: canadaNota === null ? null : { cosseno: canadaNota, passa: canadaNota >= limiar, gancho: ms[canada].texto_gancho.slice(0, 80) },
    };
    console.log(provedor, r.modelo, JSON.stringify((relatorio.por_modelo as Record<string, unknown>)[r.modelo]));
  }
  writeFileSync(ARQ_RELATORIO, `${JSON.stringify(relatorio, null, 1)}\n`);
  if (args.includes("--gravar") && Object.keys(limiares).length) {
    const linhas = Object.entries(limiares).map(([k, v]) => `  "${k}": ${v},`).join("\n");
    writeFileSync(
      ARQ_TABELA,
      `// Gerado por scripts/r14-limiar-publico.ts (--gravar). Não edite à mão: rode o script de novo.\n// Cosseno mínimo entre o público da empresa e o do viral, por modelo de embeddings (relatório em\n// data/qualidade/r14/limiar-publico.json).\nexport const LIMIAR_PUBLICO_MEDIDO: Readonly<Record<string, number>> = {\n${linhas}\n};\n`,
    );
    console.log("tabela gravada");
  }
  // O livro grava sem esperar fora do app: dá tempo para a linha de custo chegar.
  await new Promise((r) => setTimeout(r, 3000));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
