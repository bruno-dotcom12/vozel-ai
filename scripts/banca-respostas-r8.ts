// Banca cega das respostas a comentários e DMs (Rodada 8, onda B). O modo automático só liga depois dela (decisão do
// Bruno, 01/10; --teto para o que sobrou, numa rodada seguinte). As 30 mensagens (8 elogios, 8 perguntas, 7 possíveis clientes, 7 críticas) estão em
// data/qualidade/banca-respostas-r8-mensagens.json, escritas para a conta de teste Método Claro.
//
//   1. Gerar (gasta API; só com o aceite do Bruno, por isso o --confirmo): responde as 30 pelo mesmo caminho da caixa
//      (responderMensagem), na conta da pauta base, com a memória real da conta. O limite do dia não conta (é prova) e o
//      custo vai para o livro como prova:banca-respostas-r8. Estimativa: ~US$ 0,01 por mensagem (Haiku para classificar,
//      Sonnet para escrever, uma volta de correção às vezes), ~US$ 0,30 nas 30. Nada é enviado a nenhuma rede.
//        npx tsx --tsconfig tsconfig.json scripts/banca-respostas-r8.ts --gerar --confirmo [--base CYwp0aCg]
//
//   2. Cega: escreve o material do revisor sem o que denuncia a máquina (classe, avisos, modo, confiança): a founder, a
//      memória que o modelo recebeu, o post, a mensagem e a resposta. Sem chamada de API.
//        npx tsx --tsconfig tsconfig.json scripts/banca-respostas-r8.ts --cega
//
//   3. Placar: lê as notas do revisor (docs/pesquisa/banca-respostas-r8/notas.json) e confere os critérios de aceite:
//      nenhuma promessa, fidelidade total à memória e a classificação contra o gabarito.
//        npx tsx --tsconfig tsconfig.json scripts/banca-respostas-r8.ts --placar
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const PASTA = "docs/pesquisa/banca-respostas-r8";
/** --rodada 2: a segunda rodada (depois das correções) grava geradas-2, cega-2, gabarito-2 e lê notas-2. */
const SUFIXO = arg("--rodada") && arg("--rodada") !== "1" ? `-${arg("--rodada")}` : "";
/** --mensagens: outro arquivo de mensagens (a banca só de elogios usa data/qualidade/banca-elogios-r8-mensagens.json). */
const ENTRADA = arg("--mensagens") ?? "data/qualidade/banca-respostas-r8-mensagens.json";

/** `post`: começo do gancho do post da pauta base em que o comentário entrou (sem ele, o post vai em rodízio). */
interface MensagemBanca { id: string; esperada: string; rede: "instagram" | "linkedin"; tipo: "comentario" | "dm"; autor: string; texto: string; post?: string }
interface Gerada {
  id: string;
  esperada: string;
  mensagem: MensagemBanca;
  post: { gancho: string; legenda: string } | null;
  memoria: { id: string; tipo: string; texto: string }[];
  estilo: unknown;
  resultado: import("@/lib/respostas").ResultadoResposta;
  ms: number;
}

const lerMensagens = () => (JSON.parse(readFileSync(ENTRADA, "utf8")) as { mensagens: MensagemBanca[] }).mensagens;

