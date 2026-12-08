// Juiz da Rodada 15 (docs/rodada-15/pedido-prisma-juiz.md): a régua é o Bruno. As cinco perguntas dele, nesta ordem de
// peso, com âncoras por faixa tiradas das falas literais (feedback r14 de 04/10 e provas F0 v1 e v3), generalizadas:
// nenhuma frase, nicho ou número de caso entra na rubrica. O juiz da R14 (scripts/r14-juiz.ts) contava defeitos e
// fidelidade ao viral; este pergunta o que o Bruno pergunta: o gancho prende? alguém liga? o texto corre? a marca se
// vende? a arte parece perfil grande?
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-juiz.ts prompt
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-juiz.ts calibrar [--so provas|r14] [--refazer]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-juiz.ts comparar --vagas <vagas.json> [--saida nome]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-juiz.ts cego --a <velha.json> --artes-a <pasta> --b <nova.json> --artes-b <pasta> --pares <pares.json> [--saida nome]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15-juiz.ts avaliar --amostra <amostra-notas.json> [--artes <pasta>] [--saida nome]
//
// `comparar` recebe [{chave, nicho, versoes: [{id, peca}]}] (2 ou 3 versões da mesma vaga, sem rótulo de origem) e roda
// cada vaga em duas ordens (a dada e a inversa) para tirar o viés de posição. `avaliar` dá nota 0-10 a cada peça, com a
// arte quando houver. Saídas em data/qualidade/r15/juiz/. Claude Opus 5.5, esforço médio. Teto: US$ 5 (gasto.json).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15/juiz");
const PROVA = path.join(RAIZ, "data/qualidade/r15/prova");
const GASTO = path.join(RAIZ, "data/qualidade/r15/gasto.json");
const AMOSTRA_R14 = path.join(RAIZ, "data/qualidade/r14/amostra-notas-r14.json");
/** As artes da amostra r14-44d09aea, como o Bruno viu (não as re-renderizações da R15). */
const ARTES_R14 = path.join(RAIZ, "data/qualidade/r14/amostra-v1/artes");
/** US$ 5 do pedido + US$ 2 da amostra final (pedido do Maestro, 04/10); o gasto conta tudo o que o juiz já fez. */
const TETO_USD = 6.05;
const TAREFA = "juiz-r15";
export const MODELO_JUIZ = "claude-opus-5-5";
const PRECO = { entrada: 4, saida: 20, cache: 0.4 };
const LADO_IMG = 640;
/** A capa vai em resolução cheia: o avatar, o selo e a letra pequena precisam ser legíveis para o juiz. */
const LADO_CAPA = 1350;
const MAX_LAMINAS = 10;
const MAX_LAMINAS_COMPARAR = 5;
export const VERSAO_JUIZ = "r15-v3";

// ---------- Rubrica ----------

