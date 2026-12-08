import { aplicarAuditoriaNoContexto, auditoriaDasPreferencias } from "@/lib/auditoria-r22/contexto";
import { decisoesBrunoR21Ligada } from "./decisoes-bruno-r21";
import { decisoesBrunoR20Ligada } from "./decisoes-bruno";
import { fonteNaturezaLigada, fontesDeNatureza, regraNaturezaParaMotor } from "@/lib/brand/natureza-fonte";
// Monta o objeto CONTEXTO da Parte 2 de PROMPT_MOTOR_POSTS.md a partir do que já temos:
// perfil de marca (lido sem IA), preferências do onboarding, base curada e histórico do founder.
// O JSON sai compacto (textos cortados, listas curtas) para custar pouco token.
import { fatosComoNoticias } from "./fatos";
import { canone, conhecimentoLigado, mapaDoNicho, mapaNichoCompacto, personaDoPublico, type MapaNichoMotor } from "@/lib/conhecimento";
import * as cheerio from "cheerio";
import type { FotoSiteMarca, BrandProfile, CalendarioItem, Nicho, PadraoViral, PerfilInstagram, PostGerado, Rede, ViralItem } from "@/lib/types";
import { legendaLimpa } from "@/lib/brand/instagram";
import type { Decisao, ResultadoPost } from "@/lib/feedback";
import { ultimaPorPost } from "@/lib/feedback";
import { fetchLimited, normalizeUrl } from "@/lib/brand/fetch";
import { corte, depoimentosDoSite, frasesDeProduto, frasesDoSite, numerosDoSite } from "@/lib/engine/texto-local";
import { textoDaMarca } from "@/lib/engine/nicho";
import { conselhoDoNicho } from "./guarda-nicho";
import { hojeEmSaoPaulo } from "./concorrentes";
import { conhecimentoPreenchido, OBJETIVOS, tomDeVozSchema, type Perfis, type Preferencias, type TomDeVoz } from "./contrato";
import type { EstiloMemoria, MemoriaMotor, PerfilMemoria, TipoMemoria } from "@/lib/memoria/contrato";
import type { AprendizadoMotor, ExemploAprovado } from "@/lib/aprendizado/contrato";
import type { MidiaMotor } from "@/lib/midias/contrato";
import { estilosParaContexto } from "@/lib/mockups/escolhas";
import { MOTOR_DO_FORMATO, nichoParaMotor, type NichoMotor } from "./mapa";
import { publicoAlvoDoSite } from "./enderecamento";
import { calcularAprendizados, desempenhoDosPosts, type AprendizadosCalculados } from "./aprendizados";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";
import type { ForcaPadrao, ViralRadar } from "@/lib/radar/contrato";
import { provaDoVideo, type PadraoVideo } from "@/lib/radar/catalogo-vivo";
import { ehDorComoVenda } from "./acabamento";
import { fichaParaContexto, type FichaFounder } from "@/lib/memoria/ficha";
import { fichaMarcaParaContexto, type FichaMarcaContexto } from "@/lib/brand/ficha";
import { fontesDaVoz, lerRegionalismo, objetivoDaPessoa, objetivoParaOMotor, vozRegionalParaOMotor } from "./marca-voz";
import { nomesConcorrentes, semConcorrentes } from "@/lib/qualidade/guarda-marca";
import { corteDaMemoria } from "./alternancia";
import { ehNichoDeSaude, ehNichoImobiliario, ehNichoJuridico, ehNichoSeguros, guardaDeSaude, guardaImobiliaria, guardaJuridica, guardaSeguros } from "@/lib/aprendizado/tiques";
import { padroesFortes, rotuloCompartilhar, rotuloSalvar, type PadraoForte } from "@/lib/radar/motor";

type Arroba = { instagram: string; linkedin: string; x: string };

