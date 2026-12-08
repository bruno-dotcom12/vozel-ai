// Compara a pesquisa de concorrentes do motor (mesmo prompt e mesmo leitor de /api/concorrentes) em três braços:
// Sonnet 5 com a busca básica, Sonnet 5.5 com a busca nova e Sonnet 5.5 com a busca básica, em 3 sites reais.
// Mede também os ajustes (post e arte, 5 pedidos de cada) no Sonnet 5 e no Sonnet 5.5.
// Uso: npx tsx --tsconfig tsconfig.json scripts/comparar-pesquisa-sonnet.ts [pesquisa|ajustes|tudo]
// Lê .env.local sem imprimir nada dele. Saída bruta em docs/pesquisa/pesquisa-sonnet-5-5.json (gravada a cada rodada,
// e rodada já feita não roda de novo). Teto: US$ 3 na pesquisa e US$ 5 no estudo todo.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

for (const linha of readFileSync(".env.local", "utf8").split("\n")) {
  const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
// O estudo precisa do Claude de verdade, sem modo demo e sem o limite de uso da rota.
delete process.env.DEMO_MODE;
process.env.LLM_PROVIDER = "claude";
// Estudo local: nada vai para o livro de custos do banco (src/lib/llm/livro.ts).

const SAIDA = "docs/pesquisa/pesquisa-sonnet-5-5.json";
const TETO_PESQUISA = 3;
const TETO_TOTAL = 5;
/** Prazo largo para medir o tempo real; acima de PRAZO_PESQUISA_MS (75 s) a rota de produção teria desistido. */
const PRAZO_MEDICAO_MS = 150_000;

const SITES = [
  { id: "vittude", url: "https://www.vittude.com", nicho: "saúde (psicologia online)" },
  { id: "cafeorfeu", url: "https://www.cafeorfeu.com.br", nicho: "e-commerce (café especial)" },
  { id: "agendor", url: "https://www.agendor.com.br", nicho: "serviço B2B (CRM de vendas)" },
];

const BRACOS = [
  { id: "s5-basica", nome: "Sonnet 5 + busca básica", modelo: "claude-sonnet-5", busca: "20250305" },
  { id: "s55-nova", nome: "Sonnet 5.5 + busca nova", modelo: "claude-sonnet-5-5", busca: "20260209" },
  { id: "s55-basica", nome: "Sonnet 5.5 + busca básica", modelo: "claude-sonnet-5-5", busca: "20250305" },
];

const AJUSTES_POST = [
  "Deixa o gancho mais curto e direto, com no máximo 10 palavras.",
  "Muda o tom para algo mais pessoal, como se eu estivesse contando para um amigo que também tem empresa.",
  "Tira o slide 4 e junta o que ele diz no slide 3.",
  "Troca a chamada final para convidar a pessoa a contar nos comentários qual processo mais trava na empresa dela.",
  "A legenda do LinkedIn está longa demais, corta pela metade sem perder a ideia principal.",
];
const AJUSTES_ARTE = [
  "Muda o fundo da capa para a cor principal da marca.",
  "O título da capa está pequeno, aumenta ele.",
  "Troca o título da capa por: O processo que ninguém desenhou custa caro",
  "Deixa o título da capa alinhado à esquerda.",
  "Coloca uma lâmina no final com a frase Salve para mostrar para o seu time.",
];

type Dados = {
  criadoEm: string;
  sites: Record<string, { url: string; nicho: string; brand?: unknown; prompt?: string; erro?: string }>;
  pesquisa: Record<string, unknown>[];
  ajustes: Record<string, unknown>[];
};

const dados: Dados = existsSync(SAIDA)
  ? JSON.parse(readFileSync(SAIDA, "utf8"))
  : { criadoEm: new Date().toISOString(), sites: {}, pesquisa: [], ajustes: [] };
const gravar = () => writeFileSync(SAIDA, JSON.stringify(dados, null, 2));
const gasto = (lista: Record<string, unknown>[]) => lista.reduce((s, r) => s + (Number(r.custo_usd) || 0), 0);

/** Linhas "[ia] ..." do log de uma chamada (tokens, buscas, tempo): o console.info é trocado só durante a rodada. */
async function comLinhas<T>(fn: () => Promise<T>): Promise<{ valor?: T; erro?: string; linhas: string[]; ms: number }> {
  const linhas: string[] = [];
  const info = console.info;
  const erro = console.error;
  console.info = (...a: unknown[]) => {
    const t = a.map(String).join(" ");
    if (t.startsWith("[ia]")) linhas.push(t);
  };
  console.error = (...a: unknown[]) => {
    const t = a.map(String).join(" ");
    linhas.push(t.slice(0, 400));
  };
  const t0 = Date.now();
  try {
    return { valor: await fn(), linhas, ms: Date.now() - t0 };
  } catch (e) {
    const x = e as { status?: number; message?: string; error?: unknown };
    return { erro: `${x.status ?? ""} ${x.message ?? String(e)}`.trim().slice(0, 600), linhas, ms: Date.now() - t0 };
  } finally {
    console.info = info;
    console.error = erro;
  }
}

/** Soma tokens e buscas das linhas de uso. */
function somarUso(linhas: string[]) {
  let entrada = 0, saida = 0, buscas = 0, cacheLeitura = 0, chamadas = 0;
  for (const l of linhas) {
    const m = l.match(/^\[ia\] \S+ \S+ entrada=(\d+) saida=(\d+)(.*)$/);
    if (!m) continue;
    chamadas++;
    entrada += +m[1];
    saida += +m[2];
    buscas += Number(m[3].match(/buscas=(\d+)/)?.[1] ?? 0);
    cacheLeitura += Number(m[3].match(/cache_leitura=(\d+)/)?.[1] ?? 0);
  }
  return { entrada, saida, buscas, cache_leitura: cacheLeitura, chamadas };
}

/**
 * O endereço existe? "ok" (respondeu, inclusive recusa de robô 401/403/429/503), "inventado" (404, 410 ou domínio
 * que não resolve) ou "sem_resposta" (tempo esgotado ou outro erro de rede, não conta como inventado).
 */
async function checarUrl(url: string): Promise<{ estado: "ok" | "inventado" | "sem_resposta"; detalhe: string }> {
  let alvo = url;
  if (!/^https?:\/\//i.test(alvo)) alvo = `https://${alvo}`;
  const tentar = async (metodo: "HEAD" | "GET") =>
    fetch(alvo, { method: metodo, redirect: "follow", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/128 Safari/537.36", accept: "text/html,*/*" } });
  try {
    let r = await tentar("HEAD");
    if (r.status === 405 || r.status === 404 || r.status >= 500) r = await tentar("GET");
    if (r.status === 404 || r.status === 410) return { estado: "inventado", detalhe: `HTTP ${r.status}` };
    return { estado: "ok", detalhe: `HTTP ${r.status}` };
  } catch (e) {
    const causa = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).name;
    if (causa === "ENOTFOUND" || causa === "EAI_AGAIN") return { estado: "inventado", detalhe: `domínio não resolve (${causa})` };
    return { estado: "sem_resposta", detalhe: String(causa) };
  }
}

async function prepararSites() {
  const { readBrand } = await import("@/lib/brand");
  const { montarPromptConcorrentes } = await import("@/lib/motor/concorrentes");
  for (const s of SITES) {
    if (dados.sites[s.id]?.brand) continue;
    try {
      const brand = await readBrand({ url: s.url });
      dados.sites[s.id] = { url: s.url, nicho: s.nicho, brand, prompt: montarPromptConcorrentes(brand) };
      console.log(`site ${s.id}: lido (${brand.nome || brand.title})`);
    } catch (e) {
      dados.sites[s.id] = { url: s.url, nicho: s.nicho, erro: (e as Error).message };
      console.log(`site ${s.id}: falhou ao ler (${(e as Error).message})`);
    }
    gravar();
  }
}

async function rodarPesquisa() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { SISTEMA_PESQUISA, MAX_BUSCAS, PRAZO_PESQUISA_MS, lerPesquisaIA, lerSugestoesIA, siteResponde } = await import("@/lib/motor/concorrentes");
  const { extrairJson } = await import("@/lib/engine/schema");

  for (const s of SITES) {
    const site = dados.sites[s.id];
    if (!site?.prompt) continue;
    for (const b of BRACOS) {
      if (dados.pesquisa.some((r) => r.site === s.id && r.braco === b.id)) continue;
      if (gasto(dados.pesquisa) >= TETO_PESQUISA) {
        console.log(`teto da pesquisa (US$ ${TETO_PESQUISA}) atingido: parando`);
        return;
      }
      process.env.ANTHROPIC_MODEL_PESQUISA = b.modelo;
      process.env.ANTHROPIC_BUSCA_WEB = b.busca;
      const llm = provedorConfigurado("pesquisa");
      if (!llm?.pesquisar) throw new Error("Sem Claude configurado para a pesquisa.");
      console.log(`pesquisa ${s.id} / ${b.id} ...`);
      let custo = 0;
      const r = await comLinhas(async () => {
        const m = await medirCusto(() => llm.pesquisar!(SISTEMA_PESQUISA, site.prompt!, { maxBuscas: MAX_BUSCAS, prazoMs: PRAZO_MEDICAO_MS }));
        custo = m.dolares;
        return m.valor;
      });
      const txt = r.valor ?? "";
      let json: Record<string, unknown> | null = null;
      try {
        const v = extrairJson(txt);
        if (v && typeof v === "object" && !Array.isArray(v)) json = v as Record<string, unknown>;
      } catch {
        json = null;
      }
      const brutos = (Array.isArray(json?.concorrentes) ? json!.concorrentes : []) as Record<string, unknown>[];
      const lidos = txt ? lerSugestoesIA(txt) : [];
      const pesquisa = txt ? lerPesquisaIA(txt) : null;
      const concorrentes = await Promise.all(
        brutos.map(async (c) => {
          const url = String(c.url ?? "");
          const [checagem, motorAceita] = await Promise.all([checarUrl(url), siteResponde(/^https?:\/\//.test(url) ? url : `https://${url}`).catch(() => false)]);
          return {
            nome: c.nome,
            url,
            motivo: c.motivo,
            o_que_publica: c.o_que_publica,
            mesmo_publico: c.mesmo_publico,
            mesma_oferta: c.mesma_oferta,
            confianca: c.confianca,
            passou_no_leitor: lidos.some((l) => l.url === url || l.nome === c.nome),
            url_estado: checagem.estado,
            url_detalhe: checagem.detalhe,
            motor_confirmaria: motorAceita,
          };
        }),
      );
      const fontes = [...(pesquisa?.em_alta ?? []), ...(pesquisa?.virais_ao_vivo ?? [])].filter((x) => x.url);
      const fontesChecadas = await Promise.all(fontes.map(async (f) => ({ url: f.url!, ...(await checarUrl(f.url!)) })));
      const uso = somarUso(r.linhas);
      dados.pesquisa.push({
        site: s.id,
        braco: b.id,
        modelo: b.modelo,
        busca: b.busca,
        ms: r.ms,
        estouraria_prazo_producao: r.ms > PRAZO_PESQUISA_MS,
        custo_usd: custo,
        ...uso,
        erro: r.erro ?? null,
        completa: !!json && Array.isArray(json.concorrentes),
        caracteres: txt.length,
        concorrentes,
        pesquisa,
        fontes_checadas: fontesChecadas,
        linhas_ia: r.linhas,
        texto_bruto: txt,
      });
      gravar();
      console.log(`  ${r.erro ? `ERRO ${r.erro}` : "ok"} | ${r.ms} ms | US$ ${custo.toFixed(4)} | entrada ${uso.entrada} | buscas ${uso.buscas} | concorrentes ${brutos.length} | total pesquisa US$ ${gasto(dados.pesquisa).toFixed(3)}`);
    }
  }
}

async function rodarAjustes() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { ajustarPost } = await import("@/lib/aprendizado/ajuste");
  const { ajustarCena } = await import("@/lib/editor/ajuste");
  const { cenaDoModelo } = await import("@/lib/editor/do-modelo");
  const { demoPorId } = await import("@/lib/engine/demo");
  const analise = demoPorId("pipefy");
  if (!analise) throw new Error("Demo pipefy não encontrada.");
  const post = analise.posts[0];
  const brand = analise.brand;
  const cena = cenaDoModelo(post, brand, post.template ?? "capa-gancho", undefined, null);
  const paleta = brand.paleta;
  const marca = { cores: paleta ? [paleta.primaria, paleta.secundaria, paleta.destaque, paleta.fundo, paleta.texto] : [], fontes: cena.fontes };
  const textosDaCena = (c: typeof cena) => c.laminas.map((l) => ({ fundo: l.fundo, textos: l.camadas.flatMap((x) => (x.tipo === "texto" ? [{ id: x.id, texto: x.texto, tamanho: x.tamanho, alinhamento: x.alinhamento }] : [])) }));

  const modelos = [
    { id: "s5", modelo: "claude-sonnet-5" },
    { id: "s55", modelo: "claude-sonnet-5-5" },
  ];
  const tarefas = [
    ...AJUSTES_POST.map((instrucao, i) => ({ tipo: "post" as const, i, instrucao })),
    ...AJUSTES_ARTE.map((instrucao, i) => ({ tipo: "arte" as const, i, instrucao })),
  ];
  // Alternando os modelos em cada pedido, para a hora do dia pesar igual nos dois.
  for (const t of tarefas) {
    for (const m of modelos) {
      if (dados.ajustes.some((r) => r.tipo === t.tipo && r.i === t.i && r.modelo === m.modelo)) continue;
      if (gasto(dados.pesquisa) + gasto(dados.ajustes) >= TETO_TOTAL) {
        console.log(`teto do estudo (US$ ${TETO_TOTAL}) atingido: parando`);
        return;
      }
      process.env.ANTHROPIC_MODEL_POSTS = m.modelo;
      const llm = provedorConfigurado("posts");
      const rapido = provedorConfigurado("rapido");
      if (!llm) throw new Error("Sem Claude configurado para os posts.");
      console.log(`ajuste ${t.tipo} ${t.i + 1} / ${m.id} ...`);
      let custo = 0;
      const r = await comLinhas(async () => {
        const med = await medirCusto(async () =>
          t.tipo === "post"
            ? ajustarPost(post, t.instrucao, { llm, rapido, regras: [] })
            : ajustarCena(structuredClone(cena), 0, t.instrucao, { llm, marca, regras: [], midias: [] }),
        );
        custo = med.dolares;
        return med.valor;
      });
      const v = r.valor as { status: string; pergunta?: string; mudancas?: string[]; post?: typeof post; cena?: typeof cena } | undefined;
      const uso = somarUso(r.linhas);
      dados.ajustes.push({
        tipo: t.tipo,
        i: t.i,
        instrucao: t.instrucao,
        modelo: m.modelo,
        ms: r.ms,
        custo_usd: custo,
        ...uso,
        erro: r.erro ?? null,
        status: v?.status ?? null,
        pergunta: v?.pergunta ?? null,
        mudancas: v?.mudancas ?? null,
        resultado:
          t.tipo === "post"
            ? v?.post ? { gancho: v.post.gancho, slides: v.post.slides, chamada_final: v.post.chamada_final, legenda_linkedin: v.post.legendas?.linkedin } : null
            : v?.cena ? textosDaCena(v.cena) : null,
        linhas_ia: r.linhas,
      });
      gravar();
      console.log(`  ${r.erro ? `ERRO ${r.erro}` : v?.status} | ${r.ms} ms | US$ ${custo.toFixed(4)} | total estudo US$ ${(gasto(dados.pesquisa) + gasto(dados.ajustes)).toFixed(3)}`);
    }
  }
  (dados as Record<string, unknown>).ajuste_entrada = { post_original: { gancho: post.gancho, slides: post.slides, chamada_final: post.chamada_final, legenda_linkedin: post.legendas?.linkedin }, cena_original: textosDaCena(cena), marca };
  gravar();
}

/**
 * Diagnóstico: o mesmo pedido de ClaudeLLM.pesquisar (uma volta), guardando o tipo de cada bloco, o stop_reason e
 * o tamanho do texto, para entender resposta vazia. Uso: ... diagnostico <site> <braco>.
 */
async function diagnosticar(siteId: string, bracoId: string) {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const { versaoDaBusca, modeloNovo } = await import("@/lib/llm");
  const { SISTEMA_PESQUISA, MAX_BUSCAS } = await import("@/lib/motor/concorrentes");
  const b = BRACOS.find((x) => x.id === bracoId)!;
  const prompt = dados.sites[siteId]!.prompt!;
  process.env.ANTHROPIC_BUSCA_WEB = b.busca;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: PRAZO_MEDICAO_MS, ...(modeloNovo(b.modelo) ? { defaultHeaders: { "anthropic-beta": "server-side-fallback-2026-07-01" } } : {}) });
  const t0 = Date.now();
  const msg = await client.messages.create({
    model: b.modelo,
    max_tokens: 8000,
    system: SISTEMA_PESQUISA,
    messages: [{ role: "user", content: prompt }],
    tools: [{ type: versaoDaBusca(b.modelo), name: "web_search", max_uses: MAX_BUSCAS, user_location: { type: "approximate", country: "BR", timezone: "America/Sao_Paulo" } }],
    output_config: { effort: "low" },
  } as unknown as Parameters<typeof client.messages.create>[0]) as import("@anthropic-ai/sdk").default.Message;
  const blocos = msg.content.map((x) => ({ tipo: x.type, texto: x.type === "text" ? x.text.length : undefined, inicio: x.type === "text" ? x.text.slice(0, 160) : undefined }));
  const { linhaUso } = await import("@/lib/llm");
  const linha = linhaUso(msg.model, "pesquisar", msg.usage, Date.now() - t0);
  const { custoDoLog } = await import("@/lib/llm/custo");
  const custo = Math.round(custoDoLog(linha).total * 10000) / 10000;
  const reg = { site: siteId, braco: bracoId, stop_reason: msg.stop_reason, ms: Date.now() - t0, custo_usd: custo, linha, blocos };
  const extra = dados as Record<string, unknown>;
  extra.diagnosticos = [...((extra.diagnosticos as unknown[] | undefined) ?? []), reg];
  gravar();
  console.log(JSON.stringify({ ...reg, blocos: blocos.map((x) => `${x.tipo}${x.texto !== undefined ? `(${x.texto})` : ""}`).join(" ") }));
}

async function main() {
  const fase = process.argv[2] ?? "tudo";
  if (fase === "diagnostico") return diagnosticar(process.argv[3], process.argv[4]);
  if (fase === "pesquisa" || fase === "tudo") {
    await prepararSites();
    await rodarPesquisa();
  }
  if (fase === "ajustes" || fase === "tudo") await rodarAjustes();
  console.log(`gasto: pesquisa US$ ${gasto(dados.pesquisa).toFixed(3)}, ajustes US$ ${gasto(dados.ajustes).toFixed(3)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
