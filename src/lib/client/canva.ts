// "Editar no Canva" de verdade: o servidor manda as artes do post para o Canva (Canva Connect API) e devolve o link
// de edição do design; sem a pessoa conectada ao Canva, devolve o link de login, que termina no design.
// Rotas: GET /api/canva/estado e POST /api/canva/abrir. Sem CANVA_ENABLED no servidor, o botão faz o de antes:
// baixa a arte e abre o Canva vazio. No Canva, cada lâmina vira uma página com a arte inteira (dá para escrever
// por cima; o texto da arte não vira caixa de texto). A chamada leva uns 5 a 15 s.

export type EstadoCanva = { ligado: boolean; conectado: boolean };
export type AberturaCanva = { status: "ok"; url: string } | { status: "login"; url: string };

const DESLIGADO: EstadoCanva = { ligado: false, conectado: false };

/**
 * Só abre link do próprio Canva ou do próprio site (o login pode passar pela nossa rota de retorno): o endereço vem
 * do servidor, mas a aba nova não deve ir para outro lugar.
 */
export function linkDoCanva(u: unknown, origem = typeof window === "undefined" ? "" : window.location.origin): string | null {
  if (typeof u !== "string" || !u.trim()) return null;
  try {
    const url = new URL(u, origem || undefined);
    if (origem && url.origin === origem) return url.href;
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && (host === "canva.com" || host.endsWith(".canva.com")) ? url.href : null;
  } catch {
    return null;
  }
}

// Uma consulta por página: todos os cartões perguntam a mesma coisa.
let consulta: Promise<EstadoCanva> | null = null;

export function estadoCanva(): Promise<EstadoCanva> {
  consulta ??= fetch("/api/canva/estado", { credentials: "same-origin" })
    .then(async (r) => {
      if (!r.ok) return DESLIGADO;
      const c = (await r.json().catch(() => null)) as Partial<EstadoCanva> | null;
      return { ligado: c?.ligado === true, conectado: c?.conectado === true };
    })
    .catch(() => DESLIGADO);
  return consulta;
}

/** Para os testes: esquece a consulta guardada. */
export function esquecerEstadoCanva() {
  consulta = null;
}

/** Tamanho do nome do design no Canva (o gancho do post). */
const LIMITE_TITULO = 255;

/**
 * Pede ao servidor o design no Canva com as artes do post: um caminho por lâmina, como a `urlArte` monta
 * (relativo, do próprio site; outra origem o servidor recusa), já com as edições do founder. `titulo` vira o nome
 * do design. Devolve o link para abrir: o de edição ou o de login. Qualquer outra coisa é erro.
 */
export async function abrirNoCanva(analiseId: string, postId: string, artes: string[], titulo?: string): Promise<AberturaCanva> {
  const nome = titulo?.replace(/\s+/g, " ").trim().slice(0, LIMITE_TITULO);
  const r = await fetch("/api/canva/abrir", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ analise_id: analiseId, post_id: postId, artes, ...(nome ? { titulo: nome } : {}) }),
  });
  const c = (await r.json().catch(() => null)) as { status?: unknown; edit_url?: unknown; auth_url?: unknown; erro?: unknown } | null;
  if (!r.ok) throw new Error(typeof c?.erro === "string" && c.erro.trim() ? c.erro.trim() : r.status === 504 ? "O Canva demorou demais para responder." : "Não deu para abrir no Canva agora.");
  if (c?.status === "ok") {
    const url = linkDoCanva(c.edit_url);
    if (url) return { status: "ok", url };
  }
  if (c?.status === "login") {
    const url = linkDoCanva(c.auth_url);
    if (url) return { status: "login", url };
  }
  throw new Error("O Canva não respondeu direito. Tente de novo.");
}

/** A aba nova, enquanto o servidor monta o design: uma frase em vez de uma página em branco. */
export function mostrarAbrindo(aba: Window) {
  try {
    aba.document.title = "Abrindo no Canva…";
    aba.document.body.style.cssText = "margin:0;display:grid;place-items:center;height:100vh;font:16px system-ui,sans-serif;color:#3b352d;background:#f7f6f2";
    aba.document.body.textContent = "Abrindo o seu post no Canva…";
  } catch {
    /* aba de outra origem ou já fechada: segue sem a frase */
  }
}

/** Volta do Canva para o app (`?canva=`): o que dizer. Valor desconhecido, nada. */
export function mensagemRetornoCanva(v: string | null): { tipo: "ok" | "erro"; texto: string } | null {
  switch (v) {
    case "voltou":
      return { tipo: "ok", texto: "Você voltou do Canva. O que você mudou lá fica salvo no seu Canva." };
    case "cancelado":
      return { tipo: "erro", texto: "A conexão com o Canva foi cancelada, então o post não abriu lá. Clique em Editar no Canva para tentar de novo." };
    case "expirou":
      return { tipo: "erro", texto: "O pedido para o Canva expirou. Clique em Editar no Canva de novo." };
    case "desligado":
      return { tipo: "erro", texto: "A edição no Canva está desligada agora. Baixe a arte e arraste para o Canva." };
    case "erro":
      return { tipo: "erro", texto: "Não deu para abrir o post no Canva. Tente de novo ou baixe a arte e arraste para o Canva." };
    default:
      return null;
  }
}
