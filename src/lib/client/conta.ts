// Conta no navegador: login (e-mail e senha ou Google), contexto do onboarding e perfis salvos no workspace.
// Tudo atrás de NEXT_PUBLIC_CONTA_ENABLED. Desligada, a tela segue como sempre: só o localStorage lembra.
import type { PerfilEmpresa, PerfilFounder, Perfis, Preferencias } from "@/lib/motor/contrato";
import { avisarCreditosMudaram, avisarSemCreditos } from "./creditos";

/** Liga a conta na tela. O valor entra no build (NEXT_PUBLIC_), então mudar pede deploy novo. */
export const contaNaTela = () => {
  const v = process.env.NEXT_PUBLIC_CONTA_ENABLED?.trim().toLowerCase();
  return v === "1" || v === "true";
};

/** Erro com a mensagem que o servidor mandou (já em português) e o código, para a tela decidir o que fazer. */
export class ErroConta extends Error {
  constructor(public readonly status: number, public readonly codigo: string, mensagem: string) {
    super(mensagem);
  }
}

const SEM_REDE = "Sem conexão com o servidor. Confira a internet e tente de novo.";
/** Rotas da conta que custam créditos (ajustes, foto por IA, preparo do vídeo). */
const COBRADAS = /^\/api\/conta\/(?:(?:posts|cenas|roteiros)\/ajustar|rosto\/gerar|videos\/[^/]+\/pronto)(?:[?#]|$)/;

async function pedir<T>(caminho: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(caminho, {
      ...init,
      credentials: "same-origin",
      // Só texto é JSON. FormData (fotos) leva o content-type com o boundary que o navegador monta.
      headers: typeof init?.body === "string" ? { "content-type": "application/json" } : undefined,
    });
  } catch {
    throw new ErroConta(0, "sem_rede", SEM_REDE);
  }
  let corpo: unknown = null;
  try {
    corpo = await res.json();
  } catch {
    /* resposta sem JSON (tempo esgotado da plataforma) */
  }
  // Créditos do piloto (Rodada 11): ação cobrada mexe no saldo (débito, ou estorno se falhou), e o menu busca de novo.
  if (COBRADAS.test(caminho) && res.status !== 402) avisarCreditosMudaram();
  if (!res.ok) {
    // Sem crédito, a tela mostra o aviso com o contato, mesmo onde o erro é engolido.
    if (res.status === 402) avisarSemCreditos();
    const c = (corpo ?? {}) as { erro?: unknown; codigo?: unknown };
    throw new ErroConta(res.status, typeof c.codigo === "string" ? c.codigo : "erro", typeof c.erro === "string" ? c.erro : "Não deu certo agora. Tente de novo.");
  }
  return corpo as T;
}

/** Mesmo pedido das rotas da conta, para as outras telas (memória) terem os mesmos erros em português. */
export const pedirConta = pedir;

/**
 * "Entrar com Google" na tela. Só com o provedor ligado no Supabase (Client ID e Secret do Google Cloud): até lá, o
 * botão some. NEXT_PUBLIC_LOGIN_GOOGLE=1 liga (entra no build, então pede deploy novo).
 */
export const googleNaTela = () => process.env.NEXT_PUBLIC_LOGIN_GOOGLE?.trim() === "1";

// ---------- Login ----------

export type Sessao = { ligada: boolean; dentro: boolean; email: string | null };

export async function lerSessao(): Promise<Sessao> {
  const s = await pedir<{ enabled?: boolean; authenticated?: boolean; user?: { email?: string | null } }>("/api/auth/session");
  return { ligada: !!s.enabled, dentro: !!s.authenticated, email: s.user?.email ?? null };
}

/** Entra com e-mail e senha. Sem convite, o servidor encerra a sessão e responde `sem_convite`. */
export async function entrarComSenha(email: string, senha: string): Promise<{ email: string }> {
  const r = await pedir<{ email?: string }>("/api/auth/entrar", { method: "POST", body: JSON.stringify({ email: email.trim(), senha }) });
  return { email: r.email ?? email.trim().toLowerCase() };
}

export type NovaConta = { nome: string; email: string; senha: string; termos: boolean; volta?: string };

/** Cria a conta (só com convite). A conta fica pronta depois do link de confirmação que vai por e-mail. */
export async function criarConta(c: NovaConta): Promise<void> {
  await pedir("/api/auth/cadastro", {
    method: "POST",
    body: JSON.stringify({ nome: c.nome.trim(), email: c.email.trim(), senha: c.senha, termos: c.termos, ...(c.volta ? { volta: c.volta } : {}) }),
  });
}

/** Manda de novo o link de confirmação do cadastro. */
export async function reenviarConfirmacao(email: string, volta?: string): Promise<void> {
  await pedir("/api/auth/reenviar", { method: "POST", body: JSON.stringify({ email: email.trim(), ...(volta ? { volta } : {}) }) });
}

/** "Esqueci a senha": manda o link para criar uma senha nova. */
export async function pedirNovaSenha(email: string): Promise<void> {
  await pedir("/api/auth/senha", { method: "POST", body: JSON.stringify({ email: email.trim() }) });
}

/** Grava a senha nova (a sessão veio do link de recuperação). */
export async function definirNovaSenha(senha: string): Promise<void> {
  await pedir("/api/auth/nova-senha", { method: "POST", body: JSON.stringify({ senha }) });
}

/** Endereço do Google para entrar (o servidor começa o fluxo e guarda o verificador no cookie). */
export async function enderecoDoGoogle(volta?: string): Promise<string> {
  const r = await pedir<{ url: string }>("/api/auth/google", { method: "POST", body: JSON.stringify(volta ? { volta } : {}) });
  return r.url;
}

/** Troca de página inteira (depois de entrar, para o Google). Num objeto para os testes poderem trocar. */
export const navegacao = {
  ir(url: string): void {
    window.location.assign(url);
  },
};

export async function sairDaConta(): Promise<void> {
  await pedir("/api/auth/logout", { method: "POST" });
}

/**
 * R18: apaga a conta de quem está logado, sem volta. `email` é o que a pessoa digitou na confirmação (o servidor confere com
 * o da conta). Depois de apagar, a sessão já não vale: a tela leva ao início.
 */
export async function pedirParaApagarConta(email: string): Promise<void> {
  await pedir("/api/conta/apagar", { method: "DELETE", body: JSON.stringify({ email: email.trim() }) });
}

/** Frase do erro de apagar a conta: a do servidor (e-mail que não confere, nem começou, parou no meio) ou a de sempre da conta. */
export function mensagemDeApagar(e: unknown): string {
  if (e instanceof ErroConta && (e.codigo === "apagar_incompleto" || e.codigo === "apagar_nao_comecou" || e.codigo === "confirmacao_invalida")) return e.message;
  return mensagemDaConta(e);
}

/** Texto de erro da conta para a tela, sem jargão. A mensagem do servidor já vem em português quando é dele. */
export function mensagemDaConta(e: unknown): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.codigo === "sem_rede") return SEM_REDE;
  if (e.status === 429) return "Muitas tentativas seguidas. Espere um pouco e tente de novo.";
  if (e.status === 400 || e.status === 401 || e.status === 403) return e.message;
  return "O login está fora do ar agora. Tente de novo em instantes.";
}

