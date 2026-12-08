// Rodada 10, 3ª volta (banca de confirmação): gancho que fala com o leitor travado e não de dono para dono; texto que
// aponta para a imagem só com foto real; bastidor só com história real reservada ou foto real; ortografia consertada em
// código (palavra repetida, hashtag com acento ou repetida); chamada do material por DM (Onda C) no fim da legenda.
import { describe, expect, it } from "vitest";
import type { PostGerado, Rede } from "@/lib/types";
import type { LLM } from "@/lib/llm";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { publicoEhDono } from "@/lib/motor/leitor";
import { portao } from "@/lib/qualidade/portao";
import { portaoRoteiro } from "@/lib/qualidade/portao-roteiro";
import { ortografia, ortografiaRoteiro } from "@/lib/qualidade/portao-consertos";
import { comChamadaDoMaterial, legendaComPalavra } from "@/lib/motor/chamada-material";
import type { MemoriaMotor } from "@/lib/memoria/contrato";

/** Rodada 15, volta 2 (decisão do Bruno): o material por comentário só no post salvável que a pauta marcou (pode_lista). */
const doMaterial = <T extends object>(p: T): T => ({ ...p, pode_lista: true });

const LEGENDA = "Três sinais para olhar hoje.\n\n1. Cheiro.\n2. Barulho.\n3. Água.";
const post = (gancho: string, extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "imagem-unica", template: "capa-gancho", gancho,
  slides: [{ titulo: gancho, texto: "" }], legendas: { instagram: LEGENDA } as Record<Rede, string>, hashtags: [], padrao_inspirador: "", por_que: "",
  leitor: "cliente_final", ...extra,
});
const codigos = (p: PostGerado, ctx = {}) => portao(p, ctx).map((r) => r.codigo);

describe("gancho fala com o leitor, não de dono para dono", () => {
  it("cliente final: pró-labore, cobrar pouco e aperto do negócio no gancho reprovam", () => {
    expect(codigos(post("Cortamos nosso pró-labore para manter a equipe inteira."))).toContain("gancho-do-dono");
    expect(codigos(post("Reforço que corrige foto de caderno às 22h está trabalhando de graça."))).toContain("gancho-do-dono");
    expect(codigos(post("Fiquei com duas corretoras e um aluguel atrasado. Cortei o anúncio pago."))).toContain("gancho-do-dono");
    expect(codigos(post("Professor, você está cobrando pouco pela aula?"))).toContain("gancho-do-dono");
  });

  it("gancho que fala do problema do cliente passa; público de donos de negócio pequeno e decisor também", () => {
    expect(codigos(post("Seu filho não erra equação por causa da equação."))).not.toContain("gancho-do-dono");
    expect(codigos(post("Cortamos nosso pró-labore para manter a equipe inteira."), { publicoDono: true })).not.toContain("gancho-do-dono");
    expect(codigos(post("Sua margem some no fim do mês?", { leitor: "decisor_empresa" }))).not.toContain("gancho-do-dono");
  });

  it("roteiro para cliente final também", () => {
    const r: RoteiroVideo = { id: "v1", titulo: "t", rede: "instagram", duracao_seg: 40, gancho: "Quanto cobrar por aula particular?", gancho_tela: "Quanto cobrar por aula?",
      cenas: [{ fala: "Abri a planilha ontem.", tela: "A planilha" }, { fala: "Olha o número.", tela: "O número" }], chamada_final: "Salve.", legenda: "Legenda." };
    expect(portaoRoteiro(r, { falaComCliente: true }).map((x) => x.codigo)).toContain("gancho-do-dono");
    expect(portaoRoteiro(r, {}).map((x) => x.codigo)).not.toContain("gancho-do-dono");
  });

  it("dono de negócio pequeno é dono; consumidor não", () => {
    expect(publicoEhDono("Donos de padarias, salões e lojas de bairro")).toBe(true);
    expect(publicoEhDono("Empreendedores e lojistas do centro")).toBe(true);
    expect(publicoEhDono("Pais de alunos do ensino médio")).toBe(false);
    expect(publicoEhDono("Adultos de 40 a 70 anos com pressão alta")).toBe(false);
  });
});