export interface ContextoMotor {
  auditoria_r22?: import("@/lib/auditoria-r22/contrato").AuditoriaFounder;
  contexto_confirmado?: ContextoConfirmado;
  perfil_alvo: Preferencias["perfil_alvo"];
  /** Quem os posts precisam fazer se reconhecer: o que o founder escreveu ou, se vazio, o inferido do site. */
  publico_alvo: string;
  /**
   * "O que só você sabe": primeira fonte de tema. null quando o founder pulou todas as perguntas.
   * As três principais da tela (problema, objeção, diferencial) vêm primeiro; crença, história e caso com número
   * são do bloco opcional.
   */
  conhecimento_founder: {
    problema_cliente: string | null;
    objecao_cliente: string | null;
    diferencial: string | null;
    crenca_contraria: string | null;
    historia: string | null;
    caso_com_numero: string | null;
  } | null;
  empresa: {
    site_url: string;
    site_extraido: { fotos_disponiveis?: FotoSiteMarca[]; natureza_fontes?: string[]; regra_natureza?: string; proposta: string; publico: string; produtos: string[]; provas: string[]; paleta: string[]; fontes: string[] };
    arroba: Arroba;
    brand_book_extraido: string | null;
    /** Instagram público da empresa (quem não tem site entra por ele): a voz real da marca e o que ressoou. */
    instagram: InstagramMotor | null;
  };
  founder: { nome: string; arroba: Arroba; transcricao_audio: string | null; instagram: InstagramMotor | null };
  /** Perfis de publicação salvos na conta. Ausente sem conta (o fluxo de hoje e a demo não mudam). */
  perfis?: PerfisMotor;
  /**
   * Memória do founder (conta): itens com as palavras dele, escolhidos para este lote pela relevância e pelo pouco uso.
   * Contam como fato dito pelo founder. Ausente sem conta ou sem memória.
   */
  /** Rodada 10 (Forja): a ficha da marca: posicionamento, porte, tom, idioma, o que nunca faria e quem nunca citar. */
  ficha_marca?: FichaMarcaContexto;
  /** Rodada 10 (Forja): o que portais e imprensa escrevem sobre o setor. Contexto do mercado, nunca tema de post. */
  imprensa_do_setor?: { tema: string; quem: string }[];
  /** Rodada 10: quem assina, desde quando e como começou. Fixa: nenhum post contradiz. */
  ficha_founder?: { nome?: string; ano_inicio?: number; origem?: string };
  memoria_founder?: {
    id: string;
    tipo: TipoMemoria;
    perfil: PerfilMemoria;
    texto: string;
    /** Itens com a mesma chave contam a mesma história com outras palavras: um post só do lote conta cada história. */
    historia?: string;
    /** A história saiu numa das 2 últimas pautas: só volta com um ângulo novo declarado em "angulo_novo". */
    usada_em_pauta_recente?: true;
  }[];
  /** Sinais de estilo aprendidos das falas e textos do founder, por perfil. Ausente sem conta ou sem sinal. */
  estilo_founder?: Partial<Record<PerfilMemoria, EstiloMemoria>>;
  /**
   * Fotos reais da biblioteca da conta (até 8, founder primeiro), lidas pela IA: fonte de assunto e candidatas à
   * capa (o post põe o id em midia_id). A descrição é o único fato sobre a foto. Ausente sem conta ou sem foto boa.
   */
  midias_founder?: MidiaMotor[];
  /**
   * Tipos de post que o founder marcou nos mockups do onboarding: "preferidos" (gostou) e "evitar" (não quer).
   * Ausente quando ele pulou.
   */
  estilos_escolhidos?: { preferidos: string[]; evitar: string[] };
  /**
   * Regras que o founder ensinou recusando e editando posts (3 evidências ou mais). Obedecer. Ausente sem conta,
   * sem regra forte ou no grupo de controle.
   */
  regras_do_founder?: { perfil: PerfilMemoria; regra: string }[];
  /** Posts que o founder aprovou, parecidos com o tema do lote (a partir de 5 aprovados). Estilo, nunca para copiar. */
  exemplos_aprovados?: ExemploAprovado[];
  /** Temas que o founder recusou por "já falei disso" nas últimas semanas: não voltar a eles. */
  temas_a_evitar?: string[];
  /** Ganchos das últimas pautas da conta: não repetir nem parafrasear. */
  ganchos_ja_usados?: string[];
  /** Duas primeiras palavras dos ganchos das 2 últimas pautas: nenhum gancho do lote abre com elas. */
  aberturas_a_evitar?: string[];
  /** Rodada 16 (consertos da v2): as outras histórias que ficaram fora de posts das últimas pautas (candidatas a post). */
  historias_guardadas?: string[];
  nicho: NichoMotor;
  /**
   * Rodada 16 (auditoria, M3): o conselho de classe do nicho que veda a captação ("OAB", "CFO", "CFN", "CFP", "CFM"),
   * calculado uma vez (conselhoDaConta) e lido pelo estrategista, pela pauta, pelo pedido e pelo portão. Ausente: sem
   * conselho. Vai no CONTEXTO: a chamada não capta (seção 12 do sistema, roteiro; pedido do post).
   */
  conselho?: string;
  /**
   * Rodada 9 (CONHECIMENTO_ENABLED): o mapa do nicho compacto (data/conhecimento/nichos.json), com a persona do público
   * que o founder escreveu, os modelos de gancho, os temas e as regras do nicho, completas, mais a lista "evite" do
   * cânone. Até ~900 tokens. Dado do radar e da conta vence o mapa, que vence o cânone.
   */
  mapa_nicho?: MapaNichoMotor;
  objetivos: string[];
  /** Objetivo nas palavras do founder, além dos ids escolhidos. null quando não escreveu. */
  objetivo_livre: string | null;
  /**
   * Rodada 15B (motor/marca-voz.ts): o objetivo da pessoa pelo contexto (vendas, autoridade ou viralização) e a ordem do
   * que o post busca; sem nada no contexto, o padrão (visualização > salvar e compartilhar > autoridade).
   */
  objetivo_da_pessoa?: string;
  /** Rodada 15B: como a marca fala (o regionalismo configurado ou neutra), com a regra de quem é de fora da região. */
  voz_regional?: string;
  tom_de_voz: TomDeVoz;
  formatos_permitidos: string[];
  frequencia_escolhida: string | null;
  redes: Rede[];
  proibicoes: string[];
  inspiracoes: { url: string; tipo: string; descricao_extraida: string }[];
  /** Concorrentes que o founder acompanha. Só para achar ganchos, ângulos e brechas; nunca aparece no resultado. */
  concorrencia: { url: string; descricao_extraida: string; o_que_publica: string }[];
  /** Data de referência (AAAA-MM-DD, horário de Brasília): prazos e "agora" nos posts partem dela. */
  hoje: string;
  /** O mercado como a pesquisa na web entendeu, quando houve pesquisa. */
  mercado_pesquisado: string | null;
  /** Temas e ganchos que estão rendendo agora com concorrentes e mídias do nicho, achados na web, com a fonte. */
  em_alta_no_nicho: { tema: string; gancho: string; por_que: string; quem: string; url: string | null }[];
  /**
   * Rodada 15C (decisão do Bruno, opção A): a marca pediu assunto do momento (escolheu notícias no onboarding ou
   * escreveu no objetivo tendência, notícia ou data comemorativa). Sem o pedido, em_alta_no_nicho serve só de forma e
   * linguagem do nicho, nunca de assunto (assunto temporário, R2).
   */
  pede_assunto_do_momento: boolean;
  /**
   * Quem aparece nas imagens, escolha da conta. Antes do deploy (decisão do Bruno, 06/10): a cena pode ter gente anônima
   * com rosto natural (nunca o founder nem cliente real); com "objetos", ninguém de rosto (mãos, de costas, o lugar).
   */
  quem_aparece: "automatico" | "eu" | "pessoas" | "objetos";
  /** Posts que estão rendendo agora no nicho deste cliente, da busca ao vivo. Mecanismo para adaptar, nunca texto para copiar. */
  virais_ao_vivo: { gancho: string; formato: string; rede: string; por_que: string; quem: string; url: string | null }[];
  /** Posts publicados com os números que o founder informou, e o que se sabe de cada um. */
  desempenho_proprio: {
    rede: string;
    post_url: string;
    formato: string;
    gancho: string;
    origem_tema: string;
    padrao: string;
    objetivo: string;
    dia_semana: string;
    horario: string;
    curtidas: number | null;
    comentarios: number | null;
    compartilhamentos: number | null;
    salvamentos: number | null;
    alcance: number | null;
    /** Interações sobre alcance, em %. null sem alcance. */
    engajamento_pct: number | null;
    data_hora: string;
  }[];
  /** Médias por formato, origem, padrão e rede comparadas com a mediana do próprio founder. Sem benchmark externo. */
  aprendizados_calculados: AprendizadosCalculados;
  insights_audiencia: { horarios_pico: null; fonte: "nao_disponivel" };
  /**
   * Os padrões mais fortes do nicho agora, do mais forte para o mais fraco (radar dos últimos 90 dias, base curada e
   * números de clientes do nicho), com o gatilho de salvar e de compartilhar que eles usam e a prova. Cada post da
   * pauta já vem com o seu. Ausente sem catálogo vivo.
   */
  padroes_fortes?: PadraoForte[];
  /**
   * Padrões de vídeo do nicho (Reels), do mais forte para o mais fraco, com a prova e os modelos (gancho, estrutura,
   * porquê e o número real). Guiam os roteiros de vídeo; nos posts, só inspiram o tipo de abertura. Ausente sem radar.
   */
  padroes_video?: {
    id: string;
    nome: string;
    tipo_gancho: string;
    comprovado: boolean;
    prova: string | null;
    exemplos: { gancho: string; estrutura: string[]; por_que: string; numero: string }[];
  }[];
  /** Por que cada viral do nicho funcionou: gancho real, estrutura e mecanismo. Para adaptar o mecanismo, nunca as palavras. */
  referencias_nicho: {
    padrao: string;
    gancho_modelo: string;
    formato: string;
    rede: string;
    metrica_verificada: boolean;
    fonte_url: string;
    texto_gancho: string;
    estrutura: string[];
    por_que_funciona: string;
    /** Viral recente do radar: o número real ("7x o normal do perfil"), os gatilhos e o padrão visual. */
    radar?: { numero: string; gatilho_salvar: string; gatilho_compartilhar: string; padrao_visual: string; publicado_em: string };
  }[];
  benchmarks_publicacao: { por_rede: Record<string, never>; fonte: "nao_disponivel" };
  noticias: { titulo: string; resumo: string; url: string; data: string }[];
  historico_preferencias: { aprovados: ItemHistorico[]; recusados: ItemHistorico[] };
  quantidade_posts: number;
  /**
   * Rodada 15 (Forja, F3): a escrita humana que a peça segue. referencias: 3 a 7 textos humanos que funcionaram (acima
   * da média da própria conta), com como ligam as frases (src/lib/acervo); perfil: como se escreve neste tipo de
   * conta; conta: a voz real da conta e o que já funcionou com o público dela (F1b); concorrentes: o que funciona e a
   * lacuna nos concorrentes no Instagram (F1c). Aprender o tom; nunca copiar frase nem citar concorrente.
   */
  escrita_humana?: { referencias?: string; perfil?: string; conta?: string; concorrentes?: string };
}

