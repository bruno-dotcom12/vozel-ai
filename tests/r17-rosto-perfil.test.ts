// Rodada 17, Frente C (Lente, fase 2b): as fotos do Instagram do founder. O sistema acha as parecidas com as fotos "Sou eu" e
// pergunta uma vez ao founder "são você?". Só a confirmação dele faz a foto virar "Sou eu"; sem ela, no perfil há clientes,
// equipe e amigos e a foto nunca entra como rosto. Dados simulados: nenhum perfil real é lido. Decisão do Bruno, 07/10.
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { createMidiasService } from "@/lib/midias";
import { analisarMidia, lerAnaliseMidia } from "@/lib/midias/analise";
import { pessoasDaMidia, type MidiaGuardada } from "@/lib/midias/contrato";

const WS = "33333333-3333-4333-8333-333333333333";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: WS } as never;
const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;

const analiseBase = { pessoas: "desconhecido" as const, quantas_pessoas: 1, ambiente: "escritório", marca_visivel: false, clima: "", descricao: "Uma pessoa sorrindo.", rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.25 }, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa" as const], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" };
const midia = (n: number, extra: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
  id: id(n), origem: "instagram", caminho: `midias/${WS}/${id(n)}.jpg`, url_origem: `https://cdn.exemplo/${n}.jpg`, largura: 1080, altura: 1350, status: "analisada", erro: null,
  analise: { ...analiseBase }, marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: "2026-10-07T00:00:00Z", ...extra,
});

const bruto = (comparacao: unknown, extra: Record<string, unknown> = {}) => ({
  area_util: null, pessoas: "desconhecido", comparacao, quantas_pessoas: 1, ambiente: "escritório", marca_visivel: false, clima: "alegre",
  descricao: "Uma pessoa sorrindo no escritório.", cabeca: { topo: 0.1, queixo: 0.35, esquerda: 0.3, direita: 0.6 }, foco: { x: 0.45, y: 0.2 },
  serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "", ...extra,
});
const mesma = (confianca: string) => ({ veredito: "mesma", confianca, motivo: "traços parecidos" });
const ler = (comparacao: unknown, op: { temReferencia: boolean; origem: string }, extra: Record<string, unknown> = {}) => lerAnaliseMidia(bruto(comparacao, extra), op)!.analise;

describe("a leitura marca a foto do Instagram parecida com a founder como pergunta, nunca como founder", () => {
  it("'mesma' com confiança alta ou média, com referência: pergunta pendente; a pessoa segue 'desconhecido'", () => {
    for (const c of ["alta", "media"]) {
      const a = ler(mesma(c), { temReferencia: true, origem: "instagram" });
      expect(a.parece_founder, c).toBe("pendente");
      expect(a.pessoas, c).toBe("desconhecido");
    }
  });

  it("sem pergunta quando a comparação não bate, é duvidosa, ou não havia referência", () => {
    const op = { temReferencia: true, origem: "instagram" };
    expect(ler(mesma("baixa"), op).parece_founder).toBeUndefined();
    expect(ler({ veredito: "outra", confianca: "alta" }, op).parece_founder).toBeUndefined();
    expect(ler({ veredito: "incerto", confianca: "alta" }, op).parece_founder).toBeUndefined();
    expect(ler(null, op).parece_founder).toBeUndefined();
    expect(ler(mesma("alta"), { temReferencia: false, origem: "instagram" }).parece_founder).toBeUndefined();
  });

  it("só no Instagram: foto do site não pergunta, e o upload segue como antes (founder automático)", () => {
    expect(ler(mesma("alta"), { temReferencia: true, origem: "site" }).parece_founder).toBeUndefined();
    const up = ler(mesma("alta"), { temReferencia: true, origem: "upload" });
    expect(up.pessoas).toBe("founder");
    expect(up.parece_founder).toBeUndefined();
  });

  it("sem rosto visível ou sem ninguém na foto, não há o que perguntar", () => {
    const op = { temReferencia: true, origem: "instagram" };
    expect(ler(mesma("alta"), op, { cabeca: null, quantas_pessoas: 1 }).parece_founder).toBeUndefined();
    expect(ler(mesma("alta"), op, { quantas_pessoas: 0, pessoas: "nenhuma" }).parece_founder).toBeUndefined();
  });

  it("a foto com a pergunta pendente não conta como do founder para ninguém (nem para o pool de rostos)", () => {
    const a = ler(mesma("alta"), { temReferencia: true, origem: "instagram" });
    expect(pessoasDaMidia({ analise: a, marcacao: null, origem: "instagram" })).toBe("desconhecido");
    expect(pessoasDaMidia({ analise: a, marcacao: "founder", origem: "instagram" })).toBe("founder");
  });
});

