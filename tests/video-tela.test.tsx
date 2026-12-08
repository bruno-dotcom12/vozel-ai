// @vitest-environment jsdom
// Tela do vídeo: trocar o estilo da legenda, corrigir palavra, mudar o gancho, aparar, gerar e baixar o MP4 e publicar
// como Reels; o envio da galeria (limite, progresso, cancelar) e a entrada pelo roteiro.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TelaVideo, type AcoesVideo } from "@/components/estudio/video/TelaVideo";
import { VIDEO_EXEMPLO } from "@/components/estudio/video/exemplo";
import { ajusteDeExemplo } from "@/components/estudio/video/exemplo-ajuste";
import { textoDoPedido, type PedidoDeAjuste } from "@/lib/client/video";
import { EnviarVideo } from "@/components/estudio/video/EnviarVideo";
import { RoteiroCard } from "@/components/estudio/RoteiroCard";
import { VideoDoRoteiro } from "@/components/estudio/video/VideoDoRoteiro";
import { cenasParaMostrar } from "@/components/estudio/roteiro-exibicao";
import { textoDoRoteiro } from "@/components/estudio/LerRoteiro";
import { OrigensContexto } from "@/components/estudio/origens-contexto";
import { ErroConta } from "@/lib/client/conta";
import { duracaoFinalMs, type EdicaoVideo, type Transcricao, type VideoDetalhe } from "@/lib/video/contrato";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Publicacao } from "@/lib/client/publicar";
import { horarioInicial } from "@/components/estudio/video/PublicarReels";
import { horarioDoCalendario } from "@/components/estudio/video/VideoDoRoteiro";
import { CapaPrevia } from "@/components/estudio/video/Previa";
import { EM_POR_FONTSIZE, emPorFontsize } from "@/components/estudio/video/metricas-fontes";
import { corDaFaixa, layoutDaCapa, linhasDaCapa } from "@/lib/video/estilos-legenda";

