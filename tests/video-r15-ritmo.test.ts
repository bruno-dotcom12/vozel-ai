// Rodada 15 (vídeo): o ritmo que chega à faixa dos Reels sem cortar fala. A causa dos 5,9 cortes por minuto era (1) o
// corte só caber em pausa de ~420 ms (180 ms tirados + 120 ms de folga do Whisper de cada lado), quando a fala rápida
// para 150 a 300 ms entre frases; (2) o calmo devolvendo respiro e desfazendo corte; (3) o ritmo escolhido pelo rótulo
// de tom do Reels (texto livre, instável entre virais parecidos). O conserto: a régua do corte é o silêncio medido, o
// enquadre troca em cada corte (o pulo vira troca de plano), o calmo nunca corta menos e o ritmo automático sai só do
// número medido.
import { describe, expect, it } from "vitest";

import type { VideoLido } from "@/lib/radar/dna-contrato";
import type { EdicaoVideo, Palavra, Transcricao, Trecho } from "@/lib/video/contrato";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { escolherEstiloEdicao, ganchoDoViral, MOVIMENTOS, parDoTitulo, PRESETS_EDICAO, ritmoAutomatico, TITULO_DO_PAR, trocarPreset } from "@/lib/video/estilos-edicao";
import { medirEdicao } from "@/lib/video/medidas-edicao";
import { cortesNoFinal, escalaNoInstante, planoDeMovimento, RAMPA_ZOOM_PREVIA_MS } from "@/lib/video/movimento";
import {
  aplicarRitmo,
  ENTRE_CORTES_MS,
  FOLGA_COM_AUDIO_MS,
  MARGEM_SILENCIO_MS,
  MENOR_CORTE_COM_ENQUADRE_MS,
  reguaDoAudio,
  semCortesDeEnquadre,
} from "@/lib/video/ritmo";
import { cortesEmQuadros, filtroDoZoom, lerTarefa, RAMPA_ZOOM_MS, RECURSOS_MIDIA } from "@/lib/video/tarefa-midia";
import { edicaoParaRender, fonteDoTitulo, nomeNoLibass, tarefaDeRender, TODOS_OS_RECURSOS, zoomsDaEdicao } from "@/lib/video/tarefas";

const PASSO = 20;

/** Fala em frases: palavras de 260 ms, 60 ms entre palavras da frase e `pausa` ms depois do ponto/vírgula. */
function fala(texto: string, pausa: number): Transcricao {
  const palavras: Palavra[] = [];
  let t = 200;
  for (const w of texto.split(" ")) {
    palavras.push({ texto: w, ini_ms: t, fim_ms: t + 260 });
    t += 260 + (/[,.!?]$/.test(w) ? pausa : 60);
  }
  return { provedor: "whisper-1", idioma: "pt", palavras, texto };
}

/** Energia de 20 ms: fala a -20 dB nas palavras, silêncio a -60 dB fora, e o que `extra` pintar por cima. */
function energiaDe(ps: Palavra[], extra: (t: number) => number | null = () => null) {
  const fim = ps[ps.length - 1].fim_ms + 1000;
  const db: number[] = [];
  for (let t = 0; t < fim; t += PASSO) {
    const noMeio = t + PASSO / 2;
    db.push(extra(t) ?? (ps.some((p) => noMeio >= p.ini_ms && noMeio < p.fim_ms) ? -20 : -60));
  }
  return { passo_ms: PASSO, db };
}

const inteiro = (ps: Palavra[]): Trecho[] => [{ ini_ms: 0, fim_ms: ps[ps.length - 1].fim_ms + 500 }];

const pico = (e: { passo_ms: number; db: number[] }, ini: number, fim: number) => {
  let m = -120;
  for (let k = Math.floor(ini / e.passo_ms); k * e.passo_ms < fim && k < e.db.length; k++) if (k >= 0) m = Math.max(m, e.db[k]);
  return m;
};

// Frases curtas, sem número nem virada, como quem fala rápido para a câmera.
const FRASES = "Eu acordo cedo todo dia. Abro a loja sozinha. Arrumo a vitrine com calma. Atendo quem chega primeiro. Fecho o caixa no fim. Volto para casa cansada. Durmo pensando no amanhã. Repito tudo outra vez.";

