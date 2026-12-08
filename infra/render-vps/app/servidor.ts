// Servidor de render do vozel.ai (VPS próprio, Rodada 7). Recebe tarefas de mídia do site (POST /tarefas, assinadas
// com HMAC), trabalha numa fila de 1 a 2 por vez com o ffmpeg do sistema e avisa o site no retorno (assinado). Sem
// dependências: Node 24 roda este TypeScript direto. A lógica do ffmpeg é a mesma do site (tarefa-midia.ts, por link
// simbólico para src/lib/video). Nada de link assinado, legenda ou segredo vai para o log.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";

import {
  assinar,
  CABECALHO_ASSINATURA,
  conferirAssinatura,
  conferirFfmpeg,
  conferirHyperframes,
  executarTarefa,
  lerTarefa,
  RECURSOS_MIDIA,
  VERSAO_CONTRATO_MIDIA,
  type AmbienteExecucao,
  type RetornoMidia,
  type TarefaMidia,
} from "./tarefa-midia.ts";

export interface Configuracao {
  segredo: string;
  /** Tarefas ao mesmo tempo (1 ou 2). */
  concorrencia: number;
  /** Tarefas esperando além das que rodam; acima disso, 429. */
  filaMax: number;
  /** Origens aceitas para o retorno (https://vozel.ai, https://x.vercel.app...). */
  origensRetorno: string[];
  /** Sufixos de host aceitos para ler e gravar (o R2). */
  hostsArquivos: string[];
  fontes: string;
  ffmpeg?: string;
}

export interface Dependencias {
  executar: (t: TarefaMidia, amb: AmbienteExecucao) => Promise<RetornoMidia>;
  /** Rodada 18: confere se o servidor tem a CLI do HyperFrames e o Chrome dele. Sem isto, o /saude não declara o recurso "hyperframes". */
  hyperframes?: () => Promise<{ ok: boolean; versao: string | null; faltam: string[] }>;
  /** Rodada 22: confere o detector de rosto (ONNX). Sem isto, o /saude não declara o recurso "rosto". */
  rosto?: () => Promise<{ ok: boolean; faltam: string[] }>;
  /** Rodada 22: o detector que a tarefa de áudio usa quando o site pede o rosto. Só é entregue à tarefa se o /saude declara "rosto". */
  medirRostos?: AmbienteExecucao["medirRostos"];
  fetch: typeof fetch;
  agora: () => number;
  esperar: (ms: number) => Promise<void>;
  log: (linha: string) => void;
}

const MAX_CORPO = 2_000_000;

function lerCorpo(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const partes: Buffer[] = [];
    let total = 0;
    req.on("data", (d: Buffer) => {
      total += d.byteLength;
      if (total > MAX_CORPO) { resolve(null); req.destroy(); return; }
      partes.push(d);
    });
    req.on("end", () => resolve(Buffer.concat(partes).toString("utf8")));
    req.on("error", () => resolve(null));
  });
}

function responder(res: ServerResponse, status: number, dados: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(dados));
}

const host = (u: string) => { try { return new URL(u).host.toLowerCase(); } catch { return ""; } };
const origem = (u: string) => { try { return new URL(u).origin.toLowerCase(); } catch { return ""; } };

/** Links da tarefa só para o R2 e retorno só para o site: o VPS não vira ponte para outro endereço. */
export function enderecosPermitidos(t: TarefaMidia, cfg: Pick<Configuracao, "origensRetorno" | "hostsArquivos">): boolean {
  // Rodada 18: as imagens e os vídeos do B-roll também são links do R2.
  const arquivos = [t.entrada, t.render?.saida_mp4, t.render?.capa?.saida, t.render?.musica?.url, t.audio?.saida_mp3, t.audio?.rosto?.saida_json, ...(t.audio?.quadros?.saidas ?? []), ...(t.render?.broll?.insercoes.map((x) => x.fonte.url) ?? [])].filter((x): x is string => !!x);
  const r2 = (u: string) => cfg.hostsArquivos.some((sufixo) => host(u).endsWith(sufixo.toLowerCase()));
  return arquivos.every(r2) && cfg.origensRetorno.map((o) => o.toLowerCase().replace(/\/+$/, "")).includes(origem(t.retorno));
}

