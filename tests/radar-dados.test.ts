import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { perfilCuradoSchema } from "@/lib/radar/perfis";

// Toda linha de data/radar/<nicho>.json precisa passar no mesmo esquema da semeadura (semearPerfisCurados).
const pasta = path.join(process.cwd(), "data", "radar");
const arquivos = readdirSync(pasta).filter((a) => a.endsWith(".json"));

describe("data/radar", () => {
  it.each(arquivos)("%s: todo perfil é válido para semear, sem @ repetido nem travessão", (a) => {
    const lista = JSON.parse(readFileSync(path.join(pasta, a), "utf8")) as Record<string, unknown>[];
    const invalidos = lista.flatMap((it) => {
      const r = perfilCuradoSchema.safeParse(it);
      return r.success ? [] : [`${String(it.usuario)}: ${r.error.issues.map((i) => i.path.join(".")).join(", ")}`];
    });
    expect(invalidos).toEqual([]);
    expect(lista.every((it) => it.nicho === a.replace(/\.json$/, ""))).toBe(true);
    expect(lista.filter((it) => /[—–]/.test(String(it.por_que ?? "")))).toEqual([]);
  });

  it("um perfil fica em um nicho só", () => {
    const todos = arquivos.flatMap((a) => (JSON.parse(readFileSync(path.join(pasta, a), "utf8")) as { usuario: string }[]).map((p) => p.usuario));
    expect(todos.length).toBe(new Set(todos).size);
  });
});