describe("ritmo: jump cut nas pausas entre frases, só no silêncio medido", () => {
  it("pausa de 420 ms entre frases vira corte com o enquadre no corte (antes ficava inteira)", () => {
    const t = fala(FRASES, 420);
    const energia = energiaDe(t.palavras);
    const com = aplicarRitmo(inteiro(t.palavras), t.palavras, "normal", { energia }, { enquadreNoCorte: true });
    const sem = aplicarRitmo(inteiro(t.palavras), t.palavras, "normal", { energia });
    // 7 pausas de frase; a ~1,7 s uma da outra, todas valem um corte.
    expect(com.apertadas).toBe(7);
    // Sem trocar o enquadre, o corte mínimo é maior (180 ms) e nenhuma pausa de 420 ms comporta no normal.
    expect(sem.apertadas).toBe(0);
    for (const c of com.cortes) expect(c.fim_ms - c.ini_ms).toBeGreaterThanOrEqual(MENOR_CORTE_COM_ENQUADRE_MS);
  });

  it("o pedaço tirado tem silêncio medido dos dois lados e fica longe do tempo do Whisper", () => {
    const t = fala(FRASES, 300);
    const energia = energiaDe(t.palavras);
    const regua = reguaDoAudio(energia, t.palavras)!;
    const r = aplicarRitmo(inteiro(t.palavras), t.palavras, "rapido", { energia }, { enquadreNoCorte: true });
    expect(r.cortes.length).toBeGreaterThan(0);
    for (const c of r.cortes) {
      expect(pico(energia, c.ini_ms - MARGEM_SILENCIO_MS, c.fim_ms + MARGEM_SILENCIO_MS)).toBeLessThanOrEqual(regua.silencio_db);
      const a = Math.max(...t.palavras.filter((p) => p.fim_ms <= c.ini_ms).map((p) => p.fim_ms));
      const b = Math.min(...t.palavras.filter((p) => p.ini_ms >= c.fim_ms).map((p) => p.ini_ms));
      expect(c.ini_ms - a).toBeGreaterThanOrEqual(FOLGA_COM_AUDIO_MS);
      expect(b - c.fim_ms).toBeGreaterThanOrEqual(FOLGA_COM_AUDIO_MS);
    }
  });

  it("fala que o Whisper não marcou dentro da pausa: não corta ali (nunca come palavra)", () => {
    const t = fala(FRASES, 300);
    // Em toda pausa, um som de fala de 120 ms no meio (respiração alta, palavra baixa que o Whisper perdeu).
    const meios = t.palavras.slice(0, -1).map((p, i) => (p.fim_ms + t.palavras[i + 1].ini_ms) / 2);
    const energia = energiaDe(t.palavras, (x) => (meios.some((m) => x >= m - 60 && x < m + 60) ? -24 : null));
    const r = aplicarRitmo(inteiro(t.palavras), t.palavras, "rapido", { energia }, { enquadreNoCorte: true });
    expect(r.apertadas).toBe(0);
  });

  it("corte curto só na fronteira de frase: no meio da frase (pausa curta, sem pontuação) fica", () => {
    const ps: Palavra[] = [
      { texto: "Eu", ini_ms: 200, fim_ms: 460 },
      { texto: "acordo", ini_ms: 700, fim_ms: 960 }, // 240 ms sem pontuação: meio de frase
      { texto: "cedo,", ini_ms: 1020, fim_ms: 1280 },
      { texto: "todo", ini_ms: 1520, fim_ms: 1780 }, // 240 ms depois da vírgula: fronteira
      { texto: "dia.", ini_ms: 1840, fim_ms: 2100 },
    ];
    const r = aplicarRitmo(inteiro(ps), ps, "rapido", { energia: energiaDe(ps) }, { enquadreNoCorte: true });
    expect(r.cortes).toHaveLength(1);
    expect(r.cortes[0].ini_ms).toBeGreaterThanOrEqual(1280);
  });

  it("dois cortes curtos nunca a menos de 1 s de vídeo um do outro", () => {
    const t = fala("Casa, mesa, porta, janela, parede, telhado.", 300);
    const r = aplicarRitmo(inteiro(t.palavras), t.palavras, "rapido", { energia: energiaDe(t.palavras) }, { enquadreNoCorte: true });
    const finais = r.trechos.slice(0, -1).map((_, i) => r.trechos.slice(0, i + 1).reduce((s, x) => s + x.fim_ms - x.ini_ms, 0));
    for (let i = 1; i < finais.length; i++) expect(finais[i] - finais[i - 1]).toBeGreaterThanOrEqual(ENTRE_CORTES_MS);
    expect(r.recusadas).toBeGreaterThan(0);
  });

  it("calmo respira, mas nunca corta menos que a edição automática deixou", () => {
    const t = fala(FRASES, 900);
    const energia = energiaDe(t.palavras);
    const silencios = t.palavras.slice(0, -1).map((p, i) => ({ ini_ms: p.fim_ms, fim_ms: t.palavras[i + 1].ini_ms }));
    const base = edicaoAutomatica(t, { duracao_s: 30, marca: { cor: "#7C3AED", fonte: "Inter" }, energia, silencios, estilo: false });
    const calmo = aplicarRitmo(base.trechos, t.palavras, "calmo", { energia, silencios }, { enquadreNoCorte: true });
    expect(calmo.trechos.length).toBeGreaterThanOrEqual(base.trechos.length);
  });
});

