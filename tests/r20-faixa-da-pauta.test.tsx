// @vitest-environment jsdom
// Rodada 20 (auditoria 08/10): a pauta sem IA e a pauta fora da conta aparecem no topo do painel, impossíveis de não ver.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FaixaDaPauta } from "@/components/estudio/FaixaDaPauta";
import { DEMOS } from "@/lib/engine/demo";
import { AVISO_APRENDIZADO_INDISPONIVEL, AVISO_FORA_DA_CONTA, AVISO_MEMORIA_INDISPONIVEL } from "@/lib/engine/erros";
import type { Analise } from "@/lib/types";

const base = { ...DEMOS[0], origem: "ia", avisos: [] } as unknown as Analise;
afterEach(cleanup);

describe("faixa da pauta", () => {
  it("pauta com IA e guardada: nada aparece", () => {
    const { container } = render(<FaixaDaPauta analise={base} />);
    expect(container.innerHTML).toBe("");
  });

  it("pauta sem IA: alerta com o motivo e o que fazer; com conta, diz que os créditos voltaram", () => {
    render(<FaixaDaPauta analise={{ ...base, origem: "local" }} comConta />);
    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toMatch(/Esta pauta foi feita sem IA/);
    expect(alerta.textContent).toMatch(/Gere de novo/);
    expect(alerta.textContent).toMatch(/créditos dela voltaram/);
    expect(alerta.textContent).not.toMatch(/grátis|limite|por dia/i);
  });

  it("pauta fora da conta: pelo aviso do servidor ou pela confirmação que falhou", () => {
    render(<FaixaDaPauta analise={{ ...base, avisos: [AVISO_FORA_DA_CONTA] }} />);
    expect(screen.getByRole("alert").textContent).toMatch(/não ficou guardada na sua conta/);
    cleanup();
    render(<FaixaDaPauta analise={base} foraDaConta />);
    expect(screen.getByRole("alert").textContent).toMatch(/não ficou guardada na sua conta/);
  });

  it.each([AVISO_MEMORIA_INDISPONIVEL, AVISO_APRENDIZADO_INDISPONIVEL])("falha de personalização tem alerta visível: %s", aviso => {
    render(<FaixaDaPauta analise={{ ...base, avisos: [aviso] }} />);
    const texto = screen.getByRole("alert").textContent;
    expect(texto).toContain("Parte da sua personalização ficou indisponível");
    expect(texto).toContain(aviso);
    expect(texto).toContain("Confira os posts antes de usar");
    expect(texto).not.toMatch(/Esta pauta foi feita sem IA|créditos dela voltaram/);
  });

  it("as duas falhas convivem com os alertas anteriores", () => {
    render(<FaixaDaPauta analise={{ ...base, origem: "local", avisos: [AVISO_FORA_DA_CONTA, AVISO_MEMORIA_INDISPONIVEL, AVISO_APRENDIZADO_INDISPONIVEL] }} />);
    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Esta pauta foi feita sem IA");
    expect(alerta.textContent).toContain("Esta pauta não ficou guardada");
    expect(alerta.textContent).toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(alerta.textContent).toContain(AVISO_APRENDIZADO_INDISPONIVEL);
  });
});
