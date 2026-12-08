// Rodada 15: correções da auditoria independente no acervo (docs/rodada-15/auditoria.md, itens 6, 7 e menores).
import { describe, expect, it } from "vitest";
import { VERSAO_FICHA, type FichaDeEscrita, type TextoDoCorpus } from "@/lib/acervo/contrato";
import { DIAS_MINIMOS_POST, medirPosts, semPostsRecentes, type AnaliseConta } from "@/lib/acervo/perfil-da-conta";
import { fontesDoGrupo, lerPerfilEscrita, limparPerfil, semProibido, type FonteDoPerfil } from "@/lib/acervo/perfil-escrita";
import { mascararDados, mascararJson, temDadoDeTerceiro } from "@/lib/acervo/privacidade";
import { buscarReferencias, trechoDoTexto, trechosRepetidos } from "@/lib/acervo/referencias";

let n = 0;
function fonte(o: { t?: Partial<TextoDoCorpus>; f?: Partial<FichaDeEscrita> } = {}): FonteDoPerfil {
  const id = `x${++n}`;
  const texto: TextoDoCorpus = {
    id, nicho: "alimentacao", usuario: `conta${n}`, formato: "carrossel", permalink: null, publicado_em: null, multiplo: 2, viral: true, curtidas: 10,
    comentarios: 1, visualizacoes: null, seguidores: 1000, legenda: "A gente torra toda semana porque o grão perde o cheiro.", laminas: [], fonte_laminas: null, radar: null, ...o.t,
  };
  const ficha: FichaDeEscrita = {
    id, versao: VERSAO_FICHA, tipo_de_conta: "marca_produto", serve_de_referencia: true, motivo_referencia: "", gancho: "A gente torra toda semana", gancho_de: "legenda",
    molde: "", provoca: ["cena"], pessoa: "nos", emocao: "desejo", objetivo: "desejo_produto", afirmacao: "", costura: { como: "", conectivos: [], exemplos: [] },
    fecho: { tipo: "sem_fecho", texto: "" }, registro: { nivel: "informal", oralidade: "media", giria: false, pra: false, emoji: "nenhum" },
    tamanho: { palavras_legenda: 10, palavras_laminas: 0, laminas_com_texto: 0, frases: 1, palavras_por_frase: 10, paragrafos: 1 },
    legenda_x_arte: "sem_texto_na_arte", vicios: ["nenhum"], vicio_detalhe: "", descartados: [], modelo: "x", lido_em: "2026-10-04", ...o.f,
  };
  return { texto, ficha };
}

describe("auditoria 6: perfis de escrita sem grátis nem isca", () => {
  it("fonte com isca de engajamento ou 'grátis' não entra no perfil", () => {
    const boa = fonte();
    const isca = fonte({ f: { vicios: ["comenta_palavra"] } });
    const link = fonte({ f: { vicios: ["link_na_bio", "caixa_alta_gritando"] } });
    const gratis = fonte({ t: { legenda: "Frete grátis para todo o Brasil, aproveita." } });
    const soEstilo = fonte({ f: { vicios: ["caixa_alta_gritando"] } });
    expect(fontesDoGrupo([boa, isca, link, gratis, soEstilo]).map((f) => f.texto.id)).toEqual([boa.texto.id, soEstilo.texto.id]);
  });

  it("o texto do perfil perde as frases e itens com grátis ou isca; o resto fica", () => {
    expect(semProibido("Mostre o preço (R$69,90, 100% algodão, grátis, exclusiva). Fale em 'a gente'.")).toBe("Fale em 'a gente'.");
    expect(semProibido("- Abra com cena\n- Feche sempre com comente [PALAVRA] e link na bio\n- Frases curtas")).toBe("- Abra com cena\n- Frases curtas");
    expect(semProibido("Comenta X que a gente manda no inbox.")).toBe("");
    expect(semProibido("Conta pra gente nos comentários como foi.")).toBe("Conta pra gente nos comentários como foi.");
  });

  it("a leitura do perfil já sai limpa, e limparPerfil vale para os perfis antigos", () => {
    const fs = [fonte(), fonte()];
    const bruto = {
      confianca: "media", resumo: "- Cena no gancho\n- Ofereça frete grátis", chamada_para_acao: "Comente EU QUERO. Ou chame no direct.",
      movimentos: ["conta o bastidor", "pede para marcar um amigo"], construcoes_tipicas: ["Comenta [PALAVRA] que eu te mando"],
      ganchos_exemplo: [{ gancho: "A gente torra toda semana", conta: "@conta", por_que: "cena" }],
    };
    const p = lerPerfilEscrita(bruto, { tipo: "nicho", chave: "alimentacao", fontes: fs, modelo: "x" })!;
    expect(p.resumo).toBe("- Cena no gancho");
    expect(p.chamada_para_acao).toBe("Ou chame no direct.");
    expect(p.movimentos).toEqual(["conta o bastidor"]);
    expect(p.construcoes_tipicas).toEqual([]);
    expect(p.ganchos_exemplo).toHaveLength(1);
    expect(limparPerfil(p)).toEqual(p);
  });
});

