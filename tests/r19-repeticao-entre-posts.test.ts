// Rodada 19 (Prisma, item 6): a repetição ENTRE posts da marca, em código, sem IA. O que o Bruno joga fora como "voz de IA"
// é, na maior parte, molde repetido: mesma estrutura, mesmo jeito de abrir, mesma frase, mesmo fecho, mesmo nome de
// personagem. Um juiz que lê um post só não vê isso; comparar com os últimos posts da marca, sim. Os testes são por
// princípio (nenhuma frase, nicho ou caso das notas dele).
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import {
  aplicarRepeticao,
  avisoDaRepeticao,
  compararComHistorico,
  dePostGerado,
  repeticaoLigada,
  esqueletoDoPost,
  resumoDeEsqueletos,
  type PostParaComparar,
} from "@/lib/qualidade/repeticao-entre-posts";

const post = (id: string, gancho: string, laminas: [string, string][], extra: Partial<PostParaComparar> = {}): PostParaComparar => ({
  id,
  formato: "carrossel",
  gancho,
  laminas: laminas.map(([titulo, texto]) => ({ titulo, texto })),
  ...extra,
});

/** Um carrossel de 7 lâminas: capa, caso, três passos numerados, um número e o convite final. */
const molde = (id: string, gancho: string, caso: string) =>
  post(id, gancho, [
    [gancho, ""],
    ["O que aconteceu", caso],
    ["1. Primeiro passo", "Faça a conta com o número real do seu mês."],
    ["2. Segundo passo", "Separe o que entra do que sai antes de decidir."],
    ["3. Terceiro passo", "Anote a causa e não só o valor para o mês seguinte."],
    ["R$ 4 mil", "foi o que sobrou depois de tudo."],
    ["Salve este post", "Comenta aqui qual passo você já faz."],
  ]);

describe("o esqueleto de um post", () => {
  it("lê o papel de cada lâmina: capa, passo, pergunta, número, convite e o tamanho do texto", () => {
    const e = esqueletoDoPost(
      post("a", "Um gancho qualquer sobre o mês", [
        ["Um gancho qualquer sobre o mês", ""],
        ["1. Comece pela conta", "Veja o extrato."],
        ["Por que isso importa?", "Porque sem a conta você decide no escuro e perde o controle do que entra e do que sai todo mês."],
        ["R$ 4 mil", "sobraram."],
        ["Salve este post", "Mande para quem fecha o mês."],
      ]),
    );
    expect(e.papeis).toEqual(["capa", "passo", "pergunta", "numero", "convite"]);
    expect(e.n_laminas).toBe(5);
  });

  it("imagem única e roteiro têm esqueleto próprio, sem inventar lâminas", () => {
    const unica = esqueletoDoPost({ id: "u", formato: "imagem-unica", gancho: "Uma frase só", laminas: [{ titulo: "Uma frase só" }] });
    expect(unica.papeis).toEqual(["capa"]);
    expect(unica.n_laminas).toBe(1);
  });
});

