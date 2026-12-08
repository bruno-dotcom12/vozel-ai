// Rodada 18 (Lente), fotos ultrarrealistas: o portão de idade e parecença dentro do serviço. Cada foto nova é conferida contra as referências do
// founder antes de ir à tela; a que falha é refeita uma vez; na segunda falha vira erro e o crédito volta. Sem a conferência (testes antigos,
// ROSTO_PORTAO=0), nada muda.
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { createRostoService, type CamposConclusao, type GeradaGuardada, type NovaGerada, type RostoRepository } from "@/lib/rosto";
import { VERSAO_CONSENTIMENTO } from "@/lib/rosto/estilos";
import type { ResultadoPortao } from "@/lib/rosto/portao";
import type { MidiaGuardada } from "@/lib/midias/contrato";

const WS = "22222222-2222-4222-8222-222222222222";
const scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: WS };
const jpeg = () => sharp({ create: { width: 64, height: 96, channels: 3, background: "#a0522d" } }).jpeg().toBuffer();
const referencia = { id: "33333333-3333-4333-8333-333333333333", origem: "upload", marcacao: "founder", caminho: `midias/${WS}/ref.jpg`, status: "analisada", analise: { expressao: "neutra", angulo: "frente", leitura_rosto: 1, qualidade: 4 } } as unknown as MidiaGuardada;

const passa: ResultadoPortao = { veredito: { ok: true }, lido: true, dolares: 0.007 };
const falhaIdade: ResultadoPortao = { veredito: { ok: false, motivo: "idade" }, lido: true, dolares: 0.007 };
const falhaParecenca: ResultadoPortao = { veredito: { ok: false, motivo: "parecenca" }, lido: true, dolares: 0.007 };

function montar(op: { conferir?: (nova: Buffer, refs: Buffer[]) => Promise<ResultadoPortao> }) {
  const geradas = new Map<string, GeradaGuardada>();
  const conclusoes: CamposConclusao[] = [];
  const estornos: string[] = [];
  const arquivos: string[] = [];
  const vagas = vi.fn(async () => true);
  const gerar = vi.fn(async () => ({ bytes: await jpeg(), custo_usd: 0.03, segundos: 10 }));
  const repo = {
    consentimento: async () => ({ versao: VERSAO_CONSENTIMENTO, dado_em: new Date().toISOString(), revogado_em: null }),
    listar: async () => [...geradas.values()],
    criar: async (_s: unknown, itens: NovaGerada[]) => {
      const novas = itens.map((i) => ({ ...i, estado: "gerando" as const, erro: null, caminho: null, largura: null, altura: null, criado_em: new Date().toISOString() }));
      for (const g of novas) geradas.set(g.id, g as unknown as GeradaGuardada);
      return { status: "ok", geradas: novas };
    },
    concluir: async (_s: unknown, id: string, c: CamposConclusao) => {
      conclusoes.push(c);
      return Object.assign(geradas.get(id)!, { estado: c.estado, erro: c.erro ?? null });
    },
    reservarVaga: vagas,
  } as unknown as RostoRepository;
  const tarefas: Promise<unknown>[] = [];
  const service = createRostoService(repo, {
    midias: { listar: async () => [referencia], baixar: async () => jpeg(), subir: async (_s, caminho) => { arquivos.push(caminho); }, remover: async () => undefined, linksAssinados: async () => new Map() },
    gerar,
    provedorLigado: () => true,
    analisar: async () => 1,
    segundoPlano: (_n, t) => { tarefas.push(t()); },
    esperar: async () => undefined,
    creditos: {
      debitar: async () => ({ ok: true }) as never,
      estornar: async (_s, ref) => { estornos.push(ref); },
    },
    ...(op.conferir ? { conferir: op.conferir } : {}),
  });
  return { service, gerar, conclusoes, estornos, arquivos, vagas, terminar: () => Promise.all(tarefas), geradas };
}

