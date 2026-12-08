// Rodada 22, banca 3 do Bruno: o gancho do topo sai da transcrição do próprio vídeo: o trecho mais tenso, reescrito curto e provocativo, SEM fato novo; e a promessa do começo só
// vale se o vídeo entrega no fim (conferido pela transcrição).
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { ESTILOS_DE_GANCHO, entregaNoFim, fidelidadeReescrita, ganchoReescritoPelaIa, ganchosEmEstilos, semFatoNovo, sistemaGanchoReescrito } from "@/lib/video/gancho-reescrito";

const FALA = "Eu abri a clínica em dois mil e dezenove e contratei três recepcionistas antes de ter processo. Perdi 30 mil reais no primeiro ano. " +
  "O erro foi contratar antes de organizar a agenda. Hoje a agenda se organiza sozinha e o caixa fecha no azul. Se você vai abrir uma clínica, organize a agenda antes de contratar.";

describe("semFatoNovo", () => {
  it("palavras e números do gancho têm de estar na fala (ou ser ligação)", () => {
    expect(semFatoNovo("Perdi 30 mil reais por contratar antes de organizar?", FALA).ok).toBe(true);
    expect(semFatoNovo("Você contrata antes de organizar a agenda?", FALA).ok).toBe(true);
  });
  it("número que a fala não disse é fato novo", () => {
    const r = semFatoNovo("Perdi 50 mil reais no primeiro ano", FALA);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/50/);
  });
  it("afirmação com palavra que a fala não tem é fato novo", () => {
    expect(semFatoNovo("Essa clínica faliu por causa da contratação", FALA).ok).toBe(false);
    expect(semFatoNovo("Garantido: dobre o caixa em um mês", FALA).ok).toBe(false);
  });
  it("aceita no máximo uma palavra de conteúdo fora da fala (sinônimo), nunca nome próprio", () => {
    expect(semFatoNovo("Contratar antes de organizar custou muito?", FALA).ok).toBe(true);
    expect(semFatoNovo("Contratar antes de organizar custou muito à Maria?", FALA).ok).toBe(false);
  });
});

describe("fidelidadeReescrita", () => {
  it("frase inteira, curta, sem travessão e sem fato novo", () => {
    expect(fidelidadeReescrita("Perdi 30 mil reais por contratar cedo?", FALA).ok).toBe(true);
    expect(fidelidadeReescrita("", FALA).motivo).toBe("vazio");
    expect(fidelidadeReescrita("Perdi 30 mil reais por contratar antes de organizar a agenda da clínica", FALA, 48).motivo).toMatch(/48 caracteres/);
    expect(fidelidadeReescrita("Perdi 30 mil reais — contratei cedo", FALA).motivo).toBe("travessão");
    expect(fidelidadeReescrita("Perdi 90 mil reais por contratar cedo?", FALA).ok).toBe(false);
  });
});

describe("entregaNoFim (retenção: promessa só se o vídeo cumpre)", () => {
  it("a resposta da promessa aparece na última parte da fala", () => {
    expect(entregaNoFim("organize a agenda antes de contratar", FALA).ok).toBe(true);
  });
  it("trecho que só aparece no começo ou que não está na fala não vale como entrega", () => {
    expect(entregaNoFim("Perdi 30 mil reais no primeiro ano", FALA).ok).toBe(false);
    expect(entregaNoFim("contrate um consultor especializado", FALA).ok).toBe(false);
  });
});

describe("sistemaGanchoReescrito", () => {
  const s = sistemaGanchoReescrito(48);
  it("pede o trecho mais tenso da transcrição, reescrito curto e provocativo, sem fato novo", () => {
    expect(s).toMatch(/mais tenso/i);
    expect(s).toMatch(/provocativ/i);
    expect(s).toMatch(/SEM fato novo|nenhum fato novo/i);
    expect(s).toContain("48 caracteres");
  });
  it("exige que o vídeo entregue a promessa no fim e cite onde", () => {
    expect(s).toMatch(/entrega/i);
    expect(s).toContain("entrega_no_fim");
    expect(s).toContain("onde_resolve");
  });
});

