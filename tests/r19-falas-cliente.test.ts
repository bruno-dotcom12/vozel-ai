// Rodada 19, Onda 2 (Vitral): as falas reais do founder no navegador (src/lib/client/falas.ts). Validação dos campos como a Forja
// pede (falaRealSchema), o nome só vai marcado, e a gravação pelo PUT do contexto da conta (versão otimista, uma nova leitura no 409).
import { afterEach, describe, expect, it, vi } from "vitest";
import { falaRealSchema, type FalaReal } from "@/lib/motor/contrato";
import {
  avisoDoNome,
  camposDaFala,
  casoDoTrecho,
  CAMPOS_VAZIOS,
  errosDaFala,
  falaDosCampos,
  idDaFala,
  mudarFalas,
  MAX_FALAS,
  type CamposFala,
} from "@/lib/client/falas";

afterEach(() => vi.unstubAllGlobals());

const BOA: CamposFala = {
  caso: "A cliente que ia trocar o aparelho que pingava",
  fala: "Eu já ia comprar outro, achei que tinha acabado.",
  quem: "uma cliente",
  pode_citar_nome: false,
  nome: "",
  memoria_id: "",
};

describe("validação dos campos", () => {
  it("campos vazios pedem as três coisas, cada uma com a sua frase", () => {
    const e = errosDaFala(CAMPOS_VAZIOS);
    expect(Object.keys(e).sort()).toEqual(["caso", "fala", "quem"]);
    expect(e.caso).toMatch(/hist[óo]ria/i);
    expect(e.fala).toMatch(/frase/i);
    expect(e.quem).toMatch(/quem falou/i);
  });

  it("os mesmos limites do contrato: caso 3, fala 5, quem 2 (conta sem espaços nas pontas)", () => {
    expect(errosDaFala({ ...BOA, caso: "  ab  " }).caso).toBeTruthy();
    expect(errosDaFala({ ...BOA, caso: "abc" }).caso).toBeUndefined();
    expect(errosDaFala({ ...BOA, fala: "1234" }).fala).toBeTruthy();
    expect(errosDaFala({ ...BOA, fala: "12345" }).fala).toBeUndefined();
    expect(errosDaFala({ ...BOA, quem: "a" }).quem).toBeTruthy();
    expect(errosDaFala({ ...BOA, quem: "o gestor" }).quem).toBeUndefined();
  });

  it("caixa do nome marcada sem nome pede o nome; desmarcada, não pede", () => {
    expect(errosDaFala({ ...BOA, pode_citar_nome: true, nome: "  " }).nome).toMatch(/nome/i);
    expect(errosDaFala({ ...BOA, pode_citar_nome: true, nome: "Marina" }).nome).toBeUndefined();
    expect(errosDaFala({ ...BOA, pode_citar_nome: false, nome: "" }).nome).toBeUndefined();
  });

  it("o texto das mensagens não traz travessão nem a palavra grátis", () => {
    const todas = Object.values(errosDaFala({ ...CAMPOS_VAZIOS, pode_citar_nome: true })).join(" ");
    expect(todas).not.toMatch(/—|gr[aá]tis|free/i);
  });
});

