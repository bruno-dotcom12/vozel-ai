// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { SuaSemana, montarSemana } from "@/components/estudio/SuaSemana";
import { DEMOS } from "@/lib/engine/demo";

const analise = DEMOS[0];
afterEach(cleanup);

describe("Sua semana com posts já publicados", () => {
  it("uma frase só sobre os horários, sem selo 'teste' em cada item", () => {
    render(<SuaSemana analise={{ ...analise, calendario: analise.calendario.map((c) => ({ ...c, fonte: "teste" })) }} />);
    expect(screen.getByText("Horários em teste: a gente ajusta com os seus números.")).toBeTruthy();
    expect(screen.queryByText("teste")).toBeNull();
  });

  it("post fora do calendário aparece em 'Sem dia marcado' em vez de sumir", () => {
    const [primeiro, ...resto] = analise.calendario;
    const { semDia } = montarSemana({ ...analise, calendario: resto });
    expect(semDia.map((s) => s.id)).toEqual([primeiro.post_id]);
  });

  it("post publicado (pelo app ou Já postei) aparece como Publicado e sai da conta do que falta", () => {
    const primeiro = analise.calendario[0].post_id;
    const { slots } = montarSemana(analise, { posts: { [primeiro]: {} } });
    expect(slots.find((s) => s.id === primeiro)!.feito).toBe(true);
    expect(slots.filter((s) => s.tipo === "postar" && s.id !== primeiro).every((s) => !s.feito)).toBe(true);

    render(<SuaSemana analise={analise} feitos={{ posts: { [primeiro]: {} } }} />);
    const link = document.getElementById(`post-${primeiro}`) as HTMLElement;
    expect(within(link).getByText("Publicado")).toBeTruthy();
    expect(within(link).queryByText("Postar")).toBeNull();
  });

  it("publicado pelo app vai para o dia e a hora em que saiu; Já postei sem data fica no dia planejado", () => {
    const [a, b] = analise.calendario;
    const em = new Date(2026, 8, 29, 14, 5).toISOString();
    const { slots } = montarSemana(analise, { posts: { [a.post_id]: { pelo_app: { em } }, [b.post_id]: {} } });
    const pa = slots.find((s) => s.id === a.post_id)!;
    expect([pa.data, pa.horario, pa.feito]).toEqual(["2026-09-29", "14:05", true]);
    const pb = slots.find((s) => s.id === b.post_id)!;
    expect([pb.data, pb.horario, pb.feito]).toEqual([b.data, b.horario, true]);
    // A lista segue a ordem do dia em que cada coisa acontece (ou aconteceu).
    const chaves = slots.map((s) => s.data + s.horario);
    expect(chaves).toEqual([...chaves].sort());
  });

  it("sem nada publicado, tudo continua como Postar", () => {
    render(<SuaSemana analise={analise} />);
    expect(screen.queryByText("Publicado")).toBeNull();
    expect(screen.getAllByText("Postar").length).toBeGreaterThan(0);
  });
});
