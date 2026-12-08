// Rodada 10, A1: as réguas do motor sem contradição (gancho de 12 palavras, print de tweet de 20), os tiques novos e
// o campo visual do slide (contrato com a Vitral), sem ainda pedir ao modelo.
import { describe, expect, it } from "vitest";
import { corrigirTiques, EXPRESSOES, TIQUES_R10, tiquesDosTextos } from "@/lib/aprendizado/tiques";
import type { PostGerado } from "@/lib/types";
import { GUIA_TEMPLATES, postDaSaida, postIASchema } from "@/lib/engine/schema";
import { TEMAS } from "@/lib/engine/temas-locais";
import { TEMAS_NICHOS_NOVOS } from "@/lib/engine/temas-nichos-novos";
import { TEMAS_NICHOS_RODADA_8 } from "@/lib/engine/temas-nichos-rodada-8";
import { TEMAS_NICHOS_RODADA_9 } from "@/lib/engine/temas-nichos-rodada-9";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { contextoDosPosts, postDoMotor, postMotorSchema } from "@/lib/motor/saida";
import { DEMOS } from "@/lib/engine/demo";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

describe("tiques da Rodada 10", () => {
  it("os tiques das notas do Bruno estão na lista de expressões", () => {
    for (const t of ["vamos com calma", "sem pressa", "no seu ritmo", "sem enrolação", "na prática", "tem uma coisa que ninguém fala que muda tudo", "muda tudo", "eu respondo uma coisa"]) {
      expect(TIQUES_R10).toContain(t);
      if (t !== "na prática") expect(EXPRESSOES).toContain(t);
    }
  });

  it('decisão do Bruno: "na prática" só é tique no começo da frase, também na checagem de tiques', () => {
    const achou = (texto: string) => tiquesDosTextos([{ onde: "legenda instagram", texto }]).some((x) => x.corrigir.includes("na prática"));
    expect(achou("Na prática, o cliente some.")).toBe(true);
    expect(achou("Foi bom. Na prática, ninguém liga.")).toBe(true);
    expect(achou("Mostro o que muda na prática para quem vende.")).toBe(false);
  });

  it("a checagem de tiques acha \"no seu ritmo\" na legenda", () => {
    const t = tiquesDosTextos([{ onde: "legenda instagram", texto: "A gente conversa sobre o que é possível no seu ritmo." }]);
    expect(t.map((x) => x.corrigir).join(" ")).toContain("no seu ritmo");
  });

  it("os temas do motor local não escrevem nenhum tique", () => {
    const texto = semAcento(JSON.stringify([TEMAS, TEMAS_NICHOS_NOVOS, TEMAS_NICHOS_RODADA_8, TEMAS_NICHOS_RODADA_9]));
    for (const t of TIQUES_R10) expect(texto, t).not.toContain(semAcento(t));
  });
});

describe("réguas sem contradição", () => {
  it("a capa do carrossel tem até 12 palavras, em 1 ou 2 frases curtas, no guia e no prompt", () => {
    expect(GUIA_TEMPLATES["capa-gancho"]).toContain("12 palavras");
    expect(GUIA_TEMPLATES["capa-gancho"]).not.toContain("9 palavras");
    expect(SISTEMA_MOTOR).not.toMatch(/\b9 palavras/);
    expect(SISTEMA_MOTOR).toMatch(/até 12 palavras no total, em uma ou duas frases curtas/);
    expect(GUIA_TEMPLATES["capa-gancho"]).toMatch(/até 12 palavras no total, em uma ou duas frases curtas/);
  });

  it("o print de tweet tem até 20 palavras, no guia e no prompt", () => {
    expect(GUIA_TEMPLATES["print-x"]).toContain("20 palavras");
    expect(GUIA_TEMPLATES["print-x"]).not.toMatch(/260|280/);
    expect(SISTEMA_MOTOR).toMatch(/print_de_tweet: [^\n]*20 palavras/);
  });
});

