// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Calendario, LinhaDeAviso } from "@/components/estudio/Calendario";
import { PublicacoesContexto } from "@/components/estudio/publicacoes-contexto";
import { fraseDaTriagem, triarPauta, triarPost, triarRoteiro } from "@/components/estudio/triagem";
import type { Feedback } from "@/components/estudio/useFeedback";
import { NAO_AGENDAR, agendarLote, agruparAvisos, pecasParaAgendar } from "@/lib/client/agendar-lote";
import { ErroConta } from "@/lib/client/conta";
import type { ContaDeRede, Publicacao } from "@/lib/client/publicar";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, PostGerado } from "@/lib/types";

afterEach(cleanup);

const base = DEMOS[0];
const roteiro = (over: Partial<RoteiroVideo> = {}): RoteiroVideo =>
  ({
    id: "v1",
    titulo: "Funciona mesmo?",
    rede: "instagram",
    duracao_seg: 50,
    gancho: "Você já se perguntou se funciona?",
    cenas: [{ fala: "Funciona assim." }, { fala: "E foi isso." }],
    chamada_final: "Me conta nos comentários.",
    legenda: "Legenda",
    ...over,
  }) as RoteiroVideo;

/** A pauta da Cora com o Post 2 pedindo um dado e o Post 3 com um ponto de revisão. */
function pauta(): Analise {
  const posts = base.posts.map((p, i): PostGerado => {
    if (i === 1) return { ...p, legendas: { ...p.legendas, instagram: `${p.legendas.instagram}\n[PREENCHER: como se candidatar]` }, precisa_revisao: ["Complete como se candidatar."] };
    if (i === 2) return { ...p, precisa_revisao: ["O número de 1,8 milhão de clientes está sem fonte: confirme antes de postar."] };
    if (i === 3) return { ...p, precisa_revisao: ["Tirei um travessão da legenda.", "Se tiver um caso real, acrescente na segunda lâmina."] };
    return p;
  });
  return { ...base, posts, roteiros: [roteiro()] };
}

describe("triagem da aprovação em lote (B3)", () => {
  it("acha o [PREENCHER] da legenda, sem repetir o pedido genérico de completar", () => {
    const t = triarPost(pauta().posts[1], 1);
    expect(t).toMatchObject({ nome: "Post 2", lacunas: ["como se candidatar"], pontos: [], pronta: false });
  });

  it("Rodada 8.1: só o que bloqueia segura a peça; sugestão aparece, mas não segura, e o que a IA já fez some", () => {
    const a = pauta();
    expect(triarPost(a.posts[2], 2)).toMatchObject({ pronta: false, pontos: ["O número de 1,8 milhão de clientes está sem fonte: confirme antes de postar."] });
    expect(triarPost(a.posts[3], 3)).toMatchObject({ pronta: true, pontos: [], sugestoes: ["Se tiver um caso real, acrescente na segunda lâmina."] });
  });

  it("R8.2 (R2): capa com foto que não combina prende a peça; trocar a foto ou ficar sem foto solta na hora", () => {
    const fora = "11111111-1111-4111-8111-111111111111";
    const post = { ...pauta().posts[0], midia_id: fora } as PostGerado;
    const presa = triarPost(post, 0, {}, new Set([fora]));
    expect(presa).toMatchObject({ pronta: false, pontos: ["A foto da capa não combina com o seu negócio. Troque a foto ou use a capa sem foto."] });
    expect(triarPost(post, 0, { foto: "midia:22222222-2222-4222-8222-222222222222" }, new Set([fora])).pronta).toBe(true);
    expect(triarPost(post, 0, { foto: null }, new Set([fora])).pronta).toBe(true);
    // "Usar mesmo assim" tira a foto da lista: a peça solta.
    expect(triarPost(post, 0, {}, new Set()).pronta).toBe(true);
  });

  it("a edição do founder que completa o dado deixa o post pronto", () => {
    const p = pauta().posts[1];
    const t = triarPost(p, 1, { edicao: { legendas: { instagram: "Mande o currículo para vagas@cora.com.br." } } });
    expect(t.lacunas).toEqual([]);
    expect(t.pronta).toBe(true);
  });

  it("roteiro: a lacuna da cena entra como dado faltando e os outros pontos ficam à parte", () => {
    const r = roteiro({ cenas: [{ fala: "Funciona assim." }, { fala: "[PREENCHER: a sua resposta]" }], precisa_revisao: ["Falta a chamada final do vídeo."] });
    const t = triarRoteiro(r, 0);
    expect(t).toMatchObject({ nome: "Vídeo 1", lacunas: ["a sua resposta"], pontos: [], sugestoes: ["Falta a chamada final do vídeo."], pronta: false });
    // Sem o [PREENCHER], a chamada que falta é só sugestão: o vídeo fica pronto.
    expect(triarRoteiro(roteiro({ precisa_revisao: ["Falta a chamada final do vídeo."] }), 0).pronta).toBe(true);
    expect(triarRoteiro(roteiro(), 0).pronta).toBe(true);
  });

  it("a frase diz quantas estão prontas, quantas pedem algo e qual tem dado faltando", () => {
    const t = triarPauta(pauta());
    expect(t.prontas).toHaveLength(7);
    expect(fraseDaTriagem(t)).toBe("7 estão prontas. 2 pedem algo seu, e o Post 2 tem um dado faltando (como se candidatar).");
    expect(fraseDaTriagem(triarPauta(base))).toBe("As 8 estão prontas.");
    const decididos = triarPauta(pauta(), { postPendente: (id) => id === pauta().posts[2].id, videoPendente: () => false });
    expect(fraseDaTriagem(decididos)).toBe("Nenhuma está pronta. 1 pede algo seu.");
  });
});

