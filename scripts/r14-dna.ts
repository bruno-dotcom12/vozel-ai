// Rodada 14 (docs/rodada-14-motor-viral.md, R1b): o DNA visual de cada MODELO do radar (nicho_analises com
// serve_de_modelo e receita), dos virais de origem da amostra r13 (data/qualidade/amostra-notas.json) e a leitura do
// vídeo de todos os Reels que têm o mp4 na cópia local. A mídia vem da cópia local .radar-midia/ (índice em
// .radar-midia/indice.json; nunca baixa da Meta) ou, sem ela, do bucket (imagens) e do R2 (vídeo). Sobe as IMAGENS para
// o bucket `radar` em midia/<nicho>/<post_id>/ (só acrescenta) e o mp4 dos Reels para o R2 (radar/<nicho>/<post_id>/,
// caminho "r2:..." em midia.video; nunca para o Supabase, plano Free de 1 GB), chama analisarDna (Gemini, raciocínio
// low) e grava
// data/radar/dna/<post_id>.json (dnaRegistroSchema); no fim, junta tudo em data/radar/dna/indice.json.
// Retomável (pula quem já tem JSON), 2 por vez, teto em dólar somando o que o livro (custos_ia, prova:r14-dna) já tem.
//
//   npx tsx --env-file=.env.local scripts/r14-dna.ts --limite 6            (os 6 primeiros da fila)
//   npx tsx --env-file=.env.local scripts/r14-dna.ts --so 1795...,1811...  (só estes; --forcar refaz)
//   npx tsx --env-file=.env.local scripts/r14-dna.ts [--teto-usd 9] [--sem-reels] [--sem-bucket]
//   npx tsx --env-file=.env.local scripts/r14-dna.ts --so-midia            (só sobe a mídia que falta, sem IA: imagens no bucket, vídeos no R2)
//   npx tsx --env-file=.env.local scripts/r14-dna.ts --juntar              (só refaz o indice.json)
//   --cru <pasta>: guarda a resposta crua do Gemini de cada post (conferência do prompt)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { medirCusto } from "../src/lib/llm/medidor";
import { clienteRadar } from "../src/lib/radar/analise-banco";
import { analisarDna, ehReels, ESTIMATIVA_DNA_USD, fonteDna, guardarMidiaNoBucket, guardarVideoNoR2, lerMidiaDoBucket, lerVideoDoR2, type PostDoDna } from "../src/lib/radar/dna";
import { r2 } from "../src/lib/video/r2";
import { dnaRegistroSchema, type DnaRegistro, type MidiaGuardada } from "../src/lib/radar/dna-contrato";
import type { Nicho } from "../src/lib/types";

const PASTA_DNA = path.resolve("data/radar/dna");
const TAREFA_LIVRO = "prova:r14-dna";

