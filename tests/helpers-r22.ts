// Rodada 22 (Lente): fala sintética e fixtures reais da banca da Onda 1 para os testes de movimento, gancho e medidas.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { EdicaoVideo, Palavra, Transcricao } from "@/lib/video/contrato";

/** Fala corrida sintética: palavras de 330 ms, frases de 9 palavras, `pausa_ms` entre frases (0 = fala sem respiro). */
export function fala(duracaoMs: number, pausaMs = 0): Transcricao {
  const palavras: Palavra[] = [];
  let t = 200;
  let i = 0;
  while (t + 330 < duracaoMs) {
    const fimDaFrase = i % 9 === 8;
    palavras.push({ texto: `palavra${i}${fimDaFrase ? "." : ""}`, ini_ms: t, fim_ms: t + 330 });
    t += 330 + (fimDaFrase ? pausaMs : 40);
    i++;
  }
  return { idioma: "pt", palavras } as unknown as Transcricao;
}

/** Edição mínima (só o que o plano de movimento lê), com `trechos` e o nível de movimento. */
export function edicaoSimples(trechos: { ini_ms: number; fim_ms: number }[], movimento: "nenhum" | "suave" | "forte" | "rapido"): Pick<EdicaoVideo, "trechos" | "aparar" | "legenda" | "estilo_edicao"> {
  const fim = trechos[trechos.length - 1].fim_ms;
  return {
    trechos,
    aparar: { inicio_ms: 0, fim_ms: fim },
    legenda: { estilo: "destaque", cor_destaque: "#7C3AED", fonte: "Montserrat", palavras_por_bloco: 3, correcoes: [] },
    estilo_edicao: { id: "mentor-firme", movimento } as unknown as EdicaoVideo["estilo_edicao"],
  } as never;
}

export const FIXTURES_R22 = ["estetica-draerickamarinho-18112319633013873", "bruno-img2613", "ia-dev-gabcodes-18115345174800580", "pets-dantedogworks-18117429812013598"];

export function fixtureReal(slug: string): { transcricao: Transcricao; edicao: EdicaoVideo } {
  const pasta = path.join(process.cwd(), "tests/fixtures/r22", slug);
  return { transcricao: JSON.parse(readFileSync(path.join(pasta, "transcricao.json"), "utf8")), edicao: JSON.parse(readFileSync(path.join(pasta, "edicao-B.json"), "utf8")) };
}
