// Rodada 15B (revisão da Prisma, item 10): as medidas que o portão e o avaliador de 100 pontos precisam medir do mesmo
// jeito. Antes, cada um tinha a sua (o portão media `p.gancho`, o avaliador o título da capa; repetição, prova só na
// legenda e regionalismo com regras diferentes), e um post aprovado pelo portão perdia ponto no avaliador por uma regra
// que o portão entendia de outro jeito. Puro, sem rede. Listas gerais (português do dia a dia, regiões do Brasil),
// nunca a frase, o nicho ou o número de um caso.
import { normalizarNumero } from "@/lib/motor/checar-numeros";
import { frasesDaLinha } from "@/lib/motor/pontuacao";
import { MAX_PALAVRAS_POR_LAMINA } from "@/lib/motor/regua";
import type { PostGerado, VisualSlide } from "@/lib/types";

/** Minúsculas e sem acento, para comparar palavras. */
export const normalizar = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** As palavras de um texto, sem a pontuação colada ("apê?" vira "apê"). Número e "R$" contam como palavra. */
export function palavrasDe(texto: string): string[] {
  return (texto ?? "")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, ""))
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
}

// ---------- O gancho da capa ----------

/** Marca interna do post montado a partir de um roteiro de vídeo (postDoRoteiro, no avaliador). */
export const ROTEIRO = "roteiro-de-video";

/** Print de texto e fio: o tweet é a lâmina inteira. */
export const ehPrint = (p: Pick<PostGerado, "formato" | "template" | "fio">) => p.formato === "print-tweet" || p.template === "print-x" || !!p.fio;

