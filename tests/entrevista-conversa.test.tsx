// @vitest-environment jsdom
// Entrevista em conversa: uma pergunta escrita por vez, resposta por áudio ou texto, medidor "o que já tenho para os
// seus posts" e o fim com o que virou material. Também a entrada pelo e-mail de domingo, a queda para a entrevista
// antiga quando o servidor não tem a rota e a conversa de exemplo (inteira no aparelho). O Gravador é mockado: o
// comportamento dele tem cobertura em tests/gravador.test.tsx.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EntrevistaConversa } from "@/components/gravacao/EntrevistaConversa";
import {
  conversaNoServidor,
  leituraDoMedidor,
  motorDeExemplo,
  normalizar,
  novidades,
  PRIMEIRA_DE_EXEMPLO,
  resumoDaResposta,
  type ConversaResposta,
} from "@/lib/client/conversa";
import type { EntrevistaDaSemana } from "@/lib/client/gravacao";

vi.mock("@/components/gravacao/Gravador", () => ({
  Gravador: ({
    pergunta,
    rotuloGravar,
    onEscrito,
    onTranscrito,
    onTexto,
    textoInicial,
  }: {
    pergunta: string;
    rotuloGravar?: string;
    onTexto?: (t: string) => void;
    textoInicial?: string;
    onEscrito?: (t: string) => Promise<void> | void;
    onTranscrito: (r: { id: string; texto: string; duracaoS: number }) => void;
  }) => (
    <div>
      <button type="button" data-gravar onClick={() => onTranscrito({ id: "33333333-3333-4333-8333-333333333333", texto: "Tinha 40 faltas.", duracaoS: 42 })}>
        {rotuloGravar ?? "Gravar"}: {pergunta}
      </button>
      <button type="button" onClick={() => void Promise.resolve(onEscrito?.("Uma cliente quase cancelou em março. Depois voltou.")).catch(() => {})}>
        Escrever resposta
      </button>
      <textarea aria-label="Rascunho" defaultValue={textoInicial} onChange={(e) => onTexto?.(e.target.value)} />
    </div>
  ),
}));
vi.mock("@/components/gravacao/EntrevistaSemana", () => ({
  EntrevistaSemana: () => <p>Entrevista antiga</p>,
}));

const ENTREVISTA_ID = "11111111-1111-4111-8111-111111111111";
const entrevista: EntrevistaDaSemana = {
  id: ENTREVISTA_ID,
  semana: "2026-09-28",
  perguntas: [
    { id: "historia", texto: "Conte um cliente que quase desistiu.", motivo: "" },
    { id: "opiniao", texto: "O que o seu mercado entende errado?", motivo: "" },
  ],
  respostas: {},
  status: "aberta",
};

const resposta = (extra: Partial<ConversaResposta>): ConversaResposta => ({
  proxima: { tipo: "puxar_historia", pergunta: "E o que fez ela mudar de ideia?", tema: "Cliente" },
  medidor: 30,
  material: { historias: ["Cliente que quase cancelou em março"], numeros: [], opinioes: [] },
  ...extra,
});

