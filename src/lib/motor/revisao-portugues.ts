// Revisão de português depois da escrita, em duas camadas: o modelo rápido revisa tudo, e o modelo dos posts (mais
// atento) fica só com o gancho ou o título em que um detector sem IA acusou algo (otimização da pauta). Corrige inglês
// solto, digitação, frase quebrada, gancho que só descreve o público, lógica invertida, promessa sem entrega,
// contradição, regência e "melhorou" sem dizer em quê. A correção só entra se não mudar números,
// não trouxer travessão, não tirar um [PREENCHER] e não mudar demais de tamanho. Falha ou prazo: tudo segue como estava.
import { z } from "zod";
import { extrairJson } from "@/lib/engine/schema";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "./contrato";

export const SISTEMA_REVISAO_PORTUGUES = `Você revisa o português do Brasil de posts e roteiros de redes sociais antes de publicar. Para cada item, corrija só:
1. palavra em inglês solta no meio do português (ex.: "Only quando" vira "Só quando");
2. erro de digitação, de conjugação ou de concordância (ex.: "tentado" no lugar de "tentando");
3. frase quebrada, truncada ou sem sentido, e palavra que falta (ex.: "Já vendeu muita coisa assim" vira "Já se vendeu muita coisa assim"; "teria acertado ninguém" vira "não teria acertado ninguém");
4. gancho que só descreve o público em vez de chamar atenção (ex.: "Mulheres em menopausa que desconfiam de solução natural começaram a..."): reescreva como gancho curto usando só o que já está no texto;
5. lógica invertida (ex.: "não quero atender todo mundo mal pra atender pouca gente bem" vira "prefiro atender pouca gente bem a atender todo mundo mal");
6. promessa sem entrega: o texto anuncia algo e não conta (ex.: "o que aconteceu depois eu não esperava" e o que aconteceu não aparece): conte com o que já está no texto ou tire o anúncio;
7. contradição interna (ex.: "já está nas redes" e depois "me chama pra saber onde assistir"): fique com a versão que o resto do texto sustenta;
8. regência, preposição e expressão (ex.: "sinal que" vira "sinal de que", "soa com você" vira "soa como você", "mês depois de mês" vira "mês após mês");
9. "melhorou" sem dizer em quê: diga o que o texto já conta que mudou ou tire a frase;
10. concordância de quem faz a ação: numa lista de perguntas que quem lê faz a outra pessoa ou empresa, o verbo vai na pessoa de quem responde (ex.: numa lista de perguntas para a escola, "Tenho aula de reforço?" vira "Tem aula de reforço?");
11. hashtags (o item com "#"): só erro de digitação na palavra (letra trocada, faltando ou sobrando), sem acento e sem espaço, na mesma ordem; nunca troque uma hashtag por outra nem acrescente.
Os itens de slide (título, texto e os itens da arte) são curtos: corrija só o que está errado, sem reescrever.
Não mude o sentido, o tom, os fatos nem os números. Não acrescente informação, promessa nem travessão. Mantenha qualquer [PREENCHER: ...] como está.
Responda só com JSON: {"correcoes":[{"id":"","texto":"o texto inteiro já corrigido"}]}. Só os itens que precisam de correção; lista vazia se nada precisa.`;

const respostaSchema = z.object({
  correcoes: z.array(z.object({ id: z.string(), texto: z.string().trim().min(3).max(3000) })).max(80).catch([]),
});

type Tipo = "gancho" | "frase" | "legenda";

