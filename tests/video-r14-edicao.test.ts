// Rodada 14B: estilos de edição (5 eixos), ritmo, punch-in, amostra de 10 s, gancho com a letra do viral e os pedidos
// de ajuste desses eixos.
import { describe, expect, it } from "vitest";

import type { DnaVisual, VideoLido } from "@/lib/radar/dna-contrato";
import { aplicarOperacoes } from "@/lib/video/ajuste";
import { operacoesDoModelo } from "@/lib/video/ajuste-ia";
import { edicaoVideoSchema, type EdicaoVideo, type Palavra, type Transcricao } from "@/lib/video/contrato";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { escolherEstiloEdicao, ganchoDoViral, PRESETS_EDICAO, presetDoVideo } from "@/lib/video/estilos-edicao";
import { indiceDoGrifo, visualDoGancho, VISUAL_GANCHO } from "@/lib/video/estilos-legenda";
import { blocosDaLegenda, legendaAss, palavrasFinais } from "@/lib/video/legenda";
import { medirEdicao } from "@/lib/video/medidas-edicao";
import { planoDeMovimento } from "@/lib/video/movimento";
import { aplicarRitmo, ehForte, ehNumero, ehVirada } from "@/lib/video/ritmo";
import { argumentosRender, cortarTrechos, filtroDoZoom, lerTarefa } from "@/lib/video/tarefa-midia";
import { nomeNoLibass, tarefaDeAmostra, tarefaDeRender, zoomsDaEdicao } from "@/lib/video/tarefas";

/** Fala sintética: palavras de 300 ms, pausa de `pausa` ms depois de cada vírgula/ponto, 120 ms entre as outras. */
function fala(texto: string, pausa = 700): Transcricao {
  const palavras: Palavra[] = [];
  let t = 200;
  for (const w of texto.split(" ")) {
    palavras.push({ texto: w, ini_ms: t, fim_ms: t + 300 });
    t += 300 + (/[,.!?]$/.test(w) ? pausa : 120);
  }
  return { provedor: "whisper-1", idioma: "pt", palavras, texto };
}

const FALA = "Eu cobrava barato na clínica. Mas no fim do mês não sobrava nada, e a agenda lotava. Aí eu subi o preço para 180 reais. Perdi três pacientes, mas ganhei tempo. Hoje eu atendo menos gente e ganho mais. Faz a conta da sua hora.";

const videoLido = (o: Partial<VideoLido> = {}): VideoLido => ({
  versao: 1, duracao_s: 30, transcricao: "", primeiros_3s: { fala: "", texto_tela: "", imagem: "" }, cena: "pessoa-falando-camera", cortes_por_10s: 1.5,
  texto_na_tela: { tem: true, estilo: "caixa preta no topo com texto branco em caixa alta", grifa_palavra: true }, tom: "firme e direto", viradas: [], por_que_segura: "", ...o,
});