const lido = (o: Partial<VideoLido>): VideoLido => ({
  versao: 1, duracao_s: 30, transcricao: "", primeiros_3s: { fala: "", texto_tela: "", imagem: "" }, cena: "pessoa-falando-camera", cortes_por_10s: 0.5,
  texto_na_tela: { tem: false, estilo: "", grifa_palavra: false }, tom: "firme", viradas: [], por_que_segura: "", ...o,
});

describe("escolha do ritmo estável: o número medido manda, o rótulo de tom não", () => {
  it("automático nunca escolhe calmo; corta rápido a partir de 2,5 cortes a cada 10 s", () => {
    expect(ritmoAutomatico("calmo", lido({ tom: "calmo e reflexivo", cortes_por_10s: 0.5 }))).toBe("normal");
    expect(ritmoAutomatico("calmo", lido({ tom: "calmo", cortes_por_10s: 2.5 }))).toBe("rapido");
    expect(ritmoAutomatico("normal", lido({ tom: "energético", cortes_por_10s: 1 }))).toBe("normal");
    expect(ritmoAutomatico("calmo", null)).toBe("normal");
    expect(ritmoAutomatico("rapido", null)).toBe("rapido");
    // O nicho de tom calmo (psicologia -> calmo editorial) também corta no normal.
    expect(escolherEstiloEdicao({ nicho: "psicologia" }).ritmo).toBe("normal");
    // O founder pede calmo: aí vale.
    expect(trocarPreset(undefined, "calmo-editorial").ritmo).toBe("calmo");
  });

  it("o mesmo vídeo com virais que só mudam o tom: mesmo ritmo e os mesmos cortes", () => {
    const t = fala(FRASES, 300);
    const energia = energiaDe(t.palavras);
    const silencios = t.palavras.slice(0, -1).map((p, i) => ({ ini_ms: p.fim_ms, fim_ms: t.palavras[i + 1].ini_ms }));
    const tons = ["calmo e acolhedor", "firme e direto", "reflexivo", "didático", "energético"];
    const edicoes = tons.map((tom) =>
      edicaoAutomatica(t, { duracao_s: 30, marca: { cor: "#7C3AED", fonte: "Inter" }, energia, silencios, viral: { id: "x", video: lido({ tom, cortes_por_10s: 1 }) } }),
    );
    expect(new Set(edicoes.map((e) => e.estilo_edicao!.ritmo)).size).toBe(1);
    expect(new Set(edicoes.map((e) => JSON.stringify(e.trechos))).size).toBe(1);
  });
});

