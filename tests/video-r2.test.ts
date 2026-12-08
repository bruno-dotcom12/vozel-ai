import { describe, expect, it } from "vitest";
import { assinatura, caminhoCodificado, createR2, credenciaisR2, urlPreAssinada } from "@/lib/video/r2";

// Exemplos da documentação da AWS (Signature Version 4 para S3).
const AWS = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", agora: new Date("2013-05-24T00:00:00Z") };

describe("SigV4", () => {
  it("link assinado na query bate com o exemplo da AWS", () => {
    const url = urlPreAssinada({ ...AWS, metodo: "GET", host: "examplebucket.s3.amazonaws.com", caminho: "/test.txt", segundos: 86400, regiao: "us-east-1" });
    expect(url).toContain("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
    expect(url.startsWith("https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request")).toBe(true);
  });

  it("assinatura no cabeçalho bate com o exemplo da AWS (GET com Range)", () => {
    const vazio = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const r = assinatura({
      ...AWS, metodo: "GET", host: "examplebucket.s3.amazonaws.com", caminho: "/test.txt", query: {},
      cabecalhos: { range: "bytes=0-9", "x-amz-content-sha256": vazio, "x-amz-date": "20130524T000000Z" },
      payloadHash: vazio, regiao: "us-east-1",
    });
    expect(r.assinados).toBe("host;range;x-amz-content-sha256;x-amz-date");
    expect(r.assinatura).toBe("f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });

  it("codifica cada segmento do caminho e mantém as barras", () => {
    expect(caminhoCodificado("/b/videos/a b/ç(1).mp4")).toBe("/b/videos/a%20b/%C3%A7%281%29.mp4");
  });
});

describe("cliente R2", () => {
  const cred = { accountId: "conta", accessKeyId: "id", secretAccessKey: "segredo", bucket: "videos" };

  it("só existe com as quatro envs", () => {
    expect(credenciaisR2({ R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c" })).toBeNull();
    expect(credenciaisR2({ R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", R2_BUCKET_VIDEOS: "d" })?.bucket).toBe("d");
  });

  it("link de parte leva partNumber e uploadId no endpoint da conta", () => {
    const c = createR2(cred, { fetch: async () => new Response(""), agora: () => AWS.agora });
    const u = new URL(c.linkParte("videos/w/v/original.mp4", "up/1", 3, 3600));
    expect(u.host).toBe("conta.r2.cloudflarestorage.com");
    expect(u.pathname).toBe("/videos/videos/w/v/original.mp4");
    expect(u.searchParams.get("partNumber")).toBe("3");
    expect(u.searchParams.get("uploadId")).toBe("up/1");
    expect(u.searchParams.get("X-Amz-Credential")).toBe("id/20130524/auto/s3/aws4_request");
    expect(u.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("envio em partes: cria, lista com paginação, conclui com o XML certo e aborta", async () => {
    const chamadas: { url: string; init?: RequestInit }[] = [];
    const respostas = [
      "<InitiateMultipartUploadResult><UploadId>abc</UploadId></InitiateMultipartUploadResult>",
      "<ListPartsResult><IsTruncated>true</IsTruncated><NextPartNumberMarker>1</NextPartNumberMarker><Part><PartNumber>1</PartNumber><ETag>&quot;e1&quot;</ETag><Size>10</Size></Part></ListPartsResult>",
      "<ListPartsResult><IsTruncated>false</IsTruncated><Part><PartNumber>2</PartNumber><ETag>&quot;e2&quot;</ETag><Size>5</Size></Part></ListPartsResult>",
      "<CompleteMultipartUploadResult><Key>k</Key></CompleteMultipartUploadResult>",
      "",
    ];
    const c = createR2(cred, {
      agora: () => AWS.agora,
      fetch: async (url, init) => { chamadas.push({ url: String(url), init }); return new Response(respostas.shift() ?? "", { status: 200 }); },
    });
    expect(await c.criarEnvio("k.mp4", "video/mp4")).toBe("abc");
    expect(chamadas[0].url).toContain("?uploads=");
    expect(chamadas[0].init?.method).toBe("POST");
    const partes = await c.listarPartes("k.mp4", "abc");
    expect(partes).toEqual([{ numero: 1, etag: '"e1"', bytes: 10 }, { numero: 2, etag: '"e2"', bytes: 5 }]);
    expect(chamadas[2].url).toContain("part-number-marker=1");
    await c.concluirEnvio("k.mp4", "abc", [partes[1], partes[0]]);
    expect(chamadas[3].init?.body).toBe("<CompleteMultipartUpload><Part><PartNumber>1</PartNumber><ETag>&quot;e1&quot;</ETag></Part><Part><PartNumber>2</PartNumber><ETag>&quot;e2&quot;</ETag></Part></CompleteMultipartUpload>");
    expect(String((chamadas[3].init?.headers as Record<string, string>).authorization)).toMatch(/^AWS4-HMAC-SHA256 Credential=id\/20130524\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
    await c.abortarEnvio("k.mp4", "abc");
    expect(chamadas[4].init?.method).toBe("DELETE");
  });

  it("erro do R2 vira ErroR2 com o código; 404 no apagar conta como feito", async () => {
    const c = createR2(cred, {
      agora: () => AWS.agora,
      fetch: async (_u, init) => init?.method === "DELETE"
        ? new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 })
        : new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 }),
    });
    await expect(c.apagar("x")).resolves.toBeUndefined();
    await expect(c.criarEnvio("x", "video/mp4")).rejects.toMatchObject({ name: "ErroR2", status: 403, codigo: "AccessDenied" });
  });

  it("junção que volta 200 com <Error> é erro", async () => {
    const c = createR2(cred, { agora: () => AWS.agora, fetch: async () => new Response("<Error><Code>InvalidPart</Code></Error>") });
    await expect(c.concluirEnvio("k", "u", [{ numero: 1, etag: "e" }])).rejects.toMatchObject({ codigo: "InvalidPart" });
  });
});
