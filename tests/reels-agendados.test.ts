// Reels agendado sem o limite de 6 dias: a rota do cron (de hora em hora, pelo Worker) e a migração 202610010073.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const enviar = vi.hoisted(() => vi.fn(async () => ({ enviados: 2, falharam: 0, pendentes: 0 })));
vi.mock("@/lib/video/publicar", () => ({ enviarReelsGuardados: enviar }));

import { GET } from "@/app/api/cron/reels-agendados/route";

const pedir = (auth?: string) => GET(new Request("https://app.teste/api/cron/reels-agendados", { headers: auth ? { authorization: auth } : {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  enviar.mockClear();
});

describe("cron dos Reels agendados", () => {
  it("sem o segredo, 401; com a Zernio desligada, não manda nada; ligada, só contagens", async () => {
    vi.stubEnv("CRON_SECRET", "s3gredo");
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer errado")).status).toBe(401);
    vi.stubEnv("ZERNIO_ENABLED", "");
    expect(await (await pedir("Bearer s3gredo")).json()).toMatchObject({ enviados: 0 });
    expect(enviar).not.toHaveBeenCalled();
    vi.stubEnv("ZERNIO_ENABLED", "1");
    expect(await (await pedir("Bearer s3gredo")).json()).toEqual({ enviados: 2, falharam: 0, pendentes: 0 });
    expect(enviar).toHaveBeenCalledWith({ limite: 50, prazoMs: 240_000 });
  });

  it("banco fora: 503 sem dado de conta", async () => {
    vi.stubEnv("CRON_SECRET", "s3gredo");
    vi.stubEnv("ZERNIO_ENABLED", "1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    enviar.mockRejectedValueOnce(new Error("guardados 08000"));
    const r = await pedir("Bearer s3gredo");
    expect(r.status).toBe(503);
  });

  it("migração: legenda do Reels guardado, índice do cron, funções refeitas a partir da 0040 (só aditiva)", () => {
    const sql = readFileSync("supabase/migrations/202610010073_rodada7_reels_guardados.sql", "utf8");
    expect(sql).toMatch(/alter table public\.publicacoes add column legenda text check \(pg_catalog\.char_length\(legenda\) <= 2200\)/);
    expect(sql).toMatch(/create index publicacoes_guardadas on public\.publicacoes \(agendado_para\)\s+where estado = 'agendado' and zernio_post_id is null/);
    expect(sql).toMatch(/insert into public\.publicacoes\(.*legenda\)/);
    expect(sql).toMatch(/zernio_post_id = case when p_campos \? 'zernio_post_id' then p_campos->>'zernio_post_id' else zernio_post_id end/);
    expect(sql).toMatch(/owner_user_id = p_actor_user_id/);
    expect(sql.match(/grant execute on function public\.\w+\([^)]*\) to service_role/g)).toHaveLength(2);
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b/i);
  });
});