export function criarServidor(cfg: Configuracao, deps: Dependencias) {
  const fila: { t: TarefaMidia; chegou: number }[] = [];
  const rodando = new Set<string>();
  let ffmpeg: Awaited<ReturnType<typeof conferirFfmpeg>> | null = null;
  // Rodada 18: a conferência do HyperFrames (CLI, Chrome e um render de teste) começa já na subida do servidor, sem travar o /saude (o site espera 5 s por ele).
  const SEM_HF = { ok: false, versao: null, faltam: ["hyperframes"] };
  let hf: { ok: boolean; versao: string | null; faltam: string[] } | null = deps.hyperframes ? null : SEM_HF;
  let rosto: { ok: boolean; faltam: string[] } | null = deps.rosto ? null : { ok: false, faltam: ["rosto"] };
  const verificacaoRosto = deps.rosto ? deps.rosto().catch(() => ({ ok: false, faltam: ["rosto"] })).then((r) => (rosto = r)) : null;
  const verificacaoHf = deps.hyperframes ? deps.hyperframes().catch(() => SEM_HF).then((r) => (hf = r)) : null;
  let encerrando = false;

  /** Manda o retorno assinado, com até 5 tentativas (2, 4, 8, 16, 32 s) em erro de rede ou 5xx. */
  async function avisar(t: TarefaMidia, r: RetornoMidia) {
    const corpo = JSON.stringify(r);
    for (let i = 0; i < 6; i++) {
      const resp = await deps.fetch(t.retorno, {
        method: "POST",
        headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinar(cfg.segredo, corpo, deps.agora()) },
        body: corpo,
        signal: AbortSignal.timeout(20_000),
      }).catch(() => null);
      if (resp && resp.status < 500) {
        deps.log(`retorno ${t.id} ${resp.status}`);
        return;
      }
      if (i < 5) await deps.esperar(2000 * 2 ** i);
    }
    deps.log(`retorno ${t.id} desistiu`);
  }

  function puxar() {
    while (!encerrando && rodando.size < cfg.concorrencia && fila.length) {
      const { t, chegou } = fila.shift()!;
      rodando.add(t.id);
      const fila_ms = deps.agora() - chegou;
      void (async () => {
        try {
          // Áudio em duas fases: o MP3 volta antes (o site já transcreve) e os quadros da capa, no retorno final.
          const parcial = async (p: RetornoMidia) => {
            deps.log(`tarefa ${t.id} ${t.tipo} parcial ${p.ms}ms fila ${fila_ms}ms`);
            await avisar(t, { ...p, fila_ms });
          };
          const r = await deps.executar(t, { fontes: cfg.fontes, ffmpeg: cfg.ffmpeg, parcial, ...(rosto?.ok && deps.medirRostos ? { medirRostos: deps.medirRostos } : {}) });
          deps.log(`tarefa ${t.id} ${t.tipo} ${r.ok ? "ok" : "erro"} ${r.ms}ms fila ${fila_ms}ms`);
          await avisar(t, { ...r, fila_ms });
        } catch {
          deps.log(`tarefa ${t.id} ${t.tipo} falhou sem retorno`);
          await avisar(t, { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: false, erro: "O servidor de vídeo falhou. Tente de novo.", ms: 0, fila_ms });
        } finally {
          rodando.delete(t.id);
          puxar();
        }
      })();
    }
  }

  async function tratar(req: IncomingMessage, res: ServerResponse) {
    const rota = (req.url ?? "/").split("?")[0];
    if (req.method === "GET" && rota === "/saude") {
      ffmpeg ??= await conferirFfmpeg(cfg.ffmpeg);
      // Rodada 18: "hyperframes" só se a CLI e o Chrome existem (lido uma vez); sem eles o site manda o vídeo de hoje.
      if (!hf && verificacaoHf) await Promise.race([verificacaoHf, deps.esperar(3000)]);
      if (!rosto && verificacaoRosto) await Promise.race([verificacaoRosto, deps.esperar(3000)]);
      const r = rosto ?? { ok: false, faltam: ["verificando"] };
      const h = hf ?? { ok: false, versao: null, faltam: ["verificando"] };
      // contrato e recursos (Rodada 14B): o site só manda zoom e amostra a quem declara aqui que sabe fazer.
      return responder(res, ffmpeg.ok ? 200 : 503, {
        ok: ffmpeg.ok, ffmpeg: ffmpeg.versao, faltam: ffmpeg.faltam, fila: fila.length, rodando: rodando.size, concorrencia: cfg.concorrencia,
        contrato: VERSAO_CONTRATO_MIDIA, recursos: RECURSOS_MIDIA.filter((x) => (x !== "hyperframes" || h.ok) && (x !== "rosto" || r.ok)),
        ...(h.ok ? { hyperframes: h.versao } : { hyperframes_faltam: h.faltam }),
        ...(r.ok ? {} : { rosto_faltam: r.faltam }),
      });
    }
    if (req.method !== "POST" || rota !== "/tarefas") return responder(res, 404, { erro: "Não encontrado." });
    if (encerrando) return responder(res, 503, { erro: "Reiniciando." });
    const corpo = await lerCorpo(req);
    if (corpo === null) return responder(res, 413, { erro: "Corpo grande demais." });
    if (!conferirAssinatura(cfg.segredo, corpo, (req.headers[CABECALHO_ASSINATURA] as string | undefined) ?? null, deps.agora())) {
      return responder(res, 401, { erro: "Assinatura inválida." });
    }
    let bruto: unknown;
    try { bruto = JSON.parse(corpo); } catch { return responder(res, 400, { erro: "JSON inválido." }); }
    const t = lerTarefa(bruto);
    if (!t) return responder(res, 400, { erro: "Tarefa inválida." });
    if (!enderecosPermitidos(t, cfg)) return responder(res, 400, { erro: "Endereço não permitido." });
    // Mesmo id de novo (o site tentou de novo): já está aqui.
    if (rodando.has(t.id) || fila.some((x) => x.t.id === t.id)) return responder(res, 202, { ok: true, repetida: true });
    if (fila.length >= cfg.filaMax) return responder(res, 429, { erro: "Fila cheia." });
    // Áudio fura a fila dos renders: é ele que destrava a legenda do founder (o render já vem em segundo plano).
    const antesDoRender = t.tipo === "audio" ? fila.findIndex((x) => x.t.tipo !== "audio") : -1;
    if (antesDoRender >= 0) fila.splice(antesDoRender, 0, { t, chegou: deps.agora() });
    else fila.push({ t, chegou: deps.agora() });
    deps.log(`chegou ${t.id} ${t.tipo} fila ${fila.length} rodando ${rodando.size}`);
    responder(res, 202, { ok: true, posicao: fila.length });
    puxar();
  }

  const servidor: Server = createServer((req, res) => {
    tratar(req, res).catch(() => { if (!res.headersSent) responder(res, 500, { erro: "Erro interno." }); });
  });

  return {
    servidor,
    estado: () => ({ fila: fila.length, rodando: rodando.size }),
    /** Para de aceitar e espera as que rodam (até `prazoMs`). As da fila se perdem: o site as vê como presas. */
    async encerrar(prazoMs = 60_000) {
      encerrando = true;
      servidor.close();
      const fim = deps.agora() + prazoMs;
      while (rodando.size && deps.agora() < fim) await deps.esperar(500);
    },
  };
}

