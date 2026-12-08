import { describe, expect, it } from "vitest";
import { viraisParecidos } from "@/lib/radar/consultas";
import { itensDoArquivo } from "@/lib/virais";

// Auditoria B2 e A6: "Ver virais parecidos" só do nicho do post, com a base curada do nicho completando antes do vazio.
const todos = itensDoArquivo();
const nichoDe = new Map(todos.map((i) => [i.id, i.nicho]));

describe("viraisParecidos só do nicho", () => {
  it("virais_ref de outro nicho não aparecem; a base do nicho completa", async () => {
    const deFora = todos.filter((i) => i.nicho === "saas-b2b" && i.link_fonte).slice(0, 3).map((i) => i.id);
    const r = await viraisParecidos({ nicho: "ecommerce-dtc", ids: deFora, padrao_id: "carrossel--erro-comum", limite: 3 });
    expect(r.virais.length).toBe(3);
    for (const v of r.virais) {
      expect(nichoDe.get(v.id)).toBe("ecommerce-dtc");
      expect(v.origem).toBe("curadoria");
    }
  });

  it("padrão que o nicho não tem: completa com os melhores do nicho, nunca de fora", async () => {
    for (const nicho of ["healthtech", "servicos-locais", "fintech"] as const) {
      const r = await viraisParecidos({ nicho, padrao_id: "antes-depois--polemica", limite: 3 });
      expect(r.virais.length).toBeGreaterThan(0);
      for (const v of r.virais) expect(nichoDe.get(v.id)).toBe(nicho);
    }
  });

  it("mesmo formato do post primeiro, vídeo por último", async () => {
    const r = await viraisParecidos({ nicho: "ecommerce-dtc", padrao_id: "carrossel--erro-comum", limite: 6 });
    const formatos = r.virais.map((v) => v.formato);
    expect(formatos[0]).toBe("carrossel");
    const ultimoCarrossel = formatos.lastIndexOf("carrossel");
    expect(formatos.slice(0, ultimoCarrossel + 1).every((f) => f === "carrossel")).toBe(true);
    const primeiroVideo = formatos.indexOf("video");
    if (primeiroVideo >= 0) expect(formatos.slice(primeiroVideo).every((f) => f === "video")).toBe(true);
  });
});
