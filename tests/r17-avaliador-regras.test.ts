// Rodada 17 (Prisma, Frente A): as regras "ligadas" com pergunta entram no avaliador com id RM-<8 do uuid>, no critério
// dado, e só tiram ponto: nunca abrem portão. Sem regra ligada, o avaliador é o de hoje. A chamada ao modelo é simulada.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PostGerado } from "@/lib/types";
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import { PERGUNTAS } from "@/lib/qualidade/avaliador/perguntas";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { perguntasDasRegras } from "@/lib/qualidade/avaliador/regras";

const UUID_A = "3f2a9c1e-7b4d-4e0a-9c11-5d6e8f0a1b2c";
const UUID_B = "a91b77d0-2c3e-4f55-8e10-0b6d4c9e7a11";

const regra = (extra: Partial<RegraMotor> = {}, id = UUID_A): RegraMotor => ({
  id,
  estado: "ligada",
  principio: "Cada lâmina entrega uma coisa que o leitor pode usar na mesma hora, dita com as palavras dele.",
  pergunta: { texto: "A lâmina entrega algo que o leitor usa hoje, dito com as palavras dele?", criterio: "utilidade", ruim_se_sim: false },
  alcance: { etapas: ["escritor"], formatos: [] },
  origem: [],
  proposta: { principio: "Cada lâmina entrega uma coisa que o leitor pode usar na mesma hora.", por_que: "", alcance: { etapas: ["escritor"], formatos: [] }, pergunta: null, portao_em_codigo: null, ja_coberto_por: [] },
  sob_medida: { passou: true, achados: [] },
  validacao: null,
  prova: null,
  comentario_bruno: null,
  criada_em: "2026-10-07T00:00:00.000Z",
  decidida_em: null,
  ligada_em: "2026-10-07T01:00:00.000Z",
  ...extra,
});

describe("perguntasDasRegras", () => {
  it("só as ligadas com pergunta viram pergunta, com id RM- e os 8 primeiros do uuid, no critério dado", () => {
    const ps = perguntasDasRegras(
      [
        regra({}, UUID_A),
        regra({ estado: "aprovada" }, UUID_B),
        regra({ pergunta: null }, "11111111-2222-4333-8444-555555555555"),
      ],
      "carrossel",
    );
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ id: "RM-3f2a9c1e", criterio: "utilidade" });
    expect(ps[0].texto).toMatch(/usa hoje/);
    expect(ps[0].ruim_se_sim).toBeUndefined();
  });

  it("ruim_se_sim vira ruim_se_sim: true", () => {
    const ps = perguntasDasRegras([regra({ pergunta: { texto: "O texto explica tudo como relatório, sem deixar nada para o leitor?", criterio: "voz", ruim_se_sim: true } })], "carrossel");
    expect(ps[0]).toMatchObject({ criterio: "voz", ruim_se_sim: true });
  });

  it("respeita os formatos do alcance (vazio = todos) e a formato do roteiro", () => {
    const soRoteiro = regra({ alcance: { etapas: ["roteiro"], formatos: ["roteiro"] } });
    expect(perguntasDasRegras([soRoteiro], "carrossel")).toHaveLength(0);
    expect(perguntasDasRegras([soRoteiro], "roteiro")).toHaveLength(1);
    expect(perguntasDasRegras([regra()], "roteiro")).toHaveLength(1);
    expect(perguntasDasRegras([regra()], undefined)).toHaveLength(1);
  });

  it("critério fora dos sete da régua é ignorado sem lançar; com acento e maiúscula, é aceito", () => {
    expect(perguntasDasRegras([regra({ pergunta: { texto: "Uma pergunta qualquer de sim ou não?", criterio: "estilo", ruim_se_sim: false } })], "carrossel")).toHaveLength(0);
    const ps = perguntasDasRegras([regra({ pergunta: { texto: "A história conta até o fim, com a causa dita?", criterio: "História", ruim_se_sim: false } })], "carrossel");
    expect(ps[0].criterio).toBe("historia");
  });

  it("a ordem é estável (por id) e há um teto de perguntas para o prompt não crescer sem fim", () => {
    const muitas = Array.from({ length: 20 }, (_, i) => regra({ ligada_em: `2026-10-07T01:${String(i).padStart(2, "0")}:00.000Z` }, `${String(i).padStart(8, "0")}-7b4d-4e0a-9c11-5d6e8f0a1b2c`));
    const ps = perguntasDasRegras(muitas, "carrossel");
    expect(ps.length).toBeLessThanOrEqual(12);
    expect(ps.map((p) => p.id)).toEqual([...ps.map((p) => p.id)].sort());
    // ficam as mais recentes
    expect(ps.map((p) => p.id)).toContain("RM-00000019");
    expect(ps.map((p) => p.id)).not.toContain("RM-00000000");
  });
});

