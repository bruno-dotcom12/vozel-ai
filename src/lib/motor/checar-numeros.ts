import { fontesDeNatureza, fonteNaturezaLigada } from "@/lib/brand/natureza-fonte";
// Checagem de números depois da geração com IA. Modelo pequeno inventa dado ("analisamos 3.847 PMEs",
// "queda de 40% em afastamentos", "metade dos nossos pedidos") mesmo proibido no prompt. Aqui, todo número com
// unidade (%, R$, horas, mil...) ou maior que 10, e toda quantidade por extenso (metade, o dobro, triplicou), só fica
// no post se aparecer nas fontes: site, respostas do founder, memória, materiais, notícias ou a pesquisa de mercado.
// O que não aparece vira [PREENCHER: número real] e o post vai para revisão.
import { alternanciaLigada } from "./alternancia";
import { falasDoMotor, textoDaFalaComoFonte } from "./falas";
import { textosDosFatos } from "./fatos";
import { comRevisao } from "./revisao";
import { semPontoDuplo, trocarNoPost, trocarNoRoteiro } from "./campos-visiveis";
import type { Analise, BrandProfile, PostGerado, VisualSlide } from "@/lib/types";
import type { Preferencias, RoteiroVideo } from "./contrato";
import type { FonteNumero, OrigemNumero } from "@/lib/qualidade/avaliador/tipos";

// Últimos consertos da R15: o [PREENCHER] que a troca deixa não chega à tela (a frase sai no fim, em
// semPreencherEmTitulo); o aviso não promete o marcador.
export const AVISO_NUMEROS = "Tirei números que não estavam nas fontes. Confira se as frases ainda dizem o que você quer antes de publicar.";

const UNIDADE = String.raw`%|x\b|k\b|mil\b|milh(?:ão|ões|oes|ao)\b|bilh(?:ão|ões|oes|ao)\b|h\b|horas?\b|dias?\b|minutos?\b|min\b|segundos?\b|semanas?\b|meses\b|m[eê]s\b|anos?\b|vez(?:es)?\b`;
// Número solto (não colado em letra, @, #, / ou outro número), com R$ antes ou unidade depois, opcionais.
export const RE_NUMERO = new RegExp(String.raw`(R\$\s*)?(?<![\p{L}\d.,/#@_-])(\d+(?:[.,]\d+)*)(\s*(?:${UNIDADE}))?`, "giu");
const RE_URL = /https?:\/\/\S+/g;

