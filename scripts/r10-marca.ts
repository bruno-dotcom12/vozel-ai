// Rodada 10 (Forja, C1): teste real do entendimento da marca, antes e depois, em apple.com e 3 sites de PME brasileira
// de nichos diferentes. Antes: só a home, o pedido antigo do entendimento (o do último commit) e sem Instagram. Depois:
// home em português, páginas internas, Instagram público, ficha da marca, pesquisa com imprensa separada e a guarda.
// Custo no custos_ia como prova:r10-marca (o livro tira o nome do script). Teto: US$ 2. Respostas em
// .teste-gemini/r10-marca/ (fora do git). Relatório: docs/pesquisa/r10-entender-marca.md.
//
//   npx tsx --tsconfig tsconfig.json scripts/r10-marca.ts ler          (sem IA: leitura do site antes e depois)
//   npx tsx --tsconfig tsconfig.json scripts/r10-marca.ts entender     (Sonnet: entendimento antigo x novo)
//   npx tsx --tsconfig tsconfig.json scripts/r10-marca.ts pesquisa     (Sonnet com busca: só a Apple, ou --todas)
//   npx tsx --tsconfig tsconfig.json scripts/r10-marca.ts guarda       (sem IA: objeção e posts antigos na guarda)
//   npx tsx --tsconfig tsconfig.json scripts/r10-marca.ts contexto     (sem IA: o CONTEXTO que o motor recebe da Apple)
//   npx tsx --tsconfig tsconfig.json scripts/r10-marca.ts motor        (pauta de 4 posts da Apple, banco local)
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const PASTA = ".teste-gemini/r10-marca";
const GASTO = `${PASTA}/gasto.json`;
const TETO_USD = 2;

/** A Apple com a objeção real do onboarding (01/10) e 3 PMEs de nichos diferentes. */
const EMPRESAS: { id: string; url: string; instagram?: string; founder: Record<string, string> }[] = [
  { id: "apple", url: "apple.com", instagram: "@apple", founder: { objecao_cliente: "se é melhor que os concorrentes como Samsung" } },
  { id: "pao", url: "amopaocaseiro.com.br", founder: {} },
  { id: "fisio", url: "soufisio.com.br", founder: {} },
  { id: "agencia", url: "agenciaantonella.com.br", founder: {} },
];

/** --so apple: só uma empresa. */
const so = process.argv.includes("--so") ? process.argv[process.argv.indexOf("--so") + 1] : null;
const escolhidas = () => EMPRESAS.filter((e) => !so || e.id === so);

