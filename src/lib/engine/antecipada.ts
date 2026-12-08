// Primeira pauta antecipada (otimização 2): a pauta começa nos Exemplos do onboarding, antes do clique em "Gerar", e só
// entra na conta quando o clique confirma. Aqui ficam o freio das antecipadas (para o descarte não virar pauta de graça
// sem limite) e a confirmação: o uso, o registro do lote e a memória usada, uma vez só por pauta.
import type { Analise } from "@/lib/types";

/** Antecipadas por ip e domínio numa janela: o onboarding descarta no máximo 2 e usa a terceira (MAX_DESCARTES + 1). */
export const MAX_ANTECIPADAS = 3;
export const JANELA_ANTECIPADAS_MS = 15 * 60_000;

/** Freio em memória do servidor (aproximado entre instâncias): devolve se esta antecipada pode rodar e a registra. */
export function criarFreioAntecipadas(agora: () => number = Date.now) {
  const vistas = new Map<string, number[]>();
  return (chave: string): boolean => {
    const t = agora();
    const recentes = (vistas.get(chave) ?? []).filter((x) => t - x < JANELA_ANTECIPADAS_MS);
    if (recentes.length >= MAX_ANTECIPADAS) {
      vistas.set(chave, recentes);
      return false;
    }
    vistas.set(chave, [...recentes, t]);
    if (vistas.size > 5000) vistas.delete(vistas.keys().next().value!);
    return true;
  };
}

export const freioAntecipadas = criarFreioAntecipadas();

export interface DependenciasConfirmar {
  buscarAnalise: (id: string) => Promise<Analise | null>;
  contarUso: (chave: string) => Promise<number>;
  registrarUso: (chave: string, url: string) => Promise<void>;
  /** A conta de quem confirma, quando há sessão (a memória só é marcada quando a pauta é da marca declarada dela). */
  conta?: {
    ehDaMarca: (dominio: string) => boolean;
    registrarLote: (analiseId: string, info: { controle: boolean; regras: number; exemplos: number }) => Promise<void>;
    marcarUsados: (ids: string[]) => Promise<void>;
  } | null;
  /** Espera entre as procuras da pauta (padrão: setTimeout). Nos testes, sem relógio. */
  esperar?: (ms: number) => Promise<void>;
}

/**
 * Auditoria final (B1): a confirmação pode chegar antes de a pauta ser gravada (a gravação é o último passo da pauta).
 * Antes do 404, o servidor espera e procura de novo: 3 s e depois 6 s.
 */
export const ESPERAS_CONFIRMAR_MS = [3000, 6000];

export type ResultadoConfirmar = { status: "confirmada" | "ja_confirmada" } | { status: "nao_encontrada" };

/**
 * Confirma a pauta antecipada: registra o lote na conta (grupo normal), conta no uso (os mesmos identificadores do
 * pedido: ip e e-mail) e marca a memória que os posts usaram. Idempotente: uma marca por pauta ("pauta:<id>") segura a
 * segunda confirmação.
 * Rodada 20: com sessão, a pauta de outro site que não a marca da conta também entra na conta (é paga em créditos), mas
 * a memória só é marcada na marca da conta. O lote vem antes da marca de confirmada e a falha dele sobe: a tela tenta
 * de novo e a nova tentativa registra; numa pauta já confirmada, o registro repetido não muda nada (o banco ignora) e
 * conserta o lote que uma falha antiga deixou de fora.
 */
export async function confirmarPauta(analiseId: string, identificadores: string[], deps: DependenciasConfirmar): Promise<ResultadoConfirmar> {
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let a = await deps.buscarAnalise(analiseId).catch(() => null);
  for (const ms of ESPERAS_CONFIRMAR_MS) {
    if (a) break;
    await esperar(ms);
    a = await deps.buscarAnalise(analiseId).catch(() => null);
  }
  if (!a || a.id !== analiseId) return { status: "nao_encontrada" };
  const marca = `pauta:${analiseId}`;
  const jaConfirmada = (await deps.contarUso(marca).catch(() => 0)) > 0;
  if (deps.conta) await deps.conta.registrarLote(a.id, { controle: false, regras: a.antecipada?.regras ?? 0, exemplos: a.antecipada?.exemplos ?? 0 });
  if (jaConfirmada) return { status: "ja_confirmada" };
  await deps.registrarUso(marca, a.brand.url);
  await Promise.all(identificadores.map((k) => deps.registrarUso(k, a.brand.url).catch(() => undefined)));
  if (deps.conta?.ehDaMarca(a.brand.dominio)) {
    const usados = [...new Set(a.posts.flatMap((p) => p.memoria_usada ?? []))];
    if (usados.length) {
      await deps.conta.marcarUsados(usados).catch((e: unknown) => console.error(`[analyze] confirmação não marcou a memória: ${e instanceof Error ? e.name : "erro"}`));
    }
  }
  return { status: "confirmada" };
}
