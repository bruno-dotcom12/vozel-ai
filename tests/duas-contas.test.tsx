// @vitest-environment jsdom
// Rodada 9 (extra de tela): a mesma peça nas duas contas do Instagram (empresa e pessoal), no cartão e no lote do
// calendário. Uma publicação por post, rede e conta; se uma falhar, a outra sai e a tela diz qual falhou.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PostCard } from "@/components/estudio/PostCard";
import { PublicacoesContexto, type Publicacoes } from "@/components/estudio/publicacoes-contexto";
import { agendarLote, contasDaPeca, pecasParaAgendar } from "@/lib/client/agendar-lote";
import { ErroConta } from "@/lib/client/conta";
import type { ContaDeRede, Publicacao } from "@/lib/client/publicar";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, PostGerado } from "@/lib/types";

const analise = { ...DEMOS[0], id: "pauta-duas" } as Analise;
const post = { ...analise.posts[0], rede_principal: "instagram" } as PostGerado;
const EMP: ContaDeRede = { id: "ig-emp", rede: "instagram", papel: "empresa", situacao: "ativa", nome: "Cora", usuario: "cora", foto: null, conectado_em: "" };
const PES: ContaDeRede = { id: "ig-pes", rede: "instagram", papel: "pessoal", situacao: "ativa", nome: "Bruno Arantes", usuario: "bruno", foto: null, conectado_em: "" };

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* sem armazenamento */
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("lote: a mesma peça nas duas contas", () => {
  const cal: Analise = { ...analise, calendario: [{ data: "2030-10-05", dia_semana: "sábado", horario: "19:00", rede: "instagram", post_id: post.id }] };
  const aprovado = () => true;

  it("destino com as duas contas vira uma publicação em cada; a conta onde já saiu fica de fora", () => {
    expect(contasDaPeca([EMP, PES], "instagram", "ig-emp,ig-pes").map((c) => c.id)).toEqual(["ig-emp", "ig-pes"]);
    const duas = pecasParaAgendar(cal, { aprovado, publicacoes: [], contas: [EMP, PES], destinos: { [post.id]: "ig-emp,ig-pes" } });
    expect(duas.agendar.map((x) => x.conta.id)).toEqual(["ig-emp", "ig-pes"]);
    const umaJa = pecasParaAgendar(cal, {
      aprovado,
      publicacoes: [{ post_id: post.id, estado: "agendado", conta: { id: "ig-emp", papel: "empresa" } }],
      contas: [EMP, PES],
      destinos: { [post.id]: "ig-emp,ig-pes" },
    });
    expect(umaJa.agendar.map((x) => x.conta.id)).toEqual(["ig-pes"]);
    expect(umaJa.fora).toEqual([]);
    // Publicação de antes da Rodada 8 (sem conta) ocupa a rede inteira, como antes.
    const antiga = pecasParaAgendar(cal, { aprovado, publicacoes: [{ post_id: post.id, estado: "publicado", conta: null }], contas: [EMP, PES], destinos: { [post.id]: "ig-emp,ig-pes" } });
    expect(antiga.agendar).toEqual([]);
  });

  it("se uma conta falhar, a outra sai, e a falha diz em qual conta", async () => {
    const { agendar } = pecasParaAgendar(cal, { aprovado, publicacoes: [], contas: [EMP, PES], destinos: { [post.id]: "ig-emp,ig-pes" } });
    const publicarUm = vi.fn(async (_a: string, postId: string, _r: string, _q: string | null, _rev: boolean, conta: string) => {
      if (conta === "ig-pes") throw new ErroConta(409, "reconectar_conta", "x");
      return { id: "p1", post_id: postId, rede: "instagram", estado: "agendado", conta: { id: conta, papel: "empresa" } } as Publicacao;
    });
    const r = await agendarLote(analise.id, agendar, publicarUm as never);
    expect(r.feitas.map((p) => p.conta?.id)).toEqual(["ig-emp"]);
    expect(r.falhas).toMatchObject([{ postId: post.id, conta: { id: "ig-pes" }, motivo: "O Instagram desconectou a sua conta. Conecte de novo em Sobre você, Suas redes." }]);
  });
});