describe("a análise leva a foto de referência também para a foto do Instagram", () => {
  const jpeg = sharp({ create: { width: 40, height: 50, channels: 3, background: "#884400" } }).jpeg().toBuffer();

  it("Instagram com referências: as imagens vão ao modelo (foto, grade e referências); site continua sem", async () => {
    const foto = await jpeg;
    const chamadas: number[] = [];
    const llm = { nome: "falso", gerar: async () => "", gerarComAnexos: async (_s: string, _p: string, anexos: unknown[]) => { chamadas.push(anexos.length); return JSON.stringify(bruto(mesma("alta"))); } };
    const r = await analisarMidia(foto, { origem: "instagram", referencias: [foto, foto], grade: foto }, llm as never);
    expect(r.analise.parece_founder).toBe("pendente");
    await analisarMidia(foto, { origem: "site", referencias: [foto, foto], grade: foto }, llm as never);
    expect(chamadas).toEqual([4, 2]);
  });
});

function servico(fotos: MidiaGuardada[], extra: { segundoPlano?: (n: string, t: () => Promise<unknown>) => void } = {}) {
  const marcar = vi.fn(async (_s: unknown, i: string, marcacao: string | null) => ({ ...fotos.find((f) => f.id === i)!, marcacao } as MidiaGuardada));
  const atualizar = vi.fn(async (_s: unknown, i: string, campos: { analise?: MidiaGuardada["analise"] }) => ({ ...fotos.find((f) => f.id === i)!, analise: campos.analise ?? null } as MidiaGuardada));
  const repository = {
    buscar: async (_s: unknown, i: string) => fotos.find((f) => f.id === i) ?? null,
    listar: async () => fotos,
    linksAssinados: async (_s: unknown, caminhos: string[]) => new Map(caminhos.map((c) => [c, `https://assinado/${c}`])),
    marcar, atualizar,
  };
  const segundoPlano = vi.fn(extra.segundoPlano ?? (() => undefined));
  return { service: createMidiasService(repository as never, { segundoPlano, analiseDisponivel: () => true } as never), marcar, atualizar, segundoPlano };
}

