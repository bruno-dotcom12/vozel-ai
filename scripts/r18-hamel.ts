// Rodada 18 (Prisma, pedido do Bruno de 07/10): o avaliador pelo método de Hamel Husain. Etapas, uma por modo:
//   --agrupar   análise de erro: o modelo agrupa as anotações de leitura (as minhas e a frase do Bruno) em 5 a 10 categorias, DEPOIS da leitura à mão;
//   --rotular   cada frase do Bruno de treino recebe as categorias (binário por categoria), para dar a taxa de cada uma;
//   --juiz ...  (mais abaixo) os juízes binários e a validação.
// Só a parte de treino do gabarito é lida na análise de erro e na escrita dos juízes: o teste fica para a medição única.
// Gasto anotado como "prisma:hamel:<etapa>", teto US$ 0,80 para tudo (pedido) e US$ 4,60 para a Prisma na rodada (Maestro).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { conjuntoDe } from "./r18-calibrar-avaliador";
import { carregarGabarito } from "@/lib/regras-motor/gabarito";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r18/hamel");
const SP = process.env.R18_HAMEL_AMOSTRA ?? "";
const TETO_HAMEL = 0.8;
const TETO_PRISMA = 5.2;
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

interface Nota { id: string; balde: string; formato: string; nicho: string; parte: string; origem_post: string; fonte: string; frase: string; nota?: number | null }
const gabarito = (): Nota[] => (ler<{ notas: Nota[] }>(path.join(RAIZ, "data/qualidade/../referencias-bruno/gabarito-notas.json")).notas);

