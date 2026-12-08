// Gerador dos mockups do fim do onboarding (Rodada 5, parte 5). Nenhuma chamada de LLM nem de imagem: padrões curados
// da biblioteca de virais do nicho, frases-modelo por tipo de abertura preenchidas com o que o onboarding extraiu
// (as palavras da pessoa primeiro, depois o site, e só então o modelo do formato) e a cena em camadas com a marca.
// Tipo de post que pediria um fato que não temos (prova sem caso, dado sem número, bastidor sem história) fica de fora:
// o mockup nunca inventa.
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { nomeDoPerfil } from "@/lib/brand/nome";
import { corte, depoimentosDoSite, frasesDoSite, maiuscula, minuscula, numerosDoSite } from "@/lib/engine/texto-local";
import { palpiteNicho } from "@/lib/engine/nicho";
import { publicoAlvoDoSite } from "@/lib/motor/enderecamento";
import { redesDoMotor } from "@/lib/motor/contexto";
import type { Preferencias } from "@/lib/motor/contrato";
import { NICHOS_SAUDE, type BrandProfile, type Formato, type Nicho, type PadraoViral, type PostGerado, type Rede, type SlidePost, type TemplateId, type TipoGancho } from "@/lib/types";
import { iconeDoTexto, trechoParaGrifo } from "@/lib/render/visual";
import type { ViralParecido } from "@/lib/radar/contrato";
import { FORMATOS, GANCHOS } from "@/lib/virais/catalogo";
import { MAX_MOCKUPS, MIN_MOCKUPS, type MoldeMockup, type Mockup, type VideoDosMockups } from "./contrato";
import { indiceDaMarca, TEMA_DO_NICHO, TEXTOS_NICHO, TITULOS_DAS_LISTAS } from "./textos-nicho";
import { tiquesDosTextos } from "@/lib/aprendizado/tiques";
import { MAX_FRASES_GANCHO, MAX_PALAVRAS_GANCHO } from "@/lib/qualidade/portao";
import { formulasDoTexto, mesmoAssunto } from "@/lib/qualidade/repeticao";

export * from "./contrato";

/** O que o onboarding extraiu e serve de texto para os mockups. Tudo opcional. */
export interface DadosMockup {
  marca: string;
  /** O nicho da marca: escolhe os textos do antes e depois e da lista (textos-nicho.ts). Sem ele, saas-b2b. */
  nicho?: Nicho;
  autor: string;
  /** Curto ("mulheres de 40 a 55 anos"), ou null: aí a frase sai sem o público. */
  publico: string | null;
  tema: string;
  problema: string | null;
  objecao: string | null;
  diferencial: string | null;
  crenca: string | null;
  historia: string | null;
  caso: string | null;
  numero: { valor: string; contexto: string } | null;
  depoimento: string | null;
}

const limpo = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim() || null;
const primeiraFrase = (s: string) => s.split(/(?<=[.!?])\s+/)[0] ?? s;
const semPonto = (s: string) => s.replace(/[.!;:,\s]+$/, "");
const palavras = (s: string) => s.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;

/** Acentos que a pessoa costuma deixar de fora ao digitar rápido, só os sem ambiguidade. */
const ACENTOS: Record<string, string> = { nao: "não", voce: "você", voces: "vocês", tambem: "também", entao: "então", ja: "já", ate: "até", ninguem: "ninguém", alguem: "alguém", porem: "porém" };
/** Começo de resposta que não serve de frase ("porque temos...", "que a menopausa...", "é que..."). */
const CONECTOR = /^(?:porque|pois|que|é que|e que|mas|e|então|entao|bom|olha|assim|tipo)[\s,]+/i;

/**
 * Resposta do onboarding pronta para virar frase: acentos óbvios, sem o conector do começo, primeira letra maiúscula.
 * null quando sobra pouco (menos de `min` palavras): recorte curto demais ("menopausa em mulheres") não vira frase.
 */
export function limparResposta(s: string | null | undefined, min = 5): string | null {
  let t = limpo(s);
  if (!t) return null;
  t = t.replace(/[\p{L}]+/gu, (p) => (ACENTOS[p.toLowerCase()] && p === p.toLowerCase() ? ACENTOS[p.toLowerCase()] : p));
  for (let i = 0; i < 3 && CONECTOR.test(t); i++) t = t.replace(CONECTOR, "");
  t = maiuscula(t.trim());
  return palavras(t) >= min ? t : null;
}

/** Termos técnicos do segmento que não vão para a frase ("healthtech / Bem-estar feminino" vira "bem-estar feminino"). */
const SEGMENTO_TECNICO = /^(healthtech|fintech|edtech|saas|b2b|b2c|dtc|ecommerce|e-commerce|martech|legaltech|proptech|agritech|ia|ai|tech)$/i;

