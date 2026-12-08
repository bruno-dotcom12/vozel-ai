// Cliente do Cloudflare R2 (API compatível com S3) para os vídeos da Rodada 7. Só envs: R2_ACCOUNT_ID,
// R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET_VIDEOS. Assinatura AWS SigV4 feita aqui (node:crypto), sem SDK:
// links assinados de PUT (cada parte do envio) e de GET (prévia e MP4), e as chamadas do envio em partes
// (criar, listar partes, concluir, abortar), além de PUT, HEAD e DELETE de objeto pelo servidor.
// O navegador só faz PUT nas URLs assinadas: o CORS do bucket precisa liberar PUT e GET da origem do app.
import { createHash, createHmac } from "node:crypto";

const REGIAO = "auto";
const SERVICO = "s3";
const ALGORITMO = "AWS4-HMAC-SHA256";
const SEM_PAYLOAD = "UNSIGNED-PAYLOAD";

export interface CredenciaisR2 {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Padrão: https://<accountId>.r2.cloudflarestorage.com. */
  endpoint?: string;
}

export class ErroR2 extends Error {
  constructor(message: string, readonly status?: number, readonly codigo?: string) {
    super(message);
    this.name = "ErroR2";
  }
}

export function credenciaisR2(env: Record<string, string | undefined> = process.env): CredenciaisR2 | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = env.R2_BUCKET_VIDEOS?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export const r2Configurado = (env: Record<string, string | undefined> = process.env) => credenciaisR2(env) !== null;

// ---------- SigV4 ----------

const sha256Hex = (dado: string | Uint8Array) => createHash("sha256").update(dado).digest("hex");
const hmac = (chave: string | Buffer, dado: string) => createHmac("sha256", chave).update(dado).digest();

