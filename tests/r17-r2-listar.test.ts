// Rodada 17: o cliente do R2 ganha listar(prefixo) (ListObjectsV2) para o script de apagar a conta achar os vídeos de um
// workspace mesmo sem linha no banco (envio abortado, arquivo órfão). Só lê.
import { describe, expect, it } from "vitest";
import { createR2 } from "@/lib/video/r2";

const cred = { accountId: "conta", accessKeyId: "id", secretAccessKey: "segredo", bucket: "videos" };
const agora = () => new Date("2026-10-07T12:00:00Z");

const pagina = (chaves: { key: string; size: number }[], proximo?: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>videos</Name><IsTruncated>${proximo ? "true" : "false"}</IsTruncated>${proximo ? `<NextContinuationToken>${proximo}</NextContinuationToken>` : ""}${chaves
    .map((c) => `<Contents><Key>${c.key.replace(/&/g, "&amp;")}</Key><Size>${c.size}</Size></Contents>`)
    .join("")}</ListBucketResult>`;

describe("R2: listar(prefixo)", () => {
  it("pede ListObjectsV2 com o prefixo, segue a paginação e devolve chave e tamanho", async () => {
    const urls: string[] = [];
    const respostas = [pagina([{ key: "videos/w1/v1/original.mp4", size: 100 }, { key: "videos/w1/v1/final.mp4", size: 50 }], "tok 1"), pagina([{ key: "videos/w1/v2/a&b.mp4", size: 7 }])];
    const c = createR2(cred, {
      agora,
      fetch: async (url, init) => {
        urls.push(String(url));
        expect(init?.method).toBe("GET");
        return new Response(respostas.shift()!);
      },
    });
    const achados = await c.listar("videos/w1/");
    expect(achados).toEqual([
      { key: "videos/w1/v1/original.mp4", bytes: 100 },
      { key: "videos/w1/v1/final.mp4", bytes: 50 },
      { key: "videos/w1/v2/a&b.mp4", bytes: 7 },
    ]);
    const u1 = new URL(urls[0]);
    expect(u1.host).toBe("conta.r2.cloudflarestorage.com");
    expect(u1.searchParams.get("list-type")).toBe("2");
    expect(u1.searchParams.get("prefix")).toBe("videos/w1/");
    expect(u1.searchParams.get("continuation-token")).toBeNull();
    expect(new URL(urls[1]).searchParams.get("continuation-token")).toBe("tok 1");
  });

  it("prefixo sem objeto: lista vazia; erro do R2 vira ErroR2 (quem chama decide o que fazer)", async () => {
    const vazio = createR2(cred, { agora, fetch: async () => new Response(pagina([])) });
    expect(await vazio.listar("videos/nada/")).toEqual([]);
    const quebrado = createR2(cred, { agora, fetch: async () => new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 }) });
    await expect(quebrado.listar("videos/x/")).rejects.toMatchObject({ name: "ErroR2", status: 403, codigo: "AccessDenied" });
  });

  it("recusa prefixo vazio ou que sobe de pasta: nunca lista o bucket inteiro", async () => {
    const c = createR2(cred, { agora, fetch: async () => new Response(pagina([])) });
    await expect(c.listar("")).rejects.toThrow(/prefixo/i);
    await expect(c.listar("videos/../")).rejects.toThrow(/prefixo/i);
  });
});
