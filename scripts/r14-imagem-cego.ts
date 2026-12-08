// Teste cego da imagem pelo DNA do viral (Rodada 14, frente IMAGEM; docs/rodada-14-motor-viral.md). Decisão do Bruno:
// troca só se vencer. 10 casos tirados dos virais da amostra r13 (data/qualidade/amostra-notas.json → viral_origem.id;
// DNA em data/radar/dna/<id>.json), variando o tipo de imagem. Para cada caso, a MESMA cena (escrita pelo motor a partir
// do DNA da lâmina + o assunto do post, src/lib/imagem/dna.ts) vai a:
//   A  gpt-image-2 com a lâmina do viral como referência (images/edits) + DNA
//   B  gemini-3.1-flash-image com a lâmina como referência (parte do pedido) + DNA
//   C  gpt-image-2 só com o DNA em texto
// Lâmina com gente real (pessoa, bastidor com alguém): a imagem do viral NUNCA vai ao gerador; aí só B e C, ambos só com
// o texto (o caso mede o provedor). Qualidade média, 4:5 (ou o formato da composição).
// Juiz: Claude Opus 5.5, vendo a lâmina do viral e as imagens em ordem sorteada (fidelidade à imagem do viral, qualidade
// de foto real sem texto, aderência ao assunto). Custo no custos_ia (prova:r14-imagem-cego). Tetos desta frente:
// OpenAI US$ 4, Google US$ 2, Anthropic US$ 1,5.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r14-imagem-cego.ts [--so caso1,caso2] [--sem-juiz] [--rejulgar]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r14-imagem-cego.ts --relatorio
// Saídas: data/qualidade/r14/imagem-cego/ (imagens jpg comprimidas, folhas lado a lado, resultado.json) e
// docs/pesquisa/r14-imagem-cego.md (a tabela; a análise é escrita à mão em cima dela).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";

const RAIZ = process.cwd();
const SAIDA = path.join(RAIZ, "data/qualidade/r14/imagem-cego");
const RESULTADO = path.join(SAIDA, "resultado.json");
const MIDIA = process.env.RADAR_MIDIA_LOCAL || path.join(RAIZ, ".radar-midia");
const TETOS = { openai: 4, google: 2, anthropic: 1.5 };
const MODELO_JUIZ = "claude-opus-5-5";
/** Opus 5.5 (src/lib/llm/custo.ts): US$ 4 entrada, 20 saída por milhão. */
const PRECO_JUIZ = { entrada: 4, saida: 20 };
const LADO_SALVO = 768;
const LADO_JUIZ = 768;

/** Os 10 casos: o post da amostra r13 e a lâmina do viral dele (n do DNA). */
const CASOS: { id: string; n: number; rotulo: string }[] = [
  { id: "r13-7db846401d", n: 1, rotulo: "produto" },
  { id: "r13-324c73ca01", n: 1, rotulo: "lugar" },
  { id: "r13-d93644b691", n: 1, rotulo: "ilustracao-3d" },
  { id: "r13-fac11b2b6a", n: 1, rotulo: "documento" },
  { id: "r13-7d27ef579c", n: 2, rotulo: "lugar-metade" },
  { id: "r13-dd6177f5c8", n: 1, rotulo: "objeto" },
  { id: "r13-faed363eef", n: 1, rotulo: "ilustracao-personagem" },
  { id: "r13-20f1cd1608", n: 1, rotulo: "pessoa-criador" },
  { id: "r13-1e87034227", n: 3, rotulo: "pessoa-generica" },
  { id: "r13-7b7f1a6e64", n: 3, rotulo: "bastidor-gente" },
];

type Variante = "A" | "B" | "C";
interface Nota { fidelidade: number; qualidade: number; aderencia: number; texto_na_imagem: boolean; comentario: string }
interface Caso {
  id: string;
  n: number;
  rotulo: string;
  i: number;
  referencia: boolean;
  gente: string;
  cena: { estilo: string; cena: string; origem: string } | null;
  imagens: Partial<Record<Variante, { arquivo: string; modelo: string; usd: number; segundos: number } | { erro: string }>>;
  juiz?: { ordem: Variante[]; notas: Partial<Record<Variante, Nota>>; melhor: Variante | null; porque: string; usd: number };
}
interface Resultado { casos: Record<string, Caso>; gasto: { openai: number; google: number; anthropic: number } }

