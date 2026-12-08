// Rodada 15C, Fase 2 (Forja, item 1): texto por lâmina de no máximo 12 palavras de corpo. Acima disso a lâmina se
// divide em duas (o carrossel cresce até o teto de lâminas) em vez de a letra encolher. Evidência: a única peça da r15
// que o Bruno postaria tem 8 palavras por lâmina; as reprovadas, de 16 a 42.
// Rodada 16, texto claro (decisão do Bruno, 06/10): a régua passou a 15 palavras com título e texto juntos (a
// continuação, sem o título, conta só o texto), o corte só entre frases completas (sai o corte entre orações) e o meme
// perdeu a exceção de 14 (ficou abaixo do teto de todos). Os testes abaixo seguem a régua nova.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { dividirLaminas } from "@/lib/motor/divisor";
import { MAX_PALAVRAS_CORPO_LAMINA, palavrasVisiveis } from "@/lib/qualidade/medidas";
import { portao } from "@/lib/qualidade/portao";

const post = (slides: PostGerado["slides"], extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Ele mordeu no terceiro dia\nHoje é o mascote",
  slides: [{ titulo: "Ele mordeu no terceiro dia", texto: "Hoje é o mascote" }, ...slides],
  legendas: { instagram: "Ele mordeu no terceiro dia. Hoje é o mascote." } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", ...extra,
} as PostGerado);

const visiveis = (p: PostGerado) => p.slides.slice(1).map(palavrasVisiveis);

describe("divisor de lâminas", () => {
  it("o teto é 15 palavras, título e texto juntos", () => expect(MAX_PALAVRAS_CORPO_LAMINA).toBe(15));

  it("lâmina curta fica como está", () => {
    const p = post([{ titulo: "O Thor tinha medo", texto: "Mordia quando o grupo ficava agitado." }]);
    expect(dividirLaminas(p)).toEqual(p);
  });

  const chamada = { titulo: "Mande para quem precisa", texto: "Manda para o amigo que tem cachorro." };

  it("lâmina longa se divide em fim de frase; a continuação herda o título e a cena", () => {
    const p = post([
      { titulo: "Todo mundo achou que era bravo", texto: "O Thor é um labrador e mordeu de leve outro cachorro\nA vontade de todo mundo era tirar ele do grupo\nEu fiquei olhando antes.", cena: "Candid phone photo: a labrador at the daycare yard." },
      chamada,
    ]);
    const d = dividirLaminas(p);
    expect(d.slides).toHaveLength(4);
    expect(d.slides[1]).toEqual({ titulo: "Todo mundo achou que era bravo", texto: "O Thor é um labrador e mordeu de leve outro cachorro.", cena: "Candid phone photo: a labrador at the daycare yard." });
    // A continuação vem sem o título na arte: as duas frases (9 + 4) cabem nela.
    expect(d.slides[2]).toEqual({ titulo: "Todo mundo achou que era bravo", texto: "A vontade de todo mundo era tirar ele do grupo\nEu fiquei olhando antes.", cena: "Candid phone photo: a labrador at the daycare yard.", continua: true });
    expect(d.slides[3]).toEqual(chamada);
    // A primeira parte (6 de título + 10 de frase) passa de 15 sem ter onde cortar: fica para o portão.
    expect(visiveis(d).slice(1, 2).every((n) => n <= 15)).toBe(true);
  });

  it("nunca corta dentro de uma frase nem de uma fala entre aspas (a frase longa fica para o portão)", () => {
    const fala = post([{ titulo: "O que ela disse", texto: 'Ela respondeu "olha, eu não tenho como pagar agora. Mas pago semana que vem sem falta" e saiu.' }, chamada]);
    expect(dividirLaminas(fala)).toEqual(fala);
    // Sem vírgula com conectivo entre duas orações, a frase longa fica inteira e o portão pede a reescrita.
    const longa = post([{ titulo: "O que mudou", texto: "Colocamos o Thor num grupo menor com pausa antes do meio-dia por causa do calor do pátio." }, chamada]);
    expect(dividirLaminas(longa)).toEqual(longa);
    expect(portao(longa).map((r) => r.codigo)).toContain("lamina-longa");
    // Texto claro (decisão do Bruno: "nada de frase cortada no meio"): nem entre duas orações (", porque"); a frase
    // fica inteira e o portão pede a reescrita em duas frases inteiras.
    const duas = post([{ titulo: "O Thor mudou de grupo", texto: "Colocamos o Thor num grupo menor com pausa antes do meio-dia, porque o calor deixava todo mundo agitado." }, chamada]);
    expect(dividirLaminas(duas)).toEqual(duas);
    expect(portao(duas).map((r) => r.codigo)).toContain("lamina-longa");
  });

  it("a última lâmina (a da chamada) não se divide", () => {
    const p = post([{ titulo: "O Thor", texto: "Mordia quando o grupo ficava agitado." }, { titulo: "Mande para quem precisa", texto: "Manda este post para aquela amiga que vende bolo no bairro. E que nunca cobra os clientes no dia certo." }]);
    expect(dividirLaminas(p)).toEqual(p);
  });

  it("o grifo vai só para a parte que tem o trecho; a cena vai para todas as partes", () => {
    const p = post([{ titulo: "Todo mundo achou que era bravo", texto: "O Thor é um labrador e mordeu de leve outro cachorro. A vontade de todo mundo era tirar ele do grupo.", cena: "Candid phone photo: a labrador biting another dog playfully, daycare yard.", visual: { tipo: "grifo", trecho: "tirar ele do grupo" } }, chamada]);
    const d = dividirLaminas(p);
    expect(d.slides[1].cena).toMatch(/labrador/);
    expect(d.slides[2].cena).toMatch(/labrador/);
    expect(d.slides[1].visual).toBeUndefined();
    expect(d.slides[2].visual).toEqual({ tipo: "grifo", trecho: "tirar ele do grupo" });
  });

  it("não passa do teto de lâminas: o que não cabe fica junto (e o portão pede o corte, com o número da lâmina do post original)", () => {
    const longa = { titulo: "Um", texto: "Primeira frase com seis palavras aqui. Segunda frase com seis palavras aqui. Terceira frase com seis palavras aqui." };
    const p = post([...Array.from({ length: 7 }, () => ({ ...longa })), chamada]);
    const d = dividirLaminas(p, 10);
    expect(d.slides).toHaveLength(10);
    const r = portao(p).find((x) => x.codigo === "lamina-longa");
    expect(r?.corrigir).toMatch(/^a lâmina 3 tem texto demais/);
  });

  it("print, fio, lista e post de uma lâmina não se dividem", () => {
    const texto = "O Thor é um labrador e mordeu de leve outro cachorro. A vontade de todo mundo era tirar ele do grupo.";
    expect(dividirLaminas(post([{ titulo: "", texto }], { template: "print-x", fio: true }))).toEqual(post([{ titulo: "", texto }], { template: "print-x", fio: true }));
    const lista = post([{ titulo: "Os documentos", texto: "- RG e CPF do vendedor\n- Matrícula atualizada do imóvel no cartório\n- Certidão negativa de débitos de IPTU da prefeitura" }]);
    expect(dividirLaminas(lista)).toEqual(lista);
    const unico = { ...post([]), slides: [{ titulo: "Uma frase", texto }] };
    expect(dividirLaminas(unico)).toEqual(unico);
  });

  it("o portão não pede reescrita do que o divisor resolve sozinho; lista vai até 25", () => {
    const p = post([{ titulo: "Acharam que era bravo", texto: "O Thor é um labrador e mordeu de leve outro cachorro. A vontade de todo mundo era tirar ele do grupo." }, { titulo: "Mande para quem precisa", texto: "Manda para o amigo que tem cachorro." }]);
    const lista = post([{ titulo: "Os documentos", texto: "- RG e CPF do vendedor\n- Matrícula atualizada do imóvel no cartório\n- Certidão negativa de débitos de IPTU da prefeitura" }, { titulo: "Mande para quem precisa", texto: "Manda para o amigo." }]);
    expect(portao(lista).map((r) => r.codigo)).not.toContain("lamina-longa");
    expect(portao(p).map((r) => r.codigo)).not.toContain("lamina-longa");
  });
});

