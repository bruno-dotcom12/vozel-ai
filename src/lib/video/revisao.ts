// Rodada 12 (Lente): revisão do vídeo que o founder gravou, antes da edição. Teste da R7
// (docs/pesquisa/teste-revisao-video-gemini.md): o que é medida sai do código, que não erra e não custa (os dois modelos
// erraram o 9:16 de uma gravação de tela, e nenhum pegou o 1,5 s calado do Roteiro 1); o "o que regravar" vem da IA
// que assiste ao vídeo (revisao-gemini.ts), e o item que contradiz uma medida sai. Puro: sem rede nem arquivo.
import type { Palavra } from "./contrato";
import type { PontoRegravar, RevisaoGravacao } from "./revisao-gemini";

export interface InfoGravacao {
  duracao_ms: number;
  largura: number | null;
  altura: number | null;
  /** Rotação da gravação (celular grava deitado com 90 ou -90 e o player gira). */
  rotacao?: number;
  tem_audio: boolean;
}

export interface EntradaChecagens {
  info: InfoGravacao;
  /** Transcrição da gravação com tempo por palavra. */
  palavras: Palavra[];
  roteiro?: { gancho: string; duracao_seg?: number } | null;
  /** Volume em janelas (medirEnergia), para o áudio baixo. */
  energia?: { passo_ms: number; db: number[] } | null;
}

export type CodigoChecagem = "enquadramento" | "sem_fala" | "silencio_inicio" | "gancho" | "duracao" | "fala_rapida" | "audio_baixo";

export interface ChecagemGravacao {
  codigo: CodigoChecagem;
  /** "regravar": precisa gravar de novo; "ajuste": dá para seguir, mas melhora; "ok": nada a fazer. */
  nivel: "regravar" | "ajuste" | "ok";
  /** Uma frase simples para o founder (vazia quando ok). */
  mensagem: string;
  medida: Record<string, number | string | boolean | null>;
}

/** Proporção altura/largura a partir da qual o vídeo é 9:16 (1,78). */
const PROPORCAO_VERTICAL = 1.7;
/** Abaixo disso é deitado (16:9 = 0,56; quadrado = 1). */
const PROPORCAO_EM_PE = 1.2;
const SILENCIO_INICIO_MS = 1000;
const JANELA_GANCHO_MS = 3000;
/** O gancho tem de começar até este tanto depois da primeira palavra. */
const INICIO_DO_GANCHO_MS = 1500;
/** Palavras do gancho que precisam bater (sem acento, sem palavra vazia). */
const SEMELHANCA_GANCHO = 0.6;
const PALAVRAS_POR_SEGUNDO_MAX = 3.6;
const DURACAO_MAXIMA_S = 90;
const DURACAO_PADRAO_S = 45;
const DURACAO_MINIMA_S = 8;
const AUDIO_BAIXO_DB = -35;

const segundos = (ms: number) => (Math.round(ms / 100) / 10).toFixed(1).replace(".", ",").replace(/,0$/, "");

/** A rotação do vídeo no JSON do ffprobe (side_data_list ou a tag rotate). Sem ela, 0. */
export function rotacaoDoFfprobe(json: string): number {
  try {
    const d = JSON.parse(json) as { streams?: { codec_type?: string; side_data_list?: { rotation?: number }[]; tags?: { rotate?: string } }[] };
    const v = d.streams?.find((s) => s.codec_type === "video");
    const r = v?.side_data_list?.find((s) => typeof s.rotation === "number")?.rotation ?? Number(v?.tags?.rotate ?? 0);
    return Number.isFinite(r) ? r : 0;
  } catch {
    return 0;
  }
}

const VAZIAS = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "em", "no", "na", "um", "uma", "que", "the", "to", "of", "and", "is", "it"]);
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w && !VAZIAS.has(w));

/** Fração das palavras do gancho que aparecem no trecho (sem acento nem palavra vazia). */
function semelhanca(gancho: string, trecho: string): number {
  const g = normal(gancho);
  if (!g.length) return 0;
  const t = new Set(normal(trecho));
  return g.filter((w) => t.has(w)).length / g.length;
}

/**
 * Onde o gancho do roteiro é falado: o melhor trecho do tamanho dele (mais 3 palavras de folga). A folga deixa a janela
 * começar antes do gancho e engoli-lo: o começo avança enquanto a semelhança não cai (cc-en-rig-radio-01 do acervo).
 */
