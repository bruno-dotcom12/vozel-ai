import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auditoriaFounderSchema, informacaoFounderSchema, limitesOfertaSchema } from "@/lib/auditoria-r22/contrato";
import { inferirInformacoes, aplicarAuditoriaNoContexto } from "@/lib/auditoria-r22/contexto";
import { conferirAuditoriaPost, fontesComAuditoria, instrucoesAuditoria } from "@/lib/auditoria-r22/fidelidade";
import { criarConfirmacaoRegras } from "@/lib/auditoria-r22/confirmacao";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { ContextoRepository } from "@/lib/workspace/contexto";
import { DEMOS } from "@/lib/engine/demo";
import type { PostGerado } from "@/lib/types";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const p = (texto: string, cena = ""): PostGerado => ({ ...structuredClone(DEMOS[0].posts[0]), id: "p1", gancho: texto, slides: [{ titulo: texto, texto: "", cena }], legendas: { instagram: "", linkedin: "", x: "", facebook: "" }, hashtags: [], direcao_capa: { cena, estilo: "fotografia" } } as PostGerado);
const info = (texto: string, destino: "fala_texto" | "imagem" | "so_contexto", literal_obrigatorio = false) => ({ id: "info1", texto, destino, literal_obrigatorio, origem: "founder", fontes_ids: ["resposta1"] });
beforeEach(() => { vi.stubEnv("R22_AUDITORIA", "1"); vi.stubGlobal("fetch", vi.fn(async () => { throw Error("Rede proibida nesta prova"); })); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("destinos e oferta R22", () => {
    it("campos novos são opcionais e só contexto não aceita literal obrigatório", () => {
        expect(auditoriaFounderSchema.parse({})).toEqual({ informacoes: [] });
        expect(informacaoFounderSchema.safeParse(info("História privada", "so_contexto", true)).success).toBe(false);
        expect(limitesOfertaSchema.safeParse({ preco: "", incluido: [], nao_prometer: [] }).success).toBe(false);
    });
    it("infere destinos pelos campos já existentes sem pedir mais perguntas", () => {
        expect(inferirInformacoes([{ id: "a", campo: "diferencial", texto: "Fazemos reparos", origem: "founder" }, { id: "b", campo: "referencia_visual", texto: "Mesa de madeira", origem: "material" }, { id: "c", campo: "tom", texto: "Frases curtas", origem: "material" }]).map(i => i.destino)).toEqual(["fala_texto", "imagem", "so_contexto"]);
        expect(inferirInformacoes([{ id: "d", campo: "historia", texto: "Só contexto: meu número é privado", origem: "founder" }])[0].destino).toBe("so_contexto");
    });
    it("literal só vem de escolha explícita; inferência nunca exige publicar tudo", () => {
        expect(inferirInformacoes([{ id: "a", campo: "diferencial", texto: "Fazemos reparos", origem: "founder" }])[0].literal_obrigatorio).toBe(false);
        expect(informacaoFounderSchema.parse(info("Cuidar antes de trocar", "fala_texto", true)).literal_obrigatorio).toBe(true);
    });
    it("contexto privado e imagem saem dos campos publicáveis, com origem e destino preservados", () => {
        const ctx = { founder: { transcricao_audio: "Minha condição privada é confidencial" }, conhecimento_founder: { historia: "Minha condição privada é confidencial" }, outro: "Mesa de madeira clara" };
        const audit = auditoriaFounderSchema.parse({ informacoes: [info("Minha condição privada é confidencial", "so_contexto"), { ...info("Mesa de madeira clara", "imagem"), id: "i2" }] });
        const novo = aplicarAuditoriaNoContexto(ctx, audit);
        expect(novo.founder.transcricao_audio).not.toContain("condição privada");
        expect(novo.outro).not.toContain("Mesa de madeira");
        expect(novo.auditoria_r22.informacoes[0]).toMatchObject({ destino: "so_contexto", fontes_ids: ["resposta1"] });
        vi.stubEnv("R22_AUDITORIA", "0");
        expect(aplicarAuditoriaNoContexto(ctx, audit)).toBe(ctx);
    });
    it("só contexto não pode aparecer em gancho, legenda nem direção de imagem", () => {
        const audit = auditoriaFounderSchema.parse({ informacoes: [info("Meu código privado é ZK731", "so_contexto")] });
        for (const post of [p("Meu código privado é ZK731"), { ...p("Um reparo"), legendas: { instagram: "Meu código privado é ZK731" } } as PostGerado, p("Um reparo", "Meu código privado é ZK731")])
            expect(conferirAuditoriaPost(post, audit).length).toBeGreaterThan(0);
    });
    it("imagem orienta a cena e nunca vira texto da peça", () => {
        const audit = auditoriaFounderSchema.parse({ informacoes: [info("Mesa de madeira clara", "imagem")] });
        expect(conferirAuditoriaPost(p("Um reparo", "Mesa de madeira clara"), audit)).toEqual([]);
        expect(conferirAuditoriaPost(p("Mesa de madeira clara"), audit).length).toBeGreaterThan(0);
    });
    it("literal obrigatório conserva texto exato, inclusive pontuação", () => {
        const audit = auditoriaFounderSchema.parse({ informacoes: [info("Cuidar antes de trocar!", "fala_texto", true)] });
        expect(conferirAuditoriaPost(p("Cuidar antes de trocar!"), audit)).toEqual([]);
        expect(conferirAuditoriaPost(p("Cuidar antes de trocar."), audit).length).toBeGreaterThan(0);
    });
    it("sem oferta não permite preço, prazo de entrega nem promessa de resultado", () => {
        for (const t of ["O pacote custa R$ 99", "Entregamos em 3 dias", "Garantimos dobrar suas vendas"])
            expect(conferirAuditoriaPost(p(t), auditoriaFounderSchema.parse({})).length).toBeGreaterThan(0);
        expect(conferirAuditoriaPost(p("Veja como cuidar da sua mesa"), auditoriaFounderSchema.parse({}))).toEqual([]);
    });
    it("oferta explicitamente declarada permite somente seus termos", () => {
        const audit = auditoriaFounderSchema.parse({ limites_oferta: { incluido: ["Uma visita"], preco: "R$ 99", prazo: "3 dias", resultados: ["Relatório entregue"], nao_prometer: ["dobrar suas vendas"] } });
        expect(conferirAuditoriaPost(p("Uma visita por R$ 99. Entregamos em 3 dias."), audit)).toEqual([]);
        for (const t of ["Custa R$ 199", "Entregamos em 2 dias", "Garantimos dobrar suas vendas"])
            expect(conferirAuditoriaPost(p(t), audit).length).toBeGreaterThan(0);
    });
    it("preço correto em outra fonte não substitui limites da oferta", () => {
        const audit = auditoriaFounderSchema.parse({ informacoes: [info("O preço é R$ 99", "fala_texto")] });
        expect(conferirAuditoriaPost(p("O preço é R$ 99"), audit).length).toBeGreaterThan(0);
    });
    it("instrui o juiz a conferir paráfrases e altera hash de fontes se muda o destino", () => {
        const a = auditoriaFounderSchema.parse({ informacoes: [info("Bastidor privado", "so_contexto")] });
        const b = auditoriaFounderSchema.parse({ informacoes: [info("Bastidor privado", "fala_texto")] });
        expect(instrucoesAuditoria(a)).toContain("paráfrase");
        expect(fontesComAuditoria(["Fonte"], a)).not.toEqual(fontesComAuditoria(["Fonte"], b));
        vi.stubEnv("R22_AUDITORIA", "0");
        expect(conferirAuditoriaPost(p("Custa R$ 99"), a)).toEqual([]);
        const f = ["Fonte"];
        expect(fontesComAuditoria(f, a)).toBe(f);
    });
});
function memoria() {
    let dados: unknown = preferenciasSchema.parse({});
    let versao = 1;
    const repo: ContextoRepository = { carregar: vi.fn(async (s) => s.workspaceId === scope.workspaceId ? { dados, versao, atualizado_em: "hoje" } : null), salvar: vi.fn(async (s, input) => { if (s.workspaceId !== scope.workspaceId)
            return { kind: "missing" as const }; if (input.versaoEsperada !== versao)
            return { kind: "conflict" as const }; dados = structuredClone(input.dados); return { kind: "ok" as const, versao: ++versao, atualizado_em: "hoje" }; }) };
    return { repo, estado: () => dados };
}
describe("preferências permanentes só após confirmar", () => {
    it("propõe pergunta e 3 ações sem criar regra permanente", async () => {
        const m = memoria(), s = criarConfirmacaoRegras(m.repo);
        const proposta = await s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" });
        expect(proposta).toMatchObject({ pergunta: "Aplico em todos os posts?", estado: "pendente", revisao: 0 });
        expect(proposta.acoes.map(a => a.rotulo)).toEqual(["Aceitar", "Recusar", "Editar"]);
        expect(await s.paraMotor(scope)).toEqual([]);
    });
    it("editar mantém pendente e exige aceitar a revisão editada", async () => {
        const m = memoria(), s = criarConfirmacaoRegras(m.repo), a = await s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" });
        const b = await s.responder(scope, a.id, { acao: "editar", revisao: 0, regra: "Usar palavras por extenso" });
        expect(b.estado).toBe("pendente");
        expect(await s.paraMotor(scope)).toEqual([]);
        await expect(s.responder(scope, a.id, { acao: "aceitar", revisao: 0 })).rejects.toThrow();
        await s.responder(scope, a.id, { acao: "aceitar", revisao: b.revisao });
        expect(await s.paraMotor(scope)).toEqual([{ perfil: "empresa", regra: "Usar palavras por extenso" }]);
    });
    it("recusar, repetir nota ou tentar outra conta nunca ativa a regra", async () => {
        const m = memoria(), s = criarConfirmacaoRegras(m.repo), a = await s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" });
        await s.responder(scope, a.id, { acao: "recusar", revisao: 0 });
        expect(await s.paraMotor(scope)).toEqual([]);
        expect((await s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota2" })).id).toBe(a.id);
        await expect(s.responder({ ...scope, workspaceId: "44444444-4444-4444-8444-444444444444" }, a.id, { acao: "aceitar", revisao: 1 })).rejects.toThrow();
        await expect(s.responder(scope, a.id, { acao: "aceitar", revisao: 1 })).rejects.toThrow();
    });
    it("OFF não lê nem grava propostas", async () => {
        const m = memoria(), s = criarConfirmacaoRegras(m.repo);
        vi.stubEnv("R22_AUDITORIA", "0");
        expect(await s.paraMotor(scope)).toEqual([]);
        await expect(s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" })).rejects.toThrow();
        expect(m.repo.carregar).not.toHaveBeenCalled();
        expect(m.repo.salvar).not.toHaveBeenCalled();
    });
});
describe("concorrência e restrições negativas", () => {
    it("duas respostas simultâneas não aceitam nem sobrescrevem uma edição mais nova", async () => {
        const m = memoria(), s = criarConfirmacaoRegras(m.repo), a = await s.propor(scope, { regra: "Evitar abreviações", perfil: "empresa", origem_id: "nota1" });
        const respostas = await Promise.allSettled([s.responder(scope, a.id, { acao: "editar", revisao: 0, regra: "Usar palavras por extenso" }), s.responder(scope, a.id, { acao: "aceitar", revisao: 0 })]);
        expect(respostas.filter(r => r.status === "fulfilled")).toHaveLength(1);
        expect((await s.listar(scope))[0].revisao).toBe(1);
    });
    it("limite proibido pode ser declarado como exclusão, sem virar promessa", () => {
        const a = auditoriaFounderSchema.parse({ limites_oferta: { nao_prometer: ["dobrar suas vendas"] } });
        expect(conferirAuditoriaPost(p("Não prometemos dobrar suas vendas."), a)).toEqual([]);
    });
});
describe("comparações exatas de limites", () => {
    it("prazo de 13 dias não autoriza prometer 3 dias", () => {
        const audit = auditoriaFounderSchema.parse({ limites_oferta: { prazo: "13 dias" } });
        expect(conferirAuditoriaPost(p("Entregamos em 3 dias"), audit).length).toBeGreaterThan(0);
    });
    it("exclusão anterior não encobre promessa posterior", () => {
        const audit = auditoriaFounderSchema.parse({ limites_oferta: { nao_prometer: ["dobrar suas vendas"] } });
        expect(conferirAuditoriaPost(p("Não prometemos dobrar suas vendas. Podemos dobrar suas vendas."), audit).length).toBeGreaterThan(0);
    });
});
