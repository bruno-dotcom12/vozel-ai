// Rodada 18 (Lente), Frente D, etapas 5 e 6: o vídeo de teste de ponta a ponta, pelo caminho do produto. O vídeo é o mais recente que o founder já editou em produção (o original
// vem do R2 e a transcrição e a edição, do banco; só leitura); o plano de B-roll é o de src/lib/video/broll/plano.ts, as fontes (biblioteca + cenas de IA) as de fontes.ts e o
// render o do servidor de vídeo (prepararBroll + renderizarParaArquivo), aqui no Mac. Nada daqui vai ao git: tudo fica em data/qualidade/r18/video-broll/ (com .gitignore de *).
//
//   npx tsx --tsconfig tsconfig.json scripts/r18-video-broll.ts preparar --conta email@x.com [--video uuid]   Acha o vídeo, baixa o original e guarda a edição. US$ 0.
//   npx tsx --tsconfig tsconfig.json scripts/r18-video-broll.ts plano [--estilo muitas|poucas|video-no-video]  O plano do B-roll (Sonnet). Cerca de US$ 0,03.
//   npx tsx --tsconfig tsconfig.json scripts/r18-video-broll.ts fontes [--estilo ...] [--max-ia 10]            Fotos da biblioteca + cenas de IA (gpt-image-2.5 flare medium, cerca de US$ 0,03 cada).
//   npx tsx --tsconfig tsconfig.json scripts/r18-video-broll.ts render [--estilo ...] [--so-hoje|--so-broll]   Os dois MP4: o de hoje e o com B-roll, com o mesmo ffmpeg do servidor.
//   npx tsx --tsconfig tsconfig.json scripts/r18-video-broll.ts mockups                                        Os 3 quadros 540x960 de cada estilo (dos MP4 já renderizados) e o manifesto.json que a tela lê.
//   npx tsx --tsconfig tsconfig.json scripts/r18-video-broll.ts banca                                          Os pares às cegas (A e B sorteados, sem metadado) para a banca da Prisma; a chave fica fora da pasta dela.
import { execFileSync } from "node:child_process";
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";

import { carregarEnv } from "./r13-auditoria-cadeia";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import type { EdicaoVideo, Transcricao } from "@/lib/video/contrato";
import type { TarefaBroll } from "@/lib/video/tarefa-midia";
import type { EstiloBroll, PlanoDeInsercoes } from "@/lib/video/broll/plano";

const RAIZ = process.cwd();
const SAIDA = path.join(RAIZ, "data/qualidade/r18/video-broll");
const TETO = 2.5; // teto da Frente D
const PREFIXO = "lente:video";
const MODELO_IMAGEM = "gpt-image-2.5-flare";
const CMD_HYPERFRAMES = ["npx", "--yes", "hyperframes@0.8.140"];
const lerJson = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1));
};
const argv = process.argv;
const opc = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
const tem = (n: string) => argv.includes(n);

/** O nome da pasta do vídeo (8 primeiros caracteres do id), guardado em `atual.json`. */
function pastaDoVideo(): string {
  const atual = path.join(SAIDA, "atual.json");
  if (!existsSync(atual)) throw new Error("Rode `preparar` primeiro.");
  return path.join(SAIDA, lerJson<{ pasta: string }>(atual).pasta);
}

interface Guardado {
  id: string;
  workspace_id: string;
  nome: string;
  duracao_s: number | null;
  edicao: EdicaoVideo;
  transcricao: Transcricao;
  original: string;
}

/** Variante do teste (por exemplo "arrumada"): muda a guarda da cena de IA e põe o sufixo nos arquivos de fontes, B-roll e MP4. O plano é o mesmo do estilo. A guarda padrão do produto já é a de foto de celular. */
const variante = () => opc("--variante");
const chaveDe = (est: string) => `${est}${variante() ? `-${variante()}` : ""}`;
const GUARDA_ARRUMADA = "Only objects, places or hands; no faces, no full people, no text, no logos, no watermark. A real photograph, natural light.";

function estilo(): EstiloBroll {
  const e = opc("--estilo") ?? "muitas";
  if (!["muitas", "poucas", "video-no-video"].includes(e)) throw new Error("Estilo inválido (muitas, poucas ou video-no-video).");
  return e as EstiloBroll;
}

