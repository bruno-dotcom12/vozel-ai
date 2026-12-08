// Rodada 10, A4: formato pelo material e rotação de pauta. Sem as duas fotos reais não sai antes e depois; caso,
// prova e bastidor só com material da memória; sem material, o lote puxa tutorial e opinião e pede o kit curto.
import { describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { contextoDosPosts, ITEM_FOTOS, ITEM_KIT, postDoMotor, postMotorSchema } from "@/lib/motor/saida";
import { tiposDoLote, TIPOS_PAUTA } from "@/lib/motor/rotacao";
import type { MemoriaMotor } from "@/lib/memoria/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria = (tipos: string[]): MemoriaMotor => ({
  itens: tipos.map((tipo, k) => ({ id: id(k + 1), perfil: "founder", tipo, texto: `Item ${k + 1} do founder.`, fonte: "manual", usado_em_posts: 0, similaridade: null })) as MemoriaMotor["itens"],
  estilo: {},
});

describe("rotação de pauta", () => {
  it("roda caso, tutorial, opinião, bastidor e prova, começando depois do último tipo da marca", () => {
    const tudo = Array(5).fill(true);
    expect(tiposDoLote(tudo, [])).toEqual(["caso", "tutorial", "opiniao", "bastidor", "prova"]);
    expect(tiposDoLote(tudo, ["tutorial", "caso"])).toEqual(["opiniao", "bastidor", "prova", "caso", "tutorial"]);
  });

  it("post sem material da memória não sai caso, bastidor nem prova", () => {
    expect(tiposDoLote([false, false, false, false], [])).toEqual(["tutorial", "opiniao", "tutorial", "opiniao"]);
    expect(tiposDoLote([true, false, true, true], [])).toEqual(["caso", "tutorial", "opiniao", "bastidor"]);
  });

  it("a pauta leva o tipo de cada post e o pedido explica o tipo", () => {
    const ctx = montarContexto(cora, pref, { memoria: memoria(["cliente", "historia"]) });
    const pauta = pautaDoLote(ctx, 4);
    expect(pauta.map((p) => p.tipo_pauta)).toEqual(["caso", "tutorial", "opiniao", "tutorial"]);
    expect(pedidoDoPost(pauta, 0)).toMatch(/- tipo de pauta: caso/);
    expect(TIPOS_PAUTA).toEqual(["caso", "tutorial", "opiniao", "bastidor", "prova"]);
  });

  it("o histórico da marca entra na rotação", () => {
    const ctx = montarContexto(cora, pref, { memoria: memoria(["cliente", "historia", "prova"]) });
    const pauta = pautaDoLote(ctx, 2, null, { tipos_recentes: ["caso"] });
    expect(pauta[0].tipo_pauta).toBe("tutorial");
  });
});

describe("kit de prova", () => {
  it("lote sem material nenhum pede o kit curto num item de revisão do primeiro post", () => {
    const pauta = pautaDoLote(montarContexto(cora, pref, {}), 3);
    expect(pauta.map((p) => p.pedir_kit ?? null)).toEqual(["kit", null, null]);
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", pedir_kit: "kit" as const }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Três perguntas", slides_ou_arte: [{ titulo: "Três perguntas", texto: "" }], legenda: "Legenda." });
    const r = postDoMotor(p, 0, [], c);
    expect(r.extras.precisa_revisao).toContain(ITEM_KIT);
    expect(ITEM_KIT).toMatch(/^Mande 3 fotos e 1 número/);
    // Campo estruturado para a tela do kit (Vitral, B2): a tela acha o item pelo texto igual.
    expect(r.extras.pedido_kit).toEqual({ fotos: 3, numero: true, para: "a próxima pauta", texto: ITEM_KIT });
  });

  it("decisão do Bruno: memória cheia mas nenhuma foto real na conta, a pauta pede as fotos uma vez", () => {
    const pauta = pautaDoLote(montarContexto(cora, pref, { memoria: memoria(["cliente", "historia", "prova"]) }), 3);
    expect(pauta.map((p) => p.pedir_kit ?? null)).toEqual(["fotos", null, null]);
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", pedir_kit: "fotos" as const }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Três perguntas", slides_ou_arte: [{ titulo: "Três perguntas", texto: "" }], legenda: "Legenda." });
    const r = postDoMotor(p, 0, [], c);
    expect(r.extras.pedido_kit).toEqual({ fotos: 3, numero: false, para: "a próxima pauta", texto: ITEM_FOTOS });
    expect(r.extras.precisa_revisao).toContain(ITEM_FOTOS);
    expect(ITEM_FOTOS).toMatch(/^Mande 3 fotos/);
  });

  it("com foto real na conta, não pede", () => {
    const midias = [{ id: "m1", pessoas: "founder", descricao: "Founder no balcão", ideia_de_post: "", serve_para: ["capa"] }];
    const pauta = pautaDoLote(montarContexto(cora, pref, { memoria: memoria(["cliente"]), midias } as never), 3);
    expect(pauta.some((p) => p.pedir_kit)).toBe(false);
  });
});

