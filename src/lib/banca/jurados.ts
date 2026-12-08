// Demos dos jurados (Techstars Startup Weekend). Cada jurado abre /<slug>, vê a página inicial com o site
// preenchido, clica o botão e vai direto para as fases animadas (sem perguntas) e dali para o painel com os
// posts pré-gerados, sem ler site e sem chamar IA ao vivo.
//
// Fonte dos textos: banca/PESQUISA_JURADOS.md, seção "Formulário da demo" de cada empresa (copiados como estão).
// Fonte da marca: banca/posts.json (cores, fontes, logo, site e Instagram).
// Os posts vêm de banca/<slug>-v2.json (ou, sem ele, banca/<slug>-etapa1.json) e viram data/demo/<slug>.json com:
//   npx tsx scripts/banca/montar-demo.ts <slug>
// Sem o JSON gerado, a rota do jurado não existe (404) e nada muda no resto do app.
import type { Entendimento } from "@/lib/contexto/contrato";
import type { FormatoMotor, ObjetivoId } from "@/lib/motor/constantes";
import { conhecimentoPreenchido, type Preferencias, type SugestoesOnboarding, type TomDeVoz } from "@/lib/motor/contrato";
import type { PerfilAlvo, RedeArroba } from "@/lib/client/onboarding";
import type { Analise, BrandProfile, Nicho } from "@/lib/types";
import { NICHOS } from "@/lib/types";

export interface Jurado {
  slug: string;
  /** Nome exatamente como a empresa escreve. */
  nome: string;
  /** "founder" quando é marca pessoal (o conteúdo é para a própria pessoa). Sem o campo, "empresa". */
  perfil?: PerfilAlvo;
  site: string;
  dominio: string;
  instagram: string;
  logo: string | null;
  paleta: { primaria: string; secundaria: string; destaque: string; fundo: string; texto: string };
  fontes: { titulo: string; corpo: string };
  formulario: {
    o_que_fazem: string;
    para_quem: string;
    nicho: Nicho;
    objetivos: ObjetivoId[];
    /** Réguas da pesquisa. A quarta (cauteloso/provocador) não está na pesquisa e fica no padrão do app. */
    tom: TomDeVoz;
    problema: string;
    duvida: string;
    por_que: string;
  };
  /**
   * Trechos grifados (marca-texto) nas respostas que o jurado lê no onboarding. Cada um tem de aparecer,
   * letra por letra, em algum texto do formulário (o teste confere). Poucos e curtos: é para bater o olho.
   */
  grifos: string[];
  /** Perfil pessoal que entra no "@ do founder", conforme a pesquisa. null quando o vínculo não é público. */
  founder: FounderBanca | null;
}

export interface FounderBanca {
  nome: string;
  /** Cargo como aparece na frase "{nome}, {cargo} da {empresa}". */
  cargo: string;
  rede: RedeArroba;
  /** O que vai no campo: @ do Instagram ou o link do LinkedIn. */
  valor: string;
}

/** Régua que a pesquisa não cobre: o mesmo valor padrão do onboarding (sugestoesPadrao). */
const PROVOCADOR_PADRAO = 0.4;

// Versão pública: a lista de jurados (pessoas e empresas reais) foi removida.
export const JURADOS: Jurado[] = [];

/**
 * Linha embaixo do campo do founder: "Maria Souza, CEO da Exemplo". Em marca pessoal (o founder tem o nome da marca),
 * o cargo já diz onde a pessoa trabalha e o "da" sai.
 */
export function linhaDoFounder(b: { nome: string; founder: FounderBanca | null }): string | null {
  if (!b.founder) return null;
  const { nome, cargo } = b.founder;
  return nome === b.nome ? `${nome}, ${cargo}` : `${nome}, ${cargo} da ${b.nome}`;
}

export function juradoPorSlug(slug: string | null | undefined): Jurado | null {
  return JURADOS.find((j) => j.slug === slug) ?? null;
}

// ---------- Textos derivados (sem fato novo: só recombinam o formulário) ----------

