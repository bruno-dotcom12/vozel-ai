import { describe, expect, it } from "vitest";
import { cortarFicha, juntarFichas } from "@/lib/brand/ficha";
import {
  casoRealDaMarca,
  fontesDaVoz,
  lerRegionalismo,
  marcasRegionaisDoTexto,
  objetivoDaPessoa,
  objetivoParaOMotor,
  regionalismoDaMarca,
  vozRegionalParaOMotor,
} from "@/lib/motor/marca-voz";
import { arquetiposPermitidos } from "@/lib/motor/arquetipos";
import { portao } from "@/lib/qualidade/portao";
import type { PostGerado } from "@/lib/types";
import { DEMOS } from "@/lib/engine/demo";
import { montarContexto } from "@/lib/motor/contexto";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { empresaParaOEstrategista } from "@/lib/motor/estrategista";

describe("regionalismo da marca", () => {
  it("sem nada configurado e sem legenda regional, a marca não fala com regionalismo", () => {
    expect(regionalismoDaMarca({})).toBeNull();
    expect(regionalismoDaMarca({ legendas: ["Erva fresca direto do produtor, entrega em todo o Brasil.", "Chegou a safra nova."] })).toBeNull();
  });

  it("a própria conta que escreve com regionalismo em 2 legendas ou mais configura o jeito", () => {
    const r = lerRegionalismo({ legendas: ["Bah, chegou a safra nova, tri boa", "Tu já provou a erva da serra?", "Promoção de inverno"] });
    expect(r).toMatchObject({ jeito: "gaúcho", origem: "conta" });
    expect(r?.marcas).toEqual(expect.arrayContaining(["bah", "tri", "tu"]));
  });

  it("uma legenda só não basta (pode ser fala de alguém citado)", () => {
    expect(regionalismoDaMarca({ legendas: ["O cliente disse: bah, que erva boa", "Safra nova chegando"] })).toBeNull();
  });

  it("só tu e teu viram o jeito sem região; com marca de região, vence a região", () => {
    expect(regionalismoDaMarca({ legendas: ["Teu pedido chega amanhã", "Tu merece um café melhor"] })).toBe("com tu");
    expect(regionalismoDaMarca({ legendas: ["Oxe, chegou o lote novo", "Tu viu a promoção? Vixe"] })).toBe("nordestino");
    expect(regionalismoDaMarca({ legendas: ["Uai, acabou rápido", "Ô sô, volta amanhã"] })).toBe("mineiro");
  });

  it("hashtag, arroba e link não contam, nem palavra que só contém a marca", () => {
    expect(marcasRegionaisDoTexto("#tri #bah @tu_loja https://x.com/tu")).toEqual([]);
    expect(marcasRegionaisDoTexto("Triângulo, tutorial, pia da cozinha, atual")).toEqual([]);
  });

  it("o que o founder marcou vence a conta, para os dois lados", () => {
    const legendas = ["Bah, que frio", "Tri bom esse chimarrão"];
    expect(lerRegionalismo({ marcado: { usa: false }, legendas })).toBeNull();
    expect(lerRegionalismo({ marcado: { usa: true, jeito: "gaúcho da fronteira" } })).toMatchObject({ jeito: "gaúcho da fronteira", origem: "founder" });
    expect(regionalismoDaMarca({ marcado: { usa: true } })).toBe("regional");
  });

  it("o contexto confirmado que descreve a voz regional configura; o que nega não", () => {
    expect(lerRegionalismo({ descricoes: ["Próximo e caloroso, com expressões gaúchas"] })).toMatchObject({ jeito: "gaúcho", origem: "contexto" });
    expect(regionalismoDaMarca({ descricoes: ["Fala com sotaque nordestino, como na loja"] })).toBe("nordestino");
    expect(regionalismoDaMarca({ descricoes: ["Voz neutra, sem regionalismo nem gíria gaúcha"] })).toBeNull();
    expect(regionalismoDaMarca({ descricoes: ["Empresa gaúcha de erva-mate"] })).toBeNull();
  });

  it("as fontes saem da ficha, dos fatos de tom e das legendas; a conta do founder só quando ele assina", () => {
    const pref = {
      perfil_alvo: "empresa" as const,
      contexto_empresa: {
        versao: 1 as const,
        empresa: "Erva",
        revisao: 1,
        entendimento: { negocio: "erva", segmento: "", publico: "", nicho: "outro" as const, evidencias: [], duvidas: [], fonte: "ia" as const, ficha: { tom: "direto" } },
        materiais: [{ id: "m1", nome: "guia", origem: "arquivo" as const, cores: [], avisos: [], fatos: [{ campo: "tom" as const, texto: "usa expressões gaúchas", evidencia: "" }] }],
      },
    };
    const f = fontesDaVoz(pref, { empresa: { posts: [{ legenda: "Safra nova" }] }, founder: { posts: [{ legenda: "Bah" }, { legenda: "Tri" }] }, extras: ["texto do acervo"] });
    expect(f.descricoes).toEqual(["direto", "usa expressões gaúchas"]);
    expect(f.legendas).toEqual(["Safra nova", "texto do acervo"]);
    expect(regionalismoDaMarca(f)).toBe("gaúcho");
    const doFounder = fontesDaVoz({ ...pref, perfil_alvo: "founder", contexto_empresa: undefined }, { founder: { posts: [{ legenda: "Bah" }, { legenda: "Tri" }] } });
    expect(regionalismoDaMarca(doFounder)).toBe("gaúcho");
  });

  it("a frase do motor diz o jeito e a regra de quem é de fora; sem regionalismo, voz neutra", () => {
    expect(vozRegionalParaOMotor(null)).toMatch(/^neutra/);
    const frase = vozRegionalParaOMotor({ jeito: "gaúcho", marcas: ["bah"], origem: "conta" });
    expect(frase).toMatch(/gaúcho/);
    expect(frase).toMatch(/fora da região, a voz fica neutra/);
    expect(frase).not.toMatch(/—/);
  });

  it("ligado no portão: sem regionalismo configurado, 'teu' reprova; configurado, só reprova com chamada para quem é de fora", () => {
    const post = (chamada: string) =>
      ({
        id: "p1",
        rede_principal: "instagram",
        formato: "carrossel",
        titulo: "A erva que chega",
        slides: [{ titulo: "Teu chimarrão", texto: "Erva fresca chega em três dias" }, { titulo: "Pede", texto: chamada }],
        legendas: { instagram: `Teu chimarrão merece erva nova\n${chamada}` },
      }) as unknown as PostGerado;
    const codigos = (p: PostGerado, regionalismo: string | null) => portao(p, { regionalismo }).map((r) => r.codigo);
    expect(codigos(post("Salva para a próxima compra"), regionalismoDaMarca({}))).toContain("regionalismo");
    expect(codigos(post("Salva para a próxima compra"), "gaúcho")).not.toContain("regionalismo");
    expect(codigos(post("Manda para quem mora fora do Sul"), "gaúcho")).toContain("regionalismo");
  });
});

