// Editor final da pauta (5ª banca: as regras sem IA chegaram ao limite). Uma chamada ao modelo dos posts lê a pauta
// inteira (posts e roteiros, só o texto que aparece) com uma rubrica fixa e devolve, numa lista só, cada problema com a
// troca mínima do trecho, no campo indicado. A troca só entra se o trecho existir, não mexer em número, não trouxer
// travessão, tique de IA nem promessa de saúde, e não acrescentar [PREENCHER]. O que o editor apontar e não resolver
// vai para precisa_revisao. Depois dele, a pauta passa de novo pelas guardas sem IA (números, saúde, títulos).
// Ligado só com EDITOR_FINAL=1.
import { z } from "zod";
import { extrairJson } from "@/lib/engine/schema";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { tiquesDosTextos } from "@/lib/aprendizado/tiques";
import type { RoteiroVideo } from "./contrato";
import { trocarNoPost, trocarNoRoteiro, type CampoVisivel } from "./campos-visiveis";

export const editorFinalLigado = () => process.env.EDITOR_FINAL === "1";

export const SISTEMA_EDITOR_FINAL = `Você é o editor final de uma pauta de redes sociais em português do Brasil, antes de ir para uma cliente real. Primeiro, escreva em "centro" a história ou o aprendizado central de cada peça que você corrige, em até 8 palavras. Depois aponte, peça por peça, só o que falha nesta rubrica:
a) a mesma história ou o mesmo aprendizado em duas peças, mesmo com outras palavras (compare os centros; aponte na peça que vem depois);
b) lógica, tempo verbal, frase solta ou cortada que não se liga ao resto, generalização sem base ("ninguém compra nada", "todo mundo");
c) promessa de saúde ou garantia, mesmo sutil ("trabalha na causa", "atacar a causa", "o dinheiro volta", "melhorou", "sentir a diferença", "semana a semana", prazo de resultado);
d) [PREENCHER] em fala, chamada final, gancho ou título (proibido nesses lugares);
e) título de lâmina fraco (só o nome da marca, como "Método Claro") ou que repete o gancho;
f) roteiro sem chamada final ou com cena que repete o gancho ou outra cena;
g) culpa ou dor da cliente usada como argumento de venda;
h) português: concordância, regência, palavra faltando, erro de digitação.
Cada problema já leva a troca mínima: "campo" é o lugar do texto como aparece em "onde"; "de" é o trecho exato (copie letra por letra, uma frase ou menos); "para" é o trecho reescrito, ou "" se não der para corrigir sem inventar. Não mexa em números, não invente fato, nome, resultado nem promessa, não use travessão nem "não é X, é Y". Para (a), reescreva só a frase que reconta, puxando para outro ângulo do que a própria peça já diz. Para (d), troque por uma frase que a peça já sustenta. Para (f) sem chamada final, use "campo": "chamada final" e "de": "".
Responda só com JSON, curto: {"centro":{"p1":""},"problemas":[{"peca":"p1","tipo":"b","campo":"","de":"","para":"","motivo":"até 8 palavras, em português simples"}]}. Lista vazia se a pauta está pronta.`;

const TIPOS = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

const respostaSchema = z.object({
  problemas: z.array(z.object({
    peca: z.string(),
    tipo: z.enum(TIPOS).catch("h"),
    campo: z.string().default(""),
    de: z.string().max(1200).default(""),
    para: z.string().trim().max(1200).default(""),
    motivo: z.string().trim().min(2).max(200),
  }).nullable().catch(null)).max(60).catch([]),
});

