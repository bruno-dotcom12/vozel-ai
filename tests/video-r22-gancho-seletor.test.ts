// Rodada 22, gosto do Bruno nos ganchos (11/10): erro comum, "ninguém te conta" COM conteúdo e pergunta-curiosidade são os melhores; CTA, anúncio e "ninguém te conta" vazio são os piores;
// todo gancho forte tem algo concreto e específico da fala. Segunda volta: mais ousadia na FORMA (você, ordem direta, caixa alta, emoji), com a AFIRMAÇÃO sempre na fala; mecanismos dos virais
// reais como exemplo (nunca a frase copiada). Um seletor barato escolhe entre 4 a 6 candidatos; o código tranca CTA, anúncio e vazio.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { blocoDeOusadia, fidelidadeReescrita, mecanismosDoNicho, selecionarGancho, sistemaGanchoReescrito, travaDoGancho, type MecanismoDeViral } from "@/lib/video/gancho-reescrito";

const FALA = "Eu abri a clínica Aurora em dois mil e dezenove e contratei três recepcionistas antes de ter processo. Perdi 30 mil reais no primeiro ano. " +
  "O erro foi contratar antes de organizar a agenda. Hoje a agenda se organiza sozinha e o caixa fecha no azul. Se você vai abrir uma clínica, organize a agenda antes de contratar.";

describe("travaDoGancho: o código tranca o que o Bruno chamou de fraco", () => {
  const t = (x: string) => travaDoGancho(x, FALA);
  it("chamada para ação e anúncio não são gancho", () => {
    for (const x of ["Mande sua dúvida e eu respondo nos comentários", "Grave este vídeo: você vai voltar a ele", "Vem aí a nova clínica Aurora", "Estreia dia 8 a clínica Aurora", "Siga para ver mais", "Olha o que eu tenho aqui"]) {
      expect(t(x).ok, x).toBe(false);
    }
    expect(t("Mande sua dúvida").motivo).toMatch(/chamada|anúncio/);
  });
  it("'ninguém te conta' sem dizer o que é fica de fora; com o conteúdo, passa", () => {
    expect(t("Ninguém vê o que realmente está em jogo").ok).toBe(false);
    expect(t("Ninguém te conta isso").ok).toBe(false);
    expect(t("Ninguém te conta que contratar antes da agenda custa 30 mil reais").ok).toBe(true);
    expect(t("Ninguém organiza a agenda antes de contratar").ok).toBe(true);
  });
  it("nunca copia um viral: 4 palavras seguidas de um exemplo reprovam", () => {
    const ex = [{ nicho: "x", tipo: "t", mecanismo: "m", exemplo: "Os otimistas são sempre os primeiros a morrer.", modelo: true }];
    expect(travaDoGancho("Os otimistas são sempre os primeiros a quebrar", FALA, ex).ok).toBe(false);
    expect(travaDoGancho("Contratar antes é o primeiro erro", FALA, ex).ok).toBe(true);
  });
});

describe("a trava confere a afirmação, não a ousadia da forma", () => {
  it("caixa alta, 'você', ordem direta e emoji passam; número ou nome que a fala não disse, não", () => {
    expect(fidelidadeReescrita("ORGANIZE A AGENDA ANTES DE CONTRATAR!", FALA).ok).toBe(true);
    expect(fidelidadeReescrita("Você perdeu 30 mil reais por contratar cedo? 💸", FALA).ok).toBe(true);
    expect(fidelidadeReescrita("PARE de contratar antes de organizar a agenda", FALA).ok).toBe(true);
    expect(fidelidadeReescrita("Você perdeu 90 mil reais contratando cedo?", FALA).ok).toBe(false);
    expect(fidelidadeReescrita("A clínica FALIU e demitiu todos por contratar cedo", FALA).ok).toBe(false); // afirma o que a fala não diz
    expect(fidelidadeReescrita("A Clínica Aurora quebrou em 2019", FALA).ok).toBe(false);
  });
});

describe("mecanismosDoNicho", () => {
  const lista: MecanismoDeViral[] = [
    { nicho: "pets", tipo: "a", mecanismo: "m1", exemplo: "e1", modelo: true },
    { nicho: "pets", tipo: "b", mecanismo: "m2", exemplo: "e2", modelo: false },
    { nicho: "agro", tipo: "a", mecanismo: "m3", exemplo: "e3", modelo: true },
    { nicho: "medicina", tipo: "c", mecanismo: "m4", exemplo: "e4", modelo: true },
    { nicho: "psicologia", tipo: "d", mecanismo: "m5", exemplo: "e5", modelo: false },
    { nicho: "moda", tipo: "e", mecanismo: "m6", exemplo: "e6", modelo: true },
  ];
  it("o nicho da conta vem primeiro, depois os próximos da mesma família, e o resto completa com tipos diferentes", () => {
    const r = mecanismosDoNicho(lista, "medicina", 4);
    expect(r[0].nicho).toBe("medicina");
    expect(r.map((x) => x.nicho)).toContain("psicologia");
    expect(new Set(r.map((x) => x.tipo)).size).toBe(r.length);
    expect(mecanismosDoNicho(lista, "pets", 3).map((x) => x.nicho)[0]).toBe("pets");
  });
  it("o catálogo do repositório existe e tem os Reels virais lidos pela Forja", async () => {
    const { carregarMecanismos } = await import("@/lib/video/gancho-reescrito");
    const c = carregarMecanismos();
    expect(c.length).toBeGreaterThanOrEqual(30);
    expect(c.every((x) => x.mecanismo && x.exemplo && x.nicho)).toBe(true);
  });
});

