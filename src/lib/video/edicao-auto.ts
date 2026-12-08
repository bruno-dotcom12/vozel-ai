// Edição automática (Rodada 7): da transcrição com tempo por palavra à primeira EdicaoVideo (versão 1) que o
// founder revisa na tela. Síncrona e sem rede: a Forja chama no /pronto logo depois da transcrição, com os
// silêncios do ffmpeg (detectarSilencios) quando houver. Cortes em cortes.ts, gancho em gancho.ts, legenda em
// legenda.ts.
import {
  DURACAO_ALVO_LIMITES_S,
  DURACAO_ALVO_PADRAO_S,
  ESTILO_LEGENDA_PADRAO,
  edicaoVideoSchema,
  duracaoFinalMs,
  type EdicaoVideo,
  type Transcricao,
} from "./contrato";
import { cortarAutomatico, type Silencio } from "./cortes";
import { escolherEstiloEdicao, PRESETS_EDICAO, type EntradaDoEstilo } from "./estilos-edicao";
import { aplicarRitmo } from "./ritmo";
import { opcoesDoKit } from "./kit-marca-integracao";
import type { KitMarcaVideo } from "./kit-marca";
import { fimDoGancho, ganchoDaEdicao, sugestoesDoNicho, tituloDaCapa, tituloNaFala, trechoSeSustenta, type RoteiroParaEdicao } from "./gancho";

/** Palavras por bloco de legenda no começo (o founder troca de 2 a 4). */
export const PALAVRAS_POR_BLOCO_PADRAO = 3;
/** Fonte quando a marca não tem uma (a mesma família padrão do render dos posts). */
export const FONTE_PADRAO = "Inter";
const COR_PADRAO = "#FFD43B";

export interface OpcoesEdicaoAutomatica {
  duracao_s: number;
  roteiro?: RoteiroParaEdicao | null;
  marca: { cor: string; fonte: string };
  silencios?: Silencio[];
  /** Volume do áudio (medirEnergia): encosta os cortes no ponto mais quieto. Opcional. */
  energia?: { passo_ms: number; db: number[] } | null;
  duracao_alvo_s?: number;
  /**
   * Rodada 14B: o Reels viral que originou o roteiro (leitura do vídeo e DNA), o nicho (reserva) e a fonte de título
   * própria da marca: escolhem o estilo de edição (ritmo, legenda, movimento, gancho). `estilo: false` desliga (a
   * edição sai como antes da 14B, para medir antes x depois).
   */
  viral?: EntradaDoEstilo["viral"];
  nicho?: string | null;
  fonte_marca?: string | null;
  estilo?: boolean;
  /** Kit de marca (só com VIDEO_KIT_MARCA=1; ausente ou null: a edição de sempre, idêntica à aprovada). Substitui a marca padrão, o preset do nicho e traz a receita recomendada. */
  kit?: KitMarcaVideo | null;
}

const corValida = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c.toUpperCase() : /^#[0-9a-fA-F]{3}$/.test(c) ? `#${[...c.slice(1)].map((x) => x + x).join("")}`.toUpperCase() : COR_PADRAO);

