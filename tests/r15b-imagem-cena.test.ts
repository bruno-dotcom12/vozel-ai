// Rodada 15B, G: imagem pela cena da lâmina, um estilo por carrossel, foto real na capa ou na prova, tipografia no máximo
// 1 em cada 3 posts da marca (docs/rodada-15b/pedido-vitral.md).
import { describe, expect, it } from "vitest";
import { ANGULOS_DE_CELULAR, cenaDeEstudio, cenaDosCampos, cenaGenerica, lerCenaEstruturada, problemasDeCena } from "@/lib/imagem/cena";
import { SISTEMA_DIRECAO, direcaoPorRegra, lerDirecao, montarPromptImagem, problemasDaCena } from "@/lib/imagem/direcao";
import { SISTEMA_DIRECAO_DNA, cenaPorRegra, comFotoDoPost, estiloDoPlano, montarPromptDna, planejarImagens, type ItemPlano, type PostDoPlano } from "@/lib/imagem/dna";
import { estiloDasImagens, estiloPlanejado, estilosRecentes, tipografiaPermitida, type EstiloVisual } from "@/lib/imagem/estilo";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";

function lamina(n: number, imagem: Partial<LaminaDna["imagem"]>, extra: Partial<LaminaDna> = {}): LaminaDna {
  return {
    n,
    papel: n === 1 ? "capa" : "miolo",
    composicao: "texto-sobre-foto",
    texto: { posicao: "base", alinhamento: "centro", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
    imagem: { tipo: "lugar", quem: "ninguem", enquadramento: "plano-aberto", ocupa: "cheia", descricao: "pátio com luz de fim de tarde", ...imagem },
    proporcao: "mais-imagem",
    funcao: "mostra a cena",
    texto_visivel: "",
    ...extra,
  };
}

const dna = (laminas: LaminaDna[]): DnaVisual =>
  ({
    versao: 1,
    quadro: "4:5",
    identidade: { cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null }, tom_fundo: "foto", cores_fortes: 2, fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
    moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
    motivo_recorrente: null,
    laminas,
    ritmo: "",
    exige: [],
  }) as DnaVisual;

const texto = (n: number) => lamina(n, { tipo: "nenhuma" }, { composicao: "so-texto" });

function post(laminas: LaminaDna[], extra: Partial<PostDoPlano> = {}): PostDoPlano {
  return {
    slides: laminas.map((_, k) => ({ titulo: k === 1 ? "Todo mundo achou que ele era bravo" : `Lâmina ${k + 1}`, texto: k === 1 ? "O Thor mordeu de leve outro cachorro no pátio." : `texto ${k + 1}` })),
    template: "capa-gancho",
    viral_origem: { id: "18098777996007970", nicho: "pets", capa: {}, dna: dna(laminas) },
    ...extra,
  } as never;
}

const entrada = (p: PostDoPlano) =>
  ({
    post: { id: "p1", gancho: "Ele mordeu no terceiro dia\nHoje é o mascote da creche", formato: "carrossel", rede_principal: "instagram", ...p },
    brand: { nome: "Pata Mansa", dominio: "patamansa.com.br", paleta: { primaria: "#2F6B4F", secundaria: "#E8A33D", destaque: "#F3EBDD", fundo: "#f7f6f2", texto: "#16130f" } },
    contexto: { nicho: "pets" },
  }) as never;

describe("a cena em cinco partes", () => {
  it("quem, onde, fazendo, luz e ângulo de celular viram a foto, nessa ordem", () => {
    const c = lerCenaEstruturada({ quem: "four coworkers seen from behind", onde: "the small kitchen of an agency in Salvador", fazendo: "standing around the counter holding mugs", luz: "early morning sun from the window", angulo: "phone at chest height from the doorway" });
    expect(cenaDosCampos(c!)).toBe(
      "Candid phone photo: four coworkers seen from behind, standing around the counter holding mugs, the small kitchen of an agency in Salvador. Light: early morning sun from the window. Camera: phone at chest height from the doorway.",
    );
    expect(cenaDosCampos({ ...c!, quem: "no one" })).toMatch(/^Candid phone photo: standing around/);
  });

  it("sem onde ou sem o que acontece, a cena não é da frase: null", () => {
    expect(lerCenaEstruturada({ quem: "a woman", fazendo: "drinking mate in the kitchen", luz: "", angulo: "" })).toBeNull();
    expect(lerCenaEstruturada({ onde: "an office", fazendo: "" })).toBeNull();
    expect(lerCenaEstruturada("texto")).toBeNull();
  });

  it("acha as cenas de banco de imagem que o juiz reprovou (coração proibido, reunião, mesa com caderno)", () => {
    expect(cenaGenerica("A white paper heart under a red prohibition sign on grid paper")).toEqual(["símbolo de papel ou objeto-metáfora (coração, sinal de proibido)"]);
    expect(cenaGenerica("Four colleagues sitting around a conference table in a bright office")).toEqual(["reunião de escritório posada"]);
    // A cena que o redator escreveu para a agência (o juiz viu a reunião de banco de imagem).
    expect(cenaGenerica("A small team standing around a wooden table in a casual morning meeting, coffee thermos and plants nearby")).toEqual(["reunião de escritório posada"]);
    expect(cenaGenerica("A tidy desk with a notebook, a pen and a cup of coffee by the window")).toEqual(["mesa arrumada com caderno e xícara"]);
    expect(cenaGenerica("A light bulb glowing over a puzzle")).toHaveLength(1);
    // A cena que o redator escreveu para a psicologia: a mesa com caderno e xícara, em qualquer ordem.
    expect(cenaGenerica("A tired person sitting alone at a desk at night, laptop closed, a cup of coffee going cold, blank notepad")).toEqual(["mesa arrumada com caderno e xícara"]);
    // A cena do texto passa: a copa de pé, a senhora na cadeira, o cachorro no pátio.
    expect(cenaGenerica("Four coworkers standing at the kitchen counter of the agency holding mugs, seen from behind")).toEqual([]);
    expect(cenaGenerica("A woman in her sixties seen from behind, resting her hand on a gym chair")).toEqual([]);
    expect(cenaGenerica("A labrador sleeping against a beagle in a sunny daycare yard")).toEqual([]);
  });

  it("estúdio, fundo contínuo, 3D e desenho saem; foto de celular fica", () => {
    for (const c of ["Art-directed still life on a seamless teal backdrop", "soft studio light", "3D render of a dog", "flat vector illustration of a cat", "cartoon labrador"]) expect(cenaDeEstudio(c), c).toBe(true);
    expect(cenaDeEstudio("Candid phone photo of a yard at dusk")).toBe(false);
    expect(problemasDeCena("A paper heart on a seamless pink backdrop")).toEqual(expect.arrayContaining(["estética de estúdio ou ilustração"]));
  });

  it("os dois sistemas pedem a cena em cinco partes, foto de celular, nada de estúdio nem desenho", () => {
    for (const s of [SISTEMA_DIRECAO, SISTEMA_DIRECAO_DNA]) {
      for (const k of ['"quem"', '"onde"', '"fazendo"', '"luz"', '"angulo"', "Nunca luz de estúdio", "coração de papel", "reunião de escritório", "mesa com caderno", "ilustração"]) expect(s, k).toContain(k);
      expect(s).not.toMatch(/seamless|studio light|ilustracao-3d|ilustracao-flat/);
    }
    expect(SISTEMA_DIRECAO_DNA).toMatch(/a empresa ganha uma FOTO realista da mesma ideia/);
  });

  it("a direção antiga em texto corrido ainda vale; a nova em partes vira foto; o estilo é sempre foto", () => {
    expect(lerDirecao(JSON.stringify({ estilo: "ilustracao-3d", cena: "A labrador sleeping in a sunny daycare yard, late afternoon light, phone at eye level" }))).toMatchObject({ estilo: "fotografia" });
    const d = lerDirecao(JSON.stringify({ quem: "no one", onde: "a sunny daycare yard in Recife", fazendo: "a labrador sleeping against a beagle", luz: "late afternoon", angulo: "phone held above" }));
    expect(d!.cena).toMatch(/^Candid phone photo: a labrador sleeping/);
  });

  it("a cena pronta do motor com coração de papel não vira imagem (vai para a direção nova)", () => {
    expect(problemasDaCena("A white paper heart under a red prohibition sign", entrada(post([lamina(1, {})])))).not.toEqual([]);
  });

  it("sem IA, a capa sai do gancho em foto de celular, nunca da lista de natureza morta do nicho", () => {
    const d = direcaoPorRegra(entrada(post([lamina(1, {})])));
    expect(d.estilo).toBe("fotografia");
    expect(d.cena).toContain("Ele mordeu no terceiro dia");
    expect(d.cena).toMatch(/Candid phone photo/);
    expect(problemasDeCena(d.cena)).toEqual([]);
    expect(ANGULOS_DE_CELULAR.some((a) => d.cena.includes(a))).toBe(true);
  });

  it("o prompt final da capa: foto de celular realista, cor da marca num objeto, nunca o lugar pintado", () => {
    const p = montarPromptImagem(entrada(post([lamina(1, {})])), { estilo: "ilustracao-3d", cena: "Candid phone photo: a labrador in a yard.", origem: "ia" });
    expect(p).toMatch(/Photorealistic/);
    expect(p).not.toMatch(/3D illustration|dominant color|art direction from a top agency/);
    expect(p).toMatch(/never paint the place/);
  });
});

describe("um estilo por carrossel", () => {
  it("foto real ganha; só gerada é foto realista da IA; nenhuma é tipografia", () => {
    expect(estiloDasImagens(["ia", "real"])).toBe("foto_real");
    expect(estiloDasImagens(["ia"])).toBe("foto_ia_realista");
    expect(estiloDasImagens([])).toBe("tipografia");
  });

  it("o caso do pets: capa com a foto real e a ilustração do viral na lâmina 2 vira foto realista, sem desenho", () => {
    const p = post([lamina(1, { tipo: "lugar" }), lamina(2, { tipo: "ilustracao", quem: "personagem" }, { composicao: "ilustracao-com-texto" }), texto(3), texto(4)], { midia_id: "a" });
    const plano = planejarImagens(p, { fotoDoPost: "midia:00000000-0000-4000-8000-0000000000aa" })!;
    expect(plano.itens[0]).toMatchObject({ fonte: "real", motivo: "foto real do negócio na capa" });
    const l2 = plano.itens.find((x) => x.i === 1) as Extract<ItemPlano, { fonte: "gerar" }>;
    expect(l2).toMatchObject({ fonte: "gerar", gente: "generica" });
    expect(plano.estilo).toBe("foto_real");
    const cena = cenaPorRegra(entrada(p), l2);
    expect(cena.estilo).toBe("fotografia");
    expect(cena.cena).toMatch(/^Candid phone photo/);
    expect(cena.cena).toContain("Todo mundo achou que ele era bravo");
    const prompt = montarPromptDna(entrada(p), l2, cena, true);
    expect(prompt).toMatch(/Photorealistic/);
    expect(prompt).toMatch(/always a realistic phone photo, even if the reference is an illustration/);
    expect(prompt).not.toMatch(/cartoon character|Clean illustration|3D illustration/);
  });

  it("com 'pessoas genéricas', o personagem do viral vira uma pessoa comum em foto, nunca um mascote desenhado", () => {
    const plano = planejarImagens(post([lamina(1, { tipo: "ilustracao", quem: "personagem" }, { composicao: "ilustracao-com-texto" }), texto(2)]), { preferencia: "pessoas" })!;
    expect(plano.itens[0]).toMatchObject({ fonte: "gerar", gente: "generica" });
    expect(plano.estilo).toBe("foto_ia_realista");
  });

  it("foto real na prova quando a capa é do founder; plano sem imagem nenhuma é tipografia", () => {
    const itens: ItemPlano[] = [
      { i: 0, lamina: lamina(1, {}), fonte: "founder", src: "midia:f", motivo: "foto real do founder" },
      { i: 2, lamina: lamina(3, {}), fonte: "sem-foto", motivo: "acima do teto de imagens do post" },
      { i: 3, lamina: lamina(4, {}), fonte: "sem-foto", motivo: "prova pede foto real" },
    ];
    comFotoDoPost(itens, "midia:n");
    expect(itens[1].fonte).toBe("sem-foto");
    expect(itens[2]).toMatchObject({ fonte: "real", src: "midia:n", motivo: "foto real do negócio na prova" });
    expect(estiloDoPlano([{ i: 1, lamina: lamina(2, {}), fonte: "sem-foto", motivo: "print: a arte desenha" }])).toBe("tipografia");
  });
});

describe("tipografia: no máximo 1 em cada 3 posts da marca", () => {
  it("pode quando nenhum dos dois últimos foi tipografia", () => {
    expect(tipografiaPermitida([])).toBe(true);
    expect(tipografiaPermitida(["tipografia"])).toBe(false);
    expect(tipografiaPermitida(["foto_real", "tipografia"])).toBe(false);
    expect(tipografiaPermitida(["foto_real", "foto_ia_realista", "tipografia"])).toBe(true);
  });

  it("R15C (decisão do Bruno, 05/10): imagem sempre, o post nunca é planejado só de tipografia", () => {
    const historico: EstiloVisual[] = [];
    for (let k = 0; k < 15; k++) historico.unshift(estiloPlanejado({ temFotoReal: false, pedeImagem: false, recentes: historico }));
    expect(historico.filter((e) => e === "tipografia")).toHaveLength(0);
  });

  it("foto real do negócio sempre ganha; post que pede imagem nunca sai só de tipografia", () => {
    expect(estiloPlanejado({ temFotoReal: true, pedeImagem: false, recentes: [] })).toBe("foto_real");
    expect(estiloPlanejado({ temFotoReal: false, pedeImagem: true, recentes: [] })).toBe("foto_ia_realista");
    expect(estiloPlanejado({ temFotoReal: false, pedeImagem: false, recentes: [] })).toBe("foto_ia_realista");
    expect(estilosRecentes([{ estilo_visual: "tipografia" }, {}, { estilo_visual: "foto_real" }])).toEqual(["tipografia", "foto_real"]);
  });
});

describe("pedido da Prisma: a cena gravada na lâmina e o estilo no post", () => {
  it("a cena do escritor em slides[i].cena vai direto para a lâmina gerada; a de banco de imagem não", async () => {
    const { cenaDoSlide } = await import("@/lib/imagem/dna");
    const boa = "Candid phone photo: a labrador sleeping against a beagle in a sunny daycare yard in Recife. Camera: phone held above.";
    const p = post([lamina(1, { tipo: "lugar" }), lamina(2, { tipo: "lugar" }), texto(3), texto(4)]);
    (p.slides[1] as { cena?: string }).cena = boa;
    (p.slides[0] as { cena?: string }).cena = "A white paper heart under a red prohibition sign on grid paper, soft light";
    const plano = planejarImagens(p)!;
    expect(plano.itens.find((x) => x.i === 1)).toMatchObject({ fonte: "gerar", cena: boa });
    expect(plano.itens.find((x) => x.i === 0)).not.toHaveProperty("cena");
    expect(cenaDoSlide(p, 0)).toBeNull();
    expect(cenaDoSlide(p, 2)).toBeNull();
  });

  it("estilo_visual em todo post do lote: foto real ou foto da IA; o que sairia sem imagem nenhuma é acusado (R15C)", async () => {
    const { comEstiloVisual, estiloVisualDoPost } = await import("@/lib/imagem/estilo-do-post");
    const base = { formato: "carrossel", rede_principal: "instagram", gancho: "g", slides: [{ titulo: "a", texto: "b" }] };
    type P = import("@/lib/types").PostGerado;
    const capa = { ...base, id: "a", template: "capa-gancho" } as unknown as P;
    const tweet = { ...base, id: "t", template: "print-x" } as unknown as P;
    const bastidor = (id: string) => ({ ...base, id, template: "bastidor" }) as unknown as P;
    const real = { ...base, id: "r", template: "bastidor", midia_id: "m" } as unknown as P;
    expect(estiloVisualDoPost(capa)).toBe("foto_ia_realista");
    // O tweet também ganha a foto atrás (F6, capa automática).
    expect(estiloVisualDoPost(tweet)).toBe("foto_ia_realista");
    expect(estiloVisualDoPost(bastidor("b"))).toBe("tipografia");
    expect(estiloVisualDoPost(real)).toBe("foto_real");
    const r = comEstiloVisual([bastidor("b1"), capa, tweet, real]);
    expect(r.posts.map((p) => p.estilo_visual)).toEqual(["tipografia", "foto_ia_realista", "foto_ia_realista", "foto_real"]);
    expect(r.tipografiaDemais).toEqual(["b1"]);
    expect(comEstiloVisual([{ ...bastidor("x"), estilo_visual: "foto_real" }]).posts[0].estilo_visual).toBe("foto_real");
  });

});

describe("o coração proibido da psicologia: a metáfora do viral não vira a cena", () => {
  const coracoes = lamina(1, { tipo: "objeto", quem: "ninguem", enquadramento: "detalhe", descricao: "dois corações de linha vermelha sobre papel milimetrado azul claro, um deles com sinal de proibido por cima" });
  it("o filtro reconhece a metáfora em português", () => {
    expect(cenaGenerica(coracoes.imagem.descricao)).toHaveLength(1);
    expect(cenaGenerica("aperto de mãos numa reunião de escritório")).toHaveLength(1);
    expect(cenaGenerica("uma cuia de chimarrão na bancada da cozinha")).toEqual([]);
  });
  it("a descrição metáfora não vai à IA nem à regra; a lâmina vira a cena do momento com gente anônima (R15C)", async () => {
    const { descricaoSegura, montarPedidoCenas } = await import("@/lib/imagem/dna");
    expect(descricaoSegura(coracoes)).toBe("");
    const p = post([coracoes, texto(2)]);
    const plano = planejarImagens(p)!;
    const it = plano.itens[0] as Extract<ItemPlano, { fonte: "gerar" }>;
    expect(it).toMatchObject({ fonte: "gerar", gente: "generica", referencia: false, motivo: "cena no lugar da metáfora do viral" });
    expect(montarPedidoCenas(entrada(p), [it])).not.toMatch(/cora[cç]/);
    expect(cenaPorRegra(entrada(p), it).cena).not.toMatch(/cora[cç]|heart|object/);
    expect(planejarImagens(p, { preferencia: "objetos" })!.itens[0]).toMatchObject({ gente: "nenhuma" });
  });
});
