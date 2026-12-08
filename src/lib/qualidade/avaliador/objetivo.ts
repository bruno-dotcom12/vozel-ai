import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
// Rodada 15B: a parte objetiva do avaliador de 100 pontos (código puro, sem rede). Cada regra devolve descontos com o
// motivo em uma frase; index.ts junta com a rubrica do modelo (subjetivo.ts) nos pesos de PESOS. As listas daqui são
// gerais (palavras do português, jargão de consultor, gírias regionais): nunca a frase, o nicho ou o número de um caso.
// Regras: docs/rodada-15b/contrato-avaliador.md e o prompt do Bruno (docs/rodada-15/prompt-avaliador-bruno.md).
// As medidas que o portão também usa (gancho da capa, palavras, batidas, repetição, concreto, prova, regionalismo) vêm de
// src/lib/qualidade/medidas.ts; a pontuação é medida pelo próprio pontuador do motor (src/lib/motor/pontuacao.ts).
import { normalizarNumero, numerosDasFontes, numerosSemFonte } from "@/lib/motor/checar-numeros";
import { pontuarLamina, pontuarTitulo, semExclamacao, semTravessao } from "@/lib/motor/pontuacao";
import {
  batidasDe,
  chamadaDoPost,
  ehPrint,
  falaComGenteDeFora,
  ganchoDaCapa,
  legendaPrincipal,
  ehLaminaDeLista,
  MAX_PALAVRAS_CORPO_LAMINA,
  MAX_PALAVRAS_LISTA_LAMINA,
  normalizar,
  palavraRepetida,
  palavrasDe,
  PALAVRAS_CONCRETO,
  PALAVRAS_VAZIAS,
  provaSoNaLegenda,
  regionaisNoTexto,
  ROTEIRO,
  semHashtags,
  temConcretoNoInicio,
  textoDasLaminas,
  textosDoVisual,
} from "@/lib/qualidade/medidas";
import { NICHOS_SAUDE, type Nicho, type PostGerado } from "@/lib/types";
import { formaDoPost, type FormaAprovada } from "@/lib/render/formas";
import { PESOS, type Criterio, type Desconto, type EntradaAvaliacao, type Portao } from "./tipos";

export { batidasDe, legendaPrincipal, palavraRepetida, palavrasDe, PALAVRAS_CONCRETO, ROTEIRO, temConcretoNoInicio };

/** Decisão do Bruno (05/10): a capa (carrossel e imagem) vai até 12 palavras e até 2 batidas. */
export const MAX_PALAVRAS_GANCHO = 12;
export const MAX_BATIDAS_GANCHO = 2;
/** No print de texto e no fio, o 1º tweet é a lâmina inteira: até 20 palavras, sem teto de batidas. */
export const MAX_PALAVRAS_GANCHO_PRINT = 20;
/**
 * Rodada 15C (Fase 2): o teto de corpo por lâmina de prosa é o mesmo do motor (MAX_PALAVRAS_CORPO_LAMINA, 12, em
 * medidas.ts). Lista numerada ou passo, com título grande, vai até 25 (frases-a-fundo.md, seção 7: as aprovadas com
 * miolo longo são todas listas). Acima do teto, desconta; acima de 25, em dobro. A lâmina se divide, a letra não encolhe.
 */
export const MAX_PALAVRAS_CORPO = MAX_PALAVRAS_CORPO_LAMINA;
export const MAX_PALAVRAS_LISTA = MAX_PALAVRAS_LISTA_LAMINA;
/** Teto de prosa por forma aprovada (formas-aprovadas.json): o meme da cena do grupo vai até 14 palavras por lâmina. */
export const TETO_CORPO_POR_FORMA: Partial<Record<FormaAprovada, number>> = { cena_do_grupo_meme: 14 };
export const MAX_PALAVRAS_CORPO_DOBRO = 25;

const desconto = (criterio: Criterio, pontos: number, motivo: string): Desconto => ({ criterio, pontos: Math.min(pontos, PESOS[criterio]), motivo, por: "codigo" });

