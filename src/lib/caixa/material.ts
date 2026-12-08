// Onda C (Rodada 11, Forja): comentário vira cliente. Quem comenta a palavra do material aprovado no post publicado
// recebe, na hora, a resposta privada da Zernio (uma DM ligada ao comentário) com o texto que o founder aprovou e o link
// /m/<token> do PDF. Uma DM por pessoa por post e nunca para a própria conta (o banco garante); fila por conta com
// espaço entre os envios (limite da Meta, 750 respostas privadas por hora, e da Zernio, 60 pedidos por minuto); falha
// passageira tenta de novo (na hora e depois pelo cron), e no fim a mensagem vai para "precisa de você" na caixa.
// DM ou comentário com intenção de compra (classe possivel_cliente) vira lead da aba Clientes, um por conversa.
// Banco: migração 202610020140 (material_envios, leads_cliente). A ligação com o Supabase fica em ./material-banco.ts.
import type { Scope } from "@/lib/assinatura/contrato";
import { ErroZernio } from "@/lib/publicacao/zernio";
import type { ClasseMensagem } from "@/lib/respostas/contrato";
import type { LeadCliente, MaterialAprovado, RespostaClientes } from "./contrato-onda-c";
import { urlDoMaterial } from "@/lib/material/token";
import type { LinhaCaixa } from "./index";

export type EstadoEnvio = "agendado" | "enviando" | "enviado" | "falhou";

/** O que o envio grava ao reservar. */
export interface ReservaEnvio {
  conta_id: string;
  mensagem_id: string | null;
  publicacao_id: string | null;
  analise_id: string;
  post_id: string;
  palavra: string;
  comentario_id_externo: string;
  /** Post na Zernio (ou na rede) para a resposta privada. */
  post_ref: string;
  autor_id_externo: string | null;
  autor_usuario: string | null;
  autor_nome: string | null;
}

/** Linha de material_envios. */
export interface EnvioMaterial extends ReservaEnvio {
  id: string;
  autor_chave: string;
  estado: EstadoEnvio;
  tentativas: number;
  enviar_em: string;
  enviado_em: string | null;
  id_externo: string | null;
  motivo: string | null;
}

/** O que registrar_lead recebe. */
export interface LeadNovo {
  chave: string;
  nome: string | null;
  perfil: string | null;
  rede: LeadCliente["rede"];
  post_id: string | null;
  analise_id: string | null;
  pedido: string;
  origem: LeadCliente["origem"];
  palavra: string | null;
  conversa_id: string | null;
  mensagem_id: string | null;
  /** Para achar o post do material que essa pessoa pediu, quando o pedido não diz. */
  autor_id_externo: string | null;
}

export interface EnvioMaterialRepository {
  reservar(scope: Scope, e: ReservaEnvio, espacoS: number): Promise<{ status: "ok"; envio: EnvioMaterial } | { status: "repetido" | "proprio" | "sem_conta" | "missing" }>;
  tomar(scope: Scope, id: string): Promise<EnvioMaterial | null>;
  marcar(scope: Scope, id: string, estado: "enviado" | "agendado" | "falhou", idExterno: string | null, motivo: string | null, proxima: string | null): Promise<EnvioMaterial | null>;
  /** Sem sessão (cron): agendados vencidos e presos em "enviando", com o dono. */
  devidos(presosAntes: string, limite: number): Promise<{ id: string; workspaceId: string; userId: string; preso: boolean }[]>;
  fecharPreso(scope: Scope, id: string, antes: string, motivo: string): Promise<EnvioMaterial | null>;
  /** A mensagem da caixa vai para "precisa de você" com o aviso. */
  naoSaiu(scope: Scope, mensagemId: string, aviso: string): Promise<boolean>;
  /** O motivo do envio que falhou para esta mensagem da caixa, se houver. */
  falhouNaMensagem(scope: Scope, mensagemId: string): Promise<string | null>;
  registrarLead(scope: Scope, l: LeadNovo): Promise<{ status: "novo" | "existe"; lead: LeadCliente } | null>;
  leads(scope: Scope, limite: number): Promise<LeadCliente[]>;
}

