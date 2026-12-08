import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
// Rodada 10, segunda volta: o que o portão ainda acusa depois da reescrita e dá para resolver sem o founder sai
// resolvido em código (a banca viu 65% dos posts com algo para revisar). Tweet que não coube em 20 palavras vira
// carrossel (regra do Bruno: "se a ideia não cabe em 20 palavras, vira carrossel"), gancho longo fica com a primeira
// frase que cabe, e a frase de chamada sai do slide do meio. Puro, sem IA.
import type { PostGerado, SlidePost } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { CHAMADA_GENERICA, comentarioNoGancho, comMoeda, CTA, fimSemChamadaEm, fraseDeBastidor, grifoCortaNome, lacunaDeTitulo, MAX_FRASES_LAMINA, MAX_LAMINAS, MAX_PALAVRAS_TITULO_LAMINA, destaqueSemMoeda, LINHA_NUMERADA, MAX_PALAVRAS_GANCHO, MAX_PALAVRAS_LAMINA, palavras, tetosDoPost, portao, postComListaDoLote, PROMETE_ITENS as PROMETE_ITENS_SLIDE, PROMETE_PERGUNTAS, semAcento, slidesQuePrometem, temListaNumerada, tituloRepeteDestaque, type ContextoPortao } from "./portao";
import { conteudo, quaseIgual, sentencas } from "./portao-roteiro";
import { PALAVRAS_RODAPE_CAPA } from "@/lib/motor/regua";
import { TIPOS_CHAMADA } from "@/lib/motor/constantes";
import { chamadaDeReservaDoPost, tiposNoFim } from "@/lib/motor/chamadas";

const semVisual = (s: SlidePost): SlidePost => {
  const { visual: _v, ...resto } = s;
  void _v;
  return resto;
};

/** Frases do gancho (a mesma conta do portão). */
const frasesDoGancho = (t: string) => t.split(/[.!?…]+(?=\s|$)/).filter((f) => f.trim()).length;

/** Frases de um texto (ponto, exclamação, interrogação ou reticências seguidos de espaço). */
const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter(Boolean);

/**
 * A primeira frase (ou as duas primeiras, juntas) que cabem no limite do gancho; null se nenhuma cabe. Rodada 14: o
 * limite é o do post (com DNA do viral, o tamanho do gancho do viral com folga; sem, 12).
 */
export function ganchoQueCabe(gancho: string, teto: number = MAX_PALAVRAS_GANCHO): string | null {
  if (decisoesBrunoR20Ligada()) return null;
  const fs = frasesDe(gancho);
  if (fs.length >= 2 && palavras(`${fs[0]} ${fs[1]}`).length <= teto) return `${fs[0]} ${fs[1]}`;
  return fs.length && palavras(fs[0]).length <= teto && fs.length > 1 ? fs[0] : null;
}

/**
 * Volta final (texto por lâmina até ~25 palavras): a frase longa demais para uma lâmina parte no ponto natural mais
 * perto do meio (vírgula, " e ", " mas ", " porque "), e a segunda parte começa com maiúscula.
 */
export function partirFrase(f: string, teto = MAX_PALAVRAS_LAMINA): string[] {
  if (decisoesBrunoR20Ligada()) return [f];
  if (palavras(f).length <= teto) return [f];
  const cortes = [...f.matchAll(/,\s+|\s+(?=(?:e|mas|porque|só que|então)\s)/g)].map((m) => ({ i: m.index!, fim: m.index! + m[0].length }));
  if (!cortes.length) return [f];
  const meio = f.length / 2;
  const c = cortes.sort((a, b) => Math.abs(a.i - meio) - Math.abs(b.i - meio))[0];
  const a = f.slice(0, c.i).trim().replace(/[,;]$/, "");
  const b = f.slice(c.fim).trim();
  if (!a || !b) return [f];
  return [`${a}.`, `${b[0].toUpperCase()}${b.slice(1)}`];
}

/**
 * O print de tweet que não coube vira carrossel de prints (fio). Rodada 15 (pedido do Bruno: "um carrossel de print
 * tweet explicando a história"): a lâmina 1 é o gancho, uma linha; depois um tweet por frase (até 8), na voz de quem
 * assina, e a chamada no último. Antes virava capa-gancho, com as frases soltas como títulos.
 */
export function tweetParaCarrossel(p: PostGerado): PostGerado {
  const s = p.slides?.[0];
  const tweet = (s?.texto?.trim() || s?.titulo?.trim()) ?? "";
  const gancho = p.gancho.trim();
  const frases = frasesDe(tweet).filter((f) => f.replace(/[.!?…]+$/, "").trim() !== gancho.replace(/[.!?…]+$/, "").trim());
  const meio: SlidePost[] = frases.flatMap(partirFrase).slice(0, 8).map((f) => ({ titulo: "", texto: f }));
  const fim: SlidePost[] = p.chamada_final?.trim() ? [{ titulo: "", texto: p.chamada_final.trim() }] : [];
  return { ...p, formato: "carrossel", template: "print-x", formato_motor: "print_de_tweet", fio: true, slides: [{ titulo: "", texto: gancho }, ...meio, ...fim] };
}

