// Rodada 11 (Forja): créditos na foto do founder por IA. Cada foto pedida debita antes (referência foto:<id>); sem
// crédito para todas, nenhuma é criada e as já debitadas voltam; a foto que falha em segundo plano é estornada.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createRostoService, type GeradaGuardada, type NovaGerada, type RostoRepository } from "@/lib/rosto";
import { VERSAO_CONSENTIMENTO } from "@/lib/rosto/estilos";
import { SemCreditos, type Debito } from "@/lib/creditos";
import type { MidiaGuardada } from "@/lib/midias/contrato";

const WS = "22222222-2222-4222-8222-222222222222";
const scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: WS };
const jpeg = () => sharp({ create: { width: 64, height: 96, channels: 3, background: "#a0522d" } }).jpeg().toBuffer();
// Rodada 10 (Lente): a referência é neutra e de frente, já lida pela análise nova, para "pensando" e "explicando"
// (estilos sem sorriso) ficarem liberados; o teste segue só sobre os créditos.
const referencia = { id: "33333333-3333-4333-8333-333333333333", origem: "upload", marcacao: "founder", caminho: `midias/${WS}/ref.jpg`, status: "analisada", analise: { expressao: "neutra", angulo: "frente", leitura_rosto: 1, qualidade: 4 } } as unknown as MidiaGuardada;

function montar(op: { saldo: number; falhar?: boolean }) {
  let saldo = op.saldo;
  const debitos: string[] = [];
  const estornos: string[] = [];
  const geradas = new Map<string, GeradaGuardada>();
  const repo = {
    consentimento: async () => ({ versao: VERSAO_CONSENTIMENTO, dado_em: new Date().toISOString(), revogado_em: null }),
    listar: async () => [...geradas.values()],
    criar: async (_s: unknown, itens: NovaGerada[]) => {
      const novas = itens.map((i) => ({ ...i, estado: "gerando" as const, erro: null, caminho: null, largura: null, altura: null, criado_em: new Date().toISOString() }));
      for (const g of novas) geradas.set(g.id, g as unknown as GeradaGuardada);
      return { status: "ok", geradas: novas };
    },
    concluir: async (_s: unknown, id: string, c: { estado: string; erro?: string }) => Object.assign(geradas.get(id)!, { estado: c.estado, erro: c.erro ?? null }),
    reservarVaga: async () => true,
  } as unknown as RostoRepository;
  const tarefas: Promise<unknown>[] = [];
  const service = createRostoService(repo, {
    midias: { listar: async () => [referencia], baixar: async () => jpeg(), subir: async () => undefined, remover: async () => undefined, linksAssinados: async () => new Map() },
    gerar: async () => {
      if (op.falhar) throw new Error("provedor caiu");
      return { bytes: await jpeg(), custo_usd: 0.06, segundos: 1 };
    },
    provedorLigado: () => true,
    analisar: async () => 1,
    segundoPlano: (_n, t) => void tarefas.push(t()),
    config: () => ({ provedor: "openai", modelo: "gpt-image-2", qualidade: "medium", limiteHora: 8, limiteMes: 40, concorrencia: 2 }) as never,
    creditos: {
      debitar: async (_s, ref): Promise<Debito> => {
        if (saldo < 2) throw new SemCreditos(2, saldo);
        saldo -= 2;
        debitos.push(ref);
        return { cobrado: true, custo: 2, saldo, referencia: ref };
      },
      estornar: async (_s, ref) => {
        saldo += 2;
        estornos.push(ref);
        return true;
      },
    },
  });
  return { service, debitos, estornos, tarefas, saldo: () => saldo };
}

describe("créditos da foto do founder", () => {
  it("cada foto debita com a referência dela", async () => {
    const m = montar({ saldo: 10 });
    const fotos = await m.service.gerar(scope, { estilos: ["pensando", "explicando"] });
    await Promise.all(m.tarefas);
    expect(m.debitos).toEqual(fotos.map((f) => `foto:${f.id}`));
    expect(m.saldo()).toBe(6);
    expect(m.estornos).toEqual([]);
  });

  it("sem crédito para todas: nenhuma foto é criada e as debitadas voltam", async () => {
    const m = montar({ saldo: 3 });
    await expect(m.service.gerar(scope, { estilos: ["pensando", "explicando"] })).rejects.toBeInstanceOf(SemCreditos);
    expect(m.saldo()).toBe(3);
    expect(m.estornos).toHaveLength(1);
  });

  it("a foto que falha em segundo plano é estornada", async () => {
    const m = montar({ saldo: 10, falhar: true });
    const fotos = await m.service.gerar(scope, { estilos: ["pensando"] });
    await Promise.all(m.tarefas);
    expect(m.estornos).toEqual([`foto:${fotos[0].id}`]);
    expect(m.saldo()).toBe(10);
  });
});
