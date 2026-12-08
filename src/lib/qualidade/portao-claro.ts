import { decisoesBrunoR20Ligada, REGRA_JARGAO_R20 } from "@/lib/motor/decisoes-bruno";
// Rodada 16, o texto claro (docs/rodada-16/pedido-texto-claro.md, seção Forja; guia da Prisma em
// data/referencias-bruno/r16/guia-escrita-humana.md, P2, P3, P4 e P10). Portões em código para o texto que confunde,
// todos princípio geral (nunca a frase de um caso ou um nicho), calibrados contra os 195 textos de gente do acervo do
// Ocre (nenhum falso positivo, tests/r16-texto-claro.test.ts):
// - "molde-a-mostra": o título que é o nome do papel da história ("Por que...", "O que eu faço...", "Esta é a...") e o
//   texto que fala do próprio post ("no último slide");
// - "enumeracao-sem-verbo": a lâmina que abre com nomes soltos separados por vírgula em vez de uma frase com verbo;
// - "tempo-refrao": a mesma marca de tempo abrindo várias lâminas, ou a marca de tempo seguida de nomes soltos;
// - "termo-sem-explicacao": o termo que o estrategista marcou aparece sem dizer o que é, na lâmina ou na seguinte;
// - "post-longo": a história (sem a chamada) passa do orçamento de palavras do post. Depois da auditoria de cobertura
//   (decisão do Bruno, 06/10) é alerta, não bloqueio: não pede reescrita e vai para o log (alertasDoTexto).
// Consertos da amostra v2 (docs/rodada-16/pedido-consertos-v2.md, Forja):
// - "titulo-cortado": a frase cortada sem sentido entre o título e o texto (render/frase-partida.ts, a mesma regra da
//   arte; a frase que continua vale, porque a arte a desenha numa letra só);
// - "eu-na-frente": frase das lâminas que abre com "eu" ou com verbo na primeira pessoa (narração pelo papel);
// - "personagem-sem-papel": o personagem que o estrategista marcou aparece pela primeira vez sem o papel.
// Ficam de fora a capa da forma meme, a lâmina de lista e a última lâmina (a chamada); o post de uma lâmina também.
import type { PostGerado, SlidePost } from "@/lib/types";
import type { Tique } from "@/lib/aprendizado/tiques";
import { tituloVisivel } from "./medidas";
import { PALAVRAS_DO_POST } from "@/lib/motor/regua";
import { frasePartidaComMotivo } from "@/lib/render/frase-partida";
import { notasR19Ligada } from "@/lib/motor/notas-r19";

export type CodigoClaro = "molde-a-mostra" | "enumeracao-sem-verbo" | "tempo-refrao" | "termo-sem-explicacao" | "post-longo" | "titulo-cortado" | "eu-na-frente" | "personagem-sem-papel";
/** `laminas`: as lâminas (índice desde 0) que o conserto cirúrgico reescreve; `legenda`: a legenda também. */
type Reprovacao = Tique & { codigo: CodigoClaro; laminas?: number[]; legenda?: boolean };

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const palavras = (t: string) => (t ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((f) => f.trim()).filter((f) => /[\p{L}\p{N}]/u.test(f));
const curto = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t);
const tokens = (t: string) => semAcento(t).match(/[\p{L}\p{N}]+(?:-[\p{L}]+)?/gu) ?? [];

// ---------- O verbo ----------

