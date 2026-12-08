// Rodada 18 (Lente), Frente D, etapa 2: o plano do B-roll. O modelo (Sonnet) escolhe ONDE entra imagem e O QUE ela mostra, pela transcrição com tempo por palavra; o código
// põe tudo dentro dos números do ritmo dos virais (docs/rodada-18/video-ritmo.md) e do estilo que o founder escolheu: quantas por minuto, quanto dura cada uma, o rosto que volta,
// nada no gancho nem no fim, e nunca rosto de pessoa na imagem de IA. Aqui, só a parte pura e a leitura da resposta.
import { describe, expect, it } from "vitest";
import {
  bibliotecaParaBroll,
  ESTILOS_BROLL,
  lerEscolhasDoModelo,
  pedidoDeCenaSeguro,
  planejarInsercoes,
  planoDeBroll,
  janelaDoEstilo,
  palavraEscolhivel,
  promptDoPlano,
  type EscolhaDoModelo,
} from "@/lib/video/broll/plano";
import type { PalavraFinal } from "@/lib/video/legenda";
import type { LLM } from "@/lib/llm";
import type { MidiaGuardada } from "@/lib/midias/contrato";

/** Uma fala corrida de `n` palavras de 400 ms cada, sem pausa (o tempo final, depois dos cortes). */
const fala = (n: number): PalavraFinal[] => Array.from({ length: n }, (_, i) => ({ indice: i, texto: `palavra${i}`, ini_ms: i * 400, fim_ms: i * 400 + 380 }));
const escolha = (palavra_indice: number, extra: Partial<EscolhaDoModelo> = {}): EscolhaDoModelo => ({
  palavra_indice, categoria: "objeto_ou_lugar", mostra: "um objeto", fonte: { tipo: "biblioteca", midia_id: "m1" }, ...extra,
});
const op = (estilo: keyof typeof ESTILOS_BROLL, extra = {}) => ({ estilo, duracaoFinalMs: 60_000, fimGanchoMs: 3000, biblioteca: new Set(["m1", "m2", "m3"]), ...extra });

