// Tarefas de mídia com ffmpeg (Rodada 7): tirar o áudio de um vídeo e gerar o vídeo final com a capa. O mesmo arquivo
// roda no site (modo local, em desenvolvimento) e no VPS de render (infra/render-vps, por link simbólico), por isso só
// importa módulos do Node, sem alias nem pacote, e só usa TypeScript que o Node 24 roda sem compilar (sem enum nem
// propriedade no construtor). O site manda a tarefa com links assinados do R2 (ler o original, gravar o resultado),
// a edição já resolvida em trechos e a legenda .ass pronta; quem executa grava no R2 e devolve o retorno.
// Protocolo site <-> VPS: POST /tarefas e POST <retorno>, os dois com o cabeçalho de assinatura HMAC abaixo.
import { JANELA_BROLL } from "./janela";
import { spawn } from "node:child_process";
import type { RostoAmostra } from "./rosto-onnx";
import { cssDosElementos, elementoDeTela, facesDosCartoes, FONTES_DOS_CARTOES, cabeNoQuadro, ESTILOS_ELEMENTO, validarElemento, type ElementoDeTela, type EstiloDeElemento, type Retangulo } from "./broll/elementos";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// ---------------------------------------------------------------------------------------------------------------
// Protocolo

export const LARGURA = 1080;
export const ALTURA = 1920;
export const FPS = 30;
export const LUFS_ALVO = -14;
/** O loudnorm de uma passada erra por até ~1,5 LU em vídeo curto: acima disso, a segunda passada acerta o ganho. */
export const TOLERANCIA_LUFS = 0.5;
export const MAX_DURACAO_FINAL_MS = 90_000;
/** Até 16 quadros candidatos à capa por vídeo. */
export const MAX_QUADROS = 16;
/** Os quadros da capa pulam o começo (o founder ainda se ajeitando) e a folga do fim. */
export const QUADROS_PULAR_INICIO_MS = 1500;
/** Cabeçalho da assinatura: "t=<segundos unix>,v1=<hex do HMAC-SHA256 de `${t}.${corpo}`>". */
export const CABECALHO_ASSINATURA = "x-vozel-assinatura";
/** Assinatura mais velha (ou mais adiantada) que isto é recusada. */
export const TOLERANCIA_ASSINATURA_S = 300;

export interface Trecho {
  ini_ms: number;
  fim_ms: number;
}

export interface TarefaRender {
  /** Trechos que ficam, em ordem, no tempo do original, já com o aparar aplicado. */
  trechos: Trecho[];
  /** Legenda e gancho (.ass) com os tempos do vídeo final. */
  ass: string;
  /** PUT assinado do MP4 final. */
  saida_mp4: string;
  /** Capa: quadro do original e o .ass só com o texto dela; PUT assinado do JPEG. */
  /**
   * `filtro`: o visual da capa (recorte mais fechado, contraste, cor, vinheta), vindo do site (filtroDaCapa da Lente),
   * entre o 1080x1920 e o texto. Só scale, crop, eq e vignette: o VPS recusa outro filtro.
   */
  capa: { quadro_ms: number; ass: string; saida: string; filtro?: string } | null;
  /**
   * Rodada 14B: punch-in (zoom de ênfase) no relógio do vídeo FINAL, do plano de movimento do site (movimento.ts).
   * Cada zoom com a escala dele (1,02 a 1,2), entrando e saindo numa rampa curta (RAMPA_ZOOM_MS). O site só manda a
   * quem declara o recurso "zooms" no /saude (RECURSOS_MIDIA); VPS antigo ignoraria o campo e sairia sem zoom.
   * Rodada 15: `seco` = troca de enquadre colada num corte de fala (o plano fechado do jump cut), sem rampa: entra e sai
   * no quadro do corte. Só vai a quem declara "zoom-seco"; o servidor que não conhece o campo faz a rampa (nada quebra).
   */
  zooms?: { ini_ms: number; fim_ms: number; escala: number; seco?: boolean }[];
  /**
   * Rodada 22, banca 11 (Bruno: "enquadramento mais aberto" quando o rosto ocupa o quadro e não sobra lugar para elementos): o vídeo da pessoa encolhe para `escala` (0,6 a 1) dentro do quadro 1080x1920, centrado na
   * largura e na altura `y_pct` (0 = colado no topo, 1 = no fim) da sobra; o resto é o próprio vídeo desfocado e escurecido. Não corta nem muda o conteúdo; o rosto fica menor e sobra lugar para elementos.
   */
  enquadre?: { escala: number; y_pct: number };
  /**
   * Rodada 14B: amostra para aprovar antes do render completo: só os primeiros `amostra_ms` do vídeo final, menor e sem
   * capa. O site só manda a quem declara o recurso "amostra" (o VPS antigo renderizaria o vídeo inteiro).
   */
  amostra_ms?: number;
  /**
   * Rodada 18: B-roll sobre a fala (imagens e vídeos curtos do que o founder diz). O site só manda a quem declara o recurso "hyperframes"
   * no /saude; o servidor que não o conhece ignoraria o campo e sairia o vídeo de hoje. Sem o campo, nada muda.
   */
  broll?: TarefaBroll;
  /**
   * Rodada 22: a trilha de fundo (MP3 do R2, GET assinado) e o ganho em dB que a leva ao nível de fundo. O servidor mistura
   * por baixo da voz com ducking. Sem o campo, o vídeo sai SEM trilha (também quando o founder prefere pôr a música no
   * Instagram ou no TikTok). O site só manda a quem declara o recurso "musica" no /saude; o que não o conhece sairia sem trilha.
   */
  musica?: { url: string; volume_db: number };
}

/**
 * O que este servidor de mídia sabe fazer além do contrato da Rodada 7, declarado no /saude do VPS (o site lê antes de
 * mandar zoom ou amostra): "zooms" (punch-in com rampa e escala por zoom), "amostra" (amostra_ms), "fontes-r14b" (as
 * letras do gancho no estilo do viral: Anton, Oswald, Caveat, Caveat Brush, Courier Prime, Playfair Display) e
 * "zoom-seco" (Rodada 15: enquadre que troca no quadro do corte, sem rampa) e "fontes-r15" (os pares de fonte da arte:
 * Barlow Condensed, Schibsted Grotesk, Newsreader, Instrument Serif, Instrument Sans) e "hyperframes" (Rodada 18: B-roll sobre a
 * fala, com o HyperFrames e o Chrome do servidor; só declara quem tem a CLI e o Chrome instalados) e "musica" (Rodada 22: a trilha de
 * fundo baixada do R2 e misturada com ducking sob a voz).
 */
export const RECURSOS_MIDIA = ["zooms", "amostra", "fontes-r14b", "zoom-seco", "fontes-r15", "hyperframes", "musica", "rosto"] as const;
export type RecursoMidia = (typeof RECURSOS_MIDIA)[number];
/** Versão do contrato de mídia (1 = Rodada 7; 2 = Rodada 14B, com RECURSOS_MIDIA). */
export const VERSAO_CONTRATO_MIDIA = 2;

/** Como a imagem parada se mexe (o HyperFrames anima; o vídeo da biblioteca já se mexe e vai sem movimento). */
export const MOVIMENTOS_BROLL = ["zoom-lento", "zoom-saindo", "deslocamento-esquerda", "deslocamento-direita", "paralaxe", "nenhum"] as const;
export type MovimentoBroll = (typeof MOVIMENTOS_BROLL)[number];
/** "janela" (Rodada 22): a imagem numa moldura menor (JANELA_BROLL) sobre o vídeo; a pessoa segue à vista em volta. */
export const COBERTURAS_BROLL = ["tela_cheia", "meia_tela", "janela"] as const;
/** A moldura da janela no quadro de 1080x1920: o HyperFrames desenha ali e o ffmpeg recorta e põe no mesmo lugar. */
export { JANELA_BROLL } from "./janela";
/** Cada B-roll dura de 0,5 a 8 s (os estilos usam de 1,5 a 4 s) e até 40 por vídeo. */
export const DURACAO_BROLL_MS = { min: 500, max: 8000 } as const;
export const MAX_INSERCOES_BROLL = 40;
export const MAX_ELEMENTOS = 60;

/** Rodada 18: uma imagem ou vídeo curto sobre a fala, no relógio do vídeo FINAL. */
export interface InsercaoBroll {
  ini_ms: number;
  fim_ms: number;
  /** Tela cheia, ou meia tela (a metade de cima; o rosto continua visível embaixo). */
  cobertura: (typeof COBERTURAS_BROLL)[number];
  movimento: MovimentoBroll;
  /** GET assinado do R2 (o VPS só lê do R2). `ini_ms`: de onde o vídeo começa; `foco`: o centro do recorte da foto (0 a 1). */
  fonte: { tipo: "imagem" | "video"; url: string; ini_ms?: number; foco?: { x: number; y: number } };
}
/** Rodada 22: um elemento animado (aba de comentários, ?, número que sobe...) desenhado pelo HyperFrames COM transparência por cima da pessoa, num retângulo que não toca olhos nem boca. */
export interface ElementoNoVideo {
  ini_ms: number;
  fim_ms: number;
  estilo: EstiloDeElemento;
  elemento: ElementoDeTela;
  rect: Retangulo;
  /** Rodada 22: entra (ao menos em parte) sobre uma imagem ou vídeo em tela cheia, sem rosto na tela: ganha o painel da marca por trás (contraste). */
  sobre_imagem?: boolean;
  /** Banca 5, modo A: sem espaço ao lado do rosto, o elemento vira um corte seco para o quadro inteiro na cor da marca (nunca sobre o rosto). */
  fundo_cheio?: boolean;
}
export interface TarefaBroll {
  insercoes: InsercaoBroll[];
  /** Elementos animados sobre a fala (não se sobrepõem no tempo). */
  elementos?: ElementoNoVideo[];
  /** Cor (#RRGGBB) e família da fonte da marca, para os elementos. Obrigatória quando há elemento. */
  marca?: { cor: string; fonte: string };
}
/** Onde cada B-roll cai no MP4 curto que o HyperFrames gera (só os B-rolls, um depois do outro) e no vídeo final. */
export interface FatiaBroll {
  ini_ms: number;
  fim_ms: number;
  src_ini_ms: number;
  cobertura: (typeof COBERTURAS_BROLL)[number];
}

export interface TarefaAudio {
  /** PUT assinado do MP3 mono 16 kHz. */
  saida_mp3: string;
  /**
   * Quadros candidatos à capa: um JPEG de `largura` px por link, espalhados pelo vídeo depois de 1,5 s (quem executa
   * escolhe os tempos pela duração). O site escolhe o melhor rosto depois da edição.
   */
  quadros?: { saidas: string[]; largura: number };
  /**
   * Rodada 22: medir o rosto por quadro no VPS (só para quem declara "rosto" no /saude). O resultado volta numa fase própria ("rosto"), depois dos quadros da capa, para não atrasar a capa.
   * Sem o campo, nada muda.
   */
  rosto?: { quadros_por_segundo: number; /** PUT assinado do JSON com as amostras (RostosMedidos). Elas não cabem no retorno nem na coluna de custos do vídeo. */ saida_json: string };
}

/** O rosto por quadro medido no servidor, no contrato do detector (caixas normalizadas no vídeo ORIGINAL). Ausente: não medido; nunca se adivinha. */
export interface RostosMedidos {
  detector: "onnx" | "apple";
  quadros_por_segundo: number;
  /** Tamanho do vídeo original como é mostrado (com a rotação do celular): a base para levar as caixas normalizadas aos pixels do quadro final. */
  origem: { largura: number; altura: number };
  amostras: RostoAmostra[];
}
/** O que volta no retorno: só o resumo. As amostras ficam no R2 (RostosMedidos em JSON). */
export interface RostosResumo {
  detector: "onnx" | "apple";
  quadros_por_segundo: number;
  origem: { largura: number; altura: number };
  /** Quantas amostras foram medidas e em quantas apareceu pelo menos um rosto. */
  amostras: number;
  com_rosto: number;
}
export const MAX_AMOSTRAS_ROSTO = 6000;
export const MAX_ROSTOS_POR_AMOSTRA = 4;

export interface TarefaMidia {
  id: string;
  tipo: "render" | "audio";
  video_id: string;
  /** Opaco para quem executa: volta igual no retorno (o site confere). */
  ticket: string;
  /** GET assinado do original no R2. */
  entrada: string;
  /** Para onde o VPS manda o retorno (https do site). O modo local ignora. */
  retorno: string;
  render?: TarefaRender;
  audio?: TarefaAudio;
}