const lerResultado = (): Resultado =>
  existsSync(RESULTADO) ? (JSON.parse(readFileSync(RESULTADO, "utf8")) as Resultado) : { casos: {}, gasto: { openai: 0, google: 0, anthropic: 0 } };
const gravar = (r: Resultado) => writeFileSync(RESULTADO, JSON.stringify(r, null, 2) + "\n");

function args(): Record<string, string> {
  const o: Record<string, string> = {};
  const a = process.argv.slice(2);
  for (let k = 0; k < a.length; k++) if (a[k].startsWith("--")) o[a[k].slice(2)] = a[k + 1] && !a[k + 1].startsWith("--") ? a[++k] : "1";
  return o;
}

interface ItemAmostra {
  id: string;
  nicho: string;
  arte: { post: Record<string, unknown> & { slides: { titulo: string; texto: string }[]; viral_origem: { id: string; nicho: string } }; brand: Record<string, unknown> & { paleta: Record<string, string> } };
}

function carregar(idItem: string) {
  const amostra = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/amostra-notas.json"), "utf8")) as { itens: ItemAmostra[] };
  const item = amostra.itens.find((x) => x.id === idItem);
  if (!item?.arte?.post?.viral_origem) throw new Error(`${idItem}: sem arte ou viral de origem`);
  const vo = item.arte.post.viral_origem;
  const reg = JSON.parse(readFileSync(path.join(RAIZ, `data/radar/dna/${vo.id}.json`), "utf8")) as { nicho: string; dna: DnaVisual };
  const fundador = JSON.parse(readFileSync(path.join(RAIZ, `data/qualidade/founders-ficticios/${item.nicho}.json`), "utf8")) as {
    publico_alvo?: string;
    entendimento?: { negocio?: string };
    empresa?: { descricao_site?: string };
  };
  return { item, vo, reg, fundador };
}

/**
 * A lâmina n do viral na cópia local. A cópia guarda os números do Instagram (pode faltar um, como o l2 de um vídeo no
 * meio do carrossel); o DNA e o bucket numeram em sequência. Então vale a n-ésima lâmina em ordem, não o nome l<n>.
 */
function arquivoViral(nicho: string, id: string, n: number): string {
  const dir = path.join(MIDIA, nicho, id);
  const ls = existsSync(dir) ? readdirSync(dir).filter((f) => /^l\d+\.jpe?g$/.test(f)).sort((a, b) => Number(a.slice(1).split(".")[0]) - Number(b.slice(1).split(".")[0])) : [];
  return path.join(dir, ls[n - 1] ?? `l${n}.jpg`);
}

async function jpegPequeno(bytes: Buffer, lado: number, q = 80): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp(bytes).rotate().resize(lado, lado, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: q, mozjpeg: true }).toBuffer();
}

// ---------------------------------------------------------------- geração

