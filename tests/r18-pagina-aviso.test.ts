// Rodada 18, Fase 3: o aviso por post na página da amostra. Um post de escolhidos.json pode trazer o campo "aviso"
// ({ titulo, itens: [{ texto }] }); scripts/r17-pagina-amostra.py o desenha num quadro dentro do post, antes das artes, e o resto da
// página não muda. Usado na vaga da NOZ, que vai à página como saiu, com a lista do que foi além dos fatos. Roda o script na amostra
// pequena e congelada da R17 (nunca na pasta da amostra real).
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const RAIZ = path.resolve(import.meta.dirname, "..");
const AMOSTRA = "tests/__fixtures__/r17-amostra-pagina";
const POST_PETS = "r17-81da900329";
const POST_SAAS = "r17-7ffc6f84aa";

let pasta = "";
afterAll(() => rmSync(pasta, { recursive: true, force: true }));
beforeAll(() => {
  pasta = mkdtempSync(path.join(tmpdir(), "r18-aviso-"));
  writeFileSync(path.join(pasta, "sem-referencias.json"), "{}");
});

/** Gera a página de uma cópia da amostra em que `alterar` mexe no escolhidos.json. */
function pagina(alterar?: (escolhidos: { id: string; aviso?: unknown }[]) => void): string {
  // O nome da pasta da amostra vira o título e o slug da página: fixo, para as páginas com e sem aviso poderem ser comparadas.
  const dir = path.join(mkdtempSync(path.join(pasta, "p-")), "teste");
  cpSync(path.join(RAIZ, AMOSTRA), dir, { recursive: true });
  if (alterar) {
    const arq = path.join(dir, "escolhidos.json");
    const lido = JSON.parse(readFileSync(arq, "utf8")) as { escolhidos: { id: string; aviso?: unknown }[] };
    alterar(lido.escolhidos);
    writeFileSync(arq, JSON.stringify(lido));
  }
  const saida = path.join(dir, "amostra.html");
  const r = spawnSync("python3", ["scripts/r17-pagina-amostra.py", "--amostra", dir, "--saida", saida, "--referencias", path.join(pasta, "sem-referencias.json")], { cwd: RAIZ, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`o script falhou: ${r.stderr}`);
  return readFileSync(saida, "utf8");
}

const AVISO = { titulo: "Este texto foi além dos fatos", itens: [{ texto: "Fala de «pintores e lojistas», que a fonte não traz." }, { texto: "A fala entre aspas do gestor é inventada." }] };

describe("o aviso por post na página da amostra", () => {
  it("desenha um quadro dentro do post que tem o campo, com o título e um item por linha, antes das artes", () => {
    const html = pagina((es) => {
      es.find((e) => e.id === POST_PETS)!.aviso = AVISO;
    });
    const doc = new JSDOM(html).window.document;
    const quadro = doc.querySelector(`section[data-id="${POST_PETS}"] .aviso-do-post`);
    expect(quadro).not.toBeNull();
    expect(quadro!.getAttribute("role")).toBe("note");
    expect(quadro!.querySelector("strong")!.textContent).toBe(AVISO.titulo);
    expect([...quadro!.querySelectorAll("li")].map((li) => li.textContent)).toEqual(AVISO.itens.map((i) => i.texto));
    // Fica entre o título da vaga e as artes do post.
    const sec = quadro!.closest("section")!;
    const ordem = [...sec.children].map((c) => c.className || c.tagName.toLowerCase());
    expect(ordem.indexOf("aviso-do-post")).toBeGreaterThan(ordem.indexOf("h2"));
    expect(ordem.indexOf("aviso-do-post")).toBeLessThan(ordem.indexOf("post"));
  });

  it("os outros posts ficam sem quadro, e o resto da página é o mesmo (tirado o quadro, o HTML é igual ao de sem aviso)", () => {
    const sem = pagina();
    const com = pagina((es) => {
      es.find((e) => e.id === POST_PETS)!.aviso = AVISO;
    });
    expect([...new JSDOM(com).window.document.querySelectorAll(".aviso-do-post")]).toHaveLength(1);
    expect(new JSDOM(com).window.document.querySelector(`section[data-id="${POST_SAAS}"] .aviso-do-post`)).toBeNull();
    // Os caminhos (imagens e a pasta da amostra) dependem da pasta temporária: compara sem eles.
    const limpo = (h: string) => h.replace(/<div class="aviso-do-post"[\s\S]*?<\/div>\n?/, "").replace(/src="[^"]*"/g, 'src=""').replace(/"amostra": "[^"]*"/, '"amostra": ""');
    expect(limpo(com)).toBe(limpo(sem));
    expect(sem).not.toContain('<div class="aviso-do-post"');
  });

  it("o texto do aviso é escapado (nada de HTML do post ou do aviso vira marcação) e itens vazios não viram linha", () => {
    const html = pagina((es) => {
      es.find((e) => e.id === POST_PETS)!.aviso = { titulo: "<b>Cuidado</b>", itens: [{ texto: "<script>alert(1)</script>" }, { texto: "" }, "item em texto simples"] };
    });
    const doc = new JSDOM(html).window.document;
    const quadro = doc.querySelector(`section[data-id="${POST_PETS}"] .aviso-do-post`)!;
    expect(quadro.querySelector("script")).toBeNull();
    expect(quadro.querySelector("strong")!.textContent).toBe("<b>Cuidado</b>");
    expect([...quadro.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["<script>alert(1)</script>", "item em texto simples"]);
  });

  it("aviso sem itens, ou o campo vazio, não desenha nada", () => {
    const html = pagina((es) => {
      es.find((e) => e.id === POST_PETS)!.aviso = { titulo: "Sem itens", itens: [] };
      es.find((e) => e.id === POST_SAAS)!.aviso = null;
    });
    expect(new JSDOM(html).window.document.querySelectorAll(".aviso-do-post")).toHaveLength(0);
  });

  it("o quadro não atrapalha o formulário de notas do post (os campos continuam lá)", () => {
    const campos = (h: string) => {
      const sec = new JSDOM(h).window.document.querySelector(`section[data-id="${POST_PETS}"]`)!;
      return { radios: sec.querySelectorAll('input[type="radio"]').length, textareas: sec.querySelectorAll("textarea").length, frase: !!sec.querySelector("textarea[name=frase]") };
    };
    const com = campos(pagina((es) => {
      es.find((e) => e.id === POST_PETS)!.aviso = AVISO;
    }));
    expect(com).toEqual(campos(pagina()));
    expect(com.radios).toBeGreaterThanOrEqual(3);
    expect(com.frase).toBe(true);
  });
});
