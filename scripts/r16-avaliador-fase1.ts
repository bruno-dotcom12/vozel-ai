// Rodada 16, Fase 1 (Prisma): o avaliador com as perguntas da constituição v2 nas 10 peças da r15c, com texto e arte
// como no juiz da Fase 3 da 15C (mesma rotação de âncoras por vaga, até 5 lâminas espalhadas). Guarda as respostas de
// cada pergunta, para conferir se as novas (H11, H12, U7) pegam o que o Bruno pegou. Teto da Prisma na R16: US$ 1.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r16-avaliador-fase1.ts [passada] [deslocamento]
//
// `passada` (padrão 0) nomeia o arquivo; `deslocamento` (padrão 0) soma 4 x deslocamento à rotação das âncoras, para
// medir a estabilidade com outras âncoras. Passada 0: H11 e H12 na primeira redação; 1: afinadas; 2: afinadas, âncoras +4.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR16, conferirTetoR16, gastoR16 } from "./r16-gasto";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { EntradaAvaliacao, ImagemPeca } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const R15C = path.join(RAIZ, "data/qualidade/r15c/amostra");
const SAIDA = path.join(RAIZ, "data/qualidade/r16/avaliador-fase1");
const TETO = 1;
const RESERVA = 0.06;
const LADO = 512;
const MAX_IMAGENS = 5;
const passada = Number(process.argv[2] ?? 0);
const deslocamento = Number(process.argv[3] ?? 0);
const PROGRESSO = path.join(SAIDA, `passada-${passada}.json`);

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

function espalhar<T>(xs: T[], max: number): T[] {
  if (xs.length <= max) return xs;
  return Array.from({ length: max }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (max - 1))]);
}

function artes(id: string): string[] {
  const dir = path.join(R15C, "artes");
  const n = (f: string) => Number(/-s(\d+)\.png$/.exec(f)?.[1] ?? 0);
  return readdirSync(dir).filter((f) => f.startsWith(`${id}-s`) && f.endsWith(".png")).sort((a, b) => n(a) - n(b)).map((f) => path.join(dir, f));
}

async function imagem(arquivo: string): Promise<ImagemPeca> {
  const sharp = (await import("sharp")).default;
  const buf = await sharp(readFileSync(arquivo)).resize(LADO, LADO, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { media_type: "image/jpeg", data: buf.toString("base64") };
}

/** Os dados do founder fictício como fontes, o objetivo e o regionalismo (o mesmo do juiz da Fase 3). */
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
  const { combinar, postDoRoteiro } = await import("@/lib/qualidade/avaliador");
  const { checarTudo, numerosSemOrigem } = await import("@/lib/qualidade/avaliador/objetivo");
  const { avaliarSubjetivo } = await import("@/lib/qualidade/avaliador/subjetivo");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const pares = ler<[string, string][]>(path.join(R15C, "pares.json"));
  const escolhidos = ler<{ escolhidos: { id: string; nicho: string; formato: string; gancho: string }[] }>(path.join(R15C, "escolhidos.json")).escolhidos;
  const pautas = readdirSync(path.join(R15C, "pautas")).filter((f) => f.endsWith(".json")).map((f) => ler<{ analise?: { posts?: PostGerado[]; roteiros?: RoteiroVideo[] } }>(path.join(R15C, "pautas", f)));
  const postDe = (gancho: string): PostGerado => {
    for (const p of pautas) {
      const a = p.analise ?? (p as { posts?: PostGerado[]; roteiros?: RoteiroVideo[] });
      const post = (a.posts ?? []).find((x) => x.gancho.trim() === gancho.trim());
      if (post) return post;
      const rot = (a.roteiros ?? []).find((x) => x.gancho.trim() === gancho.trim());
      if (rot) return postDoRoteiro(rot);
    }
    throw new Error(`Sem post na pauta para o gancho «${gancho}».`);
  };

  mkdirSync(SAIDA, { recursive: true });
  const prog: Record<string, unknown> = existsSync(PROGRESSO) ? ler(PROGRESSO) : {};
  for (const [k, [, id]] of pares.entries()) {
    if (prog[id]) continue;
    const e = escolhidos.find((x) => x.id === id)!;
    const post = postDe(e.gancho);
    const imgs = await Promise.all(espalhar(artes(id), MAX_IMAGENS).map(imagem));
    const ent = { ...entrada(e.nicho), imagens: imgs };
    conferirTetoR16("prisma", TETO, RESERVA);
    const { descontos, portao } = checarTudo(post, ent);
    const m = await avaliarSubjetivo(post, ent, descontos, { rotacao: k + 4 * deslocamento });
    anotarR16(`prisma:avaliador-fase1:p${passada}:${id}`, "anthropic", MODELO_AVALIADOR, m.dolares);
    const r = combinar(descontos, m.notas, numerosSemOrigem(post, ent), m.dolares, [...portao, ...m.portao]);
    prog[id] = { vaga: k + 1, nicho: e.nicho, forma: (post as { forma?: string }).forma ?? null, imagens: imgs.length, ...r, respostas: m.respostas };
    writeFileSync(PROGRESSO, JSON.stringify(prog, null, 1));
    console.log(`vaga ${k + 1} ${e.nicho}: ${r.nota} ${JSON.stringify(r.criterios)} portão ${r.portao.map((p) => p.regra).join(",") || "-"} US$ ${m.dolares.toFixed(4)}`);
  }
  console.log(`Feito. Prisma na R16: US$ ${gastoR16("prisma").toFixed(3)}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