/** Edição com estilo de movimento sobre a fala dada (trechos e áudio sintéticos). */
function editada(texto: string, pausa = 420, movimento: "suave" | "forte" = "suave") {
  const t = fala(texto, pausa);
  const energia = energiaDe(t.palavras);
  const silencios = t.palavras.slice(0, -1).map((p, i) => ({ ini_ms: p.fim_ms, fim_ms: t.palavras[i + 1].ini_ms }));
  const e = edicaoAutomatica(t, { duracao_s: 40, marca: { cor: "#7C3AED", fonte: "Inter" }, energia, silencios, viral: { id: "x", video: lido({ cortes_por_10s: 1 }) } });
  return { t, e: { ...e, estilo_edicao: { ...e.estilo_edicao!, movimento } } as EdicaoVideo };
}

describe("enquadre que troca no corte (o truque das duas câmeras)", () => {
  it("cada corte alterna o plano aberto e o fechado, sem rampa; a 1ª troca vem antes de 1 s", () => {
    const { t, e } = editada(FRASES);
    const plano = planoDeMovimento(e, t);
    expect(plano.cortes_ms.length).toBeGreaterThanOrEqual(5);
    const secos = plano.zooms.filter((z) => z.seco);
    expect(secos.length).toBeGreaterThan(0);
    // Cada corte é uma borda de um plano fechado (entra ou sai nele).
    for (const c of plano.cortes_ms) expect(secos.some((z) => z.ini_ms === c || z.fim_ms === c)).toBe(true);
    // Aberto e fechado se alternam: dois planos fechados nunca encostam.
    for (let i = 1; i < secos.length; i++) expect(secos[i].ini_ms).toBeGreaterThan(secos[i - 1].fim_ms);
    expect(plano.mudancas_ms[0]).toBeLessThan(1000);
    // No instante do corte a escala salta (degrau), sem rampa.
    const z = secos[0];
    expect(escalaNoInstante(plano.zooms, z.ini_ms - 1)).toBeCloseTo(1, 5);
    expect(escalaNoInstante(plano.zooms, z.ini_ms)).toBeCloseTo(MOVIMENTOS.suave.escala_corte, 5);
    // Medida: punch-in de ênfase não conta o enquadre do corte; os cortes com enquadre, sim.
    const m = medirEdicao(e, t);
    expect(m.cortes_com_enquadre).toBe(plano.cortes_ms.length);
    expect(m.punch_ins).toBe(plano.zooms.filter((x) => !x.seco).length);
  });

  it("enquadre nunca parado mais que o limite do nível, nem dentro de um plano fechado longo", () => {
    const { t, e } = editada(FRASES, 420, "forte");
    const plano = planoDeMovimento(e, t);
    const m = [0, ...plano.mudancas_ms, plano.duracao_ms];
    const maior = Math.max(...m.slice(1).map((x, i) => x - m[i]));
    expect(maior).toBeLessThanOrEqual(MOVIMENTOS.forte.max_sem_mudanca_ms + 1000);
  });

  it("sem estilo de movimento ('nenhum'): o corte não troca o enquadre", () => {
    const { t, e } = editada(FRASES);
    const plano = planoDeMovimento({ ...e, estilo_edicao: { ...e.estilo_edicao!, movimento: "nenhum" } }, t);
    expect(plano.zooms).toHaveLength(0);
  });
});

