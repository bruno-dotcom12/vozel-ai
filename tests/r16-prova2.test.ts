// Rodada 16, o que a prova 2 mostrou (docs/rodada-16/pedido-prova2-forja.md). Cada causa que o Maestro achou nos
// registros vira um teste: a reescrita do portão sem os princípios da R16 e sem freio, a chamada "comentar" no plano
// recomendado, a citação que repete o gancho e o motivo do portão que segurou a cirurgia.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { SISTEMA_TIQUES } from "@/lib/aprendizado/tiques";
import { HUMOR_DO_MEME } from "@/lib/motor/formas";
import { REGRA_DA_CAUSA } from "@/lib/motor/regua";
import { planoDaPauta, PRINCIPIO_DA_CHAMADA } from "@/lib/motor/chamadas";
import { semPiorar } from "@/lib/qualidade/sem-piorar";
import { citacaoSemRepeticao, tituloSemPedido } from "@/lib/qualidade/portao-consertos";

const meme = (gancho: string, texto = "", legenda = "Legenda."): PostGerado =>
  ({
    id: "fit-p1", rede_principal: "instagram", formato: "imagem-unica", template: "citacao", forma: "cena_do_grupo_meme", gancho,
    slides: [{ titulo: gancho, texto }], legendas: { instagram: legenda } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "",
  }) as PostGerado;

describe("1. a reescrita do portão recebe os princípios da R16", () => {
  it("o prompt dela tem o humor do meme, a regra da causa e a chamada que vende, das mesmas constantes", () => {
    expect(SISTEMA_TIQUES).toContain(HUMOR_DO_MEME);
    expect(SISTEMA_TIQUES).toContain(REGRA_DA_CAUSA);
    expect(SISTEMA_TIQUES).toContain(PRINCIPIO_DA_CHAMADA);
  });
});

describe("1. a reescrita do portão só fica, campo por campo, se não piora (o caso da fitness da prova 2)", () => {
  const bom = "Academia aos 50: a esteira é o único aparelho que você entende";
  const ruim = "Os outros parecem nave espacial, e você passa direto fingindo que procura a garrafa de água";
  it("o gancho que passou do teto volta ao original; a legenda reescrita fica", async () => {
    const r = await semPiorar(meme(bom), meme(ruim, ruim, "Legenda nova."));
    expect(r.gancho).toBe(bom);
    expect(r.slides[0].titulo).toBe(bom);
    expect(r.legendas.instagram).toBe("Legenda nova.");
  });
  it("o gancho curto que ri do cliente (a checagem do gancho do ciclo) também volta", async () => {
    const curto = "Você fingindo que sabe usar o aparelho";
    const r = await semPiorar(meme(bom), meme(curto), {}, async (g) => g === curto);
    expect(r.gancho).toBe(bom);
    const bomNovo = "Aos 50, a esteira é o aparelho que ninguém precisou explicar";
    expect((await semPiorar(meme(bom), meme(bomNovo), {}, async () => false)).gancho).toBe(bomNovo);
  });
  it("a lâmina reescrita que abre portão de código novo volta; a que não abre fica", async () => {
    const antes = { ...meme("A creche que separa por porte"), template: "capa-gancho", formato: "carrossel", forma: "frase_sobre_foto", slides: [{ titulo: "A creche que separa por porte", texto: "" }, { titulo: "O Thor mordeu no terceiro dia", texto: "Ele ficava nervoso na correria." }, { titulo: "Vem conhecer", texto: "O dia de avaliação mostra o grupo dele." }] } as PostGerado;
    const depois = { ...antes, slides: [antes.slides[0], { titulo: "O Thor mordeu no terceiro dia", texto: "Ele ficava nervoso quando a correria apertava." }, { titulo: "E o seu?", texto: "Me chama no direct." }] } as PostGerado;
    const r = await semPiorar(antes, depois);
    expect(r.slides[1].texto).toBe("Ele ficava nervoso quando a correria apertava.");
    expect(r.slides[2]).toEqual(antes.slides[2]);
  });
});

