// @vitest-environment jsdom
// Auditoria da noite (Prisma, A11): alvos de toque abaixo de 44 px nas telas novas.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CampoQuantidade } from "@/components/onboarding/AjustesRedes";

afterEach(cleanup);

describe("alvos de 44 px", () => {
  it("a quantidade de posts (3, 6, 9, 12) tem 44 px de altura e largura", () => {
    render(<CampoQuantidade valor={6} onChange={() => {}} />);
    for (const q of ["3", "6", "9", "12"]) {
      const b = screen.getByRole("button", { name: q });
      expect(b.className).toMatch(/\bh-11\b/);
      expect(b.className).toMatch(/\b(w|min-w)-11\b/);
    }
  });
});

describe("seta do slide no cartão (auditoria da noite, P1)", () => {
  it("área de toque de 44 px transparente, colada na borda; a marca visível é pequena e não cobre o título", async () => {
    const { SetaLamina } = await import("@/components/estudio/CarrosselArte");
    render(<SetaLamina lado="direita" rotulo="Próximo slide" onClick={() => {}} />);
    const b = screen.getByRole("button", { name: "Próximo slide" });
    expect(b.className).toMatch(/\bh-11\b/);
    expect(b.className).toMatch(/\bright-0\b/);
    expect(b.className).not.toMatch(/bg-white/);
    const marca = b.querySelector("span[aria-hidden]")!;
    expect(marca.className).toMatch(/\bh-6\b/);
  });
});

describe("alvos que sobraram na reauditoria (resumo e tom)", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = (f: string) => readFileSync(`src/components/onboarding/${f}`, "utf8");
  /** A classe do elemento que tem este texto (o className mais perto antes dele). */
  const classeAntes = (codigo: string, texto: string) => {
    const i = codigo.indexOf(texto);
    expect(i, texto).toBeGreaterThan(-1);
    const antes = codigo.slice(0, i);
    return antes.slice(antes.lastIndexOf("className=")).split("\n")[0];
  };

  it("'editar' da empresa, 'usar a sugestão nova' e o tom com 44 px", () => {
    const t = fonte("TelaAjustes.tsx");
    expect(classeAntes(t, `editar
              </button>
            </p>
          )}`)).toMatch(/min-h-11/);
    expect(classeAntes(t, `{semSite ? "usar a sugestão nova"`)).toMatch(/min-h-11/);
    expect(classeAntes(t, `/>
                    <span className="text-right text-tinta-2" aria-hidden>`)).toMatch(/\bh-11\b/);
  });

  it("'trocar' as cores do resumo com 44 px", () => {
    expect(classeAntes(fonte("ResumoNegocio.tsx"), `{trocarCores ? "fechar" : "trocar"}`)).toMatch(/min-h-11/);
  });
});