const ler = <T>(f: string, padrao: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : padrao);
const gravar = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v, null, 2));
const gasto = () => ler<{ total: number }>(GASTO, { total: 0 }).total;
function somar(usd: number) {
  gravar(GASTO, { total: Math.round((gasto() + usd) * 1e6) / 1e6 });
}
function conferirTeto(previsto: number) {
  if (gasto() + previsto > TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} (gasto ${gasto().toFixed(3)} + previsto ${previsto}). Avise o Maestro antes de seguir.`);
}

/** O pedido do entendimento como estava no último commit (antes da Rodada 10). */
async function sistemaAntigo(): Promise<string> {
  const fonte = execSync("git show HEAD:src/lib/contexto/entender.ts", { encoding: "utf8" });
  const m = fonte.match(/export const SISTEMA_ENTENDER = `([\s\S]*?)`;/);
  if (!m) throw new Error("Não achei o SISTEMA_ENTENDER antigo.");
  const { NICHOS } = await import("@/lib/types");
  return m[1].replace("${LISTA_NICHOS}", NICHOS.map((n) => `${n.id} (${n.nome})`).join(", "));
}

async function lerSites() {
  const { readBrand } = await import("@/lib/brand");
  for (const e of EMPRESAS) {
    const input = { url: e.url, ...(e.instagram ? { instagram: e.instagram } : {}) };
    const t0 = Date.now();
    const antes = await readBrand(input, { completa: false }).catch((err: Error) => ({ erro: err.message }));
    const t1 = Date.now();
    const depois = await readBrand(input).catch((err: Error) => ({ erro: err.message }));
    const t2 = Date.now();
    gravar(`${PASTA}/${e.id}-marca.json`, { antes, depois, ms: { antes: t1 - t0, depois: t2 - t1 } });
    const d = depois as { url?: string; paginas?: { url: string }[]; instagram?: { posts: unknown[] }; avisos?: string[] };
    console.log(`${e.id}: antes ${(antes as { url?: string }).url} (${t1 - t0} ms); depois ${d.url} (${t2 - t1} ms), ${d.paginas?.length ?? 0} páginas [${d.paginas?.map((p) => p.url).join(", ") ?? ""}], Instagram ${d.instagram ? `${d.instagram.posts.length} posts` : "não"}; avisos: ${d.avisos?.join(" | ") ?? ""}`);
  }
}

async function entender() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { entenderEmpresa } = await import("@/lib/contexto/entender");
  const { chamarContexto } = await import("@/lib/contexto/extrair");
  const llm = provedorConfigurado("contexto");
  if (!llm) throw new Error("Sem IA configurada para contexto.");
  const antigo = await sistemaAntigo();
  for (const e of escolhidas()) {
    const marca = ler<{ antes?: Record<string, unknown>; depois?: Record<string, unknown> }>(`${PASTA}/${e.id}-marca.json`, {});
    if (!marca.antes || !marca.depois || "erro" in marca.antes || "erro" in marca.depois) {
      console.log(`${e.id}: sem leitura do site, pulei`);
      continue;
    }
    conferirTeto(0.15);
    const a = marca.antes as never as import("@/lib/types").BrandProfile;
    const site = [a.title, a.description, ...a.headings.h1, ...a.headings.h2, ...a.paragrafos].filter(Boolean).join("\n").slice(0, 12_000);
    const r1 = await medirCusto(() => chamarContexto(llm, antigo, JSON.stringify({ nome: a.nome, site, founder: JSON.stringify(e.founder), materiais: [] })).catch((err: Error) => ({ erro: err.message })));
    somar(r1.dolares);
    const r2 = await medirCusto(() => entenderEmpresa({ brand: marca.depois as never, founder: e.founder, materiais: [] }, llm).catch((err: Error) => ({ erro: err.message })));
    somar(r2.dolares);
    gravar(`${PASTA}/${e.id}-entender.json`, { antes: r1.valor, depois: r2.valor, custo: { antes: r1.dolares, depois: r2.dolares } });
    const d = r2.valor as { nicho?: string; nicho_vizinho?: string; ficha?: unknown };
    console.log(`${e.id}: antes nicho ${(r1.valor as { nicho?: string }).nicho}; depois nicho ${d.nicho}${d.nicho_vizinho ? ` (vizinho ${d.nicho_vizinho})` : ""}, ficha ${JSON.stringify(d.ficha)} | US$ ${(r1.dolares + r2.dolares).toFixed(4)} (total ${gasto().toFixed(4)})`);
  }
}

async function pesquisa() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { buscarConcorrentes } = await import("@/lib/motor/concorrentes");
  const llm = provedorConfigurado("pesquisa");
  if (!llm) throw new Error("Sem IA configurada para pesquisa.");
  const alvo = process.argv.includes("--todas") ? escolhidas() : EMPRESAS.slice(0, 1);
  for (const e of alvo) {
    const marca = ler<{ depois?: Record<string, unknown> }>(`${PASTA}/${e.id}-marca.json`, {});
    const ent = ler<{ depois?: Record<string, unknown> }>(`${PASTA}/${e.id}-entender.json`, {});
    if (!marca.depois || !ent.depois || "erro" in ent.depois) {
      console.log(`${e.id}: sem entendimento, pulei`);
      continue;
    }
    conferirTeto(0.3);
    const brand = marca.depois as never as import("@/lib/types").BrandProfile;
    const contexto = { versao: 1 as const, empresa: brand.dominio, revisao: 0, entendimento: ent.depois as never, materiais: [] };
    const r = await medirCusto(() => buscarConcorrentes(brand, { llm, contexto }));
    somar(r.dolares);
    gravar(`${PASTA}/${e.id}-pesquisa.json`, { resposta: r.valor, custo: r.dolares });
    const p = r.valor.pesquisa;
    console.log(`${e.id}: ${r.valor.sugestoes.length} concorrentes [${r.valor.sugestoes.map((s) => s.nome).join(", ")}]; em_alta ${p?.em_alta.length ?? 0}; imprensa ${p?.imprensa?.length ?? 0}; nicho ${p?.nicho ?? "nenhum"} | US$ ${r.dolares.toFixed(4)} (total ${gasto().toFixed(4)})`);
  }
}

async function guarda() {
  const { nomesConcorrentes, semConcorrentes, guardaMarca } = await import("@/lib/qualidade/guarda-marca");
  for (const e of EMPRESAS) {
    const ent = ler<{ depois?: { ficha?: import("@/lib/brand/ficha").FichaMarca } }>(`${PASTA}/${e.id}-entender.json`, {});
    const pes = ler<{ resposta?: { pesquisa?: { concorrentes: { nome: string; url: string }[] } } }>(`${PASTA}/${e.id}-pesquisa.json`, {});
    const nomes = nomesConcorrentes({ marca: e.id === "apple" ? "Apple" : null, ficha: ent.depois?.ficha, pesquisa: pes.resposta?.pesquisa });
    console.log(`${e.id}: nomes que a guarda bloqueia: ${nomes.join(", ") || "nenhum"}`);
    if (e.founder.objecao_cliente) console.log(`  objeção "${e.founder.objecao_cliente}" vira "${semConcorrentes(e.founder.objecao_cliente, nomes)}"`);
    if (e.id === "apple") {
      // Ganchos do caso real (01/10), como saíram do motor antigo.
      for (const gancho of ["iPhone ou Samsung? A resposta que ninguém te dá", "Por que o iPhone dura mais que um Galaxy"]) {
        const r = guardaMarca({ gancho, slides: [], legendas: {}, hashtags: [] } as never, { concorrentes: nomes, permitido: ent.depois?.ficha?.cita_concorrente === true });
        console.log(`  "${gancho}": ${r.length ? `bloqueado (${r[0].aviso})` : "passa"}`);
      }
    }
  }
}

/** Preferências da Apple como a conta teria depois do onboarding: contexto confirmado com a ficha, pesquisa e a objeção. */
async function entradaApple() {
  const { preferenciasSchema } = await import("@/lib/motor/contrato");
  const e = EMPRESAS[0];
  const marca = ler<{ depois: import("@/lib/types").BrandProfile }>(`${PASTA}/apple-marca.json`, {} as never);
  const ent = ler<{ depois: unknown }>(`${PASTA}/apple-entender.json`, {} as never);
  const pes = ler<{ resposta: { pesquisa?: unknown } }>(`${PASTA}/apple-pesquisa.json`, {} as never);
  const brand = marca.depois;
  // A pesquisa foi guardada antes da regra do endereço com data (mixvale): separa de novo com a regra de hoje.
  const { ehImprensa } = await import("@/lib/motor/concorrentes");
  const p = pes.resposta?.pesquisa as { em_alta: { url?: string }[]; imprensa?: { url?: string }[] } | undefined;
  if (p) {
    p.imprensa = [...(p.imprensa ?? []), ...p.em_alta.filter((x) => ehImprensa(x.url))].slice(0, 6);
    p.em_alta = p.em_alta.filter((x) => !ehImprensa(x.url));
  }
  const pref = preferenciasSchema.parse({
    contexto_empresa: { versao: 1, empresa: brand.dominio, revisao: 0, entendimento: ent.depois, materiais: [] },
    ...(pes.resposta?.pesquisa ? { pesquisa_mercado: pes.resposta.pesquisa } : {}),
    conhecimento_founder: e.founder,
  });
  return { brand, pref };
}

async function contexto() {
  const { montarContexto } = await import("@/lib/motor/contexto");
  const { brand, pref } = await entradaApple();
  const c = montarContexto(brand, pref) as unknown as Record<string, unknown>;
  const conhecimento = c.conhecimento_founder as Record<string, unknown> | undefined;
  const parte = { nicho: c.nicho, ficha_marca: c.ficha_marca, objecao_cliente: conhecimento?.objecao_cliente, em_alta_no_nicho: c.em_alta_no_nicho, imprensa_do_setor: c.imprensa_do_setor };
  gravar(`${PASTA}/apple-contexto.json`, c);
  console.log(JSON.stringify(parte, null, 2));
}

/** O store sem Supabase (arquivo local): a pauta de prova não grava no banco. Mesmo jeito da banca da Rodada 9. */
async function storeLocal() {
  const guardadas = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const cwd = process.cwd();
  const tmp = path.join(os.tmpdir(), "vozel-r10-marca");
  mkdirSync(tmp, { recursive: true });
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmp);
  try {
    await import("@/lib/store");
  } finally {
    process.chdir(cwd);
    if (guardadas.url) process.env.NEXT_PUBLIC_SUPABASE_URL = guardadas.url;
    if (guardadas.key) process.env.SUPABASE_SERVICE_ROLE_KEY = guardadas.key;
  }
}

async function motor() {
  conferirTeto(0.6);
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { brand, pref } = await entradaApple();
  const r = await medirCusto(() =>
    analisar(brand, {
      quantidade: 4, preferencias: pref, forcarNovo: true, email: null,
      identificadores: ["prova:r10-marca:apple"],
      memoria: { buscar: async () => null as never, marcarUsados: async () => undefined },
    }),
  );
  somar(r.dolares);
  gravar(`${PASTA}/apple-motor.json`, { usd: r.dolares, analise: r.valor });
  for (const p of r.valor.posts) console.log(`- [${p.rede_principal}/${p.formato}] ${p.gancho}${p.precisa_revisao?.length ? ` (revisar: ${p.precisa_revisao.join("; ")})` : ""}`);
  console.log(`nicho ${r.valor.nicho} | US$ ${r.dolares.toFixed(4)} (total ${gasto().toFixed(4)})`);
}

async function main() {
  mkdirSync(PASTA, { recursive: true });
  const cmd = process.argv[2];
  if (cmd === "ler") await lerSites();
  else if (cmd === "entender") await entender();
  else if (cmd === "pesquisa") await pesquisa();
  else if (cmd === "guarda") await guarda();
  else if (cmd === "contexto") await contexto();
  else if (cmd === "motor") await motor();
  else throw new Error("Use: ler | entender | pesquisa | guarda | contexto | motor");
  console.log(`Gasto acumulado: US$ ${gasto().toFixed(4)} de ${TETO_USD}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
