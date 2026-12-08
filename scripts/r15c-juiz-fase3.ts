// Rodada 15C, Fase 3 (Prisma): o juiz novo às cegas, r15c x r15, nas 10 vagas da amostra. Cada vaga nas duas ordens
// (compararPosts com `vaga`, porque duas vagas mudaram de formato), com o texto e a arte das duas versões; e a nota de
// 100 pontos de cada peça nova (avaliarPost com as lâminas renderizadas). Teto: US$ 2 (livro r15b/gasto.json).
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-juiz-fase3.ts
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR15c, gastoR15c } from "./r15c-gasto";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { EntradaAvaliacao, ImagemPeca } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const R15 = path.join(RAIZ, "data/qualidade/r15/amostra");
const R15C = path.join(RAIZ, "data/qualidade/r15c/amostra");
const SAIDA = path.join(RAIZ, "data/qualidade/r15c/juiz-fase3");
const PROGRESSO = path.join(SAIDA, "progresso.json");
const TETO = 2;
const LADO = 512;
const MAX_IMAGENS = 5;

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const gastoFase3 = () =>
  (existsSync(path.join(RAIZ, "data/qualidade/r15b/gasto.json")) ? ler<{ tarefa: string; dolares: number }[]>(path.join(RAIZ, "data/qualidade/r15b/gasto.json")) : [])
    .filter((g) => g.tarefa.startsWith("avaliador-prisma-r15c:fase3"))
    .reduce((s, g) => s + g.dolares, 0);

interface Peca { id: string; nicho: string; formato: string; post: PostGerado }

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
  const { compararPosts, avaliarPost, postDoRoteiro, formatoDoPar } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const pares = ler<[string, string][]>(path.join(R15C, "pares.json"));
  const escolhidos = ler<{ escolhidos: { id: string; nicho: string; formato: string; gancho: string; avaliacao?: { nota: number } }[] }>(path.join(R15C, "escolhidos.json")).escolhidos;
  const r15 = new Map(ler<{ itens: { id: string; nicho: string; formato: string; post?: { gancho: string; slides: PostGerado["slides"]; legenda: string }; roteiro?: RoteiroVideo; arte?: { post: PostGerado } }[] }>(path.join(RAIZ, "data/qualidade/r15/amostra-notas-r15.json")).itens.map((x) => [x.id, x]));

  // As peças novas: o post da pauta com o mesmo gancho (as pautas guardam a análise inteira da vaga).
  const pautas = readdirSync(path.join(R15C, "pautas")).filter((f) => f.endsWith(".json")).map((f) => ler<{ analise?: { posts?: PostGerado[]; roteiros?: RoteiroVideo[] } }>(path.join(R15C, "pautas", f)));
  const novaDe = (e: (typeof escolhidos)[number]): Peca => {
    for (const p of pautas) {
      const a = p.analise ?? (p as { posts?: PostGerado[]; roteiros?: RoteiroVideo[] });
      const post = (a.posts ?? []).find((x) => x.gancho.trim() === e.gancho.trim());
      if (post) return { id: e.id, nicho: e.nicho, formato: e.formato, post };
      const rot = (a.roteiros ?? []).find((x) => x.gancho.trim() === e.gancho.trim());
      if (rot) return { id: e.id, nicho: e.nicho, formato: "roteiro", post: postDoRoteiro(rot) };
    }
    throw new Error(`Peça ${e.id} sem post na pauta.`);
  };
  const velhaDe = (id: string): Peca => {
    const x = r15.get(id)!;
    if (x.roteiro) return { id, nicho: x.nicho, formato: "roteiro", post: postDoRoteiro(x.roteiro) };
    const p = x.arte?.post ?? ({ id, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: x.post!.gancho, slides: x.post!.slides, legendas: {}, hashtags: [], padrao_inspirador: "", por_que: "" } as unknown as PostGerado);
    return { id, nicho: x.nicho, formato: x.formato, post: { ...p, legendas: { [p.rede_principal ?? "instagram"]: x.post?.legenda ?? "" } as PostGerado["legendas"] } };
  };

  mkdirSync(SAIDA, { recursive: true });
  const prog: { pares: Record<string, unknown>; notas: Record<string, unknown> } = existsSync(PROGRESSO) ? ler(PROGRESSO) : { pares: {}, notas: {} };
  const salvar = () => writeFileSync(PROGRESSO, JSON.stringify(prog, null, 1));
  const conferir = () => {
    if (gastoFase3() >= TETO) throw new Error(`Teto da Fase 3 (US$ ${TETO}) atingido.`);
  };

  for (const [k, [idVelha, idNova]] of pares.entries()) {
    const e = escolhidos.find((x) => x.id === idNova)!;
    const velha = velhaDe(idVelha);
    const nova = novaDe(e);
    const [imgsV, imgsN] = await Promise.all([Promise.all(espalhar(artes(R15, idVelha), MAX_IMAGENS).map(imagem)), Promise.all(espalhar(artes(R15C, idNova), MAX_IMAGENS).map(imagem))]);
    if (!prog.pares[idNova]) {
      conferir();
      const r = await compararPosts(
        { id: idVelha, formato: formatoDoPar(velha.formato), texto: texto(velha.post), imagens: imgsV, nicho: velha.nicho },
        { id: idNova, formato: formatoDoPar(nova.formato), texto: texto(nova.post), imagens: imgsN, nicho: nova.nicho },
        { vaga: true, rotacao: k },
      );
      anotarR15c(`fase3:par:${idNova}`, MODELO_AVALIADOR, r.dolares);
      prog.pares[idNova] = { vaga: k + 1, nicho: e.nicho, velha: idVelha, formato_velha: velha.formato, formato_nova: nova.formato, ...r };
      salvar();
    }
    if (!prog.notas[idNova]) {
      conferir();
      const n = await avaliarPost(nova.post, { ...entrada(e.nicho), imagens: imgsN }, { rotacao: k });
      if (!n.dolares) throw new Error(`O modelo não respondeu na nota de ${idNova}.`);
      anotarR15c(`fase3:nota:${idNova}`, MODELO_AVALIADOR, n.dolares);
      prog.notas[idNova] = { vaga: k + 1, nicho: e.nicho, gancho: e.gancho, nota_do_motor: e.avaliacao?.nota ?? null, ...n };
      salvar();
    }
  }
  console.log(`Feito. Custo da Fase 3: US$ ${gastoFase3().toFixed(3)} (Prisma na 15C: US$ ${gastoR15c().toFixed(2)}).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
