// Rodada 18, Fase 1 (Prisma): a medição do cumprimento. As 15 peças que o Bruno leu na R16 (8 textos e 7 da v2; o roteiro
// do SaaS é o mesmo nas duas leituras) passam pelo motor de HOJE, e a medição guarda o que cada parte viu:
//   --portoes   sem IA: os portões em código de hoje (qualidade/portao.ts, portaoRoteiro) em cada peça.
//   --rodar     IA: o avaliador de hoje (avaliarPost: perguntas, portão de voz e do fio, regras ligadas), uma chamada por
//               peça, em sequência (o cache fica quente). Anota "prisma:medicao:<peca>" no livro da R18 e confere o teto.
//   --montar    sem IA: junta os defeitos (data/qualidade/r18/medicao/defeitos.json) com o que o motor viu e grava
//               data/qualidade/r18/medicao-cumprimento.json e docs/rodada-18/medicao-cumprimento.md.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r18-medicao-cumprimento.ts --portoes
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r18-medicao-cumprimento.ts --rodar [--teto 0.7]
//   npx tsx --tsconfig tsconfig.json scripts/r18-medicao-cumprimento.ts --montar
//
// As regras ligadas vêm do arquivo (REGRAS_MOTOR_SEM_BANCO=1): este script nunca fala com o banco.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { causaDoDefeito, chaveDaEpoca, existiaNaEpoca, registroDoCiclo, type CicloDaEpoca, type ItensDesde, type Natureza } from "./r18-medicao-causas";

process.env.REGRAS_MOTOR_SEM_BANCO = "1";

const RAIZ = process.cwd();
const FICTICIOS = path.join(RAIZ, "data/qualidade/founders-ficticios");
export const PASTA = path.join(RAIZ, "data/qualidade/r18/medicao");
const BRUTO_PORTOES = path.join(PASTA, "portoes-de-hoje.json");
const BRUTO_AVALIADOR = path.join(PASTA, "avaliador-de-hoje.json");
const tem = (f: string) => process.argv.includes(f);
const opc = (f: string) => (tem(f) ? process.argv[process.argv.indexOf(f) + 1] : undefined);

/** Teto do terminal nesta fase (pedido da Fase 1: US$ 0,70) e reserva por chamada do avaliador (medido: ~0,03). */
const TETO_FASE = Number(opc("--teto") ?? 0.7);
const RESERVA = 0.06;

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

/** Uma peça que o Bruno leu: o arquivo congelado, o tipo e o instante em que o motor a escreveu. */
export interface Peca {
  /** O id que a nota do Bruno usa (post_id de data/qualidade/r17/replay/notas-r16.json). */
  post_id: string;
  nicho: string;
  /** "texto": a leitura dos 8 textos (14h de 06/10); "v2": a amostra com texto claro (15h35). */
  leitura: "texto" | "v2";
  tipo: "carrossel" | "roteiro";
  arquivo: string;
}

/** Os instantes do código que escreveu cada leitura (git: 7dc8b5eb e eaa2c3c5; fuso -03). */
export const INSTANTE_DA_LEITURA = { texto: "2026-10-06T14:00:00-03:00", v2: "2026-10-06T15:35:00-03:00" } as const;

