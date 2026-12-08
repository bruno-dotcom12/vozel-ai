// Rodada 22, Ondas 2+5 (Lente, 11/10), versão da banca do Bruno: render local (HyperFrames + ffmpeg-static no Mac, sem VPS).
// A edição de cortes e o gancho são os mesmos; o que muda é a camada de imagens e elementos, agora sem cartão de frase, pelo rosto por quadro, com elementos animados na cor da
// marca e música de fundo com ducking. Ordem: gancho -> marca -> rostos -> plano -> elementos -> fontes -> render -> pares; juiz e relatório: scripts/r22-banca-cortes.ts.
//
//   R22_DADOS=<repo principal> R22_SAIDA=<repo principal>/data/qualidade/r22/banca-imagens-3 R22_PREV=<repo principal>/data/qualidade/r22/banca-imagens R22_TETO=3.6 \
//   R22_HYPERFRAMES=<caminho do hyperframes> npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-banca-imagens.ts <gancho|marca|rostos|plano|elementos|fontes|render|pares> [--so slug,slug]
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import path from "node:path";

import { anotar, DADOS, gastoTotal, listaDeVideos, SAIDA } from "./r22-banca-cortes";
import { duracaoFinalMs, MAX_GANCHO_MS, trechosFinais, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { conferirDuracao } from "../src/lib/video/duracao";
import { palavrasFinais } from "../src/lib/video/legenda";
import { medirImagens, medirRostoCoberto, tempoComImagemOuElemento } from "../src/lib/video/broll/metricas";
import { planejarElementos } from "../src/lib/video/broll/planejador-elementos";
import { medirRostos, rostosNoRelogioFinal, type RostoAmostra, type RostosNoFinal } from "../src/lib/video/rosto-quadros";
import { escalaNoInstante } from "../src/lib/video/movimento";
import { carregarManifesto, escolherFaixa, volumeDaFaixa } from "../src/lib/video/musica";
import { coresDeImagens, paletaDoFeed, semPele } from "../src/lib/brand/cores-feed";
import { contraste, textoSobre } from "../src/lib/video/broll/elementos";
import { janelaDoEstilo, momentoDaNarrativa, planoDeBroll, tiposDeApoio, type ItemDaBiblioteca, type PlanoDeInsercoes } from "../src/lib/video/broll/plano";
import { BancoPixabay, buscarComOrcamento, consultasPorFrase, frasesParaBusca, ORIGEM_NA_TELA, type ClipeDeBanco } from "../src/lib/video/broll/banco-videos";
import { bandaDaLegenda, posicaoDaLegenda } from "../src/lib/video/legenda-posicao";
import { posicoesDaLegenda } from "../src/lib/video/legenda";
import { ESCALAS_LEGENDA } from "../src/lib/video/estilos-edicao";
import { fontesDoBroll } from "../src/lib/video/broll/fontes";
import { aplicarGanchoPelaIa } from "../src/lib/video/gancho-ia";
import { ganchosDaLinhaDoTempo, type ItemLinhaDoTempo } from "../src/lib/video/gancho-virais";
import { cortesNoFinal } from "../src/lib/video/movimento";
import { prepararBroll, renderizarParaArquivo, type ElementoNoVideo, type TarefaBroll } from "../src/lib/video/tarefa-midia";
import { tarefaDeRender } from "../src/lib/video/tarefas";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { aplicarPosicaoLivre, medirBandasDoGancho } from "../src/lib/video/zona-livre";
import { provedorConfigurado, type LLM } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";
import { limparAss } from "../src/lib/video/texto-embutido";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const LINHA_DO_TEMPO = path.join(DADOS, ".worktrees/r21-validacao/data/qualidade/r21/virais-haiku-v2/linha-do-tempo");
const STOCK = path.join(DADOS, "video-teste/stock");
const FONTES = path.join(process.cwd(), "assets", "fonts");
const MAX_IA = Number(process.env.R22_MAX_IA ?? 4);
const MODELO_IMAGEM = "gpt-image-2.5-flare";
const CMD_HF = (process.env.R22_HYPERFRAMES ?? "npx --yes hyperframes@0.8.140").split(/\s+/);

const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const so = arg("--so")?.split(",");
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1));
};
const lista = () => listaDeVideos().filter((v) => !so || so.includes(v.slug));

interface Clipe { id: string; arquivo: string; descricao_pt: string; duracao_s: number; pagina: string; autor: string; licenca: string }
function catalogo(): Clipe[] {
  const m = path.join(STOCK, "manifesto.json");
  return existsSync(m) ? ler<{ clipes: Clipe[] }>(m).clipes : [];
}
const itensDeBanco = (): ItemDaBiblioteca[] => catalogo().map((c) => ({ id: `banco:${c.id}`, tipo: "video", descricao: c.descricao_pt, duracao_ms: Math.round(c.duracao_s * 1000), origem: "banco" }));

/** Onde estão os MP4 e os planos de cada vídeo; a segunda banca (D x E) tem outra SAIDA (pares, juiz) e o mesmo R22_FONTE. */
const FONTE = process.env.R22_FONTE ? path.resolve(process.env.R22_FONTE) : SAIDA;
/** A banca anterior (C sem imagens e D com imagens da versão de ontem), contra a qual a nova é comparada. */
const PREV = process.env.R22_PREV ? path.resolve(process.env.R22_PREV) : path.join(DADOS, "data/qualidade/r22/banca-imagens");
const dirDe = (slug: string) => path.join(FONTE, slug);
const nichoDe = (v: { nicho?: string }) => v.nicho ?? "consultoria";

