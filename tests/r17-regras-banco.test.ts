import { readFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { armazemDoBanco, daLinha, SemTabela } from "@/lib/regras-motor/repositorio";
import { novaRegra } from "./r17-regras-fabrica";

const sql = readFileSync(path.join(__dirname, "../supabase/migrations/202610070220_rodada17_regras_motor.sql"), "utf8").replace(/--.*$/gm, "").replace(/\s+/g, " ");

/** Linha como o banco devolve: timestamps com fuso e sem os campos que o contrato não tem. */
const linhaDoBanco = (r = novaRegra()) => ({ ...r, criada_em: "2026-10-07T10:00:00+00:00", decidida_em: null, ligada_em: null });

function clienteFalso(resposta: { data?: unknown; error?: { code?: string; message: string } | null }) {
  const chamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      chamadas.push({ fn, args });
      return { data: resposta.data ?? null, error: resposta.error ?? null };
    },
    from: () => ({
      select: () => ({
        order: () => ({ range: async () => ({ data: [linhaDoBanco()], error: resposta.error ?? null }) }),
        eq: () => ({ maybeSingle: async () => ({ data: linhaDoBanco(), error: resposta.error ?? null }) }),
      }),
    }),
  } as unknown as SupabaseClient;
  return { cliente, chamadas };
}

describe("armazém do banco", () => {
  it("lê a linha do banco como regra do contrato, com a data em ISO", () => {
    const r = daLinha(linhaDoBanco());
    expect(r?.criada_em).toBe("2026-10-07T10:00:00.000Z");
    expect(daLinha({ id: "não é uuid" })).toBeNull();
    expect(daLinha(null)).toBeNull();
  });

  it("criar chama criar_regra_motor com os parâmetros que a função SQL declara", async () => {
    const regra = novaRegra();
    const { cliente, chamadas } = clienteFalso({ data: linhaDoBanco(regra) });
    const criada = await armazemDoBanco(cliente).criar(regra);
    expect(criada.id).toBe(regra.id);
    expect(chamadas[0].fn).toBe("criar_regra_motor");
    expect(Object.keys(chamadas[0].args)).toEqual(["p_regra"]);
    expect(sql).toContain("create function public.criar_regra_motor(p_regra jsonb)");
    // só as chaves que a função aceita
    const aceitas = [...sql.match(/k not in \(([^)]*)\)\) or coalesce\(p_regra/)![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(Object.keys(chamadas[0].args.p_regra as object).every((k) => aceitas.includes(k))).toBe(true);
  });

  it("mudar chama mudar_regra_motor com p_id, p_de e p_campos, e só com campos que a função aceita", async () => {
    const atual = novaRegra({ estado: "aprovada", decidida_em: "2026-10-07T10:00:00.000Z" });
    const { cliente, chamadas } = clienteFalso({ data: { status: "ok", regra: linhaDoBanco(atual) } });
    const r = await armazemDoBanco(cliente).mudar(atual.id, ["proposta"], { estado: "aprovada", decidida_em: "2026-10-07T10:00:00.000Z", comentario_bruno: "ok" });
    expect(r.status).toBe("ok");
    expect(chamadas[0].fn).toBe("mudar_regra_motor");
    expect(Object.keys(chamadas[0].args)).toEqual(["p_id", "p_de", "p_campos"]);
    expect(chamadas[0].args.p_de).toEqual(["proposta"]);
    expect(sql).toContain("create function public.mudar_regra_motor(p_id uuid, p_de text[], p_campos jsonb)");
    const aceitas = [...sql.match(/k not in \(([^)]*)\)\) then raise exception 'invalid motor rule change'/)![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(Object.keys(chamadas[0].args.p_campos as object).every((k) => aceitas.includes(k))).toBe(true);
  });

  it("devolve o estado que a regra tem quando alguém mudou antes, e nao_achou quando o id sumiu", async () => {
    const atual = novaRegra({ estado: "recusada", decidida_em: "2026-10-07T10:00:00.000Z" });
    const mudou = await armazemDoBanco(clienteFalso({ data: { status: "estado_mudou", regra: linhaDoBanco(atual) } }).cliente).mudar(atual.id, ["proposta"], { estado: "aprovada" });
    expect(mudou).toMatchObject({ status: "estado_mudou", regra: { estado: "recusada" } });
    const sumiu = await armazemDoBanco(clienteFalso({ data: { status: "nao_achou" } }).cliente).mudar(atual.id, ["proposta"], { estado: "aprovada" });
    expect(sumiu).toEqual({ status: "nao_achou" });
  });

  it("tabela ou função que não existem viram SemTabela, com a mensagem da migração", async () => {
    for (const code of ["42P01", "PGRST205", "PGRST202"]) {
      const a = armazemDoBanco(clienteFalso({ error: { code, message: "x" } }).cliente);
      await expect(a.listar()).rejects.toBeInstanceOf(SemTabela);
      await expect(a.mudar("id", ["proposta"], {})).rejects.toThrow(/migração 202610070220/);
    }
    const outro = armazemDoBanco(clienteFalso({ error: { code: "XX000", message: "caiu" } }).cliente);
    await expect(outro.listar()).rejects.toThrow("caiu");
  });
});