/** "1.900.000" e "1900000" são o mesmo número; "1,5" vira "1.5"; "50,00" vira "50". */
export function normalizarNumero(n: string): string {
  const v = /^\d{1,3}([.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, "") : n.replace(",", ".");
  return v.replace(/\.0+$/, "");
}

/** Valor por extenso: "1,9 milhão" e "1.900.000" são o mesmo; "81K" e "81 mil" também. */
function valorCanonico(n: string, unidade?: string): string {
  const base = normalizarNumero(n);
  const u = unidade?.trim().toLowerCase() ?? "";
  const mult = /^milh/.test(u) ? 1e6 : /^bilh/.test(u) ? 1e9 : u === "mil" || u === "k" ? 1e3 : 1;
  return mult === 1 ? base : String(Math.round(Number(base) * mult));
}

/**
 * Quantidade por extenso que afirma um dado ("metade dos nossos pedidos", "o dobro de clientes", "triplicou"). Tem a
 * mesma regra dos números: só fica se a mesma quantidade aparece nas fontes. Chave: "q:<quantidade>".
 */
const QUANTIDADES: [RegExp, string, "nome" | "verbo"][] = [
  [/\b(a\s+)?metade\b/giu, "q:metade", "nome"],
  [/\b(um|1)\s+ter[cç]o\b/giu, "q:terco", "nome"],
  [/\bdois\s+ter[cç]os\b/giu, "q:dois-tercos", "nome"],
  [/\bum\s+quarto\s+d[aoe]s?\b/giu, "q:quarto", "nome"],
  [/\bo\s+dobro\b/giu, "q:dobro", "nome"],
  [/\bo\s+triplo\b/giu, "q:triplo", "nome"],
  [/\b(dobrou|dobraram|dobramos|duplicou|duplicaram|duplicamos)\b/giu, "q:dobro", "verbo"],
  [/\b(triplicou|triplicaram|triplicamos)\b/giu, "q:triplo", "verbo"],
  [/\b(quadruplicou|quadruplicaram|quadruplicamos)\b/giu, "q:quadruplo", "verbo"],
];

/**
 * Rodada 15 (prova da Forja, 04/10): número por extenso na fonte ("quatro horas por semana") vale para o algarismo no
 * texto ("4 horas"). Antes o "4" saía como número sem fonte e o gancho ficava mutilado.
 */
const POR_EXTENSO: Record<string, string> = {
  dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7", oito: "8", nove: "9", dez: "10",
  onze: "11", doze: "12", treze: "13", quatorze: "14", catorze: "14", quinze: "15", dezesseis: "16", dezessete: "17", dezoito: "18",
  dezenove: "19", vinte: "20", trinta: "30", quarenta: "40", cinquenta: "50", sessenta: "60", setenta: "70", oitenta: "80", noventa: "90", cem: "100",
};
const RE_EXTENSO = new RegExp(`(?<![\\p{L}])(${Object.keys(POR_EXTENSO).join("|")})(?![\\p{L}])`, "gu");

/** Todos os números que aparecem nas fontes, normalizados, também na forma por extenso e as quantidades por extenso. */
export function numerosDasFontes(textos: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const t of textos) {
    for (const m of (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().matchAll(RE_EXTENSO)) out.add(POR_EXTENSO[m[1]]);
    const perto: { pos: number; valores: number[] }[] = [];
    for (const m of (t ?? "").matchAll(RE_NUMERO)) {
      const base = normalizarNumero(m[2]);
      const canonico = valorCanonico(m[2], m[3]);
      out.add(base);
      out.add(canonico);
      perto.push({ pos: m.index ?? 0, valores: [...new Set([Number(base), Number(canonico)])] });
    }
    for (const v of derivados(perto)) out.add(v);
    for (const [re, chave] of QUANTIDADES) if (new RegExp(re.source, re.flags).test(t ?? "")) out.add(chave);
  }
  return out;
}

/** Distância máxima (em caracteres) entre dois números da mesma fonte para a conta entre eles valer como fato. */
const DISTANCIA_DERIVADO = 600;

/**
 * Últimos consertos da R15 (amostra: "R$ 60 mil a mais" virou [PREENCHER], sendo a faixa que "subiu de R$ 280 mil para
 * R$ 340 mil", os dois na fonte): soma, diferença e porcentagem simples de dois números que a mesma fonte cita perto um
 * do outro contam como fato. Só perto: números soltos de fontes diferentes, combinados, cobririam quase qualquer número
 * e a checagem deixaria de pegar dado inventado. Porcentagem: a parte sobre o todo e a variação de um para o outro.
 */
function derivados(numeros: { pos: number; valores: number[] }[]): string[] {
  const out: string[] = [];
  const add = (v: number) => {
    if (!Number.isFinite(v) || v <= 0) return;
    out.push(String(Math.round(v)), String(Math.round(v * 10) / 10));
  };
  for (let i = 0; i < numeros.length; i++) {
    for (let j = i + 1; j < numeros.length && numeros[j].pos - numeros[i].pos <= DISTANCIA_DERIVADO; j++) {
      for (const a of numeros[i].valores) {
        for (const b of numeros[j].valores) {
          if (!(a > 0 && b > 0) || a === b) continue;
          // Só entre números da mesma grandeza (280 e 340, 280000 e 340000), não 280 com 340000.
          if (Math.max(a, b) / Math.min(a, b) > 1000) continue;
          const [menor, maior] = a < b ? [a, b] : [b, a];
          add(a + b);
          add(maior - menor);
          add((menor / maior) * 100);
          add(((maior - menor) / menor) * 100);
          add(((maior - menor) / maior) * 100);
        }
      }
    }
  }
  return out;
}

/** Troca as quantidades por extenso sem fonte: nome vira [PREENCHER: número real], verbo vira [PREENCHER: quanto cresceu]. */
function trocarQuantidadesSemFonte(texto: string, fontes: Set<string>): { texto: string; trocados: number } {
  let trocados = 0;
  let novo = texto;
  for (const [re, chave, tipo] of QUANTIDADES) {
    if (fontes.has(chave)) continue;
    novo = novo.replace(new RegExp(re.source, re.flags), () => {
      trocados++;
      return tipo === "verbo" ? "[PREENCHER: quanto cresceu]" : "[PREENCHER: número real]";
    });
  }
  return { texto: novo, trocados };
}

/**
 * Números de um texto que não aparecem nas fontes, sem as exceções de ano e de estrutura: serve para conferir
 * texto que precisa ser fiel à fonte (o extrator da memória), não post. Devolve cada número como está no texto.
 */
export function numerosSemFonte(texto: string, fontes: Set<string>): string[] {
  const faltam: string[] = [];
  for (const m of (texto ?? "").replace(RE_URL, " ").matchAll(RE_NUMERO)) {
    if (!fontes.has(normalizarNumero(m[2])) && !fontes.has(valorCanonico(m[2], m[3]))) faltam.push(m[0].trim());
  }
  return faltam;
}

// Tempo sem número continua natural: "Passei 3 semanas" vira "Passei semanas", "em 30 segundos" vira "em segundos".
const PLURAL_TEMPO: Record<string, string> = {
  h: "horas", hora: "horas", horas: "horas", dia: "dias", dias: "dias", minuto: "minutos", minutos: "minutos", min: "minutos",
  segundo: "segundos", segundos: "segundos", semana: "semanas", semanas: "semanas", "mês": "meses", mes: "meses", meses: "meses",
  ano: "anos", anos: "anos",
};

/**
 * Troca no texto os números sem fonte. Tempo e contagem perdem o número e a frase segue ("Ouvimos 47 founders"
 * vira "Ouvimos founders"); porcentagem, dinheiro e multiplicador, que não se leem sem número, viram
 * [PREENCHER: número real]. Devolve o texto novo e quantos números mexeu.
 */
/**
 * `marcar`: o número sem fonte vira sempre [PREENCHER], nunca sai calado (gancho, título e texto da lâmina: "Domingo,
 * horas" ficou quebrado na amostra da Fase 3; com a marca, o acabamento tira a frase inteira ou a revisão reescreve).
 */
export function trocarNumerosSemFonte(texto: string, fontes: Set<string>, o: { marcar?: boolean } = {}): { texto: string; trocados: number } {
  if (!texto) return { texto, trocados: 0 };
  let trocados = 0;
  // Links (com UTM, ids) ficam como estão.
  const partes = texto.split(RE_URL);
  const links = texto.match(RE_URL) ?? [];
  const novas = partes.map((parte) => {
    const trocada = parte.replace(RE_NUMERO, (inteiro, reais: string | undefined, numero: string, unidade: string | undefined, offset: number) => {
        // Já é um placeholder, ou está dentro de um.
        if (parte.slice(Math.max(0, offset - 12), offset).includes("[PREENCHER")) return inteiro;
        const n = normalizarNumero(numero);
        const valor = Number(n);
        const extenso = valorCanonico(numero, unidade);
        const ano = !reais && !unidade && /^\d{4}$/.test(n) && valor >= 1990 && valor <= 2040;
        // "3 passos", "5 erros": número pequeno sem unidade é estrutura do post, não dado.
        const estrutura = !reais && !unidade && valor <= 10;
        if (ano || estrutura || fontes.has(n) || fontes.has(extenso)) return inteiro;
        trocados++;
        const u = unidade?.trim().toLowerCase();
        // Só tira o número quando a frase continua de pé: "Passei 3 semanas" vira "Passei semanas", mas
        // "em menos de 30 segundos" e "além de 15." pedem o número, e viram [PREENCHER].
        const antes = parte.slice(Math.max(0, offset - 16), offset).toLowerCase();
        const depois = parte.slice(offset + (inteiro as string).length);
        // Contagem solta no fim da frase ("além de 15.") também pede o número; com unidade, a palavra segura a frase.
        const pedeNumero = /\b(menos de|mais de|até|ate|cerca de|apenas|só|uns|umas|entre|de|a|e|ou|x)\s*$/.test(antes) || (!u && /^\s*([.,;:!?)=+x]|$)/.test(depois));
        // O espaço antes do número já separa a palavra: "Passei 3 semanas" vira "Passei semanas".
        if (!reais && !pedeNumero && !o.marcar && u && PLURAL_TEMPO[u]) return PLURAL_TEMPO[u];
        if (!reais && !pedeNumero && !o.marcar && !u) return "\u0000"; // contagem: sai, e o espaço que sobrar é limpo abaixo
        return `${reais ?? ""}[PREENCHER: número real]${unidade ?? ""}`;
      });
    if (!trocada.includes("\u0000")) return trocada;
    // Só onde um número saiu: junta os espaços que sobraram.
    return trocada
      .replace(/ ?\u0000 ?/g, " ")
      .replace(/(^|\n) (\S)/g, "$1$2")
      .replace(/ {2,}/g, " ")
      .replace(/ ([.,;:!?])/g, "$1");
  });
  const comNumeros = novas.reduce((acc, p, i) => acc + p + (links[i] ?? ""), "");
  const q = trocarQuantidadesSemFonte(comNumeros, fontes);
  return { texto: q.texto, trocados: trocados + q.trocados };
}

