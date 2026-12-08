// Rodada 22, Onda 2: o render local (scripts e prévias) precisa mandar os mesmos zooms que a tarefa do VPS recebe.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fixtureReal } from "./helpers-r22";

const chamadas: { zooms?: unknown[] }[] = [];
vi.mock("@/lib/video/tarefa-midia", async (original) => ({
  ...(await original<typeof import("@/lib/video/tarefa-midia")>()),
  renderizarParaArquivo: vi.fn(async (p: { pasta: string; zooms?: unknown[] }) => {
    chamadas.push({ zooms: p.zooms });
    await mkdir(p.pasta, { recursive: true });
    const arquivo = path.join(p.pasta, "final.mp4");
    await writeFile(arquivo, "mp4");
    return { arquivo, lufs: -14 };
  }),
}));

describe("renderizarVideo local", () => {
  it("passa os zooms do plano de movimento ao ffmpeg, como o servidor de vídeo", async () => {
    const { renderizarVideo } = await import("@/lib/video/render");
    const { tarefaDeRender } = await import("@/lib/video/tarefas");
    const { transcricao, edicao } = fixtureReal("estetica-draerickamarinho-18112319633013873");
    const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as never;
    const esperado = tarefaDeRender({ id: "x", conta_id: "x", r2_key: "x", edicao, transcricao }, falso, { mp4: "a", capa: "b" }, { retorno: "https://local/", segredo: "s" }).render!.zooms;
    expect(esperado?.length).toBeGreaterThan(0);
    await renderizarVideo("/tmp/entrada.mp4", edicao, transcricao);
    expect(chamadas.at(-1)?.zooms).toEqual(esperado);
  }, 60_000);
});