const args = process.argv.slice(2);
const valor = (nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const tem = (nome: string) => args.includes(nome);
const usd = (n: number) => `US$ ${n.toFixed(4)}`;

/** A cópia local da mídia: a da pasta atual ou a do repositório principal (a worktree não tem a cópia). */
function pastaMidiaLocal(): string {
  const escolhida = valor("--midia");
  if (escolhida) return path.resolve(escolhida);
  if (existsSync(".radar-midia/indice.json")) return path.resolve(".radar-midia");
  const comum = execFileSync("git", ["rev-parse", "--git-common-dir"], { encoding: "utf8" }).trim();
  return path.join(path.dirname(path.resolve(comum)), ".radar-midia");
}

interface ItemIndice {
  id: string;
  nicho: string;
  media_type: string;
  arquivos: string[];
}

type Consulta = ReturnType<ReturnType<ReturnType<typeof clienteRadar>["from"]>["select"]>;

async function todas<T>(tabela: string, colunas: string, filtro: (q: Consulta) => Consulta = (q) => q): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await filtro(clienteRadar().from(tabela).select(colunas)).range(de, de + 999);
    if (error) throw new Error(`${tabela}: ${error.code ?? error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Ids dos virais de origem da amostra r13 (campo viral_origem.id em qualquer nível dos itens). */
function origensR13(): string[] {
  const arq = path.resolve("data/qualidade/amostra-notas.json");
  if (!existsSync(arq)) return [];
  const ids: string[] = [];
  const andar = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    const v = (o as { viral_origem?: { id?: unknown } }).viral_origem;
    if (v && typeof v.id === "string") ids.push(v.id);
    for (const x of Object.values(o)) andar(x);
  };
  andar(JSON.parse(readFileSync(arq, "utf8")).itens);
  return [...new Set(ids)];
}

/** Quanto o livro já registrou desta frente (todas as execuções). */
async function gastoNoLivro(): Promise<number> {
  try {
    const linhas = await todas<{ usd: unknown }>("custos_ia", "usd", (q) => q.eq("tarefa", TAREFA_LIVRO));
    return linhas.reduce((s, r) => s + (Number(r.usd) || 0), 0);
  } catch {
    return 0;
  }
}

const duracaoDoVideo = (arq: string): number | null => {
  try {
    const s = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", arq], { encoding: "utf8" }).trim();
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
  } catch {
    return null;
  }
};

const arquivoDoRegistro = (id: string) => path.join(PASTA_DNA, `${id.replace(/[^\w-]/g, "_")}.json`);

function lerRegistro(id: string): DnaRegistro | null {
  const arq = arquivoDoRegistro(id);
  if (!existsSync(arq)) return null;
  const r = dnaRegistroSchema.safeParse(JSON.parse(readFileSync(arq, "utf8")));
  return r.success ? r.data : null;
}

/** Junta os registros válidos em data/radar/dna/indice.json ({ post_id: registro }). */
function juntar(): number {
  const out: Record<string, DnaRegistro> = {};
  for (const nome of readdirSync(PASTA_DNA).filter((n) => n.endsWith(".json") && n !== "indice.json").sort()) {
    const r = dnaRegistroSchema.safeParse(JSON.parse(readFileSync(path.join(PASTA_DNA, nome), "utf8")));
    if (r.success) out[r.data.post_id] = r.data;
    else console.warn(`fora do contrato: ${nome}`);
  }
  writeFileSync(path.join(PASTA_DNA, "indice.json"), `${JSON.stringify(out)}\n`);
  return Object.keys(out).length;
}

async function main() {
  mkdirSync(PASTA_DNA, { recursive: true });
  if (tem("--juntar")) {
    console.log(`indice.json: ${juntar()} registros`);
    return;
  }
  const raiz = pastaMidiaLocal();
  const indice = JSON.parse(readFileSync(path.join(raiz, "indice.json"), "utf8")) as ItemIndice[];
  const local = new Map(indice.map((i) => [i.id, i]));
  const absoluto = (rel: string) => path.join(path.dirname(raiz), rel);

  // A fila: modelos (maior múltiplo não importa aqui: todos entram), origens da r13, e os Reels com vídeo na cópia local.
  const modelos = await todas<{ post_id: string }>("nicho_analises", "post_id", (q) => q.eq("status", "ok").eq("serve_de_modelo", true).not("receita", "is", null));
  const reels = tem("--sem-reels") ? [] : indice.filter((i) => i.arquivos.some((a) => a.endsWith("video.mp4"))).map((i) => i.id);
  const so = valor("--so")?.split(",").map((s) => s.trim()).filter(Boolean);
  let ids = so ?? [...new Set([...modelos.map((m) => m.post_id), ...origensR13(), ...reels])];
  const forcar = tem("--forcar");
  const cru = valor("--cru");
  if (cru) mkdirSync(cru, { recursive: true });
  const soMidia = tem("--so-midia");
  if (!forcar && !soMidia) ids = ids.filter((id) => !lerRegistro(id));
  if (soMidia) ids = ids.filter((id) => !!lerRegistro(id));
  const limite = Number(valor("--limite"));
  if (Number.isFinite(limite) && limite > 0) ids = ids.slice(0, limite);

  const posts = new Map<string, PostDoDna>();
  for (let i = 0; i < ids.length; i += 200) {
    const pedaco = ids.slice(i, i + 200);
    for (const p of await todas<PostDoDna>("nicho_posts", "id, nicho, usuario, media_type, media_product_type, legenda", (q) => q.in("id", pedaco))) posts.set(p.id, p);
  }

  const teto = Number(valor("--teto-usd") ?? 9);
  const anterior = soMidia ? 0 : await gastoNoLivro();
  console.log(`fila: ${ids.length} (modelos ${modelos.length}, Reels com vídeo ${reels.length}); gasto anterior no livro ${usd(anterior)}; teto ${usd(teto)}`);
  const fonte = soMidia ? null : fonteDna();
  if (!soMidia && !fonte) throw new Error("sem GEMINI_API_KEY");
  const cliente = tem("--sem-bucket") ? null : clienteRadar();
  const nuvem = tem("--sem-bucket") ? null : r2();
  if (!tem("--sem-bucket") && !nuvem) console.warn("sem R2 configurado (R2_*): os vídeos dos Reels não serão guardados");

  let gasto = 0;
  let reservado = 0;
  let parouNoTeto = false;
  const feitos = { ok: 0, video: 0, falhas: 0, sem_midia: 0 };
  let i = 0;

  const proximo = (): string | null => {
    if (i >= ids.length) return null;
    if (!soMidia && anterior + gasto + reservado + ESTIMATIVA_DNA_USD > teto) {
      parouNoTeto = true;
      i = ids.length;
      return null;
    }
    return ids[i++];
  };

  const umPost = async (id: string) => {
    const post = posts.get(id) ?? (local.get(id) ? { id, nicho: local.get(id)!.nicho as Nicho, media_type: local.get(id)!.media_type } : null);
    if (!post) {
      feitos.sem_midia++;
      console.warn(`${id}: sem post no banco nem na cópia local`);
      return;
    }
    const reel = ehReels(post);
    // A mídia: a cópia local primeiro (nunca a Meta); sem ela, o bucket.
    let laminas: Buffer[] = [];
    let video: Buffer | null = null;
    let duracao: number | null = null;
    let midia: MidiaGuardada | null = null;
    const l = local.get(id);
    if (l?.arquivos.length) {
      const imagens = reel
        ? l.arquivos.filter((a) => /\/capa\.jpg$/.test(a))
        : l.arquivos.filter((a) => /\/l\d+\.jpg$/.test(a)).sort((a, b) => Number(a.match(/l(\d+)\.jpg$/)![1]) - Number(b.match(/l(\d+)\.jpg$/)![1]));
      laminas = imagens.map((a) => readFileSync(absoluto(a)));
      const mp4 = l.arquivos.find((a) => a.endsWith("video.mp4"));
      if (mp4) {
        video = readFileSync(absoluto(mp4));
        duracao = duracaoDoVideo(absoluto(mp4));
      }
    }
    if (!laminas.length && cliente) {
      const b = await lerMidiaDoBucket(cliente, post.nicho, id);
      if (b) ({ laminas, midia } = { laminas: b.laminas, midia: b.midia });
      // O vídeo guardado fica no R2 (nunca no bucket do Supabase).
      if (b && reel && !video) {
        const v = await lerVideoDoR2(post.nicho, id, nuvem);
        if (v) {
          video = v.video;
          midia = { ...b.midia, video: v.caminho };
        }
      }
    }
    if (!laminas.length) {
      feitos.sem_midia++;
      console.warn(`${id}: sem mídia (nem local nem no bucket)`);
      return;
    }
    // O vídeo vai para o R2 (caminho "r2:..."); as imagens, para o bucket.
    const caminhoVideo = reel && video && !tem("--sem-bucket") ? await guardarVideoNoR2(post.nicho, id, video, nuvem) : midia?.video ?? null;
    if (cliente && !midia) midia = await guardarMidiaNoBucket(cliente, post.nicho, id, { laminas, reels: reel, video: caminhoVideo });
    midia ??= { laminas: [], video: null };
    if (caminhoVideo && !midia.video) midia = { ...midia, video: caminhoVideo };

    if (soMidia) {
      const r = lerRegistro(id)!;
      writeFileSync(arquivoDoRegistro(id), `${JSON.stringify({ ...r, midia }, null, 1)}\n`);
      console.log(`${id}: mídia ${midia.laminas.length} imagem(ns)${midia.video ? " + vídeo" : ""}`);
      return;
    }

    const reserva = ESTIMATIVA_DNA_USD;
    reservado += reserva;
    try {
      type Lido = { modelo: string; dna: DnaRegistro["dna"]; video: DnaRegistro["video"]; dolares: number };
      let resultado: Lido | null = null;
      // Segunda tentativa também quando veio só metade (o Reels com o vídeo lido e sem as lâminas): fica o melhor de cada.
      const completo = (r: Lido | null) => !!r?.dna && (!video || !!r.video);
      for (let tentativa = 1; tentativa <= 2 && !completo(resultado); tentativa++) {
        const { valor: r, dolares } = await medirCusto(() => analisarDna({
          post, imagens: laminas, video, fonte, duracao_s: duracao,
          // --cru: guarda a resposta crua para conferir o prompt (fora do repo, na pasta indicada).
          depurar: cru ? (t) => writeFileSync(path.join(cru, `${id}-${tentativa}.json`), t) : undefined,
        }));
        gasto += dolares;
        const antes = resultado as Lido | null;
        resultado = r || antes ? { modelo: r?.modelo ?? antes!.modelo, dna: r?.dna ?? antes?.dna ?? null, video: r?.video ?? antes?.video ?? null, dolares: (antes?.dolares ?? 0) + dolares } : null;
        if (!completo(resultado)) console.warn(`${id}: leitura incompleta (tentativa ${tentativa}, ${usd(dolares)})`);
      }
      if (!resultado) {
        feitos.falhas++;
        return;
      }
      const registro = dnaRegistroSchema.parse({
        post_id: id, nicho: post.nicho, dna: resultado.dna, video: resultado.video, midia, modelo: resultado.modelo,
        dolares: Math.round(resultado.dolares * 1e6) / 1e6, lido_em: new Date().toISOString(),
      });
      writeFileSync(arquivoDoRegistro(id), `${JSON.stringify(registro, null, 1)}\n`);
      feitos.ok++;
      if (registro.video) feitos.video++;
      const d = registro.dna;
      console.log(`${id} ${post.nicho} ${post.media_type}: ${d ? `${d.laminas.length} lâmina(s), ${d.laminas.map((x) => x.composicao).join(" ")}` : "sem DNA"}${registro.video ? `; vídeo ${registro.video.duracao_s}s, ${registro.video.transcricao.length} car.` : ""} (${usd(resultado.dolares)}; acumulado ${usd(gasto)})`);
    } finally {
      reservado -= reserva;
    }
  };

  const trabalhar = async () => {
    for (let id = proximo(); id; id = proximo()) {
      try {
        await umPost(id);
      } catch (e) {
        feitos.falhas++;
        console.error(`${id}: ${e instanceof Error ? e.message.slice(0, 200) : "erro"}`);
      }
    }
  };
  // No máximo 2 chamadas de IA ao mesmo tempo.
  await Promise.all([trabalhar(), trabalhar()]);
  const total = juntar();
  console.log(`\nfeitos ${feitos.ok} (com vídeo lido ${feitos.video}), falhas ${feitos.falhas}, sem mídia ${feitos.sem_midia}; gasto desta execução ${usd(gasto)}; total da frente ~${usd(anterior + gasto)}${parouNoTeto ? " (PAROU NO TETO)" : ""}; indice.json com ${total} registros`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
