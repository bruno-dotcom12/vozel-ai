// Rodada 18 (Prisma, pedido do Bruno de 07/10): valida os juízes binários (src/lib/qualidade/avaliador/juizes.ts) no gabarito do Bruno,
// pelo método de Hamel Husain (skills write-judge-prompt e validate-evaluator). Etapas:
//   --plano                  mostra os conjuntos e os rótulos (contagens), sem gastar;
//   --rodar <dev|teste|gente-teste|amostra-r18> [--juizes voz_ia,caso_real]   roda os juízes, um prompt por modo, 10 posts por chamada, e guarda crítica e veredito;
//   --montar-amostra         monta o texto dos 8 posts da amostra R18 (a pasta da amostra fica fora do git) e guarda os rótulos que li nas frases do Bruno;
//   --analisar <conjunto>    TPR e TNR de cada juiz, as regras que juntam os juízes, intervalo por bootstrap;
//   --preregistrar           escolhe a regra SÓ no desenvolvimento e grava o pré-registro (para commitar antes do teste).
// O teste só roda com o pré-registro commitado e a mesma redação dos juízes (hash). Gasto: "prisma:hamel:juiz:...", teto US$ 0,80 do pedido.
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { conjuntoDe } from "./r18-calibrar-avaliador";
import { carregarGabarito } from "@/lib/regras-motor/gabarito";
import {
  IDS_DOS_EXEMPLOS,
  MODOS_DE_JUIZ,
  REGRAS_DA_VOLTA_2,
  REGRAS_DOS_JUIZES,
  SCHEMA_DO_JUIZ,
  lerVeredictos,
  pedidoDoJuiz,
  seguraPost,
  sistemaDoJuiz,
  temParedeDeTexto,
  type ModoDeJuiz,
  type RegraDosJuizes,
  type Veredito,
  type VereditoDoPost,
} from "@/lib/qualidade/avaliador/juizes";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r18/hamel");
const GABARITO = path.join(RAIZ, "data/referencias-bruno/gabarito-notas.json");
const TETO_HAMEL = 1.25;
const TETO_PRISMA = 5.2;
const POR_CHAMADA = 10;
const AMOSTRAS_DO_BOOTSTRAP = 2000;
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

type Conjunto = "dev" | "teste" | "gente-teste" | "amostra-r18";
const CONJUNTOS: Conjunto[] = ["dev", "teste", "gente-teste", "amostra-r18"];
/** A pasta da amostra R18 (fora do git: tem texto de cliente real). Pode vir de outro worktree. */
const PASTA_DA_AMOSTRA = process.env.R18_AMOSTRA ?? path.join(RAIZ, "../r18-motor-seguro/data/qualidade/r18/amostra");
const PASTA_PRIVADA = path.join(PASTA, "amostra-r18");

interface Rotulo { balde: string; categorias: string[]; principal: string; parte?: string; origem?: string }
interface Bruto { id: string; balde: string; formato: string; parte: string; origem_post: string; post: { texto: string } }
export interface Item { id: string; balde: string; formato: string; parte: string; origem: string; texto: string; cats: string[]; /** Rótulos dados à mão por modo (a amostra R18), antes das categorias. */ ys?: Partial<Record<ModoDeJuiz, Veredito>> }

/** O mesmo número fixo por texto da calibração (FNV): as amostras são sempre as mesmas. */
function mistura(t: string): number {
  let h = 2166136261;
  for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}
const porMistura = <T extends { id: string }>(xs: T[]): T[] => [...xs].sort((a, b) => mistura(a.id) - mistura(b.id));

function universo(): Map<string, Item> {
  const brutos = new Map(ler<{ notas: Bruto[] }>(GABARITO).notas.map((n) => [n.id, n]));
  const rotulos: Record<string, Rotulo> = { ...ler<Record<string, Rotulo>>(path.join(PASTA, "rotulos-treino.json")), ...ler<Record<string, Rotulo>>(path.join(PASTA, "rotulos-resto.json")) };
  const mapa = new Map<string, Item>();
  for (const [id, r] of Object.entries(rotulos)) {
    const b = brutos.get(id);
    if (!b?.post?.texto) continue;
    mapa.set(id, { id, balde: r.balde, formato: b.formato, parte: b.parte, origem: b.origem_post, texto: b.post.texto, cats: r.categorias });
  }
  // Os do conjuntoDe que não têm frase (sem rótulo) entram só nas contas por balde.
  const g = carregarGabarito();
  if (g) for (const n of g) if (!mapa.has(n.id)) mapa.set(n.id, { id: n.id, balde: n.balde, formato: n.formato, parte: n.parte, origem: n.origem_post, texto: n.texto, cats: [] });
  return mapa;
}

