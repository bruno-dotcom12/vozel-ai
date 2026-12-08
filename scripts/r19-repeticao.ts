// Rodada 19 (Prisma, item 6): calibra o detector de repetição entre posts (src/lib/qualidade/repeticao-entre-posts.ts) com as
// notas do Bruno, SEM IA, mostrando o acerto dos dois lados:
//   - POSITIVOS: posts da R8b em que a frase dele cita repetição (molde, template, "de novo", "já usado"...). Cada um é
//     comparado com os OUTROS posts da mesma marca (o lote de 6 que a marca recebeu): o detector deveria achar algo.
//   - NEGATIVOS: os posts que ele aprovou ("postaria", 37 de várias rodadas, e "sim" da R8b). Cada um é comparado com todos os
//     outros aprovados: o detector não deveria acusar o que ele aprovou.
// Também mostra, para referência, os outros posts da R8b (rejeitados por outros motivos): a nota dele que não cita repetição
// não prova que não havia, então não entram como negativos.
//
//   npx tsx scripts/r19-repeticao.ts [--json arquivo] [--mostrar-falsos]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { compararComHistorico, type AchadoRepeticao, type PostParaComparar, type TipoAchado } from "@/lib/qualidade/repeticao-entre-posts";

const argv = process.argv;
const tem = (n: string) => argv.includes(n);
const opc = (n: string) => (tem(n) ? argv[argv.indexOf(n) + 1] : undefined);
const ler = <T>(f: string): T => JSON.parse(readFileSync(path.join(process.cwd(), f), "utf8")) as T;

/** Como a frase do Bruno diz que repetiu (só para ROTULAR a nota; o detector não usa isto). */
const CITA_REPETICAO = /molde|template|de novo|mesma estrutura|repet|reciclad|já usad|outros posts|outras marcas|mesma lad|clon|quinta vez|segunda vez|mesmo carrossel|mesmo formato|já tem|igual ao|iguais/i;

/** Só as marcas de repetição ENTRE posts ("template", "molde", "já usado", "4ª marca", "terceira vez"...); "de novo" sozinho pode ser outra coisa. */
const CITA_REPETICAO_ESTRITA = /template|molde|mesma estrutura|mesma lad|já usad|outros posts|outras marcas|\dª marca|(segunda|terceira|quarta|quinta) vez|reciclad|repetid|já tem|mesmo carrossel|f[óo]rmula repetida|mesma hist[óo]ria|mesmo nome/i;

const semAcentoMinusculo = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

interface Cru {
  item_id: string;
  aprovaria: string;
  item: { tipo: string; marca: string; nicho: string; formato: string; post?: { gancho?: string; slides?: { titulo?: string; texto?: string }[]; legenda?: string }; roteiro?: { gancho?: string; cenas?: { fala?: string; tela?: string }[]; legenda?: string; chamada_final?: string } };
}
interface Gab {
  id: string;
  rodada: string;
  balde: string;
  frase: string;
  laminas: { frase: string }[];
  formato: string;
  usuario?: string;
  post: { tipo: string; gancho: string | null; laminas: { titulo?: string; texto?: string }[]; legenda?: string; chamada_final?: string | null };
}

function doCru(c: Cru): PostParaComparar {
  const it = c.item;
  if (it.tipo === "roteiro" && it.roteiro) {
    const r = it.roteiro;
    return { id: c.item_id, formato: "roteiro", gancho: r.gancho ?? "", laminas: (r.cenas ?? []).map((x) => ({ titulo: x.tela, texto: x.fala })), legenda: r.legenda, chamada: r.chamada_final || undefined };
  }
  const p = it.post ?? {};
  return { id: c.item_id, formato: it.formato === "carrossel" ? "carrossel" : it.formato, gancho: p.gancho ?? "", laminas: (p.slides ?? []).map((s) => ({ titulo: s.titulo, texto: s.texto })), legenda: p.legenda };
}

function doGabarito(g: Gab): PostParaComparar {
  const ls = g.post.laminas ?? [];
  return {
    id: g.id,
    formato: g.post.tipo === "carrossel" ? "carrossel" : g.formato,
    gancho: g.post.gancho ?? ls[0]?.titulo ?? ls[0]?.texto ?? "",
    laminas: ls.map((l) => ({ titulo: l.titulo, texto: l.texto })),
    legenda: g.post.legenda,
    chamada: g.post.chamada_final || undefined,
  };
}

/** A chave de texto que junta o post cru da R8b com o do gabarito (o gabarito não guarda a marca). */
const chaveDoCru = (p: PostParaComparar) => semAcentoMinusculo(p.laminas.map((l) => `${l.titulo ?? ""} ${l.texto ?? ""}`).join(" ")).slice(0, 80);