async function gerarCaso(r: Resultado, c: (typeof CASOS)[number]): Promise<void> {
  const { mapaDeLaminas } = await import("@/lib/render/planta");
  const dnaMod = await import("@/lib/imagem/dna");
  const { escreverCenasDna, montarPromptDna, referenciaPermitida, tamanhoDaLamina, laminaComGente } = dnaMod;
  const { provedorDaDirecao } = await import("@/lib/imagem/direcao");
  const { gerarLaminaDna, prepararReferencia } = await import("@/lib/imagem");
  const { medirCusto } = await import("@/lib/llm/medidor");

  const { item, vo, reg, fundador } = carregar(c.id);
  const lamina = reg.dna.laminas.find((l) => l.n === c.n) as LaminaDna;
  const post = item.arte.post;
  const mapa = mapaDeLaminas(post.slides.length, reg.dna.laminas);
  const i = Math.max(0, mapa.findIndex((l) => l.n === c.n));
  const gente = laminaComGente(lamina) ? "generica" : "nenhuma";
  const referencia = referenciaPermitida(lamina);
  const it = { i, lamina, fonte: "gerar" as const, gente: gente as "generica" | "nenhuma", referencia, tamanho: tamanhoDaLamina(lamina), motivo: c.rotulo };
  const e = {
    post: post as never,
    brand: item.arte.brand as never,
    contexto: { nicho: item.nicho, publico: fundador.publico_alvo, resumo: fundador.entendimento?.negocio ?? fundador.empresa?.descricao_site },
  };
  const caso: Caso = r.casos[c.id] ?? { id: c.id, n: c.n, rotulo: c.rotulo, i, referencia, gente, cena: null, imagens: {} };
  r.casos[c.id] = caso;
  if (!caso.cena) {
    if (r.gasto.anthropic >= TETOS.anthropic) throw new Error("Teto da Anthropic atingido.");
    const { valor, dolares } = await medirCusto(() => escreverCenasDna(e as never, [it], provedorDaDirecao()));
    r.gasto.anthropic += dolares;
    caso.cena = valor.get(i)!;
    gravar(r);
  }
  const direcao = caso.cena as { estilo: "fotografia" | "ilustracao-3d" | "ilustracao-flat"; cena: string; origem: "ia" | "regra" };
  const viralArq = arquivoViral(vo.nicho, vo.id, c.n);
  // A imagem do viral só sai do disco quando a regra deixa (sem gente real).
  const ref = referencia && existsSync(viralArq) ? await prepararReferencia(readFileSync(viralArq)) : null;
  const variantes: Variante[] = referencia ? ["A", "B", "C"] : ["B", "C"];
  const chaveOpenAI = process.env.OPENAI_API_KEY ?? null;
  const gemini = process.env.GEMINI_API_KEY ? { modelo: "gemini-3.1-flash-image", chave: process.env.GEMINI_API_KEY } : null;
  await Promise.all(
    variantes.map(async (v) => {
      const ja = caso.imagens[v];
      if (ja && "arquivo" in ja) return;
      const provedor = v === "B" ? "gemini" : "openai";
      if (provedor === "openai" && r.gasto.openai >= TETOS.openai) return void (caso.imagens[v] = { erro: "teto OpenAI" });
      if (provedor === "gemini" && r.gasto.google >= TETOS.google) return void (caso.imagens[v] = { erro: "teto Google" });
      const comRef = v !== "C" && ref ? ref : null;
      const prompt = montarPromptDna(e as never, it, direcao, !!comRef);
      const t0 = Date.now();
      try {
        // Sem reserva cruzada aqui: cada variante é de um provedor só.
        const { valor, dolares } = await medirCusto(() =>
          gerarLaminaDna(prompt, it, comRef, {
            provedor,
            chaveOpenAI: provedor === "openai" ? chaveOpenAI : null,
            gemini: provedor === "gemini" ? gemini : null,
            qualidade: "medium",
            modeloOpenAI: "gpt-image-2",
          }),
        );
        if (provedor === "openai") r.gasto.openai += dolares;
        else r.gasto.google += dolares;
        const arquivo = `${c.id}-${v}.jpg`;
        writeFileSync(path.join(SAIDA, arquivo), await jpegPequeno(valor.img.bytes, LADO_SALVO, 82));
        // O original fica fora do git, para conferir em tamanho cheio.
        const cheio = path.join(process.env.CEGO_ORIGINAIS ?? path.join(MIDIA, "_cego-r14"), arquivo);
        mkdirSync(path.dirname(cheio), { recursive: true });
        writeFileSync(cheio, valor.img.bytes);
        caso.imagens[v] = { arquivo, modelo: valor.modelo, usd: Math.round(dolares * 10000) / 10000, segundos: Math.round((Date.now() - t0) / 100) / 10 };
      } catch (err) {
        caso.imagens[v] = { erro: (err as Error).message.slice(0, 200) };
      }
      gravar(r);
    }),
  );
  console.log(c.id, c.rotulo, Object.fromEntries(Object.entries(caso.imagens).map(([k, x]) => [k, "arquivo" in x! ? `${x.usd} US$ ${x.segundos}s` : x!.erro])));
}

