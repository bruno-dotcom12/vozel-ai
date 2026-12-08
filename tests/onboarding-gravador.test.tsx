// @vitest-environment jsdom
// Com a conta ligada, PassoSaber e TelaTurbinar trocam o ditado do navegador (Web Speech) pelo Gravador
// (grava e transcreve no servidor) e a resposta gravada NÃO aparece como texto: o campo vira "Resposta gravada ✓"
// com a duração, e a transcrição vai por trás para as respostas (preferências). Sem conta, o ditado antigo continua,
// visível. O Gravador é mockado aqui: seu próprio comportamento já tem cobertura em tests/gravador.test.tsx.
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PassoSaber, SABER_VAZIO, type Saber } from "@/components/onboarding/PassoSaber";
import { TelaTurbinar, TURBO_VAZIO, type Turbo } from "@/components/onboarding/TelaTurbinar";
import { duracaoFalada, juntarResposta, lembrarResposta, PERGUNTAS_FOUNDER, respostaDoCampo } from "@/lib/client/onboarding";

type GravadorProps = {
  fonte: string;
  pergunta?: string;
  alimentarMemoria?: boolean;
  semEscrever?: boolean;
  rotuloGravar?: string;
  onOcupado?: (ocupado: boolean) => void;
  onTranscrito: (r: { id: string; texto: string; duracaoS: number }) => void;
};

/** O que o próximo "Simular gravação" devolve e quem avisou que está ocupado por último. */
const simulado = vi.hoisted(() => ({ texto: "texto falado", duracaoS: 72, ocupado: null as null | ((o: boolean) => void) }));

vi.mock("@/components/gravacao/Gravador", () => ({
  Gravador: ({ fonte, pergunta, alimentarMemoria, semEscrever, rotuloGravar, onOcupado, onTranscrito }: GravadorProps) => {
    simulado.ocupado = onOcupado ?? null;
    return (
      <button
        type="button"
        onClick={() => onTranscrito({ id: "g1", texto: simulado.texto, duracaoS: simulado.duracaoS })}
        data-fonte={fonte}
        data-alimentar-memoria={String(alimentarMemoria)}
        data-sem-escrever={String(!!semEscrever)}
        data-rotulo={rotuloGravar}
      >
        Simular gravação{pergunta ? `: ${pergunta}` : ""}
      </button>
    );
  },
}));

const respostas = vi.fn();

function PassoSaberWrapper({ saberInicial, onContinuar = vi.fn() }: { saberInicial?: Partial<Saber>; onContinuar?: (usar: boolean) => void }) {
  const [saber, setSaber] = useState<Saber>({ ...SABER_VAZIO, ...saberInicial });
  return (
    <PassoSaber
      saber={saber}
      onChange={(s) => {
        respostas(s);
        setSaber(s);
      }}
      onContinuar={onContinuar}
    />
  );
}

function TelaTurbinarWrapper({ falaInicial = "" }: { falaInicial?: string }) {
  const [turbo, setTurbo] = useState<Turbo>({ ...TURBO_VAZIO, fala: falaInicial });
  return (
    <TelaTurbinar
      turbo={turbo}
      onChange={(t) => {
        respostas(t);
        setTurbo(t);
      }}
    />
  );
}

const primeira = PERGUNTAS_FOUNDER[0];
const botaoGravar = () => screen.getByRole("button", { name: `Simular gravação: ${primeira.pergunta}` });
const campo = () => document.getElementById(`saber-${primeira.id}`) as HTMLTextAreaElement | null;
const ultimaResposta = () => respostas.mock.calls.at(-1)?.[0];

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  respostas.mockClear();
  simulado.texto = "texto falado";
  simulado.duracaoS = 72;
  sessionStorage.clear();
});

