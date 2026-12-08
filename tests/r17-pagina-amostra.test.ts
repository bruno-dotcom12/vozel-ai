// Rodada 17 (Vitral): a página da amostra (scripts/r17-pagina-amostra.py) é onde o Bruno dá as notas que viram regra.
// O teste roda o script numa amostra pequena e congelada (tests/__fixtures__/r17-amostra-pagina, nunca a pasta da
// amostra real, que muda a cada geração), abre o HTML num navegador de mentira (jsdom, com os scripts da própria
// página rodando), mexe nos campos como o Bruno e confere o arquivo do botão "Baixar notas" contra o
// arquivoNotasSchema do contrato (src/lib/regras-motor/contrato.ts).
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { arquivoNotasSchema, LIMITE_FRASE_NOTA } from "@/lib/regras-motor/contrato";

const RAIZ = path.resolve(import.meta.dirname, "..");
const AMOSTRA = "tests/__fixtures__/r17-amostra-pagina";
const POST_PETS = "r17-81da900329";
const POST_SAAS = "r17-7ffc6f84aa";
const POST_FITNESS = "r17-b8cf6a860d";

let pasta = "";
let html = "";

/** Gera a página; as referências por forma ficam vazias (o teste não lê data/qualidade do repositório) a menos que venham em `extra`. */
function gerarPagina(extra: string[] = [], saida = path.join(pasta, "amostra.html"), amostra = AMOSTRA) {
  const refs = extra.includes("--referencias") ? [] : ["--referencias", path.join(pasta, "sem-referencias.json")];
  const r = spawnSync("python3", ["scripts/r17-pagina-amostra.py", "--amostra", amostra, "--saida", saida, ...refs, ...extra], { cwd: RAIZ, encoding: "utf8" });
  return { ...r, saida };
}
/** Uma cópia da amostra pequena para o teste mexer (dentro da pasta temporária, apagada no fim). */
function copiarAmostra(alterar?: (dir: string) => void) {
  const dir = mkdtempSync(path.join(pasta, "amostra-"));
  cpSync(path.join(RAIZ, AMOSTRA), dir, { recursive: true });
  alterar?.(dir);
  return dir;
}

beforeAll(() => {
  pasta = mkdtempSync(path.join(tmpdir(), "r17-pagina-"));
  writeFileSync(path.join(pasta, "sem-referencias.json"), "{}");
  const r = gerarPagina();
  if (r.status !== 0) throw new Error(`o script falhou: ${r.stderr}`);
  html = readFileSync(r.saida, "utf8");
});
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

/** Abre o HTML como o navegador do Bruno: com localStorage e os scripts da página; o download vira uma lista. */
function abrir(codigo = html, antes?: (janela: JSDOM["window"]) => void) {
  const baixados: { nome: string; blob: Blob }[] = [];
  let ultimoBlob: Blob | null = null;
  const dom = new JSDOM(codigo, {
    url: "http://localhost/amostra.html",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    beforeParse(janela) {
      antes?.(janela);
      janela.URL.createObjectURL = (obj: Blob | MediaSource) => {
        ultimoBlob = obj as Blob;
        return "blob:teste";
      };
      janela.URL.revokeObjectURL = () => {};
      janela.HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        baixados.push({ nome: this.download, blob: ultimoBlob as Blob });
      };
    },
  });
  const { window: janela } = dom;
  const lerBlob = (blob: Blob) =>
    new Promise<string>((ok, falha) => {
      const leitor = new janela.FileReader();
      leitor.onload = () => ok(String(leitor.result));
      leitor.onerror = () => falha(leitor.error);
      leitor.readAsText(blob);
    });
  return {
    janela,
    doc: janela.document,
    /** O que o botão baixou até agora, já lido como texto. */
    async arquivos() {
      return Promise.all(baixados.map(async (b) => ({ nome: b.nome, texto: await lerBlob(b.blob) })));
    },
  };
}
type Pagina = ReturnType<typeof abrir>;

