// Caixas de texto de cada molde: largura, altura e faixa de fonte de cada texto da arte. O desenho
// (templates.tsx) e a medição (mede.ts) leem daqui, para o portão medir exatamente o que a arte vai desenhar.
// Os moldes antigos (capa, chamada final, lista, citação, dado, bastidor) repetem os números que já estavam no
// desenho. Puro (sem Node).
import type { PostGerado, TemplateId } from "@/lib/types";
import { semRepetirDestaque, subDaCapa } from "./capa-viral";

/**
 * R15C (decisão do Bruno; 04 e D1): o corpo nunca fica abaixo do piso numa lâmina de 1080 de largura ("ninguém quer
 * dar zoom"). O texto que não cabe nem no piso estoura na medição (mede.ts): o portão devolve à Forja, que divide a
 * lâmina, em vez de a arte encolher a letra. R19 (Bruno, notas do B1; Vitral A1): o piso sobe de 36 para 40 px, perto dos 44 do desenho pelo DNA.
 */
export const PISO_CORPO = 40;
import { planoDoCarrossel, semRotulo, type PlanoSlide } from "./visual";
import { frasePartida } from "./frase-partida";

/**
 * R18 (nota do Bruno: "ficou muito espaço em branco; pode deixar as letras um pouco maiores, não precisa preencher toda a
 * folha"): o teto da letra (px numa lâmina de 1080) dos textos das lâminas SEM foto. Os tetos de antes (grifo 64, liso 50 e
 * 100, passo 48, item 50, antes e depois 58) deixavam a lâmina de frase curta com mais da metade vazia. O texto que não cabe
 * continua encolhendo até o piso (36); o editor e o portão leem as mesmas caixas, então saem juntos.
 */
export const TETO_LAMINA_DE_TEXTO = { grifo: 84, lisoTitulo: 112, lisoTexto: 60, passoTexto: 56, checklistItem: 60, comparacao: 72 } as const;

export type CampoMedido = "marca" | "arroba" | "titulo" | "texto" | "gancho" | "item";

export interface CaixaTexto {
  campo: CampoMedido;
  texto: string;
  largura: number;
  altura: number;
  max: number;
  min: number;
  /** Entrelinha. */
  lh: number;
  /** Largura média do caractere em frações do tamanho da fonte. */
  lc: number;
  /** Acima disso é parede de texto (palavras). */
  palavrasMax?: number;
}

/** O fio de prints (`fio: true` no post) é medido tweet por tweet, com a letra única dele (mede.ts). */
export type PostMedido = Pick<PostGerado, "gancho" | "slides"> & Partial<Pick<PostGerado, "destaque" | "rede_principal" | "viral_origem">> & { fio?: boolean };

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
/** Mesmo efeito do limpar do templates.tsx (sem emoji e sem [PREENCHER]), sem depender dele. */
export const textoDaArte = (s: string) =>
  (s ?? "").replace(EMOJI, "").replace(/\s*\[PREENCHER[^\]]*\]\s*/gi, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/\s{2,}/g, " ").trim();

/** Linhas que um texto ocupa numa largura, estimando a largura média do caractere. */
export function contarLinhas(texto: string, largura: number, fs: number, lc: number) {
  const porLinha = Math.max(1, Math.floor(largura / (fs * lc)));
  let linhas = 1, atual = 0;
  for (const p of textoDaArte(texto).split(" ")) {
    const n = p.length + (atual ? 1 : 0);
    if (atual + n > porLinha) {
      linhas++;
      atual = p.length;
    } else atual += n;
  }
  return linhas;
}

/**
 * Linhas de um texto com as quebras que o motor escreveu: cada linha não vazia começa uma linha nova (a linha vazia não
 * conta). Auditoria curta (R16): a MESMA conta para a arte (templates.tsx, caber) e para o divisor (causa.ts); antes eram
 * duas, e a do divisor contava a linha vazia.
 */
export function linhasComQuebras(texto: string, largura: number, fs: number, lc: number) {
  return texto
    .split(/\r?\n/)
    .map(textoDaArte)
    .filter(Boolean)
    .reduce((n, linha) => n + contarLinhas(linha, largura, fs, lc), 0);
}