describe("cortarFicha e juntarFichas com fala_regional", () => {
  it("guarda o que o founder marcou e mantém na ficha editada", () => {
    expect(cortarFicha({ fala_regional: { usa: true, jeito: " gaúcho " } })?.fala_regional).toEqual({ usa: true, jeito: "gaúcho" });
    expect(cortarFicha({ fala_regional: { usa: false, jeito: "x" } })?.fala_regional).toEqual({ usa: false });
    expect(cortarFicha({ fala_regional: "sim" })).toBeUndefined();
    const salva = { editada_pelo_founder: true, fala_regional: { usa: false } };
    expect(juntarFichas({ tom: "novo" }, salva)?.fala_regional).toEqual({ usa: false });
  });
});

describe("objetivo da pessoa", () => {
  it("sem nada no contexto, o padrão: visualização > salvar e compartilhar > autoridade", () => {
    const o = objetivoDaPessoa({});
    expect(o).toMatchObject({ foco: "viralizacao", origem: "padrao" });
    expect(o.prioridade).toMatch(/^visualização primeiro, depois salvar e compartilhar, depois autoridade/);
  });

  it("os botões do onboarding viram o foco, na ordem marcada", () => {
    expect(objetivoDaPessoa({ objetivos: ["gerar_clientes", "autoridade_founder"] })).toMatchObject({ foco: "vendas", origem: "marcado", segundo: "autoridade" });
    expect(objetivoDaPessoa({ objetivos: ["autoridade_founder"] })).toMatchObject({ foco: "autoridade", origem: "marcado" });
    expect(objetivoDaPessoa({ objetivos: ["comunidade"] }).foco).toBe("viralizacao");
    expect(objetivoDaPessoa({ objetivos: ["lancar_produto"] }).foco).toBe("vendas");
  });

  it("o que o founder escreveu vence o que marcou", () => {
    expect(objetivoDaPessoa({ objetivos: ["gerar_clientes"], objetivo_livre: "Quero ser referência em erva orgânica" })).toMatchObject({ foco: "autoridade", origem: "escrito", segundo: "vendas" });
    expect(objetivoDaPessoa({ objetivo_livre: "Viralizar e ganhar seguidores fora do Sul" }).foco).toBe("viralizacao");
    expect(objetivoDaPessoa({ objetivo_livre: "Mais agendamentos de consulta" }).foco).toBe("vendas");
  });

  it("'não quero vender' não vira vendas", () => {
    expect(objetivoDaPessoa({ objetivo_livre: "Não quero vender no post, quero ser reconhecida" }).foco).toBe("autoridade");
    expect(objetivoDaPessoa({ objetivo_livre: "nada de vender" })).toMatchObject({ origem: "padrao" });
  });

  it("a frase do motor diz o foco, de onde veio e a ordem", () => {
    expect(objetivoParaOMotor(objetivoDaPessoa({}))).toMatch(/^viralização \(o contexto não diz; o padrão\): visualização primeiro/);
    expect(objetivoParaOMotor(objetivoDaPessoa({ objetivos: ["gerar_clientes", "autoridade_founder"] }))).toMatch(/^vendas \(marcado pelo founder\), depois autoridade: /);
  });
});