function marcar(revisar: string[] | undefined, trocou: boolean): string[] | undefined {
  if (!trocou) return revisar;
  return [...new Set([...(revisar ?? []), AVISO_NUMEROS])];
}

/** Posts e roteiros com os números sem fonte trocados e marcados para revisão. */
/**
 * Rodada 10: o visual do slide passa pela mesma checagem. Se ela mexer em algum texto dele (número sem fonte), o visual
 * sai inteiro: a arte deduz do texto do slide, onde o [PREENCHER] fica visível para a revisão.
 */
function visualConferido(v: VisualSlide | undefined, fontes: Set<string>): VisualSlide | undefined {
  if (!v) return undefined;
  const textos = v.tipo === "numero" ? [v.destaque, v.legenda ?? ""] : v.tipo === "checklist" ? v.itens : v.tipo === "comparacao" ? [v.antes, v.depois] : v.tipo === "grifo" ? [v.trecho] : v.tipo === "foto" ? [v.grifo ?? ""] : [];
  return textos.every((x) => trocarNumerosSemFonte(x, fontes).trocados === 0) ? v : undefined;
}

export function checarNumeros<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
  fontes: Set<string>,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; trocados: number } {
  let total = 0;
  const t = (s: string, marcar = false) => {
    const r = trocarNumerosSemFonte(s, fontes, { marcar });
    total += r.trocados;
    return r.texto;
  };
  const novosPosts = posts.map((p) => {
    const antes = total;
    const post = {
      ...p,
      // Na tela, frase sem o número fica quebrada: o número sem fonte vira [PREENCHER] (a frase sai ou é reescrita).
      gancho: t(p.gancho, true),
      slides: p.slides.map((s) => {
        const visual = visualConferido(s.visual, fontes);
        return { ...s, titulo: t(s.titulo, true), texto: t(s.texto, true), visual };
      }).map(({ visual, ...s }) => (visual ? { ...s, visual } : s)),
      legendas: Object.fromEntries(Object.entries(p.legendas).map(([rede, l]) => [rede, t(l)])) as P["legendas"],
    };
    return { ...post, precisa_revisao: marcar(p.precisa_revisao, total > antes) };
  });
  const novosRoteiros = roteiros?.map((r) => {
    const antes = total;
    const roteiro = {
      ...r,
      gancho: t(r.gancho),
      ...(r.gancho_tela ? { gancho_tela: t(r.gancho_tela) } : {}),
      cenas: r.cenas.map((c) => ({ ...c, fala: t(c.fala), ...(c.tela ? { tela: t(c.tela) } : {}) })),
      chamada_final: t(r.chamada_final),
      legenda: t(r.legenda),
    };
    return { ...roteiro, precisa_revisao: marcar(r.precisa_revisao, total > antes) };
  });
  return { posts: novosPosts, roteiros: novosRoteiros, trocados: total };
}

