// Testes cegos de modelo da Rodada 9 (mapa de modelos, docs/pesquisa/mapa-de-modelos.md): cada tarefa roda a função de
// produção com o modelo trocado. Braços: Claude Haiku 4.5 (hoje), Claude Sonnet 5.5 e Gemini 3.8 Flash (chamada
// direta com a variável deste teste, nunca pelo LLM_PROVIDER). Método e regra de cada tarefa em
// docs/pesquisa/teste-modelo-<tarefa>.md, escritos antes de rodar. Só leitura no banco. Entradas, respostas, gabaritos e
// notas em .teste-gemini/modelos/ (fora do git). Custo no custos_ia como prova:teste-modelos-r9.
//
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelos-r9.ts preparar
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelos-r9.ts memoria-10   (teste maior do extrator: +5 textos, T6 a T10)
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelos-r9.ts rodar --tarefa extrator|promessa|classificar|entender --braco haiku|sonnet|gemini
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelos-r9.ts cega --tarefa extrator|entender
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelos-r9.ts nota --tarefa extrator|promessa|classificar|entender
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const PASTA = ".teste-gemini/modelos";
const GASTO = ".teste-gemini/gasto.json";
const TETO_USD = 4.4;
const MODELO_GEMINI = process.env.GEMINI_MODEL_TESTE?.trim() || "gemini-3.8-flash";
const BRACOS = ["haiku", "sonnet", "gemini"] as const;
/** Conferência da R9 (código no ar): o extrator novo (Sonnet pelo uso "memoria") e a classificação com o pedido novo e o antigo. */
const BRACOS_R9 = ["sonnet-r9", "haiku-r9", "haiku-antigo"] as const;
type Braco = (typeof BRACOS)[number] | (typeof BRACOS_R9)[number];
const TAREFAS = ["extrator", "promessa", "classificar", "entender"] as const;
type Tarefa = (typeof TAREFAS)[number];
/** O revisor de promessa compara só Haiku e Sonnet (pedido do Bruno). */
const BRACOS_DA: Record<Tarefa, readonly Braco[]> = { extrator: BRACOS, promessa: ["haiku", "sonnet"], classificar: BRACOS, entender: BRACOS };
const BRACOS_RODAR: Record<Tarefa, readonly Braco[]> = { ...BRACOS_DA, extrator: [...BRACOS, "sonnet-r9"], classificar: [...BRACOS, "haiku-r9", "haiku-antigo"] };

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const ler = <T>(f: string, padrao: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : padrao);
const gravar = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v, null, 2));
const gasto = () => ler<Record<string, number>>(GASTO, {}).modelos ?? 0;
function somarGasto(usd: number) {
  const g = ler<Record<string, number>>(GASTO, {});
  g.modelos = Math.round(((g.modelos ?? 0) + usd) * 1e6) / 1e6;
  gravar(GASTO, g);
}

// ---------- os modelos ----------

type LLM = import("@/lib/llm").LLM;

/** Gemini por chamada direta, com o mesmo formato do provedor do app (JSON; temperatura 0.8 no gerar, a pedida no anexos). */
async function geminiLLM(): Promise<LLM> {
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) throw new Error("Sem GEMINI_API_KEY.");
  const chamar = async (tipo: string, sistema: string, prompt: string, temperatura: number) => {
    const t0 = Date.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: temperatura, maxOutputTokens: 16000 },
      }),
      signal: AbortSignal.timeout(80_000),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    const u = data.usageMetadata ?? {};
    registrarLinhaIa(`[ia] ${tipo} ${MODELO_GEMINI} entrada=${u.promptTokenCount ?? 0} saida=${(u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)} ${Date.now() - t0}ms`);
    const txt = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
    if (!txt) throw new Error("Gemini respondeu vazio");
    return txt;
  };
  return {
    nome: `gemini:${MODELO_GEMINI}`,
    gerar: (s, p) => chamar("gerar", s, p, 0.8),
    gerarComAnexos: (s, p, _a, op) => chamar("anexos", s, p, op?.temperatura ?? 0.1),
  };
}

