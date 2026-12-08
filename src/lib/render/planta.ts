import { decisoesBrunoR21Ligada, comDecisoesR21 } from "@/lib/motor/decisoes-bruno-r21";
// Rodada 14 ("estrutura do viral + identidade da marca"): a PLANTA de um post. Do DNA visual do viral de origem
// (src/lib/radar/dna-contrato.ts) sai a ESTRUTURA de cada lâmina: composição, onde o texto fica, tamanho, caixa alta,
// grifo e onde ele cai, tipo de imagem e quanto ela ocupa, moldura, papéis de cor e estilo da letra. Da MARCA sai a
// IDENTIDADE: as cores de verdade (traduzidas papel por papel, com contraste WCAG) e a fonte (corpo na fonte da marca;
// título numa fonte curada do mesmo estilo do viral, a menos que a marca tenha fonte de título própria).
// Puro (sem Node, sem React): o render, a medição do portão e os testes usam a mesma conta.
import { primariaNaArte, primariaLegivel, faixaDaPrimaria } from "./primaria";
import { bestTextOn, colorDistance, contrastRatio, ensureContrast, hexToRgb, luminance, mix, shade } from "@/lib/color";
import { dnaVisualSchema, type Composicao, type DnaVisual, type EstiloFonte, type LaminaDna, type Quem, type TipoImagem } from "@/lib/radar/dna-contrato";
import type { PostGerado, SlidePost, TemplateId } from "@/lib/types";
import { arrobaDoNomeCurta, fraseInteira, textoDaArte, tituloDaLamina } from "./caixas";
import { subDaCapa } from "./capa-viral";
import { fonteComPersonalidade, fonteGenerica } from "./familia";
import { resolucaoBasta } from "./medidas-imagem";
import { apoioDaCapa, citacaoComFonte, ganchoDaCapa, tituloDaCapa } from "./gancho-capa";
import { fotoAjudaNaCena } from "./foto-cena";
import { decisoesArteLigadas, fotoPodeVirarFundo } from "./decisoes-arte";
import { fechoComRosto, posicaoLivreDoRosto } from "@/lib/rosto/no-post";
import { grifoCortaNome, itensDoTexto, LAMINA_LONGA, numeroEmDestaque, semRotulo, trechoQuePesa } from "./visual";

// ---------------------------------------------------------------- entrada

/**
 * Quem fala no post (print de tweet, print de conversa, cabeçalho de perfil). A frente de texto preenche; sem ele, a
 * arte usa o founder do contexto (quem chama a planta passa `autor` nas opções) e, por último, a marca.
 * - `nome`: o nome da PESSOA que fala ("Rodrigo Teixeira"), nunca a empresa quando é o founder que fala.
 * - `arroba`: o @ dela ("@rodrigoteixeira"), com ou sem o "@". Pode faltar: o código nunca inventa o @ de uma pessoa
 *   a partir do nome (pode ser o @ de outra pessoa real); sem ele, o print mostra só o nome, sem linha de @.
 * - `foto`: URL (https, /public ou "midia:<uuid>") ou data URI da foto do rosto; sem foto, a arte usa o logo da marca
 *   e, sem logo, o avatar padrão da rede (silhueta). Nunca um círculo com a inicial.
 * - `selo`: mostra o selo de verificado ao lado do nome.
 */
export interface AutorPost {
  nome: string;
  arroba?: string;
  foto?: string;
  selo?: boolean;
}

/** O que a planta lê do post. `fotos_laminas`: índice da lâmina (0 = capa) → URL da imagem daquela lâmina. */
export type PostDaPlanta = Pick<PostGerado, "gancho" | "slides" | "template"> &
  Partial<Pick<PostGerado, "destaque" | "viral_origem" | "rede_principal">> & { autor?: AutorPost; fotos_laminas?: Record<number, string>; rosto_fecho_midia_id?: string };

/** A marca vista pela planta (BrandProfile serve). */
export interface MarcaDaPlanta {
  fontesCitacao?: readonly string[];
  nome: string;
  paleta: { primaria: string; secundaria: string; destaque: string; fundo: string; texto: string };
  fontes?: { titulo?: string; corpo?: string };
  /** @ visível da marca (rodapé "arroba"). */
  arroba?: string;
  /** A marca tem logo em imagem (rodapé e cabeçalho "logo" desenham o logo; sem ele, o nome escrito). */
  temLogo?: boolean;
  /** A base da identidade visual da marca (R15C): o fio sai no claro ou no escuro dela, não no do viral. */
  base?: "claro" | "escuro";
  /** A identidade visual gravada (R16: a fonte de título dela vale também na arte pelo DNA). */
  identidade?: { fonte_titulo?: string } | null;
}

export interface OpcoesPlanta {
  /** Há imagem para a lâmina i (foto da capa, `fotos_laminas` ou foto real da biblioteca)? Padrão: só a capa não. */
  temFoto?: (i: number) => boolean;
  /**
   * Medidas da imagem da lâmina i, quando se sabe (R15): a foto pequena demais não vai em foto cheia (seria ampliada e
   * ficaria borrada); a lâmina usa a variante sem foto.
   */
  medidasDaFoto?: (i: number) => { w: number; h: number } | null;
  /** R17 (Frente C): a caixa do rosto na foto da lâmina i (fração da foto), quando se sabe: o texto não cobre o rosto. */
  rostoDaFoto?: (i: number) => { x: number; y: number; w: number; h: number } | null;
  /** Quem fala, quando o post não traz `autor` (o founder do contexto). */
  autor?: AutorPost | null;
  /**
   * R19 (A4, pets no B1: a chamada final saiu 62% vazia): a lâmina final só de texto, sem foto própria, usa a foto da capa (lâmina 0) como fundo, com o véu
   * e o texto embaixo, como a capa. A arte liga quando a identidade da marca é de foto atrás.
   */
  fechoNaFotoDaCapa?: boolean;
}

/** Templates que seguem o DNA (os de lista, checklist e antes e depois têm desenho próprio e ficam como estão). */
export const TEMPLATES_COM_DNA: readonly TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "bastidor", "print-x"];

/**
 * Carrossel de prints (fio, R15; contrato em docs/rodada-15/contrato-fio.md): print-x com `fio: true`, um tweet por
 * lâmina, a mesma pessoa em todas. O campo vem do motor (ExtrasPost.fio); aqui ele é lido sem depender do tipo.
 */
export const ehFio = (p: Pick<PostDaPlanta, "template">) => p.template === "print-x" && (p as { fio?: unknown }).fio === true;

