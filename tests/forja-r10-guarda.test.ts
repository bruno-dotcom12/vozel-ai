// Rodada 10 (Forja, C1): ficha da marca e guarda contra nome de concorrente no post. Caso real do banco (01/10):
// com apple.com o produto gerou posts comparando Apple x Samsung, porque a objeção do onboarding citava a Samsung.
import { describe, expect, it } from "vitest";
import { cortarFicha, fichaMarcaParaContexto, fichaMarcaSchema, founderPediuComparacao, juntarFichas } from "@/lib/brand/ficha";
import { guardaMarca, nomesConcorrentes, semConcorrentes } from "@/lib/qualidade/guarda-marca";
import type { PostGerado } from "@/lib/types";

const post = (p: Partial<PostGerado>): PostGerado =>
  ({
    id: "p1",
    rede_principal: "instagram",
    formato: "carrossel",
    template: "carrossel",
    gancho: "",
    slides: [],
    legendas: { instagram: "" },
    hashtags: [],
    padrao_inspirador: "",
    por_que: "",
    ...p,
  }) as PostGerado;

describe("ficha da marca", () => {
  it("corta o que passa dos limites e descarta campo vazio", () => {
    const f = fichaMarcaSchema.parse(
      cortarFicha({
        posicionamento: "  Tecnologia premium que some no dia a dia  ",
        porte: "grande marca",
        tom: "",
        idioma: "pt-BR",
        nunca_faria: ["citar concorrente", "", "promoção de preço", "meme", "humor ácido", "a", "b", "c", "d"],
        concorrentes: ["Samsung", "Galaxy", "Google", "Pixel", "Xiaomi", "Redmi", "Motorola", "Moto G", "Huawei", "Dell", "Lenovo", "Microsoft", "Sony", "LG"],
        cita_concorrente: true,
      }),
    );
    expect(f.posicionamento).toBe("Tecnologia premium que some no dia a dia");
    expect(f.tom).toBeUndefined();
    expect(f.nunca_faria).toHaveLength(6);
    expect(f.nunca_faria).not.toContain("");
    // Marcas e os produtos mais conhecidos delas (teste real: "dura mais que um Galaxy" passava só com "Samsung").
    expect(f.concorrentes).toHaveLength(12);
  });

  it("ficha fora do formato vira nada, sem derrubar o entendimento", () => {
    expect(cortarFicha("texto solto")).toBeUndefined();
    expect(cortarFicha(null)).toBeUndefined();
    expect(cortarFicha({ porte: 3, nunca_faria: "x" })).toBeUndefined();
    expect(fichaMarcaSchema.safeParse(cortarFicha({ porte: 3, tom: "direto" })).success).toBe(true);
  });

  it("citar a Samsung na objeção não é pedir comparação; pedir por escrito é", () => {
    expect(founderPediuComparacao("objeção: se é melhor que os concorrentes como Samsung")).toBe(false);
    expect(founderPediuComparacao("Os clientes perguntam se somos mais baratos que a Contabilizei")).toBe(false);
    expect(founderPediuComparacao("Quero posts comparando a gente com a Contabilizei, pode citar o nome")).toBe(true);
    expect(founderPediuComparacao("pode citar a concorrência pelo nome")).toBe(true);
    expect(founderPediuComparacao("nunca cite concorrente pelo nome")).toBe(false);
  });

  it("no CONTEXTO do motor, a lista de concorrentes vira nunca_citar e o booleano não vai", () => {
    expect(fichaMarcaParaContexto(null)).toBeNull();
    expect(fichaMarcaParaContexto({})).toBeNull();
    expect(fichaMarcaParaContexto({ porte: "grande marca", concorrentes: ["Samsung"], cita_concorrente: false, nunca_faria: ["promoção de preço"] })).toEqual({
      porte: "grande marca",
      nunca_faria: ["promoção de preço"],
      nunca_citar: ["Samsung"],
    });
  });
});

describe("nomes de concorrente", () => {
  it("junta ficha, pesquisa e links do founder, sem a própria marca e sem repetir", () => {
    const nomes = nomesConcorrentes({
      marca: "Apple",
      ficha: { concorrentes: ["Samsung", "Apple", "Google"] },
      pesquisa: { concorrentes: [{ nome: "Samsung Brasil", url: "https://www.samsung.com/br/" }, { nome: "Xiaomi", url: "https://www.mi.com/br/" }] },
      urls: ["https://www.motorola.com.br/", "https://apple.com"],
    });
    expect(nomes).toEqual(expect.arrayContaining(["Samsung", "Google", "Samsung Brasil", "Xiaomi", "Motorola"]));
    expect(nomes.map((n) => n.toLowerCase())).not.toContain("apple");
    expect(new Set(nomes.map((n) => n.toLowerCase())).size).toBe(nomes.length);
  });

  it("o nome tirado do endereço só entra quando a pesquisa não deu o nome escrito (teste real: Madrepaesartesanais)", () => {
    const nomes = nomesConcorrentes({
      pesquisa: { concorrentes: [{ nome: "Madre Pães Artesanais", url: "https://www.madrepaesartesanais.com.br/" }, { nome: "Oh My Bread", url: "https://ohmybread.com.br/" }] },
      urls: ["https://www.padariadobairro.com.br/"],
    });
    expect(nomes).toEqual(["Madre Pães Artesanais", "Oh My Bread", "Padariadobairro"]);
  });
});