/**
 * Travas de formato que o prompt não garante: markdown vira texto puro (LinkedIn e Instagram mostram os
 * asteriscos), "link na bio" só no Instagram, "founder" como origem só quando o founder contou algo, e nome de
 * campo interno escrito no texto vai para revisão.
 */
export function limparFormato<T extends { legendas?: Record<string, string>; legenda?: string; origem_tema?: string }>(itens: T[], temFounder: boolean): T[] {
  const semMarkdown = (t: string) => t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/^#{1,6}\s+/gm, "");
  const semBio = (t: string) => t.replace(/\b(link|clique|clica|toque)( aqui)? na bio\b/gi, (m) => m.replace(/na bio/i, "no perfil"));
  return itens.map((i) => {
    const rede = (i as { rede?: string }).rede;
    const legendas = i.legendas
      ? Object.fromEntries(Object.entries(i.legendas).map(([r, l]) => [r, r === "instagram" ? semMarkdown(l) : semBio(semMarkdown(l))]))
      : undefined;
    const legenda = typeof i.legenda === "string" ? (rede && rede !== "instagram" ? semBio(semMarkdown(i.legenda)) : semMarkdown(i.legenda)) : undefined;
    const texto = JSON.stringify([legendas, legenda, (i as { gancho?: string }).gancho, (i as { slides?: unknown }).slides, (i as { cenas?: unknown }).cenas]);
    const revisar = (i as { precisa_revisao?: string[] }).precisa_revisao;
    return {
      ...i,
      ...(legendas ? { legendas } : {}),
      ...(legenda !== undefined ? { legenda } : {}),
      ...(!temFounder && i.origem_tema === "founder" ? { origem_tema: "site" } : {}),
      ...(RE_CAMPO_INTERNO.test(texto) ? { precisa_revisao: [...new Set([...(revisar ?? []), AVISO_CAMPO_INTERNO])] } : {}),
    };
  });
}

/** Nomes de campo do CONTEXTO que o modelo às vezes escreve no texto ("Em_alta_no_nicho mostra que..."). */
const RE_CAMPO_INTERNO =
  /\b(em_alta_no_nicho|memoria_founder|estilo_founder|memoria_usada|site_extraido|conhecimento_founder|referencias_nicho|transcricao_audio|brand_book_extraido|publico_alvo|mercado_pesquisado|formatos_permitidos|precisa_revisao|origem_tema)\b/i;
export const AVISO_CAMPO_INTERNO = "O texto cita um nome técnico do sistema (como em_alta_no_nicho). Reescreva essa frase antes de publicar.";

