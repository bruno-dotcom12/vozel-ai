// Rodada 17, Frente C (Lente): a rota /api/imagem confere o rosto que o engine gravou no post. Com os campos do rosto, ela
// consulta o post salvo (os valores mais estritos valem) e passa o post à genteDaConta; sem eles, nada muda e nada é
// consultado a mais (post antigo, visitante).
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  salvo: null as null | Record<string, unknown>,
  consultas: [] as string[],
  gentes: [] as { post: Record<string, unknown> | undefined }[],
  recebido: [] as { gente: unknown; post: Record<string, unknown> }[],
}));

vi.mock("@/lib/auth/acesso-sessao", () => ({ criacaoLiberada: async () => true }));
vi.mock("@/lib/auth/conta", () => ({ contaLigada: () => true }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: async () => ({ userId: "u1", workspaceId: "w1" }) }));
vi.mock("@/lib/workspace/frequency", async (orig) => ({ ...(await orig<typeof import("@/lib/workspace/frequency")>()), cabeNoLimite: async () => true }));
vi.mock("@/lib/creditos", async (orig) => ({
  ...(await orig<typeof import("@/lib/creditos")>()),
  capaIncluidaNaPrimeiraPauta: async () => false,
  conferirSaldo: async () => undefined,
  debitarCreditos: async () => undefined,
}));
vi.mock("@/lib/imagem/gente", async (orig) => ({
  ...(await orig<typeof import("@/lib/imagem/gente")>()),
  genteDaConta: async (_s: unknown, op?: { post?: Record<string, unknown> }) => {
    estado.gentes.push({ post: op?.post });
    return { preferencia: "automatico", fotosFounder: [], rostoDoPost: { capa: { src: "midia:00000000-0000-4000-8000-000000000001" } } };
  },
}));
vi.mock("@/lib/imagem/viral", () => ({ postSalvoDaConta: async (_s: unknown, id: string) => (estado.consultas.push(id), estado.salvo) }));
vi.mock("@/lib/imagem", async (orig) => ({
  ...(await orig<typeof import("@/lib/imagem")>()),
  reservarUsoImagem: () => true,
  criarImagensDoPost: async (e: { post: Record<string, unknown>; gente: unknown }) => {
    estado.recebido.push({ gente: e.gente, post: e.post });
    return { capa: { url: "midia:00000000-0000-4000-8000-000000000001", direcao: { cena: "", estilo: "fotografia", origem: "regra" }, modelo: "biblioteca", cache: true }, fotos_laminas: { "0": "midia:00000000-0000-4000-8000-000000000001" }, plano: { itens: [] }, pedirFoto: false, novas: 0 };
  },
}));

const ID = "00000000-0000-4000-8000-0000000000aa";
const corpo = (post: object = {}) => ({
  post: {
    id: "pauta-1-p1", formato: "carrossel", rede_principal: "instagram", template: "capa-gancho", gancho: "O que ninguém conta sobre abrir a loja",
    slides: [{ titulo: "Abrir a loja", texto: "texto 1" }, { titulo: "Depois", texto: "texto 2" }], ...post,
  },
  brand: { nome: "Loja", dominio: "loja.com.br", paleta: { primaria: "#111111", secundaria: "#222222", destaque: "#ff6600", fundo: "#ffffff", texto: "#111111" } },
  perfil: { trilho: "empresa", tipo_pauta: "opiniao" },
});
const pedir = async (body: object) => (await import("@/app/api/imagem/route")).POST(new Request("http://x/api/imagem", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7" }, body: JSON.stringify(body) }));

beforeEach(() => {
  Object.assign(estado, { salvo: null, consultas: [], gentes: [], recebido: [] });
});

describe("/api/imagem com o rosto de quem conta", () => {
  it("post sem DNA que traz o rosto do engine: consulta o post salvo e passa os campos do rosto à genteDaConta", async () => {
    estado.salvo = { trilho: "founder", tipo_pauta: "opiniao", template: "capa-gancho" };
    const r = await pedir(corpo({ rosto_midia_id: ID, rosto_fecho_midia_id: ID.replace(/aa$/, "bb") }));
    expect(r.status).toBe(200);
    expect(estado.consultas).toEqual(["pauta-1-p1"]);
    expect(estado.gentes[0].post).toMatchObject({ rosto_midia_id: ID, rosto_fecho_midia_id: ID.replace(/aa$/, "bb"), trilho: "founder", tipo_pauta: "opiniao", template_salvo: "capa-gancho" });
    expect(estado.recebido[0].gente).toMatchObject({ rostoDoPost: { capa: { src: "midia:00000000-0000-4000-8000-000000000001" } } });
  });

  it("o post salvo manda: caso salvo vale mesmo que o navegador diga opinião", async () => {
    estado.salvo = { trilho: "founder", tipo_pauta: "caso", template: "capa-gancho" };
    await pedir(corpo({ rosto_midia_id: ID }));
    expect(estado.gentes[0].post).toMatchObject({ tipo_pauta: "caso" });
  });

  it("o rosto tirado do post (null) e o pedido de foto também passam", async () => {
    await pedir(corpo({ rosto_midia_id: null }));
    await pedir(corpo({ pedido_rosto: "sem_foto" }));
    expect(estado.gentes.map((g) => g.post)).toEqual([expect.objectContaining({ rosto_midia_id: null }), expect.objectContaining({ pedido_rosto: "sem_foto" })]);
  });

  it("post antigo, sem nenhum campo do rosto e sem DNA: nenhuma consulta a mais e a genteDaConta não recebe o rosto", async () => {
    await pedir(corpo());
    expect(estado.consultas).toEqual([]);
    expect(estado.gentes[0].post).not.toHaveProperty("rosto_midia_id");
  });
});