/** "na lâmina 2", "nas lâminas 2 e 5", "nas lâminas 1, 3 e 4". */
const naLamina = (ns: number[]) => (ns.length === 1 ? `na lâmina ${ns[0]}` : `nas lâminas ${ns.slice(0, -1).join(", ")} e ${ns[ns.length - 1]}`);
const lista = (xs: string[]) => (xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

// ---------- Textos do post ----------

const ehRoteiro = (post: PostGerado) => post.padrao_inspirador === ROTEIRO;

/** O gancho é o que aparece na primeira tela (medidas.ts): a capa, o primeiro tweet do print ou a primeira fala. */
export const textoDoGancho = ganchoDaCapa;

/** Lâminas e legendas: onde número sem origem zera e onde travessão, exclamação e jargão descontam. */
function textosVisiveis(post: PostGerado, todasLegendas = false): string[] {
  const legendas = todasLegendas ? Object.values(post.legendas ?? {}).filter((x): x is string => typeof x === "string") : [legendaPrincipal(post)];
  return [post.gancho ?? "", ...post.slides.flatMap((s) => [s.titulo, s.texto, ...textosDoVisual(s.visual)]), ...legendas].filter(Boolean);
}

// ---------- Gancho ----------

/** Palavra de conteúdo para comparar listas: 4 letras ou mais, fora das palavras vazias. */
const conteudo = (w: string) => w.length >= 4 && !PALAVRAS_VAZIAS.has(normalizar(w)) && !/^\d/.test(w);
/** Raiz simples para comparar ("pacotes" e "pacote", "cheiramos" e "cheirar"): as 5 primeiras letras sem acento. */
const raiz = (w: string) => normalizar(w).replace(/s$/, "").slice(0, 5);

/** O formato do gancho para o teto: "print" (print de texto e fio, o tweet é a lâmina) ou "capa" (o resto). */
export type FormatoGancho = "capa" | "print";
export const formatoDoGancho = (post: Pick<PostGerado, "formato" | "template" | "fio">): FormatoGancho => (ehPrint(post) ? "print" : "capa");

/**
 * Regras de código do gancho: tamanho (12 palavras na capa, 20 no print), até 2 batidas na capa, algo concreto nas 7
 * primeiras e palavra repetida. A tensão é do modelo.
 */
export function checarGancho(gancho: string, textoDoPost = "", formato: FormatoGancho = "capa"): Desconto[] {
  const out: Desconto[] = [];
  const n = palavrasDe(gancho).length;
  const teto = formato === "print" ? MAX_PALAVRAS_GANCHO_PRINT : MAX_PALAVRAS_GANCHO;
  const onde = formato === "print" ? "O primeiro tweet" : "O gancho";
  if (!decisoesBrunoR20Ligada() && n > teto) out.push(desconto("gancho", Math.min(10, 4 + (n - teto)), `${onde} tem ${n} palavras; o teto é ${teto}.`));
  const batidas = formato === "capa" ? batidasDe(gancho) : 0;
  if (!decisoesBrunoR20Ligada() && batidas > MAX_BATIDAS_GANCHO) out.push(desconto("gancho", 3, `O gancho tem ${batidas} batidas; o teto é ${MAX_BATIDAS_GANCHO}.`));
  if (gancho.trim() && !temConcretoNoInicio(gancho, textoDoPost))
    out.push(desconto("gancho", 6, `Nada concreto nas ${PALAVRAS_CONCRETO} primeiras palavras do gancho (pessoa com nome, número, objeto ou lugar).`));
  const rep = palavraRepetida(gancho);
  if (rep) out.push(desconto("gancho", 3, `O gancho repete a palavra "${rep}".`));
  return out;
}

// ---------- Pontuação (frase por linha) ----------

/** Normaliza as linhas para comparar (sem linha vazia, sem espaço nas pontas). */
const linhas = (t: string) => (t ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean).join("\n");
/** Sem o que a régua de voz já mede (exclamação e travessão), para não descontar duas vezes. */
const semVoz = (t: string) => linhas(semExclamacao(semTravessao(t ?? "")));

/**
 * Dentro da lâmina, cada frase numa linha e só a última com ponto; título sem ponto; gancho em duas batidas sem ponto.
 * Medido pelo próprio pontuador do motor: o texto segue a regra quando o pontuador não muda nada nele. Assim a saída
 * do pontuador (lista numerada, abreviação, fala entre aspas, endereço) nunca perde ponto aqui.
 */
export function checarPontuacao(post: PostGerado): Portao[] {
  const capa = post.slides.length > 1;
  const onde: number[] = [];
  for (const [i, s] of post.slides.entries()) {
    const titulo = semVoz(s.titulo);
    const texto = semVoz(s.texto);
    // No roteiro, a fala é dita (não tem linha na tela): só o texto da tela segue a regra.
    const corpo = ehRoteiro(post) ? texto : i === 0 && capa ? pontuarTitulo(texto) : pontuarLamina(texto);
    if (pontuarTitulo(titulo) !== titulo || corpo !== texto) onde.push(i + 1);
  }
  if (!onde.length) return [];
  return [{ regra: "pontuacao", motivo: `A pontuação foge da regra de frase por linha ${naLamina(onde)} (duas frases na mesma linha, ponto antes da última frase ou título com ponto).` }];
}

// ---------- Voz ----------

/** Jargão de consultor (lista geral, sem termo de nicho). O portão do roteiro usa a mesma (qualidade/portao-roteiro.ts). */
export const JARGAO = [
  "otimizar", "otimização", "otimizacao", "alavancar", "alavancagem", "solução", "soluções", "jornada", "sinergia", "ecossistema",
  "disruptivo", "disruptiva", "escalável", "escalavel", "escalar o", "potencializar", "maximizar", "impulsionar", "agregar valor",
  "empoderar", "mindset", "insights", "performance", "estratégico", "estratégica", "a ponte entre", "transformação digital",
  "next level", "game changer", "robusto", "robusta", "eficiência operacional", "resultados expressivos",
];

/** Promessa de resultado em saúde (psicologia, fitness, saúde): sem garantia, sem cura, sem prazo de resultado. */
const PROMESSA_SAUDE =
  /\b(garantid[oa]s?|garanto|garantimos|cura[rs]?|curou|resultado em \d+ (dias|semanas)|em \d+ (dias|semanas) voc[eê]|perca \d+ ?(kg|quilos)|emagre[cç]a \d+)\b/iu;

const palavraInteira = (t: string, w: string) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu").test(t);

/** Sem o que está entre aspas (fala literal pode ter exclamação). */
const semFalas = (t: string) => t.replace(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/g, " ");

export function checarVoz(post: PostGerado, e: EntradaAvaliacao): Desconto[] {
  const out: Desconto[] = [];
  const textos = textosVisiveis(post);
  const tudo = textos.join("\n");
  // A mesma definição do pontuador: travessão, ou hífen solto entre palavras ("isso - aquilo"); hífen de lista não conta.
  if (/[—–]|\p{L} - \p{L}/u.test(tudo)) out.push(desconto("voz", 4, "Usa travessão, que a regra proíbe."));
  const exclamacoes = (semFalas(tudo).match(/!/g) ?? []).length;
  if (exclamacoes) out.push(desconto("voz", Math.min(4, 2 * exclamacoes), "Usa exclamação fora de fala literal."));
  const jargao = JARGAO.filter((j) => palavraInteira(tudo, j));
  if (jargao.length) out.push(desconto("voz", Math.min(6, 2 * jargao.length), `Jargão de consultor: ${lista(jargao.map((j) => `"${j}"`))}.`));
  const regionais = regionaisNoTexto(tudo);
  if (regionais.length && !e.regionalismo) {
    out.push(desconto("voz", 3, `Usa fala regional (${lista(regionais.map((w) => `"${w}"`))}) sem regionalismo configurado na marca.`));
  } else if (regionais.length && falaComGenteDeFora(chamadaDoPost(post))) {
    out.push(desconto("voz", 3, `Usa fala regional (${lista(regionais.map((w) => `"${w}"`))}) num post cuja chamada fala com gente de fora da região.`));
  }
  if (NICHOS_SAUDE.includes(e.nicho as Nicho) && PROMESSA_SAUDE.test(tudo)) out.push(desconto("voz", 4, "Faz promessa de resultado num nicho de saúde."));
  return out;
}

// ---------- História ----------

/** Itens de lista de uma lâmina: o checklist da arte ou linhas do corpo que começam com marcador. */
function itensDeLista(s: PostGerado["slides"][number]): string[] {
  if (s.visual?.tipo === "checklist") return s.visual.itens;
  const linhas = (s.texto ?? "").split("\n").filter((l) => /^\s*([-•·✓✔]|\d+[.)])\s+/.test(l));
  return linhas.length >= 3 ? linhas : [];
}