interface ItemHistorico {
  formato: string;
  rede: string;
  padrao: string;
  gancho: string;
}

export interface ExtrasContexto {
  /**
   * Rodada 19, Onda 2b (ALTERNANCIA=1): o escritor recebe o site e a memória com o corte do que o juiz da fidelidade lê (proposta 700,
   * produtos 300, provas 600, memória até o limite do tipo), para ter o detalhe real em vez de inventar. Ausente: os cortes de sempre.
   */
  alternancia?: boolean;
  nicho?: Nicho;
  /**
   * Rodada 9: põe o mapa do nicho (mapa_nicho) no CONTEXTO. Ausente: vale CONHECIMENTO_ENABLED. Desligado, o CONTEXTO
   * é o mesmo de antes, campo por campo.
   */
  conhecimento?: boolean;
  quantidade?: number;
  redes?: Rede[];
  /** Padrões de vídeo do nicho (radar), para os roteiros. */
  padroesVideo?: PadraoVideo[];
  /** Saída de contextoViralDoNicho: padrões do nicho com exemplos da base curada, virais vivos do radar e a força. */
  referencias?: { padrao: PadraoViral; exemplos: ViralItem[]; vivos?: ViralRadar[]; forca?: ForcaPadrao }[];
  decisoes?: Decisao[];
  resultados?: ResultadoPost[];
  /** Posts de análises anteriores, para achar gancho e rede de decisões e resultados. */
  postsAnteriores?: PostGerado[];
  /** Calendário das análises anteriores, para saber dia e horário em que cada post saiu. */
  calendarioAnterior?: CalendarioItem[];
  /** url da inspiração → og:title + og:description (de extrairInspiracoes). */
  inspiracoesExtraidas?: Record<string, string>;
  /** url do concorrente → og:title + og:description (mesma leitura das inspirações). */
  concorrenciaExtraida?: Record<string, string>;
  /** Perfil público do Instagram do founder, lido pelo @ que ele informou. */
  founderInstagram?: PerfilInstagram | null;
  /** Memória do founder já buscada para este lote (só com conta). */
  memoria?: MemoriaMotor | null;
  /** Rodada 10: a ficha fixa do founder (memoria/ficha.ts). */
  ficha?: FichaFounder | null;
  /** Regras, aprovados parecidos e temas a evitar (só com conta). */
  aprendizado?: AprendizadoMotor | null;
  /** Fotos da biblioteca da conta que vão no CONTEXTO (só com conta). */
  midias?: MidiaMotor[] | null;
}

/** Perfis de publicação no CONTEXTO: quem assina, com que tom e sobre quais pilares. */
export interface PerfisMotor {
  founder?: { nome: string; instagram: string; linkedin_url: string; x: string; tom: TomDeVoz | null; pilares: string[] };
  empresa?: {
    nome: string;
    instagram: string;
    linkedin_url: string;
    tom: TomDeVoz | null;
    pilares: string[];
    marca: { cores: string[]; fontes: string[] } | null;
  };
}

/** Perfil do Instagram no CONTEXTO: bio e os posts recentes com legenda (sem hashtags) e interação. */
export interface InstagramMotor {
  usuario: string;
  bio: string;
  seguidores: number | null;
  /** Já publicados: servem para a voz e para não repetir, nunca para reescrever. Legenda cortada no começo, que é onde está o jeito de escrever. */
  posts_ja_publicados: { data: string | null; formato: string; curtidas: number | null; comentarios: number | null; legenda: string }[];
}

export function instagramParaMotor(p: PerfilInstagram | null | undefined): InstagramMotor | null {
  if (!p) return null;
  const posts = p.posts.filter((x) => x.legenda.trim()).slice(0, 6);
  if (!p.bio.trim() && !posts.length) return null;
  return {
    usuario: "@" + p.usuario,
    bio: corte(p.bio, 300),
    seguidores: p.seguidores,
    posts_ja_publicados: posts.map((x) => ({ data: x.data, formato: x.formato, curtidas: x.curtidas, comentarios: x.comentarios, legenda: legendaLimpa(x.legenda, 280) })),
  };
}

/**
 * Corte do brand book e da fala do founder no CONTEXTO. A fala aceita até 6000 no formulário; o brand book aceita 20000,
 * mas 6000 já traz tom, regras e vocabulário sem pesar no custo de cada geração.
 */
export const LIMITE_TEXTO_LONGO = 6000;

const ARROBA_VAZIO: Arroba = { instagram: "", linkedin: "", x: "" };

const REGUAS_PADRAO: TomDeVoz = tomDeVozSchema.parse({});

function publicoDoTexto(texto: string): string {
  const t = texto.toLowerCase();
  const seg: string[] = [];
  if (/\bpmes?\b|pequenas e m[ée]dias/.test(t)) seg.push("pequenas e médias empresas");
  if (/grandes? empresas?/.test(t)) seg.push("empresas grandes");
  if (/\bmeis?\b|microempreendedor/.test(t)) seg.push("MEIs");
  if (/aut[ôo]nom[oa]s?/.test(t)) seg.push("autônomos");
  if (/contadores|escrit[óo]rios? de contabilidade/.test(t)) seg.push("contadores");
  if (/\bestudantes?\b|\balunos?\b/.test(t)) seg.push("estudantes");
  if (/\bpacientes?\b/.test(t)) seg.push("pacientes");
  if (/\bm[ée]dicos?\b|cl[íi]nicas?/.test(t)) seg.push("médicos e clínicas");
  if (/lojistas?|lojas? virtuais?/.test(t)) seg.push("lojistas");
  if (/\bequipes? de vendas\b|\bvendedores\b/.test(t)) seg.push("times de vendas");
  return seg.length ? `O site fala com ${seg.slice(0, 4).join(", ")}.` : "";
}