/**
 * Rodada 15 (contrato do fio): no carrossel de prints, o gancho é sempre a linha da lâmina 1. Depois das reescritas e
 * consertos (que mexem no gancho e nas lâminas em separado), o gancho volta a ser a lâmina 1.
 */
export function comGanchoDoFio(p: PostGerado): PostGerado {
  const primeira = p.fio ? (p.slides?.[0]?.texto ?? "").trim() : "";
  return primeira && primeira !== p.gancho ? { ...p, gancho: primeira } : p;
}

/** Tira dos slides do meio as frases de chamada para agir (a chamada fica no último slide e na legenda). */
function semChamadaNoMeio(p: PostGerado): PostGerado {
  const n = p.slides.length;
  const limpa = (t: string) => frasesDe(t).filter((f) => !CTA.test(semAcento(f))).join(" ");
  const slides = p.slides.map((s, i) => (i === 0 || i === n - 1 ? s : { ...s, titulo: limpa(s.titulo ?? ""), texto: limpa(s.texto ?? "") }));
  return { ...p, slides };
}

/**
 * Conserta no post o que os códigos que sobraram permitem: print-x-longo, gancho-longo e cta-no-meio. O que não tiver
 * conserto em código fica como está (vai para a segunda reescrita ou para revisão).
 */
export function consertarPost(p: PostGerado, codigos: readonly string[]): PostGerado {
  let out = p;
  if (codigos.includes("print-x-longo") && out.template === "print-x" && !out.fio) out = tweetParaCarrossel(out);
  if (codigos.includes("gancho-longo") && out.fio) {
    // No fio, o gancho é a lâmina 1: encurta a lâmina 1 (o resto vira o começo da lâmina 2) e o gancho segue ela.
    const teto = tetosDoPost(out).gancho;
    const linha = (out.slides[0]?.texto ?? "").trim();
    const curto = ganchoQueCabe(linha, teto);
    if (curto) {
      const resto = linha.slice(curto.length).trim();
      const [primeira, segunda, ...demais] = out.slides;
      out = { ...out, gancho: curto, slides: [{ ...primeira, texto: curto }, ...(segunda ? [{ ...segunda, texto: [resto, segunda.texto].filter(Boolean).join(" ") }] : []), ...demais] };
    }
  } else if (codigos.includes("gancho-longo") && !(palavras(out.gancho).length <= tetosDoPost(out).gancho && frasesDoGancho(out.gancho) <= tetosDoPost(out).frases)) {
    const teto = tetosDoPost(out).gancho;
    const curto = ganchoQueCabe(out.gancho, teto);
    if (curto) {
      const capaIgual = out.slides[0]?.titulo?.trim() === out.gancho.trim();
      // Rodada 15 (prova da Forja: "Receber ficou fácil." perdeu a metade que abria o mistério): no carrossel, o resto do
      // gancho vai para o texto da capa, quando ele está vazio, e o mistério fica.
      const resto = out.gancho.trim().slice(curto.length).trim();
      const levaResto = out.template === "capa-gancho" && !!resto && !(out.slides[0]?.texto ?? "").trim();
      // Rodada 15, volta 2: no gancho do estrategista, o corte só vale se o resto cabe no texto da capa (senão o
      // mistério se perde: o gancho fica inteiro e o log conta).
      const protegido = !!out.estrategia_assunto && !!resto && (!levaResto || palavras(resto).length > PALAVRAS_RODAPE_CAPA);
      if (!protegido) out = { ...out, gancho: curto, slides: out.slides.map((s, i) => (i === 0 && (capaIgual || out.template === "capa-gancho") && palavras(s.titulo ?? "").length > teto ? { ...s, titulo: curto, ...(levaResto ? { texto: resto } : {}) } : s)) };
    }
  }
  if (codigos.includes("cta-no-meio") && out.template === "capa-gancho") out = semChamadaNoMeio(out);
  // Últimos consertos da R15: a oração que só comenta a cena sai do gancho (e da capa e da lâmina 1 do fio, quando são iguais).
  if (codigos.includes("gancho-com-comentario")) {
    const c = comentarioNoGancho(out.gancho);
    if (c) {
      const antigo = out.gancho.trim();
      const legenda = out.legendas?.[out.rede_principal];
      out = {
        ...out,
        gancho: c.sem,
        slides: out.slides.map((s, i) => (i === 0 ? { ...s, ...(s.titulo?.trim() === antigo ? { titulo: c.sem } : {}), ...(s.texto?.trim() === antigo ? { texto: c.sem } : {}) } : s)),
        ...(legenda?.startsWith(antigo) ? { legendas: { ...out.legendas, [out.rede_principal]: c.sem + legenda.slice(antigo.length) } } : {}),
      };
    }
  }
  // Rodada 13: a régua das notas do Bruno que o código resolve sozinho.
  // Últimos consertos da R15 (lâmina com título vazio no meio do carrossel): sai o número em destaque repetido, o título
  // fica (o número já está nele).
  if (codigos.includes("rotulo-repete-destaque")) out = { ...out, slides: out.slides.map((s) => (tituloRepeteDestaque(s) ? semVisual(s) : s)) };
  if (codigos.includes("lamina-sem-titulo")) out = comTituloNasLaminas(out);
  if (codigos.includes("bastidor-na-tela")) out = semBastidor(out);
  if (codigos.includes("grifo-corta-nome")) out = semGrifoCortado(out);
  if (codigos.includes("fim-sem-chamada")) out = comChamadaNoFim(out).post;
  if (codigos.includes("dinheiro-sem-moeda")) out = comMoedaNoPost(out);
  if ((codigos.includes("capa-rodape-longo") || codigos.includes("capa-repete-titulo")) && out.template === "capa-gancho" && out.slides[0]) out = { ...out, slides: [{ ...out.slides[0], texto: "" }, ...out.slides.slice(1)] };
  if (codigos.includes("slide-promete")) out = comItensDaLegenda(out);
  return out;
}

