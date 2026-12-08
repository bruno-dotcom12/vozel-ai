// Supabase de mentira em memória para as rotas de gravação e entrevista, com as regras da migração
// 202609280003: dono conferido em toda RPC, caminho do áudio na pasta do workspace, entrevista única por
// semana, resposta que marca a entrevista como respondida e limite de frequência por ação.
import { vi } from "vitest";

type Linha = Record<string, unknown>;

export function criarContaFalsa() {
  const USER = "22222222-2222-4222-8222-222222222222";
  const WORKSPACE = "33333333-3333-4333-8333-333333333333";
  const agora = () => new Date().toISOString();
  const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
  const estado = {
    user: USER as string | null,
    tabelas: {
      gravacoes: new Map<string, Linha>(),
      conta_entrevistas: new Map<string, Linha>(),
      memoria_itens: new Map<string, Linha>(),
      memoria_fontes: new Map<string, Linha>(),
      memoria_estilo: new Map<string, Linha>(),
      perfis_publicacao: new Map<string, Linha>(),
      workspace_contexto: new Map<string, Linha>(),
      post_cenas: new Map<string, Linha>(),
    } as Record<string, Map<string, Linha>>,
    uploads: [] as { caminho: string; bytes: number; contentType: string }[],
    frequencia: new Map<string, number>(),
    seq: 0,
  };
  const novoId = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++estado.seq).padStart(12, "0")}`;

  function limpar() {
    estado.user = USER;
    for (const t of Object.values(estado.tabelas)) t.clear();
    estado.uploads.length = 0;
    estado.frequencia.clear();
    rpcService.mockClear();
    upload.mockClear();
    createSignedUrl.mockClear();
  }

  const rpcService = vi.fn(async (nome: string, args: Record<string, unknown>) => {
    const dono = args.p_actor_user_id === USER && args.p_workspace_id === WORKSPACE;
    const t = estado.tabelas;
    if (nome === "salvar_post_cena") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const chave = `${args.p_analise_id}/${args.p_post_id}`;
      const atual = t.post_cenas.get(chave);
      const esperada = args.p_versao_esperada as number | null;
      if (esperada !== null && esperada !== (atual?.versao ?? 0)) return { data: { status: "conflict", versao: atual?.versao ?? 0 }, error: null };
      const linha = { workspace_id: WORKSPACE, analise_id: args.p_analise_id, post_id: args.p_post_id, cena: args.p_cena, versao: Number(atual?.versao ?? 0) + 1, atualizado_em: agora() };
      t.post_cenas.set(chave, linha);
      return { data: { status: "ok", versao: linha.versao, atualizado_em: linha.atualizado_em }, error: null };
    }
    if (nome === "apagar_post_cena") return { data: dono && t.post_cenas.delete(`${args.p_analise_id}/${args.p_post_id}`), error: null };
    if (nome === "reserve_workspace_frequency") {
      const chave = `${args.p_action}:${args.p_identity_hash}`;
      const n = (estado.frequencia.get(chave) ?? 0) + 1;
      if (n > Number(args.p_limit)) return { data: false, error: null };
      estado.frequencia.set(chave, n);
      return { data: true, error: null };
    }
    if (nome === "criar_gravacao") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const g = args.p_gravacao as Linha;
      if (!String(g.audio_path).startsWith(`${WORKSPACE}/raw/${g.id}.`)) return { data: null, error: new Error("invalid recording body") };
      if (g.entrevista_id && !t.conta_entrevistas.has(String(g.entrevista_id))) return { data: { status: "entrevista_missing" }, error: null };
      const linha = { ...g, workspace_id: WORKSPACE, status: "pendente", transcricao: null, modelo: null, erro: null, criado_em: agora() };
      t.gravacoes.set(String(g.id), linha);
      return { data: { status: "ok", gravacao: linha }, error: null };
    }
    if (nome === "atualizar_gravacao") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const linha = t.gravacoes.get(String(args.p_gravacao_id));
      if (!linha) return { data: { status: "missing" }, error: null };
      const c = args.p_campos as Linha;
      Object.assign(linha, c, c.status === "transcrita" ? { erro: null } : {});
      return { data: { status: "ok", gravacao: linha }, error: null };
    }
    if (nome === "criar_conta_entrevista") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const existente = [...t.conta_entrevistas.values()].find((e) => e.semana === args.p_semana);
      if (existente) return { data: { status: "ok", criada: false, entrevista: existente }, error: null };
      const id = novoId();
      const linha = { id, workspace_id: WORKSPACE, semana: args.p_semana, perguntas: args.p_perguntas, respostas: {}, status: "aberta", criado_em: agora() };
      t.conta_entrevistas.set(id, linha);
      return { data: { status: "ok", criada: true, entrevista: linha }, error: null };
    }
    if (nome === "acrescentar_perguntas_entrevista") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const e = t.conta_entrevistas.get(String(args.p_entrevista_id));
      if (!e) return { data: { status: "missing" }, error: null };
      const perguntas = e.perguntas as { id: string }[];
      const novas = args.p_perguntas as { id: string }[];
      if ((e.mais_dia === args.p_dia && Number(e.mais_no_dia ?? 0) >= Number(args.p_limite_dia)) || perguntas.length + novas.length > 30)
        return { data: { status: "limite" }, error: null };
      e.mais_no_dia = e.mais_dia === args.p_dia ? Number(e.mais_no_dia ?? 0) + 1 : 1;
      e.mais_dia = args.p_dia;
      e.perguntas = [...perguntas, ...novas];
      e.status = "aberta";
      return { data: { status: "ok", entrevista: e }, error: null };
    }
    if (nome === "responder_conta_entrevista") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const e = t.conta_entrevistas.get(String(args.p_entrevista_id));
      if (!e) return { data: { status: "missing" }, error: null };
      const perguntas = e.perguntas as { id: string }[];
      if (!perguntas.some((p) => p.id === args.p_pergunta_id)) return { data: { status: "pergunta_missing" }, error: null };
      const r = args.p_resposta as Linha;
      let resposta: Linha;
      if (r.tipo === "gravacao") {
        const g = t.gravacoes.get(String(r.gravacao_id));
        if (!g || g.status !== "transcrita") return { data: { status: "gravacao_missing" }, error: null };
        g.entrevista_id ??= e.id;
        resposta = { tipo: "gravacao", gravacao_id: r.gravacao_id, em: agora() };
      } else resposta = { tipo: "texto", texto: String(r.texto).trim(), em: agora() };
      const respostas = { ...(e.respostas as Linha), [String(args.p_pergunta_id)]: resposta };
      e.respostas = respostas;
      e.status = perguntas.every((p) => p.id in respostas) ? "respondida" : "aberta";
      return { data: { status: "ok", entrevista: e }, error: null };
    }
    if (nome === "inserir_memoria_itens") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const ids: string[] = [];
      for (const i of args.p_itens as Linha[]) {
        if ([...t.memoria_itens.values()].some((x) => norm(String(x.texto)) === norm(String(i.texto)))) continue;
        const id = novoId();
        t.memoria_itens.set(id, { id, workspace_id: WORKSPACE, perfil: i.perfil, tipo: i.tipo, texto: i.texto, texto_original: i.texto_original ?? null,
          fonte: args.p_fonte, fonte_id: args.p_fonte_id, usado_em_posts: 0, ultimo_uso: null, ativo: true, criado_em: agora(), atualizado_em: agora() });
        ids.push(id);
      }
      if (args.p_fonte_id) t.memoria_fontes.set(String(args.p_fonte_id), { workspace_id: WORKSPACE, fonte_id: args.p_fonte_id, fonte: args.p_fonte, itens: ids.length });
      return { data: { status: "ok", inseridos: ids.length, ids }, error: null };
    }
    if (nome === "salvar_memoria_estilo") return { data: { status: "ok", versao: 1 }, error: null };
    return { data: null, error: new Error(`rpc desconhecida ${nome}`) };
  });

  const upload = vi.fn(async (caminho: string, corpo: Uint8Array, op: { contentType: string }) => {
    estado.uploads.push({ caminho, bytes: corpo.byteLength, contentType: op.contentType });
    return { data: { path: caminho }, error: null };
  });
  const createSignedUrl = vi.fn(async (caminho: string, segundos: number) => ({
    data: { signedUrl: `https://exemplo.supabase.co/storage/v1/object/sign/founders/${caminho}?token=t&s=${segundos}` }, error: null,
  }));
  const storage = { from: vi.fn(() => ({ upload, createSignedUrl })) };

  const from = vi.fn((tabela: string) => {
    const filtros: [string, (v: unknown) => boolean][] = [];
    let ordem: { k: string; asc: boolean } | null = null;
    let limite = Infinity;
    const linhas = () => {
      const base = [...(estado.tabelas[tabela]?.values() ?? [])].filter((l) => filtros.every(([k, ok]) => ok(l[k])));
      if (ordem) {
        const { k, asc } = ordem;
        base.sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : String(a[k]) > String(b[k]) ? 1 : 0) * (asc ? 1 : -1));
      }
      return base.slice(0, limite);
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros.push([k, (x) => x === v]); return q; },
      lt: (k: string, v: unknown) => { filtros.push([k, (x) => String(x) < String(v)]); return q; },
      in: (k: string, vs: unknown[]) => { filtros.push([k, (x) => vs.includes(x)]); return q; },
      order: (k: string, op?: { ascending?: boolean }) => { ordem = { k, asc: op?.ascending ?? true }; return q; },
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

  return { USER, WORKSPACE, estado, rpcService, storage, upload, createSignedUrl, sessao, limpar, novoId };
}

/** Env mínimo da conta nas rotas. */
export const ENV_CONTA: Record<string, string> = {
  APP_ORIGIN: "https://example.test",
  CONTA_ENABLED: "1",
  BILLING_MODE: "disabled",
  NEXT_PUBLIC_SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-teste",
  FREQUENCY_HMAC_KEY: "chave-de-teste-com-mais-de-32-caracteres!!",
  VOYAGE_API_KEY: "",
  DEMO_MODE: "",
};

/** Começo de um arquivo WebM (EBML) seguido de zeros: passa na checagem de formato. */
export function audioWebm(tamanho = 2048): Uint8Array {
  const b = new Uint8Array(tamanho);
  b.set([0x1a, 0x45, 0xdf, 0xa3]);
  return b;
}