/** O que o site diz, sem IA. Provas só entram se houver número ou relato literal no texto. */
export function siteExtraido(b: BrandProfile, largo = false): ContextoMotor["empresa"]["site_extraido"] {
  const frases = frasesDoSite(b);
  const h1 = b.headings.h1[0]?.trim() ?? "";
  const desc = (b.description || b.og?.description || "").trim();
  const proposta = [h1, desc && desc !== h1 ? desc : ""].filter(Boolean).join(". ").replace(/\.\./g, ".");
  const provas = [
    ...(b.provas ?? []),
    ...numerosDoSite(frases).map((n) => n.frase),
    ...depoimentosDoSite(b).map((d) => `Relato de cliente no site: "${corte(d, largo ? 400 : 180)}"`),
  ];
  const paleta = [b.paleta?.primaria, b.paleta?.secundaria, b.paleta?.destaque].filter((c): c is string => !!c);
  const fontes = [b.fontes?.titulo, b.fontes?.corpo].filter((f): f is string => !!f);
  return {
    ...(decisoesBrunoR20Ligada() && b.fotos_site ? { fotos_disponiveis: fotosDoSiteParaContextoR20(b.fotos_site) } : {}),
    ...(fonteNaturezaLigada() ? { regra_natureza: regraNaturezaParaMotor(), ...(fontesDeNatureza(b).length ? { natureza_fontes: fontesDeNatureza(b) } : {}) } : {}),
    proposta: corte(proposta, largo ? 700 : 300),
    publico: publicoDoTexto(textoDaMarca(b)),
    produtos: [...new Set([...frasesDeProduto(frases), ...b.headings.h2.filter((h) => h.length >= 12 && h.length <= 110)])]
      .slice(0, 6)
      .map((f) => corte(f, largo ? 300 : 140)),
    provas: [...new Set(provas)].slice(0, 10).map((p) => corte(p, largo ? 600 : 220)),
    paleta: [...new Set(paleta)],
    fontes: [...new Set(fontes)],
  };
}

const arrobaLimpo = (v?: string | null) => (v ? "@" + v.trim().replace(/^@/, "") : "");

/** Arroba ou link de um perfil salvo na conta, para a rede do plano. */
function redeNosPerfis(k: Rede, perfis?: Perfis): boolean {
  const f = perfis?.founder;
  const e = perfis?.empresa;
  if (k === "linkedin") return !!(f?.linkedin_url || e?.linkedin_url);
  if (k === "instagram") return !!(f?.instagram || e?.instagram);
  if (k === "x") return !!f?.x;
  return false;
}

/** Redes do plano: as da empresa e as do founder (inclusive as dos perfis da conta). Sem nenhuma, LinkedIn e Instagram. */
export function redesDoMotor(b: BrandProfile, p?: Preferencias | null): Rede[] {
  const r = (["linkedin", "instagram", "x", "facebook"] as Rede[]).filter(
    (k) => b.handles?.[k] || (k !== "facebook" && p?.founder?.[k]) || redeNosPerfis(k, p?.perfis),
  );
  return r.length ? r : ["linkedin", "instagram"];
}

/** Itens curados pelo painel podem trazer travessão; o CONTEXTO não. */
const semTraco = (s: string) => s.replace(/\s*[—–]\s*/g, ", ").trim();

/** Referências do nicho no CONTEXTO: poucas, para o post sair na voz da founder e não na da referência. */
export const MAX_REFERENCIAS = 6;

const vezes = (n: number) => `${String(Math.round(n * 10) / 10).replace(".", ",")}x o normal do perfil`;

/** Um viral vivo do radar como referência do CONTEXTO, com o número real e o que a análise leu. */
function referenciaViva(padrao: PadraoViral, v: ViralRadar): ContextoMotor["referencias_nicho"][number] {
  const pv = v.padrao_visual;
  return {
    padrao: padrao.nome,
    gancho_modelo: padrao.modelo_gancho,
    formato: MOTOR_DO_FORMATO[padrao.formato],
    rede: v.rede,
    metrica_verificada: v.verificado,
    fonte_url: v.link ?? "",
    texto_gancho: corte(semTraco(v.texto_gancho), 200),
    estrutura: v.estrutura.slice(0, 6).map((x) => corte(semTraco(x), 120)),
    por_que_funciona: corte(semTraco(v.porque || padrao.descricao || ""), 240),
    radar: {
      numero: v.multiplo ? vezes(v.multiplo) : "",
      gatilho_salvar: rotuloSalvar(v.gatilho_salvar),
      gatilho_compartilhar: rotuloCompartilhar(v.gatilho_compartilhar),
      padrao_visual: pv ? corte(semTraco([pv.fundo, pv.estilo, pv.uso_rosto ? "com rosto" : "sem rosto", `texto ${pv.densidade_texto}`].filter(Boolean).join(", ")), 160) : "",
      publicado_em: v.publicado_em?.slice(0, 10) ?? "",
    },
  };
}

/**
 * Referências do nicho com o porquê de cada viral: gancho real, os 4 primeiros passos da estrutura e o
 * mecanismo, cortados para o JSON ficar compacto. Virais vivos do radar entram primeiro, com o número real, os
 * gatilhos e o padrão visual; depois os exemplos da base curada. A base curada hoje só tem posts estáticos e
 * carrosséis, sem vídeo: os roteiros de vídeo adaptam esses mesmos padrões de gancho (o gancho vira a fala de abertura).
 */
function referenciasDoNicho(refs: ExtrasContexto["referencias"] = [], preferidos: Set<string> = new Set()): ContextoMotor["referencias_nicho"] {
  const out: (ContextoMotor["referencias_nicho"][number] & { ordem: number })[] = [];
  const preferido = new Set<string>();
  refs.forEach(({ padrao, exemplos, vivos = [] }, ordem) => {
    if (preferidos.has(padrao.id)) preferido.add(padrao.nome);
    // Contexto enxuto: um exemplo por padrão (o vivo do radar, senão o da base), para o modelo não imitar a referência.
    for (const v of vivos.slice(0, 1)) out.push({ ...referenciaViva(padrao, v), ordem });
    const lista = vivos.length ? [] : exemplos.length ? exemplos.slice(0, 1) : [null];
    for (const e of lista) {
      out.push({
        ordem,
        padrao: padrao.nome,
        gancho_modelo: padrao.modelo_gancho,
        formato: MOTOR_DO_FORMATO[padrao.formato],
        rede: e?.rede ?? "",
        metrica_verificada: e?.status === "verificado",
        fonte_url: e?.link_fonte ?? "",
        texto_gancho: corte(semTraco(e?.texto_gancho ?? ""), 200),
        estrutura: (e?.estrutura ?? []).slice(0, 6).map((x) => corte(semTraco(x), 120)),
        por_que_funciona: corte(semTraco(e?.por_que_funciona || padrao.descricao || ""), 240),
      });
    }
  });
  // Os tipos que o founder marcou "gostei" nos mockups primeiro; depois virais vivos do radar, verificados (camada 4
  // da hierarquia) e carrossel (o formato principal do produto); empate segue a força do padrão no nicho.
  const peso = (r: ContextoMotor["referencias_nicho"][number]) =>
    Number(preferido.has(r.padrao)) * 4 + Number(!!r.radar) * 3 + Number(r.metrica_verificada) * 2 + Number(r.formato === "carrossel");
  return out
    .sort((a, b) => peso(b) - peso(a) || a.ordem - b.ordem)
    .slice(0, MAX_REFERENCIAS)
    .map((r) => {
      const { ordem, ...resto } = r;
      void ordem;
      return resto;
    });
}

