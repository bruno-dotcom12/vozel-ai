// Rodada 18 (Lente), Frente D, etapa 1: o ritmo dos virais, em números. A leitura que o Gemini faz de cada Reels vira uma lista de segmentos (rosto,
// imagem, vídeo, texto) com a relação com a fala; daqui saem as quantidades que o plano de B-roll usa como limite.
import { describe, expect, it } from "vitest";
import { lerAnaliseRitmo, percentil, resumirRitmo, type AnaliseRitmo } from "@/lib/video/broll/ritmo";

const base = { locutor_visivel: true, legenda_na_tela: true };
const v1: AnaliseRitmo = {
  ...base, duracao_s: 60,
  segmentos: [
    { ini_s: 0, fim_s: 4, tipo: "rosto" },
    { ini_s: 4, fim_s: 6.5, tipo: "broll_imagem", cobertura: "tela_cheia", relacao_com_fala: "na_palavra", categoria: "objeto_ou_lugar", mostra: "uma caneca" },
    { ini_s: 6.5, fim_s: 12, tipo: "rosto" },
    { ini_s: 12, fim_s: 15, tipo: "broll_video", cobertura: "meia_tela", relacao_com_fala: "antes_da_palavra", categoria: "cena_contada" },
    { ini_s: 15, fim_s: 60, tipo: "rosto" },
  ],
};
const v2: AnaliseRitmo = { ...base, duracao_s: 30, segmentos: [{ ini_s: 0, fim_s: 30, tipo: "rosto" }] };

describe("percentil", () => {
  it("mediana e quartis por interpolação", () => {
    expect(percentil([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentil([5], 90)).toBe(5);
    expect(percentil([], 50)).toBeNull();
    expect(percentil([1, 2, 3, 4, 5], 25)).toBe(2);
  });
});

describe("lerAnaliseRitmo", () => {
  it("lê o JSON do modelo e descarta segmento com tempo impossível", () => {
    const r = lerAnaliseRitmo({ duracao_s: 20, locutor_visivel: true, legenda_na_tela: false, segmentos: [{ ini_s: 0, fim_s: 5, tipo: "rosto" }, { ini_s: 9, fim_s: 3, tipo: "broll_imagem" }, { ini_s: 5, fim_s: 8, tipo: "broll_imagem", cobertura: "tela_cheia" }] });
    expect(r?.segmentos.map((s) => s.tipo)).toEqual(["rosto", "broll_imagem"]);
  });

  it("tipo desconhecido vira 'outro'; resposta sem segmentos ou sem duração vale null", () => {
    expect(lerAnaliseRitmo({ duracao_s: 10, locutor_visivel: true, legenda_na_tela: true, segmentos: [{ ini_s: 0, fim_s: 4, tipo: "dança" }] })?.segmentos[0].tipo).toBe("outro");
    expect(lerAnaliseRitmo({ duracao_s: 10, locutor_visivel: true, legenda_na_tela: true, segmentos: [] })).toBeNull();
    expect(lerAnaliseRitmo({ locutor_visivel: true, segmentos: [{ ini_s: 0, fim_s: 4, tipo: "rosto" }] })).toBeNull();
    expect(lerAnaliseRitmo("lixo")).toBeNull();
  });
});

describe("resumirRitmo", () => {
  const r = resumirRitmo([v1, v2]);

  it("conta os vídeos e quantos têm B-roll", () => {
    expect(r.videos).toBe(2);
    expect(r.com_broll).toBe(1);
  });

  it("imagens por minuto: só nos vídeos com B-roll (2 em 60 s) e a média de tudo (2 em 90 s)", () => {
    expect(r.imagens_por_minuto.mediana_com_broll).toBeCloseTo(2, 5);
    expect(r.imagens_por_minuto.geral).toBeCloseTo((2 / 90) * 60, 5);
  });

  it("duração de cada imagem: 2,5 s e 3 s", () => {
    expect(r.duracao_s.mediana).toBeCloseTo(2.75, 5);
    expect(r.duracao_s.min).toBe(2.5);
    expect(r.duracao_s.max).toBe(3);
    expect(r.n_insercoes).toBe(2);
  });

  it("quando entra a primeira e quanto tempo o rosto fica sozinho", () => {
    expect(r.primeira_entrada_s.mediana).toBe(4);
    // trechos contínuos de rosto entre B-rolls: 4 s, 5,5 s e 45 s (o último até o fim do vídeo)
    expect(r.rosto_sem_broll_s.mediana).toBe(5.5);
    expect(r.rosto_sem_broll_s.max).toBe(45);
  });

  it("o intervalo entre duas imagens (sem o gancho do começo nem o final do vídeo): 5,5 s", () => {
    expect(r.rosto_entre_brolls_s.mediana).toBe(5.5);
    expect(r.rosto_entre_brolls_s.max).toBe(5.5);
  });

  it("relação com a fala e cobertura, em fração das inserções que declaram", () => {
    expect(r.relacao_com_fala).toEqual({ na_palavra: 0.5, antes_da_palavra: 0.5, depois_da_palavra: 0, sem_relacao: 0 });
    expect(r.cobertura).toEqual({ tela_cheia: 0.5, meia_tela: 0.5, cantinho: 0 });
    expect(r.tipo).toEqual({ broll_imagem: 0.5, broll_video: 0.5 });
  });

  it("fração do tempo em B-roll nos vídeos que o têm (5,5 de 60 s)", () => {
    expect(r.fracao_do_tempo_em_broll.mediana).toBeCloseTo(5.5 / 60, 5);
  });

  it("sem nenhum vídeo: zeros e nulls, sem erro", () => {
    const vazio = resumirRitmo([]);
    expect(vazio.videos).toBe(0);
    expect(vazio.duracao_s.mediana).toBeNull();
  });
});