const semPonto = (s: string) => s.trim().replace(/[.;:!?]+$/, "");
const minuscula = (s: string) => (/^[A-Z][a-zà-ú]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

function regua(v: number, esquerda: string, direita: string) {
  if (v < 0.2) return `bem ${esquerda}`;
  if (v < 0.4) return `mais ${esquerda}`;
  if (v <= 0.6) return `entre ${esquerda} e ${direita}`;
  if (v <= 0.8) return `mais ${direita}`;
  return `bem ${direita}`;
}

/** "Mais descontraído, mais simples e entre sério e bem-humorado." */
export function tomEmTexto(t: TomDeVoz): string {
  const partes = [regua(t.formal_descontraido, "formal", "descontraído"), regua(t.tecnico_simples, "técnico", "simples"), regua(t.serio_humor, "sério", "bem-humorado")];
  const frase = `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}.`;
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

export const resumoDoNegocio = (j: Jurado) => `${semPonto(j.formulario.o_que_fazem)}. Para ${minuscula(semPonto(j.formulario.para_quem))}.`;
export const posicionamentoDe = (j: Jurado) => `Para ${minuscula(semPonto(j.formulario.para_quem))}: ${minuscula(semPonto(j.formulario.por_que))}.`;

/** Todos os posts da banca são de imagem única (sem carrossel). */
export const FORMATOS_BANCA: FormatoMotor[] = ["estatico", "citacao", "dado_de_impacto", "print_de_tweet"];

/** Textos do formulário onde os grifos precisam aparecer. */
export const textosDoFormulario = (j: Jurado) => [j.formulario.o_que_fazem, j.formulario.para_quem, j.formulario.problema, j.formulario.duvida, j.formulario.por_que];

/**
 * Parte o texto em pedaços grifados e não grifados. Procura o trecho mais longo primeiro e não sobrepõe grifos.
 * Sem grifos (ou sem nenhum achado), volta o texto inteiro num pedaço só.
 */
export function trechosGrifados(texto: string, grifos: string[]): { texto: string; grifo: boolean }[] {
  const marcas: [number, number][] = [];
  for (const g of [...grifos].filter(Boolean).sort((a, b) => b.length - a.length)) {
    let de = texto.indexOf(g);
    while (de >= 0) {
      const ate = de + g.length;
      if (!marcas.some(([a, b]) => de < b && ate > a)) marcas.push([de, ate]);
      de = texto.indexOf(g, ate);
    }
  }
  marcas.sort((a, b) => a[0] - b[0]);
  const partes: { texto: string; grifo: boolean }[] = [];
  let cursor = 0;
  for (const [a, b] of marcas) {
    if (a > cursor) partes.push({ texto: texto.slice(cursor, a), grifo: false });
    partes.push({ texto: texto.slice(a, b), grifo: true });
    cursor = b;
  }
  if (cursor < texto.length || !partes.length) partes.push({ texto: texto.slice(cursor), grifo: false });
  return partes;
}

// ---------- O que o navegador recebe no modo jurado ----------

/** Tudo o que o onboarding e a geração precisam, já pronto. Vai da página do servidor para o cliente. */
export interface PreparoBanca {
  slug: string;
  nome: string;
  dominio: string;
  instagram: string;
  perfil: PerfilAlvo;
  /** Trechos para o marca-texto das respostas (ver `Jurado.grifos`). */
  grifos: string[];
  founder: FounderBanca | null;
  brand: BrandProfile;
  sugestao: SugestoesOnboarding;
  saber: { problema_cliente: string; objecao_cliente: string; diferencial: string };
  entendimento: Entendimento;
  /** A análise final, com o calendário a partir de hoje. */
  analise: Analise;
}

/** Monta as respostas do onboarding a partir do formulário do jurado. `fraseTom` vem do app (fraseDoTom). */
export function respostasDoJurado(j: Jurado, fraseTom: string): Pick<PreparoBanca, "sugestao" | "saber" | "entendimento"> {
  const f = j.formulario;
  return {
    sugestao: {
      nicho: f.nicho,
      publico_alvo: f.para_quem,
      objetivos: f.objetivos,
      tom_de_voz: f.tom,
      exemplo_tom: fraseTom,
      formatos: FORMATOS_BANCA,
      frequencia: "constante",
      porque_frequencia: "3 Reels e 1 carrossel no Instagram e 3 posts no LinkedIn: o maior ganho de alcance, numa gravação de 30 a 40 minutos por semana.",
    },
    saber: { problema_cliente: f.problema, objecao_cliente: f.duvida, diferencial: f.por_que },
    entendimento: {
      negocio: f.o_que_fazem,
      segmento: NICHOS.find((n) => n.id === f.nicho)?.nome ?? "",
      publico: f.para_quem,
      nicho: f.nicho,
      evidencias: [],
      duvidas: [],
      fonte: "ia",
    },
  };
}

/**
 * As escolhas que o onboarding teria entregado, montadas só com a configuração do jurado. No modo jurado não há
 * perguntas: a geração parte direto daqui (e da análise pronta).
 */
export function preferenciasDaBanca(b: PreparoBanca): Preferencias {
  const conhecimento = conhecimentoPreenchido(b.saber);
  return {
    perfil_alvo: b.perfil,
    publico_alvo: b.sugestao.publico_alvo.slice(0, 300),
    founder: b.founder ? { nome: b.founder.nome, [b.founder.rede]: b.founder.valor } : {},
    objetivos: b.sugestao.objetivos,
    tom_de_voz: b.sugestao.tom_de_voz,
    formatos_permitidos: b.sugestao.formatos,
    frequencia_escolhida: b.sugestao.frequencia,
    proibicoes: [],
    inspiracoes: [],
    ...(conhecimento ? { conhecimento_founder: conhecimento } : {}),
    noticias: [],
    concorrentes: [],
  };
}
