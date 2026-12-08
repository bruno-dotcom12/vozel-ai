// Rodada 15C (Fase 2): o teste congelado do avaliador (docs/rodada-15c/pedido-fase2-prisma.md, item 5). O juiz ordena
// os cartões de avaliacoes-bruno.json como o Bruno, em duas medidas sempre ditas juntas:
//   (a) só o que o Bruno marcou (balde ou nota dele);
//   (b) com as propostas da tabela de baldes (fase1/tabela-baldes.json), rotuladas "provisório" até ele confirmar.
// Ficam fora:
//   - as 24 referências de design (viram âncoras visuais);
//   - as repetições escondidas (sem resposta);
//   - os incertos;
//   - o cartão 6 (âncora do adendo de 05/10, par 6 x 11);
//   - os sem mídia guardada pelo radar;
//   - na medida (b), as frases de "pessoa famosa, sem design" (falam de servir de referência, não da qualidade do post).
// Pares só do mesmo formato (carrossel com carrossel; imagem, print e bastidor como post único), julgados nas duas
// ordens. Regra de separação: este script só imprime números; os detalhes vão para um arquivo que quem ajusta o prompt
// não lê.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-teste-congelado.ts [--pares 100] [--so-contar]
//   npx tsx --tsconfig tsconfig.json scripts/r15c-teste-congelado.ts --so-medir   (sem chamada: refaz as medidas com os
//   julgamentos guardados em progresso.json e os rótulos de agora; a proposta que o Bruno confirmou conta como dele)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR15c, conferirTeto, gastoR15c } from "./r15c-gasto";
import type { ImagemPeca } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const REF = path.join(RAIZ, "data/referencias-bruno");
const MIDIA = path.join(RAIZ, ".radar-midia");
const ARTES_R15 = path.join(RAIZ, "data/qualidade/r15/amostra/artes");
const PASTA = path.join(RAIZ, "data/qualidade/r15c/teste-congelado");
const PROGRESSO = path.join(PASTA, "progresso.json");
const ANCORA_DO_ADENDO = 6;
const LADO_IMG = 512;
const MAX_IMAGENS = 3;
const MAX_POR_PECA = 7;
const LIMIAR_JOGARIA = 50;

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const arg = (n: string, d: number) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};

interface Cartao { n: number; id: string; origem: string; nicho: string; formato: string; balde: string | null; nota: number | null; referencia_design: boolean; repeticao: boolean }
interface Proposta { n: number; balde_proposto: string; nota_proposta: number | null; serve_de_referencia: string; bruno_confirma?: string | null }
interface ComTexto { n: number; laminas: string[]; legenda: string }
interface Item { n: number; id: string; origem: string; nicho: string; formato: "carrossel" | "unico" | "roteiro"; rotulo: number; nota: number | null; fonte: "dele" | "provisorio" }

const BALDE: Record<string, number> = { postaria: 2, editaria: 1, jogaria: 0, "jogaria fora": 0 };

function itensDoTeste(): { itens: Item[]; semMidia: number[]; foraFamosa: number } {
  const cartoes = ler<{ avaliacoes: Cartao[] }>(path.join(REF, "avaliacoes-bruno.json")).avaliacoes;
  const prop = new Map(ler<{ propostas: Proposta[] }>(path.join(REF, "fase1/tabela-baldes.json")).propostas.map((p) => [p.n, p]));
  const itens: Item[] = [];
  const semMidia: number[] = [];
  let foraFamosa = 0;
  for (const c of cartoes) {
    if (c.referencia_design || c.repeticao || c.n === ANCORA_DO_ADENDO) continue;
    let rotulo: number, nota: number | null, fonte: Item["fonte"];
    if (c.balde) [rotulo, nota, fonte] = [BALDE[c.balde], c.nota, "dele"];
    else {
      const p = prop.get(c.n);
      if (!p || !(p.balde_proposto in BALDE)) continue;
      if (p.serve_de_referencia.startsWith("não: pessoa famosa")) {
        foraFamosa++;
        continue;
      }
      // A proposta que o Bruno confirmou (bruno_confirma "ok...") é dele.
      [rotulo, nota, fonte] = [BALDE[p.balde_proposto], p.nota_proposta, /^ok/i.test(p.bruno_confirma ?? "") ? "dele" : "provisorio"];
    }
    const formato = c.formato === "carrossel" ? "carrossel" : c.formato === "roteiro" ? "roteiro" : "unico";
    if (formato !== "roteiro" && !arquivosDeImagem(c).length) {
      semMidia.push(c.n);
      continue;
    }
    itens.push({ n: c.n, id: c.id, origem: c.origem, nicho: c.nicho, formato, rotulo, nota, fonte });
  }
  return { itens, semMidia, foraFamosa };
}