/** Maior fonte (de 2 em 2) que cabe na caixa; se nenhuma couber, a mínima. */
export function fonteDaCaixa(c: Pick<CaixaTexto, "texto" | "largura" | "altura" | "max" | "min" | "lh" | "lc">) {
  for (let s = c.max; s > c.min; s -= 2) if (contarLinhas(c.texto, c.largura, s, c.lc) * s * c.lh <= c.altura) return s;
  return c.min;
}

/**
 * O texto cabe na caixa com a fonte mínima? Folga padrão de 10%: a caixa é a fatia do molde, não a borda do card.
 * Nome e @ do print medem sem folga (a caixa deles é o limite de linhas).
 */
export function cabe(c: CaixaTexto, folga = 1.1) {
  return !c.texto || contarLinhas(c.texto, c.largura, c.min, c.lc) * c.min * c.lh <= c.altura * folga + 0.01;
}

/**
 * R16 (decisão do Bruno na prova 2, opção A): a continuação do divisor (`continua: true`) sai sem o título da lâmina de
 * origem: só o corpo, seguindo a frase, na letra do corpo. Antes ela repetia título e foto e lia como lâmina duplicada.
 * A continuação sem corpo (só título) segue com ele. Uma regra só para a arte (sem DNA e pelo DNA), a medição e o editor.
 */
export const tituloDaLamina = (s: { titulo?: string; texto?: string; continua?: unknown }) => (s.continua === true && (s.texto ?? "").trim() ? "" : (s.titulo ?? ""));
/**
 * R16 (Bruno, amostra v2: "Por que a erva queima" numa fonte e "a minha boca?" em outra, dentro do mesmo texto): o título
 * que é o começo de uma frase que o texto termina. Depois da auditoria de cobertura (M1), a regra é uma só, combinada com
 * o motor (render/frase-partida.ts): a arte junta só a frase que continua, numa letra só; a inteira e a sem sentido (que
 * o portão do motor barra) ficam separadas.
 */
export function tituloCortado(titulo: string, texto: string): boolean {
  return frasePartida(textoDaArte(titulo), textoDaArte(texto)) === "continua";
}

/**
 * A frase que o título começa e o texto termina, desenhada num estilo só (uma frase, uma fonte). O título sobe até o fim
 * da primeira frase do texto (o ponto, a interrogação, a exclamação ou a quebra de linha) e o resto fica no texto: a
 * frase fica na letra do título, menor quando é longa (no corpo, a lâmina ficava fraca e vazia: 65% sem nada no pets da
 * v2). Só a frase que passa de PALAVRAS_TITULO_INTEIRO vai toda para o texto (título vazio): é parágrafo, não título.
 */