describe("compararComHistorico: o que repete de um post anterior da marca", () => {
  it("post de outro assunto, outro jeito de abrir e outra estrutura: nenhum achado", () => {
    const novo = post("n", "Cobrar no dia seguinte faz o cliente ir embora?", [
      ["Cobrar no dia seguinte faz o cliente ir embora?", ""],
      ["A conta", "Uma clínica perdeu doze pacientes em três meses depois de esperar o fim do mês para cobrar."],
      ["O que mudou", "Mandaram o lembrete antes do vencimento e a inadimplência caiu."],
    ]);
    const antigo = molde("a", "Quanto custa cada boleto atrasado no seu caixa", "Era uma terça qualquer e o balancete não fechava.");
    expect(compararComHistorico(novo, [antigo])).toEqual([]);
  });

  it("mesma estrutura de lâminas (tamanho e papéis): esqueleto repetido, com o post antigo", () => {
    const antigo = molde("a", "Quanto custa cada boleto atrasado no seu caixa", "Era uma terça qualquer e o balancete não fechava.");
    const novo = molde("n", "Por que a loja abre cedo e fecha sem lucro", "Numa sexta a dona abriu a loja às sete e vendeu pouco.");
    const achados = compararComHistorico(novo, [antigo]);
    const esq = achados.find((a) => a.tipo === "esqueleto");
    expect(esq).toBeDefined();
    expect(esq!.post_antigo).toBe("a");
    expect(esq!.trecho).toMatch(/7 lâminas/);
  });

  it("o trecho e o resumo do esqueleto saem em português com acento, nunca com o nome interno do papel", () => {
    const antigo = molde("a", "Quanto custa cada boleto atrasado no seu caixa", "Era uma terça qualquer e o balancete não fechava.");
    const novo = molde("n", "Por que a loja abre cedo e fecha sem lucro", "Numa sexta a dona abriu a loja às sete e vendeu pouco.");
    const esq = compararComHistorico(novo, [antigo]).find((a) => a.tipo === "esqueleto")!;
    expect(esq.trecho).toMatch(/número/);
    expect(esq.trecho).not.toMatch(/numero/);
    const aviso = avisoDaRepeticao(2, [esq])!;
    expect(aviso).toMatch(/mesma estrutura de um post anterior \(7 lâminas na mesma ordem\)/);
    expect(aviso).not.toMatch(/\b(media|numero|passo,)\b/);
    expect(resumoDeEsqueletos([antigo, novo])).toMatch(/número/);
  });

  it("estrutura curta e comum a quase todo post (capa e uma lâmina) não conta", () => {
    const a = post("a", "Gancho um", [["Gancho um", ""], ["Fecho", "Salve este post."]]);
    const n = post("n", "Gancho dois", [["Gancho dois", ""], ["Fecho", "Salve este post."]]);
    expect(compararComHistorico(n, [a]).filter((x) => x.tipo === "esqueleto")).toEqual([]);
  });

  it("mesmo jeito de abrir o gancho (as três primeiras palavras), sem acento nem caixa", () => {
    const a = post("a", "Quem diria que o cachorro ia puxar a coleira?", [["Quem diria", ""], ["x", "texto um bem diferente do outro aqui"]]);
    const n = post("n", "QUEM DIRIA que o boleto ia voltar em dobro", [["Quem diria", ""], ["x", "nada a ver com o anterior neste texto"]]);
    const g = compararComHistorico(n, [a]).find((x) => x.tipo === "gancho");
    expect(g).toBeDefined();
    expect(g!.post_antigo).toBe("a");
  });

  it("o gancho que repete as mesmas palavras de conteúdo do gancho anterior", () => {
    const a = post("a", "Cobrar antes do vencimento derrubou a inadimplência de 14% para 8%", [["x", "um"]]);
    const n = post("n", "Cobrar antes do vencimento derrubou a inadimplência de uma clínica", [["x", "dois"]]);
    const g = compararComHistorico(n, [a]).find((x) => x.tipo === "gancho");
    expect(g?.gravidade).toBe("alta");
  });

  it("a frase longa que já saiu em outro post volta com o trecho e o post antigo", () => {
    const frase = "Diferença total não ajuda quebre a divergência até chegar nas vendas que a causam";
    const a = post("a", "Primeiro gancho aqui", [["Primeiro gancho aqui", ""], ["Passo", `${frase}.`]]);
    const n = post("n", "Segundo gancho outro", [["Segundo gancho outro", ""], ["Dica", `Antes de tudo: ${frase}, sempre.`]]);
    const f = compararComHistorico(n, [a]).find((x) => x.tipo === "frase");
    expect(f).toBeDefined();
    expect(f!.post_antigo).toBe("a");
    expect(f!.trecho).toContain("quebre a divergência");
  });

  it("frase curta de convite ('Salve este post.') não é frase repetida", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "Salve este post."]]);
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "Salve este post."]]);
    expect(compararComHistorico(n, [a]).filter((x) => x.tipo === "frase")).toEqual([]);
  });

  it("o fecho da legenda quase igual ao de um post anterior", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "um assunto"]], { legenda: "Um texto qualquer sobre outro tema.\n\nSalve este post para o próximo fechar o mês e me conta qual foi a menor diferença." });
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "outro assunto"]], { legenda: "Um texto diferente sobre um tema distinto mesmo.\n\nSalve este post para o próximo fechar o mês e me conta qual foi a maior diferença." });
    const f = compararComHistorico(n, [a]).find((x) => x.tipo === "fecho");
    expect(f).toBeDefined();
    expect(f!.post_antigo).toBe("a");
  });

  it("a mesma abertura da legenda (as quatro primeiras palavras)", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "assunto um"]], { legenda: "Todo mês a mesma conversa na recepção.\n\nResto diferente do texto um." });
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "assunto dois"]], { legenda: "Todo mês a mesma coisa de novo no caixa.\n\nResto totalmente outro texto dois." });
    expect(compararComHistorico(n, [a]).some((x) => x.tipo === "abertura")).toBe(true);
  });

  it("o nome de personagem que já apareceu em outro post volta; o nome da marca ou do founder, não", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "No dia seguinte a Jéssica ligou para a Clínica Sorriso e pediu o orçamento."]]);
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "Quando a Jéssica chegou na Clínica Sorriso, a Teresa já tinha o orçamento pronto."]]);
    const sem = compararComHistorico(n, [a], { ignorar: ["Clínica Sorriso", "Teresa"] }).filter((x) => x.tipo === "nome");
    expect(sem.map((x) => x.trecho)).toEqual(["Jéssica"]);
    const com = compararComHistorico(n, [a]).filter((x) => x.tipo === "nome").map((x) => x.trecho);
    expect(com).toContain("Jéssica");
  });

  it("palavra com maiúscula só no começo da frase, sigla e dia da semana não são personagem", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "Depois a conta fechou. O PIX caiu na sexta. Segunda veio o resto."]]);
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "Depois o caixa abriu. O PIX voltou na sexta. Segunda foi pior."]]);
    expect(compararComHistorico(n, [a]).filter((x) => x.tipo === "nome")).toEqual([]);
  });

  it("palavra de uma marca ou rede (camelCase), citação com aspas e começo de lâmina não são nome de personagem", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", 'Ela postou no LinkedIn e no WhatsApp. Disse: "Você não sabe". Depois, Dona Cida riu.']]);
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", 'Ele postou no LinkedIn e no WhatsApp. Disse: "Você viu". Depois, Dona Cida chorou.']]);
    expect(compararComHistorico(n, [a]).filter((x) => x.tipo === "nome").map((x) => x.trecho)).toEqual(["Dona", "Cida"]);
  });

  it("o convite final (a última lâmina) repetido é fecho, não frase: uma repetição só, mais branda", () => {
    const convite = "Me chama no direct e me conta como está o seu fechamento do mês.";
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["Um assunto", "Texto próprio do primeiro post sem relação alguma com o outro."], ["Convite", convite]]);
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["Outro assunto", "Conteúdo bem diferente do segundo post em tudo mesmo."], ["Convite", convite]]);
    const achados = compararComHistorico(n, [a]);
    expect(achados.filter((x) => x.tipo === "frase")).toEqual([]);
    expect(achados.filter((x) => x.tipo === "fecho").length).toBe(1);
  });

  it("o esqueleto genérico (capa, lâminas médias, convite) que todo carrossel tem não conta", () => {
    const generico = (id: string, g: string) => post(id, g, [[g, ""], ["Um", "texto médio com algumas palavras para a lâmina ficar média mesmo"], ["Dois", "outro texto médio com algumas palavras para a lâmina ficar média"], ["Três", "mais um texto médio com algumas palavras para a lâmina ficar média"], ["Quatro", "e outro texto médio com algumas palavras para a lâmina ficar média"], ["Cinco", "texto final médio com algumas palavras para a lâmina ficar média ainda"], ["Fecho", "Salve este post."]]);
    expect(compararComHistorico(generico("n", "Gancho n lá"), [generico("a", "Gancho a aqui")]).filter((x) => x.tipo === "esqueleto")).toEqual([]);
  });

  it("a última frase da legenda que repete o convite não vira frase repetida, e as hashtags não são a última frase", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "Um assunto próprio do primeiro post."]], { chamada: "Me chama no direct e conta a sua.", legenda: "Abertura própria do primeiro post.\n\nSe a sua semana parece essa, me chama no direct e me conta como está o seu caixa agora.\n\n#um #dois" });
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "Outro assunto do segundo post."]], { chamada: "Me chama no direct e conta a sua.", legenda: "Entrada própria do segundo post.\n\nSe a sua semana parece essa, me chama no direct e me conta como está o seu caixa agora.\n\n#tres #quatro" });
    expect(compararComHistorico(n, [a]).filter((x) => x.tipo === "frase")).toEqual([]);
  });

  it("palavra comum que abre frase depois de emoji ou lista (Não, Você) não é nome", () => {
    const a = post("a", "Gancho a aqui", [["Gancho a aqui", ""], ["x", "✅ Não pague antes. ❌ Você perde o prazo."]]);
    const n = post("n", "Gancho n lá", [["Gancho n lá", ""], ["y", "✅ Não pague depois. ❌ Você perde a taxa."]]);
    expect(compararComHistorico(n, [a]).filter((x) => x.tipo === "nome")).toEqual([]);
  });

  it("só olha os últimos N posts da marca (o mais antigo fica de fora)", () => {
    const frase = "Diferença total não ajuda quebre a divergência até chegar nas vendas que a causam";
    const velho = post("velho", "Gancho velho aqui", [["Gancho velho aqui", ""], ["x", `${frase}.`]]);
    const outros = Array.from({ length: 6 }, (_, i) => post(`o${i}`, `Gancho ${i} inédito mesmo`, [[`Gancho ${i} inédito mesmo`, ""], ["x", `Assunto bem próprio número ${i} sem relação nenhuma.`]]));
    const n = post("n", "Gancho novo sozinho", [["Gancho novo sozinho", ""], ["y", `${frase}.`]]);
    expect(compararComHistorico(n, [velho, ...outros], { ultimos: 6 }).filter((x) => x.tipo === "frase")).toEqual([]);
    expect(compararComHistorico(n, [velho, ...outros], { ultimos: 7 }).filter((x) => x.tipo === "frase").length).toBe(1);
  });

  it("os achados vêm do mais grave ao menos grave, e o post não se compara com ele mesmo", () => {
    const frase = "Diferença total não ajuda quebre a divergência até chegar nas vendas que a causam";
    const a = molde("a", "Quanto custa cada boleto atrasado no seu caixa", `${frase}.`);
    const n = molde("n", "Quanto custa cada pix atrasado no seu caixa", `${frase}.`);
    const achados = compararComHistorico(n, [a, n]);
    expect(achados.every((x) => x.post_antigo !== "n")).toBe(true);
    const ordem = { alta: 0, media: 1, baixa: 2 };
    expect(achados.map((x) => ordem[x.gravidade])).toEqual([...achados.map((x) => ordem[x.gravidade])].sort((x, y) => x - y));
    expect(achados.length).toBeGreaterThan(1);
  });

  it("sem histórico, sem achado", () => {
    expect(compararComHistorico(molde("n", "Um gancho", "um caso"), [])).toEqual([]);
  });
});

