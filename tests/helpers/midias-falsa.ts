// Supabase de mentira em memória para a biblioteca de mídias, com as regras da migração 202609300010: dono conferido
// em toda RPC, caminho na pasta midias/<workspace>/, sha256 único por workspace, teto por hora, e o bucket privado
// com upload, download, remoção, links assinados e link de envio direto.
import { vi } from "vitest";

type Linha = Record<string, unknown>;

export function criarMidiasFalsas() {
  const USER = "22222222-2222-4222-8222-222222222222";
  const WORKSPACE = "33333333-3333-4333-8333-333333333333";
  const agora = () => new Date().toISOString();
  const estado = {
    user: USER as string | null,
    midias: new Map<string, Linha>(),
    arquivos: new Map<string, Buffer>(),
    /** Data de criação de cada arquivo no bucket (a limpeza dos envios crus olha para ela). */
    criadoEm: new Map<string, string>(),
    limiteHora: 60,
    frequencia: new Map<string, number>(),
    /** Contexto salvo da conta (workspace_contexto.dados), ou null. */
    contexto: null as Record<string, unknown> | null,
  };

  function limpar() {
    estado.user = USER;
    estado.midias.clear();
    estado.arquivos.clear();
    estado.criadoEm.clear();
    estado.frequencia.clear();
    estado.contexto = null;
    estado.limiteHora = 60;
    rpcService.mockClear();
  }

  const semEmbedding = (l: Linha) => {
    const { embedding: _e, ...resto } = l;
    void _e;
    return resto;
  };
  const cos = (a: number[], b: number[]) => {
    let d = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return d / Math.sqrt(na * nb);
  };

  const rpcService = vi.fn(async (nome: string, args: Record<string, unknown>) => {
    const dono = args.p_actor_user_id === USER && args.p_workspace_id === WORKSPACE;
    if (nome === "reserve_workspace_frequency") {
      const chave = `${args.p_action}:${args.p_identity_hash}`;
      const n = (estado.frequencia.get(chave) ?? 0) + 1;
      if (n > Number(args.p_limit)) return { data: false, error: null };
      estado.frequencia.set(chave, n);
      return { data: true, error: null };
    }
    if (nome === "criar_midia") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const m = args.p_midia as Linha;
      if (m.caminho !== `midias/${WORKSPACE}/${m.id}.jpg`) return { data: null, error: new Error("invalid media body") };
      const existente = [...estado.midias.values()].find((x) => x.sha256 === m.sha256);
      if (existente) return { data: { status: "ok", repetida: true, midia: semEmbedding(existente) }, error: null };
      if (estado.midias.size >= estado.limiteHora) return { data: { status: "limite" }, error: null };
      const linha: Linha = { ...m, url_origem: m.url_origem ?? null, workspace_id: WORKSPACE, status: "pendente", erro: null, analise: null, modelo: null,
        embedding: null, marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: agora(), atualizado_em: agora() };
      estado.midias.set(String(m.id), linha);
      return { data: { status: "ok", repetida: false, midia: semEmbedding(linha) }, error: null };
    }
    if (nome === "atualizar_midia") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const l = estado.midias.get(String(args.p_midia_id));
      if (!l) return { data: { status: "missing" }, error: null };
      const c = args.p_campos as Linha;
      Object.assign(l, c, c.status === "analisada" ? { erro: null } : {});
      if (args.p_embedding) l.embedding = JSON.parse(String(args.p_embedding));
      return { data: { status: "ok", midia: semEmbedding(l) }, error: null };
    }
    if (nome === "marcar_midia") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const l = estado.midias.get(String(args.p_midia_id));
      if (!l) return { data: { status: "missing" }, error: null };
      l.marcacao = args.p_marcacao;
      return { data: { status: "ok", midia: semEmbedding(l) }, error: null };
    }
    if (nome === "apagar_midia") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const l = estado.midias.get(String(args.p_midia_id));
      if (!l) return { data: { status: "missing" }, error: null };
      estado.midias.delete(String(args.p_midia_id));
      return { data: { status: "ok", caminho: l.caminho }, error: null };
    }
    if (nome === "similaridade_midias_lote") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const itens = (args.p_embeddings as number[][]).map((q) =>
        [...estado.midias.values()].filter((m) => m.status === "analisada" && Array.isArray(m.embedding))
          .map((m) => ({ id: m.id, similaridade: cos(q, m.embedding as number[]) })));
      return { data: { status: "ok", itens }, error: null };
    }
    if (nome === "gravar_dhash_midias") {
      let n = 0;
      for (const i of args.p_itens as { id: string; dhash: string }[]) {
        const l = estado.midias.get(i.id);
        if (l && dono && !l.dhash) { l.dhash = i.dhash; n++; }
      }
      return { data: n, error: null };
    }
    if (nome === "marcar_midias_usadas") {
      let n = 0;
      for (const id of args.p_ids as string[]) {
        const l = estado.midias.get(id);
        if (l && dono) { l.usada_em = Number(l.usada_em) + 1; n++; }
      }
      return { data: n, error: null };
    }
    return { data: null, error: new Error(`rpc desconhecida ${nome}`) };
  });

  const bucket = {
    upload: vi.fn(async (caminho: string, corpo: Uint8Array, op: { upsert?: boolean }) => {
      if (estado.arquivos.has(caminho) && !op.upsert) return { data: null, error: { statusCode: "409", message: "The resource already exists" } };
      estado.arquivos.set(caminho, Buffer.from(corpo));
      estado.criadoEm.set(caminho, new Date().toISOString());
      return { data: { path: caminho }, error: null };
    }),
    download: vi.fn(async (caminho: string) => {
      const b = estado.arquivos.get(caminho);
      return b ? { data: new Blob([new Uint8Array(b)]), error: null } : { data: null, error: new Error("not found") };
    }),
    remove: vi.fn(async (caminhos: string[]) => {
      for (const c of caminhos) estado.arquivos.delete(c);
      return { data: [], error: null };
    }),
    createSignedUrls: vi.fn(async (caminhos: string[], segundos: number) => ({
      data: caminhos.map((c) => ({ path: c, signedUrl: `https://exemplo.supabase.co/storage/v1/object/sign/founders/${c}?token=t&s=${segundos}`, error: null })), error: null,
    })),
    list: vi.fn(async (pasta: string) => ({
      data: [...estado.arquivos.keys()].filter((c) => c.startsWith(`${pasta}/`) && !c.slice(pasta.length + 1).includes("/"))
        .map((c) => ({ id: c, name: c.slice(pasta.length + 1), created_at: estado.criadoEm.get(c) ?? null })),
      error: null,
    })),
    createSignedUploadUrl: vi.fn(async (caminho: string) => ({
      data: { signedUrl: `https://exemplo.supabase.co/storage/v1/object/upload/sign/founders/${caminho}?token=up`, token: "up", path: caminho }, error: null,
    })),
  };
  const storage = { from: vi.fn(() => bucket) };

  const from = vi.fn((tabela: string) => {
    const filtros: ((l: Linha) => boolean)[] = [];
    let limite = Infinity;
    let desc = false;
    const linhas = () => {
      const base = tabela === "midias" ? [...estado.midias.values()].filter((l) => filtros.every((f) => f(l)))
        : tabela === "workspace_contexto" && estado.contexto
          ? [{ workspace_id: WORKSPACE, dados: estado.contexto, versao: 1, atualizado_em: agora() }].filter((l) => filtros.every((f) => f(l)))
          : [];
      base.sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)) * (desc ? -1 : 1));
      return base.slice(0, limite).map(semEmbedding);
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros.push((l) => l[k] === v); return q; },
      in: (k: string, vs: unknown[]) => { filtros.push((l) => vs.includes(l[k])); return q; },
      is: (k: string, v: unknown) => { filtros.push((l) => (l[k] ?? null) === v); return q; },
      order: (_k: string, op?: { ascending?: boolean }) => { desc = op?.ascending === false; return q; },
      limit: (n: number) => { limite = n; return q; },
      maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve({ data: linhas(), error: null }).then(res, rej),
    };
    return q;
  });

  const sessao = {
    auth: { getUser: vi.fn(async () => (estado.user ? { data: { user: { id: estado.user } }, error: null } : { data: { user: null }, error: new Error("sem sessão") })) },
    rpc: vi.fn(async (nome: string) => (nome === "ensure_workspace" ? { data: WORKSPACE, error: null } : { data: null, error: new Error("x") })),
    from,
  };

  return { USER, WORKSPACE, estado, rpcService, storage, bucket, sessao, limpar };
}
