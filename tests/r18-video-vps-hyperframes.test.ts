// Rodada 18 (Lente), Frente D: o servidor de render e o recurso "hyperframes". O /saude só o declara se a CLI e o Chrome existem no servidor (o site lê o /saude e só então manda B-roll;
// VPS que não declara degrada sozinho para o vídeo de hoje), e os links do B-roll valem as mesmas regras de endereço dos outros: só o R2.
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { criarServidor, enderecosPermitidos, type Configuracao, type Dependencias } from "../infra/render-vps/app/servidor.ts";
import type { TarefaMidia } from "@/lib/video/tarefa-midia";

const R2 = "https://conta.r2.cloudflarestorage.com";
const cfg: Configuracao = { segredo: "s".repeat(40), concorrencia: 1, filaMax: 3, origensRetorno: ["https://vozel.ai"], hostsArquivos: [".r2.cloudflarestorage.com"], fontes: "/fontes" };
const deps = (extra: Partial<Dependencias> = {}): Dependencias => ({
  executar: async (t) => ({ id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: true, ms: 1 }),
  fetch: async () => new Response(null, { status: 202 }), agora: () => Date.now(), esperar: async () => {}, log: () => {}, ...extra,
});

const ins = (url: string) => ({ ini_ms: 5000, fim_ms: 7500, cobertura: "tela_cheia" as const, movimento: "zoom-lento" as const, fonte: { tipo: "imagem" as const, url } });
const tarefaComBroll = (url: string): TarefaMidia => ({
  id: "t", tipo: "render", video_id: "v", ticket: "tk", entrada: `${R2}/o.mp4`, retorno: "https://vozel.ai/api/render/pronto",
  render: { trechos: [{ ini_ms: 0, fim_ms: 30_000 }], ass: "x", saida_mp4: `${R2}/f.mp4`, capa: null, broll: { insercoes: [ins(url)] } },
});

describe("enderecosPermitidos com B-roll", () => {
  it("a imagem do B-roll no R2 passa", () => {
    expect(enderecosPermitidos(tarefaComBroll(`${R2}/b0.jpg?sig=1`), cfg)).toBe(true);
  });

  it("a imagem de outro endereço não passa: o servidor não vira ponte para baixar de qualquer lugar", () => {
    expect(enderecosPermitidos(tarefaComBroll("https://exemplo.com/b0.jpg"), cfg)).toBe(false);
    expect(enderecosPermitidos(tarefaComBroll("https://169.254.169.254/latest/meta-data"), cfg)).toBe(false);
  });
});

describe("/saude e o recurso hyperframes", () => {
  let aberto: ReturnType<typeof criarServidor> | null = null;
  afterEach(() => { aberto?.servidor.close(); aberto = null; });

  async function saude(d: Dependencias) {
    aberto = criarServidor(cfg, d);
    const s = aberto.servidor.listen(0);
    await new Promise((ok) => s.once("listening", ok));
    const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/saude`);
    return (await r.json()) as { recursos: string[]; hyperframes_faltam?: string[] };
  }

  it("sem a conferência do HyperFrames, o recurso não é declarado (o VPS de hoje fica como está)", async () => {
    const d = await saude(deps());
    expect(d.recursos).not.toContain("hyperframes");
    expect(d.recursos).toEqual(expect.arrayContaining(["zooms", "amostra", "zoom-seco"]));
  });

  it("com a CLI e o Chrome, declara", async () => {
    const d = await saude(deps({ hyperframes: async () => ({ ok: true, versao: "0.8.140", faltam: [] }) }));
    expect(d.recursos).toContain("hyperframes");
  });

  it("com a CLI sem o Chrome, não declara e diz o que falta", async () => {
    const d = await saude(deps({ hyperframes: async () => ({ ok: false, versao: "0.8.140", faltam: ["chrome"] }) }));
    expect(d.recursos).not.toContain("hyperframes");
    expect(d.hyperframes_faltam).toEqual(["chrome"]);
  });

  it("a conferência que quebra não derruba o /saude: não declara", async () => {
    const d = await saude(deps({ hyperframes: async () => { throw new Error("x"); } }));
    expect(d.recursos).not.toContain("hyperframes");
  });
});
