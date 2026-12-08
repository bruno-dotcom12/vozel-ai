// Rodada 14B, conserto da auditoria: corte do ritmo no ponto quieto com folga das palavras (I2), medidas que separam
// corte de punch-in e medem a legenda na tela (I1), VPS que declara o que sabe fazer (I3, M6), zoom com rampa e a escala
// de cada um (M1, M2) e o gancho do viral mais alto (M5).
import { beforeEach, describe, expect, it } from "vitest";

import type { Palavra, Trecho, Transcricao } from "@/lib/video/contrato";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { estiloPadrao } from "@/lib/video/estilos-edicao";
import { posicoesPx, visualDoGancho } from "@/lib/video/estilos-legenda";
import { estilosAss, legendaAss } from "@/lib/video/legenda";
import { medirEdicao } from "@/lib/video/medidas-edicao";
import { aplicarRitmo, FOLGA_COM_AUDIO_MS, FOLGA_FALA_MS, MARGEM_SILENCIO_MS, reguaDoAudio, volumeNoCorte } from "@/lib/video/ritmo";
import { filtroDoZoom, RECURSOS_MIDIA, type TarefaMidia } from "@/lib/video/tarefa-midia";
import { AMOSTRA_INDISPONIVEL, ErroProvedorMidia, esquecerRecursos, provedorVps, recursosDoVps, tarefaDeAmostra, tarefaDeRender, type VideoDaTarefa } from "@/lib/video/tarefas";

const PASSO = 20;

/** Palavras de 300 ms com as pausas dadas depois de cada uma. */
function falaCom(pausas: number[]): Palavra[] {
  const ps: Palavra[] = [];
  let t = 200;
  pausas.forEach((p, i) => {
    ps.push({ texto: `palavra${i}`, ini_ms: t, fim_ms: t + 300 });
    t += 300 + p;
  });
  return ps;
}

/** Energia: fala a -20 dB nas palavras, silêncio a -60 dB fora, e o que `extra` pintar por cima. */
function energiaDe(ps: Palavra[], extra: (t: number) => number | null = () => null) {
  const fim = ps[ps.length - 1].fim_ms + 1000;
  const db: number[] = [];
  for (let t = 0; t < fim; t += PASSO) {
    const fala = ps.some((p) => t + PASSO / 2 >= p.ini_ms && t + PASSO / 2 < p.fim_ms);
    db.push(extra(t) ?? (fala ? -20 : -60));
  }
  return { passo_ms: PASSO, db };
}

const inteiro = (ps: Palavra[]): Trecho[] => [{ ini_ms: 0, fim_ms: ps[ps.length - 1].fim_ms + 500 }];

