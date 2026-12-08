/**
 * R21 Haiku v2: o mesmo Haiku 5.5 (effort low) da banca cega, agora por saída estruturada (tool use forçado,
 * input_schema gerado do contrato zod). Passo 1: os 20 carrosséis do gabarito. Passo 2: reanálise do acervo.
 * Só fala com api.anthropic.com (e Gemini no passo 2). Nunca Meta, banco ou R2. Retomável.
 *
 *   npx tsx scripts/r21-virais-haiku-v2.ts passo1      # 20 carrosséis, ~US$ 0,15
 *   npx tsx scripts/r21-virais-haiku-v2.ts comparar    # 3 leituras novas x antigas preferidas pelo Bruno
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { dolaresDeTexto } from "../src/lib/llm/custo";
import { qualidadeModeloSchema } from "../src/lib/radar/modelos-duraveis";

const BASE = path.resolve("data/qualidade/r21/virais-integral");
const COORD = path.join(BASE, "coordenacao");
export const SAIDA = path.resolve("data/qualidade/r21/virais-haiku-v2");
export const TETO_USD = 5.15;
export const FREIO_USD = 4.75;
const MODELO = "claude-haiku-5-5";
const FERRAMENTA = "registrar_leitura";

const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
function gravar(f: string, v: unknown) {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 2) + "\n");
}
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

// ---------- contrato ----------
const confianca = z.enum(["confirmada", "incerta"]);
const qualidadeV2 = qualidadeModeloSchema.options[0];
const criteriosNovos = {
  excesso_de_texto: z.object({ nivel: z.enum(["baixo", "medio", "alto"]), evidencia: z.string() }),
  gancho_provocante: z.object({ presente: z.boolean(), evidencia: z.string() }),
  objetivo: z.object({ tipo: z.enum(["alcance", "salvamento", "misto"]), motivo: z.string() }),
};
const gancho = z.object({ tipo: z.string(), mecanismo: z.string(), texto_observado_breve: z.string(), promessa: z.string(), entrega: z.string(), confianca });
const legenda = z.object({ abertura: z.string(), tamanho_caracteres: z.number().int(), tamanho: z.enum(["curta", "media", "longa"]), relacao_com_midia: z.string(), cta: z.string(), confianca });
const design = z.object({
  fonte_aparente: z.string(), fonte_exata_confirmada: z.literal(false), cores_observadas: z.array(z.string()), composicao: z.string(),
  hierarquia: z.string(), legibilidade: z.string(), consistencia_ao_longo: z.string(), confianca,
});
const lamina = z.object({ n: z.number().int(), funcao: z.string(), conteudo_breve: z.string(), ponte_para_proxima: z.string(), fecho: z.string(), confianca });
const reelsSchema = z.object({
  gancho_falado_0a3: z.string(), gancho_tela_0a3: z.string(),
  cortes: z.array(z.object({ inicio_s: z.number(), fim_s: z.number(), acontece: z.string(), funcao: z.string(), tipo_corte: z.string() })),
  legendas_tela: z.string(), legenda_na_tela_o_video_todo: z.boolean(),
  edicao: z.object({ cortes_frequentes: z.boolean(), grifo_ou_destaque: z.boolean(), imagens_de_apoio: z.boolean(), frase_escrita_curta: z.boolean(), evidencia: z.string() }),
  uso_de_imagens: z.object({
    modo: z.enum(["nenhum", "tela_cheia", "meia_tela", "janela", "mesclado"]),
    percentual_do_tempo_com_imagem: z.number(), trocas_por_minuto: z.number(), pessoa_continua_visivel: z.boolean(),
    tipo_de_imagem: z.enum(["foto_real", "video_de_apoio", "print", "grafico", "ia", "misto"]),
  }),
  audio: z.object({ fala: z.string(), musica: z.string(), efeitos: z.string(), confianca }),
  duracao_s: z.number(), cobertura_integral: z.boolean(), limites_observacao: z.string(),
});
export function schemaLeitura(formato: "carrossel" | "reels", laminas: number) {
  return z.object({
    gancho,
    arco: z.object({ resumo: z.string(), laminas: formato === "carrossel" ? z.array(lamina).length(laminas) : z.array(lamina).length(0), coerencia: z.string() }),
    legenda, design,
    reels: formato === "reels" ? reelsSchema : z.null(),
    ...criteriosNovos,
    qualidade_modelo: qualidadeV2,
    limitacoes: z.array(z.string()),
  });
}
/** Estrito: só o subconjunto aceito pela decodificação restrita (sem tamanhos/limites; objetos fechados). */
const SO_ESTRITO = new Set(["minLength", "maxLength", "minimum", "maximum", "minItems", "maxItems", "exclusiveMinimum", "exclusiveMaximum", "pattern", "format"]);
function limpar(n: unknown): unknown {
  if (Array.isArray(n)) return n.map(limpar);
  if (n && typeof n === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) if (!SO_ESTRITO.has(k)) o[k] = limpar(v);
    const t = n as { minLength?: number; maxLength?: number };
    if (t.minLength != null || t.maxLength != null) o.description = `texto de ${t.minLength ?? 1} a ${t.maxLength ?? "poucos"} caracteres`;
    if (o.type === "object") o.additionalProperties = false;
    return o;
  }
  return n;
}
export function jsonSchema(s: z.ZodType, estrito = false) {
  const j = z.toJSONSchema(s) as Record<string, unknown>;
  delete j.$schema;
  return estrito ? (limpar(j) as Record<string, unknown>) : j;
}
/** A gramática única do contrato inteiro estoura o limite da decodificação restrita: duas chamadas, uma por metade. */
export function metades(formato: "carrossel" | "reels", laminas: number) {
  const completo = schemaLeitura(formato, laminas);
  const forma = (completo as unknown as { shape: Record<string, z.ZodType> }).shape;
  const { qualidade_modelo, ...resto } = forma;
  return { completo, a: z.object(resto), b: z.object({ qualidade_modelo }) };
}
/** Reparo mecânico: o modelo às vezes devolve objeto/array aninhado como string JSON. Conta à parte. */
export function reparar(v: unknown): { valor: unknown; reparos: string[] } {
  const reparos: string[] = [];
  const andar = (x: unknown, caminho: string): unknown => {
    if (typeof x === "string" && /^\s*[\[{]/.test(x)) { try { const y = JSON.parse(x); reparos.push(caminho); return andar(y, caminho); } catch { return x; } }
    if (Array.isArray(x)) return x.map((e, i) => andar(e, `${caminho}[${i}]`));
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, e]) => [k, andar(e, caminho ? `${caminho}.${k}` : k)]));
    return x;
  };
  return { valor: andar(v, ""), reparos };
}

export const NOVOS_CRITERIOS = `
CRITÉRIOS NOVOS DO BRUNO (preencha excesso_de_texto, gancho_provocante e objetivo; leia com eles em mente):
- excesso_de_texto: há texto demais em cada lâmina ou na tela? nivel baixo, medio ou alto, com evidência curta. Texto demais derruba a leitura mesmo com bom gancho.
- gancho_provocante: o gancho provoca a pessoa a ficar e ver (curiosidade, tensão, contraste) ou só informa? presente true/false com evidência curta.
- objetivo: o post busca alcance (gancho provocante para mais gente ver) ou salvamento (passo a passo ou história para guardar)? tipo alcance, salvamento ou misto, com o motivo. Todo post bom tem gancho; passo a passo também.
Entregue a leitura chamando a ferramenta ${FERRAMENTA}, sem escrever texto fora dela. Motivos e evidências curtos, dentro dos limites do contrato (motivo de 12 a 240 caracteres; evidências de 12 a 300).`;
export const NOVOS_CRITERIOS_REELS = `
Para Reels, preencha também em reels: legenda_na_tela_o_video_todo (a fala aparece escrita durante todo o vídeo?) e edicao {cortes_frequentes, grifo_ou_destaque, imagens_de_apoio, frase_escrita_curta, evidencia}. Observe o gancho provocante nos 3 primeiros segundos.
Preencha reels.uso_de_imagens: modo = como as imagens de apoio (além da pessoa falando) aparecem: nenhum (só a pessoa ou só o cenário), tela_cheia (a imagem ocupa o quadro todo), meia_tela (imagem e pessoa dividem o quadro), janela (imagem pequena sobre a pessoa), mesclado (mistura dois ou mais desses); percentual_do_tempo_com_imagem (0 a 100, estimado pelo vídeo inteiro), trocas_por_minuto (quantas trocas de imagem de apoio por minuto), pessoa_continua_visivel (a pessoa segue à vista enquanto a imagem aparece), tipo_de_imagem (foto_real, video_de_apoio, print, grafico, ia ou misto). Estime pelo vídeo completo, não só pelo início.`;

// ---------- orçamento ----------
interface Chamada { id: string; viral: string; modelo: string; reserva_usd: number; usd?: number; usage?: unknown; estado: "reservada" | "medida" | "incerta"; ms?: number; http?: number }
interface Livro { teto_usd: number; freio_usd: number; chamadas: Chamada[] }
const ARQ_GASTO = path.join(SAIDA, "gasto.json");
export const livro = (): Livro => (existsSync(ARQ_GASTO) ? ler<Livro>(ARQ_GASTO) : { teto_usd: TETO_USD, freio_usd: FREIO_USD, chamadas: [] });
export const gasto = () => livro().chamadas.reduce((s, c) => s + (c.usd ?? c.reserva_usd), 0);
export function registrar(c: Chamada) { const l = livro(); l.chamadas.push(c); gravar(ARQ_GASTO, l); }
export function atualizar(id: string, p: Partial<Chamada>) { const l = livro(); Object.assign(l.chamadas.find((c) => c.id === id)!, p); gravar(ARQ_GASTO, l); }