export interface RetornoMidia {
  id: string;
  tipo: "render" | "audio";
  video_id: string;
  ticket: string;
  ok: boolean;
  /** Mensagem curta em português, para a tela, quando ok = false. */
  erro?: string;
  /** Tempo total da tarefa (sem a espera na fila). */
  ms: number;
  /** Tempo na fila do VPS. */
  fila_ms?: number;
  /** `broll`: quantos B-rolls entraram (0: o HyperFrames não conseguiu e saiu o vídeo de hoje). */
  render?: { bytes: number; lufs: number | null; duracao_ms: number; capa: boolean; broll?: number };
  /** energia: volume RMS (dB) em janelas de passo_ms, para encostar os cortes no ponto mais quieto (edição da Lente). */
  audio?: {
    bytes: number; duracao_s: number; silencios: Trecho[]; energia: { passo_ms: number; db: number[] } | null;
    /** Quadros gravados: `i` é a posição em tarefa.audio.quadros.saidas, `ms` o tempo no original. */
    quadros?: { i: number; ms: number }[];
    /**
     * Em duas fases (legenda mais cedo, decisão do Bruno 01/10): "audio" chega primeiro, com o MP3, os silêncios e a
     * energia, e os quadros vazios; "quadros" chega depois, com os quadros da capa (o resto repetido). Sem fase: tudo
     * junto (VPS antigo, ou tarefa sem quadros).
     */
    fase?: "audio" | "quadros" | "rosto";
    /** Rodada 22: o resumo do rosto por quadro (fase "rosto", ou junto de tudo na tarefa sem fases). As amostras estão no R2, em tarefa.audio.rosto.saida_json. */
    rostos?: RostosResumo;
    /** Rodada 22: o site pediu o rosto e o servidor não conseguiu medir (detector ausente, falhou ou estourou o prazo). O site segue sem layout por rosto. */
    rosto_falhou?: true;
  };
}

export function assinar(segredo: string, corpo: string, agora = Date.now()): string {
  const t = Math.floor(agora / 1000);
  return `t=${t},v1=${createHmac("sha256", segredo).update(`${t}.${corpo}`).digest("hex")}`;
}

