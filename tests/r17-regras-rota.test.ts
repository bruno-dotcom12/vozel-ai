import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, OPTIONS, POST } from "@/app/api/admin/regras/route";
import { ESTADOS_REGRA } from "@/lib/regras-motor/contrato";
import { criarProposta, decidirRegra, gravarProva, limparCacheDasRegras } from "@/lib/regras-motor/repositorio";
import { propostaExemplo, provaQueLiga } from "./r17-regras-fabrica";

let pasta: string;

beforeEach(() => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "regras-rota-"));
  vi.stubEnv("REGRAS_MOTOR_ARQUIVO", path.join(pasta, "regras.json"));
  vi.stubEnv("ADMIN_PASSWORD", "segredo");
  for (const v of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL", "DEMO_MODE", "REGRAS_MOTOR_SEM_BANCO"]) vi.stubEnv(v, "");
  limparCacheDasRegras();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(pasta, { recursive: true, force: true });
});

const cabecalho = { "x-admin-password": "segredo", "content-type": "application/json" };
const pedirGet = (query = "", headers: Record<string, string> = cabecalho) => GET(new Request(`http://local/api/admin/regras${query}`, { headers }));
const pedirPost = (corpo: unknown, headers: Record<string, string> = cabecalho) =>
  POST(new Request("http://local/api/admin/regras", { method: "POST", headers, body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) }));

const origem = [{ nota_id: "amostra-teste-1", post_id: "r17-aaaaaaaaaa", frase: "a história ficou confusa e ninguém sabe quem pediu", amostra: "data/qualidade/r17/amostra", nicho: "pets", termos: ["Thor"] }];
const criar = () => criarProposta({ proposta: propostaExemplo(), origem, sob_medida: { passou: true, achados: [] } });

/** Texto de tela: sem travessão, sem a palavra proibida. */
const textoLimpo = (t: unknown) => typeof t === "string" && !/—|grátis|gratuito|\bfree\b/i.test(t);

describe("/api/admin/regras: acesso", () => {
  it("sem a senha do admin, 401 em português", async () => {
    for (const r of [await pedirGet("", {}), await pedirPost({ id: "x", acao: "aprovar" }, {})]) {
      expect(r.status).toBe(401);
      expect(textoLimpo((await r.json()).erro)).toBe(true);
    }
  });

  it("OPTIONS responde 204 com CORS", async () => {
    expect(OPTIONS().status).toBe(204);
  });
});

describe("GET /api/admin/regras", () => {
  it("sem regras: lista vazia, os seis estados na contagem e o aviso do arquivo local", async () => {
    const r = await pedirGet();
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.regras).toEqual([]);
    expect(Object.keys(corpo.contagem).sort()).toEqual([...ESTADOS_REGRA].sort());
    expect(Object.values(corpo.contagem).every((n) => n === 0)).toBe(true);
    expect(corpo.armazenamento).toBe("local");
    expect(textoLimpo(corpo.aviso) && corpo.aviso.length > 0).toBe(true);
  });

  it("devolve a mais nova primeiro; o filtro por estado não muda a contagem", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-07T10:00:00Z"));
    const a = await criar();
    vi.setSystemTime(new Date("2026-10-07T11:00:00Z"));
    const b = await criar();
    await decidirRegra(a.id, { acao: "recusar" });
    const todas = await (await pedirGet()).json();
    expect(todas.regras.map((x: { id: string }) => x.id)).toEqual([b.id, a.id]);
    const so = await (await pedirGet("?estado=proposta")).json();
    expect(so.regras.map((x: { id: string }) => x.id)).toEqual([b.id]);
    expect(so.contagem).toMatchObject({ proposta: 1, recusada: 1, ligada: 0 });
  });

  it("estado que não existe: 400", async () => {
    const r = await pedirGet("?estado=ligadinha");
    expect(r.status).toBe(400);
    expect(textoLimpo((await r.json()).erro)).toBe(true);
  });

  it("produção sem banco: 503 com a mensagem do ambiente", async () => {
    vi.stubEnv("VERCEL", "1");
    const r = await pedirGet();
    expect(r.status).toBe(503);
    expect(textoLimpo((await r.json()).erro)).toBe(true);
  });
});

