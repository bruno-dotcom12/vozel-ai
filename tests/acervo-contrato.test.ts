import { describe, expect, it } from "vitest";
import { ehLiteral, lerFicha, medirTamanho, normalizar, type TextoDoCorpus } from "@/lib/acervo/contrato";

const texto = (o: Partial<TextoDoCorpus> = {}): TextoDoCorpus => ({
  id: "p1",
  nicho: "pets",
  usuario: "marca",
  formato: "carrossel",
  permalink: null,
  publicado_em: null,
  multiplo: 3.2,
  viral: true,
  curtidas: 900,
  comentarios: 40,
  visualizacoes: null,
  seguidores: 20_000,
  legenda: "Ele chegou com medo de tudo. Só que bastou uma semana pra mudar.\n\nE aí, o seu também é assim? 🐶",
  laminas: ["Ninguém te conta isso sobre cachorro adotado", "Ele não confia em você no começo"],
  fonte_laminas: "dna",
  radar: null,
  ...o,
});

const bruta = {
  id: "p1",
  tipo_de_conta: "marca_produto",
  serve_de_referencia: true,
  motivo_referencia: "voz própria e história",
  gancho: "Ninguém te conta isso sobre cachorro adotado",
  gancho_de: "lamina",
  molde: "Ninguém te conta isso sobre [coisa comum]",
  provoca: ["curiosidade", "voce", "inventado"],
  pessoa: "voce",
  emocao: "afeto",
  objetivo: "historia",
  afirmacao: "Cachorro adotado precisa de tempo.",
  costura: { como: "virada com 'só que'", conectivos: ["só que", "e aí", "portanto"], exemplos: ["Só que bastou uma semana pra mudar", "frase que não existe no texto"] },
  fecho: { tipo: "pergunta", texto: "E aí, o seu também é assim?" },
  registro: { nivel: "informal", oralidade: "alta", giria: false, emoji: "pouco" },
  legenda_x_arte: "legenda_aprofunda_arte",
  vicios: ["nenhum"],
  vicio_detalhe: "",
};

describe("acervo: ficha de escrita", () => {
  it("normaliza sem pontuação, emoji nem caixa, mas com acento", () => {
    expect(normalizar("“Só QUE,” bastou! 🐶")).toBe("só que bastou");
  });

  it("confere o literal contra o texto", () => {
    expect(ehLiteral("só que bastou uma semana", "Ele chegou. Só que bastou uma semana pra mudar.")).toBe(true);
    expect(ehLiteral("bastou um mês", "Só que bastou uma semana")).toBe(false);
    expect(ehLiteral("", "x")).toBe(false);
  });

  it("lê a ficha, mantém o literal e descarta o inventado", () => {
    const f = lerFicha(bruta, texto(), { modelo: "gemini:x", lido_em: "2026-10-04" })!;
    expect(f).not.toBeNull();
    expect(f.gancho).toBe("Ninguém te conta isso sobre cachorro adotado");
    expect(f.provoca).toEqual(["curiosidade", "voce"]);
    expect(f.costura.conectivos).toEqual(["só que", "e aí"]);
    expect(f.costura.exemplos).toEqual(["Só que bastou uma semana pra mudar"]);
    expect(f.descartados).toEqual(["frase que não existe no texto"]);
    expect(f.fecho).toEqual({ tipo: "pergunta", texto: "E aí, o seu também é assim?" });
    expect(f.registro.pra).toBe(true);
    expect(f.tipo_de_conta).toBe("marca_produto");
    expect(f.serve_de_referencia).toBe(true);
  });

  it("gancho inventado vira a primeira frase real e fica anotado", () => {
    const f = lerFicha({ ...bruta, gancho: "Adotar muda tudo" }, texto(), { modelo: "x" })!;
    expect(f.gancho).toBe("Ninguém te conta isso sobre cachorro adotado");
    expect(f.descartados).toContain("Adotar muda tudo");
    const semArte = lerFicha({ ...bruta, gancho: "Adotar muda tudo", gancho_de: "legenda" }, texto({ laminas: [] }), { modelo: "x" })!;
    expect(semArte.gancho).toBe("Ele chegou com medo de tudo.");
    expect(semArte.legenda_x_arte).toBe("sem_texto_na_arte");
  });

  it("campo fora da lista vira o padrão seguro; serve_de_referencia só com true explícito", () => {
    const f = lerFicha({ ...bruta, tipo_de_conta: "influencer", serve_de_referencia: "sim", emocao: "raiva", vicios: ["comenta_palavra", "nenhum"] }, texto(), { modelo: "x" })!;
    expect(f.tipo_de_conta).toBe("outro");
    expect(f.serve_de_referencia).toBe(false);
    expect(f.emocao).toBe("identificacao");
    expect(f.vicios).toEqual(["comenta_palavra"]);
  });

  it("resposta que não é objeto dá null", () => {
    expect(lerFicha(null, texto(), { modelo: "x" })).toBeNull();
    expect(lerFicha([1], texto(), { modelo: "x" })).toBeNull();
  });

  it("mede o tamanho no código", () => {
    const t = medirTamanho("Uma frase aqui. Outra frase.\n\nTerceira", ["Capa com texto", ""]);
    expect(t).toEqual({ palavras_legenda: 6, palavras_laminas: 3, laminas_com_texto: 1, frases: 4, palavras_por_frase: 2.3, paragrafos: 2 });
  });
});

