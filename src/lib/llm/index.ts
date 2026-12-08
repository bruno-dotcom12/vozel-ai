import Anthropic from "@anthropic-ai/sdk";
import { blocosClaude, partesGemini, type AnexoLLM } from "./anexos";
import { anotarUso } from "./medidor";

// Adaptador de IA de texto: Claude por padrão; Gemini só com LLM_PROVIDER=gemini (nunca pela chave sozinha).
// Com Claude, cada tarefa no modelo que a auditoria mostrou valer o custo:
// - "pesquisa" (busca na web de concorrentes e do que está em alta) e "posts" (estratégia, posts e roteiros):
//   Claude Sonnet 5.5 com esforço baixo nos posts (a pesquisa ainda no Sonnet 5, até a comparação ser aprovada). Nas auditorias, o Haiku
//   inventava dado e funcionalidade e repetia a mesma tese; o Sonnet não inventou número e achou concorrentes que o
//   Haiku perdia. Comparação da pesquisa 5 x 5.5 em docs/pesquisa/pesquisa-sonnet-5-5.md.
// - "contexto" (entender o negócio e ler materiais no onboarding): Claude Sonnet 5.5 desde a Rodada 9 (teste cego da
//   Prisma, docs/pesquisa/teste-modelo-entender-site.md: 9,6 contra 3,8 do Haiku), com as mesmas opções do "rapido".
// - "memoria" (o extrator da memória do founder): Claude Sonnet 5.5 desde a Rodada 9, decisão do Bruno como exceção à
//   regra do empate (docs/pesquisa/teste-modelo-extrator-memoria.md: 0 itens inventados contra 3 do Haiku, mais fiel às
//   palavras da pessoa), com as mesmas opções do "rapido".
// - "rapido" (sugestões curtas, checagens, classificação): Claude Haiku 4.5, barato.
// ANTHROPIC_MODEL_PESQUISA, ANTHROPIC_MODEL_POSTS, ANTHROPIC_MODEL_CONTEXTO, ANTHROPIC_MODEL_MEMORIA e ANTHROPIC_MODEL
// trocam cada um sem mexer no código.

/** "posts": a chamada que escreve a análise. "pesquisa": a busca na web de concorrentes e do que está em alta. "rapido": o resto. */
/** editor: o modelo dos posts sem raciocínio antes da resposta (o editor final da pauta precisa caber em 15 s). */
/** contexto: entender o negócio e ler materiais (onboarding), no Sonnet com as opções do "rapido". */
/** memoria: o extrator da memória do founder, no Sonnet com as opções do "rapido". */
/** humanizar: a reescrita só de voz depois da escrita (Rodada 14, motor/humanizar.ts), no Opus 5.5 (decisão do Bruno). */
/** estrategista: a estratégia do lote antes da escrita (Rodada 15, motor/estrategista.ts): Opus 5.5 pensa, Sonnet escreve. */
export type UsoLLM = "posts" | "pesquisa" | "rapido" | "editor" | "contexto" | "memoria" | "humanizar" | "estrategista";

type Esforco = "low" | "medium" | "high";

/** Uma página que a busca na web devolveu (Rodada 19): o link do fato tem de ser um destes, nunca um que o modelo montou. */
export interface FonteVista {
  url: string;
  titulo: string;
  /** "3 days ago", "April 30, 2026" ou vazio, como a busca devolveu. */
  idade: string;
}

/** As páginas dos blocos web_search_tool_result de uma resposta (erro de busca e outros blocos ficam de fora). */
export function fontesDosResultados(blocos: { type: string; content?: unknown }[]): FonteVista[] {
  return blocos.flatMap((b) =>
    b.type === "web_search_tool_result" && Array.isArray(b.content)
      ? (b.content as { type?: string; url?: unknown; title?: unknown; page_age?: unknown }[]).flatMap((r) =>
          r.type === "web_search_result" && typeof r.url === "string" ? [{ url: r.url, titulo: typeof r.title === "string" ? r.title : "", idade: typeof r.page_age === "string" ? r.page_age : "" }] : [],
        )
      : [],
  );
}

export interface LLM {
  nome: string;
  gerar(sistema: string, prompt: string): Promise<string>;
  /** `temperatura`: 0 para classificar (a mesma imagem dá a mesma resposta); ausente, o padrão do provedor. */
  gerarComAnexos?(sistema: string, prompt: string, anexos: AnexoLLM[], op?: { temperatura?: number }): Promise<string>;
  /** Como gerar, mas o modelo pode buscar na web (até maxBuscas vezes). Só existe no Claude. */
  pesquisar?(sistema: string, prompt: string, op: { maxBuscas: number; prazoMs: number; fontesVistas?: FonteVista[]; consultas?: string[] }): Promise<string>;
  /** Como gerar, mas entrega o texto aos pedaços enquanto o modelo escreve. Só existe no Claude. */
  gerarEmStream?(sistema: string, prompt: string, aoTexto: (delta: string) => void, sinal?: AbortSignal): Promise<string>;
  /**
   * Chamada com uma parte comum (`prefixo`, em cache de prompt) e um pedido próprio depois dela: várias chamadas em
   * paralelo sobre o mesmo CONTEXTO leem o cache em vez de pagar o prefixo inteiro. Só existe no Claude.
   */
  gerarComPrefixo?(sistema: string, prefixo: string, pedido: string, op?: { aoTexto?: (delta: string) => void; sinal?: AbortSignal; rotulo?: string; temperatura?: number }): Promise<string>;
  /**
   * Escreve o cache do sistema e do prefixo sem gerar nada (max_tokens 0). O cache só fica legível depois que a
   * primeira resposta começa: sem isso, chamadas simultâneas pagariam o prefixo cada uma. Só existe no Claude.
   */
  aquecer?(sistema: string, prefixo: string, sinal?: AbortSignal): Promise<void>;
}

