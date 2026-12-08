// Rodada 15C, Fase 2 (Forja): itens da pauta (assunto temporário só com pedido da marca, destinatário do estrategista,
// passo a passo com imagem por passo, imagem sempre na capa).
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto, pedeAssuntoDoMomento } from "@/lib/motor/contexto";
import { pautaDoLote } from "@/lib/motor/paralelo";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { SISTEMA_ESTRATEGISTA } from "@/lib/motor/estrategista";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const emAlta = { mercado: "Mercado de pagamentos", concorrentes: [], em_alta: [{ tema: "Pix parcelado", gancho: "Pix parcelado chegou", por_que: "novidade", quem: "bancos" }] };
const ctxDe = (extra: object) => montarContexto(cora, preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"], pesquisa_mercado: emAlta, ...extra }), {});

describe("assunto temporário só com pedido da marca (decisão do Bruno, opção A)", () => {
  it("o pedido: notícias escolhidas, ou tendência, notícia ou data comemorativa no objetivo", () => {
    expect(pedeAssuntoDoMomento({ noticias: [], objetivo_livre: "vender mais" })).toBe(false);
    expect(pedeAssuntoDoMomento({ noticias: [{ titulo: "x", resumo: "", url: "https://a.com", data: "2026-10-01" }] })).toBe(true);
    expect(pedeAssuntoDoMomento({ objetivo_livre: "quero falar das tendências do setor" })).toBe(true);
    expect(pedeAssuntoDoMomento({ objetivo_livre: "posts para datas comemorativas" })).toBe(true);
  });

  it("sem pedido, nenhuma vaga recebe o tema em alta; com pedido, até 2", () => {
    expect(pautaDoLote(ctxDe({}), 4).filter((p) => p.tema_em_alta)).toHaveLength(0);
    expect(pautaDoLote(ctxDe({ objetivo_livre: "comentar as tendências do mercado" }), 4).filter((p) => p.tema_em_alta).length).toBeGreaterThan(0);
  });

  it("o escritor e o estrategista recebem o princípio", () => {
    expect(SISTEMA_MOTOR).toMatch(/Nada de assunto temporário .* sem pedido da marca/);
    expect(SISTEMA_MOTOR).not.toMatch(/Pelo menos 2 posts do lote/);
    expect(SISTEMA_ESTRATEGISTA).toMatch(/nada de assunto temporário/);
  });
});

describe("a reescrita mantém a cena da lâmina (item 3 e 7)", () => {
  it("corrigirTiques devolve o post com a cena de cada lâmina", async () => {
    const { corrigirTiques } = await import("@/lib/aprendizado/tiques");
    const post = {
      id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Indicação não é sorte, é método",
      slides: [{ titulo: "Indicação não é sorte, é método", texto: "", cena: "Candid phone photo: a shop owner at the counter. Light: window. Camera: chest height." }, { titulo: "Passo 1", texto: "Anote quem indicou.", cena: "Candid phone photo: a hand writing a name on a notebook at the counter. Light: lamp. Camera: from above." }],
      legendas: { instagram: "Indicação." }, hashtags: [], padrao_inspirador: "", por_que: "",
    } as unknown as import("@/lib/types").PostGerado;
    const llm = { nome: "f", gerar: async (_s: string, prompt: string) => {
      const [p] = JSON.parse(prompt.slice(prompt.indexOf("[")));
      return JSON.stringify({ posts: [{ id: p.id, gancho: "Indicação vem de método", slides: [{ titulo: "Indicação vem de método", texto: "" }, { titulo: "Passo 1", texto: "Anote quem indicou." }], legendas: p.legendas }] });
    } };
    const r = await corrigirTiques([post], llm, { soLote: false });
    expect(r.posts[0].slides.map((s) => !!s.cena)).toEqual([true, true]);
  });
});

describe("voz de gente contra as marcas de IA que o Bruno apontou (item 6, princípio)", () => {
  const base = {
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Toda segunda três boletos vencem\nE o caixa não fecha",
    slides: [
      { titulo: "Toda segunda três boletos vencem", texto: "E o caixa não fecha" },
      { titulo: "O sócio confere tudo à mão", texto: "Leva a manhã inteira." },
      { titulo: "Manda para o sócio", texto: "Manda este post para quem confere o caixa com você." },
    ],
    legendas: { instagram: "Toda segunda três boletos vencem.\n\nManda este post para quem confere o caixa com você." }, hashtags: [], padrao_inspirador: "", por_que: "",
  } as unknown as import("@/lib/types").PostGerado;
  const cod = async (p: import("@/lib/types").PostGerado) => (await import("@/lib/qualidade/portao")).portao(p).map((r) => r.codigo);
  const comLamina = (s: { titulo: string; texto: string }) => ({ ...base, slides: [base.slides[0], s, base.slides[2]] });

  it("o texto que se anuncia reprova; 'manda este post para' não", async () => {
    expect(await cod(base)).not.toContain("texto-se-anuncia");
    expect(await cod(comLamina({ titulo: "A história de uma dona de loja", texto: "Ela conferia tudo à mão." }))).toContain("texto-se-anuncia");
    expect(await cod(comLamina({ titulo: "O caixa da semana", texto: "Eu mostro como a gente confere." }))).toContain("texto-se-anuncia");
    expect(await cod(comLamina({ titulo: "O caixa da semana", texto: "Neste post você vai ver o passo a passo." }))).toContain("texto-se-anuncia");
  });

  it("rótulo de aula no título reprova; 'Passo 1' com o passo, não", async () => {
    expect(await cod(comLamina({ titulo: "DICA 1. COMECE PELA ESTRUTURA", texto: "Defina início, meio e fim." }))).toContain("rotulo-de-aula");
    expect(await cod(comLamina({ titulo: "O que acontece:", texto: "O boleto vence e ninguém vê." }))).toContain("rotulo-de-aula");
    expect(await cod(comLamina({ titulo: "Evite", texto: "Conferir o caixa só no fim do mês." }))).toContain("rotulo-de-aula");
    expect(await cod(comLamina({ titulo: "Passo 1: anote quem pagou", texto: "No caderno do balcão, na hora." }))).not.toContain("rotulo-de-aula");
  });

  it("o escritor recebe os princípios de voz, a cena do grupo e o critério de temporário", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    expect(SISTEMA_MOTOR).toMatch(/o texto nunca se anuncia/);
    expect(SISTEMA_MOTOR).toMatch(/fala de gente/);
    expect(SISTEMA_MOTOR).toMatch(/A frase de efeito abre como gancho ou fecha uma história, nunca solta/);
    expect(SISTEMA_MOTOR).toMatch(/Cada passo entrega algo que a pessoa copia e usa hoje/);
    expect(SISTEMA_ESTRATEGISTA).toMatch(/o grupo que vai se reconhecer vem antes do personagem/);
    expect(SISTEMA_MOTOR).toMatch(/notícia que pede uma ação de um grupo agora/);
  });
});

