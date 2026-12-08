// Rodada 19 (Prisma, Onda 2, decisão do Bruno de 07/10): emprestado SÓ PELA FORMA. Quando o nicho tem menos de N modelos
// próprios, vale viral de qualquer nicho, copiando só a estrutura (forma, ritmo, tipo de gancho), nunca o assunto, e o
// pedido ao escritor diz isso. Atrás de ALTERNANCIA=1. Sem IA paga.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FiltroRadarEntrada, ViralRadar } from "@/lib/radar/contrato";
import { MIN_PROPRIOS_SEM_FORMA, MAX_SO_FORMA, emprestadoPelaFormaLigado, provaDaOrigem, viraisParaOLote, viralOrigemDe, type CandidatoOrigem, type ViralComReceita } from "@/lib/radar/origem";
import { candidatosDoEstrategista, soLinguagemIgual } from "@/lib/motor/estrategista";
import { blocoDaOrigem, opcoesDeOrigem } from "@/lib/motor/paralelo";
import { montarContexto } from "@/lib/motor/contexto";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { DEMOS } from "@/lib/engine/demo";
import { AGORA_R13, viral } from "./fixtures-r13";

afterEach(() => vi.unstubAllEnvs());

const comDor = (id: string, nicho: NonNullable<Parameters<typeof viral>[1]>["nicho"], dor: string, extra: Parameters<typeof viral>[1] = {}) => {
  const v = viral(id, { nicho, ...extra });
  return { ...v, porque: "", texto_gancho: dor, receita: { ...v.receita!, dor: { qual: dor, como_aparece: "na capa" } } } as ViralRadar;
};
const banco = (virais: ViralRadar[]) => async (f: FiltroRadarEntrada) => virais.filter((v) => (!f.nicho || v.nicho === f.nicho) && AGORA_R13 - Date.parse(v.publicado_em!) <= (f.periodo_dias ?? 90) * 86_400_000);
const perfil = { publico: "tutores de cachorro", dores: "cachorro estressado no banho, medo de deixar o pet com estranhos" };
const lote = (nicho: Parameters<typeof viraisParaOLote>[0], virais: ViralRadar[], extra: Partial<Parameters<typeof viraisParaOLote>[1]> = {}) =>
  viraisParaOLote(nicho, { buscar: banco(virais), agora: AGORA_R13, perfil, embeddador: null, dnas: async () => new Map(), ...extra });

/** O radar de outros nichos, de assuntos que não têm nada a ver com pets (o filtro de público barraria todos). */
const deOutros = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    comDor(`fora${i}`, i % 2 ? "agro" : "advocacia", `a safra de soja do produtor ${i}`, { formato: i % 3 === 0 ? "imagem-unica" : "carrossel", tipo: i % 2 ? "pergunta" : "numero", multiplo: 30 - i }),
  );

describe("o limiar N: quantos modelos próprios bastam", () => {
  it("N é 4, o número de vagas de um lote típico; a chave é ALTERNANCIA=1", () => {
    expect(MIN_PROPRIOS_SEM_FORMA).toBe(4);
    expect(emprestadoPelaFormaLigado({ ALTERNANCIA: "1" })).toBe(true);
    expect(emprestadoPelaFormaLigado({ ALTERNANCIA: "0" })).toBe(false);
    expect(emprestadoPelaFormaLigado({})).toBe(false);
  });
});