export const PALAVRAS_TITULO_INTEIRO = 28;
import { decisoesBrunoR21Ligada, mesmaFraseVisivel } from "@/lib/motor/decisoes-bruno-r21";
import { semPrefixoRepetido, semRepeticaoColada } from "@/lib/qualidade/repeticao-r21";
export function fraseInteira<S extends { titulo: string; texto: string }>(s0: S): S {
  // R21 (princípio 18): o trecho repetido entre título e texto, ou colado na frase, não chega à arte (rede de segurança da arte).
  let s = s0;
  if (decisoesBrunoR21Ligada()) {
    const sem = semPrefixoRepetido(s.titulo, s.texto);
    const titulo = semRepeticaoColada(sem.titulo), texto = semRepeticaoColada(sem.texto);
    if (titulo !== s.titulo || texto !== s.texto) s = { ...s, titulo, texto };
  }
  if (decisoesBrunoR21Ligada() && mesmaFraseVisivel(s.titulo, s.texto)) return { ...s, texto: "" };
  if (!tituloCortado(s.titulo, s.texto)) return s;
  const texto = s.texto.replace(/^\s+/, "");
  const quebra = texto.search(/\r?\n/);
  const ponto = /[.!?…]+["”’')\]]*(?=\s|$)/.exec(texto);
  const fimPonto = ponto ? ponto.index + ponto[0].length : -1;
  const fim = [quebra, fimPonto].filter((n) => n >= 0).reduce((a, b) => Math.min(a, b), texto.length);
  const titulo = `${s.titulo.trim()} ${texto.slice(0, fim).trim()}`;
  const resto = texto.slice(fim).replace(/^\s+/, "");
  if (contarPalavras(titulo) > PALAVRAS_TITULO_INTEIRO) return { ...s, titulo: "", texto: `${s.titulo.trim()} ${texto}` };
  return { ...s, titulo, texto: resto };
}

/** A lâmina como ela é desenhada (a continuação sem o título; a frase partida entre título e texto num estilo só). */
export const laminaParaDesenho = <S extends { titulo: string; texto: string; continua?: unknown }>(s: S): S => fraseInteira(s.continua === true && tituloDaLamina(s) !== s.titulo ? { ...s, titulo: "" } : s);

export const contarPalavras = (s: string) => textoDaArte(s).split(" ").filter(Boolean).length;

/**
 * @ inventado a partir do nome, curto: as primeiras palavras que importam até uns 16 caracteres
 * ("Meireles & Prado Advocacia para Pequenos Negócios" vira @meirelesprado).
 */
export function arrobaDoNomeCurta(nome: string) {
  const partes = textoDaArte(nome).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((p) => p && !/^(e|de|da|do|das|dos|para|com|a|o)$/.test(p));
  let out = "";
  for (const p of partes) {
    if (out && out.length + p.length > 16) break;
    out += p;
  }
  return "@" + (out || "marca");
}

// ---------------------------------------------------------------- moldes do carrossel

interface Geo {
  w: number;
  h: number;
  u: number;
  paisagem: boolean;
  /** Largura útil (sem o padding da moldura). */
  areaW: number;
}

export const geometria = (w: number, h: number): Geo => {
  const u = Math.min(w, h) / 1080;
  const paisagem = w / h > 1.3;
  return { w, h, u, paisagem, areaW: w - (paisagem ? 120 : 168) * u };
};

/**
 * Caixas de um slide do meio do carrossel pelo molde do plano. `causa` (R16; auditoria curta): a lâmina da causa ou a
 * continuação dela (render/causa.ts, corpoDaCausa) tem a caixa do corpo mais alta onde a de sempre não leva 25 palavras
 * com a letra grande (foto e número); a letra é a mesma.
 */
export function caixasDoMeio(g: Geo, molde: PlanoSlide, s: { titulo: string; texto: string }, causa = false) {
  const { h, u, areaW } = g;
  const titulo = textoDaArte(s.titulo);
  const texto = textoDaArte(s.texto);
  const cx = (campo: CampoMedido, t: string, altura: number, max: number, min: number, lh: number, lc: number, palavrasMax?: number, largura = areaW): CaixaTexto => ({ campo, texto: t, largura, altura, max: max * u, min: min * u, lh, lc, palavrasMax });
  switch (molde.tipo) {
    case "numero": {
      const numero = textoDaArte(molde.destaque);
      // Rodada 13: título ou legenda que só repete o número ("... em [N] [unidade]" sobre "[N] [unidade]")
      // não desenha os dois.
      const legenda = semRepetirDestaque(textoDaArte(molde.legenda ?? ""), numero);
      const tituloSemNumero = semRepetirDestaque(titulo, numero);
      return {
        destaque: cx("titulo", numero, h * 0.24, 300, 90, 0.95, 0.6),
        // Com legenda, o título vira a frase de entrada acima do número e a legenda fica em negrito abaixo.
        entrada: cx("titulo", legenda ? tituloSemNumero : "", h * 0.08, 44, PISO_CORPO, 1.25, 0.5, 14),
        forte: cx(legenda ? "texto" : "titulo", legenda || tituloSemNumero, h * 0.17, 72, legenda ? PISO_CORPO : 36, 1.06, 0.54, 16),
        texto: cx("texto", texto, h * (causa ? 0.24 : 0.18), 44, PISO_CORPO, 1.35, 0.5, 40),
      };
    }
    case "passo":
      return {
        titulo: cx("titulo", titulo.replace(/^\s*(?:(?:passo|etapa|pergunta|checklist|dica|regra|sinal|confer[êe]ncia|erro)\s*\d{1,2}\s*[.):\-–]?|\d{1,2}\s*[.):\-–](?!\d))\s*/i, ""), h * 0.2, 92, 44, 1.04, 0.54, 14),
        texto: cx("texto", texto, h * 0.25, TETO_LAMINA_DE_TEXTO.passoTexto, PISO_CORPO, 1.36, 0.5, 45),
      };
    case "checklist": {
      const n = Math.max(1, molde.itens.length);
      const alturaItem = Math.min(140 * u, (h * 0.46) / Math.min(n, 6));
      return {
        titulo: cx("titulo", titulo, h * 0.17, 84, 40, 1.04, 0.54, 14),
        ...Object.fromEntries(molde.itens.map((it, k) => [`item${k}`, cx("item", textoDaArte(it), alturaItem, TETO_LAMINA_DE_TEXTO.checklistItem, PISO_CORPO, 1.18, 0.52, 12, areaW - 100 * u)])),
      } as Record<string, CaixaTexto>;
    }
    case "comparacao": {
      const ladoW = areaW - 96 * u;
      return {
        titulo: cx("titulo", titulo, h * 0.13, 72, 36, 1.04, 0.54, 14),
        antes: cx("texto", textoDaArte(semRotulo(molde.antes, "antes")), h * 0.17, TETO_LAMINA_DE_TEXTO.comparacao, PISO_CORPO, 1.15, 0.54, 25, ladoW),
        depois: cx("texto", textoDaArte(semRotulo(molde.depois, "depois")), h * 0.17, TETO_LAMINA_DE_TEXTO.comparacao, PISO_CORPO, 1.15, 0.54, 25, ladoW),
      };
    }
    case "grifo": {
      // R15C (auditoria da Fase 2, item 7): a continuação do divisor só com título (o texto vazio) leva o título para a
      // caixa grande do grifo, onde o destaque aparece; antes saía pequeno e cinza, e o grifo sumia.
      const soTitulo = !texto.trim() && !!titulo.trim();
      return {
        // R19 (Bruno, odontologia: "Quem tem medo, pensa" muito pequena; "às vezes a pessoa nem lê"): a entrada é parte da frase e chega a 64 px
        // (era 48), com piso de 40 e mais altura; o desenho a pinta na tinta cheia, em negrito.
        titulo: cx("titulo", soTitulo ? "" : titulo, h * 0.14, 64, 40, 1.2, 0.5, 14),
        texto: cx("texto", soTitulo ? titulo : texto, h * 0.44, TETO_LAMINA_DE_TEXTO.grifo, PISO_CORPO, 1.3, 0.52, 45),
      };
    }
    case "foto":
      return {
        titulo: cx("titulo", titulo, h * 0.16, 72, 38, 1.04, 0.54, 14),
        texto: cx("texto", texto, h * (causa ? 0.22 : 0.1), 40, PISO_CORPO, 1.3, 0.5, 30),
      };
    default:
      return {
        titulo: cx("titulo", titulo, h * 0.26, TETO_LAMINA_DE_TEXTO.lisoTitulo, 48, 1.02, 0.54, 14),
        texto: cx("texto", texto, h * 0.3, TETO_LAMINA_DE_TEXTO.lisoTexto, PISO_CORPO, 1.36, 0.5, 45),
      };
  }
}

