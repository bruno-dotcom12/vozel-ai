// Rodada 15C, Fase 3 (o Maestro leu a amostra): o formato da vaga manda sobre o do viral, gancho não abre pelo nome de
// um cliente, número tirado sem fonte não deixa frase quebrada, a lâmina do meio mostra e não explica, caso de cliente
// não entra em forma em série, e título que é só nome de pessoa e marca não é título. Princípio, nunca a frase do caso.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { formatoDaVagaEscolhido } from "@/lib/motor/estrategista";
import { checarNumeros, numerosDasFontes, trocarNumerosSemFonte } from "@/lib/motor/checar-numeros";
import { portao } from "@/lib/qualidade/portao";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { SISTEMA_ESTRATEGISTA } from "@/lib/motor/estrategista";
import { blocoDaForma, formaPorId } from "@/lib/motor/formas";

const fim = { titulo: "Manda para quem divide o cachorro", texto: "Manda para quem divide o cachorro com você." };
const post = (x: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Fechar a porta e ouvir o choro do elevador\nNinguém desce bem",
  slides: [{ titulo: "Fechar a porta e ouvir o choro do elevador", texto: "Ninguém desce bem" }, { titulo: "A chave na mão", texto: "Ele fica na porta olhando." }, fim],
  legendas: { instagram: "Fechar a porta.\n\nManda para quem divide o cachorro com você." } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", ...x,
} as PostGerado);
const cod = (p: PostGerado, ctx = {}) => portao(p, ctx).map((r) => r.codigo);

describe("(1) o formato da vaga manda sobre o do viral", () => {
  it("vaga só de print: o viral de carrossel não muda o formato; sem restrição, o do viral vale", () => {
    expect(formatoDaVagaEscolhido({ doViral: "carrossel", permitidos: ["print_de_tweet", "fio"], restrito: true })).toBe("fio");
    expect(formatoDaVagaEscolhido({ doViral: "carrossel", permitidos: ["print_de_tweet", "fio"], restrito: true, pedido: "print_de_tweet" })).toBe("print_de_tweet");
    expect(formatoDaVagaEscolhido({ doViral: "carrossel", permitidos: ["carrossel", "estatico"], restrito: false })).toBe("carrossel");
  });
});

describe("(2) gancho não abre pelo nome de um cliente", () => {
  it("nome de pessoa na abertura do gancho reprova; o grupo e a cena antes, sim", () => {
    expect(cod(post({ gancho: "Vânia, dona de escola, tinha vergonha de cobrar", slides: [{ titulo: "Vânia, dona de escola, tinha vergonha de cobrar", texto: "" }, ...post().slides.slice(1)] }))).toContain("gancho-abre-pelo-nome");
    expect(cod(post())).not.toContain("gancho-abre-pelo-nome");
    expect(SISTEMA_MOTOR).toMatch(/Nunca abra pelo nome de um cliente/);
    expect(SISTEMA_ESTRATEGISTA).toMatch(/nunca abre pelo nome de um cliente/);
  });
});