function historico(decisoes: Decisao[], posts: Map<string, PostGerado>): ContextoMotor["historico_preferencias"] {
  const item = (d: Decisao): ItemHistorico => ({
    formato: MOTOR_DO_FORMATO[d.formato] ?? d.formato,
    rede: d.rede,
    padrao: d.padrao,
    gancho: corte(posts.get(d.post_id)?.gancho ?? "", 140),
  });
  const ds = ultimaPorPost(decisoes);
  return {
    aprovados: ds.filter((d) => d.decisao === "aprovado").slice(-10).map(item),
    recusados: ds.filter((d) => d.decisao === "pulado").slice(-10).map(item),
  };
}

function desempenho(ds: ReturnType<typeof desempenhoDosPosts>): ContextoMotor["desempenho_proprio"] {
  return ds.slice(-12).map((d) => ({
    rede: d.rede,
    post_url: "",
    formato: MOTOR_DO_FORMATO[d.formato] ?? d.formato,
    gancho: corte(d.gancho, 140),
    origem_tema: d.origem_tema,
    padrao: d.padrao,
    objetivo: d.objetivo,
    dia_semana: d.dia_semana,
    horario: d.horario,
    curtidas: d.curtidas,
    comentarios: d.comentarios,
    compartilhamentos: d.compartilhamentos,
    salvamentos: d.salvamentos,
    alcance: d.alcance,
    engajamento_pct: d.engajamento_pct,
    data_hora: "",
  }));
}

const pilaresDoPerfil = (pilares?: string[]) => (pilares ?? []).map((x) => corte(semTraco(x), 120)).filter(Boolean).slice(0, 8);

/** Perfis da conta, compactos. undefined quando não há nenhum (a chave nem aparece no CONTEXTO). */
function perfisDoContexto(p: Preferencias | null): PerfisMotor | undefined {
  const f = p?.perfis?.founder;
  const e = p?.perfis?.empresa;
  const out: PerfisMotor = {};
  if (f) {
    out.founder = {
      nome: f.nome?.trim() || p?.founder?.nome?.trim() || "",
      instagram: arrobaLimpo(f.instagram),
      linkedin_url: f.linkedin_url ?? "",
      x: arrobaLimpo(f.x),
      tom: f.tom ?? null,
      pilares: pilaresDoPerfil(f.pilares),
    };
  }
  if (e) {
    const cores = e.marca?.cores ?? [];
    const fontes = e.marca?.fontes ?? [];
    out.empresa = {
      nome: e.nome?.trim() ?? "",
      instagram: arrobaLimpo(e.instagram),
      linkedin_url: e.linkedin_url ?? "",
      tom: e.tom ?? null,
      pilares: pilaresDoPerfil(e.pilares),
      marca: cores.length || fontes.length ? { cores: cores.slice(0, 8), fontes: fontes.slice(0, 4) } : null,
    };
  }
  return out.founder || out.empresa ? out : undefined;
}

/** Itens e estilo da memória, compactos. Cada um só entra quando tem conteúdo. */
/**
 * Itens da memória cuja história saiu numa das últimas pautas: o próprio item usado ou outro com a mesma chave de
 * história.
 */
export function itensRecentes(m: MemoriaMotor | null | undefined, usados: string[] | null | undefined): Set<string> {
  const ids = new Set(usados ?? []);
  if (!m || !ids.size) return new Set();
  const historias = new Set(m.itens.filter((i) => ids.has(i.id) && i.historia).map((i) => i.historia));
  return new Set(m.itens.filter((i) => ids.has(i.id) || (i.historia && historias.has(i.historia))).map((i) => i.id));
}

/**
 * Rodada 16 (auditoria, M3): o conselho de classe da conta, num lugar só. O nicho confirmado pelo founder (ou o palpite)
 * e, para a advocacia sem nicho confirmado, o texto da marca (site inteiro e legendas). O engine (portão, lembretes,
 * reserva da chamada) e o contexto (estrategista, pauta, pedido) usam esta mesma função.
 */
export function conselhoDaConta(brand: BrandProfile, preferencias: Preferencias | null | undefined, palpite?: string | null): string | null {
  const nicho = preferencias?.contexto_empresa?.entendimento.nicho ?? palpite ?? null;
  return conselhoDoNicho(nicho, ehNichoJuridico(nicho, textoDaMarca(brand)));
}

function memoriaDoContexto(
  m: MemoriaMotor | null | undefined,
  recentes: Set<string> = new Set(),
  saude = false,
  juridico = false,
  regulado: { seguros?: boolean; imobiliario?: boolean } = {},
  largo = false,
): Pick<ContextoMotor, "memoria_founder" | "estilo_founder"> {
  if (!m) return {};
  // Ordem em que a pauta reparte: histórias ainda não usadas primeiro, depois as já usadas, e por último as que
  // saíram nas últimas pautas. Dentro de cada faixa, a ordem da busca (relevância).
  const faixa = (i: MemoriaMotor["itens"][number]) => (recentes.has(i.id) ? 2 : i.usado_em_posts > 0 ? 1 : 0);
  const itens = m.itens
    // Dor da cliente como alavanca de venda ("quanto mais aguda, mais compra") é aprendizado interno: não vai para post.
    // Em saúde, a frase que promete resultado ("menopausa tem cura rápida") também fica fora: sem raciocínio antes de
    // escrever, o modelo repetia a promessa e a guarda derrubava o post depois (otimização da pauta).
    // Rodada 8: o mesmo para seguros (cobertura ou indenização garantida) e imóveis (valorização prometida).
    // Rodada 16 (OAB: sem expor caso nem cliente): na advocacia, o item de cliente fica fora, e o resto passa pela mesma
    // guarda do texto final (resultado obtido, honorário como atrativo, captação). A prova sem resultado ("atendemos há 8
    // anos"), o endereço do escritório e a história da própria carreira seguem (auditoria da Fase 2, A3).
    .filter((i) => i.texto.trim() && !ehDorComoVenda(i.texto) && !(saude && guardaDeSaude(i.texto).mexeu) && !(juridico && (guardaJuridica(i.texto).mexeu || i.tipo === "cliente"))
      && !(regulado.seguros && guardaSeguros(i.texto).mexeu) && !(regulado.imobiliario && guardaImobiliaria(i.texto).mexeu))
    .map((i, k) => ({ i, k }))
    .sort((a, b) => faixa(a.i) - faixa(b.i) || a.k - b.k)
    .map(({ i }) => ({
      id: i.id, tipo: i.tipo, perfil: i.perfil, texto: corte(semTraco(i.texto), corteDaMemoria(largo, i.tipo)),
      ...(i.historia ? { historia: i.historia } : {}),
      ...(recentes.has(i.id) ? { usada_em_pauta_recente: true as const } : {}),
    }));
  const estilo = Object.fromEntries(Object.entries(m.estilo).filter(([, e]) => !!e)) as Partial<Record<PerfilMemoria, EstiloMemoria>>;
  return {
    ...(itens.length ? { memoria_founder: itens } : {}),
    ...(Object.keys(estilo).length ? { estilo_founder: estilo } : {}),
  };
}