function ondeOGancho(gancho: string, palavras: Palavra[]): { ini_ms: number; semelhanca: number } | null {
  const n = Math.max(1, gancho.split(/\s+/).length + 3);
  const janela = (i: number) => semelhanca(gancho, palavras.slice(i, i + n).map((p) => p.texto).join(" "));
  let melhor: { i: number; semelhanca: number } | null = null;
  for (let i = 0; i < palavras.length; i++) {
    const s = janela(i);
    if (!melhor || s > melhor.semelhanca + 1e-9) melhor = { i, semelhanca: s };
  }
  if (!melhor) return null;
  let i = melhor.i;
  while (i + 1 < palavras.length && janela(i + 1) >= melhor.semelhanca - 1e-9) i++;
  return { ini_ms: palavras[i].ini_ms, semelhanca: melhor.semelhanca };
}

const ok = (codigo: CodigoChecagem, medida: ChecagemGravacao["medida"] = {}): ChecagemGravacao => ({ codigo, nivel: "ok", mensagem: "", medida });

/** As checagens em código da gravação. Cada uma diz o nível, a frase para o founder e o que mediu. */
export function checagensDaGravacao(e: EntradaChecagens): ChecagemGravacao[] {
  const out: ChecagemGravacao[] = [];
  const { info, palavras } = e;

  // Enquadramento: altura/largura já girada.
  if (info.largura && info.altura) {
    const girado = Math.abs(info.rotacao ?? 0) % 180 === 90;
    const proporcao = girado ? info.largura / info.altura : info.altura / info.largura;
    const medida = { proporcao: Math.round(proporcao * 100) / 100 };
    if (proporcao >= PROPORCAO_VERTICAL) out.push(ok("enquadramento", medida));
    else if (proporcao >= PROPORCAO_EM_PE) out.push({ codigo: "enquadramento", nivel: "ajuste", mensagem: "O vídeo não está no formato do Reels: a edição corta um pouco das bordas. Da próxima vez, use a câmera em tela cheia, em pé.", medida });
    else out.push({ codigo: "enquadramento", nivel: "regravar", mensagem: "O vídeo foi gravado deitado. Grave com o celular em pé, que é o formato do Reels.", medida });
  }

  if (!info.tem_audio || !palavras.length) {
    out.push({ codigo: "sem_fala", nivel: "regravar", mensagem: "Não deu para ouvir a sua fala. Grave de novo num lugar mais quieto, falando perto do celular.", medida: { tem_audio: info.tem_audio, palavras: palavras.length } });
    return out;
  }
  out.push(ok("sem_fala", { palavras: palavras.length }));

  const primeira = palavras[0].ini_ms;
  const ultima = palavras[palavras.length - 1].fim_ms;
  out.push(primeira > SILENCIO_INICIO_MS
    ? { codigo: "silencio_inicio", nivel: "ajuste", mensagem: `Você começa a falar aos ${segundos(primeira)} s. A edição corta esse pedaço, mas começar já falando deixa o vídeo mais natural.`, medida: { primeira_palavra_ms: primeira } }
    : ok("silencio_inicio", { primeira_palavra_ms: primeira }));

  // Gancho: o que é dito nos 3 primeiros segundos de fala contra o gancho do roteiro.
  if (e.roteiro?.gancho?.trim()) {
    const dito3s = palavras.filter((p) => p.ini_ms < primeira + JANELA_GANCHO_MS).map((p) => p.texto).join(" ");
    const onde = ondeOGancho(e.roteiro.gancho, palavras);
    const achou = !!onde && onde.semelhanca >= SEMELHANCA_GANCHO;
    // O gancho abre o vídeo: começa logo depois da primeira palavra (nada de "oi, pessoal" antes).
    const bate = achou && onde!.ini_ms - primeira <= INICIO_DO_GANCHO_MS;
    const medida = { dito_3s: dito3s, bate, semelhanca: onde ? Math.round(onde.semelhanca * 100) / 100 : 0, gancho_em_ms: achou ? onde!.ini_ms : null };
    if (bate) out.push(ok("gancho", medida));
    else if (achou)
      out.push({ codigo: "gancho", nivel: "regravar", mensagem: `O gancho do roteiro só aparece aos ${segundos(onde!.ini_ms)} s. Comece por ele: é nos 3 primeiros segundos que a pessoa decide se assiste.`, medida });
    else out.push({ codigo: "gancho", nivel: "regravar", mensagem: `Você não falou o gancho do roteiro ("${e.roteiro.gancho.trim()}"). Comece o vídeo com essa frase.`, medida });
  }

  // Duração da fala contra o alvo do roteiro.
  const falaS = (ultima - primeira) / 1000;
  const alvo = e.roteiro?.duracao_seg ?? DURACAO_PADRAO_S;
  const teto = Math.max(DURACAO_MAXIMA_S, alvo * 1.5);
  if (falaS > teto) out.push({ codigo: "duracao", nivel: "ajuste", mensagem: `Ficou com ${Math.round(falaS)} s de fala. A edição corta pausas, mas o ideal é até ${Math.round(Math.min(alvo, DURACAO_MAXIMA_S))} s: fale só o roteiro.`, medida: { fala_s: Math.round(falaS), alvo_s: alvo } });
  else if (falaS < DURACAO_MINIMA_S && e.roteiro) out.push({ codigo: "duracao", nivel: "ajuste", mensagem: `Ficou com ${Math.round(falaS)} s de fala, curto para o roteiro. Veja se faltou alguma parte.`, medida: { fala_s: Math.round(falaS), alvo_s: alvo } });
  else out.push(ok("duracao", { fala_s: Math.round(falaS), alvo_s: alvo }));

  // Legenda: fala rápida demais faz a legenda passar sem dar tempo de ler.
  const porSegundo = falaS > 0 ? palavras.length / falaS : 0;
  out.push(porSegundo > PALAVRAS_POR_SEGUNDO_MAX
    ? { codigo: "fala_rapida", nivel: "ajuste", mensagem: "Você fala bem rápido: a legenda passa sem dar tempo de ler. Fale um pouco mais devagar.", medida: { palavras_por_s: Math.round(porSegundo * 10) / 10 } }
    : ok("fala_rapida", { palavras_por_s: Math.round(porSegundo * 10) / 10 }));

  // Áudio baixo: volume mediano das janelas com som.
  if (e.energia?.db.length) {
    const comSom = e.energia.db.filter((d) => d > -60).sort((a, b) => a - b);
    const mediana = comSom.length ? comSom[Math.floor(comSom.length / 2)] : -120;
    out.push(mediana < AUDIO_BAIXO_DB
      ? { codigo: "audio_baixo", nivel: "ajuste", mensagem: "O áudio ficou baixo. Grave mais perto do celular ou com um microfone de lapela.", medida: { volume_db: Math.round(mediana) } }
      : ok("audio_baixo", { volume_db: Math.round(mediana) }));
  }
  return out;
}

