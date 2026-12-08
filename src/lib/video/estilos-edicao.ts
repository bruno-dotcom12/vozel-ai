// Estilos de edição como "skills" do editor (Rodada 14B, referência edicaomia.com.br): cada estilo fixa os 5 eixos
// (estilo: letra e clima; ritmo: pausas e respiros; legenda: tamanho, palavras por página, palavra-chave; movimento:
// punch-in e reenquadre; composição: onde e como o gancho fica na tela). O estilo é escolhido AUTOMATICAMENTE pelo
// Reels viral que originou o roteiro (roteiro.viral_origem.video: cena, cortes_por_10s, texto_na_tela, tom; e o .dna:
// letra e grifo da capa), com reserva pelo nicho. O ajuste por voz (ajuste-ia.ts) mexe nos mesmos eixos.
// A regra do Bruno vale aqui também: a ESTRUTURA vem do viral (ritmo, posição, tipo de caixa, grifo, estilo da letra),
// a IDENTIDADE vem da marca (cor; a fonte da marca manda quando ela tem uma). Nada de frase ou nicho fixo no texto:
// só atributos que qualquer Reels tem. Puro, sem servidor: a tela, a edição e os testes importam daqui.
import type { DnaVisual, EstiloFonte, PESOS, VideoLido } from "@/lib/radar/dna-contrato";
import { PARES_DE_FONTE, parDoViral, type IdPar } from "@/lib/render/planta";

type PesoDna = (typeof PESOS)[number];

import {
  type EstiloEdicaoDaEdicao,
  type EstiloLegenda,
  type IdEstiloEdicao,
  type NivelMovimento,
  type NivelRitmo,
  type TamanhoLegenda,
} from "./contrato";

export interface PresetEdicao {
  id: IdEstiloEdicao;
  nome: string;
  /** Para que Reels ele serve, numa linha (a tela mostra). */
  para_que: string;
  ritmo: NivelRitmo;
  movimento: NivelMovimento;
  legenda: { estilo: EstiloLegenda; palavras_por_bloco: 2 | 3 | 4; tamanho: TamanhoLegenda; janela_ms: number; palavra_chave: boolean };
  gancho: EstiloEdicaoDaEdicao["gancho"];
}

/**
 * Os 5 estilos. Números de partida: palavras por página e janela do claude-shorts (1 a 5 palavras, 600 a 1.500 ms);
 * ritmo e reenquadre pela faixa de Reels do dissect (15 a 35 mudanças de imagem por minuto; 1ª mudança antes de 1 s).
 */
