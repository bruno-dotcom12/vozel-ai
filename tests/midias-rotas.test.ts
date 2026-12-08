import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = await vi.hoisted(async () => {
  const { criarMidiasFalsas } = await import("./helpers/midias-falsa");
  const falsa = criarMidiasFalsas();
  // Visão de mentira: responde conforme o que o teste pôs em `leitura`, e guarda o prompt e quantas imagens vieram.
  const visao = {
    leitura: {} as Record<string, unknown>,
    chamadas: [] as { prompt: string; imagens: number }[],
  };
  const llm = {
    nome: "claude:haiku-falso",
    gerar: vi.fn(async () => "{}"),
    gerarComAnexos: vi.fn(async (_s: string, prompt: string, anexos: unknown[]) => {
      visao.chamadas.push({ prompt, imagens: anexos.length });
      return JSON.stringify({
        area_util: null, pessoas: "desconhecido", comparacao: anexos.length > 2 ? { veredito: "mesma", confianca: "alta", motivo: "traços iguais" } : null, quantas_pessoas: 1,
        ambiente: "estúdio", marca_visivel: false, clima: "alegre", descricao: "Retrato de uma mulher sorrindo.",
        rosto: { x: 0.3, y: 0.08, w: 0.4, h: 0.3 }, foco: { x: 0.5, y: 0.23 }, serve_para: ["capa", "citacao"], qualidade: 4,
        texto_na_imagem: null, ideia_de_post: "Apresentar quem está por trás da marca.", ...visao.leitura,
      });
    }),
  };
  return { ...falsa, llm, visao, llmLigado: { valor: true } };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage })) }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => (db.llmLigado.valor ? db.llm : null),
}));
// Embedding de mentira: saco de palavras em 1024 posições, para "combina" ter sentido sem a Voyage.
vi.mock("@/lib/memoria/embeddings", async (original) => {
  const vetor = (t: string) => {
    const v = new Array(1024).fill(0.001);
    for (const p of t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 3))
      v[[...p].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1024, 7)] += 1;
    return v;
  };
  return {
    ...(await original<typeof import("@/lib/memoria/embeddings")>()),
    provedorEmbeddings: () => ({ nome: "voyage", modelo: "falso", embeddar: async () => null }),
    gerarEmbeddings: vi.fn(async (textos: string[]) => textos.map(vetor)),
  };
});

import { GET, POST } from "@/app/api/conta/midias/route";
import { DELETE, GET as GET_ID, PATCH } from "@/app/api/conta/midias/[id]/route";
import { GET as ARQUIVO } from "@/app/api/conta/midias/[id]/arquivo/route";
import { POST as ENVIO } from "@/app/api/conta/midias/envio/route";
import { dataUriDaMidia, midiasDoMotor } from "@/lib/midias";
import { ENV_CONTA } from "./helpers/conta-falsa";

const ORIGEM = "https://example.test";
/** Folga das esperas: a análise (sharp, grade, visão falsa) roda em segundo plano e demora com a máquina ocupada. */
const ESPERA = { timeout: 10_000 };
const PASTA_FOTOS = path.join(process.cwd(), "validacao/fotos-founder");
const fotosReais = existsSync(PASTA_FOTOS) ? readdirSync(PASTA_FOTOS).filter((f) => /\.(png|jpe?g)$/i.test(f)).map((f) => path.join(PASTA_FOTOS, f)) : [];

