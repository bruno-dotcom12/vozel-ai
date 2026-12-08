// Lado do site das tarefas de mídia (Rodada 7): monta a tarefa (links assinados do R2, trechos, legenda .ass), assina o
// ticket que identifica o vídeo e escolhe quem executa. Com RENDER_VPS_URL, o VPS de render (infra/render-vps) recebe a
// tarefa, trabalha na fila dele e avisa em /api/render/pronto; sem ela, o próprio servidor executa em segundo plano
// (desenvolvimento, com o ffmpeg da máquina). Nos dois casos o resultado passa pelo mesmo concluir do serviço.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";

import { trechosFinais, type EdicaoVideo, type Transcricao } from "./contrato";
import { filtroDaCapa } from "./estilos-legenda";
import { capaAss, legendaAss, palavrasDoGancho } from "./legenda";
import { cortesNoFinal, planoDeMovimento } from "./movimento";
import { semCortesDeEnquadre } from "./ritmo";
import { PARES_DE_FONTE, parDaFamilia } from "@/lib/render/planta";
import { visualDoGancho } from "./estilos-legenda";
import type { ClienteR2 } from "./r2";
import { chaveRostos, QUADROS_POR_SEGUNDO_ROSTO } from "./rosto-guardado";
import { assinar, CABECALHO_ASSINATURA, cortesEmQuadros, executarTarefa, FPS, RECURSOS_MIDIA, type RecursoMidia, type RetornoMidia, type TarefaBroll, type TarefaMidia, type TarefaRender } from "./tarefa-midia";

/** Links que a tarefa leva: ler o original e gravar o resultado. Cobrem a espera na fila do VPS. */
export const SEGUNDOS_LINK_TAREFA = 3 * 3600;
/** Ticket vale até isto (a tarefa mais longa com fila cheia cabe com folga). */
export const SEGUNDOS_TICKET = 6 * 3600;

/** Famílias com arquivo em assets/fonts (o libass acha pelo nome da família dentro do .ttf). */
export const FAMILIAS_VIDEO = [
  "Inter", "Montserrat", "Poppins", "Manrope", "Sora", "Barlow", "Plus Jakarta Sans", "Space Grotesk", "Raleway",
  "DM Sans", "Syne", "Unbounded", "Bricolage Grotesque", "Fraunces", "DM Serif Display", "Source Serif 4", "Space Mono",
  // Rodada 14B: a letra do gancho no estilo do viral (antes dos pares; edições daquela rodada ainda pedem).
  "Oswald", "Anton", "Playfair Display", "Caveat", "Caveat Brush", "Courier Prime",
  // Rodada 15: os pares de fonte da arte (estilos-edicao.ts TITULO_DO_PAR; render/planta.ts PARES_DE_FONTE).
  "Barlow Condensed", "Schibsted Grotesk", "Newsreader", "Instrument Serif", "Instrument Sans",
] as const;
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** A fonte da marca quando ela existe no servidor de vídeo; senão Inter (legível e com peso forte). */
export function fonteDoVideo(fonte: string | null | undefined): string {
  const n = normal(fonte ?? "");
  return FAMILIAS_VIDEO.find((f) => normal(f) === n) ?? "Inter";
}

/**
 * O nome que o libass acha (medido em 03/10 com o ffmpeg-static e assets/fonts): arquivos de um peso só cujo nome de
 * família (ID 1 da tabela name) traz o peso. Sem isto, "Fraunces" caía numa sans qualquer.
 */
// Rodada 15 (render local de 04/10, log fontselect do libass): "Newsreader" caía em Helvetica; o arquivo de 500 se chama
// "Newsreader 72pt Medium". Barlow Condensed, Schibsted Grotesk, Instrument Serif e DM Serif Display acham pelo nome.
const NOME_NO_LIBASS: Record<string, string> = {
  Fraunces: "Fraunces ExtraBold", "Bricolage Grotesque": "Bricolage Grotesque ExtraBold", Unbounded: "Unbounded SemiBold", Newsreader: "Newsreader 72pt Medium",
};
export const nomeNoLibass = (familia: string) => NOME_NO_LIBASS[familia] ?? familia;