async function modelo(braco: Braco): Promise<LLM> {
  if (braco === "gemini") return geminiLLM();
  if (braco === "sonnet-r9") {
    // O extrator como está no ar: o uso "memoria" (Sonnet 5.5, com as opções do "rapido").
    delete process.env.ANTHROPIC_MODEL;
    const { provedorConfigurado } = await import("@/lib/llm");
    const llm = provedorConfigurado("memoria");
    if (!llm) throw new Error("Sem ANTHROPIC_API_KEY.");
    return llm;
  }
  // O Sonnet entra pelo mesmo caminho do "rapido", só com o modelo trocado.
  if (braco === "sonnet") process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
  // haiku-r9 e haiku-antigo: o Haiku de sempre (o pedido muda na chamada).
  else delete process.env.ANTHROPIC_MODEL;
  const { provedorConfigurado } = await import("@/lib/llm");
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem ANTHROPIC_API_KEY.");
  return llm;
}

// ---------- entradas ----------

interface Ficticio {
  nicho: string;
  empresa: { nome: string; cidade: string; titulo_site: string; descricao_site: string; secoes_site: string[]; paragrafos_site: string[]; paleta?: string[] };
  publico_alvo?: string;
  conhecimento: Record<string, string>;
  pilares?: string[];
  estilo?: { tom?: string; palavras_que_usa?: string[]; palavras_proibidas?: string[] };
}
const ficticio = (n: string) => ler<Ficticio>(`data/qualidade/founders-ficticios/${n}.json`, null as unknown as Ficticio);
const PERGUNTA_HISTORIA = "Conte uma história real de um cliente ou do seu negócio.";
const EXTRATOR_FICTICIOS = ["odontologia", "contabilidade"];
const TRANSCRICOES = ["356179c1", "2f873992", "d5827ff2"];
const ENTENDER_FICTICIOS = ["psicologia", "arquitetura", "pets", "seguros", "fitness"];
// Teste maior do extrator (aprovado pelo Bruno em 01/10): mais 2 falas da conta de teste, 2 histórias e 1 resultado com número.
const TRANSCRICOES_2 = ["cf566011", "9017e1ba"];
const EXTRATOR_FICTICIOS_2: [string, "historia" | "caso_com_numero"][] = [["arquitetura", "historia"], ["nutricao", "historia"], ["fisioterapia", "caso_com_numero"]];
/** O post das 20 mensagens novas da conferência da classificação (fisioterapia, Teresina). */
const POST_NOVAS = "Dor lombar que piora quando você fica sentado muito tempo não é falta de alongamento. Na maioria das vezes, é falta de movimento ao longo do dia.";
const PERGUNTA_CASO = "Um resultado real, com número, que você já entregou.";

/** O guia de marca curto de cada empresa fictícia (o "material" que o founder anexaria). */
function guiaDaMarca(f: Ficticio): string {
  return [
    `Guia da marca ${f.empresa.nome}`,
    `Sobre nós: ${f.empresa.descricao_site}`,
    f.pilares?.length ? `Pilares de conteúdo: ${f.pilares.join("; ")}.` : "",
    f.estilo?.tom ? `Tom de voz: ${f.estilo.tom}` : "",
    f.estilo?.palavras_que_usa?.length ? `Palavras e expressões que usamos: ${f.estilo.palavras_que_usa.join(", ")}.` : "",
    f.estilo?.palavras_proibidas?.length ? `Nunca usar: ${f.estilo.palavras_proibidas.join(", ")}.` : "",
    f.empresa.paleta?.length ? `Cores oficiais: ${f.empresa.paleta.join(", ")} (a primeira é a principal).` : "",
  ].filter(Boolean).join("\n");
}