describe("texto que aponta para a imagem só com foto real", () => {
  const cena = post("Mandei esta cena para a tutora às 7h.");
  it("sem foto real, reprova; com a foto real do post, passa", () => {
    expect(codigos(cena)).toContain("aponta-sem-foto");
    expect(codigos(post("Olha isso: 40 cachorros e um ventilador."))).toContain("aponta-sem-foto");
    expect(codigos({ ...cena, midia_id: "m1" }, { fotosReais: new Set(["m1"]) })).not.toContain("aponta-sem-foto");
    // Foto criada por IA não conta como foto real.
    expect(codigos({ ...cena, midia_id: "ia1" }, { fotosReais: new Set(["m1"]) })).toContain("aponta-sem-foto");
  });
  it("texto que não aponta para a imagem passa", () => {
    expect(codigos(post("A tutora dormiu tranquila pela primeira vez."))).not.toContain("aponta-sem-foto");
  });
});

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria = (tipos: string[]): MemoriaMotor => ({
  itens: tipos.map((tipo, k) => ({ id: id(k + 1), perfil: "founder", tipo, texto: `Item ${k + 1} do founder.`, fonte: "manual", usado_em_posts: 0, similaridade: null })) as MemoriaMotor["itens"],
  estilo: {},
});

describe("bastidor só com história real reservada ao post ou foto real", () => {
  const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Pais de alunos do ensino médio" });
  it("o post de bastidor leva a história da memória; sem história para ele, não sai bastidor", () => {
    const ctx = montarContexto(cora, pref, { memoria: memoria(["cliente", "historia", "cliente"]) });
    const pauta = pautaDoLote(ctx, 10);
    const bastidores = pauta.filter((p) => p.formato_preferido === "bastidor");
    expect(bastidores).toHaveLength(1);
    expect(bastidores[0].memoria.map((m) => m.id)).toContain(id(2));
    // Só itens de cliente: nenhum bastidor.
    const semHistoria = pautaDoLote(montarContexto(cora, pref, { memoria: memoria(["cliente", "cliente"]) }), 10);
    expect(semHistoria.some((p) => p.formato_preferido === "bastidor")).toBe(false);
  });

  it("sem foto real reservada, o pedido diz que o texto não aponta para a imagem; com público de consumidor, o gancho fala com ele", () => {
    const pauta = pautaDoLote(montarContexto(cora, pref, { memoria: memoria(["cliente"]) }), 2);
    const pedido = pedidoDoPost(pauta, 0);
    expect(pedido).toMatch(/nunca aponta para a imagem/);
    expect(pedido).toMatch(/- gancho: fala com quem lê/);
    const donos = pautaDoLote(montarContexto(cora, { ...pref, publico_alvo: "Donos de padarias e lojas de bairro" }, { memoria: memoria(["cliente"]) }), 2);
    expect(pedidoDoPost(donos, 0)).not.toMatch(/- gancho: fala com quem lê/);
  });
});

describe("ortografia em código", () => {
  it("palavra repetida em seguida sai", () => {
    const p = ortografia(post("Faço tudo à mão à mão desde 2019.", { legendas: { instagram: "Eu eu conto tudo.\n\n#pets" } as Record<Rede, string> }));
    expect(p.gancho).toBe("Faço tudo à mão desde 2019.");
    expect(p.slides[0].titulo).toBe("Faço tudo à mão desde 2019.");
    expect(p.legendas.instagram).toBe("Eu conto tudo.\n\n#pets");
    // Repetição de propósito fica.
    expect(ortografia(post("Já já te conto.")).gancho).toBe("Já já te conto.");
  });

  it("hashtag sem acento e sem repetir", () => {
    const p = ortografia(post("Gancho.", { hashtags: ["#hotelzinhoparacães", "#cuiabá", "#Cuiaba"], legendas: { instagram: "Texto.\n\n#hotelzinhoparacães #cuiabá #pets #cuiaba #pets" } as Record<Rede, string> }));
    expect(p.hashtags).toEqual(["#hotelzinhoparacaes", "#cuiaba"]);
    expect(p.legendas.instagram).toBe("Texto.\n\n#hotelzinhoparacaes #cuiaba #pets");
  });

  it("roteiro também", () => {
    const r: RoteiroVideo = { id: "v1", titulo: "t", rede: "instagram", duracao_seg: 40, gancho: "Costuro à mão à mão.", gancho_tela: "Costuro à mão",
      cenas: [{ fala: "Olha a a linha.", tela: "A linha" }, { fala: "Pronto.", tela: "Pronto" }], chamada_final: "Salve.", legenda: "Legenda.\n\n#costura #açaí #costura" };
    const c = ortografiaRoteiro(r);
    expect(c.gancho).toBe("Costuro à mão.");
    expect(c.cenas[0].fala).toBe("Olha a linha.");
    expect(c.legenda).toBe("Legenda.\n\n#costura #acai");
  });
});