describe("guarda contra concorrente no post", () => {
  const concorrentes = ["Samsung", "Contabilizei", "Conta Azul"];

  it("bloqueia o post Apple x Samsung, com instrução de reescrita para o modelo", () => {
    const r = guardaMarca(post({ gancho: "iPhone ou Galaxy? A Samsung não te conta isso", slides: [{ titulo: "Câmera", texto: "O iPhone grava melhor que o Galaxy S24 da samsung." }] }), { concorrentes });
    expect(r).toHaveLength(1);
    expect(r[0].codigo).toBe("concorrente-citado");
    expect(r[0].corrigir).toMatch(/Samsung/);
    expect(r[0].corrigir).toMatch(/neutr/);
    expect(r[0].aviso).not.toMatch(/—/);
  });

  it("acha o nome na legenda, sem acento e em nome com duas palavras", () => {
    expect(guardaMarca(post({ legendas: { instagram: "Quem usa a Conta Azul sabe." } as PostGerado["legendas"] }), { concorrentes })).toHaveLength(1);
    expect(guardaMarca(post({ hashtags: ["#Contabilizei"] }), { concorrentes })).toHaveLength(1);
  });

  it("palavra comum em minúscula não é o concorrente de nome curto", () => {
    expect(guardaMarca(post({ gancho: "A clara diferença entre lucro e caixa" }), { concorrentes: ["Clara"] })).toEqual([]);
    expect(guardaMarca(post({ gancho: "Por que a Clara cobra menos" }), { concorrentes: ["Clara"] })).toHaveLength(1);
    expect(guardaMarca(post({ gancho: "Samsungs e afins" }), { concorrentes: ["Samsung"] })).toEqual([]);
  });

  it("nome de concorrente feito de palavras comuns só conta escrito como nome (teste real do pão caseiro)", () => {
    const nomes = ["Fermento Natural", "Pão da Casa", "Conta Azul"];
    expect(guardaMarca(post({ gancho: "Fermento natural em 5 dias, sem segredo" }), { concorrentes: nomes })).toEqual([]);
    expect(guardaMarca(post({ slides: [{ titulo: "Pão da casa", texto: "O pão da casa sai do forno às 7h." }] }), { concorrentes: nomes })).toEqual([]);
    expect(guardaMarca(post({ legendas: { instagram: "Abri a conta azul do banco." } as PostGerado["legendas"] }), { concorrentes: nomes })).toEqual([]);
    expect(guardaMarca(post({ gancho: "O que aprendi com o Fermento Natural" }), { concorrentes: nomes })).toHaveLength(1);
    expect(semConcorrentes("o fermento natural demora", nomes)).toBe("o fermento natural demora");
  });

  it("passa quando o founder pediu a comparação ou quando não há lista", () => {
    const p = post({ gancho: "Nós x Contabilizei: o que muda na sua guia" });
    expect(guardaMarca(p, { concorrentes, permitido: true })).toEqual([]);
    expect(guardaMarca(p, { concorrentes: [] })).toEqual([]);
  });
});

describe("objeção do onboarding sem o nome do concorrente", () => {
  it("o caso Apple vira tema sem a Samsung", () => {
    expect(semConcorrentes("se é melhor que os concorrentes como Samsung", ["Samsung"])).toBe("se é melhor que os concorrentes");
    expect(semConcorrentes("se é melhor que os concorrentes, tipo Samsung e Xiaomi", ["Samsung", "Xiaomi"])).toBe("se é melhor que os concorrentes");
    expect(semConcorrentes("acham que a Contabilizei é mais barata", ["Contabilizei"])).toBe("acham que a concorrência é mais barata");
    expect(semConcorrentes("vieram da Contabilizei (e da Conta Azul)", ["Contabilizei", "Conta Azul"])).toBe("vieram da concorrência");
    expect(semConcorrentes("preço alto", ["Samsung"])).toBe("preço alto");
  });
});

describe("ficha editada pelo founder (R11, tela da Vitral)", () => {
  it("o esquema guarda a marca de edição", () => {
    expect(fichaMarcaSchema.parse({ tom: "direto", editada_pelo_founder: true }).editada_pelo_founder).toBe(true);
    expect(cortarFicha({ tom: "direto", editada_pelo_founder: true })?.editada_pelo_founder).toBe(true);
  });

  it("entendimento novo não apaga o que o founder editou nem liga o interruptor", () => {
    const salva = { posicionamento: "Do founder", tom: "Do founder", nunca_faria: ["meme"], cita_concorrente: false, concorrentes: ["Samsung"], editada_pelo_founder: true };
    const nova = { posicionamento: "Da IA", tom: "Da IA", porte: "grande marca", idioma: "pt-BR", nunca_faria: ["gíria"], cita_concorrente: true, concorrentes: ["Xiaomi"] };
    expect(juntarFichas(nova, salva)).toEqual({
      posicionamento: "Do founder", tom: "Do founder", nunca_faria: ["meme"], cita_concorrente: false, editada_pelo_founder: true,
      porte: "grande marca", idioma: "pt-BR", concorrentes: ["Samsung", "Xiaomi"],
    });
  });

  it("sem edição do founder, vale a ficha nova", () => {
    const nova = { tom: "Da IA", cita_concorrente: false };
    expect(juntarFichas(nova, { tom: "velho", cita_concorrente: true })).toEqual(nova);
    expect(juntarFichas(undefined, { tom: "velho", editada_pelo_founder: true })).toEqual({ tom: "velho", editada_pelo_founder: true });
  });
});
