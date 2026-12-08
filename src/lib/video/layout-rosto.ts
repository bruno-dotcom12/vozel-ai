// Rodada 22: o layout pela posição do rosto (princípios 2 e 3 do Bruno). Imagem, elemento ou painel NUNCA cobre olhos e boca; se sobraria só a boca ou a sobrancelha, o layout está
// errado. Rosto centralizado e sem área livre em cima ou embaixo: imagem em TELA CHEIA (corte limpo, a pessoa sai da tela e volta logo). Puro.
import { RENDER } from "./contrato";
import { JANELA_BROLL } from "./janela";
import type { Retangulo } from "./broll/elementos";
import type { Layout } from "./broll/plano";
import type { RostoEmPixels } from "./rosto-quadros";

/** Folga ao redor do rosto (px): o detector não pega o cabelo nem a testa inteira. */
export const MARGEM_ROSTO = 40;
/** Acima do rosto detectado ainda há testa e cabelo: sobe a caixa por esta fração da altura dela. */
const CABELO = 0.35;

export const intersecta = (a: Retangulo, b: Retangulo): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const infla = (r: Retangulo, m: number): Retangulo => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });

/** A caixa ANTIGA (cabelo de 35% e folga de 40 px): só a posição da legenda aprovada usa; nada novo. */
export const caixaClassica = (r: RostoEmPixels): Retangulo => infla({ x: r.rosto.x, y: r.rosto.y - r.rosto.h * CABELO, w: r.rosto.w, h: r.rosto.h * (1 + CABELO) }, MARGEM_ROSTO);
/**
 * A caixa do rosto da banca 6 (o Bruno viu cobertura onde a métrica dava 0): o retângulo do detector mais 50% da altura acima (cabelo e testa) e abaixo (queixo e pescoço), 15% da largura
 * de cada lado e a margem de 8% da altura do rosto, para TODOS os rostos do quadro. Elemento nenhum encosta nela.
 */
export const caixaDoRosto = (r: RostoEmPixels): Retangulo => {
  const { x, y, w, h } = r.rosto;
  const m = 0.08 * h;
  const lado = 0.15 * w + m;
  return { x: x - lado, y: y - 0.5 * h - m, w: w + 2 * lado, h: 2 * h + 2 * m };
};
/**
 * Banca 12 (auditoria da 11): a exclusão do QUADRO CHEIO. O rosto detectado com o cabelo/testa de 35% e a folga de 40 px; a caixa ampliada de 50% (pescoço, ombros, cabelo longo) deixa de proibir e
 * vira só alerta no relatório, para o elemento poder ficar no peito/ombros sem encolher o vídeo. Olhos e boca seguem sagrados (`partesSagradas`).
 */
export const caixaJusta = caixaClassica;
/** Olhos (com sobrancelhas) e boca, com folga: o que nada pode cobrir. A posição da legenda aprovada usa esta. */
export const partesSagradas = (r: RostoEmPixels): Retangulo[] => [r.olhos, r.boca].filter((x): x is Retangulo => !!x).map((x) => infla(x, MARGEM_ROSTO / 2));
/**
 * Folga relativa ao tamanho da própria caixa de olhos e de boca, somada à fixa de MARGEM_ROSTO/2. O detector portável (ONNX) deriva essas caixas de 5 pontos e a boca dele só bate em IoU 0,59 com a do
 * Apple Vision; medido nos 5 vídeos da banca (1.240 quadros), com 40% a boca do Apple fica 98% dentro da nossa em 97,3% dos quadros (era 61,5% sem a folga relativa) e os olhos em 98,5% (era 62,7%).
 */
export const FOLGA_RELATIVA_DAS_PARTES = 0.4;
/** As partes sagradas com a folga relativa: o que elementos e imagens respeitam. A legenda aprovada segue com `partesSagradas`, para não mudar de lugar. */
export const partesSagradasReforcadas = (r: RostoEmPixels): Retangulo[] =>
  [r.olhos, r.boca].filter((x): x is Retangulo => !!x).map((x) => {
    const mx = MARGEM_ROSTO / 2 + FOLGA_RELATIVA_DAS_PARTES * x.w;
    const my = MARGEM_ROSTO / 2 + FOLGA_RELATIVA_DAS_PARTES * x.h;
    return { x: x.x - mx, y: x.y - my, w: x.w + 2 * mx, h: x.h + 2 * my };
  });

const MEIA_TELA: Retangulo = { x: 0, y: 0, w: RENDER.largura, h: RENDER.altura / 2 };
const JANELA: Retangulo = { x: JANELA_BROLL.x, y: JANELA_BROLL.y, w: JANELA_BROLL.largura, h: JANELA_BROLL.altura };