// ---------- integração: avaliarPost com o modelo simulado ----------

type Chamada = { sistema: string; fixos: unknown[]; blocos: { type: string; text?: string }[]; schema: { properties: { respostas: { items: { properties: { id: { enum: string[] } } } } } }; rotulo: string };
const chamadas: Chamada[] = [];
/** O que o modelo "responde": tudo bom, salvo as trocas pedidas (id -> [r, motivo]). */
let trocas: Record<string, [string, string]> = {};

vi.mock("@/lib/qualidade/avaliador/chamada", async (original) => ({
  ...(await original<typeof import("@/lib/qualidade/avaliador/chamada")>()),
  chamarAvaliador: vi.fn(async (sistema: string, fixos: unknown[], blocos: Chamada["blocos"], schema: Chamada["schema"], rotulo: string) => {
    chamadas.push({ sistema, fixos, blocos, schema, rotulo });
    const ids = schema.properties.respostas.items.properties.id.enum;
    const ruimSeSim = new Set(PERGUNTAS.filter((p) => p.ruim_se_sim).map((p) => p.id));
    return {
      json: {
        resumo: { quem: "a dona da creche", frase: "O cão mordeu porque a brincadeira esquentou, e um grupo menor resolveu.", causas: ["a brincadeira esquentou"] },
        respostas: ids.map((id) => ({ id, r: trocas[id]?.[0] ?? (ruimSeSim.has(id) ? "nao" : "sim"), motivo: trocas[id]?.[1] ?? "" })),
      },
      dolares: 0,
    };
  }),
}));

const { avaliarPost } = await import("@/lib/qualidade/avaliador");
const { RUBRICA, SCHEMA_RESPOSTAS } = await import("@/lib/qualidade/avaliador/subjetivo");

const pets = JSON.parse(readFileSync("tests/__fixtures__/r16-oito-textos/pets.json", "utf8")).analise.posts[0] as PostGerado;
const entrada: EntradaAvaliacao = { nicho: "pets", fontes: [], arquetipos_recentes: [], regionalismo: null, objetivo: null };
const avaliar = async (regras?: RegraMotor[], post: PostGerado = pets) => {
  chamadas.length = 0;
  const r = await avaliarPost(post, { ...entrada, ...(regras ? { regras } : {}) });
  return { r, chamada: chamadas[0] };
};