// ---------------------------------------------------------------- juiz

const SISTEMA_JUIZ = `Você é diretor de arte e julga imagens geradas por IA para posts de Instagram. Cada imagem deveria repetir a IMAGEM de uma lâmina de um post viral (a primeira imagem que você recebe) com OUTRO assunto: o de outra empresa.
Para cada imagem candidata (rótulos 1, 2, 3), dê notas de 0 a 10:
- fidelidade: repete o tipo de imagem do viral (foto de produto, lugar, ilustração, documento, pessoa...), o enquadramento e a distância, a luz, o clima de cor e quem aparece (com gente: uma pessoa comum no mesmo enquadramento conta como fiel; sem gente no viral, sem gente na candidata). NÃO desconte por o assunto ser outro: o assunto TEM que ser outro.
- qualidade: parece foto real (ou ilustração profissional, se o viral é ilustração), sem cara de IA (pele de plástico, brilho falso, objetos derretidos, mãos erradas), SEM texto, letras, números ou logos na imagem (texto na imagem derruba para no máximo 3), sem defeito.
- aderencia: mostra o assunto descrito (o da empresa), de forma literal e reconhecível.
Diga também se há texto ou letras na imagem e qual candidata é a melhor no geral (a que você poria no post).
Responda só com JSON: {"notas": {"1": {"fidelidade": 0, "qualidade": 0, "aderencia": 0, "texto_na_imagem": false, "comentario": "uma frase"}, ...}, "melhor": "1", "porque": "uma frase"}`;

function sorteio(semente: string, xs: Variante[]): Variante[] {
  const h = createHash("sha256").update(semente).digest();
  return [...xs].map((x, k) => ({ x, p: h[k] })).sort((a, b) => a.p - b.p).map((o) => o.x);
}

async function julgarCaso(r: Resultado, c: (typeof CASOS)[number]): Promise<void> {
  const caso = r.casos[c.id];
  if (!caso) return;
  const prontas = (Object.keys(caso.imagens) as Variante[]).filter((v) => "arquivo" in (caso.imagens[v] ?? {}));
  if (prontas.length < 2) return;
  if (r.gasto.anthropic >= TETOS.anthropic) throw new Error("Teto da Anthropic atingido.");
  const { item, vo } = carregar(c.id);
  const ordem = sorteio(`${c.id}:${prontas.join("")}`, prontas);
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { linhaUso, BETA_FALLBACK } = await import("@/lib/llm");
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const cliente = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 180_000, maxRetries: 2, defaultHeaders: { "anthropic-beta": BETA_FALLBACK } });
  const img = async (arq: string) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: (await jpegPequeno(readFileSync(arq), LADO_JUIZ, 80)).toString("base64") } });
  const s = item.arte.post.slides[caso.i];
  const conteudo = [
    { type: "text" as const, text: "Imagem do viral (a referência de forma):" },
    await img(arquivoViral(vo.nicho, vo.id, c.n)),
    ...(
      await Promise.all(
        ordem.map(async (v, k) => [{ type: "text" as const, text: `Candidata ${k + 1}:` }, await img(path.join(SAIDA, (caso.imagens[v] as { arquivo: string }).arquivo))]),
      )
    ).flat(),
    {
      type: "text" as const,
      text: `O assunto da empresa nesta lâmina (${item.nicho}, ${String((item.arte.brand as { nome?: string }).nome ?? "")}): "${[s?.titulo, s?.texto].filter(Boolean).join(": ").slice(0, 300) || String(item.arte.post.gancho ?? "")}". A cena pedida ao gerador: "${caso.cena?.cena ?? ""}". Gente permitida: ${caso.gente === "generica" ? "uma pessoa comum inventada" : "ninguém"}.`,
    },
  ];
  const t0 = Date.now();
  const msg = await cliente.messages.create({
    model: MODELO_JUIZ,
    max_tokens: 1500,
    system: SISTEMA_JUIZ,
    messages: [{ role: "user", content: conteudo }],
    output_config: { effort: "medium" },
  } as never);
  registrarLinhaIa(linhaUso(msg.model || MODELO_JUIZ, "juiz-imagem-r14", msg.usage, Date.now() - t0));
  const usd = (msg.usage.input_tokens * PRECO_JUIZ.entrada + msg.usage.output_tokens * PRECO_JUIZ.saida) / 1e6;
  r.gasto.anthropic += usd;
  const txt = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const j = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)) as { notas: Record<string, Nota>; melhor: string; porque: string };
  caso.juiz = {
    ordem,
    notas: Object.fromEntries(ordem.map((v, k) => [v, j.notas[String(k + 1)]])),
    melhor: ordem[Number(j.melhor) - 1] ?? null,
    porque: j.porque,
    usd: Math.round(usd * 10000) / 10000,
  };
  gravar(r);
  console.log(c.id, "juiz:", caso.juiz.melhor, caso.juiz.porque);
}

