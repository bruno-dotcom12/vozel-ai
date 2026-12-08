// Juiz separado da Rodada 14 (docs/rodada-14-motor-viral.md, R3): quem não escreveu a peça dá a nota na régua do
// Bruno, agora VENDO a arte (todas as lâminas) e o viral de origem (as lâminas reais, guardadas em .radar-midia/ ou no
// bucket). Rubrica: a da R10 (scripts/r10-juiz.ts, calibrada nas 156 notas r8b) + o que a R14 mede: fidelidade à forma
// do viral (estrutura, não cor nem fonte, que são da marca de propósito), soa como gente e aderência à empresa.
// Claude Opus 5.5 (decisão do Bruno, 03/10), esforço médio. Custo no custos_ia (prova:r14-juiz). Teto: US$ 6.
//
//   npx tsx --tsconfig tsconfig.json scripts/r14-juiz.ts calibrar            (as 11 notas da r10 + as 4 da r13)
//   npx tsx --tsconfig tsconfig.json scripts/r14-juiz.ts avaliar --amostra <amostra-notas.json> [--ids a,b] [--saida nome]
//   npx tsx --tsconfig tsconfig.json scripts/r14-juiz.ts cego --a <amostra.json> --b <amostra.json> --pares <pares.json>
//   npx tsx --tsconfig tsconfig.json scripts/r14-juiz.ts prompt
// Saídas em data/qualidade/r14/juiz/. As notas do juiz filtram; a nota que decide é a do Bruno.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { ItemNota } from "@/lib/qualidade/notas";
import { paraJuiz, RUBRICA } from "./r10-juiz";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r14/juiz");
const GASTO = path.join(RAIZ, "data/qualidade/r14/gasto-juiz.json");
const MIDIA = path.join(RAIZ, ".radar-midia");
const TETO_USD = 6;
export const MODELO_JUIZ = "claude-opus-5-5";
/** Preço do Opus 5.5 (src/lib/llm/custo.ts): US$ 4 entrada, 20 saída por milhão. */
const PRECO = { entrada: 4, saida: 20, cache: 0.4 };
const LADO_IMG = 640;
const MAX_LAMINAS_VIRAL = 6;
const MAX_LAMINAS_PECA = 10;

/**
 * v1 (rubrica da R10 inteira): correlação 0,26 e erro médio 2,5 nas 14 notas da r10 e r13 — o juiz contava defeitos e
 * ficava entre 4 e 6, enquanto o Bruno é bimodal (8-9 nos carrosséis com história, número e foto; 0 no print que não
 * parece rede social). v2: a lista de defeitos fica como referência, mas a nota sai da impressão geral, como ele faz.
 */
export const VERSAO_JUIZ = "v2";

const COMO_O_BRUNO_DA_NOTA = `## Como o Bruno chega na nota geral (0 a 10): isso manda mais que a lista de defeitos

Ele dá a nota pela IMPRESSÃO GERAL de quem rola o feed, e depois lista ajustes. Defeito pequeno vira comentário, não derruba a nota. Formato que não parece rede social derruba tudo.
- 8 a 9: parece post de Instagram de verdade e dá vontade de parar: carrossel com história (começo, dor, virada) e número em R$, foto do próprio assunto, gancho curto e claro. Ele ainda pede ajustes ("aprofundar a dor", "ligar a lâmina 2 à 3", "pôr R$ no número", "paleta igual em todos") e mesmo assim dá 8 ou 9. Na r10 os carrosséis assim levaram 8, 9, 9, 8.
- 6 a 7: bom, com um problema que ele nota de cara: gancho grande demais ou que não puxa para a legenda, história que começa embaixo e ninguém lê, falta a frase que liga o gancho às dicas.
- 5: tema bom e execução fraca: parede de texto sem grifo, "cara de IA", gancho que entrega a resposta, dor fraca.
- 3 a 4: história que não faz sentido lida por uma pessoa normal, viral mal casado (assunto que ninguém entende), frase inicial confusa.
- 0 a 2: "nunca mais faça esse post": não parece rede social (print de tweet com bloco de texto grande, assinado pela marca, sem foto de pessoa, que não induz a ler a legenda), nada condiz com a realidade.
Formato importa: print de tweet que não parece print de verdade é 0 a 2 mesmo com texto razoável; carrossel bem contado com foto real começa em 8.
"aprovaria": "sim" só com nota 9 ou 10; "pouco" com 6 a 9 quando há ajuste; "refaria" com 5 ou menos.`;