export const RUBRICA_R15 = `Você é o Bruno, dono do vozel.ai, julgando posts de Instagram que o motor escreveu para pequenas empresas. A régua dele: "maior potencial viral + humanizado + contexto da marca. Parece post de perfil grande e dá vontade de ler." Ele lê como quem rola o feed: uma vez, rápido, e para no primeiro tropeço. Ele é duro e direto, mas escolhe "a melhorzinha" quando compara, e elogia o que funciona antes de apontar o cuidado.

Você recebe o contexto da empresa (o que ela vende, para quem, como fala) e o post. Julgue com as cinco perguntas dele, NESTA ORDEM DE PESO. A primeira que falha manda na nota.

## Como ele lê (faça nesta ordem)
1. Primeiro, SÓ a primeira tela: a capa do carrossel, o texto do print de tweet, a primeira fala do vídeo. É o que aparece no feed. Pergunte: eu pararia? eu preciso continuar para saber alguma coisa? Dê a nota do gancho aqui, antes de ler o resto.
2. Depois a peça inteira, uma vez, no ritmo do feed. Ele cansa rápido: tamanho conta contra.
3. A legenda por último e com pouco peso: ela não salva uma peça fraca nem afunda uma peça boa. Legenda rica e longa não é mérito.
O gancho manda: a nota geral nunca passa da nota do gancho + 1.

## 1. O gancho bate no emocional e abre mistério sem entregar a resposta? (peso 35% sem arte; 30% com arte)
O que ele disse: "se a pessoa não entende desde a primeira frase, ou você tira um gancho muito forte pra ela conseguir finalizar o post, você não vai reter ela"; "invoque no emocional do cara pra ele sentir aquela coisa, sabe? Sentir na pele"; "o máximo da humanização com o gancho super completo e super estridente"; "gostei do gancho".
- Sobe: a primeira frase é o que a pessoa SENTE (perdi, sumiu, errei, achei que era comigo, larguei tudo, não gosto de X) dito como gente diz, e guarda o porquê para depois: quem lê precisa continuar para saber. Pergunta ou confissão que o leitor responde por dentro. Promessa grande e concreta que dá curiosidade.
- Teste do mistério: depois da primeira tela, o leitor já sabe a causa, a solução ou a tese? Se sabe, o mistério morreu e o gancho fica em 4 ou menos, por mais bem escrito que seja. Isso vale para a capa que já diz o porquê, a frase "não é X, é Y" ou "o problema não é X", o tweet que conta a história inteira até a explicação, a primeira fala do vídeo que já conta o desfecho. Mistério vivo: uma perda ou um susto sem a causa, uma promessa grande ("como fazer X", "o que ninguém te conta sobre Y"), uma confissão que pede o resto.
- Derruba também: gancho que NARRA um relatório ou o dia do autor em tom de ata, sem emoção: ninguém liga. Gancho que exige ler duas vezes. Dado de gestão no gancho que o leitor não sente na pele (taxa, porcentagem interna, métrica do negócio).
- Gancho curto que só deixa a pergunta no ar ainda vale mais do que gancho completo que responde a si mesmo.

## 2. Alguém liga (o leitor sente na pele) e tem a ver com o que a empresa vende? (peso 25% sem arte; 22% com arte)
O que ele disse: "ninguém liga pro seu [dado interno da empresa]"; "você não entendeu o contexto. A pessoa vende [o produto]. Ela quer falar o quão bom é o [produto] dela, não do problema interno que ela tinha"; "você não está ligando o contexto da empresa, mais o viral, mais o seu contexto"; "pega realmente na dor do [cliente] e você se vende"; "cuidado, você meio que fez o anti-marketing da marca".
- Sobe: o assunto é a vida de quem compra (a dor, o desejo, a vergonha, o prazer), e o produto é a resposta natural. Marca de produto: desejo pelo produto (sabor, cheiro, ritual, origem, quem faz). Serviço ou B2B: a dor do cliente e o resultado dele.
- Derruba: o post fala do problema interno da empresa (o processo, a métrica de gestão dela) em vez do que o cliente sente; assunto que não leva ao que a empresa vende; história que expõe um defeito da própria marca como gancho (anti-marketing) sem virar prova de cuidado.

## 3. As frases se ligam e o texto é dinâmico até o fim (a dor volta no meio)? (peso 20% sem arte; 17% com arte)
O que ele disse: "tem que ter ligação entre as frases do post"; "os textos não se batem"; "não tem coesão textual"; "cuidado de fazer esse passo a passo muito estático. Faça com que seja dinâmico para a pessoa ler e que realmente ela leia para o final. Às vezes sente algumas dores do [cliente] no meio do caminho"; "por que que tá tão grande?"; "ninguém entende essas frases"; "nenhuma me cativou a ler tudo".
- Sobe: cada lâmina ou fala puxa a próxima (porque, só que, então, aí); uma história só, do começo ao fim; a dor ou a tensão volta no meio; cabe numa leitura de feed; a legenda conta a mesma história e não repete as lâminas.
- Derruba: fatos soltos lado a lado (frases picotadas, números sem ligação), lista didática estática de dicas sem tensão, parede de texto, duas histórias diferentes na peça e na legenda, frase sem sentido lida por uma pessoa normal.
- Parede de texto, por formato: print de tweet passa de umas 3 linhas curtas (cerca de 40 palavras); lâmina com parágrafo de mais de umas 35 palavras; carrossel com mais lâminas do que a história pede; roteiro com falas longas ou repetidas. Quanto mais longo, mais a peça precisa merecer cada frase.

## 4. A marca se vende com clareza, sem anti-marketing e sem jargão? (peso 12% sem arte; 11% com arte)
O que ele disse: "eu sei que é o público, mas algumas frases muito específicas, tipo [jargão do setor]... faça com que seja mais natural"; "realmente com uma voz de founder"; "deixa um call to action mais humanizado"; "[chamada] não está fazendo muito sentido".
- Sobe: dá para entender o que a empresa vende e por que comprar dela, dito pela voz de quem fundou; chamada final que nasce da história e soa como convite de gente.
- Derruba: sigla e termo técnico do setor sem necessidade; post que não diz o que vende; chamada robótica, dupla ou que não se liga ao texto; anúncio de recurso em vez de conversa.

## 5. A arte parece perfil grande? (peso 20%; só quando houver imagens da arte)
O que ele disse: "que fonte é essa?"; "que computador é esse? Feio"; "o template do X tá bom, mas achei um pouco pequeno"; "na foto de perfil tá IA, tá escrito IA, a pessoa não vai querer isso"; "ninguém nem lê isso aqui. Tá letra feia"; "dá para sublinhar ou grifar os pontos mais wow da frase"; "o call to action está com a fonte muito feia".
- Lente de direção de arte: uma ideia e um ponto focal por lâmina; letra grande e legível no celular; par de fontes com intenção (título com personalidade, corpo limpo), nunca fonte decorativa que briga com o texto; grifo ou sublinhado só no ponto mais forte da frase; foto do próprio assunto (produto, gente, bastidor), nunca banco de imagem genérico (computador, mesa, mão segurando celular); print de tweet com cara de print real (foto e nome de gente, sem selo de IA, texto curto e grande); a arte parece feita PARA esta marca, não um modelo que serviria a qualquer empresa.
- Derruba: texto pequeno ou espremido, cartão de texto vazio, foto genérica ou de IA aparente, fonte feia na chamada, nada grifado numa capa de texto longo.
- Olhe a capa de perto (ela vem em resolução cheia): selo, marca d'água ou "IA" no avatar ou na foto, letra que ocupa uma faixa pequena de um quadro vazio. Qualquer um desses que ele veria de cara limita a nota geral a 5, por melhor que seja o texto: "a pessoa não vai querer ter isso".

## Faixas da nota geral (0 a 10), com as falas dele
- 9 a 10: "parece post de perfil grande e dá vontade de ler"; gancho estridente e humano, história que corre, a marca se vende sozinha. Ele postaria como está.
- 7 a 8: "está indo bem", "gostei do gancho", "a melhorzinha": as duas primeiras perguntas passam; ele ainda pede um cuidado (uma frase de jargão, um trecho estático, o CTA).
- 5 a 6: "está melhor mas ainda está ruim", "talvez isso não consiga pegar tão bem": tema certo e gancho mediano, ou bom gancho num texto que se arrasta.
- 3 a 4: "nenhuma me cativou a ler tudo", "os textos não se batem", "ninguém entende essas frases": o gancho não prende ou o texto não se liga.
- 0 a 2: "não tem nada a ver", "você não entendeu o contexto", "ninguém nem lê isso aqui": assunto que ninguém liga ou que não vende o que a empresa vende, ou arte que ninguém lê.

## Como ele compara versões da mesma vaga
Ele lê as versões uma vez cada e escolhe a que mais dá vontade de ler até o fim e mais vende a empresa: a melhorzinha, mesmo com defeitos. Compare primeiro SÓ as primeiras telas lado a lado (qual mantém o mistério vivo e bate mais no emocional); a vencedora do gancho só perde se falhar feio na pergunta 2. O critério que ele repetiu nas duas provas: entre versões, a curta e dinâmica que a pessoa leria até o fim vence a longa e parada, mesmo que a longa tenha assunto melhor ou mais história. Isso não anula as perguntas 1 e 2 (a curta ainda precisa prender e ter a ver com a empresa), mas, passado esse piso, tamanho e ritmo decidem. A mais caprichada e mais rica em história perde para a que tem o gancho mais forte. Em dúvida, ganha a mais curta e direta. Só responde "nenhuma" quando nenhuma versão prende até o fim (todas com nota 4 ou menos). Duas versões quase iguais em força podem empatar (diga em "empate_com").

Nunca premie tamanho, quantidade de dados, nem capricho de escrita por si. Julgue o que o leitor sente.`;

