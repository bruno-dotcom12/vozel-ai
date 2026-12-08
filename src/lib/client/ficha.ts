// Ficha fixa do founder no navegador (Rodada 10): ler e gravar em /api/conta/ficha, com os erros da conta em português.
import type { FichaFounder } from "@/lib/memoria/ficha";
import { pedirConta } from "./conta";

export async function lerFicha(): Promise<FichaFounder | null> {
  const r = await pedirConta<{ ficha: FichaFounder | null }>("/api/conta/ficha");
  return r.ficha ?? null;
}

export async function salvarFicha(ficha: { nome: string; ano_inicio: number | null; origem: string }): Promise<FichaFounder> {
  const r = await pedirConta<{ ficha: FichaFounder }>("/api/conta/ficha", { method: "PUT", body: JSON.stringify(ficha) });
  return r.ficha;
}
