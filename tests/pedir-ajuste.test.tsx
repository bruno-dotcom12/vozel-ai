// @vitest-environment jsdom
// "Pedir ajuste" no cartão do post: texto (ou voz) vai para /api/conta/posts/ajustar, o post novo entra como edição
// do cartão e vira a decisão "editado"; instrução ambígua volta como pergunta.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PostCard } from "@/components/estudio/PostCard";
import { edicaoDoAjuste, instrucaoComResposta, LIMITE_INSTRUCAO, pedirAjuste } from "@/lib/client/ajuste";
import type { Personalizacao } from "@/lib/client/artes";
import { DEMOS } from "@/lib/engine/demo";
import type { PostGerado } from "@/lib/types";

vi.mock("@/components/gravacao/Gravador", () => ({
  Gravador: ({ rotuloGravar, onTranscrito }: { rotuloGravar?: string; onTranscrito: (r: { id: string; texto: string; duracaoS: number }) => void }) => (
    <button type="button" onClick={() => onTranscrito({ id: "g1", texto: "tira o número do gancho", duracaoS: 4 })}>
      {rotuloGravar}
    </button>
  ),
}));

const analise = DEMOS[0];
const original = analise.posts[0];

type Resposta = { status?: number; corpo: unknown };
function servidor(respostas: Resposta[]) {
  const pedidos: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (caminho: string, init?: RequestInit) => {
      if (caminho === "/api/conta/posts/ajustar") {
        pedidos.push(JSON.parse(String(init?.body)));
        const r = respostas.shift() ?? { status: 500, corpo: {} };
        const status = r.status ?? 200;
        return { ok: status < 300, status, json: async () => r.corpo };
      }
      return new Promise(() => {}); // artes e capas ficam carregando
    }),
  );
  return pedidos;
}

function Cartao({ onPers, onEdicao, inicial = {} }: { onPers: (p: Personalizacao) => void; onEdicao: (e: unknown) => void; inicial?: Personalizacao }) {
  const [pers, setPers] = React.useState<Personalizacao>(inicial);
  return (
    <PostCard
      analise={analise}
      post={original}
      indice={0}
      pers={pers}
      onPers={(p) => {
        setPers(p);
        onPers(p);
      }}
      onBaixar={() => {}}
      onEdicao={onEdicao}
      podeAjustar
    />
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("funções do ajuste", () => {
  it("o post ajustado vira edição só com o que mudou", () => {
    const novo: PostGerado = { ...original, gancho: "Gancho novo", legendas: { ...original.legendas, linkedin: "Outra legenda" } };
    expect(edicaoDoAjuste(original, novo)).toEqual({ gancho: "Gancho novo", legendas: { linkedin: "Outra legenda" } });
    expect(edicaoDoAjuste(original, { ...original })).toBeNull();
  });

  it("resposta à pergunta do motor cabe no teto, encurtando o pedido original", () => {
    const i = instrucaoComResposta("x".repeat(2000), "Qual número?", "O de 2025");
    expect(i.length).toBeLessThanOrEqual(LIMITE_INSTRUCAO);
    expect(i.endsWith("Você perguntou: Qual número?\nMinha resposta: O de 2025")).toBe(true);
  });

  it("resposta sem post nem pergunta vira erro claro", async () => {
    servidor([{ corpo: { status: "ok" } }]);
    await expect(pedirAjuste("a", original, "mude")).rejects.toThrow(/não voltou direito/);
  });
});

describe("Pedir ajuste no cartão", () => {
  it("sem conta, o botão não aparece", () => {
    servidor([]);
    render(<PostCard analise={analise} post={original} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    expect(screen.queryByRole("button", { name: "Pedir ajuste" })).toBeNull();
  });

  it("manda o pedido, aplica o post novo como edição, avisa o aprendizado e deixa desfazer", async () => {
    const pedidos = servidor([{ corpo: { status: "ok", post: { ...original, gancho: "Gancho mais curto" }, mudancas: ["Gancho mais curto"], refazer_capa: false } }]);
    const onPers = vi.fn();
    const onEdicao = vi.fn();
    render(<Cartao onPers={onPers} onEdicao={onEdicao} />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir ajuste" }));
    fireEvent.change(screen.getByLabelText("O que você quer mudar"), { target: { value: "deixa o gancho mais curto" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));

    expect(await screen.findByText("Post ajustado")).toBeTruthy();
    expect(pedidos[0]).toMatchObject({ analise_id: analise.id, post_id: original.id, instrucao: "deixa o gancho mais curto", post: { id: original.id } });
    expect(onPers).toHaveBeenLastCalledWith(expect.objectContaining({ edicao: { gancho: "Gancho mais curto" } }));
    expect(onEdicao).toHaveBeenLastCalledWith({ gancho: "Gancho mais curto" });
    expect(screen.getByRole("heading", { name: "Gancho mais curto" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(onPers).toHaveBeenLastCalledWith({});
    expect(screen.getByRole("heading", { name: original.gancho })).toBeTruthy();
  });

  it("pedido ambíguo mostra a pergunta e a resposta segue junto com o pedido", async () => {
    const pedidos = servidor([
      { corpo: { status: "pergunta", pergunta: "Qual número você quer tirar?" } },
      { corpo: { status: "ok", post: { ...original, gancho: "Sem número" }, mudancas: [], refazer_capa: false } },
    ]);
    render(<Cartao onPers={() => {}} onEdicao={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir ajuste" }));
    fireEvent.change(screen.getByLabelText("O que você quer mudar"), { target: { value: "tira o número" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
    expect(await screen.findByText("Qual número você quer tirar?")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Sua resposta"), { target: { value: "o do gancho" } });
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    expect(await screen.findByText("Post ajustado")).toBeTruthy();
    expect(pedidos[1].instrucao).toBe("tira o número\n\nVocê perguntou: Qual número você quer tirar?\nMinha resposta: o do gancho");
  });

  it("falar o ajuste manda o texto transcrito", async () => {
    const pedidos = servidor([{ corpo: { status: "ok", post: { ...original, gancho: "Outro" }, mudancas: ["Tirei o número"], refazer_capa: false } }]);
    render(<Cartao onPers={() => {}} onEdicao={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir ajuste" }));
    fireEvent.click(screen.getByRole("button", { name: "Falar o ajuste" }));
    expect(await screen.findByText("Tirei o número")).toBeTruthy();
    expect(pedidos[0].instrucao).toBe("tira o número do gancho");
  });

  it("rota fora do ar vira mensagem sem jargão e o cartão continua como estava", async () => {
    servidor([{ status: 404, corpo: {} }]);
    const onPers = vi.fn();
    render(<Cartao onPers={onPers} onEdicao={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir ajuste" }));
    fireEvent.change(screen.getByLabelText("O que você quer mudar"), { target: { value: "mais curto" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/ainda não está disponível/));
    expect(onPers).not.toHaveBeenCalled();
  });
});
