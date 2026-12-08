// As notas do Bruno da R16 no formato da Rodada 17 (Frente A; Forja). Os dois arquivos de data/referencias-bruno
// (avaliacoes-amostra-r16-v2.json e avaliacoes-texto-r16.json) são anteriores à página nova: sem balde marcado pelo Bruno
// na v2 e sem o formato "notas-pagina-v1". Serve ao teste real do proponente e ao replay da Fase 3 (as 16 notas contra a
// auditoria de cobertura). O balde da leitura de texto é o que o Maestro inferiu (balde_inferido); o da v2, o que a Forja
// leu na frase (tabela abaixo), dito no arquivo. Puro, sem rede.
import type { ArquivoNotas, Balde, Nota } from "./contrato";

export interface AvaliacaoAntiga {
  id: string;
  vaga?: number;
  nicho: string;
  formato: string;
  frase: string;
  rodada?: string;
  balde_inferido?: Balde;
}

export interface ArquivoAntigo {
  avaliacoes: AvaliacaoAntiga[];
  dado_em?: string;
  quem?: string;
  geral?: string;
}

/**
 * O balde que a Forja leu na frase de cada vaga da v2 (06/10): o Bruno só escreveu, não marcou balde. Elogia e critica =
 * editaria; "não entendi" ou "muito ruim" no texto = jogaria; "gostei, um bom post" = postaria (e ele pediu a referência de
 * design). Vale só para este replay.
 */
const BALDE_DA_V2: Record<number, { balde: Balde; referencia_design?: boolean }> = {
  1: { balde: "editaria" },
  2: { balde: "editaria" },
  3: { balde: "editaria" },
  4: { balde: "editaria" },
  5: { balde: "jogaria" },
  6: { balde: "editaria" },
  7: { balde: "postaria", referencia_design: true },
  8: { balde: "jogaria" },
};

export function converterNotasR16(arquivos: readonly ArquivoAntigo[], op: { amostra: string }): ArquivoNotas {
  const notas: Nota[] = arquivos.flatMap((arq) =>
    arq.avaliacoes.map((a) => {
      const lido = a.balde_inferido ? { balde: a.balde_inferido } : a.vaga !== undefined ? BALDE_DA_V2[a.vaga] : undefined;
      if (!lido) throw new Error(`Sem balde para a avaliação ${a.id} (vaga ${a.vaga ?? "?"}): o Bruno não marcou e a tabela da Forja não cobre.`);
      return {
        id: `${a.rodada ?? "r16"}-${a.id}`,
        post_id: a.id,
        ...(a.vaga !== undefined ? { vaga: a.vaga } : {}),
        nicho: a.nicho,
        formato: a.formato,
        balde: lido.balde,
        frase: a.frase,
        laminas: [],
        referencia_design: "referencia_design" in lido ? lido.referencia_design === true : false,
      };
    }),
  );
  const geral = [
    "Replay das notas da R16 (leitura de texto e v2).",
    "Os baldes da leitura de texto são os que o Maestro inferiu das frases; os da v2 foram inferidos pela Forja das frases, porque o Bruno não marcou balde.",
    ...arquivos.map((a) => a.geral).filter((g): g is string => !!g),
  ].join(" ");
  return { versao: "notas-pagina-v1", amostra: op.amostra, dado_em: arquivos[0]?.dado_em ?? "2026-10-06", quem: arquivos[0]?.quem ?? "Bruno", geral: geral.slice(0, 2000), notas };
}