const secao = (p: Pagina, vaga: number) => p.doc.querySelector(`section[data-vaga="${vaga}"]`) as HTMLElement;
function marcar(p: Pagina, s: HTMLElement, campo: string, valor: string) {
  const el = s.querySelector(`input[name="${campo}"][value="${valor}"]`) as HTMLInputElement | null;
  if (!el) throw new Error(`não achei ${campo}=${valor}`);
  el.checked = true;
  el.dispatchEvent(new p.janela.Event("change", { bubbles: true }));
}
function escrever(p: Pagina, el: Element | null, texto: string) {
  if (!el) throw new Error("campo não encontrado");
  (el as HTMLTextAreaElement).value = texto;
  el.dispatchEvent(new p.janela.Event("input", { bubbles: true }));
}
const frase = (s: HTMLElement) => s.querySelector('textarea[name="frase"]');
const lamina = (s: HTMLElement, n: number) => s.querySelector(`textarea[data-lamina="${n}"]`);
const baixar = (p: Pagina) => (p.doc.getElementById("baixar") as HTMLButtonElement).click();
const aviso = (p: Pagina) => p.doc.getElementById("aviso") as HTMLElement;
/** O que a página guardou no navegador, para abrir de novo como se o Bruno tivesse fechado a aba. */
const guardado = (p: Pagina) => Object.fromEntries(Array.from({ length: p.janela.localStorage.length }, (_, i) => p.janela.localStorage.key(i)!).map((k) => [k, p.janela.localStorage.getItem(k)!]));
const reabrir = (p: Pagina, codigo = html) => abrir(codigo, (janela) => Object.entries(guardado(p)).forEach(([k, v]) => janela.localStorage.setItem(k, v)));
async function notasBaixadas(p: Pagina) {
  baixar(p);
  const arquivos = await p.arquivos();
  return arquivos.length ? (JSON.parse(arquivos[arquivos.length - 1].texto).notas as Record<string, unknown>[]) : null;
}

describe("a página da amostra: o arquivo de notas que o Bruno baixa", () => {
  it("passa no arquivoNotasSchema e traz o que ele marcou, com a pasta da amostra", async () => {
    const p = abrir();
    const s1 = secao(p, 1);
    marcar(p, s1, "balde", "postaria");
    marcar(p, s1, "nota", "8");
    escrever(p, frase(s1), "O gancho prende e a causa se entende.");
    escrever(p, lamina(s1, 2), "A causa ficou clara.");
    marcar(p, s1, "ref", "on");
    marcar(p, secao(p, 2), "balde", "jogaria");

    baixar(p);
    const [arquivo] = await p.arquivos();
    expect(arquivo.nome).toBe("notas-pagina-r17-amostra-pagina.json");
    const lido = arquivoNotasSchema.safeParse(JSON.parse(arquivo.texto));
    expect(lido.success, lido.success ? "" : JSON.stringify(lido.error.issues)).toBe(true);
    if (!lido.success) return;

    expect(lido.data.versao).toBe("notas-pagina-v1");
    expect(lido.data.amostra).toBe(AMOSTRA);
    expect(lido.data.quem).toBe("Bruno");
    expect(lido.data.notas).toEqual([
      {
        id: `r17-amostra-pagina-${POST_PETS}`,
        post_id: POST_PETS,
        vaga: 1,
        nicho: "pets",
        formato: "carrossel",
        balde: "postaria",
        nota: 8,
        frase: "O gancho prende e a causa se entende.",
        laminas: [{ n: 2, frase: "A causa ficou clara." }],
        referencia_design: true,
      },
      {
        id: `r17-amostra-pagina-${POST_SAAS}`,
        post_id: POST_SAAS,
        vaga: 2,
        nicho: "saas-b2b",
        formato: "roteiro",
        balde: "jogaria",
        frase: "",
        laminas: [],
        referencia_design: false,
      },
    ]);
  });
});

describe("a página da amostra: o que ele marca", () => {
  it("post com nota, frase ou estrela mas sem balde fica de fora do arquivo, e a página diz quais", async () => {
    const p = abrir();
    marcar(p, secao(p, 1), "balde", "editaria");
    marcar(p, secao(p, 3), "nota", "6");
    escrever(p, frase(secao(p, 3)), "Gostei da capa.");

    expect(aviso(p).hidden).toBe(false);
    expect(aviso(p).textContent).toContain("post 3");
    expect(aviso(p).textContent).not.toContain("post 1");
    expect((await notasBaixadas(p))?.map((n) => n.post_id)).toEqual([POST_PETS]);

    marcar(p, secao(p, 3), "balde", "postaria");
    expect(aviso(p).hidden).toBe(true);
  });

  it("sem nenhum balde, não baixa nada e explica o que falta", async () => {
    const p = abrir();
    escrever(p, frase(secao(p, 1)), "Só uma frase.");
    expect(await notasBaixadas(p)).toBeNull();
    expect(aviso(p).textContent).toContain("Marque o balde de pelo menos um post");
  });

  it("a nota é opcional: dá para tirar, e o arquivo sai sem o campo", async () => {
    const p = abrir();
    const s = secao(p, 1);
    marcar(p, s, "balde", "postaria");
    marcar(p, s, "nota", "9");
    (s.querySelector(".limpar") as HTMLButtonElement).click();
    const [nota] = (await notasBaixadas(p))!;
    expect("nota" in nota).toBe(false);
  });

  it("os campos de texto já param no limite do contrato (LIMITE_FRASE_NOTA)", () => {
    const campos = Array.from(abrir().doc.querySelectorAll("textarea")) as HTMLTextAreaElement[];
    expect(campos.length).toBeGreaterThan(8);
    for (const c of campos) expect(c.maxLength).toBe(LIMITE_FRASE_NOTA);
  });
});

