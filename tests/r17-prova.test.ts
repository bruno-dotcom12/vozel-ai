// Rodada 17 (Prisma, Frente A): a prova curta de uma regra aprovada. A mesma pauta escrita com e sem a regra, lida pelo
// juiz às cegas nas duas ordens (vitória só quando as duas concordam); "liga" quando a versão com a regra ganha ou
// empata em todos os pares. O motor e o juiz são falsos aqui (sem custo).
import { describe, expect, it, vi } from "vitest";
import type { PostGerado } from "@/lib/types";
import { provaSchema, type RegraMotor } from "@/lib/regras-motor/contrato";
import { escolherPautas, exigeImagem, provarRegra, textoParaJuiz, TETO_PROVA_CADEIA_USD, type DepsDaProva, type PautaDaProva } from "@/lib/regras-motor/prova";
import type { ChamarPar } from "@/lib/qualidade/avaliador/pares";

const regra = (extra: Partial<RegraMotor> = {}): RegraMotor => ({
  id: "3f2a9c1e-7b4d-4e0a-9c11-5d6e8f0a1b2c",
  estado: "aprovada",
  principio: "Cada lâmina entrega uma coisa que o leitor pode usar na mesma hora, dita com as palavras dele.",
  pergunta: null,
  alcance: { etapas: ["escritor"], formatos: [] },
  origem: [],
  proposta: { principio: "Cada lâmina entrega uma coisa que o leitor pode usar na mesma hora.", por_que: "", alcance: { etapas: ["escritor"], formatos: [] }, pergunta: null, portao_em_codigo: null, ja_coberto_por: [] },
  sob_medida: { passou: true, achados: [] },
  validacao: null,
  prova: null,
  comentario_bruno: null,
  criada_em: "2026-10-07T00:00:00.000Z",
  decidida_em: "2026-10-07T01:00:00.000Z",
  ligada_em: null,
  ...extra,
});

const pauta = (id: string, nicho: string, formato: PautaDaProva["formato"] = "carrossel", fio = false): PautaDaProva => ({ id, nicho, formato, fio, amostra: "r16", post_id: `${id}-p1`, post_original: { id: `${id}-p1` } });
const BANCO: PautaDaProva[] = [
  pauta("c-pets", "pets"),
  pauta("c-fitness", "fitness"),
  pauta("c-imob", "imobiliario"),
  pauta("c-alim", "alimentacao"),
  pauta("u-fit1", "fitness", "imagem-unica"),
  pauta("u-fit2", "fitness", "imagem-unica"),
  pauta("r-saas1", "saas-b2b", "roteiro"),
  pauta("r-saas2", "saas-b2b", "roteiro"),
  pauta("f-fin1", "fintech", "carrossel", true),
  pauta("f-fin2", "fintech", "carrossel", true),
];

/** Um post só com texto: a versão "com" leva o marcador [[COM]], a "sem" leva [[SEM]] (só o juiz falso lê isso). */
const postDe = (id: string, versao: "COM" | "SEM"): PostGerado =>
  ({
    id: `${id}-${versao}`,
    rede_principal: "instagram",
    formato: "carrossel",
    template: "capa-gancho",
    gancho: `Gancho ${versao}`,
    slides: [{ titulo: `Capa [[${versao}]]`, texto: "" }, { titulo: "", texto: "Segunda lâmina." }],
    legendas: { instagram: `Legenda [[${versao}]]` },
    hashtags: [],
    padrao_inspirador: "x",
    por_que: `vem da regra: ${versao}`,
    principio_aplicado: versao === "COM" ? "3f2a9c1e" : null,
  }) as unknown as PostGerado;

const motorFalso = (dolares = 0.06) => {
  const chamadas: { pauta: string; regras: RegraMotor[] }[] = [];
  const motor: DepsDaProva["motor"] = async (p, regras) => {
    chamadas.push({ pauta: p.id, regras: [...regras] });
    return { post: postDe(p.id, regras.length ? "COM" : "SEM"), dolares };
  };
  return Object.assign(motor, { chamadas });
};