const raizes = (t: string) => new Set(palavrasDe(t).filter(conteudo).map(raiz));


export function checarHistoria(post: PostGerado): Desconto[] {
  const out: Desconto[] = [];
  const forma = formaDoPost(post as { forma?: unknown });
  const tetoProsa = (forma && TETO_CORPO_POR_FORMA[forma]) || MAX_PALAVRAS_CORPO;
  const longas = post.slides
    .map((s, i) => ({ i: i + 1, n: palavrasDe(s.texto ?? "").length, teto: ehLaminaDeLista(s) ? MAX_PALAVRAS_LISTA : tetoProsa }))
    .filter((x) => x.n > x.teto);
  if (longas.length && !decisoesBrunoR20Ligada()) {
    const pontos = longas.reduce((t, x) => t + (x.n > MAX_PALAVRAS_CORPO_DOBRO ? 2 : 1), 0);
    out.push(desconto("historia", Math.min(6, pontos), `O corpo passa do teto (${tetoProsa} palavras em prosa, ${MAX_PALAVRAS_LISTA} em lista) ${naLamina(longas.map((x) => x.i))} (${lista(longas.map((x) => String(x.n)))} palavras): divida a lâmina em vez de encher.`));
  }

  const prova = provaSoNaLegenda(post);
  if (prova.escondida)
    out.push(desconto("historia", 4, `${prova.numeros.length === 1 ? `O dado ${prova.numeros[0]} aparece` : `Os dados ${lista(prova.numeros)} aparecem`} só na legenda; o mais forte precisa estar numa lâmina.`));

  for (const [i, s] of post.slides.entries()) {
    const itens = itensDeLista(s);
    if (itens.length < 2) continue;
    // A lista escrita no corpo não se compara com ela mesma: só com a lâmina anterior. O checklist da arte compara com a
    // anterior e com o corpo da própria lâmina.
    const corpoProprio = s.visual?.tipo === "checklist" ? s.texto : "";
    const antes = raizes([post.slides[i - 1]?.titulo, post.slides[i - 1]?.texto, corpoProprio].filter(Boolean).join(" "));
    const repetidos = itens.filter((it) => {
      const r = [...raizes(it)];
      return r.length > 0 && r.filter((x) => antes.has(x)).length / r.length >= 0.5;
    });
    if (repetidos.length / itens.length >= 0.6) {
      out.push(desconto("historia", 3, `A lista da lâmina ${i + 1} repete em tópicos o que o texto já tinha dito.`));
      break;
    }
  }
  return out;
}

