// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AprendidoComVoce } from "@/components/estudio/Aprendizado";
import { Hoje } from "@/components/estudio/Hoje";
import { AprovarRecusar } from "@/components/estudio/JaPostei";
import { MotivosRecusa } from "@/components/estudio/MotivosRecusa";
import { useFeedback } from "@/components/estudio/useFeedback";
import { MOTIVOS } from "@/lib/aprendizado/motivos";
import { DEMOS } from "@/lib/engine/demo";
import type { RegraAprendida } from "@/lib/client/aprendizado";
import type { Analise, PostGerado } from "@/lib/types";

type Resposta = { status?: number; corpo: unknown };
const responder = (r: Resposta) => {
  const status = r.status ?? 200;
  return { ok: status >= 200 && status < 300, status, json: async () => r.corpo };
};

/** Servidor de mentira: responde como as rotas da Fase 3 e guarda o que a tela mandou. */
function servidor(opcoes: { regras?: RegraAprendida[]; metricas?: unknown; semRota?: boolean } = {}) {
  let regras = [...(opcoes.regras ?? [])];
  const chamadas: { metodo: string; caminho: string; corpo?: Record<string, unknown> }[] = [];
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    const caminho = String(entrada);
    const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ metodo, caminho, corpo });
    if (caminho === "/api/feedback") return responder({ corpo: { ok: true } });
    if (opcoes.semRota) return responder({ status: 404, corpo: {} });
    if (caminho === "/api/conta/decisoes") return responder({ status: 201, corpo: { ok: true, id: `d${chamadas.length}` } });
    if (caminho === "/api/conta/metricas") return responder({ corpo: opcoes.metricas ?? { aprovados_de_primeira: 0, total_decididos: 0, taxa_edicao: 0, regeneracoes_medias: 0, periodo_dias: 28 } });
    if (caminho === "/api/conta/regras") return responder({ corpo: { regras } });
    const id = decodeURIComponent(caminho.split("/").pop()!);
    const atual = regras.find((r) => r.id === id);
    if (!atual) return responder({ status: 404, corpo: { erro: "não achei" } });
    if (metodo === "PATCH") {
      const nova = { ...atual, ...corpo };
      regras = regras.map((r) => (r.id === id ? nova : r));
      return responder({ corpo: { regra: nova } });
    }
    if (metodo === "DELETE") {
      regras = regras.filter((r) => r.id !== id);
      return responder({ corpo: { ok: true } });
    }
    return responder({ status: 405, corpo: {} });
  });
  vi.stubGlobal("fetch", fn);
  return { chamadas, regras: () => regras };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("chips de motivo ao recusar", () => {
  it("mostra os motivos da lista compartilhada e manda os marcados", () => {
    const onRecusar = vi.fn();
    render(<MotivosRecusa onRecusar={onRecusar} onCancelar={() => {}} />);
    // Quatro à vista; "outro motivo" abre os demais.
    for (const r of ["não soa como eu", "assunto errado", "fato errado", "visual"]) expect(screen.getByRole("button", { name: r })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "muito formal" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "outro motivo" }));
    for (const m of MOTIVOS.filter((m) => m.codigo !== "outro")) expect(screen.getByRole("button", { name: m.rotulo })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "não soa como eu" }));
    fireEvent.click(screen.getByRole("button", { name: "muito formal" }));
    fireEvent.click(screen.getByRole("button", { name: "muito formal" }));
    fireEvent.click(screen.getByRole("button", { name: "visual" }));
    expect(screen.getByRole("button", { name: "não soa como eu" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Recusar post" }));
    expect(onRecusar).toHaveBeenCalledWith({ motivos: ["nao-soa-como-eu", "visual"] });
  });

  it("'outro motivo' abre o campo; o texto escrito vai como 'outro'", () => {
    const onRecusar = vi.fn();
    render(<MotivosRecusa onRecusar={onRecusar} onCancelar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "outro motivo" }));
    const recusar = screen.getByRole("button", { name: "Recusar post" }) as HTMLButtonElement;
    expect(recusar.disabled).toBe(false);
    const campo = screen.getByLabelText(/Conte em poucas palavras/) as HTMLTextAreaElement;
    expect(campo.maxLength).toBe(300);
    fireEvent.change(campo, { target: { value: " cliente pediu sigilo " } });
    fireEvent.click(recusar);
    expect(onRecusar).toHaveBeenCalledWith({ motivos: ["outro"], motivo_livre: "cliente pediu sigilo" });
  });

  it("Esc e Cancelar fecham sem recusar", () => {
    const onRecusar = vi.fn();
    const onCancelar = vi.fn();
    render(<MotivosRecusa onRecusar={onRecusar} onCancelar={onCancelar} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "visual" }), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancelar).toHaveBeenCalledTimes(2);
    expect(onRecusar).not.toHaveBeenCalled();
  });
});