/** O juiz falso por pauta: "com" ou "sem" escolhe a versão com o marcador; "empate" sempre diz "1" (viés de posição). */
const juizFalso = (quem: Record<string, "com" | "sem" | "empate"> | ("com" | "sem" | "empate"), dolares = 0.021) => {
  const vistos: { primeiro: string; segundo: string }[] = [];
  const chamar: ChamarPar = async (primeiro, segundo) => {
    vistos.push({ primeiro: primeiro.texto ?? "", segundo: segundo.texto ?? "" });
    const nome = (t: string) => (t.includes("[[COM]]") ? "COM" : "SEM");
    const pauta = primeiro.id.split(":")[0];
    const q = typeof quem === "string" ? quem : (quem[pauta] ?? "empate");
    if (q === "empate") return { escolha: "1", certeza: "baixa", motivo: "Não deu para decidir.", dolares };
    const alvo = q === "com" ? "COM" : "SEM";
    return { escolha: nome(primeiro.texto ?? "") === alvo ? "1" : "2", certeza: "alta", motivo: `O post ${alvo} é melhor.`, dolares };
  };
  return Object.assign(chamar, { vistos });
};

const deps = (motor: DepsDaProva["motor"], chamarJuiz: ChamarPar, extra: Partial<DepsDaProva> = {}): DepsDaProva => ({ motor, chamarJuiz, agora: () => new Date("2026-10-07T02:00:00.000Z"), ...extra });

describe("provarRegra: o veredicto", () => {
  it("liga quando a versão com a regra ganha os dois pares", async () => {
    const motor = motorFalso();
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso("com")));
    expect(r.status).toBe("provada");
    if (r.status !== "provada") return;
    expect(r.prova.resultado).toBe("liga");
    expect(r.prova.pares).toHaveLength(2);
    expect(r.prova.pares.every((p) => p.vencedor === "com" && p.certeza === "alta")).toBe(true);
    expect(r.prova.custo_usd).toBeCloseTo(4 * 0.06 + 2 * 2 * 0.021, 5);
    expect(r.prova.em).toBe("2026-10-07T02:00:00.000Z");
    expect(provaSchema.safeParse(r.prova).success).toBe(true);
  });

  it("liga quando ganha um e empata o outro", async () => {
    const motor = motorFalso();
    const escolhidas = escolherPautas(regra(), BANCO);
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso({ [escolhidas[0].id]: "com", [escolhidas[1].id]: "empate" })));
    expect(r.status === "provada" && r.prova.resultado).toBe("liga");
    expect(r.status === "provada" && r.prova.pares.map((p) => p.vencedor)).toEqual(["com", "empate"]);
  });

  it("reprova com uma derrota e para cedo: o segundo par nem é escrito nem julgado (economiza)", async () => {
    const motor = motorFalso();
    const juiz = juizFalso("sem");
    const r = await provarRegra(regra(), BANCO, deps(motor, juiz));
    expect(r.status === "provada" && r.prova.resultado).toBe("reprova");
    expect(r.status === "provada" && r.prova.pares).toHaveLength(1);
    expect(motor.chamadas).toHaveLength(2);
    expect(juiz.vistos).toHaveLength(2);
    expect(r.status === "provada" && r.prova.pares[0].vencedor).toBe("sem");
  });

  it("com completo: roda os dois pares mesmo depois da derrota", async () => {
    const motor = motorFalso();
    const escolhidas = escolherPautas(regra(), BANCO);
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso({ [escolhidas[0].id]: "sem", [escolhidas[1].id]: "com" })), { parar_na_derrota: false });
    expect(r.status === "provada" && r.prova.pares.map((p) => p.vencedor)).toEqual(["sem", "com"]);
    expect(r.status === "provada" && r.prova.resultado).toBe("reprova");
  });

  it("a certeza do par é a menor das duas ordens e o porquê diz qual versão veio primeiro", async () => {
    const chamar: ChamarPar = async (primeiro) => ({ escolha: primeiro.texto?.includes("[[COM]]") ? "1" : "2", certeza: primeiro.texto?.includes("[[COM]]") ? "alta" : "media", motivo: "motivo da ordem", dolares: 0 });
    const r = await provarRegra(regra(), BANCO, deps(motorFalso(), chamar));
    expect(r.status === "provada" && r.prova.pares[0].certeza).toBe("media");
    expect(r.status === "provada" && r.prova.pares[0].porque).toMatch(/com a regra veio primeiro/);
    expect(r.status === "provada" && r.prova.pares[0].porque).toMatch(/sem a regra veio primeiro/);
    expect(r.status === "provada" && r.prova.pares[0].porque.length).toBeLessThanOrEqual(800);
  });
});