describe("Fase 3 (prova de pets): chamada genérica sempre barrada e frase longa citada no pedido", () => {
  const base = {
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "O Thor mordeu no terceiro dia\nNinguém olhou o relógio",
    slides: [
      { titulo: "O Thor mordeu no terceiro dia", texto: "Ninguém olhou o relógio" },
      { titulo: "O calor do meio-dia", texto: "Ele só se estressava perto do almoço." },
      { titulo: "Que horas o seu cachorro fica agitado?", texto: "Conta aqui nos comentários, que a gente olha junto." },
    ],
    legendas: { instagram: "O Thor mordeu no terceiro dia.\n\nManda para quem tem cachorro agitado." }, hashtags: [], padrao_inspirador: "", por_que: "",
  } as unknown as import("@/lib/types").PostGerado;
  const cod = async (p: import("@/lib/types").PostGerado) => (await import("@/lib/qualidade/portao")).portao(p).map((r) => r.codigo);

  it("'Conta aqui nos comentários', 'comente abaixo' e 'siga para mais' reprovam em qualquer lugar do fim", async () => {
    expect(await cod(base)).toContain("chamada-generica");
    const legenda = { ...base, slides: [base.slides[0], base.slides[1], { titulo: "Manda para o vizinho", texto: "Ele tem um cachorro igual." }], legendas: { instagram: "O Thor.\n\nSiga para mais dicas." } } as typeof base;
    expect(await cod(legenda)).toContain("chamada-generica");
    const ok = { ...legenda, legendas: { instagram: "O Thor.\n\nManda para o vizinho que tem cachorro agitado." } } as typeof base;
    expect(await cod(ok)).not.toContain("chamada-generica");
  });

  it("a chamada padrão de comentar não usa mais 'nos comentários'", async () => {
    const { chamadaDeReservaDoPost } = await import("@/lib/motor/chamadas");
    expect(chamadaDeReservaDoPost({ chamada_tipo: "comentar", trilho: "empresa" })).not.toMatch(/coment/i);
    expect(chamadaDeReservaDoPost({ chamada_tipo: "comentar", trilho: "founder" })).not.toMatch(/coment/i);
  });

  // Rodada 16, texto claro: a régua é de 15 com título e texto juntos, e a frase longa vira duas frases inteiras.
  it("o pedido de lâmina longa cita a frase longa e manda dizer em duas frases inteiras", async () => {
    const longa = { ...base, slides: [base.slides[0], { titulo: "O calor", texto: "O labrador só se estressava quando a brincadeira ficava agitada no pátio perto do calor do meio-dia." }, { titulo: "Manda para o vizinho", texto: "Ele tem um cachorro igual." }] } as typeof base;
    const r = (await import("@/lib/qualidade/portao")).portao(longa).find((x) => x.codigo === "lamina-longa");
    expect(r?.corrigir).toMatch(/a frase "O labrador só se estressava quando a brincadeira ficava agitada no pátio perto do calor do meio-dia\.?" tem 17 palavras: diga em duas frases inteiras/);
  });
});