describe("Aprovar e Recusar no cartão", () => {
  it("sem conta, Recusar recusa na hora, como antes", () => {
    const onDecidir = vi.fn();
    render(<AprovarRecusar onDecidir={onDecidir} />);
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    expect(onDecidir).toHaveBeenCalledWith("pulado");
    expect(screen.queryByText("O que não funcionou?")).toBeNull();
  });

  it("com conta, Recusar abre os chips e só recusa depois de confirmar", () => {
    const onDecidir = vi.fn();
    render(<AprovarRecusar onDecidir={onDecidir} pedirMotivo />);
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    expect(onDecidir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "assunto errado" }));
    fireEvent.click(screen.getByRole("button", { name: "Recusar post" }));
    expect(onDecidir).toHaveBeenCalledWith("pulado", { motivos: ["assunto-errado"] });
    expect(screen.getByRole("button", { name: "Aprovar" })).toBeTruthy();
  });

  it("com conta, Cancelar volta para os dois botões", () => {
    const onDecidir = vi.fn();
    render(<AprovarRecusar onDecidir={onDecidir} pedirMotivo />);
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Recusar" })).toBeTruthy();
    expect(onDecidir).not.toHaveBeenCalled();
  });
});

const POST = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "Gancho original",
  slides: [{ titulo: "Um", texto: "texto um" }],
  legendas: { instagram: "leg ig", linkedin: "leg li", x: "leg x", facebook: "leg fb" },
  hashtags: [],
  padrao_inspirador: "lista",
  por_que: "",
  trilho: "empresa",
} as PostGerado;
const ANALISE = { id: "an1", nicho: "saas", brand: { dominio: "exemplo.com" }, posts: [POST] } as unknown as Analise;

/** Monta o hook e devolve o controle dele para o teste chamar as ações. */
function montarFeedback(aprender: boolean) {
  const ref: { fb: ReturnType<typeof useFeedback> | null } = { fb: null };
  function Sonda() {
    ref.fb = useFeedback(ANALISE, { aprender });
    return null;
  }
  render(<Sonda />);
  return ref;
}

describe("decisões indo para a conta", () => {
  it("com conta, recusa leva os motivos e o post; edição leva o antes e depois; aprovar vários manda cada um", async () => {
    const s = servidor();
    const ref = montarFeedback(true);
    act(() => ref.fb!.decidir(POST, "pulado", { motivos: ["ja-falei-disso"] }));
    act(() => ref.fb!.editar(POST, { gancho: "Gancho meu" }));
    act(() => ref.fb!.editar(POST, null));
    act(() => ref.fb!.decidirVarios([POST], [], "aprovado"));
    await waitFor(() => expect(s.chamadas.filter((c) => c.caminho === "/api/conta/decisoes")).toHaveLength(3));
    const [recusa, edicao, aprovado] = s.chamadas.filter((c) => c.caminho === "/api/conta/decisoes").map((c) => c.corpo!);
    expect(recusa).toMatchObject({ analise_id: "an1", post_id: "p1", perfil: "empresa", decisao: "recusado", motivos: ["ja-falei-disso"], post: { gancho: "Gancho original" } });
    expect(edicao).toMatchObject({ decisao: "editado", edicao: { antes: { gancho: "Gancho original" }, depois: { gancho: "Gancho meu" } } });
    expect(aprovado).toMatchObject({ decisao: "aprovado", post_id: "p1" });
    expect(aprovado).not.toHaveProperty("motivos");
    // O registro por domínio continua indo, como sempre.
    expect(s.chamadas.some((c) => c.caminho === "/api/feedback")).toBe(true);
  });

  it("sem conta, nada vai para /api/conta/decisoes", async () => {
    const s = servidor();
    const ref = montarFeedback(false);
    act(() => ref.fb!.decidir(POST, "pulado", { motivos: ["visual"] }));
    act(() => ref.fb!.editar(POST, { gancho: "Outro" }));
    await waitFor(() => expect(s.chamadas.some((c) => c.caminho === "/api/feedback")).toBe(true));
    expect(s.chamadas.some((c) => c.caminho.startsWith("/api/conta/"))).toBe(false);
    expect(ref.fb!.aprender).toBe(false);
  });
});

const regra = (n: number, extra: Partial<RegraAprendida> = {}): RegraAprendida => ({
  id: `r${n}`,
  perfil: "founder",
  regra: `Regra ${n}`,
  evidencias: 1,
  ativa: true,
  atualizado_em: "2026-09-28T12:00:00.000Z",
  ...extra,
});