describe("antes e depois só com as duas fotos reais", () => {
  it("sem as fotos, o antes e depois vira carrossel de contraste, sem rótulo duplicado, e pede as fotos", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "pets", quantidade: 1, redes: ["instagram"] });
    const p = postMotorSchema.parse({
      post_id: "p1", rede: "instagram", formato: "estatico", template: "antes-depois", gancho: "O latido parou em dois meses",
      slides_ou_arte: [{ titulo: "Antes: reclamação do condomínio", texto: "Latia o dia todo." }, { titulo: "Depois: silêncio", texto: "Duas vezes por semana na creche." }],
      legenda: "Legenda.", chamada_final: "Mande para quem tem cão que late.",
    });
    const r = postDoMotor(p, 0, [], c);
    expect(r.post.template).toBe("capa-gancho");
    expect(r.post.formato).toBe("carrossel");
    expect(r.post.slides.map((s) => s.titulo)).toEqual(["O latido parou em dois meses", "Reclamação do condomínio", "Silêncio", "Mande para quem tem cão que late."]);
    const texto = "Para o antes e depois desta semana: mande 2 fotos, a de antes e a de depois.";
    expect(r.extras.precisa_revisao).toContain(texto);
    expect(r.extras.pedido_kit).toEqual({ fotos: 2, numero: false, para: "o antes e depois desta semana", texto });
  });
});

describe("antes e depois com as duas fotos reais (convenção do render da Vitral)", () => {
  const ANTES = "aaaaaaaa-aaaa-4aaa-8aaa-00000000000a";
  const DEPOIS = "aaaaaaaa-aaaa-4aaa-8aaa-00000000000b";
  const doModelo = (v0: unknown, v1: unknown) => postMotorSchema.parse({
    post_id: "p1", rede: "instagram", formato: "estatico", template: "antes-depois", gancho: "O latido parou em dois meses",
    slides_ou_arte: [{ titulo: "Reclamação do condomínio", texto: "Latia o dia todo.", visual: v0 }, { titulo: "Silêncio", texto: "Duas vezes por semana na creche.", visual: v1 }],
    legenda: "Legenda.",
  });

  it("com as duas fotos reais e diferentes da conta, o antes e depois sai como antes e depois", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "pets", quantidade: 1, redes: ["instagram"], fotosReais: new Set([ANTES, DEPOIS]) });
    const r = postDoMotor(doModelo({ tipo: "foto", midia_id: ANTES }, { tipo: "foto", midia_id: DEPOIS }), 0, [], c);
    expect(r.post.template).toBe("antes-depois");
    expect(r.post.slides.map((s) => s.visual)).toEqual([{ tipo: "foto", midia_id: ANTES }, { tipo: "foto", midia_id: DEPOIS }]);
    expect(r.extras.pedido_kit).toBeUndefined();
  });

  it("foto que não é da conta (ou gerada por IA, fora de fotosReais) sai, e o post vira contraste e pede as fotos", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "pets", quantidade: 1, redes: ["instagram"], fotosReais: new Set([ANTES]) });
    const r = postDoMotor(doModelo({ tipo: "foto", midia_id: ANTES }, { tipo: "foto", midia_id: DEPOIS }), 0, [], c);
    expect(r.post.template).toBe("capa-gancho");
    expect(r.extras.pedido_kit?.fotos).toBe(2);
  });

  it("a mesma foto nos dois lados não vale", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "pets", quantidade: 1, redes: ["instagram"], fotosReais: new Set([ANTES, DEPOIS]) });
    expect(postDoMotor(doModelo({ tipo: "foto", midia_id: ANTES }, { tipo: "foto", midia_id: ANTES }), 0, [], c).post.template).toBe("capa-gancho");
  });

  it("no carrossel, visual de foto com id fora da conta sai", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "pets", quantidade: 1, redes: ["instagram"], fotosReais: new Set([ANTES]) });
    const p = postMotorSchema.parse({
      post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Capa",
      slides_ou_arte: [{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "", visual: { tipo: "foto", midia_id: DEPOIS } }, { titulo: "Outro", texto: "", visual: { tipo: "foto", midia_id: ANTES } }, { titulo: "Fim", texto: "" }],
      legenda: "Legenda.",
    });
    const slides = postDoMotor(p, 0, [], c).post.slides;
    expect(slides[1].visual).toBeUndefined();
    expect(slides[2].visual).toEqual({ tipo: "foto", midia_id: ANTES });
  });
});