/**
 * O que quem executa sabe fazer (Rodada 14B): o VPS declara no /saude (RECURSOS_MIDIA); o modo local sabe tudo. VPS de
 * antes da 14B não declara nada: sai sem zoom, o gancho com uma letra parecida que ele tem e sem amostra.
 */
export type RecursosMidia = ReadonlySet<RecursoMidia>;
export const TODOS_OS_RECURSOS: RecursosMidia = new Set(RECURSOS_MIDIA);
/** As letras da 14B no VPS que ainda não tem os arquivos: a parecida que ele tem (antes caía numa sans qualquer). */
const FONTE_NO_VPS_ANTIGO: Record<string, string> = {
  Anton: "Montserrat", Oswald: "Montserrat", Caveat: "Inter", "Caveat Brush": "Inter", "Courier Prime": "Space Mono", "Playfair Display": "DM Serif Display",
};
/** As letras dos pares (Rodada 15) no VPS que ainda não tem os arquivos ("fontes-r15"): a parecida da 14B. */
const FONTE_SEM_R15: Record<string, string> = {
  "Barlow Condensed": "Oswald", "Schibsted Grotesk": "Inter", Newsreader: "Source Serif 4", "Instrument Serif": "DM Serif Display", "Instrument Sans": "Inter",
};
/** A família que o servidor tem, traduzida para o VPS que ainda não tem os arquivos novos e para o nome do libass. */
const noServidor = (familia: string, recursos: RecursosMidia) => {
  let f = familia;
  if (!recursos.has("fontes-r15")) f = FONTE_SEM_R15[f] ?? f;
  return nomeNoLibass(recursos.has("fontes-r14b") ? f : FONTE_NO_VPS_ANTIGO[f] ?? f);
};
const fonteNoServidor = (fonte: string | null | undefined, recursos: RecursosMidia) => noServidor(fonteDoVideo(fonte), recursos);

/**
 * A letra do título (o gancho) no vídeo (decisão do Bruno, R15): a fonte da marca quando o servidor tem o arquivo; senão
 * o título do par do mesmo tipo de letra (a mesma regra da arte, editor/desenhar.tsx reservaDoTitulo e
 * render/planta.ts parDaFamilia), nunca a Inter. Sem fonte ou genérica: DM Serif Display (par 4, o preferido).
 */
export function fonteDoTitulo(fonte: string | null | undefined): string {
  const n = normal(fonte ?? "");
  const tem = FAMILIAS_VIDEO.find((f) => normal(f) === n);
  if (tem) return tem;
  const par = fonte?.trim() ? parDaFamilia(fonte) : null;
  return PARES_DE_FONTE[par ?? "editorial-pesado"].titulo.familia;
}

export const chaveAudio = (workspaceId: string, id: string) => `videos/${workspaceId}/${id}/audio.mp3`;
/** Quadros candidatos à capa (JPEG de 360 px), um por posição. */
export const chaveQuadro = (workspaceId: string, id: string, i: number) => `videos/${workspaceId}/${id}/quadros/q${String(i).padStart(2, "0")}.jpg`;
/** Quantos quadros o VPS grava (quadros-chave espalhados; a edição corta alguns e a IA vê até 12 dos que sobram). */
export const QUADROS_POR_VIDEO = 16;
export const LARGURA_QUADRO = 360;

// ---------- Ticket ----------

export interface Ticket {
  /** vídeo */
  v: string;
  /** workspace */
  w: string;
  /** tarefa */
  j: string;
  t: "render" | "audio";
  /** expira (segundos unix) */
  x: number;
}

// Sem RENDER_VPS_SECRET (modo local), o ticket só vive neste processo.
const SEGREDO_LOCAL = randomBytes(32).toString("hex");
const chaveDoTicket = (segredo: string) => createHmac("sha256", segredo).update("vozel-ticket-v1").digest();

export function criarTicket(dados: Omit<Ticket, "x">, segredo: string, agora = Date.now()): string {
  const corpo = Buffer.from(JSON.stringify({ ...dados, x: Math.floor(agora / 1000) + SEGUNDOS_TICKET })).toString("base64url");
  return `${corpo}.${createHmac("sha256", chaveDoTicket(segredo)).update(corpo).digest("base64url")}`;
}

