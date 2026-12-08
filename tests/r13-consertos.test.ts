// Rodada 13, consertos da auditoria da cadeia (docs/pesquisa/r13-auditoria-cadeia.md, "Defeitos e riscos"): faixa de
// lâminas, lista que é carrossel, janela de 365 dias e segunda roda de vizinhos, uma lista por lote, o mesmo viral em
// marcas diferentes, o portão pela faixa, português primeiro e o roteiro com viral no /admin/notas.
import { describe, expect, it } from "vitest";
import type { FiltroRadarEntrada, ViralRadar } from "@/lib/radar/contrato";
import type { PostGerado, Rede } from "@/lib/types";
import { faixaDeLaminas, TETO_LAMINAS_CARROSSEL } from "@/lib/motor/laminas";
import { blocoDaOrigem, origemDaPauta, pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { escolherOrigens, formatoMotorDoViral, MIN_MODELOS_LOTE, VIZINHOS_NICHO, viraisParaOLote, viralOrigemDe, type CandidatoOrigem } from "@/lib/radar/origem";
import { portao, type ContextoPortao } from "@/lib/qualidade/portao";
import { checarPost, formatoBate, formatoDoAppBate, laminasBatem } from "../scripts/r13-medidas";
import { viralDaNota } from "@/app/admin/notas/VerPost";
import type { ItemNota } from "@/lib/qualidade/notas";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { AGORA_R13, receita, viral } from "./fixtures-r13";

const cand = (v: ViralRadar, emprestado = false) => ({ viral: v, emprestado }) as CandidatoOrigem;
const material = { fotosReais: 0, temNumero: true, bastidores: 0 };

describe("1. faixa-alvo de lâminas", () => {
  // Rodada 14 (decisão do Bruno: "nº de lâminas: seguir o viral, até 10"): teto 10, nunca mais que o viral, no
  // mínimo 60% dele (menos lâminas quando o material da empresa não sustenta; nunca esticar).
  it("o teto é o do carrossel do Instagram (10)", () => expect(TETO_LAMINAS_CARROSSEL).toBe(10));
  it("receita de 6: de 4 a 6", () => expect(faixaDeLaminas(6)).toMatchObject({ min: 4, max: 6, juntar: 0 }));
  it("receita de 10 cabe inteira; de 12 junta as 2 que passam do teto; nunca inverte", () => {
    expect(faixaDeLaminas(10)).toMatchObject({ min: 6, max: 10, juntar: 0 });
    expect(faixaDeLaminas(12)).toMatchObject({ min: 6, max: 10, juntar: 2 });
    for (let n = 1; n <= 12; n++) expect(faixaDeLaminas(n).min).toBeLessThanOrEqual(faixaDeLaminas(n).max);
  });
  it("carrossel de 2 nunca pede 1 lâmina", () => expect(faixaDeLaminas(2).min).toBe(2));
  it("o roteiro usa o teto de momentos", () => expect(faixaDeLaminas(8, 6)).toMatchObject({ min: 4, max: 6, juntar: 2 }));

  it("o pedido do viral de 12 lâminas diz até 10 e manda juntar as vizinhas mantendo a ordem", () => {
    const bloco = blocoDaOrigem(cand(viral("doze", { laminas: 12 })), "post").join("\n");
    expect(bloco).toMatch(/até 10 lâminas \(no mínimo 6\)/);
    expect(bloco).toMatch(/junte lâminas vizinhas de função parecida/);
    expect(bloco).toMatch(/ordem/);
    expect(bloco).toMatch(/nunca estique uma ideia/);
  });
  it("receita dentro do teto não manda juntar", () => {
    expect(blocoDaOrigem(cand(viral("seis", { laminas: 6 })), "post").join("\n")).not.toMatch(/junte lâminas/);
  });
  it("a auditoria mede pela mesma faixa", () => {
    expect(laminasBatem(10, 10)).toBe(true);
    expect(laminasBatem(6, 10)).toBe(true);
    expect(laminasBatem(5, 10)).toBe(false);
    expect(laminasBatem(3, 6)).toBe(false);
    expect(laminasBatem(7, 6)).toBe(false);
  });
});

describe("2. viral lista com 3 ou mais lâminas vira carrossel", () => {
  const lista5 = viral("lista5", { formato: "lista", laminas: 5 }) as ViralRadar & { receita: NonNullable<ViralRadar["receita"]> };
  const lista2 = viral("lista2", { formato: "lista", laminas: 2 }) as typeof lista5;
  it("formato do motor pelo viral", () => {
    expect(formatoMotorDoViral(lista5 as never)).toBe("carrossel");
    expect(formatoMotorDoViral(lista2 as never)).toBe("estatico");
    expect(formatoMotorDoViral(viral("c") as never)).toBe("carrossel");
    expect(formatoMotorDoViral(viral("v", { formato: "video" }) as never)).toBeNull();
  });
  it("a escolha respeita o formato permitido pelo que o viral vira", () => {
    expect(escolherOrigens([cand(lista5)], 1, { material, permitidos: ["carrossel"] })[0]?.viral.id).toBe("lista5");
    expect(escolherOrigens([cand(lista5)], 1, { material, permitidos: ["estatico"] })[0]).toBeNull();
    expect(escolherOrigens([cand(lista2)], 1, { material, permitidos: ["estatico"] })[0]?.viral.id).toBe("lista2");
  });
  it("a pauta e a saída tratam como carrossel, com o template capa-gancho e os visuais de passo ou checklist", () => {
    expect(origemDaPauta(cand(lista5)).formato).toBe("carrossel");
    expect(origemDaPauta(cand(lista2)).formato).toBe("estatico");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const ctx = montarContexto(cora, preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" }));
    const pauta = pautaDoLote(ctx, 1, null, {}, { nicho: "fintech", posts: [cand(lista5)], videos: [] });
    expect(pauta[0].formato_preferido).toBe("carrossel");
    const pedido = pedidoDoPost(pauta, 0);
    expect(pedido).toMatch(/template capa-gancho/);
    expect(pedido).toMatch(/visual passo|"passo"/);
    expect(pedido).not.toMatch(/template lista/);
  });
  it("a auditoria aceita o carrossel de um viral lista longo", () => {
    expect(formatoBate("lista", "carrossel", 5)).toBe(true);
    expect(formatoBate("lista", "carrossel", 2)).toBe(false);
    expect(formatoBate("lista", "estatico", 2)).toBe(true);
    expect(formatoDoAppBate("lista", "carrossel", 5)).toBe(true);
    expect(formatoDoAppBate("lista", "carrossel", 2)).toBe(false);
  });
});

describe("3. janela: modelos próprios até 365 dias antes do vizinho; segunda roda de vizinhos", () => {
  const banco = (virais: ViralRadar[]) => {
    const pedidos: FiltroRadarEntrada[] = [];
    const buscar = async (f: FiltroRadarEntrada) => {
      pedidos.push(f);
      return virais.filter((v) => (!f.nicho || v.nicho === f.nicho) && AGORA_R13 - Date.parse(v.publicado_em!) <= (f.periodo_dias ?? 90) * 86_400_000);
    };
    return { buscar, pedidos };
  };
  it("o modelo próprio de 190 dias entra (e como do nicho, não emprestado), antes de qualquer emprestado", async () => {
    const { buscar, pedidos } = banco([viral("adv190", { nicho: "advocacia", dias: 190 }), viral("viz", { nicho: "contabilidade" })]);
    const r = await viraisParaOLote("advocacia", { buscar, agora: AGORA_R13 });
    expect(r.posts.find((c) => c.viral.id === "adv190")?.emprestado).toBe(false);
    expect(r.posts.map((c) => c.viral.id)).toEqual(["adv190", "viz"]);
    // Os próprios são lidos até 365 dias.
    expect(pedidos.some((p) => p.nicho === "advocacia" && p.periodo_dias === 365)).toBe(true);
  });
  it("fora da tabela de vizinhos também completa: o radar inteiro, marcado emprestado", async () => {
    const segunda = VIZINHOS_NICHO[VIZINHOS_NICHO.alimentacao[0]].find((n) => n !== "alimentacao" && !VIZINHOS_NICHO.alimentacao.includes(n))!;
    const longe = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`longe${i}`, { nicho: segunda }));
    const { buscar } = banco([viral("meu", { nicho: "alimentacao" }), ...longe]);
    const r = await viraisParaOLote("alimentacao", { buscar, agora: AGORA_R13 });
    expect(r.posts.filter((c) => c.viral.nicho === segunda).length).toBe(MIN_MODELOS_LOTE);
    expect(r.posts.filter((c) => c.viral.nicho === segunda).every((c) => c.emprestado)).toBe(true);
    expect(r.posts[0].viral.id).toBe("meu");
  });
  it("uma leitura do radar inteiro, nunca uma por vizinho; sem texto da empresa, o vizinho vem antes do resto", async () => {
    const perto = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`perto${i}`, { nicho: VIZINHOS_NICHO.alimentacao[0] }));
    const longe = viral("longe", { nicho: "agro", multiplo: 99 });
    const { buscar, pedidos } = banco([longe, ...perto, viral("r1", { nicho: "alimentacao", formato: "video" }), viral("r2", { nicho: "alimentacao", formato: "video" })]);
    const r = await viraisParaOLote("alimentacao", { buscar, agora: AGORA_R13 });
    expect(pedidos).toHaveLength(2);
    expect(r.posts.at(-1)?.viral.id).toBe("longe");
  });
});