describe("ritmo: o corte cai no silêncio, com folga das palavras (I2)", () => {
  it("com o áudio medido, o corte fica no silêncio, com margem medida e folga do Whisper, no ponto quieto (R15)", () => {
    const ps = falaCom([700, 700, 700, 0]);
    const energia = energiaDe(ps);
    const r = aplicarRitmo(inteiro(ps), ps, "rapido", { energia });
    // "palavraN" tem dígito (vale como número: respiro maior); o corte curto a menos de 1 s de outro é recusado.
    expect(r.apertadas).toBeGreaterThanOrEqual(2);
    expect(r.apertadas + r.recusadas).toBe(3);
    for (const c of r.cortes) {
      const a = Math.max(...ps.filter((p) => p.fim_ms <= c.ini_ms).map((p) => p.fim_ms));
      const b = Math.min(...ps.filter((p) => p.ini_ms >= c.fim_ms).map((p) => p.ini_ms));
      expect(c.ini_ms - a).toBeGreaterThanOrEqual(Math.max(FOLGA_COM_AUDIO_MS, MARGEM_SILENCIO_MS));
      expect(b - c.fim_ms).toBeGreaterThanOrEqual(Math.max(FOLGA_COM_AUDIO_MS, MARGEM_SILENCIO_MS));
      expect(Math.max(volumeNoCorte(energia, c.ini_ms), volumeNoCorte(energia, c.fim_ms))).toBe(-60);
    }
  });

  it("som de fala dentro da pausa (o Whisper errou o fim da palavra): corta menos, longe do som, ou não corta", () => {
    const ps = falaCom([700, 0]);
    // A 1ª palavra segue soando 400 ms depois do fim que o Whisper marcou.
    const a = ps[0].fim_ms;
    const energia = energiaDe(ps, (t) => (t >= a && t < a + 400 ? -22 : null));
    const r = aplicarRitmo(inteiro(ps), ps, "rapido", { energia });
    for (const c of r.cortes) expect(c.ini_ms).toBeGreaterThanOrEqual(a + 400);
    // A pausa inteira com som: nada sai.
    const alto = energiaDe(ps, (t) => (t >= a && t < ps[1].ini_ms ? -21 : null));
    const nada = aplicarRitmo(inteiro(ps), ps, "rapido", { energia: alto });
    expect(nada.apertadas).toBe(0);
    expect(nada.recusadas).toBe(1);
    expect(nada.delta_ms).toBe(0);
  });

  it("pausa que não comporta as duas folgas e um corte mínimo não é cortada; sem áudio, vale só a folga", () => {
    const ps = falaCom([280, 0]);
    const r = aplicarRitmo(inteiro(ps), ps, "rapido", { energia: energiaDe(ps) });
    expect(r.apertadas).toBe(0);
    const longa = falaCom([800, 0]);
    const s = aplicarRitmo(inteiro(longa), longa, "rapido");
    expect(s.apertadas).toBe(1);
    expect(s.cortes[0].ini_ms - longa[0].fim_ms).toBeGreaterThanOrEqual(FOLGA_FALA_MS);
    expect(longa[1].ini_ms - s.cortes[0].fim_ms).toBeGreaterThanOrEqual(FOLGA_FALA_MS);
  });

  it("régua: silêncio 15 dB abaixo da fala, ou o ruído de fundo quando ele é alto (mas sempre 10 dB abaixo)", () => {
    const ps = falaCom([700, 0]);
    expect(reguaDoAudio(energiaDe(ps), ps)).toEqual({ fala_db: -20, silencio_db: -35 });
    const ruido = energiaDe(ps, (t) => (ps.some((p) => t >= p.ini_ms && t < p.fim_ms) ? null : -33));
    expect(reguaDoAudio(ruido, ps)!.silencio_db).toBe(-30);
  });

  it("a edição automática passa o áudio ao ritmo", () => {
    // Pausas de 500 ms (os cortes automáticos deixam; o ritmo rápido aperta), todas com som de fala dentro.
    const ps = falaCom([...Array.from({ length: 29 }, () => 500), 0]);
    const t: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras: ps, texto: ps.map((p) => p.texto).join(" ") };
    const som = (t2: number) => (ps.some((p) => t2 >= p.fim_ms && t2 < p.fim_ms + 500) ? -21 : null);
    const op = { duracao_s: 40, marca: { cor: "#7C3AED", fonte: "Inter" }, nicho: "moda" };
    const comAudio = edicaoAutomatica(t, { ...op, energia: energiaDe(ps, som) });
    const semAudio = edicaoAutomatica(t, op);
    expect(comAudio.estilo_edicao!.ritmo).toBe("rapido");
    const total = (x: Trecho[]) => x.reduce((s, y) => s + y.fim_ms - y.ini_ms, 0);
    // Sem áudio, o ritmo aperta pelas palavras; com o som em todas as pausas, não tira nada.
    expect(total(comAudio.trechos)).toBeGreaterThan(total(semAudio.trechos));
  });
});

describe("medidas honestas (I1)", () => {
  it("cortes e punch-ins saem separados; a legenda mede o tempo na tela", () => {
    const ps = falaCom(Array.from({ length: 40 }, () => 150));
    const t: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras: ps, texto: "" };
    const e = edicaoAutomatica(t, { duracao_s: 30, marca: { cor: "#7C3AED", fonte: "Inter" } });
    const m = medirEdicao({ ...e, estilo_edicao: { ...estiloPadrao(), movimento: "forte" } }, t);
    expect(m.cortes_min).toBe(0);
    expect(m.punch_ins).toBeGreaterThan(0);
    expect(m.trocas_enquadre_min).toBeGreaterThan(m.cortes_min);
    expect(m.maior_sem_corte_s).toBe(m.duracao_s);
    expect(m.maior_parado_s).toBeLessThan(m.maior_sem_corte_s);
    // Na tela a página fica mais que a fala dela (segura até a próxima).
    expect(m.tela_ms).toBeGreaterThanOrEqual(m.pagina_ms);
    expect(m.cps).toBeGreaterThan(0);
  });
});