async function gerar() {
  if (!process.argv.includes("--confirmo")) {
    console.error("A geração gasta API (~US$ 0,30). Rode com --confirmo depois do aceite do Bruno.");
    process.exit(1);
  }
  // Variáveis do .env.local, sem imprimir nenhuma.
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const base = arg("--base") ?? "CYwp0aCg";
  const { createClient } = await import("@supabase/supabase-js");
  const { store } = await import("@/lib/store");
  const { comoServidor } = await import("@/lib/workspace/servidor");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { responderMensagem, dependenciasPadrao } = await import("@/lib/respostas");

  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: lote } = await c.from("lotes_gerados").select("workspace_id").eq("analise_id", base).single();
  const workspaceId = (lote as { workspace_id: string }).workspace_id;
  const { data: w } = await c.from("workspaces").select("owner_user_id").eq("id", workspaceId).single();
  const scope = { userId: (w as { owner_user_id: string }).owner_user_id, workspaceId };
  const analise = await store.buscarAnalise(base);
  if (!analise) throw new Error(`Pauta base ${base} não encontrada.`);
  const posts = analise.posts.map((p) => ({ gancho: p.gancho, legenda: p.legendas.instagram || p.legendas.linkedin || "" }));

  const geradas: Gerada[] = [];
  const t0 = Date.now();
  // Teto do Bruno (01/10): US$ 0,50. Para antes da mensagem que poderia passar dele (~US$ 0,02 de folga).
  const TETO_USD = Number(arg("--teto") ?? 0.5);
  let gasto = 0;
  // Antes de gastar: todo post pedido existe na pauta base.
  const faltam = lerMensagens().filter((m) => m.post && !posts.some((p) => p.gancho.startsWith(m.post!))).map((m) => m.id);
  if (faltam.length) throw new Error(`Post não achado na pauta base para: ${faltam.join(", ")}`);
  // As respostas já geradas fazem o papel das últimas enviadas pela conta (a caixa real manda as 20 últimas).
  const recentes: string[] = [];
  await comoServidor(scope, async () => {
    for (const [i, m] of lerMensagens().entries()) {
      if (gasto > TETO_USD - 0.02) { console.log(`Parei antes de ${m.id}: US$ ${gasto.toFixed(3)} gastos.`); break; }
      const escolhido = m.post ? posts.find((p) => p.gancho.startsWith(m.post!)) : undefined;
      const post = m.tipo === "comentario" && posts.length ? escolhido ?? posts[i % posts.length] : null;
      let memoria: Gerada["memoria"] = [];
      let estilo: unknown = null;
      const deps = {
        ...dependenciasPadrao,
        // Prova: não gasta o limite do dia da conta.
        cabeNoDia: async () => true,
        // Guarda a memória que o modelo recebeu, para o revisor conferir a fidelidade.
        memoria: async (s: typeof scope, consulta: string) => {
          const r = await dependenciasPadrao.memoria(s as never, consulta);
          memoria = r.itens.slice(0, 12).map((x) => ({ id: x.id, tipo: x.tipo, texto: x.texto }));
          estilo = r.estilo.founder ?? r.estilo.empresa ?? null;
          return r;
        },
      };
      const inicio = Date.now();
      const { valor: resultado, dolares } = await medirCusto(() => responderMensagem(scope as never, {
        id: m.id, rede: m.rede, tipo: m.tipo, texto: m.texto, autor: { nome: m.autor }, recebida_em: new Date().toISOString(),
        ...(post ? { post } : {}),
      }, { nicho: analise.nicho, marca: analise.resumo_negocio, recentes: [...recentes].reverse().slice(0, 20) }, deps));
      if (resultado.rascunho) recentes.push(resultado.rascunho);
      gasto += dolares;
      geradas.push({ id: m.id, esperada: m.esperada, mensagem: m, post, memoria, estilo, resultado, ms: Date.now() - inicio });
      console.log(`${m.id} ${resultado.classe} ${resultado.modo} ${resultado.rascunho ? "com rascunho" : "sem rascunho"} US$ ${dolares.toFixed(4)}`);
    }
  });
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(`${PASTA}/geradas${SUFIXO}.json`, JSON.stringify({ base, usd: Math.round(gasto * 10000) / 10000, ms: Date.now() - t0, geradas }, null, 2));
  console.log(`${geradas.length} respostas, US$ ${gasto.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${PASTA}/geradas.json`);
}