/** Servidor de mentira: entrevista da semana, a sondagem da conversa e as respostas da conversa, em fila. */
function servidor(opcoes: { conversa?: "existe" | "404"; respostas?: ConversaResposta[] } = {}) {
  const pedidos: unknown[] = [];
  const fila = [...(opcoes.respostas ?? [])];
  const ok = (corpo: unknown, status = 200) => ({ ok: status < 400, status, json: async () => corpo });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: string, init?: RequestInit) => {
      const caminho = String(entrada);
      if (caminho === "/api/conta/entrevista") return ok({ entrevista });
      if (caminho === "/api/conta/entrevista/conversa") {
        if (opcoes.conversa === "404") return ok({ erro: "Não encontrado." }, 404);
        const corpo = JSON.parse(String(init?.body ?? "{}"));
        if (!corpo.resposta) return ok({ erro: "Pedido inválido.", codigo: "invalido" }, 400);
        pedidos.push(corpo);
        return ok(fila.shift() ?? resposta({ proxima: { tipo: "encerrar", pergunta: "" }, medidor: 100 }));
      }
      return ok({}, 404);
    }),
  );
  return { pedidos };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
  window.history.replaceState(null, "", "/app?aba=memoria");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("leitura da conversa", () => {
  it("resume a resposta na primeira frase, e o número na frase que tem número", () => {
    expect(resumoDaResposta("A clínica quase cancelou em março. Depois ela voltou.")).toBe("A clínica quase cancelou em março");
    expect(resumoDaResposta("Foi em março. Uma clínica quis cancelar.")).toBe("Foi em março. Uma clínica quis cancelar");
    expect(resumoDaResposta("Melhorou muito. Eram 40 faltas por mês, hoje 11.", "numeros")).toBe("Eram 40 faltas por mês, hoje 11");
    const longa = resumoDaResposta("palavra ".repeat(40), null, 30);
    expect(longa.endsWith("…")).toBe(true);
    expect(longa.length).toBeLessThanOrEqual(31);
  });

  it("acha só o que entrou de novo no material", () => {
    const antes = { historias: ["A"], numeros: [], opinioes: [] };
    const depois = { historias: ["A", "B"], numeros: ["40 faltas"], opinioes: [] };
    expect(novidades(antes, depois)).toEqual([
      { grupo: "historias", texto: "B" },
      { grupo: "numeros", texto: "40 faltas" },
    ]);
  });

  it("o medidor fala sem prometer, e a resposta do servidor é arrumada", () => {
    expect(leituraDoMedidor(0)).toBe("Nada ainda");
    expect(leituraDoMedidor(100)).toBe("Já dá para a próxima pauta");
    const r = normalizar({ proxima: { tipo: "mudar_tema", pergunta: " Outra? " }, medidor: 140, material: { historias: ["x", "", 3] } } as unknown as ConversaResposta);
    expect(r).toEqual({ proxima: { tipo: "mudar_tema", pergunta: "Outra?" }, medidor: 100, material: { historias: ["x"], numeros: [], opinioes: [] } });
  });

  it("a sondagem vê a rota pelo 400 e a falta dela pelo 404", async () => {
    servidor();
    expect(await conversaNoServidor()).toBe(true);
    servidor({ conversa: "404" });
    expect(await conversaNoServidor()).toBe(false);
  });
});

describe("conversa de exemplo", () => {
  it("vai do começo ao fim, enchendo o medidor e o material com as respostas", async () => {
    const motor = motorDeExemplo({ esperar: async () => {} });
    let p = PRIMEIRA_DE_EXEMPLO;
    const tipos: string[] = [];
    let ultima: ConversaResposta | null = null;
    for (let i = 0; i < 10; i++) {
      ultima = await motor.responder(p, { texto: `Resposta ${i}, com 12 clientes.` });
      tipos.push(ultima.proxima.tipo);
      if (ultima.proxima.tipo === "encerrar") break;
      p = { texto: ultima.proxima.pergunta, tipo: ultima.proxima.tipo };
    }
    expect(tipos).toContain("pedir_numero");
    expect(tipos).toContain("opiniao_contraria");
    expect(tipos).toContain("mudar_tema");
    expect(tipos.at(-1)).toBe("encerrar");
    expect(ultima!.medidor).toBe(100);
    expect(ultima!.material.historias.length).toBe(2);
    expect(ultima!.material.numeros).toHaveLength(1);
    expect(ultima!.material.opinioes).toHaveLength(1);
  });

  it("pular vai para outro assunto sem guardar nada", async () => {
    const motor = motorDeExemplo({ esperar: async () => {} });
    const r = await motor.responder(PRIMEIRA_DE_EXEMPLO, { pular: true });
    expect(r.proxima.tipo).toBe("opiniao_contraria");
    expect(r.medidor).toBe(0);
    expect(r.material.historias).toEqual([]);
  });
});