const numero = (f: string) => Number(/(\d+)\.\w+$/.exec(f)?.[1] ?? 0);

/** As imagens da peça: capa, segunda e última (o carrossel) ou a imagem única. */
function arquivosDeImagem(c: { id: string; origem: string }): string[] {
  let todos: string[] = [];
  if (c.origem === "motor") {
    if (existsSync(ARTES_R15)) todos = readdirSync(ARTES_R15).filter((f) => f.startsWith(`${c.id}-s`) && f.endsWith(".png")).sort((a, b) => numero(a) - numero(b)).map((f) => path.join(ARTES_R15, f));
  } else {
    const mid = c.id.replace(/^ig-/, "");
    for (const nicho of existsSync(MIDIA) ? readdirSync(MIDIA) : []) {
      const dir = path.join(MIDIA, nicho, mid);
      if (!existsSync(dir)) continue;
      const fs = readdirSync(dir).filter((f) => /\.(jpg|jpeg|png|webp)$/.test(f));
      const laminas = fs.filter((f) => /^l\d+\./.test(f)).sort((a, b) => numero(a) - numero(b));
      todos = (laminas.length ? laminas : fs.filter((f) => f.startsWith("capa"))).map((f) => path.join(dir, f));
    }
  }
  if (todos.length <= MAX_IMAGENS) return todos;
  return [todos[0], todos[1], todos[todos.length - 1]];
}