export function edicaoAutomatica(t: Transcricao, opEntrada: OpcoesEdicaoAutomatica): EdicaoVideo {
  const kit = opEntrada.kit ? opcoesDoKit(opEntrada.kit) : null;
  const op: OpcoesEdicaoAutomatica = kit ? { ...opEntrada, marca: kit.marca, nicho: null, fonte_marca: kit.fonte_marca } : opEntrada;
  const duracaoMs = Math.max(1, Math.round(op.duracao_s * 1000));
  // Palavra além do fim do vídeo (arredondamento do provedor) é trazida para dentro.
  const palavras = t.palavras
    .filter((p) => p.ini_ms < duracaoMs)
    .map((p) => ({ ...p, fim_ms: Math.min(Math.max(p.fim_ms, p.ini_ms), duracaoMs) }));
  const cortado = cortarAutomatico(palavras, { duracaoMs, gancho: op.roteiro?.gancho, silencios: op.silencios, energia: op.energia, idioma: t.idioma });
  const removidas = cortado.removidas;
  const estilo = op.estilo === false ? null : escolherEstiloEdicao({ viral: op.viral, nicho: op.nicho, fonte_marca: op.fonte_marca, ...(kit ? { preset: kit.preset } : {}) });
  // O ritmo do estilo aperta ou solta as pausas que os cortes deixaram (só silêncio, nunca palavra): o corte encosta no
  // ponto mais quieto da pausa, com folga das duas palavras, pelo mesmo áudio medido dos cortes.
  const noRitmo = estilo ? aplicarRitmo(cortado.trechos, palavras, estilo.ritmo, { energia: op.energia, silencios: op.silencios }, { enquadreNoCorte: estilo.movimento !== "nenhum" }).trechos : cortado.trechos;
  const trechos = comPisoDeDuracao(noRitmo, duracaoMs, palavras);
  const mantidas = palavras.filter((_, i) => !removidas.has(i));
  const finalMs = trechos.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
  const alvo = Math.round(op.duracao_alvo_s ?? DURACAO_ALVO_PADRAO_S.max);
  // Sem roteiro, o trecho da fala só vira gancho se se sustentar sozinho na tela; senão fica vazio e a tela pede
  // "Escreva o gancho" com sugestões (as do radar do nicho entram depois, em aplicarGanchoPelaIa).
  // Com roteiro, o gancho dito (do roteiro ou o que o founder falou no lugar); gancho que veio só da fala passa pela
  // trava: se não se sustenta, fica vazio e a tela pede "Escreva o gancho".
  const escolhido = ganchoDaEdicao(mantidas, op.roteiro);
  const pedir = escolhido.fonte === "fala" && !trechoSeSustenta(escolhido.texto).ok;
  const gancho = pedir ? "" : escolhido.texto;
  // Capa (P2): o título do roteiro quando ele aparece na fala (decisão do Bruno, 01/10: a capa nunca promete uma frase
  // que o vídeo não tem); senão, e sem roteiro, o gancho da tela.
  const titulo = op.roteiro?.titulo?.trim() ? tituloDaCapa(op.roteiro.titulo) : "";
  const textoDaCapa = titulo && tituloNaFala(titulo, mantidas) ? titulo : gancho;
  const edicao: EdicaoVideo = {
    versao: 1,
    trechos: trechos.slice(0, 400),
    gancho_tela: { texto: gancho.slice(0, 90), ini_ms: 0, fim_ms: fimDoGancho(finalMs), ...(pedir ? { sugestoes: sugestoesDoNicho(null) } : {}) },
    legenda: {
      estilo: estilo ? PRESETS_EDICAO[estilo.id].legenda.estilo : ESTILO_LEGENDA_PADRAO,
      cor_destaque: corValida(op.marca.cor),
      fonte: (op.marca.fonte || FONTE_PADRAO).trim().slice(0, 80) || FONTE_PADRAO,
      palavras_por_bloco: estilo ? PRESETS_EDICAO[estilo.id].legenda.palavras_por_bloco : PALAVRAS_POR_BLOCO_PADRAO,
      correcoes: [],
      ...(kit ? { receita: kit.receita.id } : {}),
    },
    duracao_alvo_s: Math.min(DURACAO_ALVO_LIMITES_S.max, Math.max(DURACAO_ALVO_LIMITES_S.min, alvo)),
    // Capa: meio segundo depois do começo do vídeo final (o founder já está falando o gancho).
    capa: { quadro_ms: Math.min((trechos[0]?.ini_ms ?? 0) + 500, Math.max(0, duracaoMs - 1)), texto: textoDaCapa.slice(0, 90) },
    aparar: { inicio_ms: 0, fim_ms: duracaoMs },
    ...(estilo ? { estilo_edicao: estilo } : {}),
  };
  return edicaoVideoSchema.parse(edicao);
}

