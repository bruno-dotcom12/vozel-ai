// Acabamento determinístico dos posts e roteiros (2ª banca cega da Rodada 6, Método Claro): o que dá para garantir sem
// IA. Fala e frase sem conectivo de abertura ("Enfim,"), legenda do Instagram em parágrafos curtos, checklist sem item
// repetido, dor da cliente nunca tratada como oportunidade de venda em post público e absolutos que a founder não disse
// indo para revisão.
import { decisoesBrunoR21Ligada, mesmaFraseVisivel } from "./decisoes-bruno-r21";
import { limparRepeticao } from "@/lib/qualidade/repeticao-r21";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "./contrato";
import { textosVisiveisDoPost, trocarNoPost, trocarNoRoteiro, type CampoVisivel } from "./campos-visiveis";
import { ganchoTelaDoRoteiro } from "./saida";
import { duracaoDoRoteiro } from "./roteiros-locais";
import { semPreencherDeRegistro } from "@/lib/conhecimento/registro";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------- Conectivo de abertura ----------

/** Conectivos que não abrem fala de roteiro nem frase de post ("Enfim, ..." três vezes num lote). */
const CONECTIVO = /^(\s*)(enfim|entao|então|olha|bom|e ai|e aí|ai|aí|sabe|na real|pois e|pois é|resumindo|no fim das contas|ou seja|veja|assim|alias|aliás|inclusive|afinal)(?=[\s,.:!])[,.:!]?\s+/i;

/** Tira o conectivo do começo do texto e põe a primeira letra em maiúscula. */
export function semConectivoNoComeco(t: string): string {
  if (!t) return t;
  const m = t.match(CONECTIVO);
  if (!m) return t;
  const resto = t.slice(m[0].length);
  // Frase que é só o conectivo fica.
  if (resto.trim().length < 3) return t;
  return m[1] + maiuscula(resto);
}

/**
 * Rodada 16 (Lente, a fala que se liga): na fala de uma cena do vídeo, "aí", "e aí" e "então" ligam a cena à anterior (a
 * fluidez que o Bruno pediu, REGRA_DA_FLUIDEZ) e ficam; só a muleta sai. O gancho abre o vídeo: nele sai tudo, como antes.
 */
const LIGA_A_CENA = /^\s*(e ai|e aí|ai|aí|entao|então)(?=[\s])\s+(?!,)/i;
export function semMuletaNaFala(t: string): string {
  return t && LIGA_A_CENA.test(t) ? t : semConectivoNoComeco(t);
}

/** "Enfim" abrindo qualquer frase do post: sai, a frase fica. */
export function semEnfim(t: string): string {
  return t.replace(/(^|[.!?]\s+|\n\s*)(enfim|Enfim|ENFIM)[,.]?\s+(\p{L})/gu, (_m, antes: string, _e: string, letra: string) => `${antes}${letra.toUpperCase()}`);
}

// ---------- Jargão de marketing ----------

/**
 * Jargão de marketing em texto visível vira linguagem de gente, sempre por uma palavra do mesmo gênero e número (para
 * o artigo e o adjetivo ao lado continuarem certos). Mantém a maiúscula do começo.
 */
const JARGAO: [RegExp, string][] = [
  [/\bcalls? to action\b/gi, "convite"],
  [/\bCTAs\b/g, "convites"],
  [/\bCTA\b/g, "convite"],
  [/\bganchos\b/gi, "começos"],
  [/\bgancho\b/gi, "começo"],
  [/\bfuncionalidades\b/gi, "funções"],
  [/\bfuncionalidade\b/gi, "função"],
  [/\bengajamento\b/gi, "retorno do público"],
  [/\btrends\b/gi, "modas"],
  [/\btrend\b/gi, "moda"],
  [/\bviralizar\b/gi, "se espalhar"],
];