export const PECAS: Peca[] = [
  { post_id: "r16-f25dba32de", nicho: "pets", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/pets.json" },
  { post_id: "r16-b38c20a9c5", nicho: "fitness", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/fitness.json" },
  { post_id: "r16-2d23fe7808", nicho: "ecommerce-dtc", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/ecommerce-dtc.json" },
  { post_id: "r16-bf44dc6398", nicho: "imobiliario", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/imobiliario.json" },
  { post_id: "r16-69f21f9e5e", nicho: "fintech", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/fintech.json" },
  { post_id: "r16-a7a00f7d31", nicho: "saas-b2b", leitura: "texto", tipo: "roteiro", arquivo: "tests/__fixtures__/r16-oito-textos/saas-b2b.json" },
  { post_id: "r16-88a7f8e872", nicho: "alimentacao", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/alimentacao.json" },
  { post_id: "r16-ed7695ffee", nicho: "advocacia", leitura: "texto", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-oito-textos/advocacia.json" },
  { post_id: "r16-0f72c3c041", nicho: "pets", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/pets.json" },
  { post_id: "r16-9cdb020e02", nicho: "fitness", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/fitness.json" },
  { post_id: "r16-29aeab0876", nicho: "ecommerce-dtc", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/ecommerce-dtc.json" },
  { post_id: "r16-f6aee9dec6", nicho: "imobiliario", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/imobiliario.json" },
  { post_id: "r16-eb1b96a83b", nicho: "fintech", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/fintech.json" },
  { post_id: "r16-959d833882", nicho: "alimentacao", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/alimentacao.json" },
  { post_id: "r16-41f0f1230a", nicho: "advocacia", leitura: "v2", tipo: "carrossel", arquivo: "tests/__fixtures__/r16-v2-sete-textos/advocacia.json" },
];

interface Fixture {
  analise: { posts?: PostGerado[]; roteiros?: RoteiroVideo[] };
}
interface Founder extends Record<string, unknown> {
  founder: Record<string, unknown> & { nome?: string };
  empresa: { nome: string };
  objetivos: string[];
  estilo?: { palavras_que_usa?: string[] };
  memoria?: { texto: string }[];
}

function carregarPeca(p: Peca): { post: PostGerado; roteiro?: RoteiroVideo } {
  const fx = ler<Fixture>(path.join(RAIZ, p.arquivo));
  if (p.tipo === "roteiro") {
    const roteiro = fx.analise.roteiros?.[0];
    if (!roteiro) throw new Error(`Sem roteiro em ${p.arquivo}.`);
    return { post: undefined as unknown as PostGerado, roteiro };
  }
  const post = fx.analise.posts?.[0];
  if (!post) throw new Error(`Sem post em ${p.arquivo}.`);
  return { post };
}

const founderDe = (nicho: string): Founder => ler<Founder>(path.join(FICTICIOS, `${nicho}.json`));

/** A entrada do avaliador como o motor monta (os dados do founder fictício como fontes), o mesmo da R16 (r16-avaliador-fase1). */
function entradaDe(nicho: string, regras: EntradaAvaliacao["regras"]): EntradaAvaliacao {
  const f = founderDe(nicho);
  const { retratos: _r, ...resto } = f as Record<string, unknown>;
  const { aparencia: _a, ...founder } = f.founder as Record<string, unknown>;
  const regional = (f.estilo?.palavras_que_usa ?? []).filter((w) => ["tchê", "tche", "bah", "tri", "guri", "guria", "piá", "oxe", "oxente", "uai"].includes(w.toLowerCase()));
  const obj: Record<string, string> = { autoridade_founder: "ser referência no assunto", gerar_clientes: "gerar clientes" };
  return {
    fontes: [JSON.stringify({ ...resto, founder })],
    arquetipos_recentes: [],
    nicho,
    regionalismo: regional.length ? `fala regional da marca (${regional.join(", ")})` : null,
    objetivo: f.objetivos.map((o) => obj[o] ?? o).join(" e "),
    ...(regras?.length ? { regras } : {}),
  };
}

/** O contexto do portão em código: nicho, conselho, marca, fontes e os ids da memória (para o caso sem origem). */
async function contextoDoPortao(nicho: string) {
  const { conselhoDoNicho } = await import("@/lib/motor/guarda-nicho");
  const f = founderDe(nicho);
  const entrada = entradaDe(nicho, undefined);
  return {
    nicho,
    conselho: conselhoDoNicho(nicho),
    marca: { nome: f.empresa.nome },
    ignorar: [f.founder.nome, f.empresa.nome].filter((x): x is string => !!x),
    fontes: entrada.fontes.join("\n"),
    regionalismo: entrada.regionalismo,
    idsDaMemoria: new Set((f.memoria ?? []).map((_, i) => `${nicho}-m${i + 1}`)),
  };
}

// ---------- 1. Portões em código de hoje (sem IA) ----------

async function portoes() {
  const { portao, CLASSE_DO_CODIGO } = await import("@/lib/qualidade/portao");
  const { portaoRoteiro } = await import("@/lib/qualidade/portao-roteiro");
  const { palavrasDaHistoria } = await import("@/lib/qualidade/portao-claro");
  mkdirSync(PASTA, { recursive: true });
  const saida: Record<string, unknown> = {};
  for (const p of PECAS) {
    const { post, roteiro } = carregarPeca(p);
    const ctx = await contextoDoPortao(p.nicho);
    const achados = roteiro ? portaoRoteiro(roteiro, ctx) : portao(post, ctx);
    saida[p.post_id] = {
      leitura: p.leitura,
      nicho: p.nicho,
      tipo: p.tipo,
      ...(roteiro ? {} : { palavras_da_historia: palavrasDaHistoria(post) }),
      portoes: achados.map((a) => ({ codigo: a.codigo, classe: (CLASSE_DO_CODIGO as Record<string, string>)[a.codigo] ?? "desconhecida", corrigir: a.corrigir, aviso: a.aviso })),
    };
    console.log(`${p.leitura} ${p.nicho} ${p.tipo}: ${achados.map((a) => a.codigo).join(", ") || "nenhum portão"}`);
  }
  writeFileSync(BRUTO_PORTOES, JSON.stringify(saida, null, 1));
  console.log(`Gravado ${path.relative(RAIZ, BRUTO_PORTOES)}.`);
}

// ---------- 2. O avaliador de hoje (IA, uma chamada por peça) ----------

async function rodar() {
  const { avaliarPost, postDoRoteiro } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const { regrasLigadas } = await import("@/lib/regras-motor/repositorio");
  const regras = await regrasLigadas();
  console.log(`Regras ligadas lidas do arquivo: ${regras.length} (${regras.map((r) => r.id.slice(0, 8)).join(", ") || "nenhuma"}).`);
  mkdirSync(PASTA, { recursive: true });
  const prog: Record<string, unknown> = existsSync(BRUTO_AVALIADOR) ? ler(BRUTO_AVALIADOR) : {};
  for (const p of PECAS) {
    if (prog[p.post_id]) continue;
    const { post, roteiro } = carregarPeca(p);
    const peca = roteiro ? postDoRoteiro(roteiro) : post;
    conferirTetoR18("prisma", TETO_FASE, RESERVA);
    const r = await avaliarPost(peca, entradaDe(p.nicho, regras));
    anotarR18(`prisma:medicao:${p.post_id}`, "anthropic", MODELO_AVALIADOR, r.dolares);
    prog[p.post_id] = {
      leitura: p.leitura,
      nicho: p.nicho,
      tipo: p.tipo,
      nota: r.nota,
      criterios: r.criterios,
      portao: r.portao,
      reescrever: r.reescrever,
      descontos: r.descontos,
      respostas: r.respostas ?? [],
      resumo: r.resumo ?? null,
      dolares: r.dolares,
    };
    writeFileSync(BRUTO_AVALIADOR, JSON.stringify(prog, null, 1));
    const ruins = (r.respostas ?? []).filter((x) => x.r === "nao").map((x) => x.id).join(",");
    console.log(`${p.leitura} ${p.nicho}: nota ${r.nota} portão ${r.portao.map((x) => x.regra).join(",") || "-"} nao: ${ruins || "-"} US$ ${r.dolares.toFixed(4)} (prisma até aqui: US$ ${gastoR18("prisma").toFixed(3)})`);
  }
  console.log(`Feito. Prisma no livro da R18: US$ ${gastoR18("prisma").toFixed(3)}.`);
}

// ---------- 3. Montar a medição (sem IA) ----------

const DEFEITOS = path.join(PASTA, "defeitos.json");
const ITENS_DESDE = path.join(PASTA, "itens-desde.json");
const SAIDA_JSON = path.join(RAIZ, "data/qualidade/r18/medicao-cumprimento.json");
const ESTATISTICAS = path.join(PASTA, "estatisticas.json");

interface DefeitoDaTabela {
  nota_id: string;
  post_id: string;
  defeito: string;
  natureza: Natureza;
  tipo?: "defeito" | "pedido";
  confere: string[];
  escreve: string[];
  viu_por: string[];
  casamento?: "forte" | "parcial";
  anteriores: string[];
  viu_por_anteriores: string[];
  era_aponta: string[];
  obs?: string;
}
interface Resp { id: string; r: "sim" | "nao" | "nao_sei"; motivo: string }
interface DoAvaliador { nota: number; criterios: Record<string, number>; portao: { regra: string; motivo: string }[]; respostas: Resp[] }
interface DosPortoes { portoes: { codigo: string; classe: string; corrigir: string; aviso: string }[] }

/** A pergunta em que o "sim" é o defeito (cara de IA, humor contra o cliente). */
const RUIM_SE_SIM = new Set(["V1", "V5", "H12"]);
const aberta = (x: Resp) => (RUIM_SE_SIM.has(x.id) ? x.r === "sim" : x.r === "nao");

/** O que o motor de hoje mostra de um item na peça: a resposta ruim, o portão aberto ou o portão em código; null se está fechado. */
function aberturaDe(id: string, av: DoAvaliador, po: DosPortoes): string | null {
  const resposta = av.respostas.find((x) => x.id === id);
  if (resposta) return aberta(resposta) ? `${id} respondeu ${resposta.r === "sim" ? "sim" : "não"}${resposta.motivo ? `: «${resposta.motivo.slice(0, 280)}»` : ""}` : null;
  const portaoAv = av.portao.find((q) => q.regra === id);
  if (portaoAv) return `portão ${id} aberto: «${portaoAv.motivo.slice(0, 280)}»`;
  const codigo = po.portoes.find((q) => q.codigo === id);
  if (codigo) return `portão em código ${id} (${codigo.classe}): ${codigo.aviso}`;
  return null;
}

interface PostDaEpoca { avaliacao?: { nota: number; voltas?: number; portao?: { regra: string }[] }; cirurgia?: { gatilhos: string[]; abertos?: string[]; trocou: boolean; nota_antes: number; nota_depois: number | null } }

function cicloDaPeca(p: Peca): { ciclo: CicloDaEpoca | null; post: PostDaEpoca | null; chavesDaEpoca: Set<string> } {
  const fx = ler<{ analise: { posts?: PostDaEpoca[] } }>(path.join(RAIZ, p.arquivo));
  const post = p.tipo === "roteiro" ? null : fx.analise.posts?.[0] ?? null;
  if (!post?.avaliacao) return { ciclo: null, post, chavesDaEpoca: new Set() };
  const c = post.cirurgia;
  const ciclo: CicloDaEpoca = { avaliou: true, voltas: post.avaliacao.voltas ?? 0, cirurgia: c ? { gatilhos: c.gatilhos, abertos: c.abertos ?? [], trocou: c.trocou } : null };
  return { ciclo, post, chavesDaEpoca: new Set([...(c?.gatilhos ?? []), ...(post.avaliacao.portao ?? []).map((q) => q.regra)]) };
}

const RELATORIO = path.join(RAIZ, "docs/rodada-18/medicao-cumprimento.md");

/** A tabela dos itens entre os marcadores do relatório (o texto em volta é escrito à mão; os números vêm daqui). */
function escreverTabelaNoRelatorio(linhas: { nicho: string; leitura: string; defeito: string; item_que_cobre: string | null; existia_na_epoca: boolean | null; avaliador_viu: boolean | null; casamento: string | null; causa: string }[]) {
  if (!existsSync(RELATORIO)) return;
  const sn = (v: boolean | null) => (v === null ? "-" : v ? "sim" : "não");
  const corpo = [
    "| # | Peça | Defeito | Item que cobre | Existia | Hoje vê | Causa |",
    "|---|---|---|---|---|---|---|",
    ...linhas.map((x, i) => `| ${i + 1} | ${x.nicho} (${x.leitura === "texto" ? "texto" : "v2"}) | ${x.defeito.replace(/\|/g, "/")} | ${x.item_que_cobre ? `\`${x.item_que_cobre}\`` : "-"} | ${sn(x.existia_na_epoca)} | ${sn(x.avaliador_viu)}${x.casamento === "parcial" ? " (P)" : ""} | \`${x.causa}\` |`),
  ].join("\n");
  const ini = "<!-- tabela:inicio -->";
  const fim = "<!-- tabela:fim -->";
  const texto = readFileSync(RELATORIO, "utf8");
  const a = texto.indexOf(ini);
  const b = texto.indexOf(fim);
  if (a < 0 || b < a) return;
  writeFileSync(RELATORIO, `${texto.slice(0, a + ini.length)}\n${corpo}\n${texto.slice(b)}`);
}

function montar() {
  const tabela = ler<{ defeitos: DefeitoDaTabela[] }>(DEFEITOS).defeitos;
  const itens = ler<ItensDesde & Record<string, { desde: string; commit: string }>>(ITENS_DESDE);
  const av = ler<Record<string, DoAvaliador>>(BRUTO_AVALIADOR);
  const po = ler<Record<string, DosPortoes>>(BRUTO_PORTOES);
  const peca = new Map(PECAS.map((p) => [p.post_id, p]));
  const erros: string[] = [];
  const saida = tabela.map((d, n) => {
    const onde = `defeito ${n + 1} (${d.post_id}: ${d.defeito.slice(0, 40)})`;
    const p = peca.get(d.post_id);
    if (!p) throw new Error(`${onde}: peça desconhecida.`);
    // A peça do SaaS é a mesma nas duas leituras; o instante e o registro vêm da leitura da nota (v2 só quando o id da nota diz).
    const leitura = d.nota_id.includes("-v2-") ? "v2" : "texto";
    const instante = INSTANTE_DA_LEITURA[leitura];
    const hoje = av[d.post_id];
    const portoes = po[d.post_id];
    // Cada item que a tabela diz que o motor de hoje viu tem de estar aberto nos resultados brutos.
    for (const id of [...d.viu_por, ...d.viu_por_anteriores]) if (!aberturaDe(id, hoje, portoes)) erros.push(`${onde}: ${id} não está aberto nos resultados de hoje.`);
    for (const id of d.confere) if (!itens[id] && !id.startsWith("RM-")) erros.push(`${onde}: ${id} sem data no git (itens-desde.json).`);
    const { ciclo, post, chavesDaEpoca } = cicloDaPeca(p);
    for (const k of d.era_aponta) if (!chavesDaEpoca.has(k)) erros.push(`${onde}: o registro da época não tem ${k}.`);
    const c = causaDoDefeito({ natureza: d.natureza, instante, confere: d.confere, viu_por: d.viu_por, era_aponta: d.era_aponta }, itens, ciclo);
    const principal = d.confere[0] ?? null;
    const existia = d.natureza !== "texto" || !principal ? null : existiaNaEpoca(principal, instante, itens);
    const evidencia: string[] = [];
    for (const id of d.viu_por) evidencia.push(`Hoje, ${aberturaDe(id, hoje, portoes)}`);
    if (!d.viu_por.length && d.natureza === "texto") evidencia.push("Hoje o motor não aponta este defeito (nenhuma pergunta nem portão aberto sobre ele).");
    for (const id of d.viu_por_anteriores) evidencia.push(`Item mais antigo (já valia): ${aberturaDe(id, hoje, portoes)}`);
    if (principal && itens[principal] && existia === false) evidencia.push(`${principal} entrou no motor em ${itens[principal].desde.slice(0, 16).replace("T", " ")} (commit ${itens[principal].commit}), depois da leitura (${instante.slice(0, 16).replace("T", " ")}).`);
    const cir = post?.cirurgia;
    if (d.era_aponta.length && cir) {
      for (const k of d.era_aponta) evidencia.push(`Na época, a cirurgia tinha o gatilho ${k} e ele ${cir.abertos?.includes(k) ? "seguiu aberto" : "fechou"}; trocou o texto: não (nota ${cir.nota_antes} para ${cir.nota_depois ?? "sem nota"}).`);
    }
    return {
      nota_id: d.nota_id,
      post_id: d.post_id,
      nicho: p.nicho,
      leitura,
      defeito: d.defeito,
      tipo: d.natureza === "elogio" ? "elogio" : d.tipo ?? "defeito",
      item_que_cobre: principal,
      outros_itens: d.confere.slice(1),
      regras_de_escrita: d.escreve,
      existia_na_epoca: existia,
      avaliador_viu: d.natureza === "texto" ? d.viu_por.length > 0 : null,
      casamento: d.viu_por.length ? d.casamento ?? "forte" : null,
      viu_por: d.viu_por,
      cobertura_anterior: d.anteriores,
      viu_por_anteriores: d.viu_por_anteriores,
      registro_do_ciclo: d.natureza === "texto" ? registroDoCiclo(d.era_aponta.map(chaveDaEpoca), ciclo) : null,
      evidencia: evidencia.join(" "),
      causa: c.causa,
      porque: c.porque,
      ...(d.obs ? { obs: d.obs } : {}),
    };
  });
  if (erros.length) throw new Error(`A tabela de defeitos não bate com os resultados:\n- ${erros.join("\n- ")}`);

  // ---- números para o relatório ----
  const contar = <T,>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {});
  const defeitosDeTexto = saida.filter((x) => x.tipo === "defeito" && x.causa !== "arte");
  const falhas = defeitosDeTexto.filter((x) => ["avaliador_nao_viu", "portao_deixou", "ciclo_nao_consertou"].includes(x.causa));
  const porItem = (xs: typeof saida) => Object.entries(contar(xs, (x) => x.item_que_cobre ?? "sem item")).sort((a, b) => b[1] - a[1]);
  const antigaCobre = defeitosDeTexto.filter((x) => x.causa === "regra_nao_existia" && x.viu_por_anteriores.length);
  const baldeDaPeca = new Map<string, string>();
  const notas = ler<{ notas: { post_id: string; balde: string; id: string }[] }>(path.join(RAIZ, "data/qualidade/r17/replay/notas-r16.json")).notas;
  for (const n of notas) if (n.id.includes("-texto-") || !baldeDaPeca.has(n.post_id)) baldeDaPeca.set(n.post_id, n.balde);
  const sinal = (f: (id: string) => boolean) => {
    const dentro = PECAS.map((p) => p.post_id);
    const postaria = dentro.filter((id) => baldeDaPeca.get(id) === "postaria");
    const resto = dentro.filter((id) => baldeDaPeca.get(id) !== "postaria");
    return { aprovadas: `${postaria.filter(f).length} de ${postaria.length}`, outras: `${resto.filter(f).length} de ${resto.length}` };
  };
  const discriminacao = Object.fromEntries(
    ["texto_confuso", "voz_ia", "K1", "K2", "K4", "K5", "H11", "V3"].map((id) => [id, sinal((pid) => !!aberturaDe(id, av[pid], po[pid]))]),
  );
  const cirurgias = PECAS.flatMap((p) => {
    const c = cicloDaPeca(p).post?.cirurgia;
    return c ? [{ post_id: p.post_id, leitura: p.leitura, ...c }] : [];
  });
  const estatisticas = {
    pecas: PECAS.length,
    notas: new Set(tabela.map((d) => d.nota_id)).size,
    defeitos: saida.length,
    por_tipo: contar(saida, (x) => x.tipo),
    por_causa: contar(saida, (x) => x.causa),
    defeitos_de_texto: defeitosDeTexto.length,
    por_causa_so_defeitos_de_texto: contar(defeitosDeTexto, (x) => x.causa),
    por_leitura_e_causa: contar(defeitosDeTexto, (x) => `${x.leitura} ${x.causa}`),
    nota_de_hoje: Object.fromEntries(["postaria", "editaria", "jogaria"].map((b) => { const ns = PECAS.filter((p) => baldeDaPeca.get(p.post_id) === b).map((p) => av[p.post_id].nota); return [b, { pecas: ns.length, media: ns.length ? Math.round(ns.reduce((a, c) => a + c, 0) / ns.length) : null, notas: ns }]; })),
    falhas_de_cumprimento: falhas.length,
    falhas_por_causa: contar(falhas, (x) => x.causa),
    itens_que_mais_falham: porItem(falhas),
    itens_que_nao_existiam: porItem(defeitosDeTexto.filter((x) => x.causa === "regra_nao_existia")),
    regra_nao_existia_mas_item_antigo_cobre_e_hoje_viu: antigaCobre.length,
    hoje_nao_aponta: defeitosDeTexto.filter((x) => x.avaliador_viu === false).map((x) => `${x.post_id} (${x.causa}): ${x.defeito}`),
    discriminacao_hoje_nas_15_pecas: discriminacao,
    cirurgias_da_epoca: {
      tentativas: cirurgias.length,
      trocou: cirurgias.filter((c) => c.trocou).length,
      com_H11_como_gatilho: cirurgias.filter((c) => c.gatilhos.includes("H11")).length,
      com_H11_aberto: cirurgias.filter((c) => (c.abertos ?? []).includes("H11")).length,
      com_algum_gatilho_fechado: cirurgias.filter((c) => c.gatilhos.some((g) => !(c.abertos ?? []).includes(g))).length,
      nota_subiu: cirurgias.filter((c) => c.nota_depois !== null && c.nota_depois > c.nota_antes).length,
      nota_caiu: cirurgias.filter((c) => c.nota_depois !== null && c.nota_depois < c.nota_antes).length,
    },
    voltas_de_reescrita_da_epoca: [...new Set(PECAS.flatMap((p) => { const c = cicloDaPeca(p).ciclo; return c ? [c.voltas] : []; }))],
    custo_usd: +gastoR18("prisma:medicao").toFixed(4),
  };
  const final = { versao: "medicao-cumprimento-r18-v1", feito_em: "2026-10-07", motor_de_hoje: "r18-juiz (rodada-18, e551f7f4)", custo_usd: estatisticas.custo_usd, resumo: { por_causa: estatisticas.por_causa, falhas_de_cumprimento: estatisticas.falhas_de_cumprimento }, defeitos: saida };
  writeFileSync(SAIDA_JSON, JSON.stringify(final, null, 1));
  escreverTabelaNoRelatorio(saida);
  writeFileSync(ESTATISTICAS, JSON.stringify(estatisticas, null, 1));
  console.log(JSON.stringify({ por_causa: estatisticas.por_causa, por_tipo: estatisticas.por_tipo, falhas: estatisticas.falhas_de_cumprimento, itens_que_mais_falham: estatisticas.itens_que_mais_falham, discriminacao, cirurgias: estatisticas.cirurgias_da_epoca }, null, 1));
}

if (process.argv[1]?.endsWith("r18-medicao-cumprimento.ts")) {
  const acao = tem("--portoes") ? portoes : tem("--rodar") ? rodar : tem("--montar") ? async () => montar() : null;
  if (!acao) {
    console.log("Use --portoes, --rodar ou --montar.");
  } else {
    acao().catch((e) => {
      console.error(e);
      process.exit(1);
    });
  }
}