describe("PassoSaber: Gravador com a conta, ditado sem ela", () => {
  it("com a conta ligada, mostra o Gravador (sem o escrever dele e sem alimentar a memória) em vez do ditado", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    render(<PassoSaberWrapper />);
    expect(botaoGravar().dataset.alimentarMemoria).toBe("false");
    expect(botaoGravar().dataset.semEscrever).toBe("true");
    expect(botaoGravar().dataset.rotulo).toBe("Gravar");
    expect(screen.queryByRole("button", { name: /^Gravar /i })).toBeNull();
    expect(campo()).toBeTruthy();
  });

  it("sem a conta, mantém o ditado do navegador e o campo de texto de sempre", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    vi.stubGlobal("SpeechRecognition", function () {});
    render(<PassoSaberWrapper saberInicial={{ [primeira.id]: "Escrevi aqui." } as Partial<Saber>} />);
    expect(screen.getByRole("button", { name: "Gravar a resposta 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Simular gravação/ })).toBeNull();
    expect(campo()!.value).toBe("Escrevi aqui.");
  });

  it("resposta só gravada: o campo vira 'Resposta gravada ✓' com a duração, sem o texto, e a transcrição vai para as respostas", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    simulado.texto = "Uma cliente achou que era menopausa e reclamou do protocolo.";
    render(<PassoSaberWrapper />);
    fireEvent.click(botaoGravar());
    expect(screen.getByText(/Resposta gravada/).textContent).toContain("1 min 12 s");
    expect(campo()).toBeNull();
    expect(document.body.textContent).not.toContain("menopausa");
    expect(ultimaResposta()[primeira.id]).toBe("Uma cliente achou que era menopausa e reclamou do protocolo.");
    expect(botaoGravar().dataset.rotulo).toBe("Gravar de novo");
    expect(screen.getByRole("button", { name: "Prefiro escrever" })).toBeTruthy();
    // Conta como respondida: a próxima pergunta já pode abrir.
    expect(screen.getByRole("button", { name: /Próxima pergunta/ })).toBeTruthy();
  });

  it("gravar de novo troca a transcrição, sem somar à anterior", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    render(<PassoSaberWrapper />);
    fireEvent.click(botaoGravar());
    simulado.texto = "segunda versão";
    simulado.duracaoS = 45;
    fireEvent.click(botaoGravar());
    expect(ultimaResposta()[primeira.id]).toBe("segunda versão");
    expect(screen.getByText(/Resposta gravada/).textContent).toContain("45 s");
  });

  it("'Prefiro escrever' abre o campo vazio e tira a gravação das respostas", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    render(<PassoSaberWrapper />);
    fireEvent.click(botaoGravar());
    fireEvent.click(screen.getByRole("button", { name: "Prefiro escrever" }));
    expect(campo()!.value).toBe("");
    expect(document.activeElement).toBe(campo());
    expect(ultimaResposta()[primeira.id]).toBe("");
    expect(screen.queryByText(/Resposta gravada/)).toBeNull();
    fireEvent.change(campo()!, { target: { value: "Agora escrevo " } });
    expect(campo()!.value).toBe("Agora escrevo ");
    expect(ultimaResposta()[primeira.id]).toBe("Agora escrevo ");
  });

  it("já tinha escrito e depois gravou: mostra o escrito com o selo, e a transcrição vai por trás", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    render(<PassoSaberWrapper saberInicial={{ [primeira.id]: "Já tinha algo escrito." } as Partial<Saber>} />);
    fireEvent.click(botaoGravar());
    expect(campo()!.value).toBe("Já tinha algo escrito.");
    expect(screen.getByText(/e uma resposta gravada/).textContent).toContain("1 min 12 s");
    expect(document.body.textContent).not.toContain("texto falado");
    expect(ultimaResposta()[primeira.id]).toBe("Já tinha algo escrito. texto falado");
    // Continuar escrevendo não perde a gravação.
    fireEvent.change(campo()!, { target: { value: "Já tinha algo escrito. E mais." } });
    expect(ultimaResposta()[primeira.id]).toBe("Já tinha algo escrito. E mais. texto falado");
    expect(campo()!.value).toBe("Já tinha algo escrito. E mais.");
  });

  it("voltar ao passo continua escondendo a transcrição", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    const { unmount } = render(<PassoSaberWrapper />);
    fireEvent.click(botaoGravar());
    const salvo = ultimaResposta() as Saber;
    unmount();
    render(<PassoSaberWrapper saberInicial={salvo} />);
    expect(screen.getByText(/Resposta gravada/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("texto falado");
  });

  it("enquanto a gravação é guardada, o Continuar espera", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    const onContinuar = vi.fn();
    render(<PassoSaberWrapper saberInicial={{ [primeira.id]: "Escrevi." } as Partial<Saber>} onContinuar={onContinuar} />);
    act(() => simulado.ocupado!(true));
    const continuar = screen.getByRole("button", { name: "Guardando a gravação…" }) as HTMLButtonElement;
    expect(continuar.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Continuar sem responder (faltam 2)" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => simulado.ocupado!(false));
    fireEvent.click(screen.getByRole("button", { name: "Continuar sem responder (faltam 2)" }));
    expect(onContinuar).toHaveBeenCalledWith(true);
  });
});