/**
 * Últimos consertos da R15: a lâmina do meio sem título ganha a primeira frase do texto como título, quando ela é curta
 * (até o teto do título) e sobra texto depois dela. Sem frase assim, fica para a reescrita.
 */
export function comTituloNasLaminas(p: PostGerado): PostGerado {
  let out = p;
  for (let i = lacunaDeTitulo(out), voltas = 0; i >= 0 && voltas < out.slides.length; i = lacunaDeTitulo(out), voltas++) {
    const s = out.slides[i];
    const [primeira, ...resto] = frasesDe(s.texto ?? "");
    if (!primeira || !resto.length || palavras(primeira).length > MAX_PALAVRAS_TITULO_LAMINA) break;
    out = { ...out, slides: out.slides.map((x, k) => (k === i ? { ...x, titulo: primeira, texto: resto.join(" ") } : x)) };
  }
  return out;
}

// ---------- Juiz da amostra final da R15 (pedidos explícitos do Bruno) ----------

/** Só as frases que não falam de como o post é montado (a quebra de linha fica). */
const semFrasesDeBastidor = (t: string) =>
  t.split("\n").map((l) => (fraseDeBastidor(l) ? frasesDe(l).filter((f) => !fraseDeBastidor(f)).join(" ") : l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** A frase do bastidor da máquina sai do texto das lâminas e da legenda (o título fica para a reescrita). */
export function semBastidor(p: PostGerado): PostGerado {
  const slides = p.slides.map((s) => (fraseDeBastidor(s.texto ?? "") ? { ...s, texto: semFrasesDeBastidor(s.texto ?? "") } : s));
  const legendas = Object.fromEntries(Object.entries(p.legendas ?? {}).map(([r, l]) => [r, fraseDeBastidor(l ?? "") ? semFrasesDeBastidor(l ?? "") : l])) as PostGerado["legendas"];
  return { ...p, slides, legendas };
}

/** O grifo que corta um nome sai (a arte escolhe outro trecho ou fica sem). */
export function semGrifoCortado(p: PostGerado): PostGerado {
  const slides = p.slides.map((s) => {
    const todo = `${s.titulo ?? ""}\n${s.texto ?? ""}`;
    if (s.visual?.tipo === "grifo" && grifoCortaNome(todo, s.visual.trecho)) return semVisual(s);
    if (s.visual?.tipo === "foto" && s.visual.grifo && grifoCortaNome(todo, s.visual.grifo)) {
      const { grifo: _g, ...visual } = s.visual;
      void _g;
      return { ...s, visual };
    }
    return s;
  });
  return { ...p, slides };
}

export const AVISO_CHAMADA_DE_RESERVA = "Escrevi uma chamada simples no fim do post. Troque pelas suas palavras se quiser.";

/** A frase que pede uma ação, de um texto (a última). */
const chamadaDoTexto = (t: string) => [...frasesDe(t)].reverse().find((f) => tiposNoFim([f]).size > 0 && !/\?\s*$/.test(f)) ?? [...frasesDe(t)].reverse().find((f) => tiposNoFim([f]).size > 0);

/**
 * A chamada que já existe (a chamada final, o fim da legenda ou a última lâmina) vai para onde falta: o fim da última
 * lâmina (ou uma lâmina nova, quando não cabe e há espaço) e o fim da legenda, antes das hashtags. Com `reserva`, sem
 * nenhuma chamada na peça, entra a chamada simples do tipo (chamadaDeReservaDoPost) e o post ganha a sugestão.
 */
export function comChamadaNoFim(p: PostGerado, reserva = false, op: { semCaptacao?: boolean } = {}): { post: PostGerado; reservou: boolean } {
  const f = fimSemChamadaEm(p);
  if (!f.lamina && !f.legenda) return { post: p, reservou: false };
  const slides = p.slides ?? [];
  const ultimo = slides.length > 1 ? slides[slides.length - 1] : undefined;
  const legenda = p.legendas?.[p.rede_principal] ?? "";
  const pars = legenda.trim().split(/\n\s*\n/);
  const tags: string[] = [];
  while (pars.length > 1 && /^(#\S+\s*)+$/.test(pars[pars.length - 1].trim())) tags.unshift(pars.pop()!);
  const existente = (p.chamada_final && tiposNoFim([p.chamada_final]).size ? p.chamada_final.trim() : undefined)
    ?? (f.legenda ? undefined : chamadaDoTexto(pars.slice(-2).join("\n")))
    ?? (ultimo && !f.lamina ? chamadaDoTexto(`${ultimo.titulo ?? ""}\n${ultimo.texto ?? ""}`) : undefined);
  const frase = existente ?? (reserva ? chamadaDeReservaDoPost({ ...p, ...(op.semCaptacao ? { semCaptacao: true } : {}) }) : undefined);
  if (!frase) return { post: p, reservou: false };
  let out = p;
  if (f.lamina && ultimo) {
    const junto = [ultimo.texto ?? "", frase].filter((x) => x.trim()).join(" ");
    const cabe = palavras(junto).length <= MAX_PALAVRAS_LAMINA && frasesDe(junto).length <= MAX_FRASES_LAMINA;
    out = { ...out, slides: cabe || slides.length >= MAX_LAMINAS ? [...slides.slice(0, -1), { ...ultimo, texto: junto }] : [...slides, { titulo: "", texto: frase }] };
  }
  if (f.legenda && legenda.trim()) out = { ...out, legendas: { ...out.legendas, [p.rede_principal]: [...pars, frase, ...tags].join("\n\n") } };
  const reservou = !existente;
  if (reservou) out = { ...out, precisa_revisao: [...new Set([...(((out as { precisa_revisao?: string[] }).precisa_revisao) ?? []), AVISO_CHAMADA_DE_RESERVA])] } as PostGerado;
  return { post: out, reservou };
}

/** Linha de lista da legenda (marcador ou número), sem o marcador. */
const ITEM_DE_LISTA = /^\s*(?:\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑]|\d️?⃣)\s*(\S.*)$/u;

/**
 * Pauta de verificação da R13: o slide do meio que promete itens e não entrega ganha os itens que a legenda já tem
 * (linhas de lista; no slide que promete perguntas, as perguntas da legenda fora do gancho), num visual "checklist" de
 * 2 a 6 itens. Sem itens na legenda, fica como está (vai à reescrita). Sem IA.
 */
export function comItensDaLegenda(p: PostGerado): PostGerado {
  const quais = slidesQuePrometem(p);
  if (!quais.length) return p;
  const legenda = p.legendas?.[p.rede_principal] ?? "";
  const lista = legenda.split("\n").map((l) => ITEM_DE_LISTA.exec(l)?.[1]?.trim()).filter((x): x is string => !!x);
  const corpo = legenda.split(/\n\s*\n/).slice(1).join("\n");
  const perguntas = corpo.split(/\n|(?<=[.!?…:])\s+/).map((f) => f.trim()).filter((f) => /\?$/.test(f) && palavras(f).length >= 3);
  const curto = (t: string) => (t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t);
  let slides = p.slides;
  for (const i of quais) {
    const s = slides[i];
    const itens = lista.length >= 2 ? lista : PROMETE_PERGUNTAS.test(semAcento(s.titulo ?? "")) ? perguntas : [];
    if (itens.length < 2 || (s.visual && s.visual.tipo !== "checklist")) continue;
    slides = slides.map((x, k) => (k === i ? { ...x, visual: { tipo: "checklist" as const, itens: [...new Set(itens)].slice(0, 6).map(curto) } } : x));
  }
  return slides === p.slides ? p : { ...p, slides };
}

/** Rodada 13: R$ no dinheiro que veio sem moeda, em todo texto do post (e no número em destaque de dinheiro). */
function comMoedaNoPost(p: PostGerado): PostGerado {
  const slides = p.slides.map((s) => {
    const base = { ...s, titulo: comMoeda(s.titulo ?? ""), texto: comMoeda(s.texto ?? "") };
    if (s.visual?.tipo !== "numero") return base;
    const destaque = destaqueSemMoeda(s) ? `R$ ${s.visual.destaque.trim()}` : s.visual.destaque;
    return { ...base, visual: { ...s.visual, destaque, ...(s.visual.legenda ? { legenda: comMoeda(s.visual.legenda) } : {}) } };
  });
  const legendas = Object.fromEntries(Object.entries(p.legendas ?? {}).map(([k, v]) => [k, comMoeda(v ?? "")])) as PostGerado["legendas"];
  return {
    ...p,
    gancho: comMoeda(p.gancho),
    slides,
    legendas,
    ...(p.destaque ? { destaque: comMoeda(p.destaque) } : {}),
    ...(p.chamada_final ? { chamada_final: comMoeda(p.chamada_final) } : {}),
  };
}

/** Códigos que o código resolve sem o modelo (Rodada 13): consertados antes de pedir reescrita. */
const SO_CODIGO = ["fim-sem-chamada", "bastidor-na-tela", "grifo-corta-nome", "lamina-sem-titulo", "rotulo-repete-destaque", "dinheiro-sem-moeda", "capa-rodape-longo", "slide-promete", "capa-repete-titulo", "gancho-com-comentario"];

/** Rodada 13: conserta no post, sem IA, o que a régua do Bruno resolve em código (rótulo repetido, R$, rodapé). */
/**
 * Rodada 15 (plano de chamadas): o título de lâmina que é só o nome de um tipo de chamada ("Chamar no direct") é rótulo
 * do sistema, não texto de post: sai (o texto da lâmina fica).
 */
const ROTULOS_DE_CHAMADA = new Set(TIPOS_CHAMADA.map((t) => semAcento(t.nome).replace(/[^\p{L}\p{N} ]/gu, "").trim()));
export function semRotuloDeChamada(p: PostGerado): PostGerado {
  const rotulo = (t: string) => ROTULOS_DE_CHAMADA.has(semAcento(t).replace(/[^\p{L}\p{N} ]/gu, "").trim());
  if (!(p.slides ?? []).some((s) => rotulo(s.titulo ?? ""))) return p;
  return { ...p, slides: p.slides.map((s) => (rotulo(s.titulo ?? "") ? { ...s, titulo: "" } : s)) };
}

export function consertosDeCodigo(p: PostGerado, ctx: ContextoPortao = {}): PostGerado {
  const base = itensPrometidosNoVisual(semRotuloDeChamada(p));
  const cods = portao(base, ctx).map((r) => r.codigo).filter((c) => SO_CODIGO.includes(c));
  return cods.length ? consertarPost(base, cods) : base;
}

/** Pergunta ou linha de lista de um texto, sem o marcador. */
const itensDoTexto = (t: string): string[] => {
  const linhas = t.split("\n").map((l) => ITEM_DE_LISTA.exec(l)?.[1]?.trim()).filter((x): x is string => !!x);
  if (linhas.length >= 2) return linhas;
  const perguntas = frasesDe(t).filter((f) => /\?$/.test(f));
  return perguntas.length >= 2 && perguntas.length === frasesDe(t).length ? perguntas : [];
};

/**
 * Rodada 14, volta 1 do juiz ("a lâmina promete as perguntas e sai em branco"): o slide cujo título promete itens e
 * traz os itens soltos no texto (linhas de lista, ou só perguntas) leva os itens num visual "checklist", completos,
 * que é o que a arte desenha como lista; o texto do slide fica vazio (o visual já diz tudo). Puro, sem IA.
 */
export function itensPrometidosNoVisual(p: PostGerado): PostGerado {
  if (p.template !== "capa-gancho") return p;
  let mudou = false;
  const slides = (p.slides ?? []).map((s, i) => {
    if (i === 0 || s.visual || !PROMETE_ITENS_SLIDE.test(semAcento(s.titulo ?? ""))) return s;
    const itens = itensDoTexto(s.texto ?? "");
    if (itens.length < 2 || itens.length > 6) return s;
    mudou = true;
    return { ...s, texto: "", visual: { tipo: "checklist" as const, itens } };
  });
  return mudou ? { ...p, slides } : p;
}

/**
 * Rodada 13: no lote, só um post com lista numerada na legenda fica com ela (o que a pauta marcou com pode_lista; sem
 * ele, o primeiro); nos outros, a lista vira frases num parágrafo (sem os números), no mesmo lugar. O post sem lista
 * fica igual (mesmo objeto).
 */
export function consertarListasDoLote(posts: PostGerado[]): PostGerado[] {
  const fica = postComListaDoLote(posts);
  if (fica < 0) return posts;
  return posts.map((p, i) => {
    if (i === fica || !temListaNumerada(p)) return p;
    const rede = p.rede_principal;
    const linhas = (p.legendas[rede] ?? "").split("\n");
    const out: string[] = [];
    let frases: string[] = [];
    const fechar = () => {
      if (frases.length) out.push(frases.join(" "));
      frases = [];
    };
    for (const l of linhas) {
      if (LINHA_NUMERADA.test(l)) {
        const t = l.replace(/^\s*(\d{1,2}\s*[.)º°-]|\d️?⃣)\s*/u, "").trim();
        frases.push(/[.!?…]$/.test(t) ? t : `${t}.`);
      } else {
        fechar();
        out.push(l);
      }
    }
    fechar();
    return { ...p, legendas: { ...p.legendas, [rede]: out.join("\n") } };
  });
}

// ---------- Roteiros ----------

/** "pra" e "pro" viram "para" e "para o" no que aparece escrito (a regra pede um jeito só, e o prompt pede "para"). */
function comPara(t: string): string {
  const troca: Record<string, string> = { pra: "para", pro: "para o", pros: "para os", pras: "para as" };
  return t.replace(/(^|[^\p{L}])(pra|pro|pros|pras)(?=[^\p{L}]|$)/giu, (_m, antes: string, w: string) => {
    const novo = troca[w.toLowerCase()];
    return antes + (w[0] === w[0].toUpperCase() ? novo[0].toUpperCase() + novo.slice(1) : novo);
  });
}

/** Texto de tela do gancho a partir do gancho: a primeira frase, se couber em 42 caracteres; senão as palavras que cabem. */
export function ganchoTelaDoGancho(gancho: string): string {
  const primeira = frasesDe(gancho)[0] ?? gancho;
  const limpa = primeira.replace(/[.…]+$/, "").trim();
  if (limpa.length <= 42) return limpa;
  let out = "";
  for (const w of limpa.split(/\s+/)) {
    if (`${out} ${w}`.trim().length > 42) break;
    out = `${out} ${w}`.trim();
  }
  return out.replace(/[\s,;:]+$/, "");
}

/**
 * Conserta no roteiro o que dá em código: gancho longo (a frase que cabe), texto de tela do gancho que falta (sai do
 * gancho), "pra"/"para" no que aparece escrito, frase repetida (sai da cena; a chamada final fica) e chamada no meio
 * (sai das cenas antes da última).
 */
export function consertarRoteiro(r: RoteiroVideo, codigos: readonly string[]): RoteiroVideo {
  let out = r;
  if (codigos.includes("gancho-longo")) {
    const curto = ganchoQueCabe(out.gancho);
    if (curto) out = { ...out, gancho: curto };
  }
  if (codigos.includes("gancho-tela-ausente") && !out.gancho_tela?.trim()) out = { ...out, gancho_tela: ganchoTelaDoGancho(out.gancho) };
  if (codigos.includes("pra-para")) {
    out = { ...out, gancho: comPara(out.gancho), ...(out.gancho_tela ? { gancho_tela: comPara(out.gancho_tela) } : {}), cenas: out.cenas.map((c) => (c.tela ? { ...c, tela: comPara(c.tela) } : c)) };
  }
  if (codigos.includes("cta-no-meio")) {
    const n = out.cenas.length;
    out = { ...out, cenas: out.cenas.map((c, i) => (i < n - 1 ? { ...c, fala: frasesDe(c.fala).filter((f) => !CTA.test(semAcento(f))).join(" ") || c.fala } : c)) };
  }
  if (codigos.includes("fala-repetida") || codigos.includes("cta-no-meio")) {
    // A frase que já está no gancho, numa cena anterior ou na chamada final sai da cena (a chamada final fica no fim).
    const fixas = [...sentencas(out.gancho), ...sentencas(out.chamada_final ?? "")].map(conteudo);
    const vistas: Set<string>[] = [...fixas];
    const cenas = out.cenas.map((c) => {
      const manter = sentencas(c.fala).filter((f) => {
        const w = conteudo(f);
        if (vistas.some((v) => quaseIgual(v, w))) return false;
        vistas.push(w);
        return true;
      });
      return { ...c, fala: manter.join(" ") || c.fala };
    });
    out = { ...out, cenas };
  }
  return out;
}

// ---------- Ortografia (3ª volta da R10) ----------
// A banca viu "à mão à mão" e hashtags com acento ("#hotelzinhoparacães", "#cuiabá") ou repetidas no fim da legenda.
// Consertado em código em toda peça, sem chamada de IA.

/** Até 3 palavras repetidas em seguida, na mesma linha ("à mão à mão", "eu eu"). */
const REPETIDA = /(?<!\p{L})(\p{L}+(?:[ \t]+\p{L}+){0,2})[ \t]+\1(?!\p{L})/giu;
/** Repetições do português falado que ficam. */
const REPETICAO_DE_PROPOSITO = new Set(["ja", "logo", "corre", "tchau", "pisca"]);
const tiraAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

function semRepetida(t: string): string {
  return t.replace(REPETIDA, (m, um: string) => (REPETICAO_DE_PROPOSITO.has(tiraAcento(um).toLowerCase()) ? m : um));
}

/** Hashtag sem acento e cada uma uma vez só no texto (a primeira fica). */
function hashtagsLimpas(t: string): string {
  const vistas = new Set<string>();
  return t
    .replace(/([ \t]*)#([\p{L}\p{N}_]+)/gu, (_m, esp: string, tag: string) => {
      const limpa = tiraAcento(tag);
      const chave = limpa.toLowerCase();
      if (vistas.has(chave)) return "";
      vistas.add(chave);
      return `${esp}#${limpa}`;
    })
    .replace(/[ \t]+$/gm, "");
}

/**
 * Rodada 14 (juiz: "segunda-feira-feira"): a última parte de uma palavra composta repetida depois do hífen
 * ("segunda-feira-feira", "bem-vindo-vindo") fica uma vez só.
 */
const HIFEN_REPETIDO = /(?<!\p{L})(\p{L}+(?:-\p{L}+)*)-(\p{L}+)-\2(?!\p{L})/giu;
const semHifenRepetido = (t: string) => t.replace(HIFEN_REPETIDO, (m, a: string, b: string) => (a.split("-").pop()?.toLowerCase() === b.toLowerCase() ? m : `${a}-${b}`));

/**
 * Rodada 16 (amostra v2: "Elá ficou brava comigo" na legenda, que a revisão por IA deixou passar): palavras que nunca
 * levam acento em português (pronome, artigo, preposição, possessivo, advérbio comum). Com acento, é erro de digitação
 * e o acento sai. Fica de fora quem tem par válido com acento (esta/está, mas/más, para/Pará, por/pôr, pais/país).
 */
const NUNCA_LEVA_ACENTO = new Set(
  ("ela elas ele eles dela delas dele deles nela nelas nele neles aquela aquelas aquele aqueles aquilo essa essas esse esses " +
    "isso isto uma umas num numa minha minhas meu meus sua suas seu seus nossa nossas nosso nossos com sem pela pelas pelo pelos " +
    "como onde quando muito muita muitos muitas ainda depois agora tudo nada nunca sempre ontem gente comigo contigo")
    .split(" "),
);
/** A crase em "àquela", "àquele" e "àquilo" é certa. */
const CRASE_CERTA = /^àquel|^àquil/i;

/** O texto sem acento nas palavras que nunca levam acento, com a mesma caixa. */
export function semAcentoImpossivel(t: string): string {
  return t.replace(/\p{L}+/gu, (w) => {
    const sem = tiraAcento(w);
    if (sem === w || CRASE_CERTA.test(w) || !NUNCA_LEVA_ACENTO.has(sem.toLowerCase())) return w;
    return sem;
  });
}

const texto = (t: string | undefined) => (t ? hashtagsLimpas(semRepetida(semHifenRepetido(semAcentoImpossivel(t)))) : t);
/** O texto do visual do slide com a mesma ortografia (acento, palavra repetida e hífen repetido; hashtag não entra aí). */
const textoVisual = (t: string) => semRepetida(semHifenRepetido(semAcentoImpossivel(t)));
function visualComOrtografia(v: SlidePost["visual"]): SlidePost["visual"] {
  if (!v) return v;
  if (v.tipo === "checklist") return { ...v, itens: v.itens.map(textoVisual) };
  if (v.tipo === "comparacao") return { ...v, antes: textoVisual(v.antes), depois: textoVisual(v.depois) };
  if (v.tipo === "numero") return { ...v, ...(v.legenda ? { legenda: textoVisual(v.legenda) } : {}) };
  return v;
}

/** O post com a ortografia consertada (palavra repetida, hashtag com acento ou repetida). */
export function ortografia(p: PostGerado): PostGerado {
  const vistas = new Set<string>();
  const hashtags = (p.hashtags ?? []).map((h) => tiraAcento(h)).filter((h) => (vistas.has(h.toLowerCase()) ? false : (vistas.add(h.toLowerCase()), true)));
  const legendas = Object.fromEntries(Object.entries(p.legendas ?? {}).map(([k, v]) => [k, texto(v as string)])) as PostGerado["legendas"];
  return {
    ...p,
    gancho: texto(p.gancho) ?? p.gancho,
    slides: (p.slides ?? []).map((s) => ({ ...s, titulo: texto(s.titulo) ?? s.titulo, texto: texto(s.texto) ?? s.texto, ...(s.visual ? { visual: visualComOrtografia(s.visual) } : {}) })),
    legendas,
    hashtags,
    ...(p.chamada_final ? { chamada_final: texto(p.chamada_final) } : {}),
  };
}

/** O roteiro com a ortografia consertada. */
export function ortografiaRoteiro(r: RoteiroVideo): RoteiroVideo {
  return {
    ...r,
    titulo: texto(r.titulo) ?? r.titulo,
    gancho: texto(r.gancho) ?? r.gancho,
    ...(r.gancho_tela ? { gancho_tela: texto(r.gancho_tela) } : {}),
    cenas: r.cenas.map((c) => ({ ...c, fala: texto(c.fala) ?? c.fala, ...(c.tela ? { tela: texto(c.tela) } : {}), ...(c.como_gravar ? { como_gravar: texto(c.como_gravar) } : {}) })),
    chamada_final: texto(r.chamada_final) ?? r.chamada_final,
    legenda: texto(r.legenda) ?? r.legenda,
  };
}

/**
 * Fase 3 (Maestro, opção A): a oração de chamada genérica ("comenta aqui") sai quando a mesma frase já tem outra chamada
 * ligada por "e" ("comenta aqui e me chama no direct" vira "me chama no direct"). Sozinha, a genérica fica: o portão
 * pede a reescrita. Puro.
 */
const GENERICA = CHAMADA_GENERICA.source;
const OUTRA_CHAMADA = String.raw`(?:me |nos |a gente )?(?:chama|chame|chamem|manda|mande|mandem|salva|salve|salvem|envia|envie|responde|responda|conta|conte|marca|marque|fala|fale|escreve|escreva)\b`;
// A oração inteira (com o complemento: "comenta aqui quantos dias leva hoje") até o "e" da outra chamada, ou do "e" ao fim.
const GENERICA_ANTES = new RegExp(String.raw`(?:${GENERICA})[^.!?\n]*?\s+e\s+(?=${OUTRA_CHAMADA})`, "iu");
const GENERICA_DEPOIS = new RegExp(String.raw`(?<=${OUTRA_CHAMADA}[^.!?\n]*?)\s+e\s+(?:${GENERICA})[^.!?\n]*(?=[.!?]|$)`, "iu");
export function semChamadaGenericaDupla(t: string): string {
  if (!t) return t;
  // Os separadores (espaço depois do ponto, quebras de linha) voltam como estavam.
  return t
    .split(/((?<=[.!?])[ \t]+|\n+)/)
    .map((f, k) => {
      if (k % 2) return f;
      const antes = f.replace(GENERICA_ANTES, "");
      const sem = antes !== f ? antes : f.replace(GENERICA_DEPOIS, "");
      // A frase que começava pela genérica volta com maiúscula.
      return sem !== f && /^\s*\p{Ll}/u.test(sem) && !/^\s*\p{Ll}/u.test(f) ? sem.replace(/\p{Ll}/u, (c) => c.toUpperCase()) : sem;
    })
    .join("");
}

/** O roteiro sem a chamada genérica dupla na legenda, na chamada final e nas falas. */
export function roteiroSemChamadaGenericaDupla<R extends RoteiroVideo>(r: R): R {
  return {
    ...r,
    legenda: semChamadaGenericaDupla(r.legenda ?? ""),
    chamada_final: semChamadaGenericaDupla(r.chamada_final ?? ""),
    cenas: (r.cenas ?? []).map((c) => ({ ...c, fala: semChamadaGenericaDupla(c.fala ?? "") })),
  };
}

/**
 * Rodada 16 (prova 2, item 3; corrigido na prova 3): na imagem única de citação, a arte desenha a frase (o texto, ou o
 * gancho quando o texto está vazio) e o título como a linha de autor. Três casos:
 * - o título é a MESMA frase do texto (ou o texto está vazio e o título é a frase): o título sai, a frase fica no texto;
 * - título e texto são as duas batidas do gancho ("Você não desistiu da academia" / "A academia desistiu de você"): o
 *   texto fica com as duas linhas, na ordem do gancho, e o título sai (antes o título saía e a antítese se perdia);
 * - o título é outra frase (um autor de verdade, ou outra coisa): fica como está.
 * O texto que é só uma batida do gancho, sem título, volta a ter o gancho inteiro. Puro e idempotente.
 */
export function citacaoSemRepeticao<P extends PostGerado>(p: P): P {
  const s = p.slides?.[0];
  if (p.template !== "citacao" || !s) return p;
  const so = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const titulo = (s.titulo ?? "").trim();
  const texto = (s.texto ?? "").trim();
  const gancho = (p.gancho ?? "").trim();
  const batidas = gancho.split(/\n+|(?<=[.!?…])\s+/).map((b) => b.trim()).filter(Boolean);
  const naBatida = (t: string) => batidas.findIndex((b) => so(b) === so(t));
  const com = (novoTexto: string) => ({ ...p, slides: [{ ...s, titulo: "", texto: novoTexto }, ...p.slides.slice(1)] }) as P;
  // As duas batidas do gancho, uma no título e outra no texto: as duas linhas no texto, na ordem do gancho.
  const it = titulo ? naBatida(titulo) : -1;
  const ix = texto ? naBatida(texto) : -1;
  if (batidas.length >= 2 && it >= 0 && ix >= 0 && it !== ix) return com(it < ix ? `${titulo}\n${texto}` : `${texto}\n${titulo}`);
  // Sem título e com só uma batida do gancho no texto: o gancho inteiro volta ao texto.
  if (!titulo) return batidas.length >= 2 && ix >= 0 ? com(batidas.join("\n")) : texto ? p : com(gancho);
  // O título é a mesma frase do texto (ou o texto está vazio): o título sai.
  if (!texto) return com(batidas.length >= 2 && naBatida(titulo) >= 0 ? batidas.join("\n") : titulo);
  if (so(titulo) === so(texto)) return com(texto);
  return p;
}

/**
 * Rodada 16 (prova 3): o título da última lâmina não repete o pedido do texto ("Antes de chamar de bravo, chame no
 * direct" com "Me chama no direct que eu explico..." era chamada dupla). Quando o título e o texto pedem, sai do título
 * a oração com o pedido; sem o que sobrar (menos de 2 palavras), o título fica vazio e a lâmina ganha o título pela regra
 * de sempre (comTituloNasLaminas).
 */
export function tituloSemPedido<P extends PostGerado>(p: P): P {
  const slides = p.slides ?? [];
  const k = slides.length - 1;
  if (k < 1) return p;
  const s = slides[k];
  const titulo = (s.titulo ?? "").trim();
  if (!titulo || !tiposNoFim([titulo]).size || !tiposNoFim([s.texto ?? ""]).size) return p;
  const sobra = titulo.split(/,\s*|\s*;\s*/).filter((parte) => !tiposNoFim([parte]).size).join(", ").trim();
  const novo = sobra.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length >= 2 ? sobra : "";
  return { ...p, slides: [...slides.slice(0, k), { ...s, titulo: novo }] };
}