interface UsoGemini { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }

/** Linha de uso do Gemini (o raciocínio conta como saída), no mesmo formato da do Claude. */
function registrarUsoGemini(modelo: string, tipo: string, u: UsoGemini | undefined, inicio: number) {
  if (!u) return;
  const linha = `[ia] ${tipo} ${modelo} entrada=${u.promptTokenCount ?? 0} saida=${(u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)} ${Date.now() - inicio}ms`;
  console.info(linha);
  anotarUso(linha);
}

/**
 * Gemini como LLM. O motor só usa com LLM_PROVIDER=gemini; tarefas com variável própria (a conferência da capa,
 * IMAGEM_CONFERIR) criam o dele direto, com o modelo da tarefa.
 */
export class GeminiLLM implements LLM {
  nome: string;
  constructor(
    private chave: string,
    private modelo = process.env.GEMINI_MODEL || "gemini-flash-latest",
  ) {
    this.nome = `gemini:${this.modelo}`;
  }
  async gerar(sistema: string, prompt: string): Promise<string> {
    const inicio = Date.now();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.modelo}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.chave },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.8, maxOutputTokens: 16000 },
      }),
      signal: AbortSignal.timeout(80_000),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: UsoGemini };
    registrarUsoGemini(this.modelo, "gerar", data.usageMetadata, inicio);
    const txt = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!txt) throw new Error("Gemini respondeu vazio");
    return txt;
  }
  async gerarComAnexos(sistema: string, prompt: string, anexos: AnexoLLM[], op?: { temperatura?: number }): Promise<string> {
    const inicio = Date.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${this.modelo}:generateContent`, {
      method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": this.chave },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: "user", parts: partesGemini(prompt, anexos) }], generationConfig: { responseMimeType: "application/json", temperature: op?.temperatura ?? 0.1, maxOutputTokens: 6000 } }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    registrarUsoGemini(this.modelo, "anexos", data.usageMetadata, inicio);
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason !== "STOP") throw new Error("Resposta incompleta ou recusada pelo modelo");
    const txt = candidate.content?.parts?.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
    if (!txt) throw new Error("Resposta vazia");
    return txt;
  }
}

/** Linha de log de uma chamada: tokens (inclusive cache), buscas e tempo. Nada do conteúdo. */
export function linhaUso(modelo: string, tipo: string, u: Anthropic.Usage, ms: number, pensou = false): string {
  const buscas = u.server_tool_use?.web_search_requests ?? 0;
  const leitura = u.cache_read_input_tokens ?? 0;
  // Gravação com validade de 1 hora custa mais (2x a entrada, contra 1,25x a de 5 minutos): vai num campo à parte.
  const umaHora = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const escrita = Math.max(0, (u.cache_creation_input_tokens ?? 0) - umaHora);
  return (
    `[ia] ${tipo} ${modelo} entrada=${u.input_tokens} saida=${u.output_tokens}` +
    (leitura ? ` cache_leitura=${leitura}` : "") +
    (escrita ? ` cache_escrita=${escrita}` : "") +
    (umaHora ? ` cache_escrita_1h=${umaHora}` : "") +
    (buscas ? ` buscas=${buscas}` : "") +
    (pensou ? " pensou" : "") +
    ` ${ms}ms`
  );
}

/** Tokens de cada chamada nos logs, para acompanhar o gasto da chave (nada do conteúdo). */
function registrarUso(modelo: string, tipo: string, u: Anthropic.Usage, inicio: number, conteudo: { type: string }[] = []) {
  // "pensou": a resposta trouxe raciocínio antes do texto (conta como saída e é o que mais pesa no tempo).
  const pensou = conteudo.some((b) => b.type === "thinking" || b.type === "redacted_thinking");
  const linha = linhaUso(modelo, tipo, u, Date.now() - inicio, pensou);
  console.info(linha);
  anotarUso(linha);
}

/**
 * Recusa do modelo (stop_reason "refusal"), com a categoria do classificador quando vier. É um erro à parte para o
 * Haiku 5.5, que não tem fallback no servidor: quem chama (comReservaNaRecusa) refaz a chamada no modelo de hoje.
 */
export class RecusaError extends Error {
  constructor(readonly categoria: string | null) {
    super(`Claude recusou a solicitação${categoria ? ` (${categoria})` : ""}`);
    this.name = "RecusaError";
  }
}
export const ehRecusa = (e: unknown): e is RecusaError => e instanceof RecusaError;
export function erroDeRecusa(msg: { stop_details?: unknown }): RecusaError {
  const categoria = (msg.stop_details as { category?: unknown } | null | undefined)?.category;
  return new RecusaError(typeof categoria === "string" && categoria ? categoria : null);
}

/** Falha da chamada nos logs: só o tipo do erro e o tempo, porque a mensagem pode repetir o pedido. */
function registrarFalha(modelo: string, tipo: string, e: unknown, inicio: number) {
  console.error(`[ia] ${tipo} ${modelo} falhou ${e instanceof Error ? e.name : "erro"} ${Date.now() - inicio}ms`);
}

/**
 * Família 5.5 (Sonnet, Opus e Haiku): temperatura fora do padrão dá erro 400. O resto que a família faz de diferente
 * depende do modelo: ver haiku55 e temFallbackDoServidor.
 */
export const modeloNovo = (modelo: string) => /-5-5\b|-5\.5\b/.test(modelo);
/**
 * Claude Haiku 5.5 (07/10/2026, platform.claude.com/docs/en/models/haiku-5-5): raciocínio adaptativo ligado por padrão e
 * contado no max_tokens; "disabled" vale em esforço low, medium e high; temperature só 1 e top_p só 0,99 (o código omite);
 * prefill dá 400; tokenizador com cerca de 30% mais tokens que o Haiku 4.5; preço por faixa de 100 mil tokens; sem
 * fallback no servidor, a recusa do classificador volta para quem chama.
 */
export const haiku55 = (modelo: string) => /^claude-haiku-5-5\b/.test(modelo);
/** O Haiku 4.5 e anteriores: sem esforço, sem raciocínio escolhido, sem cache (o mínimo era 4.096 tokens). */
const haikuAntigo = (modelo: string) => modelo.startsWith("claude-haiku") && !haiku55(modelo);
/** Fallback do servidor (beta, só API da Anthropic): Sonnet 5.5 e Opus 5.5. O Haiku 5.5 não tem. */
export const temFallbackDoServidor = (modelo: string) => modeloNovo(modelo) && !haiku55(modelo);
/** Quantos tokens o mesmo texto gasta, contra o tokenizador do Haiku 4.5 (os limites do código foram medidos nele). */
export const fatorDeTokens = (modelo: string) => (haiku55(modelo) ? 1.3 : 1);
/**
 * Sem raciocínio: o Sonnet 5.5 recusa thinking "disabled" (erro 400) e usa "between_tools", que sem ferramentas não pensa;
 * o Haiku 5.5 aceita "disabled" (em esforço high ou abaixo) e não conhece o between_tools.
 */
export const semRaciocinio = (modelo: string) =>
  temFallbackDoServidor(modelo) ? { thinking: { type: "between_tools" as const } } : { thinking: { type: "disabled" as const } };
/** O SDK ainda não tipa "between_tools" nem "fallbacks": o pedido vai como está. */
const comoPedido = (p: object) => p as unknown as Anthropic.MessageCreateParamsNonStreaming;

/** Fallback do servidor (só API da Anthropic): recusa do classificador cai num modelo padrão, em vez de falhar. */
export const BETA_FALLBACK = "server-side-fallback-2026-07-01";
const comFallback = (modelo: string) => (temFallbackDoServidor(modelo) ? { fallbacks: "default" as const } : {});

/** Espaço que o raciocínio do Haiku 5.5 pode tomar do max_tokens, por esforço (medium é o padrão do modelo). */
const ESPACO_DO_RACIOCINIO: Record<Esforco, number> = { low: 2000, medium: 4000, high: 8000 };

/**
 * max_tokens do pedido. O Haiku 5.5 conta o raciocínio no max_tokens e usa um tokenizador 30% maior: o limite pensado
 * para o Haiku 4.5 ganha os 30% e, com o raciocínio ligado, o espaço dele; senão a resposta é cortada depois do
 * raciocínio, sem texto. Nos outros modelos o limite vai como veio.
 */
export function maxTokensDoPedido(modelo: string, base: number, op: { esforco?: Esforco; semPensar?: boolean } = {}): number {
  if (!haiku55(modelo)) return base;
  const corpo = Math.ceil((base * 13) / 10);
  return op.semPensar ? corpo : corpo + ESPACO_DO_RACIOCINIO[op.esforco ?? "medium"];
}

/**
 * Corpo do pedido ao Claude. As instruções fixas grandes vão com cache de prompt de 5 minutos: o Sonnet cacheia a
 * partir de 1.024 tokens (6 mil caracteres dão folga), o Haiku 5.5 a partir de 512 (3 mil caracteres) e o Haiku 4.5 só a
 * partir de 4.096, por isso fica de fora.
 */
export function parametrosDoPedido(modelo: string, op: { maxTokens: number; esforco?: Esforco; semPensar?: boolean; pensar?: boolean }, sistema: string, prompt: string) {
  const antigo = haikuAntigo(modelo);
  const cache = !antigo && sistema.length >= (haiku55(modelo) ? 3000 : 6000);
  return {
    model: modelo,
    max_tokens: maxTokensDoPedido(modelo, op.maxTokens, op),
    system: cache ? [{ type: "text" as const, text: sistema, cache_control: { type: "ephemeral" as const } }] : sistema,
    messages: [{ role: "user" as const, content: prompt }],
    ...(op.esforco && !antigo ? { output_config: { effort: op.esforco } } : {}),
    // Sem isso o Sonnet às vezes raciocina antes de responder: a mesma revisão levou de 5 s a 30 s.
    ...(op.semPensar && !antigo ? semRaciocinio(modelo) : {}),
    // Rodada 15: o estrategista pensa antes de responder (raciocínio adaptativo com o esforço da chamada).
    ...(op.pensar && !op.semPensar && !antigo ? { thinking: { type: "adaptive" as const } } : {}),
    ...comFallback(modelo),
  };
}

/**
 * Pedido com prefixo em cache: sistema e prefixo com cache_control (dois dos quatro pontos de cache), o pedido
 * da chamada depois. O mesmo esforço em todas as chamadas: ele faz parte do que o cache guarda.
 */
/**
 * Raciocínio na escrita (chamadas com prefixo): "adaptativo" deixa o modelo decidir, com o esforço da chamada
 * (ANTHROPIC_EFFORT_POSTS); false desliga. O Sonnet 5 não aceita orçamento fixo de raciocínio (só o adaptativo).
 */
export type PensarNaEscrita = "adaptativo" | false;

export function parametrosComPrefixo(
  modelo: string,
  op: { maxTokens: number; esforco?: Esforco; semPensar?: boolean; pensarNaEscrita?: PensarNaEscrita },
  sistema: string,
  prefixo: string,
  pedido: string,
) {
  const antigo = haikuAntigo(modelo);
  return {
    model: modelo,
    // O raciocínio do Haiku 5.5 só fica de fora quando a escrita o desliga (false) ou a chamada é semPensar.
    max_tokens: maxTokensDoPedido(modelo, op.maxTokens, { esforco: op.esforco, semPensar: op.semPensar || op.pensarNaEscrita === false }),
    // O sistema é igual para todas as contas: guardado por 1 hora, a pauta seguinte não começa fria. O prefixo (o
    // CONTEXTO da conta) fica com os 5 minutos de sempre.
    system: [{ type: "text" as const, text: sistema, cache_control: { type: "ephemeral" as const, ttl: "1h" as const } }],
    messages: [{
      role: "user" as const,
      content: [
        { type: "text" as const, text: prefixo, cache_control: { type: "ephemeral" as const } },
        { type: "text" as const, text: pedido },
      ],
    }],
    ...(op.esforco && !antigo ? { output_config: { effort: op.esforco } } : {}),
    // Faz parte do que o cache do prefixo guarda: aquecer e as chamadas do lote vão com o mesmo valor.
    ...(antigo || op.pensarNaEscrita === undefined
      ? {}
      : op.pensarNaEscrita === false
        ? semRaciocinio(modelo)
        : { thinking: { type: "adaptive" as const } }),
    ...comFallback(modelo),
  };
}

/**
 * Corpo do pedido com anexos (imagem ou PDF), a classificação por visão: a temperatura (0, para a mesma imagem dar a
 * mesma resposta) só vai nos modelos que a aceitam. O Haiku 5.5 não aceita (só 1) e vai com esforço (padrão baixo, é
 * classificar) e raciocínio desligado, a menos que a chamada peça `pensar`; o resto fica como era.
 */
export function parametrosComAnexos(modelo: string, sistema: string, prompt: string, anexos: AnexoLLM[], op: { temperatura?: number; esforco?: Esforco; pensar?: boolean } = {}) {
  const novo = haiku55(modelo);
  return {
    model: modelo,
    max_tokens: novo ? maxTokensDoPedido(modelo, 6000, { esforco: op.esforco ?? "low", semPensar: !op.pensar }) : 6000,
    system: sistema,
    messages: [{ role: "user" as const, content: blocosClaude(prompt, anexos) }],
    // O Sonnet 5.5 e o Haiku 5.5 recusam temperatura fora do padrão (erro 400): lá a classificação vai sem ela.
    ...(op.temperatura !== undefined && !modeloNovo(modelo) ? { temperature: op.temperatura } : {}),
    ...(novo ? { output_config: { effort: op.esforco ?? ("low" as const) } } : {}),
    ...(novo && !op.pensar ? semRaciocinio(modelo) : {}),
    ...(novo && op.pensar ? { thinking: { type: "adaptive" as const } } : {}),
  };
}

/** Opções de uma chamada ao Claude (as dos usos em `claude()` e as das medições da R19). */
export interface OpcoesClaude {
  timeoutMs: number;
  maxTokens: number;
  esforco?: Esforco;
  semPensar?: boolean;
  pensar?: boolean;
  pensarNaEscrita?: PensarNaEscrita;
}

class ClaudeLLM implements LLM {
  nome: string;
  private client: Anthropic;
  constructor(
    chave: string,
    private modelo: string,
    private op: OpcoesClaude,
  ) {
    this.client = new Anthropic({
      apiKey: chave,
      timeout: op.timeoutMs,
      maxRetries: 0,
      ...(temFallbackDoServidor(modelo) ? { defaultHeaders: { "anthropic-beta": BETA_FALLBACK } } : {}),
    });
    this.nome = `claude:${this.modelo}`;
  }
  async gerar(sistema: string, prompt: string): Promise<string> {
    const inicio = Date.now();
    const stream = this.client.messages.stream(comoPedido(parametrosDoPedido(this.modelo, this.op, sistema, prompt)));
    const msg = await stream.finalMessage().catch((e: unknown) => {
      registrarFalha(this.modelo, "gerar", e, inicio);
      throw e;
    });
    registrarUso(msg.model || this.modelo, "gerar", msg.usage, inicio, msg.content);
    if (msg.stop_reason === "refusal") throw erroDeRecusa(msg);
    if (msg.stop_reason === "max_tokens") throw new Error("Claude parou no limite de tamanho da resposta");
    return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  }

  async gerarEmStream(sistema: string, prompt: string, aoTexto: (delta: string) => void, sinal?: AbortSignal): Promise<string> {
    const inicio = Date.now();
    const stream = this.client.messages.stream(comoPedido(parametrosDoPedido(this.modelo, this.op, sistema, prompt)), sinal ? { signal: sinal } : undefined);
    stream.on("text", (delta) => aoTexto(delta));
    const msg = await stream.finalMessage().catch((e: unknown) => {
      registrarFalha(this.modelo, "gerar-ao-vivo", e, inicio);
      throw e;
    });
    registrarUso(msg.model || this.modelo, "gerar-ao-vivo", msg.usage, inicio, msg.content);
    if (msg.stop_reason === "refusal") throw erroDeRecusa(msg);
    if (msg.stop_reason === "max_tokens") throw new Error("Claude parou no limite de tamanho da resposta");
    return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  }
  async gerarComPrefixo(sistema: string, prefixo: string, pedido: string, op: { aoTexto?: (delta: string) => void; sinal?: AbortSignal; rotulo?: string; temperatura?: number } = {}): Promise<string> {
    const inicio = Date.now();
    const tipo = op.rotulo ?? "gerar-parte";
    const stream = this.client.messages.stream(comoPedido({ ...parametrosComPrefixo(this.modelo, this.op, sistema, prefixo, pedido), ...(op.temperatura !== undefined && !modeloNovo(this.modelo) ? { temperature: op.temperatura } : {}) }), op.sinal ? { signal: op.sinal } : undefined);
    if (op.aoTexto) stream.on("text", (delta) => op.aoTexto!(delta));
    const msg = await stream.finalMessage().catch((e: unknown) => {
      registrarFalha(this.modelo, tipo, e, inicio);
      throw e;
    });
    registrarUso(msg.model || this.modelo, tipo, msg.usage, inicio, msg.content);
    if (msg.stop_reason === "refusal") throw erroDeRecusa(msg);
    if (msg.stop_reason === "max_tokens") throw new Error("Claude parou no limite de tamanho da resposta");
    return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  }

  async aquecer(sistema: string, prefixo: string, sinal?: AbortSignal): Promise<void> {
    const inicio = Date.now();
    const msg = await this.client.messages
      .create(comoPedido({ ...parametrosComPrefixo(this.modelo, this.op, sistema, prefixo, "."), max_tokens: 0 }), { timeout: 20_000, ...(sinal ? { signal: sinal } : {}) })
      .catch((e: unknown) => {
        registrarFalha(this.modelo, "aquecer", e, inicio);
        throw e;
      });
    registrarUso(msg.model || this.modelo, "aquecer", msg.usage, inicio);
  }

  async gerarComAnexos(sistema: string, prompt: string, anexos: AnexoLLM[], op?: { temperatura?: number }): Promise<string> {
    const inicio = Date.now();
    const msg = await this.client.messages
      .create(comoPedido(parametrosComAnexos(this.modelo, sistema, prompt, anexos, { temperatura: op?.temperatura, esforco: this.op.esforco, pensar: this.op.pensar })), { timeout: 45_000, maxRetries: 0 })
      .catch((e: unknown) => {
        registrarFalha(this.modelo, "anexos", e, inicio);
        throw e;
      });
    registrarUso(msg.model || this.modelo, "anexos", msg.usage, inicio, msg.content);
    if (msg.stop_reason === "refusal") throw erroDeRecusa(msg);
    if (msg.stop_reason !== "end_turn") throw new Error("Resposta incompleta ou recusada pelo modelo");
    return msg.content.map(b => b.type === "text" ? b.text : "").join("");
  }

  async pesquisar(sistema: string, prompt: string, op: { maxBuscas: number; prazoMs: number; fontesVistas?: FonteVista[]; consultas?: string[] }): Promise<string> {
    const fim = Date.now() + op.prazoMs;
    // Resposta sem JSON (listas vazias, ou o texto ficou num bloco de raciocínio) vale uma segunda tentativa, se
    // sobrar tempo: no estudo do Sonnet 5.5, uma de três pesquisas voltou sem texto e a repetição veio completa.
    let ultima = "";
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      if (tentativa > 0 && fim - Date.now() < MIN_SOBRA_REPETIR_MS) break;
      ultima = await this.umaPesquisa(sistema, prompt, op.maxBuscas, fim, op);
      if (temJsonDaPesquisa(ultima)) return ultima;
      if (tentativa === 0) console.info("[ia] pesquisar sem JSON, tentando de novo");
    }
    return ultima;
  }

  private async umaPesquisa(sistema: string, prompt: string, maxBuscas: number, fim: number, coletar?: { fontesVistas?: FonteVista[]; consultas?: string[] }): Promise<string> {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
    // pause_turn: o servidor parou no meio das buscas; manda de novo com o que já veio para ele continuar.
    for (let volta = 0; volta < 3; volta++) {
      const inicio = Date.now();
      const msg = await this.client.messages.create(
        {
          model: this.modelo,
          max_tokens: 8000,
          system: sistema,
          messages,
          tools: [
            {
              // Sempre a básica (versaoDaBusca): a com filtragem dinâmica esvaziou a pesquisa no Sonnet 5.5.
              type: versaoDaBusca(this.modelo),
              name: "web_search",
              max_uses: maxBuscas,
              user_location: { type: "approximate", country: "BR", timezone: "America/Sao_Paulo" },
            },
          ],
          ...(this.op.esforco && !haikuAntigo(this.modelo) ? { output_config: { effort: this.op.esforco } } : {}),
        },
        { timeout: Math.max(5_000, fim - Date.now()) },
      ).catch((e: unknown) => {
        registrarFalha(this.modelo, "pesquisar", e, inicio);
        throw e;
      });
      registrarUso(msg.model || this.modelo, "pesquisar", msg.usage, inicio);
      const consultas = msg.content.flatMap((b) => (b.type === "server_tool_use" && typeof (b.input as { query?: unknown }).query === "string" ? [(b.input as { query: string }).query] : []));
      if (consultas.length) console.info(`[ia] buscas: ${consultas.join(" | ").slice(0, 600)}`);
      // Rodada 19: quem pesquisa para guardar fato com link confere o link contra o que a busca de fato devolveu.
      coletar?.fontesVistas?.push(...fontesDosResultados(msg.content as { type: string; content?: unknown }[]));
      coletar?.consultas?.push(...consultas);
      if (msg.stop_reason === "refusal") throw erroDeRecusa(msg);
      if (msg.stop_reason === "pause_turn" && Date.now() < fim) {
        messages.push({ role: "assistant", content: msg.content });
        continue;
      }
      return textoDaPesquisa(msg.content);
    }
    throw new Error("Pesquisa não terminou no prazo");
  }
}

/** Segunda tentativa da pesquisa só se ainda sobrar isto do prazo. */
const MIN_SOBRA_REPETIR_MS = 25_000;

/** A resposta da pesquisa tem o JSON que o leitor procura ("fatos" é a pesquisa a cada lote da R19; sem ela, a busca rodava duas vezes). */
export const temJsonDaPesquisa = (t: string) => /\{[\s\S]*"(concorrentes|sugestoes|em_alta|fatos)"[\s\S]*\}/.test(t);

/**
 * Texto da resposta da pesquisa: o que vem depois do último resultado de ferramenta (antes dele o modelo costuma
 * narrar o que vai procurar); sem o JSON ali, o texto todo; sem texto nenhum, o que ficou em bloco de raciocínio.
 */
export function textoDaPesquisa(blocos: { type: string; text?: string; thinking?: string }[]): string {
  const texto = (bs: typeof blocos) => bs.map((b) => (b.type === "text" ? b.text ?? "" : "")).join("");
  const ultimaFerramenta = blocos.findLastIndex((b) => b.type.endsWith("_tool_result"));
  const final = texto(blocos.slice(ultimaFerramenta + 1));
  if (temJsonDaPesquisa(final)) return final;
  const todo = texto(blocos);
  if (temJsonDaPesquisa(todo)) return todo;
  const pensado = blocos.map((b) => (b.type === "thinking" ? b.thinking ?? "" : "")).join("\n");
  return temJsonDaPesquisa(pensado) ? pensado : todo;
}

/** Sonnet de todas as tarefas que não são "rapido" (as envs ANTHROPIC_MODEL_* trocam sem mexer no código). */
export const MODELO_SONNET = "claude-sonnet-5-5";
/** A pesquisa ainda no Sonnet 5: a troca espera a comparação e o aval do Bruno. */
export const MODELO_PESQUISA = "claude-sonnet-5";
export const MODELO_RAPIDO = "claude-haiku-4-5";
/** Claude Haiku 5.5 (lançado em 07/10/2026): o das quatro tarefas de TAREFAS_NO_HAIKU_55. */
export const MODELO_HAIKU_55 = "claude-haiku-5-5";
/** Rodada 14: o modelo da humanização e do juiz (decisão do Bruno, 03/10). */
export const MODELO_OPUS = "claude-opus-5-5";

/** O modelo de hoje de cada uso (o que roda quando nenhuma variável troca). */
export const MODELO_PADRAO_DO_USO: Record<UsoLLM, string> = {
  posts: MODELO_SONNET,
  editor: MODELO_SONNET,
  contexto: MODELO_SONNET,
  memoria: MODELO_SONNET,
  pesquisa: MODELO_PESQUISA,
  rapido: MODELO_RAPIDO,
  humanizar: MODELO_OPUS,
  estrategista: MODELO_OPUS,
};
const VARIAVEL_DO_USO: Record<UsoLLM, string> = {
  posts: "ANTHROPIC_MODEL_POSTS",
  editor: "ANTHROPIC_MODEL_POSTS",
  contexto: "ANTHROPIC_MODEL_CONTEXTO",
  memoria: "ANTHROPIC_MODEL_MEMORIA",
  pesquisa: "ANTHROPIC_MODEL_PESQUISA",
  rapido: "ANTHROPIC_MODEL",
  humanizar: "ANTHROPIC_MODEL_HUMANIZAR",
  estrategista: "ANTHROPIC_MODEL_ESTRATEGISTA",
};

/**
 * Tarefas "rápidas" que o Bruno passou para o Claude Haiku 5.5 em 07/10/2026, depois da banca da Lente (docs/rodada-19/lente-haiku-5-5.md):
 * os tiques, o agrupamento das histórias da memória, a análise de mídia (visão) e a conferência de imagem (o Gemini segue como conferidor
 * padrão; o Haiku é a reserva dele e, sem o Gemini, quem confere). As outras rápidas (português, entrevista, vídeo, respostas, regras por conta,
 * reunião, radar, checagem de IA...) seguem no modelo de antes, porque não foram medidas. O ponto de chamada diz a tarefa:
 * provedorConfigurado("rapido", "tiques").
 */
export const TAREFAS_NO_HAIKU_55 = ["tiques", "agrupar-historias", "midias", "conferir-imagem", "gancho-seletor"] as const;
/**
 * Rodada 22: o gancho do topo do vídeo (reescrito da transcrição) rodou na banca cega de 11/10 (11 vídeos, juiz Gemini nas duas ordens, 4 critérios, mesmo prompt): Sonnet 5.5 207
 * pontos, Haiku 5.5 173, Haiku 4.5 148 de 264. Ficou o Sonnet 5.5, o único que venceu (o Haiku 5.5, mais barato, ficou 16% abaixo). ANTHROPIC_MODEL_GANCHO_VIDEO troca sem deploy de código.
 */
export const TAREFAS_NO_SONNET = ["gancho-video"] as const;
const ehTarefaDoHaiku55 = (tarefa?: string): boolean => !!tarefa && (TAREFAS_NO_HAIKU_55 as readonly string[]).includes(tarefa);

/**
 * O modelo de um uso, da mais específica para a mais geral: ANTHROPIC_MODEL_<TAREFA> (tarefa dita pelo código, com hífen virando
 * sublinhado: "conferir-imagem" é ANTHROPIC_MODEL_CONFERIR_IMAGEM), nas rápidas ANTHROPIC_MODEL_RAPIDO (troca ou volta todas de uma vez),
 * o padrão da tarefa (o Haiku 5.5, nas quatro de TAREFAS_NO_HAIKU_55), a variável do uso (nas rápidas, ANTHROPIC_MODEL, a que existe na
 * Vercel e vale claude-haiku-4-5) e o modelo de hoje. O padrão das quatro vale por cima do ANTHROPIC_MODEL, sem deploy de variável; a
 * ANTHROPIC_MODEL_<TAREFA> volta uma delas para o modelo antigo sem deploy de código.
 */
export function modeloDoUso(uso: UsoLLM, env: Record<string, string | undefined> = process.env, tarefa?: string): string {
  const chaves = [...(tarefa ? [`ANTHROPIC_MODEL_${tarefa.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`] : []), ...(uso === "rapido" ? ["ANTHROPIC_MODEL_RAPIDO"] : [])];
  for (const k of chaves) {
    const v = env[k]?.trim();
    if (v) return v;
  }
  if (uso === "rapido" && ehTarefaDoHaiku55(tarefa)) return MODELO_HAIKU_55;
  if (uso === "rapido" && tarefa && (TAREFAS_NO_SONNET as readonly string[]).includes(tarefa)) return MODELO_SONNET;
  return env[VARIAVEL_DO_USO[uso]]?.trim() || MODELO_PADRAO_DO_USO[uso];
}

/**
 * Versão da busca na web: a básica (web_search_20250305) em todos os modelos. A com filtragem dinâmica
 * (web_search_20260209) dobrou os tokens no Sonnet 5 e, no Sonnet 5.5, devolveu listas quase vazias em 4 de 4
 * pesquisas (nota 2 no revisor cego, contra 8,3; docs/pesquisa/pesquisa-sonnet-5-5.md). ANTHROPIC_BUSCA_WEB=20260209
 * força a nova, só para testar.
 */
export function versaoDaBusca(_modelo: string, env: Record<string, string | undefined> = process.env): "web_search_20260209" | "web_search_20250305" {
  return env.ANTHROPIC_BUSCA_WEB?.trim() === "20260209" ? "web_search_20260209" : "web_search_20250305";
}

/** Tempo máximo de uma chamada que escreve a análise. Abaixo do maxDuration de /api/analyze (300 s). */
export const PRAZO_POSTS_MS = 240_000;

/** ANTHROPIC_PENSAR_ESCRITA: "0" desliga o raciocínio na escrita; qualquer outro valor (ou vazio) deixa o adaptativo. */
export function pensarNaEscrita(v: string | undefined): PensarNaEscrita {
  return (v ?? "").trim() === "0" ? false : "adaptativo";
}

function claude(chave: string, uso: UsoLLM, modelo: string = modeloDoUso(uso)): ClaudeLLM {
  if (uso === "posts") {
    const esforco = process.env.ANTHROPIC_EFFORT_POSTS as Esforco | undefined;
    return new ClaudeLLM(chave, modelo, {
      timeoutMs: PRAZO_POSTS_MS,
      maxTokens: 32000,
      esforco: esforco && ["low", "medium", "high"].includes(esforco) ? esforco : "low",
      // As correções (tiques, português, reescrita) sem raciocínio antes da resposta: são trocas pequenas e o tempo
      // cai pela metade. A escrita dos posts e do resto pensa (pensarNaEscrita): sem isso, a banca cega achou os ganchos
      // genéricos (otimização da pauta, 6,6 contra 5,0).
      semPensar: true,
      pensarNaEscrita: pensarNaEscrita(process.env.ANTHROPIC_PENSAR_ESCRITA),
    });
  }
  if (uso === "humanizar") {
    // Rodada 14: uma chamada curta por peça. O Opus 5.5 não desliga o raciocínio (thinking "disabled" e "between_tools"
    // dão 400 nele; só o Sonnet 5.5 aceita between_tools): o controle é o esforço, baixo numa reescrita de voz.
    // ANTHROPIC_MODEL_HUMANIZAR troca o modelo sem mexer no código.
    return new ClaudeLLM(chave, modelo, { timeoutMs: 90_000, maxTokens: 12000, esforco: "low" });
  }
  if (uso === "estrategista") {
    // Rodada 15 (decisão do Bruno, prova de direção F0): o Opus 5.5 pensa a estratégia do lote (uma chamada por pauta),
    // o Sonnet 5.5 escreve. ANTHROPIC_MODEL_ESTRATEGISTA e ANTHROPIC_EFFORT_ESTRATEGISTA trocam sem mexer no código.
    const esforco = process.env.ANTHROPIC_EFFORT_ESTRATEGISTA as Esforco | undefined;
    return new ClaudeLLM(chave, modelo, {
      timeoutMs: 160_000,
      maxTokens: 32000,
      // Prova de 04/10: "medium" levou 123 s num lote de 4 (13 mil tokens de saída) e estourou o prazo; "low" é o padrão.
      esforco: esforco && ["low", "medium", "high"].includes(esforco) ? esforco : "low",
      pensar: true,
    });
  }
  if (uso === "editor") {
    return new ClaudeLLM(chave, modelo, { timeoutMs: 60_000, maxTokens: 8000, esforco: "low", semPensar: true });
  }
  if (uso === "pesquisa") {
    // A pesquisa segue no Sonnet 5 até o Bruno aprovar a troca (comparação em docs/pesquisa/pesquisa-sonnet-5-5.md).
    return new ClaudeLLM(chave, modelo, {
      timeoutMs: 80_000,
      maxTokens: 16000,
      esforco: "low",
    });
  }
  if (uso === "memoria") {
    // As mesmas opções do "rapido": foi assim que o Sonnet 5.5 rodou no teste do extrator.
    return new ClaudeLLM(chave, modelo, { timeoutMs: 80_000, maxTokens: 16000, ...opcoesLeves(modelo) });
  }
  if (uso === "contexto") {
    // As mesmas opções do "rapido" (sem esforço nem raciocínio desligado): foi assim que o Sonnet 5.5 ganhou o teste.
    return new ClaudeLLM(chave, modelo, { timeoutMs: 80_000, maxTokens: 16000, ...opcoesLeves(modelo) });
  }
  return new ClaudeLLM(chave, modelo, { timeoutMs: 80_000, maxTokens: 16000, ...opcoesLeves(modelo) });
}

/**
 * Opções das tarefas leves (rapido, contexto, memória) no Haiku 5.5: esforço baixo (classificar e extrair), com o
 * raciocínio adaptativo que o modelo traz ligado e o espaço dele no max_tokens. ANTHROPIC_EFFORT_RAPIDO muda o esforço.
 * No Haiku 4.5 e no Sonnet 5.5 nada muda: sem esforço, como sempre foi.
 */
function opcoesLeves(modelo: string, env: Record<string, string | undefined> = process.env): { esforco?: Esforco } {
  if (!haiku55(modelo)) return {};
  const e = env.ANTHROPIC_EFFORT_RAPIDO?.trim();
  return { esforco: e === "medium" || e === "high" ? e : "low" };
}

/**
 * Quando a tarefa roda no Haiku 5.5 (sem fallback no servidor), a recusa do classificador refaz a chamada no modelo de
 * hoje da tarefa, em vez de falhar. Os outros modelos já têm o fallback do servidor ou nunca recusam.
 */
export function comReservaNaRecusa(principal: LLM, reserva: LLM | null): LLM {
  if (!reserva) return principal;
  const cair = async <T>(onde: string, chamada: () => Promise<T>, refazer: (() => Promise<T>) | undefined): Promise<T> => {
    try {
      return await chamada();
    } catch (e) {
      if (!ehRecusa(e) || !refazer) throw e;
      console.error(`[ia] ${onde} ${principal.nome} recusou (${e.categoria ?? "sem categoria"}); refazendo em ${reserva.nome}`);
      return refazer();
    }
  };
  return {
    nome: `${principal.nome}+${reserva.nome}`,
    gerar: (s, p) => cair("gerar", () => principal.gerar(s, p), () => reserva.gerar(s, p)),
    ...(principal.gerarComAnexos
      ? {
          gerarComAnexos: (s: string, p: string, a: AnexoLLM[], op?: { temperatura?: number }) =>
            cair("anexos", () => principal.gerarComAnexos!(s, p, a, op), reserva.gerarComAnexos ? () => reserva.gerarComAnexos!(s, p, a, op) : undefined),
        }
      : {}),
    ...(principal.pesquisar
      ? {
          pesquisar: (s: string, p: string, op: { maxBuscas: number; prazoMs: number }) =>
            cair("pesquisar", () => principal.pesquisar!(s, p, op), reserva.pesquisar ? () => reserva.pesquisar!(s, p, op) : undefined),
        }
      : {}),
    ...(principal.gerarComPrefixo
      ? {
          // Com texto saindo ao vivo (aoTexto) a reserva repetiria o que já foi mostrado: a recusa sobe.
          gerarComPrefixo: (s: string, pre: string, ped: string, op?: Parameters<NonNullable<LLM["gerarComPrefixo"]>>[3]) =>
            cair("prefixo", () => principal.gerarComPrefixo!(s, pre, ped, op), reserva.gerarComPrefixo && !op?.aoTexto ? () => reserva.gerarComPrefixo!(s, pre, ped, op) : undefined),
        }
      : {}),
    ...(principal.gerarEmStream ? { gerarEmStream: principal.gerarEmStream.bind(principal) } : {}),
    ...(principal.aquecer ? { aquecer: principal.aquecer.bind(principal) } : {}),
  };
}

/** Claude de uma tarefa com modelo e opções ditos de fora (as medições da R19 usam; o produto passa por provedorConfigurado). */
export const claudeLLM = (chave: string, modelo: string, op: OpcoesClaude): LLM => new ClaudeLLM(chave, modelo, op);

/**
 * Devolve o provedor configurado, ou null quando não há chave (o motor cai para o modo local). `tarefa` (opcional) nomeia
 * a tarefa dentro do uso, para a troca de modelo por tarefa (ANTHROPIC_MODEL_<TAREFA>; ver modeloDoUso).
 */
export function provedorConfigurado(uso: UsoLLM = "rapido", tarefa?: string): LLM | null {
  if (process.env.DEMO_MODE === "1" || process.env.DEMO_MODE === "true") return null;
  // Claude é o padrão. A GEMINI_API_KEY sozinha nunca escolhe o motor (ela existe para a análise de vídeo do radar,
  // src/lib/radar/analise-video.ts): o Gemini só escreve posts com LLM_PROVIDER=gemini dito de propósito.
  const escolha = (process.env.LLM_PROVIDER || "claude").trim().toLowerCase();
  if (escolha === "gemini") return process.env.GEMINI_API_KEY ? new GeminiLLM(process.env.GEMINI_API_KEY) : null;
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return null;
  const modelo = modeloDoUso(uso, process.env, tarefa);
  const principal = claude(chave, uso, modelo);
  if (!haiku55(modelo)) return principal;
  // O Haiku 5.5 não tem fallback no servidor: a recusa refaz a chamada no modelo que a tarefa tinha antes (o ANTHROPIC_MODEL da Vercel, nas
  // rápidas), e, se esse também for o Haiku 5.5, no modelo padrão do uso.
  const antes = modeloDoUso(uso, process.env);
  return comReservaNaRecusa(principal, claude(chave, uso, haiku55(antes) ? MODELO_PADRAO_DO_USO[uso] : antes));
}