export function semJargao(texto: string): string {
  let t = texto;
  // Maiúscula só quando a palavra abre a frase ("CTA" é sigla: no meio da frase vira minúscula).
  for (const [re, troca] of JARGAO)
    t = t.replace(re, (m: string, ...args: unknown[]) => {
      const pos = args[args.length - 2] as number;
      const abre = pos === 0 || /[.!?\n]\s*$/.test(t.slice(Math.max(0, pos - 3), pos));
      return abre ? troca.charAt(0).toUpperCase() + troca.slice(1) : troca;
    });
  return t;
}

// ---------- Legenda do Instagram em parágrafos ----------

/**
 * Legenda do Instagram nunca sai em bloco único: com mais de 160 caracteres e sem linha em branco, o gancho vira o
 * primeiro parágrafo e o resto vai em parágrafos de até 2 frases; hashtags ficam no fim, sozinhas.
 */
export function comParagrafos(legenda: string): string {
  if (!legenda || legenda.length <= 160 || /\n\s*\n/.test(legenda)) return legenda;
  const tags = legenda.match(/(\s+#[\p{L}\p{N}_]+)+\s*$/u)?.[0] ?? "";
  const corpo = (tags ? legenda.slice(0, -tags.length) : legenda).replace(/\n/g, " ").trim();
  const frases = corpo.split(/(?<=[.!?…])\s+(?=\S)/u).filter(Boolean);
  if (frases.length < 2) return legenda;
  const paragrafos = [frases[0]];
  for (let i = 1; i < frases.length; i += 2) paragrafos.push(frases.slice(i, i + 2).join(" "));
  return paragrafos.join("\n\n") + (tags ? `\n\n${tags.trim()}` : "");
}

// ---------- Checklist sem item repetido ----------

const palavras = (t: string) => new Set(semAcento(t).replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length >= 4));

/** Semelhança de Jaccard entre as palavras de dois textos (0 a 1). */
export function semelhanca(a: string, b: string): number {
  const x = palavras(a);
  const y = palavras(b);
  if (!x.size || !y.size) return 0;
  let comum = 0;
  for (const w of x) if (y.has(w)) comum++;
  return comum / (x.size + y.size - comum);
}

export const AVISO_ITEM_REPETIDO = "Tirei um item do checklist que repetia outro. Confira se a lista ainda diz tudo o que você quer.";

/**
 * Lâminas do meio que repetem outra (semelhança de 0,6 ou mais no título e texto): sai a de depois. Capa e última
 * lâmina ficam; o carrossel nunca fica com menos de 3 lâminas.
 */
export function semItemRepetido<P extends Pick<PostGerado, "slides"> & { precisa_revisao?: string[] }>(p: P): P {
  if (p.slides.length < 4) return p;
  const texto = (s: { titulo: string; texto: string }) => `${s.titulo} ${s.texto}`;
  const manter: typeof p.slides = [];
  let tirados = 0;
  p.slides.forEach((s, i) => {
    const meio = i > 0 && i < p.slides.length - 1;
    const repete = meio && manter.slice(1).some((m) => semelhanca(texto(m), texto(s)) >= 0.6);
    if (repete && p.slides.length - tirados - 1 >= 3) tirados++;
    else manter.push(s);
  });
  return tirados ? { ...p, slides: manter, precisa_revisao: [...new Set([...(p.precisa_revisao ?? []), AVISO_ITEM_REPETIDO])] } : p;
}

// ---------- Dor como oportunidade de venda ----------

/** A dor da cliente como alavanca de venda: aprendizado interno, nunca frase de post público. */
const DOR_COMO_VENDA: RegExp[] = [
  /\bquanto mais (aguda|forte|intensa|grave|latente|dificil|pesada)\b[^.!?]{0,60}\bmais (ela |a pessoa |a cliente |elas )?(compra|compram|propens\w*|rapido compra|disposta a comprar|facil vender)/,
  /\bquanto mais (dor|sofrimento|desespero)\b[^.!?]{0,40}\bmais (compra|vende|venda)/,
  /\b(dor|sofrimento|desespero) (e|vira|como) (uma )?(oportunidade|gatilho) de (venda|compra)/,
  /\bmais propens[ao]s? a comprar\b/,
  /\bdor (mais )?(forte|aguda|intensa)\b[^.!?]{0,50}\b(compra|vende|afast|aproxim|traz cliente|contrario)/,
];

/** O texto trata a dor da cliente como alavanca de venda (serve para tirar o item da memória do CONTEXTO). */
export function ehDorComoVenda(texto: string): boolean {
  const t = semAcento(texto);
  return DOR_COMO_VENDA.some((re) => re.test(t));
}
export const PREENCHER_TOM = "[PREENCHER: conte do seu jeito, sem tratar a dor da cliente como venda]";
export const AVISO_TOM = "Tirei uma frase que tratava a dor da cliente como oportunidade de venda. Isso fica como aprendizado seu, não como post.";

export function semDorComoVenda(texto: string): { texto: string; mexeu: boolean } {
  if (!texto) return { texto, mexeu: false };
  let mexeu = false;
  const novo = texto
    .split(/(?<=[.!?])(\s+)/)
    .map((f) => {
      if (/^\s+$/.test(f) || !DOR_COMO_VENDA.some((re) => re.test(semAcento(f)))) return f;
      mexeu = true;
      return PREENCHER_TOM;
    })
    .join("");
  return { texto: novo, mexeu };
}

// ---------- Absolutos que a founder não disse ----------

/** Absolutos que ampliam o que a founder contou ("o país inteiro", "toda mulher"): só ficam se estiverem nas fontes. */
const ABSOLUTOS = ["o pais inteiro", "no pais inteiro", "todo mundo", "toda mulher", "todas as mulheres", "ninguem", "qualquer mulher", "qualquer pessoa", "100%", "todas as clientes", "toda cliente", "todos os dias"];

/** Absolutos do texto que não aparecem nas fontes (memória, respostas, site). */
export function absolutosSemFonte(texto: string, fontes: string): string[] {
  const t = semAcento(texto);
  const f = semAcento(fontes);
  // "<lugar ou grupo> inteiro" que ela não disse ("o Nordeste inteiro", "o Brasil inteiro").
  const inteiros = [...t.matchAll(/\b(?:o|a|do|da|no|na) ([\p{L}]{3,}) inteir[oa]\b/gu)].map((m) => m[0]).filter((x) => !f.includes(x.replace(/^(do|da|no|na|o|a) /, "")));
  return [...new Set([...ABSOLUTOS.filter((a) => t.includes(a) && !f.includes(a)), ...inteiros])];
}

// ---------- Aplicação no lote ----------

function revisar<T extends { precisa_revisao?: string[] }>(item: T, avisos: string[]): T {
  return avisos.length ? { ...item, precisa_revisao: [...new Set([...(item.precisa_revisao ?? []), ...avisos])] } : item;
}

/**
 * O acabamento de todo lote, em todo texto visível (campos-visiveis.ts): conectivo e "Enfim" fora, dor como venda
 * fora, legenda do Instagram em parágrafos, checklist sem repetição e absolutos sem fonte para conferir. fontes: o
 * texto das fontes da founder (memória, respostas, site) para os absolutos.
 */
export function acabamento<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
  fontes: string,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; mudancas: number } {
  let mudancas = 0;
  const limpar = (avisos: string[]) => (texto: string, campo: CampoVisivel) => {
    const comeco = campo === "roteiro_fala" ? semMuletaNaFala(texto) : campo === "gancho" || campo.startsWith("roteiro_") ? semConectivoNoComeco(texto) : texto;
    const semE = semJargao(semEnfim(comeco));
    const tom = semDorComoVenda(semE);
    if (tom.mexeu) avisos.push(AVISO_TOM);
    if (tom.texto !== texto) mudancas++;
    return tom.texto;
  };
  const novos = posts.map((original) => {
    const p = decisoesBrunoR21Ligada() ? (limparRepeticao({ ...original, slides: original.slides.map(s => mesmaFraseVisivel(s.titulo, s.texto) ? { ...s, texto: "" } : s) }) as typeof original) : original;
    const avisos: string[] = [];
    let post = trocarNoPost(p, limpar(avisos));
    if (post.legendas.instagram) {
      const ig = comParagrafos(post.legendas.instagram);
      if (ig !== post.legendas.instagram) mudancas++;
      post = { ...post, legendas: { ...post.legendas, instagram: ig } };
    }
    const antes = post.slides.length;
    post = semItemRepetido(post);
    if (post.slides.length !== antes) mudancas++;
    const todo = textosVisiveisDoPost(post).map((x) => x.texto).join(" ");
    const amplos = absolutosSemFonte(todo, fontes);
    if (amplos.length) avisos.push(`Confira se você disse isso com essa força: "${amplos.join('", "')}". Se não, troque pelas suas palavras.`);
    return revisar(post, [...new Set(avisos)]);
  });
  const novosRoteiros = roteiros?.map((r) => {
    const avisos: string[] = [];
    let roteiro = trocarNoRoteiro(r, limpar(avisos));
    if (roteiro.rede === "instagram") {
      const leg = comParagrafos(roteiro.legenda);
      if (leg !== roteiro.legenda) mudancas++;
      roteiro = { ...roteiro, legenda: leg };
    }
    return revisar(roteiro, [...new Set(avisos)]);
  });
  return { posts: novos, roteiros: novosRoteiros, mudancas };
}

