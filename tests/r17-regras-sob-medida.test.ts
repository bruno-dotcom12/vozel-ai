import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checarProposta, checarSobMedida, contextoDaOrigem, termosDoCaso } from "@/lib/regras-motor/sob-medida";
import * as regua from "@/lib/motor/regua";
import { REGRA_DA_CHAMADA } from "@/lib/motor/plano-chamadas-tipos";

const FRASE_DA_NOTA = "O Thor se estressava quando a brincadeira esquentava. Eu fiquei olhando e vi que a bagunça no calor era o problema.";
const POST = [
  "Todo tutor pergunta no portão: mas vai ter briga?",
  "No terceiro dia, o Thor, um labrador, mordeu de leve outro cachorro. Todo mundo queria tirar ele do grupo.",
  "A Jéssica Arruda Campos, dona da Pata Mansa Creche e Banho em Cuiabá, passou ele para um grupo de 8 cachorros por 40 minutos de pausa.",
  "O Thor nunca mais mordeu ninguém. Passo a passo: separar por temperamento. Mandar o cachorro para o grupo certo é fácil.",
  "Cada monitor cuida de 8 cachorros, a R$ 312 por mês. Fácil de entender, passo a passo. Todo dia é por temperamento.",
  "Dica: Mandar o cachorro cedo ajuda. O passo a passo é fácil, e Fácil nem sempre é rápido, mas Todo cuidado vale, porque todo dia conta e Passo é o nome do exercício.",
].join("\n");

const ctxCompleto = {
  frases: [FRASE_DA_NOTA],
  textoDoPost: POST,
  marca: ["Pata Mansa Creche e Banho"],
  nomes: ["Thor", "Jéssica Arruda Campos", "Cuiabá"],
  numeros: ["8 cachorros", "40 minutos", "312"],
  nicho: "pets",
};

const limpo = "Quem lê precisa entender, na primeira lâmina, quem fez o quê, sem depender da legenda para saber o que aconteceu.";

describe("trava sob medida: o que não pode ir ao princípio", () => {
  it("deixa passar um princípio geral", () => {
    expect(checarSobMedida(limpo, ctxCompleto)).toEqual({ passou: true, achados: [] });
  });

  it("pega três palavras seguidas da frase da nota, sem contar as palavras vazias", () => {
    const r = checarSobMedida("A bagunça no calor era o problema? Conte a causa antes da solução.", ctxCompleto);
    expect(r.passou).toBe(false);
    expect(r.achados).toContainEqual(expect.objectContaining({ de_onde: "3 palavras seguidas da frase da nota", trecho: expect.stringContaining("bagunça") }));
  });

  it("pega três palavras seguidas do texto do post", () => {
    const r = checarSobMedida("Evite a cena em que o tutor pergunta no portão se vai ter briga.", ctxCompleto);
    expect(r.achados.map((a) => a.de_onde)).toContain("3 palavras seguidas do texto do post");
  });

  it("não se assusta com duas palavras iguais nem com palavras vazias em fila", () => {
    expect(checarSobMedida("O que é o que a gente quer de quem lê, e para que serve a bagunça? O calor? Não.", ctxCompleto).passou).toBe(true);
  });

  it("ignora acento, maiúscula e pontuação ao comparar", () => {
    const r = checarSobMedida("BAGUNCA, no CALOR, era o problema!", ctxCompleto);
    expect(r.passou).toBe(false);
  });

  it("pega a frase curta da nota copiada inteira, mesmo quando quase todas as palavras são vazias", () => {
    const ctx = { frases: ["Não ficou claro quem pediu."] };
    const r = checarSobMedida("Não ficou claro quem pediu, então diga quem age pelo papel antes da ação.", ctx);
    expect(r.passou).toBe(false);
    expect(r.achados[0]).toMatchObject({ de_onde: "frase da nota copiada", trecho: "Não ficou claro quem pediu" });
    expect(checarSobMedida("Se não ficou claro quem pediu, reescreva a lâmina.", ctx).passou).toBe(false);
    // a frase só vale inteira: quatro das cinco palavras passam (a REGRA_UMA_HISTORIA tem "uma história de cada vez", da nota do Bruno)
    expect(checarSobMedida("Quando ficou claro quem pediu, o texto funcionou.", ctx).passou).toBe(true);
    // na edição, só com o que a regra guarda
    expect(checarSobMedida("Não ficou claro quem pediu", contextoDaOrigem([{ nota_id: "n", post_id: "p", frase: "Não ficou claro quem pediu.", amostra: "a" }])).passou).toBe(false);
  });

  it("não se assusta com quatro palavras vazias em fila nem com uma só palavra de conteúdo no meio delas", () => {
    const ctx = { frases: ["Não ficou claro quem pediu."], textoDoPost: "O que é o que a gente quer saber. Quem pediu a matrícula?" };
    expect(checarSobMedida("O que é o que a gente quer de quem lê.", ctx).passou).toBe(true);
    expect(checarSobMedida("Diga quem pediu cada coisa e quando ela foi pedida.", ctx).passou).toBe(true);
  });

  it("pega o nome da marca, inteiro ou em parte, e não pega uma palavra solta dele", () => {
    expect(checarSobMedida("Quem visita a Pata Mansa precisa ver o grupo antes.", ctxCompleto).achados.map((a) => a.de_onde)).toContain("nome da marca");
    expect(checarSobMedida("Uma creche pode mostrar o dia a dia do grupo.", ctxCompleto).passou).toBe(true);
  });

  it("pega o nicho e os apelidos dele, só o da nota", () => {
    expect(checarSobMedida("Em pets, a cena do portão vende mais.", ctxCompleto).achados.map((a) => a.de_onde)).toContain("nicho");
    expect(checarSobMedida("Todo tutor de petshop conhece essa cena.", { ...ctxCompleto, textoDoPost: "" }).achados.map((a) => a.de_onde)).toContain("nicho");
    expect(checarSobMedida("Em advocacia, a cena do escritório vende mais.", ctxCompleto).passou).toBe(true);
  });

  it("pega nome próprio do post, pessoa ou cidade", () => {
    expect(checarSobMedida("Como o Thor, o personagem precisa de um papel claro.", ctxCompleto).achados.map((a) => a.de_onde)).toContain("nome próprio do post");
    expect(checarSobMedida("A dona da creche de Cuiabá precisa aparecer pelo papel.", ctxCompleto).achados.map((a) => a.de_onde)).toContain("nome próprio do post");
  });

  it("pega o número do caso com a unidade ou de três dígitos, e deixa os números de régua", () => {
    expect(checarSobMedida("Diga que parou por 40 minutos, para dar peso à cena.", ctxCompleto).achados.map((a) => a.de_onde)).toContain("número do post");
    expect(checarSobMedida("O preço de R$ 312 mostra o valor logo de cara.", ctxCompleto).achados.map((a) => a.de_onde)).toContain("número do post");
    expect(checarSobMedida("Cada lâmina vai até 40 palavras, com 8 passos no máximo.", ctxCompleto).passou).toBe(true);
  });

  it("confere também a pergunta nova do avaliador e diz onde o achado está", () => {
    const r = checarProposta({ principio: limpo, pergunta: { texto: "A história do Thor chega ao fim, com a causa clara?" } }, ctxCompleto);
    expect(r.passou).toBe(false);
    expect(r.achados[0].de_onde).toContain("na pergunta");
    expect(checarProposta({ principio: limpo, pergunta: null }, ctxCompleto).passou).toBe(true);
  });
});

