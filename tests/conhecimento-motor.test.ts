// Rodada 9: escolha dos princípios no código, mapa do nicho no CONTEXTO dentro do orçamento, prompt e pedido com os
// campos novos, e CONHECIMENTO_ENABLED vazio deixando o CONTEXTO e o prefixo iguais aos de antes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { canone, escolherDoLote, escolherPrincipios, estimarTokens, linhasDosPrincipios, mapaDoNicho, mapaDosNichos, mapaNichoCompacto, ORCAMENTO_MAPA_TOKENS, ORCAMENTO_POST_TOKENS, personaDoPublico, principiosDoPedido } from "@/lib/conhecimento";
import { principiosDoLote } from "@/lib/conhecimento/lote";
import { montarContexto } from "@/lib/motor/contexto";
import { COMO_USAR_CONHECIMENTO, montarPromptMotor } from "@/lib/llm/prompt-motor";
import { pedidoDoPost, pedidoDoRoteiro, principioDoPedido, type PautaPost } from "@/lib/motor/paralelo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { BrandProfile } from "@/lib/types";
import { DEMOS } from "@/lib/engine/demo";

afterEach(() => vi.unstubAllEnvs());

const base = canone();
const pedido = (o: Partial<Parameters<typeof escolherPrincipios>[0]> = {}) => ({ rede: "instagram", formato: "carrossel", objetivo: "gerar_clientes", nicho: "moda", semente: "PAUTA|p0", ...o });

describe("escolherPrincipios", () => {
  it("1 ou 2 princípios de escrita, que servem à rede e ao formato, de partes diferentes do post", () => {
    const r = escolherPrincipios(pedido(), base);
    expect(r.length).toBeGreaterThanOrEqual(1);
    expect(r.length).toBeLessThanOrEqual(2);
    for (const p of r) {
      expect(p.tipo_regra).toBe("escrita");
      expect(p.etiquetas.redes).toContain("instagram");
      expect(p.etiquetas.formatos).toContain("carrossel");
    }
    if (r.length === 2) expect(r[0].etiquetas.parte.every((x) => r[1].etiquetas.parte.includes(x))).toBe(false);
    expect(escolherPrincipios(pedido({ limite: 1 }), base)).toHaveLength(1);
  });

  it("respeita evitar_em do nicho", () => {
    for (const nicho of ["medicina", "psicologia", "odontologia", "advocacia"]) {
      for (let i = 0; i < 6; i++) {
        for (const p of escolherPrincipios(pedido({ nicho, semente: `S|${i}` }), base)) expect(p.etiquetas.evitar_em, `${nicho} ${p.id}`).not.toContain(nicho);
      }
    }
  });

  it("prefere força alta e média; baixa só quando não há outra", () => {
    for (let i = 0; i < 10; i++) for (const p of escolherPrincipios(pedido({ semente: `S|${i}` }), base)) expect(p.forca_evidencia).not.toBe("baixa");
  });

  it("é determinístico com a semente e muda com outra semente", () => {
    const a = escolherPrincipios(pedido(), base).map((p) => p.id);
    expect(escolherPrincipios(pedido(), base).map((p) => p.id)).toEqual(a);
    const outras = new Set(Array.from({ length: 12 }, (_, i) => escolherPrincipios(pedido({ semente: `OUTRA|${i}` }), base).map((p) => p.id).join("+")));
    expect(outras.size).toBeGreaterThan(1);
  });

  it("sem repetir os das últimas pautas (se sobrar outro) e no máximo 2 posts do lote com o mesmo princípio", () => {
    const primeira = escolherPrincipios(pedido(), base).map((p) => p.id);
    expect(escolherPrincipios(pedido({ recentes: primeira }), base).map((p) => p.id).some((id) => primeira.includes(id))).toBe(false);
    const lote = escolherDoLote(Array.from({ length: 8 }, (_, i) => pedido({ semente: `L|${i}` })), base);
    const conta = new Map<string, number>();
    for (const ps of lote) for (const p of ps) conta.set(p.id, (conta.get(p.id) ?? 0) + 1);
    expect(Math.max(...conta.values())).toBeLessThanOrEqual(2);
  });

  it("vídeo: sem filtro de formato, só partes que um roteiro tem", () => {
    const r = escolherPrincipios(pedido({ formato: "video" }), base);
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(p.etiquetas.parte.some((x) => ["gancho", "estrutura", "cta", "tom"].includes(x))).toBe(true);
  });

  it("o lote põe os princípios nos posts e nos vídeos, cada peça no máximo ~120 tokens", () => {
    const posts = [{ rede: "instagram", formato_preferido: "carrossel", objetivo: "gerar_clientes", salvar_concreto: true }, { rede: "linkedin", formato_preferido: "bastidor", objetivo: "autoridade_founder" }];
    const r = principiosDoLote(posts, [{ indice: 0 }], "instagram", { semente: "P", nicho: "odontologia", consciencia: "consciente_do_problema", recentes: [] });
    for (const peca of [...r.posts, ...r.roteiros] as { principios?: { id: string; instrucao: string }[] }[]) {
      expect(peca.principios?.length).toBeGreaterThan(0);
      expect(estimarTokens(peca.principios!.map((x) => `${x.id}: ${x.instrucao}`).join(" | "))).toBeLessThanOrEqual(ORCAMENTO_POST_TOKENS);
    }
  });
});