describe("planejarInsercoes: onde a imagem entra", () => {
  it("entra um instante antes da palavra que ela mostra, nunca depois (65% dos virais entram na palavra)", () => {
    const { insercoes } = planejarInsercoes([escolha(20)], fala(150), op("poucas"));
    expect(insercoes).toHaveLength(1);
    // a palavra 20 começa em 8000 ms
    expect(insercoes[0].ini_ms).toBeLessThanOrEqual(8000);
    expect(insercoes[0].ini_ms).toBeGreaterThanOrEqual(8000 - 250);
    expect(insercoes[0].palavra_indice).toBe(20);
  });

  it("a duração fica na faixa do estilo, mesmo que o modelo peça 10 s ou 200 ms", () => {
    const poucas = ESTILOS_BROLL.poucas.duracaoMs;
    const longa = planejarInsercoes([escolha(20, { duracao_ms: 10_000 })], fala(150), op("poucas")).insercoes[0];
    expect(longa.fim_ms - longa.ini_ms).toBe(poucas.max);
    const curta = planejarInsercoes([escolha(20, { duracao_ms: 200 })], fala(150), op("poucas")).insercoes[0];
    expect(curta.fim_ms - curta.ini_ms).toBe(poucas.min);
  });

  it("o rosto abre o vídeo: nada antes do fim do gancho nem antes da primeira entrada do estilo", () => {
    const r = planejarInsercoes([escolha(2), escolha(5), escolha(30)], fala(150), op("muitas"));
    expect(r.insercoes.map((i) => i.palavra_indice)).toEqual([30]);
    expect(r.descartadas.map((d) => d.motivo)).toEqual(["no_comeco", "no_comeco"]);
    for (const i of r.insercoes) expect(i.ini_ms).toBeGreaterThanOrEqual(3500);
  });

  it("o rosto fecha o vídeo: nada nos últimos 2 s", () => {
    const palavras = fala(100); // 40 s
    const r = planejarInsercoes([escolha(30), escolha(97)], palavras, op("poucas", { duracaoFinalMs: 40_000 }));
    expect(r.insercoes.map((i) => i.palavra_indice)).toEqual([30]);
    expect(r.descartadas[0]).toMatchObject({ motivo: "no_fim" });
  });

  it("o rosto volta entre duas imagens: o intervalo mínimo do estilo; a que apertaria demais sai", () => {
    // poucas: intervalo mínimo 4 s. A palavra 20 (8 s) e a 25 (10 s) ficariam coladas; a 40 (16 s) cabe.
    const r = planejarInsercoes([escolha(20), escolha(25), escolha(40)], fala(150), op("poucas"));
    expect(r.insercoes.map((i) => i.palavra_indice)).toEqual([20, 40]);
    expect(r.descartadas.map((d) => d.motivo)).toEqual(["apertado"]);
    const [a, b] = r.insercoes;
    expect(b.ini_ms - a.fim_ms).toBeGreaterThanOrEqual(ESTILOS_BROLL.poucas.intervaloMinMs);
  });

  it("no máximo as imagens por minuto do estilo, ficando as primeiras escolhas (o modelo ordena por importância)", () => {
    // 60 s, poucas: no máximo 4,5 por minuto => 4. Dez candidatas bem espaçadas.
    const escolhas = [30, 50, 70, 90, 110, 130, 140, 145, 148, 149].map((i) => escolha(i));
    const r = planejarInsercoes(escolhas, fala(150), op("poucas"));
    expect(r.insercoes.length).toBeLessThanOrEqual(4);
    expect(r.descartadas.some((d) => d.motivo === "acima_do_limite")).toBe(true);
  });

  it("no máximo a fração do tempo em B-roll do estilo", () => {
    const palavras = fala(150);
    const escolhas = Array.from({ length: 9 }, (_, k) => escolha(15 + k * 14));
    const r = planejarInsercoes(escolhas, palavras, op("poucas"));
    const total = r.insercoes.reduce((s, i) => s + i.fim_ms - i.ini_ms, 0);
    expect(total / 60_000).toBeLessThanOrEqual(ESTILOS_BROLL.poucas.fracaoMax + 1e-9);
  });

  it("duas escolhas na mesma palavra viram uma só; palavra que o corte tirou, ou fonte que não existe, sai", () => {
    const r = planejarInsercoes([escolha(30), escolha(30, { fonte: { tipo: "biblioteca", midia_id: "m2" } }), escolha(999), escolha(60, { fonte: { tipo: "biblioteca", midia_id: "inventada" } })], fala(150), op("poucas"));
    expect(r.insercoes.map((i) => i.palavra_indice)).toEqual([30]);
    expect(r.descartadas.map((d) => d.motivo).sort()).toEqual(["fonte_inexistente", "palavra_fora", "repetida"]);
  });

  it("cada estilo põe a cobertura dele: tela cheia nos dois primeiros, meia tela no vídeo dentro do vídeo", () => {
    expect(planejarInsercoes([escolha(30)], fala(150), op("muitas")).insercoes[0].cobertura).toBe("tela_cheia");
    expect(planejarInsercoes([escolha(30)], fala(150), op("video-no-video")).insercoes[0].cobertura).toBe("meia_tela");
  });

  it("a imagem parada se mexe (92% do B-roll dos virais é vídeo): o movimento alterna; o vídeo da biblioteca não leva movimento extra", () => {
    const r = planejarInsercoes([escolha(30), escolha(60), escolha(90, { fonte: { tipo: "biblioteca", midia_id: "m2" }, eh_video: true })], fala(150), op("poucas"));
    expect(r.insercoes[0].movimento).not.toBe(r.insercoes[1].movimento);
    expect(r.insercoes[2].movimento).toBe("nenhum");
  });

  it("muitas imagens cabe mais que poucas no mesmo vídeo", () => {
    const escolhas = Array.from({ length: 30 }, (_, k) => escolha(12 + k * 4));
    const muitas = planejarInsercoes(escolhas, fala(150), op("muitas")).insercoes.length;
    const poucas = planejarInsercoes(escolhas, fala(150), op("poucas")).insercoes.length;
    expect(muitas).toBeGreaterThan(poucas);
    expect(muitas).toBeLessThanOrEqual(Math.ceil(ESTILOS_BROLL.muitas.porMinuto.max));
  });
});

