// Rodada 15, plano de chamadas: a classificação da chamada em código (src/lib/acervo/chamadas.ts) e a recomendação
// determinística (src/lib/motor/plano-chamadas.ts).
import { describe, expect, it } from "vitest";
import { classificarChamada, fechoDoTexto, frequencia, type DadosChamadas, type FrequenciaChamadas } from "@/lib/acervo/chamadas";
import { TIPOS_CHAMADA } from "@/lib/motor/constantes";
import { BONUS_OBJETIVO, DIRECT_COM_PRODUTO, recomendarPlano } from "@/lib/motor/plano-chamadas";

const tipo = (legenda: string, fecho?: string | null) => classificarChamada({ legenda }, fecho).tipo;

describe("chamadas: classificação em código", () => {
  it("acha cada família no fecho", () => {
    expect(tipo("Guia completo.\n\nComenta GUIA que eu te mando no direct 📩")).toBe("material_dm");
    expect(tipo("Quer a planilha? Comente “QUERO” aqui")).toBe("material_dm");
    expect(tipo("Digita LOJA nos comentários que a gente te envia o link")).toBe("material_dm");
    expect(tipo("Ficou com dúvida? Me chama no direct que eu te explico.")).toBe("direct");
    expect(tipo("Agende sua avaliação pelo [telefone]")).toBe("direct");
    expect(tipo("Inscrições pelo link na bio.")).toBe("link");
    expect(tipo("Veja mais detalhes em jota.info")).toBe("link");
    expect(tipo("Salva esse post pra consultar depois!")).toBe("salvar");
    expect(tipo("Manda pra aquela amiga que precisa ouvir isso.")).toBe("compartilhar");
    expect(tipo("Marque alguém que vive isso")).toBe("compartilhar");
    expect(tipo("E você, já passou por isso? Conta pra gente nos comentários!")).toBe("comentar");
    expect(tipo("Qual desses é o seu favorito? 😍")).toBe("comentar");
    expect(tipo("Segue a gente para mais dicas")).toBe("seguir_curtir");
  });

  it("na ordem de força: material no direct ganha de comentar, salvar ganha de compartilhar", () => {
    expect(tipo("O que achou? Comenta GUIA e eu te mando o material.")).toBe("material_dm");
    expect(tipo("Salva esse post e manda pra quem precisa ver.")).toBe("salvar");
  });

  it("nada achado: sem chamada quando o fecho é frase de efeito ou não há ficha; null quando a ficha diz chamada (vai à IA)", () => {
    expect(tipo("Cada grão conta uma história.")).toBe("sem_chamada");
    expect(tipo("Cada grão conta uma história.", "frase_de_efeito")).toBe("sem_chamada");
    expect(tipo("Dê o play e confira essa conversa.", "chamada_acao")).toBeNull();
    // A ficha leu pergunta e há pergunta no fim: comentar.
    expect(tipo("A Scania mostrou o caminhão novo. Será que chega logo ao Brasil?🇧🇷 . . .", "pergunta")).toBe("comentar");
  });

  it("pergunta retórica no meio não vira 'comentar'; pedido claro no meio (link, direct, material) vale", () => {
    expect(tipo("Você já pensou nisso? A resposta está no processo.\n\nA gente torra toda semana.")).toBe("sem_chamada");
    expect(tipo("Link na bio para o guia.\n\nA gente torra toda semana.\n\nE o cheiro fica.\n\nSempre.")).toBe("link");
  });

  it("o fecho são os dois últimos parágrafos e a última lâmina com texto", () => {
    expect(fechoDoTexto("um\n\ndois\n\ntrês", ["capa", "fim da arte", ""])).toBe("dois\ntrês\nfim da arte");
  });

  it("frequência conta só o que tem tipo, com a mediana do múltiplo", () => {
    const f = frequencia([{ tipo: "salvar", multiplo: 2 }, { tipo: "salvar", multiplo: 4 }, { tipo: "link", multiplo: null }, { tipo: null, multiplo: 9 }]);
    expect(f).toEqual({ posts: 3, por_tipo: { salvar: { n: 2, parte: 0.667, multiplo_mediano: 3 }, link: { n: 1, parte: 0.333, multiplo_mediano: null } } });
  });
});