/** Tema curto e natural a partir do segmento: sem a parte técnica, sem barra, sem sigla em inglês. */
export function temaLimpo(segmento: string | null | undefined): string | null {
  const partes = (segmento ?? "").split(/\s*[\/|;,:()]\s*|\s+-\s+/).map((p) => p.trim()).filter((p) => p && !SEGMENTO_TECNICO.test(p));
  for (const parte of partes) {
    // "Terapia online para empresas e pessoas" vira "terapia online": o que vem antes de para/com/que.
    let t = semPonto(parte);
    if (palavras(t) > 5) t = t.split(/\s+(?:para|com|que|voltad[oa]s?|focad[oa]s?)\s+/i)[0].trim();
    if (t && palavras(t) <= 5) return minuscula(t);
  }
  return null;
}

/** Público curto: até a primeira vírgula ou "que", no máximo 6 palavras. null quando não fica natural. */
export function publicoCurto(publico: string | null | undefined): string | null {
  const t = semPonto((publico ?? "").split(/\s*[,;(]\s*|\s+que\s+|\s+-\s+/)[0] ?? "").trim();
  // Uma palavra só ("pessoas", "clientes") não diz quem é: a frase sai sem o público.
  return t && palavras(t) >= 2 && palavras(t) <= 6 ? minuscula(t) : null;
}

/** Os textos do onboarding (conhecimento do founder, contexto confirmado, perfis) e do site, já limpos. */
export function dadosDoOnboarding(brand: BrandProfile, pref: Preferencias | null): DadosMockup {
  const c = pref?.conhecimento_founder ?? {};
  const ent = pref?.contexto_empresa?.entendimento;
  const pilares = [...(pref?.perfis?.founder?.pilares ?? []), ...(pref?.perfis?.empresa?.pilares ?? [])];
  const caso = limpo(c.caso_com_numero);
  const numeroDoCaso = caso?.match(/(\+?\d[\d.,]*\s?(?:%|x|mil|milh(?:ão|ões)|bi)?)/i)?.[1];
  const doSite = numerosDoSite(frasesDoSite(brand))[0];
  const marca = nomeDoPerfil(brand) || brand.nome;
  return {
    marca,
    nicho: nichoDosMockups(brand, pref),
    autor: limpo(pref?.founder?.nome) ?? limpo(pref?.perfis?.founder?.nome) ?? marca,
    publico: publicoCurto(limpo(ent?.publico) ?? limpo(pref?.publico_alvo) ?? publicoAlvoDoSite(brand)),
    // Sem segmento nem pilar, o assunto do nicho ("saúde", "gestão"), nunca "o seu mercado" (reauditoria F2).
    tema: temaLimpo(ent?.segmento) ?? temaLimpo(pilares[0]) ?? temaLimpo(pilares[1]) ?? TEMA_DO_NICHO[nichoDosMockups(brand, pref)],
    problema: limparResposta(c.problema_cliente),
    objecao: limparResposta(c.objecao_cliente, 4),
    diferencial: limparResposta(c.diferencial),
    crenca: limparResposta(c.crenca_contraria),
    historia: limparResposta(c.historia, 6),
    caso,
    numero: caso && numeroDoCaso ? { valor: numeroDoCaso.trim(), contexto: corte(semPonto(caso), 110) } : doSite ? { valor: doSite.valor, contexto: doSite.contexto } : null,
    depoimento: limpo(depoimentosDoSite(brand)[0]),
  };
}

type Frase = { frase: string; origem: Mockup["frase_origem"] } | null;

/** "de o seu mercado" vira "do seu mercado"; "em a área" vira "na área" (o tema pode começar com artigo). */
export function contrair(s: string): string {
  return s.replace(/\b(de|em) (o|a|os|as) /gi, (_, prep: string, art: string) => `${prep.toLowerCase() === "de" ? "d" : "n"}${art} `);
}

/** A frase de abertura de cada tipo: as palavras da pessoa quando existem, senão o modelo com o público e o tema. */
/**
 * Frases de abertura de cada tipo, da melhor para a alternativa: as palavras da pessoa quando existem e já são frase
 * inteira; senão frases-modelo curtas e naturais com o tema (e o público curto). A montagem usa a primeira que ainda
 * não saiu em outro exemplo, para nenhuma frase repetir.
 */
export function frasesDaAbertura(tipo: TipoGancho, d: DadosMockup): NonNullable<Frase>[] {
  const voce = (t: string | null, n = 90): NonNullable<Frase>[] => (t ? [{ frase: corte(semPonto(primeiraFrase(t)), n), origem: "voce" }] : []);
  const modelo = (...ts: string[]): NonNullable<Frase>[] => ts.map((t) => ({ frase: maiuscula(contrair(t)), origem: "modelo" as const }));
  const pub = d.publico;
  switch (tipo) {
    case "numero":
      return [
        ...(d.numero ? [{ frase: corte(`${d.numero.valor}: ${minuscula(d.numero.contexto)}`, 90), origem: d.caso ? "voce" as const : "site" as const }] : []),
        ...modelo(`3 coisas para saber sobre ${d.tema}`, `3 perguntas que valem a pena sobre ${d.tema}`),
      ];
    case "contraintuitivo":
      return [...voce(d.crenca), ...modelo(`O que quase ninguém faz certo em ${d.tema}`)];
    case "pergunta":
      // Só a dúvida que já é pergunta vira abertura; o resto vira pergunta-modelo.
      return [...(d.objecao?.trim().endsWith("?") ? voce(d.objecao) : []), ...modelo(`Qual é a sua maior dúvida sobre ${d.tema}?`, `Por onde começar em ${d.tema}?`)];
    case "historia-pessoal":
      return voce(d.historia);
    case "erro-comum":
      return modelo(...(pub ? [`O erro mais comum entre ${pub}`] : []), `O erro mais comum em ${d.tema}`);
    case "promessa":
      // O diferencial é resposta a "por que escolhem vocês": não vira abertura, vai no slide. "Por que escolher <marca>"
      // saiu na R10: é propaganda, não promessa para quem lê (folha da Sallve).
      return modelo(`Como começar em ${d.tema} sem complicar`);
    case "polemica":
      return voce(d.crenca);
    case "prova-social":
      if (d.caso) return voce(d.caso);
      return d.depoimento ? [{ frase: corte(`"${semPonto(d.depoimento)}"`, 90), origem: "site" }] : [];
    case "curiosidade":
      return modelo(`O que ninguém te conta sobre ${d.tema}`, `O lado de ${d.tema} que pouca gente vê`);
  }
}

/** A primeira frase de abertura do tipo (compatível com quem chamava uma só). */
export function fraseDaAbertura(tipo: TipoGancho, d: DadosMockup): Frase {
  return frasesDaAbertura(tipo, d)[0] ?? null;
}

type Slide = { titulo: string; texto: string };

/** Slides do mockup no formato do modelo. null quando o modelo pediria um fato que não temos. */
/**
 * Slides do mockup no formato do modelo. null quando o modelo pediria um fato que não temos. Citação só leva o nome do
 * founder quando a frase é dele (origem "voce"); frase-modelo sai assinada pela marca, nunca na boca dele.
 */
export function slidesDoMockup(
  template: TemplateId,
  frase: string,
  d: DadosMockup,
  origem: Mockup["frase_origem"] = "modelo",
  /** Quantos mockups do mesmo modelo já saíram: o segundo usa a outra lista e o outro par (nunca a mesma arte). */
  variante = 0,
): Slide[] | null {
  // Antes e depois, lista e miolo do carrossel vêm dos textos do nicho, nunca da resposta crua do onboarding (A3).
  const textos = TEXTOS_NICHO[d.nicho ?? "saas-b2b"];
  const i = (indiceDaMarca(d.marca, textos.antesDepois.length) + variante) % textos.antesDepois.length;
  const [antes, depois] = textos.antesDepois[i];
  // O miolo do carrossel usa o outro par, para não repetir o antes e depois da mesma marca.
  const [mAntes, mDepois] = textos.antesDepois[(i + 1) % textos.antesDepois.length];
  switch (template) {
    case "capa-gancho":
      return [{ titulo: frase, texto: "" }, { titulo: "O jeito de sempre", texto: mAntes }, { titulo: "O que muda", texto: mDepois }];
    case "lista":
    case "checklist":
      return [{ titulo: frase, texto: "" }, ...textos.listas[(indiceDaMarca(d.marca, textos.listas.length) + variante) % textos.listas.length].map((t) => ({ titulo: t, texto: "" }))];
    case "citacao":
      return [{ titulo: origem === "voce" ? d.autor : d.marca, texto: frase }];
    case "print-x":
      return [{ titulo: "", texto: corte(frase, 280) }];
    case "antes-depois":
      return [{ titulo: "Antes", texto: antes }, { titulo: "Depois", texto: depois }];
    case "dado-impacto":
      return d.numero ? [{ titulo: d.numero.valor, texto: corte(d.numero.contexto, 120) }] : null;
    case "bastidor": {
      if (!d.historia) return null;
      // O bastidor é a fala da pessoa: a primeira frase da história no título, o resto no texto (sem repetir).
      const resto = d.historia.slice(primeiraFrase(d.historia).length).trim();
      return [{ titulo: frase, texto: corte(resto, 220) }];
    }
  }
}

/** Cada formato em português simples, para o founder (sem gancho, slide, CTA nem tweet). */
const FORMATO_SIMPLES: Record<string, { nome: string; frase: string }> = {
  carrossel: { nome: "Carrossel", frase: "Várias imagens em sequência, uma ideia em cada" },
  "imagem-unica": { nome: "Imagem única", frase: "Uma imagem só, com uma frase grande" },
  "print-tweet": { nome: "Opinião curta", frase: "Uma opinião curta, com cara de post escrito na hora" },
  citacao: { nome: "Frase em destaque", frase: "Uma frase sua em destaque, com o seu nome" },
  lista: { nome: "Lista", frase: "Uma lista de itens que dá vontade de salvar" },
  "antes-depois": { nome: "Antes e depois", frase: "O jeito de sempre ao lado do seu jeito" },
  "dado-impacto": { nome: "Número em destaque", frase: "Um número grande com uma linha explicando" },
  "bastidor-founder": { nome: "Bastidores", frase: "Um relato seu, de algo que aconteceu no seu trabalho" },
};
/** Como o post começa, em português simples. */
const ABERTURA_SIMPLES: Record<string, { nome: string; frase: string }> = {
  numero: { nome: "abre com um número", frase: "abrindo com um número" },
  contraintuitivo: { nome: "contraria o que todos acham", frase: "abrindo com algo que contraria o que todo mundo acha" },
  pergunta: { nome: "abre com uma pergunta", frase: "abrindo com uma pergunta que o seu cliente faz" },
  "historia-pessoal": { nome: "abre com uma história sua", frase: "abrindo com uma história sua" },
  "erro-comum": { nome: "aponta um erro comum", frase: "abrindo com um erro que o seu cliente comete" },
  promessa: { nome: "mostra o que a pessoa ganha", frase: "abrindo com o que a pessoa ganha" },
  polemica: { nome: "abre com uma opinião forte", frase: "abrindo com uma opinião forte" },
  "prova-social": { nome: "abre com um resultado de cliente", frase: "abrindo com um resultado de cliente" },
  curiosidade: { nome: "conta algo que pouca gente sabe", frase: "abrindo com algo que pouca gente sabe" },
};

export function nomeSimples(formato: string, abertura: string): string {
  return `${FORMATO_SIMPLES[formato]?.nome ?? "Post"} que ${ABERTURA_SIMPLES[abertura]?.nome ?? "chama atenção"}`;
}

export function descricaoSimples(formato: string, abertura: string): string {
  return `${FORMATO_SIMPLES[formato]?.frase ?? "Um post"}, ${ABERTURA_SIMPLES[abertura]?.frase ?? "com um começo que chama atenção"}.`;
}

/** Padrões em ordem de variedade: um de cada formato primeiro, depois um de cada abertura, depois o resto. */
export function variar(padroes: PadraoViral[]): PadraoViral[] {
  const formatos = new Set<string>();
  const aberturas = new Set<string>();
  const primeiros: PadraoViral[] = [];
  const segundos: PadraoViral[] = [];
  const resto: PadraoViral[] = [];
  for (const p of padroes) {
    if (!formatos.has(p.formato)) {
      formatos.add(p.formato);
      aberturas.add(p.tipo_gancho);
      primeiros.push(p);
    } else if (!aberturas.has(p.tipo_gancho)) {
      aberturas.add(p.tipo_gancho);
      segundos.push(p);
    } else resto.push(p);
  }
  return [...primeiros, ...segundos, ...resto];
}

export function nichoDosMockups(brand: BrandProfile, pref: Preferencias | null): Nicho {
  const confirmado = pref?.contexto_empresa?.entendimento.nicho;
  return confirmado && confirmado !== "outro" ? confirmado : pref?.pesquisa_mercado?.nicho ?? palpiteNicho(brand).nicho;
}

/** Padrões com prova primeiro (radar, depois base curada), mantendo a ordem do catálogo dentro de cada grupo. */
export function comProvaPrimeiro(padroes: PadraoViral[], provas: Record<string, ViralParecido>): PadraoViral[] {
  const peso = (p: PadraoViral) => (provas[p.id]?.origem === "radar" ? 0 : provas[p.id] ? 1 : 2);
  return padroes.map((p, i) => ({ p, i })).sort((a, b) => peso(a.p) - peso(b.p) || a.i - b.i).map((x) => x.p);
}

// ---------------------------------------------------------------- R10: moldes, radar e variedade

/** Os moldes que cada formato do catálogo alimenta, na ordem de preferência. */
const MOLDES_DO_FORMATO: Record<string, MoldeMockup[]> = {
  carrossel: ["passo", "comparacao"],
  lista: ["checklist"],
  "dado-impacto": ["numero"],
  "print-tweet": ["opiniao"],
  citacao: ["frase"],
  "imagem-unica": ["frase"],
  "bastidor-founder": ["bastidor"],
  "antes-depois": ["antes-depois"],
};
const FORMATO_DO_MOLDE: Record<Exclude<MoldeMockup, "roteiro">, Formato> = {
  passo: "carrossel", comparacao: "carrossel", checklist: "lista", numero: "dado-impacto", opiniao: "print-tweet", frase: "citacao",
  bastidor: "bastidor-founder", "antes-depois": "antes-depois",
};
/** Sempre na tela: dá para montar sem fato nenhum da pessoa. */
const OBRIGATORIOS: MoldeMockup[] = ["passo", "checklist", "opiniao", "roteiro"];
/** Fim do carrossel: nos virais, "mandar para alguém" pesa mais que "salvar". */
const FIM_DO_CARROSSEL = "Manda para quem precisa ver isso";
const MAX_GANCHO_TELA = 42;

/** Cada molde em português simples, para o founder. */
const MOLDE_SIMPLES: Record<MoldeMockup, { nome: string; frase: string }> = {
  passo: { nome: "Passo a passo", frase: "Um carrossel com um passo por imagem, com número e ícone" },
  checklist: { nome: "Checklist", frase: "Itens com caixinha para conferir antes de decidir" },
  comparacao: { nome: "Comparação", frase: "O jeito de sempre ao lado do que muda, numa imagem só" },
  numero: { nome: "Número em destaque", frase: "Um número seu, grande, com uma linha explicando" },
  opiniao: { nome: "Opinião curta", frase: "Uma opinião sua em até 20 palavras, com cara de post escrito na hora" },
  frase: { nome: "Frase em destaque", frase: "Uma frase com a parte mais forte grifada" },
  bastidor: { nome: "Bastidores", frase: "Um relato seu, de algo que aconteceu no seu trabalho" },
  "antes-depois": { nome: "Antes e depois", frase: "Duas fotos suas, a de antes e a de depois" },
  roteiro: { nome: "Vídeo curto", frase: "Um vídeo seu com a frase de abertura escrita na tela nos 3 primeiros segundos" },
};

/** Por que o molde funciona, quando não há viral do radar para contar (sem número nem fato). */
const POR_QUE_DO_MOLDE: Record<MoldeMockup, string> = {
  passo: "Ensina um passo por vez, do jeito que a pessoa aplica hoje, e dá vontade de mandar para quem está travado no mesmo ponto.",
  checklist: "Vira uma lista para conferir antes de decidir, que a pessoa guarda e manda para quem vai passar pela mesma escolha.",
  comparacao: "Mostra lado a lado o jeito de sempre e o que muda: quem lê se reconhece no primeiro lado e marca alguém.",
  numero: "Um número seu, de verdade, prende mais que qualquer adjetivo e mostra o que você faz.",
  opiniao: "Uma opinião curta e firme faz quem concorda mandar para alguém e quem discorda comentar.",
  frase: "Uma frase sua, com a parte mais forte grifada, se lê de relance no meio do feed e é fácil de mandar para alguém.",
  bastidor: "Um relato real do seu trabalho aproxima: a pessoa vê quem está por trás da marca.",
  "antes-depois": "Duas fotos reais mostram a mudança sem precisar explicar.",
  roteiro: "Vídeo curto é o formato que mais aparece entre os posts que mais se espalham nos nichos, e a frase escrita na tela segura quem assiste sem som.",
};

export function nomeDoMolde(molde: MoldeMockup, abertura: string): string {
  return `${MOLDE_SIMPLES[molde].nome} que ${ABERTURA_SIMPLES[abertura]?.nome ?? "chama atenção"}`;
}

export function descricaoDoMolde(molde: MoldeMockup, abertura: string): string {
  return `${MOLDE_SIMPLES[molde].frase}, ${ABERTURA_SIMPLES[abertura]?.frase ?? "com um começo que chama atenção"}.`;
}

/** Corta em caracteres sem quebrar palavra. */
function corteCaracteres(s: string, max: number): string {
  if (s.length <= max) return s;
  const ps = s.split(/\s+/);
  let out = "";
  for (const p of ps) {
    if ((out ? `${out} ${p}` : p).length > max) break;
    out = out ? `${out} ${p}` : p;
  }
  return semPonto(out || s.slice(0, max));
}

/** Gancho com número vai para o fim da fila (raro nos virais do radar), mantendo a ordem do radar no resto. */
function numeroNoFim(padroes: PadraoViral[]): PadraoViral[] {
  return [...padroes.filter((p) => p.tipo_gancho !== "numero"), ...padroes.filter((p) => p.tipo_gancho === "numero")];
}

function disponivel(molde: MoldeMockup, d: DadosMockup): boolean {
  if (molde === "numero") return !!d.numero;
  if (molde === "bastidor") return !!d.historia;
  // Antes e depois só com duas fotos reais da pessoa: o onboarding ainda não tem fotos (nunca o par de textos).
  if (molde === "antes-depois") return false;
  return true;
}

/** Slides do molde (o carrossel leva o `visual` da R10 na lâmina 1). null quando falta o fato. */
function slidesDoMolde(molde: MoldeMockup, frase: string, d: DadosMockup, origem: Mockup["frase_origem"]): SlidePost[] | null {
  const textos = TEXTOS_NICHO[d.nicho ?? "saas-b2b"];
  const base = indiceDaMarca(d.marca, textos.listas.length);
  const capa: SlidePost = { titulo: frase, texto: "" };
  const fim: SlidePost = { titulo: FIM_DO_CARROSSEL, texto: "" };
  switch (molde) {
    case "passo":
      return [capa, ...textos.listas[base].map((t, i): SlidePost => ({ titulo: t, texto: "", visual: { tipo: "passo", numero: i + 1, icone: iconeDoTexto(t) } })), fim];
    case "checklist":
      return [capa, { titulo: "Confira antes de decidir", texto: "", visual: { tipo: "checklist", itens: [...textos.listas[(base + 1) % textos.listas.length]] } }, fim];
    case "comparacao": {
      const [antes, depois] = textos.antesDepois[indiceDaMarca(d.marca, textos.antesDepois.length)];
      return [capa, { titulo: "O jeito de sempre e o que muda", texto: "", visual: { tipo: "comparacao", antes, depois } }, fim];
    }
    case "numero":
      return slidesDoMockup("dado-impacto", frase, d, origem);
    case "opiniao":
      return slidesDoMockup("print-x", frase, d, origem);
    case "frase":
      return slidesDoMockup("citacao", frase, d, origem);
    case "bastidor":
      return slidesDoMockup("bastidor", frase, d, origem);
    case "roteiro":
      return [capa];
    case "antes-depois":
      return null;
  }
}

const TEMPLATE_DO_MOLDE: Record<MoldeMockup, TemplateId> = {
  passo: "capa-gancho", checklist: "capa-gancho", comparacao: "capa-gancho", roteiro: "capa-gancho", numero: "dado-impacto",
  opiniao: "print-x", frase: "citacao", bastidor: "bastidor", "antes-depois": "antes-depois",
};

/** Frases genéricas e caça-clique que o portão da R10 não deixaria ser gancho (auditoria da folha da Cora, 02/10). */
const CLICKBAIT = /ningu[eé]m (te )?(conta|fala)|pouca gente (v[eê]|sabe)|o que quase ningu[eé]m|o lado de|o que voc[eê] precisa saber/i;

/**
 * A capa passa nas MESMAS regras do portão da R10 (qualidade/portao.ts): até 12 palavras e 2 frases, sem tique nem
 * "não é X, é Y" (aprendizado/tiques.ts), sem fórmula bloqueada (qualidade/repeticao.ts) e sem caça-clique. Vale para
 * a frase da pessoa também: o mockup é a primeira impressão do produto.
 */
export function capaPassaNoPortao(frase: string, op: { saude?: boolean } = {}): boolean {
  const t = frase.trim();
  if (!t || palavras(t) > MAX_PALAVRAS_GANCHO) return false;
  if ((t.match(/[.!?](?=\s|$)/g) ?? []).length > MAX_FRASES_GANCHO) return false;
  if (CLICKBAIT.test(t) || formulasDoTexto(t).length) return false;
  return tiquesDosTextos([{ onde: "gancho", texto: t }], { saude: op.saude }).length === 0;
}

type Opcao = { frase: string; origem: Mockup["frase_origem"]; tipo: TipoGancho };

/** Trechos de 3 palavras seguidas (sem acento e pontuação): duas capas que dividem um deles se repetem. */
function trigramas(s: string): Set<string> {
  const w = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return new Set(w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(" ")));
}
const repete = (a: string, b: string) => {
  const ta = trigramas(a);
  return [...trigramas(b)].some((t) => ta.has(t));
};