export interface DependenciasEnvioMaterial {
  zernio: { respostaPrivada: (op: { postId: string; contaId: string; comentarioId: string; texto: string; chave: string }) => Promise<string | null> };
  /** O material aprovado do post (src/lib/material), ou null. */
  materialAprovado: (scope: Scope, postId: string) => Promise<MaterialAprovado | null>;
  /** A pauta e o post da publicação. */
  publicacao: (scope: Scope, publicacaoId: string) => Promise<{ analise_id: string; post_id: string } | null>;
  origemApp: () => string;
  /** Título do post para a aba Clientes (o gancho). */
  tituloDoPost?: (postId: string) => Promise<string | null>;
  disponivel?: () => boolean;
  comoServidor?: <T>(scope: Scope, fn: () => Promise<T>) => Promise<T>;
  agora?: () => Date;
  esperar?: (ms: number) => Promise<void>;
  env?: Record<string, string | undefined>;
}

/** A palavra do material no comentário: palavra inteira, sem acento e sem diferença de caixa ("#checklist" vale). */
export function palavraNoComentario(texto: string, palavra: string): boolean {
  const normal = (texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return normal.split(/[^A-Z0-9]+/).includes(palavra.toUpperCase());
}

/** A DM: o texto aprovado e, numa linha à parte, o link do material. */
export function textoDaDm(m: Pick<MaterialAprovado, "texto_dm" | "token">, origemApp: string): string {
  return `${m.texto_dm.trim()}\n\n${urlDoMaterial(m.token, origemApp)}`;
}

const inteiro = (v: string | undefined, padrao: number) => {
  const n = Number((v ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : padrao;
};

/**
 * Segundos entre dois envios da mesma conta. LIMITE_DM_MATERIAL_MINUTO (padrão 10) e LIMITE_DM_MATERIAL_HORA (padrão
 * 300) ficam bem abaixo da Meta (750 por hora) e dividem os 60 pedidos por minuto da Zernio com o resto do app.
 */
export function espacoEntreEnvios(env: Record<string, string | undefined>): number {
  return Math.ceil(Math.max(60 / inteiro(env.LIMITE_DM_MATERIAL_MINUTO, 10), 3600 / inteiro(env.LIMITE_DM_MATERIAL_HORA, 300)));
}

/** Tentativas no total: 2 na hora (com 5 s entre elas) e 2 pelo cron (10 e 30 minutos depois). */
export const MAX_TENTATIVAS = 4;
const ESPERA_NA_HORA_MS = 5000;
const ESPERA_DO_CRON_MS: Record<number, number> = { 2: 10 * 60_000, 3: 30 * 60_000 };
/** Na fila, até isso de espera o envio sai na mesma execução; mais que isso fica para o cron. */
const ESPERA_MAXIMA_NA_HORA_MS = 60_000;
/** "enviando" há mais que isso: a função caiu no meio. */
const PRESO_MS = 10 * 60_000;

/** A falha vale tentar de novo? E o motivo em português, para o aviso da caixa. */
export function falhaDoEnvio(e: unknown): { deNovo: boolean; motivo: string } {
  if (e instanceof ErroZernio) {
    if (e.status === 429 || e.status >= 500 || e.status === 0) return { deNovo: true, motivo: "a rede não respondeu depois de algumas tentativas" };
    if (e.status === 401) return { deNovo: false, motivo: "a conexão com o serviço de publicação falhou" };
    if (e.status === 403) return { deNovo: false, motivo: "a rede não deixou mandar (passou o prazo de 7 dias ou a conta não permite)" };
    return { deNovo: false, motivo: "a rede recusou (a pessoa pode não aceitar mensagens ou o comentário já recebeu uma resposta privada)" };
  }
  return { deNovo: true, motivo: "a rede não respondeu depois de algumas tentativas" };
}

export const avisoNaoSaiu = (motivo: string) => `O material não saiu por DM: ${motivo}. Mande pelo app do Instagram.`;

export type ResultadoComentario =
  | "enviado" | "agendado" | "falhou" | "repetido" | "proprio" | "sem_conta" | "missing"
  | "nao_e_comentario" | "sem_post" | "sem_material" | "sem_palavra" | "indisponivel";

export function createEnvioMaterialService(repo: EnvioMaterialRepository, deps: DependenciasEnvioMaterial) {
  const agora = () => deps.agora?.() ?? new Date();
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const servidor = <T,>(scope: Scope, fn: () => Promise<T>) => (deps.comoServidor ? deps.comoServidor(scope, fn) : fn());

  async function desistir(scope: Scope, e: EnvioMaterial, motivo: string): Promise<EnvioMaterial | null> {
    const f = await repo.marcar(scope, e.id, "falhou", null, motivo, null);
    if (e.mensagem_id) await repo.naoSaiu(scope, e.mensagem_id, avisoNaoSaiu(motivo)).catch(() => false);
    return f;
  }

  /** Manda um envio que venceu (uma vez só: tomar trava). Passageira tenta de novo; o resto vira "precisa de você". */
  async function enviar(scope: Scope, id: string): Promise<EnvioMaterial | null> {
    const e = await repo.tomar(scope, id);
    if (!e) return null;
    const m = await deps.materialAprovado(scope, e.post_id).catch(() => null);
    if (!m) return desistir(scope, e, "o material deste post não está mais aprovado");
    try {
      const idExterno = await deps.zernio.respostaPrivada({
        postId: e.post_ref, contaId: e.conta_id, comentarioId: e.comentario_id_externo, texto: textoDaDm(m, deps.origemApp()), chave: `material-${e.id}-${e.tentativas}`,
      });
      return await repo.marcar(scope, e.id, "enviado", idExterno, null, null);
    } catch (erro) {
      const f = falhaDoEnvio(erro);
      console.error(`[material] envio recusado: ${erro instanceof ErroZernio ? erro.status : erro instanceof Error ? erro.name : "erro"} (tentativa ${e.tentativas})`);
      if (!f.deNovo || e.tentativas >= MAX_TENTATIVAS) return desistir(scope, e, f.motivo);
      // A segunda tentativa sai na hora (depois de uma espera curta); as outras, pelo cron.
      const espera = ESPERA_DO_CRON_MS[e.tentativas] ?? 0;
      const de = await repo.marcar(scope, e.id, "agendado", null, f.motivo, new Date(agora().getTime() + espera).toISOString());
      if (e.tentativas === 1 && de) {
        await esperar(ESPERA_NA_HORA_MS);
        return (await enviar(scope, e.id)) ?? de;
      }
      return de;
    }
  }

  return {
    enviar,

    /** Um comentário novo da caixa: se é a palavra do material aprovado do post publicado, manda a DM. Não lança. */
    async aoComentario(scope: Scope, l: LinhaCaixa): Promise<{ status: ResultadoComentario; envio?: EnvioMaterial | null }> {
      if (l.tipo !== "comentario" || l.rede !== "instagram") return { status: "nao_e_comentario" };
      if (deps.disponivel && !deps.disponivel()) return { status: "indisponivel" };
      const pub = l.publicacao_id ? await deps.publicacao(scope, l.publicacao_id).catch(() => null) : null;
      const postRef = l.zernio_post_id ?? l.post_id_externo;
      if (!pub || !postRef) return { status: "sem_post" };
      const m = await deps.materialAprovado(scope, pub.post_id).catch(() => null);
      if (!m) return { status: "sem_material" };
      if (!palavraNoComentario(l.texto, m.palavra)) return { status: "sem_palavra" };
      const r = await repo.reservar(scope, {
        conta_id: l.conta_id, mensagem_id: l.id, publicacao_id: l.publicacao_id, analise_id: pub.analise_id, post_id: pub.post_id, palavra: m.palavra,
        comentario_id_externo: l.id_externo, post_ref: postRef, autor_id_externo: l.autor_id_externo, autor_usuario: l.autor_usuario, autor_nome: l.autor_nome,
      }, espacoEntreEnvios(deps.env ?? process.env));
      if (r.status !== "ok") return { status: r.status };
      // Fila: espera curta sai nesta execução; longa fica agendada para o cron.
      const falta = Date.parse(r.envio.enviar_em) - agora().getTime();
      if (falta > ESPERA_MAXIMA_NA_HORA_MS) return { status: "agendado", envio: r.envio };
      if (falta > 0) await esperar(falta);
      const e = await enviar(scope, r.envio.id);
      return { status: e?.estado === "enviado" ? "enviado" : e?.estado === "falhou" ? "falhou" : "agendado", envio: e };
    },

    /**
     * Depois da classificação da Lente: o aviso de material que não saiu volta (a classificação reescreve os avisos) e
     * possível cliente vira lead (um por conversa, ou por pessoa no post). Não lança.
     */
    async depoisDeClassificar(scope: Scope, l: LinhaCaixa, classe: ClasseMensagem | null): Promise<void> {
      const motivo = await repo.falhouNaMensagem(scope, l.id).catch(() => null);
      if (motivo) await repo.naoSaiu(scope, l.id, avisoNaoSaiu(motivo)).catch(() => false);
      if (classe !== "possivel_cliente") return;
      const pub = l.tipo === "comentario" && l.publicacao_id ? await deps.publicacao(scope, l.publicacao_id).catch(() => null) : null;
      // Comentário com a palavra do material é pedido do material, não de compra (teste real, 02/10): a Lente costuma
      // chamar de possível cliente. Se a pessoa quiser comprar, responde a DM, e a conversa vira lead.
      if (pub) {
        const m = await deps.materialAprovado(scope, pub.post_id).catch(() => null);
        if (m && palavraNoComentario(l.texto, m.palavra)) return;
      }
      const pessoa = l.autor_id_externo ?? l.autor_usuario ?? l.id;
      const chave = l.tipo === "dm" && l.conversa_id
        ? `conversa:${l.conversa_id}`
        : `comentario:${pub?.post_id ?? l.publicacao_id ?? l.post_id_externo ?? "sem-post"}:${pessoa}`;
      await repo.registrarLead(scope, {
        chave, nome: l.autor_nome, perfil: l.autor_usuario, rede: l.rede, post_id: pub?.post_id ?? null, analise_id: pub?.analise_id ?? null,
        pedido: l.texto.replace(/\s+/g, " ").trim().slice(0, 300), origem: l.tipo === "dm" ? "dm" : "comentario", palavra: null,
        conversa_id: l.conversa_id, mensagem_id: l.id, autor_id_externo: l.autor_id_externo,
      }).catch((e: unknown) => console.error(`[material] lead não gravado: ${e instanceof Error ? e.name : "erro"}`));
    },

    /** A aba Clientes: os leads (mais novos primeiro) com o título do post e quantos posts trouxeram cliente. */
    async clientes(scope: Scope): Promise<RespostaClientes> {
      const leads = await repo.leads(scope, 200);
      const titulos = new Map<string, Promise<string | null>>();
      const titulo = (postId: string) => {
        if (!titulos.has(postId)) titulos.set(postId, (deps.tituloDoPost?.(postId) ?? Promise.resolve(null)).catch(() => null));
        return titulos.get(postId)!;
      };
      const comTitulo = await Promise.all(leads.map(async (l) => ({ ...l, post_titulo: l.post_titulo ?? (l.post_id ? await titulo(l.post_id) : null) })));
      return { leads: comTitulo, posts_com_cliente: new Set(leads.flatMap((l) => (l.post_id ? [l.post_id] : []))).size };
    },

    /** Cron (de 10 em 10 min): manda os vencidos e fecha os presos em "enviando". Nunca lança; devolve contagens. */
    async rodarCron(op: { limite?: number } = {}): Promise<{ enviados: number; falhas: number; presos: number }> {
      const res = { enviados: 0, falhas: 0, presos: 0 };
      if (deps.disponivel && !deps.disponivel()) return res;
      const antes = new Date(agora().getTime() - PRESO_MS).toISOString();
      for (const d of await repo.devidos(antes, op.limite ?? 40).catch(() => [])) {
        const scope: Scope = { userId: d.userId, workspaceId: d.workspaceId };
        if (d.preso) {
          const f = await servidor(scope, () => repo.fecharPreso(scope, d.id, antes, "não deu para confirmar se a DM saiu")).catch(() => null);
          if (f) {
            res.presos++;
            if (f.mensagem_id) await servidor(scope, () => repo.naoSaiu(scope, f.mensagem_id!, avisoNaoSaiu("não deu para confirmar se a DM saiu"))).catch(() => false);
          }
          continue;
        }
        const e = await servidor(scope, () => enviar(scope, d.id)).catch(() => null);
        if (e?.estado === "enviado") res.enviados++;
        else if (e) res.falhas++;
      }
      return res;
    },
  };
}