describe("render: o degrau do zoom seco", () => {
  it("filtro: seco vira gte/lt (degrau); o punch-in segue com rampa", () => {
    const f = filtroDoZoom([
      { ini_ms: 1000, fim_ms: 2500, escala: 1.1, seco: true },
      { ini_ms: 4000, fim_ms: 5000, escala: 1.08 },
    ])!;
    expect(f).toContain("0.100*gte(it\\,1.000)*lt(it\\,2.500)");
    expect(f).toContain("0.080*clip((it-4.000)/0.133");
  });

  it("o VPS lê o seco; o site só manda a quem declara 'zoom-seco'", () => {
    expect(RECURSOS_MIDIA).toContain("zoom-seco");
    const t = lerTarefa({
      id: "t1", tipo: "render", video_id: "v1", ticket: "x", entrada: "https://a.r2.cloudflarestorage.com/a", retorno: "https://vozel.ai/api/render/pronto",
      render: { trechos: [{ ini_ms: 0, fim_ms: 5000 }], ass: "x", saida_mp4: "https://a.r2.cloudflarestorage.com/b", capa: null, zooms: [{ ini_ms: 100, fim_ms: 900, escala: 1.1, seco: true }, { ini_ms: 1000, fim_ms: 1900, escala: 1.08 }] },
    });
    expect(t?.render?.zooms).toEqual([{ ini_ms: 100, fim_ms: 900, escala: 1.1, seco: true }, { ini_ms: 1000, fim_ms: 1900, escala: 1.08 }]);
    const { t: tr, e } = editada(FRASES);
    expect(zoomsDaEdicao(e, tr, TODOS_OS_RECURSOS).some((z) => z.seco)).toBe(true);
    const semSeco = new Set(RECURSOS_MIDIA.filter((r) => r !== "zoom-seco"));
    expect(zoomsDaEdicao(e, tr, semSeco).some((z) => z.seco)).toBe(false);
  });

  it("a prévia usa a mesma rampa do render", () => {
    expect(RAMPA_ZOOM_PREVIA_MS).toBe(RAMPA_ZOOM_MS);
  });
});

describe("enquadre: cortes colados não fazem o plano piscar", () => {
  it("dois cortes a menos de 0,7 s: o enquadre troca só no primeiro", () => {
    const { t, e } = editada(FRASES);
    // Um 2º corte 200 ms depois do 1º (hesitação tirada colada numa pausa).
    const ts = e.trechos;
    const k = 1;
    const meio = ts[k].ini_ms + 200;
    const colado = { ...e, trechos: [...ts.slice(0, k), { ini_ms: ts[k].ini_ms, fim_ms: meio }, { ini_ms: meio + 150, fim_ms: ts[k].fim_ms }, ...ts.slice(k + 1)] };
    const plano = planoDeMovimento(colado, t);
    const bordas = plano.zooms.filter((z) => z.seco).flatMap((z) => [z.ini_ms, z.fim_ms]).sort((a, b) => a - b);
    for (let i = 1; i < bordas.length; i++) expect(bordas[i] - bordas[i - 1]).toBeGreaterThanOrEqual(700);
  });
});

describe("conserto da revisão", () => {
  it("corte numa pausa que já tem emenda não deixa lasca de silêncio entre dois cortes", () => {
    // Palavra até 1000, próxima em 2500; a edição automática já tirou [1230, 2330] (sobras de 230 e 170 ms).
    const ps: Palavra[] = [
      { texto: "antes", ini_ms: 700, fim_ms: 1000 },
      { texto: "depois", ini_ms: 2500, fim_ms: 2800 },
    ];
    const energia = energiaDe(ps);
    const trechos = [{ ini_ms: 0, fim_ms: 1230 }, { ini_ms: 2330, fim_ms: 3300 }];
    for (const nivel of ["normal", "rapido"] as const) {
      const r = aplicarRitmo(trechos, ps, nivel, { energia }, { enquadreNoCorte: true });
      for (const t of r.trechos.slice(1, -1)) expect(t.fim_ms - t.ini_ms).toBeGreaterThanOrEqual(250);
      expect(r.trechos.length).toBeLessThanOrEqual(2);
    }
  });

  it("devolver respiro não traz de volta a pausa longa quando o silêncio não comporta o corte inteiro", () => {
    // Pausa de 2,2 s antes de "mas", com uma respiração alta no meio; a edição deixou 200 ms.
    const ps: Palavra[] = [
      { texto: "fim.", ini_ms: 500, fim_ms: 800 },
      { texto: "mas", ini_ms: 3000, fim_ms: 3300 },
    ];
    const energia = energiaDe(ps, (t) => (t >= 1800 && t < 2000 ? -24 : null));
    const trechos = [{ ini_ms: 0, fim_ms: 900 }, { ini_ms: 2900, fim_ms: 3800 }];
    const r = aplicarRitmo(trechos, ps, "normal", { energia }, { enquadreNoCorte: true });
    const total = (ts: Trecho[]) => ts.reduce((s, t) => s + t.fim_ms - t.ini_ms, 0);
    expect(total(r.trechos) - total(trechos)).toBeLessThan(600);
  });

  it("a abertura não engole o 1º corte: o enquadre troca no corte", () => {
    const { t, e } = editada(FRASES);
    const c0 = cortesNoFinal(e)[0];
    const plano = planoDeMovimento(e, t);
    expect(plano.zooms.filter((z) => z.seco).some((z) => z.ini_ms === c0 || z.fim_ms === c0)).toBe(true);
  });

  it("os cortes contados em quadros batem com o render (conferido num render real com contador de quadros)", () => {
    // Render real de 04/10 (vídeo sintético que marca o número do quadro): os pulos caíram nos quadros 50, 92, 99 e 215.
    const trechos = [{ ini_ms: 1234, fim_ms: 2871 }, { ini_ms: 3017, fim_ms: 4402 }, { ini_ms: 4555, fim_ms: 4790 }, { ini_ms: 6113, fim_ms: 9987 }, { ini_ms: 10021, fim_ms: 12345 }];
    expect(cortesEmQuadros(trechos).map((x) => Math.round((x * 30) / 1000))).toEqual([50, 92, 99, 215]);
  });

  it("o degrau vai meio quadro antes do 1º quadro do trecho novo", () => {
    const { t, e } = editada(FRASES);
    const emQ = cortesEmQuadros(e.trechos);
    const zs = zoomsDaEdicao(e, t, TODOS_OS_RECURSOS).filter((z) => z.seco);
    for (const z of zs) {
      const perto = emQ.find((c) => Math.abs(c - z.ini_ms) < 40);
      if (perto !== undefined) expect(Math.abs(z.ini_ms - (perto - 1000 / 60))).toBeLessThanOrEqual(1);
    }
  });
});