// ---------- Chamada e utilidade ----------

const CHAMADA_GENERICA =
  /\b(comente|comenta|comentem) (aqui|abaixo|a[ií])\b|\bsigam? (para|pra) mais\b|\b(me siga|sigam?-me|siga (o|a) (nosso |nossa |meu |minha )?perfil)\b|\bdeix[ae] (o )?(seu|teu) like\b|\bcurt[ae] e compartilh|\bative o sininho\b|\bo que (voc[eê] )?achou\?/iu;

/** Verbos e expressões de chamada (salvar, mandar, falar com a marca, ir ao link, comentar uma palavra). */
const CHAMADA =
  /\b(salv[ae]|salvem|guard[ae]|mand[ae]|mandem|envi[ae]|compartilh[ae]|chama|chame|me chama|direct|dm|link|coment[ae]|escrev[ae]|agend[ae]|marque|clic[ae]|toque|vem|venha|visit[ae]|acess[ae]|conhe[cç]a|veja|v[eê] (no|na|o|a)|peg[au]e?|respond[ae]|me conta|lig[au]e?|fal[ae] com|reserv[ae]|garant[ae] (a|o|sua|seu)|baix[ae])\b/iu;

/** O fim do post: a última lâmina e os dois últimos parágrafos da legenda (sem hashtags). */
function fimDoPost(post: PostGerado): string {
  const ultima = post.slides[post.slides.length - 1];
  const paragrafos = semHashtags(legendaPrincipal(post)).split(/\n\s*\n/).filter((p) => p.trim());
  return [ultima?.titulo, ultima?.texto, ...paragrafos.slice(-2)].filter(Boolean).join("\n");
}