const dna = (o: { estilo?: DnaVisual["identidade"]["fonte_titulo"]["estilo"]; peso?: DnaVisual["identidade"]["fonte_titulo"]["peso"]; grifo?: DnaVisual["laminas"][number]["texto"]["grifo"]; caixa_alta?: boolean } = {}): DnaVisual => ({
  versao: 1, quadro: "9:16",
  identidade: { cores: { fundo: "#000000", texto: "#FFFFFF", destaque: "#FFD400", apoio: null }, tom_fundo: "foto", cores_fortes: 2, fonte_titulo: { estilo: o.estilo ?? "sans-condensada", peso: o.peso ?? "black" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas: [{ n: 1, papel: "capa", composicao: "texto-sobre-foto", texto: { posicao: "topo", alinhamento: "centro", tamanho_titulo: "grande", palavras_titulo: 6, palavras_corpo: 0, caixa_alta: o.caixa_alta ?? false, grifo: o.grifo ?? "marca-texto", onde_grifo: "o número" }, imagem: { tipo: "pessoa", quem: "criador", enquadramento: "close-rosto", ocupa: "cheia", descricao: "" }, proporcao: "equilibrado", funcao: "", texto_visivel: "" }],
  ritmo: "", exige: [],
});

const marca = { cor: "#7C3AED", fonte: "Inter" };

describe("escolha do estilo pelo viral (com reserva do nicho)", () => {
  it("o que é medido no Reels decide: texto sobre vídeo ou 5+ cortes = impacto; bastidor; calmo; rápido; mentor", () => {
    expect(presetDoVideo(videoLido({ cena: "texto-sobre-video" })).id).toBe("impacto");
    expect(presetDoVideo(videoLido({ cortes_por_10s: 6 })).id).toBe("impacto");
    expect(presetDoVideo(videoLido({ cena: "vlog-bastidor" })).id).toBe("bastidor");
    expect(presetDoVideo(videoLido({ tom: "sofisticado, calmo e reflexivo", cortes_por_10s: 1 })).id).toBe("calmo-editorial");
    expect(presetDoVideo(videoLido({ cortes_por_10s: 3 })).id).toBe("conversa-rapida");
    expect(presetDoVideo(videoLido({ tom: "indignado e enérgico" })).id).toBe("conversa-rapida");
    expect(presetDoVideo(videoLido()).id).toBe("mentor-firme");
  });

  it("sem viral: nicho; sem nicho: padrão; com viral, o ritmo segue os cortes medidos", () => {
    expect(escolherEstiloEdicao({ nicho: "moda" })).toMatchObject({ id: "conversa-rapida", origem: "nicho" });
    expect(escolherEstiloEdicao({})).toMatchObject({ id: "mentor-firme", origem: "padrao", movimento: "suave" });
    const e = escolherEstiloEdicao({ viral: { id: "123", video: videoLido({ cortes_por_10s: 3.5 }), dna: null }, nicho: "advocacia" });
    expect(e).toMatchObject({ origem: "viral", ritmo: "rapido", viral: { id: "123", cortes_por_10s: 3.5 } });
    expect(e.por_que).toMatch(/Reels de origem/);
  });

  it("gancho com a letra, a caixa e o grifo do viral; a fonte de título da marca manda; sempre no alto", () => {
    const g = ganchoDoViral(PRESETS_EDICAO["mentor-firme"].gancho, videoLido({ texto_na_tela: { tem: true, estilo: "texto centralizado no meio, tarja preta, caixa alta", grifa_palavra: false } }), dna(), null);
    // Rodada 15: a letra é a do par de fonte da arte (sans condensada black = cartaz, Barlow Condensed).
    expect(g).toMatchObject({ fonte: "Barlow Condensed", fundo: "caixa", tom: "escuro", caixa_alta: true, grifo: "marca-texto", posicao: "topo" });
    expect(ganchoDoViral(PRESETS_EDICAO["mentor-firme"].gancho, null, dna({ estilo: "serifa-editorial", peso: "regular", grifo: "cor" }), null)).toMatchObject({ fonte: "Newsreader", grifo: "cor" });
    expect(ganchoDoViral(PRESETS_EDICAO["mentor-firme"].gancho, videoLido(), dna(), "Sora").fonte).toBe("Sora");
  });
});

describe("ritmo", () => {
  const t = fala(FALA, 900);
  const auto = (estilo: boolean) => edicaoAutomatica(t, { duracao_s: 30, marca, estilo });

  it("palavras de virada e número", () => {
    const ps = "mas só que o problema é 180 reais e três mil".split(" ").map((texto) => ({ texto }));
    expect(ehVirada(ps, 0)).toBe(true);
    expect(ehVirada(ps, 1)).toBe(true);
    expect(ehVirada(ps, 3)).toBe(true);
    expect(ehNumero("180")).toBe(true);
    expect(ehNumero("três")).toBe(true);
    expect(ehNumero("um")).toBe(false);
    expect(ehForte(ps, 5)).toBe(false);
  });

  it("rápido aperta pausas e nunca tira palavra; calmo devolve respiro", () => {
    // Pausas de 450 ms: os cortes automáticos deixam (até 550 ms fica); o rápido aperta.
    const t4 = fala(FALA, 450);
    const base4 = edicaoAutomatica(t4, { duracao_s: 30, marca, estilo: false });
    const rapido = aplicarRitmo(base4.trechos, t4.palavras, "rapido");
    expect(rapido.apertadas).toBeGreaterThan(0);
    expect(rapido.delta_ms).toBeLessThan(0);
    const fica = (tr: { ini_ms: number; fim_ms: number }[]) => t.palavras.every((p) => tr.some((x) => (p.ini_ms + p.fim_ms) / 2 >= x.ini_ms && (p.ini_ms + p.fim_ms) / 2 < x.fim_ms));
    expect(t4.palavras.every((p) => rapido.trechos.some((x) => (p.ini_ms + p.fim_ms) / 2 >= x.ini_ms && (p.ini_ms + p.fim_ms) / 2 < x.fim_ms))).toBe(true);
    // Pausas de 900 ms: os cortes deixam 300 ms; o calmo devolve respiro.
    const base = auto(false);
    expect(fica(base.trechos)).toBe(true);
    const calmo = aplicarRitmo(base.trechos, t.palavras, "calmo");
    expect(calmo.soltas).toBeGreaterThan(0);
    expect(calmo.delta_ms).toBeGreaterThan(0);
    expect(fica(calmo.trechos)).toBe(true);
  });

  it("respiro antes da virada: o 'Mas' fica com mais pausa antes que uma frase comum no ritmo rápido", () => {
    const base = auto(false);
    const r = aplicarRitmo(base.trechos, t.palavras, "rapido").trechos;
    const mas = t.palavras.findIndex((p) => p.texto === "Mas");
    const hoje = t.palavras.findIndex((p) => p.texto === "Hoje");
    const pausa = (i: number) => r.reduce((s, x) => s + Math.max(0, Math.min(t.palavras[i].ini_ms, x.fim_ms) - Math.max(t.palavras[i - 1].fim_ms, x.ini_ms)), 0);
    expect(pausa(mas)).toBeGreaterThan(pausa(hoje));
  });
});

describe("movimento (punch-in)", () => {
  const t = fala(FALA, 250);
  it("1ª mudança antes de 1 s, punch na palavra forte, distância mínima entre mudanças", () => {
    const e = edicaoAutomatica(t, { duracao_s: 30, marca, nicho: "moda" });
    expect(e.estilo_edicao?.movimento).toBe("forte");
    const p = planoDeMovimento(e, t);
    expect(p.mudancas_ms[0]).toBeLessThanOrEqual(1000);
    expect(p.zooms.length).toBeGreaterThan(1);
    expect(p.zooms.every((z) => z.escala >= 1.08 && z.escala <= 1.15)).toBe(true);
    const finais = palavrasFinais(e, t);
    const emNumero = p.zooms.some((z) => finais.some((w) => /180/.test(w.texto) && Math.abs(w.ini_ms - z.ini_ms) < 5));
    expect(emNumero).toBe(true);
    for (let i = 1; i < p.zooms.length; i++) expect(p.zooms[i].ini_ms - p.zooms[i - 1].fim_ms).toBeGreaterThanOrEqual(1200);
  });

  it("sem estilo ou 'nenhum': sem zoom", () => {
    const e = edicaoAutomatica(t, { duracao_s: 30, marca, estilo: false });
    expect(planoDeMovimento(e, t).zooms).toEqual([]);
    const sem = edicaoAutomatica(t, { duracao_s: 30, marca });
    expect(planoDeMovimento({ ...sem, estilo_edicao: { ...sem.estilo_edicao!, movimento: "nenhum" } }, t).zooms).toEqual([]);
  });

  it("imagem nunca fica parada mais que o limite do nível numa fala longa (re-hook)", () => {
    const longa = fala(Array.from({ length: 14 }, () => "Eu atendo a clínica todo dia de manhã cedo,").join(" "), 250);
    const e = edicaoAutomatica(longa, { duracao_s: 120, marca });
    const m = medirEdicao(e, longa);
    expect(m.maior_parado_s).toBeLessThanOrEqual(7);
    expect(m.trocas_enquadre_min).toBeGreaterThanOrEqual(8);
  });
});

describe("legenda e gancho no .ass", () => {
  const t = fala(FALA, 300);
  it("página com até 5 palavras e janela do estilo", () => {
    const e = edicaoAutomatica(t, { duracao_s: 30, marca, viral: { id: "1", video: videoLido({ tom: "calmo e sereno", cortes_por_10s: 0.5 }), dna: null } });
    expect(e.estilo_edicao?.id).toBe("calmo-editorial");
    const blocos = blocosDaLegenda(palavrasFinais(e, t), e.legenda.estilo, e.legenda.palavras_por_bloco, { janelaMs: e.estilo_edicao!.legenda_janela_ms });
    expect(blocos.every((b) => b.palavras.length <= 5)).toBe(true);
    expect(blocos.every((b) => b.palavras[b.palavras.length - 1].fim_ms - b.palavras[0].ini_ms <= 1500)).toBe(true);
  });

  it("banca 7: o gancho nunca tem caixa (sem estilo ou com o viral): texto claro com contorno e sombra, letra de traço grosso, caixa alta e a palavra grifada na cor", () => {
    expect(visualDoGancho(null, "#7C3AED")).toMatchObject({ caixa: null, cor: "#FFFFFF", sombra: true, grifo: null });
    expect(visualDoGancho(null, "#7C3AED").tamanho).toBeGreaterThan(VISUAL_GANCHO.tamanho);
    const base = edicaoAutomatica(t, { duracao_s: 30, marca, estilo: false });
    const antes = legendaAss({ ...base, gancho_tela: { ...base.gancho_tela, texto: "Cobrei 120 e quase quebrei" } }, t);
    expect(antes).not.toContain("GanchoGrifo");
    const e = edicaoAutomatica(t, { duracao_s: 30, marca, viral: { id: "1", video: videoLido(), dna: dna() } });
    const ass = legendaAss({ ...e, gancho_tela: { ...e.gancho_tela, texto: "Cobrei 120 e quase quebrei" } }, t);
    expect(ass).toMatch(/Style: Gancho,Barlow Condensed,/);
    expect(ass).not.toContain("GanchoGrifo"); // sem caixa, não há marca-texto atrás da palavra
    expect(ass).toContain("COBREI");
    // Palavra-chave (o número dito) maior na legenda.
    expect(ass).toMatch(/fscx112\\fscy112[^}]*\}180/);
  });

  it("palavra grifada: o número; senão a palavra mais longa que não é ligação", () => {
    expect(indiceDoGrifo(["O", "erro", "que", "custa", "3", "mil"])).toBe(4);
    expect(indiceDoGrifo(["Cobrei", "barato", "e", "quase", "quebrei"])).toBe(4);
  });
});