/** Regras, exemplos aprovados e temas a evitar, compactos. Cada um só entra quando tem conteúdo. */
const MAX_EXEMPLOS_NO_CONTEXTO = 2;
const MAX_GANCHOS_NO_CONTEXTO = 15;

function aprendizadoDoContexto(a: AprendizadoMotor | null | undefined): Pick<ContextoMotor, "regras_do_founder" | "exemplos_aprovados" | "temas_a_evitar" | "ganchos_ja_usados" | "aberturas_a_evitar" | "historias_guardadas"> {
  if (!a) return {};
  const regras = a.regras.filter((r) => r.regra.trim()).map((r) => ({ perfil: r.perfil, regra: corte(semTraco(r.regra), 200) }));
  const exemplos = a.exemplos.map((e) => ({
    ...e,
    gancho: semTraco(e.gancho),
    slides: e.slides.map((s) => ({ titulo: semTraco(s.titulo), texto: semTraco(s.texto) })),
    legenda: semTraco(e.legenda),
  }));
  const temas = a.temas_a_evitar.map((t) => corte(semTraco(t), 160)).filter(Boolean);
  return {
    ...(regras.length ? { regras_do_founder: regras } : {}),
    // Dois exemplos bastam de modelo de estilo; o CONTEXTO vai em cache e é relido por todas as chamadas da pauta.
    ...(exemplos.length ? { exemplos_aprovados: exemplos.slice(0, MAX_EXEMPLOS_NO_CONTEXTO) } : {}),
    ...(temas.length ? { temas_a_evitar: temas } : {}),
    // Os mais recentes; a checagem sem IA depois da escrita confere contra todos.
    ...(a.ganchos_recentes?.length ? { ganchos_ja_usados: a.ganchos_recentes.slice(0, MAX_GANCHOS_NO_CONTEXTO).map((g) => corte(semTraco(g), 160)).filter(Boolean) } : {}),
    ...(a.aberturas_recentes?.length ? { aberturas_a_evitar: [...new Set(a.aberturas_recentes)] } : {}),
    ...(a.historias_guardadas?.length ? { historias_guardadas: [...new Set(a.historias_guardadas.map((h) => corte(semTraco(h), 300)).filter(Boolean))] } : {}),
  };
}

/**
 * Consulta que escolhe os itens da memória para o lote: objetivo, público, temas em alta e pilares dos perfis.
 * Vai para o embedding de consulta; sem provedor, a busca ignora e ordena por uso.
 */
export function consultaDaMemoria(brand: BrandProfile, p: Preferencias | null | undefined): string {
  const objetivos = (p?.objetivos ?? []).map((id) => OBJETIVOS.find((o) => o.id === id)?.nome ?? id);
  const partes = [
    objetivos.length ? `Objetivo: ${objetivos.join(", ")}` : "",
    p?.objetivo_livre?.trim() ?? "",
    `Público: ${p?.contexto_empresa?.entendimento.publico || p?.publico_alvo?.trim() || publicoAlvoDoSite(brand)}`,
    ...(p?.pesquisa_mercado?.em_alta ?? []).slice(0, 6).map((t) => `Em alta: ${t.tema}`),
    ...[...(p?.perfis?.founder?.pilares ?? []), ...(p?.perfis?.empresa?.pilares ?? [])].map((x) => `Pilar: ${x}`),
  ];
  return partes.filter((x) => x.trim()).join("\n").slice(0, 2000);
}

function conhecimentoDoContexto(p: Preferencias | null, brand?: BrandProfile): ContextoMotor["conhecimento_founder"] {
  const c = conhecimentoPreenchido(p?.conhecimento_founder);
  if (!c) return null;
  // Rodada 10 (Forja): a objeção vira tema sem o nome do concorrente ("se é melhor que os concorrentes como Samsung").
  const nomes = nomesConcorrentes({ marca: brand?.nome, ficha: p?.contexto_empresa?.entendimento.ficha, pesquisa: p?.pesquisa_mercado, urls: p?.concorrentes });
  return {
    problema_cliente: c.problema_cliente ?? null,
    objecao_cliente: c.objecao_cliente ? semConcorrentes(c.objecao_cliente, nomes) : null,
    diferencial: c.diferencial ?? null,
    crenca_contraria: c.crenca_contraria ?? null,
    historia: c.historia ?? null,
    caso_com_numero: c.caso_com_numero ?? null,
  };
}

/**
 * Objeto CONTEXTO do motor (Parte 2 da spec). Só com o brand já funciona: campos sem dado ficam vazios ou null.
 * Nunca inventa horário nem métrica: insights e benchmarks saem como "nao_disponivel".
 */
/** Mesmo site, com ou sem www e barra no fim. */
function mesmoSite(a: string, b: string): boolean {
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return u;
    }
  };
  return host(a) === host(b);
}

/**
 * A voz e os fatos da founder abrem o CONTEXTO (o modelo lê de cima para baixo e o que vem primeiro pesa mais): memória,
 * estilo, respostas, founder, regras e aprovados; depois a empresa, o nicho e as referências.
 */
const PRIMEIRO_NO_CONTEXTO = ["memoria_founder", "estilo_founder", "conhecimento_founder", "founder", "regras_do_founder", "exemplos_aprovados", "publico_alvo", "perfil_alvo", "objetivos", "objetivo_da_pessoa", "voz_regional"] as const;

function vozPrimeiro(ctx: ContextoMotor): ContextoMotor {
  const out: Record<string, unknown> = {};
  for (const k of PRIMEIRO_NO_CONTEXTO) if (k in ctx) out[k] = ctx[k];
  for (const [k, v] of Object.entries(ctx)) if (!(k in out)) out[k] = v;
  return out as unknown as ContextoMotor;
}

/** Mapa compacto já montado, por nicho e persona (a mesma conta gera várias pautas no mesmo processo). */
const mapasProntos = new Map<string, MapaNichoMotor>();

