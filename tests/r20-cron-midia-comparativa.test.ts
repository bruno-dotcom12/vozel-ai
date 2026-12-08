import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ coletar: vi.fn(async (_op: { midiaComparativa?: { reaproveitarIds: string[]; guardar: unknown } }) => ({ parou: null })), fonte: vi.fn(() => ({ id: "simulada" })), repo: vi.fn(() => ({ mock: true })), analisar: vi.fn() }));
vi.mock("@/lib/radar/coleta", () => ({ coletarRadar: mocks.coletar }));
vi.mock("@/lib/radar/fontes", () => ({ fonteDeColeta: mocks.fonte, motivoRadarDesligado: () => "Sem fonte configurada" }));
vi.mock("@/lib/radar/banco", () => ({ repositorioRadar: mocks.repo }));
vi.mock("@/lib/radar/analise", () => ({ analisarViraisPendentes: mocks.analisar }));
import { rodarRadar } from "@/lib/radar/cron";
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
describe("Cron conecta a chave nova sem executar serviços", () => {
  it.each([undefined, "0", "on"])("OFF %s não entrega hook de mídia ao coletor", async (valor) => {
    vi.stubEnv("RADAR_MIDIA_COMPARATIVA", valor); await rodarRadar();
    expect(mocks.coletar).toHaveBeenCalledOnce(); expect(mocks.coletar.mock.calls[0][0]).not.toHaveProperty("midiaComparativa");
  });
  it("ON entrega hook existente e limita reaproveitamento a 40, sem executar storage", async () => {
    vi.stubEnv("RADAR_MIDIA_COMPARATIVA", "1"); vi.stubEnv("RADAR_MIDIA_REAPROVEITAR_IDS", Array.from({ length: 60 }, (_, i) => `id${i}`).join(","));
    for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_VIDEOS"]) vi.stubEnv(k, "simulado");
    vi.stubEnv("RADAR_MIDIA_TETO_GLOBAL_BYTES", "20000000000"); vi.stubEnv("RADAR_MIDIA_TETO_SEMANAL_BYTES", "5000000000");
    await rodarRadar();
    const op = mocks.coletar.mock.calls[0][0];
    expect(op.midiaComparativa!.reaproveitarIds).toHaveLength(40); expect(typeof op.midiaComparativa!.guardar).toBe("function"); expect(mocks.analisar).not.toHaveBeenCalled();
  });
  it("ON sem tetos não amplia Meta nem conecta armazenamento", async () => {
    vi.stubEnv("RADAR_MIDIA_COMPARATIVA", "1"); vi.stubEnv("RADAR_MIDIA_TETO_GLOBAL_BYTES", undefined);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await rodarRadar();
    expect(mocks.coletar.mock.calls[0][0]).not.toHaveProperty("midiaComparativa");
    expect(aviso).toHaveBeenCalledOnce(); aviso.mockRestore();
  });
});
