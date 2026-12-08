// Rodada 14 ("o motor que fala como gente", docs/rodada-14-motor-viral.md): a HUMANIZAÇÃO como etapa própria. Depois
// da escrita e antes do portão, uma reescrita focada SÓ em soar como gente (o founder falando com quem lê, frases
// curtas, palavra do dia a dia, o caso concreto e o número que já estão no texto), sem mudar fatos, números, nomes, a
// estrutura das lâminas nem o orçamento de palavras de cada uma. Modelo: Claude Opus 5.5 (decisão do Bruno), uma
// chamada por peça, em paralelo; o custo vai para o livro pelo medidor de sempre (comTarefa "humanizar").
//
// O código confere a reescrita e DESCARTA (fica a original) quando ela: muda ou some com um número, traz nome próprio
// novo, muda o número de lâminas, estoura o orçamento de palavras, põe travessão ou cria mais marcas de IA do que
// tirou (autochecagem contra o excesso de correção). Ligada pela variável HUMANIZAR ("opus"; vazia, desligada: em
// produção decide o Bruno; o script da amostra liga).
//
// Os quatro passes (princípio, nunca frase pronta): limpar as marcas; ritmo só como guarda contra texto uniforme
// (nunca fabricar variação: staccato, frase de uma palavra, gangorra longa e curta são marcas novas); a digital humana
// só com o que está no texto (número com referente, nome, detalhe em primeira pessoa, fato seco), sem sinceridade
// anunciada nem hesitação inventada; conferir que a reescrita não criou as marcas que tirou. Travessão continua
// proibido (regra do Bruno).
import { z } from "zod";
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";
import { comTarefa } from "@/lib/llm/medidor";
import type { PostGerado } from "@/lib/types";
import { ocorrenciasDaPeca, semInvisiveis } from "@/lib/qualidade/marcas-ia";
import { pecaDoPost } from "@/lib/qualidade/portao";
import { NOMES_AMBIGUOS, NOMES_COMUNS } from "@/lib/qualidade/nomes";
import { legendasPorRede } from "./saida";

/** A humanização está ligada (HUMANIZAR=opus, ou 1/sim/on). */
export function humanizarLigado(env: Record<string, string | undefined> = process.env): boolean {
  return ["opus", "1", "sim", "on", "true"].includes((env.HUMANIZAR ?? "").trim().toLowerCase());
}

export const SISTEMA_HUMANIZAR = `Você é o editor de voz de posts de redes sociais de um founder. Reescreve cada peça para soar como a pessoa falando com quem lê, sem mudar nada do que ela diz. Recebe PECAS em JSON e devolve só JSON, sem nada fora dele.

Em cada peça, quatro passadas:
1. Limpar. Tire as marcas de texto de IA listadas em "marcas" e as que achar: frase de efeito, máxima ou lição no fim de lâmina ou de parágrafo ("Aprendi que", "Foi aí que entendi"); negar para afirmar ("não é X, é Y", "X não é Y. É Z", "X, não Y", "mais do que X, é Y"): o proibido é negar uma coisa só para afirmar outra; o "mas" e o "só que" que contam o que deu errado ou mudou ficam; trio só pelo ritmo; pergunta no fim de várias lâminas; pergunta que o próprio texto responde logo depois; palavra difícil sem explicação; chamada repetida.
2. Ritmo, só como guarda. Conserte o trecho que ficou uniforme demais. Nunca fabrique variação: nada de fragmentos curtos em fila, frase de uma palavra para dar drama ou alternância de longa e curta de propósito.
3. Gente. Frases com sujeito e verbo, nas palavras do dia a dia de quem lê, ligadas umas às outras como a gente fala (então, mas, porque); a founder falando com quem lê. Nunca quebre uma frase ligada em pedaços soltos (Rodada 15: a costura é o que segura a leitura). A digital humana vem do que já está no texto: o caso, o número com o que ele mede, o nome, o lugar, o detalhe vivido, dito seco. Não acrescente fato, número, nome, lugar, tempo, cliente nem resultado. Nada de sinceridade anunciada ("vou ser sincero") nem hesitação inventada.
4. Conferir. Releia: a reescrita não pode criar as marcas que tirou, nem achatar a voz, nem ficar maior. Texto que já soa como gente recebe dois ou três toques; não mexa só por mexer.

O gancho (e a capa, quando é a mesma frase) merece a leitura mais fria: leia como alguém de fora, de uma vez só, sem a legenda e sem saber quem é a marca. Se der para entender errado (expressão com duplo sentido, palavra que só quem é do ramo usa, sujeito escondido, número sem o que ele mede), reescreva o gancho com as palavras de quem lê, até 2 palavras a mais que antes, com os mesmos fatos e números.

Regras fixas:
- Os mesmos fatos, os mesmos números escritos do mesmo jeito (dinheiro com R$), os mesmos nomes.
- A mesma quantidade de lâminas, na mesma ordem e com a mesma função. Cada título e cada texto com no máximo as palavras de "orcamento" (o desenho da arte depende disso). Lâmina sem texto continua sem texto.
- Quem fala continua o mesmo: "eu" no post do founder, "a gente" no da empresa.
- A chamada continua a mesma ação (pode ser dita de um jeito mais natural); nenhuma chamada nova.
- A legenda começa pelo gancho; os primeiros 125 caracteres carregam o gancho inteiro. Mantenha as quebras de parágrafo.
- Nunca travessão (— ou –). Nenhum emoji novo. Nenhuma hashtag no texto.

Responda: {"pecas":[{"id":"","gancho":"","laminas":[{"titulo":"","texto":""}],"legenda":""}]}`;

