// Banca cega do motor da Rodada 8 (cena repetida, chamada final vazia, título que promete o que a guarda tirou, texto
// na tela separado de como gravar). Dois modos:
//
//   1. Gerar: UMA pauta na conta de teste (metodo-claro.com) pelo mesmo caminho do servidor da pauta de domingo
//      (scripts/pauta-video-banca.ts), como pauta antecipada: roda igual, mas não registra o lote nem marca a memória,
//      então uma geração não muda o contexto da seguinte e os dois braços partem da mesma conta. O custo vai para o
//      livro como prova (prova:banca-motor-rodada-8). Salva a pauta inteira em docs/pesquisa/banca-motor-r8/.
//        npx tsx --tsconfig tsconfig.json scripts/banca-motor-rodada-8.ts --braco antes|depois [--base CYwp0aCg]
//
//   2. Cega: junta as pautas salvas em pares (antes i, depois i), sorteia A e B e escreve o material do revisor sem
//      os campos que denunciam a versão (ids, datas, revisão, por que este, prova). As cenas saem como o founder vê
//      (cenasParaMostrar), com o texto na tela e o como gravar separados pela mesma regra nos dois braços.
//        npx tsx --tsconfig tsconfig.json scripts/banca-motor-rodada-8.ts --cega
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
// --pasta: outra pasta para as pautas (a medição de custo e tempo não entra nos pares da banca cega).
const PASTA = arg("--pasta") ?? "docs/pesquisa/banca-motor-r8";

async function gerar() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const braco = arg("--braco");
  // "otimizado" (Rodada 8, pedido do Bruno): rode com ANTHROPIC_EFFORT_POSTS=low no ambiente (o .env.local não sobrescreve).
  if (braco !== "antes" && braco !== "depois" && braco !== "otimizado") throw new Error("Use --braco antes, depois ou otimizado.");
  const base = arg("--base") ?? "CYwp0aCg";
  const { createClient } = await import("@supabase/supabase-js");
  const { store } = await import("@/lib/store");
  const { comoServidor } = await import("@/lib/workspace/servidor");
  const { carregarContexto } = await import("@/lib/workspace/contexto");
  const { preferenciasSchema } = await import("@/lib/motor/contrato");
  const { aplicarContextoMarca } = await import("@/lib/contexto/revisao");
  const { analisar } = await import("@/lib/engine");
  const { ligacoesDaConta } = await import("@/lib/engine/conta");
  const { medirCusto } = await import("@/lib/llm/medidor");

  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: lote } = await c.from("lotes_gerados").select("workspace_id").eq("analise_id", base).single();
  const workspaceId = (lote as { workspace_id: string }).workspace_id;
  const { data: w } = await c.from("workspaces").select("owner_user_id").eq("id", workspaceId).single();
  const scope = { userId: (w as { owner_user_id: string }).owner_user_id, workspaceId };
  const ultima = await store.buscarAnalise(base);
  if (!ultima) throw new Error(`Pauta base ${base} não encontrada.`);

  const t0 = Date.now();
  const r = await comoServidor(scope, async () => {
    const pref = preferenciasSchema.parse((await carregarContexto(scope)).dados);
    const brand = aplicarContextoMarca(ultima.brand, pref.contexto_empresa);
    return medirCusto(() => analisar(brand, {
      quantidade: ultima.posts.length || 6, preferencias: pref, forcarNovo: true, antecipada: true, identificadores: ["prova:banca-motor-rodada-8"], email: null, ...ligacoesDaConta(scope),
    }));
  });
  const a = r.valor;
  mkdirSync(PASTA, { recursive: true });
  const arquivo = `${PASTA}/${braco}-${a.id}.json`;
  writeFileSync(arquivo, JSON.stringify({ braco, usd: Math.round(r.dolares * 10000) / 10000, ms: Date.now() - t0, analise: a }, null, 2));
  console.log(`${braco} ${a.id}: ${a.posts.length} posts, ${a.roteiros?.length ?? 0} roteiros, US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${arquivo}`);
}

interface Salva { braco: "antes" | "depois" | "otimizado"; usd: number; analise: import("@/lib/types").Analise }