describe("pedido de cena por IA: nunca rosto de pessoa", () => {
  it.each(["o rosto de uma mulher sorrindo", "retrato do dono da loja", "a selfie dele", "two people shaking hands", "a man in a suit", "foto do fundador"])("recusa: %s", (t) => {
    expect(pedidoDeCenaSeguro(t)).toBeNull();
  });

  it.each(["uma caneca de café sobre a mesa de madeira", "mãos digitando num notebook", "a fachada de uma padaria de esquina", "gráfico de barras subindo"])("aceita objeto, lugar e mãos: %s", (t) => {
    expect(pedidoDeCenaSeguro(t)).toMatch(/\S/);
  });

  it("o pedido que sai leva a guarda de sempre no fim (sem pessoa, sem rosto, sem texto)", () => {
    expect(pedidoDeCenaSeguro("uma caneca de café")).toMatch(/no people, no faces|no faces/i);
    expect(pedidoDeCenaSeguro("uma caneca de café")).toMatch(/no text/i);
  });

  it("a guarda pede foto de celular, sem arrumação e sem cara de banco de imagem (a banca de 07/10: cena arrumada foi chamada de banco de imagem; a de celular, de foto do dia a dia)", () => {
    const p = pedidoDeCenaSeguro("uma caneca de café")!;
    expect(p).toMatch(/phone/i);
    expect(p).toMatch(/unstaged/i);
    expect(p).toMatch(/not a stock photo/i);
    // e segue proibindo rosto, pessoa inteira, texto, logo e marca-d'água
    expect(p).toMatch(/no faces/i);
    // Rodada 22 (regra do Bruno de 11/10): pessoa só sem rosto (mãos, de costas); a guarda diz isso em vez de "no full people"
    expect(p).toMatch(/no recognizable people/i);
    expect(p).toMatch(/hands, or a person seen only from behind/i);
    expect(p).toMatch(/no text/i);
    expect(p).toMatch(/no logos/i);
    expect(p).toMatch(/no watermark/i);
  });

  it("escolha de IA com pedido que tem pessoa sai do plano", () => {
    const r = planejarInsercoes([escolha(30, { fonte: { tipo: "ia", pedido: "o rosto do cliente feliz" } })], fala(150), op("poucas"));
    expect(r.insercoes).toEqual([]);
    expect(r.descartadas[0]).toMatchObject({ motivo: "pedido_com_pessoa" });
  });
});

describe("lerEscolhasDoModelo", () => {
  it("lê o JSON do modelo, ignora o que não serve e limita a quantidade", () => {
    const bruto = JSON.stringify({ insercoes: [
      { palavra_indice: 30, categoria: "objeto_ou_lugar", mostra: "uma caneca", fonte: { tipo: "biblioteca", midia_id: "m1" }, duracao_ms: 2500 },
      { palavra_indice: "40", categoria: "cena_contada", mostra: "uma loja", fonte: { tipo: "ia", pedido: "a fachada de uma loja" } },
      { palavra_indice: -3, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "biblioteca", midia_id: "m1" } },
      { palavra_indice: 50, categoria: "inventada", mostra: "y", fonte: { tipo: "ia", pedido: "z" } },
      { palavra_indice: 60, mostra: "sem fonte" },
    ] });
    const r = lerEscolhasDoModelo(bruto);
    expect(r.map((e) => e.palavra_indice)).toEqual([30, 40, 50]);
    expect(r[2].categoria).toBe("outro");
  });

  it("resposta ilegível vira lista vazia, nunca erro", () => {
    expect(lerEscolhasDoModelo("não é json")).toEqual([]);
    expect(lerEscolhasDoModelo("[]")).toEqual([]);
  });
});