describe("a página da amostra: o progresso fica salvo no navegador", () => {
  it("ao reabrir, os campos voltam e o arquivo sai igual, com o comentário geral", async () => {
    const p = abrir();
    const s1 = secao(p, 1);
    marcar(p, s1, "balde", "postaria");
    marcar(p, s1, "nota", "7");
    escrever(p, frase(s1), "Voltou.");
    escrever(p, lamina(s1, 3), "Final bom.");
    marcar(p, s1, "ref", "on");
    marcar(p, secao(p, 2), "balde", "editaria");
    escrever(p, p.doc.getElementById("geral"), "Rodada boa.");
    const antes = await notasBaixadas(p);

    const q = reabrir(p);
    const s = secao(q, 1);
    expect((s.querySelector('input[name="balde"]:checked') as HTMLInputElement).value).toBe("postaria");
    expect((s.querySelector('input[name="nota"]:checked') as HTMLInputElement).value).toBe("7");
    expect((frase(s) as HTMLTextAreaElement).value).toBe("Voltou.");
    expect((lamina(s, 3) as HTMLTextAreaElement).value).toBe("Final bom.");
    expect((s.querySelector('input[name="ref"]') as HTMLInputElement).checked).toBe(true);
    expect(q.doc.getElementById("prog")!.textContent).toBe("2 de 3 com balde");
    expect(await notasBaixadas(q)).toEqual(antes);
    expect(JSON.parse((await q.arquivos())[0].texto).geral).toBe("Rodada boa.");
  });

  it("sem localStorage (navegação bloqueada), a página continua funcionando", async () => {
    const p = abrir(html, (janela) =>
      Object.defineProperty(janela, "localStorage", {
        get() {
          throw new janela.DOMException("bloqueado", "SecurityError");
        },
      }),
    );
    marcar(p, secao(p, 1), "balde", "jogaria");
    expect((await notasBaixadas(p))?.length).toBe(1);
  });
});

describe("a página da amostra: uma frase por lâmina (ou por fala do roteiro)", () => {
  it("com arte, o campo fica embaixo de cada imagem, com o número da lâmina", () => {
    const p = abrir();
    const campos = Array.from(secao(p, 1).querySelectorAll("figure textarea[data-lamina]")).map((t) => (t as HTMLElement).dataset.lamina);
    expect(campos).toEqual(["1", "2", "3"]);
  });

  it("sem arte, o campo fica em cada fala do roteiro e em cada lâmina do texto; campo em branco não vai ao arquivo", async () => {
    const p = abrir();
    expect(secao(p, 2).querySelectorAll("li textarea[data-lamina]").length).toBe(2);
    expect(secao(p, 3).querySelectorAll("li textarea[data-lamina]").length).toBe(2);
    marcar(p, secao(p, 2), "balde", "editaria");
    escrever(p, lamina(secao(p, 2), 2), "A segunda fala arrasta.");
    escrever(p, lamina(secao(p, 2), 1), "   ");
    const [nota] = (await notasBaixadas(p))!;
    expect(nota.laminas).toEqual([{ n: 2, frase: "A segunda fala arrasta." }]);
  });
});