/** Os rótulos dos humanos por modo: Fail quando a frase do Bruno cita o modo num post que ele joga ou editaria; Pass num aprovado cuja frase não o cita; nos outros casos não há rótulo. */
const CATEGORIA_DO_MODO: Record<ModoDeJuiz, string> = { gancho: "gancho_fraco", voz_ia: "voz_de_ia_e_repeticao", caso_real: "sem_caso_real" };
export function rotuloHumano(i: Pick<Item, "balde" | "cats" | "ys">, modo: ModoDeJuiz): Veredito | null {
  if (i.ys && modo in i.ys) return i.ys[modo] ?? null;
  const cita = i.cats.includes(CATEGORIA_DO_MODO[modo]);
  if (i.balde === "postaria") return cita ? null : "Pass";
  return cita ? "Fail" : null;
}

function conjunto(nome: Conjunto): Item[] {
  const u = universo();
  const g = carregarGabarito();
  if (!g) throw new Error("Sem gabarito.");
  const sem = (xs: Item[]) => xs.filter((i) => !IDS_DOS_EXEMPLOS.includes(i.id));
  const pegos = (ids: { id: string }[]) => ids.map((x) => u.get(x.id)).filter((x): x is Item => !!x);
  if (nome === "dev") {
    const aprovados = sem([...u.values()].filter((i) => i.parte === "treino" && i.balde === "postaria"));
    const doMotor = aprovados.filter((i) => i.origem === "motor");
    const dePessoa = porMistura(aprovados.filter((i) => i.origem === "instagram")).slice(0, 8);
    const jogados = sem(pegos(conjuntoDe("treino", g).filter((i) => i.balde === "jogaria")));
    const editaria = porMistura(sem([...u.values()].filter((i) => i.parte === "treino" && i.balde === "editaria" && i.origem === "motor" && MODOS_DE_JUIZ.some((m) => i.cats.includes(CATEGORIA_DO_MODO[m]))))).slice(0, 6);
    return [...doMotor, ...dePessoa, ...jogados, ...editaria];
  }
  if (nome === "teste") return pegos(conjuntoDe("teste", g));
  if (nome === "amostra-r18") return ler<Item[]>(path.join(PASTA_PRIVADA, "posts.json"));
  return porMistura([...u.values()].filter((i) => i.parte === "teste" && i.balde === "postaria" && i.origem === "instagram"));
}

// ---------- Os arquivos ----------

type Guardado = Partial<Record<ModoDeJuiz, Record<string, VereditoDoPost | null>>>;
interface Arquivo { conjunto: Conjunto; dolares: number; juizes: Guardado }
const arquivoDe = (c: Conjunto) => (c === "amostra-r18" ? path.join(PASTA_PRIVADA, "juizes-amostra-r18.json") : path.join(PASTA, `juizes-${c}.json`));
const lerArquivo = (c: Conjunto): Arquivo => (existsSync(arquivoDe(c)) ? ler<Arquivo>(arquivoDe(c)) : { conjunto: c, dolares: 0, juizes: {} });

/** A redação dos juízes, o formato do pedido, o modelo e o esforço: o que o pré-registro congela. */
async function hashDosJuizes(): Promise<string> {
  const { MODELO_AVALIADOR, esforcoDoAvaliador } = await import("@/lib/qualidade/avaliador/chamada");
  const todo = JSON.stringify({ sistemas: MODOS_DE_JUIZ.map((m) => sistemaDoJuiz(m)), pedido: pedidoDoJuiz([{ formato: "f", texto: "t" }]), schema: SCHEMA_DO_JUIZ, modelo: MODELO_AVALIADOR, esforco: esforcoDoAvaliador(), porChamada: POR_CHAMADA });
  return createHash("sha256").update(todo).digest("hex").slice(0, 16);
}