interface Medida {
  total: number;
  com_achado: number;
  com_alta_ou_media: number;
  por_tipo: Partial<Record<TipoAchado, number>>;
}
const medir = (lista: { achados: AchadoRepeticao[] }[]): Medida => {
  const por_tipo: Medida["por_tipo"] = {};
  for (const l of lista) for (const t of new Set(l.achados.map((a) => a.tipo))) por_tipo[t] = (por_tipo[t] ?? 0) + 1;
  return {
    total: lista.length,
    com_achado: lista.filter((l) => l.achados.length).length,
    com_alta_ou_media: lista.filter((l) => l.achados.some((a) => a.gravidade !== "baixa")).length,
    por_tipo,
  };
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const linha = (nome: string, m: Medida) =>
  `${nome.padEnd(46)} ${String(m.total).padStart(3)} posts | algum achado ${String(m.com_achado).padStart(3)} (${pct(m.com_achado, m.total).padStart(4)}) | grave ou médio ${String(m.com_alta_ou_media).padStart(3)} (${pct(m.com_alta_ou_media, m.total).padStart(4)}) | ${Object.entries(m.por_tipo).map(([t, n]) => `${t} ${n}`).join(", ")}`;

function principal() {
  const crus = ler<Cru[]>("data/qualidade/notas-bruno-r8b.json");
  const gab = ler<{ notas: Gab[] }>("data/referencias-bruno/gabarito-notas.json").notas;
  const porChave = new Map<string, Gab[]>();
  for (const g of gab.filter((x) => x.rodada === "r8b")) {
    const k = chaveDoCru(doGabarito(g));
    porChave.set(k, [...(porChave.get(k) ?? []), g]);
  }

  // ---- Positivos e referência: a R8b, post a post, contra os outros da mesma marca ----
  const marcas = new Map<string, PostParaComparar[]>();
  const marcaDe = new Map<string, string>();
  for (const c of crus) {
    const p = doCru(c);
    marcas.set(c.item.marca, [...(marcas.get(c.item.marca) ?? []), p]);
    marcaDe.set(p.id, c.item.marca);
  }
  const r8b = crus.map((c) => {
    const p = doCru(c);
    const g = porChave.get(chaveDoCru(p))?.[0];
    const frase = g ? [g.frase, ...g.laminas.map((l) => l.frase)].join(" ") : "";
    const outros = (marcas.get(c.item.marca) ?? []).filter((x) => x.id !== p.id);
    const achados = compararComHistorico(p, outros, { ultimos: 100, ignorar: [c.item.marca] });
    return { id: p.id, marca: c.item.marca, junto: !!g, cita: !!g && CITA_REPETICAO.test(frase), balde: g?.balde ?? c.aprovaria, frase, achados };
  });
  // A leva inteira (o Bruno vê os 186 juntos e cita "na 4ª marca"): cada post contra todos os outros da R8b, de qualquer marca.
  const todos = crus.map(doCru);
  const naLeva = r8b.map((x, i) => ({ ...x, achadosLeva: compararComHistorico(todos[i], todos.filter((y) => y.id !== todos[i].id), { ultimos: 1000, ignorar: [x.marca] }) }));
  const positivos = r8b.filter((x) => x.cita);
  const positivosLeva = naLeva.filter((x) => x.cita).map((x) => ({ achados: x.achadosLeva }));
  const estritos = r8b.filter((x) => x.junto && CITA_REPETICAO_ESTRITA.test(x.frase));
  const estritosLeva = naLeva.filter((x) => x.junto && CITA_REPETICAO_ESTRITA.test(x.frase)).map((x) => ({ achados: x.achadosLeva }));
  const semCitar = r8b.filter((x) => x.junto && !x.cita);
  const semNota = r8b.filter((x) => !x.junto);

  // ---- Negativos: os aprovados, todos contra todos ----
  const aprovadosG = gab.filter((g) => g.balde === "postaria").map(doGabarito);
  const aprovadosR = crus.filter((c) => c.aprovaria === "sim").map(doCru);
  // O mesmo post entra pelo gabarito e pelo arquivo cru da R8b: um só.
  const vistos = new Set<string>();
  const aprovados = [...aprovadosG, ...aprovadosR].filter((p) => {
    const k = chaveDoCru(p);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
  const neg = aprovados.map((p) => ({ id: p.id, achados: compararComHistorico(p, aprovados.filter((x) => x.id !== p.id), { ultimos: 100 }) }));

  // Os mesmos aprovados, só os de MARCA igual não existem (cada um é de uma marca): o que o detector acusa aqui é coincidência de molde entre marcas.
  console.log(`R8b: ${crus.length} posts, ${marcas.size} marcas; ${r8b.filter((x) => x.junto).length} com a frase dele (junção por texto); ${positivos.length} citam repetição.`);
  console.log("\nLADO 1: o que o Bruno marcou como repetição (deveria achar)");
  console.log(linha("contra os outros posts da MESMA marca", medir(positivos)));
  console.log(linha("contra a leva inteira (todas as marcas)", medir(positivosLeva)));
  console.log("  só com o rótulo estrito (template, molde, 'já usado', 'Nª marca', 'terceira vez', 'reciclado'...):");
  console.log(linha("  contra os outros posts da MESMA marca", medir(estritos)));
  console.log(linha("  contra a leva inteira (todas as marcas)", medir(estritosLeva)));
  console.log("\nLADO 2: o que o Bruno aprovou (não deveria acusar)");
  console.log(linha("aprovados, todos contra todos", medir(neg)));
  console.log("\nReferência (rejeitados por outros motivos; sem citar repetição não prova que não havia)");
  console.log(linha("R8b com frase, sem citar repetição", medir(semCitar)));
  console.log(linha("R8b sem frase na junção", medir(semNota)));

  if (tem("--mostrar-falsos")) {
    console.log("\nAprovados que o detector acusou:");
    for (const n of neg.filter((x) => x.achados.length)) console.log(`  ${n.id}: ${n.achados.map((a) => `[${a.tipo}/${a.gravidade}] ${a.trecho.slice(0, 70)} (${a.post_antigo})`).join(" | ")}`);
    console.log("\nPositivos que o detector NÃO achou:");
    for (const x of positivos.filter((p) => !p.achados.length)) console.log(`  ${x.marca} ${x.id}: ${x.frase.slice(0, 170)}`);
  }
  const arq = opc("--json");
  if (arq) writeFileSync(path.resolve(arq), JSON.stringify({ positivos_mesma_marca: medir(positivos), positivos_leva: medir(positivosLeva), estritos_mesma_marca: medir(estritos), estritos_leva: medir(estritosLeva), aprovados: medir(neg), rejeitados_sem_citar_repeticao: medir(semCitar), sem_frase_na_juncao: medir(semNota) }, null, 1) + "\n");
}

principal();