async function servico() {
  carregarEnv();
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Supabase não configurado no .env.local.");
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

// ---------------------------------------------------------------- preparar

async function preparar() {
  const c = await servico();
  const id = opc("--video");
  let workspaceId: string | undefined;
  if (!id) {
    const email = opc("--conta")?.toLowerCase();
    if (!email) throw new Error("Passe --conta e-mail (ou --video uuid).");
    const { data: usuarios, error } = await c.auth.admin.listUsers({ perPage: 200 });
    if (error) throw error;
    const u = usuarios.users.find((x) => x.email?.toLowerCase() === email);
    if (!u) throw new Error("Conta não encontrada.");
    const { data: ws } = await c.from("workspaces").select("id").eq("owner_user_id", u.id).maybeSingle();
    if (!ws) throw new Error("A conta não tem workspace.");
    workspaceId = ws.id as string;
  }
  const consulta = c.from("conta_videos").select("id, workspace_id, nome, r2_key, duracao_s, estado, transcricao, edicao, criado_em")
    .not("transcricao", "is", null).not("edicao", "is", null);
  const { data, error } = await (id ? consulta.eq("id", id) : consulta.eq("workspace_id", workspaceId!).in("estado", ["pronto", "renderizando", "renderizado"]).order("criado_em", { ascending: false }).limit(1));
  if (error) throw error;
  const v = data?.[0];
  if (!v) throw new Error("Nenhum vídeo com transcrição e edição.");
  const { r2 } = await import("@/lib/video/r2");
  const nuvem = r2();
  if (!nuvem) throw new Error("R2 não configurado no .env.local.");
  const pasta = String(v.id).slice(0, 8);
  const dir = path.join(SAIDA, pasta);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(SAIDA, ".gitignore"), "# Vídeo do founder e tudo o que sai dele: nada daqui vai ao git.\n*\n!.gitignore\n");
  const original = path.join(dir, `original${path.extname(String(v.nome)) || ".mov"}`);
  if (!existsSync(original) || statSync(original).size === 0) {
    const r = await fetch(nuvem.linkLeitura(String(v.r2_key), 900));
    if (!r.ok || !r.body) throw new Error(`O R2 respondeu ${r.status} ao ler o original.`);
    await pipeline(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream), createWriteStream(original));
  }
  const guardado: Guardado = { id: String(v.id), workspace_id: String(v.workspace_id), nome: String(v.nome), duracao_s: v.duracao_s as number | null, edicao: v.edicao as EdicaoVideo, transcricao: v.transcricao as Transcricao, original };
  gravar(path.join(dir, "video.json"), guardado);
  gravar(path.join(SAIDA, "atual.json"), { pasta });
  const { duracaoFinalMs } = await import("@/lib/video/contrato");
  console.log(`Vídeo ${pasta}: ${v.nome}, estado ${v.estado}, ${v.duracao_s} s no original, ${guardado.transcricao.palavras.length} palavras, ${(duracaoFinalMs(guardado.edicao) / 1000).toFixed(1)} s no final.`);
  console.log(`Original em ${path.relative(RAIZ, original)} (${Math.round(statSync(original).size / 1e6)} MB).`);
}

// ---------------------------------------------------------------- biblioteca (fotos do founder)

interface FotoDaBiblioteca { id: string; caminho: string; foco: { x: number; y: number } }

async function biblioteca(workspaceId: string) {
  const c = await servico();
  const { midiaDaLinha, BUCKET_MIDIAS, caminhoVisivel } = await import("@/lib/midias");
  const { data, error } = await c.from("midias").select("id, workspace_id, origem, caminho, url_origem, largura, altura, status, erro, analise, marcacao, usada_em, ultimo_uso, criado_em, dhash")
    .eq("workspace_id", workspaceId).eq("status", "analisada").order("criado_em", { ascending: false }).limit(200);
  if (error) throw error;
  const scope = { userId: "local", workspaceId };
  const midias = (data ?? []).map((l) => midiaDaLinha(l, scope));
  const fotos = new Map<string, FotoDaBiblioteca>(midias.map((m) => [m.id, { id: m.id, caminho: caminhoVisivel(m), foco: m.analise?.foco ?? { x: 0.5, y: 0.5 } }]));
  const baixar = async (caminho: string): Promise<Buffer | null> => {
    const { data: arq } = await c.storage.from(BUCKET_MIDIAS).download(caminho);
    return arq ? Buffer.from(await arq.arrayBuffer()) : null;
  };
  return { midias, fotos, baixar };
}