/** Ticket assinado por este site e dentro do prazo; senão null. */
export function lerTicket(ticket: string, segredo: string, agora = Date.now()): Ticket | null {
  const [corpo, sig] = ticket.split(".");
  if (!corpo || !sig) return null;
  // Compara o texto exato: em base64url o último caractere tem bits de sobra, e decodificar aceitaria uma variante.
  const esperado = Buffer.from(createHmac("sha256", chaveDoTicket(segredo)).update(corpo).digest("base64url"));
  const recebido = Buffer.from(sig);
  if (recebido.length !== esperado.length || !timingSafeEqual(esperado, recebido)) return null;
  try {
    const t = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")) as Ticket;
    if (typeof t.v !== "string" || typeof t.w !== "string" || typeof t.j !== "string" || (t.t !== "render" && t.t !== "audio")) return null;
    return t.x * 1000 >= agora ? t : null;
  } catch {
    return null;
  }
}

// ---------- Tarefas ----------

export interface VideoDaTarefa {
  id: string;
  conta_id: string;
  r2_key: string;
  edicao: EdicaoVideo | null;
  transcricao: Transcricao | null;
}

const base = (v: VideoDaTarefa, tipo: "render" | "audio", cliente: ClienteR2, retorno: string, segredo: string): TarefaMidia => {
  const id = randomUUID();
  return {
    id, tipo, video_id: v.id,
    ticket: criarTicket({ v: v.id, w: v.conta_id, j: id, t: tipo }, segredo),
    entrada: cliente.linkLeitura(v.r2_key, SEGUNDOS_LINK_TAREFA),
    retorno,
  };
};

export function tarefaDeAudio(v: VideoDaTarefa, cliente: ClienteR2, op: { retorno: string; segredo: string; /** Rodada 22: pedir o rosto por quadro. Só com o VPS declarando "rosto" no /saude. */ rosto?: boolean }): TarefaMidia {
  return {
    ...base(v, "audio", cliente, op.retorno, op.segredo),
    audio: {
      saida_mp3: cliente.linkEnvio(chaveAudio(v.conta_id, v.id), SEGUNDOS_LINK_TAREFA),
      quadros: {
        saidas: Array.from({ length: QUADROS_POR_VIDEO }, (_, i) => cliente.linkEnvio(chaveQuadro(v.conta_id, v.id, i), SEGUNDOS_LINK_TAREFA)),
        largura: LARGURA_QUADRO,
      },
      ...(op.rosto ? { rosto: { quadros_por_segundo: QUADROS_POR_SEGUNDO_ROSTO, saida_json: cliente.linkEnvio(chaveRostos(v.conta_id, v.id), SEGUNDOS_LINK_TAREFA) } } : {}),
    },
  };
}

/** A edição com as fontes que existem no servidor de vídeo (legenda e letra do gancho). */
function comFontesDoServidor(edicao: EdicaoVideo, recursos: RecursosMidia): EdicaoVideo {
  const ee = edicao.estilo_edicao;
  return {
    ...edicao,
    legenda: { ...edicao.legenda, fonte: fonteNoServidor(edicao.legenda.fonte, recursos) },
    ...(ee ? { estilo_edicao: { ...ee, gancho: { ...ee.gancho, fonte: noServidor(fonteDoTitulo(ee.gancho.fonte), recursos) } } } : {}),
  };
}

/**
 * A edição como o render vai sair (auditoria R15, item 11): sem a troca de enquadre no corte (o servidor não declara
 * "zooms", ou o founder tirou o movimento), o ritmo vale como se tivesse sido feito com enquadreNoCorte false: os cortes
 * de pausa curtos demais para um pulo sem troca de plano voltam a ser um trecho só.
 */
export function edicaoParaRender(edicao: EdicaoVideo, t: Transcricao, recursos: RecursosMidia): EdicaoVideo {
  const ee = edicao.estilo_edicao;
  if (!ee || (recursos.has("zooms") && ee.movimento !== "nenhum")) return edicao;
  return { ...edicao, trechos: semCortesDeEnquadre(edicao.trechos, t.palavras) };
}