export const RUBRICA_R14 = `${RUBRICA.replace(/\n\nComo o Bruno chega na nota geral[\s\S]*$/, "").replace(/ Ele é exigente: a nota média dele é 4,5 de 10 e nenhum post do estoque passou sem edição\. Seja tão duro quanto ele\./, " Ele é exigente com o que importa (parecer post de verdade, gancho, história, foto) e generoso com ajuste pequeno.")}

${COMO_O_BRUNO_DA_NOTA}

## O que a Rodada 14 mede além disso

O motor agora faz cada post a partir de um viral real do nicho: a regra é ESTRUTURA DO VIRAL + IDENTIDADE DA MARCA. Você recebe as imagens do viral de origem e as da peça.
- fidelidade (0 a 10): a peça tem a FORMA do viral? Compare lâmina a lâmina: composição (texto sobre foto, cartão, número gigante, print, lista...), onde fica o texto e o tamanho dele, caixa alta, peso da letra, grifo (marca-texto, cor, caixa) e onde ele cai, tipo de foto e quem aparece (pessoa, produto, lugar, bastidor), quanto a imagem ocupa, proporção texto e imagem, moldura (aba, rodapé, numeração) e ritmo das lâminas. Também a CONSTRUÇÃO do gancho (tamanho, quem fala, registro: ironia, pergunta direta, "né"). As cores e a fonte são da marca DE PROPÓSITO: não desconte por cor ou fonte diferentes; desconte por estrutura diferente. 10 = parece o mesmo post com outro assunto; 7 = mesma estrutura com diferenças pequenas; 5 = mesmo formato geral, desenho diferente; 2 = só o formato (carrossel) em comum; 0 = nada a ver. Sem viral de origem: null.
- humano (0 a 10): o Bruno, na r13, repetiu em todas: "a frase inicial nem faz sentido, tenta ler como uma pessoa normal"; "voz humanizada, que dê para entender lendo de uma vez só, frases fáceis de ler"; "não está conectando com o interlocutor". Leia o gancho e cada lâmina como alguém de fora, uma vez só. Derruba: frase que só se entende na segunda leitura, jargão sem explicação, frase de efeito ou moral no fim, "não é X, é Y" e variações, trio de adjetivos, pergunta de ponte em toda lâmina, chamada robótica ou dupla, tom de palestra ou de anúncio, a marca dizendo "meu cunhado" (quem fala tem que assinar). Sobe: o founder falando como fala, frases curtas, palavra do dia a dia, caso concreto da empresa com número em R$, fala com quem lê.
- aderencia (0 a 10): o post é DESTA empresa (produto, público, fatos)? Nada inventado (parente, cliente, número que a empresa não tem), canal certo, assunto que faz sentido para quem segue.
- Roteiro de Reels (régua de AgriciDaniel/claude-shorts, MIT, como peso da nota): gancho dos 3 primeiros segundos 30%, entende-se sem contexto 25%, emoção 20%, valor para quem assiste 15%, fecho que paga a promessa 10%. Se o viral de origem tem a fala transcrita, compare a construção do roteiro com ela (abertura, viradas, duração).
- Imagem: foto de IA genérica, natureza morta escura na cor da marca e "cara de banco de imagem" contam pouco; foto do próprio assunto, gente, bastidor e print realista contam muito. Print de tweet tem que parecer print de verdade (foto, nome e @ de uma pessoa, fundo puro, texto curto com cadência de celular, sem hashtag).

Responda só com JSON, sem nada fora dele, nesta ordem:
{"comentario": "2 a 3 frases secas no jeito do Bruno: o que funciona, o que derruba, a correção principal",
 "checagens": {"gancho_curto_com_tensao": true, "item_salvavel": true, "elemento_visual": true, "canal_certo": true, "sem_formula_repetida": true, "promessa_cumprida": true, "sem_erro_factual": true, "sem_bug": true, "forma_do_viral": true, "le_de_uma_vez": true},
 "fidelidade": 0, "humano": 0, "aderencia": 0,
 "gancho": 1, "salvaria": 1, "mandaria": 1, "voz": 1, "nota": 0, "aprovaria": "refaria",
 "pior_problema": "o defeito que mais derruba, em uma frase",
 "refazer": "a instrução GERAL para refazer (princípio, não frase pronta), em até 2 frases"}`;