describe("o portão de idade e parecença no serviço", () => {
  it("foto que passa de primeira: uma geração, uma conferência, vai à tela com o custo das duas", async () => {
    const conferir = vi.fn(async () => passa);
    const t = montar({ conferir });
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    expect(t.gerar).toHaveBeenCalledTimes(1);
    expect(conferir).toHaveBeenCalledTimes(1);
    expect(t.conclusoes).toHaveLength(1);
    expect(t.conclusoes[0]).toMatchObject({ estado: "pendente" });
    expect(t.conclusoes[0].custo_usd).toBeCloseTo(0.03 + 0.007, 5);
    expect(t.estornos).toEqual([]);
  });

  it("a conferência recebe a foto nova e as referências do founder", async () => {
    const conferir = vi.fn<(nova: Buffer, refs: Buffer[]) => Promise<ResultadoPortao>>(async () => passa);
    const t = montar({ conferir });
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    expect(Buffer.isBuffer(conferir.mock.calls[0][0])).toBe(true);
    expect(conferir.mock.calls[0][1]).toHaveLength(1);
  });

  it("falha na primeira e passa na segunda: refaz uma vez, pede outra vaga ao provedor e soma o custo das duas gerações", async () => {
    const conferir = vi.fn().mockResolvedValueOnce(falhaIdade).mockResolvedValueOnce(passa);
    const t = montar({ conferir });
    await t.service.gerar(scope, { estilos: ["perfil-janela"] });
    await t.terminar();
    expect(t.gerar).toHaveBeenCalledTimes(2);
    expect(conferir).toHaveBeenCalledTimes(2);
    expect(t.vagas).toHaveBeenCalledTimes(2);
    expect(t.conclusoes).toHaveLength(1);
    expect(t.conclusoes[0]).toMatchObject({ estado: "pendente" });
    expect(t.conclusoes[0].custo_usd).toBeCloseTo(2 * 0.03 + 2 * 0.007, 5);
    expect(t.arquivos).toHaveLength(1);
  });

  it("refaz com as mesmas referências e o mesmo pedido", async () => {
    const conferir = vi.fn().mockResolvedValueOnce(falhaParecenca).mockResolvedValueOnce(passa);
    const t = montar({ conferir });
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    const [primeira, segunda] = t.gerar.mock.calls as unknown as [{ prompt: string; referencias: Buffer[] }][];
    expect(segunda[0].prompt).toBe(primeira[0].prompt);
    expect(segunda[0].referencias).toHaveLength(primeira[0].referencias.length);
  });

  it("falha duas vezes por idade: não vai ao founder, vira erro 'envelheceu', o crédito volta e o gasto fica registrado", async () => {
    const conferir = vi.fn(async () => falhaIdade);
    const t = montar({ conferir });
    const [g] = await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    expect(t.gerar).toHaveBeenCalledTimes(2);
    expect(t.conclusoes).toHaveLength(1);
    expect(t.conclusoes[0]).toMatchObject({ estado: "erro", erro: "envelheceu" });
    expect(t.conclusoes[0].custo_usd).toBeCloseTo(2 * 0.03 + 2 * 0.007, 5);
    expect(t.estornos).toEqual([`foto:${g.id}`]);
    expect(t.arquivos).toEqual([]);
  });

  it("falha duas vezes por parecença: erro 'nao_parecida'", async () => {
    const t = montar({ conferir: vi.fn(async () => falhaParecenca) });
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    expect(t.conclusoes[0]).toMatchObject({ estado: "erro", erro: "nao_parecida" });
  });

  it("a conferência que falha (erro do modelo) deixa a foto passar: o portão é uma rede, não um ponto único de falha", async () => {
    const t = montar({ conferir: vi.fn(async () => { throw new Error("fora do ar"); }) });
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    expect(t.gerar).toHaveBeenCalledTimes(1);
    expect(t.conclusoes[0]).toMatchObject({ estado: "pendente" });
  });

  it("sem conferência configurada, tudo como antes: uma geração e vai à tela", async () => {
    const t = montar({});
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    expect(t.gerar).toHaveBeenCalledTimes(1);
    expect(t.conclusoes[0]).toMatchObject({ estado: "pendente" });
    expect(t.conclusoes[0].custo_usd).toBeCloseTo(0.03, 5);
  });

  it("o founder lê um texto, não o código: a foto que não passou no portão chega à tela com a frase pronta e o aviso de que o crédito voltou", async () => {
    const t = montar({ conferir: vi.fn(async () => falhaIdade) });
    await t.service.gerar(scope, { estilos: ["pensando"] });
    await t.terminar();
    const e = await t.service.estado(scope);
    expect(e.geradas[0]).toMatchObject({ estado: "erro", erro: "envelheceu" });
    expect(e.geradas[0].erro_texto).toBe("A foto saiu com mais idade do que a sua, mesmo depois de tentar de novo. Seus créditos voltaram. Tente de novo ou mande uma foto sua séria.");
  });

  it("todo código de erro de foto tem texto para a tela, sem travessão", async () => {
    const { textoDoErroDaFoto } = await import("@/lib/rosto/estilos");
    for (const codigo of ["sem_referencia", "fila_cheia", "recusada_provedor", "limite_provedor", "falhou", "interrompida", "sem_chave", "envelheceu", "nao_parecida"]) {
      const t = textoDoErroDaFoto(codigo);
      expect(t, codigo).toMatch(/\S/);
      expect(t).not.toMatch(/—/);
    }
    expect(textoDoErroDaFoto("codigo_novo")).toBe("Não deu para criar esta foto agora. Tente de novo.");
    expect(textoDoErroDaFoto(null)).toBeNull();
  });

  it("as frases da tela não supõem o gênero de quem usa (o produto atende qualquer founder): nada de 'mais velha' ou 'mais velho' falando da pessoa", async () => {
    const { AVISO_IDADE_FOTO, avisoDeIdadeDoEstilo } = await import("@/lib/rosto/expressao");
    const { textoDoErroDaFoto, ESTILOS_ROSTO } = await import("@/lib/rosto/estilos");
    const semNada = { sorriso: 3, neutra: 0, perfil: 0 };
    const frases = [AVISO_IDADE_FOTO, textoDoErroDaFoto("envelheceu"), textoDoErroDaFoto("nao_parecida"), ...ESTILOS_ROSTO.map((e) => avisoDeIdadeDoEstilo(e, semNada))].filter((f): f is string => !!f);
    expect(frases.length).toBeGreaterThan(5);
    for (const f of frases) expect(f).not.toMatch(/mais velh[ao]|envelhec|mais nov[ao]/i);
  });
});