async function foto(cor = "#3366aa", w = 800, h = 1000): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 3, background: cor } }).png().toBuffer();
}
async function postFotos(arquivos: { nome: string; bytes: Uint8Array; tipo?: string }[]) {
  const form = new FormData();
  for (const a of arquivos) form.append("arquivos", new File([a.bytes as BlobPart], a.nome, { type: a.tipo ?? "image/png" }));
  const corpo = new Response(form);
  return POST(new Request(`${ORIGEM}/api/conta/midias`, {
    method: "POST", headers: { origin: ORIGEM, "content-type": corpo.headers.get("content-type")! }, body: await corpo.arrayBuffer(),
  }));
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (url: string, metodo: string, corpo: unknown) =>
  new Request(`${ORIGEM}${url}`, { method: metodo, headers: { origin: ORIGEM, "content-type": "application/json" }, body: JSON.stringify(corpo) });
async function analisadas(n: number) {
  await vi.waitFor(() => expect([...db.estado.midias.values()].filter((m) => m.status !== "pendente")).toHaveLength(n), ESPERA);
}

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.llmLigado.valor = true;
  db.visao.leitura = {};
  db.visao.chamadas.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/conta/midias", () => {
  it("várias fotos de uma vez: JPEG no bucket privado, pendentes, analisadas em segundo plano com embedding", async () => {
    const res = await postFotos([{ nome: "a.png", bytes: await foto("#112233") }, { nome: "b.png", bytes: await foto("#445566") }]);
    expect(res.status).toBe(201);
    const corpo = await res.json();
    expect(corpo.midias).toHaveLength(2);
    expect(corpo.recusadas).toEqual([]);
    expect(corpo.midias[0].url).toMatch(/^https:\/\/exemplo\.supabase\.co\/storage\/v1\/object\/sign\/founders\/midias\//);
    for (const c of db.estado.arquivos.keys()) expect(c).toMatch(new RegExp(`^midias/${db.WORKSPACE}/[0-9a-f-]{36}\\.jpg$`));
    await analisadas(2);
    const m = [...db.estado.midias.values()][0];
    expect(m.status).toBe("analisada");
    expect((m.analise as { pessoas: string }).pessoas).toBe("desconhecido");
    expect(m.embedding).toHaveLength(1024);
    expect(db.visao.chamadas.every((c) => c.imagens === 2)).toBe(true); // a foto limpa e a com grade
  });

  it("repetida volta a mesma; arquivo que não é imagem vira recusa sem derrubar o resto", async () => {
    const a = await foto("#abcdef");
    await postFotos([{ nome: "a.png", bytes: a }]);
    const res = await postFotos([{ nome: "de-novo.png", bytes: a }, { nome: "nota.txt", bytes: new TextEncoder().encode("oi, isto é texto"), tipo: "text/plain" }]);
    const corpo = await res.json();
    expect(corpo.midias).toHaveLength(1);
    expect(db.estado.midias.size).toBe(1);
    expect(corpo.recusadas).toEqual([{ nome: "nota.txt", codigo: "formato", motivo: expect.stringContaining("JPEG") }]);
    expect(db.estado.arquivos.size).toBe(1);
  });

  it("sem visão ligada, a mídia fica com erro e a tela sabe o motivo", async () => {
    db.llmLigado.valor = false;
    await postFotos([{ nome: "a.png", bytes: await foto() }]);
    await analisadas(1);
    const id = [...db.estado.midias.keys()][0];
    const r = await (await GET_ID(new Request(`${ORIGEM}/api/conta/midias/${id}`), ctx(id))).json();
    expect(r.midia).toMatchObject({ status: "erro", erro: "analise_indisponivel" });
  });

  it("captura de tela: o original fica intacto, o recorte vai à parte e reanalisar nunca recorta duas vezes", async () => {
    db.visao.leitura = { area_util: { x: 0, y: 0.1, w: 1, h: 0.8 } };
    await postFotos([{ nome: "print.png", bytes: await foto("#777777", 600, 1200) }]);
    await analisadas(1);
    const [id] = [...db.estado.midias.keys()];
    const m = db.estado.midias.get(id)!;
    const caminho = String(m.caminho);
    const recorte = caminho.replace(/\.jpg$/, ".recorte.jpg");
    expect((await sharp(db.estado.arquivos.get(caminho)!).metadata()).height).toBe(1200);
    expect((await sharp(db.estado.arquivos.get(recorte)!).metadata()).height).toBe(m.altura);
    expect(m.altura).toBeLessThan(1200 * 0.8);
    const alturaDoRecorte = m.altura;
    // Outra foto marcada "sou eu" reanalisa esta: o recorte sai de novo do original, com a mesma altura.
    await postFotos([{ nome: "eu.png", bytes: await foto("#123456") }]);
    await analisadas(2);
    const eu = [...db.estado.midias.keys()].find((k) => k !== id)!;
    db.visao.chamadas.length = 0;
    await PATCH(json(`/api/conta/midias/${eu}`, "PATCH", { marcacao: "founder" }), ctx(eu));
    await vi.waitFor(() => expect(db.visao.chamadas).toHaveLength(1), ESPERA);
    await vi.waitFor(() => expect((db.estado.midias.get(id)!.analise as { referencias?: string[] }).referencias).toEqual([eu]), ESPERA);
    expect(db.estado.midias.get(id)!.altura).toBe(alturaDoRecorte);
    expect((await sharp(db.estado.arquivos.get(caminho)!).metadata()).height).toBe(1200);
    // A tela e o desenho recebem o recorte; apagar leva os dois arquivos.
    const lista = await (await GET(new Request(`${ORIGEM}/api/conta/midias`))).json();
    expect(lista.midias.find((x: { id: string }) => x.id === id).url).toContain(".recorte.jpg");
    await DELETE(json(`/api/conta/midias/${id}`, "DELETE", {}), ctx(id));
    expect(db.estado.arquivos.has(caminho) || db.estado.arquivos.has(recorte)).toBe(false);
  });

  it("recusa sem origem, sem sessão, formato errado e mais de 10 fotos", async () => {
    expect((await POST(new Request(`${ORIGEM}/api/conta/midias`, { method: "POST", headers: { origin: "https://outro.test", "content-type": "multipart/form-data; boundary=x" }, body: "x" }))).status).toBe(403);
    expect((await POST(json("/api/conta/midias", "POST", "texto"))).status).toBe(400);
    expect((await POST(new Request(`${ORIGEM}/api/conta/midias`, { method: "POST", headers: { origin: ORIGEM, "content-type": "text/plain" }, body: "x" }))).status).toBe(415);
    const onze = await Promise.all(Array.from({ length: 11 }, (_, i) => foto(`#0000${String(i).padStart(2, "0")}`, 220, 220)));
    expect((await postFotos(onze.map((b, i) => ({ nome: `${i}.png`, bytes: b })))).status).toBe(400);
    db.estado.user = null;
    expect((await GET(new Request(`${ORIGEM}/api/conta/midias`))).status).toBe(401);
  });

  it("a mesma foto reduzida no navegador volta como 'já estava' e não paga outra análise", async () => {
    const original = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#dddddd" } })
      .composite([{ input: Buffer.from('<svg width="900" height="1200"><rect x="80" y="100" width="300" height="500" fill="#c0392b"/><circle cx="600" cy="900" r="180" fill="#222"/></svg>') }])
      .png().toBuffer();
    await postFotos([{ nome: "foto.png", bytes: original }]);
    await analisadas(1);
    db.visao.chamadas.length = 0;
    const reduzida = await sharp(original).resize({ width: 450 }).jpeg({ quality: 72 }).toBuffer();
    const r = await (await postFotos([{ nome: "foto-reduzida.jpg", bytes: reduzida, tipo: "image/jpeg" }])).json();
    expect(r.midias).toHaveLength(1);
    expect(r.midias[0]).toMatchObject({ id: [...db.estado.midias.keys()][0], repetida: true });
    expect(db.estado.midias.size).toBe(1);
    await new Promise((res) => setTimeout(res, 50));
    expect(db.visao.chamadas).toHaveLength(0);
  });

  it("mídia antiga sem dhash ganha o dhash no próximo envio e também é reconhecida", async () => {
    const a = await foto("#445566");
    await postFotos([{ nome: "a.png", bytes: a }]);
    const [id] = [...db.estado.midias.keys()];
    db.estado.midias.get(id)!.dhash = null;
    const r = await (await postFotos([{ nome: "a.jpg", bytes: await sharp(a).jpeg({ quality: 60 }).toBuffer(), tipo: "image/jpeg" }])).json();
    expect(db.estado.midias.get(id)!.dhash).toMatch(/^[0-9a-f]{16}$/);
    expect(r.midias[0]).toMatchObject({ id, repetida: true });
  });

  it("limite por hora vira recusa com código", async () => {
    db.estado.limiteHora = 1;
    const r = await (await postFotos([{ nome: "a.png", bytes: await foto("#010101") }, { nome: "b.png", bytes: await foto("#f0e0d0") }])).json();
    expect(r.midias).toHaveLength(1);
    expect(r.recusadas[0].codigo).toBe("limite_midias");
  });

  it("envio direto ao bucket (arquivo grande): link de envio e depois conversão, com o cru apagado", async () => {
    const r = await (await ENVIO(json("/api/conta/midias/envio", "POST", { nome: "grande.heic", tipo: "image/png", bytes: 9_000_000 }))).json();
    expect(r.url_envio).toContain(`midias/${db.WORKSPACE}/envio/${r.id}`);
    db.estado.arquivos.set(`midias/${db.WORKSPACE}/envio/${r.id}`, await foto("#fafafa"));
    const res = await POST(json("/api/conta/midias", "POST", { envios: [r.id] }));
    expect(res.status).toBe(201);
    expect((await res.json()).midias).toHaveLength(1);
    expect(db.estado.arquivos.has(`midias/${db.WORKSPACE}/envio/${r.id}`)).toBe(false);
    expect((await ENVIO(json("/api/conta/midias/envio", "POST", { nome: "x.gif", tipo: "image/gif", bytes: 10 }))).status).toBe(415);
    expect((await ENVIO(json("/api/conta/midias/envio", "POST", { nome: "x.jpg", tipo: "image/jpeg", bytes: 16_000_000 }))).status).toBe(400);
  });

  it("links de envio têm limite por hora e os crus com mais de 1 h são apagados no próximo envio", async () => {
    const velho = `midias/${db.WORKSPACE}/envio/aaaaaaaa-aaaa-4aaa-8aaa-00000000abcd`;
    const novo = `midias/${db.WORKSPACE}/envio/aaaaaaaa-aaaa-4aaa-8aaa-00000000abce`;
    db.estado.arquivos.set(velho, Buffer.from("cru"));
    db.estado.criadoEm.set(velho, new Date(Date.now() - 2 * 3600_000).toISOString());
    db.estado.arquivos.set(novo, Buffer.from("cru"));
    db.estado.criadoEm.set(novo, new Date(Date.now() - 10 * 60_000).toISOString());
    const pedir = () => ENVIO(json("/api/conta/midias/envio", "POST", { nome: "f.jpg", tipo: "image/jpeg", bytes: 5_000_000 }));
    expect((await pedir()).status).toBe(200);
    expect(db.estado.arquivos.has(velho)).toBe(false);
    expect(db.estado.arquivos.has(novo)).toBe(true);
    for (let i = 1; i < 40; i++) expect((await pedir()).status).toBe(200);
    const r = await pedir();
    expect(r.status).toBe(429);
    expect((await r.json()).codigo).toBe("rate_limited");
  });
});