describe("a página da amostra: mantém o que a da R16 mostrava", () => {
  it("artes, texto com a lâmina da causa, legenda, roteiro, origem do caso e etiquetas", () => {
    const { doc } = abrir();
    const post = (id: string) => doc.querySelector(`section[data-id="${id}"]`)!;

    const pets = post(POST_PETS);
    expect(pets.querySelectorAll(".artes img").length).toBe(3);
    expect(pets.querySelector(".causa")?.textContent).toBe("a causa");
    expect(pets.textContent).toContain("A causa era o tamanho do grupo");
    expect(pets.textContent).toContain("Cada cachorro tem um ritmo.");
    expect(pets.querySelector(".orig")?.textContent).toContain("pets-m9");
    expect(pets.querySelector(".orig")?.textContent).toContain("O grupo grande demais estressava os cães mais novos.");
    expect(pets.querySelector("h2")?.textContent).toContain("cena do grupo em meme");

    const saas = post(POST_SAAS);
    expect(saas.textContent).toContain("Gancho: A tarde que sumia todo mês");
    expect(saas.textContent).toContain("tela: painel com números");
    expect(saas.querySelector(".orig")?.textContent).toContain("nenhum caso da memória");
    expect(saas.textContent).toContain("sem arte");

    const fitness = post(POST_FITNESS);
    expect(fitness.querySelector("h2")?.textContent).toContain("fio de prints");
    expect(fitness.textContent).toContain("Agora até a cadeira da sala parece mais perto.");
  });

  it("o texto escondido de cada campo de lâmina fica preso ao campo (solto, ele estica a página no celular)", () => {
    const p = abrir();
    const rotulo = secao(p, 1).querySelector(".campo-lamina")!;
    expect(p.janela.getComputedStyle(rotulo).position).toBe("relative");
  });

  it("as imagens declaram o tamanho do arquivo (a página não pula quando elas carregam)", () => {
    const imagens = Array.from(abrir().doc.querySelectorAll(`section[data-id="${POST_PETS}"] .artes img`));
    expect(imagens.length).toBe(3);
    for (const img of imagens) {
      expect(img.getAttribute("width")).toBe("1");
      expect(img.getAttribute("height")).toBe("1");
    }
  });

  it("texto com sinais de HTML aparece como texto, sem virar marcação", () => {
    const dir = copiarAmostra((d) => {
      const f = path.join(d, "pautas/pets.json");
      const j = JSON.parse(readFileSync(f, "utf8"));
      j.analise.posts[0].slides[0].texto = 'R$ 5 < R$ 10 & <b>forte</b> "aspas"';
      writeFileSync(f, JSON.stringify(j));
    });
    const r = gerarPagina([], path.join(dir, "pagina.html"), dir);
    expect(r.status, r.stderr).toBe(0);
    const { doc } = abrir(readFileSync(r.saida, "utf8"));
    const item = secao({ doc } as Pagina, 1).querySelector(".lam li")!;
    expect(item.textContent).toContain('R$ 5 < R$ 10 & <b>forte</b> "aspas"');
    expect(item.querySelectorAll("b").length).toBe(1);
  });

  it("as imagens saem com o caminho certo em relação ao HTML, onde ele ficar", () => {
    const dir = copiarAmostra();
    const r = gerarPagina([], path.join(dir, "amostra.html"), dir);
    expect(r.status, r.stderr).toBe(0);
    const { doc } = abrir(readFileSync(r.saida, "utf8"));
    const src = (secao({ doc } as Pagina, 1).querySelector(".artes img") as HTMLImageElement).getAttribute("src")!;
    expect(src).toBe("artes/r17-81da900329-s1.png");
    expect(existsSync(path.join(dir, src))).toBe(true);
  });

  it("com --anterior, a amostra anterior fica recolhida embaixo do post pareado", () => {
    const anterior = copiarAmostra((d) => {
      for (const n of [1, 2, 3]) renameSync(path.join(d, `artes/r17-81da900329-s${n}.png`), path.join(d, `artes/r16-81da900329-s${n}.png`));
    });
    const dir = copiarAmostra((d) => writeFileSync(path.join(d, "pares.json"), JSON.stringify([["r16-81da900329", POST_PETS]])));
    const r = gerarPagina(["--anterior", anterior], path.join(dir, "pagina.html"), dir);
    expect(r.status, r.stderr).toBe(0);
    const { doc } = abrir(readFileSync(r.saida, "utf8"));
    const recolhido = secao({ doc } as Pagina, 1).querySelector("details");
    expect(recolhido?.querySelector("summary")?.textContent).toBe("Ver a amostra anterior");
    expect(recolhido?.querySelectorAll("img").length).toBe(3);
    expect(secao({ doc } as Pagina, 2).querySelector("details")).toBeNull();
  });

  it("com referências por forma, o post que ele aprovou na mesma forma aparece recolhido", () => {
    const refs = path.join(pasta, "refs.json");
    writeFileSync(
      refs,
      JSON.stringify({ cena_do_grupo_meme: { referencias: [{ cartao: 12, perfil: "perfilx", balde: "postaria", frase_do_bruno: "bom", laminas: [path.join(RAIZ, AMOSTRA, "artes/r17-81da900329-s1.png")] }] } }),
    );
    const r = gerarPagina(["--referencias", refs], path.join(pasta, "com-refs.html"));
    expect(r.status, r.stderr).toBe(0);
    const { doc } = abrir(readFileSync(r.saida, "utf8"));
    expect(secao({ doc } as Pagina, 1).querySelector("details summary")?.textContent).toBe("Ver o post que você aprovou nesta forma");
    expect(secao({ doc } as Pagina, 1).querySelector("details")?.textContent).toContain("«bom»");
    expect(secao({ doc } as Pagina, 2).querySelector("details")).toBeNull();
  });
});