/** Para ver se um texto está dentro de outro sem olhar pontuação, quebra de linha nem acento. */
const corrido = (t: string) => normalizar(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * O gancho é o que aparece na primeira tela:
 * - print e fio: o primeiro tweet (o texto da primeira lâmina);
 * - roteiro: a primeira fala;
 * - capa (carrossel, imagem): o título da capa, mais o subtítulo quando ele é a segunda batida do gancho (o campo
 *   `gancho` traz as duas); sem título, o campo `gancho`.
 */
export function ganchoDaCapa(p: PostGerado): string {
  const capa = p.slides?.[0];
  if (p.padrao_inspirador === ROTEIRO) return (p.gancho || capa?.texto || "").trim();
  if (ehPrint(p)) return (capa?.texto?.trim() || p.gancho || "").trim();
  const titulo = capa?.titulo?.trim() ?? "";
  if (!titulo) return (p.gancho ?? "").trim();
  const sub = capa?.texto?.trim() ?? "";
  const gancho = corrido(p.gancho ?? "");
  if (sub && gancho.includes(corrido(titulo)) && gancho.includes(corrido(sub))) return `${titulo}\n${sub}`;
  return titulo;
}

/** Batidas do gancho: cada linha conta, e numa linha as frases (com as mesmas abreviações do pontuador). */
export function batidasDe(gancho: string): number {
  return (gancho ?? "")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .flatMap(frasesDaLinha)
    .filter((f) => /[\p{L}\p{N}]/u.test(f)).length;
}

// ---------- Texto por lâmina ----------

/**
 * Rodada 15C, Fase 2 (Forja, pela evidência da r15): no máximo 12 palavras de corpo por lâmina. A única peça da r15 que o
 * Bruno postaria tem 8 palavras por lâmina; as reprovadas por "muito texto" têm de 16 a 42. Acima de 12, a lâmina se
 * divide (motor/divisor.ts) em vez de a letra encolher. Rodada 16, texto claro (decisão do Bruno): a régua passou a 15
 * palavras com título e texto juntos (motor/regua.ts, MAX_PALAVRAS_POR_LAMINA); o nome antigo fica para quem ainda o lê
 * (o avaliador), com o mesmo número.
 */
export const MAX_PALAVRAS_CORPO_LAMINA = MAX_PALAVRAS_POR_LAMINA;
/**
 * Rodada 15C, Fase 3 (Prisma): o teto de corpo de prosa por forma aprovada (o meme vai até 14, como nos exemplos que o
 * Bruno elogiou); o divisor, o portão e o avaliador usam o mesmo.
 */
// Rodada 16, texto claro: com a régua de 15 (título e texto juntos), a exceção do meme (14) ficou abaixo do teto de todos
// e saiu; o mapa fica para a próxima forma que precisar de teto próprio.
export const TETO_CORPO_DA_FORMA: Readonly<Record<string, number>> = {};
/**
 * Rodada 16, texto claro (decisão do Bruno): o teto da lâmina de prosa conta título e texto juntos, como a arte mostra
 * (a continuação sem o título conta só o texto): até MAX_PALAVRAS_POR_LAMINA (15), o meme no teto da forma.
 */
export const tetoDaLaminaDoPost = (p: { forma?: string | null }) => TETO_CORPO_DA_FORMA[p.forma ?? ""] ?? MAX_PALAVRAS_POR_LAMINA;
/** As palavras que a lâmina mostra: o título visível (a continuação vem sem ele) e o texto. */
export const palavrasVisiveis = (s: { titulo?: string; texto?: string; continua?: boolean }) => palavrasDe(`${tituloVisivel(s)} ${s.texto ?? ""}`).length;
/** Título da lâmina: curto, até 8 palavras. */
export const MAX_PALAVRAS_TITULO_LAMINA = 8;
/** Frases por lâmina (H10, "história com poucas frases"): até 2. */
export const MAX_FRASES_POR_LAMINA = 2;
/**
 * Lâmina de lista ou de passo (o checklist ou o passo da arte, título numerado ou de passo, ou duas linhas com marcador):
 * vai até 25 palavras de corpo (frases-a-fundo.md, seção 7: as aprovadas com miolo longo são todas listas com título
 * grande) e não se divide. Auditoria da Fase 2: o mesmo critério no portão, no divisor e no avaliador.
 */
export const MAX_PALAVRAS_LISTA_LAMINA = 25;
const RE_TITULO_DE_PASSO = /^\s*(passo\s*\d+\b|\d{1,2}\s*[.)º°]|(primeiro|segundo|terceiro)\b)/iu;
const RE_LINHA_DE_LISTA = /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑✓❌⚠️])\s*\S/u;
export function ehLaminaDeLista(s: { titulo?: string; texto?: string; visual?: VisualSlide }): boolean {
  if (s.visual?.tipo === "checklist" || s.visual?.tipo === "passo" || RE_TITULO_DE_PASSO.test(s.titulo ?? "")) return true;
  return (s.texto ?? "").split(/\n+/).filter((l) => RE_LINHA_DE_LISTA.test(l)).length >= 2;
}

// ---------- Palavra repetida ----------

/** Palavras que não contam como repetição: artigo, preposição, pronome, verbo de ligação e de apoio, advérbio comum. */
export const PALAVRAS_VAZIAS: ReadonlySet<string> = new Set(
  normalizar(
    "a o as os um uma uns umas de do da dos das em no na nos nas num numa por pelo pela pelos pelas para pra pro pros com sem " +
      "e ou mas nem que se é era foi ser ter tem tinha há eu ele ela eles elas você vocês voce tu me te lhe nos nós meu minha meus minhas " +
      "seu sua seus suas teu tua isso isto aquilo este esta esse essa aquele aquela ao aos à às não sim já mais menos muito muita " +
      "tá ta tô to como quando onde quem qual quais porque por que até ate depois antes então entao só so também tambem todo toda " +
      "todos todas cada mesmo mesma outro outra está estava estão vai vou fica ficou quer sabe sabia são sao",
  ).split(/\s+/),
);

/** Palavra de conteúdo: 3 letras ou mais, sem número, fora das palavras vazias. */
const deConteudo = (w: string) => w.length >= 3 && !/\d/.test(w) && !PALAVRAS_VAZIAS.has(normalizar(w));
/** A forma para comparar: sem acento e sem o plural simples ("pacotes" e "pacote"). */
const forma = (w: string) => {
  const n = normalizar(w);
  return n.length > 4 ? n.replace(/s$/, "") : n;
};