export interface NotaJuizR14 {
  comentario: string;
  checagens: Record<string, boolean | null>;
  fidelidade: number | null;
  humano: number;
  aderencia: number;
  gancho: number;
  salvaria: number;
  mandaria: number;
  voz: number;
  nota: number;
  aprovaria: "sim" | "pouco" | "refaria";
  pior_problema: string;
  refazer: string;
}

// ---------- Imagens ----------

type Img = { media_type: "image/jpeg"; data: string };

async function paraJpeg(arquivo: string): Promise<Img> {
  const sharp = (await import("sharp")).default;
  const buf = await sharp(readFileSync(arquivo)).resize(LADO_IMG, LADO_IMG, { fit: "inside" }).jpeg({ quality: 78 }).toBuffer();
  return { media_type: "image/jpeg", data: buf.toString("base64") };
}

/** Distribui `max` escolhas ao longo da lista (capa, meio e fim sempre entram). */
function espalhar<T>(xs: T[], max: number): T[] {
  if (xs.length <= max) return xs;
  return Array.from({ length: max }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (max - 1))]);
}

const numLamina = (f: string) => Number(/-s(\d+)\.png$/.exec(f)?.[1] ?? /l(\d+)\./.exec(f)?.[1] ?? 0);

/** As lâminas da peça: data/qualidade/<qualquer>/artes/<id>-s<n>.png (a mais recente quando há várias). */
export function laminasDaPeca(id: string): string[] {
  const achados: string[] = [];
  const andar = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) andar(p);
      else if (e.name.startsWith(`${id}-s`) && e.name.endsWith(".png") && path.basename(dir) === "artes") achados.push(p);
    }
  };
  andar(path.join(RAIZ, "data/qualidade"));
  // A mesma peça pode estar em várias versões da amostra (amostra, amostra-v2, amostra-v3): fica a pasta mais nova.
  const pastas = [...new Set(achados.map((f) => path.dirname(f)))].sort();
  const pasta = pastas[pastas.length - 1];
  return achados.filter((f) => path.dirname(f) === pasta).sort((a, b) => numLamina(a) - numLamina(b));
}

/** As lâminas do viral guardadas localmente (.radar-midia/<nicho>/<id>/l*.jpg ou capa). */
export function laminasDoViral(nicho: string, id: string): string[] {
  const dir = path.join(MIDIA, nicho, id);
  if (!existsSync(dir)) return [];
  const fs = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/.test(f));
  const laminas = fs.filter((f) => /^l\d+\./.test(f)).sort((a, b) => numLamina(a) - numLamina(b));
  return (laminas.length ? laminas : fs.filter((f) => f.startsWith("capa"))).map((f) => path.join(dir, f));
}

// ---------- A peça como o juiz recebe ----------

type Bloco = { type: "text"; text: string } | { type: "image"; source: { type: "base64" } & Img };

function viralDo(item: ItemNota) {
  const p = item.post as (ItemNota["post"] & { viral_origem?: { id: string; nicho: string; video?: { transcricao?: string } } }) | undefined;
  const r = item.roteiro as (ItemNota["roteiro"] & { viral_origem?: { id: string; nicho: string; video?: { transcricao?: string } } }) | undefined;
  const a = item.arte?.post as { viral_origem?: { id: string; nicho: string; video?: { transcricao?: string } } } | undefined;
  return p?.viral_origem ?? r?.viral_origem ?? a?.viral_origem ?? null;
}

