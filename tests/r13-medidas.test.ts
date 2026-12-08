import { describe, expect, it } from "vitest";
import {
  casamentoDoLog,
  checarPost,
  checarRoteiro,
  dinheiroSemRS,
  formatoBate,
  ganchoNoTeto,
  laminasBatem,
  moldeEsperado,
  repetidos,
  repetidosEntreMarcas,
  rotuloRepeteDestaque,
  salveEMande,
  terminaEmLista,
  tetoDoGancho,
  veredito,
} from "../scripts/r13-medidas";

// As medidas da auditoria da cadeia (Rodada 13, Prisma): cada uma decide um "passa" ou "falha" do relatório.

describe("formatoBate: o formato do post é o do viral de origem", () => {
  it("carrossel do viral e carrossel no post", () => expect(formatoBate("carrossel", "carrossel")).toBe(true));
  it("carrossel do viral e imagem única no post", () => expect(formatoBate("carrossel", "estatico")).toBe(false));
  it("imagem única do viral aceita citação e número em destaque", () => {
    expect(formatoBate("imagem-unica", "citacao")).toBe(true);
    expect(formatoBate("imagem-unica", "dado_de_impacto")).toBe(true);
  });
  it("print do viral pede print no post", () => {
    expect(formatoBate("print-tweet", "print_de_tweet")).toBe(true);
    expect(formatoBate("print-tweet", "citacao")).toBe(false);
  });
  it("Reels nunca é origem de post", () => expect(formatoBate("video", "carrossel")).toBe(false));
  it("post sem formato do motor não bate", () => expect(formatoBate("carrossel", undefined)).toBe(false));
});

// Rodada 14: até as lâminas do viral (nunca esticar) e no mínimo 60% delas; teto de 10.
describe("laminasBatem: número de slides x lâminas da receita (até elas, no mínimo 60%)", () => {
  it("5 slides para 6 lâminas passa; 7 para 6 já estica", () => {
    expect(laminasBatem(5, 6)).toBe(true);
    expect(laminasBatem(7, 6)).toBe(false);
  });
  it("4 slides para 7 lâminas falha (menos de 60%); 5 passa", () => {
    expect(laminasBatem(4, 7)).toBe(false);
    expect(laminasBatem(5, 7)).toBe(true);
  });
  it("a receita com 12 lâminas conta como 10 (o teto do carrossel)", () => expect(laminasBatem(10, 12)).toBe(true));
});

describe("moldeEsperado: o molde que a capa do viral pede na arte", () => {
  const base = { template: "capa-gancho" as const, foto: true, rosto: false, numero: false };
  it("foto cheia com foto", () => expect(moldeEsperado("foto-cheia", base)).toBe("foto-cheia"));
  it("foto cheia sem foto cai em só texto", () => expect(moldeEsperado("foto-cheia", { ...base, foto: false })).toBe("so-tipografia"));
  it("colagem vira foto metade", () => expect(moldeEsperado("colagem", base)).toBe("foto-metade"));
  it("pessoa falando sem rosto vira foto cheia", () => expect(moldeEsperado("pessoa-falando", base)).toBe("foto-cheia"));
  it("número gigante sem número no título cai em só texto", () => expect(moldeEsperado("numero-gigante", base)).toBe("so-tipografia"));
  it("número gigante com número", () => expect(moldeEsperado("numero-gigante", { ...base, numero: true })).toBe("numero-gigante"));
  it("template de print é sempre print", () => expect(moldeEsperado("foto-cheia", { ...base, template: "print-x" })).toBe("print"));
  it("dado de impacto em tipografia é número gigante", () => expect(moldeEsperado("so-tipografia", { ...base, template: "dado-impacto" })).toBe("numero-gigante"));
  it("lista e antes e depois têm desenho próprio: null", () => {
    expect(moldeEsperado("foto-cheia", { ...base, template: "lista" })).toBeNull();
    expect(moldeEsperado("foto-cheia", { ...base, template: "antes-depois" })).toBeNull();
  });
});