describe("o pedido diz a régua da lâmina e história com poucas frases (itens 1 e 2)", () => {
  it("prompt do escritor, reescrita do ciclo e o pedido do post", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    const { SISTEMA_REESCRITA_CICLO } = await import("@/lib/motor/ciclo");
    const { REGRA_DA_LAMINA } = await import("@/lib/motor/regua");
    expect(SISTEMA_MOTOR).toMatch(/até 15 palavras com os dois juntos \(letra grande\)/);
    expect(SISTEMA_MOTOR).toMatch(/História com poucas frases inteiras: personagem, virada e prova bastam/);
    expect(SISTEMA_MOTOR).not.toMatch(/~25 palavras/);
    expect(SISTEMA_REESCRITA_CICLO).toContain(REGRA_DA_LAMINA);
  });
});

describe("Fase 3: o teto por forma (texto claro: o meme segue a régua de todos)", () => {
  it("no meme e sem forma, a lâmina de 18 palavras com título se divide igual", () => {
    const fim = { titulo: "Manda para o colega", texto: "Ele vive isso toda semana." };
    const meme = post([{ titulo: "Tutor: foi do nada", texto: "O cachorro com dois anos de sinais claros. Ninguém viu nada antes de ontem." }, fim], { forma: "cena_do_grupo_meme" });
    const semForma = { ...meme, forma: undefined } as PostGerado;
    expect(dividirLaminas(meme).slides.length).toBe(4);
    expect(dividirLaminas(semForma).slides.length).toBe(4);
  });
});