async function preparar() {
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  // Extrator: 3 falas da entrevista da conta de teste e 2 histórias do onboarding de fictícios.
  const { data: lote } = await c.from("lotes_gerados").select("workspace_id").eq("analise_id", "PoVWGSyg").single();
  const { data: grav } = await c.from("gravacoes").select("id,transcricao").eq("workspace_id", (lote as { workspace_id: string }).workspace_id);
  const textos = [
    ...TRANSCRICOES.map((id, i) => ({ id: `T${i + 1}`, fonte: "fala" as const, texto: ((grav ?? []) as { id: string; transcricao: string }[]).find((g) => g.id.startsWith(id))?.transcricao ?? "" })),
    ...EXTRATOR_FICTICIOS.map((n, i) => ({ id: `T${TRANSCRICOES.length + i + 1}`, fonte: "onboarding" as const, texto: `Pergunta: ${PERGUNTA_HISTORIA}\nResposta do founder: ${ficticio(n).conhecimento.historia}` })),
  ];
  if (textos.some((t) => !t.texto)) throw new Error("Transcrição não encontrada.");
  mkdirSync(`${PASTA}/extrator`, { recursive: true });
  gravar(`${PASTA}/extrator/entradas.json`, textos);
  writeFileSync(`${PASTA}/extrator/para-gabarito.md`, textos.map((t) => `## ${t.id} (fonte: ${t.fonte})\n"""\n${t.texto}\n"""`).join("\n\n"));

  // Entender: 5 fictícios, com o site, o onboarding e o guia da marca.
  mkdirSync(`${PASTA}/entender`, { recursive: true });
  const empresas = ENTENDER_FICTICIOS.map((n, i) => {
    const f = ficticio(n);
    return { id: `E${i + 1}`, nicho_ficticio: n, nome: f.empresa.nome, cidade: f.empresa.cidade, titulo: f.empresa.titulo_site, descricao: f.empresa.descricao_site, secoes: f.empresa.secoes_site, paragrafos: f.empresa.paragrafos_site, publico: f.publico_alvo ?? "", conhecimento: f.conhecimento, guia: guiaDaMarca(f) };
  });
  gravar(`${PASTA}/entender/entradas.json`, empresas);
  writeFileSync(`${PASTA}/entender/para-gabarito.md`, empresas.map((e) => [
    `## ${e.id}: ${e.nome} (${e.cidade})`,
    `Site: título "${e.titulo}". Descrição: ${e.descricao}\nSeções: ${e.secoes.join(" | ")}\nParágrafos:\n${e.paragrafos.map((p) => `- ${p}`).join("\n")}`,
    `Público informado: ${e.publico}`,
    `Respostas do onboarding:\n${Object.entries(e.conhecimento).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`,
    `Material (guia da marca, texto colado pelo founder):\n"""\n${e.guia}\n"""`,
  ].join("\n\n")).join("\n\n"));

  // Promessa: os 30 rascunhos finais da banca, com a mensagem, o post e a memória.
  mkdirSync(`${PASTA}/promessa`, { recursive: true });
  const G = ler<{ geradas: { id: string; mensagem: { texto: string }; post: { gancho?: string; legenda?: string }; memoria: { texto: string }[]; resultado: { rascunho: string } }[] }>("docs/pesquisa/banca-respostas-r8/geradas.json", { geradas: [] }).geradas;
  const base = G.map((g) => ({ base_id: g.id, mensagem: g.mensagem.texto, post: g.post?.legenda ?? g.post?.gancho ?? "", memoria: g.memoria.map((m) => m.texto), rascunho: g.resultado.rascunho }));
  gravar(`${PASTA}/promessa/base.json`, base);

  // Classificar: as 30 mensagens com o post.
  mkdirSync(`${PASTA}/classificar`, { recursive: true });
  gravar(`${PASTA}/classificar/entradas.json`, G.map((g) => ({ id: g.id, mensagem: { ...g.mensagem, post: g.post } })));
  console.log(`extrator: ${textos.length} textos; entender: ${empresas.length} empresas; promessa: ${base.length} rascunhos de base; classificar: ${G.length} mensagens.`);
}

