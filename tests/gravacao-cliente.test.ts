// Espera do status da gravação no navegador: consulta até sair de "pendente", aguenta falha de rede no meio,
// para com sessão expirada, desiste no prazo (o servidor segue sozinho) e para quando a tela sai.
import { afterEach, describe, expect, it, vi } from "vitest";
import { esperarGravacao, mensagemDoStatus } from "@/lib/client/gravacao";

const pendente = { id: "g1", status: "pendente", erro: null, duracao_s: 5, transcricao: null };
const pronta = { ...pendente, status: "transcrita", transcricao: "texto" };

function servidor(respostas: (object | "rede" | 401)[]) {
  let i = 0;
  const fn = vi.fn(async (caminho: string) => {
    void caminho;
    const r = respostas[Math.min(i++, respostas.length - 1)];
    if (r === "rede") throw new TypeError("Failed to fetch");
    if (r === 401) return { ok: false, status: 401, json: async () => ({ codigo: "unauthorized", erro: "Sessão inválida ou expirada." }) };
    return { ok: true, status: 200, json: async () => ({ gravacao: r }) };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("esperarGravacao", () => {
  it("consulta /api/conta/gravacoes/<id> até ficar pronta, passando por uma falha de rede", async () => {
    const fn = servidor([pendente, "rede", pendente, pronta]);
    const esperas: number[] = [];
    const s = await esperarGravacao("g1", { intervaloMs: 1500, esperar: async (ms) => { esperas.push(ms); } });
    expect(s).toEqual(pronta);
    expect(fn).toHaveBeenCalledTimes(4);
    expect(fn.mock.calls[0][0]).toBe("/api/conta/gravacoes/g1");
    expect(esperas).toEqual([1500, 1500, 1500]);
  });

  it("erro no servidor volta na hora, com o código", async () => {
    servidor([{ ...pendente, status: "erro", erro: "qualidade:repetitiva" }]);
    expect(await esperarGravacao("g1", { esperar: async () => {} })).toMatchObject({ status: "erro", erro: "qualidade:repetitiva" });
  });

  it("sessão expirada para de consultar", async () => {
    const fn = servidor([pendente, 401, pronta]);
    await expect(esperarGravacao("g1", { esperar: async () => {} })).rejects.toMatchObject({ status: 401 });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("no prazo, devolve 'pendente' e deixa o servidor terminar", async () => {
    servidor([pendente]);
    let t = 0;
    const s = await esperarGravacao("g1", { intervaloMs: 1000, prazoMs: 3000, agora: () => t, esperar: async (ms) => { t += ms; } });
    expect(s.status).toBe("pendente");
    expect(t).toBe(3000);
  });

  it("sinal cortado (a tela saiu) para as consultas", async () => {
    const fn = servidor([pendente]);
    const controle = new AbortController();
    const s = await esperarGravacao("g1", { sinal: controle.signal, esperar: async () => { controle.abort(); } });
    expect(s.status).toBe("pendente");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("mensagemDoStatus", () => {
  it("pede para gravar de novo com gentileza quando o áudio não deu para entender", () => {
    expect(mensagemDoStatus("qualidade:pouca_fala")).toEqual({ texto: expect.stringContaining("Pode gravar de novo"), regravar: true });
    expect(mensagemDoStatus("vazia").regravar).toBe(true);
    expect(mensagemDoStatus("falhou").texto).toContain("Guardamos o seu áudio");
    expect(mensagemDoStatus("sem_chave").regravar).toBe(false);
  });
});