/**
 * O layout que a imagem pode ter. Pedida em meia tela: só se TODO rosto do intervalo cabe inteiro na metade de baixo (senão sobraria só a boca ou a sobrancelha). Pedida em janela:
 * só se a moldura não toca a caixa do rosto. Sem rosto detectado no intervalo (não dá para garantir): tela cheia.
 */
export function layoutPeloRosto(rostos: readonly RostoEmPixels[], pedido: Layout): Layout {
  if (pedido === "tela_cheia") return "tela_cheia";
  if (!rostos.length) return "tela_cheia";
  const caixas = rostos.map(caixaDoRosto);
  if (pedido === "meia_tela") return caixas.every((c) => c.y >= MEIA_TELA.h) ? "meia_tela" : "tela_cheia";
  return caixas.some((c) => intersecta(JANELA, c)) ? "tela_cheia" : "janela";
}

/** Faixas livres do quadro (dentro da área segura do Reels) onde cabe um elemento: acima da cabeça, abaixo do queixo (acima da legenda) e os cantos. */
export interface FaixaLivre extends Retangulo {
  /** "topo": a faixa acima da cabeça (qualquer elemento); "canto": ao lado do rosto (só ? e ícone pequenos). */
  tipo: "topo" | "canto" | "baixo";
}
/**
 * A área útil dos elementos (auditoria da Prisma, banca 5): nada acima de y = 270 (13%), nada abaixo de 1440 (75%, a interface do Reels começa ali), margem de 64 px e de 120 px à direita (ícones).
 * A legenda aprovada não muda de lugar; só os elementos e imagens respeitam esta área.
 */
export const AREA_ELEMENTOS: Retangulo = { x: 64, y: 270, w: RENDER.largura - 64 - 120, h: 1440 - 270 };
/** Banca 12 (quadro cheio): a mesma área, mas descendo até 1500 (a interface do Reels começa em 1920 − 420), para o elemento caber no peito sem encolher o vídeo. */
export const AREA_ELEMENTOS_CHEIO: Retangulo = { ...AREA_ELEMENTOS, h: 1500 - AREA_ELEMENTOS.y };
/** Faixa abaixo disto não recebe cartão (a regra de ausência da auditoria: sem 200 px livres, sem cartão). */
export const FAIXA_MINIMA_DO_CARTAO = 200;

export function faixasLivres(rostos: readonly RostoEmPixels[], op: { justa?: boolean } = {}): FaixaLivre[] {
  const area: Retangulo = op.justa ? AREA_ELEMENTOS_CHEIO : AREA_ELEMENTOS;
  const caixas = rostos.map(op.justa ? caixaJusta : caixaDoRosto);
  const topoDoRosto = caixas.length ? Math.min(...caixas.map((c) => c.y)) : area.y + area.h;
  const out: FaixaLivre[] = [];
  if (topoDoRosto - area.y >= FAIXA_MINIMA_DO_CARTAO) out.push({ x: area.x, y: area.y, w: area.w, h: topoDoRosto - area.y, tipo: "topo" });
  // cantos laterais ao nível do rosto, fora da caixa do rosto
  // abaixo do queixo e do pescoço, ainda dentro da área segura (a legenda é descontada por quem chama)
  const fundoDoRosto = caixas.length ? Math.max(...caixas.map((c) => c.y + c.h)) : area.y;
  if (caixas.length && area.y + area.h - fundoDoRosto >= FAIXA_MINIMA_DO_CARTAO) out.push({ x: area.x, y: fundoDoRosto, w: area.w, h: area.y + area.h - fundoDoRosto, tipo: "baixo" });
  for (const lado of ["esq", "dir"] as const) {
    const larg = lado === "esq" ? Math.min(...caixas.map((c) => c.x), area.x + area.w) - area.x : area.x + area.w - Math.max(...caixas.map((c) => c.x + c.w), area.x);
    if (caixas.length && larg >= 180) out.push({ x: lado === "esq" ? area.x : area.x + area.w - larg, y: area.y + 380, w: larg, h: 520, tipo: "canto" });
  }
  return out;
}