const ARQUIVO_PREREGISTRO = path.join(PASTA, "preregistro-juizes.json");

function conferirPreregistro(hash: string, modos: readonly ModoDeJuiz[], conjunto: Conjunto) {
  if (!existsSync(ARQUIVO_PREREGISTRO)) throw new Error("Sem pré-registro: rode --preregistrar e commite antes do teste.");
  const p = ler<{ hashDosJuizes: string; juizesDoTeste: string[]; passouNaPortaDoTeste?: boolean }>(ARQUIVO_PREREGISTRO);
  if ((conjunto === "teste" || conjunto === "gente-teste") && p.passouNaPortaDoTeste === false) throw new Error("O desenvolvimento não chegou à porta do teste: o teste não é lido.");
  if ([...modos].sort().join() !== [...p.juizesDoTeste].sort().join()) throw new Error(`O pré-registro fixou os juízes ${p.juizesDoTeste.join(", ")}; o pedido foi ${modos.join(", ")}.`);
  if (p.hashDosJuizes !== hash) throw new Error(`A redação dos juízes mudou depois do pré-registro (${p.hashDosJuizes} contra ${hash}). Refaça o pré-registro (e o desenvolvimento).`);
  const sujo = execSync(`git status --porcelain -- "${ARQUIVO_PREREGISTRO}"`, { encoding: "utf8" }).trim();
  if (sujo) throw new Error("O pré-registro ainda não foi commitado: commite antes de ler o teste.");
}

async function rodar(c: Conjunto, modos: readonly ModoDeJuiz[]) {
  const { chamarAvaliador, MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  if (c !== "dev") conferirPreregistro(await hashDosJuizes(), modos, c);
  mkdirSync(PASTA, { recursive: true });
  mkdirSync(PASTA_PRIVADA, { recursive: true });
  const itens = conjunto(c);
  const arq = lerArquivo(c);
  for (const modo of modos) {
    const feitos = (arq.juizes[modo] ??= {});
    const faltam = itens.filter((i) => !feitos[i.id]);
    console.log(`${c}/${modo}: ${faltam.length} de ${itens.length} posts.`);
    let reserva = 0.04;
    for (let k = 0; k < faltam.length; k += POR_CHAMADA) {
      const lote = faltam.slice(k, k + POR_CHAMADA);
      conferirTetoR18("prisma:hamel", TETO_HAMEL, reserva);
      conferirTetoR18("prisma", TETO_PRISMA, reserva);
      const r = await chamarAvaliador(sistemaDoJuiz(modo), [], [{ type: "text", text: pedidoDoJuiz(lote.map((i) => ({ formato: i.formato, texto: i.texto }))) }], SCHEMA_DO_JUIZ, "hamel-juiz", 8000);
      reserva = Math.max(r.dolares * 1.15, 0.01);
      anotarR18(`prisma:hamel:juiz:${c}:${modo}:${k / POR_CHAMADA + 1}`, "anthropic", MODELO_AVALIADOR, r.dolares);
      arq.dolares = +(arq.dolares + r.dolares).toFixed(5);
      lerVeredictos(r.json, lote.length).forEach((v, j) => (feitos[lote[j].id] = v));
      writeFileSync(arquivoDe(c), JSON.stringify(arq, null, 1));
      console.log(`  lote ${k / POR_CHAMADA + 1}: US$ ${r.dolares.toFixed(4)} (acumulado ${arq.dolares.toFixed(4)})`);
    }
  }
  console.log(`Gasto dos juízes até agora: US$ ${gastoR18("prisma:hamel").toFixed(4)} de ${TETO_HAMEL}.`);
}

// ---------- A conta ----------

/** Gerador fixo para o bootstrap repetir o mesmo intervalo em toda rodada (mulberry32). */
function aleatorio(semente: number) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const percentil = (xs: number[], p: number) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
};

