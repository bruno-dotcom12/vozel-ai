// Horário do nicho: em que dia da semana e hora (Brasília) os virais do radar foram publicados. É a segunda camada
// do melhor horário: antes dela, o do próprio público (Zernio, com 8 posts ou mais); depois, as janelas fixas.
import type { Nicho, Rede } from "@/lib/types";
import { buscarVirais } from "./consultas";
import type { ViralRadar } from "./contrato";

export interface HorarioDoNicho {
  /** 0 = domingo ... 6 = sábado (como Date.getUTCDay no horário de Brasília). */
  dia: number;
  /** HH:00 no horário de Brasília. */
  hora: string;
  virais: number;
}

/** Virais com data para o horário do nicho valer. Menos que isso, não há padrão (vale a janela fixa). */
export const MINIMO_VIRAIS_HORARIO = 12;
const DESLOCAMENTO_BRASILIA_H = 3;

/**
 * Os horários com mais virais: agrupa por dia da semana e hora cheia de Brasília e devolve os mais cheios (pelo
 * menos 2 virais no horário). [] com menos de 12 virais com data.
 */
export function horariosDosVirais(virais: Pick<ViralRadar, "publicado_em">[], max = 3): HorarioDoNicho[] {
  const datas = virais.map((v) => (v.publicado_em ? Date.parse(v.publicado_em) : NaN)).filter(Number.isFinite);
  if (datas.length < MINIMO_VIRAIS_HORARIO) return [];
  const conta = new Map<string, number>();
  for (const t of datas) {
    const local = new Date(t - DESLOCAMENTO_BRASILIA_H * 3_600_000);
    const k = `${local.getUTCDay()}|${String(local.getUTCHours()).padStart(2, "0")}:00`;
    conta.set(k, (conta.get(k) ?? 0) + 1);
  }
  return [...conta.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([k, n]) => {
      const [dia, hora] = k.split("|");
      return { dia: Number(dia), hora, virais: n };
    });
}

/** Horários do nicho numa rede, pelos virais do radar dos últimos 90 dias. Falha ou pouco dado: []. */
export async function horariosDoNicho(nicho: Nicho, rede: Rede = "instagram"): Promise<HorarioDoNicho[]> {
  try {
    const r = await buscarVirais({ nicho, rede: [rede], periodo_dias: 90, fontes: ["meta-business-discovery"], limite: 100 });
    return horariosDosVirais(r.virais);
  } catch {
    return [];
  }
}