/** Formas de verbo comuns que as terminações não pegam (presente, pretérito curto, irregulares), sem acento. */
const VERBOS = new Set(
  ("e era eram foi foram fui ser sou somos sao seria esta estava estavam estao estou to ta tava tem tinha tinham tive teve tiveram ter " +
    "vai vao vou ia iam ir va fica fico ficam faz fazem fez fiz fazia dar da dao deu dei diz dizem disse dizia falo fala falam pode posso podem podia " +
    "quer quero querem queria sabe sei sabem sabia ve vejo veem viu vi via sai saem chega chego chegam olha olho acha acho acham pensa penso " +
    "sente sinto gosta gosto precisa preciso manda mando chama chamo usa uso some cuida cuido custa custam paga pago dura duram segue sigo " +
    "continua volta volto abre abro fecha fecho explica conta conto entra entro passa passo perde perco ganha ganho leva levo traz trago poe " +
    "ponho pede peco compra compro vende vendo mora moro vive vivo come como bebe bebo dorme durmo separa separo sobra sobram vira viro cresce " +
    "percebe percebo entende entendo conhece conheco lembra lembro esquece esqueco espera espero ajuda ajudo atrasa vence cobra cobro aceita " +
    "confere confiro muda mudam trabalha trabalho tenta tento deixa deixo bate batem corre corro mostra mostro existe existem acontece parece " +
    "serve sirvo cabe ouve ouco le leio escreve escrevo responde respondo pergunta pergunto mexe mexo cai caem sobe desce acorda acordo " +
    "anda ando liga ligo procura procuro encontra encontro aparece termina comeca comecam faltam falta resolve resolvo funciona funcionam " +
    "dizia fazia queria sabia podia vivia sentia comia dormia devia existia cabia servia conseguia parecia acontecia saia mexia batia pedia " +
    "abria subia seguia ouvia tinha vinha vem venho vindo indo sendo tendo pode deve devo devem odeio amo adoro odeia ama adora quis pude " +
    "pus soube trouxe coube veio vieram houve ha")
    .split(/\s+/),
);
/** Palavras que terminam como verbo e não são (nome, adjetivo, advérbio). */
const NAO_VERBOS = new Set(
  ("quando lindo linda comando bando brando tremendo horrendo estupendo fernando orlando segundo mundo fundo lugar colher mulher prazer " +
    "lazer acucar celular familiar particular popular militar similar escolar solar altar radar bar mar par dolar sabor calor amor " +
    "interior exterior maior menor melhor pior museu europeu judeu ateu plebeu homem nuvem jovem ordem virgem item tambem porem alguem " +
    "ninguem armazem refem trem bem sem quem nem cem vintem seu meu teu deus adeus chapeu ceu reu pneu " +
    "dia dias tia via meia ideia cheia padaria academia familia historia energia alegria companhia agonia mania fobia bacia areia " +
    "primeira primeiro terceira terceiro aqui ali daqui dali taxi juri")
    .split(/\s+/),
);
/** Terminações de verbo conjugado, no infinitivo ou no gerúndio (sem acento). */
const TERMINA_COMO_VERBO = /(?:ou|ei|eu|iu|i|ava|avam|iam|aram|eram|iram|amos|emos|imos|ando|endo|indo|ece|ecem|am|[^gd]em|ar|er|ir)$/;
/** Quem faz (pronome ou "a gente"): a palavra que vem depois é, quase sempre, o verbo. */
const SUJEITO = new Set(["eu", "ele", "ela", "eles", "elas", "voce", "voces", "nos", "ninguem", "alguem", "tu", "gente", "nao"]);
const NAO_E_VERBO_DEPOIS = new Set(["a", "o", "as", "os", "um", "uma", "de", "do", "da", "e", "mesmo", "mesma", "tambem", "so", "que", "com", "em", "no", "na"]);

/** A frase tem verbo (conjugado, no infinitivo ou no gerúndio, ou uma palavra depois de quem faz). */
export function temVerbo(t: string): boolean {
  const ts = tokens(t);
  return ts.some((w, i) => {
    if (VERBOS.has(w)) return true;
    if (SUJEITO.has(w) && ts[i + 1] && !NAO_E_VERBO_DEPOIS.has(ts[i + 1]) && !/^\d/.test(ts[i + 1])) return true;
    if (/^\d/.test(w) || w.length < 4 || NAO_VERBOS.has(w)) return false;
    return TERMINA_COMO_VERBO.test(w);
  });
}

// ---------- As lâminas que contam ----------

/** O carrossel (capa e lâminas do meio; a última é a chamada). */
const ehCarrossel = (p: PostGerado) => (p.slides?.length ?? 0) >= 3;
const MEME = new Set(["cena_do_grupo_meme"]);

/**
 * A lâmina de lista pelo texto (duas linhas com marcador ou número). O desenho de checklist ou de passo ao lado de uma
 * frase não faz dela lista: o texto continua sendo frase.
 */
const LINHA_DE_LISTA = /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑✓❌⚠️])\s*\S/u;
const listaNoTexto = (s: SlidePost) => (s.texto ?? "").split(/\n+/).filter((l) => LINHA_DE_LISTA.test(l)).length >= 2;

/** As lâminas que os portões leem: sem a chamada, sem a lista e sem a capa do meme. */
function laminasLidas(p: PostGerado): { i: number; s: SlidePost; titulo: string; texto: string }[] {
  if (!ehCarrossel(p)) return [];
  const slides = p.slides ?? [];
  return slides
    .map((s, i) => ({ i, s, titulo: tituloVisivel(s).trim(), texto: (s.texto ?? "").trim() }))
    .filter(({ i, s }) => i < slides.length - 1 && !listaNoTexto(s) && !(i === 0 && MEME.has(p.forma ?? "")));
}

// ---------- molde-a-mostra ----------