const PEDIDO_AVALIAR = `Avalie a peça. Responda só com JSON, sem nada fora dele:
{"gancho": 0-10, "liga": 0-10, "costura": 0-10, "marca": 0-10, "arte": 0-10 ou null se não há imagens,
 "nota": 0-10, "aprovaria": "sim" | "pouco" | "refaria",
 "comentario": "2 a 3 frases secas no jeito do Bruno",
 "pior_problema": "o que mais derruba, em uma frase",
 "refazer": "a instrução GERAL para refazer (princípio, não frase pronta), em até 2 frases"}
"aprovaria": "sim" com nota 9 ou 10; "pouco" de 6 a 8; "refaria" com 5 ou menos.`;

const pedidoComparar = (rotulos: string[], comArte = false) => `Compare as ${rotulos.length} versões (${rotulos.join(", ")}) da MESMA vaga, às cegas${comArte ? ", texto e arte" : ""}. Responda só com JSON, sem nada fora dele:
{"versoes": {${rotulos.map((r) => `"${r}": {"gancho": 0-10, "liga": 0-10, "costura": 0-10, "marca": 0-10, ${comArte ? '"arte": 0-10 ou null se a versão não tem imagens, ' : ""}"nota": 0-10, "pior": "uma frase"}`).join(", ")}},
 "ordem": [${rotulos.map((r) => `"${r}"`).join(", ")}] (da melhor para a pior),
 "escolha": ${rotulos.map((r) => `"${r}"`).join(" | ")} | "nenhuma",
 "empate_com": null ou o rótulo que ficou quase igual à escolhida,
 "porque": "2 frases no jeito do Bruno: por que essa e o cuidado que ainda falta"}`;

// ---------- Contexto da empresa e texto da peça ----------

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