export function checarChamada(post: PostGerado): Desconto[] {
  if (CHAMADA_GENERICA.test(textosVisiveis(post).join("\n"))) return [desconto("chamada", 5, "A chamada é genérica (comente aqui, siga para mais); falta um motivo concreto para salvar ou mandar.")];
  if (!CHAMADA.test(fimDoPost(post))) return [desconto("chamada", 5, "O post termina sem chamada: falta pedir para salvar, mandar para alguém ou falar com a marca.")];
  return [];
}

const PEDE_SALVAR = /\b(salv[ae]|salvem|guard[ae]|guardem)\b/iu;
/** Lâmina de passo ("Passo 1", "1.", "Primeiro:") ou com marcador de lista. */
const RE_PASSO = /^\s*(passo\s*\d+\b|\d{1,2}\s*[.)º°]|(primeiro|segundo|terceiro)\b)/iu;

/** O post tem o que salvar: lista na arte, linhas com marcador, ou lâminas de passo. */
function temOQueSalvar(post: PostGerado): boolean {
  return post.slides.some(
    (s) => s.visual?.tipo === "checklist" || s.visual?.tipo === "passo" || RE_PASSO.test(s.titulo ?? "") || itensDeLista(s).length >= 2,
  );
}

/** Pede para salvar sem ter o que salvar (constituição U1, parte de código). */
export function checarUtilidade(post: PostGerado): Desconto[] {
  if (!PEDE_SALVAR.test(fimDoPost(post)) || temOQueSalvar(post)) return [];
  return [desconto("utilidade", 8, "Pede para salvar, mas o post não tem o que salvar (lista, passos, a conta, a frase pronta).")];
}

// ---------- Imagem ----------

const ILUSTRACAO = /ilustra|cartoon|desenho|illustrat|drawing|vector|vetor|clip ?art/i;
/** Palavras que sozinhas sugerem ilustração, mas não quando a cena diz que é foto ("flat lay" é foto). */
const ILUSTRACAO_FRACA = /\bflat\b|3d render|render 3d|animad|anime/i;
const FOTO = /\bfoto|photo|fotograf|realist|documentar|celular|smartphone/i;

/** Os estilos de imagem do post: "foto" e "ilustracao" (lâmina só de texto não conta). */
export function estilosDasImagens(post: PostGerado): Set<"foto" | "ilustracao"> {
  const estilos = new Set<"foto" | "ilustracao">();
  if (post.estilo_visual === "foto_real" || post.estilo_visual === "foto_ia_realista") estilos.add("foto");
  const capa = post.direcao_capa;
  if (capa) estilos.add(capa.estilo === "fotografia" ? "foto" : "ilustracao");
  for (const s of post.slides) {
    if (s.visual?.tipo === "foto") estilos.add("foto");
    if (s.cena) estilos.add(ILUSTRACAO.test(s.cena) || (ILUSTRACAO_FRACA.test(s.cena) && !FOTO.test(s.cena)) ? "ilustracao" : "foto");
  }
  return estilos;
}

/**
 * Imagem (constituição I5 e decisão do Bruno de 05/10): sempre na capa e na maioria das lâminas; um estilo só. Só
 * desconta com sinal claro no post (estilo "tipografia" ou a cena de cada lâmina); sem sinal, a pergunta é do modelo.
 */
export function checarImagem(post: PostGerado): Desconto[] {
  const out: Desconto[] = [];
  const e = estilosDasImagens(post);
  if (e.has("foto") && e.has("ilustracao")) out.push(desconto("imagem", 6, "Mistura foto e ilustração no mesmo carrossel; um estilo só por post."));
  if (ehRoteiro(post) || ehPrint(post)) return out;
  if (post.estilo_visual === "tipografia" && !post.midia_id) {
    out.push(desconto("imagem", 6, "A capa não tem imagem: imagem sempre na capa e, se der, em todo o carrossel."));
    return out;
  }
  // A lâmina de continuação (divisor) herda a imagem da de origem: não entra na conta, nem contra nem a favor.
  const proprias = post.slides.map((s, i) => ({ s, i })).filter(({ s }) => !s.continua);
  const comCena = proprias.filter(({ s, i }) => s.cena || s.visual?.tipo === "foto" || (i === 0 && (post.midia_id || post.direcao_capa)));
  const sabe = post.slides.some((s) => s.cena);
  if (sabe && proprias.length >= 3 && comCena.length * 2 < proprias.length)
    out.push(desconto("imagem", 3, `Só ${comCena.length} de ${proprias.length} lâminas têm imagem: a maioria precisa de imagem ligada ao texto (menos da metade hoje).`));
  return out;
}

