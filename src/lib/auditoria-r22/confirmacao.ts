import { createHash } from "node:crypto";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { preferenciasSchema, type Preferencias } from "@/lib/motor/contrato";
import type { ContextoRepository } from "@/lib/workspace/contexto";
import { auditoriaR22Ligada, entradaPropostaRegraSchema, propostaRegraSchema, propostaParaTela, respostaPropostaSchema, type EntradaPropostaRegra, type PropostaRegraFounder, type RespostaProposta } from "./contrato";
/** Campo exclusivamente server-owned no JSON existente da conta. Não pertence ao schema de entrada da tela. */
export const CAMPO_CONFIRMACOES = "confirmacoes_regras_r22";
const estadoSchema = z.object({ versao: z.literal(1), propostas: z.array(propostaRegraSchema).max(100) });
const scopeSchema = z.object({ userId: z.uuid(), workspaceId: z.uuid() });
const estado = (dados: unknown) => estadoSchema.parse((dados as Record<string, unknown> | undefined)?.[CAMPO_CONFIRMACOES] ?? { versao: 1, propostas: [] });
const dadosObjeto = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
/** PUT de contexto nunca aceita estado de confirmação do cliente, nem apaga o estado guardado no servidor. */
export function preservarConfirmacoesRegra(atual: unknown, dados: Preferencias, trocarMarca = false): Preferencias {
    if (trocarMarca || !dadosObjeto(atual)[CAMPO_CONFIRMACOES])
        return dados;
    return { ...dados, [CAMPO_CONFIRMACOES]: dadosObjeto(atual)[CAMPO_CONFIRMACOES] } as Preferencias;
}
/** Reutiliza o compare-and-set e a autorização do ContextoRepository; não precisa tabela ou migração. */
export function criarConfirmacaoRegras(repository: ContextoRepository) {
    const conferir = (scope: Scope) => { if (!auditoriaR22Ligada())
        throw Error("R22_AUDITORIA desligada"); scopeSchema.parse(scope); };
    async function mudar<T>(scope: Scope, f: (dados: Record<string, unknown>, propostas: PropostaRegraFounder[]) => {
        propostas: PropostaRegraFounder[];
        resultado: T;
        semMudanca?: boolean;
    }): Promise<T> {
        conferir(scope);
        for (let tentativa = 0; tentativa < 3; tentativa++) {
            const row = await repository.carregar(scope);
            const dados = dadosObjeto(row?.dados), atual = estado(dados);
            const novo = f(dados, atual.propostas);
            if (novo.semMudanca)
                return novo.resultado;
            const salvo = { ...dados, ...preferenciasSchema.parse(dados), [CAMPO_CONFIRMACOES]: estadoSchema.parse({ versao: 1, propostas: novo.propostas }) };
            if (Buffer.byteLength(JSON.stringify(salvo), "utf8") > 256000)
                throw Error("Contexto grande demais");
            const r = await repository.salvar(scope, { versaoEsperada: row?.versao ?? 0, dados: salvo });
            if (r.kind === "missing")
                throw Error("Conta não encontrada ou sem autorização");
            if (r.kind === "ok")
                return novo.resultado;
        }
        throw Error("O contexto mudou; recarregue a proposta");
    }
    return {
        async propor(scope: Scope, entrada: EntradaPropostaRegra) {
            const e = entradaPropostaRegraSchema.parse(entrada);
            return mudar(scope, (dados, propostas) => {
                const empresa = (dados.contexto_empresa as {
                    empresa?: string;
                } | undefined)?.empresa ?? "";
                const id = createHash("sha256").update(JSON.stringify([scope.workspaceId, e.perfil, empresa, e.regra.toLocaleLowerCase("pt-BR").replace(/\s+/g, " "), e.condicao])).digest("hex");
                const anterior = propostas.find(p => p.id === id);
                if (anterior)
                    return { propostas, resultado: propostaParaTela(anterior), semMudanca: true };
                const nova = propostaRegraSchema.parse({ ...e, id, empresa, estado: "pendente", revisao: 0 });
                return { propostas: [...propostas, nova], resultado: propostaParaTela(nova) };
            });
        },
        async listar(scope: Scope) { if (!auditoriaR22Ligada())
            return []; conferir(scope); const row = await repository.carregar(scope); return estado(row?.dados).propostas.map(propostaParaTela); },
        async responder(scope: Scope, id: string, entrada: RespostaProposta) {
            const r = respostaPropostaSchema.parse(entrada);
            return mudar(scope, (_dados, propostas) => {
                const a = propostas.find(p => p.id === id);
                if (!a)
                    throw Error("Proposta não encontrada nesta conta");
                if (a.revisao !== r.revisao)
                    throw Error("A proposta mudou; confirme a revisão atual");
                if (a.estado !== "pendente")
                    throw Error("Proposta já decidida");
                const b = propostaRegraSchema.parse({ ...a, revisao: a.revisao + 1, ...(r.acao === "editar" ? { regra: r.regra, condicao: r.condicao ?? a.condicao } : { estado: r.acao === "aceitar" ? "aceita" : "recusada", ...(r.acao === "aceitar" ? { confirmado_por: scope.userId, confirmado_em: new Date().toISOString() } : {}) }) });
                return { propostas: propostas.map(p => p.id === id ? b : p), resultado: propostaParaTela(b) };
            });
        },
        async paraMotor(scope: Scope, dominio?: string) {
            if (!auditoriaR22Ligada())
                return [];
            conferir(scope);
            const row = await repository.carregar(scope);
            return estado(row?.dados).propostas.filter(p => p.estado === "aceita" && p.confirmado_por === scope.userId && (!dominio || !p.empresa || p.empresa === dominio)).map(p => ({ perfil: p.perfil, regra: p.condicao === "Todos os posts deste perfil e desta marca" ? p.regra : `${p.condicao}: ${p.regra}` }));
        },
    };
}
/** Lazy para não formar ciclo contexto → preferências → contrato de auditoria. Nenhuma operação ao importar. */
export async function confirmacaoRegrasDoServidor() { const { supabaseContextoRepository } = await import("@/lib/workspace/contexto"); return criarConfirmacaoRegras(supabaseContextoRepository); }