/** O que o juiz precisa saber da empresa: o que vende, para quem, como fala (sem a memória de casos). */
export function contextoDaEmpresa(nicho: string): string {
  const arq = path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`);
  if (!existsSync(arq)) return `(sem contexto da empresa para o nicho ${nicho})`;
  const f = ler<Record<string, unknown>>(arq);
  const { aparencia: _a, ...founder } = (f.founder ?? {}) as Record<string, unknown>;
  return JSON.stringify({ empresa: f.empresa, founder, publico_alvo: f.publico_alvo, objetivos: f.objetivos, tom_de_voz: f.tom_de_voz }, null, 1);
}

type Peca = Record<string, unknown>;

/** O texto como o Bruno viu na prova (mesma montagem de pecaHtml em scripts/r15-prova.ts, em texto puro). */
export function pecaTexto(p: Peca, comArte = true): string {
  const laminas = (p.laminas ?? p.slides) as { titulo?: string; texto?: string; visual?: Record<string, unknown> | null }[] | undefined;
  // O que a arte desenha além do texto (número gigante, lista, grifo): sem isso o juiz acha "lâmina sem o número".
  const naArte = (v?: Record<string, unknown> | null) => {
    if (!v) return "";
    if (v.tipo === "numero") return `\n     [na arte, número grande: ${v.destaque ?? ""}${v.legenda ? `, ${v.legenda}` : ""}]`;
    if (v.tipo === "checklist" && Array.isArray(v.itens)) return `\n     [na arte, lista: ${(v.itens as unknown[]).join("; ")}]`;
    if (v.tipo === "grifo" && v.trecho) return `\n     [na arte, grifado: ${v.trecho}]`;
    return "";
  };
  const blocos = (p.blocos ?? p.cenas) as { fala?: string; na_tela?: string; texto?: string; tela?: string }[] | undefined;
  const l: string[] = [];
  if (laminas) l.push("Lâminas:", ...laminas.map((x, i) => `  ${i + 1}. ${x.titulo ?? ""}${x.texto ? `\n     ${x.texto}` : ""}${comArte ? naArte(x.visual) : ""}`));
  if (p.tweet || p.texto_tweet) l.push(`Texto do print de tweet: ${p.tweet ?? p.texto_tweet}`);
  if (p.gancho_falado || p.gancho) l.push(`Gancho: ${p.gancho_falado ?? p.gancho}`);
  if (blocos) l.push("Falas (roteiro de vídeo):", ...blocos.map((b, i) => `  ${i + 1}. ${b.fala ?? b.texto ?? ""}${b.na_tela || b.tela ? `\n     tela: ${b.na_tela ?? b.tela}` : ""}`));
  if (p.legenda) l.push(`Legenda:\n${p.legenda}`);
  return l.length ? l.join("\n") : JSON.stringify(p, null, 1);
}

// ---------- Imagens ----------

type Img = { media_type: "image/jpeg"; data: string };
type Bloco = { type: "text"; text: string } | { type: "image"; source: { type: "base64" } & Img };

async function paraJpeg(arquivo: string, lado = LADO_IMG): Promise<Img> {
  const sharp = (await import("sharp")).default;
  const buf = await sharp(readFileSync(arquivo)).resize(lado, lado, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return { media_type: "image/jpeg", data: buf.toString("base64") };
}

/** Distribui `max` escolhas ao longo da lista (capa, meio e fim sempre entram). */
function espalhar<T>(xs: T[], max: number): T[] {
  if (xs.length <= max) return xs;
  return Array.from({ length: max }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (max - 1))]);
}

const numLamina = (f: string) => Number(/-s(\d+)\.png$/.exec(f)?.[1] ?? 0);

/** As lâminas <id>-s<n>.png numa pasta de artes, na ordem. */
export function laminasNaPasta(pasta: string, id: string): string[] {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta)
    .filter((f) => f.startsWith(`${id}-s`) && f.endsWith(".png"))
    .sort((a, b) => numLamina(a) - numLamina(b))
    .slice(0, MAX_LAMINAS)
    .map((f) => path.join(pasta, f));
}

// ---------- A chamada ----------

interface Gasto { tarefa: string; provedor: string; modelo: string; dolares: number; em: string }
function gastoDoJuiz(): number {
  if (!existsSync(GASTO)) return 0;
  return ler<Gasto[]>(GASTO).filter((g) => g.tarefa.startsWith(TAREFA)).reduce((s, g) => s + g.dolares, 0);
}
function anotarGasto(rotulo: string, dolares: number) {
  const lista = existsSync(GASTO) ? ler<Gasto[]>(GASTO) : [];
  lista.push({ tarefa: `${TAREFA}:${rotulo}`, provedor: "anthropic", modelo: MODELO_JUIZ, dolares: +dolares.toFixed(4), em: new Date().toISOString() });
  writeFileSync(GASTO, JSON.stringify(lista, null, 1));
}

let cliente: import("@anthropic-ai/sdk").default | null = null;

async function chamar(conteudo: Bloco[], pedidoFinal: string, maxTokens: number, rotulo: string): Promise<string> {
  if (gastoDoJuiz() >= TETO_USD) throw new Error(`Teto do juiz (US$ ${TETO_USD}) atingido.`);
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { linhaUso, BETA_FALLBACK } = await import("@/lib/llm");
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error("Sem ANTHROPIC_API_KEY.");
  cliente ??= new Anthropic({ apiKey: chave, timeout: 180_000, maxRetries: 2, defaultHeaders: { "anthropic-beta": BETA_FALLBACK } });
  const pedido = {
    model: MODELO_JUIZ,
    max_tokens: maxTokens,
    system: [{ type: "text" as const, text: RUBRICA_R15, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: [...conteudo, { type: "text" as const, text: pedidoFinal }] }],
    output_config: { effort: "medium" },
  };
  const t0 = Date.now();
  const msg = await cliente.messages.create(pedido as unknown as import("@anthropic-ai/sdk").default.MessageCreateParamsNonStreaming);
  registrarLinhaIa(linhaUso(msg.model || MODELO_JUIZ, TAREFA, msg.usage, Date.now() - t0));
  const u = msg.usage as { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  const usd =
    ((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25) * PRECO.entrada + (u.cache_read_input_tokens ?? 0) * PRECO.cache + u.output_tokens * PRECO.saida) / 1e6;
  anotarGasto(rotulo, usd);
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

async function json(texto: string): Promise<unknown> {
  const { extrairJson } = await import("@/lib/engine/schema");
  return extrairJson(texto);
}

// ---------- avaliar (nota de uma peça) ----------

export interface NotaR15 {
  gancho: number; liga: number; costura: number; marca: number; arte: number | null;
  nota: number; aprovaria: "sim" | "pouco" | "refaria"; comentario: string; pior_problema: string; refazer: string;
}

async function validarNota(v: unknown): Promise<NotaR15> {
  const { z } = await import("zod");
  const n = z.coerce.number().min(0).max(10);
  return z
    .object({
      gancho: n, liga: n, costura: n, marca: n, arte: n.nullable().default(null), nota: n,
      aprovaria: z.enum(["sim", "pouco", "refaria"]),
      comentario: z.string().default(""), pior_problema: z.string().default(""), refazer: z.string().default(""),
    })
    .parse(v);
}

export async function avaliarPeca(nicho: string, peca: string, imagens: string[], rotulo: string, tentativa = 0): Promise<NotaR15> {
  const conteudo: Bloco[] = [
    { type: "text", text: `## A empresa\n${contextoDaEmpresa(nicho)}\n\n## A peça\n${peca}` },
    { type: "text", text: imagens.length ? `## A arte (${imagens.length} lâmina(s), na ordem)` : "## Sem imagens da arte: arte = null." },
  ];
  for (const [i, f] of imagens.entries()) conteudo.push({ type: "image", source: { type: "base64", ...(await paraJpeg(f, i === 0 ? LADO_CAPA : LADO_IMG)) } });
  const txt = await chamar(conteudo, PEDIDO_AVALIAR, 1500, `avaliar:${rotulo}`);
  try {
    return await validarNota(await json(txt));
  } catch (e) {
    if (tentativa > 0) throw e;
    return avaliarPeca(nicho, peca, imagens, rotulo, tentativa + 1);
  }
}