/** Pares (o que o humano disse, o que o juiz disse) por modo; null no juiz fica de fora e é contado à parte. */
interface Par { y: Veredito; p: Veredito }
const taxa = (xs: Par[], y: Veredito) => {
  const dos = xs.filter((x) => x.y === y);
  return dos.length ? dos.filter((x) => x.p === y).length / dos.length : NaN;
};
/** TPR: o humano disse Pass e o juiz também. TNR: o humano disse Fail e o juiz também. */
const metricasDe = (xs: Par[]) => {
  const tpr = taxa(xs, "Pass");
  const tnr = taxa(xs, "Fail");
  return { tpr, tnr, balanceado: (tpr + tnr) / 2 };
};

function intervalo(xs: Par[], f: (b: Par[]) => number, semente: number): [number, number] {
  const aleat = aleatorio(semente);
  const pass = xs.filter((x) => x.y === "Pass");
  const fail = xs.filter((x) => x.y === "Fail");
  const sorteia = (a: Par[]) => Array.from({ length: a.length }, () => a[Math.floor(aleat() * a.length)]);
  const valores: number[] = [];
  for (let i = 0; i < AMOSTRAS_DO_BOOTSTRAP; i++) {
    const v = f([...sorteia(pass), ...sorteia(fail)]);
    if (!Number.isNaN(v)) valores.push(v);
  }
  return [percentil(valores, 0.025), percentil(valores, 0.975)];
}

const pct = (x: number) => (Number.isNaN(x) ? "  n/d" : `${(x * 100).toFixed(0)}%`.padStart(4));
const dec = (x: number) => (Number.isNaN(x) ? "n/d" : x.toFixed(2));

interface Resultado {
  conjunto: Conjunto;
  juizes: Record<string, { n_pass: number; n_fail: number; tpr: number; tnr: number; balanceado: number; ic_tpr: [number, number]; ic_tnr: [number, number]; sem_veredito: number; falsos_pass: string[]; falsos_fail: string[] }>;
  regras: Record<string, { aprovados_segurados: number; aprovados: number; jogados_pegos: number; jogados: number; balanceado: number; ic_balanceado: [number, number] }>;
  parede: { aprovados: number; segurados: number; jogados: number; pegos: number };
}