describe("lista, marcação, arquivo e apagar", () => {
  async function tres() {
    await postFotos([{ nome: "a.png", bytes: await foto("#101010") }, { nome: "b.png", bytes: await foto("#202020") }, { nome: "c.png", bytes: await foto("#303030") }]);
    await analisadas(3);
    return [...db.estado.midias.keys()];
  }

  it("painel Fotos: foto com marca de outra empresa por último; pessoas já com a marcação", async () => {
    const [a, b] = await tres();
    Object.assign(db.estado.midias.get(a)!, { analise: { ...(db.estado.midias.get(a)!.analise as object), marcas: ["NOZ"], marca_outra: "NOZ" }, criado_em: new Date(Date.now() + 60_000).toISOString() });
    db.estado.midias.get(b)!.marcacao = "founder";
    const r = await (await GET(new Request(`${ORIGEM}/api/conta/midias?usaveis=1`))).json();
    expect(r.midias.at(-1).id).toBe(a);
    expect(r.midias.find((m: { id: string }) => m.id === b).pessoas).toBe("founder");
    const p = await (await GET(new Request(`${ORIGEM}/api/conta/midias?usaveis=1&para=${encodeURIComponent("Retrato de uma mulher sorrindo")}`))).json();
    expect(p.midias.at(-1).id).toBe(a);
  });

  it("análise antiga: foto com marca de fora cuja ideia cita a conta perde a ideia na leitura e no banco", async () => {
    const [a, b] = await tres();
    db.estado.contexto = { contexto_empresa: { empresa: "metodo-claro.com" } };
    const ideia = "Dia de trabalho na Método Claro: rotina descontraída.";
    Object.assign(db.estado.midias.get(a)!, { analise: { ...(db.estado.midias.get(a)!.analise as object), marcas: ["entre NOZ"], marca_outra: "entre NOZ", ideia_de_post: ideia } });
    Object.assign(db.estado.midias.get(b)!, { analise: { ...(db.estado.midias.get(b)!.analise as object), ideia_de_post: ideia } });
    const r = await (await GET(new Request(`${ORIGEM}/api/conta/midias`))).json();
    expect(r.midias.find((m: { id: string }) => m.id === a).analise.ideia_de_post).toBe("");
    expect((db.estado.midias.get(a)!.analise as { ideia_de_post: string }).ideia_de_post).toBe("");
    // Sem marca de fora, a mesma ideia fica.
    expect(r.midias.find((m: { id: string }) => m.id === b).analise.ideia_de_post).toBe(ideia);
  });

  it("?para= ordena pelo que combina e devolve combina", async () => {
    await tres();
    const [id] = [...db.estado.midias.keys()];
    const m = db.estado.midias.get(id)!;
    m.analise = { ...(m.analise as object), descricao: "Palestra num evento lotado com crachá" };
    m.embedding = (await (await import("@/lib/memoria/embeddings")).gerarEmbeddings(["Palestra num evento lotado com crachá"], "documento"))![0];
    const r = await (await GET(new Request(`${ORIGEM}/api/conta/midias?para=${encodeURIComponent("Palestra no evento de ontem")}`))).json();
    expect(r.midias[0].id).toBe(id);
    expect(r.midias[0].combina).toBeGreaterThan(r.midias[1].combina);
    expect((await GET(new Request(`${ORIGEM}/api/conta/midias?x=1`))).status).toBe(400);
  });

  it("a primeira foto marcada como 'sou eu' reanalisa as outras com ela de referência", async () => {
    const [a] = await tres();
    db.visao.chamadas.length = 0;
    const res = await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao: "founder" }), ctx(a));
    expect((await res.json()).midia.marcacao).toBe("founder");
    await vi.waitFor(() => expect(db.visao.chamadas).toHaveLength(2), ESPERA);
    expect(db.visao.chamadas.every((c) => c.imagens === 3 && /FOTOS DE REFERÊNCIA/.test(c.prompt))).toBe(true);
    await vi.waitFor(() => expect([...db.estado.midias.values()].filter((m) => (m.analise as { pessoas: string }).pessoas === "founder")).toHaveLength(2), ESPERA);
    expect((await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao: "chefe" }), ctx(a))).status).toBe(400);
  });

  it("reanálise só das fotos enviadas: a do site não recebe referência nem vira founder", async () => {
    const [a, b] = await tres();
    Object.assign(db.estado.midias.get(b)!, { origem: "site" });
    db.visao.chamadas.length = 0;
    await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao: "founder" }), ctx(a));
    await vi.waitFor(() => expect(db.visao.chamadas).toHaveLength(1), ESPERA);
    await new Promise((r) => setTimeout(r, 50));
    expect(db.visao.chamadas).toHaveLength(1);
    expect((db.estado.midias.get(b)!.analise as { pessoas: string }).pessoas).toBe("desconhecido");
  });

  it("confiança média na comparação não vira founder", async () => {
    const [a] = await tres();
    db.visao.leitura = { comparacao: { veredito: "mesma", confianca: "media" } };
    db.visao.chamadas.length = 0;
    await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao: "founder" }), ctx(a));
    await vi.waitFor(() => expect([...db.estado.midias.values()].filter((m) => (m.analise as { referencias?: string[] }).referencias?.includes(a))).toHaveLength(2), ESPERA);
    expect([...db.estado.midias.values()].filter((m) => (m.analise as { pessoas: string }).pessoas === "founder")).toHaveLength(0);
  });

  it("marca de outra empresa: a pessoa libera ou volta a evitar pela rota; foto sem marca de fora recusa", async () => {
    const [a, b] = await tres();
    const m = db.estado.midias.get(a)!;
    m.analise = { ...(m.analise as object), marcas: ["NOZ"], marca_outra: "NOZ" };
    const liberar = await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { usar_marca: true }), ctx(a));
    expect(liberar.status).toBe(200);
    expect((await liberar.json()).midia.analise).toMatchObject({ marca_outra: "NOZ", marca_liberada: true });
    const evitar = await (await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { usar_marca: false }), ctx(a))).json();
    expect(evitar.midia.analise.marca_liberada).toBeUndefined();
    expect((await PATCH(json(`/api/conta/midias/${b}`, "PATCH", { usar_marca: true }), ctx(b))).status).toBe(409);
    expect((await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { usar_marca: true, marcacao: null }), ctx(a))).status).toBe(400);
  });

  it("alternar a marcação não paga a reanálise de novo com a mesma referência", async () => {
    db.visao.leitura = { comparacao: { veredito: "outra", confianca: "alta" } };
    const [a] = await tres();
    await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao: "founder" }), ctx(a));
    await vi.waitFor(() => expect([...db.estado.midias.values()].filter((m) => (m.analise as { referencias?: string[] }).referencias?.includes(a))).toHaveLength(2), ESPERA);
    db.visao.chamadas.length = 0;
    for (const marcacao of [null, "founder", null, "founder"]) await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao }), ctx(a));
    await new Promise((r) => setTimeout(r, 50));
    expect(db.visao.chamadas).toHaveLength(0);
  });

  it("sem limite de IA sobrando, a marcação vale e a reanálise fica para depois", async () => {
    const [a] = await tres();
    const { createHmac } = await import("node:crypto");
    const hash = createHmac("sha256", ENV_CONTA.FREQUENCY_HMAC_KEY).update(`provider:${db.WORKSPACE}`).digest("hex");
    db.estado.frequencia.set(`provider:${hash}`, 30);
    db.visao.chamadas.length = 0;
    const res = await PATCH(json(`/api/conta/midias/${a}`, "PATCH", { marcacao: "founder" }), ctx(a));
    expect(res.status).toBe(200);
    expect((await res.json()).midia.marcacao).toBe("founder");
    await new Promise((r) => setTimeout(r, 50));
    expect(db.visao.chamadas).toHaveLength(0);
  });

  it("arquivo redireciona para o link assinado; apagar tira a linha e o arquivo", async () => {
    const [a] = await tres();
    const r = await ARQUIVO(new Request(`${ORIGEM}/api/conta/midias/${a}/arquivo`), ctx(a));
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toMatch(/\/sign\/founders\/midias\/.*s=600/);
    const caminho = String(db.estado.midias.get(a)!.caminho);
    expect((await DELETE(json(`/api/conta/midias/${a}`, "DELETE", {}), ctx(a))).status).toBe(200);
    expect(db.estado.midias.has(a)).toBe(false);
    expect(db.estado.arquivos.has(caminho)).toBe(false);
    expect((await GET_ID(new Request(`${ORIGEM}/api/conta/midias/${a}`), ctx(a))).status).toBe(404);
  });

  it("dataUriDaMidia devolve o JPEG reduzido, com rosto e foco, só do dono", async () => {
    const [a] = await tres();
    const scope = { userId: db.USER, workspaceId: db.WORKSPACE };
    const d = await dataUriDaMidia(scope, a, { lado: 512 });
    expect(d!.uri).toMatch(/^data:image\/jpeg;base64,/);
    expect(Math.max(d!.largura, d!.altura)).toBe(512);
    expect(d!.rosto).toEqual({ x: 0.3, y: 0.08, w: 0.4, h: 0.3 });
    expect(await dataUriDaMidia(scope, "aaaaaaaa-aaaa-4aaa-8aaa-999999999999")).toBeNull();
  });
});