// Nome técnico que escapou para diagnóstico, avisos ou estratégia vira a palavra que o founder entende.
const NOMES_HUMANOS: [RegExp, string | ((...args: string[]) => string)][] = [
  [/\bsite_extraido(\.\w+)*\b/gi, "o seu site"],
  [/\bconhecimento_founder\b/gi, "as suas respostas"],
  [/\bmemoria_founder\b/gi, "o que você já contou"],
  [/\bestilo_founder\b/gi, "o seu jeito de escrever"],
  [/\btranscricao_audio\b/gi, "o seu áudio"],
  [/\bem_alta_no_nicho\b/gi, "a pesquisa do que está em alta"],
  [/\bmercado_pesquisado\b/gi, "a pesquisa de mercado"],
  [/\breferencias_nicho\b/gi, "as referências do nicho"],
  [/\bdesempenho_proprio\b/gi, "os números dos seus posts"],
  [/\binsights_audiencia(\.\w+)*\b/gi, "os dados da sua audiência"],
  [/\bhistorico_preferencias\b/gi, "o que você aprovou antes"],
  [/\bformatos_permitidos\b/gi, "os formatos escolhidos"],
  [/\bbrand_book_extraido\b/gi, "o seu brand book"],
  [/\bpublico_alvo\b/gi, "o seu público"],
  [/\bnoticias\b(?=\s+(veio|vazio|está|esta))/gi, "a lista de notícias"],
  [/\bnoticia_comentada\b/gi, "notícia comentada"],
  // O objeto CONTEXTO e os campos do post que o modelo às vezes cita nos avisos ("o CONTEXTO não detalha").
  [/\b([NnDd])?([Oo]) CONTEXTO\b/g, (_m: string, p: string | undefined, o: string) => `${p ?? ""}${o} que você me passou`],
  [/\bCONTEXTO\b/g, "o que você me passou"],
  [/\b(?:no|na) legenda[_ ](instagram|linkedin|x|facebook)\b/gi, (_m: string, r: string) => `na legenda do ${REDES_NOME[r.toLowerCase()]}`],
  [/\blegenda[_ ](instagram|linkedin|x|facebook)\b/gi, (_m: string, r: string) => `legenda do ${REDES_NOME[r.toLowerCase()]}`],
  [/\bslides_ou_arte\b/gi, "os slides"],
  [/\bchamada_final\b/gi, "a chamada final"],
  [/\bdirecao_capa\b/gi, "a capa"],
  [/\bmidia_id\b/gi, "a foto"],
  [/\b(midias_founder|memoria_usada)\b/gi, "as suas fotos"],
  [/\b(regras_do_founder|exemplos_aprovados)\b/gi, "o que você já ensinou"],
  [/\b(temas_a_evitar|ganchos_ja_usados)\b/gi, "o que você já publicou"],
  [/\bgatilho_identificacao\b/gi, "a situação que o seu público vive"],
  [/\benderecamento\b/gi, "o público do post"],
  [/\bprovas\b(?=\s+do site)/gi, "depoimentos"],
];

const REDES_NOME: Record<string, string> = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" };

/**
 * Sem "grátis", "gratuito", "free" e "de graça" no que a tela mostra (regra do produto). Depois de "é", "são", "sai",
 * "fica", vira "sem custo" ("o teste é grátis" -> "o teste é sem custo"); junto de um nome, sai ("App gratuito
 * brasileiro" -> "App brasileiro").
 */
