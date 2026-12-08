// R15C, correção de formatação antes do merge (Bruno, 06/10; docs/rodada-15c/pedido-formatacao.md): respiro na faixa de
// texto do meme, continuação com a tipografia das vizinhas, grifo nunca no corpo inteiro, fio no centro e na base da
// marca, e a chamada final em letra grande.
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { grifoCobreTudo, planoDoCarrossel, trechoParaGrifo } from "@/lib/render/visual";
import { comCorpoUnico, diagramaDaLamina } from "@/lib/render/pecas/lamina";
import { DNA_FIO, marcaDoBrand, plantaDoPost, type MarcaDaPlanta, type PostDaPlanta } from "@/lib/render/planta";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const FOTO = "https://cdn/foto.jpg";
const brand = DEMOS[0].brand as BrandProfile;
const desenho = (post: PostGerado, slide: number, fotos: Record<string, string> = {}, b: BrandProfile = brand) =>
  renderToStaticMarkup(<Arte post={post} template="capa-gancho" slide={slide} brand={b} tema={temaDaMarca(b)} w={1080} h={1350} logo={null} foto={slide === 0 ? FOTO : null} fotos={fotos} />);

describe("meme: o texto no meio da faixa, entre o cabeçalho e a foto", () => {
  const post = (titulo: string, texto = "") => ({ ...DEMOS[0].posts[0], template: "capa-gancho", forma: "cena_do_grupo_meme", gancho: titulo, slides: [{ titulo, texto }, { titulo: "Depois", texto: "" }, { titulo: "Manda para alguém", texto: "" }] }) as unknown as PostGerado;
  const faixa = (html: string) => Number(html.match(/height:(\d+(?:\.\d+)?)px;padding:[\d.]+px [\d.]+px 0/)?.[1]);

  it("a faixa cresce com o texto, com o bloco centrado (flex 1, no centro) e sem colar na foto", () => {
    const curto = desenho(post("Ele não faz nada"), 0);
    const longo = desenho(post("Dia 9, a planilha ainda tem R$ 312 sobrando sem explicação nenhuma no fechamento", "Você confere três vezes e não acha."), 0);
    expect(faixa(curto)).toBeGreaterThan(0);
    expect(faixa(longo)).toBeGreaterThan(faixa(curto));
    expect(faixa(longo)).toBeLessThanOrEqual(1350 * 0.56 + 1);
    expect(curto).toMatch(/flex:1;[^"]*justify-content:center;align-items:center;text-align:center/);
  });
});

describe("continuação do divisor e grifo", () => {
  it("o grifo automático pega uma parte do corpo de uma frase só, nunca a frase inteira", () => {
    const texto = "A gente conversa sobre quanto cabe no orçamento de verdade.";
    const t = trechoParaGrifo(texto);
    expect(t).toBe("orçamento de verdade");
    expect(trechoParaGrifo("Eu sento com vocês.")).toBeNull();
    // Com duas frases, a mais curta continua sendo o grifo.
    expect(trechoParaGrifo("Cada venda tem a sua taxa. E o total do mês esconde a que está errada.")).toBe("Cada venda tem a sua taxa");
  });

  it("grifoCobreTudo: o trecho que é (quase) o corpo todo", () => {
    expect(grifoCobreTudo("ninguém mais sabe o que queria", "No fim, ninguém mais sabe o que queria.")).toBe(false);
    expect(grifoCobreTudo("A gente conversa sobre quanto cabe no orçamento de verdade", "A gente conversa sobre quanto cabe no orçamento de verdade.")).toBe(true);
    expect(grifoCobreTudo(null, "x")).toBe(false);
  });

  it("a continuação sai sem o título da origem (opção A do Bruno, R16) e o corpo sem a caixa no texto todo", () => {
    const origem = { titulo: "A decisão começa antes da primeira visita", texto: "Eu sento com vocês." };
    const slides = [{ titulo: "Décimo apartamento do sábado", texto: "" }, origem, { ...origem, texto: "A gente conversa sobre quanto cabe no orçamento de verdade.", continua: true }, { titulo: "Me chama no direct", texto: "" }];
    const post = { ...DEMOS[0].posts[0], template: "capa-gancho", forma: "frase_sobre_foto", gancho: slides[0].titulo, slides } as unknown as PostGerado;
    expect(planoDoCarrossel(post)[2]).toMatchObject({ tipo: "grifo", trecho: "orçamento de verdade" });
    const tamanho = (h: string) => h.match(/font-size:(\d+)px[^"]*"><div style="display:flex">A<\/div>/)?.[1];
    const a = desenho(post, 1, { "lamina:1": FOTO });
    const b = desenho(post, 2, { "lamina:2": FOTO });
    expect(tamanho(a)).toBeDefined();
    // O título da origem não aparece ("A gente conversa..." é o corpo, que também começa por "A").
    expect(b).not.toMatch(/>decisão<\/div>|>visita<\/div>|>começa<\/div>/);
    expect(b).not.toMatch(/letter-spacing:4px[^"]*">A decisão começa antes da primeira visita</);
    // O grifo fica só em "orçamento de verdade": "conversa" sai sem marca.
    expect(b).toMatch(/>conversa<\/div>/);
  });
});

describe("fio: na base da marca e no centro da lâmina", () => {
  const tweets = [
    { titulo: "", texto: "Sexta, nove da noite, extrato aberto, e ainda falta descobrir quem pagou" },
    { titulo: "", texto: "Meu cunhado tem uma oficina e passou o dia conferindo linha por linha.", cena: "Candid phone photo: a mechanic's hands with a greasy rag on a workbench." },
    { titulo: "", texto: "Ele me ligou já de noite, cansado, e eu pedi para abrir a planilha." },
    { titulo: "", texto: "Hoje a conferência sai sozinha." },
  ];
  const fio = { template: "print-x", gancho: tweets[0].texto, slides: tweets, rede_principal: "instagram", fio: true, autor: { nome: "Rodrigo" } } as unknown as PostDaPlanta;
  const marca: MarcaDaPlanta = { nome: "Cobra Fácil", paleta: { primaria: "#1d5c63", secundaria: "#f2a33a", destaque: "#f2a33a", fundo: "#ffffff", texto: "#1a1a1a" }, fontes: { titulo: "Inter", corpo: "Inter" }, arroba: "@cobrafacil" };
  const img = { tem: (k: string) => k === "lamina:1" };
  const planta = (m: MarcaDaPlanta) => comCorpoUnico(plantaDoPost(fio, { ...DNA_FIO, identidade: { ...DNA_FIO.identidade, tom_fundo: "escuro" } }, m, { temFoto: (i) => i === 1 }), 1080, 1350, img);

  it("o tom do print segue a base da identidade da marca, não o do viral", () => {
    expect(planta({ ...marca, base: "claro" }).laminas[0].cores.fundo).toBe("#ffffff");
    expect(planta({ ...marca, base: "escuro" }).laminas[0].cores.fundo).toBe("#000000");
    // Sem identidade gravada, o tom do viral, como antes.
    expect(planta(marca).laminas[0].cores.fundo).toBe("#000000");
    expect(marcaDoBrand({ ...marca, identidade: { base: "claro" } }, "instagram", false).base).toBe("claro");
  });

  it("os tweets só de texto começam na mesma altura, com o bloco no centro; o com imagem se centra sozinho", () => {
    const pl = planta({ ...marca, base: "claro" });
    expect(pl.fioTopo).toBeGreaterThan(300);
    const avatarY = (i: number) => {
      const d = diagramaDaLamina(pl, i, 1080, 1350, img);
      const menu = d.elementos.find((e) => e.tipo === "svg" && e.nome === "menu")!;
      return menu.y;
    };
    expect(avatarY(0)).toBeCloseTo(avatarY(2), 0);
    expect(avatarY(2)).toBeCloseTo(avatarY(3), 0);
    // Sem o centro, o cabeçalho ficava no topo (150 px): agora o bloco desce para o meio.
    expect(avatarY(0)).toBeGreaterThan(300);
    const d1 = diagramaDaLamina(pl, 1, 1080, 1350, img);
    const foto = d1.elementos.find((e) => e.tipo === "imagem" && e.chave === "lamina:1")!;
    const menu1 = d1.elementos.find((e) => e.tipo === "svg" && e.nome === "menu")!;
    const acima = menu1.y;
    const abaixo = 1350 - (foto.y + foto.h);
    expect(Math.abs(acima - abaixo)).toBeLessThan(140);
  });
});

describe("chamada final em letra grande", () => {
  it("o título e o convite crescem (título até 150 px, convite a partir de 42 px)", () => {
    const slides = [{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "x y z" }, { titulo: "À noite, a foto do relatório mostra ele dormindo", texto: "Qual foi a maior aprontada do seu cachorro sozinho em casa?" }];
    const post = { ...DEMOS[0].posts[0], template: "capa-gancho", gancho: "Capa", slides } as unknown as PostGerado;
    const html = desenho(post, 2);
    const titulo = Number(html.match(/font-size:(\d+)px[^"]*"><div style="display:flex">À<\/div>/)?.[1]);
    expect(titulo).toBeGreaterThan(100);
    const convite = Number(html.match(/font-size:(\d+)px[^"]*">Qual foi a maior aprontada/)?.[1]);
    expect(convite).toBeGreaterThanOrEqual(42);
  });
});