export const PRESETS_EDICAO: Record<IdEstiloEdicao, PresetEdicao> = {
  "conversa-rapida": {
    id: "conversa-rapida", nome: "Conversa rápida", para_que: "Fala para a câmera com energia: jump cut nas pausas e zoom nas frases fortes.",
    ritmo: "rapido", movimento: "forte",
    legenda: { estilo: "destaque", palavras_por_bloco: 2, tamanho: "normal", janela_ms: 1100, palavra_chave: true },
    gancho: { fonte: "DM Serif Display", posicao: "topo", fundo: "caixa", tom: "claro", caixa_alta: false, grifo: "cor" },
  },
  "mentor-firme": {
    id: "mentor-firme", nome: "Mentor firme", para_que: "Conselho olhando para a câmera: ritmo firme, respiro antes da virada, zoom só no que importa.",
    ritmo: "normal", movimento: "suave",
    legenda: { estilo: "destaque", palavras_por_bloco: 3, tamanho: "normal", janela_ms: 1400, palavra_chave: true },
    gancho: { fonte: "DM Serif Display", posicao: "topo", fundo: "caixa", tom: "claro", caixa_alta: false, grifo: "cor" },
  },
  "calmo-editorial": {
    id: "calmo-editorial", nome: "Calmo editorial", para_que: "Tom sereno e sofisticado: pausas que respiram, letra de revista, pouco movimento.",
    ritmo: "calmo", movimento: "suave",
    legenda: { estilo: "frase", palavras_por_bloco: 4, tamanho: "menor", janela_ms: 1500, palavra_chave: true },
    gancho: { fonte: "Newsreader", posicao: "topo", fundo: "sombra", tom: "claro", caixa_alta: false, grifo: "cor" },
  },
  bastidor: {
    id: "bastidor", nome: "Bastidor", para_que: "Vlog e bastidor: corte no ritmo da conversa, legenda em caixa, gancho em tarja.",
    ritmo: "normal", movimento: "suave",
    legenda: { estilo: "caixa", palavras_por_bloco: 3, tamanho: "normal", janela_ms: 1300, palavra_chave: false },
    gancho: { fonte: "DM Serif Display", posicao: "topo", fundo: "caixa", tom: "escuro", caixa_alta: true, grifo: "cor" },
  },
  impacto: {
    id: "impacto", nome: "Impacto", para_que: "Muito corte e letra grande: a imagem muda a cada 3 ou 4 segundos.",
    ritmo: "rapido", movimento: "forte",
    legenda: { estilo: "salta", palavras_por_bloco: 2, tamanho: "maior", janela_ms: 1000, palavra_chave: true },
    gancho: { fonte: "Barlow Condensed", posicao: "topo", fundo: "caixa", tom: "marca", caixa_alta: true, grifo: "marca-texto" },
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Parâmetros dos eixos (o que cada nível vira em número)

export interface ParametrosMovimento {
  /** Escala do punch-in (1,08 a 1,15). 1 = sem zoom. */
  escala: number;
  /** Tempo máximo sem nenhuma mudança de imagem antes de um reenquadre (re-hook do dissect: 5 a 10 s). */
  max_sem_mudanca_ms: number;
  /** A 1ª mudança de imagem até este instante (dissect: < 1 s é rápido). null = sem abertura. */
  abertura_ate_ms: number | null;
  /**
   * Rodada 15: escala do plano fechado no jump cut (o enquadre alterna entre aberto e fechado a cada corte de fala,
   * como quem edita Reels de uma câmera só; corte-viral 6.6: 1,05 a 1,15). 1 = o corte não troca o enquadre.
   */
  escala_corte: number;
}

export const MOVIMENTOS: Record<NivelMovimento, ParametrosMovimento> = {
  nenhum: { escala: 1, max_sem_mudanca_ms: Infinity, abertura_ate_ms: null, escala_corte: 1 },
  suave: { escala: 1.08, max_sem_mudanca_ms: 6000, abertura_ate_ms: 1000, escala_corte: 1.1 },
  forte: { escala: 1.14, max_sem_mudanca_ms: 3800, abertura_ate_ms: 900, escala_corte: 1.15 },
};

/** Tamanho da legenda (multiplica TAMANHO_LEGENDA da tabela única). */
export const ESCALAS_LEGENDA: Record<TamanhoLegenda, number> = { menor: 0.84, normal: 1, maior: 1.16 };

// ---------------------------------------------------------------------------------------------------------------
// Letra do gancho: os PARES de fonte da arte (Rodada 15). O viral diz o TIPO de letra (estilo e peso do título no DNA);
// o par dá a fonte, pela MESMA função da arte (render/planta.ts parDoViral e PARES_DE_FONTE, importadas, para o vídeo
// nunca mais divergir da arte). Sem o viral, os presets usam os pares preferidos do Bruno (3, editorial: Newsreader; 4,
// editorial pesado: DM Serif Display); o impacto, o cartaz. A fonte de título da marca manda (tarefas.ts acha a
// reserva quando o servidor não tem o arquivo).

/** A família do título de cada par (arquivo em assets/fonts, que o servidor de vídeo leva). */
export const TITULO_DO_PAR = Object.fromEntries(
  (Object.keys(PARES_DE_FONTE) as IdPar[]).map((id) => [id, PARES_DE_FONTE[id].titulo.familia]),
) as Record<IdPar, string>;

/** O par do estilo e do peso do título do viral: a função da arte. */
export const parDoTitulo = (estilo: EstiloFonte, peso: PesoDna): IdPar => parDoViral(estilo, peso);

/** Estilo da letra lido do texto livre do Reels ("serifa elegante branca", "letras garrafais"). */
export function estiloDaLetraNoTexto(texto: string): EstiloFonte | null {
  const t = sem(texto);
  if (/serif|serifa/.test(t) && !/sem serif|sans/.test(t)) return "serifa-editorial";
  if (/manuscrit|a mao|cursiv|caneta/.test(t)) return "manuscrita";
  if (/condensad|garrafa|estreit/.test(t)) return "sans-condensada";
  if (/maquina|monoespac/.test(t)) return "maquina";
  return null;
}

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ---------------------------------------------------------------------------------------------------------------
// Escolha

export interface EntradaDoEstilo {
  /** O Reels que originou o roteiro. */
  viral?: { id?: string; video?: VideoLido | null; dna?: DnaVisual | null } | null;
  nicho?: string | null;
  /** Fonte de título própria da marca (manda sobre a do viral); null quando a marca não tem. */
  fonte_marca?: string | null;
  /** Kit de marca ligado (VIDEO_KIT_MARCA=1): o preset pelo tom da marca, no lugar do PRESET_DO_NICHO. */
  preset?: IdEstiloEdicao | null;
}

/** Reserva pelo nicho (sem viral lido): grupos parecidos de Reels do radar (data/radar/dna, 63 lidos em 03/10). */
const PRESET_DO_NICHO: Record<string, IdEstiloEdicao> = {
  advocacia: "mentor-firme", contabilidade: "mentor-firme", consultoria: "mentor-firme", seguros: "mentor-firme",
  medicina: "mentor-firme", odontologia: "mentor-firme", nutricao: "mentor-firme", fisioterapia: "mentor-firme",
  psicologia: "calmo-editorial", arquitetura: "calmo-editorial", hotelaria: "calmo-editorial", fotografia: "calmo-editorial",
  moda: "conversa-rapida", beleza: "conversa-rapida", estetica: "conversa-rapida", fitness: "conversa-rapida", pets: "conversa-rapida",
  "maternidade-infantil": "conversa-rapida", alimentacao: "conversa-rapida", "ecommerce-dtc": "conversa-rapida", "ia-dev": "conversa-rapida",
  "saas-b2b": "mentor-firme", agro: "bastidor", logistica: "bastidor", construcao: "bastidor", imobiliario: "bastidor", turismo: "bastidor",
  automotivo: "bastidor", franquias: "impacto", escolas: "bastidor", "ti-servicos": "mentor-firme", artesanato: "bastidor",
};

const TOM_CALMO = /calm|seren|sofistic|contempl|reflex|acolhe|elegan|suave|intimist|terno|sensivel|nostalg|emocion/;
const TOM_RAPIDO = /energ|urgent|indign|humor|ironi|empolg|entusias|divert|teatral|deboch|provoc|ritm|dinamic|rapid|convict/;

/** O preset que o Reels pede, pelo que é medido (cena, cortes por 10 s) e depois pelo tom. */
export function presetDoVideo(v: Pick<VideoLido, "cena" | "cortes_por_10s" | "tom">): { id: IdEstiloEdicao; motivo: string } {
  const cortes = v.cortes_por_10s;
  const tom = sem(v.tom ?? "");
  if (v.cena === "texto-sobre-video" || cortes >= 5) return { id: "impacto", motivo: `${fmt(cortes)} cortes a cada 10 s` };
  if (v.cena === "vlog-bastidor" || v.cena === "entrevista-dupla") return { id: "bastidor", motivo: v.cena === "vlog-bastidor" ? "bastidor filmado" : "conversa a dois" };
  if (v.cena === "voz-sobre-imagens") return cortes >= 3 && !TOM_CALMO.test(tom) ? { id: "conversa-rapida", motivo: "narração com corte rápido" } : { id: "calmo-editorial", motivo: "narração calma sobre imagens" };
  if (TOM_CALMO.test(tom) && cortes < 3) return { id: "calmo-editorial", motivo: "tom calmo" };
  if (cortes >= 2.5 || TOM_RAPIDO.test(tom)) return { id: "conversa-rapida", motivo: cortes >= 2.5 ? `${fmt(cortes)} cortes a cada 10 s` : "tom com energia" };
  return { id: "mentor-firme", motivo: "fala firme para a câmera" };
}

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

const NOME_CENA: Record<string, string> = {
  "pessoa-falando-camera": "fala para a câmera", "voz-sobre-imagens": "narração sobre imagens", "tela-tutorial": "tutorial de tela",
  "vlog-bastidor": "bastidor", "entrevista-dupla": "conversa a dois", "texto-sobre-video": "texto sobre vídeo", outro: "Reels",
};

/**
 * O estilo da edição: o preset que o viral pede (reserva: nicho; sem nada, mentor-firme), com o gancho na letra, no
 * fundo, na posição, na caixa e no grifo do viral (texto_na_tela + DNA da capa), traduzidos para a marca.
 */
export function escolherEstiloEdicao(e: EntradaDoEstilo): EstiloEdicaoDaEdicao {
  const v = e.viral?.video ?? null;
  const dna = e.viral?.dna ?? null;
  const doNicho = e.preset ?? (e.nicho ? PRESET_DO_NICHO[e.nicho] : undefined);
  const escolha = v ? presetDoVideo(v) : doNicho ? { id: doNicho, motivo: "" } : { id: "mentor-firme" as const, motivo: "" };
  const preset = PRESETS_EDICAO[escolha.id];
  const origem: EstiloEdicaoDaEdicao["origem"] = v ? "viral" : doNicho ? "nicho" : "padrao";
  const por_que = v
    ? `Segue o Reels de origem: ${NOME_CENA[v.cena] ?? "Reels"}, ${escolha.motivo}.`
    : doNicho
      ? `Estilo comum nos Reels do seu nicho: ${preset.nome.toLowerCase()}.`
      : `Estilo padrão: ${preset.nome.toLowerCase()}.`;
  return {
    id: preset.id,
    origem,
    por_que: por_que.slice(0, 200),
    ritmo: ritmoAutomatico(preset.ritmo, v),
    movimento: preset.movimento,
    legenda_tamanho: preset.legenda.tamanho,
    legenda_janela_ms: preset.legenda.janela_ms,
    palavra_chave: preset.legenda.palavra_chave || !!v?.texto_na_tela.grifa_palavra,
    gancho: ganchoDoViral(preset.gancho, v, dna, e.fonte_marca ?? null),
    ...(v ? { viral: { id: (e.viral?.id ?? "").slice(0, 80), cena: v.cena, cortes_por_10s: v.cortes_por_10s } } : {}),
  };
}

/**
 * O ritmo da escolha automática (Rodada 15): sai só do número medido no viral, nunca do rótulo de tom (texto livre da
 * leitura do Reels, que muda de um viral parecido para outro e deixava o mesmo vídeo cortando 2,8 ou 7 vezes por
 * minuto). Viral que corta 2,5 vezes ou mais a cada 10 s (15 por minuto, a faixa dos Reels que seguram): rápido; o
 * resto: normal, que já faz o jump cut nas pausas entre frases. O calmo corta menos e fica só para o pedido do founder.
 * Sem viral, o preset (nicho) decide, com o mesmo piso.
 */
export function ritmoAutomatico(base: NivelRitmo, v: Pick<VideoLido, "cortes_por_10s"> | null): NivelRitmo {
  if (v) return v.cortes_por_10s >= 2.5 ? "rapido" : "normal";
  return base === "calmo" ? "normal" : base;
}

/**
 * O gancho como o viral escreve na tela: posição, fundo (caixa, tarja, contorno, sombra), tom da caixa, caixa alta e
 * grifo pelo texto_na_tela do vídeo e pelo DNA da capa; a letra pelo estilo do título do DNA (ou pelo texto lido),
 * com a fonte da marca mandando quando ela tem uma. Vídeo com gente falando: o gancho nunca vai para o centro (cobre
 * o rosto).
 */
export function ganchoDoViral(base: EstiloEdicaoDaEdicao["gancho"], v: VideoLido | null, dna: DnaVisual | null, fonteMarca: string | null): EstiloEdicaoDaEdicao["gancho"] {
  const g = { ...base };
  const tt = v?.texto_na_tela;
  const t = sem(tt?.tem ? tt.estilo : "");
  const capa = dna?.laminas[0];
  if (t) {
    if (/caixa|tarja|faixa|fundo|retangul|etiqueta|balao/.test(t)) {
      g.fundo = "caixa";
      g.tom = /pret|escur|marrom/.test(t) ? "escuro" : /branc|clar/.test(t) ? "claro" : /verde|azul|vermelh|amarel|rosa|roxo|laranja|dourad|ciano|cor/.test(t) ? "marca" : g.tom;
    } else if (/contorno|borda/.test(t)) g.fundo = "contorno";
    else if (/sombra|branc|texto/.test(t)) g.fundo = "sombra";
    if (/caixa alta|maiuscul|garrafa/.test(t)) g.caixa_alta = true;
    else if (/caixa baixa|caixa mista/.test(t)) g.caixa_alta = false;
    // Posição: sempre no alto. O vídeo do founder é ele falando para a câmera, e o meio da tela é o rosto dele (o
    // Reels de origem pode ter texto no meio porque lá não havia rosto). O founder pode pedir o meio (gancho_posicao).
    g.posicao = "topo";
  }
  if (capa) {
    if (capa.texto.caixa_alta) g.caixa_alta = true;
    if (capa.texto.grifo === "marca-texto" || capa.texto.grifo === "caixa") g.grifo = "marca-texto";
    else if (capa.texto.grifo !== "nenhum") g.grifo = "cor";
  }
  if (tt?.grifa_palavra && g.grifo === "nenhum") g.grifo = "cor";
  const estilo = dna?.identidade.fonte_titulo.estilo ?? (tt?.tem ? estiloDaLetraNoTexto(tt.estilo) : null);
  if (fonteMarca?.trim()) g.fonte = fonteMarca.trim().slice(0, 80);
  else if (estilo) {
    // Sem o DNA da capa (só o texto lido do Reels), o peso sai da caixa alta: pesada = black, senão médio.
    const peso: PesoDna = dna?.identidade.fonte_titulo.peso ?? (g.caixa_alta ? "black" : "medio");
    g.fonte = TITULO_DO_PAR[parDoTitulo(estilo, peso)];
  }
  return g;
}

/** Estilo de quem não tem (edição antiga pedindo ajuste de ritmo ou zoom): o padrão, marcado como pedido do founder. */
export function estiloPadrao(): EstiloEdicaoDaEdicao {
  return { ...escolherEstiloEdicao({}), origem: "founder", por_que: "Ajustado por pedido." };
}

/** Troca o preset (pedido "estilo impacto"): ritmo, movimento e legenda do novo; o gancho do viral fica. */
export function trocarPreset(atual: EstiloEdicaoDaEdicao | undefined, id: IdEstiloEdicao): EstiloEdicaoDaEdicao {
  const p = PRESETS_EDICAO[id];
  const base = atual ?? estiloPadrao();
  return {
    ...base, id, origem: "founder", por_que: `Estilo ${p.nome.toLowerCase()}, por pedido.`,
    ritmo: p.ritmo, movimento: p.movimento, legenda_tamanho: p.legenda.tamanho, legenda_janela_ms: p.legenda.janela_ms, palavra_chave: p.legenda.palavra_chave,
  };
}