export function semGratuito(t: string): string {
  const PALAVRA = String.raw`(?:gr[aá]tis|gratuit[oa]s?|gratuitamente|de gra[cç]a|free)`;
  return t
    // "é" não é letra para o \b do JavaScript: a borda da esquerda é o começo ou um espaço.
    .replace(new RegExp(String.raw`(^|\s)(é|são|sao|ser|sai|saem|fica|ficam|seja|sejam)\s+${PALAVRA}\b`, "gi"), "$1$2 sem custo")
    .replace(new RegExp(String.raw`\s*\b${PALAVRA}\b`, "gi"), "")
    .replace(/\s+([,.;:!?])/g, "$1")
    // Vírgula que ficou antes do ponto ou no fim ("e aula de graça, gratuitamente." -> "e aula.").
    .replace(/[,;:](?=[.!?]|\s*$)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// O founder lê os avisos: nada de "o founder" em terceira pessoa ("Confirme com o founder os detalhes" -> "Confirme
// os detalhes"; "o founder precisa" -> "você precisa").
const FOUNDER_EM_TERCEIRA: [RegExp, string][] = [
  [/\b(confirm\w*|confir\w*|pergunt\w*|verifiqu\w*|valid\w*|chequ\w*|alinh\w*|revis\w*)\s+com\s+o\s+founder\s+/gi, "$1 "],
  [/\bcom o founder\b/gi, "com você"],
  [/\b(ao|pelo|para o|pro) founder\b/gi, (_m: string, p: string) => ({ ao: "a você", pelo: "por você", "para o": "para você", pro: "pra você" })[p.toLowerCase()] ?? "você"] as unknown as [RegExp, string],
  // Nome antigo do padrão, guardado em pautas feitas antes da troca no catálogo.
  [/\bBastidor(es)? do founder\b/g, "Bastidores"],
  // "História do founder" -> "Sua história"; "bastidores do founder" -> "seus bastidores".
  [/(^|[\s("“])(\p{L}+) do founder\b/gu, ((_m: string, antes: string, nome: string) => {
    const plural = /s$/i.test(nome);
    const fem = /as?$/i.test(nome) && !/(ema|oma|ama)s?$/i.test(nome);
    const pron = `${fem ? "sua" : "seu"}${plural ? "s" : ""}`;
    const inicio = /[A-ZÀ-Ú]/.test(nome[0]);
    return `${antes}${inicio ? pron[0].toUpperCase() + pron.slice(1) : pron} ${nome.toLowerCase()}`;
  }) as unknown as string],
  [/(^|[.!?]\s+)O founder\b/g, "$1Você"],
  [/\bo founder\b/g, "você"],
];

/** Troca nomes de campo do CONTEXTO por palavras do founder, em qualquer texto. */
export function humanizarCampos(t: string): string {
  const trocado = semGratuito(
    [...NOMES_HUMANOS, ...FOUNDER_EM_TERCEIRA].reduce((acc, [re, nome]) => acc.replace(re, nome as string), t),
  );
  // Nome de campo que sobrou (palavra_com_sublinhado) vira palavras soltas.
  // Arroba e endereço (@joao_silva, /meu_post) ficam como estão.
  return trocado.replace(/(?<![@/.\w-])([a-z]+(?:_[a-z]+)+)(?![\w/.-]*\.\w)(?![\w/-])/g, (m) => m.replace(/_/g, " "));
}

/**
 * A análise como a tela recebe, com o texto do motor limpo (sem nome técnico, sem "o founder", sem grátis): aplicado
 * também ao LER, para as pautas guardadas antes dos filtros. No texto dos posts (gancho, slides, legendas), que é
 * conteúdo do founder, só tira o ponto duplo (Rodada 8.2); não mexe em ids e valores de lista. Não regrava nada.
 */
export function humanizarAnalise<A extends Analise>(a: A): A {
  const h = humanizarCampos;
  const hs = (v: string | undefined) => (typeof v === "string" && v ? h(v) : v);
  const roteiros = (a as { roteiros?: Record<string, unknown>[] }).roteiros;
  const ci = (a as { contexto_inferido?: Record<string, unknown> }).contexto_inferido;
  return {
    ...a,
    resumo_negocio: hs(a.resumo_negocio) ?? a.resumo_negocio,
    publico: hs(a.publico) ?? a.publico,
    tom_de_voz: hs(a.tom_de_voz) ?? a.tom_de_voz,
    posicionamento: hs(a.posicionamento) ?? a.posicionamento,
    pilares: humanizarTudo(a.pilares),
    diagnostico: humanizarTudo(a.diagnostico),
    estrategia: humanizarTudo(a.estrategia),
    avisos: humanizarTudo(a.avisos),
    // Rodada 8.1: cada item de revisão com o nível (bloqueia ou sugestão), também nas pautas guardadas antes, e sem
    // texto de sistema (comRevisao, src/lib/motor/revisao.ts).
    posts: a.posts.map((p) => {
      const x = p as PostGerado & { precisa_revisao?: string[]; padrao_referencia?: { nome: string; fonte_url: string }; padrao_viral?: { nome: string; origem: string }; enderecamento?: Record<string, unknown>; angulo_novo?: string };
      // Rodada 8.2: o ponto duplo das pautas guardadas antes da correção também sai na leitura (reticências ficam).
      return comRevisao({
        ...trocarNoPost(x, semPontoDuplo),
        por_que: hs(x.por_que) ?? x.por_que,
        ...(x.precisa_revisao ? { precisa_revisao: humanizarTudo(x.precisa_revisao) } : {}),
        ...(x.padrao_referencia ? { padrao_referencia: { ...x.padrao_referencia, nome: h(x.padrao_referencia.nome) } } : {}),
        ...(x.padrao_viral ? { padrao_viral: { ...x.padrao_viral, nome: h(x.padrao_viral.nome) } } : {}),
        ...(x.angulo_novo ? { angulo_novo: h(x.angulo_novo) } : {}),
        ...(x.enderecamento ? { enderecamento: { ...x.enderecamento, ...Object.fromEntries(["publico", "gatilho_identificacao", "acao_esperada"].filter((k) => typeof x.enderecamento![k] === "string").map((k) => [k, h(x.enderecamento![k] as string)])) } } : {}),
      });
    }),
    ...(roteiros ? {
      roteiros: roteiros.map((r) => comRevisao({
        ...(trocarNoRoteiro(r as unknown as RoteiroVideo, semPontoDuplo) as unknown as Record<string, unknown>),
        ...(Array.isArray(r.precisa_revisao) ? { precisa_revisao: humanizarTudo(r.precisa_revisao as string[]) } : {}),
        ...(typeof r.dica_gravacao === "string" ? { dica_gravacao: h(r.dica_gravacao) } : {}),
        ...(r.padrao_referencia && typeof (r.padrao_referencia as { nome?: unknown }).nome === "string"
          ? { padrao_referencia: { ...(r.padrao_referencia as object), nome: h((r.padrao_referencia as { nome: string }).nome) } } : {}),
      })),
    } : {}),
    ...(ci ? { contexto_inferido: { ...ci, publico: hs(ci.publico as string), tom_resumo: hs(ci.tom_resumo as string) } } : {}),
    ...(typeof (a as { comentario_frequencia?: unknown }).comentario_frequencia === "string" ? { comentario_frequencia: h((a as { comentario_frequencia: string }).comentario_frequencia) } : {}),
    ...(typeof (a as { o_que_aprendi?: unknown }).o_que_aprendi === "string" ? { o_que_aprendi: h((a as { o_que_aprendi: string }).o_que_aprendi) } : {}),
  };
}

/** Aplica humanizarCampos em todas as strings de um objeto (diagnóstico, estratégia, avisos). */
export function humanizarTudo<T>(v: T): T {
  if (typeof v === "string") return humanizarCampos(v) as T;
  if (Array.isArray(v)) return v.map(humanizarTudo) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, humanizarTudo(x)])) as T;
  return v;
}

