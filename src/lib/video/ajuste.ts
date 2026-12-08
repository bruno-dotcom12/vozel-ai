// "Pedir ajuste" do vídeo por voz ou texto (Rodada 7). O founder fala ou escreve ("corta a parte do preço",
// "legenda amarela", "deixa com 30 segundos"); a IA (Lente, ajuste-ia.ts) traduz em operações; aqui elas são
// validadas e aplicadas na EdicaoVideo, sem salvar: a tela mostra a proposta com o resumo e Desfazer e salva pelo PUT
// /edicao de sempre. Só o que está no contrato vira operação; o resto volta como "isso ainda não dá".
// Rota: POST /api/conta/videos/{id}/ajuste. Puro (sem servidor): a tela, a IA e os testes importam daqui.
import { z } from "zod";

import {
  DURACAO_ALVO_LIMITES_S,
  duracaoFinalMs,
  edicaoVideoSchema,
  ESTILOS_LEGENDA,
  IDS_ESTILO_EDICAO,
  NIVEIS_MOVIMENTO,
  NIVEIS_RITMO,
  TAMANHOS_LEGENDA,
  trechosFinais,
  type EdicaoVideo,
  type Trecho,
  type Transcricao,
} from "./contrato";
import { estiloPadrao, PRESETS_EDICAO, trocarPreset } from "./estilos-edicao";
import { limparGancho, MAX_CARACTERES_GANCHO } from "./gancho";
import { IDS_DE_RECEITA_DE_LEGENDA } from "./legenda-catalogo-ids";
import { TAMANHOS_DA_TELA, trocarReceita, trocarTamanho } from "./legenda-escolha";
import { faixaPorId } from "./musica-escolha";
import { aplicarRitmo } from "./ritmo";

// ---------------------------------------------------------------------------------------------------------------
// Contrato

const ms = z.number().int().min(0);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor em #RRGGBB.");

/** Tempos sempre no relógio do vídeo ORIGINAL (o mesmo da transcrição e dos trechos). */
export const operacaoSchema = z.discriminatedUnion("tipo", [
  /** Tira do vídeo final o que está entre ini_ms e fim_ms. */
  z.object({ tipo: z.literal("cortar"), ini_ms: ms, fim_ms: ms }),
  /** Devolve ao vídeo final um trecho que tinha sido cortado. */
  z.object({ tipo: z.literal("devolver"), ini_ms: ms, fim_ms: ms }),
  /** Onde o vídeo começa e termina. */
  z.object({ tipo: z.literal("aparar"), inicio_ms: ms, fim_ms: ms }),
  z.object({ tipo: z.literal("gancho"), texto: z.string().trim().min(1).max(200) }),
  z.object({ tipo: z.literal("legenda_estilo"), estilo: z.enum(ESTILOS_LEGENDA) }),
  z.object({ tipo: z.literal("legenda_cor"), cor: hex }),
  z.object({ tipo: z.literal("palavras_por_bloco"), n: z.number().int().min(2).max(4) }),
  /** `indice` em transcricao.palavras; texto "" tira a palavra da legenda. */
  z.object({ tipo: z.literal("corrigir_palavra"), indice: z.number().int().min(0), texto: z.string().trim().max(40) }),
  z.object({ tipo: z.literal("capa"), quadro_ms: ms }),
  z.object({ tipo: z.literal("duracao_alvo"), s: z.number().int().min(DURACAO_ALVO_LIMITES_S.min).max(DURACAO_ALVO_LIMITES_S.max) }),
  // Rodada 14B: os eixos do estilo de edição.
  /** Ritmo: pausas mais curtas (rápido) ou com mais respiro (calmo); só silêncio sai ou volta. */
  z.object({ tipo: z.literal("ritmo"), nivel: z.enum(NIVEIS_RITMO) }),
  /** Zoom de ênfase automático: nenhum, suave (1,08x) ou forte (1,14x). */
  z.object({ tipo: z.literal("movimento"), nivel: z.enum(NIVEIS_MOVIMENTO) }),
  z.object({ tipo: z.literal("legenda_tamanho"), nivel: z.enum(TAMANHOS_LEGENDA) }),
  /** Troca o estilo inteiro (ritmo, movimento e legenda do preset; o gancho do viral fica). */
  z.object({ tipo: z.literal("estilo_edicao"), id: z.enum(IDS_ESTILO_EDICAO) }),
  /** Onde o gancho escrito fica: no alto ou no meio da tela. */
  z.object({ tipo: z.literal("gancho_posicao"), posicao: z.enum(["topo", "centro"]) }),
  // Banca 14: as escolhas da tela de edição, também por voz.
  /** O jeito (receita) da legenda; "nenhuma" volta ao estilo simples. */
  z.object({ tipo: z.literal("legenda_receita"), id: z.enum([...IDS_DE_RECEITA_DE_LEGENDA, "nenhuma"]) }),
  /** O tamanho da legenda da receita: P, M, G ou GG (vale para o vídeo todo). */
  z.object({ tipo: z.literal("legenda_tamanho_tela"), tamanho: z.enum(TAMANHOS_DA_TELA.map((t) => t.id) as ["P", "M", "G", "GG"]) }),
  /** Liga ou desliga a música de fundo e, se pedir, escolhe a faixa (id do banco licenciado). */
  z.object({ tipo: z.literal("musica"), ativa: z.boolean(), faixa: z.string().trim().min(1).max(40).optional() }),
  /** Liga ou desliga o som de teclado (separado da música). */
  z.object({ tipo: z.literal("tique_teclado"), ativo: z.boolean() }),
]);
export type Operacao = z.infer<typeof operacaoSchema>;
export type TipoOperacao = Operacao["tipo"];
export const TIPOS_OPERACAO: TipoOperacao[] = [
  "cortar", "devolver", "aparar", "gancho", "legenda_estilo", "legenda_cor", "palavras_por_bloco", "corrigir_palavra", "capa", "duracao_alvo",
  "ritmo", "movimento", "legenda_tamanho", "estilo_edicao", "gancho_posicao", "legenda_receita", "legenda_tamanho_tela", "musica", "tique_teclado",
];
/** Até 12 operações por pedido. */
export const MAX_OPERACOES = 12;

