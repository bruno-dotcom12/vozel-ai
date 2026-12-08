// Reunião de sexta no servidor (Rodada 8, onda D): monta as 3 frases de cada conta com os números dela (montarReuniao,
// sem IA), o Haiku reescreve em português natural com checagem (redigirReuniao), manda o e-mail e guarda o conteúdo
// para a aba Resultados. O cron de hora em hora chama rodarReuniaoSexta: só age na sexta, a partir das 16h de Brasília,
// uma vez por conta e semana (trava reunioes_sexta, migração 202610010085). Nada sai sem AVISOS_ENABLED=1.
import type { Scope } from "@/lib/assinatura/contrato";
import { montarEmailReuniao } from "@/lib/email/avisos";
import type { EmailParaEnviar } from "@/lib/semanal/resend";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor } from "@/lib/workspace/repository";
import { montarEmpurrao, montarReuniao, reuniaoParaMostrar, semanaDaReuniao, tipoDaReuniao, type EntradaReuniao, type ReuniaoSexta } from "./sexta";
import { redigirReuniao } from "./redacao";
import { ESPERANDO_FOUNDER } from "@/lib/alertas/primeira-hora";

/** Sexta-feira, a partir das 16h em Brasília. */
export const DIA_REUNIAO = 5;
export const HORA_REUNIAO = 16;
/** Contas por execução do cron (cada uma lê os números e faz 1 chamada curta ao Haiku). */
export const CONTAS_POR_EXECUCAO = 10;

export type ResultadoReuniao = { status: "enviado"; emailId: string } | { status: "pulado"; motivo: string } | { status: "falhou"; erro: string };

export interface DependenciasReuniao {
  disponivel(): boolean;
  contas(): Promise<string[]>;
  ligada(workspaceId: string): Promise<boolean>;
  dono(workspaceId: string): Promise<{ userId: string; email: string } | null>;
  reservar(workspaceId: string, semana: string): Promise<boolean>;
  concluir(workspaceId: string, semana: string, r: { status: "enviado" | "falhou" | "sem_email"; conteudo?: ReuniaoSexta | null; emailId?: string | null; erro?: string | null }): Promise<void>;
  /** Os números da conta (rodando como o servidor para ela). */
  entrada(scope: Scope): Promise<Omit<EntradaReuniao, "agora"> & { marca: string; nome: string | null }>;
  redigir(r: ReuniaoSexta): Promise<ReuniaoSexta>;
  links(workspaceId: string): { linkResultados: string; linkPauta: string; linkCaixa: string; linkRitmo?: string; linkDescadastro: string; linkPreferencias: string; cabecalhos: Record<string, string> };
  enviar(e: EmailParaEnviar): Promise<string>;
  comoServidor<T>(scope: Scope, fn: () => Promise<T>): Promise<T>;
  agora?: () => Date;
}

/** Dia da semana (0 = domingo) e hora em Brasília. */
function emBrasilia(agora: Date): { dia: number; hora: number } {
  const l = new Date(agora.getTime() - 3 * 3600e3);
  return { dia: l.getUTCDay(), hora: l.getUTCHours() };
}