/** Tudo o que a IA recebeu como fato: o que o site diz, o que o founder contou, materiais, notícias e a pesquisa. */
export function textosDasFontes(brand: BrandProfile, pref: Preferencias | null, extras: (string | null | undefined)[] = []): (string | null | undefined)[] {
  return [...extras, ...fontesRotuladas(brand, pref).map((f) => f.texto)];
}

/** Um texto de fonte com o nome da fonte (para gravar de onde veio cada número do post). */
export interface FonteRotulada {
  fonte: FonteNumero;
  texto: string | null | undefined;
}

/** As fontes de textosDasFontes, na mesma ordem, cada uma com o nome; `extras` (já rotulados) vêm antes. */
export function fontesRotuladas(brand: BrandProfile, pref: Preferencias | null, extras: FonteRotulada[] = []): FonteRotulada[] {
  const de = (fonte: FonteNumero, textos: (string | null | undefined)[]) => textos.map((texto) => ({ fonte, texto }));
  return [
    ...extras,
    // O que a própria marca publicou no Instagram também é fonte (quem não tem site entra por ele).
    ...de("conta_instagram", [brand.instagram?.bio, ...(brand.instagram?.posts.map((p) => p.legenda) ?? [])]),
    ...(fonteNaturezaLigada() ? de("site", [...fontesDeNatureza(brand), ...(brand.paginas ?? []).map((p) => p.texto)]) : []),
    ...de("site", [brand.nome, brand.title, brand.description, brand.og?.description, ...brand.headings.h1, ...brand.headings.h2, ...brand.paragrafos, ...(brand.provas ?? [])]),
    ...de("respostas", [JSON.stringify(pref?.conhecimento_founder ?? {}), pref?.founder?.transcricao_audio]),
    // Rodada 19, Onda 2b (ALTERNANCIA=1): as falas reais do founder também são fonte, então a aspas literal passa na fidelidade e as outras seguem barradas.
    // O nome de quem falou só entra se foi liberado (falasDoMotor).
    ...(alternanciaLigada() ? de("respostas", falasDoMotor(pref?.falas_reais).map(textoDaFalaComoFonte)) : []),
    ...de("materiais", [pref?.brand_book_texto]),
    ...de("respostas", [pref?.objetivo_livre, pref?.publico_alvo]),
    ...de("noticias", [JSON.stringify(pref?.noticias ?? [])]),
    // Rodada 19: os fatos da pesquisa a cada lote, um texto por fato (título, resumo e o veículo), para o número ou o fato
    // da pesquisa passar no portão e no juiz de fidelidade, e o inventado continuar barrado.
    ...de("noticias", textosDosFatos(pref?.pesquisa_lote?.fatos ?? [])),
    ...de("pesquisa", [JSON.stringify(pref?.pesquisa_mercado ?? {})]),
    ...de("respostas", [JSON.stringify(pref?.contexto_empresa ?? {})]),
  ];
}

// Rodada 15B (D): de onde veio cada número que ficou no post, para auditoria (o avaliador zera o post com número sem
// origem). Mesma régua de numerosDasFontes: o número igual na fonte, por extenso na fonte ("quatro horas" vale "4
// horas"), quantidade por extenso ("metade") ou a conta de dois números próximos da mesma fonte (soma, diferença,
// porcentagem). Primeiro a fonte que cita o número igual; a conta só quando nenhuma cita.

/** Até ~160 caracteres da fonte em volta do trecho [ini, fim), cortado em palavra inteira. */
function trechoDaFonte(texto: string, ini: number, fim: number): string {
  const folga = Math.max(0, 160 - (fim - ini));
  let a = Math.max(0, ini - Math.floor(folga * 0.4));
  let b = Math.min(texto.length, Math.max(fim, a + 160));
  if (b - a > 160) b = a + 160;
  if (a > 0) a = texto.indexOf(" ", a) + 1 || a;
  if (b < texto.length) b = texto.lastIndexOf(" ", b) > Math.max(a, fim - 1) ? texto.lastIndexOf(" ", b) : b;
  return texto.slice(a, b).replace(/\s+/g, " ").trim().slice(0, 160);
}

/** Os valores (base e por extenso) de um número do texto. */
const valoresDe = (numero: string, unidade?: string) => new Set([normalizarNumero(numero), valorCanonico(numero, unidade)]);