/** Os zooms do plano de movimento (com a palavra grifada do gancho como palavra forte). */
export function zoomsDaEdicao(edicao: EdicaoVideo, t: Transcricao, recursos: RecursosMidia = TODOS_OS_RECURSOS): { ini_ms: number; fim_ms: number; escala: number; seco?: boolean }[] {
  if (!edicao.estilo_edicao || edicao.estilo_edicao.movimento === "nenhum") return [];
  const visual = visualDoGancho(edicao.estilo_edicao, edicao.legenda.cor_destaque);
  const g = palavrasDoGancho(edicao.gancho_tela.texto, visual);
  const grifadas = g.grifo >= 0 ? [g.palavras[g.grifo]] : [];
  // O enquadre do jump cut (seco) só vai a quem sabe desenhar o degrau; o outro faz a rampa curta no mesmo intervalo.
  const seco = recursos.has("zoom-seco");
  // O degrau cai meio quadro antes do 1º quadro do trecho novo, contado como o render conta (cortesEmQuadros); a troca
  // que não é corte (abertura, vão longo) cai meio quadro antes do quadro mais perto.
  const emMs = cortesNoFinal(edicao);
  const emQuadros = cortesEmQuadros(trechosFinais(edicao));
  const quadro = 1000 / FPS;
  const noQuadro = (x: number) => {
    const k = emMs.findIndex((c) => Math.abs(c - x) < 1);
    const alvo = k >= 0 ? emQuadros[k] : Math.round(x / quadro) * quadro;
    return Math.max(0, Math.round(alvo - quadro / 2));
  };
  return planoDeMovimento(edicao, t, { grifadas }).zooms.map((z) => {
    if (!z.seco || !seco) return { ini_ms: Math.round(z.ini_ms), fim_ms: Math.round(z.fim_ms), escala: z.escala };
    const ini = noQuadro(z.ini_ms);
    return { ini_ms: ini, fim_ms: Math.max(ini + 1, noQuadro(z.fim_ms)), escala: z.escala, seco: true };
  });
}

/**
 * Render: trechos com o aparar, legenda .ass na fonte que existe no servidor, o punch-in e a capa com o texto dela.
 * `recursos`: o que quem executa declarou (sem "zooms", sai sem punch-in; padrão: tudo, como o modo local).
 */
export function tarefaDeRender(v: VideoDaTarefa, cliente: ClienteR2, chaves: { mp4: string; capa: string }, op: { retorno: string; segredo: string; /** Banca 14: fator de escala da legenda por força da palavra (índice → fator). */ legendaForcas?: ReadonlyMap<number, number>; recursos?: RecursosMidia; /** Banca 11: o enquadre aberto (vídeo da pessoa menor sobre o fundo desfocado). */ enquadre?: { escala: number; y_pct: number }; broll?: TarefaBroll; musica?: TarefaRender["musica"]; /** Rodada 22: margem vertical da legenda pela posição do rosto (legenda-posicao.ts). */ legendaMargemV?: number; /** Rodada 22: o rosto por quadro, para a legenda seguir o queixo bloco a bloco. */ legendaRostos?: readonly import("./rosto-quadros").RostosNoFinal[] }): TarefaMidia {
  const t = v.transcricao!;
  const recursos = op.recursos ?? TODOS_OS_RECURSOS;
  const edicao = edicaoParaRender(v.edicao!, t, recursos);
  const comFonte = comFontesDoServidor(edicao, recursos);
  const zooms = recursos.has("zooms") ? zoomsDaEdicao(edicao, t, recursos) : [];
  return {
    ...base(v, "render", cliente, op.retorno, op.segredo),
    render: {
      trechos: trechosFinais(edicao),
      ass: legendaAss(comFonte, t, { ...(op.legendaMargemV !== undefined ? { margemV: op.legendaMargemV } : {}), ...(op.legendaRostos ? { rostos: op.legendaRostos } : {}), ...(op.legendaForcas ? { forcas: op.legendaForcas } : {}), ...(op.broll?.elementos?.length ? { elementos: op.broll.elementos } : {}) }),
      saida_mp4: cliente.linkEnvio(chaves.mp4, SEGUNDOS_LINK_TAREFA),
      // Capa P2 (Lente): título em faixa na cor da marca acima da cabeça, com o visual do quadro (filtroDaCapa).
      capa: { quadro_ms: edicao.capa.quadro_ms, ass: capaAss(comFonte), filtro: filtroDaCapa(), saida: cliente.linkEnvio(chaves.capa, SEGUNDOS_LINK_TAREFA) },
      ...(zooms.length ? { zooms } : {}),
      ...(op.enquadre ? { enquadre: op.enquadre } : {}),
      // Rodada 18: o B-roll só vai a quem declara "hyperframes" no /saude (o plano já traz os links do R2 das imagens).
      ...((op.broll?.insercoes.length || op.broll?.elementos?.length) && recursos.has("hyperframes") ? { broll: op.broll } : {}),
      // Rodada 22: a trilha só vai a quem declara "musica"; sem o campo o MP4 sai sem trilha.
      ...(op.musica && recursos.has("musica") ? { musica: op.musica } : {}),
    },
  };
}

