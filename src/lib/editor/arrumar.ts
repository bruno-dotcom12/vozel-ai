// Arruma a cena depois de um ajuste. (1) Caixas de texto da mesma coluna: quando uma muda de altura (tamanho, texto,
// fonte, largura), as de baixo andam o mesmo tanto, então o espaço entre elas fica o do modelo; título maior não
// encosta no subtítulo, título menor não deixa vão. Se o grupo passar do limite de baixo (barra de progresso, fim da
// lâmina), ele sobe até onde houver espaço. (2) Contraste: texto e bloco (marca, autor, "1 / 6", "DESLIZE") sobre o
// fundo em que estão (cor da lâmina ou forma por baixo) ficam legíveis. Puro: roda no servidor e no navegador.
import { contrastRatio, ensureContrast } from "@/lib/color";
import { alturaTexto } from "@/lib/render/templates";
import { TAMANHOS } from "@/lib/render/tema";
import { LARGURA_REFERENCIA, type Camada, type CamadaImagem, type CamadaTexto, type Cena, type Lamina } from "./cena";
import { focoNaCaixa, type FotoInfo } from "./do-modelo";

/** Margem de cima e de baixo da lâmina, e o respiro mínimo entre o grupo e o que está acima ou abaixo dele. */
const MARGEM = 0.04;
const FOLGA = 0.012;
/** Mudança de altura menor que isto (fração da lâmina) não mexe em nada. */
const MUDANCA_MINIMA = 0.003;

/** Altura estimada da caixa de texto, em fração da altura da lâmina (a mesma conta do modelo, alturaTexto). */
export function alturaDaCaixa(c: CamadaTexto, cena: Pick<Cena, "tamanho">): number {
  const { w: W, h: H } = TAMANHOS[cena.tamanho];
  const fs = (c.tamanho * W) / LARGURA_REFERENCIA;
  const etiqueta = c.fundo ? fs * 2.2 : 0;
  const largura = Math.max(fs, c.w * W - etiqueta);
  const larguraChar = (c.fonte === "titulo" || c.peso >= 700 ? 0.54 : 0.5) * (c.maiusculas ? 1.12 : 1) + c.espacamento;
  const texto = c.maiusculas ? c.texto.toUpperCase() : c.texto;
  const px = texto.split("\n").reduce((s, par) => s + (par.trim() ? alturaTexto(par, largura, fs, c.entrelinha, larguraChar) : fs * c.entrelinha), 0);
  return (px + (c.fundo ? fs : 0)) / H;
}

/** Altura atual da camada (a medida no editor quando há, senão a estimada). */
function alturaDe(c: Camada, cena: Pick<Cena, "tamanho">): number {
  if (c.h > 0) return c.h;
  return c.tipo === "texto" ? alturaDaCaixa(c, cena) : 0;
}

/** As duas caixas dividem a mesma coluna (sobreposição horizontal de pelo menos 30% da mais estreita). */
function mesmaColuna(a: Camada, b: Camada): boolean {
  const comum = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  return comum > 0.3 * Math.min(a.w, b.w);
}

const CAMPOS_DE_ALTURA = ["texto", "tamanho", "fonte", "peso", "entrelinha", "espacamento", "maiusculas", "w", "fundo"] as const;

function mudouAltura(a: CamadaTexto, d: CamadaTexto): boolean {
  return CAMPOS_DE_ALTURA.some((k) => a[k] !== d[k]);
}

/**
 * Reposiciona, lâmina a lâmina, as caixas de texto abaixo de cada caixa que mudou de altura entre `antes` e `depois`.
 * `fixas`: caixas que o ajuste posicionou de propósito (não andam). Caixa que cresceu e não cabe nem subindo o grupo
 * fica no maior tamanho que cabe (nunca menor que o de antes). Devolve uma cópia e as caixas que foram reduzidas.
 */