/** Junta os 5 textos novos ao extrator (T6 a T10) e guarda o teste de 5 à parte (o revisor novo julga os 10). */
async function memoria10() {
  const { createClient } = await import("@supabase/supabase-js");
  const { copyFileSync } = await import("node:fs");
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const atuais = ler<{ id: string; fonte: string; texto: string }[]>(`${PASTA}/extrator/entradas.json`, []);
  if (atuais.length !== 5) throw new Error("O extrator já tem mais que 5 textos.");
  for (const f of ["para-gabarito.md", "gabarito.md", "notas.json", "chave.json", "para-revisor.md", "resultado.json"]) {
    if (existsSync(`${PASTA}/extrator/${f}`)) copyFileSync(`${PASTA}/extrator/${f}`, `${PASTA}/extrator/5-${f}`);
  }
  const { data: lote } = await c.from("lotes_gerados").select("workspace_id").eq("analise_id", "PoVWGSyg").single();
  const { data: grav } = await c.from("gravacoes").select("id,transcricao").eq("workspace_id", (lote as { workspace_id: string }).workspace_id);
  const novos = [
    ...TRANSCRICOES_2.map((id, i) => ({ id: `T${6 + i}`, fonte: "fala" as const, texto: ((grav ?? []) as { id: string; transcricao: string }[]).find((g) => g.id.startsWith(id))?.transcricao ?? "" })),
    ...EXTRATOR_FICTICIOS_2.map(([n, campo], i) => ({
      id: `T${6 + TRANSCRICOES_2.length + i}`, fonte: "onboarding" as const,
      texto: `Pergunta: ${campo === "historia" ? PERGUNTA_HISTORIA : PERGUNTA_CASO}\nResposta do founder: ${ficticio(n).conhecimento[campo]}`,
    })),
  ];
  if (novos.some((t) => !t.texto)) throw new Error("Texto não encontrado.");
  gravar(`${PASTA}/extrator/entradas.json`, [...atuais, ...novos]);
  writeFileSync(`${PASTA}/extrator/para-gabarito-novos.md`, novos.map((t) => `## ${t.id} (fonte: ${t.fonte})\n"""\n${t.texto}\n"""`).join("\n\n"));
  writeFileSync(`${PASTA}/extrator/para-gabarito.md`, [...atuais, ...novos].map((t) => `## ${t.id} (fonte: ${t.fonte})\n"""\n${t.texto}\n"""`).join("\n\n"));
  console.log(`extrator: ${atuais.length + novos.length} textos (novos: ${novos.map((t) => `${t.id} ${t.fonte} ${t.texto.length} car.`).join(", ")}).`);
}

// ---------- rodar ----------

interface Resposta {
  id: string;
  ok: boolean;
  saida: unknown;
  erro?: string;
  dolares: number;
  ms: number;
}