describe("provarRegra: a mesma pauta, às cegas", () => {
  it("o motor recebe a mesma pauta com [] e com a regra (forçada como ligada); o juiz lê as duas ordens", async () => {
    const motor = motorFalso();
    const juiz = juizFalso("com");
    await provarRegra(regra(), BANCO, deps(motor, juiz));
    const [semC, comC] = [motor.chamadas.find((c) => c.regras.length === 0)!, motor.chamadas.find((c) => c.regras.length === 1)!];
    expect(semC.pauta).toBe(comC.pauta);
    expect(comC.regras[0]).toMatchObject({ id: regra().id, estado: "ligada", principio: regra().principio });
    expect(juiz.vistos).toHaveLength(4);
    expect(juiz.vistos[0].primeiro).toBe(juiz.vistos[1].segundo);
    expect(juiz.vistos[0].segundo).toBe(juiz.vistos[1].primeiro);
  });

  it("o juiz vê só o texto da peça (lâminas e legenda): nada que diga qual é a versão com a regra", () => {
    const t = textoParaJuiz(postDe("x", "COM").slides.length ? ({ ...postDe("x", "COM"), por_que: "SEGREDO_DA_REGRA", principio_aplicado: "SEGREDO_DA_REGRA" } as PostGerado) : postDe("x", "COM"));
    expect(t).toMatch(/Lâminas:/);
    expect(t).toMatch(/Legenda:/);
    expect(t).not.toMatch(/SEGREDO_DA_REGRA|3f2a9c1e/);
  });
});

describe("escolherPautas", () => {
  it("duas pautas do alcance da regra: carrossel só carrossel, e de nichos diferentes quando dá", () => {
    const r = regra({ alcance: { etapas: ["escritor"], formatos: ["carrossel"] } });
    const e = escolherPautas(r, BANCO);
    expect(e).toHaveLength(2);
    expect(e.every((p) => p.formato === "carrossel")).toBe(true);
    expect(new Set(e.map((p) => p.nicho)).size).toBe(2);
    expect(escolherPautas(r, BANCO).map((p) => p.id)).toEqual(e.map((p) => p.id));
  });

  it("alcance de roteiro só pega roteiro; sem formato, todos, e a escolha é estável para a mesma regra", () => {
    expect(escolherPautas(regra({ alcance: { etapas: ["roteiro"], formatos: ["roteiro"] } }), BANCO).every((p) => p.formato === "roteiro")).toBe(true);
    const a = escolherPautas(regra(), BANCO);
    expect(a).toHaveLength(2);
    expect(escolherPautas(regra(), BANCO).map((p) => p.id)).toEqual(a.map((p) => p.id));
  });

  it("menos de duas pautas no alcance: devolve só as que há", () => {
    expect(escolherPautas(regra({ alcance: { etapas: ["escritor"], formatos: ["citacao"] } }), BANCO)).toHaveLength(0);
  });
});