// ---------------------------------------------------------------- plano

async function plano() {
  const dir = pastaDoVideo();
  const g = lerJson<Guardado>(path.join(dir, "video.json"));
  const est = estilo();
  const { palavrasFinais } = await import("@/lib/video/legenda");
  const { duracaoFinalMs, MAX_GANCHO_MS } = await import("@/lib/video/contrato");
  const { bibliotecaParaBroll, planoDeBroll } = await import("@/lib/video/broll/plano");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { midias } = await biblioteca(g.workspace_id);
  const itens = bibliotecaParaBroll(midias);
  console.log(`Biblioteca: ${midias.length} fotos analisadas, ${itens.length} servem de B-roll (negócio, sem rosto, usáveis).`);
  conferirTetoR18(PREFIXO, TETO, 0.06);
  const palavras = palavrasFinais(g.edicao, g.transcricao);
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  const { valor, dolares } = await medirCusto(() => planoDeBroll({ palavras, estilo: est, duracaoFinalMs: duracaoFinalMs(g.edicao), fimGanchoMs: MAX_GANCHO_MS, biblioteca: itens }, llm));
  anotarR18(`${PREFIXO}:plano:${est}`, "anthropic", valor.modelo ?? "sonnet", dolares);
  gravar(path.join(dir, `plano-${est}.json`), valor);
  gravar(path.join(dir, "biblioteca-broll.json"), itens);
  const porId = new Map(palavras.map((p) => [p.indice, p]));
  console.log(`Plano ${est}: ${valor.escolhas} escolhas do modelo, ${valor.insercoes.length} entram, ${valor.descartadas.length} descartadas (US$ ${dolares.toFixed(4)}).`);
  for (const i of valor.insercoes) {
    const p = porId.get(i.palavra_indice);
    console.log(`  ${(i.ini_ms / 1000).toFixed(1)}-${(i.fim_ms / 1000).toFixed(1)} s  "${p?.texto ?? "?"}"  ${i.cobertura}  ${i.movimento}  ${i.fonte.tipo === "biblioteca" ? `biblioteca ${i.fonte.midia_id.slice(0, 8)}` : `IA: ${i.fonte.pedido.slice(0, 70)}`}`);
  }
  const motivos: Record<string, number> = {};
  for (const d of valor.descartadas) motivos[d.motivo] = (motivos[d.motivo] ?? 0) + 1;
  console.log(`  descartadas por: ${JSON.stringify(motivos)}`);
  console.log(`Gasto da Lente no vídeo: US$ ${gastoR18(PREFIXO).toFixed(3)} de ${TETO}.`);
}

// ---------------------------------------------------------------- fontes

async function fontes() {
  const dir = pastaDoVideo();
  const g = lerJson<Guardado>(path.join(dir, "video.json"));
  const est = estilo();
  const maxIA = Number(opc("--max-ia") ?? 10);
  const p = lerJson<PlanoDeInsercoes>(path.join(dir, `plano-${est}.json`));
  const { fontesDoBroll } = await import("@/lib/video/broll/fontes");
  const { GUARDA_DA_CENA } = await import("@/lib/video/broll/plano");
  const { gerarImagemOpenAI } = await import("@/lib/imagem/openai");
  const { custoDoUso } = await import("@/lib/rosto/provedor");
  const { fotos, baixar } = await biblioteca(g.workspace_id);
  const chave = process.env.OPENAI_API_KEY;
  const chave2 = chaveDe(est);
  const pastaFontes = path.join(dir, `fontes-${chave2}`);
  mkdirSync(pastaFontes, { recursive: true });
  let numero = 0;
  const r = await fontesDoBroll(p.insercoes, {
    lerFoto: async (id) => {
      const f = fotos.get(id);
      const bytes = f ? await baixar(f.caminho) : null;
      return bytes && f ? { bytes, foco: f.foco } : null;
    },
    gerarCena: async (pedido) => {
      if (!chave) throw new Error("Sem OPENAI_API_KEY.");
      conferirTetoR18(PREFIXO, TETO, 0.05);
      const pedidoFinal = variante() === "arrumada" ? pedido.replace(GUARDA_DA_CENA, GUARDA_ARRUMADA) : pedido;
      const img = await gerarImagemOpenAI(pedidoFinal, { chave, modelo: MODELO_IMAGEM, qualidade: "medium", tamanho: "1024x1536", timeoutMs: 120_000 });
      const dolares = custoDoUso(MODELO_IMAGEM, { input_tokens_details: { text_tokens: img.uso.entrada }, output_tokens: img.uso.saida });
      anotarR18(`${PREFIXO}:cena:${chave2}:${++numero}`, "openai", MODELO_IMAGEM, dolares);
      console.log(`  cena ${numero}: US$ ${dolares.toFixed(4)}`);
      return img.bytes;
    },
    enviar: async (k, bytes) => {
      mkdirSync(path.dirname(path.join(pastaFontes, k)), { recursive: true });
      writeFileSync(path.join(pastaFontes, k), bytes);
    },
    link: (k) => path.join(pastaFontes, k),
    pasta: "broll",
  }, { maxIA });
  gravar(path.join(dir, `broll-${chave2}.json`), r.broll);
  const motivos: Record<string, number> = {};
  for (const d of r.descartadas) motivos[d.motivo] = (motivos[d.motivo] ?? 0) + 1;
  console.log(`Fontes ${chave2}: ${r.broll.insercoes.length} imagens prontas (${r.ia_geradas} de IA); descartadas ${JSON.stringify(motivos)}.`);
  console.log(`Gasto da Lente no vídeo: US$ ${gastoR18(PREFIXO).toFixed(3)} de ${TETO}.`);
}