// ---------- [PREENCHER] nunca no gancho nem em título ----------

/**
 * O que o gancho e os títulos das lâminas perderiam para um [PREENCHER] (número sem fonte, promessa de saúde, dor como
 * venda, ou um [PREENCHER] que o modelo já deixou): o post volta para ser reescrito a partir de outro fato da memória.
 */
export function problemasDeTitulo(
  p: Pick<PostGerado, "gancho" | "slides">,
  op: { numerosSemFonte: (t: string) => boolean; saude: boolean; promessaDeSaude: (t: string) => boolean },
): { corrigir: string; aviso: string }[] {
  const lugares = [{ onde: "o gancho", texto: p.gancho }, ...p.slides.map((s, i) => ({ onde: `o título da lâmina ${i + 1}`, texto: s.titulo }))];
  const ruins = lugares.filter(
    ({ texto }) => texto.includes("[PREENCHER") || op.numerosSemFonte(texto) || (op.saude && op.promessaDeSaude(texto)) || ehDorComoVenda(texto),
  );
  if (!ruins.length) return [];
  return [
    {
      corrigir: `${ruins.map((r) => r.onde).join(" e ")} depende de um número que não está nas fontes, de uma promessa de resultado ou de um dado que falta: reescreva o post inteiro a partir de outro fato de memoria_founder (outra cena, outro aprendizado), sem número fora das fontes e sem prometer resultado; o gancho e os títulos nunca levam [PREENCHER]`,
      aviso: "o gancho ou um título dependia de um dado que você não contou",
    },
  ];
}