/** A primeira palavra de conteúdo que aparece duas vezes no texto (sem acento), ou null. */
export function palavraRepetida(texto: string): string | null {
  const vistas = new Set<string>();
  for (const w of palavrasDe(texto)) {
    if (!deConteudo(w)) continue;
    const k = forma(w);
    if (vistas.has(k)) return normalizar(w);
    vistas.add(k);
  }
  return null;
}

// ---------- Concreto nas 7 primeiras ----------

export const PALAVRAS_CONCRETO = 7;

const NUMEROS_EXTENSO = new Set(
  normalizar(
    "dois duas três quatro cinco seis sete oito nove dez onze doze treze quatorze catorze quinze dezesseis dezessete dezoito dezenove " +
      "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa cem cento duzentos trezentos quinhentos mil milhão milhões " +
      "metade dobro triplo dúzia primeiro primeira terceiro terceira quarto quinto quinta sexto sétimo oitavo nono décimo",
  ).split(/\s+/),
);

// Tempo que vira cena (dia da semana, hora do dia, mês): "Toda segunda de manhã".
const TEMPO = new Set(
  normalizar(
    "segunda terça quarta sexta sábado domingo manhã madrugada noite meio-dia natal carnaval réveillon " +
      "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro",
  ).split(/\s+/),
);

// Lista curta e geral de coisas que o leitor enxerga: gente pelo papel, lugares e objetos do dia a dia. Nunca do caso.
const COISAS = new Set(
  normalizar(
    // gente
    "mãe pai filho filha avó avô irmão irmã marido esposa mulher homem vizinho vizinha dono dona aluno aluna paciente " +
      "professor professora médico médica chefe sócio sócia funcionário funcionária senhora senhor criança bebê cachorro " +
      "cachorra cão gato gata " +
      // o cargo ou o grupo do público (Rodada 15C, formas aprovadas: o grupo se reconhece pelo cargo, a fase, a situação)
      "cliente tutor tutora vet veterinário veterinária corretor corretora estudante estagiário estagiária dentista advogado " +
      "advogada contador contadora nutricionista psicólogo psicóloga fisioterapeuta personal enfermeiro enfermeira motorista " +
      "vendedor vendedora lojista empreendedor empreendedora gerente freelancer designer programador arquiteto arquiteta " +
      "engenheiro engenheira confeiteiro confeiteira cabeleireiro cabeleireira manicure barbeiro mecânico eletricista pedreiro " +
      "garçom garçonete cozinheiro cozinheira atendente recepcionista secretária treinador fotógrafo fotógrafa síndico síndica " +
      "inquilino inquilina morador moradora noiva noivo gestante idoso idosa aposentado aposentada estagiário calouro caloura " +
      "mãe pai " +
      // lugares
      "casa apê apartamento quarto sala cozinha banheiro quintal garagem rua calçada bairro cidade praia loja balcão mercado " +
      "feira padaria farmácia escola academia consultório clínica hospital igreja escritório carro ônibus metrô estrada fazenda " +
      "sítio obra oficina restaurante salão creche cartório portão porta janela elevador fila " +
      // objetos
      "planilha celular telefone whatsapp boleto pix cartão extrato recibo contrato papel caderno caneta cadeira mesa sofá " +
      "cama chave mochila sacola pacote garrafa copo xícara café prato panela geladeira fogão roupa sapato tênis relógio " +
      "computador notebook foto carta envelope dinheiro moeda conta nota",
  )
    .split(/\s+/)
    .map((w) => w.replace(/s$/, "")),
);