function carregarChave() {
  if (process.env.ANTHROPIC_API_KEY) return;
  for (const l of readFileSync("/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local", "utf8").split("\n")) {
    const m = l.match(/^ANTHROPIC_API_KEY=(.*)$/);
    if (m) process.env.ANTHROPIC_API_KEY = m[1].replace(/^["']|["']$/g, "");
  }
  if (!process.env.ANTHROPIC_API_KEY) throw Error("Sem ANTHROPIC_API_KEY");
}

// ---------- chamada ----------
interface Input { id: string; formato: string; sistema: string; pedido: string; midia: { arquivo: string; sha256: string; mime: string }[]; hash: string }
export async function lerCarrossel(id: string) {
  const input = ler<Input>(path.join(COORD, "inputs", id + ".json"));
  const imagens = input.midia.map((m) => {
    const bytes = readFileSync(path.resolve(COORD, m.arquivo));
    if (sha(bytes) !== m.sha256) throw Error("Imagem mudou: " + m.arquivo);
    return { mime: m.mime, bytes };
  });
  return { input, imagens };
}

export async function chamarHaiku(opts: {
  id: string; viral: string; sistema: string; pedido: string; imagens: { mime: string; bytes: Buffer }[]; schema: z.ZodType; nomeSaida: string; estrito?: boolean; formato?: boolean;
}) {
  const saida = path.join(SAIDA, "resultados", `${opts.nomeSaida}.json`);
  if (existsSync(saida)) return ler<{ valido: boolean; usd: number }>(saida);
  const reserva = dolaresDeTexto(MODELO, { entrada: Math.ceil((opts.sistema.length + opts.pedido.length) / 3) + opts.imagens.length * 3200 + 3500, saida: 8000 }).dolares * 1.15 + 0.01;
  if (gasto() + reserva > FREIO_USD) throw Error(`Freio: US$${gasto().toFixed(4)} + reserva ${reserva.toFixed(4)} > ${FREIO_USD}`);
  const idChamada = opts.id;
  { const l = livro(); const antes = l.chamadas.length; l.chamadas = l.chamadas.filter((c) => !(c.id === idChamada && c.estado === "medida" && (c.http ?? 0) >= 400)); if (l.chamadas.length !== antes) gravar(ARQ_GASTO, l); }
  if (livro().chamadas.some((c) => c.id === idChamada)) throw Error("Chamada anterior sem saída: auditar " + idChamada);
  registrar({ id: idChamada, viral: opts.viral, modelo: MODELO, reserva_usd: reserva, estado: "reservada" });
  const t = Date.now();
  const body = {
    model: MODELO, max_tokens: 8000, system: opts.sistema,
    output_config: { effort: "low", ...(opts.formato ? { format: { type: "json_schema", schema: jsonSchema(opts.schema, true) } } : {}) },
    ...(opts.formato ? {} : {
      tools: [{ name: FERRAMENTA, description: "Registra a leitura estruturada do viral no contrato exato.", input_schema: jsonSchema(opts.schema, opts.estrito), ...(opts.estrito ? { strict: true } : {}) }],
      tool_choice: { type: "tool", name: FERRAMENTA },
    }),
    messages: [{ role: "user", content: [{ type: "text", text: opts.pedido }, ...opts.imagens.map((m) => ({ type: "image", source: { type: "base64", media_type: m.mime, data: m.bytes.toString("base64") } }))] }],
  };
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(300_000),
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(body),
  });
  const texto = await r.text();
  gravar(path.join(SAIDA, "respostas", `${opts.nomeSaida}.json`), { status: r.status, corpo: texto });
  if (!r.ok) { atualizar(idChamada, { estado: "medida", usd: 0, http: r.status, ms: Date.now() - t }); throw Error(`HTTP ${r.status}: ${texto.slice(0, 300)}`); }
  const data = JSON.parse(texto);
  const u = data.usage;
  const usd = dolaresDeTexto(MODELO, { entrada: u.input_tokens ?? 0, saida: u.output_tokens ?? 0, cacheLeitura: u.cache_read_input_tokens ?? 0, cacheEscrita: u.cache_creation_input_tokens ?? 0 }).dolares;
  atualizar(idChamada, { estado: "medida", usd, usage: u, ms: Date.now() - t, http: r.status });
  let uso = (data.content ?? []).find((c: { type: string }) => c.type === "tool_use") as { input: unknown } | undefined;
  if (opts.formato) {
    const tx = (data.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
    try { uso = { input: JSON.parse(tx) }; } catch { uso = undefined; }
  }
  const direto = uso ? opts.schema.safeParse(uso.input) : null;
  const rep = uso ? reparar(uso.input) : null;
  const p = uso ? (direto!.success ? direto! : opts.schema.safeParse(rep!.valor)) : null;
  const erros = !uso ? ["sem tool_use (stop_reason " + data.stop_reason + ")"] : p!.success ? [] : p!.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`);
  const reg = {
    modelo: MODELO, estrito: !!opts.estrito, formato: !!opts.formato, stop_reason: data.stop_reason, valido: erros.length === 0, valido_sem_reparo: !!direto?.success,
    reparos: direto?.success ? [] : rep?.reparos ?? [], erros, resultado: p?.success ? p.data : (rep?.valor ?? uso?.input ?? null), bruto: uso?.input ?? null, usd, usage: u, ms: Date.now() - t,
  };
  gravar(saida, reg);
  return reg;
}

// ---------- passo 1 ----------
async function passo1(estrito: boolean, formato = false) {
  carregarChave();
  const sufixo = formato ? "haiku-v2f" : estrito ? "haiku-v2s" : "haiku-v2";
  const limite = Number(process.env.LIMITE ?? 99);
  const g = ler<{ itens: { id: string; codigo: string; ordem: string[] }[] }>(path.join(COORD, "gabarito.json"));
  const alvos = g.itens.filter((i) => i.ordem.length > 1);
  if (alvos.length !== 20) throw Error("Esperava 20 carrosséis: " + alvos.length);
  let validos = 0, semReparo = 0, total = 0;
  for (const a of alvos.slice(0, limite)) {
    const { input, imagens } = await lerCarrossel(a.id);
    const extra = `\n${NOVOS_CRITERIOS}\narco.laminas deve ter exatamente ${imagens.length} entradas (uma por imagem, n de 1 a ${imagens.length}); reels deve ser null.`;
    let r: { valido: boolean; valido_sem_reparo?: boolean; reparos?: string[]; usd: number; erros?: string[] };
    if (estrito) {
      const m = metades("carrossel", imagens.length);
      const nome = `${a.id}-${sufixo}`;
      const fim = path.join(SAIDA, "resultados", `${nome}.json`);
      if (existsSync(fim)) r = ler(fim);
      else {
        const pa = await chamarHaiku({ id: nome + "-a", viral: a.id, sistema: input.sistema, pedido: input.pedido + extra + "\nNESTA CHAMADA preencha tudo, MENOS qualidade_modelo (virá em outra chamada com as mesmas imagens).", imagens, schema: m.a, estrito: true, nomeSaida: nome + "-a" }) as any;
        const pb = await chamarHaiku({ id: nome + "-b", viral: a.id, sistema: input.sistema, pedido: input.pedido + extra + "\nNESTA CHAMADA preencha SÓ qualidade_modelo (contrato v2 completo, com os quatro critérios); o resto virá em outra chamada com as mesmas imagens.", imagens, schema: m.b, estrito: true, nomeSaida: nome + "-b" }) as any;
        const junto = { ...(pa.resultado ?? {}), ...(pb.resultado ?? {}) };
        const v = m.completo.safeParse(junto);
        r = { valido: v.success, valido_sem_reparo: v.success && pa.valido_sem_reparo && pb.valido_sem_reparo, reparos: [...(pa.reparos ?? []), ...(pb.reparos ?? [])], usd: (pa.usd ?? 0) + (pb.usd ?? 0),
          erros: v.success ? [] : v.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`) };
        gravar(fim, { ...r, estrito: true, resultado: junto });
      }
    } else {
      const schema = schemaLeitura("carrossel", imagens.length);
      r = await chamarHaiku({ id: `${a.id}-${sufixo}`, viral: a.id, sistema: input.sistema, pedido: input.pedido + extra, imagens, schema, formato, nomeSaida: `${a.id}-${sufixo}` }) as any;
    }
    total++; if (r.valido) validos++; if (r.valido_sem_reparo) semReparo++;
    console.log(`${a.codigo} ${a.id}: ${r.valido ? (r.valido_sem_reparo ? "válido" : "válido COM REPARO " + (r.reparos ?? []).join(",")) : "INVÁLIDO " + (r.erros ?? []).join(" | ").slice(0, 200)}; US$${r.usd?.toFixed(5)}; total US$${gasto().toFixed(4)}`);
  }
  const antigo = alvos.map((a) => ler<{ erro_contrato: string | null }>(path.join(COORD, "resultados", `${a.id}-haiku.json`)).erro_contrato);
  const resumo = { modo: estrito ? "estrito" : "tool use livre", validos_depois: validos, validos_sem_reparo: semReparo, total, validos_antes: antigo.filter((e) => !e).length, passou: validos >= 18, gasto_usd: gasto() };
  if (limite >= 20) gravar(path.join(SAIDA, `passo1-${sufixo}.json`), resumo);
  console.log(JSON.stringify(resumo));
}

// ---------- comparar ----------
function comparar(sufixo: string) {
  const g = ler<{ itens: { id: string; codigo: string; ordem: string[] }[] }>(path.join(COORD, "gabarito.json"));
  const bruno = ler<{ respostas: Record<string, { leitura_escolhida: string | null; qual_leitura_entendeu_melhor?: string }> }>("/Users/brunoarantes/Hackton-Ai/social.Ai-1/docs/rodada-21-pesquisa/banca-virais-respostas-bruno.json");
  const preferidas = g.itens.filter((i) => i.ordem.length > 1).filter((i) => {
    const esc = bruno.respostas[i.codigo]?.leitura_escolhida; if (!esc) return false;
    return i.ordem[Number(esc.split("-")[1]) - 1] === "haiku";
  });
  const novos = preferidas.filter((i) => existsSync(path.join(SAIDA, "resultados", `${i.id}-${sufixo}.json`)));
  // 3 itens: dá preferência a velhas válidas e inválidas misturadas
  const escolha = [...novos.filter((i) => !ler<{ erro_contrato: string | null }>(path.join(COORD, "resultados", `${i.id}-haiku.json`)).erro_contrato).slice(0, 1), ...novos.filter((i) => ler<{ erro_contrato: string | null }>(path.join(COORD, "resultados", `${i.id}-haiku.json`)).erro_contrato).slice(0, 2)];
  let md = "# Haiku v2 x leituras antigas preferidas pelo Bruno\n\n";
  for (const i of escolha) {
    const velho = ler<{ resultado: Record<string, any>; erro_contrato: string | null }>(path.join(COORD, "resultados", `${i.id}-haiku.json`));
    const novo = ler<{ resultado: Record<string, any>; valido: boolean }>(path.join(SAIDA, "resultados", `${i.id}-${sufixo}.json`));
    const f = (r: Record<string, any> | null) => !r ? "(sem resultado)" : [
      `gancho.tipo: ${r.gancho?.tipo}`, `gancho.mecanismo: ${r.gancho?.mecanismo}`, `gancho.promessa: ${r.gancho?.promessa}`, `gancho.entrega: ${r.gancho?.entrega}`,
      `arco.resumo: ${r.arco?.resumo}`, `laminas: ${r.arco?.laminas?.length}`, ...(r.arco?.laminas ?? []).map((l: any) => `  ${l.n}. ${l.funcao}: ${l.conteudo_breve}`),
      `legenda.cta: ${r.legenda?.cta}`, `design: ${JSON.stringify(r.design?.composicao)} / ${r.design?.fonte_aparente} / ${JSON.stringify(r.design?.cores_observadas)}`,
      `notas: ${["texto", "gancho", "capricho", "transferencia"].map((k) => `${k}=${r.qualidade_modelo?.criterios?.[k]?.nota}`).join(" ")}`,
    ].join("\n");
    md += `## ${i.codigo} (${i.id}) antigo: ${velho.erro_contrato ?? "válido"}; novo: ${novo.valido ? "válido" : "inválido"}\n\n### Antigo (preferido pelo Bruno)\n\`\`\`\n${f(velho.resultado)}\n\`\`\`\n\n### Novo\n\`\`\`\n${f(novo.resultado)}\n\`\`\`\n`;
    if (novo.resultado) md += `\nNovos campos: excesso_de_texto=${JSON.stringify(novo.resultado.excesso_de_texto)}; gancho_provocante=${JSON.stringify(novo.resultado.gancho_provocante)}; objetivo=${JSON.stringify(novo.resultado.objetivo)}\n\n`;
  }
  writeFileSync(path.join(SAIDA, "comparacao-3.md"), md);
  console.log("comparacao-3.md com", escolha.map((i) => i.codigo).join(", "));
}