describe("letra do gancho pelos pares de fonte da arte (Rodada 15)", () => {
  it("a mesma escolha da arte: render/planta.ts PARES_DE_FONTE e parDoViral", async () => {
    const { PARES_DE_FONTE, parDoViral } = await import("@/lib/render/planta");
    const { ESTILOS_FONTE, PESOS } = await import("@/lib/radar/dna-contrato");
    for (const id of Object.keys(TITULO_DO_PAR) as (keyof typeof TITULO_DO_PAR)[]) expect(TITULO_DO_PAR[id]).toBe(PARES_DE_FONTE[id].titulo.familia);
    for (const e of ESTILOS_FONTE) for (const p of PESOS) expect(parDoTitulo(e, p)).toBe(parDoViral(e, p));
  });

  it("sem viral, os pares preferidos do Bruno (3 e 4); o impacto, o cartaz", () => {
    expect(PRESETS_EDICAO["calmo-editorial"].gancho.fonte).toBe("Newsreader");
    for (const id of ["mentor-firme", "conversa-rapida", "bastidor"] as const) expect(PRESETS_EDICAO[id].gancho.fonte).toBe("DM Serif Display");
    expect(PRESETS_EDICAO.impacto.gancho.fonte).toBe("Barlow Condensed");
    // Viral só com o texto lido (sem DNA): serifa em caixa baixa = editorial; em caixa alta = editorial pesado.
    const serifa = lido({ texto_na_tela: { tem: true, estilo: "serifa branca elegante", grifa_palavra: false } });
    expect(ganchoDoViral(PRESETS_EDICAO["mentor-firme"].gancho, serifa, null, null).fonte).toBe("Newsreader");
  });

  it("o .ass leva o nome que o libass acha; VPS sem os arquivos novos recebe a letra parecida", () => {
    expect(nomeNoLibass("Newsreader")).toBe("Newsreader 72pt Medium");
    const { t, e } = editada(FRASES);
    const ed = { ...e, estilo_edicao: { ...e.estilo_edicao!, gancho: { ...e.estilo_edicao!.gancho, fonte: "Newsreader" } } };
    const v = { id: "v", conta_id: "c", r2_key: "k", edicao: ed, transcricao: t } as never;
    const cliente = { linkLeitura: () => "https://x.r2.cloudflarestorage.com/a", linkEnvio: () => "https://x.r2.cloudflarestorage.com/b" } as never;
    const op = { retorno: "https://vozel.ai/api/render/pronto", segredo: "s" };
    expect(tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, op).render!.ass).toContain("Style: Gancho,Newsreader 72pt Medium,");
    const semR15 = new Set(RECURSOS_MIDIA.filter((r) => r !== "fontes-r15"));
    expect(tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: semR15 }).render!.ass).toContain("Style: Gancho,Source Serif 4,");
  });
});