describe("o resumo de esqueletos para o estrategista", () => {
  it("diz quantos posts recentes seguem o mesmo esqueleto e como ele é", () => {
    const posts = [molde("a", "Gancho um", "caso um"), molde("b", "Gancho dois", "caso dois"), post("c", "Outro", [["Outro", ""], ["x", "texto curto"]])];
    const r = resumoDeEsqueletos(posts);
    expect(r).toMatch(/2 de 3/);
    expect(r).toMatch(/7 lâminas/);
    expect(resumoDeEsqueletos([])).toBe("");
  });
});

describe("dePostGerado", () => {
  it("lê o gancho, as lâminas e a legenda do post do motor", () => {
    const p = dePostGerado({
      id: "p1", formato: "carrossel", gancho: "Um gancho", slides: [{ titulo: "Um gancho", texto: "" }, { titulo: "Dois", texto: "texto dois" }],
      legendas: { instagram: "Legenda do post." }, rede_principal: "instagram", chamada_final: "Salve este post.",
    } as never);
    expect(p).toMatchObject({ id: "p1", formato: "carrossel", gancho: "Um gancho", legenda: "Legenda do post.", chamada: "Salve este post." });
    expect(p.laminas).toEqual([{ titulo: "Um gancho", texto: "" }, { titulo: "Dois", texto: "texto dois" }]);
  });
});