describe("acervo: tipo de conta harmonizado", () => {
  it("vale o tipo mais votado da conta; empate, o do post de maior múltiplo", async () => {
    const { harmonizarTipos } = await import("@/lib/acervo/contrato");
    const base = lerFicha(bruta, texto(), { modelo: "x" })!;
    const fichas = [
      { ...base, id: "a1", tipo_de_conta: "marca_produto" as const },
      { ...base, id: "a2", tipo_de_conta: "marca_produto" as const },
      { ...base, id: "a3", tipo_de_conta: "plataforma_saas" as const },
      { ...base, id: "b1", tipo_de_conta: "servico_local" as const },
      { ...base, id: "b2", tipo_de_conta: "criador_especialista" as const },
    ];
    const textos = [
      { id: "a1", usuario: "a", multiplo: 2 }, { id: "a2", usuario: "a", multiplo: 2 }, { id: "a3", usuario: "a", multiplo: 9 },
      { id: "b1", usuario: "b", multiplo: 2 }, { id: "b2", usuario: "b", multiplo: 7 },
    ];
    expect(harmonizarTipos(fichas, textos).map((f) => f.tipo_de_conta)).toEqual(["marca_produto", "marca_produto", "marca_produto", "criador_especialista", "criador_especialista"]);
  });
});

describe("acervo: correções por regra (auditoria de 20 fichas)", () => {
  it("acha os vícios de engajamento que a leitura perde", async () => {
    const { viciosPorRegra } = await import("@/lib/acervo/contrato");
    expect(viciosPorRegra("Gostou? Deixe seu like!")).toEqual(["pede_like_ou_seguir"]);
    expect(viciosPorRegra("Segue pra mais dicas")).toEqual(["pede_like_ou_seguir"]);
    expect(viciosPorRegra("Siga o vtexday para estar por dentro dos temas")).toEqual(["pede_like_ou_seguir"]);
    expect(viciosPorRegra("Siga o passo a passo com calma")).toEqual([]);
    expect(viciosPorRegra('Comenta "EU QUERO" que eu te mando')).toEqual(["comenta_palavra"]);
    expect(viciosPorRegra("Inscrições no link da bio. #publi")).toEqual(["link_na_bio", "publi"]);
    expect(viciosPorRegra("Marque um amigo que precisa ver isso e conta aqui como foi")).toEqual([]);
  });

  it("gancho colado de várias linhas vira a primeira linha; gancho cortado no meio da palavra vira a frase inteira", async () => {
    const { consertarGancho } = await import("@/lib/acervo/contrato");
    const fonte = "CRM 12345\nDr. Fulano\nO exame que ninguém pede\nLegenda aqui. Entenda a dinâmica do desconto no fim do mês.";
    expect(consertarGancho("CRM 12345 / Dr. Fulano / O exame que ninguém pede", fonte)).toBe("CRM 12345");
    expect(consertarGancho("Entenda a dinâmica do de", fonte)).toBe("Entenda a dinâmica do desconto no fim do mês.");
    expect(consertarGancho("O exame que ninguém pede", fonte)).toBe("O exame que ninguém pede");
  });

  it("a ficha soma o vício por regra e tira o 'nenhum'", () => {
    const f = lerFicha(bruta, texto({ legenda: `${texto().legenda}\nDeixe seu like!` }), { modelo: "x" })!;
    expect(f.vicios).toEqual(["pede_like_ou_seguir"]);
  });
});