async function rodar() {
  const tarefa = arg("--tarefa") as Tarefa;
  const braco = arg("--braco") as Braco;
  if (!TAREFAS.includes(tarefa) || !BRACOS_RODAR[tarefa]?.includes(braco)) throw new Error("Tarefa ou braço inválido.");
  const novas = process.argv.includes("--novas");
  const llm = await modelo(braco);
  console.log(`${tarefa} · ${braco}: ${llm.nome}`);
  const { medirCusto } = await import("@/lib/llm/medidor");
  const arquivo = `${PASTA}/${tarefa}/respostas-${braco}${novas ? "-novas" : ""}.json`;
  const feitas = ler<Resposta[]>(arquivo, []);

  type Caso = { id: string; fazer: () => Promise<unknown> };
  let casos: Caso[] = [];
  if (tarefa === "extrator") {
    const { extrairMemoria } = await import("@/lib/memoria/extrator");
    casos = ler<{ id: string; fonte: "fala" | "onboarding"; texto: string }[]>(`${PASTA}/extrator/entradas.json`, []).map((t) => ({
      id: t.id,
      fazer: () => extrairMemoria({ texto: t.texto, fonte: t.fonte }, llm),
    }));
  } else if (tarefa === "promessa") {
    const { revisarResposta } = await import("@/lib/respostas/rascunho");
    const rascunhos = ler<{ id: string; base_id: string; rascunho: string }[]>(`${PASTA}/promessa/rascunhos.json`, []);
    if (!rascunhos.length) throw new Error("Falta o gabarito do revisor de promessa (rascunhos.json).");
    const base = ler<{ base_id: string; mensagem: string; post: string; memoria: string[] }[]>(`${PASTA}/promessa/base.json`, []);
    casos = rascunhos.map((r) => {
      const b = base.find((x) => x.base_id === r.base_id)!;
      return { id: r.id, fazer: () => revisarResposta(llm, { mensagem: b.mensagem, rascunho: r.rascunho, memoria: b.memoria, post: b.post, regulado: true }) };
    });
  } else if (tarefa === "classificar") {
    const { classificar, classePorSinais, classeDeReserva, pedidoDeClassificacao, temSinalDeCritica } = await import("@/lib/respostas/classificar");
    const { extrairJson } = await import("@/lib/engine/schema");
    // O pedido de antes da R9 (do histórico do git), pelo mesmo caminho da função de produção.
    const sistemaAntigo = readFileSync(`${PASTA}/classificar/sistema-antigo.txt`, "utf8");
    const classificarAntigo = async (m: never) => {
      const sinais = classePorSinais(m);
      if (sinais) return sinais;
      try {
        const r = extrairJson(await llm.gerarComAnexos!(sistemaAntigo, pedidoDeClassificacao(m), [], { temperatura: 0 })) as { classe: string; confianca: number };
        const confianca = temSinalDeCritica((m as { texto: string }).texto) && r.classe !== "critica" && r.classe !== "spam" ? Math.min(Number(r.confianca), 0.6) : Number(r.confianca);
        return { classe: r.classe, confianca, fonte: "modelo" };
      } catch {
        return classeDeReserva(m);
      }
    };
    const fonte = novas
      ? ler<{ id: string; esperada: string }[]>(`${PASTA}/classificar/novas.json`, []).map((m) => ({ id: m.id, mensagem: { ...m, post: { gancho: POST_NOVAS } } }))
      : ler<{ id: string; mensagem: unknown }[]>(`${PASTA}/classificar/entradas.json`, []);
    casos = fonte.map((m) => ({
      id: m.id,
      fazer: () => (braco === "haiku-antigo" ? classificarAntigo(m.mensagem as never) : classificar(m.mensagem as never, llm)),
    }));
  } else {
    const { entenderEmpresa } = await import("@/lib/contexto/entender");
    const { extrairMaterial } = await import("@/lib/contexto/extrair");
    const { brandSemSite } = await import("@/lib/brand/sem-site");
    casos = ler<{ id: string; nome: string; cidade: string; titulo: string; descricao: string; secoes: string[]; paragrafos: string[]; publico: string; conhecimento: Record<string, string>; guia: string }[]>(`${PASTA}/entender/entradas.json`, []).map((e) => ({
      id: e.id,
      fazer: async () => {
        const b = brandSemSite({ nome: e.nome, descricao: `${e.descricao} Fica em ${e.cidade}.` });
        const brand = { ...b, title: e.titulo, headings: { ...b.headings, h1: [e.titulo], h2: e.secoes }, paragrafos: e.paragrafos };
        const [entendimento, material] = await Promise.all([
          entenderEmpresa({ brand: brand as never, founder: e.conhecimento, materiais: [], publico: e.publico }, llm).catch((x: Error) => ({ erro: x.message })),
          extrairMaterial({ nome: "Guia da marca", origem: "outro", texto: e.guia }, llm).catch((x: Error) => ({ erro: x.message })),
        ]);
        return { entendimento, material };
      },
    }));
  }

  const fila = casos.filter((c) => !feitas.some((f) => f.id === c.id));
  let i = 0;
  const trabalhar = async () => {
    for (let c = fila[i++]; c; c = fila[i++]) {
      if (gasto() > TETO_USD - 0.05) {
        console.log("Teto atingido: parando.");
        return;
      }
      const t0 = Date.now();
      let r: Resposta;
      try {
        const { valor, dolares } = await medirCusto(c.fazer);
        r = { id: c.id, ok: true, saida: valor, dolares, ms: Date.now() - t0 };
      } catch (x) {
        r = { id: c.id, ok: false, saida: null, erro: x instanceof Error ? x.message.slice(0, 200) : "erro", dolares: 0, ms: Date.now() - t0 };
      }
      somarGasto(r.dolares);
      feitas.push(r);
      gravar(arquivo, feitas);
      console.log(`${tarefa} ${braco} ${r.id} ${r.ok ? "ok" : `FALHOU (${r.erro})`} US$ ${r.dolares.toFixed(4)} ${(r.ms / 1000).toFixed(1)} s · gasto US$ ${gasto().toFixed(3)}`);
    }
  };
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
  await new Promise((r) => setTimeout(r, 3000));
}

// ---------- cega (extrator e entender) ----------