// ---------------------------------------------------------------- gancho (G2/G3/G5)
async function gancho() {
  const itens = readdirSync(LINHA_DO_TEMPO).filter((f) => f.endsWith(".json") && !f.startsWith("_") && !f.includes("tentativa")).map((f) => ler<ItemLinhaDoTempo>(path.join(LINHA_DO_TEMPO, f)));
  if (arg("--modelo")) process.env.ANTHROPIC_MODEL_GANCHO_VIDEO = arg("--modelo");
  const real = provedorConfigurado("rapido", "gancho-video");
  if (!real) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  // R22_GANCHOS=<pasta da banca do gancho>: reaproveita o gancho do braço Sonnet 5.5 já escrito e conferido (custo zero); o modelo só é chamado para o que faltar.
  const reuso = process.env.R22_GANCHOS ? path.resolve(process.env.R22_GANCHOS) : null;
  for (const v of lista()) {
    const t = ler<Transcricao>(path.join(ONDA1, v.slug, "transcricao.json"));
    const guardado = reuso && existsSync(path.join(reuso, v.slug, "ganchos.json")) ? ler<{ fala: string; bracos: Record<string, { texto: string }> }>(path.join(reuso, v.slug, "ganchos.json")) : null;
    const textoGuardado = guardado?.bracos.sonnet55?.texto;
    const llm: LLM = textoGuardado
      ? { nome: "reaproveitado:claude-sonnet-5-5", gerar: async () => JSON.stringify({ opcoes: [{ texto: textoGuardado, entrega_no_fim: true, onde_resolve: guardado!.fala.split(/\s+/).slice(-8).join(" ") }] }) }
      : real;
    const eB = ler<EdicaoVideo>(path.join(ONDA1, v.slug, "edicao-B.json"));
    const ganchos = ganchosDaLinhaDoTempo(itens, nichoDe(v));
    const { valor, dolares } = await medirCusto(() => aplicarGanchoPelaIa(eB, t, { nicho: nichoDe(v), temRoteiro: false, cliente: () => { throw new Error("sem banco"); }, llm, ganchos, semVazio: true, modo: "simples" }));
    anotar(`lente:r22:onda25:gancho:${v.slug}`, llm.nome, dolares);
    const bandas = await medirBandasDoGancho(v.arquivo, caminhoFfmpeg());
    const eC = aplicarPosicaoLivre(valor.edicao, bandas);
    gravar(path.join(dirDe(v.slug), "edicao-C.json"), eC);
    gravar(path.join(dirDe(v.slug), "gancho.json"), { antes: eB.gancho_tela.texto, depois: eC.gancho_tela.texto, fonte: valor.gancho?.fonte ?? null, motivo: valor.gancho?.motivo ?? null, padrao: valor.gancho?.padrao?.nome ?? null, entrega: valor.gancho?.entrega ?? null, posicao: eC.estilo_edicao?.gancho.posicao ?? null, bandas, dolares, modelo: llm.nome });
    console.log(`${v.slug.slice(0, 26).padEnd(27)} ${JSON.stringify(eB.gancho_tela.texto).padEnd(38)} => ${JSON.stringify(eC.gancho_tela.texto).padEnd(42)} (${valor.gancho?.fonte ?? "-"}) US$ ${dolares.toFixed(4)}`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- marca (cor do cliente)
interface MarcaDoVideo { cor: string; fonte: string; origem: string; provisoria: boolean; paleta?: string[]; contraste_do_texto: number }
const viva = (hex: string) => {
  const l = contrasteLuz(hex);
  return l > 0.02 && l < 0.6;
};
const contrasteLuz = (hex: string) => {
  const c = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const saturacao = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
};
async function marca() {
  const meta = ler<{ id: string; usuario: string; nicho: string }[]>(path.join(DADOS, ".worktrees/r21-validacao/data/qualidade/r21/virais-haiku-v2/acervo-metadados.json"));
  for (const v of lista()) {
    let m: MarcaDoVideo;
    if (v.origem === "bruno") m = { cor: "#ff4a1c", fonte: "Bricolage Grotesque", origem: "vozel.ai (--color-pauta de globals.css; fonte Bricolage Grotesque do layout)", provisoria: false, contraste_do_texto: 0 };
    else {
      const id = v.slug.split("-").pop()!;
      const usuario = meta.find((x) => x.id === id)?.usuario;
      const imgs: Buffer[] = [];
      for (const x of meta.filter((y) => y.usuario === usuario)) {
        for (const base of [path.join(DADOS, ".radar-midia", x.nicho, x.id), path.join(DADOS, ".worktrees/r21-validacao/data/qualidade/r21/virais-integral/midia", x.id)]) {
          if (!existsSync(base)) continue;
          for (const f of readdirSync(base).filter((n) => /\.(jpg|png)$/.test(n))) imgs.push(readFileSync(path.join(base, f)));
        }
      }
      const paleta = paletaDoFeed(semPele(await coresDeImagens(imgs))) ?? [];
      const escolhida = paleta.filter(viva).sort((a, b) => saturacao(b) - saturacao(a))[0];
      m = escolhida
        ? { cor: escolhida, fonte: "Montserrat", origem: `feed do perfil @${usuario} (${imgs.length} imagens do acervo; sem brand book nem site)`, provisoria: true, paleta, contraste_do_texto: 0 }
        : { cor: "#16130f", fonte: "Montserrat", origem: `sem cor viva no feed de @${usuario} (${imgs.length} imagens): tinta neutra`, provisoria: true, paleta, contraste_do_texto: 0 };
    }
    m.contraste_do_texto = Math.round(contraste(textoSobre(m.cor), m.cor) * 10) / 10;
    gravar(path.join(dirDe(v.slug), "marca.json"), m);
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${m.cor} ${m.fonte.padEnd(20)} ${m.provisoria ? "PROVISÓRIA" : "real      "} texto ${textoSobre(m.cor)} (contraste ${m.contraste_do_texto}) ${m.origem.slice(0, 60)}`);
  }
}
/** A cor do destaque da legenda: a da marca; se for escura demais para ler sobre o vídeo, misturada 60% com branco (mesmo matiz). */
const corLegenda = (cor: string): string => {
  if (contrasteLuz(cor) >= 0.12) return cor;
  const mix = [1, 3, 5].map((k) => Math.round(parseInt(cor.slice(k, k + 2), 16) * 0.4 + 255 * 0.6).toString(16).padStart(2, "0"));
  return `#${mix.join("")}`;
};
const marcaDe = (slug: string) => ler<MarcaDoVideo>(path.join(dirDe(slug), "marca.json"));

// ---------------------------------------------------------------- rostos (Apple Vision, por quadro)
function zoomDoVideo(edicao: EdicaoVideo, t: Transcricao) {
  const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as unknown as Parameters<typeof tarefaDeRender>[1];
  const r = tarefaDeRender({ id: "local", conta_id: "local", r2_key: "local", edicao, transcricao: t }, falso, { mp4: "local", capa: "local" }, { retorno: "https://local/", segredo: "local" }).render!;
  return { zooms: r.zooms ?? [], trechos: r.trechos, ass: r.ass };
}
async function rostos() {
  const { infoDoVideo } = await import("../src/lib/video/ffmpeg");
  for (const v of lista()) {
    const t = ler<Transcricao>(path.join(ONDA1, v.slug, "transcricao.json"));
    const e = ler<EdicaoVideo>(path.join(dirDe(v.slug), "edicao-C.json"));
    const info = await infoDoVideo(v.arquivo);
    const amostras = await medirRostos(v.arquivo, { quadros_por_segundo: 5 });
    const { zooms, trechos } = zoomDoVideo(e, t);
    const final = rostosNoRelogioFinal(amostras, trechos, { largura: info.largura ?? 1080, altura: info.altura ?? 1920 }, (tf) => escalaNoInstante(zooms, tf));
    gravar(path.join(dirDe(v.slug), "rostos-final.json"), final);
    const comRosto = final.filter((x) => x.rostos.length).length;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${amostras.length} quadros medidos, rosto em ${comRosto} (${Math.round((100 * comRosto) / Math.max(1, final.length))}%)`);
  }
}
const rostosDe = (slug: string) => ler<RostosNoFinal[]>(path.join(dirDe(slug), "rostos-final.json"));

// ---------------------------------------------------------------- plano (busca na Pixabay por frase, em paralelo, e o Sonnet escolhe)
/** A chave da Pixabay só vem do ambiente e nunca é impressa. */
function bancoPixabay(): BancoPixabay | null {
  const chave = process.env.PIXABAY_API_KEY?.trim();
  if (!chave) return null;
  return new BancoPixabay(chave, {
    buscar: async (url) => {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      return { status: r.status, headers: Object.fromEntries(r.headers.entries()), json: () => r.json() };
    },
    agora: Date.now,
    esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  });
}
const clipesDe = (slug: string): ClipeDeBanco[] => (existsSync(path.join(dirDe(slug), "pixabay.json")) ? ler<ClipeDeBanco[]>(path.join(dirDe(slug), "pixabay.json")) : []);

async function plano() {
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  const rapido = provedorConfigurado("rapido");
  const banco = bancoPixabay();
  if (!banco) console.log("(sem PIXABAY_API_KEY: o plano segue só com imagem de IA)");
  for (const v of lista()) {
    const t = ler<Transcricao>(path.join(ONDA1, v.slug, "transcricao.json"));
    const e = ler<EdicaoVideo>(path.join(dirDe(v.slug), "edicao-C.json"));
    const palavras = palavrasFinais(e, t);
    const dur = duracaoFinalMs(e);
    // 1) a busca: consultas por frase (Haiku), todas ao mesmo tempo na Pixabay, dentro do teto de tempo da etapa
    const tBusca = Date.now();
    const fr = frasesParaBusca(palavras);
    const consultas = await medirCusto(() => consultasPorFrase(fr, rapido));
    anotar(`lente:r22:banca4:consultas:${v.slug}`, rapido?.nome ?? "haiku", consultas.dolares);
    const busca = banco ? await buscarComOrcamento(banco, consultas.valor, {}) : null;
    const buscaMs = Date.now() - tBusca;
    gravar(path.join(dirDe(v.slug), "pixabay.json"), (busca?.itens ?? []).map((x) => x.clipe));
    const biblioteca: ItemDaBiblioteca[] = (busca?.itens ?? []).map((x) => x.item);
    // 2) o plano (Sonnet)
    const tPlano = Date.now();
    const { valor, dolares } = await medirCusto(() => planoDeBroll({ palavras, estilo: "mesclado", duracaoFinalMs: dur, fimGanchoMs: MAX_GANCHO_MS, biblioteca, rostos: rostosDe(v.slug) }, llm));
    const planoMs = Date.now() - tPlano;
    anotar(`lente:r22:banca4:plano:${v.slug}`, valor.modelo ?? "sonnet", dolares);
    gravar(path.join(dirDe(v.slug), "plano.json"), valor);
    gravar(path.join(dirDe(v.slug), "tempos-plano.json"), { busca_ms: buscaMs, plano_ms: planoMs, consultas_ms: undefined, busca: busca?.stats ?? null, frases: fr.length, consultas: [...consultas.valor.values()].flat().length, clipes_achados: biblioteca.length });
    const cont = (k: string) => valor.insercoes.filter((i) => (i.fonte.tipo === "biblioteca" ? (i.fonte.midia_id.startsWith("pixabay:") || i.fonte.midia_id.startsWith("banco:") ? "banco" : "founder") : i.fonte.tipo) === k).length;
    const lay: Record<string, number> = {};
    for (const i of valor.insercoes) lay[i.cobertura] = (lay[i.cobertura] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${valor.insercoes.length} imagens (vídeo de banco ${cont("banco")}, IA ${cont("ia")}), ${biblioteca.length} clipes achados em ${(buscaMs / 1000).toFixed(1)} s${busca?.stats.estourou ? " (estourou o teto)" : ""}, plano ${(planoMs / 1000).toFixed(0)} s, layouts ${JSON.stringify(lay)}, US$ ${(dolares + consultas.dolares).toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- elementos (número por código, resto pelo Haiku, validado)
async function elementos() {
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  for (const v of lista()) {
    const t = ler<Transcricao>(path.join(ONDA1, v.slug, "transcricao.json"));
    const e = ler<EdicaoVideo>(path.join(dirDe(v.slug), "edicao-C.json"));
    const p = ler<PlanoDeInsercoes>(path.join(dirDe(v.slug), "plano.json"));
    const m = marcaDe(v.slug);
    const entrega = ler<{ entrega?: string | null }>(path.join(dirDe(v.slug), "gancho.json")).entrega ?? undefined;
    const { valor, dolares } = await medirCusto(() => planejarElementos({ ...(entrega ? { entrega } : {}), palavras: palavrasFinais(e, t), duracaoFinalMs: duracaoFinalMs(e), fimGanchoMs: MAX_GANCHO_MS, insercoes: p.insercoes, rostos: rostosDe(v.slug), marca: { cor: m.cor, fonte: m.fonte }, estilo: "marca", llm }));
    anotar(`lente:r22:onda25b:elementos:${v.slug}`, llm.nome, dolares);
    gravar(path.join(dirDe(v.slug), "elementos.json"), valor);
    const por: Record<string, number> = {};
    for (const x of valor.elementos) por[x.elemento.modelo] = (por[x.elemento.modelo] ?? 0) + 1;
    const mot: Record<string, number> = {};
    for (const d of valor.descartados) mot[d.motivo] = (mot[d.motivo] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${valor.elementos.length} elementos ${JSON.stringify(por)}; descartados ${JSON.stringify(mot)}; US$ ${dolares.toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- fontes (banco, cena sem rosto) + elementos
async function fontes() {
  const { gerarImagemOpenAI } = await import("../src/lib/imagem/openai");
  const { custoDoUso } = await import("../src/lib/rosto/provedor");
  const clipes = new Map(catalogo().map((c) => [`banco:${c.id}`, c]));
  const chave = process.env.OPENAI_API_KEY;
  for (const v of lista()) {
    const p = ler<PlanoDeInsercoes>(path.join(dirDe(v.slug), "plano.json"));
    const m = marcaDe(v.slug);
    const el = ler<{ elementos: ElementoNoVideo[] }>(path.join(dirDe(v.slug), "elementos.json")).elementos;
    const pasta = path.join(dirDe(v.slug), "fontes");
    mkdirSync(pasta, { recursive: true });
    let n = 0;
    const tFontes = Date.now();
    const r = await fontesDoBroll(p.insercoes, {
      lerFoto: async () => null,
      lerMidia: async (id) => {
        if (id.startsWith("pixabay:")) {
          // O clipe sai da CDN da Pixabay (o link vem da própria API); aqui só vai para o disco da banca. No produto, vai para o nosso R2 (guardarClipe), sem hotlink.
          const c = clipesDe(v.slug).find((x) => x.id === id);
          if (!c || !/^https:\/\/cdn\.pixabay\.com\//.test(c.url_arquivo)) return null;
          const r = await fetch(c.url_arquivo, { signal: AbortSignal.timeout(25_000) });
          if (!r.ok) return null;
          return { bytes: Buffer.from(await r.arrayBuffer()), tipo: "video", origem: { fonte: "banco", detalhe: `${ORIGEM_NA_TELA.pixabay}: ${c.pagina} (autor ${c.autor}, ${c.licenca})` } };
        }
        const c = clipes.get(id);
        if (!c) return null;
        return { bytes: readFileSync(path.join(STOCK, c.arquivo)), tipo: "video", origem: { fonte: "banco", detalhe: `${c.pagina} (autor ${c.autor}, ${c.licenca})` } };
      },
      gerarCena: async (pedido) => {
        // Cena já gerada para este mesmo pedido (a banca repete etapas): sai do cache, sem custo.
        const cache = path.join(dirDe(v.slug), "ia-cache", `${createHash("sha256").update(pedido).digest("hex").slice(0, 16)}.jpg`);
        if (existsSync(cache)) return readFileSync(cache);
        if (!chave) throw new Error("Sem OPENAI_API_KEY.");
        if (gastoTotal() + 0.05 > Number(process.env.R22_TETO ?? 0.5)) throw new Error("Teto da rodada.");
        const img = await gerarImagemOpenAI(pedido, { chave, modelo: MODELO_IMAGEM, qualidade: "medium", tamanho: "1024x1536", timeoutMs: 120_000 });
        const d = custoDoUso(MODELO_IMAGEM, { input_tokens_details: { text_tokens: img.uso.entrada }, output_tokens: img.uso.saida });
        anotar(`lente:r22:onda25b:cena:${v.slug}:${++n}`, MODELO_IMAGEM, d);
        mkdirSync(path.dirname(cache), { recursive: true });
        writeFileSync(cache, img.bytes);
        return img.bytes;
      },
      enviar: async (k, bytes) => { mkdirSync(path.dirname(path.join(pasta, k)), { recursive: true }); writeFileSync(path.join(pasta, k), bytes); },
      link: (k) => path.join(pasta, k),
      pasta: "broll",
    }, { maxIA: MAX_IA, marca: { cor: m.cor, fonte: m.fonte } });
    const tFontesMs = Date.now() - tFontes;
    const broll: TarefaBroll = { ...r.broll, ...(el.length ? { elementos: el } : {}), marca: { cor: m.cor, fonte: m.fonte } };
    gravar(path.join(dirDe(v.slug), "broll.json"), broll);
    gravar(path.join(dirDe(v.slug), "origens.json"), { origens: r.origens, descartadas: r.descartadas, ia_geradas: r.ia_geradas, fontes_ms: tFontesMs, estourou: r.stats.estourou });
    // banca 14 (Bruno): crédito NUNCA no quadro; a fonte (autor, licença, URL) de cada imagem de banco fica aqui, para a legenda do post. Só entra o que não exige crédito.
    gravar(path.join(dirDe(v.slug), "creditos.json"), r.origens.filter((o) => o.fonte === "banco").map((o) => { const m = /: (https?:\/\/\S+) \(autor ([^,]*), ([^)]*)\)/.exec(o.detalhe); return { palavra_indice: o.palavra_indice, fonte: o.detalhe.split(":")[0], pagina: m?.[1] ?? "", autor: m?.[2] ?? "", licenca: m?.[3] ?? "", exige_credito: false }; }));
    const por: Record<string, number> = {};
    for (const o of r.origens) por[o.fonte] = (por[o.fonte] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${r.broll.insercoes.length} imagens ${JSON.stringify(por)} + ${el.length} elementos`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- juntar: os elementos novos entram no broll.json sem gerar as imagens de novo
function juntar() {
  for (const v of lista()) {
    const b = ler<TarefaBroll>(path.join(dirDe(v.slug), "broll.json"));
    const el = ler<{ elementos: ElementoNoVideo[] }>(path.join(dirDe(v.slug), "elementos.json")).elementos;
    const { elementos: _antigos, ...resto } = b;
    void _antigos;
    gravar(path.join(dirDe(v.slug), "broll.json"), { ...resto, ...(el.length ? { elementos: el } : {}) });
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${resto.insercoes.length} imagens + ${el.length} elementos`);
  }
}

// ---------------------------------------------------------------- render: F (novo) e Fm (novo + música)
async function render() {
  const manifesto = carregarManifesto();
  const dirMusica = path.join(DADOS, "docs/rodada-22-video/musicas/arquivos");
  const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as unknown as Parameters<typeof tarefaDeRender>[1];
  for (const v of lista()) {
    const t = ler<Transcricao>(path.join(ONDA1, v.slug, "transcricao.json"));
    const e0 = ler<EdicaoVideo>(path.join(dirDe(v.slug), "edicao-C.json"));
    const marcaV = marcaDe(v.slug);
    // A cor da legenda e do gancho também é a da marca (nada de roxo genérico); cor escura demais para ler sobre vídeo ganha um tom mais claro.
    const e: EdicaoVideo = { ...e0, legenda: { ...e0.legenda, cor_destaque: corLegenda(marcaV.cor) } };
    const broll = ler<TarefaBroll>(path.join(dirDe(v.slug), "broll.json"));
    // Banca 3 do Bruno: a legenda abaixo do queixo (ou acima da cabeça), pelo detector de rosto; nunca sobre olhos e boca.
    const escalaLegenda = e.estilo_edicao ? ESCALAS_LEGENDA[e.estilo_edicao.legenda_tamanho] : 1;
    const posLegenda = posicaoDaLegenda(rostosDe(v.slug), { estilo: e.legenda.estilo, escala: escalaLegenda });
    // A legenda segue o rosto bloco a bloco (o punch-in e o movimento mudam onde ele está).
    const blocosLegenda = posicoesDaLegenda(e, t, rostosDe(v.slug));
    // Banca 11: o enquadre aberto (enquadre.json) e os zooms extras dos momentos “nada” e das capas (zooms-extra.json), quando existem
    const arqEnq = path.join(dirDe(v.slug), "enquadre.json");
    const enquadre = existsSync(arqEnq) && readFileSync(arqEnq, "utf8").trim() !== "null" ? ler<{ escala: number; y_pct: number }>(arqEnq) : undefined;
    const arqZ = path.join(dirDe(v.slug), "zooms-extra.json");
    const zoomsExtra = existsSync(arqZ) ? ler<{ ini_ms: number; fim_ms: number; escala: number }[]>(arqZ) : [];
    const r = tarefaDeRender({ id: "local", conta_id: "local", r2_key: "local", edicao: e, transcricao: t }, falso, { mp4: "local", capa: "local" }, { retorno: "https://local/", segredo: "local", broll, legendaMargemV: posLegenda.margemV, legendaRostos: rostosDe(v.slug), ...(existsSync(path.join(dirDe(v.slug), "forcas.json")) ? { legendaForcas: new Map<number, number>(Object.entries(ler<Record<string, number>>(path.join(dirDe(v.slug), "forcas.json"))).map(([k, x]) => [Number(k), x])) } : {}), ...(enquadre ? { enquadre } : {}) }).render!;
    const pasta = path.join(dirDe(v.slug), "trabalho-F");
    mkdirSync(pasta, { recursive: true });
    const t0 = Date.now();
    const preparado = r.broll ? await prepararBroll(r.broll, pasta, { fontes: FONTES, hyperframes: CMD_HF }, { baixar: async (url, destino) => { try { copyFileSync(url, destino); return true; } catch { return false; } } }) : null;
    if (!preparado) throw new Error(`${v.slug}: o HyperFrames não gerou nada.`);
    const tHf = Date.now() - t0;
    const tFf = Date.now();
    // auditoria da 14: legenda/título já queimados no vídeo de origem não recebem a nossa camada por cima
    const emb = existsSync(path.join(dirDe(v.slug), "texto-embutido.json")) ? ler<{ legenda_embutida: boolean; titulo_embutido: boolean; faixa_a_borrar?: { y0: number; y1: number } }>(path.join(dirDe(v.slug), "texto-embutido.json")) : { legenda_embutida: false, titulo_embutido: false };
    // auditoria v3: com legenda queimada na origem a NOSSA legenda grande FICA (a da origem é pequena e ilegível); só o gancho some quando o título queimado está no alto
    r.ass = limparAss(r.ass, { legenda_embutida: false, titulo_embutido: emb.titulo_embutido });
    // v3: a frase de impacto (camada grande) não repete o que um cartão já mostra na mesma janela (img2614: "vende nada" em três lugares)
    const arqEl = path.join(dirDe(v.slug), "elementos.json");
    if (existsSync(arqEl)) { const els = ler<{ elementos: { ini_ms: number; fim_ms: number; fundo_cheio?: boolean; elemento: { modelo: string } }[] }>(arqEl).elementos.filter((x) => !x.fundo_cheio && x.elemento.modelo !== "seta_ligada"); const seg2 = (x: string) => { const [h, m, ss] = x.split(":"); return (+h * 3600 + +m * 60 + +ss) * 1000; }; r.ass = r.ass.split("\n").filter((l) => { if (!l.startsWith("Dialogue:") || l.split(",")[3] !== "Impacto") return true; const f = l.split(","); return !els.some((w) => seg2(f[1]) < w.fim_ms + 200 && seg2(f[2]) > w.ini_ms - 200); }).join("\n"); }
    // v3.1: a legenda sobre imagem em TELA CHEIA ganha contorno e sombra fortes (IMG_2708 aos 6 s: branco sobre carrinhos claros, sem contraste)
    const arqPlano = path.join(dirDe(v.slug), "plano.json");
    if (existsSync(arqPlano)) {
      const cheias = ler<{ insercoes: { ini_ms: number; fim_ms: number; cobertura?: string }[] }>(arqPlano).insercoes.filter((i) => i.cobertura === "tela_cheia" || !i.cobertura);
      const sg = (x: string) => { const [h, m, ss] = x.split(":"); return (+h * 3600 + +m * 60 + +ss) * 1000; };
      const linhasAss = r.ass.split("\n");
      const iEstilo = linhasAss.findIndex((l) => l.startsWith("Style: Legenda,"));
      if (iEstilo >= 0 && cheias.length) {
        const f = linhasAss[iEstilo].split(","); f[0] = "Style: LegendaImg"; f[5] = "&H00101010"; f[16] = "5"; f[17] = "3";
        linhasAss.splice(iEstilo + 1, 0, f.join(","));
        r.ass = linhasAss.map((l) => { if (!l.startsWith("Dialogue:") || l.split(",")[3] !== "Legenda") return l; const q = l.split(","); return cheias.some((w) => sg(q[1]) < w.fim_ms && sg(q[2]) > w.ini_ms) ? (q[3] = "LegendaImg", q.join(",")) : l; }).join("\n");
      }
    }
    const arqSil = path.join(dirDe(v.slug), "legenda-silencio.json");
    if (existsSync(arqSil)) { const sil = ler<{ ini_ms: number; fim_ms: number }[]>(arqSil); const seg = (x: string) => { const [h, m, ss] = x.split(":"); return (+h * 3600 + +m * 60 + +ss) * 1000; }; r.ass = r.ass.split("\n").filter((l) => { if (!l.startsWith("Dialogue:") || !["Legenda", "LegendaImg"].includes(l.split(",")[3])) return true; const f = l.split(","); return !sil.some((w) => seg(f[1]) < w.fim_ms && seg(f[2]) > w.ini_ms); }).join("\n"); }
    // v3.3: a legenda queimada da origem (pequena, cinza) é BORRADA antes de queimarmos a nossa (a das duas juntas era o eco): cópia da origem com a faixa dela em boxblur
    let entradaDoRender = v.arquivo;
    if (emb.legenda_embutida && (emb as { faixa_a_borrar?: { y0: number; y1: number } }).faixa_a_borrar) {
      const { y0, y1 } = (emb as unknown as { faixa_a_borrar: { y0: number; y1: number } }).faixa_a_borrar;
      const borrada = path.join(dirDe(v.slug), "origem-borrada.mp4");
      if (!existsSync(borrada)) execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-i", v.arquivo, "-filter_complex", `[0:v]split[a][b];[b]crop=iw:trunc(ih*${((y1 - y0) / 100).toFixed(4)}/2)*2:0:trunc(ih*${(y0 / 100).toFixed(4)}/2)*2,boxblur=lr=9:lp=3:cr=4:cp=3[bl];[a][bl]overlay=0:trunc(H*${(y0 / 100).toFixed(4)}/2)*2[v]`, "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-c:a", "copy", borrada]);
      entradaDoRender = borrada;
    }
    const sem = await renderizarParaArquivo({ entrada: entradaDoRender, ass: r.ass, trechos: r.trechos, pasta, fontes: FONTES, zooms: [...(r.zooms ?? []), ...zoomsExtra], threads: 2, broll: preparado, ...(enquadre ? { enquadre } : {}) });
    const ffmpegMs = Date.now() - tFf;
    copyFileSync(sem.arquivo, path.join(dirDe(v.slug), "F.mp4"));
    // F com música de fundo: faixa de energia baixa, volume de fundo, ducking com a voz.
    const faixa = escolherFaixa(manifesto, { semente: v.slug });
    const arqMusica = path.join(dirMusica, faixa.arquivo);
    let musicaDe = "";
    if (existsSync(arqMusica) && !process.argv.includes("--sem-musica")) {
      const pastaM = path.join(dirDe(v.slug), "trabalho-Fm");
      mkdirSync(pastaM, { recursive: true });
      try {
        const com = await renderizarParaArquivo({ entrada: v.arquivo, ass: r.ass, trechos: r.trechos, pasta: pastaM, fontes: FONTES, zooms: r.zooms, threads: 2, broll: preparado, musica: { arquivo: arqMusica, volume_db: volumeDaFaixa(faixa) } });
        copyFileSync(com.arquivo, path.join(dirDe(v.slug), "Fm.mp4"));
        musicaDe = `${faixa.titulo} (${faixa.autor}, ${faixa.id})`;
      } catch (err) {
        musicaDe = `FALHOU: ${err instanceof Error ? err.message : err}`;
      }
    }
    const dur = duracaoFinalMs(e);
    const elementos = broll.elementos ?? [];
    const m = medirImagens({ duracao_ms: dur, cortes_ms: cortesNoFinal(e), zooms: r.zooms ?? [], insercoes: broll.insercoes.map((i) => ({ ini_ms: i.ini_ms, fim_ms: i.fim_ms, cobertura: i.cobertura })), elementos });
    const cobertura = medirRostoCoberto({ duracao_ms: dur, rostos: rostosDe(v.slug), insercoes: broll.insercoes.map((i) => ({ ini_ms: i.ini_ms, fim_ms: i.fim_ms, cobertura: i.cobertura })), elementos, legendaBlocos: blocosLegenda.map((b) => ({ ini_ms: b.ini_ms, fim_ms: b.fim_ms, ...bandaDaLegenda(b.pos) })) });
    // O que foi cada apoio (vídeo de banco, IA, foto) e quantos elementos, por momento da narrativa; e o tempo de cada etapa.
    const plano4 = ler<PlanoDeInsercoes>(path.join(dirDe(v.slug), "plano.json"));
    const idsBanco = new Set(clipesDe(v.slug).map((c) => c.id));
    const apoios = tiposDeApoio(plano4.insercoes, { clipes: new Set<string>(), banco: idsBanco, videos: idsBanco }, elementos.length);
    const porMomento: Record<string, { apoios: number; elementos: number }> = {};
    for (const mo of ["gancho", "contexto", "virada", "prova", "fecho"]) porMomento[mo] = { apoios: 0, elementos: 0 };
    for (const i of broll.insercoes) porMomento[momentoDaNarrativa(i.ini_ms, dur, MAX_GANCHO_MS)].apoios++;
    for (const x of elementos) porMomento[momentoDaNarrativa(x.ini_ms, dur, MAX_GANCHO_MS)].elementos++;
    const tp = existsSync(path.join(dirDe(v.slug), "tempos-plano.json")) ? ler<Record<string, unknown>>(path.join(dirDe(v.slug), "tempos-plano.json")) : {};
    const origens4 = existsSync(path.join(dirDe(v.slug), "origens.json")) ? ler<{ fontes_ms?: number }>(path.join(dirDe(v.slug), "origens.json")) : {};
    gravar(path.join(dirDe(v.slug), "tempos.json"), { busca_ms: tp.busca_ms ?? null, plano_ms: tp.plano_ms ?? null, imagens_ia_e_clipes_ms: origens4.fontes_ms ?? null, hyperframes_ms: tHf, ffmpeg_ms: ffmpegMs, render_ms: tHf + ffmpegMs, transcricao_ms: "reaproveitada da banca 1 (~30 s por vídeo no livro de gasto)" });
    gravar(path.join(dirDe(v.slug), "apoios.json"), { ...apoios, legenda: { onde: posLegenda.onde, margemV: posLegenda.margemV, blocos: blocosLegenda.reduce<Record<string, number>>((a, b) => ({ ...a, [b.pos.onde]: (a[b.pos.onde] ?? 0) + 1 }), {}) }, por_momento: porMomento });
    const uniao = tempoComImagemOuElemento(dur, broll.insercoes, elementos);
    const duracao = conferirDuracao({ trechos: e.trechos, aparar: e.aparar, duracao_alvo_s: e.duracao_alvo_s }, {});
    gravar(path.join(dirDe(v.slug), "medidas-F.json"), { ...m, imagens: broll.insercoes.length, elementos: elementos.length, pct_imagem_ou_elemento: uniao.pct, rosto_coberto: cobertura, tela_cheia_maxima_inicio_ms: Math.max(0, ...broll.insercoes.filter((i) => i.cobertura === "tela_cheia" && i.ini_ms < 15_000).map((i) => i.fim_ms - i.ini_ms)), musica: musicaDe, duracao_s: dur / 1000, duracao });
    console.log(`${v.slug.slice(0, 28).padEnd(29)} F ${((Date.now() - t0) / 1000).toFixed(0)} s (HyperFrames ${(tHf / 1000).toFixed(0)} s); ${m.trocas_por_min} trocas/min, parada ${(m.maior_parada_ms / 1000).toFixed(1)} s, imagem ${m.pct_imagem}%, imagem+elemento ${uniao.pct}%, pessoa ${m.pct_pessoa}%, ausência máx ${(m.maior_ausencia_ms / 1000).toFixed(1)} s, rosto coberto ${cobertura.cobertos}/${cobertura.quadros} quadros; música: ${musicaDe || "sem arquivo"}`);
  }
}

// ---------------------------------------------------------------- pares às cegas
/** --bracos F,D (a do Bruno, todos com imagens) ou F,C (a triagem contra a versão de hoje, sem imagens). F vem desta pasta; C e D, da banca anterior. */
function pares() {
  const [b1, b2] = (arg("--bracos") ?? "F,D").split(",");
  const pasta = path.join(SAIDA, "pares");
  const coord = path.join(SAIDA, "coordenacao");
  mkdirSync(coord, { recursive: true });
  const chave: Record<string, { A: "A" | "B"; B: "A" | "B" }> = {};
  const medidas: unknown[] = [];
  const arquivoDe = (braco: string, slug: string) => (braco === "F" ? path.join(dirDe(slug), "F.mp4") : path.join(PREV, slug, `${braco}.mp4`));
  for (const v of lista()) {
    const aleatorio = parseInt(createHash("sha256").update(`r22-imagens-3-${b1}${b2}-${v.slug}`).digest("hex").slice(0, 4), 16) % 2 === 0;
    chave[v.slug] = aleatorio ? { A: "A", B: "B" } : { A: "B", B: "A" };
    const fonte = { A: arquivoDe(b1, v.slug), B: arquivoDe(b2, v.slug) };
    mkdirSync(path.join(pasta, v.slug), { recursive: true });
    copyFileSync(fonte[chave[v.slug].A], path.join(pasta, v.slug, "A.mp4"));
    copyFileSync(fonte[chave[v.slug].B], path.join(pasta, v.slug, "B.mp4"));
    const m = ler<{ trocas_por_min: number; imagens: number; duracao_s: number }>(path.join(dirDe(v.slug), "medidas-F.json"));
    medidas.push({ slug: v.slug, original_s: m.duracao_s, B: { duracao_s: m.duracao_s, cortes_por_min: m.trocas_por_min, zooms: m.imagens } });
  }
  gravar(path.join(coord, "chave.json"), chave);
  gravar(path.join(SAIDA, "medidas.json"), medidas);
  console.log(`${lista().length} pares ${b1} x ${b2} em ${path.relative(process.cwd(), pasta)} (chave em coordenacao/, não abrir antes).`);
}

const cmd = process.argv[2];
const mapa: Record<string, () => unknown> = { gancho, marca, rostos, plano, elementos, fontes, juntar, render, pares };
if (process.argv[1]?.endsWith("r22-banca-imagens.ts")) {
  if (!mapa[cmd]) console.log("Use: gancho | marca | rostos | plano | elementos | fontes | render | pares  [--so slug,slug]");
  else void Promise.resolve(mapa[cmd]()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
void duracaoFinalMs;
void trechosFinais;