/** Caixas da capa do carrossel (com ou sem imagem na faixa de cima). */
export function caixasDaCapa(g: Geo, post: PostMedido, comFoto: boolean) {
  const { w, h, u, paisagem, areaW } = g;
  const s = post.slides[0] ?? { titulo: post.gancho, texto: "" };
  const titulo = textoDaArte(s.titulo || post.gancho);
  const fotoPaisagem = comFoto && paisagem;
  const textoW = fotoPaisagem ? w - Math.round(w * 0.44) - 120 * u : areaW;
  return {
    textoW,
    titulo: comFoto
      ? { campo: "titulo" as const, texto: titulo, largura: textoW, altura: fotoPaisagem ? h * 0.42 : h * 0.22, max: 104 * u, min: 44 * u, lh: 0.98, lc: 0.54, palavrasMax: 16 }
      : { campo: "titulo" as const, texto: titulo, largura: areaW, altura: h * (paisagem ? 0.46 : 0.42), max: 150 * u, min: 56 * u, lh: 0.98, lc: 0.54, palavrasMax: 16 },
    // Rodada 13: o texto pequeno da capa fica curto (a história vai no texto grande).
    sub: { campo: "texto" as const, texto: subDaCapa(textoDaArte(s.texto)), largura: textoW * 0.92, altura: h * (comFoto ? 0.07 : 0.1), max: (comFoto ? 42 : 44) * u, min: PISO_CORPO * u, lh: 1.3, lc: 0.5, palavrasMax: 25 },
  };
}