describe("4. no máximo uma lista no lote quando houver alternativa", () => {
  it("formato lista conta como lista, mesmo sem gatilho de checklist", () => {
    const vs = [
      cand(viral("l1", { formato: "lista", laminas: 5, salvar: "nenhum", multiplo: 20, layout: "so-tipografia" })),
      cand(viral("l2", { formato: "lista", laminas: 5, salvar: "nenhum", multiplo: 19, layout: "foto-cheia", tipo: "numero" })),
      cand(viral("c1", { multiplo: 4, layout: "foto-cheia", tipo: "numero" }), true),
    ];
    expect(escolherOrigens(vs, 2, { material }).map((c) => c?.viral.id)).toEqual(["l1", "c1"]);
  });
  it("lâmina final de checklist também é lista", () => {
    const comChecklist = viral("ck", { multiplo: 20, salvar: "nenhum" });
    comChecklist.receita!.laminas.at(-1)!.funcao = "checklist para conferir no fim do mês";
    const vs = [cand(viral("l1", { formato: "lista", laminas: 5, multiplo: 25, layout: "foto-cheia", tipo: "numero" })), cand(comChecklist), cand(viral("c1", { multiplo: 3, layout: "objeto", tipo: "contraintuitivo" }))];
    expect(escolherOrigens(vs, 2, { material }).map((c) => c?.viral.id)).toEqual(["l1", "c1"]);
  });
  it("sem alternativa, a segunda lista sai", () => {
    const vs = [cand(viral("l1", { formato: "lista", laminas: 5 })), cand(viral("l2", { formato: "lista", laminas: 5, multiplo: 3 }))];
    expect(escolherOrigens(vs, 2, { material }).map((c) => c?.viral.id)).toEqual(["l1", "l2"]);
  });
  it("a pauta deixa terminar em lista só o post do viral lista", () => {
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const ctx = montarContexto(cora, preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" }));
    const pauta = pautaDoLote(ctx, 2, null, {}, { nicho: "fintech", posts: [cand(viral("c1", { multiplo: 30, layout: "foto-cheia" })), cand(viral("l1", { formato: "lista", laminas: 5, salvar: "nenhum", tipo: "numero" }))], videos: [] });
    expect(pauta.find((p) => p.origem?.viral.id === "l1")?.pode_lista).toBe(true);
    expect(pauta.find((p) => p.origem?.viral.id === "c1")?.pode_lista).toBeFalsy();
  });
});

describe("5. o mesmo viral em marcas diferentes", () => {
  const parecidos = ["a", "b", "c", "d", "e", "f"].map((id, k) => cand(viral(id, { multiplo: 9 + k * 0.3, layout: "foto-cheia" })));
  it("contas diferentes do mesmo nicho não recebem sempre o mesmo viral entre os de pontuação parecida", () => {
    const primeiros = new Set(Array.from({ length: 12 }, (_, k) => escolherOrigens(parecidos, 1, { material, conta: `marca${k}.com.br` })[0]?.viral.id));
    expect(primeiros.size).toBeGreaterThan(1);
  });
  it("estável: a mesma conta recebe sempre a mesma escolha", () => {
    const a = escolherOrigens(parecidos, 3, { material, conta: "cora.com.br" }).map((c) => c?.viral.id);
    expect(escolherOrigens(parecidos, 3, { material, conta: "cora.com.br" }).map((c) => c?.viral.id)).toEqual(a);
  });
  it("múltiplo muito maior ganha em qualquer conta", () => {
    const vs = [...parecidos, cand(viral("forte", { multiplo: 60, layout: "foto-cheia" }))];
    for (let k = 0; k < 8; k++) expect(escolherOrigens(vs, 1, { material, conta: `m${k}` })[0]?.viral.id).toBe("forte");
  });
  it("dentro da conta, o das últimas pautas continua evitado", () => {
    for (let k = 0; k < 8; k++) {
      const primeiro = escolherOrigens(parecidos, 1, { material, conta: `m${k}` })[0]!.viral.id;
      expect(escolherOrigens(parecidos, 1, { material, conta: `m${k}`, recentes: [primeiro] })[0]?.viral.id).not.toBe(primeiro);
    }
  });
});

describe("6. portão esqueleto-diferente pela faixa", () => {
  const post = (n: number, extra: Partial<PostGerado> = {}): PostGerado => ({
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Você sabe quanto cada boleto custa?",
    slides: Array.from({ length: n }, (_, k) => ({ titulo: k === 0 ? "Você sabe quanto cada boleto custa?" : `Slide ${k + 1}`, texto: "" })),
    legendas: { instagram: "Uma cliente perdeu o controle do caixa." } as Record<Rede, string>, hashtags: [], padrao_inspirador: "", por_que: "",
    leitor: "decisor_empresa", gatilho_compartilhar: "identidade", ...extra,
  });
  const reprova = (laminas: number, slides: number) => {
    const v = viral("orig", { laminas });
    const ctx: ContextoPortao = { receitaDe: () => v.receita! };
    return portao(post(slides, { viral_origem: viralOrigemDe(cand(v)) }), ctx).find((r) => r.codigo === "esqueleto-diferente");
  };
  it("dentro da faixa passa", () => {
    expect(reprova(6, 5)).toBeUndefined();
    expect(reprova(6, 4)).toBeUndefined();
    expect(reprova(10, 8)).toBeUndefined();
    expect(reprova(10, 6)).toBeUndefined();
  });
  it("fora da faixa (esticado ou com menos de 60%) volta para reescrita com a faixa certa", () => {
    expect(reprova(6, 7)?.corrigir).toMatch(/de 4 a 6 slides/);
    expect(reprova(10, 5)?.corrigir).toMatch(/de 6 a 10 slides/);
    expect(reprova(12, 5)?.corrigir).toMatch(/junte/);
  });
});

describe("7. português primeiro", () => {
  it("com português bastante, o viral em inglês ou espanhol fica de fora", async () => {
    const pt = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`pt${i}`, { multiplo: 5 }));
    const en = { ...viral("en", { multiplo: 50 }), idioma: "en" as const };
    const es = { ...viral("es", { multiplo: 40 }), idioma: "es" as const };
    const r = await viraisParaOLote("fintech", { buscar: async (f) => (!f.nicho || f.nicho === "fintech" ? [...pt, en, es] : []), agora: AGORA_R13 });
    expect(r.posts.map((c) => c.viral.id)).not.toContain("en");
    expect(r.posts.map((c) => c.viral.id)).not.toContain("es");
  });
  it("sem português bastante, entra, mas depois dos em português (até dos emprestados)", async () => {
    const en = { ...viral("en", { multiplo: 50 }), idioma: "en" as const };
    const viz = viral("vizpt", { nicho: VIZINHOS_NICHO.fintech[0], multiplo: 3 });
    const r = await viraisParaOLote("fintech", { buscar: async (f) => (f.nicho === "fintech" ? [viral("pt0", { multiplo: 2 }), en] : !f.nicho ? [viral("pt0", { multiplo: 2 }), en, viz] : []), agora: AGORA_R13 });
    expect(r.posts.map((c) => c.viral.id)).toEqual(["pt0", "vizpt", "en"]);
    expect(escolherOrigens(r.posts, 3, { material }).map((c) => c?.viral.id)).toEqual(["pt0", "vizpt", "en"]);
  });
});