describe("campo visual do slide", () => {
  const base = {
    rede_principal: "instagram",
    formato: "carrossel",
    template: "capa-gancho",
    gancho: "14% para 8% em quatro meses",
    legendas: { instagram: "a", linkedin: "b", x: "c", facebook: "d" },
  };

  it("visual válido passa pelo schema e chega ao post", () => {
    const p = postIASchema.parse({
      ...base,
      slides: [
        { titulo: "14% para 8%", texto: "", visual: { tipo: "numero", destaque: "14% → 8%", legenda: "atraso" } },
        { titulo: "Confira", texto: "", visual: { tipo: "checklist", itens: ["Aviso", "Baixa", "Cobrança"] } },
        { titulo: "Passo 1", texto: "", visual: { tipo: "passo", numero: 1, icone: "relogio" } },
      ],
    });
    const final = postDaSaida(p, "a1", 0);
    expect(final.slides[0].visual).toEqual({ tipo: "numero", destaque: "14% → 8%", legenda: "atraso" });
    expect(final.slides[1].visual).toEqual({ tipo: "checklist", itens: ["Aviso", "Baixa", "Cobrança"] });
    expect(final.slides[2].visual).toEqual({ tipo: "passo", numero: 1, icone: "relogio" });
  });

  it("visual inválido some sem derrubar o post; sem visual, o slide fica como antes", () => {
    const p = postIASchema.parse({
      ...base,
      slides: [
        { titulo: "a", texto: "", visual: { tipo: "explosao" } },
        { titulo: "b", texto: "", visual: { tipo: "passo", numero: 2, icone: "foguete" } },
        { titulo: "c", texto: "" },
      ],
    });
    const final = postDaSaida(p, "a1", 0);
    expect(final.slides[0]).toEqual({ titulo: "a", texto: "" });
    expect(final.slides[1].visual).toEqual({ tipo: "passo", numero: 2 });
    expect(final.slides[2]).toEqual({ titulo: "c", texto: "" });
  });
});

describe("prompt do motor, Rodada 10 (A3 + A4)", () => {
  it("chamada final no fim e travada no leitor", () => {
    expect(SISTEMA_MOTOR).toMatch(/chamada final[^.]*sempre no fim/i);
    expect(SISTEMA_MOTOR).toMatch(/lição de dono de negócio para dono de negócio[^.]*nunca termina com chamada para cliente final/i);
  });

  it("releitura que leva a frase mais forte para o gancho", () => {
    expect(SISTEMA_MOTOR).toMatch(/releia o post inteiro[^.]*frase mais forte[^.]*gancho/i);
  });

  it("todo post tem item salvável; carrossel conta história ou é passo a passo; tweet que não cabe vira carrossel", () => {
    expect(SISTEMA_MOTOR).toMatch(/todo post tem um item para salvar/i);
    expect(SISTEMA_MOTOR).toMatch(/gancho, tensão, virada e fechamento, ou um passo a passo/i);
    // Rodada 15: o print é uma linha que abre o mistério; a história vai no carrossel de prints (fio).
    expect(SISTEMA_MOTOR).toMatch(/carrossel de prints \(fio\)/i);
  });

  it("nunca inventa nome de pessoa e lista os nomes batidos", () => {
    expect(SISTEMA_MOTOR).toMatch(/nunca invente nome de pessoa ou de bicho/i);
    for (const n of ["Marlene", "Camila", "Rogério"]) expect(SISTEMA_MOTOR).toContain(n);
  });

  it("pede o campo visual nos slides do meio, com as regras do desenho", () => {
    expect(SISTEMA_MOTOR).toContain('"visual"');
    expect(SISTEMA_MOTOR).toMatch(/checklist[^\n]*o texto do slide não aparece/i);
    expect(SISTEMA_MOTOR).toMatch(/foto[^\n]*midia_id[^\n]*midias_founder/i);
  });

  it("traz o mecanismo dos 6 exemplos que o Bruno citou, sem as frases (R13: motor automático, sem caso fixo)", () => {
    for (const m of ["mostra também o que não deu certo", "um elemento por slide", "tensão real da rotina", "objeção encarada de frente", "objeto concreto da empresa que vira história", "ritual visual da empresa"])
      expect(SISTEMA_MOTOR).toContain(m);
    for (const e of ["31 de 38", "8 em cada 10 colaboradores", "40 cachorros", "Meu pão é mais caro", "gaveta", "Sem foto, não é serviço feito", "NOZ"])
      expect(SISTEMA_MOTOR).not.toContain(e);
  });

  it("diferencial vira contraste sem concorrente, nunca comparação", () => {
    const linha = SISTEMA_MOTOR.split("\n").find((l) => l.startsWith("- diferencial vira"))!;
    expect(linha).not.toMatch(/comparação/);
    expect(linha).toMatch(/contraste/);
    expect(linha).toMatch(/concorrente/);
  });
});