describe("TelaTurbinar: Gravador com a conta, ditado sem ela", () => {
  it("com a conta ligada, a fala gravada não aparece: fica o selo e a transcrição vai para a fala", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    render(<TelaTurbinarWrapper />);
    const botao = screen.getByRole("button", { name: "Simular gravação" });
    expect(botao.dataset.fonte).toBe("fala");
    expect(screen.queryByRole("button", { name: /^Gravar /i })).toBeNull();
    fireEvent.click(botao);
    expect(screen.getByText(/Resposta gravada/).textContent).toContain("1 min 12 s");
    expect(document.getElementById("fala")).toBeNull();
    expect(document.body.textContent).not.toContain("texto falado");
    expect(ultimaResposta().fala).toBe("texto falado");
  });

  it("sem a conta, mantém o botão de ditado do navegador", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    vi.stubGlobal("SpeechRecognition", function () {});
    render(<TelaTurbinarWrapper />);
    expect(screen.getByRole("button", { name: "Gravar a fala" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular gravação" })).toBeNull();
    expect(screen.getByText(/O áudio vira texto aqui mesmo/)).toBeTruthy();
  });

  it("com texto já escrito na fala, grava por trás e mostra o escrito com o selo", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    render(<TelaTurbinarWrapper falaInicial="Comecei a empresa porque" />);
    fireEvent.click(screen.getByRole("button", { name: "Simular gravação" }));
    expect((document.getElementById("fala") as HTMLTextAreaElement).value).toBe("Comecei a empresa porque");
    expect(screen.getByText(/e uma resposta gravada/)).toBeTruthy();
    expect(ultimaResposta().fala).toBe("Comecei a empresa porque texto falado");
  });
});

describe("apoio da resposta gravada", () => {
  it("duração legível", () => {
    expect(duracaoFalada(72)).toBe("1 min 12 s");
    expect(duracaoFalada(60)).toBe("1 min");
    expect(duracaoFalada(44.6)).toBe("45 s");
    expect(duracaoFalada(0)).toBe("1 s");
  });

  it("junta escrito e transcrição no limite; sem gravação, o escrito vai como está", () => {
    expect(juntarResposta({ escrito: "Escrevi ", gravada: null }, 600)).toBe("Escrevi ");
    expect(juntarResposta({ escrito: "Escrevi.", gravada: { texto: " falei ", duracaoS: 3 } }, 600)).toBe("Escrevi. falei");
    expect(juntarResposta({ escrito: "", gravada: { texto: "falei", duracaoS: 3 } }, 600)).toBe("falei");
    expect(juntarResposta({ escrito: "abc", gravada: { texto: "defgh", duracaoS: 3 } }, 6)).toBe("abc de");
  });

  it("só separa o valor que a própria tela montou; outro valor é tratado como escrito", () => {
    const r = { escrito: "Escrevi.", gravada: { texto: "falei", duracaoS: 9 } };
    lembrarResposta("teste:campo", r, "Escrevi. falei");
    expect(respostaDoCampo("teste:campo", "Escrevi. falei")).toEqual(r);
    expect(respostaDoCampo("teste:campo", "Outro texto")).toEqual({ escrito: "Outro texto", gravada: null });
    lembrarResposta("teste:campo", { escrito: "Só escrito", gravada: null }, "Só escrito");
    expect(respostaDoCampo("teste:campo", "Escrevi. falei")).toEqual({ escrito: "Escrevi. falei", gravada: null });
  });
});
