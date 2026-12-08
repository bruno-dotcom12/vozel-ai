import { describe, expect, it } from "vitest";
import { cenaDeExemplo } from "@/components/editor/cena-exemplo";
import {
  acrescentarLamina,
  apagarCamada,
  apagarLamina,
  atualizarCamada,
  duplicarCamada,
  formaNova,
  moverLamina,
  ordenarCamada,
  textoNovo,
} from "@/components/editor/cena-ops";
import { ajustarAoMover, anguloDoPonteiro, aspecto, focoAoArrastar, redimensionar, type Caixa } from "@/components/editor/geometria";
import { criarHistorico, desfazer, fecharGrupo, LIMITE_HISTORICO, refazer, registrar } from "@/components/editor/historico";
import { cenaSchema, MAX_LAMINAS, type CamadaTexto } from "@/lib/editor/cena";

describe("histórico", () => {
  it("desfaz e refaz; mudança nova apaga o refazer", () => {
    let h = criarHistorico(1);
    h = registrar(h, 2);
    h = registrar(h, 3);
    h = desfazer(h);
    expect(h.presente).toBe(2);
    h = refazer(h);
    expect(h.presente).toBe(3);
    h = desfazer(desfazer(h));
    h = registrar(h, 9);
    expect(h.futuro).toEqual([]);
    expect(desfazer(h).presente).toBe(1);
  });

  it("mudanças do mesmo grupo viram um passo só, até o grupo fechar", () => {
    let h = criarHistorico(0);
    h = registrar(h, 1, "tamanho:a");
    h = registrar(h, 2, "tamanho:a");
    h = registrar(h, 3, "tamanho:a");
    expect(desfazer(h).presente).toBe(0);
    h = registrar(fecharGrupo(h), 4, "tamanho:a");
    expect(desfazer(h).presente).toBe(3);
  });

  it("guarda no máximo o limite de passos", () => {
    let h = criarHistorico(0);
    for (let i = 1; i <= LIMITE_HISTORICO + 20; i++) h = registrar(h, i);
    expect(h.passado).toHaveLength(LIMITE_HISTORICO);
  });
});

describe("operações da cena", () => {
  const cena = cenaDeExemplo();

  it("a cena de exemplo vale no contrato", () => {
    expect(cenaSchema.safeParse(cena).success).toBe(true);
  });

  it("duplicar cria uma cópia deslocada, logo acima, e solta o vínculo com o post", () => {
    const r = duplicarCamada(cena, 0, "gancho");
    const camadas = r.cena.laminas[0].camadas;
    const k = camadas.findIndex((c) => c.id === "gancho");
    const copia = camadas[k + 1] as CamadaTexto;
    expect(copia.id).toBe(r.id);
    expect(copia.vinculo).toBeNull();
    expect(copia.x).toBeCloseTo(camadas[k].x + 0.03);
    expect(cenaSchema.safeParse(r.cena).success).toBe(true);
  });

  it("camada travada não muda nem sai, a não ser destravando", () => {
    const travada = atualizarCamada(cena, 0, "gancho", { travada: true });
    expect(atualizarCamada(travada, 0, "gancho", { x: 0.5 })).toBe(travada);
    expect(apagarCamada(travada, 0, "gancho")).toBe(travada);
    const solta = atualizarCamada(travada, 0, "gancho", { travada: false }, true);
    expect(solta.laminas[0].camadas.find((c) => c.id === "gancho")!.travada).toBe(false);
  });

  it("ordem: para frente, para trás, topo e fundo", () => {
    const ids = (c: typeof cena) => c.laminas[0].camadas.map((x) => x.id);
    expect(ids(ordenarCamada(cena, 0, "marca", "topo")).at(-1)).toBe("marca");
    expect(ids(ordenarCamada(cena, 0, "progresso", "fundo"))[0]).toBe("progresso");
    expect(ids(ordenarCamada(cena, 0, "marca", "frente")).slice(0, 2)).toEqual(["faixa", "marca"]);
    expect(ordenarCamada(cena, 0, "marca", "tras")).toBe(cena);
  });

  it("lâminas: acrescenta em branco ou duplicada, apaga (nunca a última), reordena e para no limite", () => {
    const branca = acrescentarLamina(cena, 0, "branca");
    expect(branca.indice).toBe(1);
    expect(branca.cena.laminas[1].camadas).toEqual([]);
    const copia = acrescentarLamina(cena, 0, "duplicar");
    expect(copia.cena.laminas[1].camadas.map((c) => c.tipo)).toEqual(cena.laminas[0].camadas.map((c) => c.tipo));
    expect(copia.cena.laminas[1].camadas.every((c) => c.tipo !== "texto" || c.vinculo === null)).toBe(true);
    expect(moverLamina(cena, 0, 1).laminas.map((l) => l.id)).toEqual(["lamina-2", "lamina-1"]);
    const uma = apagarLamina(cena, 0);
    expect(apagarLamina(uma, 0)).toBe(uma);
    let cheia = cena;
    for (let i = 0; i < 20; i++) cheia = acrescentarLamina(cheia, 0, "branca").cena;
    expect(cheia.laminas).toHaveLength(MAX_LAMINAS);
  });

  it("texto e forma novos valem no contrato; forma redonda compensa a proporção da lâmina", () => {
    const f = formaNova("circulo", "#ff4a1c", 1 / aspecto("feed"));
    expect(f.w * 1080).toBeCloseTo(f.h * 1350);
    const nova = { ...cena, laminas: [{ ...cena.laminas[0], camadas: [...cena.laminas[0].camadas, textoNovo("titulo", "#000000"), f] }] };
    expect(cenaSchema.safeParse(nova).success).toBe(true);
  });
});