/** Pedido de assunto do momento: notícias escolhidas no onboarding, ou tendência, notícia ou data no objetivo escrito. */
export function pedeAssuntoDoMomento(p: Partial<Pick<Preferencias, "noticias" | "objetivo_livre">> | null | undefined): boolean {
  if ((p?.noticias ?? []).length) return true;
  const t = (p?.objetivo_livre ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /\b(tendencias?|em alta|noticias?|datas? comemorativas?|data especial|sazonal|do momento)\b/.test(t);
}

/** O mapa do nicho, só com o conhecimento ligado e nicho conhecido no mapa; senão, nada (o CONTEXTO não muda). */
function mapaNichoDoContexto(nicho: string | null | undefined, publico: string | null, ligado?: boolean): Pick<ContextoMotor, "mapa_nicho"> {
  if (!(ligado ?? conhecimentoLigado())) return {};
  const mapa = mapaDoNicho(nicho);
  if (!mapa) return {};
  const chave = `${mapa.nicho}|${personaDoPublico(mapa, publico).nome}`;
  let pronto = mapasProntos.get(chave);
  if (!pronto) {
    pronto = mapaNichoCompacto(mapa, publico, canone());
    mapasProntos.set(chave, pronto);
  }
  return { mapa_nicho: pronto };
}

export function montarContexto(brand: BrandProfile, preferencias?: Preferencias | null, extras: ExtrasContexto = {}): ContextoMotor {
  return vozPrimeiro(aplicarAuditoriaNoContexto(montarContextoBruto(brand, preferencias, extras), auditoriaDasPreferencias(preferencias)));
}

function montarContextoBruto(brand: BrandProfile, preferencias?: Preferencias | null, extras: ExtrasContexto = {}): ContextoMotor {
  return semExemploRepetido(montarContextoCompleto(brand, preferencias, extras));
}

const inicioDoTexto = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 60);

/**
 * A referência do nicho que repete o exemplo de um padrão forte (mesmo gancho) fica só com o nome, o modelo de gancho
 * e o número: o gancho, a estrutura e o porquê já estão em padroes_fortes (medição: os dois blocos repetiam o mesmo
 * exemplo e o CONTEXTO vai em cache em todas as chamadas da pauta).
 */
export function semExemploRepetido(ctx: ContextoMotor): ContextoMotor {
  const exemplos = new Set((ctx.padroes_fortes ?? []).flatMap((f) => (f.exemplo?.gancho ? [inicioDoTexto(f.exemplo.gancho)] : [])));
  if (!exemplos.size) return ctx;
  return {
    ...ctx,
    referencias_nicho: ctx.referencias_nicho.map((r) =>
      r.texto_gancho && exemplos.has(inicioDoTexto(r.texto_gancho)) ? { ...r, texto_gancho: "o mesmo exemplo de padroes_fortes", estrutura: [], por_que_funciona: "" } : r),
  };
}

function montarContextoCompleto(brand: BrandProfile, preferencias?: Preferencias | null, extras: ExtrasContexto = {}): ContextoMotor {
  const p = preferencias ?? null;
  const perfis = perfisDoContexto(p);
  const posts = new Map((extras.postsAnteriores ?? []).map((x) => [x.id, x]));
  const ds = desempenhoDosPosts(extras.resultados ?? [], extras.postsAnteriores ?? [], extras.calendarioAnterior ?? []);
  const insp = extras.inspiracoesExtraidas ?? {};
  return {
    perfil_alvo: p?.perfil_alvo ?? "empresa",
    ...(p?.contexto_empresa ? { contexto_confirmado: p.contexto_empresa } : {}),
    publico_alvo: p?.contexto_empresa?.entendimento.publico || p?.publico_alvo?.trim() || publicoAlvoDoSite(brand),
    conhecimento_founder: conhecimentoDoContexto(p, brand),
    empresa: {
      site_url: brand.url,
      site_extraido: siteExtraido(brand, !!extras.alternancia),
      arroba: {
        instagram: arrobaLimpo(brand.handles?.instagram),
        linkedin: arrobaLimpo(brand.handles?.linkedin),
        x: arrobaLimpo(brand.handles?.x),
      },
      brand_book_extraido: p?.brand_book_texto ? corte(p.brand_book_texto, LIMITE_TEXTO_LONGO) : null,
      instagram: instagramParaMotor(brand.instagram),
    },
    founder: {
      nome: p?.founder?.nome || perfis?.founder?.nome || "",
      arroba: p?.founder
        ? { instagram: arrobaLimpo(p.founder.instagram), linkedin: arrobaLimpo(p.founder.linkedin), x: arrobaLimpo(p.founder.x) }
        : { ...ARROBA_VAZIO },
      transcricao_audio: p?.founder?.transcricao_audio ? corte(p.founder.transcricao_audio, LIMITE_TEXTO_LONGO) : null,
      instagram: instagramParaMotor(extras.founderInstagram),
    },
    ...(perfis ? { perfis } : {}),
    // Rodada 10 (Forja): a ficha da marca e a imprensa do setor (contexto, nunca tema).
    ...((f) => (f ? { ficha_marca: f } : {}))(fichaMarcaParaContexto(p?.contexto_empresa?.entendimento.ficha)),
    ...(p?.pesquisa_mercado?.imprensa?.length ? { imprensa_do_setor: p.pesquisa_mercado.imprensa.slice(0, 6).map((t) => ({ tema: t.tema, quem: t.quem })) } : {}),
    // Rodada 10: a ficha fixa do founder (nome, ano de início, origem); o motor nunca contradiz.
    ...((f) => (f ? { ficha_founder: f } : {}))(fichaParaContexto(extras.ficha)),
    ...memoriaDoContexto(
      extras.memoria,
      itensRecentes(extras.memoria, extras.aprendizado?.memoria_recente),
      ehNichoDeSaude(p?.contexto_empresa?.entendimento.nicho ?? extras.nicho, `${textoDaMarca(brand)} ${p?.contexto_empresa?.entendimento.negocio ?? ""}`),
      ehNichoJuridico(p?.contexto_empresa?.entendimento.nicho ?? extras.nicho, textoDaMarca(brand)),
      {
        seguros: ehNichoSeguros(p?.contexto_empresa?.entendimento.nicho ?? extras.nicho, textoDaMarca(brand)),
        imobiliario: ehNichoImobiliario(p?.contexto_empresa?.entendimento.nicho ?? extras.nicho, textoDaMarca(brand)),
      },
      !!extras.alternancia,
    ),
    ...((e) => (e ? { estilos_escolhidos: e } : {}))(estilosParaContexto(p?.mockups)),
    // Rodada 14 (auditoria, achado 4): a biblioteca lida e vazia vira lista vazia (a conta existe e não tem foto); sem
    // biblioteca (visitante), o campo não vem. A escolha do viral que pede o rosto do founder depende disso.
    ...(extras.midias
      ? { midias_founder: extras.midias.map((m) => ({ ...m, descricao: corte(semTraco(m.descricao), 200), ideia_de_post: corte(semTraco(m.ideia_de_post), 140) })) }
      : {}),
    ...aprendizadoDoContexto(extras.aprendizado),
    nicho: nichoParaMotor(p?.contexto_empresa?.entendimento.nicho ?? extras.nicho),
    ...((c) => (c ? { conselho: c } : {}))(conselhoDaConta(brand, p, extras.nicho)),
    ...mapaNichoDoContexto(p?.contexto_empresa?.entendimento.nicho ?? extras.nicho, p?.contexto_empresa?.entendimento.publico || p?.publico_alvo?.trim() || null, extras.conhecimento),
    objetivos: p?.objetivos ?? [],
    objetivo_livre: p?.objetivo_livre?.trim() ? semTraco(p.objetivo_livre) : null,
    objetivo_da_pessoa: objetivoParaOMotor(objetivoDaPessoa({ objetivos: p?.objetivos, objetivo_livre: p?.objetivo_livre })),
    // Sem o acervo da conta (lido depois, no engine): a ficha, os materiais e as legendas do Instagram lido.
    voz_regional: vozRegionalParaOMotor(lerRegionalismo(fontesDaVoz(p, { empresa: brand.instagram, founder: extras.founderInstagram }))),
    tom_de_voz: p?.tom_de_voz ?? REGUAS_PADRAO,
    formatos_permitidos: p?.formatos_permitidos ?? [],
    frequencia_escolhida: p?.frequencia_escolhida ?? null,
    redes: extras.redes ?? redesDoMotor(brand, p),
    proibicoes: [...(p?.proibicoes ?? []), ...(p?.contexto_empresa?.materiais.flatMap(m => m.fatos.filter(f => f.campo === "proibicao").map(f => f.texto)) ?? [])],
    inspiracoes: (p?.inspiracoes ?? []).map((i) => ({ url: i.url, tipo: i.tipo, descricao_extraida: corte(insp[i.url] ?? "", 300) })),
    concorrencia: (p?.concorrentes ?? []).map((url) => ({
      url,
      descricao_extraida: corte(extras.concorrenciaExtraida?.[url] ?? "", 300),
      o_que_publica: corte(p?.pesquisa_mercado?.concorrentes.find((c) => mesmoSite(c.url, url))?.o_que_publica ?? "", 400),
    })),
    hoje: hojeEmSaoPaulo(),
    mercado_pesquisado: p?.pesquisa_mercado?.mercado ? semTraco(p.pesquisa_mercado.mercado) : null,
    pede_assunto_do_momento: pedeAssuntoDoMomento(p),
    quem_aparece: p?.quem_aparece ?? "automatico",
    em_alta_no_nicho: (p?.pesquisa_mercado?.em_alta ?? []).map((t) => ({
      tema: semTraco(t.tema),
      gancho: semTraco(t.gancho),
      por_que: semTraco(t.por_que),
      quem: semTraco(t.quem),
      url: t.url ?? null,
    })),
    virais_ao_vivo: (p?.pesquisa_mercado?.virais_ao_vivo ?? []).map((v) => ({
      gancho: semTraco(v.gancho),
      formato: v.formato,
      rede: v.rede,
      por_que: semTraco(v.por_que),
      quem: semTraco(v.quem),
      url: v.url ?? null,
    })),
    desempenho_proprio: desempenho(ds),
    aprendizados_calculados: calcularAprendizados(ds),
    insights_audiencia: { horarios_pico: null, fonte: "nao_disponivel" },
    ...((f) => (f.length ? { padroes_fortes: f } : {}))(
      // Sem a prova: o modelo não precisa dela e passava a imitar a referência (nomes, números).
      extras.referencias?.some((r) => r.forca) ? padroesFortes(extras.referencias as Parameters<typeof padroesFortes>[0], extras.nicho ?? "saas-b2b").map((f) => ({ ...f, prova: null })) : [],
    ),
    ...(extras.padroesVideo?.length
      ? {
          padroes_video: extras.padroesVideo.slice(0, 2).map((v) => ({
            id: v.id,
            nome: v.nome,
            tipo_gancho: v.tipo_gancho,
            comprovado: v.forca.comprovado,
            prova: provaDoVideo(v, extras.nicho ?? "saas-b2b") ?? null,
            exemplos: v.vivos.slice(0, 1).map((x) => ({
              gancho: corte(semTraco(x.texto_gancho), 200),
              estrutura: x.estrutura.slice(0, 6).map((e) => corte(semTraco(e), 120)),
              por_que: corte(semTraco(x.porque ?? ""), 240),
              numero: x.multiplo ? vezes(x.multiplo) : "",
            })),
          })),
        }
      : {}),
    referencias_nicho: referenciasDoNicho(extras.referencias, new Set((p?.mockups?.gostei ?? []).map((g) => g.padrao_id))),
    benchmarks_publicacao: { por_rede: {}, fonte: "nao_disponivel" },
    // Rodada 19: as notícias do onboarding e os fatos da pesquisa a cada lote (a pesquisa não liga o "assunto do momento":
    // pede_assunto_do_momento olha só o que a pessoa escolheu).
    noticias: [...(p?.noticias ?? []), ...fatosComoNoticias(p?.pesquisa_lote)].map((n) => ({ titulo: corte(n.titulo, 200), resumo: corte(n.resumo, 400), url: n.url, data: n.data })),
    historico_preferencias: historico(extras.decisoes ?? [], posts),
    quantidade_posts: extras.quantidade ?? 9,
  };
}