describe("provarRegra: quando não prova (nunca reprova por erro)", () => {
  it("regra de arte ou de imagem precisa de prova com imagem: avisa o Maestro e não chama nada", async () => {
    const motor = motorFalso();
    const juiz = juizFalso("com");
    for (const etapas of [["arte"], ["imagem"], ["escritor", "arte"]] as const) {
      const r = await provarRegra(regra({ alcance: { etapas: [...etapas], formatos: [] } }), BANCO, deps(motor, juiz));
      expect(r.status).toBe("nao_provada");
      expect(r.status === "nao_provada" && r.motivo).toMatch(/Maestro/);
    }
    expect(motor.chamadas).toHaveLength(0);
    expect(juiz.vistos).toHaveLength(0);
    expect(exigeImagem(regra({ alcance: { etapas: ["estrategista", "escritor"], formatos: [] } }))).toBe(false);
  });

  it("estimativa acima do teto da prova: não gasta nada", async () => {
    const motor = motorFalso();
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso("com"), { custoEstimado: () => 0.2 }));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/teto/i);
    expect(motor.chamadas).toHaveLength(0);
  });

  it("pautas de menos no banco para o alcance: não prova", async () => {
    const r = await provarRegra(regra({ alcance: { etapas: ["escritor"], formatos: ["citacao"] } }), BANCO, deps(motorFalso(), juizFalso("com")));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/pautas/);
  });

  it("o teto do terminal estourando (conferirTeto lança) vira 'nao_provada', sem lançar", async () => {
    const motor = motorFalso();
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso("com"), { conferirTeto: () => { throw new Error("Teto de prisma (US$ 1.4)"); } }));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/Teto de prisma/);
    expect(motor.chamadas).toHaveLength(0);
  });

  it("o motor falhando não vira derrota da regra", async () => {
    const r = await provarRegra(regra(), BANCO, deps(async () => { throw new Error("o escritor não respondeu"); }, juizFalso("com")));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/o escritor não respondeu/);
  });

  it("o juiz falhando não vira derrota da regra", async () => {
    const chamar: ChamarPar = async () => { throw new Error("O avaliador não escolheu um dos dois."); };
    const r = await provarRegra(regra(), BANCO, deps(motorFalso(), chamar));
    expect(r.status).toBe("nao_provada");
  });
});

/** Como o motor da Forja recusa a prova que não mediria nada (prova-motor.ts, ProvaSemEfeito): antes de gastar. */
class ProvaSemEfeito extends Error {
  constructor() {
    super("Nenhuma regra da lista entra no pedido desta pauta (outra etapa, outro formato ou regra não ligada): a prova não mediria nada.");
  }
}

describe("provarRegra: a ordem das chamadas e a prova sem efeito", () => {
  it("escreve primeiro a versão com a regra e depois a sem, uma de cada vez (o cache do sistema esquenta uma vez só)", async () => {
    const motor = motorFalso();
    await provarRegra(regra(), BANCO, deps(motor, juizFalso("com")));
    expect(motor.chamadas.map((c) => c.regras.length)).toEqual([1, 0, 1, 0]);
  });

  it("pauta em que a regra não entra no pedido (ProvaSemEfeito, antes de gastar): pula, nem escreve o lado sem, e tenta a próxima", async () => {
    const primeira = escolherPautas(regra(), BANCO)[0];
    const chamadas: { pauta: string; n: number }[] = [];
    const motor: DepsDaProva["motor"] = async (p, regras) => {
      chamadas.push({ pauta: p.id, n: regras.length });
      if (p.id === primeira.id && regras.length) throw new ProvaSemEfeito();
      return { post: postDe(p.id, regras.length ? "COM" : "SEM"), dolares: 0.05 };
    };
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso("com")));
    expect(r.status).toBe("provada");
    if (r.status !== "provada") return;
    expect(r.prova.pares).toHaveLength(2);
    expect(r.prova.pares.map((p) => p.pauta)).not.toContain(primeira.id);
    expect(chamadas.filter((c) => c.pauta === primeira.id)).toEqual([{ pauta: primeira.id, n: 1 }]);
    expect(r.prova.custo_usd).toBeCloseTo(4 * 0.05 + 2 * 2 * 0.021, 5);
  });

  it("ProvaSemEfeito em todas as pautas: não prova, repete o motivo do motor e não gasta nada", async () => {
    const chamadas: number[] = [];
    const gastos: number[] = [];
    const motor: DepsDaProva["motor"] = async (_p, regras) => {
      chamadas.push(regras.length);
      if (regras.length) throw new ProvaSemEfeito();
      return { post: postDe("x", "SEM"), dolares: 0.05 };
    };
    const r = await provarRegra(regra(), BANCO, deps(motor, juizFalso("com"), { aoGastar: (_r, d) => gastos.push(d) }));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/não mediria nada/);
    expect(chamadas.every((n) => n === 1)).toBe(true);
    expect(gastos).toEqual([]);
  });

  it("regra com estrategista e escritor: só a escrita é provada, e o porquê de cada par avisa", async () => {
    const r = await provarRegra(regra({ alcance: { etapas: ["estrategista", "escritor"], formatos: [] } }), BANCO, deps(motorFalso(), juizFalso("com")));
    expect(r.status === "provada" && r.prova.pares.every((p) => /^\(só a parte de escrita foi provada/.test(p.porque))).toBe(true);
    const so = await provarRegra(regra(), BANCO, deps(motorFalso(), juizFalso("com")));
    expect(so.status === "provada" && so.prova.pares.some((p) => /só a parte de escrita/.test(p.porque))).toBe(false);
  });
});

