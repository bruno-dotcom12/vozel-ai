// Rodada 18 (Prisma, pedido do Bruno de 07/10): os juízes binários pelo método de Hamel Husain. O que se testa aqui é o que não depende do
// modelo: a redação (cada juiz com um Pass claro, um Fail claro e um de borda, só posts do treino, nada de "na dúvida"), a leitura da
// resposta (veredito faltando nunca vira Pass), as regras que juntam os veredictos e a checagem de parede de texto em código.
// A chave está desligada por padrão. Só o texto, sem rede.
import { describe, expect, it } from "vitest";
import {
  avaliadorComJuizes,
  IDS_DOS_EXEMPLOS,
  JUIZES,
  lerVeredictos,
  maxPalavrasPorLamina,
  MODOS_DE_JUIZ,
  pedidoDoJuiz,
  REGRAS_DOS_JUIZES,
  seguraPost,
  sistemaDoJuiz,
  temParedeDeTexto,
  type VeredictosDoPost,
} from "@/lib/qualidade/avaliador/juizes";
import { POSTS_DOS_EXEMPLOS } from "@/lib/qualidade/avaliador/juizes-exemplos";

const palavras = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`).join(" ");

describe("a redação dos juízes", () => {
  it("cada juiz tem um Pass claro, um Fail claro e um exemplo de borda", () => {
    for (const m of MODOS_DE_JUIZ) {
      const ex = JUIZES[m].exemplos;
      expect(ex.some((e) => e.resultado === "Pass" && !e.borda), `${m}: Pass claro`).toBe(true);
      expect(ex.some((e) => e.resultado === "Fail" && !e.borda), `${m}: Fail claro`).toBe(true);
      expect(ex.some((e) => e.borda), `${m}: borda`).toBe(true);
    }
  });

  it("todo exemplo tem o texto do post, e a crítica vem antes do resultado", () => {
    for (const id of IDS_DOS_EXEMPLOS) expect(POSTS_DOS_EXEMPLOS[id]?.length ?? 0).toBeGreaterThan(50);
    for (const m of MODOS_DE_JUIZ) {
      const s = sistemaDoJuiz(m);
      expect(s.indexOf("Crítica:")).toBeGreaterThan(-1);
      for (const e of JUIZES[m].exemplos) expect(s.indexOf(e.critica)).toBeLessThan(s.indexOf(`Resultado: ${e.resultado}`, s.indexOf(e.critica)));
    }
  });

  it("é binário e sem viés de desempate: nada de 'na dúvida', de nota ou de escala", () => {
    for (const m of MODOS_DE_JUIZ) {
      const s = sistemaDoJuiz(m).toLowerCase();
      expect(s).not.toMatch(/na dúvida|mais ou menos|likert|nota de 1/);
      expect(s).toContain("pass");
      expect(s).toContain("fail");
    }
  });

  it("a redação segue as regras da casa: sem travessão e sem a palavra grátis", () => {
    for (const m of MODOS_DE_JUIZ) {
      const s = sistemaDoJuiz(m);
      expect(s).not.toContain("—");
      expect(s.toLowerCase()).not.toMatch(/gr[aá]tis|gratuit|\bfree\b/);
    }
  });

  it("a redação é a mesma a cada chamada (a chamada com cache e o pré-registro dependem disso)", () => {
    for (const m of MODOS_DE_JUIZ) expect(sistemaDoJuiz(m)).toBe(sistemaDoJuiz(m));
  });
});

describe("o pedido e a leitura da resposta", () => {
  it("numera os posts na ordem e diz a forma da resposta", () => {
    const t = pedidoDoJuiz([{ formato: "carrossel", texto: "Lâmina 1\nA" }, { formato: "roteiro", texto: "Gancho: B" }]);
    expect(t).toContain("### Post 1 (carrossel)");
    expect(t).toContain("### Post 2 (roteiro)");
    expect(t).toContain('"veredictos"');
  });

  it("lê um veredito por post, pelo k", () => {
    const r = lerVeredictos({ veredictos: [{ k: 2, critica: " ruim ", resultado: "Fail" }, { k: 1, critica: "bom", resultado: "Pass" }] }, 2);
    expect(r).toEqual([{ critica: "bom", resultado: "Pass" }, { critica: "ruim", resultado: "Fail" }]);
  });

  it("post sem veredito válido fica null, nunca Pass", () => {
    const r = lerVeredictos({ veredictos: [{ k: 1, critica: "x", resultado: "Talvez" }, { k: 9, critica: "x", resultado: "Pass" }, { k: 3, critica: "x", resultado: "Pass" }] }, 3);
    expect(r).toEqual([null, null, { critica: "x", resultado: "Pass" }]);
    expect(lerVeredictos(null, 2)).toEqual([null, null]);
    expect(lerVeredictos({ veredictos: "não" }, 1)).toEqual([null]);
  });

  it("o primeiro veredito de um k vale; o repetido é ignorado", () => {
    const r = lerVeredictos({ veredictos: [{ k: 1, critica: "a", resultado: "Fail" }, { k: 1, critica: "b", resultado: "Pass" }] }, 1);
    expect(r[0]).toEqual({ critica: "a", resultado: "Fail" });
  });
});

describe("as regras que juntam os juízes", () => {
  const v = (gancho: "Pass" | "Fail" | null, voz_ia: "Pass" | "Fail" | null, caso_real: "Pass" | "Fail" | null): VeredictosDoPost => ({ gancho, voz_ia, caso_real });

  it("qualquer: um Fail basta", () => {
    expect(seguraPost("qualquer", v("Pass", "Pass", "Fail"))).toBe(true);
    expect(seguraPost("qualquer", v("Pass", "Pass", "Pass"))).toBe(false);
  });
  it("dois_de_tres: precisa de dois", () => {
    expect(seguraPost("dois_de_tres", v("Fail", "Pass", "Pass"))).toBe(false);
    expect(seguraPost("dois_de_tres", v("Fail", "Fail", "Pass"))).toBe(true);
  });
  it("gancho_ou_voz e so_gancho", () => {
    expect(seguraPost("gancho_ou_voz", v("Pass", "Fail", "Pass"))).toBe(true);
    expect(seguraPost("gancho_ou_voz", v("Pass", "Pass", "Fail"))).toBe(false);
    expect(seguraPost("so_gancho", v("Fail", "Pass", "Pass"))).toBe(true);
    expect(seguraPost("so_gancho", v("Pass", "Fail", "Fail"))).toBe(false);
  });
  it("a segunda volta: so_voz, so_caso, voz_ou_caso e a parede", () => {
    expect(seguraPost("so_voz", v(null, "Fail", "Pass"))).toBe(true);
    expect(seguraPost("so_voz", v(null, "Pass", "Fail"))).toBe(false);
    expect(seguraPost("so_caso", v(null, "Pass", "Fail"))).toBe(true);
    expect(seguraPost("voz_ou_caso", v(null, "Pass", "Pass"))).toBe(false);
    expect(seguraPost("voz_ou_caso", v(null, "Pass", "Fail"))).toBe(true);
    expect(seguraPost("voz_ou_caso_ou_parede", v(null, "Pass", "Pass"), true)).toBe(true);
    expect(seguraPost("voz_ou_caso_ou_parede", v(null, "Pass", "Pass"), false)).toBe(false);
    expect(seguraPost("qualquer_ou_parede", v("Pass", "Pass", "Pass"), true)).toBe(true);
  });
  it("veredito faltando (null) não segura o post", () => {
    for (const r of REGRAS_DOS_JUIZES) expect(seguraPost(r, v(null, null, null))).toBe(false);
  });
});

describe("a parede de texto em código", () => {
  const post = (n: number) => `Lâmina 1\n${palavras(5)}\n\nLâmina 2\n${palavras(n)}\n\nLegenda\n${palavras(300)}`;

  it("mede a maior lâmina e ignora a legenda", () => {
    expect(maxPalavrasPorLamina(post(12))).toBe(12);
    expect(maxPalavrasPorLamina(post(45))).toBe(45);
  });
  it("só passa de 40 palavras numa lâmina", () => {
    expect(temParedeDeTexto(post(40))).toBe(false);
    expect(temParedeDeTexto(post(41))).toBe(true);
  });
  it("roteiro e post sem lâminas não têm parede", () => {
    expect(maxPalavrasPorLamina(`Gancho: ${palavras(80)}\n\nFala 1: ${palavras(80)}`)).toBeNull();
    expect(temParedeDeTexto(`Gancho: ${palavras(80)}`)).toBe(false);
  });
});

describe("a chave", () => {
  it("fica desligada por padrão (sem a chave o avaliador é o de sempre)", () => {
    const antes = process.env.AVALIADOR_JUIZES;
    delete process.env.AVALIADOR_JUIZES;
    expect(avaliadorComJuizes()).toBe(false);
    process.env.AVALIADOR_JUIZES = "1";
    expect(avaliadorComJuizes()).toBe(true);
    if (antes === undefined) delete process.env.AVALIADOR_JUIZES;
    else process.env.AVALIADOR_JUIZES = antes;
  });
});
