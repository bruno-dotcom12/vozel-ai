// Rodada 10, pontas da 3ª volta (banca da amostra-v3): o visual que o motor pôs no slide (engine/schema.ts, visualSchema)
// precisa dizer a verdade sobre o texto. Número em destaque só quando é dado (com unidade ou o que ele conta, e nas
// fontes); a caixa ANTES/DEPOIS só com o antes e o depois do mesmo caso; o número de passo só numa sequência de passos.
// O visual que não passa sai do slide (a arte deduz pelo texto: render/visual.ts); o dado de impacto sem dado vira
// imagem única com o gancho. Puro, sem IA.
import type { PostGerado, SlidePost } from "@/lib/types";
import { numerosSemFonte } from "@/lib/motor/checar-numeros";
import { semAcento } from "./portao";

export type CodigoVisual = "dado-sem-dado" | "numero-sem-dado" | "comparacao-sem-caso" | "passo-solto";

// ---------------------------------------------------------------- número em destaque

/** O que o post conta de si mesmo ("4 perguntas", "5 passos"): estrutura do post, não dado. */
const ESTRUTURA = /^(perguntas?|passos?|dicas?|itens?|sinais?|erros?|coisas?|motivos?|formas?|maneiras?|regras?|cuidados?|segredos?|truques?|pontos?|etapas?|mitos?|licoes?|habitos?|documentos?|perguntinhas?|ideias?)\b/;
/** Ano solto não precisa de fonte para ser lido (e o checar-numeros já trata ano). */
const ANO = /^(19|20)\d{2}$/;

/**
 * O número em destaque é um dado? Precisa dizer o que é (unidade, %, R$, "de 10", seta, ou a palavra logo depois no
 * texto, que não seja a contagem do próprio post) e estar nas fontes.
 */
export function numeroEhDado(destaque: string, contexto: string, fontes: Set<string>): boolean {
  const d = semAcento(destaque);
  if (!/\d/.test(d)) return true;
  const semFonte = numerosSemFonte(destaque, fontes).filter((n) => !ANO.test(n.replace(/\D/g, "")));
  if (semFonte.length) return false;
  // O que sobra sem os algarismos e sem o multiplicador ("mil", "milhões") diz o que o número é.
  const resto = d.replace(/\d+([.,]\d+)*/g, " ").replace(/\b(mil|milhao|milhoes|bilhao|bilhoes|k)\b/g, " ").trim();
  const primeira = semAcento(contexto).trim();
  if (/[%$→]|\p{L}/u.test(resto)) return !ESTRUTURA.test(resto);
  return !!primeira && /^\p{L}/u.test(primeira) && !ESTRUTURA.test(primeira);
}

// ---------------------------------------------------------------- antes e depois

/** Marca de mudança no tempo: o mesmo caso, antes e depois. */
const MUDANCA = /(?:^|[^\p{L}])(antes|depois|hoje|agora|desde|passou a|passaram a|passei a|virou|viraram|mudou|mudaram|mudamos|troc\p{L}*|refiz\p{L}*|deixou de|deixaram de|parou|pararam|caiu|subiu|reduziu|reduzimos|aumentou|no ano seguinte|(semanas?|meses|anos) depois|em (dois|tres|quatro|cinco|seis|\d+) (dias|semanas|meses|anos))(?=[^\p{L}]|$)/u;
/** Dois sujeitos lado a lado (dois filhos, dois grupos): não é antes e depois. */
const DOIS_SUJEITOS = /(?:^|[^\p{L}])(o outro|a outra|os outros|as outras)(?=[^\p{L}]|$)/u;
const ROTULO = /^\s*([^:]{1,20}):/;

function mesmoCaso(s: SlidePost, antes: string, depois: string): boolean {
  const tudo = semAcento(`${s.titulo} ${s.texto} ${antes} ${depois}`);
  if (DOIS_SUJEITOS.test(tudo)) return false;
  // "6º ano: ..." contra "8º ano: ...": dois rótulos diferentes são duas coisas, não dois momentos.
  const ra = ROTULO.exec(antes)?.[1];
  const rd = ROTULO.exec(depois)?.[1];
  if (ra && rd && semAcento(ra) !== semAcento(rd) && !/^antes$/.test(semAcento(ra).trim())) return false;
  return MUDANCA.test(tudo);
}