// ---------- Variação ----------

const NOME_ARQUETIPO: Record<string, string> = { historia: "história", numero: "número", erro_comum: "erro comum", confronto: "confronto", cena_do_grupo: "cena do grupo" };

/**
 * Variação: o arquétipo não repete o do post imediatamente antes. Quem chama decide o que é "antes" em
 * `arquetipos_recentes[0]`: no ciclo, `variacaoNoLote` (motor/ciclo.ts) manda o último da marca para o 1º post do lote e
 * o post anterior do lote para os outros (a rotação do lote pode repetir o último da marca a partir do 3º post).
 */
export function checarVariacao(post: PostGerado, e: EntradaAvaliacao): Portao[] {
  if (!post.arquetipo || post.arquetipo !== e.arquetipos_recentes[0]) return [];
  return [{ regra: "variacao", motivo: `O arquétipo (${NOME_ARQUETIPO[post.arquetipo]}) é o mesmo do último post da marca.` }];
}

// ---------- Número sem origem ----------

// As quantidades por extenso que checar-numeros.ts confere (as mesmas chaves "q:" de numerosDasFontes).
const QUANTIDADES: [RegExp, string][] = [
  [/\b(a\s+)?metade\b/giu, "q:metade"],
  [/\b(um|1)\s+ter[cç]o\b/giu, "q:terco"],
  [/\bdois\s+ter[cç]os\b/giu, "q:dois-tercos"],
  [/\bum\s+quarto\s+d[aoe]s?\b/giu, "q:quarto"],
  [/\bo\s+dobro\b/giu, "q:dobro"],
  [/\bo\s+triplo\b/giu, "q:triplo"],
  [/\b(dobrou|dobraram|dobramos|duplicou|duplicaram|duplicamos)\b/giu, "q:dobro"],
  [/\b(triplicou|triplicaram|triplicamos)\b/giu, "q:triplo"],
  [/\b(quadruplicou|quadruplicaram|quadruplicamos)\b/giu, "q:quadruplo"],
];

/**
 * Os números do texto visível (lâminas, gancho e legendas) que não estão nas fontes da marca, como aparecem no texto.
 * Mesmas exceções da checagem do motor: ano (1990 a 2040) e número pequeno sem unidade ("3 passos") são estrutura.
 * O avaliador confere pelas fontes e não confia só em `origem_numeros`: uma origem cujo trecho não está nas fontes
 * não vale.
 */
export function numerosSemOrigem(post: PostGerado, e: EntradaAvaliacao): string[] {
  const fontes = numerosDasFontes(e.fontes);
  const faltam: string[] = [];
  for (const texto of textosVisiveis(post, true)) {
    const limpo = semHashtags(texto).replace(/\[PREENCHER[^\]]*\]/g, " ");
    for (const n of numerosSemFonte(limpo, fontes)) {
      const so = n.replace(/[.,]/g, "");
      if (/^\d+$/.test(so)) {
        const v = Number(normalizarNumero(n));
        if (v <= 10 || (/^\d{4}$/.test(n) && v >= 1990 && v <= 2040)) continue;
      }
      faltam.push(n);
    }
    for (const [re, chave] of QUANTIDADES) {
      if (fontes.has(chave)) continue;
      for (const m of limpo.matchAll(new RegExp(re.source, re.flags))) faltam.push(m[0].trim());
    }
  }
  return [...new Set(faltam)];
}

// ---------- Tudo ----------

/** Todas as regras de código: os descontos, na ordem dos critérios, e o portão (pontuação e variação). */
export function checarTudo(post: PostGerado, e: EntradaAvaliacao): { descontos: Desconto[]; portao: Portao[] } {
  return {
    descontos: [
      ...checarGancho(textoDoGancho(post), [textoDasLaminas(post), legendaPrincipal(post)].join("\n"), formatoDoGancho(post)),
      ...checarUtilidade(post),
      ...checarHistoria(post),
      ...checarImagem(post),
      ...checarVoz(post, e),
      ...checarChamada(post),
    ],
    portao: [...checarPontuacao(post), ...checarVariacao(post, e)],
  };
}
