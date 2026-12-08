// Livro de custos da IA (tabela custos_ia, migração 202610010070): uma linha por chamada de IA, com a conta (ou o
// e-mail e o site da análise avulsa), a ação, o modelo, os tokens e o custo em dólar pelo custo.ts. A gravação vai
// depois da resposta (after) e nunca derruba a chamada: falha só vai para o log. Sem Supabase configurado, não grava.
// Script local (banca, teste de vídeo) grava como prova: sem conta, extras.origem "prova" e tarefa "prova:<script>".
// O /admin lê o resumo pela RPC resumo_custos_ia, com as provas à parte das contas.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";

import { itemDaLinha, type ItemDoLivro } from "./custo";

export interface ContextoCusto {
  workspaceId?: string | null;
  email?: string | null;
  /** Site da análise avulsa (sem conta). */
  url?: string | null;
  /** Rota que originou a chamada ("conta/posts/ajustar", "analyze", "cron/pauta-domingo"). */
  rota?: string;
  /** Ação rotulada por cima da rota (comTarefa). */
  tarefa?: string;
}

export interface LinhaDoLivro {
  workspace_id: string | null;
  email: string | null;
  url: string | null;
  tarefa: string;
  modelo: string;
  entrada: number;
  saida: number;
  extras: Record<string, string | number | boolean>;
  usd: number;
}

/** Ação pela rota: as categorias que o /admin e o modelo de custo usam. */
const CATEGORIAS_DA_ROTA: [RegExp, string][] = [
  [/^(analyze|cron\/pauta-domingo|conta\/pautas)/, "pauta"],
  [/^conta\/(posts|cenas|roteiros)\/ajustar/, "ajuste"],
  [/^conta\/cenas/, "arte"],
  [/^concorrentes/, "pesquisa"],
  [/^conta\/entrevista/, "entrevista"],
  [/^conta\/(memoria|gravacoes)/, "memoria"],
  [/^conta\/rosto/, "fotos"],
  [/^conta\/midias/, "midias"],
  [/^(imagem|conta\/marca)/, "imagem"],
  [/^(conta\/videos|render\/pronto)/, "video"],
  [/^(radar|cron\/radar|admin\/radar)/, "radar"],
  [/^(contexto|materiais|inferir|brand|mockups)/, "onboarding"],
  // Reunião de sexta, primeira hora e perfis-alvo (o que não tiver rótulo próprio).
  [/^cron\/avisos/, "avisos"],
];

/** Ação pelo tipo da chamada, quando não há rota (script, chamada fora de requisição). */
const CATEGORIAS_DO_TIPO: Record<string, string> = {
  pesquisar: "pesquisa",
  rosto: "fotos",
  embeddings: "memoria",
  transcricao: "transcricao",
  imagem: "imagem",
  // Gemini assistindo ao Reel do radar.
  video: "radar",
};

export function categoriaDaRota(rota: string | undefined): string | null {
  if (!rota) return null;
  const r = rota.replace(/^\/?(api\/)?/, "");
  return CATEGORIAS_DA_ROTA.find(([re]) => re.test(r))?.[1] ?? r.split("/").slice(0, 2).join("/").slice(0, 60);
}

/**
 * Ação da linha: o rótulo explícito, senão a rota (a pesquisa feita dentro da pauta conta como pauta), senão o tipo
 * da chamada; sem nada, "sem_rota".
 */
export function tarefaDaLinha(item: Pick<ItemDoLivro, "tipo">, ctx: ContextoCusto | undefined): string {
  return (ctx?.tarefa ?? categoriaDaRota(ctx?.rota) ?? CATEGORIAS_DO_TIPO[item.tipo] ?? "sem_rota").slice(0, 60);
}

/**
 * Linha do livro. `prova` (o nome do script) quando a chamada roda fora do app: a linha fica sem conta, com a tarefa
 * "prova:<script>" e a ação de sempre em extras.acao.
 */