export function reorganizarColunas(antes: Cena, depois: Cena, fixas: Set<string> = new Set()): Cena & { reduzidas?: string[] } {
  const cena: Cena = structuredClone(depois);
  const reduzidas: string[] = [];
  for (const l of cena.laminas) {
    const velha = antes.laminas.find((x) => x.id === l.id);
    if (!velha) continue;
    const anteriores = new Map(velha.camadas.map((c) => [c.id, c]));
    const mudadas = l.camadas
      .filter((c): c is CamadaTexto => {
        const a = anteriores.get(c.id);
        return c.tipo === "texto" && a?.tipo === "texto" && !c.rotacao && mudouAltura(a, c);
      })
      .sort((a, b) => a.y - b.y);
    for (const c of mudadas) {
      const a = anteriores.get(c.id) as CamadaTexto;
      const retrato = l.camadas.map((x) => ({ x, y: x.y, h: x.h }));
      const pedido = c.tamanho;
      for (let tentativa = 0; tentativa < 12; tentativa++) {
        const sobra = acomodar(l, cena, a, c, fixas);
        if (sobra <= 0.002 || c.tamanho <= a.tamanho) break;
        // Não coube: volta as posições e tenta um pouco menor, até o tamanho de antes.
        for (const r of retrato) { r.x.y = r.y; r.x.h = r.h; }
        c.tamanho = Math.max(a.tamanho, Math.round(c.tamanho * 0.94 * 10) / 10);
      }
      if (c.tamanho < pedido) reduzidas.push(`${l.id}/${c.id}`);
    }
  }
  return Object.assign(cena, reduzidas.length ? { reduzidas } : {});
}

/** Mede a caixa, anda as de baixo e sobe o grupo se passou. Devolve quanto ainda passa do limite (0 se coube). */
function acomodar(l: Lamina, cena: Pick<Cena, "tamanho">, a: CamadaTexto, c: CamadaTexto, fixas: Set<string>): number {
  const estAntes = alturaDaCaixa(a, cena);
  const estDepois = alturaDaCaixa(c, cena);
  // A altura medida no editor vale mais que a estimada; a estimativa dá só a proporção da mudança.
  const hAntes = a.h > 0 ? a.h : estAntes;
  const hDepois = Math.min(2, a.h > 0 && estAntes > 0 ? (a.h * estDepois) / estAntes : estDepois);
  const delta = hDepois - hAntes;
  c.h = Math.max(0, hDepois);
  if (Math.abs(delta) < MUDANCA_MINIMA) return 0;
  const baseAntiga = c.y + hAntes;
  const abaixo = l.camadas.filter((x) => x !== c && x.tipo === "texto" && !x.rotacao && !fixas.has(x.id) && x.y >= baseAntiga - 0.02 && mesmaColuna(x, c));
  for (const x of abaixo) x.y += delta;
  return subirSePassou(l, cena, c, abaixo);
}

/**
 * O grupo (a caixa e as de baixo) passou do limite de baixo: sobe o que precisar, sem invadir o que está acima.
 * Devolve quanto ainda passa depois de subir.
 */
function subirSePassou(l: Lamina, cena: Pick<Cena, "tamanho">, c: CamadaTexto, abaixo: Camada[]): number {
  const grupo = new Set<Camada>([c, ...abaixo]);
  const base = Math.max(...[...grupo].map((x) => x.y + alturaDe(x, cena)));
  const fora = l.camadas.filter((x) => !grupo.has(x) && mesmaColuna(x, c));
  // Limite de baixo: o primeiro elemento que não é texto (progresso, forma, foto) abaixo do topo da caixa, ou a margem.
  const limite = Math.min(1 - MARGEM, ...fora.filter((x) => x.tipo !== "texto" && x.y > c.y + 0.005).map((x) => x.y));
  const passou = base - (limite - FOLGA);
  if (passou <= 0) return 0;
  const teto = Math.max(MARGEM, ...fora.filter((x) => x.y + alturaDe(x, cena) <= c.y + 0.005).map((x) => x.y + alturaDe(x, cena) + FOLGA));
  const sobe = Math.min(passou, Math.max(0, c.y - teto));
  for (const x of grupo) x.y -= sobe;
  return passou - sobe;
}