describe("avaliarPost com regras ligadas", () => {
  const chaveApi = process.env.ANTHROPIC_API_KEY;
  beforeAll(() => { process.env.ANTHROPIC_API_KEY = "teste"; });
  afterAll(() => { process.env.ANTHROPIC_API_KEY = chaveApi; });
  beforeEach(() => { trocas = {}; });

  it("sem regra ligada, a chamada ao modelo é igual à de hoje (mesmo prompt, mesmo schema)", async () => {
    const hoje = await avaliar();
    const igual = (c: Chamada) => JSON.stringify([c.sistema, c.fixos, c.blocos, c.schema, c.rotulo]);
    expect(hoje.chamada.sistema).toBe(RUBRICA);
    expect(hoje.chamada.schema).toBe(SCHEMA_RESPOSTAS);
    // (Conferido uma vez, antes de mexer: o sha256 desta chamada era o mesmo no código de antes da R17.)
    const texto = hoje.chamada.blocos.map((b) => b.text ?? "").join("\n");
    expect(texto).not.toMatch(/RM-|regras que o Bruno aprovou/);
    for (const regras of [[], [regra({ estado: "aprovada" })], [regra({ pergunta: null })], [regra({ estado: "proposta" }), regra({ estado: "desligada" }, UUID_B)]]) {
      const c = (await avaliar(regras)).chamada;
      expect(igual(c)).toBe(igual(hoje.chamada));
      expect(c.schema).toBe(SCHEMA_RESPOSTAS);
    }
  });

  it("com uma ligada, a pergunta entra na mensagem e no schema; a rubrica do sistema (em cache) não muda", async () => {
    const { chamada } = await avaliar([regra()]);
    expect(chamada.sistema).toBe(RUBRICA);
    expect(chamada.schema.properties.respostas.items.properties.id.enum).toContain("RM-3f2a9c1e");
    const texto = chamada.blocos.map((b) => b.text ?? "").join("\n");
    expect(texto).toMatch(/RM-3f2a9c1e/);
    expect(texto).toMatch(/usa hoje/);
    expect(texto).toMatch(/regras que o Bruno aprovou/);
  });

  it("a resposta ruim tira ponto do critério, com o motivo nos descontos; 'não sei' não muda nada", async () => {
    const base = (await avaliar()).r;
    trocas = { "RM-3f2a9c1e": ["nao", "A lâmina 3 só aconselha, não entrega o que usar hoje."] };
    const ruim = (await avaliar([regra()])).r;
    expect(ruim.criterios.utilidade).toBeLessThan(base.criterios.utilidade);
    expect(ruim.nota).toBeLessThan(base.nota);
    expect(ruim.descontos.some((d) => d.criterio === "utilidade" && /lâmina 3 só aconselha/.test(d.motivo))).toBe(true);
    expect(ruim.reescrever).toContain("utilidade");
    trocas = { "RM-3f2a9c1e": ["nao_sei", ""] };
    const naoSei = (await avaliar([regra()])).r;
    expect(naoSei.criterios).toEqual(base.criterios);
    expect(naoSei.nota).toBe(base.nota);
  });

  it("a resposta boa nunca sobe a nota, mesmo no critério que já perdeu ponto por outra pergunta", async () => {
    trocas = { U1: ["nao", "Não entrega nada para guardar."], H5: ["nao", "Parece folheto."] };
    const sem = (await avaliar()).r;
    expect(sem.criterios.utilidade).toBeLessThan(15);
    trocas = { ...trocas, "RM-3f2a9c1e": ["sim", ""] };
    const com = (await avaliar([regra()])).r;
    expect(com.criterios).toEqual(sem.criterios);
    expect(com.nota).toBe(sem.nota);
  });

  it("nunca abre portão: nem a pergunta ruim-se-sim com a frase do post citada", async () => {
    const lamina = pets.slides[1];
    const frase = `${lamina.titulo ?? ""} ${lamina.texto ?? ""}`.trim().split(/\s+/).slice(0, 5).join(" ");
    const sem = (await avaliar()).r;
    trocas = { "RM-3f2a9c1e": ["sim", `A frase "${frase}" tem o defeito.`] };
    const defeito = regra({ pergunta: { texto: "O texto traz o defeito que a regra proíbe, em alguma frase?", criterio: "voz", ruim_se_sim: true } });
    const r = (await avaliar([defeito])).r;
    expect(r.portao).toEqual(sem.portao);
    expect(r.criterios.voz).toBeLessThan(sem.criterios.voz);
    trocas = { "RM-3f2a9c1e": ["nao", `A frase "${frase}" não segue.`] };
    expect((await avaliar([regra({ pergunta: { texto: "A frase segue o princípio que a regra pede?", criterio: "historia", ruim_se_sim: false } })])).r.portao).toEqual(sem.portao);
  });

  it("a resposta da regra volta em `respostas` com o id RM-", async () => {
    trocas = { "RM-3f2a9c1e": ["nao", "Falta."] };
    const { r } = await avaliar([regra()]);
    expect(r.respostas?.find((x) => x.id === "RM-3f2a9c1e")).toEqual({ id: "RM-3f2a9c1e", r: "nao", motivo: "Falta." });
  });

  it("regra só de roteiro não entra no carrossel", async () => {
    const { chamada } = await avaliar([regra({ alcance: { etapas: ["roteiro"], formatos: ["roteiro"] } })]);
    expect(chamada.schema.properties.respostas.items.properties.id.enum.some((i) => i.startsWith("RM-"))).toBe(false);
  });
});