describe("geometria", () => {
  const W = 400;
  const H = 500;
  const caixa: Caixa = { x: 0.25, y: 0.2, w: 0.5, h: 0.4, rotacao: 0 };

  it("canto de baixo à direita cresce para lá; o canto oposto fica parado", () => {
    const r = redimensionar(caixa, "se", 40, 20, W, H);
    expect(r.x).toBeCloseTo(0.25);
    expect(r.y).toBeCloseTo(0.2);
    expect(r.w * W).toBeCloseTo(240);
    expect(r.h * H).toBeCloseTo(220);
  });

  it("canto de cima à esquerda puxa a caixa e mantém o de baixo à direita", () => {
    const r = redimensionar(caixa, "no", -20, -10, W, H);
    expect((r.x + r.w) * W).toBeCloseTo((caixa.x + caixa.w) * W);
    expect((r.y + r.h) * H).toBeCloseTo((caixa.y + caixa.h) * H);
  });

  it("com proporção, os dois lados crescem juntos; texto mexe só na largura", () => {
    const p = redimensionar(caixa, "se", 100, 0, W, H, { proporcao: true });
    expect(p.w / caixa.w).toBeCloseTo(p.h / caixa.h);
    const t = redimensionar(caixa, "e", 40, 90, W, H, { soLargura: true });
    expect(t.h).toBe(caixa.h);
    expect(t.w * W).toBeCloseTo(240);
  });

  it("girada, a alça cresce na direção da própria caixa e o lado oposto não sai do lugar", () => {
    const girada = { ...caixa, rotacao: 90 };
    // Girada 90°, puxar a alça da direita é puxar para baixo na tela.
    const r = redimensionar(girada, "e", 0, 40, W, H);
    expect(r.w * W).toBeCloseTo(240);
    const lado = (c: Caixa) => {
      const cx = (c.x + c.w / 2) * W;
      const cy = (c.y + c.h / 2) * H;
      // Ponto do meio do lado esquerdo, girado.
      return { x: cx, y: cy - (c.w * W) / 2 };
    };
    expect(lado(r).x).toBeCloseTo(lado(girada).x);
    expect(lado(r).y).toBeCloseTo(lado(girada).y);
  });

  it("girar gruda nos ângulos retos e no Shift anda de 15 em 15", () => {
    const c = { x: 0, y: 0 };
    expect(anguloDoPonteiro(c, { x: 0, y: -10 })).toBe(0);
    expect(anguloDoPonteiro(c, { x: 10, y: 0.3 })).toBe(90);
    expect(anguloDoPonteiro(c, { x: 10, y: -3 }, true) % 15).toBe(0);
  });

  it("mover gruda no centro da lâmina e na margem, e devolve as guias", () => {
    const perto = { x: 0.5 - 0.1 + 0.005, y: 0.3, w: 0.2, h: 0.1, rotacao: 0 };
    const r = ajustarAoMover(perto, [], W, H);
    expect(r.x).toBeCloseTo(0.4);
    expect(r.guias).toContainEqual({ eixo: "x", pos: 0.5 });
    const longe = ajustarAoMover({ ...perto, x: 0.33, y: 0.3 }, [], W, H);
    expect(longe.guias).toEqual([]);
    const margem = ajustarAoMover({ ...perto, x: 0.082 }, [], W, H);
    expect(margem.x).toBeCloseTo(0.08);
  });
});

describe("recortar: arrastar a foto muda o foco", () => {
  it("foto larga numa caixa quadrada anda só na horizontal, acompanhando o dedo", () => {
    // Foto 2:1 cobrindo uma caixa 100x100: fica com 200x100, sobra 100 na horizontal.
    const f = focoAoArrastar({ x: 0.5, y: 0.5 }, 20, 30, { w: 100, h: 100 }, { w: 2000, h: 1000 });
    expect(f.x).toBeCloseTo(0.3);
    expect(f.y).toBe(0.5);
  });

  it("aproximar dá sobra nos dois eixos; o foco não passa de 0 a 1", () => {
    const f = focoAoArrastar({ x: 0.5, y: 0.5 }, 0, 10, { w: 100, h: 100 }, { w: 1000, h: 1000 }, 2);
    expect(f.y).toBeCloseTo(0.4);
    expect(focoAoArrastar({ x: 0.1, y: 0.5 }, 500, 0, { w: 100, h: 100 }, { w: 2000, h: 1000 }).x).toBe(0);
    // Sem aproximar e com a mesma proporção, não há o que mover.
    expect(focoAoArrastar({ x: 0.5, y: 0.5 }, 40, 40, { w: 100, h: 100 }, null)).toEqual({ x: 0.5, y: 0.5 });
  });
});