async function imagem(arquivo: string): Promise<ImagemPeca> {
  const sharp = (await import("sharp")).default;
  const buf = await sharp(readFileSync(arquivo)).resize(LADO_IMG, LADO_IMG, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { media_type: "image/jpeg", data: buf.toString("base64") };
}

function textoDaPeca(t: ComTexto | undefined): string | undefined {
  if (!t) return undefined;
  const legenda = (t.legenda ?? "").trim();
  return [`Texto das lâminas (como aparece na arte):`, ...t.laminas.map((l, i) => `${i + 1}. ${l.replace(/\n+/g, " / ")}`), ...(legenda ? [`Legenda: ${legenda.length > 600 ? `${legenda.slice(0, 600)}...` : legenda}`] : [])].join("\n");
}

/** Pares do mesmo formato com rótulos diferentes: todos os de (a), todos os entre peças da r15 e o resto sorteado. */
function escolherPares(itens: Item[], alvo: number): [Item, Item][] {
  const todos: [Item, Item][] = [];
  for (let i = 0; i < itens.length; i++)
    for (let j = i + 1; j < itens.length; j++)
      if (itens[i].formato === itens[j].formato && itens[i].formato !== "roteiro" && itens[i].rotulo !== itens[j].rotulo) todos.push([itens[i], itens[j]]);
  const chave = (p: [Item, Item]) => `${p[0].n}-${p[1].n}`;
  const fixos = todos.filter(([a, b]) => (a.fonte === "dele" && b.fonte === "dele") || (a.origem === "motor" && b.origem === "motor"));
  const vezes = new Map<number, number>();
  const conta = ([a, b]: [Item, Item]) => [a, b].forEach((x) => vezes.set(x.n, (vezes.get(x.n) ?? 0) + 1));
  fixos.forEach(conta);
  let s = 20261005;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const resto = todos.filter((p) => !fixos.some((f) => chave(f) === chave(p))).map((p) => ({ p, r: rnd() })).sort((a, b) => a.r - b.r).map((x) => x.p);
  const escolhidos = [...fixos];
  for (const p of resto) {
    if (escolhidos.length >= alvo) break;
    if ((vezes.get(p[0].n) ?? 0) >= MAX_POR_PECA || (vezes.get(p[1].n) ?? 0) >= MAX_POR_PECA) continue;
    escolhidos.push(p);
    conta(p);
  }
  return escolhidos;
}

interface ResultadoParTeste { a: number; b: number; vencedor: "a" | "b" | "empate"; dolares: number; ordens: unknown }
interface Progresso { notas: Record<string, { score: number; dolares: number; portao: boolean; notas: unknown }>; pares: Record<string, ResultadoParTeste> }

async function main() {
  const { itens, semMidia, foraFamosa } = itensDoTeste();
  const soMedir = process.argv.includes("--so-medir");
  // Só medir: os pares são os que já foram julgados (progresso.json), sem chamada nova.
  const julgadosAntes: Progresso | null = soMedir && existsSync(PROGRESSO) ? ler<Progresso>(PROGRESSO) : null;
  if (soMedir && !julgadosAntes) throw new Error("Sem progresso.json: nada para medir.");
  const porNumero = new Map(itens.map((i) => [i.n, i]));
  const pares: [Item, Item][] = julgadosAntes
    ? Object.values(julgadosAntes.pares).map((r) => [porNumero.get(r.a), porNumero.get(r.b)] as [Item | undefined, Item | undefined]).filter((x): x is [Item, Item] => !!x[0] && !!x[1])
    : escolherPares(itens, arg("--pares", 100));
  const a = itens.filter((i) => i.fonte === "dele");
  console.log(`Itens no teste: ${itens.length} (${a.length} com rótulo do Bruno, ${itens.length - a.length} provisórios). Fora: ${semMidia.length} sem mídia (${semMidia.join(", ")}), ${foraFamosa} de pessoa famosa na medida (b), o cartão ${ANCORA_DO_ADENDO} (âncora).`);
  console.log(`Pares: ${pares.length} (${pares.filter(([x, y]) => x.fonte === "dele" && y.fonte === "dele").length} só com rótulo do Bruno).`);
  if (process.argv.includes("--so-contar")) return;

  const { avaliarPeca, compararPosts, bradleyTerry } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const { ANCORAS } = await import("@/lib/qualidade/avaliador/ancoras");
  const { PESOS } = await import("@/lib/qualidade/avaliador/tipos");
  const { wilson, bootstrapPorPeca, isotonica } = await import("@/lib/qualidade/avaliador/estatistica");
  const prog: Progresso = julgadosAntes ?? (existsSync(PROGRESSO) ? ler<Progresso>(PROGRESSO) : { notas: {}, pares: {} });
  if (!soMedir) {
  const textos = new Map(ler<ComTexto[]>(path.join(REF, "fase1/frases-com-texto.json")).map((t) => [t.n, t]));
  const excluir = itens.map((i) => i.id);
  // Âncora visual: a capa da referência, quando o radar guardou.
  const capasRef = new Map<string, ImagemPeca>();
  for (const r of ANCORAS.referencias) {
    const arq = arquivosDeImagem({ id: r.id, origem: "instagram" })[0];
    if (arq) capasRef.set(r.id, await imagem(arq));
  }
  const imagemDaReferencia = (id: string) => capasRef.get(id) ?? null;
  const pecas = new Map<number, { texto?: string; imagens: ImagemPeca[] }>();
  for (const i of itens) pecas.set(i.n, { texto: textoDaPeca(textos.get(i.n)), imagens: await Promise.all(arquivosDeImagem(i).map(imagem)) });

  mkdirSync(PASTA, { recursive: true });
  const salvar = () => writeFileSync(PROGRESSO, JSON.stringify(prog));
  let chamada = 0;

  // 1. Nota absoluta de cada item (perguntas sim/não).
  for (const i of itens) {
    if (prog.notas[i.n]) continue;
    conferirTeto(0.05);
    const p = pecas.get(i.n)!;
    const r = await avaliarPeca({ texto: p.texto, imagens: p.imagens, contexto: `Nicho: ${i.nicho}` }, [], { rotacao: Math.floor(chamada++ / 8), excluir, imagemDaReferencia });
    anotarR15c(`teste:nota:${i.n}`, MODELO_AVALIADOR, r.dolares);
    const score = (Object.keys(PESOS) as (keyof typeof PESOS)[]).reduce((t, c) => t + (PESOS[c] * r.notas[c].nota) / 10, 0);
    prog.notas[i.n] = { score: Math.round(score * 10) / 10, dolares: r.dolares, portao: r.portao.length > 0, notas: r.notas };
    salvar();
  }
  // 2. Pares nas duas ordens.
  for (const [x, y] of pares) {
    const k = `${x.n}-${y.n}`;
    if (prog.pares[k]) continue;
    conferirTeto(0.06);
    const px = pecas.get(x.n)!, py = pecas.get(y.n)!;
    const r = await compararPosts(
      { id: String(x.n), formato: x.formato, texto: px.texto, imagens: px.imagens, nicho: x.nicho },
      { id: String(y.n), formato: y.formato, texto: py.texto, imagens: py.imagens, nicho: y.nicho },
      { rotacao: Math.floor(chamada / 8), excluir, imagemDaReferencia },
    );
    chamada += 2;
    anotarR15c(`teste:par:${k}`, MODELO_AVALIADOR, r.dolares);
    prog.pares[k] = { a: x.n, b: y.n, vencedor: r.vencedor, dolares: r.dolares, ordens: r.ordens };
    salvar();
  }
  }

  // 3. As medidas (só números na tela).
  const porN = new Map(itens.map((i) => [i.n, i]));
  const julgados = pares.map(([x, y]) => prog.pares[`${x.n}-${y.n}`]).filter(Boolean).map((r) => {
    const [x, y] = [porN.get(r.a)!, porN.get(r.b)!];
    const certo = r.vencedor === "empate" ? null : (r.vencedor === "a") === (x.rotulo > y.rotulo);
    return { a: String(r.a), b: String(r.b), certo, soDele: x.fonte === "dele" && y.fonte === "dele", r15: x.origem === "motor" && y.origem === "motor" };
  });
  const medida = (ps: typeof julgados) => {
    const dec = ps.filter((p) => p.certo !== null) as (typeof julgados[number] & { certo: boolean })[];
    const k = dec.filter((p) => p.certo).length;
    const [lo, hi] = wilson(k, dec.length);
    const boot = dec.length ? bootstrapPorPeca(dec, (s) => s.filter((p) => p.certo).length / s.length, { reamostras: 2000, semente: 11 }) : [0, 1];
    return { pares: ps.length, decididos: dec.length, certos: k, acerto: dec.length ? k / dec.length : NaN, cobertura: ps.length ? dec.length / ps.length : NaN, wilson: [lo, hi], bootstrap: boot };
  };
  const recall = (lista: Item[]) => {
    const jog = lista.filter((i) => i.rotulo === 0 && prog.notas[i.n]);
    const outros = lista.filter((i) => i.rotulo > 0 && prog.notas[i.n]);
    return {
      jogaria: jog.length,
      pegos: jog.filter((i) => prog.notas[i.n].score < LIMIAR_JOGARIA).length,
      alarme_falso: outros.filter((i) => prog.notas[i.n].score < LIMIAR_JOGARIA).length,
      outros: outros.length,
    };
  };
  const comNota = itens.filter((i) => i.nota !== null && prog.notas[i.n]);
  const iso = isotonica(comNota.map((i) => prog.notas[i.n].score), comNota.map((i) => i.nota as number));
  const escala = [30, 40, 50, 60, 67, 70, 80].map((v) => ({ juiz: v, bruno: Math.round(iso(v) * 10) / 10 }));
  const forca = bradleyTerry(itens.map((i) => String(i.n)), julgados.map((p, k) => ({ a: p.a, b: p.b, vencedor: prog.pares[`${pares[k][0].n}-${pares[k][1].n}`].vencedor })));
  const spearman = (xs: number[], ys: number[]) => {
    const rank = (v: number[]) => { const o = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]); const r = new Array(v.length); let i = 0; while (i < o.length) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r as number[]; };
    const [rx, ry] = [rank(xs), rank(ys)];
    const m = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
    const [mx, my] = [m(rx), m(ry)];
    const cov = rx.reduce((s, x, i) => s + (x - mx) * (ry[i] - my), 0);
    return cov / Math.sqrt(rx.reduce((s, x) => s + (x - mx) ** 2, 0) * ry.reduce((s, y) => s + (y - my) ** 2, 0));
  };
  const comPar = itens.filter((i) => i.formato !== "roteiro");
  // Avaliador da 15B lado a lado: só nas peças da r15 (ele lê texto; a média das duas rodadas da calibração final).
  const b15 = ler<{ pecas: { id: string; rodadas: { criterios: Record<string, number> }[] }[] }>(path.join(RAIZ, "data/qualidade/r15b/avaliador/calibracao-final.json"));
  const nota15b = new Map(b15.pecas.map((p) => [p.id, p.rodadas.reduce((s, r) => s + Object.values(r.criterios).reduce((t, v) => t + v, 0), 0) / p.rodadas.length]));
  const paresR15 = pares.filter(([x, y]) => x.origem === "motor" && y.origem === "motor");
  const certo15b = paresR15.filter(([x, y]) => {
    const [nx, ny] = [nota15b.get(x.id), nota15b.get(y.id)];
    return nx !== undefined && ny !== undefined && nx !== ny && (nx > ny) === (x.rotulo > y.rotulo);
  }).length;

  const res = {
    em: new Date().toISOString(),
    modelo: MODELO_AVALIADOR,
    itens: { total: itens.length, dele: a.length, provisorios: itens.length - a.length, sem_midia: semMidia, fora_famosa: foraFamosa },
    a: medida(julgados.filter((p) => p.soDele)),
    b: medida(julgados),
    r15: { novo: medida(julgados.filter((p) => p.r15)), avaliador_15b: { pares: paresR15.length, certos: certo15b } },
    recall_jogaria: { limiar: LIMIAR_JOGARIA, a: recall(a), b: recall(itens) },
    escala_isotonica: { pontos: comNota.length, tabela: escala },
    spearman_bt_rotulo: spearman(comPar.map((i) => forca[String(i.n)]), comPar.map((i) => i.rotulo)),
    spearman_nota_rotulo: spearman(itens.filter((i) => prog.notas[i.n]).map((i) => prog.notas[i.n].score), itens.filter((i) => prog.notas[i.n]).map((i) => i.rotulo)),
    portao_voz_ia: Object.values(prog.notas).filter((n) => n.portao).length,
    custo: { teste: Object.values(prog.notas).reduce((s, n) => s + n.dolares, 0) + Object.values(prog.pares).reduce((s, p) => s + p.dolares, 0), fase2: gastoR15c() },
  };
  writeFileSync(path.join(PASTA, soMedir ? "resultado-confirmado.json" : "resultado.json"), JSON.stringify(res, null, 1));
  // Os detalhes (quem errou o quê) ficam só no arquivo, para auditoria; quem ajusta o prompt não lê.
  if (!soMedir) writeFileSync(path.join(PASTA, "detalhes-nao-ler-ao-ajustar.json"), JSON.stringify({ itens, pares: prog.pares, notas: prog.notas, forca }, null, 1));
  console.log(JSON.stringify(res, null, 1));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