// ---------------------------------------------------------------- passos

/** Título de passo: numerado ("Passo 1", "Pergunta 2:", "3."), ordinal ("Primeira conferência") ou um pedido ("Espere"). */
const MARCA_DE_PASSO = /^((passo|pergunta|etapa|dica|item|dia|semana)\s*\d+|\d{1,2}\s*[.):-]|(primeir|segund|terceir|quart|quint|sext|ultim)\p{L}*(?=[^\p{L}]|$))/u;
/** Primeiras palavras terminadas em -e ou -a que não são pedido (artigo, pronome, tempo). */
const NAO_PEDIDO = new Set(["ela", "ele", "essa", "esse", "esta", "este", "uma", "toda", "cada", "nessa", "nesse", "quase", "sempre", "onde", "que", "se", "de", "da", "na", "sua", "minha", "nossa", "outra", "nenhuma", "alguma", "hoje", "aquela", "aquele", "tarde", "noite", "semana", "hora", "agora", "nunca", "a", "e", "isso", "pode", "nada", "mesma", "mesmo", "ainda", "entre", "sobre", "depois", "antes"]);

function tituloDePasso(titulo: string): boolean {
  const t = semAcento(titulo).trim();
  if (MARCA_DE_PASSO.test(t)) return true;
  const primeira = t.split(/[^\p{L}]+/u)[0] ?? "";
  return primeira.length >= 3 && /[ea]$/.test(primeira) && !NAO_PEDIDO.has(primeira);
}

/** Índices dos slides cujo visual de passo não está numa sequência de passos de verdade. */
function passosSoltos(slides: SlidePost[]): number[] {
  const soltos: number[] = [];
  let i = 0;
  while (i < slides.length) {
    if (slides[i].visual?.tipo !== "passo") { i++; continue; }
    let j = i;
    while (j < slides.length && slides[j].visual?.tipo === "passo") j++;
    const corrida = slides.slice(i, j);
    // Sequência: 2 passos ou mais seguidos, e pelo menos metade com título de passo (história contada em "1, 2" não é).
    const deVerdade = corrida.length >= 2 && corrida.filter((s) => tituloDePasso(s.titulo)).length * 2 >= corrida.length;
    if (!deVerdade) for (let k = i; k < j; k++) soltos.push(k);
    i = j;
  }
  return soltos;
}

// ---------------------------------------------------------------- o post

function semVisual(s: SlidePost): SlidePost {
  const { visual: _v, ...resto } = s;
  void _v;
  return resto;
}

/** O post com os visuais que dizem a verdade sobre o texto, e os códigos do que saiu (para o log e a medida). */
export function visuaisCoerentes(p: PostGerado, fontes: Set<string>): { post: PostGerado; codigos: CodigoVisual[] } {
  const codigos = new Set<CodigoVisual>();
  // Dado de impacto: o número da arte é o post. Sem dado, vira imagem única com o gancho.
  if (p.template === "dado-impacto") {
    const s = p.slides[0];
    if (s && !numeroEhDado(s.titulo, s.texto, fontes)) {
      return {
        post: { ...p, template: "capa-gancho", formato: "imagem-unica", formato_motor: "estatico", slides: [{ titulo: p.gancho, texto: "" }] },
        codigos: ["dado-sem-dado"],
      };
    }
    return { post: p, codigos: [] };
  }
  const soltos = new Set(passosSoltos(p.slides));
  const slides = p.slides.map((s, i) => {
    const v = s.visual;
    if (!v) return s;
    if (v.tipo === "passo" && soltos.has(i)) {
      codigos.add("passo-solto");
      return semVisual(s);
    }
    if (v.tipo === "comparacao" && !mesmoCaso(s, v.antes, v.depois)) {
      codigos.add("comparacao-sem-caso");
      return semVisual(s);
    }
    if (v.tipo === "numero" && !numeroEhDado(v.destaque, v.legenda ?? s.texto, fontes)) {
      codigos.add("numero-sem-dado");
      return semVisual(s);
    }
    return s;
  });
  return codigos.size ? { post: { ...p, slides }, codigos: [...codigos] } : { post: p, codigos: [] };
}
