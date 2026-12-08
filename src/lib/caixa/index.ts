// Caixa de entrada (Rodada 8, onda B): comentários e DMs do Instagram que chegam pela Zernio, a classe e o rascunho da
// Lente (responderMensagem) e o envio da resposta com as guardas. Nesta rodada tudo começa em "aprovar em um toque":
// o automático existe aqui, mas só liga depois da banca cega (guardas.automaticoLigado).
// Banco: migrações 202610010078 (caixa_mensagens) e 202610010079 (caixa_respostas). O dono lê pelo RLS; escrita só por
// RPC que revalida o dono. O webhook e o cron não têm sessão: rodam dentro de comoServidor, com o dono do workspace.
// O alerta de primeira hora e o aviso do LinkedIn são do Ocre (src/lib/alertas): chamados por import dinâmico.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { comContaDoCusto } from "@/lib/llm/medidor";
import { ErroPublicacao } from "@/lib/publicacao";
import * as zernioApi from "@/lib/publicacao/zernio";
import { ErroZernio } from "@/lib/publicacao/zernio";
import { respostaRepetida } from "@/lib/respostas/guardas";
import type { MensagemCaixa, ModosDaConta, ResultadoResposta } from "@/lib/respostas/contrato";
import { store } from "@/lib/store";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { comoServidor } from "@/lib/workspace/servidor";
import { comentariosDaLeitura, dmsDaLeitura, mensagemDoEvento, situacaoDoEvento, type MensagemRecebida, type RedeDaCaixa, type TipoDaCaixa } from "./eventos";
import { automaticoLigado, esperaMs, hashDaResposta, limitesDeEnvio, MOTIVO_DA_RECUSA, textoDaResposta } from "./guardas";

export * from "./eventos";
export { automaticoLigado, limitesDeEnvio } from "./guardas";

// ---------- Tipos ----------

export type EstadoMensagem = "nova" | "classificada" | "precisa_de_voce" | "respondida" | "ignorada";
export type EstadoResposta = "agendada" | "enviando" | "enviada" | "falhou" | "cancelada" | "desfeita";

export interface LinhaCaixa {
  id: string;
  workspace_id: string;
  conta_id: string;
  rede: RedeDaCaixa;
  tipo: TipoDaCaixa;
  id_externo: string;
  conversa_id: string | null;
  pai_id_externo: string | null;
  post_id_externo: string | null;
  zernio_post_id: string | null;
  publicacao_id: string | null;
  post_link: string | null;
  post_legenda: string | null;
  autor_nome: string | null;
  autor_usuario: string | null;
  autor_id_externo: string | null;
  texto: string;
  recebida_em: string;
  estado: EstadoMensagem;
  classe: ResultadoResposta["classe"] | null;
  confianca: number | null;
  rascunho: string | null;
  modo: ResultadoResposta["modo"] | null;
  avisos: string[];
  memoria_usada: string[];
  memoria_responde: boolean | null;
  /** A memória não responde: a pergunta curta para o founder (estado "precisa_de_voce", sem rascunho). */
  pergunta_founder: string | null;
}

export interface RespostaCaixa {
  id: string;
  workspace_id: string;
  mensagem_id: string;
  conta_id: string;
  texto: string;
  origem: "aprovada" | "automatica";
  estado: EstadoResposta;
  enviar_em: string;
  enviada_em: string | null;
  desfeita_em: string | null;
  id_externo: string | null;
  motivo: string | null;
  tentativas: number;
}

export type StatusReserva = "ok" | "limite_hora" | "limite_dia" | "repetido" | "ja_respondida" | "nao_encontrada" | "ignorada";

/** Um dono de workspace com a conta conectada (o webhook acha por aqui para quem é a mensagem). */
export interface DonoDaConta { workspaceId: string; userId: string }

