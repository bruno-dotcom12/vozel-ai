// Rodada 22, banca 14 (Bruno): o founder liga ou desliga a música do vídeo e escolhe a faixa entre as licenciadas (o banco fixo de faixas da Pixabay, catalogo/sons/manifesto.json). Parte pura e sem Node, para a
// tela e o servidor usarem a mesma lista: só faixa que não é de IA e não é de energia alta (nunca serve de fundo). A faixa tocada é sempre a do render (misturada à voz); a tela só leva ao link oficial da
// página da faixa para ouvir (a gente não serve nem redistribui o MP3 sozinho).
import { createHash } from "./hash-puro";
import faixasJson from "./musica-faixas.json";

export interface FaixaDaTela { id: string; titulo: string; autor: string; pagina: string; duracao_s: number; clima: string; energia: "baixa" | "media" | "alta"; ia_gerada: boolean }
export const FAIXAS_DA_TELA: readonly FaixaDaTela[] = faixasJson.faixas as FaixaDaTela[];

export type TomDaMusica = "calmo" | "leve" | "elegante" | "energia";
const CLIMAS_DO_TOM: Record<TomDaMusica, string[]> = { calmo: ["calma", "leve"], leve: ["leve", "animada"], elegante: ["elegante", "calma"], energia: ["moderna", "animada"] };

/** O tom pela energia do estilo de edição do vídeo (a mesma entrada que casa as músicas dos apps). */
export const tomPelaEnergia = (energia?: "baixa" | "media" | "alta"): TomDaMusica => (energia === "media" || energia === "alta" ? "energia" : "calmo");

/** A faixa serve de fundo: licenciada (não gerada por IA) e de energia baixa ou média. */
export const faixaServe = (f: Pick<FaixaDaTela, "ia_gerada" | "energia">): boolean => !f.ia_gerada && f.energia !== "alta";
export const faixaPorId = (id: string | null | undefined): FaixaDaTela | undefined => (id ? FAIXAS_DA_TELA.find((f) => f.id === id && faixaServe(f)) : undefined);

export interface OpcaoDeMusica extends FaixaDaTela { recomendada: boolean; porque: string }

/** Todas as faixas que servem, a recomendada primeiro (pelo tom e pela semente do vídeo), as duas versões da mesma faixa contam uma vez só. */
export function opcoesDeMusica(op: { semente: string; tom: TomDaMusica }): OpcaoDeMusica[] {
  const climas = CLIMAS_DO_TOM[op.tom];
  const nota = (f: FaixaDaTela) => parseInt(createHash(`${op.semente}|${f.id}`).slice(0, 8), 16);
  const boas = FAIXAS_DA_TELA.filter(faixaServe);
  const doTom = boas.filter((f) => climas.includes(f.clima)).sort((a, b) => nota(a) - nota(b));
  const resto = boas.filter((f) => !climas.includes(f.clima)).sort((a, b) => nota(a) - nota(b));
  const vistos = new Set<string>();
  const out: OpcaoDeMusica[] = [];
  for (const f of [...doTom, ...resto]) {
    const chave = `${f.titulo}|${f.clima}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ ...f, recomendada: out.length === 0, porque: climas.includes(f.clima) ? `Combina com o tom do seu vídeo (${f.clima}).` : `Outra opção, clima ${f.clima}.` });
  }
  return out;
}