function analisar(c: Conjunto): Resultado {
  const arq = lerArquivo(c);
  const itens = conjunto(c);
  const saida: Resultado = { conjunto: c, juizes: {}, regras: {}, parede: { aprovados: 0, segurados: 0, jogados: 0, pegos: 0 } };
  console.log(`\n=== ${c}: ${itens.length} posts, custo dos juízes US$ ${arq.dolares.toFixed(4)} ===`);
  const presentes = MODOS_DE_JUIZ.filter((m) => arq.juizes[m] && Object.keys(arq.juizes[m]!).length > 0);
  for (const modo of presentes) {
    const pares: Par[] = [];
    const falsosPass: string[] = [];
    const falsosFail: string[] = [];
    let sem = 0;
    for (const i of itens) {
      const y = rotuloHumano(i, modo);
      const v = arq.juizes[modo]?.[i.id];
      if (y && !v) sem++;
      if (!y || !v) continue;
      pares.push({ y, p: v.resultado });
      if (y === "Fail" && v.resultado === "Pass") falsosPass.push(i.id);
      if (y === "Pass" && v.resultado === "Fail") falsosFail.push(i.id);
    }
    const m = metricasDe(pares);
    const semente = 17 + MODOS_DE_JUIZ.indexOf(modo);
    saida.juizes[modo] = {
      n_pass: pares.filter((x) => x.y === "Pass").length,
      n_fail: pares.filter((x) => x.y === "Fail").length,
      ...m,
      ic_tpr: intervalo(pares, (b) => taxa(b, "Pass"), semente),
      ic_tnr: intervalo(pares, (b) => taxa(b, "Fail"), semente + 100),
      sem_veredito: sem,
      falsos_pass: falsosPass,
      falsos_fail: falsosFail,
    };
    const j = saida.juizes[modo];
    console.log(`${modo.padEnd(9)} Pass ${String(j.n_pass).padStart(2)} Fail ${String(j.n_fail).padStart(2)} | TPR ${pct(m.tpr)} [${pct(j.ic_tpr[0])}-${pct(j.ic_tpr[1])}] | TNR ${pct(m.tnr)} [${pct(j.ic_tnr[0])}-${pct(j.ic_tnr[1])}] | balanceado ${dec(m.balanceado)}${sem ? ` | sem veredito ${sem}` : ""}`);
  }
  // As regras que juntam os juízes, contra o balde: aprovados (postaria) e jogados fora (jogaria).
  const aprovados = itens.filter((i) => i.balde === "postaria");
  const jogados = itens.filter((i) => i.balde === "jogaria");
  const veredictos = (i: Item) => Object.fromEntries(MODOS_DE_JUIZ.map((m) => [m, arq.juizes[m]?.[i.id]?.resultado ?? null])) as Record<ModoDeJuiz, Veredito | null>;
  saida.parede = { aprovados: aprovados.length, segurados: aprovados.filter((i) => temParedeDeTexto(i.texto)).length, jogados: jogados.length, pegos: jogados.filter((i) => temParedeDeTexto(i.texto)).length };
  console.log(`parede de texto (código, >40 palavras numa lâmina): aprovados segurados ${saida.parede.segurados} de ${aprovados.length}; jogados pegos ${saida.parede.pegos} de ${jogados.length}`);
  const VOLTA_2 = !presentes.includes("gancho");
  console.log("regra".padEnd(20), "aprovados segurados   jogados pegos   balanceado [IC 95%]");
  const regras = REGRAS_DOS_JUIZES.filter((r) => (VOLTA_2 ? REGRAS_DA_VOLTA_2.includes(r) : !REGRAS_DA_VOLTA_2.includes(r)));
  for (const regra of regras) {
    const seg = (i: Item) => seguraPost(regra, veredictos(i), temParedeDeTexto(i.texto));
    const pares: Par[] = [...aprovados.map((i) => ({ y: "Pass" as Veredito, p: (seg(i) ? "Fail" : "Pass") as Veredito })), ...jogados.map((i) => ({ y: "Fail" as Veredito, p: (seg(i) ? "Fail" : "Pass") as Veredito }))];
    const m = metricasDe(pares);
    const ic = intervalo(pares, (b) => metricasDe(b).balanceado, 300 + REGRAS_DOS_JUIZES.indexOf(regra));
    const seguradosA = aprovados.filter(seg).length;
    const pegosJ = jogados.filter(seg).length;
    saida.regras[regra] = { aprovados_segurados: seguradosA, aprovados: aprovados.length, jogados_pegos: pegosJ, jogados: jogados.length, balanceado: m.balanceado, ic_balanceado: ic };
    console.log(`${regra.padEnd(20)} ${`${seguradosA} de ${aprovados.length} (${pct(seguradosA / aprovados.length).trim()})`.padEnd(20)} ${`${pegosJ} de ${jogados.length} (${pct(pegosJ / (jogados.length || NaN)).trim()})`.padEnd(15)} ${dec(m.balanceado)} [${dec(ic[0])}-${dec(ic[1])}]`);
  }
  writeFileSync(path.join(PASTA, `analise-juizes-${c}.json`), JSON.stringify(saida, null, 1));
  return saida;
}

// ---------- Pré-registro ----------

/** Os critérios do pedido, fixados antes de olhar qualquer número. */
const CRITERIOS = { acertoBalanceadoMinimo: 0.7, aprovadosSeguradosMaximo: 0.25, jogadosPegosMinimo: 0.6 };
/**
 * A porta do teste, fixada antes de rodar o desenvolvimento da segunda volta: o teste só é lido se a melhor regra no desenvolvimento
 * já tiver acerto balanceado de 0,70 (o do critério). O desenvolvimento é otimista, então quem não chega nele não chega no teste;
 * ler o teste assim só gastaria o dinheiro e queimaria a única leitura.
 */
