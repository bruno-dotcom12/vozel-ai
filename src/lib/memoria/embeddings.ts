// Embeddings da memória, trocáveis por EMBEDDINGS_PROVIDER:
// - "voyage" (padrão, VOYAGE_API_KEY): voyage-4, o modelo de uso geral da Voyage (recomendada na doc da Anthropic).
//   1024 dimensões é o padrão dele; US$ 0,06 por milhão de tokens, com os primeiros 200 milhões sem custo.
//   input_type "document" ao gravar e "query" ao buscar, como a doc da Voyage pede para busca.
// - "openai" (OPENAI_API_KEY): text-embedding-3-small reduzido a 1024 dimensões (dimensions), US$ 0,02 por milhão.
// Sem chave (ou DEMO_MODE), tudo devolve null e a memória segue sem similaridade: a busca ordena por uso e data.
// EMBEDDINGS_MODEL troca o modelo sem mexer no código, desde que continue com 1024 dimensões.
import { registrarLinhaIa } from "@/lib/llm/medidor";

/** Dimensão da coluna memoria_itens.embedding. */
export const DIMENSOES_EMBEDDING = 1024;

/** "documento" ao gravar um item; "consulta" ao buscar os itens de um lote. */
export type FinalidadeEmbedding = "documento" | "consulta";

export interface ProvedorEmbeddings {
  nome: "voyage" | "openai";
  modelo: string;
  embeddar(textos: string[], finalidade: FinalidadeEmbedding): Promise<number[][] | null>;
}

const PRAZO_MS = 15_000;
/** Textos por chamada (a Voyage aceita 1.000, a OpenAI 2.048). Quem chama junta os textos para gastar menos chamadas. */
const POR_CHAMADA = 96;
/**
 * Espera antes de cada nova tentativa depois de um 429 (conta da Voyage sem cartão: 3 requisições por minuto).
 * Retry-After, quando vem, vale no lugar do padrão, até o teto.
 */
export const ESPERAS_429_MS = [20_000, 40_000] as const;
const TETO_ESPERA_MS = 60_000;

/** Retry-After em segundos ou data HTTP; null quando não vem ou não dá para ler. */
export function lerRetryAfter(valor: string | null, agora = Date.now()): number | null {
  const v = valor?.trim();
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000);
  const data = Date.parse(v);
  return Number.isNaN(data) ? null : Math.max(0, data - agora);
}

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Cada texto é cortado aqui antes de ir para a API (item de memória tem até 400; consulta, até ~2.000). */
const MAX_CARACTERES = 4000;