export interface CaixaRepository {
  /** Sem sessão (webhook): os workspaces que têm esta conta conectada, com o dono. */
  donosDaConta(contaId: string): Promise<DonoDaConta[]>;
  guardar(scope: Scope, mensagens: MensagemRecebida[]): Promise<{ id: string; id_externo: string; nova: boolean }[] | null>;
  mensagem(scope: Scope, id: string): Promise<LinhaCaixa | null>;
  listar(scope: Scope, filtro: { abertas: boolean; limite: number; antesDe?: string | null }): Promise<LinhaCaixa[]>;
  /** As mensagens anteriores da mesma conversa de DM e as nossas respostas nela, mais antiga primeiro. */
  fio(scope: Scope, conversaId: string, antesDe: string): Promise<{ de: "founder" | "pessoa"; texto: string }[]>;
  classificar(scope: Scope, id: string, r: ResultadoResposta): Promise<LinhaCaixa | null>;
  decidir(scope: Scope, id: string, acao: "ignorar" | "reabrir" | "rascunho", rascunho: string | null): Promise<LinhaCaixa | null>;
  reservar(scope: Scope, d: { mensagemId: string; texto: string; hash: string; origem: "aprovada" | "automatica"; enviarEm: string; limiteHora: number; limiteDia: number }): Promise<{ status: StatusReserva; resposta?: RespostaCaixa } | null>;
  tomar(scope: Scope, id: string): Promise<RespostaCaixa | null>;
  marcar(scope: Scope, id: string, estado: "enviada" | "falhou" | "cancelada" | "desfeita", idExterno: string | null, motivo: string | null): Promise<RespostaCaixa | null>;
  resposta(scope: Scope, id: string): Promise<RespostaCaixa | null>;
  respostasDe(scope: Scope, mensagemIds: string[]): Promise<RespostaCaixa[]>;
  /** Textos das últimas respostas enviadas ou agendadas pela conta (para não repetir). */
  recentes(scope: Scope, contaId: string, n: number): Promise<string[]>;
  /** A pauta e o post da publicação (para o rascunho saber do que se fala) e quando saiu. */
  publicacao(scope: Scope, id: string): Promise<{ analise_id: string; post_id: string; publicado_em: string | null } | null>;
  /** Contas do Instagram conectadas no workspace. */
  contasDoInstagram(scope: Scope): Promise<string[]>;
  /** Sem sessão (cron): respostas agendadas que venceram, presas em "enviando" e mensagens que ficaram sem classe. */
  devidas(limite: number): Promise<(DonoDaConta & { id: string })[]>;
  presas(antesDe: string, limite: number): Promise<(DonoDaConta & { id: string })[]>;
  semClasse(antesDe: string, limite: number): Promise<(DonoDaConta & { id: string })[]>;
  /** Sem sessão (webhook account.*): marca a situação das contas conectadas. */
  marcarSituacao(contaId: string, situacao: "ativa" | "reconectar", motivo: string | null): Promise<number>;
}

export interface DependenciasCaixa {
  zernio: Pick<typeof zernioApi, "responderComentario" | "apagarComentario" | "enviarDM" | "postsComComentarios" | "comentariosDoPost" | "conversasDaConta" | "mensagensDaConversa">;
  /** A Lente: classe, rascunho e modo. Nunca lança. */
  responder: (scope: Scope, m: MensagemCaixa, op: { modos?: ModosDaConta; recentes?: string[]; nicho?: string | null; marca?: string | null }) => Promise<ResultadoResposta>;
  /** Nicho e resumo do negócio da última pauta (liga as regras de saúde e jurídico), o gancho e a legenda do post. */
  contexto?: (scope: Scope, pub: { analise_id: string; post_id: string } | null) => Promise<{ nicho: string | null; marca: string | null; gancho: string | null; legenda: string | null }>;
  /**
   * A Lente transforma a resposta do founder à pergunta dela no texto da resposta (e grava na memória em segundo
   * plano). Não lança.
   */
  comFounder?: (scope: Scope, e: { mensagem: MensagemCaixa; pergunta: string; resposta: string }) => Promise<{ texto: string; avisos: string[] }>;
  /** Alerta de primeira hora do Ocre. Não lança e é idempotente. */
  primeiraHora?: (workspaceId: string, publicacaoId: string) => Promise<void>;
  /** Roda como o servidor em nome do dono (sem sessão). */
  comoServidor?: <T>(scope: Scope, fn: () => Promise<T>) => Promise<T>;
  disponivel?: () => { disponivel: boolean; motivo?: string };
  agora?: () => Date;
  sorteio?: () => number;
  env?: Record<string, string | undefined>;
  /** O portão do automático (padrão: automaticoLigado, que exige a banca e CAIXA_AUTOMATICO=1). */
  automatico?: () => boolean;
  /**
   * Onda C (Rodada 11): depois de classificar, o envio do material (o aviso de DM que não saiu volta) e o lead de
   * possível cliente (./material.ts). Falha aqui não para a caixa.
   */
  aoClassificar?: (scope: Scope, l: LinhaCaixa, classe: ResultadoResposta["classe"] | null) => Promise<void>;
}

/** Comentário com menos que isso desde que o post saiu chama o alerta de primeira hora. */
const PRIMEIRA_HORA_MS = 60 * 60_000;
/** "enviando" há mais que isso: a rede pode ter recebido ou não; vira falha para o founder conferir. */
const PRESA_MS = 10 * 60_000;
/** Mensagem nova sem classe há mais que isso: o cron classifica (o after do webhook pode ter caído). */
const SEM_CLASSE_MS = 2 * 60_000;

const uuid = z.uuid();

/** O motivo da falha de envio em português (a mensagem da rede fica só no log). */
export function motivoDoEnvio(e: unknown): string {
  if (e instanceof ErroZernio) {
    if (e.status === 401) return "A conexão com o serviço de publicação falhou. Avise o suporte.";
    if (e.status === 403) return "A rede não deixou responder agora (a janela de mensagens pode ter fechado). Responda pelo app.";
    if (e.status === 429) return "A rede pediu para esperar um pouco. Tente de novo em alguns minutos.";
    if (e.status === 400 || e.status === 422) return "A rede recusou esta resposta. Confira o texto ou responda pelo app.";
  }
  return "Não deu para mandar agora. Tente de novo em alguns minutos.";
}