export function linhaDoLivro(item: ItemDoLivro, ctx: ContextoCusto | undefined, prova: string | null = null): LinhaDoLivro {
  if (prova) {
    const normal = linhaDoLivro(item, ctx);
    return { ...normal, workspace_id: null, email: null, url: null, tarefa: `prova:${prova}`.slice(0, 60), extras: { ...normal.extras, origem: "prova", acao: normal.tarefa } };
  }
  return {
    workspace_id: ctx?.workspaceId ?? null,
    email: ctx?.email?.trim().toLowerCase().slice(0, 320) || null,
    url: ctx?.url?.slice(0, 300) || null,
    tarefa: tarefaDaLinha(item, ctx),
    modelo: item.modelo.slice(0, 100),
    entrada: Math.max(0, Math.round(item.entrada)),
    saida: Math.max(0, Math.round(item.saida)),
    extras: {
      tipo: item.tipo,
      ...(ctx?.rota ? { rota: ctx.rota.slice(0, 80) } : {}),
      ...item.extras,
      ...(item.desconhecido ? { desconhecido: true } : {}),
    },
    usd: Math.round(item.dolares * 1e6) / 1e6,
  };
}

export type Gravador = (linhas: LinhaDoLivro[]) => Promise<void>;

let cliente: SupabaseClient | null = null;

/** O livro grava sempre, menos nos testes e com CUSTOS_IA_DESLIGADO=1. */
export function livroLigado(env: Record<string, string | undefined> = process.env): boolean {
  return !env.VITEST && env.CUSTOS_IA_DESLIGADO !== "1";
}

/**
 * Nome da prova quando a chamada roda fora do app (o Next define NEXT_RUNTIME no servidor): o script que está rodando
 * ("banca-video"). Dentro do app: null. Decisão do Bruno (01/10): o custo das provas fica no livro, à parte das contas.
 */
export function provaAtual(env: Record<string, string | undefined> = { NEXT_RUNTIME: process.env.NEXT_RUNTIME }, argv: string[] = process.argv): string | null {
  if (env.NEXT_RUNTIME) return null;
  const script = (argv[1] ?? "").split(/[\\/]/).pop()?.replace(/\.[cm]?[jt]sx?$/, "").replace(/[^\w.-]/g, "").slice(0, 50);
  return script || "script";
}

/** Grava pela RPC registrar_custos_ia (service role). Desligado ou sem Supabase: null, não grava. */
function gravadorPadrao(): Gravador | null {
  if (!livroLigado()) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  cliente ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const c = cliente;
  return async (linhas) => {
    if (Date.now() < livroAusenteAte) return;
    const { error } = await c.rpc("registrar_custos_ia", { p_itens: linhas });
    if (!error) return;
    // Migração ainda não aplicada neste banco: para de tentar por 10 minutos (uma linha de log, não uma por chamada).
    if (error.code === "PGRST202") livroAusenteAte = Date.now() + 10 * 60_000;
    throw new Error(error.code ?? "rpc");
  };
}

let livroAusenteAte = 0;

let gravadorDefinido: Gravador | null | undefined;

/** Troca o gravador (testes); null desliga, undefined volta ao padrão. */
export function definirGravadorDoLivro(g: Gravador | null | undefined): void {
  gravadorDefinido = g;
}

/** Registra a linha de uso no livro, depois da resposta. Linha que não é de uso é ignorada. */
export function registrarNoLivro(linha: string, ctx: ContextoCusto | undefined): void {
  const item = itemDaLinha(linha);
  if (!item) return;
  const gravar = gravadorDefinido === undefined ? gravadorPadrao() : gravadorDefinido;
  if (!gravar) return;
  const registro = linhaDoLivro(item, ctx, provaAtual());
  const tarefa = () => gravar([registro]).catch((e: unknown) => {
    console.error(`[custos] não gravou ${registro.tarefa} ${registro.modelo}: ${e instanceof Error ? e.message : "erro"}`);
  });
  // Fora de uma requisição (script, teste), after lança: grava na hora, sem esperar.
  try {
    after(tarefa);
  } catch {
    void tarefa();
  }
}