/** Confere a assinatura do corpo cru, com tolerância de 5 min no relógio. */
export function conferirAssinatura(segredo: string, corpo: string, cabecalho: string | null, agora = Date.now()): boolean {
  if (!segredo || !cabecalho) return false;
  const partes = Object.fromEntries(cabecalho.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = Number(partes.t);
  if (!Number.isInteger(t) || !/^[0-9a-f]{64}$/.test(partes.v1 ?? "")) return false;
  if (Math.abs(agora / 1000 - t) > TOLERANCIA_ASSINATURA_S) return false;
  const esperado = createHmac("sha256", segredo).update(`${t}.${corpo}`).digest();
  return timingSafeEqual(esperado, Buffer.from(partes.v1, "hex"));
}

const url = (v: unknown) => typeof v === "string" && /^https:\/\/[^\s]+$/.test(v) && v.length <= 4000;
const texto = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const inteiro = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Lê e valida a tarefa (o VPS não confia no formato mesmo com a assinatura certa). null: inválida. */
export function lerTarefa(bruto: unknown): TarefaMidia | null {
  if (!bruto || typeof bruto !== "object") return null;
  const t = bruto as Record<string, unknown>;
  if (!texto(t.id, 80) || !(t.tipo === "render" || t.tipo === "audio") || !texto(t.video_id, 80) || !texto(t.ticket, 2000)) return null;
  if (!url(t.entrada) || !url(t.retorno)) return null;
  if (t.tipo === "audio") {
    const a = t.audio as Record<string, unknown> | undefined;
    if (!a || !url(a.saida_mp3)) return null;
    let quadros: TarefaAudio["quadros"];
    if (a.quadros) {
      const q = a.quadros as Record<string, unknown>;
      if (!Array.isArray(q.saidas) || q.saidas.length > MAX_QUADROS || !q.saidas.every(url) || !inteiro(q.largura) || (q.largura as number) < 160 || (q.largura as number) > 720) return null;
      quadros = { saidas: q.saidas as string[], largura: q.largura as number };
    }
    let rosto: TarefaAudio["rosto"];
    if (a.rosto !== undefined) {
      const r = a.rosto as Record<string, unknown> | null;
      if (!r || typeof r !== "object" || !inteiro(r.quadros_por_segundo) || (r.quadros_por_segundo as number) < 1 || (r.quadros_por_segundo as number) > 10 || !url(r.saida_json)) return null;
      rosto = { quadros_por_segundo: r.quadros_por_segundo as number, saida_json: r.saida_json as string };
    }
    return {
      id: t.id as string, tipo: "audio", video_id: t.video_id as string, ticket: t.ticket as string, entrada: t.entrada as string, retorno: t.retorno as string,
      audio: { saida_mp3: a.saida_mp3 as string, ...(quadros ? { quadros } : {}), ...(rosto ? { rosto } : {}) },
    };
  }
  const r = t.render as Record<string, unknown> | undefined;
  if (!r || !url(r.saida_mp4) || !texto(r.ass, 400_000) || !Array.isArray(r.trechos) || !r.trechos.length || r.trechos.length > 400) return null;
  let anterior = -1;
  for (const x of r.trechos as Record<string, unknown>[]) {
    if (!x || !inteiro(x.ini_ms) || !inteiro(x.fim_ms) || (x.fim_ms as number) <= (x.ini_ms as number) || (x.ini_ms as number) < anterior) return null;
    anterior = x.fim_ms as number;
  }
  let capa: TarefaRender["capa"] = null;
  if (r.capa) {
    const c = r.capa as Record<string, unknown>;
    if (!inteiro(c.quadro_ms) || !texto(c.ass, 50_000) || !url(c.saida)) return null;
    if (c.filtro !== undefined && !filtroDaCapaValido(c.filtro)) return null;
    capa = { quadro_ms: c.quadro_ms as number, ass: c.ass as string, saida: c.saida as string, ...(typeof c.filtro === "string" && c.filtro ? { filtro: c.filtro } : {}) };
  }
  let zooms: TarefaRender["zooms"];
  if (r.zooms !== undefined) {
    const zs = r.zooms as Record<string, unknown>[];
    if (!Array.isArray(zs) || zs.length > MAX_ZOOMS) return null;
    for (const z of zs) {
      if (!z || !inteiro(z.ini_ms) || !inteiro(z.fim_ms) || (z.fim_ms as number) <= (z.ini_ms as number) || typeof z.escala !== "number" || !(z.escala >= ESCALA_ZOOM.min && z.escala <= ESCALA_ZOOM.max)) return null;
    }
    zooms = zs.map((z) => ({ ini_ms: z.ini_ms as number, fim_ms: z.fim_ms as number, escala: z.escala as number, ...(z.seco === true ? { seco: true } : {}) }));
  }
  let enquadre: TarefaRender["enquadre"];
  if (r.enquadre !== undefined) {
    const q = r.enquadre as Record<string, unknown>;
    if (!q || typeof q.escala !== "number" || typeof q.y_pct !== "number" || !(q.escala >= 0.6 && q.escala <= 1) || !(q.y_pct >= 0 && q.y_pct <= 1)) return null;
    enquadre = { escala: q.escala, y_pct: q.y_pct };
  }
  if (r.amostra_ms !== undefined && !(inteiro(r.amostra_ms) && (r.amostra_ms as number) >= 1000 && (r.amostra_ms as number) <= 30_000)) return null;
  let broll: TarefaBroll | undefined;
  if (r.broll !== undefined) {
    const lido = lerBroll(r.broll);
    if (!lido) return null;
    broll = lido;
  }
  let musica: TarefaRender["musica"];
  if (r.musica !== undefined) {
    const m = r.musica as Record<string, unknown> | null;
    if (!m || typeof m !== "object" || !url(m.url) || typeof m.volume_db !== "number" || !Number.isFinite(m.volume_db) || m.volume_db < -30 || m.volume_db > 30) return null;
    musica = { url: m.url as string, volume_db: m.volume_db };
  }
  return {
    id: t.id as string, tipo: "render", video_id: t.video_id as string, ticket: t.ticket as string,
    entrada: t.entrada as string, retorno: t.retorno as string,
    render: {
      trechos: (r.trechos as Trecho[]).map((x) => ({ ini_ms: x.ini_ms, fim_ms: x.fim_ms })), ass: r.ass as string, saida_mp4: r.saida_mp4 as string, capa,
      ...(zooms?.length ? { zooms } : {}), ...(enquadre ? { enquadre } : {}), ...(r.amostra_ms ? { amostra_ms: r.amostra_ms as number } : {}), ...(broll ? { broll } : {}),
      ...(musica ? { musica } : {}),
    },
  };
}

/** Os elementos da tarefa, validados um a um: modelo, estilo, retângulo dentro do quadro, tempos em ordem e sem sobreposição. null se algo não bate; lista vazia se não há. */
function lerElementos(bruto: unknown): ElementoNoVideo[] | null {
  if (bruto === undefined) return [];
  if (!Array.isArray(bruto) || bruto.length > MAX_ELEMENTOS) return null;
  const out: ElementoNoVideo[] = [];
  let fimAnterior = 0;
  for (const x of bruto as Record<string, unknown>[]) {
    if (!x || !inteiro(x.ini_ms) || !inteiro(x.fim_ms)) return null;
    const ini = x.ini_ms as number;
    const fim = x.fim_ms as number;
    if (fim - ini < 600 || fim - ini > 6000 || ini < fimAnterior || fim > MAX_DURACAO_FINAL_MS) return null;
    if (!(ESTILOS_ELEMENTO as readonly unknown[]).includes(x.estilo)) return null;
    const r = x.rect as Record<string, unknown> | undefined;
    if (!r || !inteiro(r.x) || !inteiro(r.y) || !inteiro(r.w) || !inteiro(r.h)) return null;
    const rect = { x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number };
    if (!cabeNoQuadro(rect)) return null;
    const elemento = validarElemento(x.elemento);
    if (!elemento) return null;
    if (x.sobre_imagem !== undefined && typeof x.sobre_imagem !== "boolean") return null;
    if (x.fundo_cheio !== undefined && typeof x.fundo_cheio !== "boolean") return null;
    out.push({ ini_ms: ini, fim_ms: fim, estilo: x.estilo as EstiloDeElemento, elemento, rect, ...(x.sobre_imagem === true ? { sobre_imagem: true } : {}), ...(x.fundo_cheio === true ? { fundo_cheio: true } : {}) });
    fimAnterior = fim;
  }
  return out;
}

/** O plano de B-roll da tarefa, validado (o VPS não confia no formato). null: inválido. */
function lerBroll(bruto: unknown): TarefaBroll | null {
  const lista = bruto && typeof bruto === "object" ? (bruto as { insercoes?: unknown }).insercoes : null;
  if (!Array.isArray(lista) || lista.length > MAX_INSERCOES_BROLL) return null;
  const out: InsercaoBroll[] = [];
  let fimAnterior = 0;
  for (const x of lista as Record<string, unknown>[]) {
    if (!x || !inteiro(x.ini_ms) || !inteiro(x.fim_ms)) return null;
    const ini = x.ini_ms as number;
    const fim = x.fim_ms as number;
    if (fim - ini < DURACAO_BROLL_MS.min || fim - ini > DURACAO_BROLL_MS.max || ini < fimAnterior || fim > MAX_DURACAO_FINAL_MS) return null;
    if (!(COBERTURAS_BROLL as readonly unknown[]).includes(x.cobertura) || !(MOVIMENTOS_BROLL as readonly unknown[]).includes(x.movimento)) return null;
    const f = x.fonte as Record<string, unknown> | undefined;
    if (!f || (f.tipo !== "imagem" && f.tipo !== "video") || !url(f.url)) return null;
    if (f.ini_ms !== undefined && !(inteiro(f.ini_ms) && (f.ini_ms as number) <= 3_600_000)) return null;
    let foco: { x: number; y: number } | undefined;
    if (f.foco !== undefined) {
      const c = f.foco as Record<string, unknown>;
      if (!c || typeof c.x !== "number" || typeof c.y !== "number" || c.x < 0 || c.x > 1 || c.y < 0 || c.y > 1) return null;
      foco = { x: c.x, y: c.y };
    }
    out.push({
      ini_ms: ini, fim_ms: fim, cobertura: x.cobertura as InsercaoBroll["cobertura"], movimento: x.movimento as MovimentoBroll,
      fonte: { tipo: f.tipo, url: f.url as string, ...(f.ini_ms !== undefined ? { ini_ms: f.ini_ms as number } : {}), ...(foco ? { foco } : {}) },
    });
    fimAnterior = fim;
  }
  let marca: TarefaBroll["marca"];
  const m = (bruto as { marca?: unknown }).marca as Record<string, unknown> | undefined;
  if (m !== undefined) {
    if (!m || typeof m.cor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(m.cor) || typeof m.fonte !== "string" || !/^[\p{L}\p{N} ]{1,40}$/u.test(m.fonte)) return null;
    marca = { cor: m.cor, fonte: m.fonte };
  }
  const elementos = lerElementos((bruto as { elementos?: unknown }).elementos);
  if (elementos === null) return null;
  if (elementos.length && !marca) return null;
  if (!out.length && !elementos.length) return null;
  return { insercoes: out, ...(elementos.length ? { elementos } : {}), ...(marca ? { marca } : {}) };
}

const numero = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const trechos = (v: unknown, max: number) => Array.isArray(v) && v.length <= max && v.every((x) => x && inteiro(x.ini_ms) && inteiro(x.fim_ms));

/** Valida o rosto medido que veio do servidor (o site não confia no formato). Qualquer defeito: null, e o site fica sem rosto em vez de usar dado torto. */
export function lerRostosMedidos(bruto: unknown): RostosMedidos | null {
  if (!bruto || typeof bruto !== "object") return null;
  const r = bruto as Record<string, unknown>;
  if (!(r.detector === "onnx" || r.detector === "apple") || !inteiro(r.quadros_por_segundo) || (r.quadros_por_segundo as number) < 1 || (r.quadros_por_segundo as number) > 10) return null;
  const o = r.origem as Record<string, unknown> | undefined;
  if (!o || typeof o !== "object" || !inteiro(o.largura) || !inteiro(o.altura) || (o.largura as number) < 16 || (o.altura as number) < 16 || (o.largura as number) > 16384 || (o.altura as number) > 16384) return null;
  if (!Array.isArray(r.amostras) || r.amostras.length > MAX_AMOSTRAS_ROSTO) return null;
  const caixa = (c: unknown, anulavel: boolean): { x: number; y: number; w: number; h: number } | null | undefined => {
    if (c === null || c === undefined) return anulavel ? null : undefined;
    const k = c as Record<string, unknown>;
    if (![k.x, k.y, k.w, k.h].every((n) => numero(n) && (n as number) >= -0.5 && (n as number) <= 1.5)) return undefined;
    return { x: k.x as number, y: k.y as number, w: k.w as number, h: k.h as number };
  };
  const amostras: RostoAmostra[] = [];
  for (const a of r.amostras as Record<string, unknown>[]) {
    if (!a || !inteiro(a.t_ms) || (a.t_ms as number) < 0 || !Array.isArray(a.rostos) || a.rostos.length > MAX_ROSTOS_POR_AMOSTRA) return null;
    const rostos: RostoAmostra["rostos"] = [];
    for (const f of a.rostos as Record<string, unknown>[]) {
      const rosto = caixa(f?.rosto, false);
      const olhos = caixa(f?.olhos, true);
      const boca = caixa(f?.boca, true);
      if (!rosto || olhos === undefined || boca === undefined) return null;
      rostos.push({ rosto, olhos, boca });
    }
    amostras.push({ t_ms: a.t_ms as number, rostos });
  }
  return { detector: r.detector as "onnx" | "apple", quadros_por_segundo: r.quadros_por_segundo as number, origem: { largura: o.largura as number, altura: o.altura as number }, amostras };
}

/** Valida o resumo que vem no retorno. */
export function lerRostosResumo(bruto: unknown): RostosResumo | null {
  if (!bruto || typeof bruto !== "object") return null;
  const r = bruto as Record<string, unknown>;
  const o = r.origem as Record<string, unknown> | undefined;
  if (!(r.detector === "onnx" || r.detector === "apple") || !inteiro(r.quadros_por_segundo) || !o || !inteiro(o.largura) || !inteiro(o.altura)) return null;
  if (!inteiro(r.amostras) || (r.amostras as number) > MAX_AMOSTRAS_ROSTO || !inteiro(r.com_rosto) || (r.com_rosto as number) > (r.amostras as number)) return null;
  return { detector: r.detector as "onnx" | "apple", quadros_por_segundo: r.quadros_por_segundo as number, origem: { largura: o.largura as number, altura: o.altura as number }, amostras: r.amostras as number, com_rosto: r.com_rosto as number };
}

/** Lê e valida o retorno (o site não confia no formato mesmo com a assinatura certa). null: inválido. */
export function lerRetorno(bruto: unknown): RetornoMidia | null {
  if (!bruto || typeof bruto !== "object") return null;
  const r = bruto as Record<string, unknown>;
  if (!texto(r.id, 80) || !(r.tipo === "render" || r.tipo === "audio") || !texto(r.video_id, 80) || !texto(r.ticket, 2000)) return null;
  if (typeof r.ok !== "boolean" || !numero(r.ms) || (r.erro !== undefined && !texto(r.erro, 300))) return null;
  const out: RetornoMidia = { id: r.id as string, tipo: r.tipo, video_id: r.video_id as string, ticket: r.ticket as string, ok: r.ok, ms: r.ms as number };
  if (typeof r.erro === "string") out.erro = r.erro;
  if (numero(r.fila_ms)) out.fila_ms = r.fila_ms as number;
  if (r.ok && r.tipo === "render") {
    const x = r.render as Record<string, unknown> | undefined;
    if (!x || !inteiro(x.bytes) || !inteiro(x.duracao_ms) || !(x.lufs === null || numero(x.lufs)) || typeof x.capa !== "boolean") return null;
    out.render = { bytes: x.bytes as number, lufs: x.lufs as number | null, duracao_ms: x.duracao_ms as number, capa: x.capa, ...(inteiro(x.broll) ? { broll: x.broll as number } : {}) };
  }
  if (r.ok && r.tipo === "audio") {
    const x = r.audio as Record<string, unknown> | undefined;
    if (!x || !inteiro(x.bytes) || !numero(x.duracao_s) || !trechos(x.silencios, 5000)) return null;
    const e = x.energia as { passo_ms?: unknown; db?: unknown } | null | undefined;
    const energia = e && inteiro(e.passo_ms) && Array.isArray(e.db) && e.db.length <= 60_000 && e.db.every(numero)
      ? { passo_ms: e.passo_ms as number, db: e.db as number[] } : null;
    const quadros = Array.isArray(x.quadros) && x.quadros.length <= MAX_QUADROS && x.quadros.every((q) => q && inteiro(q.i) && inteiro(q.ms))
      ? (x.quadros as { i: number; ms: number }[]).map((q) => ({ i: q.i, ms: q.ms })) : [];
    out.audio = { bytes: x.bytes as number, duracao_s: x.duracao_s as number, silencios: (x.silencios as Trecho[]).map((t) => ({ ini_ms: t.ini_ms, fim_ms: t.fim_ms })), energia, quadros };
    if (x.fase === "audio" || x.fase === "quadros" || x.fase === "rosto") out.audio.fase = x.fase;
    if (x.rosto_falhou === true) out.audio.rosto_falhou = true;
    const rostos = lerRostosResumo(x.rostos);
    if (rostos) out.audio.rostos = rostos;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Argumentos do ffmpeg (puros, testados sem ffmpeg)

/** Folga antes do primeiro trecho no seek de entrada. */
const FOLGA_SEEK_MS = 500;
const s = (ms: number) => (ms / 1000).toFixed(3);
/** Caminho seguro dentro do filtro (o ass= trata ":" e "\" como separadores). */
const noFiltro = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
/** Entrada por HTTP(S): leva as opções de religar a conexão (que o ffmpeg recusa em arquivo local). */
const ehRemoto = (entrada: string) => /^https?:\/\//i.test(entrada);
const RELIGAR = ["-reconnect", "1", "-reconnect_on_network_error", "1", "-reconnect_delay_max", "5"];

/** Janela de leitura do original (seek antes do -i) e os trechos no relógio dela. */
export function janelaDeLeitura(trechos: Trecho[]): { inicio_ms: number; fim_ms: number; relativos: Trecho[] } {
  const inicio_ms = Math.max(0, trechos[0].ini_ms - FOLGA_SEEK_MS);
  const fim_ms = trechos[trechos.length - 1].fim_ms;
  return { inicio_ms, fim_ms, relativos: trechos.map((t) => ({ ini_ms: t.ini_ms - inicio_ms, fim_ms: t.fim_ms - inicio_ms })) };
}

/**
 * Rodada 15: os instantes de corte no vídeo final como o render conta (ms). Depois do fps=30, o select fica com os
 * quadros k/30 (relativos ao ponto de leitura, com os tempos em 3 casas, como a expressão) dentro de cada trecho, e o
 * setpts os enfileira; o corte i cai no quadro de número "quadros antes dele". A soma dos trechos em ms erra até um
 * quadro por trecho, e o erro acumula: o degrau do enquadre (zoom seco) usa esta conta para cair no quadro do corte.
 */
export function cortesEmQuadros(trechos: Trecho[]): number[] {
  if (trechos.length < 2) return [];
  const { relativos } = janelaDeLeitura(trechos);
  const eps = 1e-6;
  let quadros = 0;
  const out: number[] = [];
  relativos.forEach((t, i) => {
    const a = Number(s(t.ini_ms)) * FPS;
    const b = Number(s(t.fim_ms)) * FPS;
    quadros += Math.max(0, Math.floor(b + eps) - Math.ceil(a - eps) + 1);
    if (i < relativos.length - 1) out.push((quadros * 1000) / FPS);
  });
  return out;
}

/** Expressão do select/aselect: o quadro fica se cair em algum trecho. */
export function expressaoDosTrechos(trechos: Trecho[]): string {
  return trechos.map((t) => `between(t\\,${s(t.ini_ms)}\\,${s(t.fim_ms)})`).join("+");
}

/**
 * Render: 30 fps antes do corte (celular grava em taxa variável), cobre 1080x1920 (corta o que sobra, centrado),
 * queima a legenda; áudio cortado nos mesmos tempos e normalizado. H.264 + AAC, faststart.
 * Velocidade (01/10, medido em scripts/video-teste/velocidade-render.ts no 4K de 47 s): o decoder pula o filtro de
 * desbloqueio (o 4K vai ser reduzido pela metade, o bloco some na escala), a escala é bilinear e o x264 vai em
 * superfast com crf 23. CPU 1,4 a 1,6x menor; VMAF 94,4 contra 95,1 do render anterior (diferença que não se vê).
 */
/** O ducking da música: a voz é o controle; abaixa rápido (15 ms) e solta devagar (450 ms) para não bombear. */
export const DUCKING_MUSICA = "threshold=0.01:ratio=12:attack=15:release=450";

export function argumentosRender(p: {
  entrada: string; ass: string; fontes: string; saida: string; trechos: Trecho[]; remoto: boolean;
  zooms?: TarefaRender["zooms"]; amostra_ms?: number; threads?: number; enquadre?: TarefaRender["enquadre"];
  /** Rodada 18: o MP4 curto do HyperFrames (só os B-rolls, um depois do outro) e onde cada fatia cai no vídeo final. */
  broll?: { arquivo: string; fatias: FatiaBroll[]; /** Rodada 22: o MOV dos elementos animados (com alfa) e onde cada fatia cai no vídeo final. */ elementos?: { arquivo: string; fatias: FatiaBroll[] } };
  /**
   * Rodada 22: música de fundo (arquivo local ou link). Entra como outra entrada, no volume `volume_db` (já normalizado pela faixa), abaixa quando a voz fala (ducking por
   * sidechaincompress), com fade de entrada e saída; o volume final do vídeo segue em -14 LUFS.
   */
  musica?: { arquivo: string; volume_db: number };
}): string[] {
  const trechosLidos = p.amostra_ms ? cortarTrechos(p.trechos, p.amostra_ms) : p.trechos;
  const { inicio_ms, fim_ms, relativos } = janelaDeLeitura(trechosLidos);
  const sel = expressaoDosTrechos(relativos);
  const base = [
    `fps=${FPS}`, `select='${sel}'`, `setpts=N/${FPS}/TB`,
    `scale=${LARGURA}:${ALTURA}:force_original_aspect_ratio=increase:flags=bilinear`, `crop=${LARGURA}:${ALTURA}`, "setsar=1",
  ].join(",");
  // A amostra sai em 720x1280 (a legenda é desenhada em 1080x1920 e reduzida junto): barata e fiel ao que vai sair.
  const fim = [`ass='${noFiltro(p.ass)}':fontsdir='${noFiltro(p.fontes)}'`, ...(p.amostra_ms ? ["scale=720:1280:flags=bilinear"] : []), "format=yuv420p"].join(",");
  const zoom = filtroDoZoom(p.zooms ?? []);
  // Punch-in: o quadro já em 1080x1920 passa pelo zoompan, que amplia (crop centrado na largura, um pouco acima do meio
  // para não cortar a testa) só nos intervalos do plano, com rampa curta. A legenda e o gancho vêm depois (não ampliam).
  // Rodada 18: os B-rolls (segunda entrada) entram por cima do vídeo já em 1080x1920 e com o punch-in, e a legenda e o gancho vêm depois, por cima de tudo.
  const fatias = (p.broll?.fatias ?? []).filter((f) => !p.amostra_ms || f.ini_ms < p.amostra_ms);
  const fatiasEl = (p.broll?.elementos?.fatias ?? []).filter((f) => !p.amostra_ms || f.ini_ms < p.amostra_ms);
  const entradaEl = fatiasEl.length ? (fatias.length ? 2 : 1) : null;
  let video: string;
  // Banca 11: o enquadre aberto (o vídeo da pessoa menor, sobre o próprio vídeo desfocado e escurecido)
  const abrir = p.enquadre && p.enquadre.escala < 0.999 ? p.enquadre : null;
  const cadeiaAbrir = (entrada: string, saida: string) => {
    const e = abrir!;
    const w = Math.round((LARGURA * e.escala) / 2) * 2, h = Math.round((ALTURA * e.escala) / 2) * 2;
    return `[${entrada}]split[fa][fb];[fb]boxblur=36:6,eq=brightness=-0.18:saturation=0.9[bg];[fa]scale=${w}:${h}:flags=bilinear[fg];[bg][fg]overlay=${Math.round((LARGURA - w) / 2)}:${Math.round((ALTURA - h) * e.y_pct)}[${saida}];`;
  };
  if (!fatias.length && entradaEl === null && !abrir) video = `[0:v:0]${base},${zoom ? `${zoom},` : ""}${fim}[v]`;
  else {
    const partes = [abrir ? `[0:v:0]${base}${zoom ? `,${zoom}` : ""}[vz];${cadeiaAbrir("vz", "vb")}` : `[0:v:0]${base}${zoom ? `,${zoom}` : ""}[vb];`];
    let atual = "vb";
    if (fatias.length) {
      partes.push(`${cadeiaDoBroll(fatias)}`);
      atual = "vc";
    }
    if (entradaEl !== null) {
      partes.push(cadeiaDosElementos(fatiasEl, entradaEl, atual, "vd"));
      atual = "vd";
    }
    video = `${partes.join("")}[${atual}]${fim}[v]`;
  }
  const entradaMusica = p.musica ? 1 + (fatias.length && p.broll ? 1 : 0) + (entradaEl !== null ? 1 : 0) : null;
  const finalS = (p.amostra_ms ? Math.min(p.amostra_ms, MAX_DURACAO_FINAL_MS) : Math.min(MAX_DURACAO_FINAL_MS, trechosLidos.reduce((x, t) => x + t.fim_ms - t.ini_ms, 0))) / 1000;
  const audio = entradaMusica === null
    ? [`aselect='${sel}'`, "asetpts=N/SR/TB", `loudnorm=I=${LUFS_ALVO}:TP=-1.5:LRA=11`, "aresample=48000"].join(",")
    : `aselect='${sel}',asetpts=N/SR/TB,asplit=2[voz][vozsc]`;
  const musicaFiltros = p.musica && entradaMusica !== null
    ? `;[${entradaMusica}:a:0]aloop=loop=-1:size=14400000,atrim=duration=${finalS.toFixed(3)},asetpts=PTS-STARTPTS,volume=${p.musica.volume_db}dB,afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(0, finalS - 1.5).toFixed(3)}:d=1.5[mus];[mus][vozsc]sidechaincompress=${DUCKING_MUSICA}[duck];[voz][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=${LUFS_ALVO}:TP=-1.5:LRA=11,aresample=48000[a]`
    : "";
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    ...(p.remoto ? RELIGAR : []),
    // Seek antes do -i (preciso: o ffmpeg descarta até o ponto exato) e só a duração da janela.
    "-ss", s(inicio_ms), "-t", s(fim_ms - inicio_ms + 200), "-skip_loop_filter", "all", "-i", p.entrada,
    ...(fatias.length && p.broll ? ["-i", p.broll.arquivo] : []),
    ...(entradaEl !== null && p.broll?.elementos ? ["-i", p.broll.elementos.arquivo] : []),
    ...(p.musica ? ["-i", p.musica.arquivo] : []),
    ...(p.threads ? ["-filter_complex_threads", String(p.threads)] : []),
    "-filter_complex", entradaMusica === null ? `${video};[0:a:0]${audio}[a]` : `${video};[0:a:0]${audio}${musicaFiltros}`,
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "superfast", "-crf", p.amostra_ms ? "26" : "23", "-profile:v", "high", "-level", "4.1", "-r", String(FPS),
    ...(p.threads ? ["-threads", String(p.threads)] : []),
    "-c:a", "aac", "-b:a", p.amostra_ms ? "96k" : "128k", "-ac", "2",
    "-movflags", "+faststart",
    "-t", s(p.amostra_ms ? Math.min(p.amostra_ms, MAX_DURACAO_FINAL_MS) : MAX_DURACAO_FINAL_MS),
    p.saida,
  ];
}

/**
 * Rodada 18: a cadeia do filtro que corta cada fatia do MP4 curto (segunda entrada), a põe no instante dela e a sobrepõe ao vídeo `[vb]`; o resultado fica em `[vc]`.
 * Meia tela: só a metade de cima do quadro do HyperFrames (o rosto continua visível embaixo). O overlay vale só entre o começo e o fim da fatia.
 */
export function cadeiaDoBroll(fatias: FatiaBroll[]): string {
  const n = fatias.length;
  const partes = [`[1:v:0]split=${n}${fatias.map((_, i) => `[s${i}]`).join("")};`];
  const posicoes: string[] = [];
  fatias.forEach((f, i) => {
    const J = JANELA_BROLL;
    const corte = f.cobertura === "meia_tela" ? `,crop=${LARGURA}:${ALTURA / 2}:0:0` : f.cobertura === "janela" ? `,crop=${J.largura}:${J.altura}:${J.x}:${J.y}` : "";
    const posicao = f.cobertura === "janela" ? `${J.x}:${J.y}` : "0:0";
    posicoes.push(posicao);
    partes.push(`[s${i}]trim=start=${s(f.src_ini_ms)}:end=${s(f.src_ini_ms + (f.fim_ms - f.ini_ms))},setpts=PTS-STARTPTS+${s(f.ini_ms)}/TB${corte}[o${i}];`);
  });
  fatias.forEach((f, i) => {
    const de = i === 0 ? "vb" : `c${i - 1}`;
    const para = i === n - 1 ? "vc" : `c${i}`;
    partes.push(`[${de}][o${i}]overlay=${posicoes[i]}:enable='between(t,${s(f.ini_ms)},${s(f.fim_ms)})':eof_action=pass[${para}];`);
  });
  return partes.join("");
}

const NOME_DE_ASSET = /^[a-z0-9][a-z0-9._-]{0,60}$/i;
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const s3 = (ms: number) => (ms / 1000).toFixed(3);

/**
 * Rodada 18: o modelo em código da composição do HyperFrames. Do plano (B-rolls no relógio do vídeo final) sai a composição de 1080x1920 que só tem os B-rolls, um depois do
 * outro, sem os vãos: o HyperFrames renderiza só o que aparece e as fatias dizem ao ffmpeg onde cada um cai. A foto parada se mexe (zoom lento, zoom saindo ou
 * deslocamento) e entra com um empurrãozinho de 0,18 s; o vídeo da biblioteca vai como é, cortado no ponto dele. Nada que o modelo de IA escreva vira HTML: só nomes de
 * arquivo conferidos (letras, números, ponto, traço), tempos e números. `arquivos[i]` é o arquivo (na pasta da composição) do B-roll i.
 */
export function composicaoDoBroll(insercoes: InsercaoBroll[], arquivos: string[], marca?: TarefaBroll["marca"], fontePath?: string): { html: string; duracao_ms: number; fatias: FatiaBroll[] } {
  if (!insercoes.length || insercoes.length !== arquivos.length) throw new Error("composicaoDoBroll: um arquivo por B-roll.");
  let acumulado = 0;
  const fatias: FatiaBroll[] = [];
  const blocos: string[] = [];
  const tweens: string[] = [];
  insercoes.forEach((x, i) => {
    const nome = arquivos[i];
    if (!NOME_DE_ASSET.test(nome) || nome.includes("..")) throw new Error("composicaoDoBroll: nome de arquivo inválido.");
    const dur = x.fim_ms - x.ini_ms;
    const t0 = acumulado;
    fatias.push({ ini_ms: x.ini_ms, fim_ms: x.fim_ms, src_ini_ms: t0, cobertura: x.cobertura });
    const meia = x.cobertura === "meia_tela" ? " meia" : x.cobertura === "janela" ? " janela" : "";
    if (x.fonte.tipo === "video") {
      blocos.push(`  <video id="b${i}" class="bl${meia} clip" src="${nome}" data-start="${s3(t0)}" data-duration="${s3(dur)}" data-media-start="${s3(x.fonte.ini_ms ?? 0)}" muted playsinline></video>`);
    } else {
      const foco = x.fonte.foco ?? { x: 0.5, y: 0.5 };
      blocos.push(`  <div id="b${i}" class="bl${meia} clip" data-start="${s3(t0)}" data-duration="${s3(dur)}"><div class="in" id="i${i}"><img id="m${i}" src="${nome}" style="object-position:${(foco.x * 100).toFixed(1)}% ${(foco.y * 100).toFixed(1)}%" /></div></div>`);
      tweens.push(`  tl.fromTo("#i${i}", { scale: 1.07 }, { scale: 1, duration: 0.18, ease: "power2.out" }, ${s3(t0)});`);
      const d = (dur / 1000).toFixed(3);
      if (x.movimento === "zoom-lento") tweens.push(`  tl.fromTo("#m${i}", { scale: 1 }, { scale: 1.22, duration: ${d}, ease: "none" }, ${s3(t0)});`);
      else if (x.movimento === "zoom-saindo") tweens.push(`  tl.fromTo("#m${i}", { scale: 1.22 }, { scale: 1, duration: ${d}, ease: "none" }, ${s3(t0)});`);
      else if (x.movimento === "deslocamento-esquerda") tweens.push(`  tl.fromTo("#m${i}", { x: 70, scale: 1.2 }, { x: -70, scale: 1.2, duration: ${d}, ease: "none" }, ${s3(t0)});`);
      else if (x.movimento === "paralaxe") tweens.push(`  tl.fromTo("#m${i}", { scale: 1.24, x: -55, y: 30, rotation: -0.8 }, { scale: 1.24, x: 55, y: -30, rotation: 0.8, duration: ${d}, ease: "sine.inOut" }, ${s3(t0)});`);
      else if (x.movimento === "deslocamento-direita") tweens.push(`  tl.fromTo("#m${i}", { x: -70, scale: 1.2 }, { x: 70, scale: 1.2, duration: ${d}, ease: "none" }, ${s3(t0)});`);
    }
    acumulado += dur;
  });
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${LARGURA}, height=${ALTURA}" />
<title>broll</title>
<script src="gsap.min.js"></script>
<style>
  ${fontePath ? `@font-face { font-family: "${marca?.fonte ?? "Arial"}"; src: url("${fontePath}"); font-weight: 800; }` : ""}
  html, body { margin: 0; background: #000; }
  #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: #000; }
  .bl { position: absolute; left: 0; top: 0; width: ${LARGURA}px; height: ${ALTURA}px; overflow: hidden; }
  .bl.meia { height: ${ALTURA / 2}px; }
  .bl.janela { left: ${JANELA_BROLL.x}px; top: ${JANELA_BROLL.y}px; width: ${JANELA_BROLL.largura}px; height: ${JANELA_BROLL.altura}px; box-sizing: border-box; border: 6px solid #fff; }
  .bl .in { position: absolute; inset: 0; transform-origin: 50% 50%; }
  .bl img { width: 100%; height: 100%; object-fit: cover; display: block; }
  video.bl { object-fit: cover; }
</style>
</head>
<body>
<div id="root" data-composition-id="broll" data-start="0" data-width="${LARGURA}" data-height="${ALTURA}" data-duration="${s3(acumulado)}">
${blocos.join("\n")}
</div>
<script>
  const tl = gsap.timeline({ paused: true });
${tweens.join("\n")}
  window.__timelines["broll"] = tl;
</script>
</body>
</html>
`;
  return { html, duracao_ms: acumulado, fatias };
}

/**
 * Rodada 22: a composição dos ELEMENTOS animados (aba de comentários, ?, número que sobe...). Quadro de 1080x1920 com fundo TRANSPARENTE: o HyperFrames a renderiza em MOV (ProRes
 * 4444, com alfa) e o ffmpeg a põe por cima do vídeo, onde o elemento já está no retângulo dele (escolhido para não tocar olhos nem boca). Um depois do outro, sem os vãos.
 */
export function composicaoDosElementos(elementos: ElementoNoVideo[], marca: NonNullable<TarefaBroll["marca"]>, fontePath?: string): { html: string; duracao_ms: number; fatias: FatiaBroll[] } {
  if (!elementos.length) throw new Error("composicaoDosElementos: sem elementos.");
  let acumulado = 0;
  const fatias: FatiaBroll[] = [];
  const blocos: string[] = [];
  const tweens: string[] = [];
  elementos.forEach((x, i) => {
    const dur = x.fim_ms - x.ini_ms;
    const t0 = acumulado;
    fatias.push({ ini_ms: x.ini_ms, fim_ms: x.fim_ms, src_ini_ms: t0, cobertura: "tela_cheia" });
    const r = elementoDeTela(i, x.elemento, x.rect, x.estilo, t0 / 1000, dur / 1000, undefined, x.sobre_imagem === true, x.fundo_cheio === true);
    blocos.push(r.html);
    tweens.push(...r.tweens);
    acumulado += dur;
  });
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${LARGURA}, height=${ALTURA}" />
<title>elementos</title>
<script src="gsap.min.js"></script>
<style>
  ${fontePath ? `@font-face { font-family: "${marca.fonte}"; src: url("${fontePath}"); font-weight: 400 900; }` : ""}
  ${facesDosCartoes()}
  html, body { margin: 0; background: transparent; }
  #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: transparent; }
${cssDosElementos(marca)}
</style>
</head>
<body style="background: transparent">
<div id="root" data-composition-id="elementos" data-start="0" data-width="${LARGURA}" data-height="${ALTURA}" data-duration="${s3(acumulado)}">
${blocos.join("\n")}
</div>
<script>
  const tl = gsap.timeline({ paused: true });
${tweens.join("\n")}
  window.__timelines["elementos"] = tl;
</script>
</body>
</html>
`;
  return { html, duracao_ms: acumulado, fatias };
}

/** A cadeia que põe cada fatia do MOV de elementos (entrada `entrada`, com alfa) por cima de `de`, em tela cheia; o resultado fica em `para`. */
export function cadeiaDosElementos(fatias: FatiaBroll[], entrada: number, de: string, para: string): string {
  const n = fatias.length;
  const partes = [`[${entrada}:v:0]split=${n}${fatias.map((_, i) => `[t${i}]`).join("")};`];
  fatias.forEach((f, i) => partes.push(`[t${i}]trim=start=${s(f.src_ini_ms)}:end=${s(f.src_ini_ms + (f.fim_ms - f.ini_ms))},setpts=PTS-STARTPTS+${s(f.ini_ms)}/TB[x${i}];`));
  fatias.forEach((f, i) => {
    const a = i === 0 ? de : `d${i - 1}`;
    const b = i === n - 1 ? para : `d${i}`;
    partes.push(`[${a}][x${i}]overlay=0:0:format=auto:enable='between(t,${s(f.ini_ms)},${s(f.fim_ms)})':eof_action=pass[${b}];`);
  });
  return partes.join("");
}

/** Escala do punch-in aceita no render. */
export const ESCALA_ZOOM = { min: 1.02, max: 1.2 } as const;
/** Até 120 zooms por vídeo (90 s com um a cada 0,75 s, bem acima do que o plano faz). */
export const MAX_ZOOMS = 120;

/** Os trechos (tempo do original) que cabem nos primeiros `ms` do vídeo final. */
export function cortarTrechos(trechos: Trecho[], ms: number): Trecho[] {
  const out: Trecho[] = [];
  let falta = ms;
  for (const t of trechos) {
    if (falta <= 0) break;
    const d = Math.min(t.fim_ms - t.ini_ms, falta);
    out.push({ ini_ms: t.ini_ms, fim_ms: t.ini_ms + d });
    falta -= d;
  }
  return out.length ? out : trechos.slice(0, 1);
}

/** Rampa de entrada e de saída de cada zoom (4 quadros a 30 fps): sem corte seco, rápido o bastante para ser ênfase. */
export const RAMPA_ZOOM_MS = 133;

/**
 * O zoompan do plano de movimento: a escala de cada quadro é 1 + a soma, por zoom, de (escala - 1) vezes a rampa de
 * entrada e a de saída (clip de 0 a 1, RAMPA_ZOOM_MS cada), no relógio do vídeo final (`it`, depois do setpts); o zoom
 * `seco` (enquadre do jump cut) é um degrau: vale de ini a fim, sem rampa, e troca no quadro do corte. Os zooms do
 * plano não se sobrepõem; o min(…) segura a soma no máximo aceito se vierem sobrepostos. O crop fica centrado na
 * largura e a 35% da sobra na altura. Determinístico, um quadro por quadro (d=1). null sem zoom válido.
 */
export function filtroDoZoom(zooms: NonNullable<TarefaRender["zooms"]>): string | null {
  const validos = zooms
    .filter((z) => z.fim_ms > z.ini_ms && z.escala >= ESCALA_ZOOM.min && z.escala <= ESCALA_ZOOM.max)
    .slice(0, MAX_ZOOMS)
    .sort((a, b) => a.ini_ms - b.ini_ms);
  if (!validos.length) return null;
  const r = s(RAMPA_ZOOM_MS);
  const termos = validos.map((z) =>
    z.seco
      ? `${(z.escala - 1).toFixed(3)}*gte(it\\,${s(z.ini_ms)})*lt(it\\,${s(z.fim_ms)})`
      : `${(z.escala - 1).toFixed(3)}*clip((it-${s(z.ini_ms)})/${r}\\,0\\,1)*clip((${s(z.fim_ms)}-it)/${r}\\,0\\,1)`,
  );
  const zoom = `min(${ESCALA_ZOOM.max}\\,1+${termos.join("+")})`;
  return `zoompan=z='${zoom}':x='iw/2-iw/zoom/2':y='(ih-ih/zoom)*0.35':d=1:s=${LARGURA}x${ALTURA}:fps=${FPS}`;
}

/** Filtro do visual da capa: só scale, crop, eq e vignette, com números (nada que leia arquivo ou rede). */
export function filtroDaCapaValido(f: unknown): f is string {
  if (typeof f !== "string" || f.length > 300) return false;
  if (!f) return true;
  return f.split(",").every((parte) => /^(scale=\d{1,5}:\d{1,5}|crop=\d{1,5}:\d{1,5}(:\d{1,5}:\d{1,5})?|eq=([a-z]+=-?\d+(\.\d+)?)(:[a-z]+=-?\d+(\.\d+)?)*|vignette=\d+(\.\d+)?)$/.test(parte));
}

export function argumentosCapa(p: { entrada: string; quadro_ms: number; ass: string; fontes: string; saida: string; remoto: boolean; filtro?: string }): string[] {
  const vf = [
    `scale=${LARGURA}:${ALTURA}:force_original_aspect_ratio=increase`, `crop=${LARGURA}:${ALTURA}`, "setsar=1",
    ...(p.filtro && filtroDaCapaValido(p.filtro) ? [p.filtro] : []),
    `ass='${noFiltro(p.ass)}':fontsdir='${noFiltro(p.fontes)}'`,
  ].join(",");
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...(p.remoto ? RELIGAR : []), "-ss", s(p.quadro_ms), "-i", p.entrada, "-frames:v", "1", "-vf", vf, "-q:v", "3", p.saida];
}

/** Segunda passada: só o ganho no áudio (vídeo copiado), com limitador sem ganho automático. */
export function argumentosAjusteDeVolume(entrada: string, saida: string, ganhoDb: number): string[] {
  const g = Math.max(-20, Math.min(20, ganhoDb));
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", entrada, "-c:v", "copy", "-af", `volume=${g.toFixed(2)}dB,alimiter=limit=0.89:level=disabled`, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", saida];
}

export const argumentosMedirLufs = (arquivo: string) => ["-nostdin", "-hide_banner", "-loglevel", "info", "-i", arquivo, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"];

/** Só o áudio, mono 16 kHz, MP3 32 kbps (o que a transcrição precisa, bem menor que o vídeo). */
export function argumentosAudio(entrada: string, saida: string, remoto: boolean): string[] {
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...(remoto ? RELIGAR : []), "-i", entrada, "-vn", "-sn", "-dn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", "-f", "mp3", saida];
}

/** Só os quadros-chave (sem o áudio), para a segunda fase: o mesmo showinfo e a mesma escala da passada junta. */
export function argumentosQuadrosChave(entrada: string, padraoJpg: string, largura: number, remoto: boolean): string[] {
  return [
    "-nostdin", "-hide_banner", "-nostats", "-loglevel", "info", "-y", ...(remoto ? RELIGAR : []),
    "-skip_frame:v", "nokey", "-i", entrada,
    "-an", "-sn", "-dn", "-vf", `showinfo,scale=${largura}:-2`, "-fps_mode", "vfr", "-q:v", "4", padraoJpg,
  ];
}

/** Um quadro JPEG em `ms` (seek antes do -i: só decodifica perto dele), com `largura` px e a altura proporcional. */
export function argumentosQuadro(entrada: string, ms: number, saida: string, largura: number, remoto: boolean): string[] {
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...(remoto ? RELIGAR : []), "-ss", s(ms), "-i", entrada, "-frames:v", "1", "-vf", `scale=${largura}:-2`, "-q:v", "4", saida];
}

/**
 * Áudio e quadros-chave numa passada só: o vídeo é lido uma vez (a extração do áudio já lê tudo) e o decodificador de
 * vídeo só abre os quadros-chave (`-skip_frame nokey`; o iPhone grava um por segundo), que saem em JPEG de `largura`
 * px numerados a partir de 1. O showinfo escreve o tempo de cada um no stderr (por isso loglevel info).
 */
export function argumentosAudioEQuadros(entrada: string, mp3: string, padraoJpg: string, largura: number, remoto: boolean): string[] {
  return [
    "-nostdin", "-hide_banner", "-nostats", "-loglevel", "info", "-y", ...(remoto ? RELIGAR : []),
    "-skip_frame:v", "nokey", "-i", entrada,
    "-vn", "-sn", "-dn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", "-f", "mp3", mp3,
    "-an", "-sn", "-dn", "-vf", `showinfo,scale=${largura}:-2`, "-fps_mode", "vfr", "-q:v", "4", padraoJpg,
  ];
}

/** Tempos (ms) dos quadros que o showinfo viu, na ordem em que saíram (o 1º é o arquivo 1). */
export function lerTemposDoShowinfo(stderr: string): number[] {
  return [...stderr.matchAll(/Parsed_showinfo[^\n]*?\bpts_time:\s*(-?[\d.]+)/g)].map((m) => Math.max(0, Math.round(Number(m[1]) * 1000)));
}

/**
 * Até `n` quadros espalhados entre os que vieram, pulando o começo (1,5 s) e os 300 ms finais. Devolve as posições
 * (0-based) na lista de tempos.
 */
export function escolherQuadrosEspalhados(tempos: number[], n: number, duracaoMs: number): number[] {
  const validos = tempos.map((ms, k) => ({ ms, k })).filter((q) => q.ms >= QUADROS_PULAR_INICIO_MS && q.ms <= duracaoMs - 300);
  if (validos.length <= n) return validos.map((q) => q.k);
  const passo = validos.length / n;
  return Array.from({ length: n }, (_, j) => validos[Math.floor(j * passo + passo / 2)].k);
}

/** Com menos que isto de quadros-chave aproveitáveis (vídeo editado com poucos), completa com seeks. */
const MIN_QUADROS_CHAVE = 4;

/**
 * Tempos dos quadros candidatos: `n` espalhados entre 1,5 s e o fim (menos 0,5 s), no meio de cada fatia. Vídeo curto
 * demais para pular o começo: espalha pelo vídeo todo.
 */
export function temposDosQuadros(duracaoMs: number, n: number): number[] {
  if (n < 1 || duracaoMs <= 0) return [];
  const fim = Math.max(0, duracaoMs - 500);
  const ini = fim - QUADROS_PULAR_INICIO_MS >= 2000 ? QUADROS_PULAR_INICIO_MS : 0;
  const fatia = (fim - ini) / n;
  return Array.from({ length: n }, (_, k) => Math.round(ini + fatia * (k + 0.5)));
}

export const argumentosSilencios = (arquivo: string, ruidoDb = -35, minMs = 400) =>
  ["-nostdin", "-hide_banner", "-nostats", "-i", arquivo, "-vn", "-af", `silencedetect=noise=${ruidoDb}dB:d=${minMs / 1000}`, "-f", "null", "-"];

/** Volume em janelas de `passoMs` (astats por bloco de amostras, no áudio mono 16 kHz). */
export function argumentosEnergia(arquivo: string, passoMs = 20): string[] {
  return ["-nostdin", "-hide_banner", "-nostats", "-i", arquivo, "-vn", "-ac", "1",
    "-af", `aresample=16000,asetnsamples=n=${Math.round((16000 * passoMs) / 1000)}:p=0,astats=metadata=1:reset=1:measure_overall=RMS_level:measure_perchannel=none,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
    "-f", "null", "-"];
}

/** Linhas `lavfi.astats.Overall.RMS_level=X`, uma por janela, em ordem (silêncio digital = -120). */
export function lerEnergia(stderr: string, passoMs: number): { passo_ms: number; db: number[] } {
  const db = [...stderr.matchAll(/lavfi\.astats\.Overall\.RMS_level=(-?[\d.]+|-?inf|nan)/g)].map((m) => {
    const v = Number(m[1]);
    return Number.isFinite(v) ? Math.max(-120, Math.round(v * 10) / 10) : -120;
  });
  return { passo_ms: passoMs, db };
}

export function lerLufs(stderr: string): number | null {
  const m = stderr.match(/"input_i"\s*:\s*"(-?[\d.]+|-inf)"/);
  if (!m || m[1] === "-inf") return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}

/** Duração em segundos da linha "Duration: 00:01:02.34" ou do último "time=" do stderr. */
export function lerDuracao(stderr: string): number | null {
  const d = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const tempos = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const m = d ?? tempos[tempos.length - 1];
  if (!m) return null;
  const v = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Trechos em silêncio da saída do silencedetect. Silêncio aberto no fim fecha em `duracaoMs`. */
export function lerSilencios(stderr: string, duracaoMs?: number): Trecho[] {
  const out: Trecho[] = [];
  let inicio: number | null = null;
  for (const linha of stderr.split("\n")) {
    const a = linha.match(/silence_start:\s*(-?[\d.]+)/);
    if (a) inicio = Math.max(0, Math.round(Number(a[1]) * 1000));
    const b = linha.match(/silence_end:\s*([\d.]+)/);
    if (b && inicio !== null) {
      out.push({ ini_ms: inicio, fim_ms: Math.round(Number(b[1]) * 1000) });
      inicio = null;
    }
  }
  if (inicio !== null && duracaoMs && duracaoMs > inicio) out.push({ ini_ms: inicio, fim_ms: duracaoMs });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Execução

/**
 * Binário do ffmpeg: FFMPEG_PATH; senão o ffmpeg-static do projeto, quando instalado (desenvolvimento: o ffmpeg do
 * Homebrew não tem libass); senão o do PATH (o VPS usa o do sistema, conferido por conferirFfmpeg).
 */
export function binarioFfmpeg(): string {
  const doEnv = process.env.FFMPEG_PATH?.trim();
  if (doEnv) return doEnv;
  try {
    const nome = "ffmpeg-static";
    const estatico = createRequire(path.join(process.cwd(), "package.json"))(nome) as unknown;
    if (typeof estatico === "string" && existsSync(estatico)) return estatico;
  } catch {
    // sem o pacote: fica o do PATH
  }
  return "ffmpeg";
}

export interface AmbienteExecucao {
  /** Binário do ffmpeg (padrão: FFMPEG_PATH ou "ffmpeg" do PATH). */
  ffmpeg?: string;
  /** Pasta das fontes da legenda. */
  fontes: string;
  fetch?: typeof fetch;
  /** Prazo de cada chamada ao ffmpeg. */
  prazoMs?: number;
  /**
   * Retorno parcial (tarefa de áudio com quadros): com ele, o MP3 volta antes e os quadros da capa depois, num segundo
   * retorno com o mesmo id. Sem ele, um retorno só, com tudo.
   */
  parcial?: (r: RetornoMidia) => Promise<void>;
  /** Rodada 18: o comando do HyperFrames (padrão: HYPERFRAMES_CMD ou "hyperframes" do PATH) e o gsap.min.js que a composição usa. */
  hyperframes?: string[];
  gsap?: string;
  /** Prazo do detector de rosto (padrão 4 min; testes). */
  prazoRostoMs?: number;
  /** Rodada 22: o detector de rosto do servidor (só existe quando o /saude declara "rosto"). `null`: não conseguiu. O sinal aborta no prazo. */
  medirRostos?: (arquivo: string, quadrosPorSegundo: number, sinal: AbortSignal) => Promise<RostosMedidos | null>;
}

/** Prazo do detector de rosto no servidor. Passou disso: sem rosto (o site segue sem layout por rosto). */
export const PRAZO_ROSTO_MS = 4 * 60_000;

export async function medirEGuardarRosto(t: TarefaMidia, amb: AmbienteExecucao, pasta: string, arquivo: string): Promise<RostosResumo | null> {
  if (!t.audio?.rosto || !amb.medirRostos) return null;
  const ctl = new AbortController();
  const relogio = setTimeout(() => ctl.abort(), amb.prazoRostoMs ?? PRAZO_ROSTO_MS);
  try {
    const m = await amb.medirRostos(arquivo, t.audio.rosto.quadros_por_segundo, ctl.signal);
    if (!m || ctl.signal.aborted || !lerRostosMedidos(m)) return null;
    const json = path.join(pasta, "rostos.json");
    await fs.writeFile(json, JSON.stringify(m));
    await enviar(amb.fetch ?? fetch, t.audio.rosto.saida_json, json, "application/json");
    return { detector: m.detector, quadros_por_segundo: m.quadros_por_segundo, origem: m.origem, amostras: m.amostras.length, com_rosto: m.amostras.filter((a) => a.rostos.length).length };
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

/** Erro com mensagem para a tela. O stderr do ffmpeg nunca entra (repete o link assinado). */
export class ErroTarefa extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErroTarefa";
  }
}

interface Execucao { codigo: number | null; stderr: string }

function rodar(bin: string, args: string[], prazoMs: number, maxStderr = 256_000): Promise<Execucao> {
  return new Promise((resolve, reject) => {
    const filho = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let estourou = false;
    const relogio = setTimeout(() => { estourou = true; filho.kill("SIGKILL"); }, prazoMs);
    filho.stderr.on("data", (d: Buffer) => { if (stderr.length < maxStderr) stderr += d.toString(); });
    filho.on("error", (e) => {
      clearTimeout(relogio);
      reject((e as NodeJS.ErrnoException).code === "ENOENT" ? new ErroTarefa("O ffmpeg não está instalado no servidor de vídeo.") : e);
    });
    filho.on("close", (codigo) => {
      clearTimeout(relogio);
      if (estourou) reject(new ErroTarefa("O vídeo demorou demais para ficar pronto."));
      else resolve({ codigo, stderr });
    });
  });
}

async function enviar(f: typeof fetch, destino: string, arquivo: string, tipo: string): Promise<number> {
  const corpo = await fs.readFile(arquivo);
  let ultimo = 0;
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const r = await f(destino, { method: "PUT", headers: { "content-type": tipo }, body: corpo }).catch(() => null);
    if (r?.ok) return corpo.byteLength;
    ultimo = r?.status ?? 0;
    await new Promise((ok) => setTimeout(ok, 1000 * (tentativa + 1)));
  }
  throw new ErroTarefa(`Não deu para guardar o arquivo (R2 ${ultimo || "sem resposta"}).`);
}

const semAudio = (stderr: string) => /matches no streams|Stream specifier ':a|does not contain any stream|Output file is empty/i.test(stderr);

/** Gera o MP4 final em `pasta` (render + medição + ajuste de volume se preciso). Devolve o arquivo e o volume. */
export async function renderizarParaArquivo(p: {
  entrada: string; ass: string; trechos: Trecho[]; pasta: string; fontes: string; ffmpeg?: string; prazoMs?: number;
  zooms?: TarefaRender["zooms"]; amostra_ms?: number; threads?: number; enquadre?: TarefaRender["enquadre"]; broll?: { arquivo: string; fatias: FatiaBroll[] }; musica?: { arquivo: string; volume_db: number };
}): Promise<{ arquivo: string; lufs: number | null }> {
  const bin = p.ffmpeg ?? binarioFfmpeg();
  const remoto = ehRemoto(p.entrada);
  const assArq = path.join(p.pasta, "legenda.ass");
  await fs.writeFile(assArq, p.ass, "utf8");
  const saida = path.join(p.pasta, "final.mp4");
  const x = await rodar(bin, argumentosRender({ entrada: p.entrada, ass: assArq, fontes: p.fontes, saida, trechos: p.trechos, remoto, zooms: p.zooms, amostra_ms: p.amostra_ms, threads: p.threads, enquadre: p.enquadre, broll: p.broll, musica: p.musica }), p.prazoMs ?? 15 * 60_000);
  if (x.codigo !== 0) throw new ErroTarefa(semAudio(x.stderr) ? "O vídeo não tem som." : "Não deu para gerar o vídeo.");
  let arquivo = saida;
  let lufs = lerLufs((await rodar(bin, argumentosMedirLufs(saida), 120_000)).stderr);
  // A amostra é só para ver: sem a segunda passada do volume.
  if (p.amostra_ms) return { arquivo, lufs };
  if (lufs !== null && Math.abs(lufs - LUFS_ALVO) > TOLERANCIA_LUFS) {
    const ajustado = path.join(p.pasta, "final-ajustado.mp4");
    if ((await rodar(bin, argumentosAjusteDeVolume(saida, ajustado, LUFS_ALVO - lufs), 120_000)).codigo === 0) {
      arquivo = ajustado;
      lufs = lerLufs((await rodar(bin, argumentosMedirLufs(ajustado), 120_000)).stderr) ?? lufs;
    }
  }
  return { arquivo, lufs };
}

/** Capa JPEG em `pasta`, ou null quando o ffmpeg não conseguiu. */
export async function capaParaArquivo(p: { entrada: string; quadro_ms: number; ass: string; pasta: string; fontes: string; ffmpeg?: string; filtro?: string }): Promise<string | null> {
  const bin = p.ffmpeg ?? binarioFfmpeg();
  const assArq = path.join(p.pasta, "capa.ass");
  await fs.writeFile(assArq, p.ass, "utf8");
  const jpg = path.join(p.pasta, "capa.jpg");
  const c = await rodar(bin, argumentosCapa({ entrada: p.entrada, quadro_ms: p.quadro_ms, ass: assArq, fontes: p.fontes, saida: jpg, remoto: ehRemoto(p.entrada), filtro: p.filtro }), 120_000);
  return c.codigo === 0 ? jpg : null;
}

// ---------- Rodada 18: B-roll com o HyperFrames ----------

/** Foto maior que isto não entra no Chrome do HyperFrames (a composição é de 1080x1920; 1620 de lado maior dá folga ao zoom de 12%). */
const LADO_MAX_IMAGEM = 1620;
const MAX_BYTES_ASSET = 60_000_000;
const EXTENSOES = { imagem: ["jpg", "jpeg", "png", "webp"], video: ["mp4", "mov", "webm"] } as const;

const extensaoDoAsset = (u: string, tipo: "imagem" | "video") => {
  const e = (() => { try { return new URL(u).pathname.split(".").pop()?.toLowerCase() ?? ""; } catch { return ""; } })();
  return (EXTENSOES[tipo] as readonly string[]).includes(e) ? e : tipo === "imagem" ? "jpg" : "mp4";
};

export interface DependenciasBroll {
  baixar: (url: string, destino: string) => Promise<boolean>;
  /** Reduz a foto ao tamanho da composição (e aplica a rotação do celular). */
  normalizarImagem: (origem: string, destino: string) => Promise<boolean>;
  /** Roda o HyperFrames na pasta da composição e grava o MP4 (ou o MOV com transparência, para os elementos) em `saida`. */
  renderizar: (pasta: string, saida: string, formato?: "mp4" | "mov") => Promise<boolean>;
}

/**
 * Rodada 18: do plano ao MP4 curto. Baixa as fontes (só do R2), reduz as fotos, escreve a composição (composicaoDoBroll) e roda o HyperFrames num worker. A fonte que não
 * baixou sai do plano; sem nenhuma fonte, sem o gsap ou com o HyperFrames falhando, devolve null e o render segue sem B-roll.
 */
export async function prepararBroll(b: TarefaBroll, pasta: string, amb: AmbienteExecucao, deps: Partial<DependenciasBroll> = {}): Promise<{ arquivo: string; fatias: FatiaBroll[]; elementos?: { arquivo: string; fatias: FatiaBroll[] } } | null> {
  const f = amb.fetch ?? fetch;
  const dir = path.join(pasta, "broll");
  await fs.mkdir(dir, { recursive: true });
  const gsap = amb.gsap ?? [process.env.GSAP_JS, path.join(path.dirname(amb.fontes), "vendor", "gsap.min.js"), path.join(process.cwd(), "node_modules", "gsap", "dist", "gsap.min.js")].find((c) => !!c && existsSync(c));
  if (!gsap || !existsSync(gsap)) return null;
  await fs.copyFile(gsap, path.join(dir, "gsap.min.js"));
  const bin = amb.ffmpeg ?? binarioFfmpeg();
  const baixar = deps.baixar ?? (async (url, destino) => (await baixarOriginal(f, url, destino, 120_000)) && (await fs.stat(destino)).size <= MAX_BYTES_ASSET);
  const normalizarImagem = deps.normalizarImagem ?? (async (origem, destino) => (await rodar(bin, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", origem, "-vf", `scale='min(${LADO_MAX_IMAGEM},iw)':-2`, "-frames:v", "1", "-q:v", "3", destino], 60_000)).codigo === 0);
  const comando = amb.hyperframes ?? (process.env.HYPERFRAMES_CMD?.trim().split(/\s+/).filter(Boolean) ?? ["hyperframes"]);
  const renderizar = deps.renderizar ?? (async (dirDaComposicao, saida, formato = "mp4") =>
    (await rodar(comando[0], [...comando.slice(1), "render", dirDaComposicao, "--output", saida, "--quality", "looks", "--workers", "1", "--fps", String(FPS), "--format", formato, "--browser-timeout", "120", "--quiet"], amb.prazoMs ?? 15 * 60_000)).codigo === 0);

  const boas: InsercaoBroll[] = [];
  const nomes: string[] = [];
  for (const [i, x] of b.insercoes.entries()) {
    const ext = extensaoDoAsset(x.fonte.url, x.fonte.tipo);
    const bruto = path.join(dir, `bruto-${i}.${ext}`);
    if (!(await baixar(x.fonte.url, bruto))) continue;
    if (x.fonte.tipo === "imagem") {
      const nome = `b${i}.${ext === "png" ? "png" : ext === "webp" ? "webp" : "jpg"}`;
      if (!(await normalizarImagem(bruto, path.join(dir, nome)))) continue;
      boas.push(x);
      nomes.push(nome);
    } else {
      const nome = `b${i}.${ext}`;
      await fs.rename(bruto, path.join(dir, nome));
      boas.push(x);
      nomes.push(nome);
    }
  }
  // A fonte da marca, se o servidor a tem (assets/fonts), vai junto das composições; senão o elemento cai na fonte padrão.
  let fontePath: string | undefined;
  const fonteDaMarca = async (destino: string): Promise<string | undefined> => {
    if (!b.marca) return undefined;
    const base = b.marca.fonte.replace(/ /g, "");
    const arq = [800, 700, 600, 500, 400].map((w) => path.join(amb.fontes, `${base}-${w}.ttf`)).find((c) => existsSync(c));
    if (!arq) return undefined;
    await fs.copyFile(arq, path.join(destino, "marca.ttf"));
    return "marca.ttf";
  };
  let imagens: { arquivo: string; fatias: FatiaBroll[] } | null = null;
  if (boas.length) {
    const { html, fatias } = composicaoDoBroll(boas, nomes, b.marca, fontePath);
    await fs.writeFile(path.join(dir, "index.html"), html, "utf8");
    const saida = path.join(pasta, "broll.mp4");
    if (await renderizar(dir, saida)) {
      const ok = await fs.stat(saida).then((st) => st.size > 0).catch(() => false);
      if (ok) imagens = { arquivo: saida, fatias };
    }
  }
  // Elementos animados: composição própria, com fundo transparente, em MOV (o HyperFrames exporta ProRes 4444 com alfa).
  let elementos: { arquivo: string; fatias: FatiaBroll[] } | undefined;
  if (b.elementos?.length && b.marca) {
    const dirEl = path.join(pasta, "elementos");
    await fs.mkdir(dirEl, { recursive: true });
    await fs.copyFile(path.join(dir, "gsap.min.js"), path.join(dirEl, "gsap.min.js"));
    fontePath = await fonteDaMarca(dirEl);
    for (const f of FONTES_DOS_CARTOES) { const o = path.join(amb.fontes, f.arquivo); if (existsSync(o)) await fs.copyFile(o, path.join(dirEl, f.arquivo)); }
    const { html, fatias } = composicaoDosElementos(b.elementos, b.marca, fontePath);
    await fs.writeFile(path.join(dirEl, "index.html"), html, "utf8");
    const saidaEl = path.join(pasta, "elementos.mov");
    if (await renderizar(dirEl, saidaEl, "mov") && (await fs.stat(saidaEl).then((st) => st.size > 0).catch(() => false))) elementos = { arquivo: saidaEl, fatias };
  }
  if (!imagens && !elementos) return null;
  return { arquivo: imagens?.arquivo ?? "", fatias: imagens?.fatias ?? [], ...(elementos ? { elementos } : {}) };
}

/** O HyperFrames (CLI com versão) e o Chrome dele estão no servidor? Sem os dois, o /saude não declara o recurso "hyperframes". */
export async function conferirHyperframes(
  comando: string[] = ["hyperframes"],
  deps: {
    executar?: (bin: string, args: string[]) => Promise<{ codigo: number | null; saida: string }>;
    /** Render de teste de 1 s: prova que o Chrome sobe de verdade neste ambiente (padrão: uma composição mínima com o gsap do servidor). */
    renderizarTeste?: () => Promise<boolean>;
    gsap?: string;
    fontes?: string;
  } = {},
): Promise<{ ok: boolean; versao: string | null; faltam: string[] }> {
  const executar = deps.executar ?? ((bin: string, args: string[]) => new Promise<{ codigo: number | null; saida: string }>((resolve) => {
    const filho = spawn(bin, args, { stdio: ["ignore", "pipe", "ignore"] });
    let saida = "";
    const relogio = setTimeout(() => filho.kill("SIGKILL"), 30_000);
    filho.stdout.on("data", (d: Buffer) => { saida += d.toString(); });
    filho.on("error", () => { clearTimeout(relogio); resolve({ codigo: null, saida: "" }); });
    filho.on("close", (codigo) => { clearTimeout(relogio); resolve({ codigo, saida }); });
  }));
  const [bin, ...base] = comando;
  const v = await executar(bin, [...base, "--version"]);
  const versao = v.codigo === 0 ? v.saida.trim().split("\n").pop()?.trim() || null : null;
  const faltam: string[] = [];
  if (!versao) faltam.push("hyperframes");
  else {
    const c = await executar(bin, [...base, "browser", "path"]);
    const caminho = c.codigo === 0 ? c.saida.trim().split("\n").pop()?.trim() ?? "" : "";
    if (!caminho || !existsSync(caminho)) faltam.push("chrome");
    else {
      const teste = deps.renderizarTeste ?? (async () => {
        const gsap = deps.gsap ?? [process.env.GSAP_JS, path.join(process.cwd(), "node_modules", "gsap", "dist", "gsap.min.js"), deps.fontes ? path.join(path.dirname(deps.fontes), "vendor", "gsap.min.js") : undefined].find((c) => !!c && existsSync(c));
        if (!gsap) return false;
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), "vozel-hf-teste-"));
        try {
          await fs.copyFile(gsap, path.join(dir, "gsap.min.js"));
          await fs.writeFile(path.join(dir, "index.html"), `<!doctype html><html><head><meta charset="UTF-8"/><script src="gsap.min.js"></script><style>html,body{margin:0;background:#000}#root{width:100%;height:100%}.q{position:absolute;inset:0;background:#fff}</style></head><body><div id="root" data-composition-id="teste" data-start="0" data-width="320" data-height="320" data-duration="1"><div id="q" class="q clip" data-start="0" data-duration="1"></div></div><script>const tl=gsap.timeline({paused:true});tl.fromTo("#q",{opacity:0},{opacity:1,duration:1},0);window.__timelines["teste"]=tl;</script></body></html>`, "utf8");
        const r = await rodar(bin, [...base, "render", dir, "--output", path.join(dir, "teste.mp4"), "--quality", "draft", "--workers", "1", "--fps", "30", "--format", "mp4", "--quiet"], 90_000).catch(() => ({ codigo: 1 }));
        return r.codigo === 0 && (await fs.stat(path.join(dir, "teste.mp4")).then((st) => st.size > 0).catch(() => false));
      } finally {
          await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
        }
      });
      if (!(await teste())) faltam.push("render");
    }
  }
  return { ok: !faltam.length, versao, faltam };
}