export function createCaixaService(repo: CaixaRepository, deps: DependenciasCaixa) {
  const agora = () => deps.agora?.() ?? new Date();
  const servidor = <T,>(scope: Scope, fn: () => Promise<T>) => (deps.comoServidor ?? comoServidor)(scope, fn);
  const disponivel = () => deps.disponivel?.() ?? zernioApi.zernioDisponivel();
  const indisponivel = (): never => {
    throw new ErroPublicacao(503, "caixa_indisponivel", disponivel().motivo ?? "A caixa de entrada não está disponível agora.");
  };

  /** A mensagem no formato da Lente, com o post, a legenda e o fio da conversa. */
  async function paraLente(scope: Scope, l: LinhaCaixa): Promise<{ m: MensagemCaixa; ctx: Awaited<ReturnType<NonNullable<DependenciasCaixa["contexto"]>>> | null }> {
    const pub = l.publicacao_id ? await repo.publicacao(scope, l.publicacao_id).catch(() => null) : null;
    const ctx = deps.contexto ? await deps.contexto(scope, pub).catch(() => null) : null;
    const fio = l.tipo === "dm" && l.conversa_id ? await repo.fio(scope, l.conversa_id, l.recebida_em).catch(() => []) : [];
    const legenda = ctx?.legenda ?? l.post_legenda;
    const m: MensagemCaixa = {
      id: l.id, rede: l.rede, tipo: l.tipo, texto: l.texto,
      autor: { nome: l.autor_nome ?? "", ...(l.autor_usuario ? { usuario: l.autor_usuario } : {}), ...(l.autor_id_externo ? { id_externo: l.autor_id_externo } : {}) },
      recebida_em: l.recebida_em,
      ...(l.tipo === "comentario" ? {
        post: {
          ...(l.post_id_externo ? { id_externo: l.post_id_externo } : {}), ...(pub ? { analise_id: pub.analise_id } : {}),
          ...(legenda ? { legenda: legenda.slice(0, 4000) } : {}), ...(ctx?.gancho ? { gancho: ctx.gancho.slice(0, 400) } : {}),
          ...(l.post_link ? { link: l.post_link } : {}),
        },
      } : {}),
      ...(fio.length ? { fio: fio.slice(-6) } : {}),
    };
    return { m, ctx };
  }

  /** Reserva com as guardas e devolve a resposta agendada. Recusa vira ErroPublicacao com a explicação. */
  async function reservar(scope: Scope, l: LinhaCaixa, bruto: unknown, origem: "aprovada" | "automatica"): Promise<RespostaCaixa> {
    const t = textoDaResposta(bruto, l.tipo);
    if ("erro" in t) throw new ErroPublicacao(400, "resposta_invalida", t.erro);
    const recentes = await repo.recentes(scope, l.conta_id, 20);
    // Quase igual a uma resposta recente (a Lente compara palavras): recusa antes de ir ao banco.
    if (respostaRepetida(t.texto, recentes)) throw new ErroPublicacao(409, "repetido", MOTIVO_DA_RECUSA.repetido);
    const lim = limitesDeEnvio(deps.env ?? process.env);
    const r = await repo.reservar(scope, {
      mensagemId: l.id, texto: t.texto, hash: hashDaResposta(t.texto), origem,
      // Aprovada sai na hora: 1 s para trás, para o relógio do banco não achar que ainda não venceu.
      enviarEm: new Date(agora().getTime() + (origem === "aprovada" ? -1000 : esperaMs(origem, deps.sorteio))).toISOString(), limiteHora: lim.hora, limiteDia: lim.dia,
    });
    if (!r) throw new ErroPublicacao(404, "not_found", "Workspace não encontrado.");
    if (r.status !== "ok" || !r.resposta) {
      const status = r.status === "ok" ? "nao_encontrada" : r.status;
      throw new ErroPublicacao(status === "nao_encontrada" ? 404 : status.startsWith("limite") ? 429 : 409, status, MOTIVO_DA_RECUSA[status] ?? "Não deu para responder agora.");
    }
    return r.resposta;
  }

  const service = {
    // ---------- Entrada (webhook e leitura) ----------

    /**
     * Evento do webhook (assinatura já conferida). comment.received e message.received: grava para cada workspace com a
     * conta e devolve as novas (para classificar depois de responder à Zernio). account.*: marca a situação da conta.
     */
    async receberEvento(evento: unknown): Promise<{ novas: (DonoDaConta & { id: string })[]; contas: number }> {
      const sit = situacaoDoEvento(evento);
      if (sit) return { novas: [], contas: await repo.marcarSituacao(sit.contaId, sit.situacao, sit.motivo) };
      const msg = mensagemDoEvento(evento);
      if (!msg) return { novas: [], contas: 0 };
      const donos = await repo.donosDaConta(msg.conta_id);
      const novas: (DonoDaConta & { id: string })[] = [];
      for (const d of donos) {
        const scope = d as Scope;
        const r = await servidor(scope, () => repo.guardar(scope, [msg]));
        for (const x of r ?? []) if (x.nova) novas.push({ ...d, id: x.id });
      }
      return { novas, contas: 0 };
    },

    /**
     * Classifica uma mensagem nova (a Lente) e grava. Comentário num post nosso de menos de 1 hora chama o alerta de
     * primeira hora. Com o automático ligado e o modo da Lente "automatico", agenda a resposta (3 a 12 min). Não lança.
     */
    async classificar(scope: Scope, id: string): Promise<LinhaCaixa | null> {
      try {
        const l = await repo.mensagem(scope, id);
        if (!l || !["nova", "classificada", "precisa_de_voce"].includes(l.estado)) return l;
        const { m, ctx } = await paraLente(scope, l);
        const recentes = await repo.recentes(scope, l.conta_id, 20).catch(() => []);
        const r = await comContaDoCusto({ workspaceId: scope.workspaceId, rota: "caixa" }, () =>
          deps.responder(scope, m, { recentes, nicho: ctx?.nicho ?? null, marca: ctx?.marca ?? null }));
        const salva = await repo.classificar(scope, id, r);
        if (salva && deps.aoClassificar) await deps.aoClassificar(scope, salva, r.classe).catch((e: unknown) => console.error(`[caixa] depois da classe falhou (${e instanceof Error ? e.name : "erro"})`));
        if (l.tipo === "comentario" && l.publicacao_id && deps.primeiraHora) {
          const pub = await repo.publicacao(scope, l.publicacao_id).catch(() => null);
          const desde = pub?.publicado_em ? Date.parse(pub.publicado_em) : NaN;
          if (Number.isFinite(desde) && Date.parse(l.recebida_em) - desde <= PRIMEIRA_HORA_MS) {
            await deps.primeiraHora(scope.workspaceId, l.publicacao_id).catch(() => undefined);
          }
        }
        if (salva && r.modo === "automatico" && r.rascunho && r.classe !== "critica" && r.classe !== "spam" && (deps.automatico ?? (() => automaticoLigado(deps.env ?? process.env)))()) {
          await reservar(scope, salva, r.rascunho, "automatica").catch((e: unknown) => console.log(`[caixa] automático não saiu: ${e instanceof ErroPublicacao ? e.code : "erro"}`));
        }
        return salva;
      } catch (e) {
        console.error(`[caixa] classificar falhou (${e instanceof Error ? e.name : "erro"})`);
        return null;
      }
    },

    /**
     * Leitura da caixa na Zernio (histórico e o que o webhook perdeu): comentários dos posts dos últimos 7 dias com
     * comentário (até 5 posts) e as DMs das 10 conversas mais recentes, em cada Instagram conectado. Grava e devolve
     * as novas (a classificação vem depois, no after da rota).
     */
    async sincronizar(scope: Scope): Promise<{ lidas: number; novas: string[] }> {
      validScope(scope);
      if (!disponivel().disponivel) indisponivel();
      const contas = await repo.contasDoInstagram(scope);
      const desde = new Date(agora().getTime() - 7 * 86_400_000).toISOString();
      const lidas: MensagemRecebida[] = [];
      for (const conta of contas) {
        const posts = await deps.zernio.postsComComentarios({ contaId: conta, desde, limite: 20 }).catch(() => []);
        for (const p of posts.filter((x) => x.commentCount > 0).slice(0, 5)) {
          const lista = await deps.zernio.comentariosDoPost({ postId: p.id, contaId: conta, limite: 50 }).catch(() => []);
          lidas.push(...comentariosDaLeitura(conta, "instagram", p, lista));
        }
        const conversas = await deps.zernio.conversasDaConta({ contaId: conta, limite: 10 }).catch(() => []);
        for (const c of conversas) {
          const msgs = await deps.zernio.mensagensDaConversa({ conversaId: c.id, contaId: conta, limite: 5 }).catch(() => []);
          lidas.push(...dmsDaLeitura(conta, c.id, msgs, c.participantName ?? null));
        }
      }
      const novas: string[] = [];
      for (let i = 0; i < lidas.length; i += 100) {
        const r = await repo.guardar(scope, lidas.slice(i, i + 100));
        if (!r) throw new ErroPublicacao(404, "not_found", "Workspace não encontrado.");
        novas.push(...r.filter((x) => x.nova).map((x) => x.id));
      }
      return { lidas: lidas.length, novas };
    },

    // ---------- Tela ----------

    /** A caixa: mensagens (abertas ou todas), mais novas primeiro, com a resposta de cada uma. */
    async listar(scope: Scope, filtro: { abertas?: boolean; limite?: number; antesDe?: string | null } = {}): Promise<(LinhaCaixa & { resposta: RespostaCaixa | null })[]> {
      validScope(scope);
      const lista = await repo.listar(scope, { abertas: filtro.abertas ?? true, limite: Math.min(100, Math.max(1, filtro.limite ?? 50)), antesDe: filtro.antesDe ?? null });
      const respostas = lista.length ? await repo.respostasDe(scope, lista.map((l) => l.id)) : [];
      const ultima = new Map<string, RespostaCaixa>();
      for (const r of respostas) {
        const a = ultima.get(r.mensagem_id);
        if (!a || a.enviar_em < r.enviar_em) ultima.set(r.mensagem_id, r);
      }
      return lista.map((l) => ({ ...l, resposta: ultima.get(l.id) ?? null }));
    },

    /**
     * O founder aprova (com o texto que quiser): reserva com as guardas e manda na hora. Devolve a resposta enviada (ou
     * "falhou", com o motivo). Se o envio não chegar a começar, fica agendada e o cron manda.
     */
    async responder(scope: Scope, mensagemId: string, texto: unknown): Promise<RespostaCaixa & { tipo: TipoDaCaixa }> {
      validScope(scope);
      if (!disponivel().disponivel) indisponivel();
      const l = uuid.safeParse(mensagemId).success ? await repo.mensagem(scope, mensagemId) : null;
      if (!l) throw new ErroPublicacao(404, "not_found", "Mensagem não encontrada.");
      if (l.rede !== "instagram") throw new ErroPublicacao(409, "rede_sem_resposta", "Por aqui só dá para responder no Instagram. No LinkedIn, responda pelo app.");
      const r = await reservar(scope, l, texto, "aprovada");
      return { ...((await service.enviar(scope, r.id)) ?? r), tipo: l.tipo };
    },

    /**
     * O founder respondeu à pergunta da Lente: a fala dele vira a resposta, palavra por palavra (as guardas só avisam),
     * e a Lente guarda a pergunta e a resposta na memória. Sem `enviar`, o texto vira o rascunho e a mensagem volta para
     * "classificada" (aprova com o toque de sempre); com `enviar`, sai na hora como resposta aprovada. Devolve a
     * mensagem, a resposta (quando saiu) e os avisos.
     */
    async responderPergunta(scope: Scope, mensagemId: string, resposta: string, enviar = false): Promise<{ mensagem: LinhaCaixa; resposta: (RespostaCaixa & { tipo: TipoDaCaixa }) | null; avisos: string[] }> {
      validScope(scope);
      const dita = resposta.trim();
      if (!dita || dita.length > 2000) throw new ErroPublicacao(400, "resposta_invalida", "Escreva a sua resposta antes de mandar.");
      const l = uuid.safeParse(mensagemId).success ? await repo.mensagem(scope, mensagemId) : null;
      if (!l) throw new ErroPublicacao(404, "not_found", "Mensagem não encontrada.");
      if (l.estado !== "precisa_de_voce" || !l.pergunta_founder) throw new ErroPublicacao(409, "sem_pergunta", "Esta mensagem não tem pergunta para você.");
      if (!deps.comFounder) throw new ErroPublicacao(503, "caixa_indisponivel", "A escrita de respostas está fora do ar agora. Responda do seu jeito.");
      const { m } = await paraLente(scope, l);
      const r = await deps.comFounder(scope, { mensagem: m, pergunta: l.pergunta_founder, resposta: dita });
      if (!r.texto.trim()) throw new ErroPublicacao(502, "sem_texto", "Não consegui escrever a resposta agora. Responda do seu jeito.");
      const comRascunho = await repo.decidir(scope, l.id, "rascunho", r.texto.trim().slice(0, 2200));
      if (!comRascunho) throw new ErroPublicacao(404, "not_found", "Mensagem não encontrada ou já respondida.");
      if (!enviar) return { mensagem: comRascunho, resposta: null, avisos: r.avisos };
      const enviada = await service.responder(scope, l.id, r.texto);
      return { mensagem: (await repo.mensagem(scope, l.id)) ?? comRascunho, resposta: enviada, avisos: r.avisos };
    },

    /** Dispensa, traz de volta ou guarda o rascunho editado. */
    async decidir(scope: Scope, mensagemId: string, acao: "ignorar" | "reabrir" | "rascunho", rascunho: string | null = null): Promise<LinhaCaixa> {
      validScope(scope);
      if (acao === "rascunho" && (rascunho ?? "").length > 2200) throw new ErroPublicacao(400, "resposta_invalida", "O rascunho passou de 2.200 caracteres.");
      const l = uuid.safeParse(mensagemId).success ? await repo.decidir(scope, mensagemId, acao, rascunho) : null;
      if (!l) throw new ErroPublicacao(404, "not_found", "Mensagem não encontrada ou já respondida.");
      return l;
    },

    /**
     * Desfazer: comentário enviado é apagado na rede; resposta automática ainda na espera é cancelada (nada saiu). DM
     * do Instagram não se apaga pela API: 409 com a explicação.
     */
    async desfazer(scope: Scope, respostaId: string): Promise<RespostaCaixa> {
      validScope(scope);
      const r = uuid.safeParse(respostaId).success ? await repo.resposta(scope, respostaId) : null;
      if (!r) throw new ErroPublicacao(404, "not_found", "Resposta não encontrada.");
      if (r.estado === "agendada") {
        const c = await repo.marcar(scope, r.id, "cancelada", null, null);
        // Pode ter começado a sair no meio: lê de novo e segue para o apagar.
        if (c) return c;
      }
      const atual = (await repo.resposta(scope, r.id)) ?? r;
      if (atual.estado === "enviando") throw new ErroPublicacao(409, "enviando", "A resposta está saindo agora. Espere alguns segundos e tente desfazer de novo.");
      if (atual.estado !== "enviada") throw new ErroPublicacao(409, "nao_enviada", "Esta resposta não saiu, então não há o que desfazer.");
      const l = await repo.mensagem(scope, atual.mensagem_id);
      if (!l) throw new ErroPublicacao(404, "not_found", "Mensagem não encontrada.");
      if (l.tipo === "dm") throw new ErroPublicacao(409, "dm_nao_apaga", "O Instagram não deixa apagar DM por aqui. Apague no app, segurando a mensagem.");
      if (!disponivel().disponivel) indisponivel();
      const post = l.zernio_post_id ?? l.post_id_externo;
      if (!atual.id_externo || !post) throw new ErroPublicacao(409, "sem_id", "Não achei a resposta na rede. Apague pelo app.");
      try {
        await deps.zernio.apagarComentario({ postId: post, contaId: l.conta_id, comentarioId: atual.id_externo });
      } catch (e) {
        throw new ErroPublicacao(502, "rede_falhou", motivoDoEnvio(e));
      }
      return (await repo.marcar(scope, atual.id, "desfeita", null, null)) ?? atual;
    },

    // ---------- Envio ----------

    /** Manda uma resposta que venceu a espera (uma vez só: tomar trava). Falha vira "falhou" com o motivo. */
    async enviar(scope: Scope, respostaId: string): Promise<RespostaCaixa | null> {
      const r = await repo.tomar(scope, respostaId);
      if (!r) return null;
      const l = await repo.mensagem(scope, r.mensagem_id);
      const chave = `${r.id}-${r.tentativas}`;
      try {
        if (!l) throw new Error("mensagem sumiu");
        let id: string | null;
        if (l.tipo === "dm") {
          if (!l.conversa_id) throw new Error("dm sem conversa");
          id = await deps.zernio.enviarDM({ conversaId: l.conversa_id, contaId: l.conta_id, texto: r.texto, chave });
        } else {
          const post = l.zernio_post_id ?? l.post_id_externo;
          if (!post) throw new Error("comentário sem post");
          id = await deps.zernio.responderComentario({ postId: post, contaId: l.conta_id, comentarioId: l.id_externo, texto: r.texto, chave });
        }
        return await repo.marcar(scope, r.id, "enviada", id, null);
      } catch (e) {
        console.error(`[caixa] envio recusado: ${e instanceof ErroZernio ? `${e.status} ${e.code ?? "-"}` : e instanceof Error ? e.message : "erro"}`);
        return repo.marcar(scope, r.id, "falhou", null, motivoDoEnvio(e)).catch(() => null);
      }
    },

    /**
     * Cron (de 10 em 10 min): manda as respostas que venceram, fecha as presas em "enviando" e classifica o que ficou
     * sem classe. Nunca lança; devolve só contagens.
     */
    async rodarCron(op: { limite?: number } = {}): Promise<{ enviadas: number; falhas: number; presas: number; classificadas: number }> {
      const res = { enviadas: 0, falhas: 0, presas: 0, classificadas: 0 };
      const limite = op.limite ?? 40;
      const presas = await repo.presas(new Date(agora().getTime() - PRESA_MS).toISOString(), limite).catch(() => []);
      for (const p of presas) {
        const scope = p as Scope;
        const ok = await servidor(scope, () => repo.marcar(scope, p.id, "falhou", null, "Não deu para confirmar se a resposta saiu. Confira no app antes de mandar de novo.")).catch(() => null);
        if (ok) res.presas++;
      }
      if (disponivel().disponivel) {
        for (const d of await repo.devidas(limite).catch(() => [])) {
          const scope = d as Scope;
          const r = await servidor(scope, () => service.enviar(scope, d.id)).catch(() => null);
          if (r?.estado === "enviada") res.enviadas++;
          else if (r) res.falhas++;
        }
      }
      for (const s of await repo.semClasse(new Date(agora().getTime() - SEM_CLASSE_MS).toISOString(), Math.min(limite, 20)).catch(() => [])) {
        const scope = s as Scope;
        const r = await servidor(scope, () => service.classificar(scope, s.id)).catch(() => null);
        if (r?.classe) res.classificadas++;
      }
      return res;
    },
  };
  return service;
}