type Resp = { status?: number; corpo: unknown };
function servidor(rotas: Record<string, (metodo: string, corpo: unknown) => Resp>) {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (caminho: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      chamadas.push({ metodo, caminho: String(caminho), corpo });
      const chave = Object.keys(rotas).find((k) => String(caminho).startsWith(k));
      if (!chave) return new Promise(() => {});
      const r = rotas[chave](metodo, corpo);
      const status = r.status ?? 200;
      return { ok: status < 300, status, json: async () => r.corpo };
    }),
  );
  return chamadas;
}

const checagemOk = { problemas: [], sugestao_horario: "2030-10-02T12:00:00.000Z", conta: { id: "ig-emp", nome: "Cora" }, peca: { legenda: "Legenda", laminas: 1 } };

function contexto(p: Partial<Publicacoes> = {}): Publicacoes {
  return { ativo: true, analiseId: analise.id, redes: { disponivel: true, contas: [EMP, PES] }, lista: [], recarregar: vi.fn(), trocar: vi.fn(), ...p };
}

function cartao(ctx: Publicacoes) {
  return render(
    <PublicacoesContexto.Provider value={ctx}>
      <PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} decisao="aprovado" onDecidir={() => {}} />
    </PublicacoesContexto.Provider>,
  );
}

describe("cartão: a mesma peça nas duas contas", () => {
  it("marcar as duas contas publica uma em cada; se uma falhar, diz qual e que a outra saiu", async () => {
    const chamadas = servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: { legenda: "Legenda", laminas: 1, gerada: false, cabe: true } } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }),
      "/api/conta/publicacoes": (_m, corpo) => {
        const c = corpo as { conta: string };
        return c.conta === "ig-pes"
          ? { status: 409, corpo: { codigo: "reconectar_conta", erro: "x" } }
          : { status: 201, corpo: { publicacao: { id: "p-emp", post_id: post.id, rede: "instagram", estado: "publicando", agendado_para: null, publicado_em: null, link: null, motivo: null, conta: { id: "ig-emp", papel: "empresa" } } } };
      },
    });
    const ctx = contexto();
    cartao(ctx);
    const bloco = await screen.findByRole("region", { name: "Publicar no Instagram" });
    const grupo = within(bloco).getByRole("group", { name: "Em quais contas do Instagram" });
    expect((within(grupo).getByRole("checkbox", { name: /Cora/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(grupo).getByRole("checkbox", { name: /Bruno Arantes/ }));
    expect(within(bloco).getByText(/Sai um post em cada conta/)).toBeTruthy();
    await waitFor(() => expect((within(bloco).getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(bloco).getByRole("button", { name: "Publicar agora" }));
    expect(within(bloco).getByText(/Publicar agora nas 2 contas do Instagram \(@cora e @bruno\)\?/)).toBeTruthy();
    fireEvent.click(within(bloco).getByRole("button", { name: "Sim, publicar" }));
    await waitFor(() => expect(within(bloco).getByRole("alert").textContent).toContain("Não saiu no @bruno"));
    expect(within(bloco).getByRole("alert").textContent).toContain("A outra conta saiu; tente de novo só esta.");
    const posts = chamadas.filter((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes").map((c) => (c.corpo as { conta: string }).conta);
    expect(posts).toEqual(["ig-emp", "ig-pes"]);
    expect(ctx.trocar).toHaveBeenCalledTimes(1);
  });

  it("já saiu numa conta: o estado diz qual, e 'Publicar também' oferece a outra", async () => {
    servidor({ "/api/conta/publicacoes/peca": () => ({ corpo: { peca: { legenda: "Legenda", laminas: 1, gerada: false, cabe: true } } }), "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }) });
    const lista: Publicacao[] = [
      { id: "p-emp", post_id: post.id, rede: "instagram", estado: "agendado", agendado_para: "2030-10-05T22:00:00.000Z", publicado_em: null, link: null, motivo: null, conta: { id: "ig-emp", papel: "empresa" } },
    ];
    cartao(contexto({ lista }));
    expect(await screen.findByText(/no Instagram \(@cora\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Publicar também no @bruno" }));
    const bloco = await screen.findByRole("region", { name: "Publicar no Instagram" });
    expect(within(bloco).getByText("Publicar também")).toBeTruthy();
    expect(within(bloco).getByText(/· @bruno/)).toBeTruthy();
  });
});