describe("auditoria R15 (Prisma): itens 3 e 11 e a fonte da marca no título", () => {
  it("fonte da marca no título: a da marca quando o servidor tem; senão o título do par do mesmo tipo (reservaDoTitulo), nunca a Inter", async () => {
    const { reservaDoTitulo } = await import("@/lib/editor/desenhar");
    expect(fonteDoTitulo("Montserrat")).toBe("Montserrat");
    expect(fonteDoTitulo("DM Serif Display")).toBe("DM Serif Display");
    for (const marca of ["Playfair Display SC", "Lora", "Bebas Neue", "Cormorant Garamond", "Abril Fatface", "Nunito", "Helvetica Neue"]) {
      const f = fonteDoTitulo(marca);
      expect(f).not.toBe("Inter");
      // Fonte genérica (Helvetica): a arte não tem reserva; o vídeo, sem o arquivo, usa o par 4.
      expect(f).toBe(reservaDoTitulo(marca) ?? "DM Serif Display");
    }
    expect(fonteDoTitulo("")).toBe("DM Serif Display");
    // No .ass: a marca "Lora" (sem arquivo no servidor) sai no título do par editorial, com o nome que o libass acha.
    const { t, e } = editada(FRASES);
    const ed = { ...e, estilo_edicao: { ...e.estilo_edicao!, gancho: { ...e.estilo_edicao!.gancho, fonte: "Lora" } } };
    const v = { id: "v", conta_id: "c", r2_key: "k", edicao: ed, transcricao: t } as never;
    const cliente = { linkLeitura: () => "https://x.r2.cloudflarestorage.com/a", linkEnvio: () => "https://x.r2.cloudflarestorage.com/b" } as never;
    expect(tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { retorno: "https://vozel.ai/api/render/pronto", segredo: "s" }).render!.ass).toContain("Style: Gancho,Newsreader 72pt Medium,");
  });

  it("sem zooms no servidor ou sem movimento, o render junta os cortes curtos do ritmo (enquadreNoCorte false)", () => {
    const { t, e } = editada(FRASES);
    const curtos = (ts: { ini_ms: number; fim_ms: number }[]) => ts.slice(1).filter((x, i) => x.ini_ms - ts[i].fim_ms < 180).length;
    expect(curtos(e.trechos)).toBeGreaterThan(0);
    const v = { id: "v", conta_id: "c", r2_key: "k", edicao: e, transcricao: t } as never;
    const cliente = { linkLeitura: () => "https://x.r2.cloudflarestorage.com/a", linkEnvio: () => "https://x.r2.cloudflarestorage.com/b" } as never;
    const op = { retorno: "https://vozel.ai/api/render/pronto", segredo: "s" };
    const comZoom = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, op).render!;
    expect(comZoom.trechos.length).toBe(e.trechos.length);
    const semZoom = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: new Set(RECURSOS_MIDIA.filter((r) => r !== "zooms")) }).render!;
    expect(curtos(semZoom.trechos)).toBe(0);
    expect(semZoom.zooms).toBeUndefined();
    // Nenhuma palavra volta nem sai: só silêncio de volta.
    expect(semZoom.trechos.length).toBeLessThan(e.trechos.length);
    const semMovimento = { ...e, estilo_edicao: { ...e.estilo_edicao!, movimento: "nenhum" as const } };
    expect(curtos(edicaoParaRender(semMovimento, t, TODOS_OS_RECURSOS).trechos)).toBe(0);
    // Corte que tirou fala fica, por menor que seja.
    const comFala = semCortesDeEnquadre([{ ini_ms: 0, fim_ms: 1000 }, { ini_ms: 1100, fim_ms: 2000 }], [{ ini_ms: 1020, fim_ms: 1080 }]);
    expect(comFala).toHaveLength(2);
  });
});