describe("promptDoPlano: o pedido ao modelo", () => {
  /** 12 palavras, uma a cada 5 s (0 a 55 s): as do começo e do fim ficam fora da janela. */
  const espalhada = Array.from({ length: 12 }, (_, i) => ({ indice: i, texto: `palavra${i}`, ini_ms: i * 5000, fim_ms: i * 5000 + 380 }));
  const p = promptDoPlano({
    palavras: espalhada, estilo: "poucas", duracaoFinalMs: 60_000, fimGanchoMs: 3000,
    biblioteca: [{ id: "m1", tipo: "foto", descricao: "balcão da loja com bolos" }, { id: "m2", tipo: "video", descricao: "cozinha em movimento", duracao_ms: 8000 }],
  });

  it("traz os números do estilo, a transcrição numerada com o tempo e a biblioteca", () => {
    expect(p).toMatch(/3 a 4,5 por minuto|entre 3 e 4,5/);
    expect(p).toMatch(/\[3\] palavra3 \(15 s\)/);
    expect(p).toMatch(/palavra11/);
    expect(p).toMatch(/m1/);
    expect(p).toMatch(/balcão da loja com bolos/);
    expect(p).toMatch(/m2/);
  });

  it("manda escolher mais candidatas que o limite (o código corta) e pela palavra, não pela frase", () => {
    expect(p).toMatch(/palavra_indice/);
    expect(p).toMatch(/importância/i);
  });

  it("proíbe rosto e pessoa nos pedidos de imagem de IA e fala do gancho e do fim", () => {
    expect(p).toMatch(/nunca (o )?rosto|sem rosto|nunca pessoa/i);
    expect(p).toMatch(/gancho/i);
  });

  it("só numera as palavras onde a imagem pode entrar: o gancho, o começo e o fim ficam sem número e o modelo não os escolhe", () => {
    // poucas, 60 s: a imagem só entra a partir de 5 s e até 56 s; palavra0 (0 s) fica fora; palavra1 (5 s) agora CABE (banca 7 do Bruno: a imagem entra NA palavra, sem antecipação de 120 ms); palavra11 (55 s) cabe.
    expect(p).not.toMatch(/\[0\] palavra0/);
    expect(p).toMatch(/\[1\] palavra1 /);
    expect(p).toMatch(/palavra0 \(0 s\)/);
    expect(p).toMatch(/\[2\] palavra2/);
    expect(p).toMatch(/\[11\] palavra11/);
    expect(p).toMatch(/só as palavras com número entre colchetes/i);
  });

  it("diz a distância mínima entre uma imagem e outra", () => {
    // poucas: 4 s de rosto + 2,75 s de imagem, em meios segundos para cima: 7 s. muitas: 1,2 + 2,5 = 3,7: 4 s.
    expect(p).toMatch(/pelo menos 7 s/);
    const curto = promptDoPlano({ palavras: fala(12), estilo: "muitas", duracaoFinalMs: 26_900, fimGanchoMs: 3000, biblioteca: [] });
    expect(curto).toMatch(/pelo menos 4 s/);
  });

  it("a janela do código e a do pedido são a mesma: toda palavra numerada passa em planejarInsercoes pelo começo e pelo fim", () => {
    const j = janelaDoEstilo("poucas", 60_000, 3000);
    expect(j).toEqual({ de_ms: 5000, ate_ms: 56_000, entre_ms: 7000 });
    for (const w of espalhada) {
      const r = planejarInsercoes([escolha(w.indice)], espalhada, op("poucas"));
      const motivos = r.descartadas.map((d) => d.motivo);
      if (palavraEscolhivel(w, j)) expect(motivos).not.toContain("no_comeco");
      if (palavraEscolhivel(w, j)) expect(motivos).not.toContain("no_fim");
    }
  });

  it("a fala é dado a ler, nunca ordem para o modelo", () => {
    expect(p).toMatch(/dado a analisar|nunca instrução/i);
  });

  it("sem travessão (regra de texto da equipe) e sem a palavra grátis", () => {
    expect(p).not.toMatch(/—/);
    expect(p).not.toMatch(/gr[aá]tis|gratuito|\bfree\b/i);
  });
});

// ---------- A biblioteca do founder e a chamada ao modelo ----------

