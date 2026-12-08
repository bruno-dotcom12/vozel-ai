import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { perfilCuradoSchema } from "@/lib/radar/perfis";
import { IDS_NICHO_A_CHEGAR } from "@/lib/engine/nichos-a-chegar";

// Listas curadas dos nichos a chegar (Rodada 8). Ficam em data/radar/novos/ até o nicho entrar em IDS_NICHO: a
// semeadura só lê data/radar/*.json, então nada daqui vai ao banco antes da hora. Quando o nicho entrar, o arquivo
// passa para data/radar/<id>.json e vale o teste de data/radar.
const pasta = path.join(process.cwd(), "data", "radar", "novos");
const principal = path.join(process.cwd(), "data", "radar");
const arquivos = existsSync(pasta) ? readdirSync(pasta).filter((a) => a.endsWith(".json")) : [];
// Rodada 9: os 24 nichos já entraram e a lista a chegar está vazia; o teste volta a valer quando houver nicho novo.
const schema = perfilCuradoSchema.extend({ nicho: IDS_NICHO_A_CHEGAR.length ? z.enum(IDS_NICHO_A_CHEGAR as unknown as [string, ...string[]]) : z.never() });
const ler = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>[];

describe.skipIf(!arquivos.length)("data/radar/novos", () => {
  it.each(arquivos)("%s: perfil válido, nicho a chegar, fonte fora do Instagram e sem travessão", (a) => {
    const lista = ler(path.join(pasta, a));
    const invalidos = lista.flatMap((it) => {
      const r = schema.safeParse(it);
      return r.success ? [] : [`${String(it.usuario)}: ${r.error.issues.map((i) => i.path.join(".")).join(", ")}`];
    });
    expect(invalidos).toEqual([]);
    expect(lista.every((it) => it.nicho === a.replace(/\.json$/, ""))).toBe(true);
    expect(lista.filter((it) => /instagram\.com/i.test(String(it.fonte ?? ""))).map((it) => it.usuario)).toEqual([]);
    expect(lista.filter((it) => /[—–]/.test(String(it.por_que ?? ""))).map((it) => it.usuario)).toEqual([]);
  });

  it("um perfil fica em um nicho só, também contra os 21 nichos atuais", () => {
    const atuais = readdirSync(principal).filter((a) => a.endsWith(".json")).flatMap((a) => ler(path.join(principal, a)).map((p) => p.usuario));
    const novos = arquivos.flatMap((a) => ler(path.join(pasta, a)).map((p) => p.usuario));
    const todos = [...atuais, ...novos];
    expect(todos.filter((u, i) => todos.indexOf(u) !== i)).toEqual([]);
  });
});
