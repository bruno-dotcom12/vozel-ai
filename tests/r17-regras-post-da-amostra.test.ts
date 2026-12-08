import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acharPostDaAmostra } from "@/lib/regras-motor/post-da-amostra";

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(path.join(os.tmpdir(), "amostra-"));
  const amostra = path.join(raiz, "data/qualidade/r17/amostra");
  mkdirSync(path.join(amostra, "pautas"), { recursive: true });
  mkdirSync(path.join(amostra, "pautas-v1"), { recursive: true });
  const carrossel = {
    id: "abc-p1",
    formato: "carrossel",
    gancho: "Você busca o cachorro na creche e ele foi mordido por outro",
    slides: [
      { titulo: "Você busca o cachorro na creche e ele foi mordido por outro", texto: "" },
      { titulo: "O Thor mordeu no terceiro dia", texto: "Pátio cheio e calor.", papel: "causa" },
      { titulo: "Pergunte quantos cachorros cada monitor cuida", texto: "Me chama no direct.", continua: true },
    ],
    legendas: { instagram: "Legenda do post.\n\nSegundo parágrafo." },
    chamada_final: "Me chama no direct.",
    autor: { nome: "Jéssica Arruda Campos" },
    personagens: [{ quem: "Thor", papel: "um labrador" }],
  };
  const roteiro = {
    id: "origem-v1",
    titulo: "O número do sistema",
    gancho: "Você confia no número do seu sistema?",
    cenas: [{ fala: "Lançado não é recebido.", tela: "Lançado x recebido" }, { fala: "A conciliação cruza os dois números." }],
    chamada_final: "Salve este vídeo.",
    legenda: "Legenda do vídeo.",
  };
  writeFileSync(path.join(amostra, "pautas/pets.json"), JSON.stringify({ nicho: "pets", analise: { posts: [carrossel], roteiros: [], brand: { nome: "Pata Mansa Creche e Banho" } } }));
  writeFileSync(path.join(amostra, "pautas/saas-b2b.json"), JSON.stringify({ nicho: "saas-b2b", analise: { posts: [], roteiros: [roteiro], brand: { nome: "Conciliaí" } } }));
  writeFileSync(path.join(amostra, "pautas-v1/pets.json"), JSON.stringify({ nicho: "pets", analise: { posts: [{ ...carrossel, id: "velho-p1", gancho: "Gancho da versão anterior" }], roteiros: [], brand: { nome: "Pata Mansa Creche e Banho" } } }));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const AMOSTRA = "data/qualidade/r17/amostra";

describe("achar o post de uma nota na pasta da amostra", () => {
  it("acha pelo id cru do post e pelo id da amostra, com qualquer prefixo", () => {
    for (const id of ["abc-p1", `r17-${hash("pets|abc-p1")}`, `r16-${hash("pets|abc-p1")}`]) {
      const p = acharPostDaAmostra(AMOSTRA, id, raiz);
      expect(p?.gancho, id).toBe("Você busca o cachorro na creche e ele foi mordido por outro");
    }
  });

  it("lê as lâminas com o papel, a legenda, a chamada, a marca, o autor e os personagens", () => {
    const p = acharPostDaAmostra(AMOSTRA, "abc-p1", raiz)!;
    expect(p).toMatchObject({ nicho: "pets", formato: "carrossel", marca: "Pata Mansa Creche e Banho", autor: "Jéssica Arruda Campos", chamada_final: "Me chama no direct." });
    expect(p.laminas).toEqual([
      { n: 1, titulo: "Você busca o cachorro na creche e ele foi mordido por outro", texto: "", papel: undefined, continua: false },
      { n: 2, titulo: "O Thor mordeu no terceiro dia", texto: "Pátio cheio e calor.", papel: "causa", continua: false },
      { n: 3, titulo: "Pergunte quantos cachorros cada monitor cuida", texto: "Me chama no direct.", papel: undefined, continua: true },
    ]);
    expect(p.legenda).toContain("Segundo parágrafo.");
    expect(p.personagens).toEqual([{ quem: "Thor", papel: "um labrador" }]);
    expect(p.texto).toContain("O Thor mordeu no terceiro dia");
    expect(p.texto).toContain("Segundo parágrafo.");
  });

  it("lê o roteiro: cada fala é uma lâmina, com a tela quando houver", () => {
    const p = acharPostDaAmostra(AMOSTRA, `r17-${hash("saas-b2b|origem-v1")}`, raiz)!;
    expect(p).toMatchObject({ nicho: "saas-b2b", formato: "roteiro", marca: "Conciliaí", gancho: "Você confia no número do seu sistema?" });
    expect(p.laminas.map((l) => [l.n, l.texto])).toEqual([[1, "Lançado não é recebido."], [2, "A conciliação cruza os dois números."]]);
    expect(p.laminas[0].titulo).toBe("Lançado x recebido");
  });

  it("procura primeiro em pautas e depois nas versões anteriores (pautas-v1)", () => {
    expect(acharPostDaAmostra(AMOSTRA, "velho-p1", raiz)?.gancho).toBe("Gancho da versão anterior");
  });

  it("post que não está na amostra, ou amostra que não existe: null, sem lançar", () => {
    expect(acharPostDaAmostra(AMOSTRA, "nao-existe", raiz)).toBeNull();
    expect(acharPostDaAmostra("data/qualidade/r99/amostra", "abc-p1", raiz)).toBeNull();
  });
});
