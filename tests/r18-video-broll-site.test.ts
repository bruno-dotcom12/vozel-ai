// Rodada 18 (Lente), Frente D: o lado do site do B-roll. A tarefa de render leva o plano só para quem declara o recurso "hyperframes" no /saude; o servidor que não o declara
// recebe o render de hoje (a segunda trava, no envio, tira o campo mesmo que a tarefa o traga). O vídeo de hoje não muda.
import { beforeEach, describe, expect, it } from "vitest";
import type { Transcricao } from "@/lib/video/contrato";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { estiloPadrao } from "@/lib/video/estilos-edicao";
import { RECURSOS_MIDIA, type TarefaBroll, type TarefaMidia } from "@/lib/video/tarefa-midia";
import { esquecerRecursos, provedorVps, tarefaDeRender, type VideoDaTarefa } from "@/lib/video/tarefas";

const palavras = Array.from({ length: 80 }, (_, i) => ({ texto: `palavra${i}`, ini_ms: 200 + i * 400, fim_ms: 200 + i * 400 + 300 }));
const t: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras, texto: "" };
const e = edicaoAutomatica(t, { duracao_s: 33, marca: { cor: "#7C3AED", fonte: "Inter" } });
const v: VideoDaTarefa = { id: "v", conta_id: "w", r2_key: "k", edicao: { ...e, estilo_edicao: estiloPadrao() }, transcricao: t };
const cliente = { linkLeitura: () => "https://x.r2.cloudflarestorage.com/a", linkEnvio: () => "https://x.r2.cloudflarestorage.com/b" } as unknown as Parameters<typeof tarefaDeRender>[1];
const op = { retorno: "https://vozel.ai/api/render/pronto", segredo: "s".repeat(40) };
const broll: TarefaBroll = { insercoes: [{ ini_ms: 6000, fim_ms: 8500, cobertura: "tela_cheia", movimento: "zoom-lento", fonte: { tipo: "imagem", url: "https://x.r2.cloudflarestorage.com/b0.jpg" } }] };
const SEM = new Set(RECURSOS_MIDIA.filter((r) => r !== "hyperframes"));
const COM = new Set(RECURSOS_MIDIA);

describe("tarefaDeRender com B-roll", () => {
  it("quem declara hyperframes recebe o plano", () => {
    const tarefa = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: COM, broll });
    expect(tarefa.render?.broll).toEqual(broll);
  });

  it("quem não declara recebe o render de hoje, sem o campo", () => {
    expect(tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: SEM, broll }).render?.broll).toBeUndefined();
  });

  it("sem plano, nada muda: o mesmo render de sempre", () => {
    const a = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: COM });
    const b = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: COM, broll: { insercoes: [] } });
    expect(a.render?.broll).toBeUndefined();
    expect(b.render?.broll).toBeUndefined();
  });
});

describe("provedorVps: a segunda trava", () => {
  beforeEach(() => esquecerRecursos());

  async function enviarComBroll(recursosDoVps: string[]) {
    let corpo = "";
    const f = (async (u: string, init?: RequestInit) => {
      if (String(u).endsWith("/saude")) return Response.json({ ok: true, contrato: 2, recursos: recursosDoVps });
      corpo = String(init?.body);
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;
    const tarefa: TarefaMidia = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: COM, broll });
    await provedorVps({ url: "https://vps.exemplo", segredo: "s".repeat(40), fetch: f }).enviar(tarefa);
    return JSON.parse(corpo) as TarefaMidia;
  }

  it("VPS sem o recurso: o B-roll sai da tarefa, o resto segue", async () => {
    const enviada = await enviarComBroll(["zooms", "amostra"]);
    expect(enviada.render?.broll).toBeUndefined();
    expect(enviada.render?.trechos.length).toBeGreaterThan(0);
  });

  it("VPS com o recurso: o B-roll vai", async () => {
    const enviada = await enviarComBroll([...RECURSOS_MIDIA]);
    expect(enviada.render?.broll?.insercoes).toHaveLength(1);
  });
});