/**
 * Piso de duração: a edição não deixa o vídeo abaixo de 15 s (o mínimo do Reels) só por tirar a imagem sem fala depois
 * da última palavra ou antes da primeira (banca de 30/09: vídeo de produto de 15 s virou 8,6 s e perdeu o produto na
 * mão). Estende o fim do último trecho e, se ainda faltar, o começo do primeiro, só por imagem SEM fala (nunca traz de
 * volta saudação, hesitação ou recomeço cortados) e sem passar do original.
 */
export function comPisoDeDuracao(
  trechos: { ini_ms: number; fim_ms: number }[],
  duracaoMs: number,
  palavras: { ini_ms: number; fim_ms: number }[] = [],
  pisoMs = DURACAO_ALVO_LIMITES_S.min * 1000,
) {
  if (!trechos.length) return trechos;
  const out = trechos.map((t) => ({ ...t }));
  let falta = pisoMs - out.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
  if (falta <= 0) return out;
  const ultimo = out[out.length - 1];
  // A primeira palavra que ainda não acabou quando o trecho termina (a que o encosta também conta).
  const proximaFala = palavras.find((p) => p.fim_ms > ultimo.fim_ms)?.ini_ms ?? duracaoMs;
  const fim = Math.max(ultimo.fim_ms, Math.min(duracaoMs, proximaFala, ultimo.fim_ms + falta));
  if (fim > ultimo.fim_ms) {
    falta -= fim - ultimo.fim_ms;
    ultimo.fim_ms = fim;
  }
  const primeiro = out[0];
  // A última palavra que começa antes do trecho (mesmo que encoste nele).
  const falaAntes = [...palavras].reverse().find((p) => p.ini_ms < primeiro.ini_ms)?.fim_ms ?? 0;
  if (falta > 0) primeiro.ini_ms = Math.min(primeiro.ini_ms, Math.max(0, falaAntes, primeiro.ini_ms - falta));
  return out;
}

/** Resumo do que a edição tirou, para a tela ("Tiramos 7 hesitações, 1 frase regravada e 12 s de silêncio"). */
export function resumoDosCortes(t: Transcricao, op: Pick<OpcoesEdicaoAutomatica, "duracao_s" | "roteiro" | "silencios" | "energia">) {
  const duracaoMs = Math.round(op.duracao_s * 1000);
  const r = cortarAutomatico(t.palavras, { duracaoMs, gancho: op.roteiro?.gancho, silencios: op.silencios, energia: op.energia, idioma: t.idioma });
  const conta = { hesitacao: 0, repeticao: 0, retake: 0, antes_do_gancho: 0 };
  for (const m of r.removidas.values()) conta[m]++;
  const final = r.trechos.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
  return { palavras: conta, segundos_cortados: Math.round((duracaoMs - final) / 100) / 10, duracao_final_s: Math.round(final / 100) / 10 };
}

/** Aviso da duração ("O vídeo ficou com 58 s; o alvo é 30 a 45 s."); null quando está no alvo. */
export function avisoDeDuracao(edicao: Pick<EdicaoVideo, "trechos" | "aparar" | "duracao_alvo_s">): string | null {
  const s = Math.round(duracaoFinalMs(edicao) / 1000);
  const alvo = edicao.duracao_alvo_s;
  const min = Math.min(DURACAO_ALVO_PADRAO_S.min, alvo);
  if (s > alvo + 5) return `O vídeo ficou com ${s} s; o alvo é ${min} a ${alvo} s. Apare o começo ou o fim, ou tire um trecho.`;
  if (s < DURACAO_ALVO_LIMITES_S.min) return `O vídeo ficou com ${s} s; o Reels funciona melhor a partir de ${DURACAO_ALVO_LIMITES_S.min} s.`;
  return null;
}
