// Banca cega do gancho na tela escrito pelo motor (Rodada 7, decisão 1(a) do Bruno depois da banca 2). Antigo: o
// prompt do commit 2ca11e8 (sem gancho_tela; a tela mostra o gancho falado, cortado pela edição). Novo: o prompt de
// agora, com gancho_tela de até 42 caracteres. Mesma chamada de roteiros do motor (pedidoDoResto "roteiros"), mesmo
// contexto nos dois braços: a marca da pauta, o contexto salvo da conta, a memória, as referências e os padrões de
// vídeo do nicho, e os posts da própria pauta (os roteiros não repetem os assuntos deles). Pautas sorteadas da conta
// com pautas. O texto na tela de cada braço sai de ganchoDaEdicao (src/lib/video/gancho.ts), como o vídeo mostraria
// se o founder falasse o roteiro. Saída: docs/pesquisa/banca-gancho-tela.json e banca-gancho-tela-cega.md.
//
//   npx tsx --tsconfig tsconfig.json scripts/banca-gancho-tela.ts [--pautas 6] [--teto 3]
import { readFileSync, writeFileSync } from "node:fs";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };

async function main() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const { createClient } = await import("@supabase/supabase-js");
  const { store } = await import("@/lib/store");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { SISTEMA_MOTOR, montarPromptMotor } = await import("@/lib/llm/prompt-motor");
  const velho = await import("./banca-prompt-motor-velho");
  const { montarContexto, consultaDaMemoria } = await import("@/lib/motor/contexto");
  const { pautaDoLote, pedidoDoResto } = await import("@/lib/motor/paralelo");
  const { roteiroMotorSchema, ganchoTelaDoRoteiro } = await import("@/lib/motor/saida");
  const { extrairJson } = await import("@/lib/engine/schema");
  const { contextoViralDoNicho } = await import("@/lib/virais");
  const { padroesDeVideoDoNicho } = await import("@/lib/radar/catalogo-vivo");
  const { carregarContexto } = await import("@/lib/workspace/contexto");
  const { comoServidor } = await import("@/lib/workspace/servidor");
  const { ligacoesDaConta } = await import("@/lib/engine/conta");
  const { ganchoDaEdicao } = await import("@/lib/video/gancho");

  const teto = Number(arg("--teto") ?? 3);
  const quantas = Number(arg("--pautas") ?? 6);
  let gasto = 0;
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: lotes } = await c.from("lotes_gerados").select("workspace_id, analise_id").order("criado_em", { ascending: false }).limit(200);
  const workspace = lotes![0].workspace_id as string;
  const { data: w } = await c.from("workspaces").select("owner_user_id").eq("id", workspace).single();
  const scope = { userId: (w as { owner_user_id: string }).owner_user_id, workspaceId: workspace };
  const ids = [...new Set(lotes!.filter((l) => l.workspace_id === workspace).map((l) => l.analise_id as string))].sort(() => Math.random() - 0.5);

  const pref = (await comoServidor(scope, () => carregarContexto(scope))).dados;
  const llm = provedorConfigurado("posts");
  if (!llm?.gerarComPrefixo || !pref) throw new Error("Sem LLM de posts ou sem contexto salvo.");
  const memoriaDaConta = ligacoesDaConta(scope).memoria;

  const resultado: unknown[] = [];
  const cega: string[] = [
    "# Banca cega: roteiros de vídeo com o texto na tela (material para o revisor)",
    "",
    "Para cada pauta há dois conjuntos de roteiros, A e B, em ordem sorteada, feitos para o mesmo founder e o mesmo contexto. \"Na tela (3 s)\" é o texto escrito por cima do vídeo nos 3 primeiros segundos, enquanto o founder fala o gancho.",
    "",
  ];
  let feitas = 0;
  for (const id of ids) {
    if (feitas >= quantas) break;
    const a = await store.buscarAnalise(id).catch(() => null);
    if (!a?.posts?.length) continue;
    const nicho = a.nicho;
    const [referencias, padroesVideo, memoria] = await Promise.all([
      contextoViralDoNicho(nicho, 6).catch(() => []),
      padroesDeVideoDoNicho(nicho).catch(() => []),
      comoServidor(scope, () => memoriaDaConta.buscar(consultaDaMemoria(a.brand, pref))).catch(() => null),
    ]);
    const ctx = montarContexto(a.brand, pref, { nicho, quantidade: a.posts.length, redes: ["instagram"], referencias, padroesVideo, memoria });
    const prefixo = montarPromptMotor(ctx);
    const pauta = pautaDoLote(ctx, a.posts.length).map((p, i) => (a.posts[i] ? { ...p, memoria: [{ id: a.posts[i].id, texto: a.posts[i].gancho }] } : p));
    const pedido = pedidoDoResto(pauta, "roteiros");

    const bracos: Record<string, { roteiros: Record<string, unknown>[]; usd: number; ms: number }> = {};
    for (const [nome, sistema] of [["antigo", velho.SISTEMA_MOTOR], ["novo", SISTEMA_MOTOR]] as const) {
      const t0 = Date.now();
      const { valor, dolares } = await medirCusto(() => llm.gerarComPrefixo!(sistema, prefixo, pedido, { rotulo: `banca-${nome}` }));
      gasto += dolares;
      if (gasto > teto) throw new Error(`Passou do teto: US$ ${gasto.toFixed(3)}`);
      const bruto = extrairJson(valor) as { roteiros?: unknown[] } | null;
      const roteiros = (bruto?.roteiros ?? []).flatMap((r) => { const x = roteiroMotorSchema.safeParse(r); return x.success ? [x.data] : []; });
      bracos[nome] = { roteiros: roteiros.map((r) => {
        // O que a tela do vídeo mostraria se o founder falasse o roteiro inteiro.
        const falas = [r.gancho, ...r.cenas.map((x) => x.fala), r.chamada_final].join(" ").split(/\s+/).filter(Boolean);
        const palavras = falas.map((texto, k) => ({ texto, ini_ms: k * 400, fim_ms: k * 400 + 350 }));
        const ganchoTela = nome === "novo" ? ganchoTelaDoRoteiro(r.gancho_tela, r.gancho) : "";
        const tela = ganchoDaEdicao(palavras, { gancho: r.gancho, ...(ganchoTela ? { gancho_tela: ganchoTela } : {}), cenas: r.cenas.map((x) => ({ fala: x.fala })) });
        return { titulo: r.titulo, na_tela: tela.texto, fonte_tela: tela.fonte, gancho_tela_do_motor: r.gancho_tela, gancho: r.gancho, cenas: r.cenas, chamada_final: r.chamada_final };
      }), usd: dolares, ms: Date.now() - t0 };
      console.log(`${id} ${nome}: ${bracos[nome].roteiros.length} roteiros, US$ ${dolares.toFixed(3)}, ${(bracos[nome].ms / 1000).toFixed(0)} s`);
    }
    feitas++;
    const novoEhA = Math.random() < 0.5;
    const ordem = novoEhA ? ["novo", "antigo"] : ["antigo", "novo"];
    cega.push(`## Pauta ${feitas}`, "");
    ordem.forEach((b, k) => {
      cega.push(`### Conjunto ${k === 0 ? "A" : "B"}`, "");
      bracos[b].roteiros.forEach((r, j) => {
        const x = r as { titulo: string; na_tela: string; gancho: string; cenas: { fala: string; tela?: string }[]; chamada_final: string };
        cega.push(`**Roteiro ${j + 1}: ${x.titulo}**`, `- Na tela (3 s): "${x.na_tela}"`, `- Gancho falado: ${x.gancho}`);
        x.cenas.forEach((cn, n) => cega.push(`- Cena ${n + 1}: ${cn.fala}${cn.tela ? ` (tela: ${cn.tela})` : ""}`));
        cega.push(`- Chamada final: ${x.chamada_final}`, "");
      });
    });
    resultado.push({ pauta: id, novo_eh: novoEhA ? "A" : "B", ...bracos });
  }
  writeFileSync("docs/pesquisa/banca-gancho-tela.json", JSON.stringify({ data: "2026-10-01", gasto_usd: Math.round(gasto * 1000) / 1000, resultado }, null, 2));
  writeFileSync("docs/pesquisa/banca-gancho-tela-cega.md", cega.join("\n") + "\n");
  console.log(`gasto US$ ${gasto.toFixed(3)} em ${feitas} pautas`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