/** Caixas da chamada final do carrossel. */
export function caixasDoFim(g: Geo, s: { titulo: string; texto: string }) {
  const { h, u, areaW } = g;
  return {
    titulo: { campo: "titulo" as const, texto: textoDaArte(s.titulo), largura: areaW, altura: h * 0.3, max: 100 * u, min: 44 * u, lh: 1.02, lc: 0.54, palavrasMax: 14 },
    // R19: a mesma caixa do desenho (templates.tsx, chamada final): convite de 44 a 58 px em até 22% da altura.
    texto: { campo: "texto" as const, texto: textoDaArte(s.texto), largura: areaW, altura: h * 0.22, max: 58 * u, min: 44 * u, lh: 1.3, lc: 0.5, palavrasMax: 40 },
  };
}

// ---------------------------------------------------------------- print-x e antes e depois

/** Caixas do print: nome em até 2 linhas, @ em 1, e o texto do post. */
export function caixasDoPrint(g: Geo, texto: string, nome: string, arroba: string) {
  const { w, h, u, paisagem } = g;
  // Cartão de print viral: 92% da largura em qualquer tamanho, com letra grande (o tweet tem até 20 palavras). R15: o
  // Bruno achou o print pequeno; o texto não desce de 48 px em 1080 (antes 86% e 32 px).
  // Na paisagem a unidade sai da altura (627 px) e deixaria tudo miúdo num cartão largo: o print usa a sua própria,
  // um terço maior. `e` vale para padding, cabeçalho e fontes de dentro do cartão.
  const e = paisagem ? u * 1.35 : u;
  const cartaoW = w * 0.92;
  const dentro = cartaoW - 120 * e;
  const cabecalhoW = dentro - 104 * e - 24 * e;
  return {
    cartaoW,
    e,
    nome: { campo: "marca" as const, texto: textoDaArte(nome), largura: cabecalhoW, altura: 2 * 28 * e * 1.15, max: 40 * e, min: 28 * e, lh: 1.15, lc: 0.56 },
    arroba: { campo: "arroba" as const, texto: arroba, largura: cabecalhoW, altura: 24 * e * 1.2, max: 32 * e, min: 24 * e, lh: 1.2, lc: 0.52 },
    texto: { campo: "texto" as const, texto: textoDaArte(texto), largura: dentro, altura: h * (paisagem ? 0.58 : 0.46), max: 96 * e, min: 48 * e, lh: 1.28, lc: 0.5, palavrasMax: 30 },
  };
}

/**
 * Fontes do cabeçalho do print (nome e @), proporcionais ao lado do avatar: o nome fica numa linha na maior fonte
 * que couber (de 40 a 28 para um avatar de 104); se nem a mínima couber, vai na mínima em até 2 linhas. O @ encolhe
 * de 32 a 24 e, no limite, corta com reticências. A arte e o editor (LaminaCena) usam a mesma conta.
 */
export function fontesDoCabecalho(nome: string, arroba: string, largura: number, lado: number) {
  const umaLinha = (t: string, max: number, min: number, lc: number) => {
    for (let k = 0; k <= 12; k++) {
      const fs = max - ((max - min) * k) / 12;
      if (t.length * fs * lc <= largura) return Math.round(fs * 100) / 100;
    }
    return null;
  };
  const nomeFs = umaLinha(textoDaArte(nome), (lado * 40) / 104, (lado * 28) / 104, 0.56);
  return {
    nome: nomeFs ?? Math.round(((lado * 28) / 104) * 100) / 100,
    nomeEmDuasLinhas: nomeFs === null,
    arroba: umaLinha(arroba, (lado * 32) / 104, (lado * 24) / 104, 0.52) ?? Math.round(((lado * 24) / 104) * 100) / 100,
  };
}