// ---------------------------------------------------------------- render

async function render() {
  const dir = pastaDoVideo();
  const g = lerJson<Guardado>(path.join(dir, "video.json"));
  const est = estilo();
  const fontesDir = path.join(RAIZ, "assets", "fonts");
  const { tarefaDeRender } = await import("@/lib/video/tarefas");
  const { prepararBroll, renderizarParaArquivo } = await import("@/lib/video/tarefa-midia");
  const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as unknown as Parameters<typeof tarefaDeRender>[1];
  const tarefa = (broll?: TarefaBroll) => tarefaDeRender({ id: "local", conta_id: "local", r2_key: "local", edicao: g.edicao, transcricao: g.transcricao }, falso, { mp4: "local", capa: "local" }, { retorno: "https://local/", segredo: "local", ...(broll ? { broll } : {}) }).render!;
  const tempos: Record<string, number> = {};

  async function gerar(nome: string, broll?: TarefaBroll) {
    const r = tarefa(broll);
    const pasta = path.join(dir, `trabalho-${nome}`);
    mkdirSync(pasta, { recursive: true });
    const t0 = Date.now();
    const preparado = r.broll ? await prepararBroll(r.broll, pasta, { fontes: fontesDir, hyperframes: CMD_HYPERFRAMES }, {
      baixar: async (url, destino) => { try { copyFileSync(url, destino); return true; } catch { return false; } },
    }) : null;
    const tHf = Date.now() - t0;
    if (r.broll && !preparado) throw new Error("O HyperFrames não gerou o B-roll.");
    const t1 = Date.now();
    const { arquivo, lufs } = await renderizarParaArquivo({
      entrada: g.original, ass: r.ass, trechos: r.trechos, pasta, fontes: fontesDir, zooms: r.zooms, threads: 2, ...(preparado ? { broll: preparado } : {}),
    });
    const destino = path.join(dir, `${nome}.mp4`);
    copyFileSync(arquivo, destino);
    tempos[nome] = (Date.now() - t0) / 1000;
    console.log(`${nome}: ${Math.round(statSync(destino).size / 1e5) / 10} MB, LUFS ${lufs?.toFixed(2) ?? "?"}, ${r.zooms?.length ?? 0} zooms${preparado ? `, ${preparado.fatias.length} B-rolls (HyperFrames ${(tHf / 1000).toFixed(0)} s)` : ""}; render do ffmpeg ${((Date.now() - t1) / 1000).toFixed(0)} s, total ${tempos[nome].toFixed(0)} s.`);
    return destino;
  }

  if (!tem("--so-broll")) await gerar("hoje");
  if (!tem("--so-hoje")) {
    const broll = lerJson<TarefaBroll>(path.join(dir, `broll-${chaveDe(est)}.json`));
    await gerar(`broll-${chaveDe(est)}`, broll);
  }
  gravar(path.join(dir, `tempos-${chaveDe(est)}.json`), tempos);
}

// ---------------------------------------------------------------- mockups