async function cega() {
  const { cenasParaMostrar } = await import("@/components/estudio/roteiro-exibicao");
  const { separarTelaDeComoGravar } = await import("@/lib/motor/saida");
  // --pares A:pastaA,B:pastaB (ex.: depois:docs/.../medicao,otimizado:docs/.../otimizado): outra comparação, com a
  // mesma regra; sem ele, antes x depois da PASTA.
  const pares = (arg("--pares") ?? `antes:${PASTA},depois:${PASTA}`).split(",").map((x) => x.split(":") as [string, string]);
  const ler = ([braco, pasta]: [string, string]) => readdirSync(pasta).filter((f) => f.startsWith(`${braco}-`) && f.endsWith(".json")).sort()
    .map((f) => JSON.parse(readFileSync(`${pasta}/${f}`, "utf8")) as Salva);
  const todas = [...ler(pares[0]), ...ler(pares[1])];
  const antes = ler(pares[0]).slice(0, Number(arg("--n") ?? 99));
  const depois = ler(pares[1]);
  const n = Math.min(antes.length, depois.length);
  const linhas = [
    "# Banca cega: pautas de posts e roteiros de vídeo (material para o revisor)",
    "",
    "Founder: dona do Método Claro, protocolo natural para mulheres na menopausa (healthtech). Para cada rodada há duas pautas, A e B, em ordem sorteada, feitas para a mesma founder e o mesmo contexto. Cada pauta tem posts (carrossel ou arte única) e roteiros de vídeo curtos para a founder gravar com o celular. \"Escrito no vídeo\" é o texto que aparece por cima do vídeo; \"Como gravar\" é uma instrução só para a founder.",
    "",
  ];
  const gabarito: { rodada: number; A: string; B: string }[] = [];
  for (let i = 0; i < n; i++) {
    const depoisEhA = Math.random() < 0.5;
    const par = depoisEhA ? [depois[i], antes[i]] : [antes[i], depois[i]];
    gabarito.push({ rodada: i + 1, A: `${par[0].braco} ${par[0].analise.id}`, B: `${par[1].braco} ${par[1].analise.id}` });
    linhas.push(`## Rodada ${i + 1}`, "");
    par.forEach((s, k) => {
      linhas.push(`### Pauta ${k === 0 ? "A" : "B"}`, "");
      s.analise.posts.forEach((p, j) => {
        linhas.push(`**Post ${j + 1}** (${p.rede_principal}, ${p.formato})`, `- Gancho: ${p.gancho}`);
        p.slides.forEach((sl, m) => linhas.push(`- Lâmina ${m + 1}: ${[sl.titulo, sl.texto].filter((x) => x?.trim()).join(" / ")}`));
        linhas.push(`- Legenda: ${(p.legendas[p.rede_principal] ?? p.legendas.instagram ?? "").replace(/\n+/g, " ⏎ ")}`, "");
      });
      (s.analise.roteiros ?? []).forEach((r, j) => {
        linhas.push(`**Vídeo ${j + 1}: ${r.titulo}** (~${r.duracao_seg} s)`, `- Primeiros 3 segundos (falado): ${r.gancho}`);
        if (r.gancho_tela) linhas.push(`- Escrito no vídeo nos 3 primeiros segundos: ${r.gancho_tela}`);
        const { cenas } = cenasParaMostrar(r);
        cenas.forEach((cn, m) => {
          const sep = separarTelaDeComoGravar(cn.tela ?? "", (cn as { como_gravar?: string }).como_gravar ?? "");
          linhas.push(`- Cena ${m + 1}: ${cn.fala}${sep.tela ? ` (Escrito no vídeo: ${sep.tela})` : ""}${sep.como_gravar ? ` (Como gravar: ${sep.como_gravar})` : ""}`);
        });
        linhas.push(`- Chamada final: ${r.chamada_final?.trim() || "(vazia)"}`);
        if (r.dica_gravacao) linhas.push(`- Dica de gravação: ${r.dica_gravacao}`);
        linhas.push("");
      });
    });
  }
  writeFileSync(arg("--saida") ?? "docs/pesquisa/banca-motor-rodada-8-cega.md", linhas.join("\n") + "\n");
  writeFileSync(arg("--gabarito") ?? `${PASTA}/gabarito.json`, JSON.stringify(gabarito, null, 2));
  console.log(`${n} rodadas; custo da geração: US$ ${todas.reduce((s, x) => s + x.usd, 0).toFixed(3)}`);
}

(process.argv.includes("--cega") ? cega() : gerar()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
