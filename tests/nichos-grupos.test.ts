// Os 35 nichos em grupos para os seletores do onboarding (chips da tela sem site e o seletor do Resumo).
import { describe, expect, it } from "vitest";
import { nichosPorGrupo } from "@/components/estudio/rotulos";
import { NICHOS } from "@/lib/types";

describe("nichosPorGrupo", () => {
  it("põe todos os nichos, cada um uma vez, com tecnologia e negócio digital primeiro", () => {
    const grupos = nichosPorGrupo();
    expect(grupos.map((g) => g.nome)).toEqual([
      "Tecnologia e negócio digital", "Profissionais liberais", "Saúde e bem-estar", "Varejo e consumo", "Serviços e experiências", "Indústria e negócios B2B",
    ]);
    const ids = grupos.flatMap((g) => g.nichos.map((n) => n.id));
    expect(ids.sort()).toEqual(NICHOS.map((n) => n.id).sort());
    expect(grupos[0].nichos.every((n) => !n.grupo)).toBe(true);
  });
});