/** Palavras do texto com a marca de começo de frase (para não tomar a maiúscula do começo por nome próprio). */
function palavrasComInicio(texto: string): { w: string; inicio: boolean }[] {
  const out: { w: string; inicio: boolean }[] = [];
  for (const linha of (texto ?? "").split(/\n+/)) {
    let inicio = true;
    for (const bruta of linha.split(/\s+/)) {
      const w = bruta.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, "");
      if (/[\p{L}\p{N}]/u.test(w)) out.push({ w, inicio });
      if (bruta) inicio = /[.!?:]["”']?$/.test(bruta);
    }
  }
  return out;
}

/**
 * Há algo concreto nas 7 primeiras palavras: número (em algarismo ou por extenso), nome próprio (maiúscula fora do
 * começo da frase; no começo, vale quando o post usa o mesmo nome no meio de outra frase), dia ou hora, ou uma coisa
 * da lista curta de gente, lugares e objetos do dia a dia.
 */
export function temConcretoNoInicio(texto: string, textoDoPost = ""): boolean {
  return palavrasComInicio(texto)
    .slice(0, PALAVRAS_CONCRETO)
    .some(({ w, inicio }) => {
      const n = normalizar(w);
      if (/\d/.test(w)) return true;
      if (NUMEROS_EXTENSO.has(n) || TEMPO.has(n) || COISAS.has(n.replace(/s$/, ""))) return true;
      if (!/^\p{Lu}/u.test(w) || PALAVRAS_VAZIAS.has(n)) return false;
      if (!inicio) return true;
      const escapado = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Só espaço ou tab: a quebra de linha da frase por linha põe maiúscula de começo de frase depois de minúscula.
      return new RegExp(`[\\p{Ll},;][ \\t]+${escapado}(?![\\p{L}])`, "u").test(textoDoPost);
    });
}

// ---------- Prova só na legenda ----------

/** A legenda principal do post (a da rede principal, ou a primeira que houver). */
export function legendaPrincipal(p: PostGerado): string {
  const l = p.legendas ?? ({} as PostGerado["legendas"]);
  return (l[p.rede_principal] ?? Object.values(l).find((x) => typeof x === "string" && x) ?? "") as string;
}

/** Sem as hashtags. */
export const semHashtags = (t: string) => (t ?? "").replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " ").trim();

/** O que a arte desenha além do texto da lâmina (número grande, itens, grifo, antes e depois). */
export function textosDoVisual(v: VisualSlide | undefined): string[] {
  if (!v) return [];
  if (v.tipo === "numero") return [v.destaque, v.legenda ?? ""];
  if (v.tipo === "checklist") return v.itens;
  if (v.tipo === "comparacao") return [v.antes, v.depois];
  if (v.tipo === "grifo") return [v.trecho];
  if (v.tipo === "foto") return [v.grifo ?? ""];
  return [];
}

/** Tudo o que o leitor lê nas lâminas (gancho, títulos, corpos e o que a arte desenha). */
/**
 * Rodada 16 (decisão do Bruno, opção A da Vitral): a continuação do divisor aparece na arte sem o título (só o corpo,
 * seguindo a frase). O avaliador e a prova leem a lâmina como ela aparece: o título só nas lâminas que não continuam.
 */
// A mesma regra de tituloDaLamina (render/caixas.ts, da Vitral, r16-arte 2861d73): a continuação COM corpo sai sem o
// título; a continuação só com título segue com ele. Quando as duas estiverem na rodada-16, esta passa a importar dela.
export const tituloVisivel = (s: { titulo?: string; texto?: string; continua?: unknown }) => (s.continua === true && (s.texto ?? "").trim() ? "" : s.titulo ?? "");

export const textoDasLaminas = (p: PostGerado) =>
  [p.gancho ?? "", ...(p.slides ?? []).flatMap((s) => [tituloVisivel(s), s.texto, ...textosDoVisual(s.visual)])].filter(Boolean).join("\n");