/** "Descobrir a taxa só na fatura": começa com verbo no infinitivo (vira "Como parar de descobrir..."). */
const comecaComInfinitivo = (s: string) => {
  const p = s.split(/\s+/)[0]?.toLowerCase() ?? "";
  return /^\p{L}{3,}(ar|er|ir)$/u.test(p) && p !== "parar";
};

/**
 * As capas possíveis de cada molde, da melhor para a última: as palavras da pessoa, depois o assunto específico do nicho
 * que o próprio exemplo mostra (o título da lista do passo a passo, a dor do par da comparação), e nunca a frase-modelo
 * genérica com o tema. `fraseModelo`: só para chegar ao mínimo.
 */
function opcoesDoMolde(molde: MoldeMockup, d: DadosMockup, fraseModelo: boolean): Opcao[] {
  const nicho = d.nicho ?? "saas-b2b";
  const textos = TEXTOS_NICHO[nicho];
  const titulos = TITULOS_DAS_LISTAS[nicho];
  const base = indiceDaMarca(d.marca, textos.listas.length);
  const k = indiceDaMarca(d.marca, textos.antesDepois.length);
  const [dorA, depoisA] = textos.antesDepois[k];
  const [dorB, depoisB] = textos.antesDepois[(k + 1) % textos.antesDepois.length];
  const voce = (t: string | null, tipo: TipoGancho): Opcao[] => (t ? [{ frase: corte(semPonto(primeiraFrase(t)), 90), origem: "voce", tipo }] : []);
  const doNicho = (frase: string, tipo: TipoGancho): Opcao => ({ frase: maiuscula(semPonto(frase)), origem: "modelo", tipo });
  const pergunta = d.objecao?.trim().endsWith("?") ? voce(d.objecao, "pergunta") : [];
  switch (molde) {
    case "passo":
      return [doNicho(titulos[base], "promessa")];
    case "checklist":
      return [doNicho(titulos[(base + 1) % titulos.length], "promessa")];
    case "comparacao":
      return [...voce(d.problema, "erro-comum"), doNicho(dorA, "erro-comum")];
    case "opiniao":
      return [...voce(d.crenca, "polemica"), doNicho(`${dorB} não deveria ser normal`, "polemica"), doNicho(`${dorA} não deveria ser normal`, "polemica")];
    case "roteiro": {
      // O vídeo não disputa as dores com a comparação e a opinião: a dúvida ou a dor da pessoa, ou uma dica concreta
      // do nicho que cabe escrita na tela.
      // Primeiro a dica que não aparece em lâmina visível (o 3º passo, que o exemplo do passo a passo não mostra);
      // depois as outras.
      const porTamanho = (xs: string[]) => xs.filter((t) => t.length <= MAX_GANCHO_TELA).sort((a, b) => a.length - b.length);
      const invisiveis = textos.listas[base].slice(2);
      const dicas = [...porTamanho(invisiveis), ...porTamanho(textos.listas.flat().filter((t) => !invisiveis.includes(t)))];
      return [...pergunta, ...voce(d.problema, "erro-comum"), ...dicas.map((t) => doNicho(t, "promessa"))];
    }
    case "frase":
      return [
        ...voce(d.crenca, "contraintuitivo"), ...voce(d.problema, "erro-comum"), ...voce(d.historia, "historia-pessoal"),
        ...(fraseModelo
          ? [doNicho(depoisB, "promessa"), doNicho(depoisA, "promessa"), ...[dorA, dorB].filter(comecaComInfinitivo).map((x) => doNicho(`Como parar de ${minuscula(x)}`, "promessa"))]
          : []),
      ];
    case "numero":
      return d.numero ? [{ frase: corte(`${d.numero.valor}: ${minuscula(d.numero.contexto)}`, 90), origem: d.caso ? "voce" : "site", tipo: "numero" }] : [];
    case "bastidor":
      return voce(d.historia, "historia-pessoal");
    case "antes-depois":
      return [];
  }
}