describe("auditoria 7: dado pessoal de terceiros mascarado", () => {
  it("telefone, WhatsApp, e-mail e @ de terceiro viram marcadores; preço, CEP e ano ficam", () => {
    expect(mascararDados("Chama no (11) 98765-4321 ou wa.me/5511987654321", "loja")).toBe("Chama no [telefone] ou [link do WhatsApp]");
    expect(mascararDados("Fala com joao.silva@hotmail.com ou 0800 123 4567")).toBe("Fala com [e-mail] ou [telefone]");
    expect(mascararDados("Collab com @fulana e @Loja. Siga @loja", "loja")).toBe("Collab com @[perfil] e @Loja. Siga @loja");
    expect(mascararDados("R$ 1.299,90 em 2026, CEP 01310-100, 12x de 49,90")).toBe("R$ 1.299,90 em 2026, CEP 01310-100, 12x de 49,90");
    expect(temDadoDeTerceiro("ligue 3456-7890")).toBe(true);
  });

  it("no JSON, só o texto é mascarado; os campos de identificação ficam", () => {
    const j = { usuario: "fulana", url: "https://x/@fulana", gancho: "Obrigada @fulana e @outra", lista: ["tel 99999-8888"] };
    expect(mascararJson(j, "fulana")).toEqual({ usuario: "fulana", url: "https://x/@fulana", gancho: "Obrigada @fulana e @[perfil]", lista: ["tel [telefone]"] });
  });

  it("o trecho que vai ao prompt nunca leva o dado, mesmo de um corpus antigo sem máscara", () => {
    const { texto } = fonte({ t: { usuario: "loja", legenda: "Pedidos pelo (81) 99999-0000 ou com a @parceira. Siga @loja.", laminas: ["Fale com ana@gmail.com"] } });
    const t = trechoDoTexto(texto, 600);
    expect(t).not.toMatch(/99999|parceira|ana@/);
    expect(t).toContain("@loja");
  });
});

describe("auditoria, menores do acervo", () => {
  it("gancho que é só número vira a primeira linha com frase de verdade", async () => {
    const { consertarGancho } = await import("@/lib/acervo/contrato");
    expect(consertarGancho("97 222 55", "97 222 55\nCRM 1234\nO exame que ninguém pede no check-up")).toBe("O exame que ninguém pede no check-up");
    expect(consertarGancho("[telefone]", "[telefone]\nLigue e marque sua avaliação hoje")).toBe("Ligue e marque sua avaliação hoje");
  });

  it("com semente, founders do mesmo nicho e objetivo recebem referências diferentes; sem semente, sempre as mesmas", () => {
    const fs = Array.from({ length: 12 }, () => fonte());
    const acervo = { textos: fs.map((f) => f.texto), fichas: fs.map((f) => f.ficha) };
    const pedido = { nicho: "alimentacao", objetivo: "desejo_produto" as const, formato: "carrossel" as const, tipo_de_conta: "marca_produto" as const };
    const ids = (s?: string) => buscarReferencias(acervo, pedido, { semente: s }).referencias.map((r) => r.id).join(",");
    expect(ids()).toBe(ids());
    expect(ids("founder-a")).toBe(ids("founder-a"));
    const varias = new Set(["a", "b", "c", "d", "e"].map((s) => ids(`founder-${s}`)));
    expect(varias.size).toBeGreaterThan(1);
  });

  it("a semente não passa por cima da ordem de força (tipo de conta segue na frente)", () => {
    const plataforma = Array.from({ length: 5 }, () => fonte({ f: { tipo_de_conta: "plataforma_saas" } }));
    const marca = fonte({ t: { nicho: "pets" } });
    const fs = [...plataforma, marca];
    const r = buscarReferencias({ textos: fs.map((f) => f.texto), fichas: fs.map((f) => f.ficha) }, { nicho: "alimentacao", objetivo: "desejo_produto", formato: "carrossel", tipo_de_conta: "marca_produto" }, { semente: "z" });
    expect(r.referencias[0].id).toBe(marca.texto.id);
  });

  it("acha no texto gerado os trechos de 6 palavras copiados do acervo", () => {
    const { texto } = fonte({ t: { legenda: "Ninguém te conta que o café perde o cheiro em duas semanas, sério." } });
    expect(trechosRepetidos("Olha só: o café perde o cheiro em duas semanas.", [texto])).toEqual([{ id: texto.id, trecho: "o café perde o cheiro em" }]);
    expect(trechosRepetidos("Café fresco tem outro cheiro na xícara.", [texto])).toEqual([]);
  });

  it("post de menos de 2 dias não tem múltiplo nem entra na mediana", () => {
    const agora = Date.parse("2026-10-04T15:00:00Z");
    const p = (d: string, curtidas: number) => ({ url: `u${d}${curtidas}`, legenda: "x", curtidas, comentarios: 0, data: d, formato: "imagem" as const });
    const ps = medirPosts([p("2026-10-04", 5), p("2026-09-28", 100), p("2026-09-27", 100), p("2026-09-26", 200)], agora);
    expect(DIAS_MINIMOS_POST).toBe(2);
    expect(ps.map((x) => x.multiplo)).toEqual([null, 1, 1, 2]);
  });

  it("análise gravada: o post recente sai do abaixo da média", () => {
    const a = {
      gerado_em: "2026-10-04T13:00:00Z",
      posts: [{ url: "novo", data: "2026-10-04", multiplo: 0.2 }, { url: "velho", data: "2026-09-20", multiplo: 0.3 }],
      abaixo_da_media: [{ url: "novo" }, { url: "velho" }], acima_da_media: [],
    } as unknown as AnaliseConta;
    const c = semPostsRecentes(a);
    expect(c.abaixo_da_media.map((x) => x.url)).toEqual(["velho"]);
    expect(c.posts[0].multiplo).toBeNull();
  });
});