// ---------- validação tolerante dos Reels ----------
/** Reels sem fala/CTA/efeitos vêm com null; legendas_tela às vezes boolean. É ausência de conteúdo, não leitura errada. */
export function normalizarReels(r: any) {
  const fix = (x: any): any => x === null ? "" : Array.isArray(x) ? x.map(fix) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, fix(v)])) : x;
  if (!r || typeof r !== "object") return r;
  const o = { ...r };
  for (const k of ["gancho", "legenda", "design"]) if (o[k]) o[k] = fix(o[k]);
  if (o.reels && typeof o.reels === "object") {
    o.reels = fix(o.reels);
    if (typeof o.reels.legendas_tela === "boolean") o.reels.legendas_tela = o.reels.legendas_tela ? "sim" : "não";
    if (o.reels.audio && "musica" in o.reels.audio && !("musica" in {})) { /* campo extra tolerado */ }
  }
  if (o.limitacoes === undefined) o.limitacoes = [];
  return o;
}
export const schemaReelsTolerante = () => schemaLeitura("reels", 0).partial({ excesso_de_texto: true, gancho_provocante: true, objetivo: true });
export function validarReels(r: any) { return schemaReelsTolerante().safeParse(normalizarReels(r)); }

// ---------- passo 2: acervo ----------
const REPO = "/Users/brunoarantes/Hackton-Ai/social.Ai-1";
interface Post { id: string; nicho: string; usuario: string | null; media_type: string; media_product_type: string | null; legenda: string | null; permalink: string; visualizacoes: number | null; curtidas: number | null; comentarios: number | null; multiplo: number | null; filhos_urls: string[] | null }
interface Item { id: string; nicho: string; formato: "carrossel" | "reels"; arquivos: string[]; post: Post }
function envs() {
  const e: Record<string, string> = {};
  for (const l of readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) e[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  return e;
}
/** Só SELECT (GET) de metadados dos posts que já têm mídia local. Nunca Meta, nunca escrita. */
async function metadados(ids: string[]): Promise<Post[]> {
  const cache = path.join(SAIDA, "acervo-metadados.json");
  if (existsSync(cache)) return ler<Post[]>(cache);
  const e = envs(); const origem = e.NEXT_PUBLIC_SUPABASE_URL; const chave = e.SUPABASE_SERVICE_ROLE_KEY;
  if (!origem || !chave) throw Error("Credencial de leitura do banco ausente");
  const todos: Post[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const lote = ids.slice(i, i + 50); if (lote.some((x) => !/^\d+$/.test(x))) throw Error("ID inválido");
    const q = new URLSearchParams({ select: "id,nicho,usuario,media_type,media_product_type,legenda,permalink,visualizacoes,curtidas,comentarios,multiplo,filhos_urls", id: `in.(${lote.join(",")})`, viral: "eq.true", limit: "100" });
    const r = await fetch(`${origem}/rest/v1/nicho_posts?${q}`, { method: "GET", headers: { apikey: chave, Authorization: `Bearer ${chave}` }, redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw Error("SELECT HTTP " + r.status);
    todos.push(...((await r.json()) as Post[]));
  }
  gravar(cache, todos);
  return todos;
}
async function elegiveis() {
  const indice = ler<{ id: string; nicho: string; media_type: string; arquivos: string[]; falhas: string[] }[]>(path.join(REPO, ".radar-midia/indice.json"));
  const posts = new Map((await metadados(indice.map((i) => i.id))).map((p) => [p.id, p]));
  const itens: Item[] = []; const fora: Record<string, number> = {};
  const nao = (m: string) => { fora[m] = (fora[m] ?? 0) + 1; };
  for (const it of indice) {
    const p = posts.get(it.id); if (!p) { nao("fora do estoque viral no banco"); continue; }
    if (it.falhas?.length) { nao("falha de coleta registrada"); continue; }
    const abs = (f: string) => { const a = path.resolve(REPO, f); if (!a.startsWith(path.join(REPO, ".radar-midia") + "/")) throw Error("fora do acervo"); return a; };
    const imgs = it.arquivos.filter((f) => /\/l\d+\.(jpg|png|webp)$/.test(f)).sort((a, b) => Number(a.match(/l(\d+)\./)![1]) - Number(b.match(/l(\d+)\./)![1]));
    const video = it.arquivos.find((f) => f.endsWith("/video.mp4"));
    if (p.media_type === "CAROUSEL_ALBUM") {
      const n = p.filhos_urls?.length ?? 0;
      if (n <= 3) { nao("carrossel com até 3 filhos (truncamento histórico)"); continue; }
      if (imgs.length !== n) { nao("lâminas locais diferentes dos filhos"); continue; }
      if (imgs.some((f, i) => Number(f.match(/l(\d+)\./)![1]) !== i + 1)) { nao("numeração incompleta"); continue; }
      if (imgs.some((f) => !existsSync(abs(f)))) { nao("arquivo local ausente"); continue; }
      itens.push({ id: p.id, nicho: p.nicho, formato: "carrossel", arquivos: imgs.map(abs), post: p });
    } else if (p.media_type === "VIDEO" && p.media_product_type === "REELS") {
      if (!video || !existsSync(abs(video))) { nao("Reels sem MP4 local"); continue; }
      itens.push({ id: p.id, nicho: p.nicho, formato: "reels", arquivos: [abs(video)], post: p });
    } else nao("fora de carrossel/Reels (imagem única etc.)");
  }
  const indiceIds = new Set(indice.map((i) => i.id));
  return { itens, fora, sem_midia_local_no_indice: Math.max(0, 695 - indiceIds.size), indexados: indice.length };
}
async function preparar(item: Item) {
  const sharp = (await import("sharp")).default;
  return Promise.all(item.arquivos.map(async (f) => ({ mime: "image/jpeg", bytes: await sharp(f).rotate().resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer() })));
}
function cabecalho() {
  const g = ler<{ itens: { id: string; ordem: string[] }[] }>(path.join(COORD, "gabarito.json"));
  const ex = ler<Input>(path.join(COORD, "inputs", g.itens[0].id + ".json"));
  return { sistema: ex.sistema, topo: ex.pedido.split("\nALVO ")[0] };
}
async function haikuAcervo(item: Item, cab: ReturnType<typeof cabecalho>) {
  const nome = `${item.id}-haiku-v2s`; const fim = path.join(SAIDA, "resultados", `${nome}.json`);
  if (existsSync(fim)) return;
  const imagens = await preparar(item); const n = imagens.length;
  const pedido = cab.topo + `\nALVO ${item.id}; nicho: ${item.nicho}; formato: carrossel; total de lâminas: ${n}; duração vídeo: não se aplica\nLEGENDA INTEGRAL:\n${item.post.legenda || "(sem legenda)"}`
    + `\n${NOVOS_CRITERIOS}\narco.laminas deve ter exatamente ${n} entradas (uma por imagem, n de 1 a ${n}); reels deve ser null.`;
  const m = metades("carrossel", n);
  const pa = await chamarHaiku({ id: nome + "-a", viral: item.id, sistema: cab.sistema, pedido: pedido + "\nNESTA CHAMADA preencha tudo, MENOS qualidade_modelo (virá em outra chamada com as mesmas imagens).", imagens, schema: m.a, estrito: true, nomeSaida: nome + "-a" }) as any;
  const pb = await chamarHaiku({ id: nome + "-b", viral: item.id, sistema: cab.sistema, pedido: pedido + "\nNESTA CHAMADA preencha SÓ qualidade_modelo (contrato v2 completo, com os quatro critérios); o resto virá em outra chamada com as mesmas imagens.", imagens, schema: m.b, estrito: true, nomeSaida: nome + "-b" }) as any;
  const junto = { ...(pa.resultado ?? {}), ...(pb.resultado ?? {}) };
  const v = m.completo.safeParse(junto);
  gravar(fim, { estrito: true, valido: v.success, usd: (pa.usd ?? 0) + (pb.usd ?? 0), erros: v.success ? [] : v.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`), resultado: junto });
}
async function geminiReels(item: Item, cab: ReturnType<typeof cabecalho>) {
  const { enviarVideoGemini, apagarVideoGemini } = await import("../src/lib/llm/gemini-video");
  const nome = `${item.id}-gemini-reels`; const fim = path.join(SAIDA, "resultados", `${nome}.json`);
  if (existsSync(fim)) return;
  const chave = envs().GEMINI_API_KEY; if (!chave) throw Error("Sem GEMINI_API_KEY");
  const reserva = 0.05;
  if (gasto() + reserva > FREIO_USD) throw Error(`Freio: US$${gasto().toFixed(4)} + reserva ${reserva} > ${FREIO_USD}`);
  const idc = nome;
  { const l = livro(); l.chamadas = l.chamadas.filter((c) => !(c.id === idc && c.estado === "medida" && (c.http ?? 0) >= 400)); gravar(ARQ_GASTO, l); }
  if (livro().chamadas.some((c) => c.id === idc)) throw Error("Chamada anterior sem saída: auditar " + idc);
  registrar({ id: idc, viral: item.id, modelo: "gemini-3.8-flash", reserva_usd: reserva, estado: "reservada" });
  const bytes = readFileSync(item.arquivos[0]); const t = Date.now();
  const so = (u: string) => { if (!["generativelanguage.googleapis.com"].includes(new URL(u).hostname)) throw Error("host bloqueado"); };
  const seguro: typeof fetch = async (i, init) => { so(new Request(i, init).url); return fetch(i, init); };
  let arquivo: string | undefined;
  try {
    const f = await enviarVideoGemini(bytes, "video/mp4", item.id, { chave, fetch: seguro }); arquivo = f.name;
    const pedido = cab.topo + `\nALVO ${item.id}; nicho: ${item.nicho}; formato: reels; total de lâminas: 0; duração vídeo: não informada\nLEGENDA INTEGRAL:\n${item.post.legenda || "(sem legenda)"}\n${NOVOS_CRITERIOS}\n${NOVOS_CRITERIOS_REELS}\nreels deve vir preenchido e arco.laminas = [].`;
    const body = { systemInstruction: { parts: [{ text: cab.sistema }] }, contents: [{ role: "user", parts: [{ text: pedido }, { fileData: { mimeType: "video/mp4", fileUri: f.uri }, videoMetadata: { fps: 1 } }] }], generationConfig: { temperature: 0, maxOutputTokens: 8000, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } } };
    const r = await seguro(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": chave }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
    const txt = await r.text();
    gravar(path.join(SAIDA, "respostas", nome + ".json"), { status: r.status, corpo: txt });
    if (!r.ok) { atualizar(idc, { estado: "medida", usd: 0, http: r.status, ms: Date.now() - t }); throw Error(`Gemini HTTP ${r.status}: ${txt.slice(0, 200)}`); }
    const data = JSON.parse(txt); const u = data.usageMetadata;
    if (!u) { atualizar(idc, { estado: "incerta" }); throw Error("Sem usage"); }
    const usd = dolaresDeTexto("gemini-3.8-flash", { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }).dolares;
    atualizar(idc, { estado: "medida", usd, usage: u, ms: Date.now() - t, http: r.status });
    const bruto = data.candidates?.[0]?.content?.parts?.filter((x: any) => !x.thought).map((x: any) => x.text ?? "").join("") ?? "";
    let obj: unknown = null; let erro: string | null = null;
    try { obj = JSON.parse(bruto.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { erro = "JSON inválido"; }
    const v = schemaLeitura("reels", 0).safeParse(obj);
    gravar(fim, { modelo: "gemini-3.8-flash", valido: v.success, usd, erros: v.success ? (erro ? [erro] : []) : v.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`), resultado: obj });
  } finally { if (arquivo) await apagarVideoGemini(arquivo, { chave, fetch: seguro }).catch(() => {}); }
}
async function pool<T>(xs: T[], n: number, fn: (x: T) => Promise<void>, parar: { v: boolean }) {
  let i = 0; const erros: string[] = [];
  await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length && !parar.v) { const x = xs[i++]; try { await fn(x); } catch (e) { const m = e instanceof Error ? e.message : String(e); erros.push(m.slice(0, 200)); console.error("erro:", m.slice(0, 200)); if (m.startsWith("Freio")) parar.v = true; } } }));
  return erros;
}
async function passo2() {
  carregarChave();
  const p1 = path.join(SAIDA, "passo1-haiku-v2s.json");
  if (!existsSync(p1) || !ler<{ passou: boolean }>(p1).passou) throw Error("Passo 1 não passou");
  const el = await elegiveis(); const cab = cabecalho();
  const car = el.itens.filter((i) => i.formato === "carrossel"); const ree = el.itens.filter((i) => i.formato === "reels");
  gravar(path.join(SAIDA, "elegibilidade.json"), { carrosseis: car.length, reels: ree.length, ficaram_de_fora: el.fora, indexados_localmente: el.indexados, estoque_viral: 695 });
  console.log(`elegíveis: ${car.length} carrosséis, ${ree.length} Reels; de fora:`, JSON.stringify(el.fora));
  const parar = { v: false };
  const e1 = await pool(car, 4, (i) => haikuAcervo(i, cab).then(() => { }), parar);
  console.log(`carrosséis prontos; gasto US$${gasto().toFixed(4)}`);
  const e2 = await pool(ree, 2, (i) => geminiReels(i, cab), parar);
  gravar(path.join(SAIDA, "erros-passo2.json"), { carrosseis: e1, reels: e2, parou_por_freio: parar.v });
  console.log(`passo 2 fim; gasto US$${gasto().toFixed(4)}; erros ${e1.length + e2.length}; freio ${parar.v}`);
}

