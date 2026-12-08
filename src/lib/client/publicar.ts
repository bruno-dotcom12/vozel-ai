// Publicar pelo app, no navegador: redes conectadas (Zernio, no servidor), checagem antes de publicar, publicar agora,
// agendar e o estado de cada publicação. Contrato da Forja (Rodada 5). Tudo atrás de
// ZERNIO_ENABLED no servidor: sem a chave, `disponivel` vem falso com o motivo, e a tela explica.
import type { Rede } from "@/lib/types";
import { ErroConta, pedirConta } from "./conta";

/** Redes que publicam pelo app. X e Facebook seguem por "Eu mesmo publico". */
export const REDES_PUBLICAVEIS = ["linkedin", "instagram"] as const;
export type RedePublicavel = (typeof REDES_PUBLICAVEIS)[number];
export const publicavel = (r: Rede): r is RedePublicavel => (REDES_PUBLICAVEIS as readonly string[]).includes(r);

/** Rodada 8: a conta é da empresa ou o perfil pessoal do founder (conta de autoridade). */
export type PapelDaConta = "empresa" | "pessoal";

export interface ContaDeRede {
  id: string;
  rede: RedePublicavel;
  /** Servidor antigo: sem papel (Instagram da empresa, LinkedIn pessoal). */
  papel?: PapelDaConta;
  /** "reconectar": a rede desconectou a conta; publicar nela falha até conectar de novo. */
  situacao?: "ativa" | "reconectar";
  situacao_motivo?: string | null;
  nome: string;
  usuario: string;
  foto: string | null;
  conectado_em: string;
}

export interface EstadoRedes {
  disponivel: boolean;
  motivo?: string;
  contas: ContaDeRede[];
}

export type CodigoProblema = "nao_aprovado" | "sem_conta" | "sem_arte" | "tique_ia" | "ja_publicado" | "hashtags_demais" | "link_no_corpo" | "preencher" | "legenda_longa" | "fidelidade_bloqueada";

export interface Problema {
  codigo: CodigoProblema | string;
  mensagem: string;
  bloqueia: boolean;
}

export interface Checagem {
  problemas: Problema[];
  sugestao_horario: string | null;
  /**
   * De onde veio a sugestão: o dia da pauta, o melhor horário do público do founder (8+ posts publicados pela Zernio),
   * o horário em que mais sai viral no nicho, ou a janela fixa da rede. Servidor antigo: null.
   */
  sugestao_fonte: FonteSugestao | null;
  conta: { id: string; nome: string } | null;
  /** O que vai para a rede: a legenda da rede (com a edição do founder) e quantas imagens. */
  peca: { legenda: string; laminas: number };
}

export const FONTES_SUGESTAO = ["calendario", "seu_publico", "nicho", "janela"] as const;
export type FonteSugestao = (typeof FONTES_SUGESTAO)[number];

export type EstadoPublicacao = "agendado" | "publicando" | "publicado" | "falhou" | "cancelado";

export interface Publicacao {
  id: string;
  post_id: string;
  rede: RedePublicavel;
  estado: EstadoPublicacao;
  agendado_para: string | null;
  publicado_em: string | null;
  link: string | null;
  motivo: string | null;
  /** Rodada 8: a conta (em Suas redes) para onde foi; null se ela já foi desconectada. */
  conta?: { id: string; papel: PapelDaConta } | null;
}

/** O papel da conta, com o padrão de antes para servidor antigo: LinkedIn pessoal, Instagram da empresa. */
export const papelDa = (c: Pick<ContaDeRede, "rede" | "papel">): PapelDaConta => c.papel ?? (c.rede === "linkedin" ? "pessoal" : "empresa");

/** A conta que recebe a peça quando o founder não escolhe: Instagram da empresa, LinkedIn pessoal (a do papel padrão, senão a outra). */
export function contaPadrao(contas: ContaDeRede[], rede: RedePublicavel): ContaDeRede | null {
  const daRede = contas.filter((c) => c.rede === rede);
  const padrao: PapelDaConta = rede === "linkedin" ? "pessoal" : "empresa";
  return daRede.find((c) => papelDa(c) === padrao) ?? daRede[0] ?? null;
}

/** "Instagram da empresa", "LinkedIn pessoal". */
export function nomeDaConta(c: Pick<ContaDeRede, "rede" | "papel">): string {
  return `${NOME_REDE_PUBLICAR[c.rede]} ${papelDa(c) === "pessoal" ? "pessoal" : "da empresa"}`;
}