function configuracaoDoAmbiente(env: NodeJS.ProcessEnv): Configuracao {
  const segredo = env.RENDER_VPS_SECRET?.trim() ?? "";
  if (segredo.length < 32) throw new Error("RENDER_VPS_SECRET precisa ter pelo menos 32 caracteres.");
  const origensRetorno = (env.RETORNO_ORIGENS ?? "").split(",").map((o) => o.trim()).filter((o) => /^https:\/\//.test(o));
  if (!origensRetorno.length) throw new Error("RETORNO_ORIGENS precisa ter pelo menos uma origem https do site.");
  return {
    segredo,
    concorrencia: Math.max(1, Math.min(2, Number(env.CONCORRENCIA ?? 1) || 1)),
    filaMax: Math.max(1, Math.min(100, Number(env.FILA_MAX ?? 30) || 30)),
    origensRetorno,
    hostsArquivos: (env.HOSTS_ARQUIVOS ?? ".r2.cloudflarestorage.com").split(",").map((h) => h.trim()).filter(Boolean),
    fontes: env.FONTES_DIR ?? path.join(path.dirname(new URL(import.meta.url).pathname), "fontes"),
    ffmpeg: env.FFMPEG_PATH?.trim() || undefined,
  };
}

// Rodando direto (node servidor.ts): sobe na PORTA (padrão 8080).
if (process.argv[1] && new URL(import.meta.url).pathname === path.resolve(process.argv[1])) {
  const cfg = configuracaoDoAmbiente(process.env);
  const app = criarServidor(cfg, {
    executar: executarTarefa,
    hyperframes: () => conferirHyperframes(undefined, { fontes: cfg.fontes }),
    rosto: async () => (await import("./rosto-onnx.ts")).rostoOnnxPronto(),
    medirRostos: async (arquivo, fps, sinal) => (await import("./rosto-onnx.ts")).medirRostosParaTarefa(arquivo, fps, sinal),
    fetch: (...a) => fetch(...a),
    agora: () => Date.now(),
    esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    log: (linha) => console.log(`[render] ${new Date().toISOString()} ${linha}`),
  });
  const porta = Number(process.env.PORTA ?? 8080);
  app.servidor.listen(porta, () => console.log(`[render] ouvindo na porta ${porta}, ${cfg.concorrencia} por vez`));
  conferirFfmpeg(cfg.ffmpeg).then((f) => {
    console.log(`[render] ${f.versao ?? "ffmpeg ausente"}${f.faltam.length ? `; FALTAM: ${f.faltam.join(", ")}` : ""}`);
  });
  for (const sinal of ["SIGTERM", "SIGINT"] as const) {
    process.on(sinal, () => { void app.encerrar().then(() => process.exit(0)); });
  }
}