// ---------- Contexto salvo na conta ----------

export type ContextoDaConta = { dados: Preferencias | null; versao: number };

export async function carregarContextoConta(): Promise<ContextoDaConta> {
  const r = await pedir<{ dados: Preferencias | null; versao: number }>("/api/conta/contexto");
  return { dados: r.dados && typeof r.dados === "object" ? r.dados : null, versao: Number.isSafeInteger(r.versao) ? r.versao : 0 };
}

export async function gravarContextoConta(versaoEsperada: number, dados: Preferencias): Promise<ContextoDaConta> {
  const r = await pedir<{ dados: Preferencias; versao: number }>("/api/conta/contexto", {
    method: "PUT",
    body: JSON.stringify({ versaoEsperada, dados }),
  });
  return { dados: r.dados, versao: r.versao };
}

/**
 * Muda só alguns campos do contexto da conta (frequência, duração dos vídeos, as respostas do ritmo) sem apagar o resto.
 * Se outra tela gravou antes (409, versão mudou), relê e grava por cima só a mudança.
 */
export async function mudarContextoConta(mudanca: Partial<Preferencias>): Promise<ContextoDaConta> {
  const gravar = (c: ContextoDaConta) => gravarContextoConta(c.versao, { ...(c.dados ?? ({} as Preferencias)), ...mudanca });
  try {
    return await gravar(await carregarContextoConta());
  } catch (e) {
    if (!(e instanceof ErroConta && e.status === 409)) throw e;
    return gravar(await carregarContextoConta());
  }
}