export { semPontoDuplo } from "./campos-visiveis";

export const AVISO_TITULO = "Reescrevi o gancho ou um título que dependia de um dado que você não contou. Confira se ainda diz o que você quer.";
export const AVISO_ROTEIRO = "Tirei do roteiro as frases que você precisaria completar. Confira se as falas ainda se ligam antes de gravar.";
export const AVISO_CHAMADA = "Falta a chamada final do vídeo: diga o que a pessoa faz depois de assistir.";
export const AVISO_CHAMADA_RESERVA = "Escrevi uma chamada final simples para o vídeo. Troque pelas suas palavras se quiser.";

// ---------- Roteiro: cada frase dita uma vez, e sempre com chamada final (Rodada 8) ----------

const palavrasDaFrase = (f: string) => semAcento(f).replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
const frasesDoTexto = (t: string) => t.split(/(?<=[.!?])\s+/).map((f) => f.trim()).filter(Boolean);
// "pra" e "para" contam igual.
const formaUnica = (w: string) => (w === "pra" ? "para" : w === "pro" ? "para o" : w);

/**
 * Duas frases dizem a mesma coisa: as mesmas palavras (sem acento, pontuação e caixa), ou, com 4 palavras ou mais, uma
 * dentro da outra ou 80% das palavras em comum. Frase de uma palavra só ("Sim.") nunca conta como repetida.
 */