const RE_EXTENSO_POST = new RegExp(`(?<![\\p{L}])(${Object.keys(POR_EXTENSO).filter((k) => Number(POR_EXTENSO[k]) > 10).join("|")})(?![\\p{L}])`, "giu");
const semAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Onde as fontes citam um destes valores: igual, por extenso ou como conta de dois números próximos. */
function acharNaFonte(valores: Set<string>, fontes: FonteRotulada[]): Omit<OrigemNumero, "numero"> | null {
  for (const f of fontes) {
    const t = f.texto ?? "";
    for (const m of t.matchAll(RE_NUMERO)) {
      if ([...valoresDe(m[2], m[3])].some((v) => valores.has(v))) return { fonte: f.fonte, trecho: trechoDaFonte(t, m.index ?? 0, (m.index ?? 0) + m[0].length) };
    }
  }
  for (const f of fontes) {
    const t = f.texto ?? "";
    // Mesmo comprimento: a forma sem acento casa índice a índice com a original.
    for (const m of semAcentos(t).matchAll(new RegExp(RE_EXTENSO.source, "giu"))) {
      if (valores.has(POR_EXTENSO[m[1].toLowerCase()])) return { fonte: f.fonte, trecho: trechoDaFonte(t, m.index ?? 0, (m.index ?? 0) + m[0].length) };
    }
  }
  for (const f of fontes) {
    const t = f.texto ?? "";
    const nums = [...t.matchAll(RE_NUMERO)].map((m) => ({ ini: m.index ?? 0, fim: (m.index ?? 0) + m[0].length, valores: [...new Set([...valoresDe(m[2], m[3])].map(Number))] }));
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length && nums[j].ini - nums[i].ini <= DISTANCIA_DERIVADO; j++) {
        for (const a of nums[i].valores) {
          for (const b of nums[j].valores) {
            if (!(a > 0 && b > 0) || a === b || Math.max(a, b) / Math.min(a, b) > 1000) continue;
            const [menor, maior] = a < b ? [a, b] : [b, a];
            const contas: [OrigemNumero["conta"], number[]][] = [
              ["soma", [a + b]],
              ["diferenca", [maior - menor]],
              ["porcentagem", [(menor / maior) * 100, ((maior - menor) / menor) * 100, ((maior - menor) / maior) * 100]],
            ];
            for (const [conta, vs] of contas) {
              if (vs.some((v) => valores.has(String(Math.round(v))) || valores.has(String(Math.round(v * 10) / 10)))) {
                return { fonte: f.fonte, trecho: trechoDaFonte(t, nums[i].ini, nums[j].fim), conta };
              }
            }
          }
        }
      }
    }
  }
  return null;
}

/** A origem de cada número dos textos (na ordem em que aparecem, um por número); número sem fonte fica de fora. */
export function origemDosNumeros(textos: string[], fontes: FonteRotulada[]): OrigemNumero[] {
  const out: OrigemNumero[] = [];
  const vistos = new Set<string>();
  const anotar = (numero: string, valores: Set<string>, chave: string) => {
    if (vistos.has(chave)) return;
    vistos.add(chave);
    const achado = acharNaFonte(valores, fontes);
    if (achado) out.push({ numero, ...achado });
  };
  for (const texto of textos) {
    const t = (texto ?? "").replace(RE_URL, " ");
    const achados: { pos: number; f: () => void }[] = [];
    for (const m of t.matchAll(RE_NUMERO)) {
      const valores = valoresDe(m[2], m[3]);
      achados.push({ pos: m.index ?? 0, f: () => anotar(m[0].trim(), valores, `n:${[...valores].sort().join("|")}:${(m[3] ?? "").trim().toLowerCase()}:${m[1] ? "R$" : ""}`) });
    }
    for (const m of semAcentos(t).matchAll(RE_EXTENSO_POST)) {
      const v = POR_EXTENSO[m[1].toLowerCase()];
      achados.push({ pos: m.index ?? 0, f: () => anotar(t.slice(m.index ?? 0, (m.index ?? 0) + m[0].length), new Set([v]), `n:${v}|${v}::`) });
    }
    for (const [re, chave] of QUANTIDADES) {
      for (const m of t.matchAll(new RegExp(re.source, re.flags))) {
        achados.push({ pos: m.index ?? 0, f: () => {
          if (vistos.has(chave)) return;
          vistos.add(chave);
          const f = fontes.find((x) => new RegExp(re.source, re.flags.replace("g", "")).test(x.texto ?? ""));
          if (!f) return;
          const n = (f.texto ?? "").search(new RegExp(re.source, re.flags.replace("g", "")));
          out.push({ numero: m[0].trim(), fonte: f.fonte, trecho: trechoDaFonte(f.texto ?? "", n, n + m[0].length) });
        } });
      }
    }
    achados.sort((a, b) => a.pos - b.pos).forEach((a) => a.f());
  }
  return out;
}

/** Os textos do post que a régua confere: gancho, lâminas (título, texto e visual), legendas, chamada e destaque. */
function textosComNumero(p: PostGerado): string[] {
  const visual = (v: VisualSlide | undefined) =>
    !v ? [] : v.tipo === "numero" ? [v.destaque, v.legenda ?? ""] : v.tipo === "checklist" ? v.itens : v.tipo === "comparacao" ? [v.antes, v.depois] : v.tipo === "grifo" ? [v.trecho] : v.tipo === "foto" ? [v.grifo ?? ""] : [];
  return [
    p.gancho,
    ...p.slides.flatMap((s) => [s.titulo, s.texto, ...visual(s.visual)]),
    ...Object.values(p.legendas ?? {}),
    p.chamada_final ?? "",
    p.destaque ?? "",
  ].filter(Boolean);
}

/** O post com `origem_numeros`: de onde veio cada número que ficou no texto (lista vazia quando não há número). */
export function comOrigemDosNumeros<P extends PostGerado>(p: P, fontes: FonteRotulada[]): P {
  return { ...p, origem_numeros: origemDosNumeros(textosComNumero(p), fontes) };
}