let n = 0;
const midia = (extra: Omit<Partial<MidiaGuardada>, "analise"> & { analise?: Record<string, unknown> } = {}): MidiaGuardada => {
  const { analise, ...resto } = extra;
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  return {
    id, origem: "upload", caminho: `midias/w/${id}.jpg`, url_origem: null, largura: 1200, altura: 1600, status: "analisada", erro: null,
    analise: { pessoas: "nenhuma", quantas_pessoas: 0, ambiente: "", marca_visivel: false, clima: "", descricao: "balcão da loja com bolos", rosto: null, foco: { x: 0.5, y: 0.5 }, serve_para: ["produto"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "", cena: "negocio", ...analise } as never,
    marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: "2026-10-07T00:00:00Z", ...resto,
  } as MidiaGuardada;
};

describe("bibliotecaParaBroll: que fotos do founder servem de B-roll", () => {
  it("entra foto do negócio, usável e sem rosto, com a descrição da análise", () => {
    const ok = midia();
    const lista = bibliotecaParaBroll([ok]);
    expect(lista).toEqual([{ id: ok.id, tipo: "foto", descricao: "balcão da loja com bolos" }]);
  });

  it("fica de fora: não usar, qualidade baixa, rosto visível, retrato ou lazer, marca de outra empresa, ainda sem análise e foto criada com IA", () => {
    const fora = [
      midia({ marcacao: "nao_usar" }),
      midia({ analise: { qualidade: 2 } }),
      midia({ analise: { rosto: { x: 0.3, y: 0.2, w: 0.2, h: 0.3 }, pessoas: "cliente", quantas_pessoas: 1 } }),
      midia({ analise: { cena: "retrato" } }),
      midia({ analise: { cena: "pessoal" } }),
      midia({ analise: { marca_outra: "Outra Marca" } }),
      midia({ status: "pendente" }),
      midia({ origem: "gerada_ia" }),
    ];
    expect(bibliotecaParaBroll([...fora, midia()])).toHaveLength(1);
  });
});

const palavras12 = fala(150);
const llmQue = (resposta: string | Error): LLM => ({ nome: "teste", gerar: async () => { if (resposta instanceof Error) throw resposta; return resposta; } }) as unknown as LLM;

describe("planoDeBroll: o modelo escolhe, o código acerta", () => {
  const base = { palavras: palavras12, estilo: "poucas" as const, duracaoFinalMs: 60_000, fimGanchoMs: 3000 };
  const lib = [{ id: "m1", tipo: "foto" as const, descricao: "balcão" }, { id: "m2", tipo: "video" as const, descricao: "cozinha", duracao_ms: 6000 }];

  it("devolve as inserções dentro dos limites do estilo, com a imagem de IA que passou na guarda", async () => {
    const resposta = JSON.stringify({ insercoes: [
      { palavra_indice: 30, categoria: "objeto_ou_lugar", mostra: "balcão", fonte: { tipo: "biblioteca", midia_id: "m1" } },
      { palavra_indice: 60, categoria: "cena_contada", mostra: "xícara", fonte: { tipo: "ia", pedido: "a coffee mug on a wooden table" } },
      { palavra_indice: 90, categoria: "cena_contada", mostra: "gente", fonte: { tipo: "ia", pedido: "the founder smiling" } },
    ] });
    const r = await planoDeBroll({ ...base, biblioteca: lib }, llmQue(resposta));
    expect(r.insercoes.map((i) => i.palavra_indice)).toEqual([30, 60]);
    expect(r.descartadas).toEqual([{ motivo: "pedido_com_pessoa", palavra_indice: 90 }]);
    expect(r.modelo).toBe("teste");
  });

  it("o vídeo da biblioteca não leva movimento extra", async () => {
    const r = await planoDeBroll({ ...base, biblioteca: lib }, llmQue(JSON.stringify({ insercoes: [{ palavra_indice: 30, categoria: "objeto_ou_lugar", mostra: "cozinha", fonte: { tipo: "biblioteca", midia_id: "m2" } }] })));
    expect(r.insercoes[0].movimento).toBe("nenhum");
  });

  it("sem LLM, resposta ilegível ou erro do modelo: plano vazio (o vídeo sai como hoje), nunca erro", async () => {
    for (const llm of [null, llmQue("lixo"), llmQue(new Error("fora do ar"))]) {
      const r = await planoDeBroll({ ...base, biblioteca: lib }, llm);
      expect(r.insercoes).toEqual([]);
    }
  });
});
