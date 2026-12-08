// Rodada 15C, Fase 3 (mudança do Bruno, 05/10 à noite): a quinta camada, as formas dos posts que ele elogiou
// (data/referencias-bruno/formas-aprovadas.json). O motor copia a forma, nunca o assunto nem as frases.
import { describe, expect, it } from "vitest";
import { blocoDaForma, escolherFormas, FORMAS_APROVADAS, formaPorId, formasCompativeis, formatoDaForma } from "@/lib/motor/formas";

describe("formas aprovadas", () => {
  it("as 7 formas do arquivo, cada uma com estrutura, gancho, chamada e design", () => {
    expect(FORMAS_APROVADAS).toHaveLength(7);
    for (const f of FORMAS_APROVADAS) expect([f.estrutura, f.gancho, f.chamada, f.design].every((x) => x.length > 10)).toBe(true);
    expect(formaPorId("passo_a_passo_com_imagem")?.nome).toMatch(/Passo a passo/);
    expect(formaPorId("nao-existe")).toBeUndefined();
  });

  it("o formato do motor vira o formato da forma (imagem única, print e fio)", () => {
    expect(formatoDaForma("carrossel")).toBe("carrossel");
    expect(formatoDaForma("estatico")).toBe("imagem");
    expect(formatoDaForma("citacao")).toBe("imagem");
    expect(formatoDaForma("print_de_tweet")).toBe("print-tweet");
    expect(formatoDaForma("print_de_tweet", true)).toBe("carrossel");
  });

  it("compatíveis pelo formato, as do arquétipo primeiro", () => {
    const ids = formasCompativeis("carrossel", "numero").map((f) => f.id);
    expect(ids.slice(0, 3).every((id) => formaPorId(id)!.arquetipos.includes("numero"))).toBe(true);
    expect(formasCompativeis("imagem").map((f) => f.id)).toEqual(expect.arrayContaining(["cena_do_grupo_meme", "frase_sobre_foto"]));
    expect(formasCompativeis("imagem").some((f) => f.id === "passo_a_passo_com_imagem")).toBe(false);
  });

  it("uma forma por vaga, sem repetir no lote; a preferida vale quando serve", () => {
    const vagas = [
      { formato: "carrossel" as const, arquetipo: "cena_do_grupo" as const },
      { formato: "carrossel" as const, arquetipo: "cena_do_grupo" as const },
      { formato: "carrossel" as const, arquetipo: "erro_comum" as const, preferida: "passo_a_passo_com_imagem" },
      { formato: "imagem" as const, preferida: "passo_a_passo_com_imagem" },
    ];
    const r = escolherFormas(vagas);
    expect(r.every(Boolean)).toBe(true);
    expect(new Set(r.map((f) => f!.id)).size).toBe(4);
    expect(r[2]!.id).toBe("passo_a_passo_com_imagem");
    // A preferida que não serve ao formato (passo a passo numa imagem única) não vale.
    expect(r[3]!.formato).toContain("imagem");
  });

  it("o bloco do escritor diz a forma e avisa para nunca copiar assunto nem frase", () => {
    const b = blocoDaForma(formaPorId("passo_a_passo_com_imagem")!).join("\n");
    expect(b).toMatch(/^FORMA APROVADA \(o Bruno elogiou: copie a forma, nunca o assunto nem as frases do exemplo\): Passo a passo/);
    expect(b).toMatch(/- estrutura: /);
    expect(b).toMatch(/- chamada: /);
    expect(b).toMatch(/- como o exemplo se desenha \(só a forma\): \d+ lâmina\(s\) no exemplo/);
  });

  it("a forma vai sem as frases dos exemplos (a prova de pets copiou o título da lista)", async () => {
    const { semExemplos } = await import("@/lib/motor/formas");
    const lista = blocoDaForma(formaPorId("lista_de_identificacao")!).join("\n");
    expect(lista).not.toMatch(/acho chique/i);
    expect(semExemplos("Uma lista de traços ('coisas que eu acho chique', 'contradições'), um item por lâmina.")).toBe("Uma lista de traços, um item por lâmina.");
  });
});

// ---------- Ligado na pauta, no estrategista, no escritor, no post e na reescrita ----------
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { contextoDosPosts, postDoMotor, postMotorSchema } from "@/lib/motor/saida";
import { SISTEMA_ESTRATEGISTA } from "@/lib/motor/estrategista";
import { reescreverPost } from "@/lib/motor/ciclo";
import type { PostGerado } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

describe("a forma aprovada no motor", () => {
  it("a pauta dá uma forma a cada post, sem repetir, e o pedido do escritor traz a forma e a cena em toda lâmina", () => {
    const pauta = pautaDoLote(montarContexto(cora, pref, {}), 4);
    const formas = pauta.map((p) => p.forma);
    expect(formas.every((f) => !!formaPorId(f))).toBe(true);
    expect(new Set(formas).size).toBe(4);
    const pedido = pedidoDoPost(pauta, 0);
    expect(pedido).toContain(`FORMA APROVADA (o Bruno elogiou: copie a forma, nunca o assunto nem as frases do exemplo): ${formaPorId(formas[0])!.nome}`);
    expect(pedido).toContain('- imagem: toda lâmina leva "cena"');
  });

  it("o estrategista pede 'forma_aprovada' e a escolha dele vale quando serve", async () => {
    expect(SISTEMA_ESTRATEGISTA).toMatch(/"forma_aprovada": ""/);
    const ctx = montarContexto(cora, pref, {});
    const pauta = pautaDoLote(ctx, 2, null, {}, null, { origens: [null, null], memoria: [[], []], focos: [], formatos: ["carrossel", "carrossel"], formas: ["passo_a_passo_com_imagem", "frase_sobre_foto"] });
    expect(pauta.map((p) => p.forma)).toEqual(["passo_a_passo_com_imagem", "frase_sobre_foto"]);
  });

  it("o post grava a forma da pauta", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", forma: "lista_de_identificacao" }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Coisas que só dona de loja entende", slides_ou_arte: [{ titulo: "Coisas que só dona de loja entende", texto: "" }], legenda: "Legenda." });
    expect(postDoMotor(p, 0, [], c).extras.forma).toBe("lista_de_identificacao");
  });

  it("a reescrita do ciclo recebe a forma do post", async () => {
    let pedido = "";
    const post = { id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Coisas que só dona de loja entende", slides: [{ titulo: "Coisas", texto: "" }], legendas: { instagram: "x" }, hashtags: [], padrao_inspirador: "", por_que: "", forma: "lista_de_identificacao" } as unknown as PostGerado;
    await reescreverPost({ nome: "f", gerar: async (_s: string, p: string) => ((pedido = p), "{}") }, post, [{ criterio: "gancho", motivo: "x" }]);
    expect(pedido).toMatch(/FORMA APROVADA .*: Lista em que o leitor se reconhece/);
  });
});

describe("a forma pelo que o conteúdo é para o leitor (Maestro, depois da prova 2)", () => {
  it("o estrategista e o escritor recebem o princípio: lista de identificação é do leitor; a marca no fim, nunca folheto", () => {
    expect(SISTEMA_ESTRATEGISTA).toMatch(/A forma sai do que o conteúdo é para o leitor/);
    expect(SISTEMA_ESTRATEGISTA).toMatch(/os cuidados, serviços ou regras da marca nunca são a lista/);
    const b = blocoDaForma(formaPorId("lista_de_identificacao")!).join("\n");
    expect(b).toMatch(/um traço ou uma situação do leitor/);
    expect(b).toMatch(/a marca entra no fim, como a saída para a cena, nunca como folheto/);
  });
});