/**
 * A conta para escolher: o nome e o @ que a rede mostra, e de quem ela é. "Pod Clips (@poddclipsss) · Instagram da
 * empresa". Sem nome nem @, só "Instagram da empresa".
 */
export function rotuloDaConta(c: Pick<ContaDeRede, "rede" | "papel" | "nome" | "usuario">): string {
  const u = c.usuario?.replace(/^@/, "").trim();
  const quem = [c.nome?.trim(), u ? `(@${u})` : ""].filter(Boolean).join(" ");
  return quem ? `${quem} · ${nomeDaConta(c)}` : nomeDaConta(c);
}

// ---------- Redes ----------

export async function lerRedes(): Promise<EstadoRedes> {
  const r = await pedirConta<Partial<EstadoRedes>>("/api/conta/redes");
  return { disponivel: !!r.disponivel, ...(r.motivo ? { motivo: r.motivo } : {}), contas: Array.isArray(r.contas) ? r.contas : [] };
}

/**
 * Endereço do login da rede (OAuth do Zernio). `volta` é a página do app de onde a pessoa saiu (com url, pauta e
 * aba=memoria): o servidor volta para ela com redes=ok|erro, rede e motivo.
 */
export async function linkParaConectar(rede: RedePublicavel, volta?: string, papel?: PapelDaConta): Promise<string> {
  return (await pedirConta<{ url: string }>("/api/conta/redes/conectar", { method: "POST", body: JSON.stringify({ rede, ...(papel ? { papel } : {}), ...(volta ? { volta } : {}) }) })).url;
}

/** A página atual como volta do login da rede: só /app, sempre na aba Sobre você, sem os avisos de uma volta anterior. */
export function voltaDaPagina(): string | undefined {
  if (typeof window === "undefined" || !window.location.pathname.startsWith("/app")) return undefined;
  const url = new URL(window.location.href);
  for (const k of ["redes", "rede", "motivo"]) url.searchParams.delete(k);
  url.searchParams.set("aba", "memoria");
  return url.pathname + url.search;
}