describe("POST /api/admin/regras", () => {
  it("corpo que não é JSON, sem id ou com ação desconhecida: 400", async () => {
    for (const corpo of ["isto não é json", {}, { id: "não é uuid", acao: "aprovar" }, { id: "00000000-0000-4000-8000-000000000001", acao: "explodir" }]) {
      const r = await pedirPost(corpo);
      expect(r.status).toBe(400);
      expect(textoLimpo((await r.json()).erro)).toBe(true);
    }
  });

  it("aprovar leva a 'aprovada' e devolve a regra", async () => {
    const regra = await criar();
    const r = await pedirPost({ id: regra.id, acao: "aprovar" });
    expect(r.status).toBe(200);
    expect((await r.json()).regra).toMatchObject({ id: regra.id, estado: "aprovada" });
  });

  it("id que não existe: 404", async () => {
    const r = await pedirPost({ id: "00000000-0000-4000-8000-0000000000ff", acao: "aprovar" });
    expect(r.status).toBe(404);
    expect(textoLimpo((await r.json()).erro)).toBe(true);
  });

  it("ação fora do estado: 409 com a regra como está", async () => {
    const regra = await criar();
    await decidirRegra(regra.id, { acao: "recusar" });
    const r = await pedirPost({ id: regra.id, acao: "aprovar" });
    expect(r.status).toBe(409);
    const corpo = await r.json();
    expect(corpo.regra).toMatchObject({ id: regra.id, estado: "recusada" });
    expect(textoLimpo(corpo.erro)).toBe(true);
  });

  it("recusar e desligar levam o comentário", async () => {
    const a = await criar();
    const recusada = await (await pedirPost({ id: a.id, acao: "recusar", comentario: "é gosto deste post" })).json();
    expect(recusada.regra).toMatchObject({ estado: "recusada", comentario_bruno: "é gosto deste post" });

    const b = await gravarProva((await decidirRegra((await criar()).id, { acao: "aprovar" })).id, provaQueLiga);
    const desligada = await (await pedirPost({ id: b.id, acao: "desligar", comentario: "atrapalhou" })).json();
    expect(desligada.regra).toMatchObject({ estado: "desligada", comentario_bruno: "atrapalhou" });
  });

  it("editar e aprovar: respeita os limites (400), a trava sob medida (422 com os achados) e aprova quando está certo", async () => {
    const regra = await criar();
    const curto = await pedirPost({ id: regra.id, acao: "editar_e_aprovar", principio: "curto" });
    expect(curto.status).toBe(400);
    expect(textoLimpo((await curto.json()).erro)).toBe(true);

    const sob = await pedirPost({ id: regra.id, acao: "editar_e_aprovar", principio: "Como o Thor fez, mostre quem age e o que está em jogo logo na capa do post." });
    expect(sob.status).toBe(422);
    const corpo = await sob.json();
    expect(corpo.achados.length).toBeGreaterThan(0);
    expect(corpo.achados[0]).toEqual({ trecho: expect.any(String), de_onde: expect.any(String) });
    expect(textoLimpo(corpo.erro)).toBe(true);

    const ok = await pedirPost({ id: regra.id, acao: "editar_e_aprovar", principio: "O leitor precisa saber, na primeira lâmina, quem age e o que está em jogo.", pergunta: null, comentario: "mais direto" });
    expect(ok.status).toBe(200);
    expect((await ok.json()).regra).toMatchObject({ estado: "aprovada", comentario_bruno: "mais direto", pergunta: null });
  });

  it("pergunta com formato errado: 400", async () => {
    const regra = await criar();
    const r = await pedirPost({ id: regra.id, acao: "editar_e_aprovar", pergunta: { texto: "curta" } });
    expect(r.status).toBe(400);
  });

  it("produção sem banco: 503", async () => {
    vi.stubEnv("VERCEL", "1");
    const r = await pedirPost({ id: "00000000-0000-4000-8000-000000000001", acao: "aprovar" });
    expect(r.status).toBe(503);
  });
});