describe("caso real nas fontes", () => {
  it("sem caso nem número, a rotação fica com cena do grupo, erro comum e confronto (Rodada 15C)", () => {
    const c = casoRealDaMarca({ memoria: [{ tipo: "opiniao", texto: "Erva velha amarga o chimarrão" }], conhecimento: { diferencial: "erva do produtor" } });
    expect(c).toMatchObject({ caso: false, numero: false, de_onde: [] });
    expect(arquetiposPermitidos(c)).toEqual(["cena_do_grupo", "erro_comum", "confronto"]);
  });

  it("história da memória ou das respostas do founder libera história", () => {
    expect(casoRealDaMarca({ memoria: [{ tipo: "historia", texto: "A dona Lurdes trocou de erva e voltou" }] })).toMatchObject({ caso: true, de_onde: ["memoria:historia"] });
    const r = casoRealDaMarca({ conhecimento: { historia: "Um cliente de Recife pediu erva três vezes no mesmo mês porque a dele chegava velha" } });
    expect(r.caso).toBe(true);
    expect(r.de_onde).toContain("respostas:historia");
    expect(casoRealDaMarca({ conhecimento: { historia: "Cliente feliz" } }).caso).toBe(false);
  });

  it("número real nas provas do site, no caso com número, nos materiais ou na memória libera número", () => {
    expect(casoRealDaMarca({ provasDoSite: ["Mais de 1.200 pedidos entregues"] })).toMatchObject({ numero: true, de_onde: ["site:provas:numero"] });
    expect(casoRealDaMarca({ conhecimento: { caso_com_numero: "R$ 4 mil" } })).toMatchObject({ caso: false, numero: true });
    expect(casoRealDaMarca({ materiais: [{ fatos: [{ campo: "diferencial", texto: "Entrega em 48 horas", evidencia: "" }] }] }).numero).toBe(true);
    expect(casoRealDaMarca({ memoria: [{ tipo: "dado", texto: "Vendemos 300 kg em junho" }] })).toMatchObject({ caso: false, numero: true });
    expect(arquetiposPermitidos(casoRealDaMarca({ provasDoSite: ["35% de recompra"] }))).toEqual(["cena_do_grupo", "numero", "erro_comum", "confronto"]);
  });

  it("proibição dos materiais não conta como fonte", () => {
    expect(casoRealDaMarca({ materiais: [{ fatos: [{ campo: "proibicao", texto: "Nunca prometer 100% orgânico", evidencia: "" }] }] }).numero).toBe(false);
  });
});

describe("ligado no CONTEXTO e no pedido do estrategista", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const post = (legenda: string) => ({ url: "https://instagram.com/p/x", legenda, curtidas: null, comentarios: null, data: null, formato: "imagem" as const, imagem: null });

  it("a conta que escreve com regionalismo e o objetivo marcado chegam ao CONTEXTO e às linhas da empresa", () => {
    const brand = { ...cora, instagram: { usuario: "erva", nome: "Erva", bio: "", seguidores: null, total_posts: null, foto: null, posts: [post("Bah, safra nova"), post("Tri boa essa erva")] } };
    const ctx = montarContexto(brand, preferenciasSchema.parse({ objetivos: ["gerar_clientes"] }));
    expect(ctx.voz_regional).toMatch(/^gaúcho \(a própria conta escreve assim \(bah, tri\)\)/);
    expect(ctx.objetivo_da_pessoa).toMatch(/^vendas \(marcado pelo founder\)/);
    const empresa = empresaParaOEstrategista(ctx);
    expect(empresa).toMatch(/- voz regional: gaúcho/);
    expect(empresa).toMatch(/- objetivo da pessoa \(o que os posts buscam, nesta ordem\): vendas/);
  });
});