describe("a fala que sai dos campos", () => {
  it("passa no schema do contrato, com id, e guarda a origem e a história ligada", () => {
    const f = falaDosCampos({ ...BOA, memoria_id: "mem-9" }, { origem: "aprovacao" });
    expect(falaRealSchema.safeParse(f).success).toBe(true);
    expect(f.id).toMatch(/^[a-z0-9]{6,40}$/);
    expect(f).toMatchObject({ caso: BOA.caso, fala: BOA.fala, quem: "uma cliente", pode_citar_nome: false, memoria_id: "mem-9", origem: "aprovacao" });
    expect("nome" in f).toBe(false);
  });

  it("editar mantém o id e a origem que já tinha", () => {
    const f = falaDosCampos({ ...BOA, fala: "Outra frase, agora corrigida." }, { id: "f-antiga", origem: "onboarding" });
    expect(f.id).toBe("f-antiga");
    expect(f.origem).toBe("onboarding");
    expect(f.fala).toBe("Outra frase, agora corrigida.");
  });

  it("tira os espaços das pontas e corta nos limites do contrato", () => {
    const f = falaDosCampos({ ...BOA, caso: `  ${"c".repeat(400)}  `, fala: `${"f".repeat(400)} `, quem: " o gestor " });
    expect(f.caso).toHaveLength(300);
    expect(f.fala).toHaveLength(300);
    expect(f.quem).toBe("o gestor");
  });

  it("o nome fica guardado mesmo com a caixa desmarcada (o motor só o vê marcado e usa para barrar a fala que o traz)", () => {
    const f = falaDosCampos({ ...BOA, nome: " Marina ", pode_citar_nome: false });
    expect(f.nome).toBe("Marina");
    expect(f.pode_citar_nome).toBe(false);
  });

  it("camposDaFala devolve o que a tela mostra ao editar", () => {
    const f: FalaReal = { id: "x1", caso: "Caso", fala: "Fala inteira aqui", quem: "o gestor", nome: "Paulo", pode_citar_nome: true, memoria_id: "m1", origem: "onboarding" };
    expect(camposDaFala(f)).toEqual({ caso: "Caso", fala: "Fala inteira aqui", quem: "o gestor", nome: "Paulo", pode_citar_nome: true, memoria_id: "m1" });
  });

  it("idDaFala usa o id da fala ou f1, f2... pela ordem (o mesmo que o motor)", () => {
    expect(idDaFala({ id: "abc" } as FalaReal, 3)).toBe("abc");
    expect(idDaFala({} as FalaReal, 0)).toBe("f1");
    expect(idDaFala({ id: " " } as FalaReal, 2)).toBe("f3");
  });
});

describe("aviso do nome", () => {
  it("avisa quando o nome aparece na frase sem a caixa marcada (a fala ficaria de fora dos posts)", () => {
    expect(avisoDoNome({ ...BOA, nome: "Marina", fala: "A Marina disse que ia embora." })).toMatch(/n[ãa]o entra/i);
    expect(avisoDoNome({ ...BOA, nome: "marina", caso: "o caso da MARINA" })).toBeTruthy();
    expect(avisoDoNome({ ...BOA, nome: "Márcia", quem: "marcia, uma cliente" })).toBeTruthy();
  });
  it("não avisa com a caixa marcada, sem nome, ou com o nome fora dos textos", () => {
    expect(avisoDoNome({ ...BOA, nome: "Marina", fala: "A Marina disse.", pode_citar_nome: true })).toBeNull();
    expect(avisoDoNome({ ...BOA, nome: "" })).toBeNull();
    expect(avisoDoNome({ ...BOA, nome: "Marina" })).toBeNull();
  });
});

/** /api/conta/contexto de mentira: devolve o contexto, guarda o que a tela gravou e pode falhar com 409 na primeira. */
function servidor(inicial: Record<string, unknown> | null, opcoes: { conflitos?: number } = {}) {
  let atual = { dados: inicial, versao: inicial ? 4 : 0 };
  let conflitos = opcoes.conflitos ?? 0;
  const puts: { versaoEsperada: number; dados: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const corpo = JSON.parse(String(init.body));
        puts.push(corpo);
        if (conflitos > 0) {
          conflitos -= 1;
          atual = { dados: { ...(atual.dados ?? {}), falas_reais: [{ id: "de-outra-aba", caso: "Outro caso", fala: "Fala de outra aba", quem: "um paciente", pode_citar_nome: false }] }, versao: atual.versao + 1 };
          return { ok: false, status: 409, json: async () => ({ erro: "O contexto mudou em outra aba.", codigo: "version_conflict" }) };
        }
        atual = { dados: corpo.dados, versao: atual.versao + 1 };
      }
      return { ok: true, status: 200, json: async () => atual };
    }),
  );
  return puts;
}