describe("a pergunta 'são você?' ao founder", () => {
  const pendente = (n: number, extra: Partial<MidiaGuardada> = {}) => midia(n, { analise: { ...analiseBase, parece_founder: "pendente" }, ...extra });

  it("a lista marca só a foto do Instagram com a pergunta pendente e ainda sem resposta", async () => {
    const s = servico([pendente(1), pendente(2, { marcacao: "founder" }), midia(3), midia(4, { analise: { ...analiseBase, parece_founder: "nao" } }), pendente(5, { origem: "site" })]);
    const lidas = await Promise.all([1, 2, 3, 4, 5].map((n) => s.service.buscar(scope, id(n))));
    expect(lidas.map((m) => m.pergunta_founder === true)).toEqual([true, false, false, false, false]);
  });

  it("'sim': a foto vira 'Sou eu' pelo mesmo caminho da marcação (com os limites e a reanálise dela)", async () => {
    const s = servico([pendente(1)]);
    const m = await s.service.responderSeEVoce(scope, id(1), true);
    expect(s.marcar).toHaveBeenCalledWith(scope, id(1), "founder");
    expect(m.marcacao).toBe("founder");
  });

  it("'não': a pergunta fecha e não volta; a foto não vira 'Sou eu' nem 'não usar' (pode ser da equipe ou de um cliente)", async () => {
    const s = servico([pendente(1)]);
    const m = await s.service.responderSeEVoce(scope, id(1), false);
    expect(s.marcar).not.toHaveBeenCalled();
    expect(s.atualizar).toHaveBeenCalledTimes(1);
    expect(s.atualizar.mock.calls[0][2].analise).toMatchObject({ parece_founder: "nao" });
    expect(m.pergunta_founder).toBeUndefined();
    expect(m.marcacao).toBeNull();
  });

  it("sem pergunta pendente (foto de upload, do site, já respondida ou inexistente), responde 409 ou 404 e não grava nada", async () => {
    const s = servico([midia(1), midia(2, { origem: "upload", analise: { ...analiseBase, parece_founder: "pendente" } }), pendente(3, { marcacao: "equipe" })]);
    await expect(s.service.responderSeEVoce(scope, id(1), true)).rejects.toMatchObject({ status: 409 });
    await expect(s.service.responderSeEVoce(scope, id(2), true)).rejects.toMatchObject({ status: 409 });
    await expect(s.service.responderSeEVoce(scope, id(3), true)).rejects.toMatchObject({ status: 409 });
    await expect(s.service.responderSeEVoce(scope, id(9), true)).rejects.toMatchObject({ status: 404 });
    await expect(s.service.responderSeEVoce(scope, "nao-e-uuid", true)).rejects.toMatchObject({ status: 404 });
    expect(s.marcar).not.toHaveBeenCalled();
    expect(s.atualizar).not.toHaveBeenCalled();
  });

  it("a primeira foto 'Sou eu' reanalisa também as do Instagram (para achar a founder nelas)", async () => {
    const upload = midia(1, { origem: "upload", marcacao: null, analise: { ...analiseBase } });
    const insta = midia(2);
    const s = servico([upload, insta]);
    await s.service.marcar(scope, id(1), "founder");
    expect(s.segundoPlano).toHaveBeenCalledTimes(1);
    expect(s.segundoPlano.mock.calls[0][0]).toBe("reanálise");
  });
});

describe("a reanálise não faz a pergunta voltar", () => {
  it("quem respondeu 'não' segue com a pergunta fechada, mesmo que a nova leitura ache a foto parecida; 'pendente' que ninguém respondeu continua pendente", async () => {
    const jpeg = await sharp({ create: { width: 40, height: 50, channels: 3, background: "#884400" } }).jpeg().toBuffer();
    const fotos = [midia(1, { analise: { ...analiseBase, parece_founder: "nao" } }), midia(2, { analise: { ...analiseBase, parece_founder: "pendente" } })];
    const gravadas: Record<string, MidiaGuardada["analise"]> = {};
    const repository = {
      buscar: async (_s: unknown, i: string) => fotos.find((f) => f.id === i) ?? null,
      listar: async () => [],
      baixar: async () => jpeg,
      remover: async () => undefined,
      atualizar: async (_s: unknown, i: string, campos: { analise?: MidiaGuardada["analise"] }) => { gravadas[i] = campos.analise ?? null; return fotos.find((f) => f.id === i)!; },
    };
    const lida = { analise: { ...analiseBase, parece_founder: "pendente" as const }, recorte: null, modelo: "falso" };
    const service = createMidiasService(repository as never, { analisar: async () => lida, analiseDisponivel: () => true, embeddar: async () => null, segundoPlano: () => undefined } as never);
    await service.analisarVarias(scope, [id(1), id(2)]);
    expect(gravadas[id(1)]).toMatchObject({ parece_founder: "nao" });
    expect(gravadas[id(2)]).toMatchObject({ parece_founder: "pendente" });
  });
});