describe("mapa do nicho no CONTEXTO", () => {
  it("mapa e instruções em até ~900 tokens; só passa quando as regras (nunca cortadas) pesam, e aí o resto está no mínimo", () => {
    const instr = estimarTokens(COMO_USAR_CONHECIMENTO);
    let cabem = 0;
    for (const n of mapaDosNichos()) {
      const m = mapaNichoCompacto(n, null, base);
      const total = estimarTokens(`,"mapa_nicho":${JSON.stringify(m)}`) + instr;
      expect(m.regras.proibido).toEqual(n.regras_e_riscos.proibido);
      expect(m.regras.cuidado).toEqual(n.regras_e_riscos.cuidado);
      expect(m.regras.conselho_ou_lei).toBe(n.regras_e_riscos.conselho_ou_lei);
      expect(m.evite.length).toBeGreaterThan(0);
      if (total <= ORCAMENTO_MAPA_TOKENS) cabem++;
      else expect([m.ganchos.length, m.salvam.length, m.compartilham.length, m.vendem.length, m.persona.dores.length, m.persona.objecoes.length], n.nicho).toEqual([1, 0, 0, 0, 1, 1]);
    }
    expect(cabem).toBeGreaterThanOrEqual(25);
  });

  it("a persona sai do público que o founder escreveu; sem público, a primeira", () => {
    const moda = mapaDoNicho("moda")!;
    expect(personaDoPublico(moda, null).nome).toBe(moda.personas[0].nome);
    const dona = moda.personas.find((p) => /marca pequena/i.test(p.nome))!;
    expect(personaDoPublico(moda, "fundadoras de marca pequena com estoque parado").nome).toBe(dona.nome);
  });

  const brand: BrandProfile = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const pref = preferenciasSchema.parse({ objetivos: ["gerar_clientes"], publico_alvo: "mulheres na menopausa" });

  it("com CONHECIMENTO_ENABLED vazio, o CONTEXTO e o prefixo são os de antes, campo por campo", () => {
    vi.stubEnv("CONHECIMENTO_ENABLED", "");
    const desligado = montarContexto(brand, pref, { nicho: "healthtech" });
    const forcadoDesligado = montarContexto(brand, pref, { nicho: "healthtech", conhecimento: false });
    const { hoje: _a, ...a } = desligado;
    const { hoje: _b, ...b } = forcadoDesligado;
    void _a; void _b;
    expect(a).toEqual(b);
    expect("mapa_nicho" in desligado).toBe(false);
    expect(montarPromptMotor(desligado)).toBe(`CONTEXTO:\n${JSON.stringify(desligado)}`);
    expect(montarPromptMotor(desligado)).not.toContain("principio_aplicado");
  });

  it("ligado, o CONTEXTO ganha mapa_nicho e o prefixo explica os campos, dentro do orçamento", () => {
    vi.stubEnv("CONHECIMENTO_ENABLED", "1");
    const ligado = montarContexto(brand, pref, { nicho: "healthtech" });
    expect(ligado.mapa_nicho?.nicho).toBe("healthtech");
    const prefixo = montarPromptMotor(ligado);
    expect(prefixo.endsWith(COMO_USAR_CONHECIMENTO)).toBe(true);
    vi.stubEnv("CONHECIMENTO_ENABLED", "");
    const antes = montarPromptMotor(montarContexto(brand, pref, { nicho: "healthtech" }));
    // O que o conhecimento acrescenta ao prefixo (mapa e instruções), com as regras de saúde inteiras.
    expect(estimarTokens(prefixo) - estimarTokens(antes)).toBeLessThanOrEqual(ORCAMENTO_MAPA_TOKENS + 400);
  });
});

