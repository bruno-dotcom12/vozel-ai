import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ESTADOS_REGRA, LIMITE_FRASE_NOTA, LIMITE_PERGUNTA, LIMITE_PRINCIPIO } from "@/lib/regras-motor/contrato";

const sql = readFileSync(path.join(__dirname, "../supabase/migrations/202610070220_rodada17_regras_motor.sql"), "utf8");
const semComentarios = sql.replace(/--.*$/gm, "");
const compacto = semComentarios.replace(/\s+/g, " ").toLowerCase();

describe("migração das regras do motor: confere com o contrato", () => {
  it("o check do estado tem exatamente os estados do contrato", () => {
    const m = compacto.match(/estado text not null default 'proposta' check \(estado in \(([^)]*)\)\)/);
    expect(m).not.toBeNull();
    const estados = [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect(estados.sort()).toEqual([...ESTADOS_REGRA].sort());
  });

  it("os limites de texto são os do contrato", () => {
    expect(compacto).toContain(`char_length(principio) between 20 and ${LIMITE_PRINCIPIO}`);
    expect(compacto).toContain(`char_length(pergunta->>'texto') between 10 and ${LIMITE_PERGUNTA}`);
    expect(compacto).toContain(`char_length(comentario_bruno) <= ${LIMITE_FRASE_NOTA}`);
  });

  it("é regra global: sem workspace_id, com RLS ligado e sem política para anon e authenticated", () => {
    expect(compacto).not.toContain("workspace_id");
    expect(compacto).toContain("alter table public.regras_motor enable row level security");
    expect(compacto).toContain("revoke all on public.regras_motor from public, anon, authenticated");
    expect(compacto).toContain("grant select on public.regras_motor to service_role");
    expect(compacto).not.toContain("create policy");
  });

  it("a escrita é só por função security definer, com o caminho de busca vazio e execução só para a service role", () => {
    for (const fn of ["criar_regra_motor", "mudar_regra_motor"]) {
      expect(compacto).toMatch(new RegExp(`create function public\\.${fn}\\([^)]*\\) returns jsonb language plpgsql security definer set search_path = ''`));
      expect(compacto).toContain(`revoke all on function public.${fn}`);
      expect(compacto).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role`));
    }
    expect(compacto).toContain("revoke insert, update, delete on public.regras_motor from service_role");
  });

  it("só aditiva: nada apaga nem muda o que já existe", () => {
    expect(compacto).not.toMatch(/\bdrop\b|\btruncate\b|\bdelete from\b|alter table (?!public\.regras_motor enable)/);
  });
});