describe("2. o plano recomendado não fecha só em comentário", () => {
  it("fora de nicho com conselho, 'comentar' do recomendado vira o direct que leva ao produto; o do founder fica", () => {
    const rec = planoDaPauta(1, null, { modo: "recomendado", chamadas: [{ tipo: "comentar", quantidade: 1 }] });
    expect(rec.chamadas.map((c) => c.tipo)).toEqual(["direct"]);
    const dele = planoDaPauta(1, { modo: "escolhido", chamadas: [{ tipo: "comentar", quantidade: 1 }] } as never, { modo: "recomendado", chamadas: [] });
    expect(dele.chamadas.map((c) => c.tipo)).toEqual(["comentar"]);
    const conselho = planoDaPauta(1, null, { modo: "recomendado", chamadas: [{ tipo: "comentar", quantidade: 1 }] }, { semCaptacao: true });
    expect(conselho.chamadas.map((c) => c.tipo)).toEqual(["compartilhar"]);
  });
  it("o comentário pedido pelo founder ainda fecha com o convite ao que a marca vende", () => {
    expect(PRINCIPIO_DA_CHAMADA).toMatch(/pergunta pode ficar/);
  });
});

describe("3. a citação (imagem única) não repete o gancho no título e no texto", () => {
  it("o título igual à frase sai (a arte o desenha como autor); a frase fica no texto", () => {
    const g = "Academia aos 50: a esteira é o único aparelho que você entende";
    for (const p of [meme(g, `${g}.`), meme(g, "")]) {
      const c = citacaoSemRepeticao(p);
      expect(c.slides[0].titulo).toBe("");
      expect(c.slides[0].texto.replace(/\.$/, "")).toBe(g);
    }
    // O autor de verdade (outro texto) fica.
    const comAutor = { ...meme(g, g), slides: [{ titulo: "Carla Mendes", texto: g }] } as PostGerado;
    expect(citacaoSemRepeticao(comAutor).slides[0].titulo).toBe("Carla Mendes");
    // Prova 3: título e texto são as duas batidas do gancho; a antítese fica inteira no texto.
    const antitese = { ...meme("Você não desistiu da academia\nA academia desistiu de você", "A academia desistiu de você."), slides: [{ titulo: "Você não desistiu da academia", texto: "A academia desistiu de você." }] } as PostGerado;
    const c3 = citacaoSemRepeticao(antitese);
    expect(c3.slides[0].titulo).toBe("");
    expect(c3.slides[0].texto).toBe("Você não desistiu da academia\nA academia desistiu de você.");
    // O texto que ficou só com a segunda batida (a prova 3 como saiu) volta a ter o gancho inteiro.
    const soSegunda = { ...antitese, slides: [{ titulo: "", texto: "A academia desistiu de você." }] } as PostGerado;
    expect(citacaoSemRepeticao(soSegunda).slides[0].texto).toBe("Você não desistiu da academia\nA academia desistiu de você");
    // Idempotente.
    expect(citacaoSemRepeticao(c3)).toEqual(c3);
    // Título que é outra frase parecida não sai.
    const parecida = { ...meme("A esteira é tudo o que você entende"), slides: [{ titulo: "Na academia, a esteira é o que você entende", texto: "A esteira é tudo o que você entende." }] } as PostGerado;
    expect(citacaoSemRepeticao(parecida).slides[0].titulo).toBe("Na academia, a esteira é o que você entende");
    // Outro template não muda.
    const carrossel = { ...meme(g, g), template: "capa-gancho" } as PostGerado;
    expect(citacaoSemRepeticao(carrossel)).toBe(carrossel);
  });
});