describe("o prompt: volta ao da 1ª leva (o Bruno reprovou a ousadia na forma: forte 9 x 18, fraco 14 x 11)", () => {
  const ex: MecanismoDeViral[] = [{ nicho: "saas-b2b", tipo: "provocacao_contraintuitiva", mecanismo: "afirmação paradoxal que desafia o senso comum", exemplo: "Os otimistas são sempre os primeiros a morrer.", modelo: true }];
  const s = sistemaGanchoReescrito(48, ex);
  it("não manda mais ousar na forma nem leva o exemplo de mecanismo", () => {
    expect(s).not.toMatch(/MAIS OUSADIA/);
    expect(s).not.toContain("Os otimistas são sempre os primeiros a morrer.");
  });
  it("segue exigindo a fala como único fato e a promessa entregue no fim", () => {
    expect(s).toMatch(/entreg/i);
    expect(s).toMatch(/nenhum|só o que/i);
  });
  it("o bloco de ousadia continua exportado, mas fora dos prompts", () => {
    expect(blocoDeOusadia(ex)).toMatch(/ordem direta/i);
  });
});

describe("selecionarGancho", () => {
  const cand = [
    { estilo: "promessa-de-resultado", texto: "Mande sua dúvida e eu respondo nos comentários" },
    { estilo: "pergunta-curiosidade", texto: "Por que perdi 30 mil reais contratando cedo?" },
    { estilo: "erro-comum", texto: "O erro foi contratar antes de organizar a agenda." },
    { estilo: "ninguem-te-conta", texto: "Ninguém vê o que realmente está em jogo" },
    { estilo: "numero-que-choca", texto: "Perdi 30 mil reais no primeiro ano." },
  ];
  const llmCom = (resposta: unknown): LLM & { chamadas: number } => { const o = { nome: "claude:claude-haiku-5-5", chamadas: 0, gerar: async () => { o.chamadas++; return JSON.stringify(resposta); } }; return o; };
  it("escolhe pela nota do juiz entre os que passam na trava; o CTA e o 'ninguém' vazio nunca ganham, mesmo com nota alta", async () => {
    const llm = llmCom({ notas: [{ i: 0, tensao: 10, concreto: 10, suportado: true }, { i: 1, tensao: 8, concreto: 8, suportado: true }, { i: 2, tensao: 9, concreto: 8, suportado: true }, { i: 3, tensao: 10, concreto: 9, suportado: true }, { i: 4, tensao: 6, concreto: 7, suportado: true }] });
    const r = await selecionarGancho({ fala: FALA, candidatos: cand, llm });
    expect(r.texto).toBe("O erro foi contratar antes de organizar a agenda.");
    expect(r.estilo).toBe("erro-comum");
    expect(llm.chamadas).toBe(1);
  });
  it("o que o juiz diz que a fala não sustenta sai", async () => {
    const llm = llmCom({ notas: [{ i: 2, tensao: 10, concreto: 10, suportado: false }, { i: 1, tensao: 7, concreto: 7, suportado: true }, { i: 4, tensao: 6, concreto: 6, suportado: true }] });
    expect((await selecionarGancho({ fala: FALA, candidatos: cand, llm })).estilo).toBe("pergunta-curiosidade");
  });
  it("empate: erro comum, ninguém te conta com conteúdo e pergunta vêm antes de afirmação, promessa e número", async () => {
    const llm = llmCom({ notas: [{ i: 1, tensao: 8, concreto: 8, suportado: true }, { i: 2, tensao: 8, concreto: 8, suportado: true }, { i: 4, tensao: 8, concreto: 8, suportado: true }] });
    expect((await selecionarGancho({ fala: FALA, candidatos: cand, llm })).estilo).toBe("erro-comum");
  });
  it("sem modelo ou com resposta ilegível: escolhe pelo código (estilo e especificidade), nunca o primeiro gerado", async () => {
    const r = await selecionarGancho({ fala: FALA, candidatos: cand, llm: null });
    expect(r.texto).not.toBe(cand[0].texto);
    expect(["erro-comum", "pergunta-curiosidade", "ninguem-te-conta"]).toContain(r.estilo);
    const ruim: LLM = { nome: "x", gerar: async () => "nada" };
    expect((await selecionarGancho({ fala: FALA, candidatos: cand, llm: ruim })).texto.length).toBeGreaterThan(0);
  });
  it("todos reprovados na trava: vazio (o founder escreve)", async () => {
    const r = await selecionarGancho({ fala: FALA, candidatos: [cand[0], cand[3]], llm: null });
    expect(r.texto).toBe("");
  });
});
