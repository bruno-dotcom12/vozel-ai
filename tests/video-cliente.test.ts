// @vitest-environment jsdom
// Envio do vídeo pelo navegador: tipo e limites do arquivo, partes direto para o R2 (progresso, retomar, queda de
// rede, link vencido, cancelar) e a linha do tempo da prévia (cortes, aparar, legenda com correções).
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ErroEnvio,
  enviarPartes,
  enviarVideo,
  envioPendente,
  foiCancelado,
  ajustarVideo,
  problemaDoArquivo,
  reagendarPublicacao,
  salvarEdicao,
  tipoDoArquivo,
  type PutParte,
} from "@/lib/client/video";
import type { EnvioPartes, Transcricao } from "@/lib/video/contrato";
import { blocoNoInstante, instanteTocavel, palavrasDaLegenda, paraFinal, paraOriginal } from "@/components/estudio/video/linha-do-tempo";
import { blocosDaLegenda, palavrasFinais } from "@/lib/video/legenda";
import { EDICAO_EXEMPLO, TRANSCRICAO_EXEMPLO } from "@/components/estudio/video/exemplo";
import { NAO_DA, ajusteDeExemplo } from "@/components/estudio/video/exemplo-ajuste";

const MB = 1024 * 1024;

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("arquivo", () => {
  it("reconhece o vídeo do celular pelo tipo ou pela extensão", () => {
    expect(tipoDoArquivo({ name: "IMG_4821.MOV", type: "" })).toBe("video/quicktime");
    expect(tipoDoArquivo({ name: "video.mp4", type: "video/mp4" })).toBe("video/mp4");
    expect(tipoDoArquivo({ name: "sem-extensao", type: "video/quicktime" })).toBe("video/quicktime");
    expect(tipoDoArquivo({ name: "foto.heic", type: "image/heic" })).toBeNull();
  });

  it("explica o limite de 500 MB e 10 min com a saída", () => {
    expect(problemaDoArquivo({ name: "a.mov", type: "", size: 612 * MB }, null)).toMatch(/612 MB e o limite é 500 MB/);
    expect(problemaDoArquivo({ name: "a.mov", type: "", size: 20 * MB }, 700)).toMatch(/12 min e o limite é 10 min/);
    expect(problemaDoArquivo({ name: "a.png", type: "image/png", size: 20 * MB }, null)).toMatch(/mp4 ou mov/);
    expect(problemaDoArquivo({ name: "a.mov", type: "", size: 20 * MB }, 45)).toBeNull();
  });
});

function partes(total: number, tamanho: number, enviadas: number[] = []): EnvioPartes {
  const n = Math.ceil(total / tamanho);
  return {
    upload_id: "u1",
    tamanho_parte: tamanho,
    total_partes: n,
    partes: Array.from({ length: n }, (_, i) => i + 1)
      .filter((k) => !enviadas.includes(k))
      .map((numero) => ({ numero, url: `https://r2.test/p${numero}` })),
    enviadas,
    expira_em: "2026-10-01T00:00:00Z",
  };
}