const PORTA_DO_TESTE = 0.7;
/** Para escolher a regra no desenvolvimento: entre as que seguram no máximo 25% dos aprovados, a de maior acerto balanceado; empate, a que segura menos aprovados, depois a mais simples. */
async function preregistrar() {
  const dev = analisar("dev");
  const candidatas = REGRAS_DA_VOLTA_2.map((r) => ({ regra: r, ...dev.regras[r] }));
  const dentro = candidatas.filter((x) => x.aprovados_segurados / x.aprovados <= CRITERIOS.aprovadosSeguradosMaximo);
  const lista = (dentro.length ? dentro : candidatas).sort((a, b) => b.balanceado - a.balanceado || a.aprovados_segurados - b.aprovados_segurados || REGRAS_DOS_JUIZES.indexOf(a.regra) - REGRAS_DOS_JUIZES.indexOf(b.regra));
  const escolhida = lista[0].regra as RegraDosJuizes;
  const passou = lista[0].balanceado >= PORTA_DO_TESTE;
  const registro = {
    em: new Date().toISOString(),
    passouNaPortaDoTeste: passou,
    portaDoTeste: PORTA_DO_TESTE,
    testeLido: false,
    melhorNoDev: { regra: lista[0].regra, balanceado: lista[0].balanceado },
    hashDosJuizes: await hashDosJuizes(),
    juizesDoTeste: ["voz_ia", "caso_real"],
    juizeSaiu: "gancho: no desenvolvimento da primeira volta acertou 0,63 (TNR 50%) e não separa; fora do teste",
    regraEscolhidaNoDev: escolhida,
    escolhaDentroDoLimiteDoDev: dentro.length > 0,
    dev: { regras: dev.regras, juizes: Object.fromEntries(Object.entries(dev.juizes).map(([k, v]) => [k, { tpr: v.tpr, tnr: v.tnr, n_pass: v.n_pass, n_fail: v.n_fail }])) },
    criterios: CRITERIOS,
    conjuntoDoTeste: "conjuntoDe('teste'): 6 aprovados do motor e 24 jogados fora (sorteio fixo); conferências à parte: 7 aprovados de gente (Instagram) da parte de teste e os 8 posts da amostra R18 com os rótulos de rotulos-amostra-r18.json",
    regraDoTeste: passou ? "uma leitura só; nenhuma mudança na redação, na regra ou no corte depois dela" : "o teste NÃO é lido: o desenvolvimento não chegou à porta; a amostra R18 entra como dados novos, com a redação congelada",
    modelo: "o do avaliador (Sonnet 5.5, esforço low), 10 posts por chamada",
  };
  writeFileSync(ARQUIVO_PREREGISTRO, JSON.stringify(registro, null, 1));
  console.log(`\nPorta do teste (${PORTA_DO_TESTE}): ${passou ? "passou" : "NÃO passou"} (melhor regra ${lista[0].regra}, ${lista[0].balanceado.toFixed(2)}).`);
  console.log(`\nPré-registro gravado: regra ${escolhida}${dentro.length ? "" : " (nenhuma ficou dentro do limite de aprovados segurados no desenvolvimento)"}. Commite ${path.relative(RAIZ, ARQUIVO_PREREGISTRO)} antes do teste.`);
}

// ---------- A amostra R18 (rótulos novos do Bruno) ----------

/** O que li nas frases do Bruno sobre os 8 posts (ele só marcou postaria e editaria). Só entra rótulo quando a frase fala do assunto: elogio à história vale Pass no caso real; "pouco humanizado" vale Fail na voz; o resto fica sem rótulo. */
const ARQUIVO_ROTULOS_R18 = path.join(PASTA, "rotulos-amostra-r18.json");

function textoDoPost(p: { slides?: { titulo?: string; texto?: string }[]; cenas?: { fala?: string; tela?: string }[]; gancho?: string; chamada_final?: string; legendas?: { instagram?: string }; legenda?: string }): string {
  const partes: string[] = [];
  if (p.cenas?.length) {
    partes.push(`Gancho: ${p.gancho ?? ""}`);
    p.cenas.forEach((c, i) => partes.push(`Fala ${i + 1}: ${c.fala ?? ""}${c.tela ? `\nNa tela: ${c.tela}` : ""}`));
    if (p.chamada_final) partes.push(`Chamada final: ${p.chamada_final}`);
  } else {
    (p.slides ?? []).forEach((l, i) => partes.push(`Lâmina ${i + 1}\n${[l.titulo, l.texto].filter(Boolean).join("\n")}`));
  }
  partes.push(`Legenda\n${p.legendas?.instagram ?? p.legenda ?? ""}`);
  return partes.join("\n\n");
}