/** Título que começa com interrogativo e não é pergunta (sem "?"), curto: é o nome da parte, sem o fato. */
const ROTULO_INTERROGATIVO = /^(por que|porque|o que|como)\b/;
const MAX_PALAVRAS_ROTULO_INTERROGATIVO = 7;
/** O nome do papel da história como título, de qualquer tamanho. */
const ROTULO_DE_PAPEL = /^(a frase que\b|(esta|essa|aqui esta|eis) (e )?a (conta|frase|licao|regra|dica|parte|virada|causa|resposta|verdade|diferenca)\b|o que eu faco\b|o que muda\b|a conta( (que|para|pra)\b|$))/;
/** "Desde então" como título curto: o rótulo da parte "o que mudou" (gente escreve "Desde então, ..." com a frase inteira). */
const DESDE_ENTAO = /^desde entao\b/;
const MAX_PALAVRAS_DESDE_ENTAO = 5;
/** O texto que fala do próprio post: a posição no carrossel ("no último slide") ou "neste post". */
const FALA_DO_POST = /\b((n[oa]|neste|nesse|nesta|nessa|deste|desse|desta|dessa|ultim[oa]|proxim[oa])\s+(slide|lamina|carrossel)s?|(neste|nesse)\s+post)\b/;

function rotulo(titulo: string): string | null {
  const t = semAcento(titulo).trim();
  // A pergunta de verdade (com o ponto de interrogação) não é rótulo.
  if (!t || titulo.includes("?")) return null;
  const n = palavras(titulo).length;
  if (ROTULO_INTERROGATIVO.test(t) && n <= MAX_PALAVRAS_ROTULO_INTERROGATIVO) return titulo;
  if (ROTULO_DE_PAPEL.test(t) || (DESDE_ENTAO.test(t) && n <= MAX_PALAVRAS_DESDE_ENTAO)) return titulo;
  return null;
}

/** As lâminas (índice desde 0) com o molde à mostra. */
export function laminasComMolde(p: PostGerado): number[] {
  return laminasLidas(p)
    .filter(({ titulo, texto }) => rotulo(titulo) || FALA_DO_POST.test(semAcento(`${titulo}\n${texto}`)))
    .map(({ i }) => i);
}

export function moldeAMostra(p: PostGerado): Reprovacao[] {
  const ls = laminasComMolde(p);
  if (!ls.length) return [];
  const exemplos = ls.map((i) => {
    const s = p.slides[i];
    const r = rotulo(tituloVisivel(s));
    return r ? `lâmina ${i + 1}, título "${curto(r)}"` : `lâmina ${i + 1}, "${curto(frasesDe(`${tituloVisivel(s)}\n${s.texto ?? ""}`).find((f) => FALA_DO_POST.test(semAcento(f))) ?? "")}"`;
  });
  return [{
    codigo: "molde-a-mostra",
    laminas: ls,
    corrigir: `o esqueleto da história aparece no texto (${exemplos.join("; ")}): o título conta o que aconteceu, com quem faz e o que faz, nunca o nome da parte ("por que", "o que eu faço", "esta é a"); quem ler só os títulos entende a história. O texto nunca fala do próprio post (slide, lâmina, carrossel)`,
    aviso: "título que é rótulo de aula ou texto que fala do próprio post",
  }];
}

// ---------- enumeracao-sem-verbo e tempo-refrao ----------

/** Marca de tempo no começo de uma frase (o dia, o dia da semana, a parte do dia, o ano, há quanto tempo). */
const TEMPO_NO_COMECO = /^(dia \d{1,2}|(segunda|terca|quarta|quinta|sexta|sabado|domingo)(-feira)?( de (manha|tarde|noite))?|de (manha|tarde|noite)|ontem|anteontem|hoje|amanha|em (19|20)\d\d|ha \d+ \p{L}+|no (primeiro|segundo|terceiro|quarto|quinto|ultimo) dia|na (primeira|segunda|terceira|ultima) semana|(\d+|um|uma|dois|duas|tres) (dias|semanas|meses|anos) depois)\b/u;
const MAX_PALAVRAS_ITEM = 5;
const TEMPO_QUE_ANDA = /^(hoje|ontem|anteontem|amanha)$/;