describe("termosDoCaso: o que o proponente guarda para a trava da edição", () => {
  it("junta marca, autor, personagens, nomes por maiúscula e números do caso", () => {
    const termos = termosDoCaso({
      marca: "Pata Mansa Creche e Banho",
      autor: "Jéssica Arruda Campos",
      personagens: [{ quem: "Thor" }],
      texto: POST,
    });
    expect(termos).toEqual(expect.arrayContaining(["Pata Mansa Creche e Banho", "Jéssica Arruda Campos", "Thor", "Cuiabá", "312", "40 minutos", "8 cachorros"]));
  });

  it("não toma por nome uma palavra comum que só está de maiúscula no título", () => {
    const termos = termosDoCaso({ texto: POST });
    for (const comum of ["Mandar", "Fácil", "Passo", "Todo"]) expect(termos).not.toContain(comum);
  });

  it("guarda o nome composto inteiro e não solta a palavra comum que o compõe", () => {
    const termos = termosDoCaso({ texto: "Conheça o dia a dia. No Passo Firme, a turma é pequena. O passo a passo é simples." });
    expect(termos).toContain("Passo Firme");
    expect(termos).not.toContain("Passo");
    expect(checarSobMedida("Ensine o passo a passo antes de pedir a chamada.", { textoDoPost: "No Passo Firme, a turma é pequena.", termos }).passou).toBe(true);
  });

  it("do autor guarda o nome completo e o primeiro nome, não os sobrenomes", () => {
    const termos = termosDoCaso({ autor: "Jéssica Arruda Campos", texto: "" });
    expect(termos).toEqual(["Jéssica Arruda Campos", "Jéssica"]);
  });

  it("não toma por nome o rótulo que vem com número, como Passo 1", () => {
    expect(termosDoCaso({ texto: "Veja o Passo 1 e depois o Passo 2." })).toEqual([]);
  });

  it("não guarda número solto e pequeno, nem nome de plataforma", () => {
    const termos = termosDoCaso({ texto: "Mande no WhatsApp ou no Instagram. Eram 3 amigos. Foram 20 palavras." });
    expect(termos).not.toContain("3");
    expect(termos).not.toContain("20");
    expect(termos).not.toContain("WhatsApp");
    expect(termos).not.toContain("Instagram");
  });
});

