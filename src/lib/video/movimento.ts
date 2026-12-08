// Movimento que segura (Rodada 14B, eixo "movimento" dos estilos de edição): o plano de punch-in (zoom de ênfase de
// 1,08 a 1,15x) no relógio do vídeo FINAL, decidido pela fala e pelos cortes, sem IA e sem olhar a imagem:
// 1. Abertura: a 1ª mudança de imagem antes de 1 s (dissect: < 1 s é o ritmo dos Reels que seguram), no começo de uma
//    palavra entre 0,45 e 0,9-1 s.
// 2. Ênfase: punch-in na frase forte (número, virada, a palavra grifada do gancho), começando na própria palavra
//    (corte encostado na fala) e voltando no fim da frase.
// 3. Reenquadre: se a imagem fica parada mais que o limite do nível (6 s no suave, 3,8 s no forte), um punch-in no
//    começo da próxima frase (re-hook do dissect: a cada 5 a 10 s no vídeo curto).
// 0. Enquadre no corte (Rodada 15): cada jump cut alterna entre o plano aberto e o fechado (o truque das duas câmeras
//    de quem edita Reels de fala com uma câmera só): o pulo da cabeça vira troca de plano, e um corte curto vale.
// Os cortes de fala (jump cuts entre trechos) também contam como mudança. O render (tarefa-midia.ts) desenha cada
// zoom com ffmpeg (zoompan com rampa curta e a escala de cada zoom): determinístico, o mesmo plano dá o mesmo vídeo.
import { trechosFinais, type EdicaoVideo, type NivelMovimento, type Transcricao } from "./contrato";
import { MOVIMENTOS } from "./estilos-edicao";
import { palavrasFinais, type PalavraFinal } from "./legenda";
import { ehForte } from "./ritmo";

export interface Zoom {
  ini_ms: number;
  fim_ms: number;
  escala: number;
  motivo: "abertura" | "enfase" | "reenquadre" | "corte";
  /** Troca no quadro do corte, sem rampa (o plano fechado do jump cut). */
  seco?: boolean;
}

export interface PlanoMovimento {
  zooms: Zoom[];
  /** Instantes (ms do vídeo final) em que a imagem muda: cortes de fala e entrada/saída de zoom. */
  mudancas_ms: number[];
  /** Cortes de fala (jump cuts) no vídeo final. */
  cortes_ms: number[];
  duracao_ms: number;
}

/** Duração de um punch-in de ênfase. */
export const ZOOM_MIN_MS = 700;
export const ZOOM_MAX_MS = 2600;
/** Distância mínima entre duas mudanças de imagem (menos que isso vira tremedeira). */
export const ENTRE_MUDANCAS_MS = 1200;
/** Nada de zoom começando no fim do vídeo. */
const FOLGA_FIM_MS = 700;

/** Instantes de corte no vídeo final: onde um trecho emenda no outro. */
export function cortesNoFinal(e: Pick<EdicaoVideo, "trechos" | "aparar">): number[] {
  const out: number[] = [];
  let base = 0;
  const ts = trechosFinais(e);
  ts.forEach((t, i) => {
    base += t.fim_ms - t.ini_ms;
    if (i < ts.length - 1) out.push(base);
  });
  return out;
}

/** Palavras que podem levar o punch: fortes (número, virada) e a que o gancho grifa. */
function fortes(ps: PalavraFinal[], grifadas: Set<string>): number[] {
  const textos = ps.map((p) => ({ texto: p.texto }));
  return ps.map((_, k) => k).filter((k) => ehForte(textos, k) || grifadas.has(chave(ps[k].texto)));
}

const chave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Fim da frase que começa em `k`: pontuação, pausa de 300 ms ou corte; entre ZOOM_MIN e ZOOM_MAX. */
function fimDaFrase(ps: PalavraFinal[], k: number, cortes: number[], duracao: number): number {
  const ini = ps[k].ini_ms;
  let fim = ps[k].fim_ms;
  for (let j = k; j < ps.length; j++) {
    fim = ps[j].fim_ms;
    const prox = ps[j + 1];
    if (/[.!?…,;:]$/.test(ps[j].texto) || !prox || prox.ini_ms - ps[j].fim_ms > 300) break;
    if (fim - ini >= ZOOM_MAX_MS) break;
  }
  // Um corte no meio da frase encerra o zoom ali (a mudança vira uma só).
  const corte = cortes.find((c) => c > ini + ZOOM_MIN_MS && c < fim);
  if (corte) fim = corte;
  return Math.min(duracao, Math.max(ini + ZOOM_MIN_MS, Math.min(fim + 120, ini + ZOOM_MAX_MS)));
}

/** Palavra que começa uma frase (depois de pontuação ou de pausa de 200 ms). */
const comecaFrase = (ps: PalavraFinal[], k: number) => k === 0 || /[.!?…,;:]$/.test(ps[k - 1].texto) || ps[k].ini_ms - ps[k - 1].fim_ms >= 200;