// ---------- O que regravar da IA ----------
// Palavra inteira onde a raiz aparece dentro de outra: "Decore" não é eco, "evento" não é vento, "recomece" não é
// "comece" (casos do acervo da R12, docs/pesquisa/r12-revisao.md).

export type TemaRegravar = "enquadramento" | "luz" | "audio" | "gancho" | "hesitacao" | "olhar" | "pessoa" | "conteudo" | "outro";

const TEMAS: [TemaRegravar, RegExp][] = [
  ["conteudo", /palavr[aã]o|palavrões|xingamento|\bmarcas?\b|\blogos\b|logotipo|logomarca|conteúdo de outr|música de fundo/i],
  ["pessoa", /outra pessoa|alguém (passa|aparece)|mais de uma pessoa/i],
  ["enquadramento", /em pé|vertical|deitad|horizontal|9:16|formato|enquadr|centraliz|cort(a|ou|ando) (a|sua) (cabeça|testa|queixo)|muito (perto|longe)|distância|altura dos olhos|(tap|cobr|escond)\w* (?:o |a |os |as |seu |sua )*(rosto|boca)/i],
  ["luz", /\bluz\b|ilumin|escur|claro demais|claridade|desbotad|esbranquiçad|contraluz|sombra|estourad[ao] de luz|janela atrás/i],
  ["audio", /barulho|ruído|ruido|áudio|audio|\bsom\b|\beco\b|microfone|volume|\bvento\b/i],
  ["gancho", /gancho|\bcomece\b|\bcomeço|abertura|primeira frase|direto|cumpriment|oi,? pessoal|apresent(e|ação)/i],
  ["hesitacao", /hesit|pausa|repet|recome|gaguej|\btrav(ar|ou|ando|ada)\b|\bh+u+m+\b|\bé{2,}|muleta|tropeç|engasg|enrol/i],
  ["olhar", /olh(e|ar|ando)|lente|câmera|camera/i],
];

/** O tema de um item do "o que regravar" (o primeiro que casar, na ordem acima). */
export function temaDoItem(texto: string): TemaRegravar {
  return TEMAS.find(([, re]) => re.test(texto))?.[0] ?? "outro";
}