/** A cor do que está atrás da camada: a forma por baixo que cobre o centro dela, ou a cor da lâmina. null: foto. */
function fundoAtras(l: Lamina, indice: number): string | null {
  const c = l.camadas[indice];
  const cx = c.x + c.w / 2;
  const cy = c.y + (c.h || 0.02) / 2;
  for (let j = indice - 1; j >= 0; j--) {
    const x = l.camadas[j];
    const cobre = cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h;
    if (!cobre || x.opacidade < 0.6) continue;
    if (x.tipo === "forma" && x.forma !== "linha") return x.cor;
    if (x.tipo === "imagem") return null;
  }
  return l.fundo.tipo === "cor" ? l.fundo.cor : null;
}

/** Contraste mínimo: texto grande (48 px ou mais na largura de 1080) pede 3, o resto 4,5. */
const minimo = (tamanho: number) => (tamanho >= 48 ? 3 : 4.5);

/**
 * Deixa legíveis os textos e blocos das lâminas pedidas (as que mudaram de fundo) e as camadas pedidas (as que
 * mudaram de cor). A cor só muda o necessário (clareia ou escurece a mesma cor). Devolve uma cópia e quantas mudou.
 */
export function garantirContraste(entrada: Cena, laminas: Set<string>, camadas: Set<string> = new Set()): { cena: Cena; ajustadas: number } {
  const cena: Cena = structuredClone(entrada);
  let ajustadas = 0;
  const trocar = <T extends string>(atual: T, fundo: string, min: number): string => {
    if (contrastRatio(atual, fundo) >= min) return atual;
    ajustadas++;
    return ensureContrast(atual, fundo, min);
  };
  for (const l of cena.laminas) {
    const todas = laminas.has(l.id);
    l.camadas.forEach((c, i) => {
      if (!todas && !camadas.has(`${l.id}/${c.id}`)) return;
      if (c.tipo === "texto") {
        const fundo = c.fundo ?? fundoAtras(l, i);
        if (fundo) c.cor = trocar(c.cor, fundo, minimo(c.tamanho));
        return;
      }
      if (c.tipo !== "bloco") return;
      const fundo = fundoAtras(l, i);
      if (!fundo) return;
      // Marca em letra grande pede 3; nome, @, "1 / 6" e "DESLIZE" são letra pequena.
      c.cor = trocar(c.cor, fundo, c.bloco === "marca" ? 3 : 4.5);
      // Avatar sem logo e barra de progresso: se sumirem no fundo, ficam na cor do texto do bloco.
      if (c.corSecundaria && contrastRatio(c.corSecundaria, fundo) < (c.bloco === "progresso" ? 3 : 1.5)) {
        c.corSecundaria = c.cor;
        ajustadas++;
      }
    });
  }
  return { cena, ajustadas };
}

/** Opções de laminaComFoto: foco pronto, ou as medidas e o rosto da foto para calcular o foco da faixa. */
export interface OpcoesFotoNaLamina {
  foco?: { x: number; y: number } | null;
  fotoInfo?: FotoInfo | null;
}

/** A faixa da foto do modelo: metade de cima (retrato e quadrado) ou 44% da esquerda (paisagem), em fração da lâmina. */
export function faixaDaFotoNaLamina(cena: Pick<Cena, "tamanho">): { x: number; y: number; w: number; h: number; paisagem: boolean } {
  const { w, h } = TAMANHOS[cena.tamanho];
  return w > h * 1.1 ? { x: 0, y: 0, w: 0.44, h: 1, paisagem: true } : { x: 0, y: 0, w: 1, h: 0.5, paisagem: false };
}

/**
 * Põe uma foto numa lâmina que não tem espaço para ela, como o modelo com foto: a foto na faixa de cima (ou na
 * coluna da esquerda, na paisagem) e textos e blocos no espaço que sobra, na mesma ordem e com o mesmo espaço entre
 * eles. Se não couberem, tudo diminui na mesma proporção (letra, altura e espaço). A barra de progresso fica onde
 * está. Lâmina que já tem foto só troca a foto; fundo de foto troca o fundo. Devolve uma cópia.
 */