/** Caixas de cada metade do antes e depois: a manchete (título sem o rótulo) e o texto. */
export function caixasDoAntesDepois(g: Geo, lado: { titulo: string; texto: string }, rotulo: "antes" | "depois", comFoto: boolean) {
  const { w, h, u } = g;
  const deitado = w / h > 1.1;
  const metadeW = deitado ? w / 2 : w;
  const metadeH = deitado ? h : h / 2;
  const largura = metadeW - (comFoto ? 120 : 152) * u;
  return {
    metadeW,
    metadeH,
    deitado,
    manchete: { campo: "titulo" as const, texto: textoDaArte(semRotulo(lado.titulo, rotulo)), largura, altura: metadeH * (comFoto ? 0.2 : 0.3), max: (comFoto ? 72 : 104) * u, min: 34 * u, lh: 1.05, lc: 0.54, palavrasMax: 10 },
    texto: { campo: "texto" as const, texto: textoDaArte(semRotulo(lado.texto, rotulo)), largura, altura: metadeH * (comFoto ? 0.16 : 0.32), max: (comFoto ? 38 : 50) * u, min: PISO_CORPO * u, lh: 1.3, lc: 0.5, palavrasMax: 28 },
  };
}

// ---------------------------------------------------------------- moldes de uma imagem

/**
 * R19 (A3, contabilidade no B1): o título do slide é CRÉDITO só quando é nome de pessoa ("Marina Costa", "Dona Cleide") ou da marca: uma a quatro palavras, cada
 * uma com inicial maiúscula (ou ligação: de, da, do, dos, das, e) e sem pontuação de frase. Qualquer outro título é a manchete (o gancho).
 */