describe("(3) número tirado sem fonte não deixa frase quebrada", () => {
  it("no gancho, no título e no texto da lâmina, o número sem fonte marca a frase para sair (nunca 'Domingo, horas')", () => {
    const fontes = numerosDasFontes(["Atendemos à noite e no sábado."]);
    const [p] = checarNumeros([post({ gancho: "Domingo, 23 horas, você abre a agenda e desiste", slides: [{ titulo: "Domingo, 23 horas", texto: "Você abre a agenda. Passei 3 semanas assim." }, fim] })], undefined, fontes).posts;
    expect(p.gancho).toMatch(/\[PREENCHER/);
    expect(p.gancho).not.toMatch(/Domingo, horas/);
    expect(p.slides[0].titulo).toMatch(/\[PREENCHER/);
    expect(p.slides[0].texto).toMatch(/\[PREENCHER/);
    // Na legenda (fala corrida), o tempo perde o número e a frase segue, como antes.
    expect(trocarNumerosSemFonte("Passei 3 semanas assim.", fontes).texto).toBe("Passei semanas assim.");
  });
});

describe("(4) a lâmina do meio mostra e não explica; caso de cliente fora da forma em série", () => {
  it("frase que explica ou generaliza numa lâmina do meio reprova", () => {
    for (const t of ["É o que acontece com quem trabalha fora.", "Muita gente acha que cachorro esquece.", "A verdade é que ninguém repara."]) {
      expect(cod(post({ slides: [post().slides[0], { titulo: "A chave na mão", texto: t }, fim] }))).toContain("lamina-explica");
    }
    expect(cod(post())).not.toContain("lamina-explica");
  });

  it("nome de pessoa numa lâmina do meio de forma em série reprova (caso de cliente)", () => {
    const serie = post({ forma: "cena_do_grupo_meme", slides: [post().slides[0], { titulo: "O Wagner na portaria", texto: "Pedindo desculpa de novo." }, fim] });
    expect(cod(serie)).toContain("caso-na-serie");
    expect(cod({ ...serie, forma: "serie_de_tweets_com_foto" })).not.toContain("caso-na-serie");
  });

  it("o escritor recebe os princípios: mostrar e não explicar; em série, a memória é fundo e nunca caso", () => {
    expect(SISTEMA_MOTOR).toMatch(/A lâmina do meio mostra \(uma cena, uma fala, um objeto\) e nunca explica/);
    expect(blocoDaForma(formaPorId("cena_do_grupo_meme")!).join("\n")).toMatch(/os fatos e a memória da marca são fundo do que o grupo vive; nenhum caso de cliente, nome ou resultado de cliente/);
  });
});

describe("(5) título que é só nome de pessoa e marca não é título", () => {
  it("reprova; título com o que acontece passa", () => {
    expect(cod(post({ slides: [post().slides[0], { titulo: "Luciana Moraes Vidal, Passo Firme", texto: "Ela abriu o estúdio em 2019." }, fim] }), { marca: { nome: "Passo Firme" } })).toContain("titulo-so-nome");
    expect(cod(post(), { marca: { nome: "Passo Firme" } })).not.toContain("titulo-so-nome");
  });
});

describe("depois da regeração das vagas fracas", () => {
  it("a marca no meio da série conta pelo começo do nome ('Casa Certa' de 'Casa Certa Maceió Imóveis')", () => {
    const serie = post({ forma: "cena_do_grupo_meme", slides: [post().slides[0], { titulo: "Antes da próxima visita", texto: "Na Casa Certa a gente confere a matrícula." }, fim] });
    expect(cod(serie, { marca: { nome: "Casa Certa Maceió Imóveis" } })).toContain("marca-no-meio-da-serie");
    // Uma palavra só do nome ("Erva" de "Erva & Cuia") não basta: é palavra comum do assunto.
    const erva = post({ forma: "cena_do_grupo_meme", slides: [post().slides[0], { titulo: "O pacote do mercado", texto: "A erva não tem cheiro." }, fim] });
    expect(cod(erva, { marca: { nome: "Erva & Cuia" } })).not.toContain("marca-no-meio-da-serie");
  });

  it("cliente sem nome contando no meio da série também é caso", () => {
    const serie = post({ forma: "cena_do_grupo_meme", slides: [post().slides[0], { titulo: "As avaliações", texto: 'Uma cliente escreveu: "a cozinha cheirou a erva."' }, fim] });
    expect(cod(serie)).toContain("caso-na-serie");
  });
});

// ---------- Conserto (b) liberado pelo Maestro depois da regeração ----------
import { arquetiposDoLote } from "@/lib/motor/arquetipos";
import { escolherGanchos } from "@/lib/motor/ciclo";

describe("(b) fim da série, fecho de efeito, texto que fala do post e variação de arquétipo", () => {
  const serie = (ultima: { titulo: string; texto: string }, meio = post().slides[1]) => post({ forma: "cena_do_grupo_meme", slides: [post().slides[0], meio, ultima] });

  it("última lâmina da série: a marca em uma frase e a chamada, cada frase até 14 palavras; mais que isso é folheto", () => {
    const folheto = { titulo: "Antes da próxima visita", texto: "Na Casa Certa a gente fala do orçamento real e confere a matrícula atualizada antes de abrir a porta. Mande para quem procura com você." };
    expect(cod(serie(folheto))).toContain("fim-da-serie-longo");
    const tres = { titulo: "Na creche", texto: "A creche cuida dele. Ele volta cansado. Manda para quem divide o cachorro com você." };
    expect(cod(serie(tres))).toContain("fim-da-serie-longo");
    expect(cod(serie(fim))).not.toContain("fim-da-serie-longo");
    // Fora da série, a regra não vale.
    expect(cod(post({ slides: [post().slides[0], post().slides[1], folheto] }))).not.toContain("fim-da-serie-longo");
  });

  it("frase de efeito no fim da lâmina (também depois de 'eu acho que' e numa oração) e pergunta retórica reprovam", () => {
    const meio = (texto: string) => cod(post({ slides: [post().slides[0], { titulo: "A chave na mão", texto }, fim] }));
    expect(meio("Eu acho que cobrar cedo não estraga a relação, quem estraga é o atraso que cresce calado.")).toContain("fecho-de-efeito");
    expect(meio("Quem aceitou o preço aceitou o prazo, e aviso antes não ofende ninguém.")).toContain("fecho-de-efeito");
    expect(meio("Cobrar faz parte do serviço, não acha?")).toContain("fecho-de-efeito");
    expect(meio("Ele fica na porta olhando, né?")).toContain("fecho-de-efeito");
    // Cena e pergunta real passam.
    expect(meio("Você abre, cheira, e não vem cheiro nenhum.")).not.toContain("fecho-de-efeito");
    expect(meio("Rabo balançando, pulo no joelho, e você sente culpa de brigar.")).not.toContain("fecho-de-efeito");
    expect(cod(post())).not.toContain("fecho-de-efeito");
  });

  it("texto que fala do próprio post (deslize, arrasta, nesse carrossel) é texto-se-anuncia", () => {
    for (const t of ["Se vocês dois se reconheceram, deslize", "Arrasta pro lado e vê se é você", "Nesse carrossel tem a sua semana"]) {
      expect(cod(post({ slides: [{ titulo: "Primeiro apartamento", texto: t }, ...post().slides.slice(1)] }))).toContain("texto-se-anuncia");
    }
  });

  it("conta sem histórico: a rotação começa pela semente da marca (marcas diferentes, arquétipos diferentes)", () => {
    const d = [{ caso: true, numero: true }];
    const primeiros = new Set(["a.com", "b.com", "c.com", "d.com", "e.com", "f.com"].map((s) => arquetiposDoLote(d, [], [], s)[0]));
    expect(primeiros.size).toBeGreaterThan(1);
    // Com histórico, a semente não muda nada.
    expect(arquetiposDoLote(d, ["cena_do_grupo"], [], "a.com")).toEqual(arquetiposDoLote(d, ["cena_do_grupo"], []));
  });

  it("a escolha do gancho prefere o arquétipo da rotação (o primeiro permitido) quando a nota fica a até 2 pontos do melhor", async () => {
    const vaga = { id: "p1", ganchos: [{ texto: "a", arquetipo: "cena_do_grupo" as const }, { texto: "b", arquetipo: "erro_comum" as const }], permitidos: ["erro_comum" as const, "cena_do_grupo" as const] };
    const notas = (n1: number, n2: number) => async () => [{ texto: "a", arquetipo: "cena_do_grupo" as const, nota: n1 }, { texto: "b", arquetipo: "erro_comum" as const, nota: n2 }];
    expect((await escolherGanchos([vaga], [], notas(20, 18) as never)).get("p1")?.arquetipo).toBe("erro_comum");
    expect((await escolherGanchos([vaga], [], notas(20, 17) as never)).get("p1")?.arquetipo).toBe("cena_do_grupo");
  });
});

describe("(b) sem falso positivo na amostra", () => {
  it("oração de cena depois da vírgula ('pra ninguém ver') e linhas sem ponto não viram frase de efeito", () => {
    const meio = (titulo: string, texto: string) => cod(post({ slides: [post().slides[0], { titulo, texto }, fim] }));
    expect(meio("Voltou do Sul?\nA mala é cheia", "A roupa vai por cima, pra ninguém ver o que pesa.")).not.toContain("fecho-de-efeito");
    expect(meio("Para o cliente", "Para o cliente, quem avisa antes não incomoda.")).toContain("fecho-de-efeito");
  });
});

describe("(b) o que a regeração da vaga 3 mostrou", () => {
  it("pergunta retórica no gancho e 'o que X é Y' no fim da lâmina também são fecho de efeito", () => {
    expect(cod(post({ gancho: "Dono de oficina vendo o cliente que deve passar com carro novo, né?", slides: [{ titulo: "", texto: "Dono de oficina vendo o cliente que deve passar com carro novo, né?" }, ...post().slides.slice(1)] }))).toContain("fecho-de-efeito");
    const meio = (texto: string) => cod(post({ slides: [post().slides[0], { titulo: "", texto }, fim] }));
    expect(meio("Eu acredito que cobrar rápido não estraga a relação\nO que estraga é deixar atrasar três meses.")).toContain("fecho-de-efeito");
    // Pergunta de verdade no gancho passa.
    expect(cod(post({ gancho: "Quantas vezes você já pediu desculpa por cobrar?" }))).not.toContain("fecho-de-efeito");
  });
});