// ---------- O portão de aviso (REPETICAO=1) ----------

describe("o portão de aviso da repetição", () => {
  const frase = "Diferença total não ajuda quebre a divergência até chegar nas vendas que a causam";
  const gerado = (id: string, gancho: string, texto: string, legenda = `Legenda de ${id} sobre outro assunto qualquer.`): PostGerado =>
    ({ id, formato: "carrossel", gancho, slides: [{ titulo: gancho, texto: "" }, { titulo: "Dica", texto }], legendas: { instagram: legenda }, rede_principal: "instagram" }) as unknown as PostGerado;

  it("só liga com REPETICAO=1", () => {
    expect(repeticaoLigada({ REPETICAO: "1" })).toBe(true);
    expect(repeticaoLigada({ REPETICAO: "0" })).toBe(false);
    expect(repeticaoLigada({})).toBe(false);
  });

  it("o post do lote que repete outro do mesmo lote guarda os achados e vira um aviso; o primeiro, não", () => {
    const posts = [gerado("p1", "Primeiro gancho aqui", `${frase}.`), gerado("p2", "Segundo gancho outro", `Antes de tudo ${frase}, sempre.`)];
    const r = aplicarRepeticao(posts, []);
    expect(r.posts[0].repeticao).toBeUndefined();
    expect(r.posts[1].repeticao?.some((a) => a.tipo === "frase" && a.post_antigo === "p1")).toBe(true);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/post 2/);
    expect(r.total).toBeGreaterThan(0);
  });

  it("compara também com os posts anteriores da marca (o histórico)", () => {
    const anterior = gerado("velho", "Gancho de antes aqui", `${frase}.`);
    const r = aplicarRepeticao([gerado("p1", "Gancho de agora lá", `${frase}.`)], [anterior]);
    expect(r.posts[0].repeticao?.[0]).toMatchObject({ tipo: "frase", post_antigo: "velho" });
  });

  it("post de outro assunto: nada muda, nenhum aviso", () => {
    const posts = [gerado("p1", "Cobrar antes do prazo reduz atraso?", "Uma clínica mandou o lembrete antes do vencimento e o atraso caiu."), gerado("p2", "Quanto custa o cartão parcelado?", "A taxa de antecipação mordeu a margem da loja em duas vendas.")];
    const r = aplicarRepeticao(posts, []);
    expect(r.posts).toEqual(posts);
    expect(r.avisos).toEqual([]);
    expect(r.total).toBe(0);
  });

  it("achado só de nome (baixa) guarda no post mas não vira aviso", () => {
    const posts = [gerado("p1", "Primeiro gancho aqui", "No dia seguinte a Jéssica ligou pedindo o orçamento completo."), gerado("p2", "Segundo gancho outro", "Quando a Jéssica chegou o caixa já estava aberto naquela hora.")];
    const r = aplicarRepeticao(posts, []);
    expect(r.posts[1].repeticao?.map((a) => a.tipo)).toEqual(["nome"]);
    expect(r.avisos).toEqual([]);
  });

  it("o aviso é português simples: sem travessão, sem 'grátis', com o número do post e o que fazer", () => {
    const posts = [gerado("p1", "Primeiro gancho aqui", `${frase}.`), gerado("p2", "Segundo gancho outro", `${frase}.`)];
    const [aviso] = aplicarRepeticao(posts, []).avisos;
    expect(aviso).not.toMatch(/[—–]|grátis|gratuito/i);
    expect(aviso).toMatch(/antes de publicar/);
  });

  it("avisoDaRepeticao escolhe o achado mais grave e fala dele", () => {
    const aviso = avisoDaRepeticao(3, [
      { tipo: "esqueleto", gravidade: "media", trecho: "7 lâminas: capa, media", post_antigo: "a", detalhe: "x" },
      { tipo: "frase", gravidade: "alta", trecho: "uma frase longa que repete", post_antigo: "a", detalhe: "y" },
    ]);
    expect(aviso).toMatch(/post 3/);
    expect(aviso).toMatch(/frase/);
    expect(avisoDaRepeticao(3, [{ tipo: "nome", gravidade: "baixa", trecho: "Jéssica", post_antigo: "a", detalhe: "z" }])).toBeNull();
  });
});
