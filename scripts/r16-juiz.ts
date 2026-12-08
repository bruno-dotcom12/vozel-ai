// Rodada 16 (Prisma, pedido-juiz-prisma.md): o juiz às cegas r16 x r15c, portão do deploy. Cópia do
// scripts/r15c-juiz-fase3.ts. As 6 vagas antigas em par (a r15c é a versão em produção; a r16 é a peça do
// data/qualidade/r16/amostra/escolhidos.json, com pets e fintech refeitos), texto e arte (até 5 lâminas espalhadas).
// Cada par é lido DUAS vezes, com âncoras diferentes, e cada leitura nas duas ordens (compararPosts: vitória só quando
// as duas ordens concordam); a vaga vai para quem venceu alguma leitura sem perder nenhuma (veredictoDaVaga). As 2
// vagas novas (alimentação e advocacia) ganham a nota de 100, lida pelos portões e pelas perguntas.
// Teto desta etapa: US$ 1 (prisma:juiz) e o da Prisma na rodada, US$ 2. Sem --rodar, só monta as peças e mostra o
// plano e a estimativa (nenhuma chamada paga).
//
//   npx tsx --tsconfig tsconfig.json scripts/r16-juiz.ts            (seco: confere peças e imagens)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r16-juiz.ts --rodar
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR16, conferirTetoR16, gastoR16 } from "./r16-gasto";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { EntradaAvaliacao, ImagemPeca } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const R15C = path.join(RAIZ, "data/qualidade/r15c/amostra");
const R16 = path.join(RAIZ, "data/qualidade/r16/amostra");
const SAIDA = path.join(RAIZ, "data/qualidade/r16/juiz");
const PROGRESSO = path.join(SAIDA, "progresso.json");
const RODAR = process.argv.includes("--rodar");
const TETO_ETAPA = 1;
const TETO_PRISMA = 2;
/** Reserva por chamada, pelo pior caso da Fase 3 da 15C (par nas duas ordens US$ 0,042; nota US$ 0,036), com folga. */
const RESERVA_PAR = 0.06;
const RESERVA_NOTA = 0.05;
const LEITURAS = 2;
const LADO = 512;
const MAX_IMAGENS = 5;
const VAGAS_NOVAS = ["alimentacao", "advocacia"];

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

interface Peca { id: string; nicho: string; formato: string; post: PostGerado; artes: string[] }
interface Escolhido { id: string; nicho: string; formato: string; gancho: string; r15?: string; avaliacao?: { nota: number } }

/** Capa, meio e fim: até 5 lâminas espalhadas. */
function espalhar<T>(xs: T[], max: number): T[] {
  if (xs.length <= max) return xs;
  return Array.from({ length: max }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (max - 1))]);
}

function artes(pasta: string, id: string): string[] {
  const dir = path.join(pasta, "artes");
  if (!existsSync(dir)) return [];
  const n = (f: string) => Number(/-s(\d+)\.png$/.exec(f)?.[1] ?? 0);
  return readdirSync(dir).filter((f) => f.startsWith(`${id}-s`) && f.endsWith(".png")).sort((a, b) => n(a) - n(b)).map((f) => path.join(dir, f));
}

async function imagem(arquivo: string): Promise<ImagemPeca> {
  const sharp = (await import("sharp")).default;
  const buf = await sharp(readFileSync(arquivo)).resize(LADO, LADO, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { media_type: "image/jpeg", data: buf.toString("base64") };
}

/** O mesmo texto para as duas versões (às cegas: nada diz qual é a rodada). */
function texto(p: PostGerado): string {
  const legenda = (p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {})[0] ?? "").trim();
  const roteiro = p.padrao_inspirador === "roteiro-de-video";
  return [
    roteiro ? "Falas do vídeo:" : "Lâminas:",
    ...p.slides.map((s, i) => `${i + 1}. ${[s.titulo, s.texto].filter(Boolean).join(" / ").replace(/\n+/g, " / ")}`),
    ...(legenda ? [`Legenda: ${legenda.length > 700 ? `${legenda.slice(0, 700)}...` : legenda}`] : []),
  ].join("\n");
}

