// Rodada 22: o resolvedor de logos (cache → Simple Icons → Wikidata/Commons → favicon, conferido pela visão; sem achar, só o nome). Rede, visão e arquivos são falsos.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { resolverLogo, resolverLogos, slugDaMarca, type DependenciasDeLogo } from "@/lib/video/broll/logos";

const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>');
const PNG = Buffer.alloc(2000, 7);
const visao = (resp: unknown): LLM => ({ nome: "falso", gerar: async () => "", gerarComAnexos: async () => JSON.stringify(resp) });
const deps = (rotas: Record<string, { status?: number; tipo: string; corpo: Buffer | string }>, v: LLM | null, cache: Record<string, { bytes: Buffer; mime: string }> = {}): DependenciasDeLogo & { gravados: string[]; chamadas: string[] } => {
  const gravados: string[] = [];
  const chamadas: string[] = [];
  return {
    gravados, chamadas, visao: v,
    buscar: async (url) => {
      chamadas.push(url);
      const k = Object.keys(rotas).find((r) => url.includes(r));
      if (!k) return { status: 404, contentType: "text/plain", bytes: Buffer.from("") };
      const r = rotas[k];
      return { status: r.status ?? 200, contentType: r.tipo, bytes: Buffer.isBuffer(r.corpo) ? r.corpo : Buffer.from(r.corpo) };
    },
    lerCache: (s) => cache[s] ?? null,
    gravarCache: (s) => void gravados.push(s),
    paraPng: async () => PNG,
  };
};

describe("resolverLogo", () => {
  it("slug da marca", () => { expect(slugDaMarca("Globoplay")).toBe("globoplay"); expect(slugDaMarca("Mercado Livre!")).toBe("mercadolivre"); });
  it("cache primeiro: nem rede nem visão", async () => {
    const d = deps({}, null, { globoplay: { bytes: SVG, mime: "image/svg+xml" } });
    const r = await resolverLogo("Globoplay", d);
    expect(r.logo?.fonte).toBe("cache");
    expect(d.chamadas).toEqual([]);
  });
  it("Simple Icons achou e a visão confirmou: grava no cache e devolve data URI SVG pintado de escuro", async () => {
    const d = deps({ "icons/instagram.svg": { tipo: "image/svg+xml", corpo: SVG } }, visao({ e_a_logo: true, legivel: true, o_que_ve: "logo" }));
    const r = await resolverLogo("Instagram", d);
    expect(r.logo?.fonte).toBe("simple-icons");
    expect(r.logo?.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(Buffer.from(r.logo!.dataUri.split(",")[1], "base64").toString()).toContain('fill="#15151c"');
    expect(d.gravados).toEqual(["instagram"]);
  });
  it("a visão recusa (outra coisa): cai para a próxima fonte e, sem nenhuma, só o nome", async () => {
    const d = deps({ "icons/gnt.svg": { tipo: "image/svg+xml", corpo: SVG } }, visao({ e_a_logo: false, legivel: true, o_que_ve: "um quadrado" }));
    const r = await resolverLogo("GNT", d);
    expect(r.logo).toBeNull();
    expect(r.tentativas[0]).toMatchObject({ fonte: "simple-icons" });
    expect(r.tentativas[0].motivo).toMatch(/visão/);
    expect(d.gravados).toEqual([]);
  });
  it("Simple Icons sem a marca: Wikidata (P154) → arquivo do Commons", async () => {
    const d = deps({
      "wbsearchentities": { tipo: "application/json", corpo: JSON.stringify({ search: [{ id: "Q123" }] }) },
      "wbgetclaims": { tipo: "application/json", corpo: JSON.stringify({ claims: { P154: [{ mainsnak: { datavalue: { value: "Globoplay logo.png" } } }] } }) },
      "Special:FilePath": { tipo: "image/png", corpo: PNG },
    }, visao({ e_a_logo: true, legivel: true, o_que_ve: "logo" }));
    const r = await resolverLogo("Globoplay", d);
    expect(r.logo?.fonte).toBe("wikidata");
    expect(r.tentativas[0]).toMatchObject({ fonte: "simple-icons", motivo: "nao_achou" });
  });
  it("favicon do domínio como último recurso", async () => {
    const d = deps({ "favicons?domain=gnt.com": { tipo: "image/png", corpo: PNG } }, visao({ e_a_logo: true, legivel: true, o_que_ve: "logo" }));
    expect((await resolverLogo("GNT", d)).logo?.fonte).toBe("favicon");
  });
  it("sem visão, nada além do cache é aceito (não confia sem conferir)", async () => {
    const d = deps({ "icons/instagram.svg": { tipo: "image/svg+xml", corpo: SVG } }, null);
    expect((await resolverLogo("Instagram", d)).logo).toBeNull();
  });
  it("svg com script é recusado", async () => {
    const d = deps({ "icons/x.svg": { tipo: "image/svg+xml", corpo: '<svg><script>alert(1)</script></svg>' } }, visao({ e_a_logo: true, legivel: true }));
    expect((await resolverLogo("X", d)).logo).toBeNull();
  });
});

describe("resolverLogos", () => {
  it("resolve cada marca uma vez e põe o logo só nos pedidos de entidade", async () => {
    const d = deps({ "icons/instagram.svg": { tipo: "image/svg+xml", corpo: SVG } }, visao({ e_a_logo: true, legivel: true }));
    const r = await resolverLogos([{ palavra_indice: 1, modelo: "entidade", texto: "Instagram" }, { palavra_indice: 9, modelo: "entidade", texto: "Instagram" }, { palavra_indice: 4, modelo: "palavra_chave", texto: "rotina" }], d);
    expect(r.pedidos[0].logo).toBeTruthy();
    expect(r.pedidos[1].logo).toBe(r.pedidos[0].logo);
    expect(r.pedidos[2].logo).toBeUndefined();
    expect(r.relatorio).toHaveLength(1);
  });
});