describe("ponte com o motor", () => {
  it("carrega as usáveis e escolhe pela similaridade, sem repetir, e marca as usadas", async () => {
    await postFotos([{ nome: "a.png", bytes: await foto("#111111") }, { nome: "b.png", bytes: await foto("#222222") }]);
    await analisadas(2);
    const [a, b] = [...db.estado.midias.keys()];
    const emb = (await import("@/lib/memoria/embeddings")).gerarEmbeddings;
    Object.assign(db.estado.midias.get(a)!, { marcacao: "founder", embedding: (await emb(["founder segurando caneca da marca no escritório"], "documento"))![0] });
    Object.assign(db.estado.midias.get(b)!, { embedding: (await emb(["palco de evento com plateia e crachá"], "documento"))![0] });
    const scope = { userId: db.USER, workspaceId: db.WORKSPACE };
    const ponte = midiasDoMotor(scope);
    const { todas, contexto } = await ponte.carregar();
    expect(contexto.map((m) => m.id)[0]).toBe(a);
    expect(contexto[0].pessoas).toBe("founder");
    const escolha = await ponte.escolher([
      { id: "p1", template: "capa-gancho", trilho: "founder", gancho: "Minha caneca da marca no escritório todo dia", slides: [] },
      { id: "p2", template: "citacao", trilho: "empresa", gancho: "O que aprendi no palco do evento com a plateia", slides: [] },
      { id: "p3", template: "lista", trilho: "founder", gancho: "caneca caneca caneca", slides: [] },
    ], todas, new Set(contexto.map((m) => m.id)));
    expect(escolha.get("p1")).toBe(a);
    expect(escolha.get("p2")).toBe(b);
    expect(escolha.has("p3")).toBe(false);
    await ponte.marcarUsadas([...escolha.values()]);
    expect(db.estado.midias.get(a)!.usada_em).toBe(1);
  });

  it.skipIf(!fotosReais.length)("as 3 fotos reais do founder entram, analisam e viram candidatas à capa", async () => {
    const res = await postFotos(fotosReais.map((f) => ({ nome: path.basename(f), bytes: readFileSync(f) })));
    const corpo = await res.json();
    expect(corpo.recusadas).toEqual([]);
    expect(corpo.midias).toHaveLength(fotosReais.length);
    await analisadas(fotosReais.length);
    const { contexto } = await midiasDoMotor({ userId: db.USER, workspaceId: db.WORKSPACE }).carregar();
    expect(contexto).toHaveLength(fotosReais.length);
  });
});