describe("render: punch-in e amostra", () => {
  it("zoompan só nos intervalos, com rampa; amostra em 720x1280, 10 s, sem 2ª passada", () => {
    const trechos = [{ ini_ms: 1000, fim_ms: 9000 }, { ini_ms: 9500, fim_ms: 20_000 }];
    const a = argumentosRender({ entrada: "/v.mp4", ass: "/a.ass", fontes: "/f", saida: "/o.mp4", trechos, remoto: false, zooms: [{ ini_ms: 800, fim_ms: 2000, escala: 1.12 }], amostra_ms: 10_000, threads: 2 });
    const fc = a[a.indexOf("-filter_complex") + 1];
    expect(fc).toContain("zoompan=z='min(1.2\\,1+0.120*clip((it-0.800)/0.133\\,0\\,1)*clip((2.000-it)/0.133\\,0\\,1))'");
    // O zoom vem antes da legenda (o gancho e a legenda não ampliam junto).
    expect(fc.indexOf("zoompan")).toBeLessThan(fc.indexOf("ass="));
    expect(fc).toContain("scale=720:1280");
    expect(a.slice(-2)[0]).toBe("10.000");
    expect(a).toContain("-threads");
    expect(cortarTrechos(trechos, 10_000)).toEqual([{ ini_ms: 1000, fim_ms: 9000 }, { ini_ms: 9500, fim_ms: 11_500 }]);
    expect(filtroDoZoom([{ ini_ms: 0, fim_ms: 100, escala: 1.5 }])).toBeNull();
    const sem = argumentosRender({ entrada: "/v.mp4", ass: "/a.ass", fontes: "/f", saida: "/o.mp4", trechos, remoto: false });
    expect(sem[sem.indexOf("-filter_complex") + 1]).not.toContain("zoompan");
  });

  it("o VPS valida zooms e amostra", () => {
    const t = { id: "x", tipo: "render", video_id: "v", ticket: "k", entrada: "https://r2/x", retorno: "https://s/r", render: { trechos: [{ ini_ms: 0, fim_ms: 1000 }], ass: "", saida_mp4: "https://r2/o", capa: null, zooms: [{ ini_ms: 0, fim_ms: 500, escala: 1.1 }], amostra_ms: 10_000 } };
    expect(lerTarefa(t)?.render).toMatchObject({ zooms: [{ escala: 1.1 }], amostra_ms: 10_000 });
    expect(lerTarefa({ ...t, render: { ...t.render, zooms: [{ ini_ms: 0, fim_ms: 500, escala: 3 }] } })).toBeNull();
    expect(lerTarefa({ ...t, render: { ...t.render, amostra_ms: 99_000 } })).toBeNull();
  });

  it("a tarefa do site leva os zooms do plano e a amostra não leva capa; fonte com o nome que o libass acha", () => {
    const t = fala(FALA, 250);
    const e = edicaoAutomatica(t, { duracao_s: 30, marca, nicho: "moda" });
    const falso = { linkLeitura: (k: string) => `https://r2/${k}`, linkEnvio: (k: string) => `https://r2/${k}?put` } as unknown as Parameters<typeof tarefaDeRender>[1];
    const v = { id: "v", conta_id: "w", r2_key: "o.mov", edicao: e, transcricao: t };
    const r = tarefaDeRender(v, falso, { mp4: "f.mp4", capa: "c.jpg" }, { retorno: "https://s/r", segredo: "s".repeat(40) });
    expect(r.render!.zooms?.length).toBe(zoomsDaEdicao(e, t).length);
    expect(r.render!.zooms!.length).toBeGreaterThan(0);
    const a = tarefaDeAmostra(v, falso, "a.mp4", { retorno: "https://s/r", segredo: "s".repeat(40) });
    expect(a.render).toMatchObject({ amostra_ms: 10_000, capa: null });
    expect(nomeNoLibass("Fraunces")).toBe("Fraunces ExtraBold");
  });
});