async function executarRender(t: TarefaMidia, amb: AmbienteExecucao, pasta: string): Promise<NonNullable<RetornoMidia["render"]>> {
  const r = t.render!;
  const f = amb.fetch ?? fetch;
  // Rodada 18: o B-roll primeiro (o HyperFrames gera o MP4 curto); se não deu, o vídeo sai como o de hoje (broll: 0), nunca com erro por causa dele.
  const broll = r.broll ? await prepararBroll(r.broll, pasta, amb).catch(() => null) : null;
  // Rodada 22: a trilha desce do R2 para o disco; se não baixar, o vídeo sai sem ela (nunca com erro por causa dela).
  let musica: { arquivo: string; volume_db: number } | undefined;
  if (r.musica) {
    const arquivoMusica = path.join(pasta, "musica.mp3");
    if (await baixarOriginal(f, r.musica.url, arquivoMusica, 120_000)) musica = { arquivo: arquivoMusica, volume_db: r.musica.volume_db };
  }
  const { arquivo, lufs } = await renderizarParaArquivo({ entrada: t.entrada, ass: r.ass, trechos: r.trechos, pasta, fontes: amb.fontes, ffmpeg: amb.ffmpeg, prazoMs: amb.prazoMs, zooms: r.zooms, amostra_ms: r.amostra_ms, ...(r.enquadre ? { enquadre: r.enquadre } : {}), ...(broll ? { broll } : {}), ...(musica ? { musica } : {}) });
  let capa = false;
  if (r.capa && !r.amostra_ms) {
    const jpg = await capaParaArquivo({ entrada: t.entrada, quadro_ms: r.capa.quadro_ms, ass: r.capa.ass, pasta, fontes: amb.fontes, ffmpeg: amb.ffmpeg, filtro: r.capa.filtro });
    // Sem capa o Reels ainda sai (a rede usa o primeiro quadro).
    if (jpg) capa = (await enviar(f, r.capa.saida, jpg, "image/jpeg").catch(() => 0)) > 0;
  }
  const bytes = await enviar(f, r.saida_mp4, arquivo, "video/mp4");
  const duracao_ms = Math.min(r.trechos.reduce((soma, x) => soma + x.fim_ms - x.ini_ms, 0), r.amostra_ms ?? MAX_DURACAO_FINAL_MS);
  return { bytes, lufs, duracao_ms, capa, ...(r.broll ? { broll: broll ? broll.fatias.filter((f) => !r.amostra_ms || f.ini_ms < r.amostra_ms).length : 0 } : {}) };
}