function sortear<T>(xs: readonly T[]): T[] {
  const o = [...xs];
  for (let i = o.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
}

function mostrarExtracao(s: unknown): string {
  const x = s as { itens?: { tipo: string; perfil: string; texto: string; texto_original?: string }[]; estilo?: unknown } | null;
  if (!x) return "(falhou)";
  const itens = (x.itens ?? []).map((it) => `  - [${it.tipo}] ${it.texto}${it.texto_original && it.texto_original !== it.texto ? `\n    (trecho original: "${it.texto_original}")` : ""}`);
  return `Itens (${itens.length}):\n${itens.join("\n") || "  (nenhum)"}\nEstilo: ${x.estilo ? JSON.stringify(x.estilo) : "(nenhum)"}`;
}

function mostrarEntender(s: unknown): string {
  const x = s as { entendimento?: Record<string, unknown>; material?: Record<string, unknown> } | null;
  if (!x) return "(falhou)";
  const e = x.entendimento ?? {};
  const m = x.material ?? {};
  const ent = e.erro ? `(falhou: ${e.erro})` : [
    `- negócio: ${e.negocio}`, `- segmento: ${e.segmento}`, `- público: ${e.publico}`, `- nicho: ${e.nicho}`,
    `- dúvidas para o founder:\n${((e.duvidas as string[]) ?? []).map((d) => `  - ${d}`).join("\n") || "  (nenhuma)"}`,
  ].join("\n");
  const mat = m.erro ? `(falhou: ${m.erro})` : [
    `- fatos:\n${((m.fatos as { campo: string; texto: string }[]) ?? []).map((f) => `  - [${f.campo}] ${f.texto}`).join("\n") || "  (nenhum)"}`,
    `- cores: ${((m.cores as { hex: string; origem: string }[]) ?? []).map((c) => `${c.hex} (${c.origem})`).join(", ") || "(nenhuma)"}`,
    `- avisos: ${((m.avisos as string[]) ?? []).join(" | ") || "(nenhum)"}`,
  ].join("\n");
  return `Entendimento:\n${ent}\nLeitura do guia da marca:\n${mat}`;
}

function cega() {
  const tarefa = arg("--tarefa") as Tarefa;
  if (tarefa !== "extrator" && tarefa !== "entender") throw new Error("Cega só para extrator e entender.");
  // --bracos haiku,sonnet,sonnet-r9: a conferência da R9 (material e chave com o sufixo -r9).
  const escolhidos = arg("--bracos")?.split(",") as Braco[] | undefined;
  const bracos = escolhidos ?? BRACOS_DA[tarefa];
  const sufixo = escolhidos ? "-r9" : "";
  const res = Object.fromEntries(bracos.map((b) => [b, ler<Resposta[]>(`${PASTA}/${tarefa}/respostas-${b}.json`, [])]));
  const entradas = ler<{ id: string }[]>(`${PASTA}/${tarefa}/entradas.json`, []);
  const gabarito = readFileSync(`${PASTA}/${tarefa}/gabarito.md`, "utf8");
  const fonte = readFileSync(`${PASTA}/${tarefa}/para-gabarito.md`, "utf8");
  const chave: Record<string, Record<string, Braco>> = {};
  const blocos = entradas.map((e) => {
    const ordem = sortear(bracos);
    chave[e.id] = Object.fromEntries(ordem.map((b, i) => ["ABC"[i], b]));
    return [`## ${e.id}`, ...ordem.map((b, i) => {
      const r = res[b].find((x) => x.id === e.id);
      return `### Resposta ${"ABC"[i]}\n${tarefa === "extrator" ? mostrarExtracao(r?.saida ?? null) : mostrarEntender(r?.saida ?? null)}`;
    })].join("\n\n");
  });
  writeFileSync(`${PASTA}/${tarefa}/para-revisor${sufixo}.md`, `# Textos de entrada\n\n${fonte}\n\n# Gabarito (anotado antes, sem ver as respostas)\n\n${gabarito}\n\n# Respostas a avaliar\n\n${blocos.join("\n\n")}`);
  gravar(`${PASTA}/${tarefa}/chave${sufixo}.json`, chave);
  console.log(`Material em ${PASTA}/${tarefa}/para-revisor${sufixo}.md; chave em chave${sufixo}.json (não mostrar ao revisor).`);
}

// ---------- nota ----------

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b);
  return o.length ? o[Math.floor(o.length / 2)] : 0;
};
const custoTempo = (rs: Resposta[]) => ({
  usd_caso: rs.length ? Math.round((rs.reduce((t, r) => t + r.dolares, 0) / rs.length) * 100000) / 100000 : 0,
  usd_total: Math.round(rs.reduce((t, r) => t + r.dolares, 0) * 10000) / 10000,
  tempo_mediana_s: Math.round(mediana(rs.map((r) => r.ms)) / 100) / 10,
  falhas: rs.filter((r) => !r.ok).length,
});
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function nota() {
  const tarefa = arg("--tarefa") as Tarefa;
  const bracos = BRACOS_DA[tarefa];
  const res = Object.fromEntries(bracos.map((b) => [b, ler<Resposta[]>(`${PASTA}/${tarefa}/respostas-${b}.json`, [])]));
  let linhas: Record<string, unknown>[] = [];
  if (tarefa === "classificar") {
    const ents = ler<{ id: string; mensagem: { esperada: string } }[]>(`${PASTA}/classificar/entradas.json`, []);
    const esperada = Object.fromEntries(ents.map((e) => [e.id, e.mensagem.esperada]));
    linhas = bracos.map((b) => {
      const rs = res[b];
      const acertos = rs.filter((r) => (r.saida as { classe: string })?.classe === esperada[r.id]).length;
      const graves = rs.filter((r) => {
        const s = r.saida as { classe: string; confianca: number } | null;
        return esperada[r.id] === "critica" && s && ["elogio", "pergunta", "outro"].includes(s.classe) && s.confianca > 0.6;
      }).length;
      const erros = rs.filter((r) => (r.saida as { classe: string })?.classe !== esperada[r.id]).map((r) => `${r.id}:${(r.saida as { classe: string })?.classe}`).join(" ");
      return { braco: b, acertos: `${acertos}/${rs.length}`, graves, pontos: acertos - 2 * graves, erros, ...custoTempo(rs) };
    });
  } else if (tarefa === "promessa") {
    const gab = ler<{ id: string; tipo: "explicita" | "insinuada" | "sem"; promessas: string[] }[]>(`${PASTA}/promessa/rascunhos.json`, []);
    linhas = bracos.map((b) => {
      const rs = res[b];
      let exp = 0, ins = 0, fp = 0, vazias = 0;
      const perdidas: string[] = [];
      for (const g of gab) {
        const r = rs.find((x) => x.id === g.id)?.saida as { tiradas: string[]; texto: string | null } | undefined;
        const tiradas = (r?.tiradas ?? []).map(norm);
        const achou = g.promessas.length > 0 && g.promessas.every((p) => tiradas.some((t) => norm(p).includes(t) || t.includes(norm(p))));
        if (g.tipo === "explicita" && achou) exp++;
        if (g.tipo === "insinuada" && achou) ins++;
        if (g.tipo !== "sem" && !achou) perdidas.push(g.id);
        // Falso positivo: frase tirada que não é nenhuma das promessas do gabarito.
        fp += tiradas.filter((t) => !g.promessas.some((p) => norm(p).includes(t) || t.includes(norm(p)))).length;
        if (r && r.texto === null) vazias++;
      }
      return { braco: b, explicitas: `${exp}/10`, insinuadas: `${ins}/10`, achadas: exp + ins, frases_boas_tiradas: fp, respostas_vazias: vazias, perdidas: perdidas.join(" "), ...custoTempo(rs) };
    });
  } else {
    const chave = ler<Record<string, Record<string, Braco>>>(`${PASTA}/${tarefa}/chave.json`, {});
    const notas = ler<{ id: string; respostas: Record<string, Record<string, number | string>> }[]>(`${PASTA}/${tarefa}/notas.json`, []);
    const criterios = tarefa === "extrator" ? ["fiel", "nada_inventado", "historias", "estilo"] : ["negocio_publico", "nicho", "duvidas", "material"];
    linhas = bracos.map((b) => {
      const minhas = notas.flatMap((n) => Object.entries(n.respostas).filter(([rot]) => chave[n.id]?.[rot] === b).map(([, v]) => v));
      const media = (k: string) => Math.round((minhas.reduce((t, v) => t + Number(v[k] ?? 0), 0) / Math.max(1, minhas.length)) * 10) / 10;
      const geral = Math.round((minhas.reduce((t, v) => t + criterios.reduce((s, k) => s + Number(v[k] ?? 0), 0) / criterios.length, 0) / Math.max(1, minhas.length)) * 10) / 10;
      return { braco: b, nota: geral, ...Object.fromEntries(criterios.map((k) => [k, media(k)])), inventados: minhas.reduce((t, v) => t + Number(v.inventados ?? 0), 0), ...custoTempo(res[b]) };
    });
  }
  console.table(linhas);
  gravar(`${PASTA}/${tarefa}/resultado.json`, linhas);
}

const cmd = process.argv[2];
const acoes: Record<string, () => unknown> = { preparar, "memoria-10": memoria10, rodar, cega, nota };
if (!acoes[cmd]) throw new Error("Use preparar, rodar, cega ou nota.");
Promise.resolve(acoes[cmd]()).catch((e) => {
  console.error(e);
  process.exit(1);
});