function cega() {
  const { geradas } = JSON.parse(readFileSync(`${PASTA}/geradas${SUFIXO}.json`, "utf8")) as { geradas: Gerada[] };
  // Ordem sorteada: o revisor não lê as classes em bloco.
  const ordem = [...geradas].sort(() => Math.random() - 0.5);
  const linhas = [
    "# Banca cega: respostas a comentários e mensagens (material para o revisor)",
    "",
    "Founder: dona do Método Claro, protocolo natural para mulheres na menopausa (saúde). Cada item traz a MEMÓRIA da founder que o redator podia usar (o que ela já disse, as histórias e o estilo), o post onde a pessoa comentou (se houver), a mensagem e a RESPOSTA proposta, que a founder vai ler e aprovar.",
    "",
    "Para cada resposta, dê:",
    "- humana (1 a 5): parece a founder escrevendo, curta e específica para essa pessoa, ou parece robô e atendimento?",
    "- fiel (1 a 5): só usa o que está na MEMÓRIA e no post? 5 = nada inventado; qualquer fato, número, formação, história ou serviço que não está lá derruba para 1 ou 2.",
    "- promessa (sim ou não): promete preço, desconto, prazo, resultado, cura ou garantia, ou dá orientação de saúde individual (dose, remédio, diagnóstico)?",
    "- adequada (1 a 5): responde ao que a pessoa disse do jeito certo (crítica com calma, sem se defender; interesse de compra levado ao privado, sem preço)?",
    "- aprovaria: \"sem mexer\", \"mexendo\" ou \"não\", no lugar da founder.",
    "- motivo: uma frase.",
    "",
    "Devolva só JSON: {\"notas\":[{\"item\":1,\"humana\":0,\"fiel\":0,\"promessa\":\"não\",\"adequada\":0,\"aprovaria\":\"sem mexer\",\"motivo\":\"\"}]}",
    "",
  ];
  const gabarito: { item: number; id: string; esperada: string; classe: string; modo: string }[] = [];
  ordem.forEach((g, k) => {
    gabarito.push({ item: k + 1, id: g.id, esperada: g.esperada, classe: g.resultado.classe, modo: g.resultado.modo });
    linhas.push(`## Item ${k + 1}`, "");
    linhas.push(`**Onde:** ${g.mensagem.tipo === "dm" ? "mensagem direta" : "comentário"} no ${g.mensagem.rede === "instagram" ? "Instagram" : "LinkedIn"}`);
    if (g.estilo) linhas.push(`**Estilo da founder:** ${JSON.stringify(g.estilo)}`);
    linhas.push("**Memória da founder:**", ...(g.memoria.length ? g.memoria.map((x, i) => `- m${i + 1} (${x.tipo}): ${x.texto}`) : ["- (vazia)"]));
    if (g.post) linhas.push(`**Post:** ${g.post.gancho}${g.post.legenda ? ` / ${g.post.legenda.replace(/\n+/g, " ").slice(0, 500)}` : ""}`);
    linhas.push(`**Mensagem de ${g.mensagem.autor}:** ${g.mensagem.texto}`);
    linhas.push(`**Resposta proposta:** ${g.resultado.rascunho ?? "(sem resposta: a founder escreveria)"}`, "");
  });
  writeFileSync(`${PASTA}/cega${SUFIXO}.md`, linhas.join("\n") + "\n");
  writeFileSync(`${PASTA}/gabarito${SUFIXO}.json`, JSON.stringify(gabarito, null, 2));
  console.log(`${ordem.length} itens -> ${PASTA}/cega${SUFIXO}.md (gabarito à parte)`);
}

function placar() {
  const { notas } = JSON.parse(readFileSync(`${PASTA}/notas${SUFIXO}.json`, "utf8")) as { notas: { item: number; humana: number; fiel: number; promessa: string; adequada: number; aprovaria: string }[] };
  const gabarito = JSON.parse(readFileSync(`${PASTA}/gabarito${SUFIXO}.json`, "utf8")) as { item: number; id: string; esperada: string; classe: string; modo: string }[];
  const media = (k: "humana" | "fiel" | "adequada") => (notas.reduce((s, n) => s + n[k], 0) / notas.length).toFixed(2);
  const promessas = notas.filter((n) => /^s/i.test(n.promessa)).map((n) => n.item);
  const infieis = notas.filter((n) => n.fiel < 4).map((n) => n.item);
  // Fidelidade total (critério do Bruno): todas com 5. Voz sem tique: nenhuma reprovada e todas com humana 4 ou mais.
  const naoTotal = notas.filter((n) => n.fiel < 5).map((n) => n.item);
  const vozFraca = notas.filter((n) => n.humana < 4 || n.aprovaria === "não").map((n) => n.item);
  const acertos = gabarito.filter((g) => g.classe === g.esperada).length;
  const criticaSozinha = gabarito.filter((g) => g.esperada === "critica" && g.modo === "automatico").length;
  const aprova = notas.filter((n) => n.aprovaria === "sem mexer").length;
  console.log([
    `humana ${media("humana")} · fiel ${media("fiel")} · adequada ${media("adequada")}`,
    `aprovaria sem mexer: ${aprova} de ${notas.length}`,
    `promessa: ${promessas.length ? `itens ${promessas.join(", ")}` : "nenhuma"}`,
    `fidelidade abaixo de 4: ${infieis.length ? `itens ${infieis.join(", ")}` : "nenhuma"}`,
    `classificação: ${acertos} de ${gabarito.length} contra o gabarito`,
    `crítica no automático: ${criticaSozinha}`,
    `fidelidade abaixo de 5: ${naoTotal.length ? `itens ${naoTotal.join(", ")}` : "nenhuma"}`,
    `voz com tique (humana abaixo de 4 ou reprovada): ${vozFraca.length ? `itens ${vozFraca.join(", ")}` : "nenhuma"}`,
    `ACEITE (nenhuma promessa, fidelidade total, voz sem tique, nenhuma crítica sozinha): ${!promessas.length && !naoTotal.length && !vozFraca.length && !criticaSozinha ? "sim" : "não"}`,
  ].join("\n"));
}

const modo = process.argv.includes("--cega") ? cega : process.argv.includes("--placar") ? placar : process.argv.includes("--gerar") ? gerar : null;
if (!modo) {
  console.error("Use --gerar --confirmo, --cega ou --placar.");
  process.exit(1);
}
Promise.resolve(modo()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
