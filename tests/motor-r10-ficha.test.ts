// Rodada 10, A4: ficha fixa do founder (nome, ano de início, origem). Ano e origem só de item da memória do tipo
// historia que diga o ano e como começou; sem isso, item de revisão curto. O motor nunca contradiz a ficha.
import { describe, expect, it } from "vitest";
import { completarFicha, fichaDaMemoria, fichaParaContexto, ITEM_FICHA, type FichaFounder } from "@/lib/memoria/ficha";

const item = (id: string, tipo: string, texto: string, perfil = "founder") => ({ id, tipo, texto, perfil }) as const;

describe("ficha do founder a partir da memória", () => {
  it("ano e origem saem do item de história que conta como começou", () => {
    const f = fichaDaMemoria([
      item("a", "opiniao", "Em 2019 o mercado mudou."),
      item("b", "historia", "Abri a padaria em 2014 depois de fazer pão em casa para os vizinhos."),
    ], "Rafael");
    expect(f).toEqual({ nome: "Rafael", ano_inicio: 2014, origem: "Abri a padaria em 2014 depois de fazer pão em casa para os vizinhos.", item_memoria_id: "b" });
  });

  it("história sem ano ou sem começo não vira ficha", () => {
    expect(fichaDaMemoria([item("b", "historia", "Em 2020 perdi um cliente grande.")], "Ana")).toEqual({ nome: "Ana" });
    expect(fichaDaMemoria([item("b", "historia", "Abri a loja depois que saí do banco.")], null)).toEqual({});
  });

  it("prefere a história do perfil founder", () => {
    const f = fichaDaMemoria([
      item("e", "historia", "A empresa foi fundada em 1998 pelo meu pai.", "empresa"),
      item("f", "historia", "Comecei a atender sozinha em 2016.", "founder"),
    ], null);
    expect(f.ano_inicio).toBe(2016);
  });
});

describe("completar e usar a ficha", () => {
  const atual: FichaFounder = { nome: "Rafael", ano_inicio: null, origem: null, fonte: "memoria" };

  it("só preenche o que está vazio; ficha editada pelo founder não muda", () => {
    expect(completarFicha(atual, { nome: "Outro", ano_inicio: 2014, origem: "Abri em 2014." })).toEqual({ nome: "Rafael", ano_inicio: 2014, origem: "Abri em 2014.", fonte: "memoria" });
    const doFounder: FichaFounder = { nome: "Rafael", ano_inicio: null, origem: null, fonte: "founder" };
    expect(completarFicha(doFounder, { ano_inicio: 2014 })).toBe(doFounder);
  });

  it("vai ao contexto só com o que existe, e o item de revisão é curto", () => {
    expect(fichaParaContexto({ nome: "Rafael", ano_inicio: 2014, origem: null, fonte: "memoria" })).toEqual({ nome: "Rafael", ano_inicio: 2014 });
    expect(fichaParaContexto(null)).toBeUndefined();
    expect(ITEM_FICHA).toBe("Em que ano você começou e como foi?");
  });
});

describe("serviço da memória garante a ficha", () => {
  const scope = { workspaceId: "11111111-1111-4111-8111-111111111111", userId: "22222222-2222-4222-8222-222222222222", accessToken: "t" };
  const repo = (atual: FichaFounder | null) => {
    const salvas: unknown[] = [];
    const r = {
      carregarFicha: async () => atual,
      salvarFicha: async (_s: unknown, f: { nome?: string; ano_inicio?: number; origem?: string }, soVazios: boolean) => {
        salvas.push({ f, soVazios });
        return completarFicha(atual, f);
      },
      listar: async () => [{ id: "b", tipo: "historia", perfil: "founder", texto: "Abri a padaria em 2014 depois de fazer pão em casa.", ativo: true }],
    };
    return { r, salvas };
  };

  it("ficha incompleta: lê as histórias, salva só os vazios e devolve a ficha completa", async () => {
    const { createMemoriaService } = await import("@/lib/memoria");
    const { r, salvas } = repo({ nome: "Rafael", ano_inicio: null, origem: null, fonte: "memoria" });
    const s = createMemoriaService(r as never, {} as never);
    const f = await s.garantirFicha(scope, "Rafael");
    expect(f).toMatchObject({ nome: "Rafael", ano_inicio: 2014 });
    expect(salvas).toEqual([{ f: { nome: "Rafael", ano_inicio: 2014, origem: "Abri a padaria em 2014 depois de fazer pão em casa.", item_memoria_id: "b" }, soVazios: true }]);
  });

  it("ficha completa ou do founder: não lê nem grava", async () => {
    const { createMemoriaService } = await import("@/lib/memoria");
    const { r, salvas } = repo({ nome: "Rafael", ano_inicio: null, origem: null, fonte: "founder" });
    const s = createMemoriaService(r as never, {} as never);
    expect(await s.garantirFicha(scope, "Rafael")).toMatchObject({ fonte: "founder" });
    expect(salvas).toEqual([]);
  });

  it("sem a tabela (repositório sem ficha): devolve null, sem erro", async () => {
    const { createMemoriaService } = await import("@/lib/memoria");
    const s = createMemoriaService({ carregarFicha: async () => { throw new Error("relation does not exist"); } } as never, {} as never);
    expect(await s.garantirFicha(scope, "Rafael")).toBeNull();
  });
});

describe("a ficha no motor", () => {
  it("vai ao CONTEXTO, o prompt manda nunca contradizer, e ficha incompleta pede o item no primeiro post do founder", async () => {
    const { DEMOS } = await import("@/lib/engine/demo");
    const { preferenciasSchema } = await import("@/lib/motor/contrato");
    const { montarContexto } = await import("@/lib/motor/contexto");
    const { pautaDoLote } = await import("@/lib/motor/paralelo");
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    const { contextoDosPosts, postDoMotor, postMotorSchema } = await import("@/lib/motor/saida");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const pref = preferenciasSchema.parse({ perfil_alvo: "ambos", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
    const ctx = montarContexto(cora, pref, { ficha: { nome: "Rafael", ano_inicio: 2014, origem: null, fonte: "memoria" } });
    expect(ctx.ficha_founder).toEqual({ nome: "Rafael", ano_inicio: 2014 });
    expect(SISTEMA_MOTOR).toMatch(/ficha_founder[^\n]*nunca[^\n]*outro ano/i);
    const pauta = pautaDoLote(ctx, 3, null, { ficha_incompleta: true });
    expect(pauta.map((p) => !!p.pedir_ficha)).toEqual([true, false, false]);
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", pedir_ficha: true }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Três perguntas", slides_ou_arte: [{ titulo: "Três perguntas", texto: "" }], legenda: "Legenda." });
    expect(postDoMotor(p, 0, [], c).extras.precisa_revisao).toContain(ITEM_FICHA);
  });
});