describe("bloco 'O que aprendemos com você'", () => {
  it("lista as regras com quantas vezes apareceram e o resumo de aprovação", async () => {
    servidor({
      regras: [regra(1, { regra: "Evite falar de preço logo no gancho", evidencias: 4 }), regra(2, { regra: "Frases curtas", evidencias: 1, perfil: "empresa" })],
      metricas: { aprovados_de_primeira: 7, total_decididos: 10, taxa_edicao: 0.2, regeneracoes_medias: 0.3, periodo_dias: 28 },
    });
    render(<AprendidoComVoce />);
    const li = (await screen.findByText("Evite falar de preço logo no gancho")).closest("li")!;
    expect(within(li).getByText("Apareceu 4 vezes")).toBeTruthy();
    expect(within(li).getByText("já vale nos seus posts")).toBeTruthy();
    const outra = screen.getByText("Frases curtas").closest("li")!;
    expect(within(outra).getByText("vale nos posts a partir de 3 vezes")).toBeTruthy();
    expect(within(outra).getByText("posts da empresa")).toBeTruthy();
    expect(screen.getByText("7 de 10 posts aprovados de primeira nas últimas 4 semanas.")).toBeTruthy();
  });

  it("respeita o filtro da aba", async () => {
    servidor({ regras: [regra(1, { regra: "Do founder" }), regra(2, { regra: "Da empresa", perfil: "empresa" })] });
    render(<AprendidoComVoce filtro="empresa" />);
    expect(await screen.findByText("Da empresa")).toBeTruthy();
    expect(screen.queryByText("Do founder")).toBeNull();
  });

  it("desativa e apaga (com confirmação)", async () => {
    const s = servidor({ regras: [regra(1, { regra: "Sem gíria", evidencias: 3 })] });
    render(<AprendidoComVoce />);
    const li = (await screen.findByText("Sem gíria")).closest("li")!;
    fireEvent.click(within(li).getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(within(li).getByText("desativada, fica fora dos posts")).toBeTruthy());
    expect(s.chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ caminho: "/api/conta/regras/r1", corpo: { ativa: false } });
    expect(within(li).getByRole("button", { name: "Ativar" })).toBeTruthy();

    fireEvent.click(within(li).getByRole("button", { name: "Apagar" }));
    expect(s.chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    fireEvent.click(within(li).getByRole("button", { name: "Sim, apagar" }));
    await waitFor(() => expect(screen.queryByText("Sem gíria")).toBeNull());
    expect(s.regras()).toHaveLength(0);
    expect(screen.getByText(/Ainda não aprendemos nada/)).toBeTruthy();
  });

  it("sem decisões, não mostra resumo e explica de onde as regras vêm", async () => {
    servidor();
    render(<AprendidoComVoce />);
    expect(await screen.findByText(/Ainda não aprendemos nada/)).toBeTruthy();
    expect(screen.queryByText(/aprovados de primeira/)).toBeNull();
  });

  it("servidor sem as rotas da Fase 3: o bloco não aparece", async () => {
    const s = servidor({ semRota: true });
    const { container } = render(<AprendidoComVoce />);
    await waitFor(() => expect(s.chamadas.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("aba Hoje com a conta", () => {
  function Aba({ aprender }: { aprender: boolean }) {
    const analise = DEMOS[0];
    const fb = useFeedback(analise, { aprender });
    return <Hoje analise={analise} fb={fb} pers={{}} onPers={() => {}} onBaixar={() => {}} onAba={() => {}} />;
  }
  const semAnimacao = () =>
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));

  it("Recusar na barra de baixo abre os chips e manda o motivo junto", async () => {
    const s = servidor();
    semAnimacao();
    render(<Aba aprender />);
    const primeiro = await screen.findByText(/^(Post do dia|Próximo post)$/);
    expect(primeiro).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    expect(screen.getByText("O que não funcionou?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "fato errado" }));
    fireEvent.click(screen.getByRole("button", { name: "Recusar post" }));
    await waitFor(() => expect(s.chamadas.some((c) => c.caminho === "/api/conta/decisoes")).toBe(true));
    expect(s.chamadas.find((c) => c.caminho === "/api/conta/decisoes")!.corpo).toMatchObject({ decisao: "recusado", motivos: ["fato-errado"] });
    expect(screen.getByText(/1 de \d+ decididos/)).toBeTruthy();
    expect(screen.queryByText("O que não funcionou?")).toBeNull();
  });

  it("desfazer depois de aprovar apaga a decisão na conta, depois do envio e na mesma ordem", async () => {
    const s = servidor();
    semAnimacao();
    render(<Aba aprender />);
    await screen.findByText(/^(Post do dia|Próximo post)$/);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar" }));
    fireEvent.click(await screen.findByRole("button", { name: "desfazer" }));
    await waitFor(() => expect(s.chamadas.filter((c) => c.caminho === "/api/conta/decisoes").length).toBe(2));
    const [envio, apagar] = s.chamadas.filter((c) => c.caminho === "/api/conta/decisoes");
    expect(envio).toMatchObject({ metodo: "POST", corpo: { decisao: "aprovado" } });
    expect(apagar.metodo).toBe("DELETE");
    expect(apagar.corpo).toMatchObject({ post_id: envio.corpo!.post_id, analise_id: envio.corpo!.analise_id });
    expect(screen.getByText(/0 de \d+ decididos/)).toBeTruthy();
  });

  it("sem conta, Recusar passa direto para o próximo", async () => {
    const s = servidor();
    semAnimacao();
    render(<Aba aprender={false} />);
    await screen.findByText(/^(Post do dia|Próximo post)$/);
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    expect(screen.queryByText("O que não funcionou?")).toBeNull();
    expect(screen.getByText(/1 de \d+ decididos/)).toBeTruthy();
    expect(s.chamadas.some((c) => c.caminho.startsWith("/api/conta/"))).toBe(false);
  });
});