describe("o modelo preenche o visual (saída do motor)", () => {
  it("o visual de cada slide chega ao post; nulo ou inválido some", () => {
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"] });
    const p = postMotorSchema.parse({
      post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "De 14% para 8% em quatro meses",
      slides_ou_arte: [
        { titulo: "De 14% para 8%", texto: "Em quatro meses.", visual: null },
        { titulo: "O atraso caiu", texto: "Com aviso antes.", visual: { tipo: "numero", destaque: "14% → 8%" } },
        { titulo: "Confira", texto: "", visual: { tipo: "checklist", itens: ["Aviso", "Baixa", "Cobrança"] } },
        { titulo: "Passo 1", texto: "Avise antes.", visual: { tipo: "inventado" } },
        { titulo: "Salve", texto: "Para o próximo vencimento." },
      ],
      legenda: "Legenda.",
    });
    const slides = postDoMotor(p, 0, [], c).post.slides;
    expect(slides[0]).toEqual({ titulo: "De 14% para 8%", texto: "Em quatro meses." });
    expect(slides[1].visual).toEqual({ tipo: "numero", destaque: "14% → 8%" });
    expect(slides[2].visual).toEqual({ tipo: "checklist", itens: ["Aviso", "Baixa", "Cobrança"] });
    expect(slides[3].visual).toBeUndefined();
  });
});

describe("a reescrita não perde o visual", () => {
  it("slide reescrito sem visual fica com o visual de antes; com visual novo, vale o novo", async () => {
    const post = {
      id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Sem pressa para cobrar",
      slides: [{ titulo: "Capa", texto: "" }, { titulo: "Confira", texto: "", visual: { tipo: "checklist", itens: ["Aviso", "Baixa"] } }, { titulo: "Passo", texto: "", visual: { tipo: "passo", numero: 1 } }],
      legendas: { instagram: "Legenda." }, hashtags: [], padrao_inspirador: "", por_que: "",
    } as unknown as PostGerado;
    const llm = { nome: "f", gerar: async () => JSON.stringify({ posts: [{ id: "p1", gancho: "Cobrar no dia certo", slides: [{ titulo: "Capa", texto: "" }, { titulo: "Confira", texto: "" }, { titulo: "Passo", texto: "", visual: { tipo: "passo", numero: 2 } }], legendas: {} }] }) };
    const r = await corrigirTiques([post], llm, { alemDisso: (p) => (p.gancho.startsWith("Sem pressa") ? [{ corrigir: "tire sem pressa", aviso: "sem pressa" }] : []), soSaude: true, voltas: 1 });
    expect(r.posts[0].slides[1].visual).toEqual({ tipo: "checklist", itens: ["Aviso", "Baixa"] });
    expect(r.posts[0].slides[2].visual).toEqual({ tipo: "passo", numero: 2 });
  });
});

describe("checagem de números com visual", () => {
  const post = (visual: unknown) => ({
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Cobrança em dia",
    slides: [{ titulo: "Capa", texto: "" }, { titulo: "O atraso caiu", texto: "Com aviso antes.", visual }],
    legendas: { instagram: "Legenda." }, hashtags: [], padrao_inspirador: "", por_que: "",
  }) as unknown as PostGerado;

  it("o visual passa pela checagem; número em destaque sem fonte sai, com fonte fica", async () => {
    const { checarNumeros, numerosDasFontes } = await import("@/lib/motor/checar-numeros");
    const fontes = numerosDasFontes(["A inadimplência caiu de 14% para 8%."]);
    const com = checarNumeros([post({ tipo: "numero", destaque: "14% → 8%" })], undefined, fontes).posts[0];
    expect(com.slides[1].visual).toEqual({ tipo: "numero", destaque: "14% → 8%" });
    const sem = checarNumeros([post({ tipo: "numero", destaque: "37%" })], undefined, fontes).posts[0];
    expect(sem.slides[1].visual).toBeUndefined();
    const lista = checarNumeros([post({ tipo: "checklist", itens: ["Aviso", "Baixa"] })], undefined, fontes).posts[0];
    expect(lista.slides[1].visual).toEqual({ tipo: "checklist", itens: ["Aviso", "Baixa"] });
  });
});

describe("a reescrita pode trocar o assunto", () => {
  it("assunto novo devolvido pelo modelo entra no post", async () => {
    const post = {
      id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Solo ácido", assunto: "acidez do solo",
      slides: [{ titulo: "Solo ácido", texto: "" }], legendas: { instagram: "Legenda." }, hashtags: [], padrao_inspirador: "", por_que: "",
    } as unknown as PostGerado;
    const llm = { nome: "f", gerar: async () => JSON.stringify({ posts: [{ id: "p1", gancho: "Quando colher o milho", assunto: "ponto de colheita", slides: [{ titulo: "Quando colher", texto: "" }], legendas: {} }] }) };
    const r = await corrigirTiques([post], llm, { alemDisso: (p) => (p.assunto === "acidez do solo" ? [{ corrigir: "outro assunto", aviso: "assunto" }] : []), soSaude: true, voltas: 1 });
    expect(r.posts[0].assunto).toBe("ponto de colheita");
  });
});