/** Os formatos do catálogo que alimentam o molde. */
const formatosDoMolde = (molde: MoldeMockup) => Object.entries(MOLDES_DO_FORMATO).filter(([, ms]) => ms.includes(molde)).map(([f]) => f);

/**
 * Os mockups do fim do onboarding (R10): os moldes na ordem do radar no nicho (o formato do padrão mais forte primeiro;
 * catálogo vivo, sem modelo no radar os curados; prova do radar primeiro e gancho com número no fim), um exemplo por
 * molde. A capa sai das palavras da pessoa ou do assunto específico do nicho, sempre pelas regras do portão; o padrão de
 * cada exemplo é o do formato com a mesma abertura da capa (e a prova dele), senão o formato com a abertura da capa e,
 * como referência, o viral mais forte do formato. Passo a passo, checklist, opinião curta e vídeo curto sempre entram;
 * número só com número real; bastidor só com história; antes e depois só com duas fotos. Sem IA nem rede.
 * `provas`: { padrao_id: viral real do nicho }; `video`: o padrão de vídeo mais forte do nicho no radar.
 */
export function montarMockups(
  brand: BrandProfile,
  pref: Preferencias | null,
  padroes: PadraoViral[],
  quantidade = MAX_MOCKUPS,
  provas: Record<string, ViralParecido> = {},
  video: VideoDosMockups | null = null,
): Mockup[] {
  const alvo = Math.min(MAX_MOCKUPS, Math.max(MIN_MOCKUPS, Math.round(quantidade)));
  const d = dadosDoOnboarding(brand, pref);
  const saude = (NICHOS_SAUDE as readonly string[]).includes(d.nicho ?? "");
  const redes = redesDoMotor(brand, pref).filter((r): r is Rede => r === "instagram" || r === "linkedin");
  const redesUsadas = redes.length ? redes : (["instagram", "linkedin"] as Rede[]);
  const ordem = numeroNoFim(comProvaPrimeiro(padroes, provas));
  const capas: string[] = [];
  const linksUsados = new Set<string>();
  // A crença da pessoa é da opinião curta: os outros exemplos não a usam enquanto a opinião não saiu.
  const fraseDaCrenca = d.crenca ? corte(semPonto(primeiraFrase(d.crenca)), 90).toLowerCase() : null;
  let opiniaoFeita = false;

  const provaLivre = (pv: ViralParecido | null | undefined) => (pv && !linksUsados.has(pv.link) ? pv : null);

  /** O padrão do exemplo: o do formato com a abertura da capa; senão sintético, com o viral mais forte do formato. */
  const padraoDoExemplo = (molde: MoldeMockup, tipo: TipoGancho): { id: string; formato: Formato | "video"; prova: ViralParecido | null } => {
    if (molde === "roteiro") {
      const mesmo = !!video && video.tipo_gancho === tipo;
      return { id: mesmo ? video!.padrao_id : `video--${tipo}`, formato: "video", prova: provaLivre(video?.prova) };
    }
    const formatos = formatosDoMolde(molde);
    const exato = ordem.find((p) => formatos.includes(p.formato) && p.tipo_gancho === tipo);
    if (exato) return { id: exato.id, formato: exato.formato, prova: provaLivre(provas[exato.id]) };
    const referencia = ordem.find((p) => formatos.includes(p.formato) && provaLivre(provas[p.id]));
    const formato = FORMATO_DO_MOLDE[molde as Exclude<MoldeMockup, "roteiro">];
    return { id: `${formato}--${tipo}`, formato, prova: referencia ? provas[referencia.id] : null };
  };

  const montar = (molde: MoldeMockup, i: number, fraseModelo = false): Mockup | null => {
    if (!disponivel(molde, d)) return null;
    const opcoes = opcoesDoMolde(molde, d, fraseModelo)
      .map((o) => (molde === "roteiro" && o.frase.length > MAX_GANCHO_TELA ? { ...o, frase: corteCaracteres(o.frase, MAX_GANCHO_TELA) } : o))
      .filter(
        (o) =>
          capaPassaNoPortao(o.frase, { saude }) &&
          !capas.some((c) => c.toLowerCase() === o.frase.toLowerCase() || mesmoAssunto(c, o.frase) || repete(c, o.frase)) &&
          (molde === "numero" || !d.numero || !o.frase.startsWith(d.numero.valor)) &&
          (molde === "opiniao" || opiniaoFeita || o.frase.toLowerCase() !== fraseDaCrenca),
      );
    const f = opcoes[0];
    if (!f) return null;
    const slides = slidesDoMolde(molde, f.frase, d, f.origem);
    if (!slides) return null;
    const p = padraoDoExemplo(molde, f.tipo);
    capas.push(f.frase);
    if (p.prova) linksUsados.add(p.prova.link);
    if (molde === "opiniao") opiniaoFeita = true;
    const template = TEMPLATE_DO_MOLDE[molde];
    const rede = redesUsadas[i % redesUsadas.length];
    const post: PostGerado = {
      id: `mockup-${p.id}`,
      rede_principal: rede,
      formato: (p.formato === "video" ? "carrossel" : p.formato) as Formato,
      template,
      gancho: f.frase,
      slides,
      legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
      hashtags: [],
      padrao_inspirador: p.id,
      por_que: "",
      // Frase em destaque da pessoa: a parte mais forte grifada (molde grifo da R10). Frase-modelo sai sem grifo.
      ...(molde === "frase" && f.origem === "voce" ? ((t) => (t ? { destaque: t } : {}))(trechoParaGrifo(f.frase)) : {}),
    };
    // Sempre 4:5 (feed), qualquer rede: o quadro da tela é 4:5 e o horizontal ficaria espremido e ilegível.
    const cena = cenaDoModelo(post, brand, template, "feed");
    return {
      id: p.id,
      padrao_id: p.id,
      formato: p.formato,
      molde,
      lamina_destaque: ["passo", "checklist", "comparacao"].includes(molde) ? 1 : 0,
      por_que_funciona: p.prova?.por_que?.trim() || POR_QUE_DO_MOLDE[molde],
      formato_nome: p.formato === "video" ? "Vídeo" : (FORMATOS[p.formato]?.nome ?? p.formato),
      tipo_gancho: f.tipo,
      abertura_nome: GANCHOS[f.tipo]?.nome ?? f.tipo,
      nome_simples: nomeDoMolde(molde, f.tipo),
      descricao: descricaoDoMolde(molde, f.tipo),
      rede,
      template,
      frase: f.frase,
      frase_origem: f.origem,
      // Só as 3 primeiras lâminas: a tela mostra a capa e a lâmina do molde, e a resposta fica leve.
      cena: { ...cena, laminas: cena.laminas.slice(0, 3) },
      prova: p.prova,
      ...(molde === "roteiro" ? { roteiro: { gancho_tela: f.frase } } : {}),
    };
  };

  // 1. O vídeo curto primeiro (reserva a capa dele).
  const roteiro = montar("roteiro", 1);
  // 2. Os moldes na ordem do radar: o do formato do padrão mais forte primeiro; depois os que o catálogo não trouxe.
  const ordemDosMoldes: MoldeMockup[] = [];
  for (const p of ordem) for (const m of MOLDES_DO_FORMATO[p.formato] ?? []) if (!ordemDosMoldes.includes(m)) ordemDosMoldes.push(m);
  for (const m of ["passo", "checklist", "comparacao", "opiniao", "frase", "numero", "bastidor"] as MoldeMockup[]) if (!ordemDosMoldes.includes(m)) ordemDosMoldes.push(m);
  const candidatos: Mockup[] = [];
  for (const molde of ordemDosMoldes) {
    const m = montar(molde, candidatos.length);
    if (m) candidatos.push(m);
  }
  // 3. Abaixo do mínimo (marca sem respostas do onboarding nem número): a frase em destaque com o assunto do nicho.
  if (candidatos.length + (roteiro ? 1 : 0) < MIN_MOCKUPS && !candidatos.some((m) => m.molde === "frase")) {
    const m = montar("frase", candidatos.length, true);
    if (m) candidatos.push(m);
  }
  // Com prova do radar, o vídeo entra logo depois do primeiro (vídeo é o formato que mais aparece nos modelos).
  if (roteiro) candidatos.splice(roteiro.prova ? Math.min(1, candidatos.length) : candidatos.length, 0, roteiro);
  // 4. Até o alvo: os obrigatórios ficam; sobrando, sai o último que não é obrigatório.
  const out = [...candidatos];
  while (out.length > alvo) {
    const k = out.map((m) => OBRIGATORIOS.includes(m.molde)).lastIndexOf(false);
    if (k < 0) break;
    out.splice(k, 1);
  }
  return out;
}
