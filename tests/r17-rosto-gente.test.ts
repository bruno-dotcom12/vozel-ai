// Rodada 17, Frente C (Lente): genteDaConta confere o rosto que o engine gravou no post, com a biblioteca e o consentimento
// da conta, e a rota repassa o que o post traz. Pedido do post: rosto_midia_id, rosto_fecho_midia_id, pedido_rosto.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Midia } from "@/lib/midias/contrato";
import { doPayload, payloadSchema } from "@/lib/render/payload";

const estado = vi.hoisted(() => ({ midias: [] as unknown[], consentimento: true, preferencia: undefined as string | undefined }));

vi.mock("@/lib/workspace/contexto", () => ({ carregarContexto: async () => ({ dados: estado.preferencia ? { quem_aparece: estado.preferencia } : {} }) }));
vi.mock("@/lib/midias", async (orig) => ({ ...(await orig<typeof import("@/lib/midias")>()), listarMidias: async () => estado.midias }));
vi.mock("@/lib/rosto", async (orig) => ({ ...(await orig<typeof import("@/lib/rosto")>()), consentimentoDoRosto: async () => estado.consentimento }));

import { fotosDoFounder, genteDaConta } from "@/lib/imagem/gente";

const scope = { userId: "u1", workspaceId: "00000000-0000-4000-8000-0000000000aa" } as never;
let n = 0;
function midia(extra: Partial<Midia> = {}): Midia {
  const id = `00000000-0000-4000-8000-${String(700 + ++n).padStart(12, "0")}`;
  return {
    id, origem: "upload", url: null, largura: 1200, altura: 1600, status: "analisada", erro: null, marcacao: "founder", pessoas: "founder", usada_em: 0, criado_em: "2026-10-06T00:00:00Z",
    analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.25 }, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
    ...extra,
  } as Midia;
}
const post = (extra: object = {}) => ({ template: "capa-gancho", trilho: "founder" as const, gancho: "Todo dono adia esta conversa", ...extra });

beforeEach(() => {
  Object.assign(estado, { midias: [], consentimento: true, preferencia: undefined });
  vi.stubEnv("ROSTO_NA_CAPA", "1"); // o padrão é desligado (banca cega da R17); estes testes valem para a chave ligada
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("genteDaConta com o rosto do post", () => {
  it("devolve o rosto conferido da capa e da chamada final, e a preferência da conta", async () => {
    const [a, b] = [midia(), midia()];
    estado.midias = [a, b];
    estado.preferencia = "eu";
    const g = await genteDaConta(scope, { post: post({ rosto_midia_id: a.id, rosto_fecho_midia_id: b.id }) });
    expect(g.preferencia).toBe("eu");
    expect(g.rostoDoPost).toEqual({ capa: { src: `midia:${a.id}` }, fecho: { src: `midia:${b.id}` } });
  });

  it("sem os campos no post, não há rostoDoPost (a regra nova não liga)", async () => {
    estado.midias = [midia()];
    expect((await genteDaConta(scope, { post: post() })).rostoDoPost).toBeUndefined();
    expect((await genteDaConta(scope)).rostoDoPost).toBeUndefined();
  });

  it("foto de IA só com o consentimento ativo, na capa e nas lâminas de criador", async () => {
    const x = midia({ origem: "gerada_ia", marcacao: null, largura: 1024, altura: 1536 });
    estado.midias = [x];
    const com = await genteDaConta(scope, { post: post({ rosto_midia_id: x.id }) });
    expect(com.rostoDoPost?.capa).toEqual({ src: `midia:${x.id}`, gerada_ia: true });
    expect(com.fotosFounder).toEqual([{ src: `midia:${x.id}`, gerada_ia: true }]);
    estado.consentimento = false;
    const sem = await genteDaConta(scope, { post: post({ rosto_midia_id: x.id }) });
    expect(sem.rostoDoPost).toEqual({});
    expect(sem.fotosFounder).toEqual([]);
  });

  it("id de outra conta ou inventado: ignorado; o pedido de foto vira a capa sem rosto", async () => {
    estado.midias = [midia()];
    expect((await genteDaConta(scope, { post: post({ rosto_midia_id: "00000000-0000-4000-8000-0000000000ff" }) })).rostoDoPost).toEqual({});
    expect((await genteDaConta(scope, { post: post({ pedido_rosto: "sem_foto" }) })).rostoDoPost).toEqual({ semRosto: true });
    expect((await genteDaConta(scope, { post: post({ rosto_midia_id: null }) })).rostoDoPost).toEqual({ semRosto: true });
  });

  it("com a chave desligada (ROSTO_NA_CAPA=0), o post com rosto gravado volta a ser o de sempre: nenhum rostoDoPost", async () => {
    const a = midia();
    estado.midias = [a];
    vi.stubEnv("ROSTO_NA_CAPA", "0");
    expect((await genteDaConta(scope, { post: post({ rosto_midia_id: a.id }) })).rostoDoPost).toEqual({});
  });

  it("a biblioteca fora do ar não derruba a imagem: sem rosto novo", async () => {
    vi.resetModules();
    const g = await genteDaConta(scope, { post: post({ rosto_midia_id: "00000000-0000-4000-8000-0000000000ff" }) });
    expect(g.preferencia).toBe("automatico");
  });
});

describe("fotosDoFounder com o consentimento", () => {
  it("sem consentimento a foto de IA não é uma das fotos do founder; com ele (ou sem a informação), é", () => {
    const real = midia();
    const x = midia({ origem: "gerada_ia", marcacao: null });
    expect(fotosDoFounder([real, x], { consentimentoIA: false }).map((f) => f.src)).toEqual([`midia:${real.id}`]);
    expect(fotosDoFounder([real, x], { consentimentoIA: true })).toHaveLength(2);
    expect(fotosDoFounder([real, x])).toHaveLength(2);
  });
});

describe("o pedido de imagem leva os campos do rosto", () => {
  const base = { id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "g", slides: [{ titulo: "a", texto: "b" }] };
  const brand = { nome: "Loja", paleta: { primaria: "#111111", secundaria: "#222222", destaque: "#ff6600", fundo: "#ffffff", texto: "#111111" } };

  it("rosto_midia_id (inclusive null), rosto_fecho_midia_id e pedido_rosto passam pelo schema e chegam ao post", () => {
    const id = "00000000-0000-4000-8000-0000000000aa";
    const ok = payloadSchema.parse({ post: { ...base, rosto_midia_id: id, rosto_fecho_midia_id: id, pedido_rosto: "foto_pequena" }, brand });
    expect(doPayload(ok).post).toMatchObject({ rosto_midia_id: id, rosto_fecho_midia_id: id, pedido_rosto: "foto_pequena" });
    expect(doPayload(payloadSchema.parse({ post: { ...base, rosto_midia_id: null }, brand })).post.rosto_midia_id).toBeNull();
  });

  it("valor fora do formato some em vez de derrubar o pedido", () => {
    const r = payloadSchema.parse({ post: { ...base, rosto_midia_id: "qualquer coisa", rosto_fecho_midia_id: 5, pedido_rosto: "outro" }, brand });
    expect([r.post.rosto_midia_id, r.post.rosto_fecho_midia_id, r.post.pedido_rosto]).toEqual([undefined, undefined, undefined]);
  });
});