const respostaSchema = z.object({
  pecas: z.array(
    z.object({
      id: z.string(),
      gancho: z.string().catch(""),
      laminas: z.array(z.object({ titulo: z.string().catch(""), texto: z.string().catch("") })).catch([]),
      legenda: z.string().catch(""),
    }),
  ),
});
type Reescrita = z.infer<typeof respostaSchema>["pecas"][number];

const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const SO_HASHTAGS = /^\s*(#[\p{L}\p{N}_]+\s*)+$/u;
const semHashtags = (t: string) => t.split("\n").filter((l) => !SO_HASHTAGS.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
/** "1.800" e "1800" são o mesmo número. */
const numerosDe = (t: string) => new Set((t.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1")));
const normal = (w: string) => w.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/**
 * Começos de frase comuns (artigo, pronome, conjunção, advérbio, verbo de narração): com maiúscula no começo da frase,
 * não são nome. Lista curta e geral (nenhum caso nem nicho).
 */
const COMECOS_COMUNS = new Set(
  `a o as os um uma uns umas ao aos à às da do das dos de em no na nos nas num numa pelo pela pelos pelas para pra por com sem sobre entre ate
  eu ele ela eles elas voce voces nos a gente me meu minha meus minhas seu sua seus suas nosso nossa dele dela isso isto aquilo esse essa este esta
  aquele aquela esses essas estes estas aqueles aquelas quem que qual quais quanto quantos quanta quantas como onde quando porque por que
  e mas ou nem se entao depois antes agora hoje ontem amanha ainda ja so sempre nunca tambem talvez quase cada toda todo todas todos tudo nada
  nenhum nenhuma algum alguma alguns algumas outro outra outros outras mesmo mesma muito muita muitos muitas pouco pouca poucos poucas mais menos
  la ali aqui ai assim logo enfim alias inclusive primeiro primeira segundo segunda terceiro ultimo ultima foi era eram foram tinha tinham tem
  ha havia fiz fez faz fazia vi viu disse dizia pedi pediu deu dei liguei ligou chegou cheguei vou vai vamos estava estavam estou esta sao
  pode podia posso quer queria quero sei sabe sabia achei acho parece naquele naquela nesse nessa neste nessa desse dessa deste desta daquele
  daquela foi-se sim nao oi ola obrigado obrigada bom boa tres dois duas mil cem dez cinco quatro seis sete oito nove metade`
    .split(/\s+/)
    .filter(Boolean),
);
/** Palavra com cara de verbo ou advérbio (terminação de passado, gerúndio, infinitivo, -mente): não é nome. */
const CARA_DE_VERBO = /(?:ei|ou|amos|emos|imos|aram|eram|iram|ava|avam|ia|iam|ndo|mente|ar|er|ir|[^aeiou]i)$/;
/**
 * Nomes próprios de um campo: palavra com maiúscula fora do começo de frase e, no começo de frase (Rodada 14, auditoria,
 * achado 11: "Ele me ligou" reescrito como "Jairo me ligou" passava), a palavra com maiúscula que não é começo comum
 * nem tem cara de verbo (ou que é um nome de pessoa conhecido).
 */
function nomesDe(t: string): Set<string> {
  const out = new Set<string>();
  for (const m of t.matchAll(/(\p{Lu}[\p{Ll}]{2,})/gu)) {
    const antes = t.slice(0, m.index).replace(/["'“”«(\s]+$/u, "");
    const w = normal(m[1]);
    const comecoDeFrase = !antes || /[.!?…:\n]$/.test(antes);
    if (!comecoDeFrase) out.add(w);
    else if ((NOMES_COMUNS.has(w) && !NOMES_AMBIGUOS.has(w)) || (!COMECOS_COMUNS.has(w) && !CARA_DE_VERBO.test(w))) out.add(w);
  }
  return out;
}
/** As palavras de um texto (sem acento, minúsculas), em qualquer posição: o nome que já existia não é novo. */
const palavrasDoTexto = (t: string) => new Set((t.match(/\p{L}{3,}/gu) ?? []).map(normal));
/** O orçamento de uma frase: as palavras que ela tem, com uma folga pequena (o texto não pode crescer). */
const teto = (n: number) => n + Math.max(1, Math.ceil(n * 0.1));

/** Todo o texto da peça (para comparar números e nomes), um campo por item: cada campo começa frase. */
const camposDe = (gancho: string, laminas: { titulo?: string; texto?: string }[], legenda: string) => [gancho, ...laminas.flatMap((l) => [l.titulo ?? "", l.texto ?? ""]), legenda];
const todoTexto = (gancho: string, laminas: { titulo?: string; texto?: string }[], legenda: string) => camposDe(gancho, laminas, legenda).join("\n");
const nomesDosCampos = (campos: string[]) => new Set(campos.flatMap((c) => [...nomesDe(c)]));

/** Por que a reescrita não vale (fica a original); null quando vale. Puro. */
export function motivoParaDescartar(p: PostGerado, r: Reescrita): string | null {
  const legendaAntes = semHashtags(p.legendas?.[p.rede_principal] ?? "");
  const slides = p.slides ?? [];
  if (r.laminas.length !== slides.length) return "mudou o número de lâminas";
  if (!r.gancho.trim()) return "gancho vazio";
  const antes = todoTexto(p.gancho, slides, legendaAntes);
  const depois = todoTexto(r.gancho, r.laminas, r.legenda);
  const [na, nd] = [numerosDe(antes), numerosDe(depois)];
  if ([...nd].some((n) => !na.has(n)) || [...na].some((n) => !nd.has(n))) return "mudou um número";
  // Nome novo: nome (no meio ou no começo da frase) que não estava em lugar nenhum do texto original.
  const nomesAntes = nomesDosCampos(camposDe(p.gancho, slides, legendaAntes));
  const palavrasAntes = palavrasDoTexto(antes);
  if ([...nomesDosCampos(camposDe(r.gancho, r.laminas, r.legenda))].some((n) => !nomesAntes.has(n) && !palavrasAntes.has(n))) return "trouxe nome novo";
  if (/[—–]/.test(depois)) return "travessão";
  // O gancho pode ganhar até 2 palavras para ficar entendível numa leitura fria (o resto não cresce).
  if (palavras(r.gancho) > palavras(p.gancho) + 2) return "gancho maior";
  const capaIgual = (slides[0]?.titulo ?? "").trim() === p.gancho.trim();
  for (let k = 0; k < slides.length; k++) {
    const [a, b] = [slides[k], r.laminas[k]];
    if (palavras(a.titulo ?? "") > 0 && !b.titulo.trim()) return `título do slide ${k + 1} sumiu`;
    if (palavras(b.titulo) > (k === 0 && capaIgual ? palavras(a.titulo ?? "") + 2 : teto(palavras(a.titulo ?? "")))) return `título do slide ${k + 1} maior`;
    if (palavras(b.texto) > teto(palavras(a.texto ?? ""))) return `texto do slide ${k + 1} maior`;
  }
  if (legendaAntes && palavras(r.legenda) > teto(palavras(legendaAntes))) return "legenda maior";
  // Autochecagem: a reescrita não pode trazer mais marcas de IA do que tirou (cada ocorrência conta, antes do corte
  // pela taxa humana: uma frase de efeito nova já é piora).
  const marcasAntes = ocorrenciasDaPeca(pecaDoPost(p)).length;
  const marcasDepois = ocorrenciasDaPeca({ ...pecaDoPost(p), gancho: r.gancho, laminas: r.laminas, legenda: r.legenda }).length;
  if (marcasDepois > marcasAntes) return "trouxe marcas de IA";
  return null;
}

/** A peça reescrita aplicada ao post: textos novos, visuais de sempre (o grifo que perdeu o trecho sai), legendas refeitas. */
export function aplicarReescrita(p: PostGerado, r: Reescrita): PostGerado {
  const limpo = (t: string) => semInvisiveis(t).trim();
  const capaIgualGancho = (p.slides?.[0]?.titulo ?? "").trim() === p.gancho.trim();
  const slides = (p.slides ?? []).map((s, k) => {
    const titulo = k === 0 && capaIgualGancho ? limpo(r.gancho) : limpo(r.laminas[k].titulo);
    const texto = limpo(r.laminas[k].texto);
    const v = s.visual;
    // O grifo marca um trecho copiado letra por letra do texto do slide: sem o trecho, o visual sai.
    const visualVale = !v || v.tipo !== "grifo" || `${titulo}\n${texto}`.includes(v.trecho);
    return { ...s, titulo, texto, ...(visualVale ? {} : { visual: undefined }) };
  });
  const gancho = limpo(r.gancho);
  const legenda = limpo(r.legenda) || semHashtags(p.legendas?.[p.rede_principal] ?? "");
  const destaque = p.destaque && (slides[0]?.titulo ?? "").includes(p.destaque) ? p.destaque : undefined;
  return {
    ...p,
    gancho,
    slides,
    legendas: { ...p.legendas, ...legendasPorRede(p.rede_principal, legenda, gancho, p.hashtags ?? []) },
    ...(destaque ? { destaque } : { destaque: undefined }),
  };
}

/** O pedido de uma peça: os textos, o orçamento de palavras de cada lâmina e as marcas que o detector achou. */
export function pedidoDaPeca(p: PostGerado): string {
  const slides = p.slides ?? [];
  const peca = {
    id: p.id,
    quem_fala: p.trilho === "empresa" ? "a empresa (a gente)" : "o founder (eu)",
    rede: p.rede_principal,
    formato: p.template,
    gancho: p.gancho,
    laminas: slides.map((s) => ({ titulo: s.titulo ?? "", texto: s.texto ?? "" })),
    orcamento: slides.map((s) => ({ titulo: palavras(s.titulo ?? ""), texto: palavras(s.texto ?? "") })),
    legenda: semHashtags(p.legendas?.[p.rede_principal] ?? ""),
    // Todas as ocorrências (antes do corte pela taxa humana): a humanização limpa até a marca solta.
    marcas: ocorrenciasDaPeca(pecaDoPost(p)).map((m) => `${m.marca} ${m.onde}: "${m.trecho}"`).slice(0, 12),
  };
  return `PECAS:\n${JSON.stringify([peca])}`;
}

export interface ResultadoHumanizar {
  posts: PostGerado[];
  humanizados: number;
  /** Peças cuja reescrita o código descartou (o motivo vai para o log). */
  descartados: number;
  falhas: number;
}

/**
 * Humaniza os posts (uma chamada por peça, em paralelo, com prazo). Nunca lança: sem modelo, sem tempo ou com a
 * reescrita reprovada pelo código, a peça fica como veio.
 */
export async function humanizarPosts(posts: PostGerado[], llm: LLM | null, op: { prazoMs?: number } = {}): Promise<ResultadoHumanizar> {
  const sem: ResultadoHumanizar = { posts, humanizados: 0, descartados: 0, falhas: 0 };
  if (!llm || !posts.length) return sem;
  let descartados = 0;
  let falhas = 0;
  const umPost = async (p: PostGerado): Promise<PostGerado> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const prazo = new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error("prazo")), op.prazoMs ?? 60_000);
      });
      const txt = await Promise.race([comTarefa("humanizar", () => llm.gerar(SISTEMA_HUMANIZAR, pedidoDaPeca(p))), prazo]);
      const lido = respostaSchema.safeParse(extrairJson(txt));
      const r = lido.success ? lido.data.pecas.find((x) => x.id === p.id) ?? lido.data.pecas[0] : undefined;
      if (!r) {
        falhas++;
        return p;
      }
      const motivo = motivoParaDescartar(p, r);
      if (motivo) {
        descartados++;
        console.info(`[analyze] humanizar: ${p.id} descartado (${motivo})`);
        return p;
      }
      return aplicarReescrita(p, r);
    } catch (e) {
      falhas++;
      console.info(`[analyze] humanizar: ${p.id} falhou (${e instanceof Error ? e.message.slice(0, 60) : "erro"})`);
      return p;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  const novos = await Promise.all(posts.map(umPost));
  const humanizados = novos.filter((x, i) => x !== posts[i]).length;
  return { posts: novos, humanizados, descartados, falhas };
}
