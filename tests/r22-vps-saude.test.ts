// Rodada 22: o roteiro de teste do VPS (docs/rodada-22-video/teste-vps.md) confere o /saude por scripts/r22-vps-saude.ts. Aqui o conferidor é testado contra o que o código do servidor responde.
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { conferirSaude } from "../scripts/r22-vps-saude";
import { criarServidor, enderecosPermitidos, type Dependencias } from "../infra/render-vps/app/servidor.ts";
import { RECURSOS_MIDIA, VERSAO_CONTRATO_MIDIA, type TarefaMidia } from "@/lib/video/tarefa-midia";

const cfg = { segredo: "s".repeat(40), concorrencia: 1, filaMax: 3, origensRetorno: ["https://vozel.ai"], hostsArquivos: [".r2.cloudflarestorage.com"], fontes: "/fontes" };
const deps = (extra: Partial<Dependencias> = {}): Dependencias => ({
  executar: async () => { throw new Error("não usado"); }, fetch: async () => new Response(null, { status: 200 }), agora: () => Date.now(), esperar: async () => {}, log: () => {}, ...extra,
});
async function saudeDoCodigo(d: Dependencias) {
  const app = criarServidor(cfg, d);
  const s = app.servidor.listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  try { return await (await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/saude`)).json(); } finally { app.servidor.close(); }
}
const completo = { hyperframes: async () => ({ ok: true, versao: "0.8.140", faltam: [] }), rosto: async () => ({ ok: true, faltam: [] }) };

describe("conferirSaude contra o código do servidor", () => {
  it("servidor com tudo pronto: ok, contrato e os 8 recursos", async () => {
    const s = await saudeDoCodigo(deps(completo));
    expect(s.recursos).toEqual([...RECURSOS_MIDIA]);
    expect(s.contrato).toBe(VERSAO_CONTRATO_MIDIA);
    expect(conferirSaude(s)).toMatchObject({ ok: true, problemas: [] });
  });

  it("sem o detector de rosto: aponta rosto_faltam e o comando de diagnóstico", async () => {
    const s = await saudeDoCodigo(deps({ ...completo, rosto: async () => ({ ok: false, faltam: ["onnxruntime"] }) }));
    const r = conferirSaude(s);
    expect(r.ok).toBe(false);
    expect(r.problemas.join("\n")).toMatch(/"rosto" ausente[\s\S]*rosto_faltam: \["onnxruntime"\][\s\S]*docker compose/);
  });

  it("sem o HyperFrames: aponta hyperframes_faltam e o 'hyperframes doctor'", async () => {
    const s = await saudeDoCodigo(deps({ ...completo, hyperframes: async () => ({ ok: false, versao: null, faltam: ["chrome"] }) }));
    const r = conferirSaude(s);
    expect(r.ok).toBe(false);
    expect(r.problemas.join("\n")).toMatch(/hyperframes_faltam: \["chrome"\][\s\S]*hyperframes doctor/);
  });

  it("pacote antigo (contrato 1, sem recursos), ffmpeg incompleto e lixo são recusados", () => {
    expect(conferirSaude({ ok: true, contrato: 1, fila: 0, rodando: 0, concorrencia: 1 }).problemas.join("\n")).toMatch(/contrato[\s\S]*deveria ser 2[\s\S]*recursos. ausente/);
    expect(conferirSaude({ ok: false, faltam: ["libass"], contrato: 2, recursos: [], fila: 0, rodando: 0, concorrencia: 1 }).ok).toBe(false);
    expect(conferirSaude(null).ok).toBe(false);
    expect(conferirSaude("x").ok).toBe(false);
  });

  it("recurso antigo faltando (musica) é pedido de refazer o pacote; recurso que o site não conhece só avisa", () => {
    const base = { ok: true, contrato: 2, fila: 0, rodando: 0, concorrencia: 1, hyperframes: "0.8.140" };
    const sem = conferirSaude({ ...base, recursos: RECURSOS_MIDIA.filter((r) => r !== "musica") });
    expect(sem.problemas.join("\n")).toMatch(/"musica" ausente: pacote antigo/);
    const extra = conferirSaude({ ...base, recursos: [...RECURSOS_MIDIA, "futuro"] });
    expect(extra.ok).toBe(true);
    expect(extra.avisos.join("")).toMatch(/futuro/);
  });
});

describe("a trilha do render também só pode ser do R2", () => {
  const t = (musica: string): TarefaMidia => ({
    id: "t", tipo: "render", video_id: "v", ticket: "k", entrada: "https://c.r2.cloudflarestorage.com/o.mp4", retorno: "https://vozel.ai/api/render/pronto",
    render: { trechos: [{ ini_ms: 0, fim_ms: 1000 }], ass: "x", saida_mp4: "https://c.r2.cloudflarestorage.com/f.mp4", capa: null, musica: { url: musica, volume_db: -10 } },
  });
  it("R2 passa; outro endereço não", () => {
    expect(enderecosPermitidos(t("https://c.r2.cloudflarestorage.com/banco/musica/a.mp3?sig"), cfg)).toBe(true);
    expect(enderecosPermitidos(t("https://exemplo.com/a.mp3"), cfg)).toBe(false);
    expect(enderecosPermitidos(t("https://169.254.169.254/latest"), cfg)).toBe(false);
  });
});