// ---------- Supabase ----------

function servico(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const linhaCaixa = (d: unknown): LinhaCaixa | null => {
  if (!d || typeof d !== "object") return null;
  const r = d as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.workspace_id !== "string") return null;
  return {
    ...(r as unknown as LinhaCaixa), confianca: r.confianca == null ? null : Number(r.confianca), avisos: lista(r.avisos), memoria_usada: lista(r.memoria_usada),
    pergunta_founder: typeof r.pergunta_founder === "string" ? r.pergunta_founder : null,
  };
};
const linhaResposta = (d: unknown): RespostaCaixa | null =>
  d && typeof d === "object" && typeof (d as { id?: unknown }).id === "string" ? (d as RespostaCaixa) : null;

/** Donos de várias linhas (workspace -> dono), numa leitura. */
async function comDonos<T extends { workspace_id: string }>(c: SupabaseClient, linhas: T[]): Promise<(T & { userId: string; workspaceId: string })[]> {
  if (!linhas.length) return [];
  const ws = [...new Set(linhas.map((l) => l.workspace_id))];
  const { data, error } = await c.from("workspaces").select("id, owner_user_id").in("id", ws);
  if (error) unavailable();
  const dono = new Map(((data ?? []) as { id: string; owner_user_id: string }[]).map((w) => [w.id, w.owner_user_id]));
  return linhas.flatMap((l) => (dono.get(l.workspace_id) ? [{ ...l, userId: dono.get(l.workspace_id)!, workspaceId: l.workspace_id }] : []));
}

