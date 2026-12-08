// Amostra r8b das notas: a capa com imagem (retrato do founder fictício ou capa por IA) fica no R2, e a rota admin
// troca o caminho "r2:" por um link assinado curto; a tela passa o link como ?foto= ao /api/render.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AmostraNotas, ItemNota } from "@/lib/qualidade/notas";
import { urlsDaArte } from "@/app/admin/notas/VerPost";

const arte = (foto?: string): NonNullable<ItemNota["arte"]> => ({
  origem: "ia",
  post: { id: "q-1", rede_principal: "instagram", formato: "imagem-unica", template: "capa-gancho", gancho: "Um gancho", slides: [{ titulo: "Um gancho", texto: "" }], hashtags: [], padrao_inspirador: "", por_que: "" },
  brand: { nome: "Clínica Teste", dominio: "teste.exemplo", url: "https://teste.exemplo", logo: null, handles: {}, paleta: { primaria: "#123456", secundaria: "#654321", destaque: "#ff8800", fundo: "#ffffff", texto: "#111111" }, fontes: { titulo: "Inter", corpo: "Inter" } },
  ...(foto ? { foto } : {}),
});

const AMOSTRA_FALSA: AmostraNotas = {
  versao: "r8b-teste",
  criado_em: "2026-10-01",
  descricao: "teste",
  itens: Array.from({ length: 31 }, (_, i): ItemNota => ({
    id: `q-${i}`, tipo: "post", nicho: "medicina", marca: "Clínica Teste", rede: "instagram", formato: "imagem-unica",
    post: { gancho: `Gancho ${i}`, slides: [], legenda: "", hashtags: [] },
    arte: arte(i === 0 ? "r2:qualidade/notas-r8/retratos/medicina-1.jpg" : i === 1 ? "https://ja.assinado/x.jpg" : undefined),
  })),
  fontes: {},
};

vi.mock("@/lib/qualidade/notas-servidor", async (original) => {
  const real = await original<typeof import("@/lib/qualidade/notas-servidor")>();
  return { ...real, AMOSTRA: AMOSTRA_FALSA, armazemNotas: () => ({ tipo: "local" as const, listar: async () => [], salvar: async () => undefined }) };
});

describe("fotos da amostra de notas", () => {
  beforeEach(() => vi.stubEnv("ADMIN_PASSWORD", "segredo"));
  afterEach(() => vi.unstubAllEnvs());
  const pedir = () => new Request("http://localhost/api/admin/notas?quem=Bruno", { headers: { "x-admin-password": "segredo" } });

  it("a rota troca 'r2:' por link assinado do R2 e deixa o resto como está", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "conta");
    vi.stubEnv("R2_ACCESS_KEY_ID", "chave");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "segredo-r2");
    vi.stubEnv("R2_BUCKET_VIDEOS", "videos");
    const { GET } = await import("@/app/api/admin/notas/route");
    const d = (await (await GET(pedir())).json()) as { itens: ItemNota[] };
    const foto = d.itens[0].arte?.foto ?? "";
    expect(foto).toMatch(/^https:\/\/conta\.r2\.cloudflarestorage\.com\/videos\/qualidade\/notas-r8\/retratos\/medicina-1\.jpg\?/);
    expect(foto).toMatch(/X-Amz-Signature=/);
    expect(foto.length).toBeLessThan(2000);
    expect(d.itens[1].arte?.foto).toBe("https://ja.assinado/x.jpg");
    expect(d.itens[2].arte?.foto).toBeUndefined();
  });

  it("sem R2 configurado, o item vai sem a foto (nada de 'r2:' na tela)", async () => {
    for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_VIDEOS"]) vi.stubEnv(k, "");
    const { GET } = await import("@/app/api/admin/notas/route");
    const d = (await (await GET(pedir())).json()) as { itens: ItemNota[] };
    expect(d.itens[0].arte?.foto).toBeUndefined();
    expect(JSON.stringify(d)).not.toContain("r2:");
  });

  it("a tela passa a foto assinada ao /api/render; 'r2:' cru nunca vai", () => {
    const [url] = urlsDaArte(arte("https://conta.r2.cloudflarestorage.com/videos/x.jpg?X-Amz-Signature=abc"));
    expect(new URL(url, "http://localhost").searchParams.get("foto")).toBe("https://conta.r2.cloudflarestorage.com/videos/x.jpg?X-Amz-Signature=abc");
    expect(new URL(urlsDaArte(arte("r2:qualidade/x.jpg"))[0], "http://localhost").searchParams.get("foto")).toBeNull();
    expect(new URL(urlsDaArte(arte())[0], "http://localhost").searchParams.get("foto")).toBeNull();
  });
});