/**
 * O plano de movimento da edição. Sem estilo de edição (edição antiga) ou movimento "nenhum": sem zoom, só os cortes
 * de fala. `grifadas`: palavras que o gancho grifa (ganham punch quando ditas).
 */
export function planoDeMovimento(e: Pick<EdicaoVideo, "trechos" | "aparar" | "legenda" | "estilo_edicao">, t: Pick<Transcricao, "palavras">, op: { grifadas?: string[]; nivel?: NivelMovimento } = {}): PlanoMovimento {
  const ts = trechosFinais(e);
  const duracao = ts.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
  const cortes = cortesNoFinal(e);
  const nivel = op.nivel ?? e.estilo_edicao?.movimento ?? "nenhum";
  const m = MOVIMENTOS[nivel];
  const zooms: Zoom[] = [];
  // 0. Enquadre no corte: as trocas são os cortes de fala; antes deles, a abertura (palavra que começa entre 0,45 s e
  // o limite do nível) e, onde o enquadre ficaria parado mais que o limite, o começo de uma palavra forte ou de frase
  // (fronteira de fala, nunca no meio da palavra). O plano alterna a cada troca: aberto, fechado, aberto... sempre no
  // quadro da troca. Os punch-ins de ênfase só cabem nos trechos abertos, longe das trocas.
  if (m.escala_corte > 1 && cortes.length && duracao > 2 * ZOOM_MIN_MS) {
    const ps = palavrasFinais(e, t);
    const textos = ps.map((p) => ({ texto: p.texto }));
    const trocas = [...cortes];
    if (m.abertura_ate_ms !== null && !cortes.some((c) => c <= m.abertura_ate_ms!)) {
      const k = ps.findIndex((p) => p.ini_ms >= 450 && p.ini_ms <= m.abertura_ate_ms!);
      const ini = k >= 0 ? ps[k].ini_ms : Math.min(800, m.abertura_ate_ms);
      if (cortes[0] - ini >= ZOOM_MIN_MS / 2) trocas.unshift(ini);
    }
    const semPalavra = new Set<number>();
    for (let seguranca = 0; seguranca < 200; seguranca++) {
      const marcos = [0, ...trocas, duracao];
      const i = marcos.findIndex((x, j) => j + 1 < marcos.length && marcos[j + 1] - x > m.max_sem_mudanca_ms && !semPalavra.has(x));
      if (i < 0) break;
      const desde = marcos[i] + m.max_sem_mudanca_ms * 0.5;
      const ate = Math.min(marcos[i] + m.max_sem_mudanca_ms, marcos[i + 1] - ZOOM_MIN_MS);
      const cands = ps.map((_, k) => k).filter((k) => ps[k].ini_ms >= desde && ps[k].ini_ms <= ate);
      const k = cands.find((x) => ehForte(textos, x)) ?? cands.find((x) => comecaFrase(ps, x)) ?? cands[0];
      if (k === undefined) {
        semPalavra.add(marcos[i]);
        continue;
      }
      trocas.push(ps[k].ini_ms);
      trocas.sort((a, b) => a - b);
    }
    // Dois cortes colados (hesitação tirada logo depois de uma pausa): o plano não troca de novo em menos de
    // ZOOM_MIN_MS (aberto, fechado, aberto em 0,2 s pisca). O corte segue lá; só o enquadre não alterna nele.
    // Entre uma troca que é corte e outra que não é (abertura, vão longo), fica o corte: o corte curto só foi aceito
    // porque o enquadre troca nele.
    const ehCorte = new Set(cortes);
    const validas = [...trocas].sort((a, b) => a - b).reduce<number[]>((out, x) => {
      const ultima = out[out.length - 1];
      if (ultima === undefined || x - ultima >= ZOOM_MIN_MS) out.push(x);
      else if (ehCorte.has(x) && !ehCorte.has(ultima)) out[out.length - 1] = x;
      return out;
    }, []);
    const marcos = [...validas, duracao];
    for (let i = 0; i < validas.length; i += 2) if (marcos[i + 1] > validas[i]) zooms.push({ ini_ms: validas[i], fim_ms: marcos[i + 1], escala: m.escala_corte, motivo: "corte", seco: true });
  }
  if (m.escala > 1 && duracao > 2 * ZOOM_MIN_MS) {
    const ps = palavrasFinais(e, t);
    // Zoom livre: longe dos outros zooms e sem começar colado num corte (duas mudanças juntas viram tremedeira).
    const livre = (ini: number, fim: number) =>
      ini <= duracao - FOLGA_FIM_MS &&
      !zooms.some((z) => ini < z.fim_ms + ENTRE_MUDANCAS_MS && fim > z.ini_ms - ENTRE_MUDANCAS_MS) &&
      !cortes.some((c) => Math.abs(c - ini) < ENTRE_MUDANCAS_MS / 2);
    const por = (k: number, motivo: Zoom["motivo"], escala = m.escala) => {
      const ini = ps[k].ini_ms;
      let fim = fimDaFrase(ps, k, cortes, duracao);
      // Um corte logo depois do fim: o zoom sai junto com ele (uma mudança só).
      const colado = cortes.find((c) => c >= fim && c - fim < 600);
      if (colado !== undefined) fim = colado;
      if (fim - ini < ZOOM_MIN_MS / 2 || !livre(ini, fim)) return false;
      zooms.push({ ini_ms: ini, fim_ms: fim, escala, motivo });
      zooms.sort((a, b) => a.ini_ms - b.ini_ms);
      return true;
    };
    // 1. Abertura: 1ª mudança antes de abertura_ate_ms (se nenhum corte já faz isso).
    if (m.abertura_ate_ms !== null && !cortes.some((c) => c <= m.abertura_ate_ms!)) {
      const k = ps.findIndex((p) => p.ini_ms >= 450 && p.ini_ms <= m.abertura_ate_ms!);
      // Nenhuma palavra começa na janela (fala corrida desde o 0): o zoom entra entre duas sílabas da 1ª frase, aos
      // 0,8 s, e sai no fim dela. A regra da 1ª mudança antes de 1 s vale mais que a fronteira de palavra aqui.
      if (k < 0 || !por(k, "abertura")) {
        const ini = Math.min(800, m.abertura_ate_ms);
        const j = ps.findIndex((p) => p.fim_ms > ini);
        const fim = j >= 0 ? fimDaFrase(ps, j, cortes, duracao) : ini + ZOOM_MIN_MS;
        if (duracao > ini + ZOOM_MIN_MS && livre(ini, fim)) zooms.push({ ini_ms: ini, fim_ms: Math.max(ini + ZOOM_MIN_MS, Math.min(fim, ini + ZOOM_MAX_MS)), escala: m.escala, motivo: "abertura" });
      }
    }
    // 2. Ênfase nas palavras fortes, em ordem.
    const grifadas = new Set((op.grifadas ?? []).map(chave).filter(Boolean));
    for (const k of fortes(ps, grifadas)) por(k, "enfase", Math.min(1.15, m.escala + (/\d/.test(ps[k].texto) ? 0.01 : 0)));
    // 3. Reenquadre: imagem parada por mais que o limite.
    for (let seguranca = 0; seguranca < 200; seguranca++) {
      const mud = mudancas(cortes, zooms, duracao);
      const marcos = [0, ...mud, duracao];
      let inserido = false;
      for (let i = 0; i + 1 < marcos.length && !inserido; i++) {
        if (marcos[i + 1] - marcos[i] <= m.max_sem_mudanca_ms) continue;
        // A próxima frase depois de 3/4 do limite (ou da metade do buraco, se ele for curto).
        const desde = marcos[i] + Math.min(m.max_sem_mudanca_ms * 0.75, (marcos[i + 1] - marcos[i]) / 2);
        const cands = ps.map((_, k) => k).filter((k) => ps[k].ini_ms >= desde && ps[k].ini_ms < marcos[i + 1] - ZOOM_MIN_MS);
        // Começo de frase primeiro; se nenhum cabe (perto de corte ou de outro zoom), qualquer palavra.
        const ordem = [...cands.filter((x) => comecaFrase(ps, x)), ...cands.filter((x) => !comecaFrase(ps, x))];
        if (ordem.some((k) => por(k, "reenquadre"))) inserido = true;
      }
      if (!inserido) break;
    }
  }
  return { zooms, mudancas_ms: mudancas(cortes, zooms, duracao), cortes_ms: cortes, duracao_ms: duracao };
}