/** Baixa o original para o disco (a segunda fase lê os quadros daqui: 6 s contra 11 s lendo do R2, medido no VPS). */
async function baixarOriginal(f: typeof fetch, url: string, destino: string, prazoMs: number): Promise<boolean> {
  try {
    const r = await f(url, { signal: AbortSignal.timeout(prazoMs) });
    if (!r.ok || !r.body) return false;
    await pipeline(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream), createWriteStream(destino));
    return true;
  } catch {
    return false;
  }
}

/**
 * Áudio em duas fases: 1) só o áudio (~2 s de ffmpeg no VPS), silêncios, energia e o MP3 no R2, e o retorno parcial
 * (o site já transcreve); ao mesmo tempo, o original desce para o disco; 2) os quadros-chave do arquivo local e o
 * retorno final com eles. Sem arquivo local (download falhou), lê do R2 como antes.
 */
async function executarAudioEmFases(t: TarefaMidia, amb: AmbienteExecucao, pasta: string, base: Omit<RetornoMidia, "ok" | "ms">, inicio: number): Promise<NonNullable<RetornoMidia["audio"]>> {
  const bin = amb.ffmpeg ?? binarioFfmpeg();
  const mp3 = path.join(pasta, "audio.mp3");
  const q = t.audio!.quadros!;
  const remoto = ehRemoto(t.entrada);
  const prazo = amb.prazoMs ?? 10 * 60_000;
  const f = amb.fetch ?? fetch;
  const local = path.join(pasta, "original");
  const download = remoto ? baixarOriginal(f, t.entrada, local, prazo) : Promise.resolve(false);
  const x = await rodar(bin, argumentosAudio(t.entrada, mp3, remoto), prazo);
  if (x.codigo !== 0) throw new ErroTarefa(semAudio(x.stderr) ? "O vídeo não tem som." : "Não deu para ler o áudio do vídeo.");
  const tamanho = (await fs.stat(mp3).catch(() => null))?.size ?? 0;
  if (!tamanho) throw new ErroTarefa("O vídeo não tem som.");
  const [sil, ene] = await Promise.all([
    rodar(bin, argumentosSilencios(mp3), 120_000),
    rodar(bin, argumentosEnergia(mp3), 180_000, 8_000_000).catch(() => null),
  ]);
  const duracao_s = lerDuracao(sil.stderr) ?? (tamanho * 8) / 32_000;
  const silencios = sil.codigo === 0 ? lerSilencios(sil.stderr, Math.round(duracao_s * 1000)) : [];
  const energia = ene?.codigo === 0 ? lerEnergia(ene.stderr, 20) : null;
  const bytes = await enviar(f, t.audio!.saida_mp3, mp3, "audio/mpeg");
  const audio = { bytes, duracao_s, silencios, energia: energia?.db.length ? energia : null };
  // Retorno parcial sem esperar: os quadros começam já.
  const aviso = amb.parcial!({ ...base, ok: true, ms: Date.now() - inicio, audio: { ...audio, quadros: [], fase: "audio" } }).catch(() => {});
  const entradaQuadros = (await download) ? local : t.entrada;
  const tq = { ...t, entrada: entradaQuadros };
  let quadros: { i: number; ms: number }[] = [];
  try {
    const k = await rodar(bin, argumentosQuadrosChave(entradaQuadros, path.join(pasta, "k%04d.jpg"), q.largura, ehRemoto(entradaQuadros)), prazo, 4_000_000);
    quadros = k.codigo === 0 ? await enviarQuadros(tq, bin, amb, pasta, lerTemposDoShowinfo(k.stderr), Math.round(duracao_s * 1000)) : [];
  } catch {
    quadros = [];
  }
  await aviso;
  if (!t.audio!.rosto) return { ...audio, quadros, fase: "quadros" };
  // Rodada 22: o rosto vem depois, em retorno próprio: a capa e a edição não esperam o detector.
  if (!amb.medirRostos) return { ...audio, quadros, fase: "quadros", rosto_falhou: true };
  await amb.parcial!({ ...base, ok: true, ms: Date.now() - inicio, audio: { ...audio, quadros, fase: "quadros" } }).catch(() => {});
  const rostos = await medirEGuardarRosto(t, amb, pasta, entradaQuadros);
  return { ...audio, quadros: [], fase: "rosto", ...(rostos ? { rostos } : { rosto_falhou: true as const }) };
}