describe("viraisParaOLote pela forma", () => {
  const proprios = (n: number) => Array.from({ length: n }, (_, i) => comDor(`meu${i}`, "pets", `cachorro estressado no banho ${i}`, { multiplo: 5 }));

  it("nicho com menos de N modelos próprios e a chave ligada: entram virais de qualquer nicho, marcados soForma, mesmo de outro público", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const r = await lote("pets", [...proprios(1), ...deOutros(5)]);
    const pelaForma = r.posts.filter((c) => c.soForma);
    expect(pelaForma.length).toBe(5);
    expect(pelaForma.every((c) => c.emprestado)).toBe(true);
    // O próprio vem antes.
    expect(r.posts[0].viral.id).toBe("meu0");
    expect(r.funil?.pela_forma).toBe(5);
  });

  it("sem a chave, o lote é o de antes (o filtro de público barra todos de outro assunto)", async () => {
    const r = await lote("pets", [...proprios(1), ...deOutros(5)]);
    expect(r.posts.filter((c) => c.soForma)).toEqual([]);
    expect(r.posts.map((c) => c.viral.id)).toEqual(["meu0"]);
    expect(r.funil?.pela_forma).toBeUndefined();
  });

  it("nicho com N ou mais modelos próprios: nada pela forma, mesmo com a chave", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const r = await lote("pets", [...proprios(MIN_PROPRIOS_SEM_FORMA), ...deOutros(5)]);
    expect(r.posts.filter((c) => c.soForma)).toEqual([]);
  });

  it("no máximo MAX_SO_FORMA, variando a forma (formato e tipo de gancho), do maior múltiplo ao menor", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const r = await lote("pets", [...proprios(1), ...deOutros(30)]);
    const pelaForma = r.posts.filter((c) => c.soForma);
    expect(pelaForma).toHaveLength(MAX_SO_FORMA);
    const formas = new Set(pelaForma.map((c) => `${c.viral.formato}|${c.viral.tipo_gancho}`));
    expect(formas.size).toBeGreaterThan(1);
    // Cada forma entra pelo seu melhor múltiplo antes de repetir a forma.
    expect(pelaForma[0].viral.multiplo).toBeGreaterThanOrEqual(pelaForma[1].viral.multiplo!);
  });

  it("não repete o viral que o filtro de público já tinha emprestado, e Reels não entram pela forma", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const parecido = comDor("parecido", "servicos-locais", "tutor com medo do cachorro estressado", { multiplo: 9 });
    const reel = comDor("reel", "agro", "a safra de soja", { formato: "video", multiplo: 40 });
    const r = await lote("pets", [...proprios(1), parecido, reel, ...deOutros(2)]);
    expect(r.posts.filter((c) => c.viral.id === "parecido")).toHaveLength(1);
    expect(r.posts.find((c) => c.viral.id === "parecido")?.soForma).toBeFalsy();
    expect(r.posts.some((c) => c.viral.id === "reel")).toBe(false);
  });
});

describe("a forma passa pelo filtro de linguagem e pelo estrategista", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const forma = { viral: viral("forma", { nicho: "agro", multiplo: 20 }) as ViralComReceita, emprestado: true, soForma: true } as CandidatoOrigem;
  const vizinho = { viral: viral("longe", { nicho: "agro", multiplo: 30 }) as ViralComReceita, emprestado: true } as CandidatoOrigem;

  it("soLinguagemIgual: o emprestado de nicho distante sai; o que veio só pela forma fica", () => {
    const r = soLinguagemIgual({ nicho: "pets", posts: [forma, vizinho], videos: [] }, undefined, { tipos: ["marca_produto"] });
    expect(r.posts.map((c) => c.viral.id)).toEqual(["forma"]);
  });

  it("candidatosDoEstrategista: a forma entra mesmo de nicho distante e sem a ficha de linguagem", () => {
    const ctx = montarContexto(cora, preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"] }), {});
    const pauta = [{ post_id: "p1", trilho: "empresa" }] as never;
    const { candidatos } = candidatosDoEstrategista(ctx, pauta, { nicho: "pets", posts: [forma, vizinho], videos: [] }, {}, { tipos: ["marca_produto"] });
    expect(candidatos.map((c) => c.viral.id)).toEqual(["forma"]);
  });
});

