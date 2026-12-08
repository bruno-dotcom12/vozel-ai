// Rodada 19, Onda 5, J2 (decisão do Bruno, 07/10): a nota do avaliador deixa de decidir e fica só como alerta, até ser recalibrada com notas frescas
// (ela concorda com o Bruno em 46% dos pares). Atrás de NOTAS_R19=1: sem a chave o ciclo é o de sempre.
import { afterEach, describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import type { ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { avisoDoCiclo, cicloDoPost } from "@/lib/motor/ciclo";

afterEach(() => { delete process.env.NOTAS_R19; });

const post = (gancho: string) => ({ id: "p", gancho, slides: [{ titulo: gancho, texto: "" }, { titulo: "Meio", texto: "Texto." }], legendas: { instagram: "L" }, rede_principal: "instagram", formato: "carrossel" }) as unknown as PostGerado;
const res = (nota: number, portao: { regra: string; motivo: string }[] = []): ResultadoAvaliacao =>
  ({ nota, criterios: {} as ResultadoAvaliacao["criterios"], descontos: [{ criterio: "gancho", pontos: 100 - nota, motivo: "Fraco.", por: "modelo" }], zerado: false, reescrever: ["gancho"], portao: portao as ResultadoAvaliacao["portao"], dolares: 0.01, respostas: [] });

function deps(notas: Record<string, ResultadoAvaliacao>) {
  const c = { reescritas: 0 };
  return {
    c,
    d: {
      avaliar: async (p: PostGerado) => notas[p.gancho] ?? res(10, [{ regra: "voz_ia", motivo: "x" }]),
      reescrever: async (p: PostGerado) => (c.reescritas++, post(`${p.gancho} v2`)),
      acabar: (p: PostGerado) => p,
      prazoMs: 300_000,
      voltas: 1,
      // sem a 3ª volta: uma reescrita no máximo, para o teste contar certo
      terceiraSeSobrarMs: 1e9,
    },
  };
}

describe("a nota abaixo de 80 não reescreve o post inteiro com NOTAS_R19=1", () => {
  it("sem a chave: nota 40 reescreve e a versão de nota maior fica (como sempre)", async () => {
    const { c, d } = deps({ "G": res(40), "G v2": res(90) });
    const r = await cicloDoPost(post("G"), d);
    expect(c.reescritas).toBe(1);
    expect(r.post.gancho).toBe("G v2");
  });
  it("com a chave: a nota baixa sozinha não dispara a reescrita; o post fica como veio", async () => {
    process.env.NOTAS_R19 = "1";
    const { c, d } = deps({ "G": res(40), "G v2": res(90) });
    const r = await cicloDoPost(post("G"), d);
    expect(c.reescritas).toBe(0);
    expect(r.post.gancho).toBe("G");
    // a nota continua gravada e o alerta continua dizendo o que ficou fraco
    expect(r.post.avaliacao?.nota).toBe(40);
    expect(r.post.avaliacao?.aviso).toMatch(/Nota 40 de 100/);
  });
  it("com a chave: o portão aberto (voz de IA) ainda dispara a reescrita", async () => {
    process.env.NOTAS_R19 = "1";
    const { c, d } = deps({ "G": res(95, [{ regra: "voz_ia", motivo: "A lâmina 2 tem cara de IA." }]), "G v2": res(95) });
    const r = await cicloDoPost(post("G"), d);
    expect(c.reescritas).toBe(1);
    expect(r.post.gancho).toBe("G v2");
  });
});

describe("entre versões, a nota maior não ganha sozinha com NOTAS_R19=1", () => {
  const abertas = [{ regra: "voz_ia", motivo: "Cara de IA." }];
  it("sem a chave: a de nota maior ganha mesmo com o mesmo portão aberto", async () => {
    const { d } = deps({ "G": res(60, abertas), "G v2": res(75, abertas) });
    const r = await cicloDoPost(post("G"), d);
    expect(r.post.gancho).toBe("G v2");
  });
  it("com a chave: no empate de portões fica a versão que já estava", async () => {
    process.env.NOTAS_R19 = "1";
    const { d } = deps({ "G": res(60, abertas), "G v2": res(75, abertas) });
    const r = await cicloDoPost(post("G"), d);
    expect(r.post.gancho).toBe("G");
  });
  it("com a chave: a versão com menos portões abertos ganha, mesmo com nota menor", async () => {
    process.env.NOTAS_R19 = "1";
    const { d } = deps({ "G": res(90, abertas), "G v2": res(70) });
    const r = await cicloDoPost(post("G"), d);
    expect(r.post.gancho).toBe("G v2");
  });
  it("com a chave: a versão zerada nunca ganha", async () => {
    process.env.NOTAS_R19 = "1";
    const { d } = deps({ "G": res(50, abertas), "G v2": { ...res(95), zerado: true } });
    const r = await cicloDoPost(post("G"), d);
    expect(r.post.gancho).toBe("G");
  });
});

describe("o aviso da nota segue como alerta", () => {
  it("abaixo de 80 o aviso existe, com a chave ou sem ela", () => {
    expect(avisoDoCiclo(res(55))).toMatch(/Nota 55 de 100/);
    process.env.NOTAS_R19 = "1";
    expect(avisoDoCiclo(res(55))).toMatch(/Nota 55 de 100/);
  });
});