describe("5. o registro da cirurgia guarda o motivo dos abertos", () => {
  it("a voz que segurou a troca vem com a frase citada", async () => {
    const { cirurgiaDoPost } = await import("@/lib/motor/cirurgia");
    const post = { ...meme("A creche que separa por porte"), template: "capa-gancho", formato: "carrossel", forma: "frase_sobre_foto", slides: [{ titulo: "A creche que separa por porte", texto: "" }, { titulo: "Meio", texto: "O Thor mordeu." }, { titulo: "Fim", texto: "Conta aqui nos comentários?" }] } as PostGerado;
    const antes = { nota: 40, criterios: {}, descontos: [], zerado: false, reescrever: [], portao: [], dolares: 0, respostas: [{ id: "U7", r: "nao", motivo: "só pergunta" }] } as never;
    const llm = { nome: "x", gerar: async () => JSON.stringify({ laminas: [{ i: 2, titulo: "Fim", texto: "Vem conhecer o grupo pequeno dele." }], legenda: "" }) } as never;
    const depois = { nota: 59, criterios: {}, descontos: [], zerado: false, reescrever: [], portao: [{ regra: "voz_ia", motivo: "\"Vem conhecer o grupo pequeno dele\" soa montado" }], dolares: 0, respostas: [{ id: "U7", r: "sim", motivo: "" }] } as never;
    const r = await cirurgiaDoPost(post, antes, { llm, avaliar: async () => depois, codigos: () => [] });
    expect(r.registro?.trocou).toBe(false);
    expect(r.registro?.motivos_abertos?.[0]).toMatch(/voz_ia: "Vem conhecer o grupo pequeno dele"/);
  });
});

describe("4. a continuação sem o título (opção A do Bruno): o avaliador e a prova leem como a arte mostra", () => {
  const post = { ...meme("A creche que separa por porte"), template: "capa-gancho", formato: "carrossel", forma: "frase_sobre_foto", slides: [
    { titulo: "A creche que separa por porte", texto: "" },
    { titulo: "Um labrador num pátio cheio", texto: "Mordeu de leve outro cachorro no terceiro dia." },
    { titulo: "Um labrador num pátio cheio", texto: "Todo mundo queria tirar ele.", continua: true as const },
    { titulo: "Vem conhecer", texto: "O dia de avaliação mostra o grupo dele." },
  ] } as PostGerado;
  it("o texto do avaliador não repete o título na continuação e diz que ela continua a anterior", async () => {
    const { pecaEmTexto } = await import("@/lib/qualidade/avaliador/subjetivo");
    const t = pecaEmTexto(post);
    expect(t.match(/Um labrador num pátio cheio/g)).toHaveLength(1);
    expect(t).toMatch(/3\. \(continua a lâmina anterior\) Todo mundo queria tirar ele\./);
  });
  it("a conta das lâminas (medidas) e o título visível também", async () => {
    const { textoDasLaminas, tituloVisivel } = await import("@/lib/qualidade/medidas");
    expect(tituloVisivel(post.slides[2])).toBe("");
    expect(tituloVisivel(post.slides[1])).toBe("Um labrador num pátio cheio");
    // A continuação só com título (sem corpo) segue com ele, como na arte (tituloDaLamina da Vitral).
    expect(tituloVisivel({ titulo: "Só o título", texto: "", continua: true })).toBe("Só o título");
    expect(textoDasLaminas(post).match(/Um labrador num pátio cheio/g)).toHaveLength(1);
  });
});

describe("o título da última lâmina não repete o pedido do texto (prova 3, pets)", () => {
  const ultima = (titulo: string, texto: string) => ({ ...meme("Capa"), template: "capa-gancho", formato: "carrossel", slides: [{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "x" }, { titulo, texto }] }) as PostGerado;
  it("sai do título a oração com o pedido; o pedido fica no texto", () => {
    const p = tituloSemPedido(ultima("Antes de chamar de bravo, chame no direct", "Me chama no direct que eu explico como fazemos o dia de avaliação do seu cachorro."));
    expect(p.slides[2].titulo).toBe("Antes de chamar de bravo");
    expect(p.slides[2].texto).toMatch(/Me chama no direct/);
  });
  it("título sem pedido, ou texto sem pedido: nada muda", () => {
    const a = ultima("O dia de avaliação dele", "Me chama no direct que eu explico.");
    expect(tituloSemPedido(a)).toBe(a);
    const b = ultima("Chama no direct", "O Thor nunca mais mordeu.");
    expect(tituloSemPedido(b)).toBe(b);
  });
});