// ---------------------------------------------------------------- folhas e relatório

async function folha(r: Resultado, c: (typeof CASOS)[number]): Promise<string | null> {
  const caso = r.casos[c.id];
  if (!caso) return null;
  const sharp = (await import("sharp")).default;
  const { vo } = carregar(c.id);
  const W = 360;
  const H = 450;
  const cols: { rotulo: string; arq: string | null }[] = [
    { rotulo: "viral", arq: arquivoViral(vo.nicho, vo.id, c.n) },
    ...(["A", "B", "C"] as Variante[]).map((v) => {
      const x = caso.imagens[v];
      const nota = caso.juiz?.notas[v];
      const media = nota ? ((nota.fidelidade + nota.qualidade + nota.aderencia) / 3).toFixed(1) : "-";
      return { rotulo: `${v}${caso.juiz?.melhor === v ? " *" : ""} ${media}`, arq: x && "arquivo" in x ? path.join(SAIDA, x.arquivo) : null };
    }),
  ];
  const partes = await Promise.all(
    cols.map(async (col, k) => {
      const corpo = col.arq && existsSync(col.arq)
        ? await sharp(readFileSync(col.arq)).resize(W, H, { fit: "contain", background: "#ffffff" }).jpeg().toBuffer()
        : await sharp({ create: { width: W, height: H, channels: 3, background: "#eeeeee" } }).jpeg().toBuffer();
      const rotulo = Buffer.from(`<svg width="${W}" height="40"><rect width="100%" height="100%" fill="#111"/><text x="10" y="27" font-family="Helvetica" font-size="20" fill="#fff">${col.rotulo}</text></svg>`);
      return [
        { input: corpo, left: k * (W + 8), top: 40 },
        { input: rotulo, left: k * (W + 8), top: 0 },
      ];
    }),
  );
  const arquivo = `folha-${c.id}.jpg`;
  await sharp({ create: { width: cols.length * (W + 8), height: H + 40, channels: 3, background: "#ffffff" } })
    .composite(partes.flat())
    .jpeg({ quality: 78, mozjpeg: true })
    .toFile(path.join(SAIDA, arquivo));
  return arquivo;
}

