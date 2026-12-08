// Rodada 18, fidelidade aos fatos: o juiz dentro do avaliador. Ligado só com FIDELIDADE=1 e com a conta dada na entrada;
// roda ao lado da avaliação principal, soma o custo e põe o portão "fidelidade" na avaliação, sem mexer na nota.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { avaliarPost } from "@/lib/qualidade/avaliador";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const post = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "Cliente sumiu depois do orçamento",
  slides: [
    { titulo: "Cliente sumiu", texto: "A dona de uma loja pediu orçamento e sumiu por duas semanas." },
    { titulo: "A volta", texto: "Quando voltou, ela disse \"Eu só precisava de alguém que explicasse o preço\" e fechou o pedido." },
  ],
  legendas: { instagram: "Orçamento sem explicação perde cliente." },
  hashtags: [],
  padrao_inspirador: "x",
  por_que: "",
} as unknown as PostGerado;

const llm = (resposta: string): LLM & { chamadas: number } => {
  const l = { nome: "falso", chamadas: 0, gerar: async () => (l.chamadas++, resposta) };
  return l;
};
const ACHA = JSON.stringify({ critica: "x", achados: [{ tipo: "fala", trecho: "ela disse \"Eu só precisava de alguém que explicasse o preço\"", por_que: "A fala não está nas fontes." }], resultado: "Fail" });
const entrada = (juiz?: LLM, extra: Partial<EntradaAvaliacao> = {}): EntradaAvaliacao => ({
  fontes: ["A empresa vende software de orçamento para lojas. Uma cliente voltou depois de duas semanas e fechou o pedido."],
  arquetipos_recentes: [],
  nicho: "outro",
  regionalismo: null,
  objetivo: null,
  ...(juiz ? { fidelidade: { conta: { marca: "Orça Fácil", voz: { tipo: "marca" as const } }, llm: juiz } } : {}),
  ...extra,
});

let chave: string | undefined;
let flag: string | undefined;
beforeEach(() => {
  chave = process.env.ANTHROPIC_API_KEY;
  flag = process.env.FIDELIDADE;
  delete process.env.ANTHROPIC_API_KEY;
});
afterEach(() => {
  if (chave === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = chave;
  if (flag === undefined) delete process.env.FIDELIDADE;
  else process.env.FIDELIDADE = flag;
});

describe("avaliarPost com o juiz de fidelidade", () => {
  it("ligado: o achado vira o portão 'fidelidade' e a nota fica a mesma", async () => {
    const sem = await avaliarPost(post, entrada());
    process.env.FIDELIDADE = "1";
    const juiz = llm(ACHA);
    const com = await avaliarPost(post, entrada(juiz));
    expect(juiz.chamadas).toBe(1);
    expect(com.portao.filter((p) => p.regra === "fidelidade")).toHaveLength(1);
    expect(com.nota).toBe(sem.nota);
    expect(com.criterios).toEqual(sem.criterios);
  });

  it("desligado (sem FIDELIDADE=1): o juiz nem é chamado e a avaliação é a de sempre", async () => {
    delete process.env.FIDELIDADE;
    const juiz = llm(ACHA);
    const r = await avaliarPost(post, entrada(juiz));
    expect(juiz.chamadas).toBe(0);
    expect(r.portao.some((p) => p.regra === "fidelidade")).toBe(false);
  });

  it("ligado mas sem a conta na entrada: nada muda", async () => {
    process.env.FIDELIDADE = "1";
    const r = await avaliarPost(post, entrada());
    expect(r.portao.some((p) => p.regra === "fidelidade")).toBe(false);
  });

  it("só código (so_codigo): sem chamada de modelo, também a de fidelidade", async () => {
    process.env.FIDELIDADE = "1";
    const juiz = llm(ACHA);
    await avaliarPost(post, entrada(juiz, { so_codigo: true }));
    expect(juiz.chamadas).toBe(0);
  });

  it("o juiz que erra não derruba a avaliação: sem portão de fidelidade", async () => {
    process.env.FIDELIDADE = "1";
    const quebrado: LLM = { nome: "falso", gerar: async () => { throw new Error("fora do ar"); } };
    const r = await avaliarPost(post, entrada(quebrado));
    expect(r.portao.some((p) => p.regra === "fidelidade")).toBe(false);
  });
});