describe("o pedido ao escritor diz que é só a forma", () => {
  const pela = { viral: { ...viral("forma", { nicho: "agro", multiplo: 20 }), porque: "Fala da dor da safra perdida de soja.", texto_gancho: "A safra de soja perdeu 30% e ninguém avisou" } as ViralComReceita, emprestado: true, soForma: true } as CandidatoOrigem;
  const vizinho = { ...pela, soForma: undefined } as CandidatoOrigem;

  it("diz que copia só a estrutura, o ritmo e o tipo de gancho, e que o assunto, a dor e o público dele não valem", () => {
    const linhas = blocoDaOrigem(pela, "post").join("\n");
    expect(linhas).toMatch(/SÓ A FORMA/);
    expect(linhas).toMatch(/estrutura/i);
    expect(linhas).toMatch(/assunto/i);
    expect(linhas).toMatch(/nunca/i);
    // O que carrega o assunto do viral não vai: mecanismo, dor e o porquê dele.
    expect(linhas).not.toContain("- mecanismo:");
    expect(linhas).not.toContain("- dor:");
    expect(linhas).not.toContain("Fala da dor da safra perdida de soja");
    expect(linhas).not.toMatch(/mesmo público desta empresa/);
    // O molde do gancho (a construção) continua: é a forma.
    expect(linhas).toMatch(/construção do gancho/);
    expect(linhas).toMatch(/molde_gancho/);
  });

  it("o emprestado comum segue como antes (mecanismo, dor e o mesmo público)", () => {
    const linhas = blocoDaOrigem(vizinho, "post").join("\n");
    expect(linhas).toContain("- mecanismo:");
    expect(linhas).toContain("- dor:");
    expect(linhas).toMatch(/mesmo público desta empresa/);
    expect(linhas).not.toMatch(/SÓ A FORMA/);
  });
});

describe("o que o founder e o painel leem", () => {
  const pela = { viral: viral("forma", { nicho: "agro", multiplo: 20 }) as ViralComReceita, emprestado: true, soForma: true } as CandidatoOrigem;

  it("o viral_origem guarda so_forma e a prova diz que só a forma veio de outro nicho", () => {
    const o = viralOrigemDe(pela);
    expect(o.so_forma).toBe(true);
    expect(o.emprestado).toBe(true);
    expect(provaDaOrigem(o, "post", AGORA_R13)).toMatch(/só na forma/);
    expect(provaDaOrigem(o, "post", AGORA_R13)).not.toMatch(/mesmo público/);
    expect(viralOrigemDe({ ...pela, soForma: undefined } as CandidatoOrigem).so_forma).toBeUndefined();
  });
});

describe("o casamento sabe quais candidatos são só a forma", () => {
  it("o pedido marca so_forma e a regra do prompt diz que ele vale só pela estrutura", async () => {
    const { SISTEMA_CASAMENTO, pedidoDoCasamento } = await import("@/lib/motor/casamento");
    expect(SISTEMA_CASAMENTO).toMatch(/so_forma/);
    const c = { viral: viral("forma", { nicho: "agro" }) as ViralComReceita, emprestado: true, soForma: true } as CandidatoOrigem;
    const pedido = pedidoDoCasamento({ empresa: "x", pauta: [], roteiros: [], posts: [c], videos: [], servem: [], livres: [] } as never);
    expect(pedido).toContain('"so_forma":true');
  });
});

void opcoesDeOrigem;

describe("o founder lê a verdade: só a forma veio de outro nicho", () => {
  it("a frase e a nota de 'Por que este post' não dizem 'público parecido' para o que veio só pela forma", async () => {
    const { origemDoPost } = await import("@/components/estudio/PorQueEste");
    const pela = { viral: viral("forma", { nicho: "agro", multiplo: 20 }) as ViralComReceita, emprestado: true, soForma: true } as CandidatoOrigem;
    const post = { viral_origem: viralOrigemDe(pela) } as never;
    const o = origemDoPost(post)!;
    expect(o.frase).toMatch(/só na forma/);
    expect(o.frase).not.toMatch(/negócio parecido/);
    expect(o.nota).toMatch(/só a forma/);
    expect(o.nota).toMatch(/assunto é seu/);
    expect(o.nota).not.toMatch(/público parecido|[—–]|grátis/i);
    // O emprestado de sempre segue igual.
    const comum = origemDoPost({ viral_origem: viralOrigemDe({ ...pela, soForma: undefined } as CandidatoOrigem) } as never)!;
    expect(comum.frase).toMatch(/negócio parecido/);
    expect(comum.nota).toMatch(/público parecido/);
  });
});