function relatorio(r: Resultado): string {
  const linhas: string[] = [];
  const soma: Record<Variante, { f: number; q: number; a: number; n: number; vitorias: number; texto: number }> = {
    A: { f: 0, q: 0, a: 0, n: 0, vitorias: 0, texto: 0 },
    B: { f: 0, q: 0, a: 0, n: 0, vitorias: 0, texto: 0 },
    C: { f: 0, q: 0, a: 0, n: 0, vitorias: 0, texto: 0 },
  };
  const somaRef = structuredClone(soma);
  linhas.push("| caso | tipo | ref. | A (gpt+ref) f/q/a | B (gemini) f/q/a | C (gpt texto) f/q/a | melhor |", "|---|---|---|---|---|---|---|");
  for (const c of CASOS) {
    const caso = r.casos[c.id];
    if (!caso) continue;
    const cel = (v: Variante) => {
      const n = caso.juiz?.notas[v];
      const x = caso.imagens[v];
      if (!x) return "n/a";
      if (!("arquivo" in x)) return `erro`;
      return n ? `${n.fidelidade}/${n.qualidade}/${n.aderencia}${n.texto_na_imagem ? " (texto)" : ""}` : "sem nota";
    };
    for (const v of ["A", "B", "C"] as Variante[]) {
      const n = caso.juiz?.notas[v];
      if (!n) continue;
      for (const s of [soma, ...(caso.referencia ? [somaRef] : [])]) {
        s[v].f += n.fidelidade;
        s[v].q += n.qualidade;
        s[v].a += n.aderencia;
        s[v].n++;
        if (n.texto_na_imagem) s[v].texto++;
        if (caso.juiz?.melhor === v) s[v].vitorias++;
      }
    }
    linhas.push(`| ${c.id} | ${c.rotulo} | ${caso.referencia ? "sim" : "não (gente)"} | ${cel("A")} | ${cel("B")} | ${cel("C")} | ${caso.juiz?.melhor ?? "-"} |`);
  }
  const tabela = (s: typeof soma, titulo: string) => [
    "",
    titulo,
    "",
    "| variante | casos | fidelidade | qualidade | aderência | média | vitórias | com texto |",
    "|---|---|---|---|---|---|---|---|",
    ...(["A", "B", "C"] as Variante[]).map((v) => {
      const x = s[v];
      const m = (k: number) => (x.n ? (k / x.n).toFixed(1) : "-");
      return `| ${v} | ${x.n} | ${m(x.f)} | ${m(x.q)} | ${m(x.a)} | ${x.n ? ((x.f + x.q + x.a) / 3 / x.n).toFixed(2) : "-"} | ${x.vitorias} | ${x.texto} |`;
    }),
  ];
  const custo = Object.values(r.casos).flatMap((c) => Object.values(c.imagens).flatMap((x) => (x && "usd" in x ? [x] : [])));
  const porModelo = (m: RegExp) => custo.filter((x) => m.test(x.modelo));
  const med = (xs: { usd: number; segundos: number }[], k: "usd" | "segundos") => (xs.length ? (xs.reduce((s, x) => s + x[k], 0) / xs.length).toFixed(k === "usd" ? 3 : 1) : "-");
  return [
    ...linhas,
    ...tabela(soma, "Médias em todos os casos (f = fidelidade, q = qualidade, a = aderência; nota do Opus 5.5, 0 a 10):"),
    ...tabela(somaRef, "Só os casos com referência permitida (A, B e C disputam):"),
    "",
    `Custo médio por imagem: gpt-image-2 medium US$ ${med(porModelo(/gpt/), "usd")} (${med(porModelo(/gpt/), "segundos")} s), gemini-3.1-flash-image US$ ${med(porModelo(/gemini/), "usd")} (${med(porModelo(/gemini/), "segundos")} s).`,
    `Gasto do teste: OpenAI US$ ${r.gasto.openai.toFixed(3)}, Google US$ ${r.gasto.google.toFixed(3)}, Anthropic US$ ${r.gasto.anthropic.toFixed(3)} (cenas + juiz).`,
  ].join("\n");
}

async function principal() {
  mkdirSync(SAIDA, { recursive: true });
  const o = args();
  const r = lerResultado();
  const casos = o.so ? CASOS.filter((c) => o.so.split(",").includes(c.id)) : CASOS;
  if (!o.relatorio) {
    for (const c of casos) await gerarCaso(r, c).catch((e) => console.error(c.id, (e as Error).message));
    if (!o["sem-juiz"]) {
      for (const c of casos) {
        if (r.casos[c.id]?.juiz && !o.rejulgar) continue;
        await julgarCaso(r, c).catch((e) => console.error(c.id, "juiz", (e as Error).message));
      }
    }
  }
  for (const c of CASOS) await folha(r, c).catch(() => null);
  const md = relatorio(r);
  writeFileSync(path.join(SAIDA, "tabela.md"), md + "\n");
  console.log(md);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