const numeros = (t: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");
const preencher = (t: string) => (t.match(/\[PREENCHER/g) ?? []).length;

const NOME: Record<CampoVisivel, string> = {
  gancho: "gancho", titulo_lamina: "título da lâmina", texto_lamina: "texto da lâmina", legenda: "legenda", chamada_final: "chamada final",
  por_que_este: "por que este post", destaque: "destaque", roteiro_titulo: "título", roteiro_gancho: "gancho", roteiro_fala: "fala",
  roteiro_tela: "texto na tela", roteiro_chamada: "chamada final", roteiro_legenda: "legenda", roteiro_dica: "dica de gravação",
};

/** O texto visível de cada peça, sem repetir o mesmo texto (o gancho que também é título da capa vai uma vez). */
export function pecasDaPauta(posts: PostGerado[], roteiros: RoteiroVideo[] = []): { peca: string; tipo: string; textos: { onde: string; texto: string }[] }[] {
  const juntar = (lista: { campo: CampoVisivel; texto: string }[]) => {
    const vistos = new Map<string, string[]>();
    for (const { campo, texto } of lista) vistos.set(texto, [...(vistos.get(texto) ?? []), NOME[campo]]);
    return [...vistos].map(([texto, ondes]) => ({ onde: [...new Set(ondes)].join(", "), texto }));
  };
  const out: { peca: string; tipo: string; textos: { onde: string; texto: string }[] }[] = [];
  posts.forEach((p, i) => {
    const lista: { campo: CampoVisivel; texto: string }[] = [];
    // Só a legenda da rede principal: a troca de um trecho da legenda vale em todas as legendas onde ele aparece.
    const principal = p.legendas[p.rede_principal];
    trocarNoPost(p, (texto, campo) => (campo === "por_que_este" || (campo === "legenda" && texto !== principal) ? texto : (lista.push({ campo, texto }), texto)));
    out.push({ peca: `p${i + 1}`, tipo: `post ${p.formato} no ${p.rede_principal}`, textos: juntar(lista) });
  });
  roteiros.forEach((r, i) => {
    const lista: { campo: CampoVisivel; texto: string }[] = [];
    trocarNoRoteiro(r, (texto, campo) => (campo === "roteiro_dica" ? texto : (lista.push({ campo, texto }), texto)));
    if (!r.chamada_final?.trim()) lista.push({ campo: "roteiro_chamada", texto: "(sem chamada final)" });
    out.push({ peca: `r${i + 1}`, tipo: "roteiro de vídeo", textos: juntar(lista) });
  });
  return out;
}

/** Quantas chamadas juntas o editor faz. */
export const GRUPOS_EDITOR = 2;

/** Peças em até n grupos seguidos, de tamanho de texto parecido. */
export function gruposDePecas(pecas: { peca: string; textos: { texto: string }[] }[], n: number): string[][] {
  const tamanho = pecas.map((p) => p.textos.reduce((s, t) => s + t.texto.length, 0));
  const alvo = tamanho.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const grupos: string[][] = [[]];
  let soma = 0;
  pecas.forEach((p, i) => {
    const atual = grupos[grupos.length - 1];
    if (atual.length && soma + tamanho[i] / 2 > alvo && grupos.length < n) {
      grupos.push([]);
      soma = 0;
    }
    grupos[grupos.length - 1].push(p.peca);
    soma += tamanho[i];
  });
  return grupos.filter((g) => g.length);
}

export interface ResultadoEditor<P extends PostGerado> {
  posts: P[];
  roteiros: RoteiroVideo[] | undefined;
  problemas: number;
  trocas: number;
  /** Problemas que o editor apontou e não resolveu (foram para precisa_revisao). */
  pendentes: number;
  ms: number;
}

/** A troca vale se não mexer em número, não trouxer travessão, tique, promessa de saúde nem [PREENCHER] a mais. */
export function trocaValida(de: string, para: string, campo: CampoVisivel, saude: boolean): boolean {
  if (!para.trim() || para === de) return false;
  if (/[—–]/.test(para) || numeros(de) !== numeros(para)) return false;
  if (preencher(para) > preencher(de)) return false;
  const tiques = (t: string) => tiquesDosTextos([{ onde: NOME[campo], texto: t }], { saude }).length;
  return tiques(para) <= tiques(de);
}

/**
 * A troca vale no campo que o editor indicou ("onde" junta os campos com o mesmo texto). A troca no gancho vale também
 * onde o gancho se repete (começo da legenda, primeira fala). Sem campo, vale em qualquer um.
 */
export function campoCasa(indicado: string, campo: CampoVisivel): boolean {
  const i = indicado.toLowerCase().trim();
  if (!i) return true;
  if (i.includes(NOME[campo])) return true;
  return i.includes("gancho") && (campo === "legenda" || campo === "roteiro_legenda" || campo === "roteiro_fala");
}

const aviso = (motivo: string) => `Revise antes de publicar: ${motivo.replace(/\.$/, "")}.`;

/**
 * Lê a pauta inteira e aplica as trocas do editor. Troca que não passa na checagem não entra; problema sem troca
 * aplicada vai para precisa_revisao da peça. Sem modelo, com falha ou fora do prazo: tudo segue como estava.
 */
export async function editorFinal<P extends PostGerado>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
  llm: LLM | null,
  op: { prazoMs?: number; saude?: boolean } = {},
): Promise<ResultadoEditor<P>> {
  const inicio = Date.now();
  const nada = { posts, roteiros, problemas: 0, trocas: 0, pendentes: 0 };
  if (!llm || (!posts.length && !roteiros?.length)) return { ...nada, ms: 0 };
  const pecas = pecasDaPauta(posts, roteiros);
  const pauta = JSON.stringify(pecas);
  // Chamadas juntas (a espera é a da mais lenta), cada uma responsável por um grupo de peças de tamanho parecido; todas
  // leem a pauta inteira para comparar as histórias. Medido na L7kk8Z2z com o modelo sem raciocínio (uso "editor"):
  // duas chamadas, 9 a 11 s e US$ 0,04; com raciocínio, 20 a 30 s.
  const grupos = gruposDePecas(pecas, GRUPOS_EDITOR);
  const pedir = async (grupo: string[]) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const prazo = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("prazo")), op.prazoMs ?? 40_000); });
      const pedido = `PAUTA:\n${pauta}\n\nAponte e corrija só as peças ${grupo.join(", ")}; as outras servem só para comparar histórias.`;
      const txt = await Promise.race([llm.gerar(SISTEMA_EDITOR_FINAL, pedido), prazo]);
      const r = respostaSchema.parse(extrairJson(txt) ?? {});
      return r.problemas.filter((x) => !!x && grupo.includes(x.peca));
    } catch (e) {
      console.error(`[analyze] editor final não rodou (${grupo[0]}…): ${e instanceof Error ? e.message.slice(0, 40) : "erro"}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const respostas = await Promise.all(grupos.map(pedir));
  if (respostas.every((r) => r === null)) return { ...nada, ms: Date.now() - inicio };
  const resposta = { problemas: respostas.flatMap((r) => r ?? []) };
  const problemas = resposta.problemas.filter((x): x is NonNullable<typeof x> => !!x);
  const saude = !!op.saude;
  let trocas = 0;
  // Problemas (índices) com a troca aplicada em pelo menos um campo.
  const feitos = new Set<number>();
  const aplicar = (peca: string, texto: string, campo: CampoVisivel) => {
    let novo = texto;
    problemas.forEach((pr, k) => {
      if (pr.peca !== peca || !pr.de || !pr.para || !campoCasa(pr.campo, campo) || !novo.includes(pr.de)) return;
      const depois = novo.split(pr.de).join(pr.para);
      if (!trocaValida(novo, depois, campo, saude)) return;
      novo = depois;
      feitos.add(k);
    });
    if (novo !== texto) trocas++;
    return novo;
  };
  const novosPosts = posts.map((p, i) => trocarNoPost(p, (texto, campo) => (campo === "por_que_este" ? texto : aplicar(`p${i + 1}`, texto, campo))));
  const novosRoteiros = roteiros?.map((r, i) => {
    const peca = `r${i + 1}`;
    const novo = trocarNoRoteiro(r, (texto, campo) => (campo === "roteiro_dica" ? texto : aplicar(peca, texto, campo)));
    const k = problemas.findIndex((pr) => pr.peca === peca && !pr.de && pr.para && /chamada/i.test(pr.campo));
    if (!r.chamada_final?.trim() && k >= 0 && trocaValida("", problemas[k].para, "roteiro_chamada", saude)) {
      trocas++;
      feitos.add(k);
      return { ...novo, chamada_final: problemas[k].para };
    }
    return novo;
  });
  const pendentes = problemas.filter((_, k) => !feitos.has(k));
  const avisosDe = (peca: string) => [...new Set(pendentes.filter((pr) => pr.peca === peca).map((pr) => aviso(pr.motivo)))];
  const comAvisos = <T extends { precisa_revisao?: string[] }>(x: T, peca: string): T => {
    const a = avisosDe(peca);
    return a.length ? { ...x, precisa_revisao: [...new Set([...(x.precisa_revisao ?? []), ...a])] } : x;
  };
  return {
    posts: novosPosts.map((p, i) => comAvisos(p, `p${i + 1}`)),
    roteiros: novosRoteiros?.map((r, i) => comAvisos(r, `r${i + 1}`)),
    problemas: problemas.length,
    trocas,
    pendentes: pendentes.length,
    ms: Date.now() - inicio,
  };
}