describe("ganchoReescritoPelaIa", () => {
  const llmCom = (respostas: unknown[]): LLM & { chamadas: string[] } => {
    const chamadas: string[] = [];
    return { nome: "fake", chamadas, gerar: async (_s, p) => { chamadas.push(p); return JSON.stringify(respostas[Math.min(chamadas.length - 1, respostas.length - 1)]); } };
  };
  const op = (llm: LLM | null) => ({ fala: FALA, nicho: "saude", llm });
  it("fica a primeira opção que passa nas travas, e a promessa tem de ser entregue no fim", async () => {
    const llm = llmCom([{ opcoes: [
      { texto: "Perdi 50 mil reais no primeiro ano", entrega_no_fim: true, onde_resolve: "organize a agenda antes de contratar" },
      { texto: "Perdi 30 mil reais por contratar cedo?", entrega_no_fim: true, onde_resolve: "organize a agenda antes de contratar" },
    ] }]);
    const r = await ganchoReescritoPelaIa(op(llm));
    expect(r.fonte).toBe("ia_reescrito");
    expect(r.texto).toBe("Perdi 30 mil reais por contratar cedo?");
  });
  it("promessa que o vídeo não entrega no fim é recusada, e a IA recebe o motivo na tentativa seguinte", async () => {
    const llm = llmCom([
      { opcoes: [{ texto: "Perdi 30 mil reais por contratar cedo?", entrega_no_fim: true, onde_resolve: "compre um software caro" }] },
      { opcoes: [{ texto: "Contratar antes de organizar custou muito?", entrega_no_fim: true, onde_resolve: "organize a agenda antes de contratar" }] },
    ]);
    const r = await ganchoReescritoPelaIa(op(llm));
    expect(r.texto).toBe("Contratar antes de organizar custou muito?");
    expect(llm.chamadas[1]).toMatch(/recusadas/);
  });
  it("sem modelo, sem fala ou sem opção válida: sem gancho (o founder escreve ou o trecho literal entra)", async () => {
    expect((await ganchoReescritoPelaIa(op(null))).texto).toBe("");
    expect((await ganchoReescritoPelaIa({ ...op(llmCom([{}])), fala: "" })).texto).toBe("");
    const r = await ganchoReescritoPelaIa(op(llmCom([{ opcoes: [{ texto: "Garantido: dobre o caixa", entrega_no_fim: true, onde_resolve: "x" }] }])));
    expect(r.texto).toBe("");
    expect(r.fonte).toBe("pedir");
  });
});

describe("aplicarGanchoPelaIa com modo reescrito", () => {
  const cliente = () => { throw new Error("sem banco"); };
  it("o gancho vai ao topo e à capa; sem opção que passe, cai no trecho literal de sempre", async () => {
    const { aplicarGanchoPelaIa, melhorTrechoLiteral } = await import("@/lib/video/gancho-ia");
    const { palavrasFinais } = await import("@/lib/video/legenda");
    const { fixtureReal } = await import("./helpers-r22");
    const { transcricao, edicao } = fixtureReal("ia-dev-gabcodes-18115345174800580");
    const palavras = palavrasFinais(edicao, transcricao);
    const fala = palavras.map((p) => p.texto).join(" ");
    const texto = melhorTrechoLiteral(palavras, 48);
    const fim = fala.split(/\s+/).slice(-6).join(" ");
    const llm: LLM = { nome: "fake", gerar: async () => JSON.stringify({ opcoes: [{ texto, entrega_no_fim: true, onde_resolve: fim }] }) };
    const r = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "ia-dev", temRoteiro: false, cliente, llm, ganchos: [], modo: "reescrito" });
    expect(r.gancho?.fonte).toBe("ia_reescrito");
    expect(r.edicao.gancho_tela.texto).toBe(texto);
    expect(r.edicao.capa.texto).toBe(texto);
    const nenhum: LLM = { nome: "fake", gerar: async () => JSON.stringify({ nenhum: true, motivo: "x" }) };
    const r2 = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "ia-dev", temRoteiro: false, cliente, llm: nenhum, ganchos: [], modo: "reescrito", semVazio: true });
    expect(["melhor_trecho", "primeira_ideia", "ia"]).toContain(r2.gancho?.fonte);
    expect(r2.edicao.gancho_tela.texto.length).toBeGreaterThan(0);
  });
});