const nivelDe = (c: ChecagemGravacao[], codigo: CodigoChecagem) => c.find((x) => x.codigo === codigo)?.nivel;

/**
 * Tira do "o que regravar" o item que a medida desmente: falar de formato com o vídeo medido em pé, de gancho com o
 * gancho medido no começo, de silêncio no começo com a fala começando cedo. A medida vale mais que a IA. Formato com o
 * vídeo medido deitado ou quase em pé também sai: repete o achado do código (a tela mostraria o conselho duas vezes).
 */
export function regravarCoerente(itens: string[], checagens: ChecagemGravacao[]): string[] {
  return itens.filter((t) => {
    const tema = temaDoItem(t);
    if (tema === "enquadramento" && /em pé|vertical|deitad|horizontal|9:16|formato/i.test(t) && nivelDe(checagens, "enquadramento")) return false;
    if (tema === "gancho" && nivelDe(checagens, "gancho") === "ok" && nivelDe(checagens, "silencio_inicio") !== "ajuste") return false;
    return true;
  });
}

/** As medidas, como fatos para a IA não contradizer. */
export function fatosParaIA(checagens: ChecagemGravacao[]): string {
  const linhas: string[] = [];
  const enq = checagens.find((c) => c.codigo === "enquadramento");
  if (enq) linhas.push(enq.nivel === "ok" ? "O vídeo está em pé, no formato 9:16." : enq.nivel === "ajuste" ? "O vídeo está quase em pé (não é 9:16)." : "O vídeo foi gravado deitado.");
  const g = checagens.find((c) => c.codigo === "gancho");
  if (g) linhas.push(g.nivel === "ok" ? "O gancho do roteiro foi falado nos 3 primeiros segundos." : g.medida.gancho_em_ms !== null ? `O gancho do roteiro só é falado aos ${segundos(Number(g.medida.gancho_em_ms))} s.` : "O gancho do roteiro não foi falado.");
  const s = checagens.find((c) => c.codigo === "silencio_inicio");
  if (s) linhas.push(`A primeira palavra é falada aos ${segundos(Number(s.medida.primeira_palavra_ms))} s.`);
  return linhas.length ? `Fatos medidos pelo sistema (não contradiga, não repita):\n- ${linhas.join("\n- ")}` : "";
}

export interface ItemRegravar {
  texto: string;
  origem: "medida" | "ia";
  nivel: "regravar" | "ajuste";
}

/**
 * A revisão para a tela: o que a medida pede para regravar, depois o que a IA viu (sem o que a medida desmente),
 * depois os ajustes medidos. Pronto quando nada pede regravar.
 */
export function revisaoFinal(checagens: ChecagemGravacao[], ia: RevisaoGravacao | null): { pronto: boolean; regravar: ItemRegravar[]; ia: boolean; checagens: ChecagemGravacao[] } {
  const medidasRegravar = checagens.filter((c) => c.nivel === "regravar").map((c): ItemRegravar => ({ texto: c.mensagem, origem: "medida", nivel: "regravar" }));
  const daIa = (ia ? regravarCoerente(ia.regravar, checagens) : []).map((t): ItemRegravar => ({ texto: t, origem: "ia", nivel: "regravar" }));
  const ajustes = checagens.filter((c) => c.nivel === "ajuste").map((c): ItemRegravar => ({ texto: c.mensagem, origem: "medida", nivel: "ajuste" }));
  return { pronto: !medidasRegravar.length && !daIa.length, regravar: [...medidasRegravar, ...daIa, ...ajustes], ia: !!ia, checagens };
}

// ---------- Contrato da tela "O que melhorar" (combinado com a Vitral, R12) ----------

export type GravidadeAchado = "alta" | "media" | "baixa";

export interface AchadoVideo {
  id: string;
  inicio_s: number;
  fim_s: number | null;
  /** A fala naquele ponto, curta. */
  trecho: string | null;
  gravidade: GravidadeAchado;
  /** Uma frase simples, sem jargão, sem travessão. */
  o_que_fazer: string;
  /** Dá para regravar só aquele pedaço (gancho, um trecho); false quando é do vídeo todo (luz, formato). */
  regravar_trecho: boolean;
  origem: "codigo" | "gemini";
}

export interface RevisaoVideo {
  estado: "analisando" | "pronta" | "erro";
  pode_publicar: boolean;
  /** Do mais importante ao menos; a tela mostra no máximo 3 e nunca nota. */
  achados: AchadoVideo[];
}