export const supabaseCaixaRepository: CaixaRepository = {
  async donosDaConta(contaId) {
    const c = servico();
    const { data, error } = await c.from("redes_conectadas").select("workspace_id").eq("conta_id", contaId).limit(10);
    if (error) unavailable();
    return (await comDonos(c, (data ?? []) as { workspace_id: string }[])).map((d) => ({ workspaceId: d.workspaceId, userId: d.userId }));
  },
  async guardar(scope, mensagens) {
    const c = await serviceFor(scope);
    const { data, error } = await c.rpc("guardar_mensagens_caixa", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_mensagens: mensagens });
    if (error) unavailable();
    return Array.isArray(data) ? (data as { id: string; id_externo: string; nova: boolean }[]) : null;
  },
  async mensagem(scope, id) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("caixa_mensagens").select("*").eq("workspace_id", scope.workspaceId).eq("id", id).maybeSingle();
    if (error) unavailable();
    return linhaCaixa(data);
  },
  async listar(scope, f) {
    const c = await clientFor(scope);
    let q = c.from("caixa_mensagens").select("*").eq("workspace_id", scope.workspaceId);
    if (f.abertas) q = q.in("estado", ["nova", "classificada", "precisa_de_voce"]);
    if (f.antesDe) q = q.lt("recebida_em", f.antesDe);
    const { data, error } = await q.order("recebida_em", { ascending: false }).limit(f.limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => { const l = linhaCaixa(d); return l ? [l] : []; });
  },
  async fio(scope, conversaId, antesDe) {
    const c = await clientFor(scope);
    const msgs = await c.from("caixa_mensagens").select("id, texto, recebida_em").eq("workspace_id", scope.workspaceId).eq("conversa_id", conversaId)
      .lt("recebida_em", antesDe).order("recebida_em", { ascending: false }).limit(6);
    if (msgs.error) unavailable();
    const linhas = (msgs.data ?? []) as { id: string; texto: string; recebida_em: string }[];
    const resp = linhas.length ? await c.from("caixa_respostas").select("texto, enviada_em").eq("workspace_id", scope.workspaceId)
      .in("mensagem_id", linhas.map((l) => l.id)).eq("estado", "enviada") : { data: [], error: null };
    if (resp.error) unavailable();
    return [
      ...linhas.map((l) => ({ de: "pessoa" as const, texto: l.texto, em: l.recebida_em })),
      ...((resp.data ?? []) as { texto: string; enviada_em: string }[]).map((r) => ({ de: "founder" as const, texto: r.texto, em: r.enviada_em })),
    ].sort((a, b) => a.em.localeCompare(b.em)).map(({ de, texto }) => ({ de, texto }));
  },
  async classificar(scope, id, r) {
    const c = await serviceFor(scope);
    const { data, error } = await c.rpc("classificar_mensagem_caixa", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id, p_resultado: r });
    if (error) unavailable();
    return linhaCaixa(data);
  },
  async decidir(scope, id, acao, rascunho) {
    const c = await serviceFor(scope);
    const { data, error } = await c.rpc("decidir_mensagem_caixa", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id, p_acao: acao, p_rascunho: rascunho });
    if (error) unavailable();
    return linhaCaixa(data);
  },
  async reservar(scope, d) {
    const c = await serviceFor(scope);
    const { data, error } = await c.rpc("reservar_resposta_caixa", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_mensagem_id: d.mensagemId, p_texto: d.texto, p_texto_hash: d.hash,
      p_origem: d.origem, p_enviar_em: d.enviarEm, p_limite_hora: d.limiteHora, p_limite_dia: d.limiteDia,
    });
    if (error) unavailable();
    if (!data || typeof data !== "object") return null;
    const r = data as { status?: StatusReserva; resposta?: unknown };
    return { status: r.status ?? "nao_encontrada", resposta: linhaResposta(r.resposta) ?? undefined };
  },
  async tomar(scope, id) {
    const c = await serviceFor(scope);
    const { data, error } = await c.rpc("tomar_resposta_caixa", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id });
    if (error) unavailable();
    return linhaResposta(data);
  },
  async marcar(scope, id, estado, idExterno, motivo) {
    const c = await serviceFor(scope);
    const { data, error } = await c.rpc("marcar_resposta_caixa", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id, p_estado: estado, p_id_externo: idExterno, p_motivo: motivo });
    if (error) unavailable();
    return linhaResposta(data);
  },
  async resposta(scope, id) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("caixa_respostas").select("*").eq("workspace_id", scope.workspaceId).eq("id", id).maybeSingle();
    if (error) unavailable();
    return linhaResposta(data);
  },
  async respostasDe(scope, ids) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("caixa_respostas").select("*").eq("workspace_id", scope.workspaceId).in("mensagem_id", ids);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => { const r = linhaResposta(d); return r ? [r] : []; });
  },
  async recentes(scope, contaId, n) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("caixa_respostas").select("texto").eq("workspace_id", scope.workspaceId).eq("conta_id", contaId)
      .in("estado", ["agendada", "enviando", "enviada"]).order("criado_em", { ascending: false }).limit(n);
    if (error) unavailable();
    return ((data ?? []) as { texto: string }[]).map((r) => r.texto);
  },
  async publicacao(scope, id) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("publicacoes").select("analise_id, post_id, publicado_em").eq("workspace_id", scope.workspaceId).eq("id", id).maybeSingle();
    if (error) unavailable();
    return (data as { analise_id: string; post_id: string; publicado_em: string | null } | null) ?? null;
  },
  async contasDoInstagram(scope) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("redes_conectadas").select("conta_id").eq("workspace_id", scope.workspaceId).eq("rede", "instagram");
    if (error) unavailable();
    return ((data ?? []) as { conta_id: string }[]).map((r) => r.conta_id);
  },
  async devidas(limite) {
    const c = servico();
    const { data, error } = await c.from("caixa_respostas").select("id, workspace_id").eq("estado", "agendada")
      .lte("enviar_em", new Date().toISOString()).order("enviar_em", { ascending: true }).limit(limite);
    if (error) unavailable();
    return (await comDonos(c, (data ?? []) as { id: string; workspace_id: string }[])).map((d) => ({ id: d.id, workspaceId: d.workspaceId, userId: d.userId }));
  },
  async presas(antesDe, limite) {
    const c = servico();
    const { data, error } = await c.from("caixa_respostas").select("id, workspace_id").eq("estado", "enviando").lt("atualizado_em", antesDe).limit(limite);
    if (error) unavailable();
    return (await comDonos(c, (data ?? []) as { id: string; workspace_id: string }[])).map((d) => ({ id: d.id, workspaceId: d.workspaceId, userId: d.userId }));
  },
  async semClasse(antesDe, limite) {
    const c = servico();
    const { data, error } = await c.from("caixa_mensagens").select("id, workspace_id").eq("estado", "nova").lt("criado_em", antesDe)
      .order("criado_em", { ascending: true }).limit(limite);
    if (error) unavailable();
    return (await comDonos(c, (data ?? []) as { id: string; workspace_id: string }[])).map((d) => ({ id: d.id, workspaceId: d.workspaceId, userId: d.userId }));
  },
  async marcarSituacao(contaId, situacao, motivo) {
    const { data, error } = await servico().rpc("marcar_situacao_da_rede", { p_conta_id: contaId, p_situacao: situacao, p_motivo: motivo });
    if (error) unavailable();
    return typeof data === "number" ? data : 0;
  },
};