async function executarAudio(t: TarefaMidia, amb: AmbienteExecucao, pasta: string): Promise<NonNullable<RetornoMidia["audio"]>> {
  const bin = amb.ffmpeg ?? binarioFfmpeg();
  const mp3 = path.join(pasta, "audio.mp3");
  const q = t.audio!.quadros;
  const remoto = ehRemoto(t.entrada);
  const prazo = amb.prazoMs ?? 10 * 60_000;
  // Com quadros: áudio e quadros-chave na mesma leitura do vídeo. 10 min com um quadro-chave por segundo = 600
  // linhas do showinfo no stderr.
  const x = q
    ? await rodar(bin, argumentosAudioEQuadros(t.entrada, mp3, path.join(pasta, "k%04d.jpg"), q.largura, remoto), prazo, 4_000_000)
    : await rodar(bin, argumentosAudio(t.entrada, mp3, remoto), prazo);
  if (x.codigo !== 0) throw new ErroTarefa(semAudio(x.stderr) ? "O vídeo não tem som." : "Não deu para ler o áudio do vídeo.");
  const tamanho = (await fs.stat(mp3).catch(() => null))?.size ?? 0;
  if (!tamanho) throw new ErroTarefa("O vídeo não tem som.");
  // 10 min em janelas de 20 ms = 30 mil linhas de ~60 bytes no stderr.
  const [sil, ene] = await Promise.all([
    rodar(bin, argumentosSilencios(mp3), 120_000),
    rodar(bin, argumentosEnergia(mp3), 180_000, 8_000_000).catch(() => null),
  ]);
  const duracao_s = lerDuracao(sil.stderr) ?? (tamanho * 8) / 32_000;
  const silencios = sil.codigo === 0 ? lerSilencios(sil.stderr, Math.round(duracao_s * 1000)) : [];
  const energia = ene?.codigo === 0 ? lerEnergia(ene.stderr, 20) : null;
  const [bytes, quadros] = await Promise.all([
    enviar(amb.fetch ?? fetch, t.audio!.saida_mp3, mp3, "audio/mpeg"),
    q ? enviarQuadros(t, bin, amb, pasta, lerTemposDoShowinfo(x.stderr), Math.round(duracao_s * 1000)) : Promise.resolve(undefined),
  ]);
  const pediuRosto = !!t.audio!.rosto;
  const rostos = pediuRosto ? await medirEGuardarRosto(t, amb, pasta, t.entrada) : null;
  return { bytes, duracao_s, silencios, energia: energia?.db.length ? energia : null, ...(quadros ? { quadros } : {}), ...(rostos ? { rostos } : pediuRosto ? { rosto_falhou: true as const } : {}) };
}