const ORDEM_GRAVIDADE: Record<GravidadeAchado, number> = { alta: 0, media: 1, baixa: 2 };
const s1 = (ms: number) => Math.round(ms / 100) / 10;

/** A fala entre dois tempos (segundos), curta. */
function falaEntre(palavras: Palavra[], ini_s: number, fim_s: number): string | null {
  const t = palavras.filter((p) => p.ini_ms >= ini_s * 1000 && p.ini_ms < fim_s * 1000).map((p) => p.texto).join(" ").trim();
  return t ? (t.length > 120 ? `${t.slice(0, 117).replace(/\s+\S*$/, "")}...` : t) : null;
}

function achadoDaChecagem(c: ChecagemGravacao, palavras: Palavra[]): AchadoVideo | null {
  if (c.nivel === "ok") return null;
  const gravidade: GravidadeAchado = c.nivel === "regravar" ? "alta" : c.codigo === "silencio_inicio" ? "baixa" : "media";
  const base = { id: `codigo-${c.codigo}`, gravidade, o_que_fazer: c.mensagem, origem: "codigo" as const };
  switch (c.codigo) {
    case "gancho": {
      const ini = s1(Number(c.medida.gancho_em_ms ?? palavras[0]?.ini_ms ?? 0));
      return { ...base, inicio_s: ini, fim_s: ini + 3, trecho: typeof c.medida.dito_3s === "string" && c.medida.dito_3s ? String(c.medida.dito_3s) : null, regravar_trecho: true };
    }
    case "silencio_inicio":
      return { ...base, inicio_s: 0, fim_s: s1(Number(c.medida.primeira_palavra_ms ?? 0)), trecho: null, regravar_trecho: true };
    default:
      return { ...base, inicio_s: 0, fim_s: null, trecho: null, regravar_trecho: false };
  }
}

/** Tema da IA que é do vídeo todo ou sério (alta) e o que é de um trecho (media). */
const TEMAS_ALTOS: readonly TemaRegravar[] = ["enquadramento", "luz", "audio", "pessoa", "conteudo", "gancho"];
const TEMAS_DE_TRECHO: readonly TemaRegravar[] = ["gancho", "hesitacao"];

/**
 * Os achados para a tela: medidas que não estão ok e os pontos da IA que a medida não desmente, do mais importante ao
 * menos (alta, media, baixa; dentro de cada uma, o código antes da IA, depois pelo tempo).
 */
export function achadosDaRevisao(checagens: ChecagemGravacao[], ia: RevisaoGravacao | null, palavras: Palavra[]): AchadoVideo[] {
  const doCodigo = checagens.map((c) => achadoDaChecagem(c, palavras)).filter((a): a is AchadoVideo => !!a);
  const coerentes = new Set(ia ? regravarCoerente(ia.regravar, checagens) : []);
  const pontos: PontoRegravar[] = ia ? (ia.pontos ?? ia.regravar.map((t) => ({ texto: t, segundo: null, trecho: null }))) : [];
  const daIa = pontos
    .filter((p) => coerentes.has(p.texto))
    .map((p, i): AchadoVideo => {
      const tema = temaDoItem(p.texto);
      const ini = p.segundo ?? 0;
      return {
        id: `gemini-${i}`,
        inicio_s: ini,
        fim_s: null,
        trecho: p.trecho ?? (p.segundo !== null ? falaEntre(palavras, ini, ini + 3) : null),
        gravidade: TEMAS_ALTOS.includes(tema) ? "alta" : "media",
        o_que_fazer: p.texto,
        regravar_trecho: TEMAS_DE_TRECHO.includes(tema) && p.segundo !== null,
        origem: "gemini",
      };
    });
  return [...doCodigo, ...daIa].sort(
    (a, b) => ORDEM_GRAVIDADE[a.gravidade] - ORDEM_GRAVIDADE[b.gravidade] || Number(a.origem === "gemini") - Number(b.origem === "gemini") || a.inicio_s - b.inicio_s,
  );
}

/** A revisão pronta para a tela: pode publicar quando nenhum achado é alto. */
export function revisaoParaTela(checagens: ChecagemGravacao[], ia: RevisaoGravacao | null, palavras: Palavra[]): RevisaoVideo {
  const achados = achadosDaRevisao(checagens, ia, palavras);
  return { estado: "pronta", pode_publicar: !achados.some((a) => a.gravidade === "alta"), achados };
}