/** A estrutura do fio: o print de post do app, claro, sem moldura (todo fio usa esta, com ou sem viral de origem). */
export const DNA_FIO: DnaVisual = {
  versao: 1,
  quadro: "4:5",
  identidade: { cores: { fundo: "#ffffff", texto: "#0f1419", destaque: "#0f1419", apoio: null }, tom_fundo: "claro", cores_fortes: 1, fonte_titulo: { estilo: "sistema-rede", peso: "regular" }, fonte_corpo: { estilo: "sistema-rede", peso: "regular" }, textura: "lisa" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas: [
    {
      n: 1,
      papel: "capa",
      composicao: "print-post",
      texto: { posicao: "centro", alinhamento: "esquerda", tamanho_titulo: "medio", palavras_titulo: 0, palavras_corpo: 20, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
      imagem: { tipo: "print", quem: "ninguem", enquadramento: null, ocupa: "cheia", descricao: "" },
      proporcao: "so-texto",
      funcao: "um tweet por lâmina",
      texto_visivel: "",
    },
  ],
  ritmo: "fio de tweets da mesma pessoa",
  exige: [],
};

/** O DNA do viral de origem, validado; null sem DNA, DNA fora do contrato ou template que não segue o DNA. O fio usa sempre DNA_FIO. */
export function dnaDoPost(post: Pick<PostDaPlanta, "template" | "viral_origem">): DnaVisual | null {
  if (ehFio(post)) {
    // O tom (claro ou escuro) do print do viral de origem, quando ele é um print; senão o app claro.
    const v = post.viral_origem?.dna ? dnaVisualSchema.safeParse(post.viral_origem.dna) : null;
    const escuro = !!v?.success && v.data.laminas.some((l) => l.composicao === "print-post") && (v.data.identidade.tom_fundo === "escuro" || v.data.laminas[0]?.fundo === "escuro");
    return escuro ? { ...DNA_FIO, identidade: { ...DNA_FIO.identidade, tom_fundo: "escuro", cores: { ...DNA_FIO.identidade.cores, fundo: "#000000", texto: "#e7e9ea" } } } : DNA_FIO;
  }
  const bruto = post.viral_origem?.dna;
  if (!bruto || !TEMPLATES_COM_DNA.includes(post.template)) return null;
  const r = dnaVisualSchema.safeParse(bruto);
  return r.success ? r.data : null;
}

// ---------------------------------------------------------------- saída

export type Peso = 400 | 500 | 600 | 700 | 800 | 900;
export type Tom = "claro" | "escuro" | "cor-viva" | "foto";
export type EstiloGrifo = "marca-texto" | "cor" | "caixa" | "sublinhado" | "negrito" | "circulo";

export interface FontePlanta {
  familia: string;
  peso: Peso;
  /** Peso do negrito desta família (grifo "negrito", nome no print). */
  pesoForte: Peso;
  estilo: EstiloFonte;
  /** Largura média do caractere em frações do tamanho (minúsculas). */
  lc: number;
  /** Entrelinha. */
  lh: number;
  /** Quanto a caixa alta alarga a letra nesta família (padrão 1,16). */
  caps?: number;
  /** O par de fonte da peça (R15, PARES_DE_FONTE). */
  par?: IdPar;
  /** A fonte do par que entra se esta (a da marca) não carregar. */
  reserva?: string;
}

export interface CoresLamina {
  /** Primária original para recalcular contraste em cartões (só opt-in). */
  primaria?: string;
  fundo: string;
  /** Texto principal (contraste 4,5 com o fundo, ou com o véu no pior caso). */
  tinta: string;
  /** Texto de apoio (4,5). */
  apoio: string;
  /** Cor viva da marca que dá contraste (3) com o fundo: grifo de cor, número, aba, seta. */
  destaque: string;
  naDestaque: string;
  /** Faixa do marca-texto: a tinta lê por cima (4,5). */
  marcaTexto: string;
  /** Segunda superfície (cartão, painel sem foto, lado "depois"), com o texto dela. */
  painel: string;
  naPainel: string;
  apoioNoPainel: string;
  /**
   * Cor do título quando o viral pinta o título (R15, régua de gosto: o título laranja sobre o creme, a linha amarela
   * sobre a cena): a cor viva da marca que dá contraste de texto grande (3) com o fundo. Ausente: o título na tinta.
   */
  titulo?: string;
}

export interface MolduraLamina {
  cabecalho: DnaVisual["moldura"]["cabecalho"];
  rodape: DnaVisual["moldura"]["rodape"];
  seta: boolean;
  numeracao: boolean;
  borda: DnaVisual["moldura"]["borda"];
}

export interface ImagemLamina {
  tipo: TipoImagem;
  quem: Quem;
  ocupa: "cheia" | "metade" | "terco" | "pequena";
  /** Chave da imagem nas fotos da arte ("lamina:<i>"). */
  chave: string;
  /** A imagem existe. Sem ela, a peça desenha a variante sem foto da mesma composição. */
  tem: boolean;
}

export interface ConteudoLamina {
  titulo: string;
  corpo: string;
  /** Itens (lista), sem marcador. */
  itens: string[];
  /** Número em destaque (número gigante, gráfico). */
  numero: string | null;
  /** Dois lados (comparação). */
  lados: [string, string] | null;
  /** Quem disse (citação). */
  quem: string | null;
  /** O que o número em destaque quer dizer (legenda do `visual` de número), quando o post trouxe. */
  legenda?: string | null;
  /** Campo do post de onde vem o título e o corpo (o editor liga a caixa a ele). */
  vTitulo?: string | null;
  vCorpo?: string | null;
}

export interface PlantaLamina {
  /** Índice da lâmina no post (0 = capa). */
  i: number;
  papel: LaminaDna["papel"];
  /** Lâmina do viral que deu a estrutura (n do DNA). */
  dnaN: number;
  /** A composição que a peça desenha (a do viral, ou a de texto mais próxima quando falta o que ela pede). */
  composicao: Composicao;
  /** Quanto a imagem (ou o print) ocupa na lâmina do viral; o print pequeno no meio do fundo fica pequeno. */
  ocupaNoViral?: ImagemLamina["ocupa"] | null;
  /** A composição do viral foi trocada porque a lâmina não tem o que ela pede (sem troca: ausente). */
  troca?: { de: Composicao; motivo: string };
  /**
   * O visual que o texto pôs no slide (checklist, número, comparação) e que a peça desenha DENTRO da área de texto da
   * composição com imagem (a imagem fica, o visual entra no lugar do texto corrido). Ausente: a composição já mostra o
   * visual (lista, número gigante, comparação, o número no lugar da imagem) ou o slide não tem visual.
   */
  visualNoTexto?: VisualDaLamina;
  /** O viral é um cartão nesta lâmina e a composição mudou para mostrar o visual: o cartão fica (a moldura do viral). */
  cartao?: boolean;
  texto: {
    posicao: LaminaDna["texto"]["posicao"];
    alinhamento: "esquerda" | "centro";
    tamanho: LaminaDna["texto"]["tamanho_titulo"];
    caixaAlta: boolean;
    grifo: { estilo: EstiloGrifo; trecho: string } | null;
    palavrasTitulo: number;
    palavrasCorpo: number;
  };
  imagem: ImagemLamina | null;
  proporcao: LaminaDna["proporcao"];
  tom: Tom;
  cores: CoresLamina;
  moldura: MolduraLamina;
  conteudo: ConteudoLamina;
}

export interface Planta {
  quadro: DnaVisual["quadro"];
  total: number;
  laminas: PlantaLamina[];
  fontes: { titulo: FontePlanta; corpo: FontePlanta; rede: FontePlanta };
  /** Título curto da série (aba de título, título de série no cabeçalho). */
  serie: string;
  motivo: string | null;
  textura: DnaVisual["identidade"]["textura"];
  /** Quem assina (print, conversa, cabeçalho de perfil). `arroba` vazio: sem linha de @. */
  autor: AutorPost & { arroba: string };
  marca: { nome: string; arroba: string; temLogo: boolean };
  /** Carrossel de prints (fio, R15): um tweet por lâmina, a mesma pessoa. */
  fio?: boolean;
  /**
   * Letra do corpo do carrossel inteiro, em px de 1080 (R15: o corpo mudava de tamanho de uma lâmina para a outra).
   * Ausente: cada lâmina mede o seu. Quem desenha o carrossel calcula com comCorpoUnico (pecas/lamina.ts).
   */
  corpoUnico?: number;
  /**
   * R15C (Bruno, 06/10: "colocaria a foto e texto central na tela"): no fio, onde começa o tweet só de texto, em px da
   * lâmina medida, para o bloco ficar no centro e o cabeçalho não pular entre os tweets sem imagem. Calculado com o
   * corpoUnico (comCorpoUnico); ausente, cada lâmina se centra sozinha.
   */
  fioTopo?: number;
}

// ---------------------------------------------------------------- textos sem quebra feia

const UNIDADES = "mil|milh[õo]es|bilh[õo]es|bi|mi|reais|real|%|kg|g|km|m²|m|cm|ml|l|anos?|dias?|meses|m[êe]s|semanas?|horas?|h|min|minutos?|segundos?|x|vezes|p[aá]ginas?|pontos?|alunos?|clientes?|pessoas?";
const RE_UNIDADE = new RegExp(`(\\d)\\s+(?=(?:${UNIDADES})(?![\\p{L}\\d]))`, "giu");

/**
 * Junta com espaço que não quebra o que não pode ficar em linhas separadas: "R$" e o número, o número e a unidade
 * ("312 reais", "50 minutos", "6 mil"), "nº" e o número, e o número com o "%" ou o "x".
 */
export function inquebravel(s: string): string {
  return (s ?? "")
    .replace(/(R\$|US\$|€|n[ºo°]\.?)\s+(?=\d)/gi, "$1 ")
    .replace(RE_UNIDADE, "$1 ")
    .replace(/(\d)\s+(?=%)/g, "$1 ")
    // R15: a palavra e o número curto que fecha a frase ou o rótulo ("Mês 2", "Dia 1:", "Passo 3.") andam juntos.
    .replace(/(\p{L}{2,})\s+(?=\d{1,2}(?:$|[:!?.,;]))/gu, "$1 ");
}

/** Limpa o texto da arte mantendo as quebras de linha de quem escreveu (o print preserva a cadência). */
export function linhasDoTexto(s: string): string[] {
  return (s ?? "").split(/\r?\n/).map((l) => inquebravel(textoDaArte(l)));
}

const juntar = (s: string) => linhasDoTexto(s).filter(Boolean).join(" ");

// ---------------------------------------------------------------- mapa lâmina do post -> lâmina do viral

/**
 * Qual lâmina do viral dá a estrutura de cada lâmina do post. Capa = capa; última = fecho (se o viral tem fecho);
 * miolo pelo miolo do viral. Post com mais lâminas: repete o padrão do miolo (a composição dominante, se uma domina
 * 60% do miolo; senão, o miolo inteiro em ciclo). Com menos: mantém capa e fecho e escolhe miolos espaçados.
 */
export function mapaDeLaminas(n: number, laminas: LaminaDna[]): LaminaDna[] {
  if (!laminas.length || n <= 0) return [];
  const ordem = [...laminas].sort((a, b) => a.n - b.n);
  const capa = ordem.find((l) => l.papel === "capa") ?? ordem[0];
  if (n === 1) return [capa];
  const fechos = ordem.filter((l) => l.papel === "fecho" && l !== capa);
  const fecho = ordem.length > 1 ? fechos[fechos.length - 1] : undefined;
  const miolo = ordem.filter((l) => l !== capa && l !== fecho);
  const k = n - 2;
  const meio: LaminaDna[] = [];
  if (k > 0) {
    if (!miolo.length) for (let j = 0; j < k; j++) meio.push(fecho ?? capa);
    else if (k <= miolo.length) {
      for (let j = 0; j < k; j++) meio.push(miolo[k === 1 ? 0 : Math.round((j * (miolo.length - 1)) / (k - 1))]);
    } else {
      meio.push(...miolo);
      const conta = new Map<Composicao, number>();
      for (const l of miolo) conta.set(l.composicao, (conta.get(l.composicao) ?? 0) + 1);
      const [dominante, vezes] = [...conta.entries()].sort((a, b) => b[1] - a[1])[0];
      const padrao = vezes / miolo.length >= 0.6 ? miolo.filter((l) => l.composicao === dominante) : miolo;
      for (let j = 0; meio.length < k; j++) meio.push(padrao[j % padrao.length]);
    }
  }
  const ultima = fecho ?? miolo[miolo.length - 1] ?? capa;
  return [capa, ...meio, ultima];
}

// ---------------------------------------------------------------- fontes

type PesoDna = DnaVisual["identidade"]["fonte_titulo"]["peso"];

/**
 * Rodada 15 (decisão do Bruno, 04/10): a arte usa sempre um destes PARES de fonte (título + corpo), escolhidos e testados
 * no Satori em 1080x1350 contra os 10 virais da régua de gosto (data/qualidade/r15/arte/regua). Todos do Google Fonts,
 * licença OFL, com arquivo em assets/fonts (o Satori e o servidor de vídeo leem dali). O viral diz o TIPO de letra; o par
 * dá a fonte bonita daquele tipo. Letra à mão nunca vai no título (vira parede ilegível): o viral manuscrito usa o par
 * editorial.
 */
export type IdPar = "cartaz" | "manchete" | "editorial" | "editorial-pesado" | "revista";

export interface ParDeFonte {
  nome: string;
  /** Título: `peso` no viral regular ou médio, `forte` no negrito ou black; `lh` é a entrelinha. */
  titulo: { familia: string; peso: Peso; forte: Peso; lh: number };
  /** Corpo: `peso` no texto, `forte` no negrito (grifo, nome, rótulos). */
  corpo: { familia: string; peso: Peso; forte: Peso; lh: number };
  /** Onde o par aparece na régua (o porquê da escolha). */
  regua: string;
}

export const PARES_DE_FONTE: Record<IdPar, ParDeFonte> = {
  cartaz: {
    nome: "Cartaz condensado",
    titulo: { familia: "Barlow Condensed", peso: 700, forte: 800, lh: 0.98 },
    corpo: { familia: "Instrument Sans", peso: 400, forte: 600, lh: 1.34 },
    regua: "sem serifa estreita e pesada em linhas grandes sobre a foto do produto (o pádel da Loja Integrada)",
  },
  manchete: {
    nome: "Manchete forte",
    titulo: { familia: "Schibsted Grotesk", peso: 700, forte: 800, lh: 1.02 },
    corpo: { familia: "Inter", peso: 400, forte: 700, lh: 1.34 },
    regua: "sem serifa pesada com uma linha de destaque em cor sobre a cena (hospital) e caixa alta limpa sobre cor única",
  },
  editorial: {
    nome: "Editorial",
    titulo: { familia: "Newsreader", peso: 500, forte: 500, lh: 1.06 },
    corpo: { familia: "Instrument Sans", peso: 400, forte: 600, lh: 1.34 },
    regua: "serifa de texto média, centrada sobre cena de cinema (o corretor na cama) e citação com crédito",
  },
  "editorial-pesado": {
    nome: "Editorial pesado",
    titulo: { familia: "DM Serif Display", peso: 400, forte: 400, lh: 1.04 },
    corpo: { familia: "Inter", peso: 400, forte: 700, lh: 1.34 },
    regua: "serifa preta de título em poucas palavras, só tipografia (O fim de um ciclo)",
  },
  revista: {
    nome: "Revista fina",
    titulo: { familia: "Instrument Serif", peso: 400, forte: 400, lh: 1.0 },
    corpo: { familia: "Instrument Sans", peso: 400, forte: 600, lh: 1.34 },
    regua: "serifa fina e grande sobre retrato, com uma linha sem serifa embaixo (Pare de compartilhar, a citação da Gloria Steinem)",
  },
};

/** Pares de título serifado (nunca em caixa alta). */
export const PAR_SERIFADO: readonly IdPar[] = ["editorial", "editorial-pesado", "revista"];

/**
 * O par de cada estilo e peso de título do viral. R15, volta 2 (o Bruno gostou do 3 e do 4): o editorial (Newsreader)
 * e o editorial pesado (DM Serif Display) têm prioridade sempre que o viral permite; o cartaz fica para o viral
 * claramente condensado. A manchete e a revista ficam para quando a fonte da MARCA pede (parDaFamilia). O vídeo usa este
 * (video/estilos-edicao.ts); a arte aplica por cima o piso de personalidade da R16 (parDaPeca).
 */
export function parDoViral(estilo: EstiloFonte, peso: PesoDna): IdPar {
  if (estilo === "sans-condensada") return "cartaz";
  const pesado = peso === "negrito" || peso === "black";
  if (estilo === "serifa-editorial" || estilo === "sans-grotesca" || estilo === "sans-geometrica") return pesado ? "editorial-pesado" : "editorial";
  return "editorial";
}

const CONDENSADAS = /condensed|narrow|compressed|oswald|anton|bebas|league gothic|fjalla|antonio|big shoulders|teko|saira (extra )?condensed|pathway gothic/i;
const SERIFAS_FINAS = /instrument serif|cormorant|garamond|bodoni|didot|prata|italiana|marcellus|cinzel|libre caslon|playfair display sc/i;
const SERIFAS_PESADAS = /dm serif|abril fatface|gloock|ultra|rozha|yeseva|alfa slab|fraunces|recoleta|playfair/i;
const SERIFAS = /serif|newsreader|lora|merriweather|baskerville|crimson|spectral|georgia|times|caslon|literata|domine|bitter|zilla|arvo|roboto slab|noto serif|pt serif|source serif|tinos|eczar|young serif|petrona/i;
const MANUSCRITAS = /caveat|pacifico|dancing|satisfy|kalam|indie flower|shadows into|great vibes|sacramento|amatic|permanent marker|patrick hand|handlee|gochi|homemade apple|allura|parisienne|marck|nanum pen|reenie|covered by/i;

/** O par que uma fonte (da marca) pede: a que já é de um par fica nele; as outras, pelo tipo de letra. */
export function parDaFamilia(familia: string): IdPar | null {
  const f = familiaLimpa(familia);
  if (!f || fonteGenerica(f)) return null;
  const doPar = (Object.keys(PARES_DE_FONTE) as IdPar[]).find((k) => PARES_DE_FONTE[k].titulo.familia.toLowerCase() === f.toLowerCase());
  if (doPar) return doPar;
  if (CONDENSADAS.test(f)) return "cartaz";
  if (SERIFAS_FINAS.test(f)) return "revista";
  if (SERIFAS_PESADAS.test(f)) return "editorial-pesado";
  if (SERIFAS.test(f) || MANUSCRITAS.test(f)) return "editorial";
  return "manchete";
}

/**
 * Largura média do caractere por família (minúsculas, fração do tamanho, sem o espaço): as embutidas medidas no avanço
 * real dos glifos de assets/fonts num texto em português (volta final da R14), e as mais comuns do Google Fonts. Família fora da tabela usa LC_DESCONHECIDA, conservadora: melhor letra um pouco menor que título estourando a
 * caixa. A largura é sempre a da família que vai ser desenhada, nunca a do estilo do viral (auditoria A1).
 */
export const LC_FAMILIA: Record<string, number> = {
  Oswald: 0.44,
  Anton: 0.452,
  "Bebas Neue": 0.4,
  "Barlow Condensed": 0.418,
  "Schibsted Grotesk": 0.58,
  "Instrument Sans": 0.535,
  Newsreader: 0.527,
  "Archivo Narrow": 0.46,
  Montserrat: 0.575,
  Poppins: 0.575,
  Inter: 0.535,
  Roboto: 0.53,
  Arial: 0.53,
  Helvetica: 0.53,
  "Helvetica Neue": 0.53,
  "Open Sans": 0.56,
  Lato: 0.52,
  "Noto Sans": 0.55,
  "DM Sans": 0.525,
  Nunito: 0.55,
  "Nunito Sans": 0.54,
  Raleway: 0.525,
  "Work Sans": 0.57,
  Manrope: 0.53,
  "Plus Jakarta Sans": 0.55,
  "Space Grotesk": 0.545,
  "Bricolage Grotesque": 0.56,
  Rubik: 0.57,
  Outfit: 0.54,
  Sora: 0.585,
  Urbanist: 0.53,
  Lexend: 0.6,
  "IBM Plex Sans": 0.55,
  "Source Sans 3": 0.5,
  Archivo: 0.56,
  Barlow: 0.5,
  Karla: 0.54,
  Mulish: 0.55,
  Quicksand: 0.55,
  "Josefin Sans": 0.52,
  Figtree: 0.54,
  Unbounded: 0.71,
  Syne: 0.53,
  "Red Hat Display": 0.55,
  "DM Serif Display": 0.5,
  "Playfair Display": 0.52,
  Fraunces: 0.57,
  "Source Serif 4": 0.545,
  Merriweather: 0.6,
  Lora: 0.55,
  "PT Serif": 0.55,
  "Libre Baskerville": 0.62,
  "Cormorant Garamond": 0.46,
  "EB Garamond": 0.48,
  "Instrument Serif": 0.39,
  Caveat: 0.365,
  "Caveat Brush": 0.385,
  "Courier Prime": 0.6,
  "Space Mono": 0.612,
};
export const LC_DESCONHECIDA = 0.62;
/**
 * Quanto a caixa alta alarga a letra, por família (medido nas embutidas): a Anton já desenha a minúscula na altura da
 * maiúscula (1,0), a Poppins e a Space Grotesk quase não alargam; a Inter, a Montserrat e as serifadas alargam ~1,2.
 */
export const CAIXA_ALTA_FAMILIA: Record<string, number> = {
  Anton: 1.0,
  "Bebas Neue": 1.0,
  Oswald: 1.16,
  Poppins: 1.09,
  "Space Grotesk": 1.1,
  Inter: 1.2,
  Montserrat: 1.19,
  "DM Serif Display": 1.17,
  "Playfair Display": 1.28,
  Fraunces: 1.26,
  "Source Serif 4": 1.21,
  Caveat: 1.39,
  "Caveat Brush": 1.21,
  "Courier Prime": 1.0,
  "Space Mono": 1.0,
  "Barlow Condensed": 1.1,
  "Schibsted Grotesk": 1.22,
  "Instrument Sans": 1.29,
  "Instrument Serif": 1.24,
  Newsreader: 1.39,
};
const capsDe = (familia: string) => CAIXA_ALTA_FAMILIA[familia] ?? 1.16;
const lcDe = (familia: string) => LC_FAMILIA[familia] ?? LC_FAMILIA[Object.keys(LC_FAMILIA).find((k) => k.toLowerCase() === familia.toLowerCase()) ?? ""] ?? LC_DESCONHECIDA;

const familiaLimpa = (f: string | undefined) => (f ?? "").split(",")[0].replace(/["']/g, "").trim();

/**
 * O par da peça (R15). A fonte da marca manda quando ela tem fonte de título própria (diferente da do corpo e fora da
 * lista de genéricas de familia.ts): o par é o dela (a fonte já é de um par) ou o do tipo de letra dela (serifa fina,
 * serifa pesada, condensada...). Sem fonte própria, o tipo de letra do título do viral escolhe o par.
 */
export function parDaPeca(dna: DnaVisual, marca: MarcaDaPlanta): { par: IdPar; origem: "marca" | "identidade" | "viral" } {
  const tituloMarca = familiaLimpa(marca.fontes?.titulo);
  const corpoMarca = familiaLimpa(marca.fontes?.corpo) || "Inter";
  const propria = !!tituloMarca && tituloMarca.toLowerCase() !== corpoMarca.toLowerCase() && !fonteGenerica(tituloMarca);
  const daMarca = propria ? parDaFamilia(tituloMarca) : null;
  if (daMarca) return { par: daMarca, origem: "marca" };
  // R16 (Bruno, amostra v2: "cada marca com a sua identidade"; pets e fitness saíram na serifa de texto do par editorial,
  // "simples demais", enquanto a alimentação e a advocacia, na fonte da identidade, saíram "muito boas"): sem fonte
  // própria, a fonte de título da identidade da marca vale também na arte pelo DNA. O viral dá a estrutura; a letra é
  // da marca, a mesma em todo post dela.
  const daIdentidade = fonteDaIdentidade(marca);
  const parId = daIdentidade ? parDaFamilia(daIdentidade) : null;
  if (parId) return { par: parId, origem: "identidade" };
  // R16 (piso de personalidade, familia.ts): o par editorial (Newsreader 500, a serifa de texto) saiu "simples demais"
  // no pets e na fitness; na arte, o viral sem fonte da marca nem identidade fica com a serifa de display. O editorial
  // segue para a marca cuja fonte própria é serifa de texto (parDaFamilia).
  const ft = dna.identidade.fonte_titulo;
  const doViral = parDoViral(ft.estilo, ft.peso);
  return { par: doViral === "editorial" ? "editorial-pesado" : doViral, origem: "viral" };
}

/** A fonte de título da identidade gravada, quando ela tem personalidade (familia.ts, fonteComPersonalidade). */
function fonteDaIdentidade(marca: MarcaDaPlanta): string | null {
  const f = familiaLimpa(marca.identidade?.fonte_titulo);
  return f && fonteComPersonalidade(f) ? f : null;
}

/**
 * Fontes da peça: as do par (parDaPeca). Título no peso do par para o viral regular ou médio e no forte para o negrito
 * ou black; corpo no peso de texto do par (o negrito do viral vira o médio, nunca o corpo inteiro em negrito). Rede: a
 * fonte de sistema dos prints (Inter, a mais próxima da fonte do app).
 */
export function fontesDaPlanta(dna: DnaVisual, marca: MarcaDaPlanta): Planta["fontes"] {
  const { par: id, origem } = parDaPeca(dna, marca);
  const par = PARES_DE_FONTE[id];
  const ft = dna.identidade.fonte_titulo;
  const t = par.titulo;
  // Decisão do Bruno (R15, auditoria): a fonte de título da MARCA fica no título, mesmo fora dos pares; o corpo é o do
  // par do mesmo tipo de letra dela. Se a fonte da marca não carregar, o título do par entra no lugar (`reserva`).
  const familiaT = origem === "marca" ? familiaLimpa(marca.fontes?.titulo) : origem === "identidade" ? fonteDaIdentidade(marca)! : t.familia;
  const titulo: FontePlanta = {
    familia: familiaT,
    peso: ft.peso === "negrito" || ft.peso === "black" ? t.forte : t.peso,
    pesoForte: t.forte,
    estilo: ft.estilo,
    lc: lcDe(familiaT),
    lh: t.lh,
    caps: capsDe(familiaT),
    par: id,
    ...(familiaT !== t.familia ? { reserva: t.familia } : {}),
  };
  const c = par.corpo;
  const fc = dna.identidade.fonte_corpo;
  const corpoPeso = (fc.peso === "negrito" || fc.peso === "black") && c.familia !== "Inter" ? (Math.min(c.forte, 500) as Peso) : c.peso;
  const corpo: FontePlanta = { familia: c.familia, peso: corpoPeso, pesoForte: c.forte, estilo: fc.estilo, lc: lcDe(c.familia), lh: c.lh, caps: capsDe(c.familia), par: id };
  const rede: FontePlanta = { familia: "Inter", peso: 400, pesoForte: 700, estilo: "sistema-rede", lc: 0.53, lh: 1.3, caps: 1.2 };
  return { titulo, corpo, rede };
}

// ---------------------------------------------------------------- cores por papel

const croma = (hex: string) => {
  const c = hexToRgb(hex);
  return c ? (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / 255 : 0;
};
const ESCURA = "#16130f";

export interface PaletaPlanta {
  /** Fundos claros (o primeiro é o principal; os outros alternam nas lâminas claras quando o viral alterna). */
  claros: string[];
  escuro: string;
  /** A cor viva da marca no papel do fundo vivo do viral, já ajustada para o tom de texto do viral. */
  viva: string;
  /** A cor viva foi escolhida para texto claro (branco) por cima. */
  vivaClaro: boolean;
  /** Cores da marca candidatas a destaque, da mais parecida com o destaque do viral à menos. */
  acentos: string[];
  /** Tinta escura da marca. */
  tinta: string;
  /** O viral escreve claro sobre o fundo forte. */
  textoClaroNoForte: boolean;
}

/** Traduz os papéis de cor do viral para as cores da marca. */
export function paletaDaPlanta(dna: DnaVisual, marca: MarcaDaPlanta): PaletaPlanta {
  const p = marca.paleta;
  const tinta = luminance(p.texto) < 0.08 ? p.texto : ESCURA;
  const marcaCores = [...new Set([p.primaria, p.secundaria, p.destaque, p.fundo].map((c) => c.toLowerCase()))];
  const v = dna.identidade.cores;
  const textoClaroNoForte = luminance(v.texto) > 0.45 || (dna.identidade.tom_fundo !== "claro" && luminance(v.fundo) < 0.35 && luminance(v.texto) > 0.3);

  // Claros: o viral branco pede branco (ou o fundo claro do site); o viral tingido (creme, lavanda) pede o claro
  // tingido da marca.
  const clarosMarca = marcaCores.filter((c) => luminance(c) > 0.62 && croma(c) > 0.03);
  const fundoSite = luminance(p.fundo) > 0.85 ? p.fundo : "#ffffff";
  const tingido = clarosMarca[0] ?? mix("#ffffff", p.primaria, 0.12);
  const fundoViralClaro = luminance(v.fundo) > 0.55 ? v.fundo : v.apoio && luminance(v.apoio) > 0.55 ? v.apoio : "#ffffff";
  const viralBranco = luminance(fundoViralClaro) > 0.9 && croma(fundoViralClaro) < 0.06;
  const claros = viralBranco ? [fundoSite, tingido] : [tingido, "#ffffff"];
  if (v.apoio && luminance(v.apoio) > 0.55 && colorDistance(v.apoio, fundoViralClaro) > 25) claros.push(clarosMarca[1] ?? mix("#ffffff", p.primaria, 0.07));

  // Escuro: preto do viral fica preto; senão a cor escura da marca (a primária ou a secundária, se já são escuras); a
  // marca sem cor escura ganha um tom fundo da primária (não o quase preto do texto, que tira a identidade).
  const escuroMarca = [p.primaria, p.secundaria].find((c) => luminance(c) < 0.06);
  const primariaFunda = croma(p.primaria) > 0.1 ? ensureContrast(mix(p.primaria, "#000000", 0.45), "#ffffff", 11) : null;
  const escuro = luminance(v.fundo) < 0.004 ? "#000000" : (escuroMarca ?? primariaFunda ?? (luminance(p.texto) < 0.06 ? p.texto : ensureContrast(mix(tinta, p.primaria, 0.35), "#ffffff", 12)));

  // Viva: a cor da marca (ou uma variação dela, até 12 passos de 4% mais escura ou mais clara) que cumpre o papel do
  // fundo vivo do viral com o texto lendo por cima (WCAG AA, 4,5). O TOM DO TEXTO do viral é preservado: lavanda com
  // texto branco vira uma cor da marca com texto branco (escurecida se precisar), nunca a cor clara com texto escuro.
  // A penalidade por inverter o tom do texto é maior que qualquer diferença de luminância ou croma; só vale inverter
  // quando nenhuma cor da marca consegue o tom do viral.
  const ref = dna.identidade.tom_fundo === "cor-viva" ? v.fundo : [v.destaque, v.apoio, v.fundo].find((c) => c && croma(c) > 0.3) ?? v.fundo;
  const candidatas = marcaCores
    .filter((c) => croma(c) > 0.1 && luminance(c) < 0.85)
    .flatMap((c) =>
      [true, false].map((claro) => {
        const texto = claro ? "#ffffff" : tinta;
        let a = c;
        let passos = 0;
        while (contrastRatio(texto, a) < 4.5 && passos < 12) {
          a = shade(a, claro ? -0.04 : 0.04);
          passos++;
        }
        const ok = contrastRatio(texto, a) >= 4.5 && croma(a) > 0.06;
        const troca = claro === textoClaroNoForte ? 0 : 1.5;
        return { c: a, claro, ok, nota: Math.abs(luminance(a) - luminance(ref)) * 2 + Math.abs(croma(a) - croma(ref)) + passos * 0.03 + troca };
      }),
    )
    .filter((x) => x.ok)
    .sort((a, b) => a.nota - b.nota);
  const viva = candidatas[0]?.c ?? p.primaria;
  const vivaClaro = candidatas[0]?.claro ?? contrastRatio("#ffffff", viva) >= contrastRatio(tinta, viva);

  // Acentos: as cores da marca com cor de verdade, da mais parecida com o destaque do viral à menos.
  const refAcento = v.destaque;
  const acentos = marcaCores
    .filter((c) => croma(c) > 0.12)
    .sort((a, b) => Math.abs(luminance(a) - luminance(refAcento)) + Math.abs(croma(a) - croma(refAcento)) - (Math.abs(luminance(b) - luminance(refAcento)) + Math.abs(croma(b) - croma(refAcento))));
  if (!acentos.length) acentos.push(p.primaria);
  if (primariaNaArte()) {
    // O viral escolhe o papel da superfície; não escolhe qual cor da marca vence.
    const vivaMarca = p.primaria;
    const branco = contrastRatio("#ffffff", vivaMarca);
    const preto = contrastRatio(tinta, vivaMarca);
    return { claros: [...new Set(claros)], escuro: escuroMarca ?? primariaFunda ?? escuro, viva: vivaMarca, vivaClaro: branco >= preto, acentos: [...new Set([p.primaria, ...acentos])], tinta, textoClaroNoForte };
  }
  return { claros: [...new Set(claros)], escuro, viva, vivaClaro, acentos, tinta, textoClaroNoForte };
}

/**
 * Cores de uma lâmina num tom (k alterna os claros). Todo par texto/fundo passa pela checagem de contraste. `prefere`:
 * o tom do texto do viral nesta lâmina (texto_tom do DNA); vale quando lê (4,5), senão fica o de maior contraste.
 */
export function coresDoTom(pal: PaletaPlanta, tom: Tom, k = 0, print = false, prefere?: "claro" | "escuro"): CoresLamina {
  let fundo: string;
  if (print) fundo = tom === "escuro" ? "#000000" : "#ffffff";
  else if (tom === "claro") fundo = pal.claros[k % pal.claros.length];
  else if (tom === "escuro") fundo = pal.escuro;
  else if (tom === "cor-viva") fundo = pal.viva;
  else fundo = pal.escuro; // foto: o fundo é o véu escuro
  // Texto claro ou escuro: o tom do viral quando lê (na cor viva, o tom para o qual ela foi escolhida); senão, o que
  // tiver mais contraste com o fundo.
  const cClaro = contrastRatio("#ffffff", fundo);
  const cEscuro = contrastRatio(pal.tinta, fundo);
  const quer = prefere ?? (tom === "cor-viva" ? (pal.vivaClaro ? "claro" : "escuro") : undefined);
  const claroNoFundo = tom === "foto" || (quer === "claro" && cClaro >= 4.5) ? true : quer === "escuro" && cEscuro >= 4.5 ? false : cClaro >= cEscuro;
  const tinta = print ? (tom === "escuro" ? "#e7e9ea" : "#0f1419") : claroNoFundo ? "#ffffff" : ensureContrast(pal.tinta, fundo, luminance(fundo) > 0.6 ? 7 : 4.5);
  const apoio = print ? (tom === "escuro" ? "#71767b" : "#536471") : ensureContrast(mix(tinta, fundo, 0.28), fundo, 4.5);
  const destaque = pal.acentos.find((c) => contrastRatio(c, fundo) >= 3 && colorDistance(c, fundo) > 60) ?? ensureContrast(pal.acentos[0], fundo, 3);
  const naDestaque = bestTextOn(destaque, ["#ffffff", pal.tinta]);
  let marcaTexto = pal.acentos.find((c) => contrastRatio(tinta, c) >= 4.5 && colorDistance(c, fundo) > 45);
  if (!marcaTexto) {
    const alvo = luminance(tinta) > 0.4 ? "#000000" : "#ffffff";
    marcaTexto = mix(pal.acentos[0], alvo, 0.3);
    for (let n = 0; n < 10 && contrastRatio(tinta, marcaTexto) < 4.5; n++) marcaTexto = mix(marcaTexto, alvo, 0.25);
  }
  // Painel: no fundo forte, o claro da marca (cartão branco do viral); no claro, a cor viva.
  const painel = claroNoFundo || tom === "cor-viva" ? (luminance(pal.claros[0]) > 0.85 ? pal.claros[0] : "#ffffff") : pal.viva;
  const naPainel = contrastRatio("#ffffff", painel) >= contrastRatio(pal.tinta, painel) ? "#ffffff" : ensureContrast(pal.tinta, painel, luminance(painel) > 0.6 ? 7 : 4.5);
  return { fundo, tinta, apoio, destaque, naDestaque, marcaTexto, painel, naPainel, apoioNoPainel: ensureContrast(mix(naPainel, painel, 0.28), painel, 4.5) };
}

/**
 * O viral pinta o título (a cor do texto do viral é uma cor viva, não o preto, o branco ou um cinza): o título vai na
 * cor viva da marca que mais lembra a do viral e dá contraste de texto grande (3) com o fundo da lâmina. Sem cor da
 * marca que dê contraste, o título fica na tinta.
 */
export function comTituloPintado(c: CoresLamina, dna: DnaVisual, pal: PaletaPlanta): CoresLamina {
  const v = dna.identidade.cores.texto;
  if (croma(v) < 0.3) return c;
  const cor = [...pal.acentos].sort((a, b) => colorDistance(a, v) - colorDistance(b, v)).find((a) => contrastRatio(a, c.fundo) >= 3 && colorDistance(a, c.fundo) > 60);
  return cor ? { ...c, titulo: cor } : c;
}

/** A primária exata ocupa título e acento somente com contraste de texto (AA). */
export function coresComPrimaria(c: CoresLamina, primaria: string): CoresLamina {
  const reservaTitulo = c.titulo && contrastRatio(c.titulo, c.fundo) >= 4.5 ? c.titulo : c.tinta;
  const titulo = primariaLegivel(primaria, c.fundo, reservaTitulo);
  const destaque = primariaLegivel(primaria, c.fundo, c.destaque);
  return { ...c, primaria, titulo, destaque, naDestaque: bestTextOn(destaque, ["#ffffff", "#000000"]),
    marcaTexto: faixaDaPrimaria(primaria, [titulo, c.tinta]) };
}

// ---------------------------------------------------------------- tom de cada lâmina

const COM_FOTO_CHEIA: Composicao[] = ["texto-sobre-foto", "foto-sem-texto"];
/** Composições de capa que dividem a lâmina com a foto: com foto boa, a capa vira foto de fundo inteira. */
const CAPA_VIRA_FUNDO: Composicao[] = ["foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto", "colagem", "cartao"];
/**
 * R16 (Bruno, amostra v2: "a frase com imagem no fundo, como nos outros"; a alimentação é a referência de design): com
 * foto, a capa é sempre a foto atrás do gancho, também quando a capa do viral é só tipografia (o número, a citação, o
 * texto puro). O print fica print, e a foto cheia já é fundo.
 */
const capaViraFundo = (c: Composicao) => CAPA_VIRA_FUNDO.includes(c) || (SO_TIPOGRAFIA.includes(c) && c !== "ilustracao-com-texto");
/** Composições que desenham o número em destaque. */
const COM_NUMERO: Composicao[] = ["numero-gigante", "grafico"];
const SO_TIPOGRAFIA: Composicao[] = ["so-texto", "numero-gigante", "citacao", "lista", "comparacao", "grafico", "cartao", "ilustracao-com-texto"];

/**
 * O tom de cada lâmina. Com o tom lido do viral nesta lâmina (`fundo` do DNA, R14), ele manda: o viral alterna claro e
 * escuro e a peça alterna junto. Sem ele (DNA antigo), a regra: lâmina de foto cheia é foto; print é preto ou branco;
 * lâmina de tipografia (e o fundo do cartão) leva o tom do viral; lâmina mista (foto e texto) é clara quando o viral é
 * claro, vivo ou de foto (é o que os virais fazem), e escura quando o viral é escuro.
 */
export function tomDaLamina(l: LaminaDna, dna: DnaVisual): Tom {
  const tf = dna.identidade.tom_fundo;
  if (COM_FOTO_CHEIA.includes(l.composicao)) return "foto";
  if (l.composicao === "print-post" || l.composicao === "print-conversa") return (l.fundo ?? tf) === "escuro" ? "escuro" : "claro";
  // Em cartão, o `fundo` lido é o do cartão (branco com texto escuro); o fundo da lâmina é o do post.
  if (l.fundo && l.fundo !== "foto" && !emCartaoNoDna(l, dna)) return l.fundo;
  if (SO_TIPOGRAFIA.includes(l.composicao)) return tf === "foto" ? "escuro" : tf;
  return tf === "escuro" ? "escuro" : "claro";
}

/** A lâmina do viral é um cartão sobre o fundo (composição cartão, ou borda de cartão no miolo e no fecho). */
export const emCartaoNoDna = (l: LaminaDna, dna: DnaVisual) => l.composicao === "cartao" || (dna.moldura.borda === "cartao" && l.papel !== "capa");

/**
 * O tom de uma lâmina de foto cheia que ficou sem a foto (variante tipográfica): o fundo lido do viral nesta lâmina,
 * senão o do post; viral todo de foto com texto claro vira o escuro da marca (texto claro continua claro).
 */
export function tomSemFoto(l: LaminaDna, dna: DnaVisual): Exclude<Tom, "foto"> {
  if (l.fundo && l.fundo !== "foto") return l.fundo;
  const tf = dna.identidade.tom_fundo;
  if (tf !== "foto") return tf;
  return l.texto_tom === "escuro" ? "claro" : "escuro";
}

// ---------------------------------------------------------------- conteúdo de cada lâmina

// Espaço que não quebra (R$ 312) fica: só espaço comum, tab e quebra de linha viram um espaço.
const espacos = (s: string) => s.replace(/[ \t\r\n]+/g, " ").trim();
const frasesDe = (s: string) => espacos(s).split(/(?<=[.!?])\s+/).filter(Boolean);

function ladosDoTexto(texto: string): [string, string] | null {
  const antes = texto.match(/(?:^|\n|\.\s)antes\s*[:\-–]\s*([\s\S]+?)\s*(?=\n|depois\s*[:\-–]|$)/i)?.[1];
  const depois = texto.match(/(?:^|\n|\.\s)depois\s*[:\-–]\s*([\s\S]+?)\s*$/i)?.[1];
  return antes && depois ? [espacos(antes), espacos(depois)] : null;
}

/** Os textos de uma lâmina do post, pelo template (citação e print falam pelo texto; o título é o autor). */
export function conteudoDaLamina(post: PostDaPlanta, i: number, nomeMarca: string, palavrasCorpoViral = 0): ConteudoLamina {
  const s: SlidePost = post.slides[i] ?? { titulo: i === 0 ? post.gancho : "", texto: "" };
  const v = s.visual;
  const escolhido = i === 0 ? ganchoDaCapa(post) : null;
  const vazio: ConteudoLamina = { titulo: "", corpo: "", itens: [], numero: null, lados: null, quem: null };
  // A projeção visual não altera o rascunho, a legenda nem as fontes congeladas.
  if (escolhido) return { ...vazio, titulo: escolhido, vTitulo: "gancho", vCorpo: null };
  if (i === 0 && (post.template === "citacao" || post.template === "print-x")) {
    const quem = !s.titulo || textoDaArte(s.titulo).toLowerCase() === textoDaArte(nomeMarca).toLowerCase() ? null : textoDaArte(s.titulo);
    return { ...vazio, titulo: escolhido ?? (s.texto || post.gancho), ...(escolhido && s.texto !== escolhido ? { corpo: apoioDaCapa(post, s.texto) } : {}), quem: post.template === "citacao" ? quem : null, vTitulo: escolhido ? "gancho" : s.texto ? "slides.0.texto" : "gancho" };
  }
  if (i === 0 && post.template === "dado-impacto") return { ...vazio, numero: textoDaArte(s.titulo) || null, titulo: escolhido ?? (s.texto || post.gancho), ...(escolhido ? { corpo: s.texto, vCorpo: "slides.0.texto" } : {}), vTitulo: escolhido ? "gancho" : s.texto ? "slides.0.texto" : "gancho" };
  // R16 (opção A): a continuação do divisor sem o título da origem (caixas.ts, tituloDaLamina). R16 (amostra v2): a
  // frase partida entre título e texto vira uma só, num estilo só (caixas.ts, fraseInteira).
  const inteira = escolhido ? { titulo: escolhido, texto: apoioDaCapa(post, s.texto ?? "") } : fraseInteira({ titulo: i === 0 ? s.titulo || post.gancho : tituloDaLamina(s), texto: s.texto ?? "" });
  const juntou = inteira.texto !== (s.texto ?? "");
  const titulo = inteira.titulo;
  // Capa: o texto pequeno fica curto (nota do Bruno na R10), a menos que a capa do viral tenha texto corrido.
  const corpo = i === 0 && post.template === "capa-gancho" && palavrasCorpoViral <= 12 ? subDaCapa(textoDaArte(inteira.texto)) : inteira.texto;
  const itens = v?.tipo === "checklist" ? v.itens.map((x) => textoDaArte(x)).filter(Boolean) : itensDoTexto(s.texto).length >= 2 && /\n|\d[.)]\s/.test(s.texto) ? itensDoTexto(s.texto) : [];
  // Passo: o número do passo é o número em destaque da lâmina.
  const numero = v?.tipo === "numero" ? v.destaque : v?.tipo === "passo" ? String(v.numero) : numeroEmDestaque(textoDaArte(titulo), textoDaArte(s.texto));
  const lados: [string, string] | null = v?.tipo === "comparacao" ? [semRotulo(v.antes, "antes") || textoDaArte(v.antes), semRotulo(v.depois, "depois") || textoDaArte(v.depois)] : ladosDoTexto(s.texto);
  const legenda = v?.tipo === "numero" && v.legenda ? textoDaArte(v.legenda) || null : null;
  return { titulo, corpo, itens, numero: numero ? inquebravel(numero) : null, lados, quem: null, legenda, vTitulo: escolhido ? "gancho" : juntou ? null : i === 0 && !s.titulo ? "gancho" : `slides.${i}.titulo`, vCorpo: juntou ? null : `slides.${i}.texto` };
}

// ---------------------------------------------------------------- o visual que o texto pôs no slide

/** O que o `visual` do slide pede para a arte mostrar. */
export type VisualDaLamina = "lista" | "numero" | "comparacao";

/** Composição que mostra cada visual quando a lâmina não tem imagem. */
export const COMPOSICAO_DO_VISUAL: Record<VisualDaLamina, Composicao> = { lista: "lista", numero: "numero-gigante", comparacao: "comparacao" };

/**
 * O visual que o slide pede (R14, volta 1 do juiz): o `visual` que a escrita pôs no slide manda no conteúdo. Checklist
 * com 2+ itens → lista; número ou passo → número; comparação com os dois lados → comparação. Grifo e foto não são
 * composição (o grifo vai no texto; a foto, na imagem).
 */
export function visualDoSlide(slide: SlidePost | undefined, c: Pick<ConteudoLamina, "itens" | "numero" | "lados">): VisualDaLamina | null {
  const v = slide?.visual;
  if (!v) return null;
  if (v.tipo === "checklist") return c.itens.length >= 2 ? "lista" : null;
  if (v.tipo === "numero" || v.tipo === "passo") return c.numero ? "numero" : null;
  if (v.tipo === "comparacao") return c.lados && c.lados[0] && c.lados[1] ? "comparacao" : null;
  return null;
}

/** Composições com imagem que têm uma área de texto onde o visual pode entrar (a imagem fica). */
const COM_AREA_DE_TEXTO: Composicao[] = ["texto-sobre-foto", "foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto", "ilustracao-com-texto", "colagem", "foto-sem-texto", "cartao"];

/**
 * A composição já mostra o visual? Lista desenha os itens; número gigante e gráfico (com o número do post entre as
 * barras) desenham o número, e também a composição dividida sem a imagem (o número vai no lugar dela); comparação
 * desenha os dois lados. O título que É o número também mostra o número.
 */
export function composicaoMostra(composicao: Composicao, visual: VisualDaLamina, c: ConteudoLamina, temImagem: boolean): boolean {
  if (visual === "lista") return composicao === "lista";
  if (visual === "comparacao") return composicao === "comparacao";
  if (!c.numero) return false;
  if (normal(juntar(c.titulo)) === normal(c.numero)) return true;
  if (composicao === "numero-gigante") return true;
  if (composicao === "grafico") return numerosDoGrafico(c).length >= 2 && numerosDoGrafico(c).some((n) => normal(n.rotulo) === normal(c.numero!));
  return ["foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto"].includes(composicao) && !temImagem && !!numeroDoBloco(c);
}

/** Linhas que o print ganha com o visual (o print é texto de rede: a lista vira linhas, a comparação "antes / hoje"). */
function linhasDoVisualNoPrint(visual: VisualDaLamina, c: ConteudoLamina): string {
  const todo = normal(`${c.titulo} ${c.corpo}`);
  if (visual === "lista") return c.itens.filter((x) => !todo.includes(normal(x))).map((x) => `• ${x}`).join("\n");
  if (visual === "comparacao" && c.lados) return c.lados.every((x) => todo.includes(normal(x))) ? "" : `Antes: ${c.lados[0]}\nDepois: ${c.lados[1]}`;
  if (visual === "numero" && c.numero && !todo.includes(normal(c.numero))) return [c.numero, c.legenda].filter(Boolean).join(" ");
  return "";
}

// ---------------------------------------------------------------- o que a composição precisa

/**
 * Itens que a lista desenha: os do post (checklist, uma linha por item) ou 3 a 6 frases curtas do texto (duas frases
 * são um texto, não uma lista).
 */
export function itensDaLista(c: Pick<ConteudoLamina, "itens" | "corpo">): string[] {
  if (c.itens.length >= 2) return c.itens;
  const frases = linhasDoTexto(c.corpo).filter(Boolean).join(" ").split(/(?<=[.!?;])\s+/).filter(Boolean);
  return frases.length >= 3 && frases.length <= 6 && frases.every((f) => f.split(" ").length <= 18) ? frases : [];
}

/** Os números que o gráfico desenha em barras (ano não conta). */
export function numerosDoGrafico(c: Pick<ConteudoLamina, "titulo" | "corpo">): { rotulo: string; v: number }[] {
  const todo = `${c.titulo} ${c.corpo}`;
  return [...todo.matchAll(/(R\$\s?)?(\d+(?:[.,]\d+)?)\s?(%|mil|x)?/g)]
    .map((m) => ({ rotulo: inquebravel(m[0].trim()), v: Number(m[2].replace(/\./g, "").replace(",", ".")) }))
    .filter((n) => n.v > 0 && !(n.v >= 1900 && n.v <= 2100));
}

/** O número do post que vai no lugar da imagem (curto, e que o título ainda não é). */
export function numeroDoBloco(c: Pick<ConteudoLamina, "numero" | "titulo">): string | null {
  const n = c.numero;
  if (!n || n.length > 14) return null;
  return normal(c.titulo) === normal(n) ? null : n;
}

const temTextoEm = (s: string) => linhasDoTexto(s).some(Boolean);
const ORDEM_TAMANHO = ["pequeno", "medio", "grande", "enorme"] as const;
const maiorTamanho = (a: LaminaDna["texto"]["tamanho_titulo"], b: LaminaDna["texto"]["tamanho_titulo"]) => (ORDEM_TAMANHO.indexOf(a) >= ORDEM_TAMANHO.indexOf(b) ? a : b);

/**
 * Regra geral (R14, volta final da arte): antes de desenhar, a lâmina tem o que a composição do viral pede? Comparação
 * pede dois lados (o `visual` de comparação ou "antes:/depois:"); lista, itens; número gigante, um número; gráfico, dois
 * números; foto, ilustração e colagem, a imagem; print de imagem (o viral é a captura de uma página, sem texto de
 * post), a captura. Faltando, a lâmina vai para a composição de TEXTO mais próxima: a moldura do viral, a posição, o
 * alinhamento, o grifo e a hierarquia ficam (estão na lâmina, não na composição), e o texto ocupa a lâmina (as peças de
 * texto enchem a área; nunca o ícone genérico no lugar da imagem). Exceções que mantêm o desenho do viral: imagem que
 * falta com um número do post (o número vai no lugar da imagem) e o cartão (o cartão fica, sem a imagem).
 */
export function composicaoQueCabe(l: LaminaDna, c: ConteudoLamina, temImagem: boolean): { composicao: Composicao; motivo: string | null } {
  const texto = (motivo: string) => ({ composicao: "so-texto" as Composicao, motivo });
  const comp = l.composicao;
  switch (comp) {
    case "comparacao":
      return c.lados ? { composicao: comp, motivo: null } : texto("comparação sem os dois lados");
    case "lista":
      return itensDaLista(c).length >= 2 ? { composicao: comp, motivo: null } : texto("lista sem itens");
    case "numero-gigante":
      return c.numero ? { composicao: comp, motivo: null } : texto("número gigante sem número");
    case "grafico":
      if (numerosDoGrafico(c).length >= 2) return { composicao: comp, motivo: null };
      return c.numero ? { composicao: "numero-gigante", motivo: "gráfico com um número só" } : texto("gráfico sem números");
    case "print-post": {
      const capturaDeImagem = l.imagem.tipo === "print" && l.proporcao === "so-imagem" && l.texto.palavras_titulo + l.texto.palavras_corpo === 0;
      return capturaDeImagem ? texto("print de uma página sem a captura") : { composicao: comp, motivo: null };
    }
    case "cartao":
      return { composicao: comp, motivo: l.imagem.tipo !== "nenhuma" && !temImagem ? "cartão sem a imagem" : null };
  }
  if (!PEDE_IMAGEM.includes(comp) || temImagem) return { composicao: comp, motivo: null };
  // Sem a imagem: com um número do post e texto ao lado, o número fica no lugar da imagem (o desenho dividido do viral).
  const lado = ["foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto"].includes(comp);
  if (lado && numeroDoBloco(c) && (temTextoEm(c.titulo) || temTextoEm(c.corpo))) return { composicao: comp, motivo: null };
  return texto(comp === "texto-sobre-foto" || comp === "foto-sem-texto" ? "foto cheia sem a foto" : "imagem que não veio");
}

// ---------------------------------------------------------------- grifo

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}$ ]/gu, " ").replace(/\s+/g, " ").trim();
const contem = (texto: string, trecho: string) => !!trecho && normal(texto).includes(normal(trecho));

/**
 * O trecho grifado de uma lâmina: o que o post marcou (visual da lâmina, destaque da capa) e, sem isso, o que o
 * `onde_grifo` do viral pede ("o número", "a última frase", "a pergunta", "a primeira frase"). Sem trecho achado no
 * texto da lâmina, sem grifo (nunca um trecho ao acaso).
 */
export function trechoDoGrifo(l: LaminaDna, c: ConteudoLamina, slide: SlidePost | undefined, destaquePost: string | undefined, i: number): string | null {
  // Juiz da amostra final da R15 ("Desde 2022, todo cliente da Casa"): grifo que corta um nome no meio não sai.
  const t = trechoDoGrifoBruto(l, c, slide, destaquePost, i);
  return t && !grifoCortaNome(`${c.titulo}\n${c.corpo}`, t) ? t : null;
}

function trechoDoGrifoBruto(l: LaminaDna, c: ConteudoLamina, slide: SlidePost | undefined, destaquePost: string | undefined, i: number): string | null {
  const todo = `${c.titulo}\n${c.corpo}`;
  const v = slide?.visual;
  // O grifo que o texto pôs no slide sempre aparece (mesmo quando a lâmina do viral não grifa: o estilo vem do viral
  // inteiro, grifoDoPost), mas só no trecho que está no texto desta lâmina.
  for (const t of [v?.tipo === "grifo" ? v.trecho : null, v?.tipo === "foto" ? v.grifo : null]) if (t && contem(todo, t)) return t.trim();
  if (l.texto.grifo === "nenhum") return null;
  if (destaquePost && contem(todo, destaquePost)) return destaquePost.trim();
  const onde = normal(l.texto.onde_grifo);
  const base = juntar(c.corpo) || juntar(c.titulo);
  if (/numero|valor|preco|dado|quantia/.test(onde)) {
    const n = numeroEmDestaque(juntar(c.titulo)) ?? numeroEmDestaque(juntar(c.corpo));
    if (n && contem(todo, n)) return n;
  }
  const frases = frasesDe(base);
  if (/ultima frase|frase final|fim/.test(onde) && frases.length > 1) return frases[frases.length - 1].replace(/[.!?]+$/, "");
  if (/pergunta/.test(onde)) {
    const q = frasesDe(todo).find((f) => /\?$/.test(f));
    if (q) return q.replace(/\?+$/, "");
  }
  if (/primeira frase|inicio|abertura/.test(onde) && frases.length > 1) return frases[0].replace(/[.!?]+$/, "");
  if (/titulo inteiro|texto inteiro/.test(onde)) return trechoDoResultado(juntar(c.titulo) || base);
  if (/titulo|tema|assunto|palavra[- ]chave|nome/.test(onde)) return palavrasDeConteudo(juntar(c.titulo));
  // R15 (medido nos 173 DNAs do radar): o lugar mais grifado é "o resultado" (71 lâminas), a virada da frase; depois a
  // dor, o verbo da ação e o conceito. Todos caem na parte final da frase grande da lâmina.
  if (/resultado|virada|conclus|desfecho|dor|verbo|acao|conceito|beneficio|chave|principal|central/.test(onde)) return trechoDoResultado(juntar(c.titulo) || base);
  return null;
}

/**
 * O ponto "uau" de uma frase (R15): a parte final, onde a frase vira (depois da última vírgula, dois-pontos ou
 * pergunta), em 2 a 4 palavras de conteúdo. A frase inteira nunca é grifada (o grifo perde a força); frase curta demais
 * (até 3 palavras) fica sem grifo.
 */
export function trechoDoResultado(frase: string): string | null {
  const limpa = espacos(frase).replace(/["“”]/g, "");
  const total = limpa.split(" ").filter(Boolean);
  if (total.length <= 3) return null;
  const partes = limpa.split(/[,:;?!.]+/).map((x) => x.trim()).filter((x) => x.split(" ").length >= 2);
  let ps = (partes[partes.length - 1] ?? limpa).split(" ").filter(Boolean);
  while (ps.length && vazia(ps[0])) ps = ps.slice(1);
  if (ps.length > 4) ps = ps.slice(-4);
  while (ps.length > 2 && vazia(ps[0])) ps = ps.slice(1);
  if (!ps.length || ps.length >= total.length) return null;
  return ps.join(" ");
}

const PALAVRAS_VAZIAS = new Set(
  "a o as os um uma uns umas de da do das dos em na no nas nos para pra por com sem e ou que se seu sua seus suas meu minha eu ele ela voce isso esse essa este esta como mais menos muito ja nao e foi era ao fica ficou tem ter vai faz sao esta estava pode".split(" "),
);
const vazia = (p: string) => PALAVRAS_VAZIAS.has(normal(p)) || normal(p).length < 3;

/**
 * Trecho do título que o grifo de "título" marca: as duas primeiras palavras de conteúdo seguidas ("próximo
 * fechamento", não "Para o"); sem par, a palavra de conteúdo mais longa; sem nenhuma, sem grifo.
 */
function palavrasDeConteudo(titulo: string): string | null {
  const ps = titulo.split(" ").filter(Boolean).map((p) => p.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, ""));
  for (let k = 0; k + 1 < ps.length; k++) if (ps[k] && ps[k + 1] && !vazia(ps[k]) && !vazia(ps[k + 1])) return `${ps[k]} ${ps[k + 1]}`;
  const longa = ps.filter((p) => p && !vazia(p)).sort((a, b) => b.length - a.length)[0];
  return longa ?? null;
}

/** O viral grifa em alguma lâmina (R15: aí a capa também ganha o grifo no ponto "uau"). */
export const viralGrifa = (dna: DnaVisual) => dna.laminas.some((l) => l.texto.grifo !== "nenhum");

/** O estilo de grifo do viral (o mais comum entre as lâminas que grifam); sem nenhuma, o marca-texto. */
export function grifoDoViral(dna: DnaVisual): EstiloGrifo {
  const conta = new Map<EstiloGrifo, number>();
  for (const l of dna.laminas) if (l.texto.grifo !== "nenhum") conta.set(l.texto.grifo, (conta.get(l.texto.grifo) ?? 0) + 1);
  return [...conta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "marca-texto";
}

// ---------------------------------------------------------------- a planta

/**
 * O círculo de marcador só funciona em uma palavra (o traço à mão em volta dela). Trecho de 2 ou 3 palavras: circula a
 * mais longa; mais que isso vira sublinhado, que acompanha a frase.
 */
export function grifoCabivel(estilo: EstiloGrifo, trecho: string): { estilo: EstiloGrifo; trecho: string } {
  if (estilo !== "circulo") return { estilo, trecho };
  const palavras = trecho.split(/ +/).filter(Boolean);
  if (palavras.length === 1) return { estilo, trecho };
  if (palavras.length <= 3) return { estilo, trecho: [...palavras].sort((a, b) => b.length - a.length)[0] };
  return { estilo: "sublinhado", trecho };
}

const OCUPA_PADRAO: Record<LaminaDna["proporcao"], ImagemLamina["ocupa"]> = { "so-texto": "pequena", "mais-texto": "terco", equilibrado: "metade", "mais-imagem": "metade", "so-imagem": "cheia" };
const PEDE_IMAGEM: Composicao[] = ["texto-sobre-foto", "foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto", "ilustracao-com-texto", "colagem", "foto-sem-texto"];

/** As composições de tipografia do viral que a lâmina da cena troca pela foto (laminaDaCena). */
const TIPOGRAFIA_DA_CENA: Composicao[] = ["so-texto", "cartao", "citacao", "print-post", "print-conversa", "ilustracao-com-texto"];
/** O slide que mostra lista, número, passo ou comparação fica no desenho dele: a foto não entra. */
const VISUAL_SEM_FOTO = new Set(["checklist", "numero", "passo", "comparacao"]);

/**
 * R16 (Bruno: imagem em todas as lâminas, cartões de 05/10; o Maestro, 06/10, opção A): o viral só tipográfico não tira
 * a foto do carrossel. A lâmina do meio que conta a cena (sem lista, número, passo nem comparação, fora a chamada final e
 * a continuação) e que, pelo viral, seria só texto ou print, ganha a foto da cena como no carrossel sem DNA: o texto em
 * cima e a foto embaixo. O plano das imagens (imagem/dna.ts) pede a foto destas lâminas; a planta desenha quando a foto
 * veio. null: a lâmina fica como o viral manda.
 */
export function laminaDaCena(post: Pick<PostDaPlanta, "slides" | "template">, i: number, l: LaminaDna): LaminaDna | null {
  const total = post.slides.length;
  if (decisoesArteLigadas() && (l.composicao.startsWith("print") || ["print", "documento", "grafico"].includes(l.imagem.tipo))) return null;
  if (process.env.DECISOES_BRUNO_R20 === "1" && !fotoAjudaNaCena(post.slides[i])) return null;
  if (post.template !== "capa-gancho" || ehFio(post) || i <= 0 || i >= total - 1) return null;
  if (PEDE_IMAGEM.includes(l.composicao) || !TIPOGRAFIA_DA_CENA.includes(l.composicao)) return null;
  if (l.composicao === "cartao" && l.imagem.tipo !== "nenhuma") return null;
  const s = post.slides[i] as SlidePost & { continua?: unknown };
  if (!s || s.continua === true) return null;
  if (s.visual?.tipo && VISUAL_SEM_FOTO.has(s.visual.tipo)) return null;
  if (itensDoTexto(s.texto ?? "").length >= 2 && /\n|\d[.)]\s/.test(s.texto ?? "")) return null;
  return {
    ...l,
    composicao: "texto-topo-foto-base",
    proporcao: "equilibrado",
    texto: { ...l.texto, posicao: "topo", caixa_alta: false },
    imagem: { ...l.imagem, tipo: "nenhuma", quem: "ninguem", enquadramento: "plano-aberto", ocupa: "metade", descricao: "" },
  };
}

/** Título curto da série: a capa até a primeira pausa, em até 10 palavras. */
function serieDoPost(post: PostDaPlanta): string {
  const t = juntar(tituloDaCapa(post, post.slides[0]?.titulo));
  const palavras = t.split(" ").filter(Boolean);
  return palavras.length <= 10 ? t : (t.split(/(?<=[:?!.])\s+/)[0].split(" ").slice(0, 10).join(" ") || palavras.slice(0, 10).join(" "));
}

/** O @ sem espaço, sempre com o "@"; vazio (ou só "@") fica vazio, nunca um "@" solto. */
export const comArroba = (s: string | null | undefined) => {
  const t = (s ?? "").trim().replace(/^@+/, "").replace(/\s+/g, "");
  return t ? `@${t}` : "";
};

/**
 * A planta do post: para cada lâmina, a composição do viral, o texto (posição, tamanho, caixa alta, grifo), a imagem
 * (onde, quanto, de qual chave), a moldura (só o que o viral tem), as cores por papel e as fontes.
 */
export function plantaDoPost(post: PostDaPlanta, dna: DnaVisual, marca: MarcaDaPlanta, o: OpcoesPlanta = {}): Planta {
  const total = Math.max(1, post.slides.length);
  const mapa = mapaDeLaminas(total, dna.laminas);
  const pal = paletaDaPlanta(dna, marca);
  const fontes = fontesDaPlanta(dna, marca);
  const temFotoDe = o.temFoto ?? (() => false);
  const arrobaMarca = marca.arroba ? comArroba(marca.arroba) : "";
  const autorBruto = post.autor ?? o.autor ?? { nome: marca.nome, arroba: arrobaMarca || "@" + normal(marca.nome).replace(/[^a-z0-9]/g, "").slice(0, 15) };
  const autor: AutorPost & { arroba: string } = { ...autorBruto, nome: textoDaArte(autorBruto.nome), arroba: comArroba(autorBruto.arroba ?? "") };
  let claros = 0;
  // Viral de uma lâmina só (Reels, post único) num carrossel: o miolo não repete a capa "enorme" oito vezes; fica na
  // mesma composição quando ela é de foto (a frente de imagem preenche), senão só tipografia, com o título médio.
  const unica = dna.laminas.length === 1 && total > 1;
  const fio = ehFio(post);
  const laminasDna = mapa.map((l, i) =>
    !unica || i === 0 || l.composicao.startsWith("print")
      ? l
      : { ...l, papel: i === total - 1 ? ("fecho" as const) : ("miolo" as const), composicao: COM_FOTO_CHEIA.includes(l.composicao) ? l.composicao : ("so-texto" as const), texto: { ...l.texto, tamanho_titulo: "medio" as const } },
  );
  const laminas = laminasDna.map((l0, i): PlantaLamina => {
    // A chamada final de texto puro com a foto da capa por trás (opção fechoNaFotoDaCapa): para o resto da lâmina, ela "tem foto" (a da capa).
    const fechoNaCapa =
      !!o.fechoNaFotoDaCapa && (process.env.DECISOES_BRUNO_R20 !== "1" || !fotoAjudaNaCena(post.slides[i])) && !fio && total > 1 && i === total - 1 && temFotoDe(0) && !temFotoDe(i) && !l0.composicao.startsWith("print") && !fechoComRosto(post as never, i) && resolucaoBasta(o.medidasDaFoto?.(0) ?? null, { w: 1080, h: dna.quadro === "9:16" ? 1920 : dna.quadro === "1:1" ? 1080 : 1350 });
    const temFoto = (k: number) => (fechoNaCapa && k === i ? true : temFotoDe(k));
    const medidasDe = (k: number) => o.medidasDaFoto?.(fechoNaCapa && k === i ? 0 : k) ?? null;
    // Volta final (Bruno: "não coloque tanta moldura, já deixe na capa principal, como de fundo"): a capa com foto que
    // cobre a lâmina sem borrar vira foto de fundo inteira com véu e o texto embaixo, nunca foto emoldurada.
    const quadroCheio = { w: 1080, h: dna.quadro === "9:16" ? 1920 : dna.quadro === "1:1" ? 1080 : 1350 };
    const daCena = temFoto(i) ? laminaDaCena(post, i, l0) : null;
    // Uma ilustração da origem pode ter virado foto de cena na escrita desta vaga.
    // Gráfico, documento e print continuam informativos; ter uma imagem não os torna foto.
    const fonteFotografica = daCena ?? (l0.composicao === "ilustracao-com-texto" && l0.imagem.tipo === "ilustracao" && fotoAjudaNaCena(post.slides[i])
      ? { ...l0, composicao: "texto-sobre-foto" as const, imagem: { ...l0.imagem, tipo: "objeto" as const } }
      : l0);
    // A divisão herdada do viral não é uma escolha de composição do founder.
    // Foto de cena ocupa o quadro; print/documento/gráfico continuam informativos.
    const fotoCheiaR20 = decisoesArteLigadas() && !fio && (decisoesBrunoR21Ligada() || fotoPodeVirarFundo(fonteFotografica)) && temFoto(i) && resolucaoBasta(medidasDe(i), quadroCheio);
    const l1: LaminaDna =
      fotoCheiaR20 || (i === 0 && !fio && (!decisoesArteLigadas() || fotoPodeVirarFundo(l0)) && capaViraFundo(l0.composicao) && temFoto(0) && resolucaoBasta(medidasDe(0), quadroCheio)) || fechoNaCapa
        ? { ...l0, composicao: "texto-sobre-foto", proporcao: "mais-imagem", texto: { ...l0.texto, posicao: "base" }, imagem: { ...l0.imagem, ...(decisoesBrunoR21Ligada() ? { tipo: "objeto" as const, quem: "ninguem" as const } : {}), ocupa: "cheia" } }
        : decisoesBrunoR21Ligada() && temFoto(i) ? { ...l0, composicao: "so-texto", imagem: { ...l0.imagem, tipo: "nenhuma" } } : daCena ?? l0;
    // R17 (Frente C, decisão do Bruno): a chamada final com o rosto de quem conta é a foto dele cheia, com o texto embaixo; e
    // o texto de uma lâmina de texto sobre foto nunca cobre o rosto.
    const l2: LaminaDna =
      fechoComRosto(post as never, i) && temFoto(i) && resolucaoBasta(medidasDe(i), quadroCheio)
        ? { ...l1, composicao: "texto-sobre-foto", proporcao: "mais-imagem", texto: { ...l1.texto, posicao: "base" }, imagem: { ...l1.imagem, ocupa: "cheia" } }
        : l1;
    const rostoNaFoto = temFoto(i) && l2.composicao === "texto-sobre-foto" ? (o.rostoDaFoto?.(i) ?? null) : null;
    const l: LaminaDna = rostoNaFoto ? { ...l2, texto: { ...l2.texto, posicao: posicaoLivreDoRosto(rostoNaFoto, l2.texto.posicao) } } : l2;
    let conteudo = conteudoDaLamina(post, i, marca.nome, l.texto.palavras_corpo);
    if (decisoesBrunoR21Ligada() && i === total - 1 && total > 1 && !conteudo.titulo.trim() && conteudo.corpo.trim()) conteudo = { ...conteudo, titulo: conteudo.corpo, corpo: "", vTitulo: conteudo.vCorpo, vCorpo: null };
    // O número do dado e o autor da citação nunca somem: a composição que não tem lugar para eles põe o número como
    // título (o texto vira o apoio) e o autor como linha de apoio.
    if (!ganchoDaCapa(post) && conteudo.numero && i === 0 && post.template === "dado-impacto" && !COM_NUMERO.includes(l.composicao) && !normal(conteudo.titulo).includes(normal(conteudo.numero))) {
      conteudo = { ...conteudo, titulo: conteudo.numero, corpo: conteudo.corpo || conteudo.titulo, vTitulo: "slides.0.titulo", vCorpo: conteudo.vTitulo };
    }
    if (conteudo.quem && l.composicao !== "citacao" && !juntar(conteudo.corpo)) conteudo = { ...conteudo, corpo: conteudo.quem, vCorpo: null };
    const print = l.composicao === "print-post" || l.composicao === "print-conversa";
    const pedeNoViral = PEDE_IMAGEM.includes(l.composicao) || (l.composicao === "cartao" && l.imagem.tipo !== "nenhuma");
    const md = medidasDe(i);
    const tem = pedeNoViral && temFoto(i) && !(COM_FOTO_CHEIA.includes(l.composicao) && !resolucaoBasta(md, { w: 1080, h: dna.quadro === "9:16" ? 1920 : dna.quadro === "1:1" ? 1080 : 1350 }));
    // A lâmina tem o que a composição pede? Sem isso, a composição de texto mais próxima (composicaoQueCabe).
    const cabe = composicaoQueCabe(l, conteudo, tem);
    let composicao = cabe.composicao;
    if (composicao === "citacao" && !citacaoComFonte(post, marca.fontesCitacao)) { composicao = "so-texto"; conteudo = { ...conteudo, quem: null }; }
    let motivo = cabe.motivo;
    // O visual que o texto pôs no slide aparece sempre (R14, volta 1 do juiz). Se a composição não o mostra: com a
    // imagem, a imagem fica e o visual entra na área de texto; sem ela, a composição que mostra o visual, com a moldura,
    // as cores, a letra e a posição do texto do viral (o cartão do viral continua cartão).
    const visual = ((i === 0 && decisoesArteLigadas()) || (decisoesBrunoR21Ligada() && post.slides[i].visual?.tipo === "checklist")) ? null : visualDoSlide(post.slides[i], conteudo);
    let visualNoTexto: VisualDaLamina | undefined;
    let cartao = false;
    if (visual && !composicaoMostra(composicao, visual, conteudo, tem)) {
      if (composicao === "print-post" || composicao === "print-conversa") {
        const extra = linhasDoVisualNoPrint(visual, conteudo);
        if (extra) conteudo = { ...conteudo, corpo: [conteudo.corpo, extra].filter((x) => temTextoEm(x)).join("\n") };
      } else if (tem && composicao === l.composicao && COM_AREA_DE_TEXTO.includes(composicao)) visualNoTexto = visual;
      else {
        cartao = l.composicao === "cartao" || (cabe.motivo === "cartão sem a imagem" && composicao === "cartao");
        composicao = COMPOSICAO_DO_VISUAL[visual];
        motivo = `o slide pede ${visual === "lista" ? "a lista" : visual === "numero" ? "o número" : "a comparação"}`;
      }
    }
    const pede = pedeNoViral && (composicao === l.composicao) && !(composicao === "cartao" && !tem);
    // Foto cheia sem a foto: a variante tipográfica no tom do viral traduzido para a marca (nunca a tela escura vazia).
    const tom = COM_FOTO_CHEIA.includes(l.composicao) && !tem ? tomSemFoto(l, dna) : tomDaLamina(l, dna);
    // O tom do texto lido vale para o texto sobre o fundo (no cartão, ele é o do texto dentro do cartão).
    // R15C (Bruno, 06/10: "não sei se colocaria preto"): o fio sai na base da identidade da marca, não no tom do print do viral.
    const tomDoFio: Tom = fio && print && marca.base ? marca.base : tom;
    const cores0 = coresDoTom(pal, tomDoFio, tomDoFio === "claro" && !print ? claros++ : 0, print, emCartaoNoDna(l, dna) ? undefined : l.texto_tom);
    const coresLegadas = !print && tom !== "foto" && !emCartaoNoDna(l, dna) ? comTituloPintado(cores0, dna, pal) : cores0;
    // P0-C: estrutura do viral continua; identidade cromática prioriza a marca quando lê.
    // Prints preservam o sistema da rede. Na foto, o título branco permanece: pixels da foto variam.
    const cores = primariaNaArte() && !print && tomDoFio !== "foto"
      ? coresComPrimaria(coresLegadas, marca.paleta.primaria)
      : coresLegadas;
    // Fio: a lâmina com cena (o tweet com imagem anexada) ou com foto escolhida leva a imagem embaixo do texto.
    // R16 (Bruno: a série de tweets com imagem em cada tweet, os cartões 57 e 83): o primeiro tweet também, quando tem foto.
    const comCena = fio && ((i > 0 && !!(post.slides[i] as { cena?: string } | undefined)?.cena) || temFoto(i));
    const imagem: ImagemLamina | null = comCena
      ? { tipo: "objeto", quem: "ninguem", ocupa: "metade", chave: `lamina:${i}`, tem: temFoto(i) }
      : pede
      ? { tipo: l.imagem.tipo === "nenhuma" ? "objeto" : l.imagem.tipo, quem: l.imagem.quem, ocupa: l.imagem.ocupa ?? OCUPA_PADRAO[l.proporcao], chave: `lamina:${fechoNaCapa ? 0 : i}`, tem }
      : null;
    // A capa do viral que grifa em alguma lâmina ganha o grifo no ponto "uau" do gancho, mesmo quando a capa do viral
    // não grifa (pedido do Bruno, R15).
    // A capa do viral que grifa e a chamada final (volta final: "chamada grande, legível, com grifo") ganham o grifo no
    // ponto "uau" do título.
    const fechoDoCarrossel = i === total - 1 && total > 1;
    const todoDaLamina = `${conteudo.titulo}\n${conteudo.corpo}`;
    const trecho =
      trechoDoGrifo(l, conteudo, post.slides[i], post.destaque, i) ??
      (((i === 0 && (decisoesBrunoR21Ligada() || viralGrifa(dna))) || fechoDoCarrossel) && !print ? trechoDoResultado(juntar(conteudo.titulo)) : null) ??
      // R19 (A3): a lâmina longa (20 palavras ou mais) sempre tem grifo, no que pesa (valor, número com a unidade, virada), mesmo quando o viral não grifa.
      (i > 0 && juntar(todoDaLamina).split(" ").filter(Boolean).length >= LAMINA_LONGA ? trechoQuePesa(juntar(conteudo.corpo) || juntar(conteudo.titulo)) : null);
    // O grifo do texto na lâmina que no viral não grifa: o estilo de grifo do viral.
    const estiloGrifo: EstiloGrifo = l.texto.grifo !== "nenhum" ? l.texto.grifo : decisoesBrunoR21Ligada() ? "marca-texto" : grifoDoViral(dna);
    const ultima = i === total - 1;
    return {
      i,
      papel: i === 0 ? "capa" : ultima && total > 1 ? "fecho" : "miolo",
      dnaN: l.n,
      composicao,
      ...(motivo ? { troca: { de: l.composicao, motivo } } : {}),
      ...(visualNoTexto ? { visualNoTexto } : {}),
      ...(cartao ? { cartao } : {}),
      ocupaNoViral: l.imagem.ocupa ?? null,
      texto: {
        posicao: l.texto.posicao,
        alinhamento: l.texto.alinhamento,
        // A capa é o gancho: nunca menor que "grande" (R15: lê na grade do perfil e no feed; o "Fechar o mês?" miúdo sob a
        // foto não parava ninguém). Lâmina que perdeu a imagem: o texto é o protagonista (no mínimo "grande"; na capa,
        // "enorme").
        tamanho: i === 0 && decisoesArteLigadas() && !print ? "enorme" : motivo && (pedeNoViral || print) ? maiorTamanho(l.texto.tamanho_titulo, i === 0 ? "enorme" : "grande") : i === 0 || fechoDoCarrossel ? maiorTamanho(l.texto.tamanho_titulo, "grande") : l.texto.tamanho_titulo,
        // R15 (Bruno: a chamada "MARQUE AVALIAÇÃO" ficou feia): serifa nunca em caixa alta; a caixa alta do viral só vale
        // nos pares sem serifa.
        caixaAlta: l.texto.caixa_alta && !PAR_SERIFADO.includes(fontes.titulo.par ?? "manchete"),
        grifo: trecho ? grifoCabivel(estiloGrifo, inquebravel(trecho)) : null,
        palavrasTitulo: l.texto.palavras_titulo,
        palavrasCorpo: l.texto.palavras_corpo,
      },
      imagem,
      proporcao: l.proporcao,
      tom: tomDoFio,
      cores,
      moldura: {
        // A aba de série (o gancho repetido no alto de toda lâmina) é a assinatura do perfil de origem e é texto a mais:
        // não entra (volta final: nunca o layout identificável do concorrente; menos texto por lâmina).
        cabecalho: dna.moldura.cabecalho === "aba-titulo" ? "nenhum" : dna.moldura.cabecalho,
        rodape: dna.moldura.rodape,
        seta: dna.moldura.seta_deslize && !ultima && total > 1,
        numeracao: dna.moldura.numeracao && total > 1,
        borda: dna.moldura.borda,
      },
      conteudo,
    };
  });
  return {
    quadro: dna.quadro,
    total,
    laminas,
    fontes,
    serie: serieDoPost(post),
    motivo: dna.motivo_recorrente,
    textura: dna.identidade.textura,
    autor,
    marca: { nome: textoDaArte(marca.nome), arroba: arrobaMarca, temLogo: !!marca.temLogo },
    ...(fio ? { fio: true } : {}),
  };
}

/** As famílias e pesos que a planta desenha (para carregar no Satori). */
export function familiasDaPlanta(pl: Pick<Planta, "fontes">): { familia: string; pesos: number[]; reserva?: string }[] {
  const m = new Map<string, Set<number>>();
  const reservas = new Map<string, string>();
  const add = (f: FontePlanta) => {
    const s = m.get(f.familia) ?? new Set<number>();
    s.add(f.peso);
    s.add(f.pesoForte);
    m.set(f.familia, s);
    if (f.reserva) reservas.set(f.familia, f.reserva);
  };
  add(pl.fontes.titulo);
  add(pl.fontes.corpo);
  add(pl.fontes.rede);
  return [...m.entries()].map(([familia, pesos]) => ({ familia, pesos: [...pesos], ...(reservas.has(familia) ? { reserva: reservas.get(familia) } : {}) }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A foto real que o founder escolheu para a lâmina i (`visual: {tipo: "foto", midia_id}`), como "midia:<uuid>". */
export function fotoEscolhidaDaLamina(post: Pick<PostDaPlanta, "slides">, i: number): string | null {
  const v = post.slides[i]?.visual;
  return v?.tipo === "foto" && UUID.test(v.midia_id) ? `midia:${v.midia_id}` : null;
}

/**
 * R15C (divisor da Forja): a lâmina de origem de uma continuação (`continua: true`), a anterior mais próxima que não é
 * continuação. A continuação herda a cena da origem, então mostra a mesma imagem (nada se gera de novo).
 */
export function origemDaContinuacao(slides: readonly { continua?: true }[], i: number): number {
  let k = i;
  while (k > 0 && slides[k]?.continua) k--;
  return k;
}

/** A imagem que a frente de imagem gerou para a lâmina i (`fotos_laminas`, chave número ou string). */
export function fotoGeradaDaLamina(post: Pick<PostDaPlanta, "fotos_laminas">, i: number): string | null {
  return post.fotos_laminas?.[i] ?? (post.fotos_laminas as Record<string, string> | undefined)?.[String(i)] ?? null;
}

/**
 * As imagens extras que a arte pelo DNA pede para a lâmina `slide`, como src (URL ou "midia:<uuid>"): a da lâmina e a
 * foto de quem fala (`autor.foto`). Quem desenha (rota, PDF) carrega e passa em `fotos`. Precedência (A3/A4): a foto
 * real que o founder escolheu para a lâmina (`visual.foto`) ganha da gerada (`fotos_laminas`), que só preenche onde o
 * founder não escolheu. A capa escolhida (`?foto=`, `foto` da arte) ganha de tudo na lâmina 0, em quem desenha.
 */
export function fotosDoDna(post: PostDaPlanta, slide: number): Record<string, string> {
  if (!dnaDoPost(post)) return {};
  const out: Record<string, string> = {};
  const origem = post.slides[slide]?.continua ? origemDaContinuacao(post.slides, slide) : slide;
  const daLamina = fotoEscolhidaDaLamina(post, slide) ?? fotoGeradaDaLamina(post, slide) ?? (origem !== slide && origem > 0 ? fotoEscolhidaDaLamina(post, origem) ?? fotoGeradaDaLamina(post, origem) : null);
  if (daLamina) out[`lamina:${slide}`] = daLamina;
  if (post.autor?.foto) out.autor = post.autor.foto;
  return out;
}

/** A marca do BrandProfile para a planta: o @ visível na rede do post (o mesmo critério do desenho de antes). */
export function marcaDoBrand(
  brand: { nome: string; paragrafos?: string[]; paleta: MarcaDaPlanta["paleta"]; fontes?: MarcaDaPlanta["fontes"]; handles?: Partial<Record<string, string | undefined>>; identidade?: { base?: "claro" | "escuro" } | null },
  rede: string,
  temLogo: boolean,
): MarcaDaPlanta {
  const h = brand.handles?.[rede] ?? brand.handles?.instagram ?? brand.handles?.x;
  const base = brand.identidade?.base;
  const fonteTitulo = (brand.identidade as { fonte_titulo?: unknown } | null | undefined)?.fonte_titulo;
  return { ...(process.env.DECISOES_BRUNO_R20 === "1" ? { fontesCitacao: brand.paragrafos } : {}), nome: brand.nome, paleta: brand.paleta, fontes: brand.fontes, arroba: h ? comArroba(h) : arrobaDoNomeCurta(brand.nome), temLogo, ...(base ? { base } : {}), ...(typeof fonteTitulo === "string" ? { identidade: { fonte_titulo: fonteTitulo } } : {}) };
}
