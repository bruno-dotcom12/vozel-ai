import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { montarContexto } from "@/lib/motor/contexto";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarPromptMotor } from "@/lib/llm/prompt-motor";
import { julgarFidelidade } from "@/lib/qualidade/fidelidade-juiz";
import { conferirFidelidadeFinal } from "@/lib/qualidade/fidelidade-final-servidor";
import { motivoDoBloqueioFiel } from "@/lib/qualidade/fidelidade-bloqueante";
import { createContextoService } from "@/lib/workspace/contexto";
import { CAMPO_CONFIRMACOES, criarConfirmacaoRegras } from "@/lib/auditoria-r22/confirmacao";
import { auditoriaFounderSchema } from "@/lib/auditoria-r22/contrato";
import { createAprendizadoService, type AprendizadoRepository, type DecisaoParaGravar } from "@/lib/aprendizado";
import type { Analise, PostGerado } from "@/lib/types";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const audit = auditoriaFounderSchema.parse({ informacoes: [{ id: "founder:historia", texto: "Meu fornecedor privado se chama AzulInterno", destino: "so_contexto", origem: "founder" }] });
const post = (t: string): PostGerado => ({ ...structuredClone(DEMOS[0].posts[0]), gancho: t, slides: [{ titulo: t, texto: "" }], legendas: { instagram: "", linkedin: "", x: "", facebook: "" }, hashtags: [] });
const juiz = () => ({ nome: "mock", gerar: vi.fn<(s: string, p: string) => Promise<string>>(async () => JSON.stringify({ critica: "Só o que foi permitido", achados: [], resultado: "Pass" })) });
beforeEach(() => { vi.stubEnv("R22_AUDITORIA", "1"); vi.stubEnv("FIDELIDADE_BLOQUEANTE", "0"); vi.stubEnv("FIDELIDADE", "0"); vi.stubGlobal("fetch", vi.fn(async () => { throw Error("Nenhuma API nesta prova"); })); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("fiação R22 em contexto e portão", () => {
    it("motor recebe destinos inferidos, oferta e instruções; OFF mantém contexto anterior", () => {
        const pref = preferenciasSchema.parse({ conhecimento_founder: { historia: audit.informacoes[0].texto }, auditoria_founder: audit });
        const c = montarContexto(DEMOS[0].brand, pref);
        expect(c.conhecimento_founder?.historia).not.toContain("AzulInterno");
        expect(montarPromptMotor(c)).toContain("AUDITORIA R22");
        vi.stubEnv("R22_AUDITORIA", "0");
        expect(montarPromptMotor(montarContexto(DEMOS[0].brand, pref))).not.toContain("AUDITORIA R22");
    });
    it("Pass do juiz não libera informação só de contexto nem preço não autorizado", async () => {
        const llm = juiz();
        for (const t of [audit.informacoes[0].texto, "O pacote custa R$ 199"]) {
            const r = await julgarFidelidade(llm, post(t), [t], { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: audit });
            expect(r.verificacao).toBe("concluida");
            expect(r.portao.length).toBeGreaterThan(0);
        }
        expect(llm.gerar.mock.calls[0][0]).toContain("AUDITORIA R22");
    });
    it("paráfrase privada entra na instrução do juiz e seu achado verificado bloqueia", async () => {
        const p = post("A parceria é com a AzulInterno");
        const llm = { nome: "mock", gerar: vi.fn<(s: string, p: string) => Promise<string>>(async () => JSON.stringify({ critica: "Não tem autorização para revelar o fornecedor", achados: [{ tipo: "detalhe", trecho: p.gancho, por_que: "Paráfrase de informação só contexto" }], resultado: "Fail" })) };
        const r = await julgarFidelidade(llm, p, [audit.informacoes[0].texto], { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: audit });
        expect(r.portao.length).toBeGreaterThan(0);
        expect(llm.gerar.mock.calls[0][1]).toContain("so_contexto");
    });
    it("R22 sozinho produz carimbo bloqueante e muda hash se muda o destino", async () => {
        const p = post(audit.informacoes[0].texto), a = { ...structuredClone(DEMOS[0]), posts: [p] } as Analise, llm = juiz();
        const primeiro = await conferirFidelidadeFinal(a, { llm, fontes: { textos: [p.gancho], conta: { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: audit } } });
        expect(motivoDoBloqueioFiel(primeiro.posts[0])).toBeTruthy();
        const autorizado = { ...audit, informacoes: audit.informacoes.map(i => ({ ...i, destino: "fala_texto" as const })) };
        const segundo = await conferirFidelidadeFinal(primeiro, { llm, fontes: { textos: [p.gancho], conta: { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: autorizado } } });
        expect(segundo.posts[0].fidelidade_publicacao?.estado).toBe("aprovado");
        expect(segundo.posts[0].fidelidade_publicacao?.fontes_hash).not.toBe(primeiro.posts[0].fidelidade_publicacao?.fontes_hash);
    });
    it("sem juiz ou contrato sem fontes continua bloqueado", async () => {
        const a = { ...structuredClone(DEMOS[0]), posts: [post("Custa R$ 99")] } as Analise;
        expect((await conferirFidelidadeFinal(a, { llm: null })).posts[0].fidelidade_publicacao?.estado).toBe("bloqueado");
    });
});
describe("confirmação no fluxo já existente", () => {
    function repoContexto() { let dados: unknown = preferenciasSchema.parse({}), versao = 1; return { carregar: vi.fn(async () => ({ dados, versao, atualizado_em: "hoje" })), salvar: vi.fn(async (_s: unknown, i: {
            versaoEsperada: number;
            dados: unknown;
        }) => { if (i.versaoEsperada !== versao)
            return { kind: "conflict" as const }; dados = i.dados; return { kind: "ok" as const, versao: ++versao, atualizado_em: "hoje" }; }) }; }
    it("PUT normal não aceita confirmação forjada e preserva estado server-owned", async () => {
        const r = repoContexto(), s = criarConfirmacaoRegras(r), p = await s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" });
        const service = createContextoService(r);
        await service.salvar(scope, { versaoEsperada: 2, dados: { [CAMPO_CONFIRMACOES]: { versao: 1, propostas: [{ ...p, estado: "aceita" }] } } });
        expect(await s.paraMotor(scope)).toEqual([]);
        expect((await s.listar(scope))[0].estado).toBe("pendente");
    });
    it("nota que ensinaria regra gera proposta e nunca salva/reforça regra sem aceite", async () => {
        const context = repoContexto(), confirmacao = criarConfirmacaoRegras(context);
        const repository = { listarRegras: vi.fn(async () => []), salvarRegra: vi.fn(async () => null) } as unknown as AprendizadoRepository;
        const service = createAprendizadoService(repository, { embeddar: async () => null, extrairRegra: async () => ({ acao: "nova", regra: "Evitar abreviações" }), confirmacaoRegrasR22: confirmacao });
        const d = { tipo: "post", perfil: "empresa", decisao: "recusado", motivos: ["outro"], motivo_livre: "Prefiro palavras por extenso", post: post("Uma frase"), edicao: null, analise_id: "a", post_id: "p" } as unknown as DecisaoParaGravar;
        await service.aprenderComDecisao(scope, d, "nota1");
        expect(repository.salvarRegra).not.toHaveBeenCalled();
        expect((await confirmacao.listar(scope))[0]).toMatchObject({ estado: "pendente", regra: "Evitar abreviações" });
    });
});
it("regra legada não confirmada fica fora do motor R22, a aceita entra e invalida assinatura", async () => {
    let dados: unknown = preferenciasSchema.parse({}), versao = 1;
    const ctx = { carregar: async () => ({ dados, versao, atualizado_em: "hoje" }), salvar: async (_s: unknown, i: {
            versaoEsperada: number;
            dados: unknown;
        }) => { if (i.versaoEsperada !== versao)
            return { kind: "conflict" as const }; dados = i.dados; return { kind: "ok" as const, versao: ++versao, atualizado_em: "hoje" }; } };
    const conf = criarConfirmacaoRegras(ctx);
    const repository = { listarRegras: async () => [{ id: "r1", perfil: "empresa", regra: "Regra antiga não confirmada", ativa: true, evidencias: 5, atualizado_em: "hoje" }], resumoDecisoes: async () => ({ total: 1, aprovados: 0, ultima: "hoje" }), temasRecusados: async () => [] } as unknown as AprendizadoRepository;
    const service = createAprendizadoService(repository, { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" }), confirmacaoRegrasR22: conf });
    const antes = await service.paraMotor(scope, "Reparos");
    expect(antes.regras).toEqual([]);
    const proposta = await conf.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" });
    await conf.responder(scope, proposta.id, { acao: "aceitar", revisao: 0 });
    const depois = await service.paraMotor(scope, "Reparos");
    expect(depois.regras).toEqual([{ perfil: "empresa", regra: "Evitar abreviações" }]);
    expect(depois.assinatura).not.toBe(antes.assinatura);
    vi.stubEnv("R22_AUDITORIA", "0");
    expect((await service.paraMotor(scope, "Reparos")).regras[0].regra).toBe("Regra antiga não confirmada");
});
it("mudança de direção visual depois do carimbo exige conferir novamente", async () => {
    const a = { ...structuredClone(DEMOS[0]), posts: [post("Um reparo bem explicado")] } as Analise;
    const pronta = await conferirFidelidadeFinal(a, { llm: juiz(), fontes: { textos: ["Um reparo bem explicado"], conta: { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: audit } } });
    const adulterada = { ...pronta.posts[0], direcao_capa: { cena: audit.informacoes[0].texto, estilo: "fotografia" as const } };
    expect(motivoDoBloqueioFiel(adulterada)).toBeTruthy();
});
it("juiz lê também a direção visual e valida citação de paráfrase privada na cena", async () => {
    const cena = "Uma placa que identifica AzulInterno como fornecedor";
    const p = { ...post("Um reparo bem explicado"), direcao_capa: { cena, estilo: "fotografia" as const } };
    const llm = { nome: "mock", gerar: vi.fn<(s: string, p: string) => Promise<string>>(async () => JSON.stringify({ critica: "Identifica fornecedor privado", achados: [{ tipo: "detalhe", trecho: cena, por_que: "Paráfrase só contexto na imagem" }], resultado: "Fail" })) };
    const r = await julgarFidelidade(llm, p, [audit.informacoes[0].texto], { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: audit });
    expect(llm.gerar.mock.calls[0][1]).toContain(cena);
    expect(r.verificacao).toBe("concluida");
    expect(r.portao.length).toBeGreaterThan(0);
});
it("restrições da conta não substituem fontes reais para aprovar", async () => {
    const llm = juiz();
    const a = { ...structuredClone(DEMOS[0]), posts: [post("Um reparo bem explicado")] } as Analise;
    const r = await conferirFidelidadeFinal(a, { llm, fontes: { textos: [], conta: { marca: "Empresa", voz: { tipo: "marca" }, auditoria_r22: audit } } });
    expect(r.posts[0].fidelidade_publicacao?.estado).toBe("bloqueado");
    expect(llm.gerar).not.toHaveBeenCalled();
});