/** og:title + og:description (ou title + description) de um HTML. */
export function ogDoHtml(html: string): string {
  const $ = cheerio.load(html);
  const meta = (k: string) => $(`meta[property="${k}"]`).attr("content") || $(`meta[name="${k}"]`).attr("content") || "";
  const titulo = (meta("og:title") || $("title").first().text() || "").trim();
  const desc = (meta("og:description") || meta("description") || "").trim();
  return [titulo, desc].filter(Boolean).join(". ").replace(/\s+/g, " ").slice(0, 300);
}

/**
 * Lê as inspirações em paralelo pelo fetch seguro (bloqueia rede interna), no máximo 4 s cada.
 * Falha de qualquer uma vira descrição vazia; nunca derruba a análise.
 */
export async function extrairInspiracoes(insp: { url: string }[], timeoutMs = 4000): Promise<Record<string, string>> {
  const pares = await Promise.all(
    insp.slice(0, 3).map(async ({ url }) => {
      const ler = async (): Promise<readonly [string, string]> => {
        try {
          const { body } = await fetchLimited(normalizeUrl(url), { timeoutMs, maxBytes: 400_000 });
          return [url, ogDoHtml(body.toString("utf8"))] as const;
        } catch {
          return [url, ""] as const;
        }
      };
      // O DNS não obedece ao AbortController: um teto extra garante o prazo.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const teto = new Promise<readonly [string, string]>((r) => {
        timer = setTimeout(() => r([url, ""] as const), timeoutMs + 250);
      });
      const res = await Promise.race([ler(), teto]);
      clearTimeout(timer);
      return res;
    }),
  );
  return Object.fromEntries(pares);
}

/** Metadados DOM, nunca uma certificação visual ou prova de atributos do produto. */
export function fotosDoSiteParaContextoR20(fotos: FotoSiteMarca[]): FotoSiteMarca[] {
 return fotos.filter(f => f.natureza === "nao_rotulada" && (!decisoesBrunoR21Ligada() || (f.verificacao?.disponivel && f.descricao_visual?.classe === "foto" && !f.descricao_visual.borrada))).slice(0, 24).map(f => ({ ...f,
  alt: corte(f.alt, 180), legenda: corte(f.legenda, 180), contexto: corte(f.contexto, 240), evidencia: corte(f.evidencia, 160),
 }));
}