/**
 * Grava os quadros da capa: os quadros-chave espalhados que a passada do áudio já tirou; com poucos (vídeo com
 * quadro-chave raro), os que faltam saem por seek no original.
 */
async function enviarQuadros(t: TarefaMidia, bin: string, amb: AmbienteExecucao, pasta: string, tempos: number[], duracaoMs: number): Promise<{ i: number; ms: number }[]> {
  const { saidas } = t.audio!.quadros!;
  const f = amb.fetch ?? fetch;
  const escolhidos = escolherQuadrosEspalhados(tempos, saidas.length, duracaoMs);
  if (escolhidos.length < MIN_QUADROS_CHAVE) return extrairQuadros(t, bin, amb, pasta, duracaoMs);
  const feitos = await Promise.all(escolhidos.map(async (k, i) => {
    const jpg = path.join(pasta, `k${String(k + 1).padStart(4, "0")}.jpg`);
    if (!(await fs.stat(jpg).catch(() => null))?.size) return null;
    return (await enviar(f, saidas[i], jpg, "image/jpeg").catch(() => 0)) ? { i, ms: tempos[k] } : null;
  }));
  return feitos.filter((x): x is { i: number; ms: number } => !!x);
}

/** Quadros candidatos à capa, 3 por vez (cada um é um seek no original). Quadro que falha fica de fora. */
async function extrairQuadros(t: TarefaMidia, bin: string, amb: AmbienteExecucao, pasta: string, duracaoMs: number): Promise<{ i: number; ms: number }[]> {
  const { saidas, largura } = t.audio!.quadros!;
  const tempos = temposDosQuadros(duracaoMs, saidas.length);
  const feitos: { i: number; ms: number }[] = [];
  const f = amb.fetch ?? fetch;
  let proximo = 0;
  const trabalhar = async () => {
    while (proximo < tempos.length) {
      const i = proximo++;
      const jpg = path.join(pasta, `quadro-${i}.jpg`);
      const r = await rodar(bin, argumentosQuadro(t.entrada, tempos[i], jpg, largura, ehRemoto(t.entrada)), 60_000).catch(() => null);
      if (r?.codigo !== 0 || !(await fs.stat(jpg).catch(() => null))?.size) continue;
      if (await enviar(f, saidas[i], jpg, "image/jpeg").catch(() => 0)) feitos.push({ i, ms: tempos[i] });
    }
  };
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
  return feitos.sort((a, b) => a.i - b.i);
}