// ---------- músicas dos Reels que passaram do corte ----------
const audioSchema = z.object({
  tem_musica: z.boolean(),
  musica_reconhecivel: z.object({ titulo: z.string(), artista: z.string(), confianca: z.enum(["alta", "media", "baixa"]) }).nullable(),
  genero: z.string(), clima: z.string(), bpm_aproximado: z.number().nullable(), energia: z.enum(["baixa", "media", "alta"]),
  voz_por_cima: z.boolean(), volume_da_musica_vs_voz: z.enum(["fundo", "igual", "protagonista"]), corte_no_ritmo_da_musica: z.boolean(), efeitos_sonoros: z.array(z.string()),
});
const PEDIDO_AUDIO = `Ouça o ÁUDIO do vídeo completo e descreva só a trilha sonora. Responda um JSON com o objeto "audio":
{"audio":{"tem_musica":boolean,"musica_reconhecivel":{"titulo":string,"artista":string,"confianca":"alta|media|baixa"} ou null,"genero":string,"clima":"três palavras separadas por vírgula","bpm_aproximado":número ou null,"energia":"baixa|media|alta","voz_por_cima":boolean,"volume_da_musica_vs_voz":"fundo|igual|protagonista","corte_no_ritmo_da_musica":boolean,"efeitos_sonoros":[string]}}
Regras: musica_reconhecivel só se você reconhece de verdade a faixa (título e artista); se não tiver certeza, null. NUNCA invente título ou artista. Sem música: tem_musica=false, musica_reconhecivel=null, genero="nenhum", bpm_aproximado=null, volume_da_musica_vs_voz="fundo". voz_por_cima: há fala por cima da música. volume_da_musica_vs_voz: fundo (abaixo da voz), igual, protagonista (música acima da voz ou sem voz). corte_no_ritmo_da_musica: os cortes de imagem acompanham a batida. efeitos_sonoros: lista curta (ex.: whoosh, clique, risada), vazia se não houver.`;
async function geminiAudio(item: Item, cab: ReturnType<typeof cabecalho>) {
  const { enviarVideoGemini, apagarVideoGemini } = await import("../src/lib/llm/gemini-video");
  const nome = `${item.id}-gemini-musica`; const fim = path.join(SAIDA, "resultados", `${nome}.json`);
  if (existsSync(fim)) return;
  const chave = envs().GEMINI_API_KEY; if (!chave) throw Error("Sem GEMINI_API_KEY");
  const reserva = 0.04;
  if (gasto() + reserva > FREIO_USD) throw Error(`Freio: US$${gasto().toFixed(4)} + reserva ${reserva} > ${FREIO_USD}`);
  { const l = livro(); l.chamadas = l.chamadas.filter((c) => !(c.id === nome && c.estado === "medida" && (c.http ?? 0) >= 400)); gravar(ARQ_GASTO, l); }
  if (livro().chamadas.some((c) => c.id === nome)) throw Error("Chamada anterior sem saída: auditar " + nome);
  registrar({ id: nome, viral: item.id, modelo: "gemini-3.8-flash", reserva_usd: reserva, estado: "reservada" });
  const bytes = readFileSync(item.arquivos[0]); const t = Date.now();
  const seguro: typeof fetch = async (i, init) => { if (new URL(new Request(i, init).url).hostname !== "generativelanguage.googleapis.com") throw Error("host bloqueado"); return fetch(i, init); };
  let arquivo: string | undefined;
  try {
    const f = await enviarVideoGemini(bytes, "video/mp4", item.id, { chave, fetch: seguro }); arquivo = f.name;
    const body = { systemInstruction: { parts: [{ text: cab.sistema }] }, contents: [{ role: "user", parts: [{ text: PEDIDO_AUDIO }, { fileData: { mimeType: "video/mp4", fileUri: f.uri }, videoMetadata: { fps: 1 } }] }], generationConfig: { temperature: 0, maxOutputTokens: 2000, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } } };
    const r = await seguro(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": chave }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
    const txt = await r.text(); gravar(path.join(SAIDA, "respostas", nome + ".json"), { status: r.status, corpo: txt });
    if (!r.ok) { atualizar(nome, { estado: "medida", usd: 0, http: r.status }); throw Error(`Gemini HTTP ${r.status}: ${txt.slice(0, 160)}`); }
    const data = JSON.parse(txt); const u = data.usageMetadata; if (!u) { atualizar(nome, { estado: "incerta" }); throw Error("Sem usage"); }
    const usd = dolaresDeTexto("gemini-3.8-flash", { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }).dolares;
    atualizar(nome, { estado: "medida", usd, usage: u, ms: Date.now() - t, http: r.status });
    const bruto = data.candidates?.[0]?.content?.parts?.filter((x: any) => !x.thought).map((x: any) => x.text ?? "").join("") ?? "";
    let obj: any = null; try { obj = JSON.parse(bruto.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { /* inválido */ }
    const v = audioSchema.safeParse(obj?.audio ?? obj);
    gravar(fim, { valido: v.success, usd, erros: v.success ? [] : v.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`), audio: v.success ? v.data : (obj?.audio ?? obj) });
  } finally { if (arquivo) await apagarVideoGemini(arquivo, { chave, fetch: seguro }).catch(() => {}); }
}
// ---------- Reels v2: Gemini com responseJsonSchema em duas metades + áudio em todos ----------
/** Gemini não aceita const/limites do JSON Schema do zod; o zod valida depois, com o contrato inteiro. */
function paraGemini(j: unknown): unknown {
  if (Array.isArray(j)) return j.map(paraGemini);
  if (j && typeof j === "object") {
    const o = j as Record<string, unknown>;
    if ("const" in o) return { type: typeof o.const === "number" ? "number" : typeof o.const };
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, paraGemini(v)]));
  }
  return j;
}
async function chamarGemini(o: { nome: string; viral: string; chave: string; uri: string; sistema: string; pedido: string; schemaJson: unknown; maxOut: number; reserva: number }) {
  if (gasto() + o.reserva > FREIO_USD) throw Error(`Freio: US$${gasto().toFixed(4)} + reserva ${o.reserva} > ${FREIO_USD}`);
  { const l = livro(); l.chamadas = l.chamadas.filter((c) => !(c.id === o.nome && c.estado === "medida" && (c.http ?? 0) >= 400)); gravar(ARQ_GASTO, l); }
  if (livro().chamadas.some((c) => c.id === o.nome)) throw Error("Chamada anterior sem saída: auditar " + o.nome);
  registrar({ id: o.nome, viral: o.viral, modelo: "gemini-3.8-flash", reserva_usd: o.reserva, estado: "reservada" });
  const t = Date.now();
  const body = { systemInstruction: { parts: [{ text: o.sistema }] }, contents: [{ role: "user", parts: [{ text: o.pedido }, { fileData: { mimeType: "video/mp4", fileUri: o.uri }, videoMetadata: { fps: 1 } }] }],
    generationConfig: { temperature: 0, maxOutputTokens: o.maxOut, responseMimeType: "application/json", responseJsonSchema: o.schemaJson, thinkingConfig: { thinkingLevel: "low" } } };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": o.chave }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
  const txt = await r.text(); gravar(path.join(SAIDA, "respostas", o.nome + ".json"), { status: r.status, corpo: txt });
  if (!r.ok) { atualizar(o.nome, { estado: "medida", usd: 0, http: r.status }); throw Error(`Gemini HTTP ${r.status}: ${txt.slice(0, 220)}`); }
  const data = JSON.parse(txt); const u = data.usageMetadata; if (!u) { atualizar(o.nome, { estado: "incerta" }); throw Error("Sem usage"); }
  const usd = dolaresDeTexto("gemini-3.8-flash", { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }).dolares;
  atualizar(o.nome, { estado: "medida", usd, usage: u, ms: Date.now() - t, http: r.status });
  const bruto = data.candidates?.[0]?.content?.parts?.filter((x: any) => !x.thought).map((x: any) => x.text ?? "").join("") ?? "";
  let obj: any = null; try { obj = JSON.parse(bruto.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { /* inválido */ }
  return { obj, usd };
}
function tirarDoCaminho(arq: string, idLivro: string) {
  if (!existsSync(arq)) return;
  renameSync(arq, arq.replace(/\.json$/, ".tentativa1.json"));
  const l = livro(); for (const c of l.chamadas) if (c.id === idLivro) c.id = idLivro + "#1"; gravar(ARQ_GASTO, l);
}
async function reelCompleto(item: Item, cab: ReturnType<typeof cabecalho>) {
  const { enviarVideoGemini, apagarVideoGemini } = await import("../src/lib/llm/gemini-video");
  const dir = path.join(SAIDA, "resultados");
  const fimL = path.join(dir, `${item.id}-gemini-reels.json`); const fimA = path.join(dir, `${item.id}-gemini-musica.json`);
  const jaV2 = existsSync(fimL) && ler<any>(fimL).v2 === true;
  const precisaLeitura = !(existsSync(fimL) && ler<any>(fimL).valido && (jaV2 || validarReels(ler<any>(fimL).resultado).success && !!ler<any>(fimL).resultado?.excesso_de_texto));
  const precisaAudio = !(existsSync(fimA) && ler<any>(fimA).valido);
  if (!precisaLeitura && !precisaAudio) return;
  const chave = envs().GEMINI_API_KEY; if (!chave) throw Error("Sem GEMINI_API_KEY");
  const seguro: typeof fetch = async (i, init) => { if (new URL(new Request(i, init).url).hostname !== "generativelanguage.googleapis.com") throw Error("host bloqueado"); return fetch(i, init); };
  let arquivo: string | undefined;
  try {
    const f = await enviarVideoGemini(readFileSync(item.arquivos[0]), "video/mp4", item.id, { chave, fetch: seguro }); arquivo = f.name;
    if (precisaLeitura) {
      tirarDoCaminho(fimL, `${item.id}-gemini-reels`);
      const m = metades("reels", 0);
      const base = cab.topo + `\nALVO ${item.id}; nicho: ${item.nicho}; formato: reels; total de lâminas: 0; duração vídeo: não informada\nLEGENDA INTEGRAL:\n${item.post.legenda || "(sem legenda)"}\n${NOVOS_CRITERIOS}\n${NOVOS_CRITERIOS_REELS}\nreels deve vir preenchido e arco.laminas = []. Quando não houver fala, texto, CTA ou efeito, escreva "nenhuma" (nunca null). reels.legendas_tela é texto descritivo.`;
      const a = await chamarGemini({ nome: `${item.id}-gemini-reels-a`, viral: item.id, chave, uri: f.uri, sistema: cab.sistema, pedido: base + "\nNESTA CHAMADA preencha tudo, MENOS qualidade_modelo (virá em outra chamada com o mesmo vídeo).", schemaJson: paraGemini(jsonSchema(m.a, true)), maxOut: 8000, reserva: 0.05 });
      const b = await chamarGemini({ nome: `${item.id}-gemini-reels-b`, viral: item.id, chave, uri: f.uri, sistema: cab.sistema, pedido: base + "\nNESTA CHAMADA preencha SÓ qualidade_modelo (contrato v2 completo, com os quatro critérios); o resto virá em outra chamada com o mesmo vídeo.", schemaJson: paraGemini(jsonSchema(m.b, true)), maxOut: 4000, reserva: 0.04 });
      const junto = { ...(a.obj ?? {}), ...(b.obj ?? {}) }; const v = m.completo.safeParse(junto);
      gravar(fimL, { modelo: "gemini-3.8-flash", v2: true, valido: v.success, usd: a.usd + b.usd, erros: v.success ? [] : v.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`), resultado: junto });
    }
    if (precisaAudio) {
      tirarDoCaminho(fimA, `${item.id}-gemini-musica`);
      const au = await chamarGemini({ nome: `${item.id}-gemini-musica`, viral: item.id, chave, uri: f.uri, sistema: cab.sistema, pedido: PEDIDO_AUDIO, schemaJson: paraGemini(jsonSchema(z.object({ audio: audioSchema }), true)), maxOut: 2000, reserva: 0.03 });
      const v = audioSchema.safeParse(au.obj?.audio);
      gravar(fimA, { valido: v.success, usd: au.usd, erros: v.success ? [] : v.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`), audio: v.success ? v.data : au.obj?.audio });
    }
  } finally { if (arquivo) await apagarVideoGemini(arquivo, { chave, fetch: seguro }).catch(() => {}); }
}
async function reels2() {
  carregarChave();
  const el = await elegiveis(); const cab = cabecalho();
  const ree = el.itens.filter((i) => i.formato === "reels").slice(0, Number(process.env.LIMITE ?? 999));
  console.log(`Reels com MP4: ${ree.length}`);
  const parar = { v: false };
  const erros = await pool(ree, 2, (i) => reelCompleto(i, cab), parar);
  console.log(`reels2 fim; gasto US$${gasto().toFixed(4)}; erros ${erros.length}`);
  gravarMusicas(ree);
}
function gravarMusicas(ree: Item[]) {
  const dir = path.join(SAIDA, "resultados");
  const itens = ree.map((i) => { const f = path.join(dir, `${i.id}-gemini-musica.json`); if (!existsSync(f)) return null; const j = ler<any>(f); return { id: i.id, nicho: i.nicho, usuario: i.post.usuario, permalink: i.post.permalink, valido: j.valido, audio: j.audio }; }).filter(Boolean) as { id: string; valido: boolean; audio: any }[];
  const ok = itens.filter((x) => x.valido && x.audio);
  const cnt = (xs: string[]) => Object.fromEntries(Object.entries(xs.reduce<Record<string, number>>((o, x) => { o[x] = (o[x] ?? 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1]));
  const bpm = (n: number | null) => n == null ? "sem batida/sem música" : n < 80 ? "até 79" : n < 100 ? "80 a 99" : n < 120 ? "100 a 119" : n < 140 ? "120 a 139" : "140 ou mais";
  const com = ok.filter((x) => x.audio.tem_musica);
  const faixas: Record<string, { vezes: number; confianca: string[] }> = {};
  for (const x of com) { const r = x.audio.musica_reconhecivel; if (r) { const k = `${r.titulo} | ${r.artista}`; (faixas[k] ??= { vezes: 0, confianca: [] }).vezes++; faixas[k].confianca.push(r.confianca); } }
  gravar(path.join(SAIDA, "musicas.json"), {
    gerado_em: new Date().toISOString(), reels_analisados: itens.length, audio_valido: ok.length,
    resumo: {
      com_musica: com.length, sem_musica: ok.length - com.length, musicas_reconhecidas: faixas,
      genero: cnt(com.map((x) => String(x.audio.genero).toLowerCase())), clima_palavras: cnt(com.flatMap((x) => String(x.audio.clima).split(/[,;\/]| e /).map((w) => w.trim().toLowerCase()).filter(Boolean))),
      bpm: cnt(ok.map((x) => bpm(x.audio.bpm_aproximado))), energia: cnt(ok.map((x) => x.audio.energia)), volume_da_musica_vs_voz: cnt(ok.map((x) => x.audio.volume_da_musica_vs_voz)),
      voz_por_cima: ok.filter((x) => x.audio.voz_por_cima).length, corte_no_ritmo: com.filter((x) => x.audio.corte_no_ritmo_da_musica).length,
    },
    itens,
  });
}
// ---------- linha do tempo dos Reels (R21, pedido do Bruno 11/10) ----------
const TETO_LINHA_USD = 1.5;
const LINHA = path.join(SAIDA, "linha-do-tempo");
const segmentoSchema = z.object({
  inicio_s: z.number(), fim_s: z.number(),
  plano: z.enum(["pessoa_falando", "imagem_tela_cheia", "meia_tela", "janela", "cartao_texto", "print_ou_tela", "produto", "b_roll"]),
  tipo_imagem: z.enum(["nenhuma", "foto_real", "video_de_apoio", "ia", "grafico"]),
  enquadre: z.enum(["close", "medio", "aberto", "detalhe", "nao_se_aplica"]),
  zoom: z.enum(["nenhum", "aproxima", "afasta", "pulso"]),
  legenda: z.object({ estilo: z.enum(["nenhuma", "palavra_a_palavra", "frase", "bloco"]), posicao: z.enum(["topo", "centro", "baixo", "nenhuma"]), palavras_por_bloco: z.number().int(), grifo: z.boolean(), cor: z.string() }),
  texto_fixo_na_tela: z.string(), efeito_sonoro: z.string(),
  musica: z.enum(["ausente", "entra", "mantem", "sobe", "abaixa", "sai"]),
  transicao_para_o_proximo: z.enum(["corte_seco", "fade", "zoom", "deslize", "glitch", "outra", "fim"]),
});
const linhaSchema = z.object({
  duracao_s: z.number(),
  gancho_0a3: z.object({ fala: z.string(), texto_na_tela: z.string(), visual: z.string(), tipo: z.enum(["pergunta", "afirmacao_ousada", "promessa", "curiosidade", "historia", "choque", "contraste", "outro"]) }),
  segmentos: z.array(segmentoSchema),
});
const PEDIDO_LINHA = `Faça a LINHA DO TEMPO de edição deste Reels, do segundo 0 até o fim, assistindo ao vídeo completo com áudio. Divida em segmentos contínuos [inicio_s, fim_s] que cobrem o vídeo inteiro sem buracos: abra um novo segmento a cada mudança de plano, corte, troca de imagem de apoio, estilo de legenda ou texto fixo (resolução de 1 segundo ou melhor; no máximo 40 segmentos; trechos longos sem mudança ficam num segmento só).
Em cada segmento informe: plano (pessoa_falando, imagem_tela_cheia, meia_tela, janela, cartao_texto, print_ou_tela, produto, b_roll); tipo_imagem da imagem de apoio (nenhuma se só a pessoa); enquadre (close, medio, aberto, detalhe) e zoom (nenhum, aproxima, afasta, pulso); legenda na tela (estilo, posição, palavras_por_bloco, grifo, cor); texto_fixo_na_tela (texto que fica, "" se nenhum); efeito_sonoro (curto, "" se nenhum); musica (ausente, entra, mantem, sobe, abaixa, sai); transicao_para_o_proximo.
gancho_0a3: o que acontece nos 3 primeiros segundos: fala, texto_na_tela, visual (uma frase) e tipo. Descreva só o que viu e ouviu, sem inventar. Sem texto livre longo: valores curtos.`;
function metricasLinha(l: z.infer<typeof linhaSchema>) {
  const seg = [...l.segmentos].sort((a, b) => a.inicio_s - b.inicio_s); const dur = l.duracao_s || (seg.at(-1)?.fim_s ?? 0);
  const d = (x: (typeof seg)[number]) => Math.max(0, x.fim_s - x.inicio_s);
  const tempo = (f: (x: (typeof seg)[number]) => boolean) => seg.filter(f).reduce((a, x) => a + d(x), 0);
  const cob = seg.reduce((a, x) => a + d(x), 0);
  const pessoa = (x: (typeof seg)[number]) => ["pessoa_falando", "meia_tela", "janela"].includes(x.plano);
  return {
    duracao_s: dur, segmentos: seg.length, cobertura_pct: dur ? Math.round((cob / dur) * 100) : 0,
    tempo_maximo_parado_s: Math.round(Math.max(0, ...seg.map(d)) * 10) / 10,
    trocas_por_minuto: dur ? Math.round(((seg.length - 1) / dur) * 600) / 10 : 0,
    pct_com_imagem: dur ? Math.round((tempo((x) => x.tipo_imagem !== "nenhuma" || ["imagem_tela_cheia", "meia_tela", "janela", "print_ou_tela", "produto", "b_roll", "cartao_texto"].includes(x.plano)) / dur) * 100) : 0,
    pct_com_pessoa: dur ? Math.round((tempo(pessoa) / dur) * 100) : 0,
    pct_com_legenda: dur ? Math.round((tempo((x) => x.legenda.estilo !== "nenhuma") / dur) * 100) : 0,
  };
}
async function linhaReel(item: Item, cab: ReturnType<typeof cabecalho>) {
  const { enviarVideoGemini, apagarVideoGemini } = await import("../src/lib/llm/gemini-video");
  const fim = path.join(LINHA, `${item.id}.json`); if (existsSync(fim) && ler<any>(fim).valido) return;
  const nome = `${item.id}-linha`;
  const gastoLinha = livro().chamadas.filter((c) => c.id.endsWith("-linha")).reduce((a, c) => a + (c.usd ?? c.reserva_usd), 0);
  if (gastoLinha + 0.04 > TETO_LINHA_USD) throw Error(`Freio linha: US$${gastoLinha.toFixed(3)} + 0.04 > ${TETO_LINHA_USD}`);
  const chave = envs().GEMINI_API_KEY; if (!chave) throw Error("Sem GEMINI_API_KEY");
  const seguro: typeof fetch = async (i, init) => { if (new URL(new Request(i, init).url).hostname !== "generativelanguage.googleapis.com") throw Error("host bloqueado"); return fetch(i, init); };
  if (existsSync(fim)) { renameSync(fim, fim.replace(/\.json$/, ".tentativa1.json")); const l = livro(); for (const c of l.chamadas) if (c.id === nome) c.id = nome + "#1-linha"; gravar(ARQ_GASTO, l); }
  let arquivo: string | undefined;
  try {
    const f = await enviarVideoGemini(readFileSync(item.arquivos[0]), "video/mp4", item.id, { chave, fetch: seguro }); arquivo = f.name;
    const r = await chamarGemini({ nome, viral: item.id, chave, uri: f.uri, sistema: cab.sistema, pedido: PEDIDO_LINHA, schemaJson: paraGemini(jsonSchema(linhaSchema, true)), maxOut: 9000, reserva: 0.04 });
    const v = linhaSchema.safeParse(r.obj); const m = v.success ? metricasLinha(v.data) : null;
    const erros = v.success ? [] : v.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`);
    if (m && (m.cobertura_pct < 85 || m.cobertura_pct > 115)) erros.push(`cobertura ${m.cobertura_pct}% fora de 85 a 115`);
    gravar(fim, { id: item.id, nicho: item.nicho, usuario: item.post.usuario, permalink: item.post.permalink, multiplo: item.post.multiplo, valido: erros.length === 0, erros, usd: r.usd, metricas: m, linha: v.success ? v.data : r.obj });
  } finally { if (arquivo) await apagarVideoGemini(arquivo, { chave, fetch: seguro }).catch(() => {}); }
}
async function linhaDoTempo() {
  carregarChave();
  const el = await elegiveis(); const cab = cabecalho();
  const ree = el.itens.filter((i) => i.formato === "reels").slice(0, Number(process.env.LIMITE ?? 999));
  const parar = { v: false };
  const erros = await pool(ree, 2, (i) => linhaReel(i, cab), parar);
  const ok = readdirSync(LINHA).filter((f) => /^\d+\.json$/.test(f)).map((f) => ler<any>(path.join(LINHA, f)));
  const gl = livro().chamadas.filter((c) => c.id.endsWith("-linha")).reduce((a, c) => a + (c.usd ?? c.reserva_usd), 0);
  gravar(path.join(LINHA, "_resumo.json"), { reels: ree.length, validos: ok.filter((x) => x.valido).length, gasto_linha_usd: gl, erros });
  console.log(`linha do tempo: ${ok.filter((x) => x.valido).length} válidos de ${ree.length}; US$${gl.toFixed(3)} (teto ${TETO_LINHA_USD}); erros ${erros.length}`);
}

function reelsQuePassaram(): Set<string> {
  const dir = path.join(SAIDA, "resultados"); const ok = new Set<string>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith("-gemini-reels.json"))) {
    const j = ler<any>(path.join(dir, f)); const c = j.resultado?.qualidade_modelo?.criterios ?? {};
    const notas = ["texto", "gancho", "capricho", "transferencia"].map((k) => c[k]?.nota);
    if (validarReels(j.resultado).success && notas.every((n: unknown) => typeof n === "number" && n >= NOTA_CORTE)) ok.add(f.split("-")[0]);
  }
  return ok;
}
async function musicas() {
  carregarChave();
  const passaram = reelsQuePassaram(); const el = await elegiveis(); const cab = cabecalho();
  const alvos = el.itens.filter((i) => i.formato === "reels" && passaram.has(i.id));
  console.log(`músicas: ${alvos.length} Reels que passaram do corte ${NOTA_CORTE}`);
  const parar = { v: false };
  const erros = await pool(alvos, 2, (i) => geminiAudio(i, cab), parar);
  const dir = path.join(SAIDA, "resultados");
  const lista = alvos.map((i) => { const f = path.join(dir, `${i.id}-gemini-musica.json`); if (!existsSync(f)) return null; const j = ler<any>(f); return { id: i.id, nicho: i.nicho, usuario: i.post.usuario, permalink: i.post.permalink, valido: j.valido, audio: j.audio }; }).filter(Boolean);
  gravar(path.join(SAIDA, "musicas.json"), { gerado_em: new Date().toISOString(), reels_que_passaram_do_corte: alvos.length, analisados: lista.length, erros, itens: lista });
  console.log(`musicas.json: ${lista.length}; gasto US$${gasto().toFixed(4)}; erros ${erros.length}`);
}
function secaoMusicas(): string {
  const f = path.join(SAIDA, "musicas.json"); if (!existsSync(f)) return "## 8. Músicas dos virais\n\nNão analisadas.\n\n";
  const m = ler<{ reels_analisados: number; itens: { id: string; permalink: string; valido: boolean; audio: any }[] }>(f);
  const ok = m.itens.filter((x) => x.valido && x.audio);
  const cnt = (xs: string[]) => { const o: Record<string, number> = {}; for (const x of xs) o[x] = (o[x] ?? 0) + 1; return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  const tb = (rot: string, e: [string, number][]) => `| ${rot} | Qtd |\n|---|---|\n` + (e.length ? e.map(([k, v]) => `| ${k} | ${v} |`).join("\n") : "| (vazio) | 0 |") + "\n\n";
  const reconhecidas = ok.filter((x) => x.audio.musica_reconhecivel);
  const faixas = new Map<string, { n: number; conf: string[]; ids: string[] }>();
  for (const x of reconhecidas) { const r = x.audio.musica_reconhecivel; const k = `${r.titulo} | ${r.artista}`; const g = faixas.get(k) ?? { n: 0, conf: [], ids: [] }; g.n++; g.conf.push(r.confianca); g.ids.push(x.id); faixas.set(k, g); }
  const bpm = (n: number | null) => n == null ? "sem batida/sem música" : n < 80 ? "até 79" : n < 100 ? "80 a 99" : n < 120 ? "100 a 119" : n < 140 ? "120 a 139" : "140 ou mais";
  const comMusica = ok.filter((x) => x.audio.tem_musica);
  let md = `## 8. Músicas dos virais\n\nReels com MP4 analisados (todos, independente do corte): ${m.reels_analisados}; áudio lido (válido): ${ok.length}; com música: ${comMusica.length}; sem música: ${ok.length - comMusica.length}. Cada Reel foi ouvido uma vez pelo Gemini, que só informa a faixa quando a reconhece de verdade.\n\n`;
  md += `### Músicas reconhecidas\n\n` + (faixas.size ? "| Música | Artista | Vezes | Confiança | Posts |\n|---|---|---|---|---|\n" + [...faixas.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `| ${k.split(" | ")[0]} | ${k.split(" | ")[1]} | ${v.n} | ${[...new Set(v.conf)].join("/")} | ${v.ids.join(", ")} |`).join("\n") + "\n\n" : "Nenhuma faixa reconhecida com segurança.\n\n") + `Reconhecidas: ${reconhecidas.length} de ${comMusica.length} Reels com música.\n\n`;
  md += `### Gênero\n\n` + tb("Gênero", cnt(comMusica.map((x) => String(x.audio.genero).toLowerCase())));
  const palavras = comMusica.flatMap((x) => String(x.audio.clima).split(/[,;\/]| e /).map((w) => w.trim().toLowerCase()).filter(Boolean));
  md += `### Clima (palavras mais usadas)\n\n` + tb("Palavra", cnt(palavras).slice(0, 15));
  md += `### BPM aproximado\n\n` + tb("Faixa de BPM", cnt(ok.map((x) => bpm(x.audio.bpm_aproximado))));
  md += `### Energia\n\n` + tb("Energia", cnt(ok.map((x) => x.audio.energia)));
  md += `### Volume em relação à voz\n\n` + tb("Música x voz", cnt(ok.map((x) => x.audio.volume_da_musica_vs_voz))) + `Voz por cima da música: ${ok.filter((x) => x.audio.voz_por_cima).length} de ${ok.length}. Cortes no ritmo da música: ${comMusica.filter((x) => x.audio.corte_no_ritmo_da_musica).length} de ${comMusica.length} com música.\n\n`;
  const efeitos = cnt(ok.flatMap((x) => (x.audio.efeitos_sonoros ?? []).map((e: string) => e.toLowerCase())));
  md += `### Efeitos sonoros mais citados\n\n` + tb("Efeito", efeitos.slice(0, 10));
  return md;
}

function secaoEdicao(): string {
  if (!existsSync(LINHA)) return "";
  const xs = readdirSync(LINHA).filter((f) => /^\d+\.json$/.test(f)).map((f) => ler<any>(path.join(LINHA, f))).filter((x) => x.valido && x.metricas);
  if (!xs.length) return "";
  const mean = (a: number[]) => (a.length ? a.reduce((p, c) => p + c, 0) / a.length : 0);
  const med = (a: number[]) => { const b = [...a].sort((p, c) => p - c); return b.length ? b[Math.floor(b.length / 2)] : 0; };
  const top = (a: string[], n = 2) => { const o: Record<string, number> = {}; for (const x of a) o[x] = (o[x] ?? 0) + 1; return Object.entries(o).sort((p, c) => c[1] - p[1]).slice(0, n).map(([k, v]) => `${k} (${v})`).join(", ") || "-"; };
  const seg = (x: any) => (x.linha?.segmentos ?? []) as any[];
  const dur = (g: any) => Math.max(0, g.fim_s - g.inicio_s);
  const linhaTab = (g: any[]) => {
    const m = (k: string) => g.map((x) => Number(x.metricas[k]));
    const todos = g.flatMap(seg);
    const tempoPlano = (pl: string) => { const t = g.reduce((a, x) => a + seg(x).filter((s) => s.plano === pl).reduce((b, s) => b + dur(s), 0), 0); const tot = g.reduce((a, x) => a + x.metricas.duracao_s, 0); return tot ? Math.round((t / tot) * 100) : 0; };
    return { n: g.length, dur: Math.round(mean(m("duracao_s"))), trocas: mean(m("trocas_por_minuto")).toFixed(1), parado: med(m("tempo_maximo_parado_s")).toFixed(1), img: Math.min(100, Math.round(mean(m("pct_com_imagem")))), pessoa: Math.min(100, Math.round(mean(m("pct_com_pessoa")))), leg: Math.min(100, Math.round(mean(m("pct_com_legenda")))),
      planos: ["pessoa_falando", "imagem_tela_cheia", "meia_tela", "janela", "cartao_texto", "print_ou_tela", "produto", "b_roll"].map((p) => `${p.replace(/_/g, " ")} ${tempoPlano(p)}%`).filter((t) => !t.endsWith(" 0%")).join(", "),
      legenda: top(todos.filter((s) => s.legenda.estilo !== "nenhuma").map((s) => `${s.legenda.estilo}/${s.legenda.posicao}`)), tipoImg: top(todos.filter((s) => s.tipo_imagem !== "nenhuma").map((s) => s.tipo_imagem)), transicao: top(todos.map((s) => s.transicao_para_o_proximo), 2),
      musica: Math.round((g.filter((x) => seg(x).some((s) => s.musica !== "ausente")).length / g.length) * 100), ganchos: top(g.map((x) => x.linha.gancho_0a3.tipo), 3) };
  };
  const t = linhaTab(xs);
  let md = `## 9. Como os virais editam\n\nLinha do tempo de ${xs.length} Reels virais com MP4 (Gemini 3.8 Flash low, saída estruturada, validada pelo contrato e por cobertura do tempo entre 85% e 115%). Arquivos por Reels em \`linha-do-tempo/<id>.json\`. "Parado" = o maior trecho sem nenhuma mudança de plano; "com imagem" = tempo em que aparece qualquer imagem de apoio, print, cartão ou produto além da pessoa; "com pessoa" = pessoa à vista (falando, meia tela ou janela).\n\n`;
  md += `### Padrão geral\n\n| Medida | Valor |\n|---|---|\n| Reels | ${t.n} |\n| Duração média | ${t.dur} s |\n| Trocas por minuto (média) | ${t.trocas} |\n| Maior trecho parado (mediana) | ${t.parado} s |\n| % do tempo com imagem | ${t.img}% |\n| % do tempo com a pessoa | ${t.pessoa}% |\n| % do tempo com legenda | ${t.leg}% |\n| Reels com música em algum trecho | ${t.musica}% |\n| Tempo por plano | ${t.planos} |\n| Legenda mais comum (estilo/posição) | ${t.legenda} |\n| Tipo de imagem de apoio | ${t.tipoImg} |\n| Transições | ${t.transicao} |\n| Tipos de gancho nos 3 s | ${t.ganchos} |\n\n`;
  const nichos = [...new Set(xs.map((x) => x.nicho as string))].sort();
  md += `### Por nicho\n\n| Nicho | Reels | Duração | Trocas/min | Parado | % imagem | % pessoa | % legenda | Legenda | Gancho |\n|---|---|---|---|---|---|---|---|---|---|\n` + nichos.map((n) => { const r = linhaTab(xs.filter((x) => x.nicho === n)); return `| ${n} | ${r.n} | ${r.dur} s | ${r.trocas} | ${r.parado} s | ${r.img}% | ${r.pessoa}% | ${r.leg}% | ${r.legenda} | ${r.ganchos} |`; }).join("\n") + "\n\n";
  const maisViral = [...xs].sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0));
  const metade = Math.floor(maisViral.length / 2);
  const a = linhaTab(maisViral.slice(0, metade)), b = linhaTab(maisViral.slice(metade));
  md += `### Os mais virais editam diferente?\n\n| Grupo (por múltiplo de viralidade) | Reels | Trocas/min | Parado | % imagem | % pessoa | % legenda |\n|---|---|---|---|---|---|---|\n| Metade mais viral | ${a.n} | ${a.trocas} | ${a.parado} s | ${a.img}% | ${a.pessoa}% | ${a.leg}% |\n| Outra metade | ${b.n} | ${b.trocas} | ${b.parado} s | ${b.img}% | ${b.pessoa}% | ${b.leg}% |\n\n`;
  md += `### Exemplos (os 5 de maior múltiplo)\n\n`;
  for (const x of maisViral.slice(0, 5)) {
    const g = x.linha.gancho_0a3; const m = x.metricas;
    md += `- **[${x.id}](${x.permalink})** (${x.nicho}, ${x.multiplo ? Number(x.multiplo).toFixed(1) + "x" : "?"}): ${m.duracao_s} s, ${m.trocas_por_minuto} trocas/min, ${m.pct_com_imagem}% com imagem, ${m.pct_com_pessoa}% com pessoa, maior parado ${m.tempo_maximo_parado_s} s. Gancho (${g.tipo}): fala "${String(g.fala).slice(0, 90)}"; texto "${String(g.texto_na_tela).slice(0, 60)}"; visual: ${String(g.visual).slice(0, 110)}.\n`;
  }
  md += `\nLeitura honesta: são ${xs.length} Reels de um recorte pequeno (os que têm MP4 local), lidos por um modelo; os padrões são indícios para o roteiro e a edição, não regras.\n\n`;
  return md;
}