describe("envio das partes", () => {
  it("manda só as partes que faltam, cada uma com o pedaço certo, e o progresso chega ao total", async () => {
    const arquivo = new Blob(["x".repeat(35)]);
    const recebidas: [string, number][] = [];
    const put: PutParte = async (url, pedaco, onBytes) => {
      onBytes(pedaco.size / 2);
      recebidas.push([url, pedaco.size]);
      onBytes(pedaco.size);
    };
    const progresso: number[] = [];
    await enviarPartes(arquivo, partes(35, 10, [1]), { signal: new AbortController().signal, onProgresso: (b) => progresso.push(b), put });
    expect(recebidas.sort()).toEqual([
      ["https://r2.test/p2", 10],
      ["https://r2.test/p3", 10],
      ["https://r2.test/p4", 5],
    ]);
    expect(progresso[0]).toBe(10);
    expect(progresso.at(-1)).toBe(35);
    expect(progresso.every((b, i) => i === 0 || b >= 0)).toBe(true);
  });

  it("queda de rede tenta a mesma parte de novo; link vencido sobe para pedir links novos", async () => {
    const arquivo = new Blob(["x".repeat(10)]);
    let tentativas = 0;
    const instavel: PutParte = async () => {
      tentativas += 1;
      if (tentativas < 3) throw new ErroEnvio("sem_rede");
    };
    await enviarPartes(arquivo, partes(10, 10), { signal: new AbortController().signal, onProgresso: () => {}, put: instavel, esperaMs: 1 });
    expect(tentativas).toBe(3);

    const vencido: PutParte = async () => {
      throw new ErroEnvio("link_vencido");
    };
    await expect(enviarPartes(arquivo, partes(10, 10), { signal: new AbortController().signal, onProgresso: () => {}, put: vencido })).rejects.toMatchObject({
      codigo: "link_vencido",
    });
  });

  it("cancelar para o envio", async () => {
    const c = new AbortController();
    c.abort();
    const erro = await enviarPartes(new Blob(["x".repeat(20)]), partes(20, 10), { signal: c.signal, onProgresso: () => {}, put: async () => {} }).catch((e) => e);
    expect(foiCancelado(erro)).toBe(true);
  });
});

describe("envio completo", () => {
  const video = { id: "v1", estado: "enviando" };

  function servidor() {
    const pedidos: { url: string; method: string; corpo: unknown }[] = [];
    const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      pedidos.push({ url, method, corpo: init?.body ? JSON.parse(String(init.body)) : null });
      const r = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });
      if (url === "/api/conta/videos/envio") return r({ video, envio: partes(25, 10) });
      if (url === "/api/conta/videos/v1/envio") return r(partes(25, 10, [1]));
      if (url === "/api/conta/videos/v1/pronto") return r({ video: { ...video, estado: "transcrevendo" } });
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchFalso);
    return pedidos;
  }

  const arquivo = () => new File(["x".repeat(25)], "IMG_1.MOV", { type: "", lastModified: 1 });
  const meta = { duracao_s: 40, largura: 1080, altura: 1920 };

  it("pede os links com os dados do arquivo, manda as partes e avisa o servidor", async () => {
    const pedidos = servidor();
    const put = vi.fn<PutParte>(async () => {});
    const ids: string[] = [];
    const v = await enviarVideo(arquivo(), { signal: new AbortController().signal, onProgresso: () => {}, onId: (id) => ids.push(id), metadados: meta, put, roteiro_id: "r1" });
    expect(v.estado).toBe("transcrevendo");
    expect(ids).toEqual(["v1"]);
    expect(pedidos[0].corpo).toMatchObject({ nome: "IMG_1.MOV", bytes: 25, tipo: "video/quicktime", duracao_s: 40, roteiro_id: "r1" });
    expect(put).toHaveBeenCalledTimes(3);
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/conta/videos/v1/pronto", method: "POST" });
    expect(envioPendente(arquivo())).toBeNull();
  });

  it("o mesmo arquivo depois de uma queda continua de onde parou (sem pedir envio novo)", async () => {
    const pedidos = servidor();
    const falha = vi.fn<PutParte>(async (url) => {
      if (url.endsWith("p2")) throw new ErroEnvio("recusado");
    });
    await expect(enviarVideo(arquivo(), { signal: new AbortController().signal, onProgresso: () => {}, metadados: meta, put: falha })).rejects.toBeInstanceOf(ErroEnvio);
    expect(envioPendente(arquivo())).toBe("v1");

    const put = vi.fn<PutParte>(async () => {});
    await enviarVideo(arquivo(), { signal: new AbortController().signal, onProgresso: () => {}, metadados: meta, put });
    expect(pedidos.filter((p) => p.url === "/api/conta/videos/envio")).toHaveLength(1);
    expect(pedidos.some((p) => p.url === "/api/conta/videos/v1/envio")).toBe(true);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it("link vencido no meio: pede links novos uma vez e termina", async () => {
    const pedidos = servidor();
    let primeira = true;
    const put = vi.fn<PutParte>(async () => {
      if (primeira) {
        primeira = false;
        throw new ErroEnvio("link_vencido");
      }
    });
    await enviarVideo(arquivo(), { signal: new AbortController().signal, onProgresso: () => {}, metadados: meta, put });
    expect(pedidos.some((p) => p.url === "/api/conta/videos/v1/envio")).toBe(true);
    expect(pedidos.at(-1)?.url).toBe("/api/conta/videos/v1/pronto");
  });

  it("arquivo acima do limite nem chega ao servidor", async () => {
    const pedidos = servidor();
    const grande = arquivo();
    Object.defineProperty(grande, "size", { value: 501 * MB });
    await expect(enviarVideo(grande, { signal: new AbortController().signal, onProgresso: () => {}, metadados: meta })).rejects.toThrow(/500 MB/);
    expect(pedidos).toHaveLength(0);
  });
});