/** Os dados do founder fictício como fontes (número sem origem), o objetivo e o regionalismo, como nas fixtures. */
function entrada(nicho: string): EntradaAvaliacao {
  const f = ler<Record<string, unknown> & { founder: Record<string, unknown>; objetivos: string[]; estilo?: { palavras_que_usa?: string[] } }>(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`));
  const { retratos: _r, ...resto } = f as Record<string, unknown>;
  const { aparencia: _a, ...founder } = f.founder;
  const regional = (f.estilo?.palavras_que_usa ?? []).filter((w) => ["tchê", "tche", "bah", "tri", "guri", "guria", "piá", "oxe", "oxente", "uai"].includes(w.toLowerCase()));
  const obj: Record<string, string> = { autoridade_founder: "ser referência no assunto", gerar_clientes: "gerar clientes" };
  return {
    fontes: [JSON.stringify({ ...resto, founder })],
    arquetipos_recentes: [],
    nicho,
    regionalismo: regional.length ? `fala regional da marca (${regional.join(", ")})` : null,
    objetivo: f.objetivos.map((o) => obj[o] ?? o).join(" e "),
  };
}

async function main() {
  const { compararPosts, avaliarPost, postDoRoteiro, formatoDoPar, veredictoDaVaga, placarDoJuiz } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");

  /** A peça da pauta com o mesmo gancho (as pautas guardam a análise inteira da vaga). */
  const pecaDe = (pasta: string, e: Escolhido): Peca => {
    for (const f of readdirSync(path.join(pasta, "pautas")).filter((x) => x.endsWith(".json"))) {
      const p = ler<{ analise?: { posts?: PostGerado[]; roteiros?: RoteiroVideo[] } }>(path.join(pasta, "pautas", f));
      const a = p.analise ?? (p as { posts?: PostGerado[]; roteiros?: RoteiroVideo[] });
      const post = (a.posts ?? []).find((x) => x.gancho.trim() === e.gancho.trim());
      if (post) return { id: e.id, nicho: e.nicho, formato: e.formato, post, artes: artes(pasta, e.id) };
      const rot = (a.roteiros ?? []).find((x) => x.gancho.trim() === e.gancho.trim());
      if (rot) return { id: e.id, nicho: e.nicho, formato: "roteiro", post: postDoRoteiro(rot), artes: [] };
    }
    throw new Error(`Peça ${e.id} (${e.nicho}) sem post na pauta de ${pasta}.`);
  };

  const r16 = ler<{ escolhidos: Escolhido[] }>(path.join(R16, "escolhidos.json")).escolhidos;
  const r15c = new Map(ler<{ escolhidos: Escolhido[] }>(path.join(R15C, "escolhidos.json")).escolhidos.map((e) => [e.id, e]));
  // Os pares saem do escolhidos da r16 (o campo r15 aponta a vaga da r15c), não do pares.json: pets e fintech foram
  // refeitos com id novo.
  const pares = r16.filter((e) => e.r15 && r15c.has(e.r15)).map((e) => ({ nova: pecaDe(R16, e), velha: pecaDe(R15C, r15c.get(e.r15!)!), escolhido: e }));
  const novas = r16.filter((e) => VAGAS_NOVAS.includes(e.nicho)).map((e) => ({ peca: pecaDe(R16, e), escolhido: e }));

  const avisos: string[] = [];
  for (const { nova, velha } of pares) {
    if (formatoDoPar(nova.formato) !== formatoDoPar(velha.formato)) avisos.push(`${nova.nicho}: o formato mudou (r15c ${velha.formato}, r16 ${nova.formato}); o juiz é avisado de que são duas versões da mesma vaga.`);
    if (nova.formato !== "roteiro" && !nova.artes.length) avisos.push(`${nova.nicho}: a r16 (${nova.id}) está sem arte.`);
    if (velha.formato !== "roteiro" && !velha.artes.length) avisos.push(`${velha.nicho}: a r15c (${velha.id}) está sem arte.`);
  }
  const chamadas = pares.length * LEITURAS * 2 + novas.length;
  const estimativa = pares.length * LEITURAS * RESERVA_PAR + novas.length * RESERVA_NOTA;
  console.log(`Juiz r16 x r15c: ${pares.length} pares x ${LEITURAS} leituras x 2 ordens + ${novas.length} notas = ${chamadas} chamadas; reserva US$ ${estimativa.toFixed(2)} (teto da etapa US$ ${TETO_ETAPA}).`);
  for (const { nova, velha } of pares) console.log(`- ${nova.nicho}: r15c ${velha.id} (${velha.formato}, ${velha.post.slides.length} lâminas, ${espalhar(velha.artes, MAX_IMAGENS).length} imagens) x r16 ${nova.id} (${nova.formato}, ${nova.post.slides.length} lâminas, ${espalhar(nova.artes, MAX_IMAGENS).length} imagens)`);
  for (const { peca } of novas) console.log(`- nota de 100: ${peca.nicho} ${peca.id} (${peca.post.slides.length} lâminas, ${espalhar(peca.artes, MAX_IMAGENS).length} imagens)`);
  for (const a of avisos) console.log(`  aviso: ${a}`);
  console.log(`Gasto: Prisma US$ ${gastoR16("prisma").toFixed(2)} (teto ${TETO_PRISMA}); esta etapa US$ ${gastoR16("prisma:juiz").toFixed(2)}; rodada US$ ${gastoR16().toFixed(2)}.`);
  if (!RODAR) {
    // As imagens também são montadas no seco, para a falha aparecer antes de gastar.
    for (const p of [...pares.flatMap((x) => [x.nova, x.velha]), ...novas.map((x) => x.peca)]) await Promise.all(espalhar(p.artes, MAX_IMAGENS).map(imagem));
    console.log("Seco: peças e imagens conferidas; nenhuma chamada paga. Para rodar: --rodar.");
    return;
  }

  const conferir = (reserva: number) => {
    conferirTetoR16("prisma", TETO_PRISMA, reserva);
    if (gastoR16("prisma:juiz") + reserva > TETO_ETAPA) throw new Error(`Teto do juiz (US$ ${TETO_ETAPA}): gasto US$ ${gastoR16("prisma:juiz").toFixed(2)}, a etapa pede US$ ${reserva.toFixed(2)}.`);
  };
  mkdirSync(SAIDA, { recursive: true });
  type Leitura = Awaited<ReturnType<typeof compararPosts>> & { rotacao: number };
  const prog: { pares: Record<string, { nicho: string; velha: string; formato_velha: string; formato_nova: string; leituras: Leitura[]; vencedor?: string }>; notas: Record<string, unknown> } = existsSync(PROGRESSO) ? ler(PROGRESSO) : { pares: {}, notas: {} };
  const salvar = () => writeFileSync(PROGRESSO, JSON.stringify(prog, null, 1));

  for (const [k, { nova, velha }] of pares.entries()) {
    const [imgsV, imgsN] = await Promise.all([Promise.all(espalhar(velha.artes, MAX_IMAGENS).map(imagem)), Promise.all(espalhar(nova.artes, MAX_IMAGENS).map(imagem))]);
    const par = (prog.pares[nova.id] ??= { nicho: nova.nicho, velha: velha.id, formato_velha: velha.formato, formato_nova: nova.formato, leituras: [] });
    while (par.leituras.length < LEITURAS) {
      conferir(RESERVA_PAR);
      // Âncoras diferentes em cada leitura (a 2ª gira 3 rodadas à frente), as duas ordens com as mesmas âncoras.
      const rotacao = k + par.leituras.length * 3;
      const r = await compararPosts(
        { id: velha.id, formato: formatoDoPar(velha.formato), texto: texto(velha.post), imagens: imgsV, nicho: velha.nicho },
        { id: nova.id, formato: formatoDoPar(nova.formato), texto: texto(nova.post), imagens: imgsN, nicho: nova.nicho },
        { vaga: true, rotacao },
      );
      anotarR16(`prisma:juiz:par:${nova.nicho}:${par.leituras.length + 1}`, "anthropic", MODELO_AVALIADOR, r.dolares);
      par.leituras.push({ ...r, rotacao });
      salvar();
    }
    // a = r15c, b = r16.
    par.vencedor = { a: "r15c", b: "r16", empate: "empate" }[veredictoDaVaga(par.leituras)];
    salvar();
  }
  for (const [k, { peca, escolhido }] of novas.entries()) {
    if (prog.notas[peca.id]) continue;
    conferir(RESERVA_NOTA);
    const imgs = await Promise.all(espalhar(peca.artes, MAX_IMAGENS).map(imagem));
    const n = await avaliarPost(peca.post, { ...entrada(peca.nicho), imagens: imgs }, { rotacao: k });
    if (!n.dolares) throw new Error(`O modelo não respondeu na nota de ${peca.id}.`);
    anotarR16(`prisma:juiz:nota:${peca.nicho}`, "anthropic", MODELO_AVALIADOR, n.dolares);
    prog.notas[peca.id] = { nicho: peca.nicho, gancho: escolhido.gancho, nota_do_motor: escolhido.avaliacao?.nota ?? null, ...n };
    salvar();
  }
  const placar = placarDoJuiz(Object.values(prog.pares).map((p) => (p.vencedor === "r16" ? "b" : p.vencedor === "r15c" ? "a" : "empate")));
  writeFileSync(path.join(SAIDA, "placar.json"), JSON.stringify({ ...placar, vagas: Object.fromEntries(Object.values(prog.pares).map((p) => [p.nicho, p.vencedor])) }, null, 1));
  console.log(`Placar: r16 ${placar.novo} x ${placar.antigo} r15c, ${placar.empates} empate(s): a R16 ${placar.resultado}. Gasto do juiz: US$ ${gastoR16("prisma:juiz").toFixed(3)}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