describe("trava na edição: só com o que a regra guarda", () => {
  const origem = [
    { nota_id: "n1", post_id: "p1", frase: FRASE_DA_NOTA, amostra: "data/qualidade/r17/amostra", nicho: "pets", termos: ["Thor", "Pata Mansa Creche e Banho", "312"] },
    { nota_id: "n1", post_id: "p1", frase: "a pessoa não entende as frases soltas", amostra: "data/qualidade/r17/amostra", lamina: 3 },
  ];

  it("monta o contexto a partir das citações, sem o texto do post", () => {
    const ctx = contextoDaOrigem(origem);
    expect(ctx.frases).toHaveLength(2);
    expect(ctx.nicho).toBe("pets");
    expect(ctx.textoDoPost).toBeUndefined();
    expect(ctx.termos).toEqual(["Thor", "Pata Mansa Creche e Banho", "312"]);
  });

  it("reprova o que o Bruno digitou de nome, número, nicho ou frase da nota", () => {
    const ctx = contextoDaOrigem(origem);
    expect(checarSobMedida("Como no caso do Thor, mostre o papel de cada um.", ctx).passou).toBe(false);
    expect(checarSobMedida("Quem visita a Pata Mansa precisa ver o grupo antes.", ctx).achados.map((a) => a.de_onde)).toContain("nome, marca ou número do caso");
    expect(checarSobMedida("O valor de 312 mostra a oferta logo de cara.", ctx).achados.map((a) => a.de_onde)).toContain("nome, marca ou número do caso");
    expect(checarSobMedida("Pets precisam de cena concreta.", ctx).achados.map((a) => a.de_onde)).toContain("nicho");
    expect(checarSobMedida("Cuide para a pessoa não entende as frases soltas.", ctx).passou).toBe(false);
    expect(checarSobMedida(limpo, ctx)).toEqual({ passou: true, achados: [] });
  });
});

describe("calibragem: as regras que o motor já tem não caem na trava com as notas e os posts da R16", () => {
  const RAIZ = path.join(__dirname, "__fixtures__");
  const lerJson = (f: string) => JSON.parse(readFileSync(path.join(RAIZ, f), "utf8"));
  const notas: { nicho: string; frase: string }[] = [
    ...lerJson("r17-notas-r16/avaliacoes-amostra-r16-v2.json").avaliacoes,
    ...lerJson("r17-notas-r16/avaliacoes-texto-r16.json").avaliacoes,
  ];
  const posts: { nicho: string; texto: string; marca?: string; autor?: string; personagens?: { quem: string }[] }[] = [];
  for (const pasta of ["r16-oito-textos", "r16-v2-sete-textos", "r16-arte-v2"]) {
    for (const f of readdirSync(path.join(RAIZ, pasta))) {
      if (!f.endsWith(".json") || f === "escolhidos.json") continue;
      const d = lerJson(`${pasta}/${f}`);
      const a = d.analise ?? d;
      for (const p of [...(a.posts ?? []), ...(a.roteiros ?? [])]) {
        const partes = [p.gancho, ...(p.slides ?? []).flatMap((s: { titulo?: string; texto?: string }) => [s.titulo, s.texto]), ...(p.cenas ?? []).map((c: { fala?: string }) => c.fala), (p.legendas ?? {}).instagram, p.legenda, p.chamada_final];
        posts.push({ nicho: d.nicho ?? f.replace(".json", ""), texto: partes.filter(Boolean).join("\n"), marca: a.brand?.nome, autor: p.autor?.nome, personagens: p.personagens });
      }
    }
  }
  const regrasDoMotor: Record<string, string> = {};
  for (const [k, v] of Object.entries(regua)) if (/^REGRA_/.test(k) && typeof v === "string") regrasDoMotor[k] = v;
  for (const [k, v] of Object.entries(REGRA_DA_CHAMADA)) regrasDoMotor[`REGRA_DA_CHAMADA.${k}`] = v;

  it("há regras, notas e posts de verdade para calibrar", () => {
    expect(Object.keys(regrasDoMotor).length).toBeGreaterThanOrEqual(15);
    expect(notas).toHaveLength(16);
    expect(posts.length).toBeGreaterThanOrEqual(20);
  });

  it("nenhuma REGRA_* reprova com nenhuma nota nem com nenhum post", () => {
    const reprovadas: string[] = [];
    for (const nota of notas) {
      for (const post of posts.filter((p) => p.nicho === nota.nicho)) {
        const ctx = {
          frases: [nota.frase],
          textoDoPost: post.texto,
          termos: termosDoCaso({ marca: post.marca, autor: post.autor, personagens: post.personagens, texto: post.texto }, [nota.frase]),
          nicho: nota.nicho,
        };
        for (const [nome, texto] of Object.entries(regrasDoMotor)) {
          const r = checarSobMedida(texto, ctx);
          if (!r.passou) reprovadas.push(`${nome} x ${nota.nicho}: ${r.achados.map((a) => `${a.de_onde} "${a.trecho}"`).join("; ")}`);
        }
      }
    }
    expect(reprovadas).toEqual([]);
  });
});