function fbFalso(over: Partial<Feedback> = {}): Feedback {
  return {
    decisoes: {},
    resultados: {},
    videos: {},
    carregado: true,
    aprovados: 0,
    aprender: false,
    decidir: vi.fn(),
    editar: vi.fn(),
    editarRoteiro: vi.fn(),
    decidirVarios: vi.fn(),
    desfazerVarios: vi.fn(),
    salvarResultado: vi.fn(),
    decidirVideo: vi.fn(),
    salvarVideo: vi.fn(),
    ...over,
  } as unknown as Feedback;
}

function renderizar(fb: Feedback, analise = pauta()) {
  render(<Calendario analise={analise} fb={fb} pers={{}} onPers={() => {}} onBaixar={() => {}} onZip={() => {}} zip={null} aviso="" />);
  return analise;
}

describe("Calendário: aprovar a semana", () => {
  it("'Aprovar as N prontas' aprova só as prontas, num toque", () => {
    const fb = fbFalso();
    const a = renderizar(fb);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar as 7 prontas" }));
    const [posts, videos, escolha] = (fb.decidirVarios as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(escolha).toBe("aprovado");
    expect(posts.map((p: PostGerado) => p.id)).not.toContain(a.posts[1].id);
    expect(posts.map((p: PostGerado) => p.id)).not.toContain(a.posts[2].id);
    expect(posts).toHaveLength(6);
    expect(videos).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("7 aprovadas.");
  });

  it("'Aprovar todas' pede confirmação dizendo o que pede algo e qual tem dado faltando", () => {
    const fb = fbFalso();
    renderizar(fb);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar todas" }));
    const grupo = screen.getByRole("group", { name: "Confirmar aprovação" });
    expect(grupo.textContent).toContain("2 peças ainda pedem algo seu, e 1 sai com um dado faltando (Post 2)");
    expect(fb.decidirVarios).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar todas mesmo assim" }));
    const [posts, videos] = (fb.decidirVarios as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(posts).toHaveLength(8);
    expect(videos).toHaveLength(1);
  });

  it("cada linha pronta tem o seu Aprovar; a que pede algo abre o cartão para revisar", () => {
    const fb = fbFalso();
    const a = renderizar(fb);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar o Post 1" }));
    expect((fb.decidirVarios as ReturnType<typeof vi.fn>).mock.calls[0][0].map((p: PostGerado) => p.id)).toEqual([a.posts[0].id]);
    expect(screen.queryByRole("button", { name: "Aprovar o Post 2" })).toBeNull();
    const revisar = screen.getByRole("button", { name: "Revisar o Post 2" });
    expect(document.getElementById(`post-${a.posts[1].id}`)!.textContent).toContain("Falta um dado:");
    fireEvent.click(revisar);
    expect(screen.getByRole("button", { name: "Fechar o Post 2" })).toBeTruthy();
    expect(document.getElementById(`detalhe-p-${a.posts[1].id}`)).toBeTruthy();
  });

  it("sem nada pendente, diz que nada espera a decisão", () => {
    const a = pauta();
    const decisoes = Object.fromEntries(a.posts.map((p) => [p.id, "aprovado" as const]));
    renderizar(fbFalso({ decisoes, videos: { v1: { decisao: "aprovado" } } as unknown as Feedback["videos"], aprovados: 9 }), a);
    expect(screen.getByText("Nada esperando a sua decisão.")).toBeTruthy();
    expect(screen.getByText("9 de 9 aprovados")).toBeTruthy();
  });
});

const conta = (over: Partial<ContaDeRede>): ContaDeRede => ({ id: "c-ig", rede: "instagram", nome: "Cora", usuario: "cora", foto: null, conectado_em: "", papel: "empresa", situacao: "ativa", ...over });

describe("agendar os aprovados (segundo toque)", () => {
  const analise: Analise = {
    ...base,
    calendario: [
      { data: "2026-10-05", dia_semana: "segunda", horario: "19:00", rede: "instagram", post_id: "cora-p1" },
      { data: "2026-10-06", dia_semana: "terça", horario: "08:30", rede: "linkedin", post_id: "cora-p2" },
      { data: "2026-10-07", dia_semana: "quarta", horario: "12:00", rede: "instagram", post_id: "cora-p3" },
      { data: "2026-09-20", dia_semana: "domingo", horario: "10:00", rede: "instagram", post_id: "cora-p4" },
      { data: "2026-10-08", dia_semana: "quinta", horario: "10:00", rede: "instagram", post_id: "cora-p5" },
      { data: "2026-10-09", dia_semana: "sexta", horario: "10:00", rede: "facebook", post_id: "cora-p6" },
    ],
  };
  const agora = new Date("2026-10-01T12:00:00").getTime();
  const todosAprovados = () => true;

  it("cada post aprovado vai na conta padrão da rede, no horário do calendário; o que não dá fica de fora com o motivo", () => {
    const contas = [conta({ id: "ig-emp" }), conta({ id: "ig-pes", papel: "pessoal", usuario: "bruno" })];
    const publicacoes: Pick<Publicacao, "post_id" | "estado">[] = [{ post_id: "cora-p3", estado: "agendado" }];
    const { agendar, fora } = pecasParaAgendar(analise, { aprovado: todosAprovados, publicacoes, contas, agora, destinos: { "cora-p5": NAO_AGENDAR } });
    expect(agendar.map((x) => [x.postId, x.conta.id, x.rede])).toEqual([["cora-p1", "ig-emp", "instagram"]]);
    expect(agendar[0].quando).toBe(new Date("2026-10-05T19:00:00").toISOString());
    expect(fora.map((f) => f.postId)).toEqual(["cora-p2", "cora-p4", "cora-p6"]);
    expect(fora[0].motivo).toContain("LinkedIn");
    expect(fora[1].motivo).toContain("já passou");
    expect(fora[2].motivo).toContain("à mão");
  });

  it("o founder escolhe a conta por peça: o perfil pessoal, ou o LinkedIn no lugar do Instagram", () => {
    const contas = [conta({ id: "ig-emp" }), conta({ id: "ig-pes", papel: "pessoal" }), conta({ id: "li", rede: "linkedin", papel: "pessoal" })];
    const { agendar } = pecasParaAgendar(analise, { aprovado: (id) => id === "cora-p1" || id === "cora-p2", publicacoes: [], contas, agora, destinos: { "cora-p1": "ig-pes", "cora-p2": "ig-emp" } });
    expect(agendar.map((x) => [x.postId, x.conta.id, x.rede])).toEqual([
      ["cora-p1", "ig-pes", "instagram"],
      ["cora-p2", "ig-emp", "instagram"],
    ]);
  });

  it("conta que pede para reconectar não recebe; a escolha que sumiu volta para a padrão", () => {
    const contas = [conta({ id: "ig-emp", situacao: "reconectar" }), conta({ id: "ig-pes", papel: "pessoal" })];
    const { agendar } = pecasParaAgendar(analise, { aprovado: (id) => id === "cora-p1", publicacoes: [], contas, agora, destinos: { "cora-p1": "apagada" } });
    expect(agendar[0].conta.id).toBe("ig-pes");
  });

  it("agenda um por um; a falha de um não derruba os outros e vem em português", async () => {
    const contas = [conta({ id: "ig-emp" })];
    const { agendar } = pecasParaAgendar(analise, { aprovado: (id) => id === "cora-p1" || id === "cora-p5", publicacoes: [], contas, agora });
    const publicarUm = vi
      .fn()
      .mockRejectedValueOnce(new ErroConta(422, "checagem", "x"))
      .mockResolvedValueOnce({ id: "pub", post_id: "cora-p5", rede: "instagram", estado: "agendado" } as Publicacao);
    const avancos: number[] = [];
    const r = await agendarLote("a1", agendar, publicarUm, (n) => avancos.push(n));
    expect(publicarUm).toHaveBeenNthCalledWith(1, "a1", "cora-p1", "instagram", agendar[0].quando, false, "ig-emp");
    expect(r.feitas.map((p) => p.post_id)).toEqual(["cora-p5"]);
    expect(r.falhas).toMatchObject([{ postId: "cora-p1", conta: { id: "ig-emp" }, motivo: "A checagem antes de publicar pediu um ajuste. Abra o post para ver." }]);
    expect(avancos).toEqual([1, 2]);
  });
});

describe("Rodada 8.1: foco, abrir no campo, sugestões e conta com nome", () => {
  const proximoQuadro = () => new Promise((r) => setTimeout(r, 60));

  it("R8.2: linha pronta compacta (gancho em 1 linha, formato) com as sugestões recolhidas e o Aprovar", () => {
    const a = renderizar(fbFalso());
    const linha = document.getElementById(`post-${a.posts[3].id}`)!;
    expect(linha.textContent).toContain("Pronta");
    expect(within(linha).getByText(/^Pronta$/).parentElement!.textContent).toMatch(/Pronta · \S/);
    const recolhidas = linha.querySelector("details")!;
    expect(recolhidas.open).toBe(false);
    expect(within(linha).getByText("Dá para melhorar (1)")).toBeTruthy();
    expect(recolhidas.textContent).toContain("Se tiver um caso real, acrescente na segunda lâmina.");
    expect(screen.getByRole("button", { name: "Aprovar o Post 4" })).toBeTruthy();
    // A linha bloqueada segue com o motivo à vista (sem recolher).
    expect(document.getElementById(`post-${a.posts[1].id}`)!.textContent).toContain("Falta um dado:");
  });

  it("Aprovar na linha leva o foco para a próxima peça pendente, nunca para o topo", async () => {
    const fb = fbFalso();
    renderizar(fb);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar o Post 1" }));
    await proximoQuadro();
    const foco = document.activeElement as HTMLElement;
    expect(foco.hasAttribute("data-acao-linha")).toBe(true);
    expect(foco.closest("li")!.dataset.chave).not.toBe(`p:${pauta().posts[0].id}`);
  });

  it("a confirmação de 'Aprovar todas' abre no Cancelar, e Cancelar devolve o foco ao 'Aprovar todas'", async () => {
    renderizar(fbFalso());
    fireEvent.click(screen.getByRole("button", { name: "Aprovar todas" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await proximoQuadro();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Aprovar todas" }));
  });

  it("Revisar a peça com dado faltando abre o cartão já no campo, com o [PREENCHER] selecionado", async () => {
    renderizar(fbFalso());
    fireEvent.click(screen.getByRole("button", { name: "Revisar o Post 2" }));
    await proximoQuadro();
    const campo = document.activeElement as HTMLTextAreaElement;
    expect(campo.tagName).toBe("TEXTAREA");
    expect(campo.value.slice(campo.selectionStart, campo.selectionEnd)).toBe("[PREENCHER: como se candidatar]");
    expect(screen.getByText("Falta antes de postar")).toBeTruthy();
  });

  it("Revisar a peça que bloqueia sem dado faltando leva o foco para dentro do cartão", async () => {
    const a = renderizar(fbFalso());
    fireEvent.click(screen.getByRole("button", { name: "Revisar o Post 3" }));
    await proximoQuadro();
    expect(document.getElementById(`detalhe-p-${a.posts[2].id}`)!.contains(document.activeElement)).toBe(true);
  });

  it("aprovar dentro do cartão aberto fecha o cartão e leva o foco à próxima pendente", async () => {
    const fb = fbFalso();
    const a = renderizar(fb);
    fireEvent.click(screen.getByRole("button", { name: /^Post 1, postar/ }));
    await proximoQuadro();
    const detalhe = document.getElementById(`detalhe-p-${a.posts[0].id}`)!;
    fireEvent.click(within(detalhe).getByRole("button", { name: "Aprovar" }));
    expect(fb.decidir).toHaveBeenCalled();
    await proximoQuadro();
    expect(document.getElementById(`detalhe-p-${a.posts[0].id}`)).toBeNull();
    expect((document.activeElement as HTMLElement).hasAttribute("data-acao-linha")).toBe(true);
  });

  it("o seletor do lote mostra o nome e o @ de cada conta, de quem é, e avisa a conta de outra marca", () => {
    const a = pauta();
    const analise: Analise = { ...a, calendario: a.calendario.map((c) => ({ ...c, data: c.data.replace(/^\d{4}/, "2030") })) };
    const decisoes = Object.fromEntries(analise.posts.map((p) => [p.id, "aprovado" as const]));
    const contas: ContaDeRede[] = [
      conta({ id: "ig-emp", nome: "Pod Clips", usuario: "poddclipsss" }),
      conta({ id: "ig-pes", papel: "pessoal", nome: "Bruno Arantes", usuario: "bruno" }),
    ];
    render(
      <PublicacoesContexto.Provider value={{ ativo: true, analiseId: analise.id, redes: { disponivel: true, contas }, lista: [], recarregar: () => {}, trocar: () => {} }}>
        <Calendario analise={analise} fb={fbFalso({ decisoes, aprovados: 8 })} pers={{}} onPers={() => {}} onBaixar={() => {}} onZip={() => {}} zip={null} aviso="" />
      </PublicacoesContexto.Provider>,
    );
    const seletor = screen.getAllByRole("combobox", { name: /Para onde vai o Post/ })[0] as HTMLSelectElement;
    expect([...seletor.options].map((o) => o.textContent)).toEqual([
      "Pod Clips (@poddclipsss) · Instagram da empresa",
      "Bruno Arantes (@bruno) · Instagram pessoal",
      "Nas duas contas do Instagram (@poddclipsss e @bruno)",
      "Eu mesmo publico",
    ]);
    expect(screen.getAllByText("Pod Clips não parece ser a conta da Cora. Confira antes de agendar.").length).toBeGreaterThan(0);
    expect(screen.getByText("Conta de outra marca no meio: confira antes de agendar.")).toBeTruthy();
  });

  /** Um feedback que muda de verdade: aprovar e desfazer atualizam as decisões e a tela. */
  function ComFeedbackVivo({ analise }: { analise: Analise }) {
    const [decisoes, setDecisoes] = React.useState<Record<string, "aprovado">>({});
    const fb = fbFalso({
      decisoes,
      aprovados: Object.keys(decisoes).length,
      decidirVarios: ((posts: PostGerado[]) => setDecisoes((d) => ({ ...d, ...Object.fromEntries(posts.map((p) => [p.id, "aprovado" as const])) }))) as never,
      desfazerVarios: ((ids: string[]) => setDecisoes((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !ids.includes(k))))) as never,
    });
    return <Calendario analise={analise} fb={fb} pers={{}} onPers={() => {}} onBaixar={() => {}} onZip={() => {}} zip={null} aviso="" />;
  }

  it("R8.2: o desfazer da aprovação fica na própria linha", async () => {
    const a = pauta();
    render(<ComFeedbackVivo analise={a} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar o Post 1" }));
    await proximoQuadro();
    const linha = document.getElementById(`post-${a.posts[0].id}`)!;
    expect(within(linha).getByText("Aprovado")).toBeTruthy();
    fireEvent.click(within(linha).getByRole("button", { name: "Desfazer a aprovação do Post 1" }));
    expect(within(linha).getByRole("button", { name: "Aprovar o Post 1" })).toBeTruthy();
    await proximoQuadro();
    expect(document.activeElement).toBe(within(linha).getByRole("button", { name: "Aprovar o Post 1" }));
  });

  it("R8.2: 'Próximo dado' percorre todos os [PREENCHER], inclusive nas legendas de outra rede, um por toque", async () => {
    const a = pauta();
    const p2 = a.posts[1];
    const posts = a.posts.map((p, i) =>
      i === 1
        ? {
            ...p2,
            rede_principal: "instagram" as const,
            slides: p2.slides.map((sl, k) => (k === 0 ? { ...sl, texto: "Mande para [PREENCHER: o e-mail]" } : sl)),
            legendas: { ...p2.legendas, instagram: "Vaga aberta. [PREENCHER: como se candidatar]", linkedin: "Estamos contratando. [PREENCHER: como se candidatar]" },
            precisa_revisao: [],
          }
        : p,
    );
    renderizar(fbFalso(), { ...a, posts });
    fireEvent.click(screen.getByRole("button", { name: "Revisar o Post 2" }));
    await proximoQuadro();
    const vistos = [(document.activeElement as HTMLElement).dataset.campo];
    for (const n of [2, 3]) {
      fireEvent.click(screen.getAllByRole("button", { name: `Próximo dado: ${n} de 3` })[0]);
      await proximoQuadro();
      const el = document.activeElement as HTMLTextAreaElement;
      expect(el.value.slice(el.selectionStart, el.selectionEnd)).toMatch(/^\[PREENCHER/);
      vistos.push(el.dataset.campo);
    }
    expect(vistos).toEqual(["texto-0", "legenda-instagram", "legenda-linkedin"]);
    // Volta ao primeiro no toque seguinte.
    expect(screen.getAllByRole("button", { name: "Próximo dado: 1 de 3" }).length).toBeGreaterThan(0);
  });
});

describe("avisos do lote numa frase só (auditoria da noite, A9)", () => {
  const SEM_IG = "Conecte uma conta do Instagram ou escolha outra rede.";
  it("o mesmo motivo em vários posts vira uma linha com todos os posts; o de conta pede o botão Conectar", () => {
    const g = agruparAvisos([
      { postId: "p1", motivo: SEM_IG },
      { postId: "p2", motivo: "O horário do calendário já passou. Agende pelo cartão do post." },
      { postId: "p3", motivo: SEM_IG },
      { postId: "p4", motivo: SEM_IG },
    ]);
    expect(g).toEqual([
      { postIds: ["p1", "p3", "p4"], motivo: SEM_IG, conectar: true },
      { postIds: ["p2"], motivo: "O horário do calendário já passou. Agende pelo cartão do post.", conectar: false },
    ]);
  });

  it("aviso de uma conta específica fica na linha dele", () => {
    const c = { id: "ig-1" } as ContaDeRede;
    const g = agruparAvisos([
      { postId: "p1", conta: c, motivo: "A rede não aceitou agora." },
      { postId: "p2", conta: c, motivo: "A rede não aceitou agora." },
    ]);
    expect(g.map((x) => x.postIds)).toEqual([["p1"], ["p2"]]);
    expect(g[0].conta).toBe(c);
  });
});

describe("linha do aviso agrupado (reauditoria: alvos de 44 px)", () => {
  it("cada post da linha é um alvo de 44 px que abre o post; Conectar também", () => {
    const abrir = vi.fn();
    const conectar = vi.fn();
    render(
      <ul>
        <LinhaDeAviso grupo={{ postIds: ["cora-p1", "cora-p2", "cora-p3"], motivo: "Conecte uma conta do Instagram ou escolha outra rede.", conectar: true }} numero={(id) => Number(id.slice(-1))} onAbrir={abrir} onConectar={conectar} />
      </ul>,
    );
    const links = screen.getAllByRole("button", { name: /^Abrir o Post \d$/ });
    expect(links).toHaveLength(3);
    for (const b of links) {
      expect(b.className).toMatch(/\bmin-h-11\b/);
      expect(b.className).toMatch(/\bmin-w-11\b/);
    }
    fireEvent.click(links[1]);
    expect(abrir).toHaveBeenCalledWith("cora-p2");
    const c = screen.getByRole("button", { name: "Conectar" });
    expect(c.className).toMatch(/\bmin-h-11\b/);
    fireEvent.click(c);
    expect(conectar).toHaveBeenCalled();
    expect(screen.getByRole("listitem").textContent).toContain("Conecte uma conta do Instagram ou escolha outra rede.");
  });
});
