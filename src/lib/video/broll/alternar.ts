// Rodada 22, banca 10 (Bruno, notas da banca 8): "alternar elemento e imagem, nunca empilhar: elemento quando a pessoa fala sozinha, sem imagem; a imagem entra DEPOIS do elemento". Pós-passo puro:
// recebe as imagens (plano) e os elementos já posicionados e tira toda sobreposição no tempo. Elemento tem prioridade (já ocupa o lugar livre e a palavra dele); a imagem que cai em cima espera o
// elemento acabar (no máximo `atrasoMaxMs`, senão fica tarde demais: a análise dos virais reprova +0,7 s) ou perde o começo/fim; sem 1 s sobrando, sai.
import type { ElementoNoVideo } from "../tarefa-midia";
import type { Insercao } from "./plano";

export interface OpcoesDeAlternar { /** Banca 12 (Reel DeK988mxoYq): o contador (numero_sobe) convive com a imagem da mesma ideia: não empurra nem corta a imagem. */ contadorSobreImagem?: boolean; gapMs?: number; atrasoMaxMs?: number; minImagemMs?: number; fimLivreMs?: number; duracaoFinalMs: number }
export interface ResultadoDeAlternar { insercoes: Insercao[]; descartadas: { palavra_indice: number; motivo: "atrasaria_demais" | "curta_demais" | "no_fim" }[]; adiadas: number; cortadas: number }

const cheio = (e: ElementoNoVideo) => e.rect.w >= 1080 && e.rect.h >= 1920;

export function alternarElementosEImagens(insercoes: readonly Insercao[], elementos: readonly ElementoNoVideo[], op: OpcoesDeAlternar): ResultadoDeAlternar {
  const gap = op.gapMs ?? 120;
  const atrasoMax = op.atrasoMaxMs ?? 900;
  const minImg = op.minImagemMs ?? 1000;
  const fimLivre = op.duracaoFinalMs - (op.fimLivreMs ?? 2000);
  const descartadas: ResultadoDeAlternar["descartadas"] = [];
  let adiadas = 0, cortadas = 0;
  const els = [...elementos].filter((e) => !cheio(e) && !(op.contadorSobreImagem && e.elemento.modelo === "numero_sobe")).sort((a, b) => a.ini_ms - b.ini_ms);
  const out: Insercao[] = [];
  for (const original of [...insercoes].sort((a, b) => a.ini_ms - b.ini_ms)) {
    let i = { ...original };
    const ini0 = i.ini_ms;
    let sumiu: ResultadoDeAlternar["descartadas"][number]["motivo"] | null = null;
    // repete até estabilizar (uma imagem adiada pode cair em cima do próximo elemento)
    for (let volta = 0; volta < 6 && !sumiu; volta++) {
      const c = els.find((e) => e.ini_ms < i.fim_ms && e.fim_ms > i.ini_ms);
      if (!c) break;
      if (c.ini_ms <= i.ini_ms) {
        // o elemento já estava na tela: a imagem entra DEPOIS dele
        i = { ...i, ini_ms: c.fim_ms + gap };
        adiadas++;
        if (i.ini_ms - ini0 > atrasoMax) sumiu = "atrasaria_demais";
      } else {
        // o elemento entra no meio da imagem: a imagem termina antes dele
        i = { ...i, fim_ms: c.ini_ms - gap };
        cortadas++;
      }
      if (!sumiu && i.fim_ms - i.ini_ms < minImg) sumiu = i.ini_ms > ini0 ? "atrasaria_demais" : "curta_demais";
    }
    if (!sumiu && i.fim_ms > fimLivre) i = { ...i, fim_ms: fimLivre };
    if (!sumiu && i.fim_ms - i.ini_ms < minImg) sumiu = "no_fim";
    if (sumiu) { descartadas.push({ palavra_indice: i.palavra_indice, motivo: sumiu }); continue; }
    out.push(i);
  }
  // uma imagem adiada não pode bater na seguinte (as imagens não se sobrepõem)
  const fin: Insercao[] = [];
  for (const i of out.sort((a, b) => a.ini_ms - b.ini_ms)) {
    const p = fin[fin.length - 1];
    if (p && i.ini_ms < p.fim_ms + gap) {
      const novoIni = p.fim_ms + gap;
      if (novoIni - i.ini_ms > atrasoMax || i.fim_ms - novoIni < minImg) { descartadas.push({ palavra_indice: i.palavra_indice, motivo: "atrasaria_demais" }); continue; }
      fin.push({ ...i, ini_ms: novoIni });
    } else fin.push(i);
  }
  return { insercoes: fin, descartadas, adiadas, cortadas };
}

/** Quanto do tempo tem elemento e imagem ao mesmo tempo (deve ser 0 depois de alternar). */
export function tempoEmpilhadoMs(insercoes: readonly Pick<Insercao, "ini_ms" | "fim_ms">[], elementos: readonly Pick<ElementoNoVideo, "ini_ms" | "fim_ms" | "rect">[]): number {
  let ms = 0;
  for (const i of insercoes) for (const e of elementos) {
    if (e.rect.w >= 1080 && e.rect.h >= 1920) continue;
    ms += Math.max(0, Math.min(i.fim_ms, e.fim_ms) - Math.max(i.ini_ms, e.ini_ms));
  }
  return ms;
}