/**
 * Executa a tarefa numa pasta temporária própria (apagada no fim) e devolve o retorno, com erro ou sem. Nunca lança:
 * o erro vira { ok: false, erro } com uma mensagem para a tela.
 */
export async function executarTarefa(t: TarefaMidia, amb: AmbienteExecucao): Promise<RetornoMidia> {
  const inicio = Date.now();
  const base = { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket };
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), `vozel-${t.tipo}-${randomUUID().slice(0, 8)}-`));
  try {
    if (t.tipo === "render") {
      const render = await executarRender(t, amb, pasta);
      return { ...base, ok: true, ms: Date.now() - inicio, render };
    }
    const audio = t.audio?.quadros && amb.parcial ? await executarAudioEmFases(t, amb, pasta, base, inicio) : await executarAudio(t, amb, pasta);
    return { ...base, ok: true, ms: Date.now() - inicio, audio };
  } catch (e) {
    const erro = e instanceof ErroTarefa ? e.message : t.tipo === "render" ? "Não deu para gerar o vídeo." : "Não deu para ler o áudio do vídeo.";
    return { ...base, ok: false, erro, ms: Date.now() - inicio };
  } finally {
    await fs.rm(pasta, { recursive: true, force: true }).catch(() => {});
  }
}

/** O ffmpeg tem o que o render precisa? (libass para a legenda, loudnorm para o volume, x264 e AAC.) */
export async function conferirFfmpeg(bin = binarioFfmpeg()): Promise<{ ok: boolean; versao: string | null; faltam: string[] }> {
  const saida = async (args: string[]) => new Promise<string>((resolve) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    p.stdout.on("data", (d: Buffer) => { out += d.toString(); });
    p.on("error", () => resolve(""));
    p.on("close", () => resolve(out));
  });
  const [versao, filtros, codificadores] = await Promise.all([saida(["-hide_banner", "-version"]), saida(["-hide_banner", "-filters"]), saida(["-hide_banner", "-encoders"])]);
  const faltam = [
    [/\sass\s/, "ass (libass)"], [/\sloudnorm\s/, "loudnorm"], [/\ssilencedetect\s/, "silencedetect"],
    [/\slibx264\s/, "libx264"], [/\saac\s/, "aac"], [/\slibmp3lame\s/, "libmp3lame"], [/\szoompan\s/, "zoompan"],
  ].filter(([re]) => !(re as RegExp).test(`${filtros}\n${codificadores}`)).map(([, nome]) => nome as string);
  return { ok: !!versao && !faltam.length, versao: versao.split("\n")[0]?.trim() || null, faltam };
}