describe("gravação pelo contexto da conta", () => {
  it("acrescenta sobre o que já está lá e mantém o resto do contexto", async () => {
    const puts = servidor({ objetivos: ["gerar_clientes"], falas_reais: [{ id: "a", caso: "Caso A", fala: "Fala da A", quem: "uma cliente", pode_citar_nome: false }] });
    const nova = falaDosCampos(BOA, { origem: "onboarding" });
    const lista = await mudarFalas((atuais) => [...atuais, nova]);
    expect(puts).toHaveLength(1);
    expect(puts[0].versaoEsperada).toBe(4);
    expect(puts[0].dados.objetivos).toEqual(["gerar_clientes"]);
    expect((puts[0].dados.falas_reais as FalaReal[]).map((f) => f.id)).toEqual(["a", nova.id]);
    expect(lista.map((f) => f.id)).toEqual(["a", nova.id]);
  });

  it("conta sem contexto ainda: grava só as falas", async () => {
    const puts = servidor(null);
    await mudarFalas((atuais) => [...atuais, falaDosCampos(BOA)]);
    expect(puts[0].versaoEsperada).toBe(0);
    expect(puts[0].dados.falas_reais).toHaveLength(1);
  });

  it("apagar a última deixa a lista vazia (não some o campo)", async () => {
    const puts = servidor({ falas_reais: [{ id: "a", caso: "Caso A", fala: "Fala da A", quem: "uma cliente", pode_citar_nome: false }] });
    await mudarFalas((atuais) => atuais.filter((f) => f.id !== "a"));
    expect(puts[0].dados.falas_reais).toEqual([]);
  });

  it("409 (outra aba gravou antes): lê de novo e aplica a mudança sobre a lista nova, uma vez", async () => {
    const puts = servidor({ objetivos: ["gerar_clientes"] }, { conflitos: 1 });
    const nova = falaDosCampos(BOA);
    const lista = await mudarFalas((atuais) => [...atuais, nova]);
    expect(puts).toHaveLength(2);
    expect(puts[1].versaoEsperada).toBe(5);
    expect((puts[1].dados.falas_reais as FalaReal[]).map((f) => f.id)).toEqual(["de-outra-aba", nova.id]);
    expect(lista.map((f) => f.id)).toEqual(["de-outra-aba", nova.id]);
  });

  it("dois conflitos seguidos: o erro chega à tela", async () => {
    servidor({ objetivos: [] }, { conflitos: 2 });
    await expect(mudarFalas((a) => [...a, falaDosCampos(BOA)])).rejects.toMatchObject({ status: 409 });
  });

  it(`passou de ${MAX_FALAS}: recusa antes de gravar, com a frase em português`, async () => {
    const cheia = Array.from({ length: MAX_FALAS }, (_, i) => ({ id: `f${i}`, caso: `Caso ${i}`, fala: `Fala número ${i}`, quem: "uma cliente", pode_citar_nome: false }));
    const puts = servidor({ falas_reais: cheia });
    await expect(mudarFalas((a) => [...a, falaDosCampos(BOA)])).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/at[ée] 30/) });
    expect(puts).toHaveLength(0);
  });
});

describe("o caso que a tela sugere a partir da história do post", () => {
  it("usa a primeira frase quando cabe em 160 caracteres", () => {
    expect(casoDoTrecho("A cliente quase desistiu no primeiro mês. Hoje indica a gente para as amigas.")).toBe("A cliente quase desistiu no primeiro mês.");
  });
  it("sem ponto final nem frase curta, usa o texto todo se couber", () => {
    expect(casoDoTrecho("  A cliente que ia trocar o aparelho   que pingava ")).toBe("A cliente que ia trocar o aparelho que pingava");
  });
  it("texto longo é cortado numa palavra, sem reticências", () => {
    const longo = "palavra ".repeat(60).trim();
    const c = casoDoTrecho(longo);
    expect(c.length).toBeLessThanOrEqual(160);
    expect(c.endsWith("palavra")).toBe(true);
    expect(c).not.toMatch(/…|\.\.\./);
  });
  it("não passa do limite do contrato", () => {
    expect(casoDoTrecho("x".repeat(500)).length).toBeLessThanOrEqual(300);
  });
});