async function chamar<T>(rotulo: string, sistema: string, pedido: string, schema: object, reserva: number): Promise<{ json: T; dolares: number }> {
  const { chamarAvaliador, MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  conferirTetoR18("prisma:hamel", TETO_HAMEL, reserva);
  conferirTetoR18("prisma", TETO_PRISMA, reserva);
  const r = await chamarAvaliador(sistema, [], [{ type: "text", text: pedido }], schema, rotulo, 12000);
  anotarR18(`prisma:hamel:${rotulo}`, "anthropic", MODELO_AVALIADOR, r.dolares);
  return { json: r.json as T, dolares: r.dolares };
}

const corte = (t: string, n: number) => (t.replace(/\s+/g, " ").trim().length > n ? `${t.replace(/\s+/g, " ").trim().slice(0, n - 1)}…` : t.replace(/\s+/g, " ").trim());

// ---------- Agrupar ----------

const SCHEMA_GRUPOS = {
  type: "object",
  properties: { categorias: { type: "array", items: { type: "object", properties: { nome: { type: "string" }, definicao: { type: "string" }, ids: { type: "array", items: { type: "string" } } }, required: ["nome", "definicao", "ids"], additionalProperties: false } } },
  required: ["categorias"],
  additionalProperties: false,
};

async function agrupar() {
  const lidas = ler<{ id: string; minha_nota: string }[]>(path.join(PASTA, "notas-de-leitura.json"));
  const porId = new Map(gabarito().map((n) => [n.id, n]));
  const anotacoes = lidas.map((l, i) => `[${i + 1}] (${porId.get(l.id)!.balde}, ${porId.get(l.id)!.formato}) Minha nota: ${l.minha_nota}\n    Frase do Bruno: ${corte(porId.get(l.id)!.frase, 420)}`).join("\n");
  const pedido = `Aqui estão anotações de falha de posts de Instagram para pequenos negócios que o dono do produto (o Bruno) JOGOU FORA ou só aceitaria EDITANDO. Cada item tem a minha anotação do primeiro problema e a frase do próprio Bruno. Agrupe as falhas em 5 a 10 categorias distintas. Para cada categoria dê: um nome claro e específico; uma definição de uma frase que outra pessoa conseguiria aplicar sem ver os exemplos; e os números dos itens que pertencem a ela (um item pode ter mais de uma categoria quando a frase do Bruno cita mais de um problema). Separe falhas que parecem iguais mas têm causa diferente; junte as que têm a mesma causa. Cuidado: não agrupe pela palavra em comum, e sim pelo que deu errado. Use os números dos itens como ids.\n\n${anotacoes}\n\nResponda só com o JSON pedido.`;
  const r = await chamar<{ categorias: { nome: string; definicao: string; ids: string[] }[] }>("agrupar", "Você agrupa falhas de um pipeline de IA em categorias úteis e acionáveis, em português claro.", pedido, SCHEMA_GRUPOS, 0.08);
  writeFileSync(path.join(PASTA, "categorias-propostas.json"), JSON.stringify({ dolares: r.dolares, amostra: lidas.length, categorias: r.json.categorias.map((c) => ({ ...c, n: c.ids.length })) }, null, 1));
  for (const c of r.json.categorias) console.log(`\n## ${c.nome} (${c.ids.length} itens)\n   ${c.definicao}\n   itens: ${c.ids.join(", ")}`);
  console.log(`\nUS$ ${r.dolares.toFixed(4)}`);
}

async function main() {
  mkdirSync(PASTA, { recursive: true });
  void SP;
  if (process.argv.includes("--agrupar")) await agrupar();
  else if (process.argv.includes("--rotular-resto")) await rotularResto();
  else if (process.argv.includes("--rotular")) await rotular();
  else console.log(`Use --agrupar ou --rotular. Hamel até agora: US$ ${gastoR18("prisma:hamel").toFixed(4)} de ${TETO_HAMEL}.`);
}


// ---------- Rotular ----------

interface Categoria { codigo: string; nome: string; definicao: string }
const categorias = (): Categoria[] => ler<{ categorias: Categoria[] }>(path.join(PASTA, "categorias.json")).categorias;

/** As frases de treino que o Bruno escreveu sobre posts do motor que jogaria ou editaria (a base da taxa de cada categoria). */
function frasesDeTreino(): Nota[] {
  return gabarito().filter((n) => n.parte === "treino" && n.origem_post === "motor" && (n.balde === "jogaria" || n.balde === "editaria") && (n.frase ?? "").trim());
}

async function rotular() {
  const cats = categorias();
  const frases = frasesDeTreino();
  const SCHEMA = {
    type: "object",
    properties: { rotulos: { type: "array", items: { type: "object", properties: { k: { type: "integer" }, categorias: { type: "array", items: { type: "string", enum: cats.map((c) => c.codigo) } }, principal: { type: "string", enum: [...cats.map((c) => c.codigo), "nenhuma"] } }, required: ["k", "categorias", "principal"], additionalProperties: false } } },
    required: ["rotulos"],
    additionalProperties: false,
  };
  const sistema = `Você aplica categorias de falha a anotações do dono de um produto (o Bruno) sobre posts de Instagram que ele jogou fora ou só aceitaria editando. Marque uma categoria SÓ quando a frase dele aponta aquele problema (não julgue o post por conta própria: a frase é a anotação do especialista). Uma frase pode ter várias categorias. "principal" é o primeiro problema que ele aponta, ou o de mais peso se ele os lista; "nenhuma" quando a frase não aponta defeito nenhum das categorias.\n\n${cats.map((c) => `- ${c.codigo}: ${c.definicao}`).join("\n")}`;
  const saida: Record<string, { balde: string; formato: string; categorias: string[]; principal: string }> = {};
  const arquivo = path.join(PASTA, "rotulos-treino.json");
  if (existsSync(arquivo)) Object.assign(saida, ler(arquivo));
  const faltam = frases.filter((n) => !saida[n.id]);
  const POR_CHAMADA = 24;
  for (let i = 0; i < faltam.length; i += POR_CHAMADA) {
    const lote = faltam.slice(i, i + POR_CHAMADA);
    const pedido = `${lote.map((n, j) => `[${j + 1}] (${n.balde}, ${n.formato}) ${corte(n.frase, 800)}`).join("\n")}\n\nResponda só com o JSON: {"rotulos": [{"k": 1, "categorias": ["codigo", ...], "principal": "codigo"}, ...]}, um item para cada frase.`;
    const r = await chamar<{ rotulos: { k: number; categorias: string[]; principal: string }[] }>(`rotular-${i / POR_CHAMADA + 1}`, sistema, pedido, SCHEMA, 0.05);
    for (const x of r.json.rotulos) {
      const n = lote[x.k - 1];
      if (n) saida[n.id] = { balde: n.balde, formato: n.formato, categorias: x.categorias, principal: x.principal };
    }
    writeFileSync(arquivo, JSON.stringify(saida, null, 1));
    console.log(`lote ${i / POR_CHAMADA + 1}: US$ ${r.dolares.toFixed(4)}`);
  }
  taxas(saida);
}

function taxas(saida: Record<string, { balde: string; categorias: string[]; principal: string }>) {
  const cats = categorias();
  const todos = Object.values(saida);
  const linhas = cats.map((c) => {
    const tem = (b?: string) => todos.filter((x) => (!b || x.balde === b) && x.categorias.includes(c.codigo)).length;
    const principal = todos.filter((x) => x.principal === c.codigo).length;
    return { codigo: c.codigo, nome: c.nome, citada: tem(), citada_pct: Math.round((tem() / todos.length) * 100), principal, principal_pct: Math.round((principal / todos.length) * 100), jogaria: tem("jogaria"), editaria: tem("editaria") };
  });
  writeFileSync(path.join(PASTA, "taxas-treino.json"), JSON.stringify({ frases: todos.length, jogaria: todos.filter((x) => x.balde === "jogaria").length, editaria: todos.filter((x) => x.balde === "editaria").length, categorias: linhas.sort((a, b) => b.citada - a.citada) }, null, 1));
  console.log(`\n${todos.length} frases de treino (${todos.filter((x) => x.balde === "jogaria").length} jogaria, ${todos.filter((x) => x.balde === "editaria").length} editaria)`);
  for (const l of linhas.sort((a, b) => b.citada - a.citada)) console.log(`${l.codigo.padEnd(24)} citada em ${String(l.citada).padStart(3)} (${String(l.citada_pct).padStart(2)}%)  primeira/principal ${String(l.principal).padStart(3)} (${String(l.principal_pct).padStart(2)}%)  jogaria ${l.jogaria}  editaria ${l.editaria}`);
}


// ---------- Rotular o resto (aprovados e a amostra de teste), só para ter os rótulos ----------

/** Todas as notas postaria com frase (motor e Instagram) e as 24 jogaria da amostra de teste da calibração: a mesma lista do teste que já foi fixada. */
function notasDoResto(): Nota[] {
  const todas = gabarito();
  const porId = new Map(todas.map((n) => [n.id, n]));
  const g = carregarGabarito();
  const teste = g ? conjuntoDe("teste", g).filter((i) => i.balde === "jogaria").map((i) => porId.get(i.id)!).filter(Boolean) : [];
  const aprovadas = todas.filter((n) => n.balde === "postaria" && (n.frase ?? "").trim());
  return [...aprovadas, ...teste].filter((n, i, a) => a.findIndex((m) => m.id === n.id) === i);
}

async function rotularResto() {
  const cats = categorias();
  const arquivo = path.join(PASTA, "rotulos-resto.json");
  const saida: Record<string, { balde: string; parte: string; origem: string; categorias: string[]; principal: string }> = existsSync(arquivo) ? ler(arquivo) : {};
  const faltam = notasDoResto().filter((n) => !saida[n.id]);
  const SCHEMA = {
    type: "object",
    properties: { rotulos: { type: "array", items: { type: "object", properties: { k: { type: "integer" }, categorias: { type: "array", items: { type: "string", enum: cats.map((c) => c.codigo) } }, principal: { type: "string", enum: [...cats.map((c) => c.codigo), "nenhuma"] } }, required: ["k", "categorias", "principal"], additionalProperties: false } } },
    required: ["rotulos"],
    additionalProperties: false,
  };
  const sistema = `Você aplica categorias de falha a anotações do dono de um produto (o Bruno) sobre posts de Instagram. Marque uma categoria SÓ quando a frase dele aponta aquele problema (não julgue o post por conta própria: a frase é a anotação do especialista). Quando a frase só elogia ou não aponta defeito, a lista fica vazia e "principal" é "nenhuma". Uma frase pode ter várias categorias. "principal" é o primeiro problema que ele aponta.\n\n${cats.map((c) => `- ${c.codigo}: ${c.definicao}`).join("\n")}`;
  const POR_CHAMADA = 24;
  for (let i = 0; i < faltam.length; i += POR_CHAMADA) {
    const lote = faltam.slice(i, i + POR_CHAMADA);
    const pedido = `${lote.map((n, j) => `[${j + 1}] (${n.balde}, ${n.formato}) ${corte(n.frase, 800)}`).join("\n")}\n\nResponda só com o JSON: {"rotulos": [{"k": 1, "categorias": ["codigo", ...], "principal": "codigo ou nenhuma"}, ...]}, um item para cada frase.`;
    const r = await chamar<{ rotulos: { k: number; categorias: string[]; principal: string }[] }>(`rotular-resto-${i / POR_CHAMADA + 1}`, sistema, pedido, SCHEMA, 0.05);
    for (const x of r.json.rotulos) {
      const n = lote[x.k - 1];
      if (n) saida[n.id] = { balde: n.balde, parte: n.parte, origem: n.origem_post, categorias: x.categorias, principal: x.principal };
    }
    writeFileSync(arquivo, JSON.stringify(saida, null, 1));
    console.log(`lote ${i / POR_CHAMADA + 1}: US$ ${r.dolares.toFixed(4)}`);
  }
  const todos = Object.values(saida);
  console.log(`${todos.length} notas rotuladas (${todos.filter((x) => x.balde === "postaria").length} aprovadas, ${todos.filter((x) => x.balde !== "postaria").length} jogadas).`);
  for (const b of ["postaria", "jogaria"]) console.log(`${b}: ${JSON.stringify(Object.fromEntries(cats.map((c) => [c.codigo, todos.filter((x) => x.balde === b && x.categorias.includes(c.codigo)).length]).filter(([, n]) => (n as number) > 0)))}`);
}

// ---------- Execução (no fim do arquivo, depois de todas as constantes) ----------
if (process.argv[1]?.endsWith("r18-hamel.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