function mudancas(cortes: number[], zooms: Zoom[], duracao: number): number[] {
  const todos = [...cortes, ...zooms.flatMap((z) => [z.ini_ms, z.fim_ms])].filter((x) => x > 0 && x < duracao - 50);
  return [...new Set(todos.map((x) => Math.round(x)))].sort((a, b) => a - b);
}

/** Rampa do punch-in no render (o mesmo número de RAMPA_ZOOM_MS em tarefa-midia.ts, que vai sozinho para o VPS). */
export const RAMPA_ZOOM_PREVIA_MS = 133;

/**
 * A escala da imagem no instante `t` (ms do vídeo final), a mesma conta do zoompan do render (filtroDoZoom): rampa
 * curta no punch-in, degrau no enquadre do corte (seco), soma limitada a 1,2. A prévia da tela usa.
 */
export function escalaNoInstante(zooms: Pick<Zoom, "ini_ms" | "fim_ms" | "escala" | "seco">[], t: number): number {
  const clip = (x: number) => Math.min(1, Math.max(0, x));
  const soma = zooms.reduce((s, z) => {
    const peso = z.seco ? (t >= z.ini_ms && t < z.fim_ms ? 1 : 0) : clip((t - z.ini_ms) / RAMPA_ZOOM_PREVIA_MS) * clip((z.fim_ms - t) / RAMPA_ZOOM_PREVIA_MS);
    return s + (z.escala - 1) * peso;
  }, 0);
  return Math.min(1.2, 1 + soma);
}