export function createReuniaoService(d: DependenciasReuniao) {
  const agora = () => d.agora?.() ?? new Date();

  /** Monta e manda a reunião de uma conta. forcar (admin): sem trava nem dia, para testar. Nunca lança. */
  async function processarConta(workspaceId: string, op: { forcar?: boolean } = {}): Promise<ResultadoReuniao> {
    const quando = agora();
    const semana = semanaDaReuniao(quando);
    let conteudo: ReuniaoSexta | null = null;
    let reservada = false;
    try {
      const dono = await d.dono(workspaceId);
      if (!dono) return { status: "pulado", motivo: "conta sem e-mail do dono" };
      const scope = { userId: dono.userId, workspaceId } as Scope;
      const { marca, nome, ...entrada } = await d.comoServidor(scope, () => d.entrada(scope));
      // Decisão do Bruno (01/10): semana sem post publicado vira empurrão (peças prontas, sem IA); sem peça pronta
      // também, não sai nada. Decidido antes da trava: a conta que não recebe nada não ganha linha no banco.
      const tipo = tipoDaReuniao({ ...entrada, agora: quando });
      if (tipo === "nada") return { status: "pulado", motivo: "sem post na semana e sem peça pronta" };
      if (!op.forcar && !(await d.reservar(workspaceId, semana))) return { status: "pulado", motivo: "já enviada ou tentada nesta semana" };
      reservada = !op.forcar;
      conteudo = tipo === "empurrao"
        ? montarEmpurrao({ ...entrada, agora: quando })!
        : await d.comoServidor(scope, () => d.redigir(montarReuniao({ ...entrada, agora: quando })));
      const l = d.links(workspaceId);
      const email = montarEmailReuniao(conteudo, { nome, marca, ...l });
      const emailId = await d.enviar({
        para: dono.email, assunto: email.assunto, html: email.html, texto: email.texto, cabecalhos: l.cabecalhos,
        idempotencia: `reuniao-${workspaceId}-${semana}${op.forcar ? `-${quando.getTime()}` : ""}`,
      });
      if (!op.forcar) await d.concluir(workspaceId, semana, { status: "enviado", conteudo, emailId });
      return { status: "enviado", emailId };
    } catch (e) {
      const erro = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : "erro";
      console.error(`[reuniao] ${workspaceId.slice(0, 8)} falhou: ${e instanceof Error ? e.name : "erro"}`);
      if (reservada) await d.concluir(workspaceId, semana, { status: "falhou", conteudo, erro }).catch(() => undefined);
      return { status: "falhou", erro };
    }
  }

  return {
    processarConta,
    /** Uma execução do cron: na sexta a partir das 16h (Brasília), as contas com a reunião ligada. */
    async rodar(): Promise<{ processadas: { workspaceId: string; resultado: ResultadoReuniao }[]; motivo?: string }> {
      if (!d.disponivel()) return { processadas: [], motivo: "avisos por e-mail desligados" };
      const { dia, hora } = emBrasilia(agora());
      if (dia !== DIA_REUNIAO || hora < HORA_REUNIAO) return { processadas: [], motivo: "fora da hora da reunião" };
      const processadas: { workspaceId: string; resultado: ResultadoReuniao }[] = [];
      for (const ws of await d.contas()) {
        if (processadas.filter((p) => p.resultado.status !== "pulado").length >= CONTAS_POR_EXECUCAO) break;
        if (!(await d.ligada(ws).catch(() => true))) continue;
        processadas.push({ workspaceId: ws, resultado: await processarConta(ws) });
      }
      return { processadas };
    },
  };
}

// ---------- Produção ----------

/**
 * O que espera o founder agora: posts da última pauta sem decisão da conta (decisoes_posts, a mesma fonte do Hoje e do
 * Calendário; antes vinha das decisões por domínio, e a reunião dizia 5 quando o Hoje mostrava 6) e as mensagens que
 * esperam resposta em Conversas.
 */
async function pendentesDaConta(scope: Scope, ultima?: import("@/lib/types").Analise | null): Promise<{ posts: number; mensagens: number }> {
  const c = await clientFor(scope);
  let pauta = ultima;
  if (pauta === undefined) {
    const { data: lote } = await c.from("lotes_gerados").select("analise_id").eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(1).maybeSingle();
    const { store } = await import("@/lib/store");
    pauta = lote ? await store.buscarAnalise((lote as { analise_id: string }).analise_id).catch(() => null) : null;
  }
  const [decisoes, esperando] = await Promise.all([
    pauta
      ? c.from("decisoes_posts").select("post_id").eq("workspace_id", scope.workspaceId).eq("analise_id", pauta.id).eq("tipo", "post").limit(500)
      : Promise.resolve({ data: [] as { post_id: string }[] }),
    c.from("caixa_mensagens").select("id", { count: "exact", head: true }).eq("workspace_id", scope.workspaceId).in("estado", ESPERANDO_FOUNDER).or("classe.is.null,classe.neq.spam"),
  ]);
  const decididos = new Set(((decisoes.data ?? []) as { post_id: string }[]).map((d) => d.post_id));
  return { posts: pauta ? pauta.posts.filter((p) => !decididos.has(p.id)).length : 0, mensagens: esperando.count ?? 0 };
}

/**
 * Rodada 9: a sugestão de frequência do bloco de 4 semanas, com as peças publicadas (leitura de Resultados), a
 * primeira pauta da conta, o degrau escolhido e a última troca de degrau (troca_frequencia, gravada ao salvar o
 * contexto), para "uma mudança por vez".
 */