describe("o padrão do gosto do Bruno entra como critério, não como frase pronta", () => {
  const s = sistemaGanchoReescrito(48);
  it("pede curiosidade sobre um resultado, afirmação forte contra o senso comum e promessa concreta; nunca narrativa plana", () => {
    expect(s).toMatch(/curiosidade sobre um resultado/i);
    expect(s).toMatch(/contr[aá]ria ao senso comum/i);
    expect(s).toMatch(/promessa concreta/i);
    expect(s).toMatch(/narrativa plana/i);
  });
  it("não leva frase de exemplo de nenhum caso", () => {
    expect(s).not.toMatch(/Canadá|médico|Agrolink|Betis/);
  });
});

describe("ganchosEmEstilos (6 ganchos por vídeo, um em cada estilo)", () => {
  const FALA2 = FALA + " O erro foi contratar antes de organizar a agenda.";
  const llmCom = (respostas: unknown[]): LLM & { chamadas: string[] } => {
    const chamadas: string[] = [];
    return { nome: "fake", chamadas, gerar: async (_s, p) => { chamadas.push(p); return JSON.stringify(respostas[Math.min(chamadas.length - 1, respostas.length - 1)]); } };
  };
  const g = (estilo: string, texto: string) => ({ estilo, texto });
  const boas = [
    g("pergunta-curiosidade", "Perdi dinheiro contratando sem processo?"),
    g("afirmacao-polemica", "Contratar antes de organizar a agenda é erro."),
    g("erro-comum", "O erro foi contratar antes de organizar."),
    g("numero-que-choca", "Perdi 30 mil reais no primeiro ano."),
    g("promessa-de-resultado", "Organize a agenda antes de contratar."),
    g("ninguem-te-conta", "Ninguém organiza a agenda antes de contratar."),
  ];
  it("devolve o resumo e os ganchos que passam nas travas, com o estilo de cada um", async () => {
    const llm = llmCom([{ resumo: "Perdeu dinheiro contratando cedo.", ganchos: boas }]);
    const r = await ganchosEmEstilos({ fala: FALA2, nicho: "saude", llm });
    expect(r.resumo).toBe("Perdeu dinheiro contratando cedo.");
    expect(r.ganchos.map((x) => x.estilo)).toEqual(ESTILOS_DE_GANCHO);
    expect(r.ganchos.every((x) => x.texto.length > 0 && x.texto.length <= 48)).toBe(true);
  });
  it("recusa o que inventa fato, passa de 48 caracteres ou tem travessão, e pede de novo só esses estilos", async () => {
    const llm = llmCom([
      { resumo: "x", ganchos: [
        boas[0], g("afirmacao-polemica", "Contratar antes de organizar custa 90 mil reais."),
        g("erro-comum", "O erro foi contratar antes do processo, da agenda, do caixa e de tudo mais."), boas[3],
        g("promessa-de-resultado", "Organize a agenda — e contrate depois."), boas[5],
      ] },
      { ganchos: [boas[1], boas[2], boas[4]] },
    ]);
    const r = await ganchosEmEstilos({ fala: FALA2, nicho: "saude", llm });
    expect(llm.chamadas).toHaveLength(2);
    expect(llm.chamadas[1]).toMatch(/afirmacao-polemica/);
    expect(llm.chamadas[1]).toMatch(/recusadas/);
    expect(r.ganchos).toHaveLength(6);
    expect(r.recusados.map((x) => x.estilo).sort()).toEqual(["afirmacao-polemica", "erro-comum", "promessa-de-resultado"]);
    expect(r.ganchos.find((x) => x.estilo === "afirmacao-polemica")!.texto).toBe("Contratar antes de organizar a agenda é erro.");
  });
  it("sem modelo: lista vazia", async () => {
    expect((await ganchosEmEstilos({ fala: FALA, nicho: "x", llm: null })).ganchos).toEqual([]);
  });
});
