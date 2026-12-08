// Rodada 17, Fase 2 (Vitral): as histórias que ficaram fora dos posts. O motor guarda a segunda causa de cada pauta em
// `outra_historia` (uma história por post); aqui o founder as lê e decide: virar post na pauta nova ou descartar.
// Formato da rota, combinado com a Forja (06/10):
//   GET  /api/conta/historias → { historias: [{ id, texto }] } (as mesmas que o motor lê, sem as descartadas e as usadas)
//   POST /api/conta/historias { id, acao: "descartar" } → { ok: true } (guardado: o motor também deixa de usar)
// A pauta nova leva a escolhida em `historia_pedida` (preferências do POST /api/analyze).
import { pedirConta } from "./conta";

export interface HistoriaGuardada {
  id: string;
  texto: string;
}

/** Até quantas a tela mostra de uma vez (o motor guarda poucas). */
export const MAX_HISTORIAS_NA_TELA = 6;

export async function listarHistorias(): Promise<HistoriaGuardada[]> {
  const d = await pedirConta<{ historias?: unknown }>("/api/conta/historias");
  const itens = Array.isArray(d?.historias) ? d.historias : [];
  return itens
    .flatMap((h): HistoriaGuardada[] => {
      const o = (h ?? {}) as { id?: unknown; texto?: unknown };
      const texto = typeof o.texto === "string" ? o.texto.trim() : "";
      return typeof o.id === "string" && o.id && texto ? [{ id: o.id, texto }] : [];
    })
    .slice(0, MAX_HISTORIAS_NA_TELA);
}

export async function descartarHistoria(id: string): Promise<void> {
  await pedirConta("/api/conta/historias", { method: "POST", body: JSON.stringify({ id, acao: "descartar" }) });
}