describe("ajuste por voz nos eixos", () => {
  const t = fala(FALA, 450);
  const e: EdicaoVideo = edicaoAutomatica(t, { duracao_s: 30, marca, estilo: false });

  it("o modelo manda nível com acento ou sem; o código valida", () => {
    const r = operacoesDoModelo([{ tipo: "ritmo", nivel: "rápido" }, { tipo: "movimento", nivel: "nenhum" }, { tipo: "legenda_tamanho", nivel: "maior" }, { tipo: "estilo_edicao", id: "impacto" }, { tipo: "gancho_posicao", posicao: "centro" }, { tipo: "ritmo", nivel: "turbo" }], e, t, 30_000);
    expect(r.operacoes.map((o) => o.tipo)).toEqual(["ritmo", "movimento", "legenda_tamanho", "estilo_edicao", "gancho_posicao"]);
    expect(r.descartadas).toBe(1);
  });

  it("aplicar: ritmo mexe nos trechos, os outros só no estilo; edição antiga ganha o estilo padrão", () => {
    const r = aplicarOperacoes(e, [{ tipo: "ritmo", nivel: "rapido" }, { tipo: "legenda_tamanho", nivel: "maior" }, { tipo: "movimento", nivel: "forte" }, { tipo: "gancho_posicao", posicao: "centro" }], t, 30_000);
    expect(r.recusadas).toEqual([]);
    expect(r.edicao.estilo_edicao).toMatchObject({ ritmo: "rapido", legenda_tamanho: "maior", movimento: "forte", origem: "founder", gancho: { posicao: "centro" } });
    expect(r.resumo[0]).toMatch(/Ritmo mais rápido: tirei .* de pausa/);
    expect(edicaoVideoSchema.safeParse(r.edicao).success).toBe(true);
    const s = aplicarOperacoes(e, [{ tipo: "estilo_edicao", id: "impacto" }], t, 30_000);
    expect(s.edicao.legenda).toMatchObject({ estilo: "salta", palavras_por_bloco: 2 });
    expect(s.edicao.estilo_edicao).toMatchObject({ id: "impacto", ritmo: "rapido", movimento: "forte" });
  });
});
