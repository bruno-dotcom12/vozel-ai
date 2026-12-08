// Exclusivo da amostra R20. Preços e uso vêm do medidor do produto; nenhuma escrita remota.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dolaresDeTexto, modeloNormal, PRECOS_IMAGEM, PRECOS_TEXTO } from "@/lib/llm/custo";

/** Piso da saída reservada por chamada Claude (ver `saidaReservada`). */
export const SAIDA_REALISTA_MINIMA = 4000;
/** Bytes de pedido por token na reserva (português em JSON tem cerca de 3 a 4; 2,5 ainda é conservador). Antes: 1 token por byte. */
export const BYTES_POR_TOKEN = 2.5;
export const PISO_RESERVA_OPENAI = 0.08;
export const PISO_RESERVA_GEMINI = 0.03;
export const TETO = 9.5; // Novo orçamento A 11/10: teto US$10, freio US$9,50.
export const ler = <T>(arquivo: string): T => JSON.parse(readFileSync(arquivo, "utf8")) as T;
export function gravar(arquivo: string, valor: unknown) {
  mkdirSync(path.dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(valor, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, arquivo);
}
interface Chamada {
  id: string; marca: string; etapa: string; modelo: string; em: string;
  reserva_usd: number; usd?: number; uso?: unknown;
  estado: "reservada" | "medida" | "incerta"; resposta?: string; http_status?: number;
}
interface Livro { teto_usd: number; anterior_usd: number; chamadas: Chamada[] }
interface RespostaGuardada { status: number; tipo: string; corpo: string }

/** Reservas pendentes sobrevivem a crash; custo sem usage continua incerto e ocupa o teto. */
export class Orcamento {
  private contexto = new AsyncLocalStorage<{ marca: string; etapa: string }>();
  private original = globalThis.fetch;
  private tarefas = new Set<Promise<Response>>();
  private filaPaga: Promise<unknown> = Promise.resolve();
  parou: string | null = null;
  constructor(readonly pasta: string, anterior = 0, readonly teto = TETO) {
    // 11/10 (noite): o Bruno aprovou subir o teto da amostra A para US$ 11,00 e o freio para US$ 10,95. Só vale com
    // R21_FREIO_MAXIMO_APROVADO=<valor> (até 12,00); sem a variável, o freio máximo continua US$ 9,50.
    const aprovado = Number(process.env.R21_FREIO_MAXIMO_APROVADO);
    const maximo = Number.isFinite(aprovado) && aprovado > 9.5 && aprovado <= 12 ? aprovado : 9.5;
    if (!Number.isFinite(teto) || teto <= 0 || teto > maximo) throw new Error(`Teto inválido: freio máximo autorizado US$${maximo.toFixed(2).replace(".", ",")}`);
    if (!Number.isFinite(anterior) || anterior < 0 || anterior > teto) throw new Error("--gasto-anterior inválido");
    const arq = this.arquivo();
    if (!existsSync(arq)) gravar(arq, { teto_usd: teto, anterior_usd: anterior, chamadas: [] } satisfies Livro);
    else if (this.livro().teto_usd !== teto) throw new Error("Teto do ledger diferente; use pasta separada para outro orçamento");
    else if (anterior > this.livro().anterior_usd) {
      const livro = this.livro(); livro.anterior_usd = anterior; gravar(arq, livro);
    }
  }
  /**
   * Saída que a reserva considera. O pedido do produto costuma pedir max_tokens de 16 mil a 32 mil e responder com 1 a 5 mil; reservar o
   * teto do pedido trava o que cabe (um Sonnet reservava US$ 0,50 para gastar US$ 0,02). Reserva realista: o menor entre o max_tokens do
   * pedido e o maior de 8 mil tokens ou o dobro da maior saída já medida desse modelo neste ledger. O custo real continua medido depois,
   * e o freio bloqueia a chamada seguinte se o medido passar do teto.
   */
  saidaReservada(modelo: string, maxTokens: number) {
    const medidas = this.livro().chamadas.filter(c => c.modelo === modelo && c.estado === "medida").map(c => Number((c.uso as { output_tokens?: number } | undefined)?.output_tokens ?? 0));
    const realista = Math.max(SAIDA_REALISTA_MINIMA, 2 * Math.max(0, ...medidas));
    return Math.min(maxTokens, realista);
  }
  /**
   * OpenAI (imagem) e Gemini (conferência, pesquisa) reservavam US$ 0,25 e 0,20 fixos por chamada, 20 a 60 vezes o custo real
   * (gpt-image-2 low ~US$ 0,011; Gemini flash ~US$ 0,003). Reserva realista: o triplo do maior custo já medido desse modelo neste ledger
   * (mínimo US$ 0,02); sem medida ainda, vale o piso do provedor.
   */
  reservaDeImagemOuGemini(provedor: "openai" | "gemini", modelo: string) {
    const medidas = this.livro().chamadas.filter(c => c.modelo === modelo && c.estado === "medida" && c.usd !== undefined).map(c => c.usd!);
    // Com custo medido neste ledger, vale o triplo do maior (com um mínimo de US$ 0,02); sem medida, o piso do provedor.
    return medidas.length ? Math.max(0.02, 3 * Math.max(...medidas)) : provedor === "openai" ? PISO_RESERVA_OPENAI : PISO_RESERVA_GEMINI;
  }
  arquivo() { return path.join(this.pasta, "gasto.json"); }
  livro() { return ler<Livro>(this.arquivo()); }
  total() { const l = this.livro(); return l.anterior_usd + l.chamadas.reduce((s, c) => s + (c.usd ?? c.reserva_usd), 0); }
  custo(marca: string, etapa?: string) { return this.livro().chamadas.filter(c => c.marca === marca && (!etapa || c.etapa === etapa)).reduce((s, c) => s + (c.usd ?? c.reserva_usd), 0); }
  async etapa<T>(marca: string, etapa: string, fn: () => Promise<T>) { return this.contexto.run({ marca, etapa }, fn); }
  async aguardar() { await Promise.allSettled([...this.tarefas]); }
  instalar(pago: boolean) {
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const p = this.buscar(input, init, pago); this.tarefas.add(p);
      void p.then(() => this.tarefas.delete(p), () => this.tarefas.delete(p));
      return p;
    }) as typeof fetch;
  }
  restaurar() { globalThis.fetch = this.original; }
  private atualizar(id: string, campos: Partial<Chamada>) {
    const l = this.livro(); Object.assign(l.chamadas.find(c => c.id === id)!, campos); gravar(this.arquivo(), l);
  }
  private async buscar(input: RequestInfo | URL, init: RequestInit | undefined, pago: boolean): Promise<Response> {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (["api.anthropic.com", "api.openai.com", "generativelanguage.googleapis.com"].includes(url.hostname)) {
      // O motor pode chamar posts/portões em paralelo. Serializa a fronteira paga para reservar pelo custo já medido.
      const proxima = this.filaPaga.then(() => this.executar(input, init, pago));
      this.filaPaga = proxima.then(() => undefined, () => undefined);
      return proxima;
    }
    return this.executar(input, init, pago);
  }
  private async executar(input: RequestInfo | URL, init: RequestInit | undefined, pago: boolean): Promise<Response> {
    let req = new Request(input, init);
    if (req.signal.aborted) throw new Error("Chamada cancelada antes de reservar orçamento");
    const url = new URL(req.url);
    if (/(^|\.)(facebook\.com|fbcdn\.net|instagram\.com|cdninstagram\.com)$/.test(url.hostname)) throw new Error("Meta bloqueada na amostra");
    const provedor = url.hostname === "api.anthropic.com" ? "claude" : url.hostname === "api.openai.com" ? "openai" : url.hostname === "generativelanguage.googleapis.com" ? "gemini" : null;
    if (!provedor) {
      // RPC usa POST mesmo quando lê. Nesta prova só REST GET/HEAD é permitido.
      if (/supabase\.(co|in)$/.test(url.hostname) && !["GET", "HEAD"].includes(req.method)) throw new Error("Escrita/RPC Supabase bloqueada na amostra");
      if (req.method !== "GET" && req.method !== "HEAD") throw new Error("Endpoint de escrita não autorizado na amostra");
      const res = await this.original(req);
      const tipo = res.headers.get("content-type") ?? "";
      const b = Buffer.from(await res.clone().arrayBuffer());
      const hash = createHash("sha256").update(b).digest("hex");
      const dir = path.join(this.pasta, "leituras"); mkdirSync(dir, { recursive: true });
      const seguro = new URL(url); for (const k of ["key", "token", "apikey", "signature"]) seguro.searchParams.delete(k);
      gravar(path.join(dir, `${createHash("sha256").update(seguro.toString()).digest("hex")}.json`), { url: seguro.toString(), status: res.status, tipo, sha256: hash, em: new Date().toISOString(), arquivo: hash + ".bin" });
      writeFileSync(path.join(dir, hash + ".bin"), b);
      return res;
    }
    if (!pago) throw new Error("Chamadas pagas exigem --gerar --liberado");
    const ctx = this.contexto.getStore();
    if (!ctx) throw new Error("Chamada IA fora de uma etapa medida");
    if (this.parou) throw new Error(this.parou);
    let bytes = Buffer.from(await req.clone().arrayBuffer());
    if (req.signal.aborted) throw new Error("Chamada cancelada antes de reservar orçamento");
    const tipo = req.headers.get("content-type") ?? "";
    const body = tipo.includes("json") ? JSON.parse(bytes.toString()) as Record<string, any> : {};
    // O adaptador do repo pede fallback automático; a amostra exige o modelo escolhido, sem troca silenciosa.
    if (provedor === "claude" && body.fallbacks) {
      delete body.fallbacks; bytes = Buffer.from(JSON.stringify(body));
      req = new Request(req, { body: bytes, headers: req.headers });
    }
    const form = tipo.includes("multipart") ? await req.clone().formData() : null;
    const modelo = modeloNormal(String(body.model ?? url.pathname.match(/models\/([^:]+)/)?.[1] ?? form?.get("model") ?? ""));
    const hash = createHash("sha256").update(ctx.marca + ctx.etapa + url.origin + url.pathname);
    if (form) {
      // Fronteira multipart muda a cada execução. Hash dos campos e dos bytes permite retomar edições sem pagar de novo.
      for (const [k, v] of [...form.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        hash.update(k); hash.update(typeof v === "string" ? v : Buffer.from(await v.arrayBuffer()));
      }
    } else hash.update(bytes);
    if (req.signal.aborted) throw new Error("Chamada cancelada antes de reservar orçamento");
    const chave = hash.digest("hex");
    const arq = path.join(this.pasta, "respostas", `${chave}.json`);
    if (existsSync(arq)) {
      const r = ler<RespostaGuardada>(arq);
      return new Response(Buffer.from(r.corpo, "base64"), { status: r.status, headers: { "content-type": r.tipo } });
    }
    if (!(PRECOS_TEXTO[modelo] || PRECOS_IMAGEM[modelo])) throw new Error(`Preço desconhecido no medidor: ${modelo}; parei antes da chamada`);
    let reserva: number;
    if (provedor === "claude") {
      // Bytes UTF-8 são um limite conservador para tokens do texto. Anexos nesta amostra só na conferência Gemini.
      const anexos = bytes.includes(Buffer.from('"base64"'));
      let tokensVisuais = 0;
      if (anexos) {
        // O descritor visual (Haiku 5.5) e a conferência de imagem da arte (o reserva Haiku do produto, quando o Gemini falha) têm reserva calculável.
        const descritor = modelo === "claude-haiku-5-5" && ctx.etapa === "descritor";
        const conferenciaDeArte = /^claude-haiku/.test(modelo) && /^arte:/.test(ctx.etapa);
        if (!descritor && !conferenciaDeArte) throw new Error("Anexo Claude sem reserva calculável; parei antes da chamada");
        const blocos = (body.messages ?? []).flatMap((m: any) => Array.isArray(m.content) ? m.content : []);
        const imagens = blocos.filter((b: any) => b.type === "image");
        if (!imagens.length || imagens.length > (descritor ? 13 : 3) || Number(body.max_tokens) > (descritor ? 2500 : 8000)) throw new Error("Anexo fora do limite congelado");
        tokensVisuais = imagens.length * 10_000; // Limite conservador para imagens normalizadas até1536px.
        for (const b of imagens) { if (b.source?.type !== "base64" || b.source.media_type !== "image/jpeg") throw new Error("Anexo inesperado"); b.source.data = ""; }
      }
      const buscas = (body.tools ?? []).reduce((s: number, t: any) => s + Number(t.max_uses ?? 0), 0);
      // Cache não é somado de novo à entrada: no pior caso, todo o pedido é gravado a 200% do preço.
      reserva = dolaresDeTexto(modelo, { entrada: buscas * 20_000 + tokensVisuais, saida: this.saidaReservada(modelo, Number(body.max_tokens ?? 32000)), cacheEscrita1h: Math.ceil((anexos ? Buffer.byteLength(JSON.stringify(body)) : bytes.length) / BYTES_POR_TOKEN) }).dolares + buscas * 0.01;
    } else reserva = this.reservaDeImagemOuGemini(provedor, modelo);
    reserva = reserva * 1.15 + 0.02;
    if (this.total() + reserva > this.teto) {
      this.parou = `Teto US$${this.teto}: comprometido ${this.total().toFixed(4)}, próxima chamada ${modelo} reserva ${reserva.toFixed(4)}`;
      gravar(path.join(this.pasta, "bloqueio-orcamento.json"), { em: new Date().toISOString(), ...ctx, modelo, comprometido_usd: this.total(), reserva_usd: reserva, freio_usd: this.teto, motivo: this.parou, chamada_enviada: false });
      throw new Error(this.parou);
    }
    if (req.signal.aborted) throw new Error("Chamada cancelada antes de reservar orçamento");
    gravar(path.join(this.pasta, "pedidos", `${chave}.json`), { marca: ctx.marca, etapa: ctx.etapa, modelo, sha256: createHash("sha256").update(bytes).digest("hex"), pedido: form ? "multipart: hash de campos/bytes; refs locais preservadas" : JSON.parse(bytes.toString()) });
    const chamada: Chamada = { id: randomUUID(), ...ctx, modelo, em: new Date().toISOString(), reserva_usd: reserva, estado: "reservada" };
    const livro = this.livro(); livro.chamadas.push(chamada); gravar(this.arquivo(), livro);
    try {
      const res = await this.original(req);
      // Guarda também SSE inteiro: retomada reusa a resposta sem pagar novamente. Nenhuma chave é persistida.
      const bruto = Buffer.from(await res.arrayBuffer());
      const texto = bruto.toString();
      if (!res.ok) { this.atualizar(chamada.id, { estado: "incerta", http_status: res.status }); throw new Error(`${provedor} HTTP ${res.status}; reserva preservada no ledger`); }
      let data: any;
      let uso: any;
      if (res.headers.get("content-type")?.includes("event-stream") || texto.startsWith("event:") || texto.startsWith("data:")) {
        const eventos = texto.split("\n").filter(l => l.startsWith("data: ") && l !== "data: [DONE]").flatMap(l => { try { return [JSON.parse(l.slice(6))]; } catch { return []; } });
        data = eventos.find(e => e.message)?.message;
        uso = { ...(data?.usage ?? {}) };
        for (const e of eventos) if (e.usage) Object.assign(uso, e.usage);
      } else { data = JSON.parse(texto); uso = data.usage ?? data.usageMetadata; }
      let usd: number | undefined;
      if (uso) {
        if (provedor === "claude") {
          const cache1h = uso.cache_creation?.ephemeral_1h_input_tokens ?? 0;
          // O total agregado já inclui 1h. Se a API omite a divisão 5m, subtrai 1h antes de cobrar 5m.
          const cache5m = uso.cache_creation?.ephemeral_5m_input_tokens ?? Math.max(0, (uso.cache_creation_input_tokens ?? 0) - cache1h);
          usd = dolaresDeTexto(modelo, { entrada: uso.input_tokens ?? 0, saida: uso.output_tokens ?? 0, cacheLeitura: uso.cache_read_input_tokens ?? 0, cacheEscrita: cache5m, cacheEscrita1h: cache1h }).dolares + (uso.server_tool_use?.web_search_requests ?? 0) * 0.01;
        }
        else if (provedor === "openai") { const p = PRECOS_IMAGEM[modelo]; usd = ((uso.input_tokens ?? 0) * p.entrada + (uso.output_tokens ?? 0) * p.saida) / 1e6; }
        else usd = dolaresDeTexto(modelo, { entrada: uso.promptTokenCount ?? 0, saida: (uso.candidatesTokenCount ?? 0) + (uso.thoughtsTokenCount ?? 0) }).dolares;
      }
      this.atualizar(chamada.id, { uso, usd, estado: usd === undefined ? "incerta" : "medida", resposta: path.relative(this.pasta, arq) });
      if (provedor === "claude" && data?.model && modeloNormal(data.model) !== modelo) {
        this.parou = `Modelo retornado ${modeloNormal(data.model)} difere do solicitado ${modelo}; não adotado`;
        throw new Error(this.parou);
      }
      gravar(arq, { status: res.status, tipo: res.headers.get("content-type") ?? "application/json", corpo: bruto.toString("base64") } satisfies RespostaGuardada);
      if (this.total() > this.teto) this.parou = "Custo medido ultrapassou a reserva; novas chamadas bloqueadas";
      return new Response(bruto, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
    } catch (e) { if (this.livro().chamadas.find(c => c.id === chamada.id)?.estado === "reservada") this.atualizar(chamada.id, { estado: "incerta" }); throw e; }
  }
}