/** Os pedaços da frase entre vírgulas (fora das aspas e dos parênteses; a vírgula do número, "7,5", não corta). */
function pedacos(f: string): string[] {
  const out: string[] = [];
  let atual = "";
  let aspas = false;
  let parenteses = 0;
  for (const [k, c] of [...f].entries()) {
    if (/["“”]/.test(c)) aspas = !aspas;
    if (c === "(") parenteses++;
    if (c === ")") parenteses = Math.max(0, parenteses - 1);
    if (c === "," && !aspas && !parenteses && !/\d/.test([...f][k + 1] ?? "")) {
      out.push(atual.trim());
      atual = "";
    } else atual += c;
  }
  out.push(atual.trim());
  return out.filter(Boolean);
}

/**
 * A frase que abre com nomes soltos, de dois jeitos:
 * - a enumeração e a frase nova: dois ou mais pedaços curtos sem verbo e, depois da vírgula, "e" com a frase que tem
 *   o verbo ("Pátio cheio, brincadeira agitada no calor, e ele mordeu");
 * - o tempo e os nomes: a marca de tempo e, depois da vírgula, nomes sem verbo nenhum ("Terça de manhã, a lixeira
 *   cheia").
 * O aposto ("A gata de baixo, Chica, sempre foi") e a frase que segue sem o "e" não contam: é como gente escreve.
 * Devolve se a frase abre pelo tempo.
 */
function abreComNomesSoltos(f: string): { tempo: boolean } | null {
  const ps = pedacos(f.replace(/^[“"']/, ""));
  if (ps.length < 2) return null;
  const curtoSemVerbo = (x: string) => palavras(x).length <= MAX_PALAVRAS_ITEM && !temVerbo(x);
  const k = ps.findIndex((x) => !curtoSemVerbo(x));
  const soltos = k < 0 ? ps : ps.slice(0, k);
  if (palavras(ps[0]).length < 2) return null;
  const tempo = TEMPO_NO_COMECO.test(semAcento(ps[0]));
  if (tempo && k < 0 && palavras(ps[1]).length >= 2) return { tempo };
  if (soltos.length >= 2 && k > 0 && /^e\s/.test(ps[k].toLowerCase()) && !/^(e|ou|mas)\b/.test(semAcento(ps[1]))) return { tempo };
  return null;
}

/** A primeira frase do título e a do texto: é ali que a lâmina abre. */
const aberturas = (titulo: string, texto: string) => [frasesDe(titulo)[0], frasesDe(texto)[0]].filter((f): f is string => !!f);

/** Lâminas que abrem com nomes soltos; `tempo` diz se a enumeração começa pelo tempo (vai para o tempo-refrao). */
function enumeracoes(p: PostGerado): { i: number; frase: string; tempo: boolean }[] {
  return laminasLidas(p).flatMap(({ i, titulo, texto }) => {
    for (const f of aberturas(titulo, texto)) {
      const e = abreComNomesSoltos(f);
      if (e) return [{ i, frase: f, ...e }];
    }
    return [];
  });
}

/** As lâminas (índice desde 0) que abrem com nomes soltos (a que abre com o tempo fica com o tempo-refrao). */
export function laminasSemVerbo(p: PostGerado): number[] {
  return enumeracoes(p).filter((e) => !e.tempo).map((e) => e.i);
}

export function enumeracaoSemVerbo(p: PostGerado): Reprovacao[] {
  const es = enumeracoes(p).filter((e) => !e.tempo);
  if (!es.length) return [];
  return [{
    codigo: "enumeracao-sem-verbo",
    laminas: es.map((e) => e.i),
    corrigir: `${es.map((e) => `a lâmina ${e.i + 1} abre com nomes soltos ("${curto(e.frase)}")`).join("; ")}: escreva uma frase inteira, com quem faz e o que faz, como quem conta para um amigo; o título começa a frase e o texto termina, ou o título é a frase e o texto acrescenta`,
    aviso: "lâmina com nomes soltos no lugar da frase",
  }];
}

/** A marca de tempo que abre a lâmina (o título, ou o texto quando não há título). */
function tempoQueAbre(titulo: string, texto: string): string | null {
  const f = semAcento(frasesDe(titulo || texto)[0] ?? "");
  return TEMPO_NO_COMECO.exec(f)?.[0] ?? null;
}

/** As lâminas (índice desde 0) com o tempo de enfeite: a mesma marca abrindo 2 ou mais, ou o tempo seguido de nomes soltos. */
export function laminasTempoRefrao(p: PostGerado): number[] {
  const ls = laminasLidas(p);
  const marcas = new Map<string, number[]>();
  for (const { i, titulo, texto } of ls) {
    const m = tempoQueAbre(titulo, texto);
    // "Hoje", "ontem" e "amanhã" abrindo dois parágrafos é como gente conta; o refrão é a data repetida ("Dia 9").
    if (m && !TEMPO_QUE_ANDA.test(m)) marcas.set(m, [...(marcas.get(m) ?? []), i]);
  }
  const repetidas = [...marcas.values()].filter((is) => is.length >= 2).flat();
  const comNomes = enumeracoes(p).filter((e) => e.tempo).map((e) => e.i);
  return [...new Set([...repetidas, ...comNomes])].sort((a, b) => a - b);
}

export function tempoRefrao(p: PostGerado): Reprovacao[] {
  const ls = laminasTempoRefrao(p);
  if (!ls.length) return [];
  return [{
    codigo: "tempo-refrao",
    laminas: ls,
    corrigir: `as lâminas ${ls.map((i) => i + 1).join(", ")} abrem com a marca de tempo como enfeite (repetida, ou seguida de nomes soltos): marque o tempo só quando ele faz a história andar (depois, quando, no dia seguinte, três meses depois) ou quando a data importa para o fato, e abra cada lâmina com uma frase inteira`,
    aviso: "a marca de tempo repetida como enfeite",
  }];
}

// ---------- termo-sem-explicacao ----------

/** Marca de explicação perto do termo: "que é", "ou seja", "quer dizer", dois-pontos, parêntese, "o papel que", "quando". */
const EXPLICA = /(\bque (e|sao|era)\b|\bou seja\b|\bquer dizer\b|\bo (papel|documento|registro|nome) que\b|\bquando\b|\bisto e\b|\bchamad[oa]s?\b|:|\()/;
const VAZIAS_DA_EXPLICACAO = new Set(["que", "onde", "quando", "para", "pelo", "pela", "como", "mais", "menos", "antes", "depois", "sobre", "entre", "porque", "isso", "esse", "essa", "dele", "dela", "voce", "tem", "aparece"]);
const radicais = (t: string) => new Set(tokens(t).filter((w) => w.length >= 4 && !VAZIAS_DA_EXPLICACAO.has(w)).map((w) => w.slice(0, 5)));

/** A explicação do termo perto dele: um marcador de explicação ou metade dos radicais da explicação do estrategista (pelo menos 2). */
function explica(perto: string, explicacao: string): boolean {
  if (EXPLICA.test(perto)) return true;
  const r = [...radicais(explicacao)];
  const achados = r.filter((x) => radicais(perto).has(x)).length;
  return achados >= 2 && achados >= r.length / 2;
}

/** Os termos do post que aparecem nas lâminas sem a explicação, com a lâmina (índice desde 0) da primeira vez. */
function termosSoltos(p: PostGerado): { termo: string; i: number; onde?: "capa" | "cartao" }[] {
  const termos = (p.termos ?? []).filter((t) => t?.termo?.trim());
  if (!termos.length) return [];
  const slides = p.slides ?? [];
  const textoDa = (i: number) => (slides[i] ? `${tituloVisivel(slides[i])}\n${slides[i].texto ?? ""}` : "");
  return termos.flatMap(({ termo, explicacao }) => {
    const re = new RegExp(`(?:^|[^\\p{L}])${semAcento(termo).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}])`, "u");
    const i = slides.findIndex((_, k) => re.test(semAcento(textoDa(k))));
    if (i < 0) return [];
    if (decisoesBrunoR20Ligada() && i === 0) {
      const capa = semAcento(textoDa(0));
      const termoEscapado = semAcento(termo).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`${termoEscapado}\\s*(?:,|\\(|:|[—–])`).test(capa)) return [{ termo, i, onde: "capa" as const }];
      if (slides.length === 1) return explica(semAcento(Object.values(p.legendas ?? {}).join("\n")), explicacao ?? "") ? [] : [{ termo, i, onde: "cartao" as const }];
    }
    if (notasR19Ligada() || decisoesBrunoR20Ligada()) {
      // T3: o termo da capa é explicado em frase própria na lâmina 2 (nunca na capa). No cartão único o cartão É a capa e o post inteiro: termo do ramo
      // não fica nele, nem com a explicação na legenda; o termo que não está no cartão (só na legenda) é explicado lá, e este portão nem o vê.
      if (slides.length === 1) return [{ termo, i, onde: "cartao" as const }];
      if (i === 0) return explica(semAcento(textoDa(1)), explicacao ?? "") ? [] : [{ termo, i, onde: "capa" as const }];
    }
    const perto = semAcento(`${textoDa(i)}\n${textoDa(i + 1)}`);
    if (EXPLICA.test(perto)) return [];
    // A explicação dita com outras palavras: metade dos radicais dela (pelo menos 2) aparece perto do termo.
    const r = [...radicais(explicacao ?? "")];
    const achados = r.filter((x) => radicais(perto).has(x)).length;
    return achados >= 2 && achados >= r.length / 2 ? [] : [{ termo, i }];
  });
}

/** Os termos do post que aparecem nas lâminas sem a explicação na mesma lâmina ou na seguinte. */
export const termosSemExplicacao = (p: PostGerado): string[] => termosSoltos(p).map((t) => t.termo);

export function termoSemExplicacao(p: PostGerado): Reprovacao[] {
  const ts = termosSoltos(p);
  if (!ts.length) return [];
  const exp = new Map((p.termos ?? []).map((t) => [t.termo, t.explicacao]));
  if (decisoesBrunoR20Ligada()) return [{ codigo: "termo-sem-explicacao", laminas: [...new Set(ts.map((t) => t.i))], corrigir: `${ts.map((t) => `"${t.termo}" na lâmina ${t.i + 1}`).join("; ")}: ${REGRA_JARGAO_R20}`, aviso: "termo do ramo ou aposto técnico que dificulta a leitura" }];
  return [{
    codigo: "termo-sem-explicacao",
    laminas: [...new Set(ts.map((t) => t.i))],
    corrigir: `${ts.map(({ termo: t, i, onde }) => (onde === "cartao" ? `"${t}" está no cartão único, que é a capa${exp.get(t) ? ` (${curto(exp.get(t)!, 90)})` : ""}: troque o termo por uma palavra comum, sem termo do ramo no cartão, nem explicado na legenda (a explicação na legenda só vale para o termo que fica na legenda)` : onde === "capa" ? `"${t}" aparece na capa sem uma frase própria que o explique na lâmina 2${exp.get(t) ? ` (${curto(exp.get(t)!, 90)})` : ""}: troque por uma palavra comum ou explique na lâmina 2, nunca na capa` : `"${t}" aparece na lâmina ${i + 1} sem dizer o que é${exp.get(t) ? ` (${curto(exp.get(t)!, 90)})` : ""}`)).join("; ")}: ${notasR19Ligada() ? "troque o termo pela palavra comum; se não houver, uma frase própria diz o que ele é e o que acontece se ninguém olhar, na lâmina 2 (nunca na capa; no cartão único, o termo sai do cartão)" : "na primeira vez que o termo aparece, diga o que ele é em palavras de quem lê, na mesma lâmina ou na seguinte; o termo que sustenta o post ganha uma lâmina para dizer o que é e o que acontece se ninguém olhar"}`,
    aviso: "termo do ramo sem explicação",
  }];
}

// ---------- post-longo ----------

/** As palavras da história nas lâminas (título visível e texto), sem a chamada. */
export function palavrasDaHistoria(p: PostGerado): number {
  const slides = p.slides ?? [];
  return slides.slice(0, -1).reduce((n, s) => n + palavras(`${tituloVisivel(s)} ${s.texto ?? ""}`).length, 0);
}

/** O carrossel cuja história passa do orçamento do post: ideia demais, e a ideia sai, nunca a frase. */
export function postLongo(p: PostGerado): Reprovacao[] {
  if (decisoesBrunoR20Ligada()) return [];
  if (!ehCarrossel(p) || (p.slides ?? []).some(listaNoTexto)) return [];
  const n = palavrasDaHistoria(p);
  if (n <= PALAVRAS_DO_POST.max) return [];
  return [{
    codigo: "post-longo",
    corrigir: `a história tem ${n} palavras nas lâminas: o post mira de ${PALAVRAS_DO_POST.min} a ${PALAVRAS_DO_POST.max}, contando um fio só; tire a ideia que não é do fio (outro caso, outra causa, um conselho que a história não preparou), nunca aperte a frase`,
    aviso: "post com ideia demais",
  }];
}

// ---------- titulo-cortado ----------

/** Por que o título não fecha a frase (null quando ela é inteira ou continua no texto, que a arte desenha numa letra só). */
function porQueCortado(titulo: string, texto: string): string | null {
  const f = frasePartidaComMotivo(titulo, texto);
  return f.tipo === "sem-sentido" ? f.motivo : null;
}

/** As lâminas (índice desde 0) com a frase cortada sem sentido entre o título e o texto. */
export function laminasTituloCortado(p: PostGerado): number[] {
  return laminasLidas(p).filter(({ titulo, texto }) => porQueCortado(titulo, texto)).map(({ i }) => i);
}

export function tituloCortado(p: PostGerado): Reprovacao[] {
  const ls = laminasLidas(p).flatMap(({ i, titulo, texto }) => {
    const r = porQueCortado(titulo, texto);
    return r ? [{ i, r, titulo }] : [];
  });
  if (!ls.length) return [];
  return [{
    codigo: "titulo-cortado",
    laminas: ls.map((l) => l.i),
    corrigir: `${ls.map((l) => `lâmina ${l.i + 1}, "${curto(l.titulo)}": ${l.r}`).join("; ")}. A frase ficou cortada sem sentido: o título é uma frase que se entende sozinha e o texto é outra frase com verbo, ou o título começa a frase e o texto a termina, em minúscula (a arte desenha a frase numa letra só); o termo explicado vem com verbo ou dois-pontos`,
    aviso: "frase cortada entre o título e o texto",
  }];
}

// ---------- eu-na-frente ----------

/** Palavras terminadas em "ei" que não são verbo na primeira pessoa. */
const EI_NAO_VERBO = new Set(["lei", "rei", "mei", "bei", "geleia"]);
/** Tira as falas entre aspas (a primeira pessoa de quem fala fica). */
const semFalas = (t: string) => t.replace(/"[^"]*"|“[^”]*”/g, " ");

/** A frase que abre com "eu" ou com verbo na primeira pessoa do pretérito ("pedi" fica de fora: ambíguo). */
function abreComEu(f: string): boolean {
  const w = tokens(f)[0] ?? "";
  return w === "eu" || (/^\p{L}{3,}ei$/u.test(w) && !EI_NAO_VERBO.has(w));
}

/** As frases das lâminas (sem a chamada) que abrem com "eu", fora das falas entre aspas. */
function frasesComEu(p: PostGerado): { i: number; frase: string }[] {
  return laminasLidas(p).flatMap(({ i, titulo, texto }) => {
    // O texto que continua o título (minúscula) não abre frase: a frase é a do título.
    const fs = [...frasesDe(semFalas(titulo)), ...frasesDe(semFalas(texto)).filter((f, k) => k > 0 || !/^\p{Ll}/u.test(f))];
    const f = fs.find(abreComEu);
    return f ? [{ i, frase: f }] : [];
  });
}

export const laminasEuNaFrente = (p: PostGerado): number[] => frasesComEu(p).map((x) => x.i);

/**
 * A frase da legenda que abre com "eu", fora das falas e do último parágrafo (a chamada, em que a marca fala com quem
 * lê): a legenda conta a mesma história das lâminas, pelo papel (na pets da v2 refeita, as lâminas diziam "a dona da
 * creche observou" e a legenda "Eu fiquei olhando").
 */
export function fraseComEuNaLegenda(p: PostGerado): string | null {
  const paragrafos = (p.legendas?.[p.rede_principal] ?? "").split(/\n+/).map((x) => x.trim()).filter((x) => /\p{L}/u.test(x) && !/^#/.test(x));
  return paragrafos.slice(0, -1).flatMap((x) => frasesDe(semFalas(x))).find(abreComEu) ?? null;
}

export function euNaFrente(p: PostGerado): Reprovacao[] {
  // Rodada 19, Onda 5B (NOTAS_R19=1): o post do founder é contado por ele, em primeira pessoa; o "eu" na frente só é achado no post da marca.
  if (notasR19Ligada() && p.trilho === "founder") return [];
  const fs = frasesComEu(p);
  const daLegenda = ehCarrossel(p) ? fraseComEuNaLegenda(p) : null;
  if (!fs.length && !daLegenda) return [];
  return [{
    codigo: "eu-na-frente",
    laminas: fs.map((x) => x.i),
    ...(daLegenda ? { legenda: true } : {}),
    corrigir: `${[...fs.map((x) => `lâmina ${x.i + 1}: "${curto(x.frase)}"`), ...(daLegenda ? [`legenda: "${curto(daLegenda)}"`] : [])].join("; ")}: narre pelo papel, na terceira pessoa, com quem faz e o que faz ("a recepcionista remarcou", "o mecânico trocou"); a primeira pessoa fica só na fala entre aspas e na chamada`,
    aviso: "frase que abre com \"eu\" em vez do papel de quem age",
  }];
}

// ---------- personagem-sem-papel ----------

/** Palavra antes do nome que não é papel (artigo, preposição, conjunção): "a Vânia", "com o Thor". */
const ANTES_SEM_PAPEL = new Set(["o", "a", "os", "as", "e", "que", "de", "do", "da", "dos", "das", "com", "em", "no", "na", "pra", "pro", "para", "por", "pelo", "pela", "seu", "dona", "dono", "sua", "meu", "minha", "um", "uma"]);
const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Depois da auditoria de cobertura (M2): o nome próprio que age sem o campo `personagens` do estrategista. É nome a
 * palavra com maiúscula que abre uma frase e age (a palavra seguinte não tem maiúscula e a frase tem verbo) e que aparece
 * também depois de artigo ou preposição ("Vânia apagou a mensagem" e, depois, "A Vânia, dona de uma escola").
 */
function nomesQueAgem(textos: string[]): string[] {
  const frases = textos.flatMap((t) => frasesDe(semFalas(t)));
  // No meio da frase, depois do artigo ou da preposição de quem é gente ("a Vânia", "do Thor", "com a Ana"): o nome
  // comum com maiúscula depois de dois-pontos ou numa lista técnica ("Corta para: Meu pai", "tipos de Manteiga") não conta.
  const noMeio = new Set(frases.flatMap((f) => [...f.matchAll(/(?<=(?:^|\s)(?:o|a|do|da|com|pra|pro|para|dona|dono|seu)\s+)(\p{Lu}\p{Ll}{2,})\b/giu)].map((m) => m[1]).filter((w) => /^\p{Lu}/u.test(w))));
  const abrem = frases.flatMap((f) => {
    const m = f.match(/^["“(]?(\p{Lu}\p{Ll}{2,})\s+(\p{Ll}\S*)/u);
    return m && noMeio.has(m[1]) && temVerbo(f) ? [m[1]] : [];
  });
  return [...new Set(abrem)];
}

/**
 * Os personagens com nome próprio que aparecem pela primeira vez, no gancho ou numa lâmina, sem o papel ali: os que o
 * estrategista marcou (o papel com as palavras dele, metade dos radicais, pelo menos um) e os nomes que agem achados no
 * texto. O papel também vale em aposto, depois do nome ("a Ana, a gerente da loja"), ou como palavra logo antes dele
 * ("a gerente Ana"). O personagem sem nome (o próprio papel) não entra.
 */
function personagensSoltos(p: PostGerado): { quem: string; onde: number }[] {
  const slides = p.slides ?? [];
  // -1 é o gancho, quando ele não é o título da capa.
  const gancho = (p.gancho ?? "").trim();
  const capa = slides[0] ? `${tituloVisivel(slides[0])}\n${slides[0].texto ?? ""}` : "";
  const lugares: { onde: number; texto: string }[] = [
    ...(gancho && !semAcento(capa).includes(semAcento(gancho)) ? [{ onde: -1, texto: gancho }] : []),
    ...slides.map((s, k) => ({ onde: k, texto: `${tituloVisivel(s)}\n${s.texto ?? ""}` })),
  ];
  const marcados = (p.personagens ?? []).filter((x) => x?.quem?.trim() && x?.papel?.trim() && /^\p{Lu}/u.test(x.quem.trim()));
  const nomeDe = (quem: string) => quem.trim().split(/\s+/).filter((w) => !["seu", "dona", "dono", "dr", "dra"].includes(semAcento(w))).at(-1) ?? "";
  const jaMarcados = new Set(marcados.map((x) => semAcento(nomeDe(x.quem))));
  const achados = ehCarrossel(p) ? nomesQueAgem(lugares.map((l) => l.texto)).filter((n) => !jaMarcados.has(semAcento(n))) : [];
  const todos = [...marcados.map((x) => ({ quem: x.quem, nome: nomeDe(x.quem), papel: x.papel })), ...achados.map((n) => ({ quem: n, nome: n, papel: "" }))];
  return todos.flatMap(({ quem, nome, papel }) => {
    const n = semAcento(nome);
    if (!n) return [];
    const re = new RegExp(`(?:^|[^\\p{L}])${escapar(n)}(?=$|[^\\p{L}])`, "u");
    const l = lugares.find((x) => re.test(semAcento(x.texto)));
    if (!l) return [];
    const r = [...radicais(papel)];
    const comRadicais = r.filter((x) => radicais(l.texto).has(x)).length;
    if (r.length && comRadicais >= 1 && comRadicais >= r.length / 2) return [];
    const t = semAcento(l.texto);
    // O aposto: o nome seguido de vírgula ("a Ana, a gerente", "o Léo, 58 anos").
    if (new RegExp(`${escapar(n)}\\s*,`, "u").test(t)) return [];
    // O papel logo antes do nome ("a gerente Ana", "o labrador Thor").
    const antes = t.match(new RegExp(`(\\p{L}+)\\s+${escapar(n)}(?=$|[^\\p{L}])`, "u"))?.[1];
    return antes && !ANTES_SEM_PAPEL.has(antes) ? [] : [{ quem, onde: l.onde }];
  });
}

export const personagensSemPapel = (p: PostGerado): string[] => personagensSoltos(p).map((x) => x.quem);

export function personagemSemPapel(p: PostGerado): Reprovacao[] {
  const xs = personagensSoltos(p);
  if (!xs.length) return [];
  const papel = new Map((p.personagens ?? []).map((x) => [x.quem, x.papel]));
  return [{
    codigo: "personagem-sem-papel",
    laminas: [...new Set(xs.map((x) => x.onde).filter((k) => k >= 0))],
    corrigir: `${xs.map((x) => `"${x.quem}" aparece ${x.onde < 0 ? "no gancho" : `na lâmina ${x.onde + 1}`} sem dizer quem é (${curto(papel.get(x.quem) ?? "", 80)})`).join("; ")}: na primeira vez, o nome vem junto do papel ("a Ana, a gerente da loja"), ou entra só o papel; quem nunca ouviu falar da marca precisa saber quem age antes de a pessoa agir`,
    aviso: "personagem que aparece sem dizer quem é",
  }];
}

/** Os alertas do texto claro (só o log, nunca reescrita): o post longo. */
export const alertasDoTexto = (p: PostGerado): Reprovacao[] => postLongo(p);

/** Os portões do texto claro. */
export function portaoClaro(p: PostGerado): Reprovacao[] {
  return [...moldeAMostra(p), ...enumeracaoSemVerbo(p), ...tempoRefrao(p), ...termoSemExplicacao(p), ...tituloCortado(p), ...euNaFrente(p), ...personagemSemPapel(p)];
}