export function mesmaFrase(a: string, b: string): boolean {
  const pa = palavrasDaFrase(a).map(formaUnica).join(" ").split(" ");
  const pb = palavrasDaFrase(b).map(formaUnica).join(" ").split(" ");
  if (pa.length < 2 || pb.length < 2) return false;
  const ja = pa.join(" ");
  const jb = pb.join(" ");
  if (ja === jb) return true;
  if (Math.min(pa.length, pb.length) < 4) return false;
  if (` ${ja} `.includes(` ${jb} `) || ` ${jb} `.includes(` ${ja} `)) return true;
  const sa = new Set(pa);
  const sb = new Set(pb);
  const comum = [...sa].filter((w) => sb.has(w)).length;
  return comum / new Set([...sa, ...sb]).size >= 0.8;
}

/**
 * As cenas sem repetição: a frase que já foi dita (no gancho, numa cena anterior ou na chamada final) sai da cena; a
 * cena que perdeu frase e ficou com menos de 3 palavras sai do roteiro. O gancho é falado uma vez só, antes das cenas
 * (até a Rodada 7 ele era copiado como primeira cena e o founder gravava a frase duas vezes).
 */
export function cenasSemRepeticao<C extends { fala: string }>(gancho: string, cenas: C[], chamada = ""): { cenas: C[]; mexeu: boolean } {
  const ditas = frasesDoTexto(gancho);
  const depois = frasesDoTexto(chamada);
  let mexeu = false;
  const out: C[] = [];
  for (const c of cenas) {
    const frases = frasesDoTexto(c.fala);
    const novas = frases.filter((f) => !ditas.some((d) => mesmaFrase(f, d)) && !depois.some((d) => mesmaFrase(f, d)));
    ditas.push(...novas);
    if (novas.length === frases.length) {
      out.push(c);
      continue;
    }
    mexeu = true;
    const fala = novas.join(" ");
    if (palavrasDaFrase(fala).length >= 3) out.push({ ...c, fala });
  }
  return { cenas: mexeu ? out : cenas, mexeu };
}

/**
 * Chamada final de reserva, quando a do modelo ficou vazia (a guarda de saúde ou o [PREENCHER] tiraram tudo): uma fala
 * simples, sem promessa, pelo objetivo do vídeo. O founder troca se quiser.
 */
export function chamadaDeReserva(r: Pick<RoteiroVideo, "enderecamento">, marca?: string): string {
  switch (r.enderecamento?.objetivo) {
    case "gerar_clientes":
    case "lancar_produto":
      return marca ? `Quer conhecer ${marca}? O link está na bio.` : "Quer conhecer de perto? O link está na bio.";
    case "comunidade":
    case "autoridade_founder":
      return "Me conta nos comentários: isso já aconteceu com você?";
    case "contratar":
      return "Conhece alguém com esse perfil? Mande este vídeo para essa pessoa.";
    case "atrair_investidor":
      return "Se isso conversa com você, me chama numa mensagem.";
    default:
      return "Salve este vídeo para ver de novo e mande para quem precisa ouvir isso.";
  }
}