function montarAmostra() {
  const rotulos = ler<Record<string, { balde: string; voz_ia: Veredito | null; caso_real: Veredito | null }>>(ARQUIVO_ROTULOS_R18);
  const escolhidos = ler<{ escolhidos: { id: string; nicho: string; formato: string }[] }>(path.join(PASTA_DA_AMOSTRA, "escolhidos.json")).escolhidos;
  const itens: Item[] = [];
  for (const e of escolhidos) {
    const pauta = ler<{ nicho: string; analise: { posts?: { id: string }[]; roteiros?: { id: string }[] } }>(path.join(PASTA_DA_AMOSTRA, "pautas", `${e.nicho}.json`));
    const fim = e.id.split("-").pop();
    const post = [...(pauta.analise.posts ?? []), ...(pauta.analise.roteiros ?? [])].find((p) => createHash("sha1").update(`${pauta.nicho}|${p.id}`).digest("hex").slice(0, 10) === fim);
    if (!post) throw new Error(`Sem post para ${e.id}.`);
    const r = rotulos[e.id];
    if (!r) throw new Error(`Sem rótulo para ${e.id}.`);
    itens.push({ id: e.id, balde: r.balde, formato: e.formato, parte: "r18", origem: "motor", texto: textoDoPost(post as Parameters<typeof textoDoPost>[0]), cats: [], ys: { voz_ia: r.voz_ia ?? undefined, caso_real: r.caso_real ?? undefined } });
  }
  mkdirSync(PASTA_PRIVADA, { recursive: true });
  writeFileSync(path.join(PASTA_PRIVADA, "posts.json"), JSON.stringify(itens, null, 1));
  console.log(`${itens.length} posts da amostra R18 em ${path.relative(RAIZ, PASTA_PRIVADA)} (fora do git).`);
}

function plano() {
  for (const c of CONJUNTOS) {
    const itens = conjunto(c);
    console.log(`\n${c}: ${itens.length} posts (${itens.filter((i) => i.balde === "postaria").length} aprovados, ${itens.filter((i) => i.balde === "jogaria").length} jogados, ${itens.filter((i) => i.balde === "editaria").length} editaria)`);
    for (const m of MODOS_DE_JUIZ) {
      const ys = itens.map((i) => rotuloHumano(i, m));
      console.log(`  ${m.padEnd(9)} Pass ${ys.filter((y) => y === "Pass").length}  Fail ${ys.filter((y) => y === "Fail").length}  sem rótulo ${ys.filter((y) => !y).length}`);
    }
  }
  console.log(`\nExemplos dos juízes (fora de dev e teste): ${IDS_DOS_EXEMPLOS.join(", ")}`);
  console.log(`Gasto Hamel até agora: US$ ${gastoR18("prisma:hamel").toFixed(4)} de ${TETO_HAMEL}.`);
}

async function main() {
  const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);
  if (process.argv.includes("--plano")) return plano();
  if (process.argv.includes("--montar-amostra")) return montarAmostra();
  if (process.argv.includes("--hash")) return void console.log(await hashDosJuizes());
  if (process.argv.includes("--rodar")) {
    const c = arg("--rodar") as Conjunto;
    if (!CONJUNTOS.includes(c)) throw new Error("Use --rodar <dev|teste|gente-teste|amostra-r18>.");
    const lista = arg("--juizes");
    const modos = (lista ? lista.split(",") : MODOS_DE_JUIZ) as ModoDeJuiz[];
    if (!modos.every((m) => MODOS_DE_JUIZ.includes(m))) throw new Error("Juízes: gancho, voz_ia, caso_real.");
    return rodar(c, modos);
  }
  if (process.argv.includes("--analisar")) {
    const c = arg("--analisar") as Conjunto;
    if (!CONJUNTOS.includes(c)) throw new Error("Use --analisar <dev|teste|gente-teste|amostra-r18>.");
    return void analisar(c);
  }
  if (process.argv.includes("--preregistrar")) return preregistrar();
  console.log("Use --plano, --rodar <conjunto>, --analisar <conjunto> ou --preregistrar.");
}

if (process.argv[1]?.endsWith("r18-juizes.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