export function laminaComFoto(entrada: Cena, indice: number, src: string, op: OpcoesFotoNaLamina = {}): Cena {
  const cena: Cena = structuredClone(entrada);
  const l = cena.laminas[Math.max(0, Math.min(cena.laminas.length - 1, indice))];
  const { w: W, h: H } = TAMANHOS[cena.tamanho];
  const faixa = faixaDaFotoNaLamina(cena);
  const focoPara = (caixa: { w: number; h: number }) => op.foco ?? focoNaCaixa(op.fotoInfo, caixa) ?? { x: 0.5, y: 0.5 };
  // Já tem foto: só a troca (o lugar dela na arte fica).
  const atual = l.camadas.filter((c): c is CamadaImagem => c.tipo === "imagem" && !c.logo).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (atual) {
    Object.assign(atual, { src, foco: focoPara({ w: atual.w * W, h: atual.h * H }) });
    delete atual.zoom;
    return cena;
  }
  if (l.fundo.tipo === "imagem") {
    l.fundo = { ...l.fundo, src, foco: focoPara({ w: W, h: H }) };
    delete l.fundo.zoom;
    return cena;
  }
  const u = Math.min(W, H) / LARGURA_REFERENCIA;
  const pad = 72 * u;
  // Área do conteúdo: abaixo da faixa (44 px de respiro, como no modelo) ou à direita dela (60 px).
  const area = faixa.paisagem
    ? { x: faixa.w + (60 * u) / W, topo: pad / H, w: 1 - faixa.w - (60 * u) / W - pad / W }
    : { x: null as number | null, topo: faixa.h + (44 * u) / H, w: null as number | null };
  const progresso = l.camadas.find((c) => c.tipo === "bloco" && c.bloco === "progresso");
  const base = Math.min(1 - pad / H, progresso ? progresso.y - FOLGA : 1);
  const moveis = l.camadas.filter((c) => (c.tipo === "texto" || c.tipo === "bloco") && c !== progresso).sort((a, b) => a.y - b.y);
  if (moveis.length) {
    // Paisagem: tudo vai para a coluna da direita, com a largura da coluna.
    if (area.x !== null && area.w !== null) {
      for (const c of moveis) {
        c.x = area.x;
        c.w = Math.min(c.w, area.w);
        if (c.tipo === "texto") c.h = alturaDaCaixa(c, cena);
      }
    }
    const topo = Math.min(...moveis.map((c) => c.y));
    const fundo = Math.max(...moveis.map((c) => c.y + alturaDe(c, cena)));
    const cabe = base - area.topo;
    const k = Math.min(1, cabe / Math.max(1e-3, fundo - topo));
    for (const c of moveis) {
      c.y = area.topo + (c.y - topo) * k;
      if (k < 1) {
        if (c.tipo === "texto") {
          c.tamanho = Math.max(8, Math.round(c.tamanho * k * 10) / 10);
          c.h = alturaDaCaixa(c, cena);
        } else {
          c.w *= k;
          c.h *= k;
        }
      }
    }
    // Sem sobrepor: cada caixa começa depois da de cima (a estimativa de altura muda com a letra menor).
    for (let i = 1; i < moveis.length; i++) {
      const cima = moveis[i - 1];
      if (mesmaColuna(cima, moveis[i])) moveis[i].y = Math.max(moveis[i].y, cima.y + alturaDe(cima, cena) + FOLGA / 2);
    }
  }
  const ids = new Set(l.camadas.map((c) => c.id));
  let n = 1;
  while (ids.has(`i${n}`)) n++;
  const foto: CamadaImagem = {
    id: `i${n}`, tipo: "imagem", x: faixa.x, y: faixa.y, w: faixa.w, h: faixa.h, rotacao: 0, opacidade: 1, travada: false,
    src, recorte: "cobrir", foco: focoPara({ w: faixa.w * W, h: faixa.h * H }), raio: 0, logo: false,
  };
  // A foto vai atrás de textos e blocos, mas na frente de forma grande que cubra a faixa (um fundo desenhado).
  const cobreFaixa = (c: Camada) => c.tipo === "forma" && c.forma !== "linha" && c.w * c.h >= 0.3 && c.x <= faixa.x + 0.01 && c.y <= faixa.y + 0.01;
  const depoisDe = l.camadas.reduce((ultimo, c, i) => (cobreFaixa(c) ? i : ultimo), -1);
  l.camadas.splice(depoisDe + 1, 0, foto);
  return cena;
}