describe("edição", () => {
  it("o PUT leva a edição inteira no corpo, como a rota valida", async () => {
    const fetchFalso = vi.fn(async () => new Response(JSON.stringify({ edicao: EDICAO_EXEMPLO }), { status: 200 }));
    vi.stubGlobal("fetch", fetchFalso);
    await salvarEdicao("v1", EDICAO_EXEMPLO);
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/conta/videos/v1/edicao");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual(EDICAO_EXEMPLO);
  });
});

describe("linha do tempo da prévia", () => {
  const trechos = [
    { ini_ms: 1000, fim_ms: 3000 },
    { ini_ms: 5000, fim_ms: 6000 },
  ];

  it("converte o tempo do original para o vídeo final e pula os cortes", () => {
    expect(paraFinal(trechos, 1500)).toBe(500);
    expect(paraFinal(trechos, 4000)).toBe(2000);
    expect(paraFinal(trechos, 5500)).toBe(2500);
    expect(paraOriginal(trechos, 2500)).toBe(5500);
    expect(instanteTocavel(trechos, 0)).toBe(1000);
    expect(instanteTocavel(trechos, 3500)).toBe(5000);
    expect(instanteTocavel(trechos, 6000)).toBeNull();
  });

  const transcricao: Transcricao = {
    provedor: "whisper-1",
    idioma: "pt",
    texto: "",
    palavras: [
      { texto: "oi", ini_ms: 100, fim_ms: 400 },
      { texto: "seu", ini_ms: 1100, fim_ms: 1300 },
      { texto: "paciente", ini_ms: 1350, fim_ms: 1700 },
      { texto: "some.", ini_ms: 1750, fim_ms: 2000 },
      { texto: "odonto", ini_ms: 2100, fim_ms: 2400, confianca: 0.3 },
      { texto: "vida", ini_ms: 2450, fim_ms: 2800, confianca: 0.3 },
    ],
  };
  const edicao = { trechos, aparar: { inicio_ms: 0, fim_ms: 10_000 }, legenda: { ...EDICAO_EXEMPLO.legenda, correcoes: [{ indice: 5, texto: "Vita" }, { indice: 2, texto: "" }] } };

  it("legenda sem as palavras cortadas, com a correção e sem a palavra apagada", () => {
    const palavras = palavrasDaLegenda(transcricao, edicao);
    expect(palavras.map((p) => p.texto)).toEqual(["seu", "some.", "odonto", "Vita"]);
    expect(palavras.find((p) => p.texto === "odonto")?.duvida).toBe(true);
    expect(palavras.find((p) => p.texto === "Vita")).toMatchObject({ corrigida: true, duvida: false });
  });

  it("a prévia usa os blocos do render (tempo final) e acende a palavra falada", () => {
    const blocos = blocosDaLegenda(palavrasFinais(edicao, transcricao), "destaque", 3);
    expect(blocos.map((b) => b.palavras.map((p) => p.texto).join(" "))).toEqual(["seu some.", "odonto Vita"]);
    // "some." começa em 1750 no original = 750 no final.
    expect(blocoNoInstante(blocos, 800)).toMatchObject({ falada: 1 });
    expect(blocoNoInstante(blocos, paraFinal(trechos, 2500))?.bloco.palavras[1].texto).toBe("Vita");
    expect(blocoNoInstante(blocos, 5000)).toBeNull();
  });

  it("o exemplo começa no gancho e a edição automática tirou o 'oi, pessoal'", () => {
    const palavras = palavrasDaLegenda(TRANSCRICAO_EXEMPLO, EDICAO_EXEMPLO);
    expect(palavras[0].texto).toBe("Seu");
    expect(palavras.some((p) => p.texto.startsWith("Éé"))).toBe(false);
  });
});