async function ajusteDaConta(scope: Scope, posts: import("@/lib/resultados/contrato").PostResultado[], pref: import("@/lib/motor/contrato").Preferencias | null) {
  const { ajusteDeFrequencia } = await import("./frequencia");
  const c = await clientFor(scope);
  const { data: primeira } = await c.from("lotes_gerados").select("criado_em").eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: true }).limit(1).maybeSingle();
  if (!primeira) return null;
  const desde = Date.now() - 8 * 7 * 86_400_000;
  const recentes = posts.filter((p) => p.publicado_em && Date.parse(p.publicado_em) > desde);
  const redes = [...new Set(recentes.map((p) => p.rede).filter((r): r is NonNullable<typeof r> => !!r))];
  return ajusteDeFrequencia({
    agora: new Date(),
    frequencia: pref?.frequencia_escolhida ?? "constante",
    conta_desde: (primeira as { criado_em: string }).criado_em,
    redes: redes.length ? redes : ["instagram"],
    grava_video: pref?.grava_video ?? null,
    ultima_mudanca: pref?.troca_frequencia ?? null,
    pecas: recentes.map((p) => ({
      // O roteiro publicado (Reel) tem o id "<pauta>-v<n>"; o resto é peça estática.
      publicado_em: p.publicado_em!, formato: /-v\d+$/.test(p.post_id) ? "video" : (p.formato ?? "carrossel"),
      alcance: p.numeros.alcance, salvamentos: p.numeros.salvamentos, envios: p.numeros.compartilhamentos, conversas: p.numeros.comentarios,
    })),
  });
}

