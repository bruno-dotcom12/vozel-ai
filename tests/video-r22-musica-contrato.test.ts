import { describe, expect, it } from "vitest";
import { lerTarefa, RECURSOS_MIDIA, type TarefaMidia } from "@/lib/video/tarefa-midia";
import { renderPedidoSchema } from "@/lib/video/contrato";

const tarefa = (musica: unknown): unknown => ({
  id: "t1", tipo: "render", video_id: "v1", ticket: "tk", entrada: "https://conta.r2.cloudflarestorage.com/o.mp4", retorno: "https://vozel.ai/api/render/pronto",
  render: { trechos: [{ ini_ms: 0, fim_ms: 30_000 }], ass: "x", saida_mp4: "https://conta.r2.cloudflarestorage.com/f.mp4", capa: null, ...(musica === undefined ? {} : { musica }) },
});

describe("contrato do render: música (R22)", () => {
  it("o recurso música existe no /saude", () => {
    expect(RECURSOS_MIDIA).toContain("musica");
  });

  it("aceita a trilha com link do R2 e volume; sem o campo a tarefa é a de hoje (sem música)", () => {
    const t = lerTarefa(tarefa({ url: "https://conta.r2.cloudflarestorage.com/musica/a.mp3?X-Amz=1", volume_db: 12.5 })) as TarefaMidia;
    expect(t.render?.musica).toEqual({ url: "https://conta.r2.cloudflarestorage.com/musica/a.mp3?X-Amz=1", volume_db: 12.5 });
    expect((lerTarefa(tarefa(undefined)) as TarefaMidia).render?.musica).toBeUndefined();
  });

  it.each([
    ["link que não é https", { url: "http://x/a.mp3", volume_db: 5 }],
    ["sem link", { volume_db: 5 }],
    ["volume fora de -30 a 30 dB", { url: "https://x/a.mp3", volume_db: 55 }],
    ["volume não numérico", { url: "https://x/a.mp3", volume_db: "alto" }],
    ["não é objeto", "https://x/a.mp3"],
  ])("recusa a tarefa: %s", (_n, musica) => {
    expect(lerTarefa(tarefa(musica))).toBeNull();
  });

  it("o pedido de render aceita sem corpo e só sem_trilha booleano", () => {
    expect(renderPedidoSchema.safeParse({}).success).toBe(true);
    expect(renderPedidoSchema.parse({ sem_trilha: true })).toEqual({ sem_trilha: true });
    expect(renderPedidoSchema.safeParse({ sem_trilha: "sim" }).success).toBe(false);
    expect(renderPedidoSchema.safeParse({ outra: 1 }).success).toBe(false);
  });
});