// ---------- regra só do estrategista: a cadeia inteira, 1 par (decisão do Bruno, 07/10) ----------

describe("provarRegra: regra só do estrategista (a cadeia inteira, 1 par, teto de US$ 0,70)", () => {
  const doEstrategista = (extra: Partial<RegraMotor> = {}) => regra({ alcance: { etapas: ["estrategista"], formatos: [] }, ...extra });
  const comCadeia = (cadeia: DepsDaProva["motor"], juiz: ChamarPar, extra: Partial<DepsDaProva> = {}) => ({ ...deps(motorFalso(), juiz, extra), cadeia });

  it("usa a cadeia, não a escrita: 1 par, a versão com a regra primeiro, e liga quando ela ganha ou empata", async () => {
    const escrita = motorFalso();
    const cadeia = motorFalso(0.3);
    for (const quem of ["com", "empate"] as const) {
      const r = await provarRegra(doEstrategista(), BANCO, { ...comCadeia(cadeia, juizFalso(quem)), motor: escrita });
      expect(r.status === "provada" && r.prova.resultado).toBe("liga");
      expect(r.status === "provada" && r.prova.pares).toHaveLength(1);
    }
    expect(escrita.chamadas).toHaveLength(0);
    expect(cadeia.chamadas.map((c) => c.regras.length)).toEqual([1, 0, 1, 0]);
    expect(cadeia.chamadas[0].regras[0]).toMatchObject({ estado: "ligada" });
  });

  it("reprova quando a versão sem a regra ganha", async () => {
    const r = await provarRegra(doEstrategista(), BANCO, comCadeia(motorFalso(0.3), juizFalso("sem")));
    expect(r.status === "provada" && r.prova.resultado).toBe("reprova");
    expect(r.status === "provada" && r.prova.pares[0].vencedor).toBe("sem");
  });

  it("o porquê avisa que é a cadeia inteira e que cada lado pode contar uma história diferente", async () => {
    const r = await provarRegra(doEstrategista(), BANCO, comCadeia(motorFalso(0.3), juizFalso("com")));
    expect(r.status === "provada" && r.prova.pares[0].porque).toMatch(/cadeia inteira/);
    expect(r.status === "provada" && r.prova.pares[0].porque).toMatch(/histórias diferentes/);
    expect(r.status === "provada" && r.prova.pares[0].porque.length).toBeLessThanOrEqual(800);
  });

  it("o teto de US$ 0,70 vale só nele: a mesma conta (US$ 0,30 por chamada) passaria de 0,45 na prova de escrita", async () => {
    const gastos: [string, number][] = [];
    const r = await provarRegra(doEstrategista(), BANCO, comCadeia(motorFalso(0.3), juizFalso("com", 0.021), { aoGastar: (rot, d) => gastos.push([rot, d]) }));
    expect(r.status).toBe("provada");
    expect(r.status === "provada" && r.prova.custo_usd).toBeCloseTo(2 * 0.3 + 2 * 0.021, 5);
    expect(TETO_PROVA_CADEIA_USD).toBe(0.7);
    expect(gastos.map(([rot]) => rot).filter((x) => /cadeia-com|cadeia-sem|juiz/.test(x))).toHaveLength(3);
    const escrita = await provarRegra(regra(), BANCO, deps(motorFalso(0.3), juizFalso("com")));
    expect(escrita.status).toBe("nao_provada");
  });

  it("estimativa da cadeia acima do teto de 0,70, ou custo real que o estoura no meio: não prova", async () => {
    const alta = await provarRegra(doEstrategista(), BANCO, comCadeia(motorFalso(0.3), juizFalso("com"), { custoEstimadoCadeia: () => 0.4 }));
    expect(alta.status).toBe("nao_provada");
    expect(alta.status === "nao_provada" && alta.motivo).toMatch(/teto/i);
    const estoura = await provarRegra(doEstrategista(), BANCO, comCadeia(motorFalso(0.5), juizFalso("com")));
    expect(estoura.status).toBe("nao_provada");
  });

  it("sem o motor da cadeia nas dependências: não prova e diz o que falta, sem chamar nada", async () => {
    const motor = motorFalso();
    const r = await provarRegra(doEstrategista(), BANCO, deps(motor, juizFalso("com")));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/cadeia/);
    expect(motor.chamadas).toHaveLength(0);
  });

  it("a cadeia pode devolver formatos diferentes nos dois lados: o juiz compara como duas versões da vaga, sem lançar", async () => {
    const cadeia: DepsDaProva["motor"] = async (p, regras) => {
      const post = postDe(p.id, regras.length ? "COM" : "SEM");
      return { post: regras.length ? ({ ...post, formato: "imagem-unica" } as PostGerado) : post, dolares: 0.3 };
    };
    const r = await provarRegra(doEstrategista(), BANCO, comCadeia(cadeia, juizFalso("com")));
    expect(r.status).toBe("provada");
  });

  it("ProvaSemEfeito da cadeia (antes de gastar) pula a pauta e tenta a próxima", async () => {
    const primeira = escolherPautas(doEstrategista(), BANCO, 1)[0];
    const chamadas: { pauta: string; n: number }[] = [];
    const cadeia: DepsDaProva["motor"] = async (p, regras) => {
      chamadas.push({ pauta: p.id, n: regras.length });
      if (p.id === primeira.id && regras.length) throw new ProvaSemEfeito();
      return { post: postDe(p.id, regras.length ? "COM" : "SEM"), dolares: 0.3 };
    };
    const r = await provarRegra(doEstrategista(), BANCO, comCadeia(cadeia, juizFalso("com")));
    expect(r.status === "provada" && r.prova.pares[0].pauta).not.toBe(primeira.id);
    expect(chamadas.filter((c) => c.pauta === primeira.id)).toEqual([{ pauta: primeira.id, n: 1 }]);
  });

  it("prova num carrossel (o formato dominante) quando o alcance deixa, e no formato da regra quando ela o restringe", () => {
    for (let i = 0; i < 20; i++) {
      const r = doEstrategista({ id: `${String(i).padStart(8, "0")}-7b4d-4e0a-9c11-5d6e8f0a1b2c` });
      const p = escolherPautas(r, BANCO, 1)[0];
      expect(p.formato === "carrossel" && !p.fio, p.id).toBe(true);
    }
    const imagem = escolherPautas(doEstrategista({ alcance: { etapas: ["estrategista"], formatos: ["imagem-unica"] } }), BANCO, 1)[0];
    expect(imagem.formato).toBe("imagem-unica");
  });

  it("a cadeia cobre vídeo (R18): a pauta de roteiro entra para a regra só do estrategista e só de roteiro, e a prova liga quando ela ganha ou empata", async () => {
    // O padrão continua sendo o carrossel (o formato dominante) quando o alcance deixa.
    for (let i = 0; i < 20; i++) expect(escolherPautas(doEstrategista({ id: `${String(i).padStart(8, "0")}-7b4d-4e0a-9c11-5d6e8f0a1b2c` }), BANCO, 1)[0].formato).not.toBe("roteiro");
    const soDeRoteiro = doEstrategista({ alcance: { etapas: ["estrategista"], formatos: ["roteiro"] } });
    expect(escolherPautas(soDeRoteiro, BANCO, 1)[0].formato).toBe("roteiro");
    for (const quem of ["com", "empate"] as const) {
      const cadeia = motorFalso(0.3);
      const r = await provarRegra(soDeRoteiro, BANCO, comCadeia(cadeia, juizFalso(quem)));
      expect(r.status).toBe("provada");
      expect(r.status === "provada" && r.prova.resultado).toBe("liga");
      expect(r.status === "provada" && r.prova.pares).toHaveLength(1);
      expect(r.status === "provada" && r.prova.pares[0].formato).toBe("roteiro");
      // A cadeia recebe a pauta de roteiro, a versão com a regra primeiro e a sem a regra depois.
      expect(cadeia.chamadas.map((c) => c.regras.length)).toEqual([1, 0]);
      expect(cadeia.chamadas.every((c) => c.pauta.startsWith("r-saas"))).toBe(true);
    }
  });

  it("a regra só do estrategista e só de roteiro reprova com uma derrota, como as outras (a prova de roteiro vale tanto quanto a de carrossel)", async () => {
    const r = await provarRegra(doEstrategista({ alcance: { etapas: ["estrategista"], formatos: ["roteiro"] } }), BANCO, comCadeia(motorFalso(0.3), juizFalso("sem")));
    expect(r.status === "provada" && r.prova.resultado).toBe("reprova");
  });

  it("sem pauta de roteiro no banco, a regra só de roteiro não se prova (mas diz quantas faltam, não que o vídeo não é coberto)", async () => {
    const semRoteiro = BANCO.filter((p) => p.formato !== "roteiro");
    const r = await provarRegra(doEstrategista({ alcance: { etapas: ["estrategista"], formatos: ["roteiro"] } }), semRoteiro, comCadeia(motorFalso(0.3), juizFalso("com")));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/0 de 1 pautas/);
    expect(r.status === "nao_provada" && r.motivo).not.toMatch(/vídeo/);
  });

  it("a prova de escrita continua podendo usar roteiro", () => {
    expect(escolherPautas(regra({ alcance: { etapas: ["roteiro"], formatos: ["roteiro"] } }), BANCO).every((p) => p.formato === "roteiro")).toBe(true);
  });

  it("o estrategista que não devolve estratégia (Error do motor) não vira derrota: não prova, e nada é gravado", async () => {
    const cadeia: DepsDaProva["motor"] = async () => {
      throw new Error("O estrategista não devolveu uma estratégia para esta pauta.");
    };
    const r = await provarRegra(doEstrategista(), BANCO, comCadeia(cadeia, juizFalso("com")));
    expect(r.status).toBe("nao_provada");
    expect(r.status === "nao_provada" && r.motivo).toMatch(/não devolveu uma estratégia/);
  });

  it("a regra com estrategista e escritor continua na prova de escrita (2 pares, teto 0,45), mesmo com a cadeia disponível", async () => {
    const cadeia = motorFalso(0.3);
    const escrita = motorFalso();
    const r = await provarRegra(regra({ alcance: { etapas: ["estrategista", "escritor"], formatos: [] } }), BANCO, { ...deps(escrita, juizFalso("com")), cadeia });
    expect(r.status === "provada" && r.prova.pares).toHaveLength(2);
    expect(cadeia.chamadas).toHaveLength(0);
    expect(escrita.chamadas).toHaveLength(4);
  });
});