async function entradaReal(scope: Scope) {
  const [{ montarResultados }, { lerMetricasPublicadas }, { store }, { historicoDaMarca }, aprend, { PESO_SINAL }, { nomeConfiavel }, { carregarContexto }, { preferenciasSchema }] = await Promise.all([
    import("@/lib/resultados"), import("@/lib/publicacao/metricas"), import("@/lib/store"), import("@/lib/engine"),
    import("@/lib/motor/aprendizados"), import("@/lib/resultados/contrato"), import("@/lib/semanal"), import("@/lib/workspace/contexto"),
    import("@/lib/motor/contrato"),
  ]);
  // Com sessão (a aba Resultados), pelo RLS; dentro de comoServidor (o cron), clientFor já é o do servidor.
  const c = await clientFor(scope);
  const [res, metricas, lote] = await Promise.all([
    montarResultados(scope),
    lerMetricasPublicadas(scope).catch(() => []),
    c.from("lotes_gerados").select("analise_id").eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const ultima = lote.data ? await store.buscarAnalise((lote.data as { analise_id: string }).analise_id).catch(() => null) : null;
  // Os números novos da Forja (skip rate, retenção, leitura parcial), quando a leitura já os tiver.
  const extras = new Map(metricas.map((m) => {
    const x = m as typeof m & { skip_rate?: number | null; retencao_aprox?: number | null; parcial?: boolean | null };
    return [`${m.analise_id}|${m.post_id}`, { skip_rate: x.skip_rate ?? null, retencao_aprox: x.retencao_aprox ?? null, parcial: x.parcial === true }] as const;
  }));
  // O mesmo cálculo que o motor faz para escolher a próxima pauta (historicoDaMarca + desempenhoDosPosts).
  let aprendizado: import("@/lib/motor/aprendizados").AprendizadosCalculados | null = null;
  if (ultima) {
    const hist = await historicoDaMarca(ultima.brand);
    const sinais = res.sinais.filter((s) => s.post_id).map((s) => ({ post_id: s.post_id!, peso: PESO_SINAL[s.tipo] }));
    aprendizado = aprend.calcularAprendizados(aprend.desempenhoDosPosts(hist.resultados, hist.postsAnteriores, hist.calendarioAnterior, sinais));
  }
  const pendentes = await pendentesDaConta(scope, ultima);
  const pref = preferenciasSchema.safeParse((await carregarContexto(scope).catch(() => ({ dados: null }))).dados);
  const ajuste = await ajusteDaConta(scope, res.posts, pref.success ? pref.data : null).catch(() => null);
  return {
    posts: res.posts,
    sinais: res.sinais,
    extras,
    aprendizado,
    pendentes,
    ajuste,
    marca: ultima?.brand.nome ?? "sua marca",
    nome: pref.success && ultima ? nomeConfiavel(pref.data, ultima.brand) : null,
  };
}

let servico: ReturnType<typeof createReuniaoService> | null = null;
async function producao() {
  if (servico) return servico;
  const comum = await import("@/lib/alertas/comum");
  const { appOrigin } = await import("@/lib/assinatura/config");
  const { provedorConfigurado } = await import("@/lib/llm");
  servico = createReuniaoService({
    disponivel: () => comum.avisosDisponiveis().disponivel,
    async contas() {
      const { data } = await comum.admin().from("lotes_gerados").select("workspace_id").order("criado_em", { ascending: false }).limit(5000);
      return [...new Set(((data ?? []) as { workspace_id: string }[]).map((l) => l.workspace_id))];
    },
    ligada: async (ws) => (await comum.avisosDaConta(ws)).reuniao,
    dono: comum.donoDaConta,
    async reservar(ws, semana) {
      const { data, error } = await comum.admin().rpc("reservar_reuniao_sexta", { p_workspace_id: ws, p_semana: semana });
      return !error && data === true;
    },
    async concluir(ws, semana, r) {
      await comum.admin().rpc("concluir_reuniao_sexta", { p_workspace_id: ws, p_semana: semana, p_status: r.status, p_conteudo: r.conteudo ?? null, p_email_id: r.emailId ?? null, p_erro: r.erro ?? null });
    },
    entrada: entradaReal,
    redigir: async (r) => (await redigirReuniao(r, provedorConfigurado("rapido"))).reuniao,
    links(ws) {
      const origem = appOrigin();
      return { ...comum.linksDoAviso(ws, "reuniao"), linkResultados: `${origem}/app?aba=resultados`, linkPauta: `${origem}/app`, linkCaixa: `${origem}/app?aba=conversas`, linkRitmo: `${origem}/app?aba=memoria#ritmo` };
    },
    enviar: comum.enviarPadrao,
    comoServidor: async (scope, fn) => (await import("@/lib/workspace/servidor")).comoServidor(scope, fn),
  });
  return servico;
}

export async function rodarReuniaoSexta() {
  return (await producao()).rodar();
}

export async function processarReuniaoDaConta(workspaceId: string, op: { forcar?: boolean } = {}) {
  return (await producao()).processarConta(workspaceId, op);
}

/**
 * Para a aba Resultados: a reunião desta semana ou da última que saiu (com a sessão, pelo RLS). Sem nenhuma guardada,
 * a desta semana montada agora, sem IA e sem e-mail (prévia, custo zero).
 */
export async function reuniaoDaConta(scope: Scope): Promise<{ reuniao: ReuniaoSexta | null; enviada_em: string | null; previa: boolean }> {
  validScope(scope);
  const client = await clientFor(scope);
  const { data } = await client.from("reunioes_sexta").select("conteudo, status, atualizado_em").eq("workspace_id", scope.workspaceId)
    .not("conteudo", "is", null).order("semana", { ascending: false }).limit(1).maybeSingle();
  const guardada = data as { conteudo: ReuniaoSexta; status: string; atualizado_em: string } | null;
  if (guardada?.conteudo) {
    // "Precisa de você" é calculado na hora, não o número guardado no envio (Rodada 8.1). O empurrão é refeito com a
    // contagem de agora; sem peça pronta, não há o que mostrar. As guardadas antes do empurrão não têm tipo: reunião.
    const pendentes = await pendentesDaConta(scope);
    const enviada_em = guardada.status === "enviado" ? guardada.atualizado_em : null;
    return { reuniao: reuniaoParaMostrar(guardada.conteudo, pendentes, new Date()), enviada_em, previa: false };
  }
  const agora = new Date();
  const { posts, sinais, extras, aprendizado, pendentes, ajuste } = await entradaReal(scope);
  const entrada = { posts, sinais, extras, aprendizado, pendentes, ajuste };
  const tipo = tipoDaReuniao({ ...entrada, agora });
  const reuniao = tipo === "reuniao" ? montarReuniao({ ...entrada, agora }) : tipo === "empurrao" ? montarEmpurrao({ ...entrada, agora }) : null;
  return { reuniao, enviada_em: null, previa: true };
}