describe("1ª pauta sem histórico: assuntos repartidos (caso Apple)", () => {
  const prefEmpresa = preferenciasSchema.parse({
    perfil_alvo: "empresa", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro",
    conhecimento_founder: { objecao_cliente: "Se é melhor que os concorrentes", diferencial: "Conta sem tarifa para quem vende pouco" },
  });

  it("cada fonte vai para um post só: a objeção não domina o lote", () => {
    const pauta = pautaDoLote(montarContexto(cora, prefEmpresa, {}), 4);
    const focos = pauta.map((p) => p.foco ?? "");
    expect(focos.every(Boolean)).toBe(true);
    expect(new Set(focos).size).toBe(4);
    expect(focos.filter((f) => /objeção/.test(f))).toHaveLength(1);
    const pedido = pedidoDoPost(pauta, 1);
    expect(pedido).toMatch(/- assunto deste post: /);
    expect(pedido).toMatch(/não escreva sobre o assunto dos outros posts/);
  });

  // Pauta de verificação da R13: variedade do lote é régua interna (log), não aviso ao founder.
  it("no fim do lote, o 3º post com o mesmo assunto conta no log, sem aviso ao founder", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const { marcarPortao, PREFIXO_PORTAO } = await import("@/lib/qualidade/portao");
    const base = (id: string, assunto: string) => ({
      id, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Três perguntas antes de comprar", assunto,
      slides: [{ titulo: "Três perguntas antes de comprar", texto: "" }, { titulo: "1. Uso", texto: "a." }, { titulo: "2. Bateria", texto: "b." }, { titulo: "3. Preço", texto: "c." }],
      legendas: { instagram: "Três perguntas antes de comprar.\n\nConta aqui." }, hashtags: [], padrao_inspirador: "", por_que: "",
    }) as never;
    const r = marcarPortao([base("p1", "escolher o aparelho"), base("p2", "como escolher aparelho"), base("p3", "escolha do aparelho"), base("p4", "bateria")], {});
    const marcados = r.map((p) => (p.precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO)));
    expect(marcados).toEqual([false, false, false, false]);
    expect(log.mock.calls.flat().join(" ")).toMatch(/p3 .*assunto_repetido_no_lote_apos_reescrita/);
    log.mockRestore();
  });
});