describe("chamada do material por DM (Onda C)", () => {
  const lista = (legenda: string, extra: Partial<PostGerado> = {}) =>
    post("Cinco documentos antes da proposta", { formato: "carrossel", template: "lista", slides: [{ titulo: "Cinco documentos", texto: "" }, { titulo: "1. Matrícula", texto: "" }, { titulo: "2. Certidão", texto: "" }, { titulo: "3. IPTU", texto: "" }], legendas: { instagram: legenda } as Record<Rede, string>, ...extra });

  it("post com item salvável termina com a palavra sugerida, antes das hashtags, no lugar da chamada antiga", () => {
    const p = comChamadaDoMaterial(doMaterial(lista("Antes de assinar, confira.\n\n1. Matrícula.\n2. Certidão.\n\nSalve este post para a visita.\n\n#imoveis")));
    expect(p.legendas.instagram).toBe("Antes de assinar, confira.\n\n1. Matrícula.\n2. Certidão.\n\nComenta LISTA que eu te mando em PDF para salvar.\n\n#imoveis");
  });

  it("sem chamada antiga, a palavra entra no fim; trilho da empresa fala em nós", () => {
    const p = comChamadaDoMaterial(doMaterial(lista("Antes de assinar, confira os papéis.", { trilho: "empresa" })));
    expect(p.legendas.instagram).toBe("Antes de assinar, confira os papéis.\n\nComenta LISTA que a gente te manda em PDF para salvar.");
  });

  it("post sem item salvável fica como está", () => {
    const p = post("Seu filho não erra equação por causa da equação.");
    expect(comChamadaDoMaterial(p)).toBe(p);
  });

  it("na publicação, a palavra do material aprovado entra no lugar da sugerida", () => {
    expect(legendaComPalavra("Texto.\n\nComenta LISTA que eu te mando a lista.\n\n#imoveis", "DOCS")).toBe("Texto.\n\nComenta DOCS que eu te mando a lista.\n\n#imoveis");
    expect(legendaComPalavra("Texto sem chamada.", "DOCS")).toBe("Texto sem chamada.");
  });
});

describe("tempo: os roteiros saem para a checagem assim que ficam prontos", () => {
  it("aoRoteiros chega antes do último post, com os roteiros e um post já pronto", async () => {
    const { gerarLoteParalelo, pautaDosRoteiros } = await import("@/lib/motor/paralelo");
    const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 2);
    const roteiros = pautaDosRoteiros(ctx, pauta, 1);
    const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const eventos: string[] = [];
    const post = (id: string) => ({ post_id: id, rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Venda por indicação", slides_ou_arte: [{ titulo: "Venda", texto: "Indicação." }], legenda: "Legenda." });
    const llm = {
      nome: "falso",
      gerar: async () => "",
      gerarComPrefixo: async (_s: string, _p: string, pedido: string) => {
        if (pedido.includes("escreva só o post 1")) { await espera(5); return JSON.stringify({ posts: [post("p1")], avisos: [] }); }
        if (pedido.includes("escreva só o post 2")) { await espera(80); eventos.push("post 2"); return JSON.stringify({ posts: [post("p2")], avisos: [] }); }
        if (pedido.includes("escreva só o roteiro")) { await espera(20); return JSON.stringify({ roteiros: [{ titulo: "V", gancho: "G.", cenas: [{ fala: "a" }, { fala: "b" }] }] }); }
        return JSON.stringify({});
      },
    } as unknown as LLM;
    let recebido = "";
    await gerarLoteParalelo(llm, { sistema: "s", prefixo: "p", pauta, roteiros, aoRoteiros: (texto) => { eventos.push("roteiros"); recebido = texto; } });
    expect(eventos).toEqual(["roteiros", "post 2"]);
    const o = JSON.parse(recebido);
    expect(o.roteiros).toHaveLength(1);
    expect(o.posts).toHaveLength(1);
  });
});