export async function desconectarRede(id: string): Promise<void> {
  await pedirConta(`/api/conta/redes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---------- Publicar ----------

/** `revisado`: o founder marcou que conferiu o "Precisa revisar" do post (sem isso, a checagem bloqueia). */
export async function checarPublicacao(analiseId: string, postId: string, rede: RedePublicavel, revisado = false, conta?: string | null): Promise<Checagem> {
  const q = new URLSearchParams({ analise_id: analiseId, post_id: postId, rede, ...(revisado ? { revisado: "1" } : {}), ...(conta ? { conta } : {}) });
  const r = await pedirConta<Partial<Checagem>>(`/api/conta/publicacoes/checar?${q}`);
  return {
    problemas: Array.isArray(r.problemas) ? r.problemas : [],
    sugestao_horario: r.sugestao_horario ?? null,
    sugestao_fonte: FONTES_SUGESTAO.includes(r.sugestao_fonte as FonteSugestao) ? (r.sugestao_fonte as FonteSugestao) : null,
    conta: r.conta ?? null,
    peca: { legenda: r.peca?.legenda ?? "", laminas: Number(r.peca?.laminas) || 0 },
  };
}

/** A peça de uma rede: legenda que cabe nela (encurtada pela IA uma vez, se passou do limite) e quantas imagens. */
export interface Peca {
  legenda: string;
  laminas: number;
  /** A IA encurtou agora (a versão já fica guardada na edição do post). */
  gerada: boolean;
  /** false: nem encurtando coube; o founder encurta à mão. */
  cabe: boolean;
}

export async function pecaDaRede(analiseId: string, postId: string, rede: RedePublicavel): Promise<Peca> {
  const r = await pedirConta<{ peca?: Partial<Peca> }>("/api/conta/publicacoes/peca", { method: "POST", body: JSON.stringify({ analise_id: analiseId, post_id: postId, rede }) });
  const p = r.peca ?? {};
  return { legenda: typeof p.legenda === "string" ? p.legenda : "", laminas: Number(p.laminas) || 0, gerada: !!p.gerada, cabe: p.cabe !== false };
}

/** Limite de caracteres da legenda em cada rede. */
export const LIMITE_LEGENDA: Record<RedePublicavel, number> = { instagram: 2200, linkedin: 3000 };

/** Publica agora (`quando` nulo) ou agenda. `conta`: o id da conta em Suas redes; sem ela, a padrão da rede. */
export async function publicar(analiseId: string, postId: string, rede: RedePublicavel, quando: string | null, revisado = false, conta?: string | null): Promise<Publicacao> {
  const corpo = { analise_id: analiseId, post_id: postId, rede, quando, ...(revisado ? { revisado: true } : {}), ...(conta ? { conta } : {}) };
  return (await pedirConta<{ publicacao: Publicacao }>("/api/conta/publicacoes", { method: "POST", body: JSON.stringify(corpo) })).publicacao;
}

const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * A conta do Instagram parece ser de outra marca (nome e @ não lembram o nome nem o domínio da marca). O LinkedIn é o
 * perfil pessoal do founder, então não compara.
 */
export function contaDeOutraMarca(conta: Pick<ContaDeRede, "rede" | "nome" | "usuario">, marca: { nome: string; dominio?: string } | null | undefined): boolean {
  if (conta.rede !== "instagram" || !marca?.nome) return false;
  const daConta = [normal(conta.nome), normal(conta.usuario)].filter((x) => x.length >= 3);
  const daMarca = [normal(marca.nome), normal((marca.dominio ?? "").replace(/^www\./, "").split(".")[0] ?? "")].filter((x) => x.length >= 3);
  if (!daConta.length || !daMarca.length) return false;
  // Bate quando um contém o outro (ex.: "metodoclaro" em "metodoclarooficial").
  return !daMarca.some((m) => daConta.some((c) => c.includes(m) || m.includes(c)));
}

export async function listarPublicacoes(analiseId: string): Promise<Publicacao[]> {
  const r = await pedirConta<{ publicacoes?: Publicacao[] }>(`/api/conta/publicacoes?${new URLSearchParams({ analise_id: analiseId })}`);
  return Array.isArray(r.publicacoes) ? r.publicacoes : [];
}

export async function tentarDeNovo(id: string): Promise<Publicacao | null> {
  return (await pedirConta<{ publicacao?: Publicacao }>(`/api/conta/publicacoes/${encodeURIComponent(id)}/tentar`, { method: "POST" })).publicacao ?? null;
}

export async function cancelarAgendamento(id: string): Promise<void> {
  await pedirConta(`/api/conta/publicacoes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---------- Textos ----------

export const NOME_REDE_PUBLICAR: Record<RedePublicavel, string> = { linkedin: "LinkedIn", instagram: "Instagram" };

/** Erro do publicar para a tela, sem jargão. */
export function mensagemDoPublicar(e: unknown, rede?: RedePublicavel): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  const nome = rede ? NOME_REDE_PUBLICAR[rede] : "a rede";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para publicar.";
  if (e.codigo === "nao_aprovado") return "Aprove o post antes de publicar.";
  if (e.codigo === "sem_conta_da_rede") return `Conecte o seu ${nome} em Sobre você, Suas redes, para publicar daqui.`;
  if (e.codigo === "ja_agendado") return `Este post já está agendado ou publicado no ${nome}.`;
  if (e.codigo === "reconectar_conta") return `O ${nome} desconectou a sua conta. Conecte de novo em Sobre você, Suas redes.`;
  if (e.codigo === "conta_invalida") return "Essa conta não está mais conectada. Escolha outra.";
  if (e.codigo === "checagem") return "Antes de publicar, resolva o que aparece acima.";
  if (e.codigo === "rede_falhou") return e.message && e.message !== "Não deu certo agora. Tente de novo." ? e.message : `O ${nome} não aceitou agora. Tente de novo em instantes.`;
  if (e.status === 503 || e.status === 404) return "Publicar pelo app ainda não está ligado aqui. Use Eu mesmo publico.";
  if (e.status === 429) return "Muitos pedidos seguidos. Espere um minuto e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

/** "qui 02/10 às 9h" a partir de um ISO. */
export function quandoCurto(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dia = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  const data = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const h = d.getHours();
  const m = d.getMinutes();
  return `${dia} ${data} às ${h}h${m ? String(m).padStart(2, "0") : ""}`;
}

/** Valor de <input type="datetime-local"> (hora local) a partir de um ISO, e o contrário. */
export function paraCampoData(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const doCampoData = (v: string): string | null => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** Onde o founder publica à mão: o app ou o site da rede. */
export const LINK_DA_REDE: Record<Rede, string> = {
  instagram: "https://www.instagram.com/",
  linkedin: "https://www.linkedin.com/feed/?shareActive=true",
  x: "https://x.com/compose/post",
  facebook: "https://www.facebook.com/",
};