const freq = (contagem: Partial<Record<string, number>>): FrequenciaChamadas => {
  const total = Object.values(contagem).reduce((s, n) => s! + n!, 0)!;
  return { posts: total, por_tipo: Object.fromEntries(Object.entries(contagem).map(([k, n]) => [k, { n: n!, parte: n! / total, multiplo_mediano: null }])) };
};
const dados = (o: Partial<DadosChamadas> = {}): DadosChamadas => ({
  versao: 1, gerado_em: "2026-10-04", geral: freq({ sem_chamada: 50, comentar: 20, link: 15, salvar: 5, compartilhar: 5, direct: 5 }),
  nicho: { pets: freq({ compartilhar: 10, comentar: 6, salvar: 4 }) }, tipo_de_conta: { servico_local: freq({ direct: 12, comentar: 4 }) },
  objetivo: {}, contas: {}, concorrentes: {}, ...o,
});
const IDS = TIPOS_CHAMADA.map((t) => t.id);

describe("recomendarPlano", () => {
  it("soma = quantidade, uma linha por tipo, maior primeiro, com porquê, rótulo e o que tende a gerar", () => {
    const p = recomendarPlano({ nicho: "pets", tipo_de_conta: "servico_local", objetivos: [], quantidade: 6 }, dados());
    expect(p.quantidade).toBe(6);
    expect(p.chamadas.reduce((s, c) => s + c.quantidade, 0)).toBe(6);
    expect(new Set(p.chamadas.map((c) => c.tipo)).size).toBe(p.chamadas.length);
    for (const c of p.chamadas) {
      expect(IDS).toContain(c.tipo);
      expect(c.porque.length).toBeGreaterThan(10);
      expect(c.rotulo).toBe(TIPOS_CHAMADA.find((t) => t.id === c.tipo)!.nome);
      expect(c.tende_a).toBe(TIPOS_CHAMADA.find((t) => t.id === c.tipo)!.tende);
    }
    expect([...p.chamadas].map((c) => c.quantidade)).toEqual([...p.chamadas].map((c) => c.quantidade).sort((a, b) => b - a));
    expect(p.resumo).toMatch(/^\d+ posts? /);
    expect(p.evidencia.map((e) => e.fonte)).toEqual(["nicho", "tipo_de_conta", "geral"]);
  });

  it("determinística: a mesma entrada dá o mesmo plano", () => {
    const e = { nicho: "pets", tipo_de_conta: "servico_local", objetivos: ["gerar_clientes" as const], quantidade: 5 };
    expect(recomendarPlano(e, dados())).toEqual(recomendarPlano(e, dados()));
  });

  it("segue a evidência do nicho e do tipo de conta (pets compartilha; serviço local chama no direct)", () => {
    const p = recomendarPlano({ nicho: "pets", tipo_de_conta: "servico_local", objetivos: [], quantidade: 4 }, dados());
    const tipos = p.chamadas.map((c) => c.tipo);
    expect(tipos).toContain("compartilhar");
    expect(tipos).toContain("direct");
    expect(p.chamadas.find((c) => c.tipo === "compartilhar")!.porque).toMatch(/do seu nicho/);
  });

  it("os posts da própria conta e dos concorrentes pesam mais que o nicho, e são classificados na hora", () => {
    const conta = { usuario: "loja", posts: [
      { legenda: "Salva esse post pra usar depois", multiplo: 2.5 }, { legenda: "Salve este guia!", multiplo: 1.8 },
      { legenda: "Salva aí", multiplo: 1.5 }, { legenda: "Me chama no direct", multiplo: 0.4 },
    ] };
    const p = recomendarPlano({ nicho: "pets", objetivos: [], quantidade: 4, conta }, dados());
    expect(p.chamadas[0].tipo).toBe("salvar");
    expect(p.chamadas[0].porque).toBe("Aparece em 3 de 3 posts acima da média da sua própria conta.");
    expect(p.evidencia[0]).toEqual({ fonte: "conta", posts: 3 });
  });

  it("concorrentes do acervo pré-computado entram pelo nome da chave, citando os @", () => {
    const d = dados({ concorrentes: { "erva-e-cuia": { usuarios: ["ervamatesantiago"], acima: freq({ compartilhar: 6 }), todos: freq({ compartilhar: 6 }) } } });
    const p = recomendarPlano({ nicho: "outro", objetivos: [], quantidade: 3, concorrentes: { chave: "erva-e-cuia" } }, d);
    expect(p.chamadas[0].tipo).toBe("compartilhar");
    expect(p.chamadas[0].porque).toBe("Aparece em 6 de 6 posts acima da média dos seus concorrentes (@ervamatesantiago).");
  });

  it("o objetivo puxa: gerar clientes traz direct ou material; comunidade traz comentar", () => {
    const sem = recomendarPlano({ nicho: "x", objetivos: [], quantidade: 4 }, dados());
    const clientes = recomendarPlano({ nicho: "x", objetivos: ["gerar_clientes"], quantidade: 4, oferta_direct: { tipo: "material", descricao: "guia de 5 passos" } }, dados());
    const qtd = (p: typeof sem, t: string) => p.chamadas.find((c) => c.tipo === t)?.quantidade ?? 0;
    expect(qtd(clientes, "direct") + qtd(clientes, "material_dm")).toBeGreaterThan(qtd(sem, "direct") + qtd(sem, "material_dm"));
    expect(clientes.chamadas.find((c) => c.tipo === "direct" || c.tipo === "material_dm")!.porque).toMatch(/objetivo de gerar clientes/);
    expect(clientes.evidencia.at(-1)).toEqual({ fonte: "objetivo", posts: 0 });
    expect(BONUS_OBJETIVO).toBeGreaterThan(0);
  });

  it("tetos: material no direct 1 (2 com 8 posts ou mais), link 1 sem lançamento, sem chamada até um terço, nenhum tipo passa da metade", () => {
    const tudoMaterial = dados({ geral: freq({ material_dm: 90, link: 90, sem_chamada: 300 }), nicho: {}, tipo_de_conta: {} });
    for (const q of [3, 5, 8, 10]) {
      const p = recomendarPlano({ nicho: "x", objetivos: [], quantidade: q, oferta_direct: { tipo: "material", descricao: "guia de 5 passos" } }, tudoMaterial);
      const qtd = (t: string) => p.chamadas.find((c) => c.tipo === t)?.quantidade ?? 0;
      expect(qtd("material_dm")).toBeLessThanOrEqual(q >= 8 ? 2 : 1);
      expect(qtd("link")).toBeLessThanOrEqual(1);
      expect(qtd("sem_chamada")).toBeLessThanOrEqual(Math.floor(q / 3));
      for (const c of p.chamadas) expect(c.quantidade).toBeLessThanOrEqual(Math.ceil(q / 2));
      expect(p.chamadas.reduce((s, c) => s + c.quantidade, 0)).toBe(q);
    }
    const lancamento = recomendarPlano({ nicho: "x", objetivos: ["lancar_produto"], quantidade: 6 }, tudoMaterial);
    expect(lancamento.chamadas.find((c) => c.tipo === "link")!.quantidade).toBeGreaterThan(1);
  });

  it("nunca recomenda seguir ou curtir, mesmo quando é o que mais aparece", () => {
    const d = dados({ geral: freq({ seguir_curtir: 80, comentar: 10 }), nicho: {}, tipo_de_conta: {} });
    const p = recomendarPlano({ nicho: "x", objetivos: [], quantidade: 4 }, d);
    expect(p.chamadas.map((c) => c.tipo)).not.toContain("seguir_curtir");
    expect(p.chamadas.reduce((s, c) => s + c.quantidade, 0)).toBe(4);
  });

  it("sem acervo nenhum ainda recomenda (ponto de partida e objetivos); quantidade 0 dá plano vazio", () => {
    const p = recomendarPlano({ nicho: "x", objetivos: ["comunidade"], quantidade: 3 }, null);
    expect(p.chamadas.reduce((s, c) => s + c.quantidade, 0)).toBe(3);
    expect(p.chamadas.map((c) => c.tipo)).toContain("comentar");
    expect(recomendarPlano({ nicho: "x", objetivos: [], quantidade: 0 }, dados())).toEqual({ quantidade: 0, chamadas: [], resumo: "", evidencia: expect.any(Array) });
  });

  it("sem material para mandar (nada, produto, campo ausente ou material sem descrição), nunca recomenda material no direct", () => {
    const muitoMaterial = dados({ geral: freq({ material_dm: 90, comentar: 10 }), nicho: {}, tipo_de_conta: {} });
    const ofertas = [undefined, null, { tipo: "nada" as const }, { tipo: "produto" as const }, { tipo: "material" as const }, { tipo: "material" as const, descricao: "  " }];
    for (const oferta of ofertas) {
      for (const q of [3, 8, 12]) {
        const p = recomendarPlano({ nicho: "x", objetivos: ["gerar_clientes"], quantidade: q, oferta_direct: oferta }, muitoMaterial);
        expect(p.chamadas.map((c) => c.tipo)).not.toContain("material_dm");
        expect(p.chamadas.reduce((s, c) => s + c.quantidade, 0)).toBe(q);
      }
    }
    const comMaterial = recomendarPlano({ nicho: "x", objetivos: ["gerar_clientes"], quantidade: 4, oferta_direct: { tipo: "material", descricao: "guia de 5 passos" } }, muitoMaterial);
    expect(comMaterial.chamadas.find((c) => c.tipo === "material_dm")?.quantidade).toBe(1);
  });

  it("com produto, a chamada de direct é apresentar o produto (rótulo, porquê, resumo) e pesa mais", () => {
    const base = { nicho: "pets", tipo_de_conta: "servico_local", objetivos: ["gerar_clientes" as const], quantidade: 4 };
    const p = recomendarPlano({ ...base, oferta_direct: { tipo: "produto" } }, dados());
    const direct = p.chamadas.find((c) => c.tipo === "direct")!;
    expect(direct.rotulo).toBe(DIRECT_COM_PRODUTO.rotulo);
    expect(direct.tende_a).toBe(DIRECT_COM_PRODUTO.tende_a);
    expect(direct.porque).toMatch(/; no direct, você apresenta o produto\.$/);
    expect(p.resumo).toContain("apresentando o produto no direct");
    const nada = recomendarPlano({ ...base, oferta_direct: { tipo: "nada" } }, dados());
    expect(nada.chamadas.find((c) => c.tipo === "direct")!.rotulo).toBe("Chamar no direct");
    expect(direct.quantidade).toBeGreaterThanOrEqual(nada.chamadas.find((c) => c.tipo === "direct")!.quantidade);
  });

  it("evidência fraca (menos de 10%) não vira argumento; com 10 posts ou mais, porcentagem", () => {
    const d = dados({ geral: freq({ comentar: 95, salvar: 5 }), nicho: {}, tipo_de_conta: {} });
    const p = recomendarPlano({ nicho: "x", objetivos: ["autoridade_founder"], quantidade: 4 }, d);
    expect(p.chamadas.find((c) => c.tipo === "salvar")!.porque).toBe("Combina com o seu objetivo de ser referência no assunto.");
    expect(p.chamadas.find((c) => c.tipo === "comentar")!.porque).toBe("Aparece em 95% dos posts acima da média do radar.");
  });

  it("o texto não tem travessão nem 'grátis'", () => {
    const p = recomendarPlano({ nicho: "pets", tipo_de_conta: "servico_local", objetivos: ["gerar_clientes", "comunidade"], quantidade: 7 }, dados());
    const texto = JSON.stringify(p);
    expect(texto).not.toMatch(/—|gr[aá]tis|gratuit|free/i);
  });
});