async function mockups() {
  const dir = pastaDoVideo();
  const { ORDEM_DOS_ESTILOS, TAMANHO_DO_QUADRO, instantesDosQuadros, manifestoDoEstilo } = await import("@/lib/video/broll/mockup");
  const saida = path.join(dir, "mockups");
  mkdirSync(saida, { recursive: true });
  const manifestos = [];
  for (const id of ORDEM_DOS_ESTILOS) {
    const arquivoMp4 = path.join(dir, `broll-${id}.mp4`);
    const planoArq = path.join(dir, `broll-${id}.json`);
    if (!existsSync(arquivoMp4) || !existsSync(planoArq)) {
      console.log(`${id}: falta o MP4 (rode plano, fontes e render --estilo ${id}).`);
      continue;
    }
    const q = instantesDosQuadros(lerJson<TarefaBroll>(planoArq).insercoes);
    if (!q) continue;
    const nomes = [`${id}-1.jpg`, `${id}-2.jpg`, `${id}-3.jpg`] as const;
    [q.rosto_ms, ...q.broll_ms].forEach((ms, i) => {
      execFileSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", (ms / 1000).toFixed(3), "-i", arquivoMp4, "-frames:v", "1",
        "-vf", `scale=${TAMANHO_DO_QUADRO.largura}:${TAMANHO_DO_QUADRO.altura}`, "-q:v", "3", path.join(saida, nomes[i])]);
    });
    const m = manifestoDoEstilo(id, nomes);
    gravar(path.join(saida, `${id}.json`), m);
    manifestos.push(m);
    console.log(`${id}: quadros em ${(q.rosto_ms / 1000).toFixed(1)}, ${(q.broll_ms[0] / 1000).toFixed(1)} e ${(q.broll_ms[1] / 1000).toFixed(1)} s. ${m.frase}`);
  }
  gravar(path.join(saida, "manifesto.json"), { estilos: manifestos });
}

// ---------------------------------------------------------------- banca cega

/** O vídeo de hoje contra o de cada estilo, A e B sorteados, sem metadado nem nome que entregue qual é qual. A chave (quem é A) fica fora da pasta que a banca lê. */
async function banca() {
  const dir = pastaDoVideo();
  const { randomInt } = await import("node:crypto");
  const { ORDEM_DOS_ESTILOS } = await import("@/lib/video/broll/mockup");
  const hoje = path.join(dir, "hoje.mp4");
  if (!existsSync(hoje)) throw new Error("Falta o hoje.mp4 (rode render).");
  const chave: Record<string, { A: string; B: string }> = {};
  for (const id of ORDEM_DOS_ESTILOS) {
    const com = path.join(dir, `broll-${chaveDe(id)}.mp4`);
    if (variante() && id !== estilo()) continue;
    if (!existsSync(com)) { console.log(`${id}: sem MP4, fora da banca.`); continue; }
    const par = path.join(dir, "banca", `par-${chaveDe(id)}`);
    mkdirSync(par, { recursive: true });
    const hojeEhA = randomInt(2) === 0;
    const [a, b] = hojeEhA ? [hoje, com] : [com, hoje];
    for (const [letra, origem] of [["A", a], ["B", b]] as const) {
      execFileSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", origem, "-map_metadata", "-1", "-c", "copy", "-movflags", "+faststart", path.join(par, `${letra}.mp4`)]);
    }
    chave[chaveDe(id)] = { A: hojeEhA ? "hoje" : `broll-${chaveDe(id)}`, B: hojeEhA ? `broll-${chaveDe(id)}` : "hoje" };
    console.log(`par-${chaveDe(id)}: A e B prontos em ${path.relative(RAIZ, par)}.`);
  }
  const arqChave = path.join(dir, variante() ? `banca-chave-${variante()}.json` : "banca-chave.json");
  gravar(arqChave, chave);
  console.log(`A chave ficou em ${path.relative(RAIZ, arqChave)} (fora da pasta banca/).`);
}

// ---------------------------------------------------------------- principal

const comandos: Record<string, () => Promise<void>> = { preparar, plano, fontes, render, mockups, banca };
const cmd = argv[2];
if (!cmd || !comandos[cmd]) {
  console.error(`Comandos: ${Object.keys(comandos).join(", ")}.`);
  process.exit(1);
}
comandos[cmd]().catch((e) => {
  console.error(`Erro: ${(e as Error).message}`);
  process.exit(1);
});