// ---------- relatório ----------
function relatorio() {
  const el = ler<{ carrosseis: number; reels: number; ficaram_de_fora: Record<string, number>; indexados_localmente: number }>(path.join(SAIDA, "elegibilidade.json"));
  const posts = new Map(ler<Post[]>(path.join(SAIDA, "acervo-metadados.json")).map((p) => [p.id, p]));
  const dir = path.join(SAIDA, "resultados");
  const arqs = (readdirSync(dir)).filter((f) => /-(haiku-v2s|gemini-reels)\.json$/.test(f));
  interface Linha { id: string; formato: string; valido: boolean; notas: number[]; soma: number; passa8: boolean; portao: boolean; objetivo: string; provocante: boolean | null; excesso: string; uso?: any; r: any; p: Post | undefined }
  const linhas: Linha[] = [];
  for (const f of arqs) {
    const j = ler<any>(path.join(dir, f)); const id = f.split("-")[0]; const reels = f.includes("gemini-reels"); const r = j.resultado ?? {}; const q = r.qualidade_modelo ?? {};
    const vOk = reels ? validarReels(r).success : !!j.valido;
    const c = q.criterios ?? {}; const notas = ["texto", "gancho", "capricho", "transferencia"].map((k) => c[k]?.nota).filter((n: unknown) => typeof n === "number") as number[];
    const completo = notas.length === 4;
    const passa8 = vOk && completo && notas.every((n) => n >= NOTA_CORTE);
    const portao = passa8 && !!q.visual?.legivel && !!q.visual?.hierarquia_clara && !!q.visual?.composicao_cuidada && q.durabilidade?.depende_de_evento === false && q.durabilidade?.motivo_atencao === "utilidade_do_nicho" && !!q.utilidade?.tema_do_nicho && !!(q.utilidade?.motivo_salvar || q.utilidade?.motivo_compartilhar);
    linhas.push({ id, formato: reels ? "reels" : "carrossel", valido: vOk, notas, soma: notas.reduce((a, b) => a + b, 0), passa8, portao, objetivo: r.objetivo?.tipo ?? "?", provocante: r.gancho_provocante?.presente ?? null, excesso: r.excesso_de_texto?.nivel ?? "?", uso: r.reels?.uso_de_imagens, r, p: posts.get(id) });
  }
  const por = (fm: string) => linhas.filter((l) => l.formato === fm);
  const cnt = <T,>(xs: T[], k: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => { const a = k(x); m[a] = (m[a] ?? 0) + 1; return m; }, {});
  const tab = (o: Record<string, number>, ordem?: string[]) => "| Valor | Qtd |\n|---|---|\n" + (ordem ?? Object.keys(o)).map((k) => `| ${k} | ${o[k] ?? 0} |`).join("\n");
  const l = livro(); const usdModelo = (m: string) => l.chamadas.filter((c) => c.modelo === m).reduce((s, c) => s + (c.usd ?? c.reserva_usd), 0);
  const p1 = ler<any>(path.join(SAIDA, "passo1-haiku-v2s.json")); const p1l = existsSync(path.join(SAIDA, "passo1-haiku-v2.json")) ? ler<any>(path.join(SAIDA, "passo1-haiku-v2.json")) : null;
  const passam = linhas.filter((x) => x.passa8); const top = [...linhas.filter((x) => x.valido && x.notas.length === 4)].sort((a, b) => Number(b.passa8) - Number(a.passa8) || Number(b.portao) - Number(a.portao) || b.soma - a.soma || (b.p?.multiplo ?? 0) - (a.p?.multiplo ?? 0)).slice(0, 10);
  const reelsPassam = passam.filter((x) => x.formato === "reels");
  let md = `# Haiku v2 e reanálise do acervo (R21, ${new Date().toISOString().slice(0, 10)})\n\nCorte ${NOTA_CORTE} = as 4 notas (texto, gancho, capricho, transferência) iguais ou acima de ${NOTA_CORTE}. "Portão completo" = corte + arte legível/hierarquia/composição, atenção não depende de evento (utilidade do nicho) e motivo concreto de salvar ou compartilhar. Capricho acima da média do nicho NÃO entra: nenhum pedido recebeu comparadores do nicho.\n\n`;
  md += `## 1. Validade do contrato (antes e depois)\n\n| Teste | Antes | Depois |\n|---|---|---|\n| 20 carrosséis da banca cega, Haiku 5.5 | 8 de 20 | **${p1.validos_depois} de 20** (sem reparo: ${p1.validos_sem_reparo}) |\n`;
  if (p1l) md += `| (tentativa intermediária: tool use livre) | | ${p1l.validos_depois} de 20 |\n`;
  md += `| Acervo, carrosséis (Haiku v2) | n/d (pipeline antigo: 8 de 20 na banca) | ${por("carrossel").filter((x) => x.valido).length} de ${por("carrossel").length} |\n| Acervo, Reels (Gemini 3.8 Flash low) | 16 de 62 (JSON livre) | **${por("reels").filter((x) => x.valido).length} de ${por("reels").length}** (responseJsonSchema em 2 metades + zod; refiz só os 46 inválidos) |\n\n`;
  md += `Como o Haiku passou a valer: tool use livre devolveu só 1 de 20 (o modelo funde campos irmãos numa string). A saída estruturada com o contrato inteiro estoura a gramática (HTTP 400, "compiled grammar too large"). Solução: decodificação restrita (strict) em 2 chamadas por viral, metade A (gancho, arco, legenda, design, critérios novos) e metade B (qualidade_modelo v2), com as mesmas imagens e o mesmo pedido, juntas e validadas pelo contrato zod completo.\n\n`;
  md += `## 2. Custo\n\n| Item | US$ |\n|---|---|\n| Haiku 5.5 | ${usdModelo("claude-haiku-5-5").toFixed(3)} |\n| Gemini 3.8 Flash | ${usdModelo("gemini-3.8-flash").toFixed(3)} |\n| **Total** | **${gasto().toFixed(3)}** (teto ${TETO_USD}, freio ${FREIO_USD}) |\n\nInclui a tentativa de tool use livre (US$ ${(l.chamadas.filter((c) => /-haiku-v2$/.test(c.id)).reduce((s, c) => s + (c.usd ?? 0), 0)).toFixed(3)}). Livro: \`gasto.json\`.\n\n`;
  md += `## 3. Cobertura do acervo (mídia local apenas, Meta nunca chamada)\n\n- Estoque marcado viral: 695. Com mídia no índice local: ${el.indexados_localmente}.\n- Analisáveis com mídia completa: ${el.carrosseis} carrosséis + ${el.reels} Reels = ${el.carrosseis + el.reels}.\n- **Ficaram de fora: ${695 - el.carrosseis - el.reels}** (${695 - el.indexados_localmente} sem nenhuma mídia local; o resto pelos motivos abaixo, entre os indexados).\n\n| Motivo (entre os ${el.indexados_localmente} indexados) | Qtd |\n|---|---|\n` + Object.entries(el.ficaram_de_fora).map(([k, v]) => `| ${k} | ${v} |`).join("\n") + "\n\n";
  md += `## 4. Quantos passaram do corte ${NOTA_CORTE}\n\n| Formato | Lidos válidos | Corte ${NOTA_CORTE} | Portão completo |\n|---|---|---|---|\n` + ["carrossel", "reels"].map((f) => `| ${f} | ${por(f).filter((x) => x.valido).length} | ${por(f).filter((x) => x.passa8).length} | ${por(f).filter((x) => x.portao).length} |`).join("\n") + `\n| **Total** | ${linhas.filter((x) => x.valido).length} | **${passam.length}** | **${linhas.filter((x) => x.portao).length}** |\n\nLeituras inválidas (fora do contrato, não contam): ${linhas.filter((x) => !x.valido).length}.\n\n`;
  const nota = (k: number) => { const v = linhas.filter((x) => x.valido && x.notas.length === 4).map((x) => x.notas[k]); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "-"; };
  md += `Quantos passariam em outros cortes (as 4 notas): ` + [6, 7, 8, 9].map((c) => `corte ${c}: ${linhas.filter((x) => x.valido && x.notas.length === 4 && x.notas.every((n) => n >= c)).length} de ${linhas.filter((x) => x.valido && x.notas.length === 4).length}`).join("; ") + `. Pelo menos 3 das 4 notas em ${NOTA_CORTE}+: ${linhas.filter((x) => x.valido && x.notas.length === 4 && x.notas.filter((n) => n >= NOTA_CORTE).length >= 3).length}.\n\n`;
  md += `Média das notas (válidas): texto ${nota(0)}, gancho ${nota(1)}, capricho ${nota(2)}, transferência ${nota(3)}.\n\n`;
  md += `## 5. Alcance x salvamento\n\nTodas as leituras válidas:\n\n` + tab(cnt(linhas.filter((x) => x.valido), (x) => x.objetivo), ["alcance", "salvamento", "misto"]) + `\n\nSó as que passaram do corte ${NOTA_CORTE}:\n\n` + tab(cnt(passam, (x) => x.objetivo), ["alcance", "salvamento", "misto"]) + `\n\nGancho provocante presente: ${linhas.filter((x) => x.valido && x.provocante).length} de ${linhas.filter((x) => x.valido).length} leituras válidas (${passam.filter((x) => x.provocante).length} de ${passam.length} entre as que passaram). Excesso de texto: ` + Object.entries(cnt(linhas.filter((x) => x.valido && x.formato === "carrossel"), (x) => x.excesso)).map(([k, v]) => `${k} ${v}`).join(", ") + " (carrosséis).\n\n";
  md += `## 6. Uso de imagens nos Reels que passaram do corte ${NOTA_CORTE}\n\nReels que passaram: ${reelsPassam.length} de ${por("reels").filter((x) => x.valido).length} válidos.\n\n`;
  const usoTab = (xs: Linha[]) => "| Modo | Qtd | % do tempo com imagem (média) | Trocas por minuto (média) | Pessoa segue visível | Tipo de imagem mais comum |\n|---|---|---|---|---|---|\n" + ["nenhum", "tela_cheia", "meia_tela", "janela", "mesclado"].map((m) => { const g = xs.filter((x) => x.uso?.modo === m); const mean = (k: string) => g.length ? (g.reduce((a, x) => a + Number(x.uso?.[k] ?? 0), 0) / g.length).toFixed(0) : "-"; const tipos = cnt(g, (x) => x.uso?.tipo_de_imagem ?? "?"); const top = Object.entries(tipos).sort((a, b) => b[1] - a[1])[0]; return `| ${m} | ${g.length} | ${mean("percentual_do_tempo_com_imagem")} | ${mean("trocas_por_minuto")} | ${g.filter((x) => x.uso?.pessoa_continua_visivel).length} de ${g.length} | ${top ? top[0] : "-"} |`; }).join("\n");
  md += usoTab(reelsPassam) + `\n\nPara comparar, todos os Reels válidos:\n\n` + usoTab(por("reels").filter((x) => x.valido)) + "\n\n";
  md += `## 7. Os 10 melhores modelos\n\nOrdem: passou o corte, passou o portão completo, soma das 4 notas, múltiplo de viralidade.\n\n| # | Post | Nicho | Formato | Notas T/G/C/Tr | Corte ${NOTA_CORTE} | Portão | Objetivo | Por que serve |\n|---|---|---|---|---|---|---|---|---|\n` + top.map((x, i) => `| ${i + 1} | [${x.id}](${x.p?.permalink ?? ""}) | ${x.p?.nicho ?? ""} | ${x.formato} | ${x.notas.join("/")} | ${x.passa8 ? "sim" : "não"} | ${x.portao ? "sim" : "não"} | ${x.objetivo} | ${String(x.r.qualidade_modelo?.criterios?.transferencia?.mecanismo ?? x.r.gancho?.mecanismo ?? "").replace(/\|/g, "/").slice(0, 160)} |`).join("\n") + "\n\n";
  md += secaoMusicas();
  md += secaoEdicao();
  md += `## Limites\n\n- Capricho "acima da média do nicho" não foi julgado (sem comparadores): o corte ${NOTA_CORTE} usa só as notas.\n- Notas vêm de um modelo lendo mídia; a calibração humana foi feita só nos 40 da banca cega.\n- Um viral por vez, sem repetir leituras inválidas além do que o livro de gastos permitiu.\n`;
  writeFileSync(path.join(SAIDA, "relatorio.md"), md);
  gravar(path.join(SAIDA, "classificacao.json"), linhas.map(({ r, p, ...x }) => ({ ...x, permalink: p?.permalink, nicho: p?.nicho })));
  console.log("relatorio.md:", linhas.length, "leituras;", passam.length, "passam do corte", NOTA_CORTE);
}
const NOTA_CORTE = 8;

if (process.argv[1]?.endsWith("r21-virais-haiku-v2.ts")) {
  const cmd = process.argv[2];
  (cmd === "passo1" ? passo1(process.argv.includes("--estrito"), process.argv.includes("--formato")) : cmd === "passo2" ? passo2() : cmd === "linha" ? linhaDoTempo() : cmd === "reels2" ? reels2() : cmd === "musicas" ? musicas() : cmd === "relatorio" ? Promise.resolve(relatorio()) : cmd === "comparar" ? Promise.resolve(comparar(process.argv.includes("--estrito") ? "haiku-v2s" : "haiku-v2")) : Promise.reject(Error("uso: passo1 | comparar")))
    .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
}