function vetorValido(v: unknown): v is number[] {
  return Array.isArray(v) && v.length === DIMENSOES_EMBEDDING && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

/** Linha de log no padrão "[ia]": modelo, tokens e tempo, nada do conteúdo. */
export function linhaUsoEmbeddings(modelo: string, tokens: number, ms: number): string {
  return `[ia] embeddings ${modelo} tokens=${tokens} ${ms}ms`;
}

async function chamar(
  nome: "voyage" | "openai",
  modelo: string,
  url: string,
  chave: string,
  corpo: Record<string, unknown>,
  quantos: number,
): Promise<number[][] | null> {
  const inicio = Date.now();
  try {
    let res: Response;
    for (let tentativa = 0; ; tentativa++) {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${chave}` },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(PRAZO_MS),
      });
      if (res.status !== 429 || tentativa >= ESPERAS_429_MS.length) break;
      const espera = Math.min(TETO_ESPERA_MS, lerRetryAfter(res.headers.get("retry-after")) ?? ESPERAS_429_MS[tentativa]);
      console.info(`[ia] embeddings ${modelo} limite de taxa (429), nova tentativa em ${Math.round(espera / 1000)}s`);
      await res.body?.cancel().catch(() => {});
      await esperar(espera);
    }
    if (!res.ok) {
      console.error(`[ia] embeddings ${modelo} falhou HTTP ${res.status} ${Date.now() - inicio}ms`);
      return null;
    }
    const data = (await res.json()) as { data?: { embedding?: unknown; index?: number }[]; usage?: { total_tokens?: number } };
    const itens = [...(data.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const vetores = itens.map((i) => i.embedding);
    registrarLinhaIa(linhaUsoEmbeddings(modelo, data.usage?.total_tokens ?? 0, Date.now() - inicio));
    if (vetores.length !== quantos || !vetores.every(vetorValido)) {
      console.error(`[ia] embeddings ${modelo} resposta inválida (${nome})`);
      return null;
    }
    return vetores as number[][];
  } catch (e) {
    console.error(`[ia] embeddings ${modelo} falhou ${e instanceof Error ? e.name : "erro"} ${Date.now() - inicio}ms`);
    return null;
  }
}

function voyage(chave: string): ProvedorEmbeddings {
  const modelo = process.env.EMBEDDINGS_MODEL?.trim() || "voyage-4";
  return {
    nome: "voyage",
    modelo,
    embeddar: (textos, finalidade) =>
      chamar("voyage", modelo, "https://api.voyageai.com/v1/embeddings", chave, {
        model: modelo,
        input: textos,
        input_type: finalidade === "consulta" ? "query" : "document",
        output_dimension: DIMENSOES_EMBEDDING,
      }, textos.length),
  };
}

function openai(chave: string): ProvedorEmbeddings {
  const modelo = process.env.EMBEDDINGS_MODEL?.trim() || "text-embedding-3-small";
  return {
    nome: "openai",
    modelo,
    embeddar: (textos) =>
      chamar("openai", modelo, "https://api.openai.com/v1/embeddings", chave, {
        model: modelo,
        input: textos,
        dimensions: DIMENSOES_EMBEDDING,
      }, textos.length),
  };
}

/** Provedor configurado, ou null sem chave ou em DEMO_MODE. */
export function provedorEmbeddings(): ProvedorEmbeddings | null {
  if (process.env.DEMO_MODE === "1" || process.env.DEMO_MODE === "true") return null;
  const escolha = (process.env.EMBEDDINGS_PROVIDER || "voyage").trim().toLowerCase();
  if (escolha === "openai") return process.env.OPENAI_API_KEY ? openai(process.env.OPENAI_API_KEY) : null;
  return process.env.VOYAGE_API_KEY ? voyage(process.env.VOYAGE_API_KEY) : null;
}

/**
 * Consulta de um texto só guardada por alguns minutos: no mesmo lote, a memória e os exemplos aprovados buscam pela
 * mesma consulta, e a segunda busca (mesmo a que chega enquanto a primeira ainda espera) não paga outra chamada.
 * Só resposta boa fica guardada.
 */
const consultasGuardadas = new Map<string, { vale_ate: number; vetor: Promise<number[][] | null> }>();
const VALIDADE_CONSULTA_MS = 10 * 60_000;
const MAX_CONSULTAS_GUARDADAS = 50;

/** Esvazia as consultas guardadas (testes). */
export function limparConsultasGuardadas(): void {
  consultasGuardadas.clear();
}

/**
 * Um vetor por texto, na mesma ordem. null quando não há provedor ou quando qualquer chamada falha:
 * quem chama grava sem embedding e segue. Nunca lança erro.
 */
export async function gerarEmbeddings(textos: string[], finalidade: FinalidadeEmbedding): Promise<number[][] | null> {
  const provedor = provedorEmbeddings();
  if (!provedor || !textos.length) return null;
  const limpos = textos.map((t) => t.replace(/\s+/g, " ").trim().slice(0, MAX_CARACTERES) || " ");
  if (finalidade === "consulta" && limpos.length === 1) {
    const chave = `${provedor.nome}:${provedor.modelo}:${limpos[0]}`;
    const agora = Date.now();
    const guardada = consultasGuardadas.get(chave);
    if (guardada && guardada.vale_ate > agora) return guardada.vetor;
    const vetor = provedor.embeddar(limpos, finalidade);
    consultasGuardadas.set(chave, { vale_ate: agora + VALIDADE_CONSULTA_MS, vetor });
    if (consultasGuardadas.size > MAX_CONSULTAS_GUARDADAS) consultasGuardadas.delete(consultasGuardadas.keys().next().value!);
    const r = await vetor;
    if (!r) consultasGuardadas.delete(chave);
    return r;
  }
  const out: number[][] = [];
  for (let i = 0; i < limpos.length; i += POR_CHAMADA) {
    const parte = await provedor.embeddar(limpos.slice(i, i + POR_CHAMADA), finalidade);
    if (!parte) return null;
    out.push(...parte);
  }
  return out;
}

/** Um texto só. */
export async function gerarEmbedding(texto: string, finalidade: FinalidadeEmbedding): Promise<number[] | null> {
  return (await gerarEmbeddings([texto], finalidade))?.[0] ?? null;
}
