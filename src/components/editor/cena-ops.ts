import { MAX_CAMADAS, MAX_LAMINAS, type Camada, type CamadaForma, type CamadaTexto, type Cena, type Fundo, type Lamina } from "@/lib/editor/cena";

/**
 * Operações puras sobre a cena, usadas pelo editor. Nenhuma muda a cena recebida: devolvem uma nova.
 * Operação que não se aplica (camada travada, limite de lâminas) devolve a mesma cena, para o histórico não
 * registrar um passo vazio.
 */

let contador = 0;
/** Id curto e único na página (cabe no limite de 40 do contrato). */
export function novoId(prefixo: string): string {
  contador = (contador + 1) % 1e6;
  return `${prefixo}-${Date.now().toString(36)}${contador.toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 40);
}

function trocarLamina(cena: Cena, indice: number, f: (l: Lamina) => Lamina): Cena {
  const atual = cena.laminas[indice];
  if (!atual) return cena;
  const nova = f(atual);
  if (nova === atual) return cena;
  return { ...cena, laminas: cena.laminas.map((l, i) => (i === indice ? nova : l)) };
}

export function acharCamada(cena: Cena, lamina: number, id: string | null): Camada | null {
  if (!id) return null;
  return cena.laminas[lamina]?.camadas.find((c) => c.id === id) ?? null;
}

/** Muda campos de uma camada. `forcar` deixa mexer em camada travada (destravar, por exemplo). */
export function atualizarCamada(cena: Cena, lamina: number, id: string, patch: Partial<Camada>, forcar = false): Cena {
  return trocarLamina(cena, lamina, (l) => {
    let mudou = false;
    const camadas = l.camadas.map((c) => {
      if (c.id !== id || (c.travada && !forcar)) return c;
      mudou = true;
      return { ...c, ...patch } as Camada;
    });
    return mudou ? { ...l, camadas } : l;
  });
}

export function apagarCamada(cena: Cena, lamina: number, id: string): Cena {
  return trocarLamina(cena, lamina, (l) => {
    const alvo = l.camadas.find((c) => c.id === id);
    if (!alvo || alvo.travada) return l;
    return { ...l, camadas: l.camadas.filter((c) => c.id !== id) };
  });
}

/** Cópia um pouco deslocada, logo acima da original. Devolve a cena e o id novo (null se não deu). */
export function duplicarCamada(cena: Cena, lamina: number, id: string): { cena: Cena; id: string | null } {
  const l = cena.laminas[lamina];
  const k = l?.camadas.findIndex((c) => c.id === id) ?? -1;
  if (!l || k < 0 || l.camadas.length >= MAX_CAMADAS) return { cena, id: null };
  const original = l.camadas[k];
  const copia = { ...original, id: novoId(original.tipo), x: original.x + 0.03, y: original.y + 0.03, travada: false } as Camada;
  // A cópia de uma caixa ligada ao post não fica ligada: senão as duas brigariam pelo mesmo campo.
  if (copia.tipo === "texto") (copia as CamadaTexto).vinculo = null;
  const camadas = [...l.camadas.slice(0, k + 1), copia, ...l.camadas.slice(k + 1)];
  return { cena: trocarLamina(cena, lamina, () => ({ ...l, camadas })), id: copia.id };
}

/** Tipo do arrastar de uma foto do painel para a lâmina (dados em JSON: src, largura, altura e foco). */
export const TIPO_ARRASTE_FOTO = "application/x-vozel-foto";

/**
 * Camada de imagem nova com a proporção da foto, com 60% da largura, centrada em `centro` (fração da lâmina) e
 * sem sair dela. `prop` é altura/largura da lâmina.
 */
export function imagemNova(src: string, largura: number, altura: number, prop: number, foco = { x: 0.5, y: 0.5 }, centro = { x: 0.5, y: 0.5 }): Camada {
  const w = 0.6;
  const h = Math.min(0.9, (w * (altura / Math.max(1, largura))) / prop);
  const x = Math.min(1 - w, Math.max(0, centro.x - w / 2));
  const y = Math.min(1 - h, Math.max(0, centro.y - h / 2));
  return { id: novoId("imagem"), tipo: "imagem", src, x, y, w, h, rotacao: 0, opacidade: 1, travada: false, recorte: "cobrir", foco, raio: 0, logo: false };
}

export function acrescentarCamada(cena: Cena, lamina: number, camada: Camada): Cena {
  return trocarLamina(cena, lamina, (l) => (l.camadas.length >= MAX_CAMADAS ? l : { ...l, camadas: [...l.camadas, camada] }));
}

export type Ordem = "frente" | "tras" | "topo" | "fundo";

/** Trazer para frente, mandar para trás (um passo) ou para o topo e o fundo. */
export function ordenarCamada(cena: Cena, lamina: number, id: string, ordem: Ordem): Cena {
  return trocarLamina(cena, lamina, (l) => {
    const k = l.camadas.findIndex((c) => c.id === id);
    if (k < 0) return l;
    const destino = ordem === "topo" ? l.camadas.length - 1 : ordem === "fundo" ? 0 : ordem === "frente" ? Math.min(l.camadas.length - 1, k + 1) : Math.max(0, k - 1);
    if (destino === k) return l;
    const camadas = [...l.camadas];
    const [c] = camadas.splice(k, 1);
    camadas.splice(destino, 0, c);
    return { ...l, camadas };
  });
}

export function mudarFundo(cena: Cena, lamina: number, fundo: Fundo): Cena {
  return trocarLamina(cena, lamina, (l) => ({ ...l, fundo }));
}

/** Lâmina nova depois de `depoisDe`: em branco (com o fundo da atual, se for cor) ou cópia dela. */
export function acrescentarLamina(cena: Cena, depoisDe: number, modo: "branca" | "duplicar"): { cena: Cena; indice: number } {
  if (cena.laminas.length >= MAX_LAMINAS) return { cena, indice: depoisDe };
  const base = cena.laminas[depoisDe] ?? cena.laminas[cena.laminas.length - 1];
  const nova: Lamina =
    modo === "duplicar"
      ? { ...base, id: novoId("lamina"), camadas: base.camadas.map((c) => ({ ...c, id: novoId(c.tipo), ...(c.tipo === "texto" ? { vinculo: null } : {}) }) as Camada) }
      : { id: novoId("lamina"), fundo: base.fundo.tipo === "cor" ? base.fundo : { tipo: "cor", cor: "#ffffff" }, camadas: [] };
  const indice = Math.min(depoisDe + 1, cena.laminas.length);
  const laminas = [...cena.laminas.slice(0, indice), nova, ...cena.laminas.slice(indice)];
  return { cena: { ...cena, laminas }, indice };
}

export function apagarLamina(cena: Cena, indice: number): Cena {
  if (cena.laminas.length <= 1 || !cena.laminas[indice]) return cena;
  return { ...cena, laminas: cena.laminas.filter((_, i) => i !== indice) };
}

export function moverLamina(cena: Cena, de: number, para: number): Cena {
  if (de === para || !cena.laminas[de] || para < 0 || para >= cena.laminas.length) return cena;
  const laminas = [...cena.laminas];
  const [l] = laminas.splice(de, 1);
  laminas.splice(para, 0, l);
  return { ...cena, laminas };
}

/** Caixas de texto prontas do trilho "Texto", no estilo da marca. */
export function textoNovo(estilo: "titulo" | "subtitulo" | "corpo", cor: string): CamadaTexto {
  const t = {
    titulo: { texto: "Um título que para o dedo", tamanho: 88, peso: 800 as const, fonte: "titulo", y: 0.36 },
    subtitulo: { texto: "Um subtítulo para explicar", tamanho: 52, peso: 700 as const, fonte: "titulo", y: 0.46 },
    corpo: { texto: "Um texto corrido, curto e direto, com a sua voz.", tamanho: 36, peso: 400 as const, fonte: "corpo", y: 0.54 },
  }[estilo];
  return {
    id: novoId("texto"),
    tipo: "texto",
    x: 0.1,
    y: t.y,
    w: 0.8,
    h: 0,
    rotacao: 0,
    opacidade: 1,
    travada: false,
    texto: t.texto,
    fonte: t.fonte,
    tamanho: t.tamanho,
    peso: t.peso,
    italico: false,
    cor,
    alinhamento: "esquerda",
    entrelinha: estilo === "corpo" ? 1.35 : 1.1,
    espacamento: 0,
    maiusculas: false,
    riscado: false,
    destaque: null,
    fundo: null,
    vinculo: null,
  };
}

/** Formas do trilho "Elementos". */
export function formaNova(forma: CamadaForma["forma"], cor: string, aspecto: number): CamadaForma {
  // Círculo e quadrado saem redondos na lâmina: a altura em fração compensa a proporção da lâmina.
  const w = forma === "linha" ? 0.5 : 0.3;
  const h = forma === "linha" ? 0.006 : 0.3 * aspecto;
  return { id: novoId("forma"), tipo: "forma", forma, x: 0.5 - w / 2, y: 0.5 - h / 2, w, h, rotacao: 0, opacidade: 1, travada: false, cor, raio: 0, borda: null, sombra: null };
}