describe("caso com número da memória é o centro (banca: os 6 pares perdidos)", () => {
  it("Rodada 15: o caso numérico fica com o post, mas não força o tipo caso nem vira o centro", () => {
    const mem: MemoriaMotor = {
      itens: [
        { id: id(1), perfil: "founder", tipo: "opiniao", texto: "Ar-condicionado sujo gasta mais luz.", fonte: "manual", usado_em_posts: 0, similaridade: null },
        { id: id(2), perfil: "founder", tipo: "cliente", texto: "Outra empresa disse que era a placa, mais de R$ 1.800. O Jorge achou dreno entupido. Cobramos R$ 180.", fonte: "manual", usado_em_posts: 0, similaridade: null },
      ] as MemoriaMotor["itens"],
      estilo: {},
    };
    const pauta = pautaDoLote(montarContexto(cora, pref, { memoria: mem }), 3);
    const comCaso = pauta.find((p) => p.memoria.some((m) => m.id === id(2)))!;
    expect(comCaso.memoria[0].id).toBe(id(2));
    const pedido = pedidoDoPost(pauta, comCaso.indice);
    // Rodada 15 (feedback do Bruno, "ninguém liga pro seu fechamento de caixa"): o número entra onde a história precisa.
    expect(pedido).toMatch(/caso com número da memória[^\n]*use se ele servir à história de quem lê/);
    expect(pedido).not.toMatch(/ele é o centro do post/);
  });
});

describe("mistura de formatos (banca: 11 de 12 pautas iguais)", () => {
  const ctxDe = (dominio: string, extra: object = {}) => {
    const ctx = montarContexto({ ...cora, url: `https://${dominio}`, dominio }, pref, extra);
    return ctx;
  };

  it("contas diferentes não saem todas com a mesma mistura", () => {
    const misturas = new Set(["a.com.br", "b.com.br", "c.com.br", "d.com.br", "e.com.br", "f.com.br"].map((d) => pautaDoLote(ctxDe(d), 4).map((p) => p.formato_preferido).join(",")));
    expect(misturas.size).toBeGreaterThanOrEqual(3);
  });

  it("a pauta seguinte da mesma conta muda a mistura", () => {
    const antes = pautaDoLote(ctxDe("a.com.br"), 4).map((p) => p.formato_preferido).join(",");
    const depois = pautaDoLote(ctxDe("a.com.br"), 4, null, { tipos_recentes: ["caso", "tutorial", "opiniao", "tutorial"] }).map((p) => p.formato_preferido).join(",");
    expect(depois).not.toBe(antes);
  });

  it("número em destaque só com número nas fontes; bastidor só com material do founder ou foto real", () => {
    for (const d of ["a.com.br", "b.com.br", "c.com.br", "d.com.br", "e.com.br", "f.com.br", "g.com.br", "h.com.br"]) {
      const sem = { ...ctxDe(d), memoria_founder: undefined, midias_founder: undefined };
      sem.empresa = { ...sem.empresa, site_extraido: { ...sem.empresa.site_extraido, provas: [] } };
      const fs = pautaDoLote(sem, 6).map((p) => p.formato_preferido);
      expect(fs, d).not.toContain("dado_de_impacto");
      expect(fs, d).not.toContain("bastidor");
    }
  });

  it("estático pede imagem única com a frase ou o número, nunca lista", () => {
    for (const d of ["a.com.br", "b.com.br", "c.com.br", "d.com.br", "e.com.br", "f.com.br"]) {
      const pauta = pautaDoLote(ctxDe(d), 4);
      const i = pauta.findIndex((p) => p.formato_preferido === "estatico");
      if (i < 0) continue;
      expect(pedidoDoPost(pauta, i)).toMatch(/- arte: imagem única/);
      return;
    }
    throw new Error("nenhuma pauta com estático");
  });
});

describe("roteiro: o caso da memória é o centro (revisão dos 24 roteiros: 21 sem caso)", () => {
  it("o pedido do vídeo manda contar o caso reservado, com tensão e número", async () => {
    const { pautaDosRoteiros, pedidoDoRoteiro } = await import("@/lib/motor/paralelo");
    const ctx = montarContexto(cora, pref, { memoria: memoria(["opiniao", "cliente", "historia"]) });
    const pauta = pautaDoLote(ctx, 1);
    const rs = pautaDosRoteiros(ctx, pauta, 1);
    expect(rs[0].memoria.length).toBeGreaterThan(0);
    expect(pedidoDoRoteiro(pauta, rs, 0)).toMatch(/conte o caso: quem, o que deu errado, o número ou o momento e o que mudou/);
  });
});