describe("8. roteiro com viral de origem no /admin/notas", () => {
  const capa = { layout: "pessoa-falando", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "nenhum", fundo: "foto", elementos: [], palavras: 6 };
  it("o painel lê o viral_origem do roteiro (que não tem arte)", () => {
    const item = {
      id: "r13-rot", tipo: "roteiro", nicho: "fintech", marca: "X", rede: "instagram", formato: "roteiro",
      roteiro: { titulo: "t", duracao_seg: 30, gancho: "g", cenas: [], chamada_final: "", legenda: "", viral_origem: { id: "r1", nicho: "fintech", emprestado: false, formato: "video", capa, numero: "9x o normal do perfil", miniatura: null, publicado_em: null } },
      viral_receita: { texto_gancho: "Ninguém te conta isso", mecanismo: "segredo", laminas: [] },
    } as unknown as ItemNota;
    expect(viralDaNota(item)?.origem.id).toBe("r1");
    expect(viralDaNota(item)?.gancho).toBe("Ninguém te conta isso");
  });
});

describe("checarPost usa o formato do viral lista longo", () => {
  it("post carrossel de viral lista com 5 lâminas bate", () => {
    const r = receita({ laminas: 5 });
    const linha = checarPost(
      {
        id: "p", formato: "carrossel", formato_motor: "carrossel", template: "capa-gancho", rede_principal: "instagram", gancho: "Quanto custa?",
        slides: Array.from({ length: 5 }, (_, k) => ({ titulo: `t${k}`, texto: "" })), legendas: { instagram: "x" } as Record<Rede, string>,
        viral_origem: { id: "v", nicho: "fintech", emprestado: false, formato: "lista", capa: r.capa, numero: null, miniatura: null, publicado_em: null },
      },
      { id: "v", nicho: "fintech", formato: "lista", modelo: true, receita: r, texto_gancho: "Quanto custa?" } as never,
      { molde: null, foto: false, rosto: false },
    );
    expect(linha.formato_bate).toBe(true);
    expect(linha.laminas_bate).toBe(true);
  });
});