/** Onde pôr um elemento de `tamanho` sem tocar olhos, boca nem a caixa do rosto, nem outros elementos do mesmo instante. null se não cabe (o elemento sai). */
export function colocarElemento(tamanho: { w: number; h: number }, rostos: readonly RostoEmPixels[], ocupados: readonly Retangulo[] = [], op: { cantos?: boolean; /** Banca 12: exclusão justa (caixaJusta) e nunca reduz o elemento. */ justa?: boolean } = {}): Retangulo | null {
  // Banca 6: acima da cabeça, depois abaixo do queixo, depois ao lado (faixas estreitas), nunca dentro da caixa ampliada; `ocupados` leva a banda da legenda.
  const ordem = { topo: 0, baixo: 1, canto: 2 } as const;
  const faixas = faixasLivres(rostos, { justa: op.justa }).filter((f) => f.tipo !== "canto" || op.cantos !== false).sort((a, b) => ordem[a.tipo] - ordem[b.tipo]);
  const proibidos = [...rostos.map(op.justa ? caixaJusta : caixaDoRosto), ...rostos.flatMap(partesSagradasReforcadas)];
  // Cabendo inteiro, melhor; senão reduzido (80%, 65%), mantendo a proporção, em qualquer faixa. Quadro cheio (banca 12): nunca reduz.
  for (const k of op.justa ? [1] : [1, 0.8, 0.65]) {
    const t = { w: Math.round(tamanho.w * k), h: Math.round(tamanho.h * k) };
    for (const f of faixas) {
      if (f.w < t.w || f.h < t.h) continue;
      const candidatos: Retangulo[] = [
        { x: f.x + (f.w - t.w) / 2, y: f.y + Math.min(40, (f.h - t.h) / 2), ...t },
        { x: f.x, y: f.y + (f.h - t.h) / 2, ...t },
        { x: f.x + f.w - t.w, y: f.y + (f.h - t.h) / 2, ...t },
      ];
      for (const c of candidatos) if (!proibidos.some((p) => intersecta(c, p)) && !ocupados.some((o) => intersecta(c, infla(o, 20)))) return c;
    }
  }
  return null;
}

/** A área segura do Reels no quadro de 1080x1920 (RENDER.area_segura): sem os 220 px de cima nem os 420 de baixo, e sem as laterais (60 e 140). */
export const AREA_SEGURA_REELS_ANTIGA = { x: RENDER.area_segura.esquerda, y: RENDER.area_segura.topo, w: RENDER.largura - RENDER.area_segura.esquerda - RENDER.area_segura.direita, h: RENDER.altura - RENDER.area_segura.topo - RENDER.area_segura.base } as const;

/**
 * Onde pôr o elemento sobre uma imagem ou vídeo em tela cheia (a pessoa não aparece; os virais põem número, check e seta aqui): dentro da área segura do Reels, no centro (números, palavra,
 * lista, gráfico, comentários) ou no terço de baixo (check, seta, ícone, interrogação), nunca em cima de outro elemento e, quando o elemento continua depois da imagem sobre a pessoa,
 * longe do rosto (`proibidos`). Reduz até 65% se não cabe. null se não há lugar.
 */
export const AREA_SEGURA_REELS = AREA_ELEMENTOS;
export function colocarSobreImagem(tamanho: { w: number; h: number }, ocupados: readonly Retangulo[] = [], modelo = "", proibidos: readonly Retangulo[] = [], op: { /** Banca 12: área até 1500 e nunca reduz o elemento. */ cheio?: boolean } = {}): Retangulo | null {
  const a = op.cheio ? AREA_ELEMENTOS_CHEIO : AREA_SEGURA_REELS;
  const baixo = ["check", "seta", "icone", "interrogacao"].includes(modelo);
  for (const k of op.cheio ? [1] : [1, 0.9, 0.8, 0.65]) {
    const t = { w: Math.round(tamanho.w * k), h: Math.round(tamanho.h * k) };
    if (t.w > a.w || t.h > a.h) continue;
    const x = Math.round(a.x + (a.w - t.w) / 2);
    const centroY = (f: number) => Math.round(a.y + a.h * f - t.h / 2);
    const ys = (baixo ? [0.72, 0.5, 0.28, 0.9, 0.1] : [0.5, 0.3, 0.7, 0.12, 0.88]).map(centroY);
    for (const y of ys) {
      const c = { x, y: Math.min(Math.max(y, a.y), a.y + a.h - t.h), ...t };
      if (!proibidos.some((p) => intersecta(c, p)) && !ocupados.some((o) => intersecta(c, infla(o, 20)))) return c;
    }
  }
  return null;
}

/** Algum dos retângulos de overlay toca olhos ou boca de algum rosto? (a métrica "rosto coberto"). */
export const cobreOlhosOuBoca = (overlays: readonly Retangulo[], rostos: readonly RostoEmPixels[]): boolean =>
  rostos.some((r) => [r.olhos, r.boca].some((p) => p && overlays.some((o) => intersecta(o, p))));