async function blocosDaPeca(item: ItemNota, rotulo: string): Promise<Bloco[]> {
  const out: Bloco[] = [{ type: "text", text: `## ${rotulo}\n${paraJuiz(item)}` }];
  const v = viralDo(item);
  if (v) {
    const lam = espalhar(laminasDoViral(v.nicho, v.id), MAX_LAMINAS_VIRAL);
    out.push({ type: "text", text: `### Viral de origem de ${rotulo} (${lam.length} lâmina(s) mostradas, nicho ${v.nicho})${v.video?.transcricao ? `\nFala do vídeo viral: "${v.video.transcricao.slice(0, 1500)}"` : ""}` });
    for (const f of lam) out.push({ type: "image", source: { type: "base64", ...(await paraJpeg(f)) } });
  } else out.push({ type: "text", text: `### ${rotulo} não tem viral de origem: fidelidade = null.` });
  const pec = espalhar(laminasDaPeca(item.id), MAX_LAMINAS_PECA);
  out.push({ type: "text", text: pec.length ? `### Arte de ${rotulo} (${pec.length} lâmina(s), na ordem)` : `### ${rotulo} não tem arte (roteiro ou arte não gerada).` });
  for (const f of pec) out.push({ type: "image", source: { type: "base64", ...(await paraJpeg(f)) } });
  return out;
}

// ---------- A chamada ----------

async function validar(v: unknown): Promise<NotaJuizR14> {
  const { z } = await import("zod");
  const n15 = z.coerce.number().int().min(1).max(5);
  const n010 = z.coerce.number().min(0).max(10);
  return z
    .object({
      comentario: z.string().default(""),
      checagens: z.record(z.string(), z.boolean().nullable()).default({}),
      fidelidade: n010.nullable().default(null),
      humano: n010,
      aderencia: n010,
      gancho: n15,
      salvaria: n15,
      mandaria: n15,
      voz: n15,
      nota: n010,
      aprovaria: z.enum(["sim", "pouco", "refaria"]),
      pior_problema: z.string().default(""),
      refazer: z.string().default(""),
    })
    .parse(v);
}

function gastoAtual(): number {
  return existsSync(GASTO) ? (JSON.parse(readFileSync(GASTO, "utf8")) as { usd: number }).usd : 0;
}
function somarGasto(usd: number) {
  mkdirSync(path.dirname(GASTO), { recursive: true });
  writeFileSync(GASTO, JSON.stringify({ usd: gastoAtual() + usd, atualizado: new Date().toISOString() }, null, 2));
}

let cliente: import("@anthropic-ai/sdk").default | null = null;