describe("provarRegra: o gasto", () => {
  it("anota cada chamada paga com o rótulo (motor sem, motor com, juiz) e confere o teto antes de cada etapa", async () => {
    const gastos: [string, number][] = [];
    const conferir = vi.fn();
    await provarRegra(regra(), BANCO, deps(motorFalso(0.05), juizFalso("com", 0.02), { aoGastar: (r, d) => gastos.push([r, d]), conferirTeto: conferir }));
    const rotulos = gastos.map(([r]) => r);
    expect(rotulos.filter((r) => /motor-sem/.test(r))).toHaveLength(2);
    expect(rotulos.filter((r) => /motor-com/.test(r))).toHaveLength(2);
    expect(rotulos.filter((r) => /juiz/.test(r))).toHaveLength(2);
    expect(rotulos.every((r) => r.includes("3f2a9c1e"))).toBe(true);
    expect(gastos.reduce((s, [, d]) => s + d, 0)).toBeCloseTo(4 * 0.05 + 2 * 2 * 0.02, 5);
    // uma conferência por etapa paga: a escrita das duas versões e o juiz, em cada um dos 2 pares
    expect(conferir).toHaveBeenCalledTimes(4);
    expect(conferir.mock.calls.every(([reserva]) => reserva > 0)).toBe(true);
  });

  it("o teto da prova (US$ 0,45) corta no meio: o que já gastou não vira veredicto", async () => {
    const r = await provarRegra(regra(), BANCO, deps(motorFalso(0.2), juizFalso("com")));
    expect(r.status).toBe("nao_provada");
  });
});
