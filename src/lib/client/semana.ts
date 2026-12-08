// O placar e a reunião de sexta no navegador (Rodada 8, onda D). As leituras são da Forja (métricas por publicação) e
// do Ocre (a reunião pronta); o cálculo dos quatro números é o mesmo da reunião (placarSemanal, puro).
import type { ReuniaoSexta } from "@/lib/reuniao/sexta";
import type { MetricaParaPlacar } from "@/lib/reuniao/placar";
import { pedirConta } from "./conta";

/** Uma publicação com a leitura mais madura (GET /api/conta/publicacoes/metricas). */
export interface MetricaPublicada extends MetricaParaPlacar {
  publicacao_id: string;
  analise_id: string;
  post_id: string;
  link: string | null;
  janela: "24h" | "72h" | "7d" | null;
}

export async function lerMetricasPublicadas(): Promise<MetricaPublicada[]> {
  const r = await pedirConta<{ metricas?: MetricaPublicada[] }>("/api/conta/publicacoes/metricas");
  return Array.isArray(r.metricas) ? r.metricas : [];
}

export async function lerReuniao(): Promise<{ reuniao: ReuniaoSexta | null; enviada_em: string | null }> {
  const r = await pedirConta<{ reuniao?: ReuniaoSexta | null; enviada_em?: string | null }>("/api/conta/reuniao");
  return { reuniao: r.reuniao ?? null, enviada_em: r.enviada_em ?? null };
}