/** Amostra de 10 s (Rodada 14B): os primeiros segundos editados, em 720x1280, sem capa, para o founder aprovar o estilo. */
export const AMOSTRA_MS = 10_000;

/** Quem executa não declarou a amostra (VPS de antes da 14B): ele renderizaria o vídeo inteiro. */
export const AMOSTRA_INDISPONIVEL = "A amostra de 10 s ainda não está disponível no servidor de vídeo.";

export function tarefaDeAmostra(v: VideoDaTarefa, cliente: ClienteR2, chave: string, op: { retorno: string; segredo: string; recursos?: RecursosMidia; musica?: TarefaRender["musica"] }): TarefaMidia {
  const recursos = op.recursos ?? TODOS_OS_RECURSOS;
  if (!recursos.has("amostra")) throw new ErroProvedorMidia(AMOSTRA_INDISPONIVEL);
  const t = v.transcricao!;
  const edicao = edicaoParaRender(v.edicao!, t, recursos);
  const zooms = recursos.has("zooms") ? zoomsDaEdicao(edicao, t, recursos).filter((z) => z.ini_ms < AMOSTRA_MS) : [];
  return {
    ...base(v, "render", cliente, op.retorno, op.segredo),
    render: {
      trechos: trechosFinais(edicao),
      ass: legendaAss(comFontesDoServidor(edicao, recursos), t),
      saida_mp4: cliente.linkEnvio(chave, SEGUNDOS_LINK_TAREFA),
      capa: null,
      amostra_ms: AMOSTRA_MS,
      ...(zooms.length ? { zooms } : {}),
      ...(op.musica && recursos.has("musica") ? { musica: op.musica } : {}),
    },
  };
}

// ---------- Quem executa ----------

export interface ProvedorMidia {
  nome: "local" | "vps";
  /** Entrega a tarefa. O resultado chega depois pelo concluir (local: no mesmo processo; vps: em /api/render/pronto). */
  enviar(t: TarefaMidia): Promise<void>;
  /** O que ele sabe fazer além do contrato da Rodada 7 (sem a função: tudo). */
  recursos?(): Promise<RecursosMidia>;
}

export class ErroProvedorMidia extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErroProvedorMidia";
  }
}

/** Executa aqui, em segundo plano, com o ffmpeg da máquina e as fontes de assets/fonts. */
export function provedorLocal(deps: { segundoPlano: (nome: string, tarefa: () => Promise<unknown>) => void; concluir: (r: RetornoMidia) => Promise<void> }): ProvedorMidia {
  return {
    nome: "local",
    recursos: async () => TODOS_OS_RECURSOS,
    async enviar(t) {
      deps.segundoPlano(`video-${t.tipo}`, async () => deps.concluir(await executarTarefa(t, { fontes: path.join(process.cwd(), "assets", "fonts"), parcial: deps.concluir })));
    },
  };
}

/** O /saude de cada VPS lido há pouco (5 min; 30 s quando não respondeu). */
const RECURSOS_LIDOS = new Map<string, { ate: number; recursos: RecursosMidia }>();
export const SEGUNDOS_CACHE_RECURSOS = 300;