/**
 * O que está na conta vale para este site? Vale quando o contexto confirmado é desta empresa ou quando ainda não
 * há contexto confirmado (as respostas são do founder, não de um site). Outra empresa: fica o localStorage deste site.
 */
export function contaValePara(dados: Preferencias | null | undefined, dominio: string): dados is Preferencias {
  if (!dados || typeof dados !== "object" || !Array.isArray(dados.objetivos)) return false;
  const empresa = dados.contexto_empresa?.empresa;
  return !empresa || empresa === dominio;
}

export interface Sincronia {
  /** Guarda na conta depois de um respiro; chamadas seguidas viram uma só gravação. */
  agendar: (dados: Preferencias) => void;
  /** Grava o que estiver pendente agora (ex.: antes de sair da página). */
  descarregar: () => Promise<void>;
  versao: () => number;
}

/**
 * Gravação do contexto com debounce e versão otimista. Em conflito (outra aba ou aparelho gravou antes),
 * recarrega a versão atual, põe as mudanças daqui por cima e grava de novo, uma vez. Falha não trava a tela:
 * o localStorage continua como reserva.
 */
export function criarSincronia(inicial: number, opcoes: { espera?: number; aoGravar?: (versao: number) => void } = {}): Sincronia {
  const espera = opcoes.espera ?? 800;
  let versao = inicial;
  let pendente: Preferencias | null = null;
  let relogio: ReturnType<typeof setTimeout> | null = null;
  let fila: Promise<void> = Promise.resolve();

  async function gravar(dados: Preferencias) {
    try {
      const r = await gravarContextoConta(versao, dados);
      versao = r.versao;
    } catch (e) {
      if (!(e instanceof ErroConta) || e.status !== 409) return;
      try {
        const atual = await carregarContextoConta();
        const r = await gravarContextoConta(atual.versao, { ...(atual.dados ?? {}), ...dados });
        versao = r.versao;
      } catch {
        return;
      }
    }
    opcoes.aoGravar?.(versao);
  }

  function descarregar(): Promise<void> {
    if (relogio) clearTimeout(relogio);
    relogio = null;
    const dados = pendente;
    pendente = null;
    if (dados) fila = fila.then(() => gravar(dados));
    return fila;
  }

  return {
    agendar(dados) {
      pendente = dados;
      if (relogio) clearTimeout(relogio);
      relogio = setTimeout(() => void descarregar(), espera);
    },
    descarregar,
    versao: () => versao,
  };
}

// ---------- Perfis de publicação ----------

/** Perfis como a conta guarda. A foto padrão do founder volta junto ao gravar, para não se perder. */
export type PerfisDaConta = { founder?: PerfilFounder & { foto_padrao_path?: string }; empresa?: PerfilEmpresa };

export async function carregarPerfisConta(): Promise<PerfisDaConta> {
  const r = await pedir<{ perfis?: { tipo: string; perfil: Record<string, unknown> }[] }>("/api/conta/perfis");
  const out: PerfisDaConta = {};
  for (const p of r.perfis ?? []) {
    if (p.tipo === "founder") out.founder = p.perfil as PerfisDaConta["founder"];
    else if (p.tipo === "empresa") out.empresa = p.perfil as PerfilEmpresa;
  }
  return out;
}

/** Grava os perfis que vierem. Um que falhar não impede o outro nem a geração. */
export async function gravarPerfisConta(perfis: Perfis | PerfisDaConta): Promise<void> {
  const tipos = (["founder", "empresa"] as const).filter((t) => perfis[t]);
  await Promise.allSettled(tipos.map((tipo) => pedir("/api/conta/perfis", { method: "PUT", body: JSON.stringify({ tipo, perfil: perfis[tipo] }) })));
}