/**
 * POST /api/conta/videos/{id}/ajuste: { texto } (a voz já transcrita pelo Gravador) ou { gravacao_id } (áudio enviado
 * por /api/conta/gravacoes com alimentar_memoria=false). A proposta parte da edição SALVA: `versao` é a que a tela
 * salvou por último (409 versao_antiga se não for a do servidor). `edicao` (opcional) manda a da tela no lugar da
 * salva.
 */
export const ajustePedidoSchema = z
  .object({
    texto: z.string().trim().min(2).max(1000).optional(),
    gravacao_id: z.uuid().optional(),
    /**
     * O founder tocou uma opção da pergunta: o pedido de antes, a pergunta e a opção. O servidor junta os três
     * (pedidoComEscolha, da Lente): sozinha, "As duas" não diz duas de quê.
     */
    escolha: z
      .object({
        pedido: z.string().trim().min(2).max(1000),
        pergunta: z.object({ texto: z.string().trim().min(1).max(300), opcoes: z.array(z.string().trim().max(120)).max(6) }),
        opcao: z.string().trim().min(1).max(120),
      })
      .strict()
      .optional(),
    versao: z.number().int().min(1).optional(),
    edicao: edicaoVideoSchema.optional(),
  })
  .strict()
  .refine((p) => [p.texto, p.gravacao_id, p.escolha].filter(Boolean).length === 1, "Mande o pedido em texto, em áudio ou a opção escolhida, um de cada vez.");
export type AjustePedido = z.infer<typeof ajustePedidoSchema>;

export interface AjusteResposta {
  /** As operações que valeram (as recusadas ficam de fora e entram no resumo). */
  operacoes: Operacao[];
  /** Uma frase por mudança, para a tela: "Tirei 4 s, de 0:12 a 0:16". Vazio quando nada mudou. */
  resumo: string[];
  /** A proposta: a edição com as operações aplicadas. NÃO salva; a tela salva pelo PUT /edicao. */
  edicao: EdicaoVideo;
  /** Pedido ambíguo: a tela pergunta e manda a escolha como um pedido novo em texto. */
  pergunta?: { texto: string; opcoes: string[] };
  /**
   * Pedido fora do que dá para fazer (zoom, música, imagem por cima): frase curta e calma para a tela, com
   * operacoes: [] e sem pergunta. Ex.: "Zoom ainda não dá. Dá para cortar, mudar o gancho, a legenda, a capa e a
   * duração."
   */
  nao_da?: string;
  /** O que o founder disse, quando veio por áudio. */
  pedido_transcrito?: string;
  /** Aviso de duração depois do ajuste ("O vídeo ficou com 58 s; o alvo é 45 s."). */
  aviso?: string | null;
}

