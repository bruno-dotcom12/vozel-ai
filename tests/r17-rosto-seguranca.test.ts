// Rodada 17, Frente C (Lente): revogar o consentimento passa a valer na arte e no pool. Foto criada com IA sem o aceite
// ativo não é entregue ao desenho (dataUri) nem ao editor (linkDoArquivo), e ninguém a remarca para voltar ao pool.
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { createMidiasService } from "@/lib/midias";
import type { MidiaGuardada } from "@/lib/midias/contrato";

const WS = "33333333-3333-4333-8333-333333333333";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: WS } as never;
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const JPEG = sharp({ create: { width: 40, height: 50, channels: 3, background: "#884400" } }).jpeg().toBuffer();

const midia = (extra: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
  id: ID, origem: "gerada_ia", caminho: `midias/${WS}/${ID}.jpg`, url_origem: null, largura: 1024, altura: 1536, status: "analisada", erro: null,
  analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: null, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
  marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: "2026-10-06T00:00:00Z", ...extra,
});

function servico(m: MidiaGuardada, consentimento: boolean | "sem-dependencia") {
  const marcar = vi.fn(async (_s: unknown, _id: string, marcacao: string | null) => ({ ...m, marcacao } as MidiaGuardada));
  const repository = {
    buscar: async () => m,
    baixar: async () => JPEG.then((b) => b),
    linksAssinados: async (_s: unknown, caminhos: string[]) => new Map(caminhos.map((c) => [c, `https://assinado/${c}`])),
    marcar,
    listar: async () => [],
  };
  const deps = { ...(consentimento === "sem-dependencia" ? {} : { consentimentoDoRosto: async () => consentimento }), segundoPlano: () => undefined };
  return { service: createMidiasService(repository as never, deps as never), marcar };
}

describe("foto criada com IA sem o consentimento ativo", () => {
  it("dataUri (a arte, o PNG baixado, a publicação) não a entrega; com o aceite valendo, entrega", async () => {
    expect(await servico(midia(), false).service.dataUri(scope, ID)).toBeNull();
    const ok = await servico(midia(), true).service.dataUri(scope, ID);
    expect(ok?.uri).toMatch(/^data:image\/jpeg;base64,/);
    expect(ok?.gerada_ia).toBe(true);
  });

  it("foto real nunca depende do consentimento do rosto", async () => {
    expect((await servico(midia({ origem: "upload", marcacao: "founder" }), false).service.dataUri(scope, ID))?.uri).toMatch(/^data:image/);
  });

  it("linkDoArquivo (o editor) responde 'não encontrada' sem o aceite", async () => {
    await expect(servico(midia(), false).service.linkDoArquivo(scope, ID)).rejects.toMatchObject({ status: 404 });
    await expect(servico(midia(), true).service.linkDoArquivo(scope, ID)).resolves.toMatch(/^https:\/\/assinado\//);
  });

  it("marcar: sem o aceite, não dá para remarcar como 'Sou eu' nem limpar a marcação; 'não usar' passa", async () => {
    const s = servico(midia({ marcacao: "nao_usar" }), false);
    await expect(s.service.marcar(scope, ID, "founder")).rejects.toMatchObject({ status: 409 });
    await expect(s.service.marcar(scope, ID, null)).rejects.toMatchObject({ status: 409 });
    expect(s.marcar).not.toHaveBeenCalled();
    await expect(s.service.marcar(scope, ID, "nao_usar")).resolves.toMatchObject({ id: ID });
    const com = servico(midia({ marcacao: "nao_usar" }), true);
    await expect(com.service.marcar(scope, ID, "founder")).resolves.toMatchObject({ id: ID });
  });

  it("sem a dependência (testes e scripts antigos), nada muda", async () => {
    expect((await servico(midia(), "sem-dependencia").service.dataUri(scope, ID))?.uri).toMatch(/^data:image/);
  });
});