// ---------- comparar (2-3 versões da mesma vaga, às cegas) ----------

/** Uma vaga para comparar. Cada versão pode trazer a arte (imagens, na ordem) e o nicho dela, quando difere da vaga. */
export interface VagaComparar { chave: string; nicho: string; versoes: { id: string; peca: string; nicho?: string; imagens?: string[] }[] }
interface Rodada {
  rotulos: Record<string, string>; // rótulo -> id
  versoes: Record<string, { gancho: number; liga: number; costura: number; marca: number; arte?: number | null; nota: number; pior: string }>;
  ordem: string[]; escolha: string; empate_com: string | null; porque: string;
}
export interface Comparacao {
  chave: string; rodadas: Rodada[];
  /** Por id: média das notas nas duas ordens. */
  media: Record<string, number>;
  escolha: string; // id ou "nenhuma"
  empate_com: string | null;
  estavel: boolean;
}

const LETRAS = "ABC";

async function rodadaComparar(v: VagaComparar, ordem: number[], tentativa = 0): Promise<Rodada> {
  const rotulos: Record<string, string> = {};
  const nichos = new Set(v.versoes.map((x) => x.nicho ?? v.nicho));
  const mesmaEmpresa = nichos.size === 1;
  const conteudo: Bloco[] = mesmaEmpresa ? [{ type: "text", text: `## A empresa\n${contextoDaEmpresa(v.nicho)}` }] : [{ type: "text", text: "As versões são de empresas diferentes: julgue cada uma contra a empresa DELA." }];
  for (const [i, k] of ordem.entries()) {
    const x = v.versoes[k];
    rotulos[LETRAS[i]] = x.id;
    const empresa = mesmaEmpresa ? "" : `### A empresa da versão ${LETRAS[i]}\n${contextoDaEmpresa(x.nicho ?? v.nicho)}\n\n`;
    const imgs = espalhar(x.imagens ?? [], MAX_LAMINAS_COMPARAR);
    conteudo.push({ type: "text", text: `## Versão ${LETRAS[i]}\n${empresa}${x.peca}${imgs.length ? `\n### Arte da versão ${LETRAS[i]} (${imgs.length} lâmina(s), na ordem; a primeira é a capa)` : ""}` });
    for (const [j, f] of imgs.entries()) conteudo.push({ type: "image", source: { type: "base64", ...(await paraJpeg(f, j === 0 ? LADO_CAPA : LADO_IMG)) } });
  }
  const letras = Object.keys(rotulos);
  const comArte = v.versoes.some((x) => x.imagens?.length);
  const txt = await chamar(
    conteudo,
    pedidoComparar(letras, comArte),
    2400,
    `comparar:${v.chave}`,
  );
  try {
    const b = (await json(txt)) as Omit<Rodada, "rotulos">;
    const { z } = await import("zod");
    const n = z.coerce.number().min(0).max(10);
    const nota = z.object({ gancho: n, liga: n, costura: n, marca: n, arte: n.nullable().optional(), nota: n, pior: z.string().default("") });
    const ok = z
      .object({
        versoes: z.record(z.string(), nota),
        ordem: z.array(z.string()),
        escolha: z.string(),
        empate_com: z.string().nullable().default(null),
        porque: z.string().default(""),
      })
      .parse(b);
    if (!letras.every((l) => ok.versoes[l])) throw new Error("faltou versão no JSON");
    return { rotulos, ...ok };
  } catch (e) {
    if (tentativa > 0) throw e;
    return rodadaComparar(v, ordem, tentativa + 1);
  }
}

/** Duas ordens (a dada e a inversa); a escolha final é a das duas quando batem, senão a maior média. */
export async function compararVaga(v: VagaComparar): Promise<Comparacao> {
  const idx = v.versoes.map((_, i) => i);
  const rodadas = [await rodadaComparar(v, idx), await rodadaComparar(v, [...idx].reverse())];
  const media: Record<string, number> = {};
  for (const r of rodadas) for (const [l, id] of Object.entries(r.rotulos)) media[id] = (media[id] ?? 0) + r.versoes[l].nota / rodadas.length;
  const escolhas = rodadas.map((r) => (r.escolha === "nenhuma" ? "nenhuma" : (r.rotulos[r.escolha] ?? "nenhuma")));
  const estavel = escolhas[0] === escolhas[1];
  const melhor = Object.entries(media).sort((a, b) => b[1] - a[1])[0];
  const escolha = estavel ? escolhas[0] : melhor[1] <= 4 ? "nenhuma" : melhor[0];
  const empates = rodadas.map((r) => (r.empate_com ? r.rotulos[r.empate_com] : null)).filter((x): x is string => !!x && x !== escolha);
  return { chave: v.chave, rodadas, media, escolha, empate_com: empates[0] ?? null, estavel };
}

// ---------- Calibração ----------

interface GabaritoProva { prova: "v1" | "v3"; chave: string; nicho: string; formato: string; r14: string; bruno: string[] }

/** As escolhas do Bruno nas provas às cegas (feedback-bruno-f0-v1.md e -v3.md, traduzidas pelos gabaritos). */
export const ESCOLHAS_BRUNO: GabaritoProva[] = [
  { prova: "v1", chave: "erva", nicho: "ecommerce-dtc", formato: "carrossel", r14: "r14-852a4ee421", bruno: ["opus"] },
  { prova: "v1", chave: "saas-print", nicho: "saas-b2b", formato: "print-tweet", r14: "r14-b281c7749c", bruno: ["nenhuma"] },
  { prova: "v1", chave: "saas-roteiro", nicho: "saas-b2b", formato: "roteiro", r14: "r14-343de0f90a", bruno: ["r14"] },
  { prova: "v1", chave: "fintech", nicho: "fintech", formato: "carrossel", r14: "r14-b77d13fee1", bruno: ["r14"] },
  { prova: "v3", chave: "erva", nicho: "ecommerce-dtc", formato: "carrossel", r14: "r14-852a4ee421", bruno: ["opus", "sonnet"] },
  { prova: "v3", chave: "saas-print", nicho: "saas-b2b", formato: "print-tweet", r14: "r14-b281c7749c", bruno: ["r14"] },
  { prova: "v3", chave: "saas-roteiro", nicho: "saas-b2b", formato: "roteiro", r14: "r14-343de0f90a", bruno: ["opus"] },
  { prova: "v3", chave: "fintech", nicho: "fintech", formato: "carrossel", r14: "r14-b77d13fee1", bruno: ["sonnet"] },
];

/** Ordem do Bruno nas 10 peças r14: "todas ruins; talvez os melhores são o 9 e o 10" (posições na amostra). */
const R14_MENOS_PIORES = [9, 10];

interface ItemR14 { id: string; nicho: string; formato: string; post?: Peca; roteiro?: Peca }

function itensR14(): ItemR14[] {
  return ler<{ itens: ItemR14[] }>(AMOSTRA_R14).itens;
}

/** A vaga da prova com as versões na ordem exata da página que o Bruno viu (gabarito-v1.json / gabarito-v3.json). */
function vagaDaProva(g: GabaritoProva): VagaComparar {
  const ordem = ler<Record<string, string[]>>(path.join(PROVA, `gabarito-${g.prova}.json`))[g.chave];
  const pasta = g.prova === "v1" ? path.join(PROVA, "v1") : PROVA;
  const r14 = itensR14().find((i) => i.id === g.r14);
  return {
    chave: `${g.prova}-${g.chave}`,
    nicho: g.nicho,
    versoes: ordem.map((quem) => ({
      id: quem,
      // Só o texto, como a página da prova mostrou (sem o que a arte desenha).
      peca: quem === "r14" ? pecaTexto((r14?.post ?? r14?.roteiro ?? {}) as Peca, false) : pecaTexto(ler<{ peca: Peca }>(path.join(pasta, `${g.chave}-${quem}.json`)).peca, false),
    })),
  };
}

function acertou(g: GabaritoProva, escolha: string): boolean {
  return g.bruno.includes(escolha);
}

async function calibrar(o: Record<string, string>) {
  const saidaProvas = path.join(PASTA, "calibracao-provas.json");
  const saidaR14 = path.join(PASTA, "calibracao-r14.json");
  const provas: Record<string, Comparacao> = existsSync(saidaProvas) && !o.refazer ? ler(saidaProvas) : {};
  const r14: Record<string, NotaR15> = existsSync(saidaR14) && !o.refazer ? ler(saidaR14) : {};

  if (o.so !== "r14") {
    for (const g of ESCOLHAS_BRUNO) {
      const v = vagaDaProva(g);
      if (provas[v.chave]) continue;
      try {
        provas[v.chave] = await compararVaga(v);
        writeFileSync(saidaProvas, JSON.stringify(provas, null, 1));
        const c = provas[v.chave];
        console.log(`${v.chave}: juiz ${c.escolha}${c.estavel ? "" : " (instável)"} | Bruno ${g.bruno.join(" e ")} | ${acertou(g, c.escolha) ? "acerto" : "erro"} | médias ${JSON.stringify(c.media)}`);
      } catch (e) {
        console.error(`${v.chave}: falhou`, e instanceof Error ? e.message : e);
      }
    }
  }

  if (o.so !== "provas") {
    const itens = itensR14();
    for (const it of itens) {
      if (r14[it.id]) continue;
      try {
        const peca = pecaTexto((it.post ?? it.roteiro ?? {}) as Peca);
        r14[it.id] = await avaliarPeca(it.nicho, `Formato: ${it.formato}\n${peca}`, laminasNaPasta(ARTES_R14, it.id), it.id);
        writeFileSync(saidaR14, JSON.stringify(r14, null, 1));
        console.log(`${it.id} ${it.formato} ${it.nicho}: ${r14[it.id].nota} | ${r14[it.id].pior_problema}`);
      } catch (e) {
        console.error(`${it.id}: falhou`, e instanceof Error ? e.message : e);
      }
    }
  }

  writeFileSync(path.join(PASTA, "calibracao.md"), relatorio(provas, r14));
  console.log(readFileSync(path.join(PASTA, "calibracao.md"), "utf8"));
  console.log(`gasto do juiz: US$ ${gastoDoJuiz().toFixed(2)}`);
}

function relatorio(provas: Record<string, Comparacao>, r14: Record<string, NotaR15>): string {
  const l: string[] = [`# Calibração do juiz ${VERSAO_JUIZ} (${MODELO_JUIZ}) contra as escolhas do Bruno`, ""];
  l.push("## Provas às cegas (v1 e v3): qual versão ele postaria", "");
  l.push("| Prova | Vaga | Bruno | Juiz | Médias do juiz (0-10) | Estável nas 2 ordens | Acerto |", "|---|---|---|---|---|---|---|");
  let ac = 0, n = 0;
  for (const g of ESCOLHAS_BRUNO) {
    const c = provas[`${g.prova}-${g.chave}`];
    if (!c) continue;
    n++;
    const ok = acertou(g, c.escolha);
    if (ok) ac++;
    const medias = Object.entries(c.media).map(([id, m]) => `${id} ${m.toFixed(1)}`).join(", ");
    l.push(`| ${g.prova} | ${g.chave} | ${g.bruno.join(" e ")} | ${c.escolha}${c.empate_com ? ` (empate com ${c.empate_com})` : ""} | ${medias} | ${c.estavel ? "sim" : "não"} | ${ok ? "sim" : "não"} |`);
  }
  l.push("", `**Acertos: ${ac} de ${n}** (meta: 7 de 8).`, "");
  const itens = itensR14();
  const comNota = itens.map((it, i) => ({ pos: i + 1, it, n: r14[it.id] })).filter((x) => x.n);
  if (comNota.length) {
    const ordenado = [...comNota].sort((a, b) => b.n.nota - a.n.nota);
    const top2 = ordenado.slice(0, 2).map((x) => x.pos);
    const okR14 = R14_MENOS_PIORES.every((p) => top2.includes(p));
    l.push("## As 10 peças r14 (Bruno: \"todas ruins; talvez os melhores são o 9 e o 10\")", "");
    l.push("| Posição na amostra | Formato | Nicho | Nota do juiz | Lugar no juiz | Pior problema (juiz) |", "|---|---|---|---|---|---|");
    for (const x of comNota) {
      const lugar = ordenado.findIndex((y) => y.pos === x.pos) + 1;
      l.push(`| ${x.pos} | ${x.it.formato} | ${x.it.nicho} | ${x.n.nota} | ${lugar}º | ${x.n.pior_problema.replace(/\|/g, "/")} |`);
    }
    const media = comNota.reduce((s, x) => s + x.n.nota, 0) / comNota.length;
    l.push("", `Média do juiz nas r14: ${media.toFixed(1)}. Os dois primeiros do juiz: ${top2.join(" e ")} (${okR14 ? "batem" : "não batem"} com o 9 e o 10 do Bruno). Notas 7 ou mais: ${comNota.filter((x) => x.n.nota >= 7).length}.`);
  }
  return l.join("\n") + "\n";
}

// ---------- Modos genéricos ----------

function args(): Record<string, string> {
  const o: Record<string, string> = {};
  const a = process.argv.slice(3);
  for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : "1";
  return o;
}

async function comparar(o: Record<string, string>) {
  const vagas = ler<VagaComparar[]>(path.resolve(RAIZ, o.vagas));
  const saida = path.join(PASTA, `${o.saida ?? "comparacao"}.json`);
  const feitos: Record<string, Comparacao> = existsSync(saida) && !o.refazer ? ler(saida) : {};
  for (const v of vagas) {
    if (feitos[v.chave]) continue;
    try {
      feitos[v.chave] = await compararVaga(v);
      writeFileSync(saida, JSON.stringify(feitos, null, 1));
      const c = feitos[v.chave];
      console.log(`${v.chave}: ${c.escolha}${c.estavel ? "" : " (instável)"} | ${JSON.stringify(c.media)} | ${c.rodadas[0].porque}`);
    } catch (e) {
      console.error(`${v.chave}: falhou`, e instanceof Error ? e.message : e);
    }
  }
  console.log(`gasto do juiz: US$ ${gastoDoJuiz().toFixed(2)}`);
}

async function avaliar(o: Record<string, string>) {
  const j = ler<{ itens?: ItemR14[] } | ItemR14[]>(path.resolve(RAIZ, o.amostra));
  const itens = (Array.isArray(j) ? j : (j.itens ?? [])).filter((it) => !o.ids || o.ids.split(",").includes(it.id));
  const saida = path.join(PASTA, `${o.saida ?? "avaliacao"}.json`);
  const feitos: Record<string, NotaR15> = existsSync(saida) && !o.refazer ? ler(saida) : {};
  const artes = o.artes ? path.resolve(RAIZ, o.artes) : null;
  for (const it of itens) {
    if (feitos[it.id]) continue;
    try {
      const peca = `Formato: ${it.formato}\n${pecaTexto((it.post ?? it.roteiro ?? {}) as Peca)}`;
      feitos[it.id] = await avaliarPeca(it.nicho, peca, artes ? laminasNaPasta(artes, it.id) : [], it.id);
      writeFileSync(saida, JSON.stringify(feitos, null, 1));
      console.log(`${it.id} ${it.formato}: ${feitos[it.id].nota} | ${feitos[it.id].pior_problema}`);
    } catch (e) {
      console.error(`${it.id}: falhou`, e instanceof Error ? e.message : e);
    }
  }
  console.log(`gasto do juiz: US$ ${gastoDoJuiz().toFixed(2)}`);
}

/**
 * Amostra nova x amostra velha, às cegas, vaga a vaga (texto e arte): `pares` é [[idVelho, idNovo], ...]. Cada par roda
 * nas duas ordens; o resumo diz quantas vagas a nova ganhou.
 */
async function cego(o: Record<string, string>) {
  const ler1 = (arq: string) => {
    const j = ler<{ itens?: ItemR14[] } | ItemR14[]>(path.resolve(RAIZ, arq));
    return new Map((Array.isArray(j) ? j : (j.itens ?? [])).map((it) => [it.id, it]));
  };
  const a = ler1(o.a), b = ler1(o.b);
  const artesA = o["artes-a"] ? path.resolve(RAIZ, o["artes-a"]) : null;
  const artesB = o["artes-b"] ? path.resolve(RAIZ, o["artes-b"]) : null;
  const pares = ler<[string, string][]>(path.resolve(RAIZ, o.pares));
  const saida = path.join(PASTA, `${o.saida ?? "cego"}.json`);
  const feitos: Record<string, Comparacao> = existsSync(saida) && !o.refazer ? ler(saida) : {};
  const versao = (it: ItemR14, artes: string | null) => ({
    id: it.id,
    nicho: it.nicho,
    peca: `Formato: ${it.formato}\n${pecaTexto((it.post ?? it.roteiro ?? {}) as Peca)}`,
    imagens: artes ? laminasNaPasta(artes, it.id) : [],
  });
  for (const [ia, ib] of pares) {
    const chave = `${ia}|${ib}`;
    if (feitos[chave]) continue;
    const x = a.get(ia), y = b.get(ib);
    if (!x || !y) { console.error(`par ${chave}: peça ausente`); continue; }
    try {
      feitos[chave] = await compararVaga({ chave, nicho: y.nicho, versoes: [versao(x, artesA), versao(y, artesB)] });
      writeFileSync(saida, JSON.stringify(feitos, null, 1));
      const c = feitos[chave];
      console.log(`${chave}: ${c.escolha}${c.estavel ? "" : " (instável)"} | ${JSON.stringify(c.media)}`);
    } catch (e) {
      console.error(`${chave}: falhou`, e instanceof Error ? e.message : e);
    }
  }
  const novas = Object.entries(feitos).filter(([k, c]) => c.escolha === k.split("|")[1]).length;
  console.log({ pares: Object.keys(feitos).length, ganha_nova: novas }, `gasto do juiz: US$ ${gastoDoJuiz().toFixed(2)}`);
}

async function principal() {
  mkdirSync(PASTA, { recursive: true });
  const modo = process.argv[2];
  const o = args();
  if (modo === "prompt") return console.log(RUBRICA_R15);
  if (modo === "calibrar") return calibrar(o);
  if (modo === "comparar") return comparar(o);
  if (modo === "avaliar") return avaliar(o);
  if (modo === "cego") return cego(o);
  console.error("modos: prompt | calibrar [--so provas|r14] | comparar --vagas <json> | avaliar --amostra <json> [--artes <pasta>]");
  process.exit(1);
}

if (process.argv[1]?.endsWith("r15-juiz.ts")) {
  principal().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