const envio = vi.hoisted(() => ({ enviar: vi.fn(), cancelar: vi.fn(async () => ({})), listar: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock("@/lib/client/video", async (original) => ({
  ...(await original<typeof import("@/lib/client/video")>()),
  lerMetadados: async () => ({ duracao_s: 40, largura: 1080, altura: 1920 }),
  enviarVideo: envio.enviar,
  cancelarVideo: envio.cancelar,
  listarVideos: envio.listar,
}));

const DETALHE = VIDEO_EXEMPLO as VideoDetalhe & { edicao: EdicaoVideo; transcricao: Transcricao };

function acoesFalsas(extra: Partial<AcoesVideo> = {}) {
  let versao = 1;
  return {
    salvar: vi.fn(async (e: EdicaoVideo) => ({ edicao: { ...e, versao: ++versao }, transcricao: DETALHE.transcricao, duracao_final_s: 38 })),
    recarregar: vi.fn(async () => DETALHE),
    gerar: vi.fn(async () => "https://r2.test/final.mp4"),
    checar: vi.fn(async () => ({ problemas: [], sugestao_horario: null, sugestao_fonte: null, conta: { id: "c1", nome: "@clinica" }, peca: { legenda: "", laminas: 0 } })),
    cancelarAgendamento: vi.fn(async () => {}),
    reagendar: vi.fn(async (p: Publicacao, quando: string) => ({ ...p, agendado_para: quando })),
    ajustar: vi.fn(async (pedido: PedidoDeAjuste, e: EdicaoVideo) => ajusteDeExemplo(textoDoPedido(pedido), e, DETALHE.transcricao)),
    publicar: vi.fn(async () => ({ id: "p1", post_id: "x", rede: "instagram" as const, estado: "publicado" as const, agendado_para: null, publicado_em: "2026-09-30T12:00:00Z", link: "https://instagram.com/reel/1", motivo: null })),
    ...extra,
  };
}

beforeEach(() => {
  // O vídeo vai ao ar escondido (NEXT_PUBLIC_VIDEO_ENABLED); estes testes cobrem a tela ligada.
  vi.stubEnv("NEXT_PUBLIC_VIDEO_ENABLED", "1");
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 0));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  envio.enviar.mockReset();
  envio.cancelar.mockClear();
  envio.listar.mockReset();
  envio.listar.mockResolvedValue([]);
  localStorage.clear();
});

const ultimoSalvo = (a: { salvar: AcoesVideo["salvar"] }) => (a.salvar as Mock<AcoesVideo["salvar"]>).mock.calls.at(-1)![0];

describe("tela do vídeo", () => {
  it("mostra o gancho e a legenda por cima da prévia e troca o estilo (grava sozinho)", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="Legenda do post" src={null} />);
    expect(screen.getAllByText("Seu paciente não some por acaso").length).toBeGreaterThan(0);
    const estilos = screen.getByRole("radiogroup", { name: "Estilo da legenda" });
    expect(within(estilos).getAllByRole("radio")).toHaveLength(5);
    expect(within(estilos).getByRole("radio", { name: /Palavra na cor/ })).toHaveProperty("ariaChecked", "true");

    fireEvent.click(within(estilos).getByRole("radio", { name: /Caixa/ }));
    await waitFor(() => expect(acoes.salvar).toHaveBeenCalled());
    expect(ultimoSalvo(acoes).legenda.estilo).toBe("caixa");
    expect(ultimoSalvo(acoes).versao).toBe(1);
    await waitFor(() => expect(screen.getByText("Tudo salvo")).toBeTruthy());
  });

  it("corrige a palavra que a transcrição errou e muda o texto do gancho", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    expect(screen.getByText("2 palavras para conferir.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "vida, conferir" }));
    fireEvent.change(screen.getByLabelText("Palavra certa"), { target: { value: "Vita" } });
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    const indice = DETALHE.transcricao.palavras.findIndex((p) => p.texto === "vida");
    await waitFor(() => expect(ultimoSalvo(acoes).legenda.correcoes).toEqual([{ indice, texto: "Vita" }]));
    expect(screen.getByRole("button", { name: "Vita, corrigida" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Texto do gancho na tela"), { target: { value: "Paciente não some por acaso" } });
    await waitFor(() => expect(ultimoSalvo(acoes).gancho_tela.texto).toBe("Paciente não some por acaso"));
  });

  it("aparar muda a duração final; outra aba mexeu (409) pede para carregar a versão nova", async () => {
    const acoes = acoesFalsas({ salvar: vi.fn(async () => Promise.reject(new ErroConta(409, "versao", "Versão antiga"))) });
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    const fim = screen.getByLabelText("Fim do vídeo") as HTMLInputElement;
    fireEvent.change(fim, { target: { value: String(Number(fim.value) - 10_000) } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Carregar a versão nova" })).toBeTruthy());
    expect((screen.getByRole("button", { name: "Gerar o vídeo" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Carregar a versão nova" }));
    await waitFor(() => expect(acoes.recarregar).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("Tudo salvo")).toBeTruthy());
  });

  it("gera o MP4, baixa e publica como Reels com confirmação; mudar depois pede para gerar de novo", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="Legenda do roteiro" src={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar o vídeo" }));
    const baixar = await screen.findByRole("link", { name: /Baixar MP4/ });
    expect(baixar.getAttribute("href")).toBe("https://r2.test/final.mp4");
    expect(baixar.getAttribute("download")).toBe("IMG_4821-vozel.mp4");

    await screen.findByText("Vai para @clinica, no Instagram.");
    expect((screen.getByLabelText("Legenda do Reels") as HTMLTextAreaElement).value).toBe("Legenda do roteiro");
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    expect(acoes.publicar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    await screen.findByText("Publicado como Reels.");
    expect(acoes.publicar).toHaveBeenCalledWith({ legenda: "Legenda do roteiro", quando: null });

    fireEvent.change(screen.getByLabelText("Texto da capa"), { target: { value: "Nova capa" } });
    expect(screen.getByText(/Gere de novo para baixar esta versão/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Baixar MP4/ })).toBeNull();
  });

  it("render com erro: a edição continua, com a mensagem e 'Gerar de novo'", async () => {
    const acoes = acoesFalsas();
    const comErro = { ...DETALHE, video: { ...DETALHE.video, estado: "erro" as const, erro: "O vídeo não saiu desta vez." } };
    render(<TelaVideo detalhe={comErro} acoes={acoes} legenda="" src={null} />);
    expect(screen.getByRole("alert").textContent).toBe("O vídeo não saiu desta vez.");
    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo" }));
    expect(await screen.findByRole("link", { name: /Baixar MP4/ })).toBeTruthy();
  });

  it("confere com a legenda da tela e abre no estado da publicação que já existe", async () => {
    const acoes = acoesFalsas({
      baixar: "/api/conta/videos/v1/baixar",
      checar: vi.fn(async () => ({
        problemas: [],
        sugestao_horario: null,
        sugestao_fonte: null,
        conta: { id: "c1", nome: "@clinica" },
        peca: { legenda: "", laminas: 0 },
        publicacao: { id: "p1", post_id: "v1", rede: "instagram" as const, estado: "agendado" as const, agendado_para: "2026-10-02T21:30:00.000Z", publicado_em: null, link: null, motivo: null },
      })),
    });
    render(<TelaVideo detalhe={{ ...DETALHE, mp4_url: "https://r2.test/f.mp4", video: { ...DETALHE.video, estado: "renderizado" } }} acoes={acoes} legenda="Legenda X" src={null} />);
    expect(screen.getByRole("link", { name: /Baixar MP4/ }).getAttribute("href")).toBe("/api/conta/videos/v1/baixar");
    expect(await screen.findByText("Reels agendado")).toBeTruthy();
    expect(acoes.checar).toHaveBeenCalledWith("Legenda X");
  });

  it("capa: os quadros do servidor viram uma fileira; tocar num grava o ms em capa.quadro_ms", async () => {
    const acoes = acoesFalsas();
    const quadros = [
      { ms: DETALHE.edicao.capa.quadro_ms, url: "https://r2.test/q1.jpg" },
      { ms: DETALHE.edicao.trechos[0].ini_ms + 2000, url: "https://r2.test/q2.jpg" },
    ];
    const { container } = render(<TelaVideo detalhe={{ ...DETALHE, quadros_capa: quadros }} acoes={acoes} legenda="" src={null} />);
    const fileira = screen.getByRole("radiogroup", { name: "Quadro" });
    const [primeiro, segundo] = within(fileira).getAllByRole("radio");
    expect(primeiro.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByLabelText(/^Quadro 0:/)).toBeNull();
    fireEvent.click(segundo);
    await waitFor(() => expect(ultimoSalvo(acoes).capa.quadro_ms).toBe(quadros[1].ms));
    expect(container.querySelector('img[src="https://r2.test/q2.jpg"].absolute')).toBeTruthy();
  });

  it("gancho reescrito pela IA mostra o padrão e a prova com link, como o post", () => {
    const padrao = {
      nome: "Gancho de erro comum",
      prova: { usuario: "clinica.x", multiplo: 6.2, visualizacoes: 180000, permalink: "https://instagram.com/reel/abc" },
      por_que: "Aponta um erro que o público reconhece nos 2 primeiros segundos.",
    };
    const detalhe = { ...DETALHE, edicao: { ...DETALHE.edicao, gancho_tela: { ...DETALHE.edicao.gancho_tela, padrao } } };
    render(<TelaVideo detalhe={detalhe} acoes={acoesFalsas()} legenda="" src={null} />);
    const caixa = screen.getByRole("region", { name: "Por que este gancho" });
    expect(caixa.textContent).toContain("Gancho de erro comum · como o Reels de @clinica.x, 6,2x o normal");
    expect(within(caixa).getByRole("link").getAttribute("href")).toBe("https://instagram.com/reel/abc");
    expect(within(caixa).getByText(padrao.por_que)).toBeTruthy();
  });

  it("gancho vazio com sugestões: pede para escrever, o modelo entra com a lacuna selecionada e nada vai para a tela até completar", async () => {
    const acoes = acoesFalsas();
    const sugestoes = [
      { nome: "Erro comum", modelo: "O erro que [quem] mais comete com [assunto]", exemplo: "O erro que clínica mais comete com retorno", prova: { usuario: "clinica.x", multiplo: 6.2, visualizacoes: null, permalink: null } },
      { nome: "Número", modelo: "[número] pacientes voltaram depois disso" },
    ];
    const detalhe = { ...DETALHE, edicao: { ...DETALHE.edicao, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: "", sugestoes } } };
    render(<TelaVideo detalhe={detalhe} acoes={acoes} legenda="" src={null} />);
    expect(screen.getByText("Escreva o gancho")).toBeTruthy();
    const jeitos = screen.getByRole("group", { name: "Jeitos de começar" });
    expect(within(jeitos).getAllByRole("button")).toHaveLength(2);
    expect(within(jeitos).getByText("Funciona no seu nicho: como o Reels de @clinica.x, 6,2x o normal")).toBeTruthy();
    expect(screen.getByText(/Sem gancho escrito no começo/)).toBeTruthy();

    fireEvent.click(within(jeitos).getByRole("button", { name: /Erro comum/ }));
    const campo = screen.getByLabelText("Texto do gancho na tela") as HTMLInputElement;
    expect(campo.value).toBe("O erro que [quem] mais comete com [assunto]");
    await waitFor(() => expect([campo.selectionStart, campo.selectionEnd]).toEqual([11, 17]));
    expect(screen.getByText(/Troque o que está entre colchetes/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Gerar o vídeo" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Falta completar o gancho/)).toBeTruthy();

    fireEvent.change(campo, { target: { value: "O erro que dentista mais comete com retorno" } });
    expect(screen.queryByText("Escreva o gancho")).toBeNull();
    expect((screen.getByRole("button", { name: "Gerar o vídeo" }) as HTMLButtonElement).disabled).toBe(false);
    await waitFor(() => expect(ultimoSalvo(acoes).gancho_tela.texto).toBe("O erro que dentista mais comete com retorno"));
  });

  it("capa sem texto: depois de completar o gancho, oferece usar o texto dele na capa", async () => {
    const acoes = acoesFalsas();
    const detalhe = { ...DETALHE, edicao: { ...DETALHE.edicao, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: "" }, capa: { ...DETALHE.edicao.capa, texto: "" } } };
    render(<TelaVideo detalhe={detalhe} acoes={acoes} legenda="" src={null} />);
    expect(screen.queryByRole("button", { name: "Usar o texto do gancho" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Texto do gancho na tela"), { target: { value: "O erro que [público] comete" } });
    expect(screen.queryByRole("button", { name: "Usar o texto do gancho" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Texto do gancho na tela"), { target: { value: "O erro que clínica comete" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar o texto do gancho" }));
    expect((screen.getByLabelText("Texto da capa") as HTMLInputElement).value).toBe("O erro que clínica comete");
    await waitFor(() => expect(ultimoSalvo(acoes).capa.texto).toBe("O erro que clínica comete"));
  });

  it("a prévia não desenha gancho com lacuna", () => {
    const detalhe = { ...DETALHE, edicao: { ...DETALHE.edicao, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: "O erro que [quem] comete" } } };
    render(<TelaVideo detalhe={detalhe} acoes={acoesFalsas()} legenda="" src={null} />);
    // Só o campo tem o texto; nada desenhado por cima do vídeo.
    expect(screen.queryAllByText("O erro que [quem] comete")).toHaveLength(0);
    expect((screen.getByLabelText("Texto do gancho na tela") as HTMLInputElement).value).toBe("O erro que [quem] comete");
  });

  it("gancho vazio sem sugestões: pede para escrever e deixa gerar sem gancho, com aviso", () => {
    const detalhe = { ...DETALHE, edicao: { ...DETALHE.edicao, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: "" } } };
    render(<TelaVideo detalhe={detalhe} acoes={acoesFalsas()} legenda="" src={null} />);
    expect(screen.getByText("Escreva o gancho")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Jeitos de começar" })).toBeNull();
    expect((screen.getByRole("button", { name: "Gerar o vídeo" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(/Sem gancho escrito no começo/)).toBeTruthy();
  });

  it("sem padrão (gancho do roteiro), nada de 'Por que este gancho'", () => {
    render(<TelaVideo detalhe={DETALHE} acoes={acoesFalsas()} legenda="" src={null} />);
    expect(screen.queryByRole("region", { name: "Por que este gancho" })).toBeNull();
  });

  it("checagem que bloqueia segura o botão de publicar", async () => {
    const acoes = acoesFalsas({
      gerar: vi.fn(async () => "https://r2.test/final.mp4"),
      checar: vi.fn(async () => ({
        problemas: [{ codigo: "sem_conta", mensagem: "Conecte o seu Instagram em Sobre você.", bloqueia: true }],
        sugestao_horario: null,
        sugestao_fonte: null,
        conta: null,
        peca: { legenda: "", laminas: 0 },
      })),
    });
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="Legenda" src={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar o vídeo" }));
    await screen.findByText("Conecte o seu Instagram em Sobre você.");
    expect((screen.getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("pedir ajuste do vídeo", () => {
  const pedir = (texto: string) => {
    fireEvent.change(screen.getByLabelText("Escrever o ajuste"), { target: { value: texto } });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
  };

  it("aplica a proposta na prévia, mostra o resumo, salva pelo PUT e desfaz", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    pedir("legenda amarela e deixa com 30 segundos");
    expect(await screen.findByText("Pronto, já está na prévia.")).toBeTruthy();
    const pedido = (acoes.ajustar as Mock).mock.calls[0];
    expect(pedido[0]).toEqual({ texto: "legenda amarela e deixa com 30 segundos" });
    await waitFor(() => expect(ultimoSalvo(acoes).legenda.cor_destaque).toBe("#FFD400"));
    expect(ultimoSalvo(acoes).duracao_alvo_s).toBe(30);
    // Encurta tirando frases inteiras do meio (A11): o fim (a chamada) fica, então o aparar não muda.
    expect(duracaoFinalMs(ultimoSalvo(acoes))).toBeLessThan(duracaoFinalMs(DETALHE.edicao));
    expect(ultimoSalvo(acoes).aparar).toEqual(DETALHE.edicao.aparar);

    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(ultimoSalvo(acoes).legenda.cor_destaque).toBe(DETALHE.edicao.legenda.cor_destaque));
    expect(ultimoSalvo(acoes).trechos).toEqual(DETALHE.edicao.trechos);
  });

  it("pedido ambíguo volta como pergunta com as opções em botões; a escolha vira o pedido", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    pedir("corta a parte que eu falo do problema");
    expect(await screen.findByText("Qual parte você quer tirar?")).toBeTruthy();
    const opcao = screen.getByRole("button", { name: /^“Ele some porque/ });
    fireEvent.click(opcao);
    expect(await screen.findByText("Pronto, já está na prévia.")).toBeTruthy();
    // A opção vai separada: o servidor junta pedido, pergunta e escolha.
    const { escolha } = (acoes.ajustar as Mock).mock.calls[1][0] as Extract<PedidoDeAjuste, { escolha: unknown }>;
    expect(escolha.pedido).toBe("corta a parte que eu falo do problema");
    expect(escolha.pergunta.texto).toBe("Qual parte você quer tirar?");
    expect(escolha.pergunta.opcoes[0]).toMatch(/^“Seu paciente/);
    expect(escolha.opcao).toMatch(/^“Ele some porque/);
    await waitFor(() => expect(ultimoSalvo(acoes).trechos.length).toBeGreaterThan(DETALHE.edicao.trechos.length));
  });

  it("o que a edição não sabe fazer volta com calma, sem mudar nada", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    pedir("coloca um zoom no meu rosto");
    expect(await screen.findByText(/Isso ainda não dá\. Dá para cortar/)).toBeTruthy();
    expect(acoes.salvar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pedir outra coisa" }));
    expect(screen.getByLabelText("Escrever o ajuste")).toBeTruthy();
  });

  it("salva o que está pendente antes de pedir (a proposta parte da edição salva)", async () => {
    const ordem: string[] = [];
    const acoes = acoesFalsas();
    const salvar = acoes.salvar;
    acoes.salvar = vi.fn(async (e: EdicaoVideo) => (ordem.push("salvar"), salvar(e)));
    const ajustar = acoes.ajustar;
    acoes.ajustar = vi.fn(async (t: PedidoDeAjuste, e: EdicaoVideo) => (ordem.push("ajustar"), ajustar(t, e)));
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Estilo da legenda" })).getByRole("radio", { name: /Caixa/ }));
    pedir("legenda roxa");
    await screen.findByText("Pronto, já está na prévia.");
    expect(ordem.slice(0, 2)).toEqual(["salvar", "ajustar"]);
    expect((acoes.ajustar as Mock).mock.calls[0][1]).toMatchObject({ versao: 2, legenda: { estilo: "caixa" } });
  });

  it("rota ainda fora do ar: explica e deixa mudar pelos controles", async () => {
    const acoes = acoesFalsas({ ajustar: vi.fn(async () => Promise.reject(new ErroConta(404, "nao_encontrado", "x"))) });
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="" src={null} />);
    pedir("legenda amarela");
    expect((await screen.findByRole("alert")).textContent).toMatch(/ainda não está ligado/);
  });
});

describe("envio da galeria", () => {
  const escolher = (arquivo: File) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [arquivo] } });

  it("aceita os formatos do celular e recusa acima de 500 MB sem enviar", async () => {
    render(<EnviarVideo onEnviado={() => {}} />);
    const campo = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(campo.accept).toContain("video/quicktime");
    expect(campo.accept).toContain(".mov");
    const grande = new File(["x"], "IMG.MOV", { type: "video/quicktime" });
    Object.defineProperty(grande, "size", { value: 700 * 1024 * 1024 });
    escolher(grande);
    expect((await screen.findByRole("alert")).textContent).toMatch(/limite é 500 MB/);
    expect(envio.enviar).not.toHaveBeenCalled();
  });

  it("mostra o progresso, cancela (apaga no servidor) e, quando termina, entrega o vídeo", async () => {
    let terminar: (v: unknown) => void = () => {};
    envio.enviar.mockImplementation((_arquivo: File, o: { onId: (id: string) => void; onProgresso: (b: number) => void }) => {
      o.onId("v1");
      o.onProgresso(5);
      return new Promise((r) => (terminar = r));
    });
    const onEnviado = vi.fn();
    render(<EnviarVideo onEnviado={onEnviado} />);
    escolher(new File(["x".repeat(10)], "IMG.MOV", { type: "video/quicktime" }));
    const barra = await screen.findByRole("progressbar", { name: "Envio do vídeo" });
    await waitFor(() => expect(barra.getAttribute("aria-valuenow")).toBe("50"));
    expect(screen.getByText(/Deixe esta tela aberta/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar envio" }));
    // Pede confirmação: "Continuar enviando" não cancela.
    expect(envio.cancelar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continuar enviando" }));
    expect(screen.getByRole("progressbar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar envio" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    expect(envio.cancelar).toHaveBeenCalledWith("v1");
    expect(screen.getByText("Escolher da galeria")).toBeTruthy();

    escolher(new File(["x".repeat(10)], "IMG2.MOV", { type: "video/quicktime" }));
    await screen.findByRole("progressbar");
    terminar({ id: "v1", estado: "transcrevendo" });
    await waitFor(() => expect(onEnviado).toHaveBeenCalled());
  });

  it("queda no meio: explica e continua de onde parou", async () => {
    const { ErroEnvio } = await import("@/lib/client/video");
    envio.enviar.mockRejectedValueOnce(new ErroEnvio("sem_rede")).mockResolvedValueOnce({ id: "v1", estado: "transcrevendo" });
    const onEnviado = vi.fn();
    render(<EnviarVideo onEnviado={onEnviado} />);
    escolher(new File(["x".repeat(10)], "IMG.MOV", { type: "video/quicktime" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/internet caiu/);
    fireEvent.click(screen.getByRole("button", { name: "Continuar de onde parou" }));
    await waitFor(() => expect(onEnviado).toHaveBeenCalled());
    expect(envio.enviar).toHaveBeenCalledTimes(2);
  });
});

describe("roteiro até o vídeo (achados do Prisma)", () => {
  const ROTEIRO: RoteiroVideo = {
    id: "r1",
    titulo: "Por que clínica perde paciente",
    rede: "instagram",
    duracao_seg: 40,
    gancho: "Seu paciente não some por acaso.",
    cenas: [{ fala: "Ninguém ligou depois da consulta.", tela: "58% → 81%" }, { fala: "Mensagem no dia seguinte." }],
    chamada_final: "Comenta RETORNO",
    legenda: "Legenda",
    origem_tema: "founder",
    padrao_referencia: { nome: "Gancho contraintuitivo", fonte_url: "https://instagram.com/p/x" },
    prova: "12x o normal do perfil na @clinica.exemplo",
  };
  const aprovar = vi.fn();

  it("copiar roteiro leva o texto limpo, uma parte por parágrafo, na ordem de gravar", async () => {
    expect(textoDoRoteiro(ROTEIRO)).toBe(
      "Por que clínica perde paciente\n\nPRIMEIROS 3 SEGUNDOS\nSeu paciente não some por acaso.\n\nCENA 1\nNinguém ligou depois da consulta.\n(Escrito no vídeo: 58% → 81%)\n\nCENA 2\nMensagem no dia seguinte.\n\nPARA FECHAR\nComenta RETORNO",
    );
    const escrever = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: escrever } });
    render(<RoteiroCard roteiro={ROTEIRO} indice={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar roteiro" }));
    await waitFor(() => expect(escrever).toHaveBeenCalledWith(textoDoRoteiro(ROTEIRO)));
  });

  it("ler em tela cheia: uma parte por vez, próxima e anterior, Esc fecha", () => {
    render(<RoteiroCard roteiro={ROTEIRO} indice={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Ler em tela cheia" }));
    const tela = screen.getByRole("dialog", { name: `Roteiro: ${ROTEIRO.titulo}` });
    expect(within(tela).getByText("1 de 4")).toBeTruthy();
    expect(within(tela).getByText("Seu paciente não some por acaso.")).toBeTruthy();
    fireEvent.click(within(tela).getByRole("button", { name: "Próxima" }));
    expect(within(tela).getByText("2 de 4")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("mostra a prova do padrão e o Veio de leva a Sobre você", () => {
    const irPara = vi.fn();
    render(
      <OrigensContexto.Provider value={{ origens: { r1: [{ tipo: "entrevista", rotulo: "Entrevista de 28/09", item: { aba: "memoria", ancora: "memoria-m1" } }] }, irPara }}>
        <RoteiroCard roteiro={ROTEIRO} indice={0} />
      </OrigensContexto.Provider>,
    );
    const porque = screen.getByRole("region", { name: "Por que este vídeo" });
    expect(within(porque).getByText("12x o normal do perfil na @clinica.exemplo")).toBeTruthy();
    expect(within(porque).getByText("Gancho contraintuitivo")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Entrevista de 28\/09/ }));
    expect(irPara).toHaveBeenCalledWith("memoria-m1");
  });

  it("sem aprovar não há passos do vídeo; aprovado com a conta: Gravar, depois o único próximo passo", async () => {
    const props = { roteiro: ROTEIRO, indice: 0, onEdicao: () => {}, podeAjustar: true, analiseId: "a1", onDecidir: aprovar, onResultado: () => {} };
    const { rerender } = render(<RoteiroCard {...props} />);
    expect(screen.queryByRole("region", { name: "Seu vídeo" })).toBeNull();

    rerender(<RoteiroCard {...props} decisao="aprovado" />);
    const passos = await screen.findByRole("region", { name: "Seu vídeo" });
    expect(within(passos).getByText("Gravar").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.queryByRole("button", { name: "Já postei" })).toBeNull();
    fireEvent.click(within(passos).getByRole("button", { name: "Já gravei: enviar o vídeo" }));
    expect(within(screen.getByRole("dialog", { name: "Seu vídeo" })).getByText("Envie o vídeo que você gravou")).toBeTruthy();
  });

  it("vídeo pronto na conta: revisar; renderizado: abrir e Já postei aparece", async () => {
    const props = { roteiro: ROTEIRO, indice: 0, onEdicao: () => {}, podeAjustar: true, analiseId: "a1", decisao: "aprovado" as const, onDecidir: aprovar, onResultado: () => {} };
    envio.listar.mockResolvedValue([{ id: "v9", roteiro_id: "r1", estado: "pronto", nome: "IMG.MOV" }]);
    const { unmount } = render(<RoteiroCard {...props} />);
    expect(await screen.findByRole("button", { name: "Revisar o vídeo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Já postei" })).toBeNull();
    unmount();

    envio.listar.mockResolvedValue([{ id: "v9", roteiro_id: "r1", estado: "renderizado", nome: "IMG.MOV" }]);
    render(<RoteiroCard {...props} />);
    expect(await screen.findByRole("button", { name: "Abrir o vídeo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Já postei" })).toBeTruthy();
  });
});

describe("correções antes do deploy (auditoria final)", () => {
  const COM_GANCHO_NA_CENA_1: RoteiroVideo = {
    id: "r2",
    titulo: "Retorno",
    rede: "instagram",
    duracao_seg: 40,
    gancho: "Seu paciente não some por acaso.",
    cenas: [{ fala: "Seu paciente NÃO some, por acaso!", tela: "1 em 3 não volta" }, { fala: "Ninguém ligou depois." }, { fala: "Criamos uma regra." }],
    chamada_final: "Comenta RETORNO",
    legenda: "L",
  };

  it("B2: o gancho aparece uma vez no cartão, no Ler em tela cheia e no Copiar; as cenas contam da seguinte", () => {
    expect(cenasParaMostrar(COM_GANCHO_NA_CENA_1)).toEqual({ cenas: COM_GANCHO_NA_CENA_1.cenas.slice(1), telaDoGancho: "1 em 3 não volta" });
    expect(cenasParaMostrar({ ...COM_GANCHO_NA_CENA_1, gancho: "Outro começo" }).cenas).toHaveLength(3);
    const texto = textoDoRoteiro(COM_GANCHO_NA_CENA_1);
    expect(texto.match(/some/gi)).toHaveLength(1);
    expect(texto).toContain("PRIMEIROS 3 SEGUNDOS\nSeu paciente não some por acaso.\n(Escrito no vídeo: 1 em 3 não volta)\n\nCENA 1\nNinguém ligou depois.");

    render(<RoteiroCard roteiro={COM_GANCHO_NA_CENA_1} indice={0} />);
    expect(screen.queryByText("Seu paciente NÃO some, por acaso!")).toBeNull();
    expect(screen.getByText("Ninguém ligou depois.").closest("li")?.textContent).toMatch(/^1/);
    fireEvent.click(screen.getByRole("button", { name: "Ler em tela cheia" }));
    expect(within(screen.getByRole("dialog")).getByText("1 de 4")).toBeTruthy();
  });

  it("A2: Esc no Customizar fecha se nada mudou; com mudança, pergunta antes de descartar", () => {
    render(<RoteiroCard roteiro={COM_GANCHO_NA_CENA_1} indice={0} onEdicao={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Customizar" }));
    fireEvent.keyDown(screen.getByRole("form", { name: "Customizar roteiro" }), { key: "Escape" });
    expect(screen.queryByRole("form", { name: "Customizar roteiro" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Customizar" }));
    const form = screen.getByRole("form", { name: "Customizar roteiro" });
    fireEvent.change(within(form).getByLabelText("Título"), { target: { value: "Título novo" } });
    fireEvent.keyDown(within(form).getByLabelText("Título"), { key: "Escape" });
    expect(screen.getByRole("group", { name: "Descartar as mudanças?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect((within(form).getByLabelText("Título") as HTMLInputElement).value).toBe("Título novo");
    fireEvent.keyDown(within(form).getByLabelText("Título"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.queryByRole("form", { name: "Customizar roteiro" })).toBeNull();
  });

  it("A3: fechar no meio do envio pergunta (botão e Esc), e sair da página também", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:local", revokeObjectURL: () => {} }));
    envio.enviar.mockImplementation((_a: File, o: { onId: (id: string) => void; onProgresso: (b: number) => void }) => {
      o.onId("v1");
      o.onProgresso(3);
      return new Promise(() => {});
    });
    const onFechar = vi.fn();
    render(<VideoDoRoteiro roteiro={{ id: "r-envio", titulo: "T", legenda: "L" }} onFechar={onFechar} />);
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x".repeat(10)], "IMG.MOV", { type: "video/quicktime" })] } });
    await screen.findByRole("progressbar");

    const saida = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(saida);
    expect(saida.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onFechar).not.toHaveBeenCalled();
    const pergunta = screen.getByRole("alertdialog", { name: "Fechar no meio do envio?" });
    fireEvent.click(within(pergunta).getByRole("button", { name: "Continuar enviando" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Fechar mesmo assim" }));
    expect(onFechar).toHaveBeenCalled();
  });

  it("A3: sem envio em curso, Fechar fecha direto", () => {
    const onFechar = vi.fn();
    render(<VideoDoRoteiro roteiro={{ id: "r-livre", titulo: "T", legenda: "L" }} onFechar={onFechar} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onFechar).toHaveBeenCalled();
  });

  it("A4: tela cheia prende o foco (o resto fica inert) e Espaço num botão não avança a leitura", () => {
    const { container, unmount } = render(<RoteiroCard roteiro={COM_GANCHO_NA_CENA_1} indice={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Ler em tela cheia" }));
    const tela = screen.getByRole("dialog");
    expect(container.parentElement?.hasAttribute("inert") || container.hasAttribute("inert")).toBe(true);
    const fechar = within(tela).getByRole("button", { name: "Fechar" });
    fechar.focus();
    fireEvent.keyDown(fechar, { key: " " });
    expect(within(tela).getByText("1 de 4")).toBeTruthy();
    fireEvent.keyDown(tela.querySelector("[tabindex='-1']")!, { key: " " });
    expect(within(tela).getByText("2 de 4")).toBeTruthy();
    fireEvent.click(fechar);
    expect(container.hasAttribute("inert")).toBe(false);
    unmount();
  });
});

describe("últimas correções antes do deploy", () => {
  const agendada = (quando: string): Publicacao => ({ id: "p1", post_id: "v1", rede: "instagram", estado: "agendado", agendado_para: quando, publicado_em: null, link: null, motivo: null });
  const emDias = (d: number, h = 19) => {
    const x = new Date();
    x.setDate(x.getDate() + d);
    x.setHours(h, 0, 0, 0);
    return x.toISOString();
  };

  async function gerarEAbrirPublicar(acoes: ReturnType<typeof acoesFalsas>) {
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="Legenda" src={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar o vídeo" }));
    await screen.findByText("Vai para @clinica, no Instagram.");
  }

  it("A10: Agendar abre com o horário do calendário marcado, deixa trocar e só agenda ao confirmar", async () => {
    const calendario = emDias(2);
    const acoes = acoesFalsas({
      checar: vi.fn(async () => ({ problemas: [], sugestao_horario: calendario, sugestao_fonte: "calendario" as const, conta: { id: "c1", nome: "@clinica" }, peca: { legenda: "", laminas: 0 } })),
      publicar: vi.fn(async (p: { quando?: string | null }) => agendada(p.quando!)),
    });
    await gerarEAbrirPublicar(acoes);
    fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
    expect(acoes.publicar).not.toHaveBeenCalled();
    const grupo = screen.getByRole("group", { name: "Agendar o Reels" });
    const campo = within(grupo).getByLabelText("Quando publicar") as HTMLInputElement;
    expect(new Date(campo.value).toISOString()).toBe(calendario);
    expect(within(grupo).getByText(/é o horário do seu calendário/)).toBeTruthy();
    const outro = emDias(3, 9);
    fireEvent.change(campo, { target: { value: outro.slice(0, 0) + new Date(outro).toLocaleString("sv-SE").slice(0, 16).replace(" ", "T") } });
    fireEvent.click(within(grupo).getByRole("button", { name: /^Agendar para/ }));
    await screen.findByText("Reels agendado");
    expect(acoes.publicar).toHaveBeenCalledWith({ legenda: "Legenda", quando: outro });
  });

  it("A10: agendado tem 'Mudar horário' e 'Cancelar agendamento' (com confirmação)", async () => {
    const acoes = acoesFalsas({
      checar: vi.fn(async () => ({ problemas: [], sugestao_horario: null, sugestao_fonte: null, conta: { id: "c1", nome: "@clinica" }, peca: { legenda: "", laminas: 0 }, publicacao: agendada(emDias(2)) })),
    });
    render(<TelaVideo detalhe={{ ...DETALHE, mp4_url: "https://r2.test/f.mp4", video: { ...DETALHE.video, estado: "renderizado" } }} acoes={acoes} legenda="L" src={null} />);
    await screen.findByText("Reels agendado");
    fireEvent.click(screen.getByRole("button", { name: "Mudar horário" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Agendar o Reels" })).getByRole("button", { name: /^Mudar para/ }));
    await waitFor(() => expect(acoes.reagendar).toHaveBeenCalled());

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar agendamento" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Cancelar o agendamento?" })).getByRole("button", { name: "Manter" }));
    expect(acoes.cancelarAgendamento).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar agendamento" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    await waitFor(() => expect(acoes.cancelarAgendamento).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Publicar agora" })).toBeTruthy();
  });

  it("A10: sem limite de 6 dias: o calendário à frente abre marcado; já passado, amanhã 18h30", () => {
    const agora = new Date("2026-09-30T12:00:00").getTime();
    const oitoDias = new Date("2026-10-08T19:00:00").toISOString();
    expect(horarioInicial(oitoDias, agora)).toBe(oitoDias);
    expect(horarioInicial(new Date("2026-09-29T19:00:00").toISOString(), agora)).toBe(new Date("2026-10-01T18:30:00").toISOString());
    expect(horarioDoCalendario({ data: "2026-10-07", dia_semana: "qua", horario: "19:00" })).toBe(new Date("2026-10-07T19:00:00").toISOString());
  });

  it("A10: calendário a 8 dias vem marcado; o 400 do servidor mostra a frase dele ('Dá para agendar até ...')", async () => {
    const calendario = emDias(8);
    const acoes = acoesFalsas({
      checar: vi.fn(async () => ({ problemas: [], sugestao_horario: calendario, sugestao_fonte: "calendario" as const, calendario_horario: calendario, conta: { id: "c1", nome: "@clinica" }, peca: { legenda: "", laminas: 0 } })),
      publicar: vi.fn(async () => Promise.reject(new ErroConta(400, "horario_invalido", "Dá para agendar até 29/12."))),
    });
    await gerarEAbrirPublicar(acoes);
    fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
    const grupo = screen.getByRole("group", { name: "Agendar o Reels" });
    expect(new Date((within(grupo).getByLabelText("Quando publicar") as HTMLInputElement).value).toISOString()).toBe(calendario);
    expect(within(grupo).getByText(/é o horário do seu calendário/)).toBeTruthy();
    expect(within(grupo).queryByText(/dá para agendar até/i)).toBeNull();
    fireEvent.click(within(grupo).getByRole("button", { name: /^Agendar para/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Dá para agendar até 29/12.");
  });

  it("A1 (Rodada 8): o escrito no vídeo sem o prefixo 'Texto na tela:', e a direção da pauta antiga vira 'Como gravar', com 'Você'", () => {
    const r: RoteiroVideo = {
      id: "r", titulo: "T", rede: "instagram", duracao_seg: 30, gancho: "G",
      cenas: [{ fala: "Fala", tela: "Texto na tela: Founder sorrindo" }, { fala: "Outra", tela: 'Texto na tela: "Funciona de verdade?"', como_gravar: "De frente para a janela" }],
      chamada_final: "", legenda: "",
    };
    render(<RoteiroCard roteiro={r} indice={0} />);
    expect(screen.getByText("Você sorrindo")).toBeTruthy();
    expect(screen.getByText("Funciona de verdade?")).toBeTruthy();
    expect(screen.getAllByText("Como gravar:")).toHaveLength(2);
    expect(screen.queryByText("Na tela:")).toBeNull();
    const texto = textoDoRoteiro(r);
    expect(texto).toContain("CENA 1\nFala\n(Como gravar: Você sorrindo)");
    expect(texto).toContain("CENA 2\nOutra\n(Escrito no vídeo: Funciona de verdade?)\n(Como gravar: De frente para a janela)");
  });

  it("A9: sliders com nome e valor em 0:12; depois de gerar, o foco vai para Baixar MP4 (secundário: P10)", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes} legenda="L" src={null} />);
    expect(screen.getByRole("slider", { name: "Ponto do vídeo final" }).getAttribute("aria-valuetext")).toBe("0:00");
    const capa = screen.getByRole("slider", { name: "Quadro da capa" });
    expect(capa.getAttribute("aria-valuetext")).toMatch(/^\d:\d{2}$/);
    fireEvent.click(screen.getByRole("button", { name: "Gerar o vídeo" }));
    const baixar = await screen.findByRole("link", { name: /Baixar MP4/ });
    await waitFor(() => expect(document.activeElement).toBe(baixar));
    expect(baixar.className).not.toContain("bg-tinta ");
  });

  it("P9: o nome de cada estilo é só o nome (o texto da miniatura não entra)", () => {
    render(<TelaVideo detalhe={DETALHE} acoes={acoesFalsas()} legenda="" src={null} />);
    const nomes = within(screen.getByRole("radiogroup", { name: "Estilo da legenda" }))
      .getAllByRole("radio")
      .map((r) => r.textContent?.replace(/\s+/g, " ").trim());
    const acessiveis = within(screen.getByRole("radiogroup", { name: "Estilo da legenda" })).getAllByRole("radio", { name: /^(Palavra na cor|Frase limpa|Caixa|Palavra que salta|Discreta)$/ });
    expect(acessiveis).toHaveLength(5);
    expect(nomes.length).toBe(5);
  });

  it("P10: o bloco 'Seu vídeo' não repete o 'Ler em tela cheia' do cartão; P11: a faixa do exemplo diz que é de outro negócio", async () => {
    const r: RoteiroVideo = { id: "r9", titulo: "T", rede: "instagram", duracao_seg: 30, gancho: "G", cenas: [{ fala: "Fala" }], chamada_final: "", legenda: "" };
    render(<RoteiroCard roteiro={r} indice={0} decisao="aprovado" onDecidir={() => {}} onEdicao={() => {}} podeAjustar analiseId="a1" />);
    const passos = await screen.findByRole("region", { name: "Seu vídeo" });
    expect(within(passos).queryByText(/Ler o roteiro em tela cheia/)).toBeNull();
    fireEvent.click(within(passos).getByRole("button", { name: "Já gravei: enviar o vídeo" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver a tela com um vídeo de exemplo" }));
    expect(screen.getByText(/Vídeo de exemplo, de outro negócio/)).toBeTruthy();
  });
});

describe("velocidade do vídeo", () => {
  const RENDERIZANDO = { ...DETALHE, video: { ...DETALHE.video, estado: "renderizando" as const, mp4_versao: null } };
  const pronto = (versao: number) => ({ ...DETALHE, video: { ...DETALHE.video, estado: "renderizado" as const, mp4_versao: versao }, mp4_url: "https://r2.test/auto.mp4" });

  it("a prévia toca o arquivo local assim que o vídeo é escolhido, enquanto ele sobe", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:local-1", revokeObjectURL: () => {} }));
    envio.enviar.mockImplementation(() => new Promise(() => {}));
    render(<VideoDoRoteiro roteiro={{ id: "r-local", titulo: "T", legenda: "L" }} onFechar={() => {}} />);
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x".repeat(10)], "IMG.MOV", { type: "video/quicktime" })] } });
    await waitFor(() => expect(document.querySelector('video[src="blob:local-1"]')).toBeTruthy());
    expect(screen.getByText("A legenda e o gancho aparecem aqui quando a edição ficar pronta.")).toBeTruthy();
    await screen.findByRole("progressbar");
    // O envio não reiniciou quando a prévia apareceu.
    expect(envio.enviar).toHaveBeenCalledTimes(1);
  });

  it("MP4 em segundo plano: 'Preparando' e, quando o da versão atual sai, Baixar e Publicar usam o pronto", async () => {
    const acoes = acoesFalsas({ recarregar: vi.fn(async () => pronto(1)) });
    render(<TelaVideo detalhe={RENDERIZANDO} acoes={acoes} legenda="L" src={null} />);
    expect(screen.getByText(/Preparando o MP4/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gerar o vídeo" })).toBeNull();
    const baixar = await screen.findByRole("link", { name: /Baixar MP4/ }, { timeout: 5000 });
    expect(baixar.getAttribute("href")).toBe("https://r2.test/auto.mp4");
    expect(acoes.gerar).not.toHaveBeenCalled();
  });

  it("Publicar antes do MP4 ficar pronto: 'Terminando o vídeo…', espera e publica (o 'Gere o vídeo final' não trava)", async () => {
    let chamadas = 0;
    const acoes = acoesFalsas({
      // 1ª leitura ao abrir, 2ª quando toca Publicar (ainda saindo), 3ª pronto.
      recarregar: vi.fn(async () => (++chamadas >= 3 ? pronto(1) : RENDERIZANDO)),
      checar: vi.fn(async () => ({
        problemas: [{ codigo: "sem_arte", mensagem: "Gere o vídeo final antes de publicar.", bloqueia: true }],
        sugestao_horario: null,
        sugestao_fonte: null,
        conta: { id: "c1", nome: "@clinica" },
        peca: { legenda: "", laminas: 0 },
      })),
    });
    render(<TelaVideo detalhe={RENDERIZANDO} acoes={acoes} legenda="L" src={null} />);
    await screen.findByText("Vai para @clinica, no Instagram.");
    expect(screen.queryByText("Gere o vídeo final antes de publicar.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    expect(await screen.findByText(/Terminando o vídeo/)).toBeTruthy();
    expect(acoes.publicar).not.toHaveBeenCalled();
    await screen.findByText("Publicado como Reels.", undefined, { timeout: 8000 });
    expect(acoes.publicar).toHaveBeenCalledTimes(1);
  }, 12000);

  it("mudar a edição com o MP4 pronto volta para 'Preparando' (o servidor gera de novo)", async () => {
    const acoes = acoesFalsas({ recarregar: vi.fn(async () => RENDERIZANDO) });
    render(<TelaVideo detalhe={pronto(1)} acoes={acoes} legenda="L" src={null} />);
    expect(screen.getByRole("link", { name: /Baixar MP4/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Texto da capa"), { target: { value: "Capa nova" } });
    expect(screen.queryByRole("link", { name: /Baixar MP4/ })).toBeNull();
    expect(screen.getByText(/Preparando o MP4/)).toBeTruthy();
  });
});

describe("capa P2 (decisão do Bruno depois da banca 2)", () => {
  const COM_TITULO = (texto: string) => ({ ...DETALHE, edicao: { ...DETALHE.edicao, capa: { ...DETALHE.edicao.capa, texto } } });

  it("o texto da capa é separado do gancho e vem com o título do roteiro (troca no campo)", async () => {
    const acoes = acoesFalsas();
    render(<TelaVideo detalhe={COM_TITULO("Por que clínica perde paciente")} acoes={acoes} legenda="" tituloRoteiro="Por que clínica perde paciente" src={null} />);
    const campo = screen.getByLabelText("Texto da capa") as HTMLInputElement;
    expect(campo.value).toBe("Por que clínica perde paciente");
    expect(screen.getByText(/É o título do roteiro, separado do texto do gancho/)).toBeTruthy();
    expect((screen.getByLabelText("Texto do gancho na tela") as HTMLInputElement).value).toBe(DETALHE.edicao.gancho_tela.texto);
    fireEvent.change(campo, { target: { value: "Retorno de 58% para 81%" } });
    await waitFor(() => expect(ultimoSalvo(acoes).capa.texto).toBe("Retorno de 58% para 81%"));
    expect(ultimoSalvo(acoes).gancho_tela.texto).toBe(DETALHE.edicao.gancho_tela.texto);
    fireEvent.click(screen.getByRole("button", { name: "Usar o título do roteiro" }));
    await waitFor(() => expect(ultimoSalvo(acoes).capa.texto).toBe("Por que clínica perde paciente"));
  });

  it("vazio (vídeo sem roteiro): pede um título curto e sugere o gancho", () => {
    render(<TelaVideo detalhe={COM_TITULO("")} acoes={acoesFalsas()} legenda="" src={null} />);
    expect(screen.getByText("A capa é o que aparece no seu perfil. Escreva um título curto.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Usar o texto do gancho" }));
    expect((screen.getByLabelText("Texto da capa") as HTMLInputElement).value).toBe(DETALHE.edicao.gancho_tela.texto);
  });

  it("título que não cabe nem com a letra menor avisa", () => {
    const longo = "Por que a sua clínica perde tanto paciente depois da primeira consulta e o que fazer";
    expect(linhasDaCapa(longo).cabe).toBe(false);
    render(<TelaVideo detalhe={COM_TITULO(longo)} acoes={acoesFalsas()} legenda="" src={null} />);
    expect(screen.getByText("Não cabe na capa nem com a letra menor. Encurte o título.")).toBeTruthy();
  });

  it("a prévia usa as linhas, a faixa na cor da marca e o tamanho do render", () => {
    render(<CapaPrevia src={null} quadroMs={0} texto="Funciona de verdade?" cor="#7C3AED" />);
    const linhas = [...screen.getByTestId("titulo-da-capa").querySelectorAll("span")];
    const { linhas: esperadas, tamanho } = linhasDaCapa("Funciona de verdade?");
    expect(linhas.map((l) => l.textContent)).toEqual(esperadas);
    const cor = corDaFaixa("#7C3AED");
    expect(linhas[0].style.background).toBe("rgb(124, 58, 237)");
    expect(cor.faixa).toBe("#7C3AED");
    expect(linhas[0].style.fontSize).toBe(`${tamanho * EM_POR_FONTSIZE.Montserrat}cqw`);
  });

  it("o título foge do rosto medido neste quadro; em outro quadro, a posição padrão (layoutDaCapa)", () => {
    const rosto = { quadro_ms: 1000, topo_cabeca: 30, olhos: 42, queixo: 60 };
    const { rerender } = render(<CapaPrevia src={null} quadroMs={1000} texto="Funciona de verdade?" cor="#FFD43B" rosto={rosto} />);
    const esperado = layoutDaCapa("Funciona de verdade?", rosto);
    expect(screen.getByTestId("titulo-da-capa").style.top).toBe(`${esperado.centro_pct}%`);
    rerender(<CapaPrevia src={null} quadroMs={2000} texto="Funciona de verdade?" cor="#FFD43B" rosto={rosto} />);
    expect(screen.getByTestId("titulo-da-capa").style.top).toBe(`${layoutDaCapa("Funciona de verdade?", null).centro_pct}%`);
  });

  it("fator do render vem das fontes da marca (win metrics); fora da tabela, a média", () => {
    expect(emPorFontsize("Montserrat")).toBeCloseTo(0.64, 2);
    expect(emPorFontsize("Fonte Que Não Existe")).toBe(0.68);
  });
});

describe("legenda primeiro (gancho e capa da IA chegam depois)", () => {
  const PROVISORIO = "Seu paciente não some";
  const IA = "Seu paciente não some por acaso";
  const abre = (extra: Record<string, unknown> = {}) =>
    ({
      ...DETALHE,
      video: { ...DETALHE.video, estado: "pronto" as const, mp4_versao: null },
      edicao: { ...DETALHE.edicao, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: PROVISORIO } },
      gancho_pendente: true,
      capa_pendente: false,
      ...extra,
    }) as unknown as typeof DETALHE;
  const campoDoGancho = () => screen.queryByLabelText("Texto do gancho na tela") as HTMLInputElement | null;

  it("abre com a legenda; o gancho provisório não aparece ('Preparando o gancho…') e o da IA entra pelo gancho_ia e é salvo", async () => {
    const acoes = acoesFalsas({ recarregar: vi.fn(async () => abre({ gancho_pendente: false, gancho_ia: { texto: IA } })) });
    render(<TelaVideo detalhe={abre()} acoes={acoes} legenda="" src={null} />);
    expect(screen.getByText("Preparando o gancho…")).toBeTruthy();
    expect(screen.queryByText(PROVISORIO)).toBeNull();
    expect(campoDoGancho()).toBeNull();
    expect(screen.getByText(/Preparando o MP4/)).toBeTruthy();
    await waitFor(() => expect(campoDoGancho()?.value).toBe(IA), { timeout: 5000 });
    await waitFor(() => expect(ultimoSalvo(acoes).gancho_tela.texto).toBe(IA));
  });

  it("o que o founder escreveu fica: a IA não troca", async () => {
    const acoes = acoesFalsas({ recarregar: vi.fn(async () => abre({ gancho_pendente: false, gancho_ia: { texto: IA } })) });
    render(<TelaVideo detalhe={abre()} acoes={acoes} legenda="" src={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Escrever o meu" }));
    fireEvent.change(campoDoGancho()!, { target: { value: "O erro que todo dentista comete" } });
    await waitFor(() => expect(acoes.recarregar).toHaveBeenCalled(), { timeout: 5000 });
    await waitFor(() => expect(ultimoSalvo(acoes).gancho_tela.texto).toBe("O erro que todo dentista comete"));
    expect(campoDoGancho()?.value).toBe("O erro que todo dentista comete");
  });

  it("o servidor aplicou (versão subiu): a tela adota o gancho e a versão nova para o próximo PUT", async () => {
    const aplicada = { ...DETALHE.edicao, versao: 2, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: IA } };
    const acoes = acoesFalsas({ recarregar: vi.fn(async () => abre({ gancho_pendente: false, edicao: aplicada })) });
    render(<TelaVideo detalhe={abre()} acoes={acoes} legenda="" src={null} />);
    await waitFor(() => expect(campoDoGancho()?.value).toBe(IA), { timeout: 5000 });
    fireEvent.change(screen.getByLabelText("Texto da capa"), { target: { value: "Capa nova" } });
    await waitFor(() => expect(ultimoSalvo(acoes)).toMatchObject({ versao: 2, gancho_tela: { texto: IA }, capa: { texto: "Capa nova" } }));
  });

  it("PUT de antes da IA volta mesclado: o gancho da IA entra onde o founder não mexeu, o que ele mudou fica", async () => {
    let salvou = false;
    const acoes = acoesFalsas({
      // Depois do PUT mesclado, o servidor já não tem nada pendente.
      recarregar: vi.fn(async () => abre({ gancho_pendente: !salvou, edicao: { ...DETALHE.edicao, versao: 3, gancho_tela: { ...DETALHE.edicao.gancho_tela, texto: IA } } })),
      salvar: vi.fn(async (e: EdicaoVideo) => {
        salvou = true;
        return { edicao: { ...e, versao: 3, gancho_tela: { ...e.gancho_tela, texto: IA } }, transcricao: DETALHE.transcricao, duracao_final_s: 30 };
      }),
    });
    render(<TelaVideo detalhe={abre()} acoes={acoes} legenda="" src={null} />);
    fireEvent.change(screen.getByLabelText("Texto da capa"), { target: { value: "Minha capa" } });
    await waitFor(() => expect(acoes.salvar).toHaveBeenCalled());
    await waitFor(() => expect(campoDoGancho()?.value).toBe(IA), { timeout: 5000 });
    expect((screen.getByLabelText("Texto da capa") as HTMLInputElement).value).toBe("Minha capa");
  });
});

describe("vídeo desligado (deploy com o vídeo escondido)", () => {
  it("sem NEXT_PUBLIC_VIDEO_ENABLED, o cartão aprovado não mostra nada do vídeo e o 'Já postei' volta como antes", async () => {
    vi.stubEnv("NEXT_PUBLIC_VIDEO_ENABLED", "");
    const r: RoteiroVideo = { id: "r-off", titulo: "T", rede: "instagram", duracao_seg: 30, gancho: "G", cenas: [{ fala: "Fala" }], chamada_final: "", legenda: "" };
    render(<RoteiroCard roteiro={r} indice={0} decisao="aprovado" onDecidir={() => {}} onEdicao={() => {}} podeAjustar analiseId="a1" onResultado={() => {}} />);
    expect(screen.queryByRole("region", { name: "Seu vídeo" })).toBeNull();
    expect(screen.queryByRole("button", { name: /enviar o vídeo/i })).toBeNull();
    expect(screen.queryByText(/Reels/)).toBeNull();
    expect(screen.getByRole("button", { name: "Já postei" })).toBeTruthy();
    // Nem pergunta ao servidor pelos vídeos.
    expect(envio.listar).not.toHaveBeenCalled();
    // O que é do roteiro (ler e copiar) continua.
    expect(screen.getByRole("button", { name: "Ler em tela cheia" })).toBeTruthy();
  });
});