/** Codificação da RFC 3986 que o SigV4 pede (encodeURIComponent deixa !'()* passarem). */
export function codificar(t: string): string {
  return encodeURIComponent(t).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Caminho com cada segmento codificado e as barras mantidas (o S3 não codifica duas vezes). */
export const caminhoCodificado = (caminho: string) => caminho.split("/").map(codificar).join("/");

function queryCanonica(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => [codificar(k), codificar(v)] as const)
    .sort(([a, va], [b, vb]) => (a < b ? -1 : a > b ? 1 : va < vb ? -1 : va > vb ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}

/** "20130524T000000Z" e "20130524". */
export function carimbos(agora: Date): { amzDate: string; dia: string } {
  const amzDate = agora.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return { amzDate, dia: amzDate.slice(0, 8) };
}

function chaveDeAssinatura(segredo: string, dia: string, regiao: string, servico: string): Buffer {
  return hmac(hmac(hmac(hmac(`AWS4${segredo}`, dia), regiao), servico), "aws4_request");
}

export interface Assinar {
  metodo: string;
  host: string;
  caminho: string;
  query: Record<string, string>;
  /** Cabeçalhos assinados, com nomes em minúsculas (host entra sozinho). */
  cabecalhos: Record<string, string>;
  payloadHash: string;
  accessKeyId: string;
  secretAccessKey: string;
  agora: Date;
  regiao?: string;
  servico?: string;
}

export function assinatura(a: Assinar): { assinatura: string; assinados: string; escopo: string } {
  const regiao = a.regiao ?? REGIAO;
  const servico = a.servico ?? SERVICO;
  const { amzDate, dia } = carimbos(a.agora);
  const cab = { ...Object.fromEntries(Object.entries(a.cabecalhos).map(([k, v]) => [k.toLowerCase(), v.trim()])), host: a.host };
  const nomes = Object.keys(cab).sort();
  const assinados = nomes.join(";");
  const canonico = [
    a.metodo,
    caminhoCodificado(a.caminho),
    queryCanonica(a.query),
    nomes.map((n) => `${n}:${cab[n as keyof typeof cab]}\n`).join(""),
    assinados,
    a.payloadHash,
  ].join("\n");
  const escopo = `${dia}/${regiao}/${servico}/aws4_request`;
  const paraAssinar = [ALGORITMO, amzDate, escopo, sha256Hex(canonico)].join("\n");
  const sig = createHmac("sha256", chaveDeAssinatura(a.secretAccessKey, dia, regiao, servico)).update(paraAssinar).digest("hex");
  return { assinatura: sig, assinados, escopo };
}

/** URL assinada na query (link que o navegador usa sem credencial). Exportada para o teste com o exemplo da AWS. */
export function urlPreAssinada(p: {
  metodo: string;
  host: string;
  caminho: string;
  query?: Record<string, string>;
  segundos: number;
  accessKeyId: string;
  secretAccessKey: string;
  agora: Date;
  regiao?: string;
  servico?: string;
}): string {
  const { amzDate, dia } = carimbos(p.agora);
  const regiao = p.regiao ?? REGIAO;
  const servico = p.servico ?? SERVICO;
  const query: Record<string, string> = {
    ...p.query,
    "X-Amz-Algorithm": ALGORITMO,
    "X-Amz-Credential": `${p.accessKeyId}/${dia}/${regiao}/${servico}/aws4_request`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(Math.max(1, Math.min(604800, Math.floor(p.segundos)))),
    "X-Amz-SignedHeaders": "host",
  };
  const { assinatura: sig } = assinatura({
    metodo: p.metodo, host: p.host, caminho: p.caminho, query, cabecalhos: {}, payloadHash: SEM_PAYLOAD,
    accessKeyId: p.accessKeyId, secretAccessKey: p.secretAccessKey, agora: p.agora, regiao, servico,
  });
  return `https://${p.host}${caminhoCodificado(p.caminho)}?${queryCanonica(query)}&X-Amz-Signature=${sig}`;
}

// ---------- Cliente ----------

export interface ParteEnviada {
  numero: number;
  etag: string;
  bytes: number;
}

export interface DependenciasR2 {
  fetch: typeof fetch;
  agora: () => Date;
}

/** Texto de uma tag XML simples (as respostas do S3 não têm atributos nos campos que lemos). */
function tag(xml: string, nome: string): string | null {
  const m = xml.match(new RegExp(`<${nome}>([\\s\\S]*?)</${nome}>`));
  return m ? desescapar(m[1]) : null;
}
const tags = (xml: string, nome: string) => [...xml.matchAll(new RegExp(`<${nome}>([\\s\\S]*?)</${nome}>`, "g"))].map((m) => m[1]);
const desescapar = (t: string) => t.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function createR2(cred: CredenciaisR2, deps: DependenciasR2 = { fetch: (...a) => fetch(...a), agora: () => new Date() }) {
  const base = new URL(cred.endpoint ?? `https://${cred.accountId}.r2.cloudflarestorage.com`);
  const host = base.host;
  const caminhoDe = (key: string) => `/${cred.bucket}/${key.replace(/^\/+/, "")}`;

  /** Chamada do servidor assinada no cabeçalho. Erro do R2 vira ErroR2 com o código do XML. */
  async function chamar(metodo: string, key: string, opcoes: { query?: Record<string, string>; corpo?: string | Uint8Array; tipo?: string; esperar404?: boolean } = {}): Promise<Response> {
    const caminho = caminhoDe(key);
    const query = opcoes.query ?? {};
    const corpo = opcoes.corpo ?? "";
    const payloadHash = sha256Hex(corpo);
    const { amzDate } = carimbos(deps.agora());
    const cabecalhos: Record<string, string> = { "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
    if (opcoes.tipo) cabecalhos["content-type"] = opcoes.tipo;
    const { assinatura: sig, assinados, escopo } = assinatura({
      metodo, host, caminho, query, cabecalhos, payloadHash,
      accessKeyId: cred.accessKeyId, secretAccessKey: cred.secretAccessKey, agora: deps.agora(),
    });
    const qs = queryCanonica(query);
    const url = `${base.protocol}//${host}${caminhoCodificado(caminho)}${qs ? `?${qs}` : ""}`;
    const r = await deps.fetch(url, {
      method: metodo,
      headers: { ...cabecalhos, authorization: `${ALGORITMO} Credential=${cred.accessKeyId}/${escopo}, SignedHeaders=${assinados}, Signature=${sig}` },
      body: metodo === "GET" || metodo === "HEAD" ? undefined : (corpo as BodyInit),
    });
    if (r.ok || (opcoes.esperar404 && r.status === 404)) return r;
    const texto = metodo === "HEAD" ? "" : await r.text().catch(() => "");
    const codigo = tag(texto, "Code") ?? undefined;
    throw new ErroR2(`R2 respondeu ${r.status}${codigo ? ` (${codigo})` : ""} em ${metodo}.`, r.status, codigo);
  }

  return {
    bucket: cred.bucket,

    /** Link assinado de leitura (prévia, MP4). `baixarComo` força o download com esse nome. */
    linkLeitura(key: string, segundos: number, baixarComo?: string): string {
      const query: Record<string, string> = {};
      if (baixarComo) query["response-content-disposition"] = `attachment; filename="${baixarComo.replace(/["\\\r\n]/g, "")}"`;
      return urlPreAssinada({ metodo: "GET", host, caminho: caminhoDe(key), query, segundos, accessKeyId: cred.accessKeyId, secretAccessKey: cred.secretAccessKey, agora: deps.agora() });
    },

    /** Link assinado de PUT de um objeto inteiro (arquivo pequeno). */
    linkEnvio(key: string, segundos: number): string {
      return urlPreAssinada({ metodo: "PUT", host, caminho: caminhoDe(key), segundos, accessKeyId: cred.accessKeyId, secretAccessKey: cred.secretAccessKey, agora: deps.agora() });
    },

    /** Link assinado de PUT de uma parte do envio em partes. */
    linkParte(key: string, uploadId: string, numero: number, segundos: number): string {
      return urlPreAssinada({
        metodo: "PUT", host, caminho: caminhoDe(key), query: { partNumber: String(numero), uploadId },
        segundos, accessKeyId: cred.accessKeyId, secretAccessKey: cred.secretAccessKey, agora: deps.agora(),
      });
    },

    /** Começa o envio em partes e devolve o uploadId. */
    async criarEnvio(key: string, tipo: string): Promise<string> {
      const r = await chamar("POST", key, { query: { uploads: "" }, tipo });
      const id = tag(await r.text(), "UploadId");
      if (!id) throw new ErroR2("O R2 não devolveu o id do envio.");
      return id;
    },

    /** Partes que o R2 já recebeu, em ordem (segue a paginação). */
    async listarPartes(key: string, uploadId: string): Promise<ParteEnviada[]> {
      const partes: ParteEnviada[] = [];
      let marcador: string | null = null;
      for (let i = 0; i < 20; i++) {
        const query: Record<string, string> = { uploadId, "max-parts": "1000" };
        if (marcador) query["part-number-marker"] = marcador;
        const xml = await (await chamar("GET", key, { query })).text();
        for (const p of tags(xml, "Part")) {
          const numero = Number(tag(p, "PartNumber"));
          const etag = tag(p, "ETag");
          if (numero > 0 && etag) partes.push({ numero, etag, bytes: Number(tag(p, "Size") ?? 0) });
        }
        if (tag(xml, "IsTruncated") !== "true") break;
        marcador = tag(xml, "NextPartNumberMarker");
        if (!marcador) break;
      }
      return partes.sort((a, b) => a.numero - b.numero);
    },

    /** Junta as partes num objeto só. */
    async concluirEnvio(key: string, uploadId: string, partes: Pick<ParteEnviada, "numero" | "etag">[]): Promise<void> {
      const corpo = `<CompleteMultipartUpload>${[...partes].sort((a, b) => a.numero - b.numero)
        .map((p) => `<Part><PartNumber>${p.numero}</PartNumber><ETag>${escapar(p.etag)}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
      const r = await chamar("POST", key, { query: { uploadId }, corpo, tipo: "application/xml" });
      // O S3 pode responder 200 com <Error> no corpo quando a junção falha no meio.
      const xml = await r.text();
      if (xml.includes("<Error>")) throw new ErroR2(`R2 recusou a junção das partes (${tag(xml, "Code") ?? "erro"}).`, 200, tag(xml, "Code") ?? undefined);
    },

    /** Desiste do envio (as partes somem do R2). Envio que já não existe conta como feito. */
    async abortarEnvio(key: string, uploadId: string): Promise<void> {
      await chamar("DELETE", key, { query: { uploadId }, esperar404: true });
    },

    /** Grava um objeto pelo servidor (MP4 do render, capa). */
    async gravar(key: string, corpo: Uint8Array, tipo: string): Promise<void> {
      await chamar("PUT", key, { corpo, tipo });
    },

    /** Tamanho do objeto, ou null quando não existe. */
    async tamanho(key: string): Promise<number | null> {
      const r = await chamar("HEAD", key, { esperar404: true });
      if (r.status === 404) return null;
      return Number(r.headers.get("content-length") ?? 0);
    },

    /** Apaga o objeto (não existir conta como apagado). */
    async apagar(key: string): Promise<void> {
      await chamar("DELETE", key, { esperar404: true });
    },

    /**
     * Rodada 17: os objetos que começam com o prefixo (ListObjectsV2, segue a paginação), com o tamanho. Só lê. O prefixo é
     * obrigatório e não sobe de pasta: nunca lista o bucket inteiro.
     */
    async listar(prefixo: string, op: { exigirCompleta?: boolean } = {}): Promise<{ key: string; bytes: number }[]> {
      if (!prefixo.trim() || prefixo.split("/").includes("..")) throw new ErroR2("Prefixo inválido para listar o R2.");
      const achados: { key: string; bytes: number }[] = [];
      let completa = false;
      let continuacao: string | null = null;
      for (let i = 0; i < 200; i++) {
        const query: Record<string, string> = { "list-type": "2", prefix: prefixo, "max-keys": "1000" };
        if (continuacao) query["continuation-token"] = continuacao;
        const xml = await (await chamar("GET", "", { query })).text();
        for (const c of tags(xml, "Contents")) {
          const key = tag(c, "Key");
          if (key) achados.push({ key, bytes: Number(tag(c, "Size") ?? 0) });
        }
        if (tag(xml, "IsTruncated") !== "true") { completa = tag(xml, "IsTruncated") === "false"; break; }
        continuacao = tag(xml, "NextContinuationToken");
        if (!continuacao) break;
      }
      if (op.exigirCompleta && !completa) throw new ErroR2("Listagem R2 incompleta; quota não pode ser conferida.");
      return achados;
    },
  };
}

export type ClienteR2 = ReturnType<typeof createR2>;

/** Cliente com as envs, ou null sem configuração (as rotas respondem 501). */
export function r2(): ClienteR2 | null {
  const cred = credenciaisR2();
  return cred ? createR2(cred) : null;
}