describe("prompt: antes e depois com as duas fotos", () => {
  it("explica a convenção do render (slides 0 e 1 com visual de foto)", () => {
    expect(SISTEMA_MOTOR).toMatch(/antes-depois[^\n]*slides\[0\]\.visual[^\n]*"foto"[^\n]*slides\[1\]\.visual/);
  });
});

describe("prompt dos roteiros, Rodada 10", () => {
  const sec12 = () => SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 12. Roteiros de vídeo"), SISTEMA_MOTOR.indexOf("## Saída (JSON)"));
  it("gancho curto, sem enchimento e sem dar a resposta; releitura leva a melhor frase para a abertura", () => {
    expect(sec12()).toMatch(/até 12 palavras, em uma ou duas batidas curtas/);
    expect(sec12()).toMatch(/"pois é"[^\n]*"todo mês alguém me pergunta"/i);
    expect(sec12()).toMatch(/sem dar a resposta/);
    expect(sec12()).toMatch(/releia o roteiro[^\n]*melhor frase[^\n]*gancho/i);
  });

  it("caso real, prova visual concreta, item para salvar, uma cena de produto, legenda própria", () => {
    expect(sec12()).toMatch(/caso real[^\n]*memoria_founder/);
    // Rodada 14: sem exemplo literal de founder de teste no prompt (a amostra precisa ser cega); fica o princípio.
    expect(sec12()).toMatch(/objeto que prova[^\n]*mostrado de perto/);
    expect(sec12()).not.toMatch(/penhora|cheirar|amostra no sol/);
    expect(sec12()).toMatch(/nunca[^\n]*imagem do carro ou da estrada/i);
    expect(sec12()).toMatch(/última tela[^\n]*(3 sinais|3 perguntas)/);
    expect(sec12()).toMatch(/no máximo 1 cena[^\n]*produto/);
    expect(sec12()).toMatch(/legenda não repete o roteiro/i);
  });

  it("texto de tela inteiro, para consistente e linguagem que não exclui", () => {
    expect(sec12()).toMatch(/palavra faltando/);
    expect(sec12()).toMatch(/"para"[^\n]*tela/);
    expect(sec12()).toMatch(/"você mesma"|"juntas"/);
  });
});

describe("segunda volta: prompt e revisão só do que exige o founder", () => {
  it("post: o caso com número é o centro e lista do serviço não é item para salvar", () => {
    expect(SISTEMA_MOTOR).toMatch(/caso de memoria_founder com número[^\n]*nunca como o centro só por ser número/);
    expect(SISTEMA_MOTOR).toMatch(/lista que só descreve o que a empresa faz não conta/i);
  });

  it("roteiro: caso real ou teste na câmera, sem plateia genérica, fecho com fato", () => {
    const sec12 = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 12. Roteiros de vídeo"), SISTEMA_MOTOR.indexOf("## Saída (JSON)"));
    expect(sec12).toMatch(/todo roteiro conta um caso real[^\n]*ou mostra um teste/i);
    expect(sec12).toMatch(/"muita gente"[^\n]*"todo mundo"/);
    expect(sec12).toMatch(/a última cena antes da chamada traz um fato, um passo ou a conta/i);
  });

  it('"precisa_revisao" só com o que exige o founder; os itens opcionais do modelo saem', () => {
    expect(SISTEMA_MOTOR).toMatch(/"precisa_revisao"[^\n]*só quando/);
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"] });
    const p = postMotorSchema.parse({
      post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Três perguntas", slides_ou_arte: [{ titulo: "Três perguntas", texto: "" }], legenda: "Legenda.",
      precisa_revisao: [
        "Você não contou o que a dona Lourdes disse naquele dia. Se quiser, acrescente a fala dela na legenda.",
        "Confira se os itens do checklist soam como você falaria.",
        "Confirme se o paciente aceita ter o caso contado, mesmo sem nome.",
        "Você não contou o valor da sessão: complete onde está [PREENCHER] antes de publicar.",
      ],
    });
    const itens = postDoMotor(p, 0, [], c).extras.precisa_revisao ?? [];
    expect(itens).toContain("Confirme se o paciente aceita ter o caso contado, mesmo sem nome.");
    expect(itens).toContain("Você não contou o valor da sessão: complete onde está [PREENCHER] antes de publicar.");
    expect(itens.join(" ")).not.toMatch(/Se quiser|soam como você/);
  });
});
