// API simulada da Zernio (https://docs.zernio.com), para testar o cliente e o serviço sem chave: perfis, conexão
// OAuth, contas, upload pré-assinado, posts (criar, consultar, cancelar, tentar de novo), o evento de webhook e, na
// Rodada 8, a caixa (posts com comentários, comentários, responder e apagar, conversas e DMs).
// Confere o Bearer e o x-request-id (mesmo pedido não cria dois posts), como a API real.

interface PostSimulado {
  _id: string;
  status: string;
  scheduledFor?: string;
  content: string;
  mediaItems: { type: string; url: string }[];
  platforms: { platform: string; accountId: string; status: string; platformPostUrl?: string; errorCategory?: string; errorMessage?: string; publishedAt?: string }[];
}

export function criarZernioSimulada(chave = "sk_teste") {
  let seq = 0;
  const id = (p: string) => `${p}_${++seq}`;
  const estado = {
    perfis: new Map<string, { _id: string; name: string }>(),
    contas: new Map<string, { _id: string; platform: string; username: string; displayName: string; profilePicture: string; profileId: string; isActive: boolean }>(),
    uploads: new Map<string, { publicUrl: string; recebido: boolean; tipo: string; bytes: number }>(),
    posts: new Map<string, PostSimulado>(),
    idempotencia: new Map<string, string>(),
    chamadas: [] as { metodo: string; caminho: string; corpo: unknown }[],
    /** Próximo POST /posts falha com este status (e some depois). */
    falharProximoPost: null as number | null,
    /** Caixa (Rodada 8): posts com comentários, comentários por post, conversas e mensagens por conversa. */
    caixaPosts: [] as { id: string; platform: string; accountId: string; content?: string; permalink?: string | null; createdTime?: string; commentCount: number }[],
    comentarios: new Map<string, { id: string; message: string; createdTime: string; from: { id: string; name?: string; username?: string; isOwner?: boolean }; replies?: unknown[] }[]>(),
    conversas: [] as { id: string; accountId: string; participantName?: string; updatedTime?: string }[],
    mensagens: new Map<string, { id: string; message: string; senderId: string; senderName?: string; direction: "incoming" | "outgoing"; createdAt: string }[]>(),
    /** O que a conta respondeu pela API: comentários (por post) e DMs (por conversa). */
    respostas: [] as { tipo: "comentario" | "dm"; alvo: string; accountId: string; texto: string; commentId?: string; id: string; chave: string | null }[],
    /** Próxima resposta (comentário ou DM) falha com este status. */
    falharProximaResposta: null as number | null,
  };
  const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "content-type": "application/json" } });
  const erro = (status: number, code: string, msg: string) => json({ type: "invalid_request_error", code, error: msg }, status);

  const fetchSimulado = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
    const metodo = (init?.method ?? "GET").toUpperCase();
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    // Upload direto ao armazenamento: sem Authorization.
    if (url.host === "armazenamento.teste") {
      const u = estado.uploads.get(url.pathname);
      if (!u || metodo !== "PUT") return new Response("", { status: 404 });
      u.recebido = true;
      u.bytes = (init?.body as Uint8Array | undefined)?.byteLength ?? 0;
      return new Response("", { status: 200, headers: { etag: '"x"' } });
    }
    const caminho = url.pathname.replace(/^\/api\/v1/, "");
    estado.chamadas.push({ metodo, caminho, corpo });
    const headers = new Headers(init?.headers);
    if (headers.get("authorization") !== `Bearer ${chave}`) return json({ type: "authentication_error", code: "invalid_api_key", error: "Invalid API key" }, 401);

    if (metodo === "POST" && caminho === "/profiles") {
      const p = { _id: id("prof"), name: String(corpo?.name) };
      estado.perfis.set(p._id, p);
      return json({ profile: p }, 201);
    }
    const connect = caminho.match(/^\/connect\/(\w+)$/);
    if (metodo === "GET" && connect) {
      const perfil = url.searchParams.get("profileId");
      if (!perfil || !estado.perfis.has(perfil)) return erro(404, "not_found", "profile");
      return json({ authUrl: `https://zernio.teste/oauth/${connect[1]}?profileId=${perfil}&redirect=${encodeURIComponent(url.searchParams.get("redirect_url") ?? "")}`, state: "s" });
    }
    if (metodo === "GET" && caminho === "/accounts") {
      const perfil = url.searchParams.get("profileId");
      return json({ accounts: [...estado.contas.values()].filter((c) => !perfil || c.profileId === perfil) });
    }
    const conta = caminho.match(/^\/accounts\/([\w-]+)$/);
    if (metodo === "DELETE" && conta) {
      return estado.contas.delete(conta[1]) ? json({ ok: true }) : erro(404, "not_found", "account");
    }
    if (metodo === "POST" && caminho === "/media/presign") {
      const chaveArq = `/up/${id("m")}-${corpo?.filename}`;
      const publicUrl = `https://midia.teste${chaveArq}`;
      estado.uploads.set(chaveArq, { publicUrl, recebido: false, tipo: String(corpo?.contentType), bytes: 0 });
      return json({ uploadUrl: `https://armazenamento.teste${chaveArq}`, publicUrl, key: chaveArq, expiresIn: 3600 });
    }
    if (metodo === "POST" && caminho === "/posts") {
      const req = headers.get("x-request-id");
      if (req && estado.idempotencia.has(req)) return json({ post: estado.posts.get(estado.idempotencia.get(req)!) }, 201);
      if (estado.falharProximoPost) {
        const s = estado.falharProximoPost;
        estado.falharProximoPost = null;
        return erro(s, s === 409 ? "duplicate_content" : "platform_error", "falha simulada");
      }
      const plat = corpo?.platforms?.[0];
      if (!plat?.accountId || !estado.contas.has(plat.accountId)) return erro(422, "invalid_account", "account");
      for (const m of corpo.mediaItems ?? []) {
        const u = [...estado.uploads.values()].find((x) => x.publicUrl === m.url);
        if (!u?.recebido) return erro(422, "media_not_found", "media");
      }
      const p: PostSimulado = {
        _id: id("post"), status: corpo.publishNow ? "publishing" : "scheduled", scheduledFor: corpo.scheduledFor, content: corpo.content, mediaItems: corpo.mediaItems ?? [],
        platforms: [{ platform: plat.platform, accountId: plat.accountId, status: "pending" }],
      };
      estado.posts.set(p._id, p);
      if (req) estado.idempotencia.set(req, p._id);
      return json({ message: "ok", post: p }, 201);
    }
    const post = caminho.match(/^\/posts\/([\w-]+)(\/retry)?$/);
    if (post) {
      const p = estado.posts.get(post[1]);
      if (!p) return erro(404, "not_found", "post");
      if (metodo === "GET" && !post[2]) return json({ post: p });
      if (metodo === "DELETE" && !post[2]) {
        if (p.status === "published") return erro(400, "already_published", "published");
        p.status = "cancelled";
        p.platforms.forEach((x) => { x.status = "cancelled"; });
        return json({ ok: true });
      }
      // Reagendar (PUT /v1/posts/{id}): agendado muda de horário; publicado não se edita.
      if (metodo === "PUT" && !post[2]) {
        if (p.status === "published") return erro(400, "already_published", "published");
        if (corpo?.scheduledFor) p.scheduledFor = corpo.scheduledFor;
        return json({ message: "ok", post: p });
      }
      if (metodo === "POST" && post[2]) {
        p.status = "publishing";
        p.platforms.forEach((x) => { x.status = "pending"; delete x.errorCategory; });
        return json({ post: p });
      }
    }
    // ---------- Caixa (Rodada 8) ----------
    if (metodo === "GET" && caminho === "/inbox/comments") {
      const conta = url.searchParams.get("accountId");
      return json({ data: estado.caixaPosts.filter((p) => !conta || p.accountId === conta), pagination: { hasMore: false, nextCursor: null } });
    }
    const caixaPost = caminho.match(/^\/inbox\/comments\/([\w:-]+)$/);
    if (caixaPost) {
      if (metodo === "GET") return json({ status: "success", comments: estado.comentarios.get(caixaPost[1]) ?? [], pagination: { hasMore: false } });
      if (metodo === "POST") {
        if (!corpo?.accountId || !corpo?.message) return erro(400, "invalid", "accountId e message");
        if (estado.falharProximaResposta) {
          const st = estado.falharProximaResposta;
          estado.falharProximaResposta = null;
          return erro(st, "platform_api_error", "falha simulada");
        }
        const chaveIdem = headers.get("idempotency-key");
        const antes = chaveIdem ? estado.respostas.find((r) => r.chave === chaveIdem) : null;
        if (antes) return json({ success: true, data: { commentId: antes.id, isReply: true } });
        const r = { tipo: "comentario" as const, alvo: caixaPost[1], accountId: corpo.accountId, texto: corpo.message, commentId: corpo.commentId, id: id("cmt"), chave: chaveIdem };
        estado.respostas.push(r);
        return json({ success: true, data: { commentId: r.id, isReply: !!corpo.commentId } });
      }
      if (metodo === "DELETE") {
        const i = estado.respostas.findIndex((r) => r.id === url.searchParams.get("commentId") && r.accountId === url.searchParams.get("accountId"));
        if (i < 0) return erro(404, "not_found", "comment");
        estado.respostas.splice(i, 1);
        return json({ success: true });
      }
    }
    if (metodo === "GET" && caminho === "/inbox/conversations") {
      const conta = url.searchParams.get("accountId");
      return json({ data: estado.conversas.filter((c) => !conta || c.accountId === conta), pagination: { hasMore: false } });
    }
    const conversa = caminho.match(/^\/inbox\/conversations\/([\w:-]+)\/messages$/);
    if (conversa) {
      if (metodo === "GET") return json({ status: "success", messages: estado.mensagens.get(conversa[1]) ?? [], pagination: { hasMore: false, nextCursor: null } });
      if (metodo === "POST") {
        if (estado.falharProximaResposta) {
          const st = estado.falharProximaResposta;
          estado.falharProximaResposta = null;
          return erro(st, "platform_api_error", "falha simulada");
        }
        const r = { tipo: "dm" as const, alvo: conversa[1], accountId: corpo?.accountId, texto: corpo?.message, id: id("mid"), chave: headers.get("idempotency-key") };
        estado.respostas.push(r);
        return json({ success: true, data: { messageId: r.id } });
      }
    }
    return erro(404, "not_found", `${metodo} ${caminho}`);
  }) as typeof fetch;

  return {
    estado,
    fetch: fetchSimulado,
    /** O founder concluiu o OAuth: a conta entra no perfil. */
    conectar(perfilId: string, platform: string, username = "fulano") {
      const c = { _id: id("acc"), platform, username, displayName: `Fulano ${platform}`, profilePicture: "https://foto.teste/f.jpg", profileId: perfilId, isActive: true };
      estado.contas.set(c._id, c);
      return c;
    },
    publicar(postId: string, link = "https://www.linkedin.com/feed/update/urn:li:share:1") {
      const p = estado.posts.get(postId)!;
      p.status = "published";
      p.platforms.forEach((x) => { x.status = "published"; x.platformPostUrl = link; x.publishedAt = "2026-10-01T11:00:00Z"; });
      return p;
    },
    falhar(postId: string, categoria = "auth_expired") {
      const p = estado.posts.get(postId)!;
      p.status = "failed";
      p.platforms.forEach((x) => { x.status = "failed"; x.errorCategory = categoria; x.errorMessage = "raw"; });
      return p;
    },
    /**
     * Corpo do webhook que a Zernio manda (docs.zernio.com/webhooks/posts): o post vem com `id` (não `_id`) e cada
     * rede com `publishedUrl` e `error` (não `platformPostUrl` e `errorMessage`, que são do GET /posts).
     */
    evento(tipo: string, postId: string) {
      const { _id, platforms, ...resto } = estado.posts.get(postId)!;
      return {
        id: "evt-1", event: tipo, timestamp: "2026-10-01T11:00:00Z",
        post: {
          ...resto, id: _id,
          platforms: platforms.map(({ platformPostUrl, errorMessage, ...x }) => ({ ...x, ...(platformPostUrl ? { publishedUrl: platformPostUrl } : {}), ...(errorMessage ? { error: errorMessage } : {}) })),
        },
      };
    },
  };
}