describe("zoom com rampa e a escala de cada um (M1, M2)", () => {
  it("cada zoom com a sua escala, em ordem, com rampa de entrada e de saída", () => {
    const f = filtroDoZoom([{ ini_ms: 5000, fim_ms: 6000, escala: 1.09 }, { ini_ms: 800, fim_ms: 2000, escala: 1.15 }])!;
    expect(f.startsWith("zoompan=")).toBe(true);
    expect(f).toContain("0.150*clip((it-0.800)/0.133\\,0\\,1)*clip((2.000-it)/0.133\\,0\\,1)");
    expect(f).toContain("0.090*clip((it-5.000)/0.133\\,0\\,1)*clip((6.000-it)/0.133\\,0\\,1)");
    expect(f.indexOf("it-0.800")).toBeLessThan(f.indexOf("it-5.000"));
    expect(f).toContain(":d=1:s=1080x1920:fps=30");
    expect(filtroDoZoom([{ ini_ms: 0, fim_ms: 100, escala: 1.5 }])).toBeNull();
  });
});

describe("gancho do viral mais alto (M5)", () => {
  it("o gancho no estilo do viral sobe; o de antes fica onde estava", () => {
    const antigo = estilosAss("destaque").gancho.margemV;
    const viral = estilosAss("destaque", { gancho: visualDoGancho(estiloPadrao(), "#7C3AED") }).gancho.margemV;
    expect(viral).toBeLessThan(antigo);
    expect(viral).toBeGreaterThanOrEqual(posicoesPx().ganchoTopoEm(0));
  });
});

describe("VPS declara o que sabe fazer (I3, M6)", () => {
  beforeEach(() => esquecerRecursos());

  const ps = falaCom(Array.from({ length: 30 }, (_, i) => (i % 5 === 4 ? 500 : 150)));
  const t: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras: ps, texto: "" };
  const e = edicaoAutomatica(t, { duracao_s: 30, marca: { cor: "#7C3AED", fonte: "Inter" } });
  const comEstilo = { ...e, gancho_tela: { ...e.gancho_tela, texto: "Três erros que travam a agenda" }, estilo_edicao: { ...estiloPadrao(), movimento: "forte" as const, gancho: { ...estiloPadrao().gancho, fonte: "Anton" } } };
  const v: VideoDaTarefa = { id: "v", conta_id: "w", r2_key: "k", edicao: comEstilo, transcricao: t };
  const cliente = { linkLeitura: () => "https://x.r2.cloudflarestorage.com/a", linkEnvio: () => "https://x.r2.cloudflarestorage.com/b" } as unknown as Parameters<typeof tarefaDeRender>[1];
  const op = { retorno: "https://vozel.ai/api/render/pronto", segredo: "s".repeat(40) };

  it("o /saude lista os recursos; o site lê e guarda por 5 min", async () => {
    let chamadas = 0;
    const f = (async () => { chamadas++; return Response.json({ ok: true, contrato: 2, recursos: [...RECURSOS_MIDIA, "outro"] }); }) as unknown as typeof fetch;
    const r = await recursosDoVps("https://vps", f, 0);
    expect([...r].sort()).toEqual([...RECURSOS_MIDIA].sort());
    await recursosDoVps("https://vps/", f, 1000);
    expect(chamadas).toBe(1);
    const antigo = (async () => Response.json({ ok: true, fila: 0 })) as unknown as typeof fetch;
    expect((await recursosDoVps("https://antigo", antigo, 0)).size).toBe(0);
  });

  it("sem os recursos: render sem zoom e com letra que o VPS antigo tem; amostra nunca sai", () => {
    const tudo = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, op);
    expect(tudo.render!.zooms!.length).toBeGreaterThan(0);
    expect(tudo.render!.ass).toContain(",Anton,");
    const antigo = tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, { ...op, recursos: new Set() });
    expect(antigo.render!.zooms).toBeUndefined();
    expect(antigo.render!.ass).not.toContain(",Anton,");
    expect(antigo.render!.ass).toContain(",Montserrat,");
    expect(() => tarefaDeAmostra(v, cliente, "c", { ...op, recursos: new Set(["zooms"]) })).toThrow(AMOSTRA_INDISPONIVEL);
    expect(legendaAss(comEstilo, t)).toContain(",Anton,");
  });

  it("o provedor do VPS tira os zooms e recusa a amostra quando o /saude não declara", async () => {
    const enviadas: TarefaMidia[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/saude")) return Response.json({ ok: true });
      enviadas.push(JSON.parse(String(init!.body)));
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;
    const p = provedorVps({ url: "https://vps-antigo", segredo: "s".repeat(40), fetch: f });
    await p.enviar(tarefaDeRender(v, cliente, { mp4: "a", capa: "b" }, op));
    expect(enviadas[0].render!.zooms).toBeUndefined();
    await expect(p.enviar(tarefaDeAmostra(v, cliente, "c", op))).rejects.toBeInstanceOf(ErroProvedorMidia);
    expect(enviadas).toHaveLength(1);
  });
});
