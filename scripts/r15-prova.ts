// Rodada 15, F0: prova de direção (docs/rodada-15-visao-humana.md). Protótipo FORA do motor da cadeia nova, para o
// Bruno ver a direção antes de construir: estrategista (o que funciona nos concorrentes e nos textos humanos, o que a
// empresa quer, o que o leitor sente, o viral do nicho, 8 ganchos e a escolha) → escritor (a peça com costura e a
// legenda). Quatro vagas da amostra r14 reprovada, escritas por Sonnet 5.5 e por Opus 5.5; a página às cegas mostra a
// r14 e as duas versões novas embaralhadas. Teto: US$ 6.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-prova.ts gerar [--vaga erva] [--modelo sonnet|opus]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-prova.ts pagina
//
// Entradas: data/qualidade/r15/prova/{referencias,concorrentes}.json (textos humanos do radar e posts públicos de
// concorrentes reais), data/radar/dna/indice.json (virais do nicho), founders fictícios. Saídas na mesma pasta.
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15/prova");
const GASTO = path.join(RAIZ, "data/qualidade/r15/gasto.json");
const TETO_USD = 6;
const MODELOS = { sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" } as const;
/** src/lib/llm/custo.ts: US$ por milhão de tokens. */
const PRECOS: Record<string, { entrada: number; saida: number }> = {
  "claude-sonnet-5-5": { entrada: 2, saida: 10 },
  "claude-opus-5-5": { entrada: 4, saida: 20 },
};

type Formato = "carrossel" | "print-tweet" | "roteiro";
interface Vaga { chave: string; nicho: string; formato: Formato; r14: string }

/** As vagas da amostra r14-44d09aea que o Bruno reprovou (ordem da tela: 5, 2, 3, 4). */
const VAGAS: Vaga[] = [
  { chave: "erva", nicho: "ecommerce-dtc", formato: "carrossel", r14: "r14-852a4ee421" },
  { chave: "saas-print", nicho: "saas-b2b", formato: "print-tweet", r14: "r14-b281c7749c" },
  { chave: "saas-roteiro", nicho: "saas-b2b", formato: "roteiro", r14: "r14-343de0f90a" },
  { chave: "fintech", nicho: "fintech", formato: "carrossel", r14: "r14-b77d13fee1" },
];

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

function gastoTotal(): number {
  if (!existsSync(GASTO)) return 0;
  return ler<{ dolares: number }[]>(GASTO).reduce((s, g) => s + g.dolares, 0);
}
function anotarGasto(tarefa: string, modelo: string, dolares: number) {
  const lista = existsSync(GASTO) ? ler<unknown[]>(GASTO) : [];
  lista.push({ tarefa, provedor: "anthropic", modelo, dolares: +dolares.toFixed(4), em: new Date().toISOString() });
  writeFileSync(GASTO, JSON.stringify(lista, null, 1));
}
let gastoDaExecucao = 0;

// ---------- Contexto de cada vaga ----------

/** Founder fictício sem os campos que só servem à amostra (aparência para a foto, gasto). */
function contextoDaEmpresa(nicho: string): string {
  const f = ler<Record<string, unknown>>(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`));
  const { founder, ...resto } = f as { founder: Record<string, unknown> } & Record<string, unknown>;
  const { aparencia: _a, ...founderSemFoto } = founder ?? {};
  return JSON.stringify({ ...resto, founder: founderSemFoto }, null, 1);
}

interface PostConcorrente { legenda: string; curtidas?: number; comentarios?: number; acima_da_media: number | null }
function concorrentes(nicho: string): string {
  const todos = ler<Record<string, { usuario: string; seguidores: number; bio: string; posts: PostConcorrente[] }[]>>(path.join(PASTA, "concorrentes.json"));
  return (todos[nicho] ?? [])
    .map((c) => {
      const posts = [...c.posts].sort((a, b) => (b.acima_da_media ?? 0) - (a.acima_da_media ?? 0)).slice(0, 5);
      return `@${c.usuario} (${c.seguidores ?? "?"} seguidores; bio: ${c.bio})\n` +
        posts.map((p) => `  - [${p.acima_da_media ?? "?"}x a média da conta] ${p.legenda.replace(/\s+/g, " ").slice(0, 500)}`).join("\n");
    })
    .join("\n\n");
}

interface Ref { usuario: string; formato: string; multiplo: string; legenda: string; laminas: string[] }
function textosHumanos(nicho: string): string {
  const refs = ler<Record<string, Ref[]>>(path.join(PASTA, "referencias.json"))[nicho] ?? [];
  return refs
    .slice(0, 14)
    .map((r) => `- @${r.usuario} (${r.formato}, ${r.multiplo}x o normal do perfil): ${r.legenda.replace(/\s+/g, " ").slice(0, 450)}` +
      (r.laminas.length ? `\n  lâminas: ${r.laminas.map((l) => `"${l.slice(0, 160)}"`).join(" | ")}` : ""))
    .join("\n");
}

interface DnaItem { post_id: string; nicho: string; dna: { quadro: string; ritmo?: string; laminas: { n: number; papel: string; composicao: string; funcao?: string; texto_visivel?: string; imagem?: { tipo: string; descricao?: string } }[] } }
async function viraisDoNicho(nicho: string): Promise<string> {
  const indice = ler<Record<string, DnaItem>>(path.join(RAIZ, "data/radar/dna/indice.json"));
  const itens = Object.values(indice).filter((d) => d.nicho === nicho);
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data } = await s.from("nicho_posts").select("id,usuario,media_type,legenda,multiplo").in("id", itens.map((i) => i.post_id));
  const porId = new Map((data ?? []).map((p: { id: string }) => [p.id, p] as const));
  return itens
    .map((d) => {
      const p = porId.get(d.post_id) as { usuario: string; media_type: string; legenda: string; multiplo: number } | undefined;
      const laminas = d.dna.laminas
        .slice(0, 8)
        .map((l) => `    ${l.n}. ${l.papel}/${l.composicao}${l.imagem?.tipo ? `, imagem: ${l.imagem.tipo}` : ""}${l.texto_visivel ? `, texto: "${l.texto_visivel.slice(0, 160)}"` : ""}${l.funcao ? ` (função: ${l.funcao})` : ""}`)
        .join("\n");
      return `viral ${d.post_id} (@${p?.usuario ?? "?"}, ${p?.media_type ?? "?"}, ${p?.multiplo ? Number(p.multiplo).toFixed(1) : "?"}x o normal do perfil, quadro ${d.dna.quadro})\n` +
        `  legenda: ${(p?.legenda ?? "").replace(/\s+/g, " ").slice(0, 350)}\n  ritmo: ${d.dna.ritmo ?? ""}\n${laminas}`;
    })
    .join("\n\n");
}

// ---------- Prompts ----------

const REGUA = `Régua de tudo: maior potencial viral + humanizado + contexto da marca. Parece post de perfil grande do nicho e
dá vontade de ler até o fim.`;

const SISTEMA_ESTRATEGISTA = `Você é o estrategista de conteúdo de um perfil brasileiro no Instagram. Antes de qualquer texto, você entende
o que funciona de verdade no nicho e o que a empresa quer, e decide UM post.

${REGUA}

Como decidir:
1. Leia os posts dos concorrentes (com quanto cada um ficou acima da média da própria conta) e os textos humanos do
   nicho. Descarte o que não serve de referência para esta empresa (notícia, política, vaga de emprego, sorteio,
   anúncio puro, conta de outro tipo). Diga o que funciona: assunto emocional, tom, como abrem, como ligam as frases,
   quanto falam do produto.
2. O que a empresa quer com este post: vender o produto (fazer desejar), ser lembrada, ganhar confiança, criar
   identificação. Tire isso do contexto (site, fala do founder, objetivos), nunca invente.
3. O leitor: quem é e o que ele sente nas palavras dele. O teste: o leitor se importa? Um dado interno de gestão da
   empresa (taxa, prazo, métrica do próprio negócio) só vira assunto se o leitor sente o efeito na vida dele. Se só a
   empresa liga, não é assunto.
4. O assunto: o encontro entre o que funciona no nicho, o que a empresa quer e o que o leitor sente. Uma afirmação só.
   Tem de ser sustentado pelos fatos do contexto (sem inventar número, cliente, nome ou história).
5. O viral de origem: entre os virais do nicho, escolha o que tem a ver com este assunto e esta linguagem e cuja forma a
   empresa consegue produzir (texto, print, foto do produto, cena). Se nenhum servir, não force: viral_id vazio.
6. Ganchos: escreva 8 ganchos de tipos variados (pergunta que cutuca o leitor, confissão em primeira pessoa,
   curiosidade com promessa, convite forte, cena, contradição...). O gancho bom:
   - bate no emocional: o leitor sente na pele (a perda, o medo, a vergonha, a vontade, a raiva, o alívio), com a
     coisa concreta que ele reconhece da vida dele;
   - abre um mistério que só se resolve lendo até o fim e NUNCA entrega a resposta (gancho que já explica a causa mata
     a leitura); a promessa é cumprida no fim;
   - é dito como gente diz em voz alta, sem jargão, sigla ou termo técnico, mesmo quando o público é técnico;
   - se entende numa leitura e fala com "você" ou com "eu".
   Narrar um fato ("Dois dias atrás aconteceu X") não é gancho. Dê nota 0-10 a cada um em quatro critérios (entende
   numa leitura, sente na pele, mistério sem resposta, alguém liga) e escolha o melhor para este viral, este nicho e o
   que funciona nos concorrentes.
7. Anti-marketing: pergunte o que o leitor pensa da marca depois de ler. Uma falha da própria empresa (atraso, erro,
   produto ruim, prejuízo) só entra se for o ponto de partida curto de uma virada em que a marca sai maior, e nunca
   como o centro do post. A dor do post é do leitor, não da empresa. Liste em "fora_por_anti_marketing" os fatos do
   contexto que deixariam a marca menor aos olhos do leitor (atraso, extravio, produto que chegou ruim, erro com
   cliente, prejuízo da própria empresa): eles não entram na peça, nem na legenda.
8. A venda: o post deixa claro, sem virar anúncio, o que a empresa faz e por que ela é a saída para a dor do post.

Responda só com JSON:
{"o_que_funciona": ["..."], "descartados": "...", "objetivo_do_post": "...", "leitor": "...",
 "o_que_o_leitor_sente": "...", "teste_do_leitor": "...", "assunto": "...", "fatos_que_sustentam": ["..."],
 "viral": {"id": "", "por_que": "", "o_que_seguir": ""},
 "ganchos": [{"texto": "", "tipo": "", "entende": 0, "sente_na_pele": 0, "misterio": 0, "alguem_liga": 0}], "o_que_o_leitor_pensa_da_marca": "", "fora_por_anti_marketing": [""],
 "gancho_escolhido": "", "por_que_este": ""}`;

const FORMATOS: Record<Formato, string> = {
  carrossel: `Carrossel do Instagram. JSON: {"laminas": [{"titulo": "", "texto": ""}], "legenda": "", "hashtags": [""]}.
A lâmina 1 é o gancho (só o título, ou título + uma linha curta). Quantidade de lâminas e de texto por lâmina: siga o
viral escolhido; nunca esprema a história para caber num número nem estique ideia curta.`,
  "print-tweet": `Print de tweet postado no Instagram (o founder assina, foto e nome dele). JSON: {"tweet": "", "legenda": "", "hashtags": [""]}.
O tweet é curto como tweet de verdade (1 a 4 frases), na voz da pessoa, e para sozinho, sem precisar da legenda.`,
  roteiro: `Roteiro de Reels falado pelo founder, 30 a 45 segundos. JSON: {"gancho_falado": "", "texto_na_tela": "",
"blocos": [{"fala": "", "na_tela": ""}], "legenda": "", "hashtags": [""]}. O gancho falado são os 2-3 primeiros segundos.`,
};

const SISTEMA_ESCRITOR = `Você escreve posts para um perfil brasileiro no Instagram, como gente escreve, não como IA.

${REGUA}

A estratégia já está decidida (assunto, leitor, gancho, viral). Seu trabalho é a peça:
- Aprenda o tom com os posts dos concorrentes e os textos humanos do nicho (vocabulário, ritmo, oralidade, quanto
  falam do produto). Nunca copie frase deles.
- Costura: cada frase puxa a próxima, cada lâmina deixa uma razão para passar para a seguinte. Use as ligações que a
  gente usa falando (então, mas, só que, porque, foi aí que, e aí). Nada de fatos soltos em frases picotadas.
- Dinâmico do começo ao fim: frases curtas que puxam a leitura, alternando com uma frase mais longa quando a história
  pede; nada de bloco parado nem de passo a passo estático. No meio do caminho, a dor volta: o leitor se reconhece de
  novo (o que ele sente, o que ele perde) antes de cada virada, para querer ir até o fim. Lâmina com texto: quase
  sempre até ~30 palavras; mais que isso só se o viral do nicho fizer e a história pedir.
- O mistério do gancho só se resolve no fim; cumpra a promessa.
- Tudo se entende numa leitura. Nada de número sem contexto, sigla, jargão ou termo técnico (mesmo para público
  técnico, fale como o dono fala no balcão), rótulo que só a empresa entende.
- A voz é a do founder quando o contexto tem a fala dele: as palavras dele, o jeito dele contar.
- A empresa se vende com clareza: o leitor termina sabendo o que ela faz e por que é a saída, sem tom de anúncio.
- Nunca o anti-marketing: os fatos em fora_por_anti_marketing não entram, nem na legenda.
- Sem siglas e nomes de sistema (palavras em maiúsculas como sigla, nome técnico de ferramenta): diga o que a coisa é
  ("o sistema da empresa", "a maquininha", "o banco"), no gancho, no texto, na tela e na legenda.
- Carrossel: no máximo 10 lâminas. Se a história não cabe, corte o que é menos forte, não aperte o texto.
- O fim faz sentido sozinho e fecha a história. Uma chamada só, natural, ligada ao que o post contou.
- A legenda conta a mesma história, abrindo por outra porta (um bastidor, um detalhe, a cena), sem repetir a capa; o
  tamanho segue o viral e o nicho.
- Fatos só os do contexto: não invente número, cliente, nome, data, prêmio ou história.
- Português do Brasil, com o registro do público. Nunca travessão (—). Nunca as palavras grátis, gratuito, free.
  Nada de isca ("comenta X que eu te mando"), nada de "não é X, é Y", nada de lição de moral no fim.

Antes do JSON da peça, responda em uma linha "COSTURA:" explicando como cada parte leva à seguinte. Depois o JSON.`;

// ---------- Chamadas ----------

const cliente = new Anthropic();

async function chamar(modelo: string, sistema: string, pedido: string, rotulo: string): Promise<string> {
  if (gastoTotal() > TETO_USD) throw new Error(`teto de US$ ${TETO_USD} da prova atingido`);
  const inicio = Date.now();
  const r = await cliente.messages.create({
    model: modelo,
    max_tokens: 20000,
    system: sistema,
    messages: [{ role: "user", content: pedido }],
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
  } as unknown as Anthropic.MessageCreateParamsNonStreaming);
  const p = PRECOS[modelo];
  const dolares = (r.usage.input_tokens * p.entrada + r.usage.output_tokens * p.saida) / 1e6;
  gastoDaExecucao += dolares;
  anotarGasto(`r15-prova:${rotulo}`, modelo, dolares);
  console.log(`[${rotulo}] ${modelo} ${r.usage.input_tokens}+${r.usage.output_tokens} tok, US$ ${dolares.toFixed(3)}, ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  return r.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

function json<T>(texto: string): T {
  const i = texto.indexOf("{");
  const f = texto.lastIndexOf("}");
  if (i < 0 || f < 0) throw new Error(`sem JSON: ${texto.slice(0, 200)}`);
  return JSON.parse(texto.slice(i, f + 1)) as T;
}

async function gerarVaga(v: Vaga, chaveModelo: keyof typeof MODELOS) {
  const modelo = MODELOS[chaveModelo];
  const entrada = [
    `# Contexto da empresa\n${contextoDaEmpresa(v.nicho)}`,
    `# Posts de concorrentes reais no Instagram\n${concorrentes(v.nicho)}`,
    `# Textos humanos do nicho no radar (posts acima da média do próprio perfil)\n${textosHumanos(v.nicho)}`,
    `# Virais do nicho (forma lida das lâminas)\n${await viraisDoNicho(v.nicho)}`,
  ].join("\n\n");
  const pedidoEstrategia = `${entrada}\n\n# Pedido\nUm post no formato ${v.formato} para o Instagram desta empresa.`;
  const estrategia = json<Record<string, unknown>>(await chamar(modelo, SISTEMA_ESTRATEGISTA, pedidoEstrategia, `${v.chave}:estrategia`));
  const pedidoPeca = `${entrada}\n\n# Estratégia decidida\n${JSON.stringify(estrategia, null, 1)}\n\n# Formato\n${FORMATOS[v.formato]}`;
  const bruto = await chamar(modelo, SISTEMA_ESCRITOR, pedidoPeca, `${v.chave}:peca`);
  const costura = bruto.match(/COSTURA:\s*(.+)/)?.[1]?.trim() ?? "";
  const peca = json<Record<string, unknown>>(bruto.slice(bruto.indexOf("{")));
  const saida = { vaga: v, modelo, estrategia, costura, peca, em: new Date().toISOString() };
  writeFileSync(path.join(PASTA, `${v.chave}-${chaveModelo}.json`), JSON.stringify(saida, null, 1));
  return saida;
}

// ---------- Página às cegas ----------

function textoR14(id: string): Record<string, unknown> {
  const amostra = ler<{ itens: { id: string; post?: Record<string, unknown>; roteiro?: Record<string, unknown> }[] }>(path.join(RAIZ, "data/qualidade/r14/amostra-notas-r14.json"));
  const it = amostra.itens.find((i) => i.id === id);
  return (it?.post ?? it?.roteiro ?? it ?? {}) as Record<string, unknown>;
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

function pecaHtml(p: Record<string, unknown>): string {
  const laminas = (p.laminas ?? p.slides) as { titulo?: string; texto?: string }[] | undefined;
  const blocos = (p.blocos ?? p.cenas) as { fala?: string; na_tela?: string; texto?: string; tela?: string }[] | undefined;
  let corpo = "";
  if (laminas) corpo += `<ol class="lam">${laminas.map((l) => `<li><b>${esc(l.titulo)}</b>${l.texto ? `<br>${esc(l.texto)}` : ""}</li>`).join("")}</ol>`;
  if (p.tweet || p.texto_tweet) corpo += `<div class="tweet">${esc(p.tweet ?? p.texto_tweet)}</div>`;
  if (p.gancho_falado || p.gancho) corpo += `<p><b>Gancho:</b> ${esc(p.gancho_falado ?? p.gancho)}</p>`;
  if (blocos) corpo += `<ol class="lam">${blocos.map((b) => `<li>${esc(b.fala ?? b.texto)}${b.na_tela || b.tela ? `<br><i>tela: ${esc(b.na_tela ?? b.tela)}</i>` : ""}</li>`).join("")}</ol>`;
  if (p.legenda) corpo += `<p class="leg"><b>Legenda:</b><br>${esc(p.legenda)}</p>`;
  return corpo || `<pre>${esc(JSON.stringify(p, null, 1))}</pre>`;
}

function pagina() {
  const sorteio: Record<string, string[]> = {};
  const secoes = VAGAS.map((v, i) => {
    const versoes = [
      { quem: "r14", peca: textoR14(v.r14) },
      ...(["sonnet", "opus"] as const)
        .filter((m) => existsSync(path.join(PASTA, `${v.chave}-${m}.json`)))
        .map((m) => ({ quem: m, peca: ler<{ peca: Record<string, unknown> }>(path.join(PASTA, `${v.chave}-${m}.json`)).peca })),
    ];
    // Ordem fixa por vaga, mas diferente entre vagas: o Bruno não sabe qual é qual.
    const ordem = versoes.map((x, k) => ({ x, k: (k * 7 + i * 3 + 2) % 5 })).sort((a, b) => a.k - b.k).map((o) => o.x);
    sorteio[v.chave] = ordem.map((o) => o.quem);
    return `<section><h2>${i + 1}. ${esc(v.nicho)} · ${esc(v.formato)}</h2><div class="grade">${ordem
      .map((o, k) => `<article><h3>Versão ${"ABC"[k]}</h3>${pecaHtml(o.peca)}</article>`)
      .join("")}</div></section>`;
  }).join("");
  writeFileSync(path.join(PASTA, "gabarito.json"), JSON.stringify(sorteio, null, 1));
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prova de direção R15</title><style>
:root{--fundo:#f6f4ef;--cartao:#fff;--texto:#1c1b19;--suave:#6b675f;--linha:#e3dfd6}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--fundo:#151412;--cartao:#1f1e1b;--texto:#eeeae2;--suave:#a39e94;--linha:#34312c}}
body{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.5 system-ui,sans-serif;padding:24px 16px}
h1{font-size:22px;margin:0 0 4px}.sub{color:var(--suave);margin:0 0 24px}
section{margin:0 0 40px}h2{font-size:18px;border-bottom:1px solid var(--linha);padding-bottom:6px}
.grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
article{background:var(--cartao);border:1px solid var(--linha);border-radius:12px;padding:16px}
h3{margin:0 0 8px;font-size:15px;color:var(--suave)}.lam{padding-left:20px}.lam li{margin:0 0 10px}
.tweet{font-size:18px;padding:12px 14px;background:var(--fundo);border-radius:10px;margin:0 0 12px}.leg{color:var(--suave);font-size:14px}
</style></head><body><h1>Prova de direção da Rodada 15</h1>
<p class="sub">Quatro vagas da amostra reprovada. Em cada uma, três versões embaralhadas (uma delas é a r14). Só o texto; a arte vem depois. Diga qual você postaria e o que falta.</p>
${secoes}</body></html>`;
  writeFileSync(path.join(PASTA, "prova.html"), html);
  console.log(`página: ${path.join(PASTA, "prova.html")}`);
}

async function principal() {
  mkdirSync(PASTA, { recursive: true });
  const [cmd, ...resto] = process.argv.slice(2);
  const opcao = (n: string) => { const i = resto.indexOf(`--${n}`); return i >= 0 ? resto[i + 1] : undefined; };
  if (cmd === "pagina") return pagina();
  if (cmd !== "gerar") throw new Error("uso: gerar [--vaga chave] [--modelo sonnet|opus] | pagina");
  const vagas = VAGAS.filter((v) => !opcao("vaga") || v.chave === opcao("vaga"));
  const modelos = (opcao("modelo") ? [opcao("modelo")] : ["sonnet", "opus"]) as (keyof typeof MODELOS)[];
  const tarefas = vagas.flatMap((v) => modelos.map((m) => () => gerarVaga(v, m).catch((e) => console.error(`[${v.chave}:${m}]`, (e as Error).message))));
  // Duas por vez: rápido sem estourar o limite de taxa.
  for (let i = 0; i < tarefas.length; i += 2) await Promise.all(tarefas.slice(i, i + 2).map((t) => t()));
  console.log(`gasto desta execução: US$ ${gastoDaExecucao.toFixed(2)}; total da rodada no arquivo: US$ ${gastoTotal().toFixed(2)}`);
  pagina();
}

principal().catch((e) => { console.error(e); process.exit(1); });