async function chamar(conteudo: Bloco[], pedidoFinal: string, maxTokens: number): Promise<{ texto: string; usd: number }> {
  if (gastoAtual() >= TETO_USD) throw new Error(`Teto do juiz (US$ ${TETO_USD}) atingido.`);
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { linhaUso, BETA_FALLBACK } = await import("@/lib/llm");
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error("Sem ANTHROPIC_API_KEY.");
  cliente ??= new Anthropic({ apiKey: chave, timeout: 180_000, maxRetries: 2, defaultHeaders: { "anthropic-beta": BETA_FALLBACK } });
  const pedido = {
    model: MODELO_JUIZ,
    max_tokens: maxTokens,
    system: [{ type: "text" as const, text: RUBRICA_R14, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: [...conteudo, { type: "text" as const, text: pedidoFinal }] }],
    output_config: { effort: "medium" },
  };
  const t0 = Date.now();
  const msg = await cliente.messages.create(pedido as unknown as import("@anthropic-ai/sdk").default.MessageCreateParamsNonStreaming);
  registrarLinhaIa(linhaUso(msg.model || MODELO_JUIZ, "juiz-r14", msg.usage, Date.now() - t0));
  const u = msg.usage as { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  const usd =
    ((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25) * PRECO.entrada + (u.cache_read_input_tokens ?? 0) * PRECO.cache + u.output_tokens * PRECO.saida) / 1e6;
  somarGasto(usd);
  return { texto: msg.content.map((b) => (b.type === "text" ? b.text : "")).join(""), usd };
}

/** Uma nota do juiz para uma peça (com o viral dela). */
export async function julgarPeca(item: ItemNota, tentativa = 0): Promise<NotaJuizR14 & { usd: number }> {
  const { extrairJson } = await import("@/lib/engine/schema");
  const r = await chamar(await blocosDaPeca(item, "A peça"), "Avalie a peça (com o viral de origem dela). Só o JSON.", 1600);
  try {
    return { ...(await validar(extrairJson(r.texto))), usd: r.usd };
  } catch (e) {
    if (tentativa > 0) throw e;
    return julgarPeca(item, tentativa + 1);
  }
}

/** Duas peças do mesmo espaço da pauta, às cegas (o juiz não sabe qual é a nova): nota das duas e a preferida. */
export async function julgarPar(x: ItemNota, y: ItemNota, semente: string): Promise<{ a: NotaJuizR14; b: NotaJuizR14; prefere: "A" | "B" | "empate"; porque: string; ordem: [string, string]; usd: number }> {
  const { extrairJson } = await import("@/lib/engine/schema");
  const troca = createHash("sha1").update(semente).digest()[0] % 2 === 1;
  const [pa, pb] = troca ? [y, x] : [x, y];
  const conteudo = [...(await blocosDaPeca(pa, "Peça A")), ...(await blocosDaPeca(pb, "Peça B"))];
  const r = await chamar(
    conteudo,
    'Avalie as duas peças, cada uma contra o viral de origem DELA, e diga qual o Bruno postaria. Só o JSON: {"a": {...mesmo formato de uma nota...}, "b": {...}, "prefere": "A" | "B" | "empate", "porque": "uma frase"}',
    3200,
  );
  const bruto = extrairJson(r.texto) as { a: unknown; b: unknown; prefere?: string; porque?: string };
  return {
    a: await validar(bruto.a),
    b: await validar(bruto.b),
    prefere: bruto.prefere === "A" || bruto.prefere === "B" ? bruto.prefere : "empate",
    porque: String(bruto.porque ?? ""),
    ordem: [pa.id, pb.id],
    usd: r.usd,
  };
}

// ---------- Modos ----------

function args(): Record<string, string> {
  const o: Record<string, string> = {};
  const a = process.argv.slice(3);
  for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : "1";
  return o;
}

function lerItens(arquivo: string): ItemNota[] {
  const j = JSON.parse(readFileSync(path.resolve(RAIZ, arquivo), "utf8")) as { itens?: ItemNota[] } | ItemNota[];
  return Array.isArray(j) ? j : (j.itens ?? []);
}

function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

async function calibrar() {
  // Notas do Bruno com a peça (coluna item), lidas pela service role no começo da rodada.
  const arq = path.join(PASTA, "notas-bruno-r10-r13.json");
  if (!existsSync(arq)) throw new Error(`Falta ${arq} (as 11 notas da r10 + 4 da r13, exportadas de notas_posts).`);
  const notas = JSON.parse(readFileSync(arq, "utf8")) as { item_id: string; nota: number; aprovaria: string; item: ItemNota; amostra_versao: string }[];
  const saida = path.join(PASTA, "calibracao.json");
  const feitos: Record<string, NotaJuizR14 & { usd: number }> = existsSync(saida) ? JSON.parse(readFileSync(saida, "utf8")) : {};
  for (const n of notas) {
    if (feitos[n.item_id]) continue;
    try {
      feitos[n.item_id] = await julgarPeca(n.item);
      writeFileSync(saida, JSON.stringify(feitos, null, 2));
      console.log(`${n.item_id}: Bruno ${n.nota} x juiz ${feitos[n.item_id].nota} (fidelidade ${feitos[n.item_id].fidelidade ?? "-"}, humano ${feitos[n.item_id].humano})`);
    } catch (e) {
      console.error(`${n.item_id}: falhou`, e instanceof Error ? e.message : e);
    }
  }
  const pares = notas.filter((n) => feitos[n.item_id]);
  const b = pares.map((n) => n.nota);
  const j = pares.map((n) => feitos[n.item_id].nota);
  const erro = pares.reduce((s, n) => s + Math.abs(n.nota - feitos[n.item_id].nota), 0) / pares.length;
  const resumo = { n: pares.length, erro_medio: Number(erro.toFixed(2)), correlacao: Number(pearson(b, j).toFixed(2)), media_bruno: b.reduce((s, v) => s + v, 0) / b.length, media_juiz: j.reduce((s, v) => s + v, 0) / j.length };
  writeFileSync(path.join(PASTA, "calibracao-resumo.json"), JSON.stringify(resumo, null, 2));
  console.log(resumo, `gasto do juiz: US$ ${gastoAtual().toFixed(2)}`);
}

async function avaliar(o: Record<string, string>) {
  const itens = lerItens(o.amostra).filter((it) => !o.ids || o.ids.split(",").includes(it.id));
  const saida = path.join(PASTA, `${o.saida ?? "avaliacao"}.json`);
  const feitos: Record<string, NotaJuizR14 & { usd: number }> = existsSync(saida) && !o.refazer ? JSON.parse(readFileSync(saida, "utf8")) : {};
  for (const it of itens) {
    if (feitos[it.id]) continue;
    try {
      feitos[it.id] = await julgarPeca(it);
      writeFileSync(saida, JSON.stringify(feitos, null, 2));
      const n = feitos[it.id];
      console.log(`${it.id} ${it.formato}: nota ${n.nota} | fidelidade ${n.fidelidade ?? "-"} | humano ${n.humano} | aderência ${n.aderencia} | ${n.pior_problema}`);
    } catch (e) {
      console.error(`${it.id}: falhou`, e instanceof Error ? e.message : e);
    }
  }
  const ns = Object.values(feitos);
  const media = (k: keyof NotaJuizR14) => {
    const v = ns.map((n) => n[k]).filter((x): x is number => typeof x === "number");
    return v.length ? Number((v.reduce((s, x) => s + x, 0) / v.length).toFixed(2)) : null;
  };
  console.log({ n: ns.length, nota: media("nota"), fidelidade: media("fidelidade"), humano: media("humano"), aderencia: media("aderencia"), salvaria: media("salvaria"), abaixo_de_7: ns.filter((n) => n.nota < 7).length }, `gasto do juiz: US$ ${gastoAtual().toFixed(2)}`);
}

async function cego(o: Record<string, string>) {
  const a = new Map(lerItens(o.a).map((it) => [it.id, it]));
  const b = new Map(lerItens(o.b).map((it) => [it.id, it]));
  const pares = JSON.parse(readFileSync(path.resolve(RAIZ, o.pares), "utf8")) as [string, string][];
  const saida = path.join(PASTA, `${o.saida ?? "cego"}.json`);
  const feitos: Record<string, Awaited<ReturnType<typeof julgarPar>>> = existsSync(saida) ? JSON.parse(readFileSync(saida, "utf8")) : {};
  for (const [ia, ib] of pares) {
    const chave = `${ia}|${ib}`;
    if (feitos[chave]) continue;
    const x = a.get(ia), y = b.get(ib);
    if (!x || !y) { console.error(`par ${chave}: peça ausente`); continue; }
    try {
      feitos[chave] = await julgarPar(x, y, chave);
      writeFileSync(saida, JSON.stringify(feitos, null, 2));
      const f = feitos[chave];
      const novaE = f.ordem[0] === ib ? "A" : "B";
      console.log(`${chave}: prefere ${f.prefere} (a nova era ${novaE}) | A ${f.a.nota} B ${f.b.nota} | ${f.porque}`);
    } catch (e) {
      console.error(`${chave}: falhou`, e instanceof Error ? e.message : e);
    }
  }
  let nova = 0, velha = 0, emp = 0;
  for (const [chave, f] of Object.entries(feitos)) {
    const ib = chave.split("|")[1];
    const novaE = f.ordem[0] === ib ? "A" : "B";
    if (f.prefere === "empate") emp++;
    else if (f.prefere === novaE) nova++;
    else velha++;
  }
  console.log({ pares: Object.keys(feitos).length, prefere_nova: nova, prefere_r13: velha, empate: emp }, `gasto do juiz: US$ ${gastoAtual().toFixed(2)}`);
}

async function principal() {
  mkdirSync(PASTA, { recursive: true });
  const modo = process.argv[2];
  if (modo === "prompt") return console.log(RUBRICA_R14);
  if (modo === "calibrar") return calibrar();
  if (modo === "avaliar") return avaliar(args());
  if (modo === "cego") return cego(args());
  console.error("modos: calibrar | avaliar --amostra <json> | cego --a <json> --b <json> --pares <json> | prompt");
  process.exit(1);
}

if (process.argv[1]?.endsWith("r14-juiz.ts")) {
  principal().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