describe("tetoDoGancho e ganchoNoTeto", () => {
  it("capa do viral com 5 palavras: teto 7", () => expect(tetoDoGancho(5, "")).toBe(7));
  it("nunca passa de 12", () => expect(tetoDoGancho(20, "")).toBe(12));
  it("capa sem texto usa as palavras do gancho do viral, com piso de 4", () => {
    expect(tetoDoGancho(0, "Pare de fazer isso")).toBe(6);
    expect(tetoDoGancho(0, "")).toBe(4);
  });
  it("gancho de 9 palavras sobre viral de 5 falha", () => expect(ganchoNoTeto("Você sabe quanto custa cada agendamento na sua casa?", 5, "")).toBe(false));
  it("gancho de 6 palavras sobre viral de 5 passa", () => expect(ganchoNoTeto("Não gostam da nossa embalagem nova", 5, "")).toBe(true));
});

describe("dinheiroSemRS: valor em dinheiro sem R$", () => {
  it("'perdeu 11 mil em 3 meses' acusa", () => expect(dinheiroSemRS("Ela perdeu 11 mil em 3 meses.")).toBe("11 mil"));
  it("com R$ passa", () => expect(dinheiroSemRS("Ela perdeu R$ 11 mil em 3 meses.")).toBeNull());
  it("'300 reais' acusa", () => expect(dinheiroSemRS("São 300 reais por mês.")).toBe("300 reais"));
  it("'custa 150 por mês' acusa", () => expect(dinheiroSemRS("O sistema custa 150 por mês.")).toBe("150"));
  it("mil de gente não é dinheiro", () => {
    expect(dinheiroSemRS("Faturou com 11 mil clientes.")).toBeNull();
    expect(dinheiroSemRS("Chegamos a 11 mil seguidores.")).toBeNull();
  });
  it("número que não é dinheiro passa", () => {
    expect(dinheiroSemRS("O mês fechava em 8 dias úteis.")).toBeNull();
    expect(dinheiroSemRS("Caiu 40% no trimestre.")).toBeNull();
  });
});

describe("rotuloRepeteDestaque: título do slide repete o número em destaque", () => {
  it("o caso das notas do Bruno", () =>
    expect(rotuloRepeteDestaque([{ titulo: "Capa", texto: "" }, { titulo: "O mês fechava em 8 dias úteis", texto: "", visual: { tipo: "numero", destaque: "8 dias úteis" } }])).toBe(1));
  it("título que diz outra coisa passa", () =>
    expect(rotuloRepeteDestaque([{ titulo: "O tempo que sobrava no mês", texto: "", visual: { tipo: "numero", destaque: "8 dias úteis" } }])).toBe(-1));
  it("slide sem número em destaque passa", () => expect(rotuloRepeteDestaque([{ titulo: "8 dias úteis", texto: "" }])).toBe(-1));
});

describe("terminaEmLista: a legenda termina em lista numerada", () => {
  it("duas linhas numeradas", () => expect(terminaEmLista("Faça assim:\n1. Separe as notas\n2. Confira o extrato\nSalve.")).toBe(true));
  it("emojis de número também", () => expect(terminaEmLista("Passos:\n1️⃣ Separe\n2️⃣ Confira")).toBe(true));
  it("uma linha numerada só não é lista", () => expect(terminaEmLista("1. Uma coisa só.\nE o resto em frase.")).toBe(false));
  it("número no meio da frase não é lista", () => expect(terminaEmLista("Foram 2. Depois 3.")).toBe(false));
});

describe("salveEMande: o mesmo 'salve e mande' no fim", () => {
  it("salve e mande juntos", () => expect(salveEMande("Salve este post e mande para quem precisa.")).toBe(true));
  it("salva e envia também", () => expect(salveEMande("Salva aqui e envia para a sua sócia.")).toBe(true));
  it("só salve passa", () => expect(salveEMande("Salve para consultar no fim do mês.")).toBe(false));
  it("só mande passa", () => expect(salveEMande("Mande para a sócia que cuida do caixa.")).toBe(false));
});