describe("pedido da peça e principio_aplicado", () => {
  const pauta: PautaPost[] = [{ indice: 0, post_id: "p1", trilho: "founder", rede: "instagram", objetivo: "gerar_clientes", formato_preferido: "carrossel", memoria: [], tema_em_alta: null }];

  it("sem princípios, o pedido é o de antes; com, leva a linha com id e instrução", () => {
    const sem = pedidoDoPost(pauta, 0);
    expect(sem).not.toContain("principio_aplicado");
    const com = pedidoDoPost([{ ...pauta[0], principios: [{ id: "utilidade-pratica", instrucao: "Dê um passo a passo." }] }], 0);
    expect(com).toContain("utilidade-pratica: Dê um passo a passo.");
    expect(com).toContain('"principio_aplicado"');
    expect(pedidoDoRoteiro(pauta, [{ indice: 0, memoria: [], principios: [{ id: "x-y", instrucao: "Abra falando." }] }], 0)).toContain("x-y: Abra falando.");
  });

  it("id fora do pedido ou inventado vira null", () => {
    expect(principioDoPedido("a-b", [{ id: "a-b" }])).toBe("a-b");
    expect(principioDoPedido("c-d", [{ id: "a-b" }])).toBeNull();
    expect(principioDoPedido("a-b", undefined)).toBeNull();
    expect(principioDoPedido(7, [{ id: "a-b" }])).toBeNull();
  });

  it("a linha dos princípios cabe em ~120 tokens (frase curta; com 2 passando, fica 1)", () => {
    for (let i = 0; i < 20; i++) {
      const ps = principiosDoPedido(escolherPrincipios(pedido({ semente: `T|${i}` }), base));
      expect(ps.length).toBeGreaterThan(0);
      expect(estimarTokens(linhasDosPrincipios(ps))).toBeLessThanOrEqual(ORCAMENTO_POST_TOKENS);
    }
  });
});

describe("quem não grava vídeo (Rodada 9, 2 perguntas do onboarding)", () => {
  it("a pauta sai sem roteiros, inclusive os montados no código", async () => {
    const { quantosRoteiros, garantirRoteiros } = await import("@/lib/motor/roteiros-locais");
    expect(quantosRoteiros(6)).toBe(2);
    expect(quantosRoteiros(6, "sim")).toBe(2);
    expect(quantosRoteiros(6, "nao")).toBe(0);
    const a = { id: "A", posts: [], calendario: [], estrategia: [], publico: "", roteiros: [{ id: "A-v1" }] } as never;
    expect((garantirRoteiros(a, { semVideo: true }) as { roteiros: unknown[] }).roteiros).toEqual([]);
  });

  it("estagioSugerido: não grava vira Começando sem Reel; mais de 1 hora fica no Constante", async () => {
    const { estagioSugerido } = await import("@/lib/motor/constantes");
    expect(estagioSugerido({ grava_video: "nao", tempo_semana: "mais_1h" })).toMatchObject({ frequencia: "leve", sem_reel: true });
    expect(estagioSugerido({ tempo_semana: "ate_30" }).frequencia).toBe("leve");
    expect(estagioSugerido({ tempo_semana: "mais_1h" }).frequencia).toBe("constante");
    expect(estagioSugerido({}).frequencia).toBe("constante");
  });
});