// O [PREENCHER] do registro profissional (CRO, OAB...) fica: o código troca pelo número salvo (conhecimento/registro.ts).
const PREENCHER_RE = { test: (t: string) => /\[PREENCHER[^\]]*\]/.test(semPreencherDeRegistro(t)) };
const frasesSem = (t: string) => t.split(/(?<=[.!?])\s+/).map((f) => f.trim()).filter((f) => f && !PREENCHER_RE.test(f));

/**
 * Últimos consertos da R15 ("Eram R$ [PREENCHER: número real] mil a mais" na lâmina 5 do imobiliário): nenhum
 * [PREENCHER] em texto visível. A frase com ele sai; a quebra de linha e o parágrafo do resto ficam.
 */
export function semFrasesComPreencher(t: string): string {
  if (!t || !PREENCHER_RE.test(t)) return t;
  return t
    .split("\n")
    .map((linha) => (PREENCHER_RE.test(linha) ? frasesSem(linha).join(" ") : linha))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const AVISO_FRASE_SEM_DADO = "Tirei frases que dependiam de um dado que você não contou. Confira se o texto ainda se liga antes de publicar.";

/**
 * Último passo: nenhum [PREENCHER] no gancho, em título de lâmina ou como lâmina inteira. O gancho troca pela primeira
 * frase limpa do post; o título perde a frase com [PREENCHER] (sem título, usa a primeira frase do texto); lâmina do
 * meio sem nada limpo sai. Roteiro: nenhuma fala nem chamada final com [PREENCHER] (a frase sai), o gancho é a primeira
 * fala e sem chamada final vai para revisão.
 */
/** Frase que abre sozinha: não começa respondendo a algo que não está lá ("Foi porque...", "Mas...", "Por isso..."). */
export function abreSozinha(f: string): boolean {
  return !/^(foi |e |é )?(porque|pois|mas|e|então|entao|por isso|isso|daí|dai|aí|ai|também|tambem|ou seja)\b/i.test(f.trim());
}

/** A primeira frase que abre sozinha; sem nenhuma, a primeira da lista. */
const melhorAbertura = (frases: string[]) => frases.find(abreSozinha) ?? frases[0];

export function semPreencherEmTitulo<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined } {
  const novos = posts.map((p) => {
    let mexeu = false;
    let mexeuTitulo = false;
    let gancho = p.gancho;
    if (PREENCHER_RE.test(gancho)) {
      const limpa = melhorAbertura([...frasesSem(gancho), ...p.slides.flatMap((s) => frasesSem(s.texto)), ...frasesSem(p.legendas[p.rede_principal] ?? "")]);
      if (limpa) {
        gancho = limpa;
        mexeu = mexeuTitulo = true;
      }
    }
    const slides: typeof p.slides = [];
    p.slides.forEach((s, i) => {
      let titulo = s.titulo;
      if (PREENCHER_RE.test(titulo)) {
        titulo = frasesSem(titulo).join(" ") || frasesSem(s.texto)[0] || "";
        mexeu = mexeuTitulo = true;
      }
      const texto = semFrasesComPreencher(s.texto);
      if (texto !== s.texto) mexeu = true;
      const semNada = !titulo.trim() && !texto.trim();
      const meio = i > 0 && i < p.slides.length - 1;
      if (semNada && meio && p.slides.length > 3) {
        mexeu = true;
        return;
      }
      slides.push(i === 0 && s.titulo === p.gancho ? { ...s, titulo: gancho, texto } : { ...s, titulo, texto });
    });
    const legendas = Object.fromEntries(Object.entries(p.legendas).map(([r, l]) => [r, semFrasesComPreencher(gancho !== p.gancho ? l.split(p.gancho).join(gancho) : l)])) as P["legendas"];
    const legendaMexeu = Object.entries(p.legendas).some(([r, l]) => legendas[r as keyof P["legendas"]] !== l);
    if (!mexeu && !legendaMexeu) return p;
    return revisar({ ...p, gancho, slides, legendas }, [mexeuTitulo ? AVISO_TITULO : AVISO_FRASE_SEM_DADO]);
  });
  const novosRoteiros = roteiros?.map((r) => {
    const avisos: string[] = [];
    let cenas = r.cenas;
    // 5ª banca: [PREENCHER] em fala é proibido. A frase com ele sai da fala; a fala que fica vazia sai do roteiro.
    if (cenas.some((c) => PREENCHER_RE.test(c.fala))) {
      cenas = cenas.map((c) => (PREENCHER_RE.test(c.fala) ? { ...c, fala: frasesSem(c.fala).join(" ") } : c)).filter((c) => c.fala.trim());
      avisos.push(AVISO_ROTEIRO);
    }
    let gancho = r.gancho;
    if (PREENCHER_RE.test(gancho)) {
      gancho = melhorAbertura(cenas.map((c) => c.fala).filter((f) => !PREENCHER_RE.test(f))) ?? gancho;
      avisos.push(AVISO_ROTEIRO);
    }
    const titulo = PREENCHER_RE.test(r.titulo) ? frasesSem(r.titulo).join(" ") || gancho : r.titulo;
    let chamada = PREENCHER_RE.test(r.chamada_final ?? "") ? frasesSem(r.chamada_final).join(" ") : (r.chamada_final ?? "");
    if (!chamada.trim()) {
      chamada = chamadaDeReserva(r);
      avisos.push(AVISO_CHAMADA_RESERVA);
    }
    // Banca da Rodada 8: o texto escrito no vídeo, o como gravar e a dica nunca mostram [PREENCHER] (a guarda de saúde
    // troca a frase que promete, e nesses campos ninguém completa): a frase sai, e o campo que fica vazio some.
    const semMarca = (t: string | undefined) => (t && PREENCHER_RE.test(t) ? frasesSem(t).join(" ") : t);
    if (cenas.some((c) => PREENCHER_RE.test(`${c.tela ?? ""} ${c.como_gravar ?? ""}`))) {
      cenas = cenas.map((c) => {
        const nova = { ...c, tela: semMarca(c.tela), como_gravar: semMarca(c.como_gravar) };
        if (!nova.tela) delete nova.tela;
        if (!nova.como_gravar) delete nova.como_gravar;
        return nova;
      });
    }
    const dica = semMarca(r.dica_gravacao);
    // Rodada 8: o gancho é falado uma vez, antes das cenas; nenhuma cena repete o gancho, outra cena ou a chamada.
    cenas = cenasSemRepeticao(gancho, cenas, chamada).cenas;
    // O texto do gancho na tela segue o gancho falado (o [PREENCHER] nunca vai para a tela).
    const telaVelha = r.gancho_tela && (PREENCHER_RE.test(r.gancho_tela) || gancho !== r.gancho);
    const ganchoTela = telaVelha ? ganchoTelaDoRoteiro(PREENCHER_RE.test(r.gancho_tela!) ? "" : r.gancho_tela!, gancho) : r.gancho_tela;
    // A duração sai do texto que sobrou (as cenas repetidas e as frases com [PREENCHER] já saíram): a banca da Rodada 8
    // achou "50 s" em roteiro de 30 s de fala.
    // Últimos consertos da R15: a legenda do roteiro também não mostra [PREENCHER] (a frase sai).
    const legenda = semFrasesComPreencher(r.legenda);
    if (legenda !== r.legenda) avisos.push(AVISO_FRASE_SEM_DADO);
    const novo: RoteiroVideo = { ...r, titulo, gancho, gancho_tela: ganchoTela, cenas, chamada_final: chamada, legenda, dica_gravacao: dica, duracao_seg: duracaoDoRoteiro({ gancho, cenas, chamada_final: chamada }) };
    if (!ganchoTela) delete novo.gancho_tela;
    if (!dica) delete novo.dica_gravacao;
    return revisar(novo, [...new Set(avisos)]);
  });
  return { posts: novos, roteiros: novosRoteiros };
}