describe("repetidosEntreMarcas e repetidos", () => {
  it("nome em duas marcas aparece; em uma só, não", () =>
    expect(repetidosEntreMarcas([
      { marca: "A", termos: ["Marlene", "Paulo"] },
      { marca: "B", termos: ["Marlene"] },
      { marca: "A", termos: ["Paulo"] },
    ])).toEqual({ Marlene: 2 }));
  it("viral repetido no lote", () => expect(repetidos(["a", "b", "a", "c", "b"])).toEqual(["a", "b"]));
  it("sem repetição, vazio", () => expect(repetidos(["a", "b"])).toEqual([]));
});

describe("veredito", () => {
  it("100% na meta passa", () => expect(veredito(4, 4)).toBe("passa"));
  it("abaixo da meta falha", () => expect(veredito(3, 4)).toBe("falha"));
  it("meta menor", () => expect(veredito(3, 4, 0.75)).toBe("passa"));
  it("sem nada medido", () => expect(veredito(0, 0)).toBe("sem dados"));
});

describe("checarPost: a linha da auditoria de um post", () => {
  const receita = {
    mecanismo: "pergunta que o dono não sabe responder, e a conta",
    dor: null,
    capa: { layout: "foto-cheia" as const, posicao_texto: "base" as const, tamanho_texto: "grande" as const, caixa_alta: false, destaque: "cor" as const, fundo: "foto" as const, elementos: [], palavras: 6 },
    laminas: Array.from({ length: 6 }, (_, k) => ({ funcao: `função ${k + 1}`, texto: "", ponte: "" })),
    legenda: { abre_com: "continua a capa", tamanho: "media" as const, puxa_para_legenda: true, convite: "" },
  };
  const viral = { id: "v1", nicho: "fintech", formato: "carrossel" as const, modelo: true, receita, texto_gancho: "Quanto custa um boleto atrasado?" };
  const post = {
    id: "p1", formato: "carrossel", formato_motor: "carrossel" as const, template: "capa-gancho" as const, rede_principal: "instagram",
    gancho: "Quanto custa o seu boleto atrasado?",
    slides: Array.from({ length: 6 }, (_, k) => ({ titulo: `t${k}`, texto: "" })),
    legendas: { instagram: "Ela perdeu R$ 11 mil.\nSalve para o fim do mês." },
    viral_origem: { id: "v1", nicho: "fintech", emprestado: false, formato: "carrossel" as const, capa: receita.capa, numero: "7x o normal do perfil", miniatura: null, publicado_em: null },
  };
  const comFoto = { molde: "foto-cheia" as const, foto: true, rosto: false };
  it("post que segue o viral passa em tudo", () => {
    expect(checarPost(post as never, viral, comFoto)).toMatchObject({
      tem_origem: true, viral_no_banco: true, receita_e_modelo: true, formato_bate: true, laminas_bate: true, molde_bate: true, gancho_bate: true,
      dinheiro: null, rotulo: -1, lista: false, salve_mande: false,
    });
  });
  it("sem viral_origem: o resto fica sem medida", () => {
    const { viral_origem: _v, ...sem } = post;
    void _v;
    expect(checarPost(sem as never, null, { molde: null, foto: true, rosto: false })).toMatchObject({
      tem_origem: false, viral_no_banco: null, formato_bate: null, laminas_bate: null, molde_bate: null, gancho_bate: null,
    });
  });
  it("viral que sumiu do banco ou não é modelo acusa", () => {
    expect(checarPost(post as never, null, comFoto).viral_no_banco).toBe(false);
    expect(checarPost(post as never, { ...viral, modelo: false }, comFoto).receita_e_modelo).toBe(false);
  });
  it("capa sem foto: o molde esperado é só texto e a arte precisa bater", () => {
    expect(checarPost(post as never, viral, { molde: "so-tipografia", foto: false, rosto: false }).molde_bate).toBe(true);
    expect(checarPost(post as never, viral, { molde: null, foto: false, rosto: false }).molde_bate).toBe(false);
  });
  it("viral de antes e depois que virou carrossel de contraste (sem as fotos) não bate, mesmo com formato_motor estático", () => {
    const ad = { ...viral, formato: "antes-depois" as const };
    const p = { ...post, formato: "carrossel", formato_motor: "estatico" as const, viral_origem: { ...post.viral_origem, formato: "antes-depois" as const } };
    expect(checarPost(p as never, ad, comFoto).formato_bate).toBe(false);
    expect(checarPost({ ...p, formato: "antes-depois", template: "antes-depois" } as never, ad, comFoto).formato_bate).toBe(true);
  });
  it("carrossel com 3 slides para 6 lâminas acusa", () =>
    expect(checarPost({ ...post, slides: post.slides.slice(0, 3) } as never, viral, comFoto).laminas_bate).toBe(false));
  it("roteiro: o Reels de origem existe, é modelo e é vídeo", () => {
    const reels = { ...viral, id: "r1", formato: "video" as const };
    const r = { id: "v1", gancho: "Você paga juros sem saber", cenas: [], legenda: "", chamada_final: "", viral_origem: { ...post.viral_origem, id: "r1", formato: "video" as const } };
    expect(checarRoteiro(r as never, reels)).toMatchObject({ tem_origem: true, viral_no_banco: true, receita_e_modelo: true, formato_bate: true, gancho_ate_12: true });
    expect(checarRoteiro(r as never, { ...reels, formato: "carrossel" }).formato_bate).toBe(false);
    expect(checarRoteiro({ ...r, viral_origem: undefined } as never, null)).toMatchObject({ tem_origem: false, viral_no_banco: null, formato_bate: null });
  });
  it("dinheiro sem R$ e 'salve e mande' na legenda acusam", () => {
    const l = checarPost({ ...post, legendas: { instagram: "Ela perdeu 11 mil em 3 meses.\nSalve e mande para a sócia." } } as never, viral, comFoto);
    expect(l.dinheiro).toBe("11 mil");
    expect(l.salve_mande).toBe(true);
  });
});