export function ehCredito(titulo: string, nomeDaMarca = ""): boolean {
  const t = textoDaArte(titulo);
  if (!t) return false;
  if (nomeDaMarca && t.toLowerCase() === textoDaArte(nomeDaMarca).toLowerCase()) return true;
  if (/[.!?:;,]/.test(t)) return false;
  const ps = t.split(" ");
  return ps.length <= 4 && ps.every((w) => /^\p{Lu}[\p{L}'.-]*$/u.test(w) || /^(?:d[aeo]s?|e)$/.test(w));
}

/** As palavras que pesam de um texto (sem acento, a partir de 4 letras), para ver quanto de um texto está em outro. */
const palavrasQuePesam = (t: string) => new Set(t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
/** A parte das palavras de `a` que também estão em `b` (0 a 1; 0 quando `a` não tem palavra que pese). */
function cobertura(a: string, b: string): number {
  const pa = palavrasQuePesam(a);
  if (!pa.size) return 0;
  const pb = palavrasQuePesam(b);
  return [...pa].filter((w) => pb.has(w)).length / pa.size;
}

/**
 * R19 (prova C1): a citação escrita com o título como ATRIBUIÇÃO ("Dona de papelaria, Cambuí", "Raquel Drummond Quintela, fundadora do Conciliaí") e o
 * texto como a frase do gancho. O campo que carrega o gancho é a manchete; o outro, curto (até 8 palavras) e sem as palavras do gancho, é a atribuição.
 * O título longo, ou o que repete o gancho (o B1: manchete no título, explicação no texto), segue manchete.
 */
function ehAtribuicao(titulo: string, texto: string, gancho: string): boolean {
  if (!gancho || titulo.split(" ").length > 8) return false;
  return cobertura(titulo, gancho) < 0.25 && cobertura(texto, gancho) >= 0.5;
}

/** A imagem única de citação: a manchete (o gancho, em letra grande), o crédito (nome ou atribuição, pequeno) e a frase. Desenho e medição usam a mesma divisão. */
export function citacaoDaImagem(s: { titulo?: string; texto?: string }, gancho: string, nomeDaMarca = ""): { manchete: string | null; credito: string | null; frase: string } {
  const titulo = textoDaArte(s.titulo ?? "");
  const frase = textoDaArte(s.texto || gancho);
  if (!titulo || titulo.toLowerCase() === textoDaArte(nomeDaMarca).toLowerCase()) return { manchete: null, credito: null, frase };
  return ehCredito(titulo, nomeDaMarca) || ehAtribuicao(titulo, frase, textoDaArte(gancho)) ? { manchete: null, credito: titulo, frase } : { manchete: titulo, credito: null, frase };
}

export function caixasDeUmaImagem(g: Geo, post: PostMedido, template: Exclude<TemplateId, "capa-gancho" | "print-x" | "antes-depois">, comFoto: boolean, nomeDaMarca = ""): CaixaTexto[] {
  const { w, h, u, paisagem } = g;
  const s = post.slides[0] ?? { titulo: post.gancho, texto: "" };
  const fotoPaisagem = comFoto && paisagem;
  const areaW = fotoPaisagem ? w - Math.round(w * 0.44) - 120 * u : w - 168 * u;
  switch (template) {
    case "lista":
    case "checklist": {
      const itens = post.slides.slice(1);
      const larguraItem = paisagem ? (w - 120 * u) / 2 - 24 * u : w - 168 * u;
      const out: CaixaTexto[] = [{ campo: "titulo", texto: textoDaArte(s.titulo || post.gancho), largura: w - 168 * u, altura: h * (paisagem ? 0.24 : 0.22), max: 92 * u, min: 40 * u, lh: 1, lc: 0.54, palavrasMax: 16 }];
      for (const it of itens) out.push({ campo: "item", texto: textoDaArte(it.titulo), largura: larguraItem - 110 * u, altura: 110 * u, max: 44 * u, min: PISO_CORPO * u, lh: 1.15, lc: 0.52, palavrasMax: 12 });
      return out;
    }
    case "citacao": {
      const c = citacaoDaImagem(s, post.gancho, nomeDaMarca);
      // Com manchete (o gancho): ela é o título grande e a frase fica de apoio. Sem ela (o título é nome ou marca), a frase é a grande, como antes.
      if (c.manchete) {
        return [
          { campo: "titulo", texto: c.manchete, largura: areaW, altura: h * (comFoto ? (fotoPaisagem ? 0.4 : 0.3) : 0.3), max: (comFoto ? 120 : 100) * u, min: 56 * u, lh: 1, lc: 0.54, palavrasMax: 20 },
          { campo: "texto", texto: c.frase, largura: areaW, altura: h * (comFoto ? 0.14 : 0.2), max: 48 * u, min: PISO_CORPO * u, lh: 1.3, lc: 0.5, palavrasMax: 35 },
        ];
      }
      return [{ campo: "texto", texto: c.frase, largura: areaW, altura: comFoto ? (fotoPaisagem ? h * 0.46 : h * 0.3) : h * 0.5, max: (comFoto ? 84 : 100) * u, min: PISO_CORPO * u, lh: 1.1, lc: 0.54, palavrasMax: 35 }];
    }
    case "dado-impacto":
      return [
        { campo: "titulo", texto: textoDaArte(s.titulo), largura: areaW, altura: h * (comFoto ? 0.22 : 0.36), max: (comFoto ? 300 : 380) * u, min: 96 * u, lh: 1, lc: 0.56 },
        { campo: "texto", texto: textoDaArte(s.texto || post.gancho), largura: areaW, altura: h * (comFoto ? 0.14 : 0.2), max: 48 * u, min: PISO_CORPO * u, lh: 1.3, lc: 0.5, palavrasMax: 25 },
      ];
    case "bastidor":
      return [
        { campo: "titulo", texto: textoDaArte(s.titulo || post.gancho), largura: areaW, altura: comFoto ? h * 0.26 : h * 0.42, max: 108 * u, min: 44 * u, lh: 1.02, lc: 0.54, palavrasMax: 16 },
        { campo: "texto", texto: textoDaArte(s.texto), largura: areaW, altura: h * 0.18, max: 40 * u, min: PISO_CORPO * u, lh: 1.38, lc: 0.5, palavrasMax: 45 },
      ];
  }
}

/** Plano do carrossel: reexportado para o desenho e a medição usarem o mesmo. */
export { planoDoCarrossel };