/** Nicho e resumo do negócio da pauta do post (ou da última pauta), o gancho e a legenda do Instagram do post. */
async function contextoPadrao(scope: Scope, pub: { analise_id: string; post_id: string } | null) {
  let analiseId = pub?.analise_id ?? null;
  if (!analiseId) {
    const c = await clientFor(scope);
    const { data } = await c.from("lotes_gerados").select("analise_id").eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(1).maybeSingle();
    analiseId = (data as { analise_id?: string } | null)?.analise_id ?? null;
  }
  const a = analiseId ? await store.buscarAnalise(analiseId).catch(() => null) : null;
  const post = pub && a ? a.posts.find((p) => p.id === pub.post_id) : null;
  return { nicho: a?.nicho ?? null, marca: a?.resumo_negocio ?? null, gancho: post?.gancho ?? null, legenda: post?.legendas?.instagram || null };
}

const service = createCaixaService(supabaseCaixaRepository, {
  zernio: zernioApi,
  responder: async (scope, m, op) => (await import("@/lib/respostas")).responderMensagem(scope, m, op),
  contexto: contextoPadrao,
  comFounder: async (scope, e) => {
    const ctx = await contextoPadrao(scope, null).catch(() => null);
    return (await import("@/lib/respostas")).responderComFounder(scope, e, { nicho: ctx?.nicho ?? null, marca: ctx?.marca ?? null });
  },
  // O alerta é do Ocre; falha dele não para a caixa.
  primeiraHora: async (workspaceId, publicacaoId) => (await import("@/lib/alertas/primeira-hora")).avaliarPrimeiraHora(workspaceId, publicacaoId).catch(() => undefined),
  // Onda C: import dinâmico (o envio do material importa este arquivo).
  aoClassificar: async (scope, l, classe) => (await import("./material-banco")).depoisDeClassificarMaterial(scope, l, classe),
});

export const receberEventoDaCaixa = service.receberEvento.bind(service);
export const classificarDaCaixa = service.classificar.bind(service);
export const sincronizarCaixa = service.sincronizar.bind(service);
export const listarCaixa = service.listar.bind(service);
export const responderNaCaixa = service.responder.bind(service);
export const decidirNaCaixa = service.decidir.bind(service);
export const responderPerguntaDaCaixa = service.responderPergunta.bind(service);
export const desfazerResposta = service.desfazer.bind(service);
export const enviarRespostaDaCaixa = service.enviar.bind(service);
export const rodarCronDaCaixa = service.rodarCron.bind(service);