describe("pedir ajuste do exemplo (mesmo aplicarOperacoes do servidor)", () => {
  it("vários pedidos numa frase viram várias operações validadas, com resumo", () => {
    const r = ajusteDeExemplo("gancho: 3 erros de quem abre MEI", EDICAO_EXEMPLO, TRANSCRICAO_EXEMPLO);
    expect(r.operacoes).toEqual([{ tipo: "gancho", texto: "3 erros de quem abre MEI" }]);
    expect(r.edicao.gancho_tela.texto).toBe("3 erros de quem abre MEI");
    expect(r.resumo.length).toBeGreaterThan(0);
    const d = ajusteDeExemplo("legenda caixa com 2 palavras", EDICAO_EXEMPLO, TRANSCRICAO_EXEMPLO);
    expect(d.operacoes.map((o) => o.tipo)).toEqual(["legenda_estilo", "palavras_por_bloco"]);
    expect(d.edicao.versao).toBe(EDICAO_EXEMPLO.versao);
  });

  it("zoom e música: 'ainda não dá', sem operação e sem mudar a edição", () => {
    const r = ajusteDeExemplo("põe uma música de fundo", EDICAO_EXEMPLO, TRANSCRICAO_EXEMPLO);
    expect(r).toMatchObject({ operacoes: [], nao_da: NAO_DA });
    expect(r.edicao).toBe(EDICAO_EXEMPLO);
  });
});

describe("POST /ajuste", () => {
  it("texto vai como { texto, versao }; a opção tocada vai como { escolha, versao }", async () => {
    const fetchFalso = vi.fn(async () => new Response(JSON.stringify({ operacoes: [], resumo: [], edicao: EDICAO_EXEMPLO }), { status: 200 }));
    vi.stubGlobal("fetch", fetchFalso);
    await ajustarVideo("v1", { texto: "  legenda amarela " }, 3);
    await ajustarVideo("v1", { escolha: { pedido: "corta a parte do preço", pergunta: { texto: "Qual parte?", opcoes: ["“a”", "As duas"] }, opcao: "As duas" } }, 3);
    const corpos = fetchFalso.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)));
    expect(corpos[0]).toEqual({ texto: "legenda amarela", versao: 3 });
    expect(corpos[1]).toEqual({ escolha: { pedido: "corta a parte do preço", pergunta: { texto: "Qual parte?", opcoes: ["“a”", "As duas"] }, opcao: "As duas" }, versao: 3 });
  });
});

describe("mudar horário do Reels", () => {
  it("PATCH /api/conta/publicacoes/{id} com { quando } e devolve a publicação", async () => {
    const pub = { id: "p1", estado: "agendado", agendado_para: "2026-10-03T21:00:00.000Z" };
    const fetchFalso = vi.fn(async () => new Response(JSON.stringify({ publicacao: pub }), { status: 200 }));
    vi.stubGlobal("fetch", fetchFalso);
    expect(await reagendarPublicacao("p1", "2026-10-03T21:00:00.000Z")).toEqual(pub);
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect([url, init.method, JSON.parse(String(init.body))]).toEqual(["/api/conta/publicacoes/p1", "PATCH", { quando: "2026-10-03T21:00:00.000Z" }]);
  });
});