/** O que o cérebro (ajuste-ia.ts) devolve antes da validação. */
export interface InterpretacaoDoAjuste {
  operacoes: Operacao[];
  /** Linhas a mais para o resumo, antes das das operações (Lente: "Tirei o convite do fim" no "deixa com N s"). */
  resumo?: string[];
  pergunta?: { texto: string; opcoes: string[] };
  nao_da?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Aplicação (pura)

/** "0:12", "1:05". */
export function tempoCurto(msTotal: number): string {
  const s = Math.round(msTotal / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const segundos = (msTotal: number) => {
  const s = Math.round(msTotal / 100) / 10;
  return `${s.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
};

/** Junta trechos que se tocam ou se sobrepõem, em ordem. */
export function unirTrechos(trechos: Trecho[]): Trecho[] {
  const ordenados = [...trechos].filter((t) => t.fim_ms > t.ini_ms).sort((a, b) => a.ini_ms - b.ini_ms);
  const out: Trecho[] = [];
  for (const t of ordenados) {
    const ultimo = out[out.length - 1];
    if (ultimo && t.ini_ms <= ultimo.fim_ms) ultimo.fim_ms = Math.max(ultimo.fim_ms, t.fim_ms);
    else out.push({ ...t });
  }
  return out;
}

/** Tira [ini, fim) dos trechos. */
export function tirarDosTrechos(trechos: Trecho[], ini: number, fim: number): Trecho[] {
  return trechos.flatMap((t) => {
    if (fim <= t.ini_ms || ini >= t.fim_ms) return [t];
    return [{ ini_ms: t.ini_ms, fim_ms: ini }, { ini_ms: fim, fim_ms: t.fim_ms }].filter((x) => x.fim_ms - x.ini_ms >= 1);
  });
}

/**
 * Leva o corte para a fronteira de palavra: começo dentro de uma palavra vai para o começo dela; fim dentro de uma
 * palavra vai para o fim dela (a palavra sai inteira, nunca pela metade).
 */
export function naFronteira(ini: number, fim: number, t: Pick<Transcricao, "palavras">): { ini_ms: number; fim_ms: number } {
  let a = ini;
  let b = fim;
  for (const p of t.palavras) {
    if (p.ini_ms < a && a < p.fim_ms) a = p.ini_ms;
    if (p.ini_ms < b && b < p.fim_ms) b = p.fim_ms;
  }
  return { ini_ms: a, fim_ms: b };
}

/**
 * Tempo no relógio do vídeo FINAL (o que a prévia mostra) de um instante do original: quanto do vídeo final vem
 * antes dele. Instante num trecho cortado cai no ponto do corte.
 */
export function tempoNoFinal(msOriginal: number, e: Pick<EdicaoVideo, "trechos" | "aparar">): number {
  return trechosFinais(e).reduce((s, t) => s + Math.max(0, Math.min(msOriginal, t.fim_ms) - t.ini_ms), 0);
}

/** Quanto de [ini, fim) está hoje no vídeo final (com o aparar). */
function dentroDoFinal(e: Pick<EdicaoVideo, "trechos" | "aparar">, ini: number, fim: number): number {
  return trechosFinais(e).reduce((s, t) => s + Math.max(0, Math.min(fim, t.fim_ms) - Math.max(ini, t.ini_ms)), 0);
}

export interface Recusa {
  operacao: Operacao;
  motivo: string;
}

export interface ResultadoDoAjuste {
  edicao: EdicaoVideo;
  aplicadas: Operacao[];
  recusadas: Recusa[];
  resumo: string[];
}

/**
 * Aplica as operações em ordem sobre a edição, validando cada uma: tempos dentro do vídeo, corte e devolução em
 * fronteira de palavra, gancho com as regras de sempre (sem travessão, até 60 caracteres), correção só de palavra que
 * existe, e o vídeo nunca fica sem nenhum trecho. Operação inválida é recusada com o motivo e as outras seguem. A versão
 * da edição não muda: quem salva é o PUT /edicao.
 */
export function aplicarOperacoes(edicao: EdicaoVideo, operacoes: Operacao[], t: Pick<Transcricao, "palavras">, duracaoMs: number): ResultadoDoAjuste {
  let e: EdicaoVideo = structuredClone(edicao);
  const aplicadas: Operacao[] = [];
  const recusadas: Recusa[] = [];
  const resumo: string[] = [];
  const fimDoVideo = duracaoMs > 0 ? duracaoMs : Math.max(0, ...t.palavras.map((p) => p.fim_ms), ...e.trechos.map((x) => x.fim_ms));
  const recusar = (operacao: Operacao, motivo: string) => recusadas.push({ operacao, motivo });
  const noVideo = (x: number) => x >= 0 && x <= fimDoVideo;

  for (const bruta of operacoes.slice(0, MAX_OPERACOES)) {
    const lida = operacaoSchema.safeParse(bruta);
    if (!lida.success) {
      recusar(bruta, "Operação em formato inválido.");
      continue;
    }
    const op = lida.data;
    switch (op.tipo) {
      case "cortar":
      case "devolver": {
        if (op.fim_ms <= op.ini_ms || !noVideo(op.ini_ms) || !noVideo(op.fim_ms)) {
          recusar(op, "Esse trecho não está dentro do vídeo.");
          break;
        }
        const f = naFronteira(op.ini_ms, op.fim_ms, t);
        if (op.tipo === "cortar") {
          const saiu = dentroDoFinal(e, f.ini_ms, f.fim_ms);
          if (saiu <= 0) {
            recusar(op, "Esse trecho já estava fora do vídeo.");
            break;
          }
          const trechos = tirarDosTrechos(e.trechos, f.ini_ms, f.fim_ms);
          if (!trechos.length || duracaoFinalMs({ trechos, aparar: e.aparar }) <= 0) {
            recusar(op, "Assim o vídeo ficaria vazio.");
            break;
          }
          // Tempos no vídeo final de ANTES do corte: é onde o founder viu o trecho na prévia.
          resumo.push(`Tirei ${segundos(saiu)}, de ${tempoCurto(tempoNoFinal(f.ini_ms, e))} a ${tempoCurto(tempoNoFinal(f.fim_ms, e))}`);
          e = { ...e, trechos };
        } else {
          const antes = dentroDoFinal(e, f.ini_ms, f.fim_ms);
          const trechos = unirTrechos([...e.trechos, { ini_ms: f.ini_ms, fim_ms: f.fim_ms }]);
          // O trecho devolvido também precisa caber no aparar.
          const aparar = { inicio_ms: Math.min(e.aparar.inicio_ms, f.ini_ms), fim_ms: Math.max(e.aparar.fim_ms, f.fim_ms) };
          const depois = dentroDoFinal({ trechos, aparar }, f.ini_ms, f.fim_ms);
          if (depois - antes <= 0) {
            recusar(op, "Esse trecho já estava no vídeo.");
            break;
          }
          e = { ...e, trechos, aparar };
          // Tempos no vídeo final de DEPOIS: é onde o trecho devolvido aparece agora.
          resumo.push(`Voltei ${segundos(depois - antes)}, de ${tempoCurto(tempoNoFinal(f.ini_ms, e))} a ${tempoCurto(tempoNoFinal(f.fim_ms, e))}`);
        }
        aplicadas.push(op);
        break;
      }
      case "aparar": {
        if (op.fim_ms <= op.inicio_ms || !noVideo(op.inicio_ms) || !noVideo(op.fim_ms)) {
          recusar(op, "O começo precisa vir antes do fim, dentro do vídeo.");
          break;
        }
        const f = naFronteira(op.inicio_ms, op.fim_ms, t);
        const aparar = { inicio_ms: f.ini_ms, fim_ms: f.fim_ms };
        if (duracaoFinalMs({ trechos: e.trechos, aparar }) <= 0) {
          recusar(op, "Assim o vídeo ficaria vazio.");
          break;
        }
        // No relógio do vídeo final: o que saiu, medido na edição de antes; o que voltou, na de depois.
        const depois = { trechos: e.trechos, aparar };
        const saiuInicio = dentroDoFinal(e, 0, aparar.inicio_ms);
        const saiuFim = dentroDoFinal(e, aparar.fim_ms, Number.MAX_SAFE_INTEGER);
        const voltouInicio = dentroDoFinal(depois, 0, e.aparar.inicio_ms);
        const voltouFim = dentroDoFinal(depois, e.aparar.fim_ms, Number.MAX_SAFE_INTEGER);
        e = { ...e, aparar };
        aplicadas.push(op);
        resumo.push(frasesDoAparar(saiuInicio, saiuFim, voltouInicio, voltouFim));
        break;
      }
      case "gancho": {
        const texto = limparGancho(op.texto, MAX_CARACTERES_GANCHO);
        if (texto.length < 3) {
          recusar(op, "O texto do gancho ficou curto demais.");
          break;
        }
        // O founder escreveu o gancho: a prova do padrão do nicho e as sugestões (do gancho vazio) não valem mais.
        const { padrao: _padrao, sugestoes: _sugestoes, ...semPadrao } = e.gancho_tela;
        void _padrao;
        void _sugestoes;
        e = { ...e, gancho_tela: { ...semPadrao, texto } };
        aplicadas.push(op);
        resumo.push(`Gancho na tela: "${texto}"`);
        break;
      }
      case "legenda_estilo":
        e = { ...e, legenda: { ...e.legenda, estilo: op.estilo } };
        aplicadas.push(op);
        resumo.push(`Legenda no estilo ${NOME_DO_ESTILO[op.estilo]}`);
        break;
      case "legenda_cor": {
        const cor = op.cor.toUpperCase();
        e = { ...e, legenda: { ...e.legenda, cor_destaque: cor } };
        aplicadas.push(op);
        resumo.push(`Cor de destaque da legenda: ${nomeDaCor(cor)}`);
        break;
      }
      case "palavras_por_bloco":
        e = { ...e, legenda: { ...e.legenda, palavras_por_bloco: op.n } };
        aplicadas.push(op);
        resumo.push(`Legenda com ${op.n} palavras por vez`);
        break;
      case "corrigir_palavra": {
        const palavra = t.palavras[op.indice];
        if (!palavra) {
          recusar(op, "Essa palavra não está na fala.");
          break;
        }
        const correcoes = [...e.legenda.correcoes.filter((c) => c.indice !== op.indice), { indice: op.indice, texto: op.texto }].sort((a, b) => a.indice - b.indice);
        e = { ...e, legenda: { ...e.legenda, correcoes } };
        aplicadas.push(op);
        resumo.push(op.texto ? `Troquei "${palavra.texto}" por "${op.texto}" na legenda` : `Tirei "${palavra.texto}" da legenda`);
        break;
      }
      case "capa": {
        if (!noVideo(op.quadro_ms)) {
          recusar(op, "Esse momento não está no vídeo.");
          break;
        }
        e = { ...e, capa: { ...e.capa, quadro_ms: op.quadro_ms } };
        aplicadas.push(op);
        resumo.push(`Capa no quadro de ${tempoCurto(tempoNoFinal(op.quadro_ms, e))}`);
        break;
      }
      case "duracao_alvo":
        e = { ...e, duracao_alvo_s: op.s };
        aplicadas.push(op);
        resumo.push(`Duração alvo: ${op.s} s`);
        break;
      case "ritmo":
      case "estilo_edicao": {
        const estilo = op.tipo === "ritmo" ? { ...(e.estilo_edicao ?? estiloPadrao()), ritmo: op.nivel, origem: "founder" as const } : trocarPreset(e.estilo_edicao, op.id);
        const r = aplicarRitmo(e.trechos, t.palavras as Transcricao["palavras"], estilo.ritmo, {}, { enquadreNoCorte: estilo.movimento !== "nenhum" });
        const legenda = op.tipo === "estilo_edicao" ? { ...e.legenda, estilo: PRESETS_EDICAO[op.id].legenda.estilo, palavras_por_bloco: PRESETS_EDICAO[op.id].legenda.palavras_por_bloco } : e.legenda;
        e = { ...e, trechos: r.trechos.length ? r.trechos : e.trechos, legenda, estilo_edicao: estilo };
        aplicadas.push(op);
        const mudou = Math.abs(r.delta_ms) >= 100 ? (r.delta_ms < 0 ? `: tirei ${segundos(-r.delta_ms)} de pausa` : `: voltei ${segundos(r.delta_ms)} de respiro`) : "";
        resumo.push(op.tipo === "ritmo" ? `Ritmo ${NOME_DO_RITMO[op.nivel]}${mudou}` : `Estilo ${PRESETS_EDICAO[op.id].nome.toLowerCase()}${mudou}`);
        break;
      }
      case "movimento":
        e = { ...e, estilo_edicao: { ...(e.estilo_edicao ?? estiloPadrao()), movimento: op.nivel, origem: "founder" } };
        aplicadas.push(op);
        resumo.push(op.nivel === "nenhum" ? "Sem zoom" : `Zoom ${op.nivel} nas frases fortes`);
        break;
      case "legenda_receita":
        e = trocarReceita(e, op.id === "nenhuma" ? null : op.id);
        aplicadas.push(op);
        resumo.push(op.id === "nenhuma" ? "Legenda no estilo simples" : "Jeito da legenda trocado");
        break;
      case "legenda_tamanho_tela":
        e = trocarTamanho(e, op.tamanho);
        aplicadas.push(op);
        resumo.push(`Legenda no tamanho ${op.tamanho}`);
        break;
      case "tique_teclado":
        e = { ...e, tique_teclado: op.ativo };
        aplicadas.push(op);
        resumo.push(op.ativo ? "Som de teclado ligado" : "Som de teclado desligado");
        break;
      case "musica": {
        const faixa = op.faixa && faixaPorId(op.faixa) ? op.faixa : null;
        e = { ...e, musica: { ativa: op.ativa, faixa: op.ativa ? faixa ?? e.musica?.faixa ?? null : e.musica?.faixa ?? null } };
        aplicadas.push(op);
        resumo.push(!op.ativa ? "Música desligada" : faixa ? "Música trocada" : "Música ligada");
        break;
      }
      case "legenda_tamanho":
        e = { ...e, estilo_edicao: { ...(e.estilo_edicao ?? estiloPadrao()), legenda_tamanho: op.nivel, origem: "founder" } };
        aplicadas.push(op);
        resumo.push(op.nivel === "normal" ? "Legenda no tamanho normal" : `Legenda ${op.nivel}`);
        break;
      case "gancho_posicao": {
        const base = e.estilo_edicao ?? estiloPadrao();
        e = { ...e, estilo_edicao: { ...base, gancho: { ...base.gancho, posicao: op.posicao }, origem: "founder" } };
        aplicadas.push(op);
        resumo.push(op.posicao === "topo" ? "Gancho no alto da tela" : "Gancho no meio da tela");
        break;
      }
    }
  }
  return { edicao: e, aplicadas, recusadas, resumo };
}

/**
 * Frase do aparar no relógio do vídeo final: "Tirei 2 s do começo e 3 s do fim", "Voltei 1 s no começo".
 * Saiu: o que o aparar novo tirou; voltou: o que ele devolveu (aparar mais largo que o de antes).
 */
function frasesDoAparar(saiuInicio: number, saiuFim: number, voltouInicio: number, voltouFim: number): string {
  const partes: string[] = [];
  const tirei = [saiuInicio >= 100 ? `${segundos(saiuInicio)} do começo` : "", saiuFim >= 100 ? `${segundos(saiuFim)} do fim` : ""].filter(Boolean);
  const voltei = [voltouInicio >= 100 ? `${segundos(voltouInicio)} no começo` : "", voltouFim >= 100 ? `${segundos(voltouFim)} no fim` : ""].filter(Boolean);
  if (tirei.length) partes.push(`Tirei ${tirei.join(" e ")}`);
  if (voltei.length) partes.push(`${partes.length ? "voltei" : "Voltei"} ${voltei.join(" e ")}`);
  return partes.join(" e ") || "Mantive o começo e o fim";
}

export const NOME_DO_RITMO: Record<(typeof NIVEIS_RITMO)[number], string> = { calmo: "mais calmo", normal: "normal", rapido: "mais rápido" };

export const NOME_DO_ESTILO: Record<(typeof ESTILOS_LEGENDA)[number], string> = {
  destaque: "palavra destacada",
  frase: "frase limpa",
  caixa: "caixa com fundo",
  salta: "palavra que salta",
  discreta: "discreta no rodapé",
};

/** Cores que o founder costuma pedir por nome (a IA manda o hex; o resumo fala o nome quando bate). */
export const CORES_POR_NOME: Record<string, string> = {
  amarelo: "#FFD400",
  laranja: "#FF7A00",
  vermelho: "#E53935",
  rosa: "#FF4FA3",
  roxo: "#8E44FF",
  azul: "#2F80ED",
  verde: "#27AE60",
  branco: "#FFFFFF",
  preto: "#111111",
};

export function nomeDaCor(hexCor: string): string {
  const nome = Object.entries(CORES_POR_NOME).find(([, h]) => h.toUpperCase() === hexCor.toUpperCase())?.[0];
  return nome ?? hexCor.toUpperCase();
}

/** Frase honesta para a recusa, quando nada foi aplicado. */
export function resumoDasRecusas(recusadas: Recusa[]): string[] {
  return [...new Set(recusadas.map((r) => r.motivo))].map((m) => `Não mudei: ${m.charAt(0).toLowerCase()}${m.slice(1)}`);
}