const numeros = (t: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");
const preencher = (t: string) => (t.match(/\[PREENCHER/g) ?? []).length;

/** A correção só vale se não mexer nos números, no [PREENCHER], não trouxer travessão e não mudar demais de tamanho. */
export function correcaoValida(antes: string, depois: string, tipo: Tipo | "texto"): boolean {
  if (!depois.trim() || depois === antes) return false;
  if (/[—–]/.test(depois)) return false;
  if (numeros(antes) !== numeros(depois)) return false;
  if (preencher(antes) !== preencher(depois)) return false;
  const razao = depois.length / Math.max(1, antes.length);
  return tipo === "gancho" || tipo === "frase" ? razao >= 0.4 && razao <= 1.6 : razao >= 0.6 && razao <= 1.3;
}

/** A primeira frase de um texto (até o primeiro ponto final, de exclamação ou de interrogação, ou a primeira linha). */
export function primeiraFrase(t: string): string {
  const linha = t.trim().split(/\n/)[0] ?? "";
  return (linha.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? linha).trim();
}

const INGLES = /\b(only|just|the|and|but|with|about|your|when|what|why|how|because|really|actually|never|always|this)\b/i;
const EXPRESSAO_ERRADA = /(?<!\p{L})(m[eê]s depois de m[eê]s|dia depois de dia|soa com (voc[eê]|a gente|ela|ele)|sinal que|j[aá] vendeu muita)(?!\p{L})/iu;

/**
 * Detector sem IA do que costuma escapar do modelo rápido num gancho ou título: inglês solto, palavra repetida,
 * expressão ou regência errada já vista nas bancas, "ninguém" sem negação, frase cortada ou que começa respondendo a
 * algo que não está lá. Devolve os motivos; vazio quando nada chama atenção.
 */
export function suspeitasNoTexto(t: string): string[] {
  const texto = t.trim();
  const out: string[] = [];
  if (INGLES.test(texto)) out.push("inglês solto");
  if (/\b(\p{L}{2,})\s+\1\b/iu.test(texto)) out.push("palavra repetida");
  if (EXPRESSAO_ERRADA.test(texto)) out.push("expressão ou regência errada");
  for (const frase of texto.split(/(?<=[.!?])\s+/)) {
    const i = frase.search(/\bningu[eé]m\b/i);
    if (i > 0 && /\p{L}+(ado|ido|ria|ou|ia)\s+$/iu.test(frase.slice(0, i)) && !/\b(n[aã]o|nunca|jamais|nem)\b/i.test(frase.slice(0, i))) out.push("\"ninguém\" sem negação");
  }
  if (/([,:;]|\b(e|de|que|com|para|pra))\s*$/i.test(texto) || /\.\.\.$/.test(texto)) out.push("frase cortada");
  if (/^(foi |e |é )?(porque|pois|mas|e|então|entao|por isso|daí|dai|aí|ai|também|tambem|ou seja)\b/i.test(texto) || /^\p{Ll}/u.test(texto)) out.push("começo solto");
  return out;
}

/**
 * Os textos da arte de um post para a revisão, com o lugar ("s2:titulo", "s3:item1"): título e texto de cada slide (o
 * título da capa só quando não é o gancho, que já vai sozinho) e os itens do visual (checklist, comparação, legenda do
 * número).
 */
export function textosDaArte(p: PostGerado): [string, string][] {
  const out: [string, string][] = [];
  (p.slides ?? []).forEach((s, k) => {
    if (s.titulo?.trim() && !(k === 0 && s.titulo.trim() === p.gancho.trim())) out.push([`s${k}:titulo`, s.titulo]);
    if (s.texto?.trim()) out.push([`s${k}:texto`, s.texto]);
    const v = s.visual;
    if (v?.tipo === "checklist") v.itens.forEach((x, j) => x.trim() && out.push([`s${k}:item${j}`, x]));
    if (v?.tipo === "comparacao") out.push([`s${k}:antes`, v.antes], [`s${k}:depois`, v.depois]);
    if (v?.tipo === "numero" && v.legenda?.trim()) out.push([`s${k}:legenda`, v.legenda]);
  });
  return out;
}

/** O post com os textos da arte corrigidos (o que a revisão devolveu e passou na validação). */
function comArteRevisada<P extends PostGerado>(p: P, novo: (id: string) => string | null): P {
  let mudou = false;
  const troca = (id: string, atual: string) => {
    const n = novo(id);
    if (n === null) return atual;
    mudou = true;
    return n;
  };
  const slides = p.slides.map((s, k) => {
    const v = s.visual;
    const visual = v?.tipo === "checklist"
      ? { ...v, itens: v.itens.map((x, j) => troca(`s${k}:item${j}`, x)) }
      : v?.tipo === "comparacao"
        ? { ...v, antes: troca(`s${k}:antes`, v.antes), depois: troca(`s${k}:depois`, v.depois) }
        : v?.tipo === "numero" && v.legenda
          ? { ...v, legenda: troca(`s${k}:legenda`, v.legenda) }
          : v;
    return { ...s, titulo: troca(`s${k}:titulo`, s.titulo), texto: troca(`s${k}:texto`, s.texto), ...(visual ? { visual } : {}) };
  });
  return mudou ? { ...p, slides } : p;
}

const tagsDe = (t: string) => t.split(/\s+/).map((x) => x.replace(/^#/, "")).filter(Boolean);

/** Distância de edição (letras trocadas, faltando ou sobrando). */
function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** A revisão das hashtags só conserta a digitação: as mesmas hashtags, na mesma ordem, sem acento, até 2 letras de diferença. */
export function hashtagsValidas(antes: string, depois: string): boolean {
  const a = tagsDe(antes);
  const b = tagsDe(depois);
  if (a.length !== b.length || a.join(" ") === b.join(" ")) return false;
  return b.every((t, i) => /^[a-z0-9_]+$/i.test(t) && distancia(a[i].toLowerCase(), t.toLowerCase()) <= 2);
}

/** O post com as hashtags corrigidas, na lista e no texto das legendas. */
function comHashtags<P extends PostGerado>(p: P, novas: string): P {
  const antes = (p.hashtags ?? []).map((h) => h.replace(/^#/, ""));
  const depois = tagsDe(novas);
  const legendas = Object.fromEntries(Object.entries(p.legendas).map(([r, l]) => [r, antes.reduce((t, h, i) => (h === depois[i] ? t : t.replace(new RegExp(`#${h}(?![\\p{L}\\p{N}_])`, "gu"), `#${depois[i]}`)), l)])) as P["legendas"];
  return { ...p, hashtags: depois, legendas };
}

interface Item {
  id: string;
  texto: string;
  tipo: Tipo;
  forte: boolean;
}

/**
 * Revisões de português ao mesmo tempo, no processo (Rodada 9): os posts checados um a um não disparam todas as
 * revisões de uma vez atrás da escrita. A vaga fica presa só até a resposta ou o prazo, nunca à chamada esquecida.
 */
export const MAX_REVISOES_JUNTAS = 3;
let emVoo = 0;
const esperando: (() => void)[] = [];
async function vez<T>(fn: () => Promise<T>): Promise<T> {
  if (emVoo >= MAX_REVISOES_JUNTAS) await new Promise<void>((r) => esperando.push(r));
  emVoo++;
  try {
    return await fn();
  } finally {
    emVoo--;
    esperando.shift()?.();
  }
}

/**
 * O prazo da revisão pelo tamanho do pedido: o modelo rápido devolve só o que corrigiu, mas uma legenda inteira
 * reescrita leva mais que um gancho. 10 s mais 5 ms por caractere, entre 12 e 30 s (nas bancas da R8 e da R9, a revisão
 * levou 1,2 a 1,6 s no meio e 7,2 s no pior caso).
 */
export function prazoDaRevisao(caracteres: number): number {
  return Math.min(30_000, Math.max(12_000, 10_000 + caracteres * 5));
}

/** As correções do modelo, ou null quando a chamada não rodou (prazo, erro ou resposta fora do JSON). */
async function pedir(llm: LLM | null, itens: Item[], prazoMs: number): Promise<Map<string, string> | null> {
  const out = new Map<string, string>();
  if (!llm || !itens.length) return out;
  const fim = Date.now() + prazoMs;
  const sinal = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // O prazo conta a espera pela vaga também: o que importa é a pauta não travar.
    const prazo = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("prazo")), prazoMs); });
    const pedido = `ITENS:\n${JSON.stringify(itens.map((i) => ({ id: i.id, texto: i.texto })))}`;
    const txt = await Promise.race([
      vez(() => {
        if (Date.now() >= fim) throw new Error("prazo");
        // Com o Claude, a chamada que passa do prazo é cancelada (não segura conexão nem cobra a resposta inteira).
        const chamada = llm.gerarEmStream ? llm.gerarEmStream(SISTEMA_REVISAO_PORTUGUES, pedido, () => {}, sinal.signal) : llm.gerar(SISTEMA_REVISAO_PORTUGUES, pedido);
        return Promise.race([chamada, prazo]);
      }),
      prazo,
    ]);
    const lido = respostaSchema.safeParse(extrairJson(txt) ?? null);
    if (!lido.success) throw new Error("resposta fora do JSON");
    for (const c of lido.data.correcoes) out.set(c.id, c.texto);
    return out;
  } catch (e) {
    sinal.abort();
    console.error(`[analyze] revisão de português (${llm.nome}) não rodou: ${e instanceof Error ? e.message.slice(0, 40) : "erro"}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Item de sugestão quando a revisão de português não rodou nem na segunda tentativa: a peça não passa calada (pedido
 * do Maestro em 01/10; a prova da Lente viu a revisão passar do prazo nos 4 posts).
 */
export const ITEM_SEM_REVISAO = "A revisão de português não rodou nesta peça. Leia o texto com atenção antes de publicar.";

/**
 * Revisa posts e roteiros. O modelo rápido revisa tudo; forte (o modelo dos posts) fica só com o gancho e o título em
 * que o detector sem IA (suspeitasNoTexto) acusou algo. Sem forte, o rápido revisa esses também. As duas chamadas
 * correm juntas.
 */
export async function revisarPortugues<P extends PostGerado>(
  posts: P[],
  llm: LLM | null,
  op: { prazoMs?: number; forte?: LLM | null; roteiros?: RoteiroVideo[] } = {},
): Promise<{ posts: P[]; roteiros: RoteiroVideo[] | undefined; corrigidos: number; rodou: boolean }> {
  const roteiros = op.roteiros;
  if ((!llm && !op.forte) || (!posts.length && !roteiros?.length)) return { posts, roteiros, corrigidos: 0, rodou: !!(llm || op.forte) };
  const forte = (texto: string) => !!op.forte && suspeitasNoTexto(texto).length > 0;
  const itens: Item[] = [];
  posts.forEach((p, i) => {
    const legenda = p.legendas[p.rede_principal] ?? "";
    itens.push({ id: `p${i}:gancho`, texto: p.gancho, tipo: "gancho", forte: forte(p.gancho) });
    const frase = primeiraFrase(legenda);
    if (frase && frase !== p.gancho && !p.gancho.startsWith(frase)) itens.push({ id: `p${i}:frase`, texto: frase, tipo: "frase", forte: false });
    if (legenda) itens.push({ id: `p${i}:legenda`, texto: legenda, tipo: "legenda", forte: false });
    // Rodada 14, volta 1 do juiz ("Mando" no lugar de "Mandam" num item do checklist, "#crechacanina"): os textos da
    // arte (título, texto e itens do visual de cada slide) e as hashtags também passam pela revisão.
    for (const [id, texto] of textosDaArte(p)) itens.push({ id: `p${i}:${id}`, texto, tipo: "frase", forte: false });
    if (p.hashtags?.length) itens.push({ id: `p${i}:hashtags`, texto: p.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" "), tipo: "frase", forte: false });
  });
  (roteiros ?? []).forEach((r, i) => {
    itens.push({ id: `r${i}:gancho`, texto: r.gancho, tipo: "gancho", forte: forte(r.gancho) });
    if (r.titulo) itens.push({ id: `r${i}:titulo`, texto: r.titulo, tipo: "gancho", forte: forte(r.titulo) });
    if (r.gancho_tela) itens.push({ id: `r${i}:gancho_tela`, texto: r.gancho_tela, tipo: "gancho", forte: false });
    r.cenas.forEach((c, j) => { if (c.fala && c.fala !== r.gancho) itens.push({ id: `r${i}:fala${j}`, texto: c.fala, tipo: "legenda", forte: false }); });
    if (r.chamada_final) itens.push({ id: `r${i}:chamada`, texto: r.chamada_final, tipo: "legenda", forte: false });
    if (r.legenda) itens.push({ id: `r${i}:legenda`, texto: r.legenda, tipo: "legenda", forte: false });
  });
  // O prazo pelo tamanho; o de quem chama é o teto (a sobra da pauta).
  const prazo = Math.min(op.prazoMs ?? Infinity, prazoDaRevisao(itens.reduce((n, i) => n + i.texto.length, 0)));
  const [dosFortes, dosRapidos] = await Promise.all([
    pedir(op.forte ?? null, itens.filter((i) => i.forte), prazo),
    pedir(llm ?? op.forte ?? null, itens.filter((i) => !i.forte), prazo),
  ]);
  // Rodou quando a chamada que cobre o texto todo (a do modelo rápido) voltou; a do forte só olha ganchos suspeitos.
  const rodou = dosRapidos !== null;
  const correcoes = new Map([...(dosRapidos ?? []), ...(dosFortes ?? [])]);
  let corrigidos = 0;
  const valida = (id: string): string | null => {
    const item = itens.find((i) => i.id === id);
    const novo = correcoes.get(id);
    if (!item || !novo) return null;
    if (id.endsWith(":hashtags") ? !hashtagsValidas(item.texto, novo) : !correcaoValida(item.texto, novo, item.tipo)) return null;
    corrigidos++;
    return novo;
  };
  const novosPosts = posts.map((p, i) => {
    let post = p;
    const legNova = valida(`p${i}:legenda`);
    if (legNova) post = { ...post, legendas: { ...post.legendas, [post.rede_principal]: legNova } };
    const frase = itens.find((x) => x.id === `p${i}:frase`)?.texto;
    const fraseNova = valida(`p${i}:frase`);
    if (frase && fraseNova) {
      const atual = post.legendas[post.rede_principal] ?? "";
      if (atual.includes(frase)) post = { ...post, legendas: { ...post.legendas, [post.rede_principal]: atual.replace(frase, fraseNova) } };
    }
    post = comArteRevisada(post, (id) => valida(`p${i}:${id}`));
    const tagsNovas = valida(`p${i}:hashtags`);
    if (tagsNovas) post = comHashtags(post, tagsNovas);
    const ganchoNovo = valida(`p${i}:gancho`);
    if (ganchoNovo) {
      const antigo = post.gancho;
      // O gancho aparece também na capa e no começo das legendas: troca onde estiver igual.
      post = {
        ...post,
        gancho: ganchoNovo,
        slides: post.slides.map((s, k) => (k === 0 && s.titulo === antigo ? { ...s, titulo: ganchoNovo } : s)),
        legendas: Object.fromEntries(Object.entries(post.legendas).map(([r, l]) => [r, l.split(antigo).join(ganchoNovo)])) as P["legendas"],
      };
    }
    return post;
  });
  const novosRoteiros = roteiros?.map((r, i) => {
    const ganchoNovo = valida(`r${i}:gancho`);
    const titulo = valida(`r${i}:titulo`) ?? r.titulo;
    const cenas = r.cenas.map((c, j) => {
      if (ganchoNovo && c.fala === r.gancho) return { ...c, fala: ganchoNovo };
      const f = valida(`r${i}:fala${j}`);
      return f ? { ...c, fala: f } : c;
    });
    return {
      ...r,
      titulo,
      gancho: ganchoNovo ?? r.gancho,
      ...(r.gancho_tela ? { gancho_tela: valida(`r${i}:gancho_tela`) ?? r.gancho_tela } : {}),
      cenas,
      chamada_final: valida(`r${i}:chamada`) ?? r.chamada_final,
      legenda: valida(`r${i}:legenda`) ?? r.legenda,
    };
  });
  return { posts: novosPosts, roteiros: novosRoteiros, corrigidos, rodou };
}