describe("EntrevistaConversa", () => {
  it("abre com a pergunta da semana e, respondendo por texto, traz a próxima e enche o medidor", async () => {
    const s = servidor({ respostas: [resposta({})] });
    render(<EntrevistaConversa />);
    expect(await screen.findByRole("heading", { name: "Conte um cliente que quase desistiu." })).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: "Escrever resposta" }));
    expect(await screen.findByRole("heading", { name: "E o que fez ela mudar de ideia?" })).toBeTruthy();
    expect(s.pedidos[0]).toEqual({
      entrevista_id: ENTREVISTA_ID,
      pergunta: { texto: "Conte um cliente que quase desistiu.", tipo: "entrevista", id: "historia" },
      resposta: { texto: "Uma cliente quase cancelou em março. Depois voltou." },
    });
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("30");
    expect(screen.getByText("Guardei uma história:")).toBeTruthy();
    expect(screen.getByText("1 história · 0 números · 0 opiniões")).toBeTruthy();
    // A troca feita fica na conversa, como entrevista impressa.
    expect(screen.getByText("Conte um cliente que quase desistiu.")).toBeTruthy();
  });

  it("áudio vai pelo id da gravação e mostra o que a IA entendeu", async () => {
    const s = servidor({ respostas: [resposta({ resposta_transcrita: "Eram 40 faltas por mês." })] });
    render(<EntrevistaConversa />);
    fireEvent.click(await screen.findByRole("button", { name: /Responder falando/ }));
    await screen.findByRole("heading", { name: "E o que fez ela mudar de ideia?" });
    expect(s.pedidos[0]).toMatchObject({ resposta: { gravacao_id: "33333333-3333-4333-8333-333333333333" } });
    expect(screen.getByText("Áudio de 0:42")).toBeTruthy();
    expect(screen.getByText("“Eram 40 faltas por mês.”")).toBeTruthy();
  });

  it("no fim mostra o que virou material e avisa quem usa", async () => {
    const fim = resposta({
      proxima: { tipo: "encerrar", pergunta: "Obrigado por contar." },
      medidor: 100,
      material: { historias: ["Cliente que quase cancelou"], numeros: ["De 40 para 11 faltas por mês"], opinioes: [] },
    });
    servidor({ respostas: [fim] });
    const onConcluida = vi.fn();
    render(<EntrevistaConversa onConcluida={onConcluida} />);
    fireEvent.click(await screen.findByRole("button", { name: "Escrever resposta" }));
    expect(await screen.findByRole("heading", { name: "Pronto. Já tenho material para a sua próxima pauta." })).toBeTruthy();
    expect(screen.getByText("De 40 para 11 faltas por mês")).toBeTruthy();
    expect(screen.queryByText("Opiniões")).toBeNull();
    expect(onConcluida).toHaveBeenCalledTimes(1);
  });

  it("\"Prefiro outro assunto\" manda o pulo, e parar mostra o que já foi guardado", async () => {
    const s = servidor({ respostas: [resposta({ proxima: { tipo: "mudar_tema", pergunta: "Qual pergunta você cansou de responder?" }, medidor: 0, material: { historias: [], numeros: [], opinioes: [] } }), resposta({ proxima: { tipo: "pedir_numero", pergunta: "Quantos por mês?" } })] });
    render(<EntrevistaConversa />);
    fireEvent.click(await screen.findByRole("button", { name: "Prefiro outro assunto" }));
    await screen.findByRole("heading", { name: "Qual pergunta você cansou de responder?" });
    expect(s.pedidos[0]).toMatchObject({ resposta: { pular: true } });
    fireEvent.click(screen.getByRole("button", { name: "Escrever resposta" }));
    await screen.findByRole("heading", { name: "Quantos por mês?" });
    fireEvent.click(screen.getByRole("button", { name: "Parar por aqui" }));
    expect(await screen.findByRole("heading", { name: "Guardei o que você contou até aqui." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar a conversa" }));
    expect(await screen.findByRole("heading", { name: "Quantos por mês?" })).toBeTruthy();
  });

  it("depois de recarregar, as respostas continuam à vista e a conversa segue de onde parou", async () => {
    servidor({ respostas: [resposta({})] });
    const { unmount } = render(<EntrevistaConversa />);
    fireEvent.click(await screen.findByRole("button", { name: "Escrever resposta" }));
    await screen.findByRole("heading", { name: "E o que fez ela mudar de ideia?" });
    fireEvent.change(screen.getByLabelText("Rascunho"), { target: { value: "Ela viu o relatório" } });
    unmount();

    servidor();
    render(<EntrevistaConversa />);
    expect(await screen.findByRole("heading", { name: "E o que fez ela mudar de ideia?" })).toBeTruthy();
    expect(screen.getByText("Conte um cliente que quase desistiu.")).toBeTruthy();
    expect(screen.getByText("Uma cliente quase cancelou em março. Depois voltou.")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("30");
    expect((screen.getByLabelText("Rascunho") as HTMLTextAreaElement).value).toBe("Ela viu o relatório");
  });

  it("com texto meio escrito, mudar de assunto pede um segundo toque", async () => {
    const s = servidor({ respostas: [resposta({ proxima: { tipo: "mudar_tema", pergunta: "Outro assunto?" } })] });
    render(<EntrevistaConversa />);
    await screen.findByRole("heading", { name: "Conte um cliente que quase desistiu." });
    fireEvent.change(screen.getByLabelText("Rascunho"), { target: { value: "Começo de resposta" } });
    fireEvent.click(screen.getByRole("button", { name: "Prefiro outro assunto" }));
    expect(screen.getByRole("alert").textContent).toMatch(/ainda não foi enviado/);
    expect(s.pedidos).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Descartar o texto e mudar de assunto" }));
    await screen.findByRole("heading", { name: "Outro assunto?" });
    expect(s.pedidos[0]).toMatchObject({ resposta: { pular: true } });
  });

  it("pelo e-mail de domingo abre na pergunta do e-mail, com o convite para falar", async () => {
    window.history.replaceState(null, "", "/app?aba=memoria&pergunta=opiniao&gravar=1");
    servidor();
    render(<EntrevistaConversa />);
    expect(await screen.findByRole("heading", { name: "O que o seu mercado entende errado?" })).toBeTruthy();
    expect(screen.getByText("Toque em Responder falando e conte do seu jeito. Um minuto basta.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.hasAttribute("data-gravar")).toBe(true));
    expect(window.location.search).toBe("?aba=memoria");
  });

  it("sem a rota da conversa no servidor, volta para a entrevista antiga", async () => {
    servidor({ conversa: "404" });
    render(<EntrevistaConversa />);
    expect(await screen.findByText("Entrevista antiga")).toBeTruthy();
  });

  it("de exemplo, conversa sem servidor nenhum", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<EntrevistaConversa exemplo />);
    expect(screen.getByRole("heading", { name: PRIMEIRA_DE_EXEMPLO.texto })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Escrever resposta" }));
    expect(await screen.findByRole("heading", { name: /mudar de ideia/ }, { timeout: 3000 })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("página de exemplo", () => {
  it("em produção só abre com EXEMPLOS_ENABLED=1; no desenvolvimento, sempre", async () => {
    const { exemplosLigados } = await import("@/lib/exemplos");
    expect(exemplosLigados({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(true);
    expect(exemplosLigados({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(false);
    expect(exemplosLigados({ NODE_ENV: "production", EXEMPLOS_ENABLED: "0" } as NodeJS.ProcessEnv)).toBe(false);
    expect(exemplosLigados({ NODE_ENV: "production", EXEMPLOS_ENABLED: "1" } as NodeJS.ProcessEnv)).toBe(true);
  });
});