describe("casamento empresa x viral na auditoria", () => {
  it("lê do log quantas vagas a IA casou", () => {
    expect(casamentoDoLog(["[analyze] etapas: x", "[analyze] casamento: 3 de 6 vagas pela IA"])).toEqual({ pela_ia: 3, vagas: 6 });
    expect(casamentoDoLog(["[analyze] casamento: 0 de 6 vagas pela IA (prazo; segue a escolha determinística)"])).toEqual({ pela_ia: 0, vagas: 6 });
    expect(casamentoDoLog(["[analyze] sem_viral_origem: 1 de 4"])).toBeNull();
  });
  it("o post com o motivo do casamento conta", () => {
    const receita = {
      mecanismo: "m", dor: null, laminas: [{ funcao: "f", texto: "", ponte: "" }, { funcao: "g", texto: "", ponte: "" }],
      capa: { layout: "foto-cheia" as const, posicao_texto: "base" as const, tamanho_texto: "grande" as const, caixa_alta: false, destaque: "cor" as const, fundo: "foto" as const, elementos: [], palavras: 6 },
      legenda: { abre_com: "x", tamanho: "media" as const, puxa_para_legenda: true, convite: "" },
    };
    const vo = { id: "v1", nicho: "fintech", emprestado: false, formato: "carrossel" as const, capa: receita.capa, numero: null, miniatura: null, publicado_em: null };
    const post = { id: "p", formato: "carrossel", formato_motor: "carrossel" as const, template: "capa-gancho" as const, rede_principal: "instagram", gancho: "g", slides: [{ titulo: "a", texto: "" }, { titulo: "b", texto: "" }], legendas: { instagram: "x" } };
    const viral = { id: "v1", nicho: "fintech", formato: "carrossel" as const, modelo: true, receita, texto_gancho: "g" };
    const arte = { molde: null, foto: false, rosto: false };
    expect(checarPost({ ...post, viral_origem: { ...vo, motivo: "Casa com a conta do dono." } } as never, viral, arte).casado).toBe(true);
    expect(checarPost({ ...post, viral_origem: vo } as never, viral, arte).casado).toBe(false);
    expect(checarPost(post as never, null, arte).casado).toBeNull();
  });
});