/** Dado de prova: com R$ ou unidade (%, tempo, contagem de gente ou de vezes), ou de 10 para cima; ano não é prova. */
const RE_DADO =
  /(R\$\s*)?(?<![\p{L}\d.,/#@_-])(\d+(?:[.,]\d+)*)(\s*(?:%|x\b|mil\b|milh(?:ão|ões|oes|ao)\b|anos?\b|meses\b|m[eê]s\b|dias?\b|semanas?\b|horas?\b|minutos?\b|clientes?\b|vezes\b))?/giu;

/** Os dados de prova de um texto: o valor normalizado (para comparar) e como está escrito. */
export function dadosDoTexto(texto: string): { valor: string; bruto: string }[] {
  const out: { valor: string; bruto: string }[] = [];
  for (const m of semHashtags(texto).matchAll(RE_DADO)) {
    const valor = normalizarNumero(m[2]);
    const n = Number(valor);
    const comUnidade = !!(m[1] || m[3]);
    if (!comUnidade && /^\d{4}$/.test(valor) && n >= 1990 && n <= 2040) continue;
    if (!comUnidade && n < 10) continue;
    out.push({ valor, bruto: m[0].trim() });
  }
  return out;
}

/**
 * O detalhe mais forte nunca fica escondido só na legenda: `escondida` quando a legenda tem dados de prova e nenhum
 * deles aparece numa lâmina (um basta: o mais forte pode ser ele). `numeros`: os dados da legenda que faltam nas lâminas.
 */
export function provaSoNaLegenda(p: PostGerado): { escondida: boolean; numeros: string[] } {
  const daLegenda = dadosDoTexto(legendaPrincipal(p));
  const nasLaminas = new Set(dadosDoTexto(textoDasLaminas(p)).map((d) => d.valor));
  const faltam = [...new Map(daLegenda.filter((d) => !nasLaminas.has(d.valor)).map((d) => [d.valor, d.bruto])).values()];
  return { escondida: daLegenda.length > 0 && faltam.length === daLegenda.length, numeros: faltam };
}

// ---------- Regionalismo e chamada para gente de fora ----------

/** Marcas de fala regional (sul, nordeste, minas): só com o regionalismo configurado na marca. */
export const RE_REGIONAL = /(?<![\p{L}])(teu|tua|teus|tuas|bah|tri|tch[eê]|guri|guria|piá|uai|oxe|oxente|arretad[oa]|mainha|painho)(?![\p{L}])/iu;

/** As falas regionais de um texto, em minúsculas, na ordem, sem repetir. */
export function regionaisNoTexto(texto: string): string[] {
  return [...new Set([...(texto ?? "").matchAll(new RegExp(RE_REGIONAL.source, "giu"))].map((m) => m[1].toLowerCase()))];
}

/**
 * A chamada fala com gente de fora da região: aí a voz fica neutra, mesmo com regionalismo configurado. Lista fechada
 * de regiões ("fora do horário" não é gente de fora).
 */
export const RE_DE_FORA = new RegExp(
  String.raw`\bfora d[oa]s?\s+(sul|norte|nordeste|sudeste|centro-oeste|rio grande|estado|regi[ãa]o|cidade|capital|interior|ga[uú]cho|pampa|minas|bahia|sert[ãa]o|nordestinos?)\b` +
    String.raw`|\b(gente|quem [ée]|quem mora|pessoal|amigos?) de fora\b|\bde outr[oa]s? (estados?|regi[õo]es|regi[ãa]o|cidades?)\b|\bmora(m)? longe\b|\bem outr[oa] (estado|regi[ãa]o|cidade)\b`,
  "iu",
);

export const falaComGenteDeFora = (texto: string) => RE_DE_FORA.test(texto ?? "");

/** A chamada do post: a última linha da legenda (sem hashtag), a última lâmina e a chamada final. */
export function chamadaDoPost(p: PostGerado): string {
  const legenda = legendaPrincipal(p).split(/\n+/).filter((l) => l.trim() && !/^\s*#/.test(l));
  const ultima = p.slides?.[p.slides.length - 1];
  return [legenda[legenda.length - 1] ?? "", ultima?.titulo ?? "", ultima?.texto ?? "", p.chamada_final ?? ""].join("\n");
}