/**
 * Os recursos que o VPS declara no /saude (`recursos`, Rodada 14B). VPS antigo (sem o campo) ou fora do ar: nenhum,
 * e o site degrada (sem zoom, letra parecida, sem amostra) em vez de mandar o que ele não sabe fazer.
 */
export async function recursosDoVps(url: string, f: typeof fetch = (...a) => fetch(...a), agora = Date.now()): Promise<RecursosMidia> {
  const raiz = url.replace(/\/+$/, "");
  const lido = RECURSOS_LIDOS.get(raiz);
  if (lido && lido.ate > agora) return lido.recursos;
  const r = await f(`${raiz}/saude`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  const d = r ? ((await r.json().catch(() => null)) as { recursos?: unknown } | null) : null;
  const lista = Array.isArray(d?.recursos) ? d.recursos : [];
  const recursos: RecursosMidia = new Set(RECURSOS_MIDIA.filter((x) => lista.includes(x)));
  RECURSOS_LIDOS.set(raiz, { ate: agora + (r ? SEGUNDOS_CACHE_RECURSOS * 1000 : 30_000), recursos });
  return recursos;
}

/** Esquece o /saude lido (testes, ou depois de reinstalar o VPS). */
export const esquecerRecursos = () => RECURSOS_LIDOS.clear();

/**
 * Manda a tarefa ao VPS (POST /tarefas assinado). Fila cheia ou VPS fora: erro com mensagem para a tela. Segunda trava
 * da compatibilidade: amostra para quem não a declarou não sai daqui, e os zooms saem da tarefa.
 */
export function provedorVps(cfg: { url: string; segredo: string; fetch?: typeof fetch }): ProvedorMidia {
  const f = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const recursos = () => recursosDoVps(cfg.url, f);
  return {
    nome: "vps",
    recursos,
    async enviar(tarefa) {
      let t = tarefa;
      // Rodada 22: VPS que não declara "rosto" recebe a tarefa de áudio de sempre (o site já não pede; esta é a segunda trava).
      if (t.audio?.rosto && !(await recursos()).has("rosto")) {
        const { rosto: _r, ...resto } = t.audio;
        void _r;
        t = { ...t, audio: resto };
      }
      if (t.render && (t.render.amostra_ms || t.render.zooms?.length || t.render.broll)) {
        const r = await recursos();
        if (t.render.amostra_ms && !r.has("amostra")) throw new ErroProvedorMidia(AMOSTRA_INDISPONIVEL);
        if (t.render.zooms?.length && !r.has("zooms")) {
          const { zooms: _z, ...resto } = t.render;
          void _z;
          t = { ...t, render: resto };
        }
        // Rodada 18: VPS sem o HyperFrames recebe o render de hoje.
        if (t.render?.broll && !r.has("hyperframes")) {
          const { broll: _b, ...resto } = t.render;
          void _b;
          t = { ...t, render: resto };
        }
      }
      const corpo = JSON.stringify(t);
      const r = await f(`${cfg.url.replace(/\/+$/, "")}/tarefas`, {
        method: "POST",
        headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinar(cfg.segredo, corpo) },
        body: corpo,
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null);
      if (r?.status === 429) throw new ErroProvedorMidia("Muitos vídeos na fila agora. Tente de novo em alguns minutos.");
      if (!r || r.status !== 202) {
        console.error(`[video] vps recusou a tarefa ${r ? r.status : "sem resposta"}`);
        throw new ErroProvedorMidia("O servidor de vídeo não respondeu. Tente de novo.");
      }
    },
  };
}

/** Configuração do VPS pelas envs, ou null (modo local). */
export function configuracaoVps(env: Record<string, string | undefined> = process.env): { url: string; segredo: string } | null {
  const url = env.RENDER_VPS_URL?.trim();
  const segredo = env.RENDER_VPS_SECRET?.trim();
  if (!url || !segredo || !/^https:\/\//.test(url) || segredo.length < 32) return null;
  return { url, segredo };
}

/** Segredo do ticket: o do VPS, ou o deste processo no modo local. */
export const segredoDoTicket = (env: Record<string, string | undefined> = process.env) => configuracaoVps(env)?.segredo ?? SEGREDO_LOCAL;
