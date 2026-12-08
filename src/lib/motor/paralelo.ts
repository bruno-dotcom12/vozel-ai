// Geração do lote em paralelo: uma chamada por post e uma para o resto (roteiros, calendário, contexto inferido,
// aprendizados, benchmark), todas com o mesmo sistema e o mesmo CONTEXTO em cache de prompt. Cada post sai assim que
// a chamada dele termina. Para os posts não repetirem tese, o código monta antes a pauta de cada um (trilho, rede,
// objetivo, formato preferido, itens da memória e tema em alta, sem repetir item entre posts) e conta a cada chamada
// do que tratam as outras. No fim, tudo vira o mesmo JSON de saída da chamada única, e o resto do motor não muda.
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";
import type { EventoDoMotor } from "./contrato";
import type { FormatoMotor } from "./constantes";
import type { ContextoMotor } from "./contexto";
import type { EscolhasMockups } from "@/lib/mockups/contrato";
import { aberturasPreferidas, formatosPelasEscolhas, formatosRecusados } from "@/lib/mockups/escolhas";
import { postMotorSchema, type OrigemDoPost } from "./saida";
import { padraoDeCadaPost, rotuloCompartilhar, rotuloSalvar, type PadraoForte } from "@/lib/radar/motor";
import { EXPRESSOES } from "@/lib/aprendizado/tiques";
import { DESCRICAO_LEITOR, leitorDoPost, publicoEhDono, publicoEhEmpresa, redeDeVideoDoLeitor, redeDoLeitor, type Leitor } from "./leitor";
import { redesDeVideo, type RedeVideo } from "./roteiros-locais";
import { DESCRICAO_TIPO, tiposDoLote, type TipoPauta } from "./rotacao";
import { arquetiposDoLote, arquetiposPermitidos, dadosDaVaga, DESCRICAO_ARQUETIPO } from "./arquetipos";
import { blocoDaForma, escolherFormas, formaPorId, formatoDaForma, FORMAS_EM_SERIE } from "./formas";
import { casoRealDaMarca } from "./marca-voz";
import type { EstiloVisual } from "@/lib/imagem/estilo";
import type { Arquetipo } from "@/lib/qualidade/avaliador/tipos";
import { nomeDaFormula } from "@/lib/qualidade/repeticao";
import { corteDaMemoria, fontesDoLote as rodizioDeFontes, linhaDaPrevencao, materialDasFontes, type FonteDaVaga, type HistoricoDaAlternancia } from "./alternancia";
import {
  ehViralDeLista,
  escolherComMotivo,
  escolherOrigensDeVideo,
  formatoMotorDoViral,
  viralOrigemDe,
  type CandidatoOrigem,
  type MaterialDoLote,
  type OpcoesEscolha,
  type ViraisDoLote,
} from "@/lib/radar/origem";
import { FUNIL_SEM_LEITURA, semViralDaVaga, type SemViral } from "@/lib/radar/sem-viral";
import type { LayoutCapa } from "@/lib/radar/analise-contrato";
import type { LaminaDna } from "@/lib/radar/dna-contrato";
import type { TemplateId } from "@/lib/types";
import { MAX_PALAVRAS_TWEET_DO_FIO, MAX_FRASES_GANCHO_ESTRATEGIA, MAX_FRASES_GANCHO_ROTEIRO_ESTRATEGIA, MAX_FRASES_PRIMEIRO_TWEET, MAX_PALAVRAS_GANCHO_ESTRATEGIA, MAX_PALAVRAS_GANCHO_RESERVA, MAX_PALAVRAS_GANCHO_ROTEIRO_ESTRATEGIA, MAX_PALAVRAS_TWEET_RESERVA, salvarPedeItem, tetoDoGanchoPeloDna, tetoDoTweet } from "./regua";
import { FAIXA_NORMAL_CARROSSEL, FAIXA_NORMAL_ROTEIRO, faixaDeLaminas, MAX_LAMINAS_BASTIDOR, receitaCurta, TETO_LAMINAS_CARROSSEL, TETO_MOMENTOS_ROTEIRO } from "./laminas";
import type { EstrategiaVaga } from "./estrategista";
import { REGRA_DA_ACAO, REGRA_DA_CAUSA, REGRA_DA_FLUIDEZ, REGRA_DA_LAMINA, REGRA_DO_POST, REGRA_DO_TITULO, REGRA_UMA_HISTORIA } from "./regua";
import { notasR19Ligada } from "./notas-r19";
import { linhaDaDor, linhaDosPersonagens, regraDoGanchoDireto, regraDoPapel, rotuloDosTermos, trocar } from "./notas-r19-texto";
import { DESCRICAO_CONVITE, instrucaoDaChamada, type PlanoDaPauta } from "./chamadas";
import { comMemoriaDoRoteiro, CONECTIVO_NA_FALA, faixaDeDuracao, faixaDosRoteirosJuntos, INSTRUCAO_SEM_CAPTACAO, LINHA_HISTORIA_FUNDA, MAX_PALAVRAS_CAUSA, MAX_PALAVRAS_FALA, REGRAS_FALA_ROTEIRO, type DuracaoVideo } from "./roteiro-regras";
import type { TipoChamada } from "./constantes";
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import { formatoDaRegra, linhasDosPrincipiosDaPeca } from "@/lib/regras-motor/principios";
import { escolhidasDosRoteiros, regrasDoItem } from "@/lib/regras-motor/repertorio";
import { linhasDasFalasDaVaga, type FalaDoMotor } from "./falas";

/** A conta para o desempate estável dos virais (o site; sem site, o nome do founder). */
const contaDoLote = (ctx: ContextoMotor) => ctx.empresa?.site_url?.trim() || ctx.founder?.nome?.trim() || undefined;

export interface PautaPost {
  indice: number;
  post_id: string;
  trilho: "founder" | "empresa";
  /** Rodada 10: quem lê o post, decidido antes de escrever; a rede e a chamada final saem dele. */
  leitor?: Leitor;
  /** 3ª volta da R10: o cliente final da marca é dono de negócio pequeno (publicoEhDono). */
  publico_dono?: boolean;
  /** 3ª volta da R10: o post não tem foto real reservada; o texto não aponta para a imagem. */
  sem_foto_real?: boolean;
  /** A rede do leitor (redeDoLeitor). O modelo não troca: gerarLoteParalelo devolve esta. */
  rede: string;
  /** Rodada 10: o tipo do post na rotação da marca (caso, tutorial, opinião, bastidor, prova). */
  tipo_pauta?: TipoPauta;
  /** Rodada 15B: o arquétipo do post (história, número, erro comum, confronto), em rotação por marca (motor/arquetipos.ts). */
  arquetipo?: Arquetipo;
  /**
   * Rodada 15B (ciclo): os arquétipos que o estrategista pode tentar nos ganchos da vaga, o da rotação primeiro; pelos
   * dados da marca inteira (o estrategista escolhe a memória da vaga).
   */
  arquetipos_possiveis?: Arquetipo[];
  /** Rodada 15C, Fase 3: a forma aprovada pelo Bruno que o post segue (id de data/referencias-bruno/formas-aprovadas.json). */
  forma?: string;
  /**
   * Rodada 19 (ALTERNANCIA=1): de onde vem a ideia deste post (vivência, post do perfil que rendeu, notícia, crença
   * contrária, viral do radar), em rodízio dentro do lote e entre lotes (motor/alternancia.ts). O estrategista pode trocar.
   */
  fonte_ideia?: FonteDaVaga;
  /** Rodada 19, Onda 2b (ALTERNANCIA=1): o pedido do post leva a prevenção de fala e pensamento inventados (alternancia.ts, LINHA_DA_PREVENCAO). */
  prevencao?: true;
  /** Rodada 19, Onda 2b (ALTERNANCIA=1): as falas reais do founder que o estrategista ligou ao caso desta vaga; o pedido do post as lista como as únicas que podem ir entre aspas. */
  falas?: FalaDoMotor[];
  /**
   * Rodada 19, Onda 2 (ALTERNANCIA=1, regras como repertório): ids das regras do motor que o estrategista escolheu para esta vaga. O
   * pedido e as reescritas só levam estas (mais as marcadas "sempre"). Ausente: todas, como sempre foi. Vazio: nenhuma do repertório.
   */
  regras_escolhidas?: string[];
  /**
   * Rodada 10: o primeiro post pede o kit uma vez: "kit" (sem memória nem foto real: 3 fotos e 1 número) ou "fotos"
   * (memória cheia, mas nenhuma foto real na conta: decisão do Bruno, pedir em vez de inventar).
   */
  pedir_kit?: "kit" | "fotos";
  /**
   * Rodada 10: de onde sai o assunto deste post, repartido no código para os posts escritos em paralelo não caírem
   * todos no mesmo tema (a objeção dominou a 1ª pauta da Apple): item da memória, tema em alta, um item do conhecimento
   * do founder ou um produto ou prova do site, cada um em um post só.
   */
  foco?: string;
  /**
   * Rodada 10, segunda volta: id do item da memória com caso e número reservado a este post (banca: o caso com número
   * virou lista genérica nos 6 pares perdidos). O caso é o centro; a lista nasce dele.
   */
  caso_com_numero?: string;
  /** Rodada 10: a ficha do founder está incompleta; este post (o primeiro do founder) pede o que falta. */
  pedir_ficha?: boolean;
  /** Rodada 10: assuntos esgotados e fórmulas bloqueadas da marca (iguais em todos os posts do lote). */
  evitar?: { assuntos: string[]; formulas: string[] };
  objetivo: string | null;
  formato_preferido: FormatoMotor;
  /** Itens da memória reservados: cada história (mesma chave) em um post só. `recente`: saiu numa das últimas pautas. */
  memoria: { id: string; texto: string; recente?: boolean }[];
  tema_em_alta: string | null;
  /** Foto de midias_founder reservada para este post (só nos formatos com capa), ou null. */
  midia?: { id: string; descricao: string } | null;
  /** Tipo de abertura que o founder marcou nos mockups ("Pergunta", "Número"...), ou null. */
  abertura_preferida?: string | null;
  /** Expressões do founder (estilo) que este post pode usar: repartidas para nenhuma se repetir no lote. */
  expressoes?: string[];
  /** Padrão viral deste post, o mais forte do nicho para o formato (padroes_fortes), ou null (o modelo escolhe). */
  padrao?: PadraoForte | null;
  /**
   * Post sem padrão comprovado do formato: o tipo de abertura comprovado no nicho em vídeos (padroes_video), para
   * inspirar o gancho sem mudar o formato do post.
   */
  abertura_comprovada?: { tipo_gancho: string; nome: string; prova: string | null } | null;
  /** O post fala com o cliente (quem compra), não com candidato a vaga, sócio ou parceiro. Pelo menos metade do lote. */
  fala_com_cliente?: boolean;
  /** O post precisa de um motivo concreto para salvar (checklist, passo a passo, dado da memória, modelo). */
  salvar_concreto?: boolean;
  /** O único post de vaga da pauta (contratar), no LinkedIn e dito como vaga. */
  vaga?: boolean;
  /** Rodada 9 (CONHECIMENTO_ENABLED): até 2 princípios do cânone escolhidos no código para este post (id e a frase). */
  principios?: { id: string; instrucao: string }[];
  /**
   * Rodada 13: o viral do radar de que este post nasce (mecanismo, esqueleto e capa dele, fatos do founder). O formato
   * do post é o dele. Ausente ou null: sem viral com receita que sirva (o post segue o motor de antes).
   */
  origem?: CandidatoOrigem | null;
  /** Rodada 19 (item 7): sem viral de origem, por que (a etapa em que o pool zerou para esta vaga). Só sem `origem`. */
  sem_viral?: SemViral;
  /** Rodada 13: o único post do lote que pode terminar a legenda em lista numerada. */
  pode_lista?: boolean;
  /**
   * Rodada 15: a estratégia da vaga, decidida pelo estrategista do lote (motor/estrategista.ts): objetivo, leitor, o que
   * ele sente, assunto, fatos, forma de origem, ganchos com nota, o que fica fora e a venda. Com ela, o pedido do post
   * leva a estratégia no lugar do tipo, do foco, do caso com número e do padrão. Ausente: a pauta de antes.
   */
  estrategia?: EstrategiaVaga;
  /** Rodada 15: a peça é um carrossel de prints (fio): um tweet por lâmina, a mesma pessoa (docs/rodada-15/contrato-fio.md). */
  fio?: boolean;
  /** Rodada 15 (plano de chamadas): o tipo de chamada deste post, do plano do founder (ou do recomendado). */
  chamada?: TipoChamada;
  /** A observação livre do founder sobre as chamadas (instrução dele), igual em todos os posts do lote. */
  observacao_chamadas?: string;
  /** Volta final: o que o founder manda no direct (o material descrito ou o produto). */
  oferta_direct?: PlanoDaPauta["oferta"];
  /** Rodada 16 (auditoria, M3): o conselho de classe da conta (ctx.conselho): a chamada do post não capta. */
  conselho?: string;
}

/** Objetivos que falam com quem compra (os outros falam com candidato ou investidor). */
const OBJETIVOS_CLIENTE = ["gerar_clientes", "lancar_produto", "autoridade_founder", "comunidade"];
/** Formatos que entregam bem um motivo concreto para salvar. */
const FORMATOS_PARA_SALVAR: FormatoMotor[] = ["carrossel", "dado_de_impacto", "estatico"];

/**
 * Mix obrigatório do lote (2ª banca cega): posts pares falam com a cliente, com um objetivo de cliente escolhido pelo
 * founder (sem nenhum, autoridade_founder). Vaga (contratar) no máximo 1 por pauta, só no LinkedIn e dita como vaga;
 * investidor no máximo 1. Os outros posts falam com a cliente ou mostram autoridade. Pelo menos 2 posts (1 em lote de
 * até 3) pedem um motivo concreto para salvar, de preferência carrossel.
 */
export function mixDoLote(
  objetivos: string[],
  formatos: FormatoMotor[],
  redes: string[] = ["linkedin", "instagram"],
): { objetivo: string | null; fala_com_cliente: boolean; salvar_concreto: boolean; vaga: boolean; rede?: string }[] {
  const n = formatos.length;
  const cliente = objetivos.filter((o) => OBJETIVOS_CLIENTE.includes(o));
  const paraCliente = cliente.length ? cliente : ["autoridade_founder"];
  const querVaga = objetivos.includes("contratar") && redes.includes("linkedin");
  const querInvestidor = objetivos.includes("atrair_investidor");
  let kc = 0;
  let vagaFeita = false;
  let investidorFeito = false;
  const base = formatos.map((_, i) => {
    let objetivo: string;
    let vaga = false;
    if (i % 2 === 1 && querVaga && !vagaFeita) {
      objetivo = "contratar";
      vaga = true;
      vagaFeita = true;
    } else if (i % 2 === 1 && querInvestidor && !investidorFeito) {
      objetivo = "atrair_investidor";
      investidorFeito = true;
    } else objetivo = paraCliente[kc++ % paraCliente.length];
    return {
      objetivo,
      fala_com_cliente: OBJETIVOS_CLIENTE.includes(objetivo),
      salvar_concreto: false,
      vaga,
      ...(vaga ? { rede: "linkedin" } : {}),
    };
  });
  const quantos = Math.min(n, n <= 3 ? 1 : 2);
  const ordem = formatos
    .map((f, i) => ({ i, peso: FORMATOS_PARA_SALVAR.indexOf(f) }))
    .filter((x) => x.peso >= 0 && !base[x.i].vaga)
    .sort((a, b) => a.peso - b.peso || a.i - b.i);
  for (const { i } of ordem.slice(0, quantos)) base[i].salvar_concreto = true;
  return base;
}

/** Formatos cuja arte leva foto (viram capa-gancho, citacao, dado-impacto e bastidor). */
const FORMATOS_COM_FOTO: FormatoMotor[] = ["carrossel", "citacao", "dado_de_impacto", "bastidor"];

/** Itens da memória sugeridos a cada post (o modelo escolhe um ou mais). */
const ITENS_POR_POST = 2;
/**
 * Ordem de formatos quando o founder não restringiu e o post não tem viral de origem: carrossel em boa parte, com
 * imagem única, número e bastidor. Rodada 13: o print de tweet saiu da rotação (notas 0 e 0 do Bruno); ele só nasce de
 * um viral de print do nicho.
 */
const FORMATOS_PADRAO: FormatoMotor[] = ["carrossel", "estatico", "citacao", "carrossel", "dado_de_impacto", "bastidor", "carrossel", "citacao", "estatico", "carrossel"];

/** Hash curto e estável de um texto (o ponto de partida da sequência de formatos de cada marca). */
const hashTexto = (t: string) => [...t].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** A arte que o pedido indica para cada formato (a banca viu "lista" em 11 de 12 pautas, com nota 4,5 no juiz). */
const ARTE_DO_FORMATO: Partial<Record<FormatoMotor, string>> = {
  estatico: "imagem única (template citacao com a frase mais forte do post, ou dado-impacto se o centro for um número das fontes); a lista para salvar vai na legenda, não na arte",
  citacao: "imagem única com a frase mais forte do post (template citacao); a lista para salvar vai na legenda",
  dado_de_impacto: "número em destaque (template dado-impacto) com um número das fontes",
  bastidor: `bastidor do founder: imagem única (1 lâmina, template bastidor, com a cena do founder) ou carrossel curto (até ${MAX_LAMINAS_BASTIDOR} lâminas, template capa-gancho); nunca carrossel longo`,
};

/** Número que sustenta um caso: duas casas ou mais, valor em reais, porcentagem ou número com unidade. */
const NUMERO_DE_CASO = /\d{2,}|R\$\s*\d|\d\s*%|\d+\s*(mil|reais|anos|meses|dias|horas|clientes|vezes|quilos|kg|semanas)\b/i;

const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Pauta de cada post do lote, montada em código a partir do CONTEXTO. */
/** O que a pauta usa do histórico da marca (Rodada 10). */
export interface HistoricoDaPauta {
  /** Tipos de pauta dos posts recentes da marca, o mais novo primeiro. */
  tipos_recentes?: string[];
  /** Rodada 15B: arquétipos dos posts recentes da marca, o mais novo primeiro. */
  arquetipos_recentes?: string[];
  /** Rodada 15B: estilos visuais dos posts recentes da marca, o mais novo primeiro (hoje só para o registro). */
  estilos_recentes?: EstiloVisual[];
  /** Assuntos que já saíram 2 vezes nos últimos 15 posts da marca. */
  assuntos_esgotados?: string[];
  /** Fórmulas (ids) usadas pela marca nos últimos 15 posts ou por outra marca nesta semana. */
  formulas_bloqueadas?: string[];
  /** A ficha do founder está sem ano ou sem origem: o primeiro post do founder pede (ITEM_FICHA). */
  ficha_incompleta?: boolean;
  /** Rodada 13: ids dos virais de origem dos últimos posts da marca (o lote novo evita repetir). */
  virais_recentes?: string[];
  /** Rodada 19: só existe com ALTERNANCIA=1 (o engine monta). Sem ele, a pauta é a de antes. */
  alternancia?: HistoricoDaAlternancia;
}

/** O trilho de cada post do lote: founder e empresa alternados quando o perfil é "ambos". */
const trilhosDoLote = (ctx: ContextoMotor, n: number): ("founder" | "empresa")[] =>
  Array.from({ length: n }, (_, i) => (ctx.perfil_alvo === "ambos" ? (i % 2 === 0 ? "founder" : "empresa") : ctx.perfil_alvo === "founder" ? "founder" : "empresa"));

/**
 * Rodada 13: as regras da escolha do viral de origem de cada post (material do founder, trilhos, formatos permitidos e
 * recusados, virais das últimas pautas, conta). A pauta e o casamento (src/lib/motor/casamento.ts) usam as mesmas.
 */
export function opcoesDeOrigem(ctx: ContextoMotor, quantidade: number, escolhas?: EscolhasMockups | null, historico: HistoricoDaPauta = {}): OpcoesEscolha {
  const n = Math.max(1, quantidade);
  const fotosReais = (ctx.midias_founder ?? []).filter((f) => !f.gerada_ia).length;
  const temNumero = (ctx.memoria_founder ?? []).some((it) => NUMERO_DE_CASO.test(it.texto)) || (ctx.empresa?.site_extraido?.provas ?? []).some((p) => /\d/.test(p));
  // Rodada 14: o que a conta tem para copiar um viral que exige prova (DNA `exige`); o que falta tira o viral e vira
  // pedido ao founder. A foto do founder criada com IA e aprovada por ele serve de rosto; prova (cliente, antes e
  // depois, print, produto) só com foto real. Auditoria (achado 4), decisão do Maestro: o viral que pede o rosto do
  // founder serve ao perfil só de empresa e à conta sem biblioteca (o visitante: midias_founder ausente), com pessoa
  // genérica de IA na imagem; ao perfil de founder com foto "Sou eu", com a foto real; ao perfil de founder sem foto, sai
  // da escolha e vira o pedido de foto. Pedido de material só para conta com perfil de founder.
  const midias = ctx.midias_founder ?? [];
  const reais = midias.filter((m) => !m.gerada_ia);
  const visitante = ctx.midias_founder === undefined;
  const temFounder = ctx.perfil_alvo === "founder" || ctx.perfil_alvo === "ambos";
  const tem: MaterialDoLote["tem"] = {
    "foto-founder": !temFounder || visitante || midias.some((m) => m.pessoas === "founder"),
    "foto-cliente": reais.some((m) => m.pessoas === "cliente" || m.serve_para.includes("prova_social")),
    "antes-depois-real": fotosReais >= 2,
    "print-real": reais.some((m) => /\b(print|captura de tela|conversa|mensagem|avalia[cç][aã]o|coment[aá]rio|depoimento)\b/i.test(m.descricao)),
    "produto-fisico": reais.some((m) => m.serve_para.includes("produto")),
    "video-founder": true,
  };
  return {
    material: { fotosReais, temNumero, bastidores: (ctx.memoria_founder ?? []).filter((it) => it.tipo === "historia" || it.tipo === "bastidor").length + fotosReais, tem, podePedir: temFounder && !visitante },
    trilhos: trilhosDoLote(ctx, n),
    permitidos: ctx.formatos_permitidos as FormatoMotor[],
    recusados: formatosRecusados(escolhas),
    recentes: historico.virais_recentes,
    conta: contaDoLote(ctx),
  };
}

/**
 * Revisão da R13: a segunda passada da pauta, depois do casamento. Os virais de cada vaga já estão escolhidos e o
 * assunto de cada vaga (itens da memória e foco) não muda; a pauta refaz o que depende do formato (fotos, "sem foto
 * real", bastidor, mix, tipo, padrão e a única lista).
 */
export interface PautaFixada {
  origens: (CandidatoOrigem | null | undefined)[];
  /** Rodada 19: por que a vaga ficou sem viral (a escolha do casamento ou do estrategista; sem ele, a causa de antes se perde). */
  semViral?: (SemViral | null | undefined)[];
  memoria: PautaPost["memoria"][];
  focos: (string | undefined)[];
  /** Rodada 15: o formato que o estrategista decidiu para a vaga sem viral do radar (com viral, manda o do viral). */
  formatos?: (FormatoMotor | undefined)[];
  /** Rodada 15B: o arquétipo que a pauta já tinha (fica quando a vaga ainda sustenta e não repete o anterior). */
  arquetipos?: (Arquetipo | undefined)[];
  /** Rodada 15C, Fase 3: a forma aprovada que o estrategista escolheu (fica quando serve ao formato e não repete). */
  formas?: (string | undefined)[];
}

export function pautaDoLote(
  ctx: ContextoMotor,
  quantidade: number,
  escolhas?: EscolhasMockups | null,
  historico: HistoricoDaPauta = {},
  virais?: ViraisDoLote | null,
  fixa?: PautaFixada,
): PautaPost[] {
  const n = Math.max(1, quantidade);
  const trilhos = trilhosDoLote(ctx, n);
  const redes = ctx.redes.length ? ctx.redes : ["instagram"];
  const permitidos = ctx.formatos_permitidos as FormatoMotor[];
  // Segunda volta da R10 (banca: 11 de 12 pautas saíram com a mesma mistura): a sequência de formatos começa num ponto
  // que depende da marca e de quantos posts ela já teve, então muda entre contas e entre pautas da mesma conta. O que
  // o founder permitiu e o que marcou nos mockups continuam mandando (Rodada 13: o print marcado nos mockups vira frase em
  // destaque; print de tweet só nasce de um viral de print).
  const inicio = (hashTexto(ctx.empresa?.site_url ?? "") + (historico.tipos_recentes?.length ?? 0)) % FORMATOS_PADRAO.length;
  const formatos = permitidos.length
    ? [...(permitidos.includes("carrossel") ? ["carrossel" as FormatoMotor] : []), ...permitidos.filter((f) => f !== "carrossel")]
    : formatosPelasEscolhas([...FORMATOS_PADRAO.slice(inicio), ...FORMATOS_PADRAO.slice(0, inicio)], escolhas).map((f): FormatoMotor => (f === "print_de_tweet" ? "citacao" : f));
  // Número em destaque só com número nas fontes; bastidor só com material do founder (história ou bastidor na memória)
  // ou foto real. Sem isso, imagem única.
  const temNumero = (ctx.memoria_founder ?? []).some((it) => NUMERO_DE_CASO.test(it.texto)) || (ctx.empresa?.site_extraido?.provas ?? []).some((p) => /\d/.test(p));
  const temBastidor = (ctx.memoria_founder ?? []).some((it) => it.tipo === "historia" || it.tipo === "bastidor") || (ctx.midias_founder ?? []).some((f) => !f.gerada_ia);
  // Rodada 13: o viral de origem de cada post (um por post, sem repetir, dentro do material do founder). O formato do
  // post é o do viral; sem viral que sirva, a rotação de sempre.
  // Rodada 19: cada vaga sem viral guarda por quê (a etapa em que o pool zerou), para o painel e para a prova.
  const escolha: { origens: (CandidatoOrigem | null)[]; semViral: (SemViral | null | undefined)[] } = fixa
    ? { origens: trilhos.map((_, i) => fixa.origens[i] ?? null), semViral: trilhos.map((_, i) => fixa.semViral?.[i]) }
    : virais
      ? escolherComMotivo(virais.posts, n, { ...opcoesDeOrigem(ctx, n, escolhas, historico), funil: virais.funil })
      : { origens: trilhos.map(() => null), semViral: trilhos.map(() => semViralDaVaga(FUNIL_SEM_LEITURA, { total: 0, usadosPorOutraVaga: 0, motivos: {} })) };
  const origens = escolha.origens;
  // Rodada 15C (decisão do Bruno, 05/10): imagem sempre na capa e com alta chance em toda lâmina; o "1 em 3" de
  // tipografia saiu. O viral só de texto continua servindo de forma (texto e estrutura); a imagem vem da cena da lâmina.
  const formatosBase = trilhos.map((trilho, i) => {
    const doViral = origens[i] ? formatoMotorDoViral(origens[i]!.viral) : undefined;
    if (doViral) return doViral;
    const daEstrategia = fixa?.formatos?.[i];
    if (daEstrategia) return daEstrategia;
    const formato = formatos[i % formatos.length];
    if (permitidos.includes(formato)) return formato;
    // Bastidor é primeira pessoa do founder: no trilho da empresa ou sem material do founder, vira estático.
    if (formato === "bastidor" && (trilho === "empresa" || !temBastidor)) return "estatico";
    if (formato === "dado_de_impacto" && !temNumero) return "estatico";
    return formato;
  });
  // Abertura que a pessoa marcou nos mockups: uma por post, em rodízio (sugestão; o padrão viral ainda escolhe a forma).
  const aberturas = aberturasPreferidas(escolhas);
  // Itens da memória na ordem do CONTEXTO (histórias não usadas primeiro, as das últimas pautas por último), repartidos
  // em rodadas por HISTÓRIA: cada post pega o melhor item do perfil dele de uma história que nenhum outro post pegou;
  // sem item do perfil, qualquer um que sobrou. Dois itens da mesma história (outras palavras) nunca vão a dois posts.
  const itens = ctx.memoria_founder ?? [];
  const historia = (it: (typeof itens)[number]) => it.historia ?? it.id;
  const donoDaHistoria = new Map<string, number>();
  const usados = new Set<string>();
  const memoria: PautaPost["memoria"][] = Array.from({ length: n }, (_, i) => (fixa ? [...(fixa.memoria[i] ?? [])] : []));
  const livrePara = (i: number, it: (typeof itens)[number]) => !usados.has(it.id) && (donoDaHistoria.get(historia(it)) ?? i) === i;
  // 3ª volta da R10: o post de bastidor escolhe primeiro e leva uma história ou um bastidor real da memória.
  const ordem = [...trilhos.keys()].sort((a, b) => Number(formatosBase[b] === "bastidor") - Number(formatosBase[a] === "bastidor"));
  for (let rodada = 0; rodada < (fixa ? 0 : ITENS_POR_POST); rodada++) {
    for (const i of ordem) {
      // Segunda rodada: outra história (o mesmo post não ganha dois itens da mesma história).
      const minhas = new Set(memoria[i].map((m) => historia(itens.find((it) => it.id === m.id)!)));
      const serve = (it: (typeof itens)[number]) => livrePara(i, it) && !minhas.has(historia(it));
      const doBastidor = (it: (typeof itens)[number]) => formatosBase[i] === "bastidor" && rodada === 0 && (it.tipo === "historia" || it.tipo === "bastidor");
      const livre = itens.find((it) => serve(it) && doBastidor(it)) ?? itens.find((it) => serve(it) && it.perfil === trilhos[i]) ?? itens.find(serve);
      if (!livre) continue;
      usados.add(livre.id);
      donoDaHistoria.set(historia(livre), i);
      memoria[i].push({ id: livre.id, texto: corte(livre.texto, corteDaMemoria(!!historico.alternancia, livre.tipo)), ...(livre.usada_em_pauta_recente ? { recente: true } : {}) });
    }
  }
  // Tema em alta: 1 post em lote de até 3, senão 2; nos últimos posts, para o primeiro sair do que o founder contou.
  const emAlta = ctx.em_alta_no_nicho ?? [];
  // Rodada 15C (decisão do Bruno): tema em alta deixa de ser cota; só com o pedido da marca (assunto temporário, R2).
  const nEmAlta = ctx.pede_assunto_do_momento && emAlta.length ? Math.min(emAlta.length, n <= 3 ? 1 : 2) : 0;
  // Fotos da biblioteca: cada uma reservada a um post com capa, sem repetir; as do founder vão para o trilho founder.
  const fotos = [...(ctx.midias_founder ?? [])];
  const midiaDoPost: PautaPost["midia"][] = Array.from({ length: n }, () => null);
  for (const doFounder of [true, false]) {
    for (let i = 0; i < n; i++) {
      if (midiaDoPost[i] || !FORMATOS_COM_FOTO.includes(formatosBase[i])) continue;
      if (doFounder && trilhos[i] !== "founder") continue;
      // Foto pessoal (lazer, viagem) só para post de bastidor.
      const bastidor = formatosBase[i] === "bastidor";
      // Foto criada com IA nunca vai para bastidor (ali vale a foto real).
      const k = fotos.findIndex((f) => (doFounder ? f.pessoas === "founder" : true) && (f.cena !== "pessoal" || bastidor) && !(f.gerada_ia && bastidor));
      if (k < 0) continue;
      const [f] = fotos.splice(k, 1);
      midiaDoPost[i] = { id: f.id, descricao: corte(f.descricao, 200) };
    }
  }
  // 3ª volta da R10 (banca: bastidor fraco): bastidor só com uma história ou um bastidor real da memória reservado ao
  // post, ou com foto real dele. Sem isso, o formato não sai: vira imagem única.
  const fotoReal = (i: number) => !!midiaDoPost[i] && !(ctx.midias_founder ?? []).find((f) => f.id === midiaDoPost[i]!.id)?.gerada_ia;
  const tipoDaMemoria = new Map(itens.map((it) => [it.id, it.tipo]));
  const formatosDoLote = formatosBase.map((f, i) =>
    f === "bastidor" && !origens[i] && !fotoReal(i) && !memoria[i].some((m) => ["historia", "bastidor"].includes(String(tipoDaMemoria.get(m.id)))) ? ("estatico" as FormatoMotor) : f);
  // Expressões do jeito do founder repartidas entre os posts: cada uma em um post só (as chamadas correm em paralelo e
  // não se veem; sem isso, a mesma muleta abre vários posts do lote).
  const estilo = [...(ctx.estilo_founder?.founder?.palavras_que_usa ?? []), ...(ctx.estilo_founder?.empresa?.palavras_que_usa ?? [])];
  const expressoes: string[][] = Array.from({ length: n }, () => []);
  [...new Set(estilo)].slice(0, n * 2).forEach((e, k) => expressoes[k % n].push(e));
  const mix = mixDoLote(ctx.objetivos, formatosDoLote, redes);
  // Rodada 15C, Fase 3: a forma aprovada de cada post (a preferida do estrategista quando serve), sem repetir no lote.
  // Rodada 10: o leitor de cada post e a rede dele (fim do rodízio redes[i % redes.length]).
  const publicoEmpresa = publicoEhEmpresa(ctx.nicho, ctx.publico_alvo);
  const publicoDono = publicoEhDono(ctx.publico_alvo);
  const leitores = mix.map((m) => leitorDoPost(m, publicoEmpresa));
  // Rodada 10: tipo de cada post em rotação; caso, bastidor e prova só com item da memória ou foto real reservada.
  // Rodada 15 (feedback do Bruno, "ninguém liga pro seu fechamento de caixa"): o item com número não força mais o tipo
  // "caso" nem vira o centro do post; ele fica disponível e a história decide (com o estrategista, ele decide).
  const tipoDoItem = new Map((ctx.memoria_founder ?? []).map((it) => [it.id, it.tipo]));
  const casoComNumero = memoria.map((ms) => ms.find((m) => NUMERO_DE_CASO.test(m.texto) && ["historia", "cliente", "prova", "dado"].includes(String(tipoDoItem.get(m.id))))?.id);
  const tipos = tiposDoLote(trilhos.map((_, i) => memoria[i].length > 0 || fotoReal(i)), historico.tipos_recentes);
  // Rodada 15B: o arquétipo de cada post em rotação (sem repetir o anterior nem o último da marca). História só com caso
  // reservado ao post; número só com número real (no item reservado ou nas provas e no caso com número da marca).
  // Onda 3: caso e número real da marca inteira pelas fontes (casoRealDaMarca, do Ocre: memória, respostas, provas).
  const casoDaMarca = casoRealDaMarca({ memoria: ctx.memoria_founder, conhecimento: { historia: ctx.conhecimento_founder?.historia ?? undefined, caso_com_numero: ctx.conhecimento_founder?.caso_com_numero ?? undefined }, provasDoSite: ctx.empresa?.site_extraido?.provas });
  const numeroNasFontes = casoDaMarca.numero;
  const naoVagas = trilhos.map((_, i) => i).filter((i) => !mix[i].vaga);
  const arquetiposLote = arquetiposDoLote(
    naoVagas.map((i) => dadosDaVaga(memoria[i].map((m) => ({ tipo: tipoDoItem.get(m.id), texto: m.texto })), numeroNasFontes)),
    historico.arquetipos_recentes,
    fixa?.arquetipos ? naoVagas.map((i) => fixa.arquetipos![i]) : [],
    `${ctx.empresa.site_url}|${ctx.founder.nome}|${ctx.publico_alvo}`,
  );
  const arquetipos = new Map(naoVagas.map((i, k) => [i, arquetiposLote[k]]));
  const daMarca = arquetiposPermitidos(casoDaMarca);
  const possiveis = (a: Arquetipo) => [a, ...daMarca.filter((x) => x !== a)];
  // Rodada 19 (ALTERNANCIA=1): as formas dos últimos posts da marca ficam por último, e cada vaga ganha a fonte da ideia.
  const alt = historico.alternancia;
  const formasDoLote = escolherFormas(trilhos.map((_, i) => ({ formato: formatoDaForma(formatosDoLote[i]), arquetipo: arquetipos.get(i), preferida: fixa?.formas?.[i] })), alt?.formas_recentes ?? []);
  const fontesDaVaga = new Map<number, FonteDaVaga | undefined>();
  if (alt) {
    const fontes = rodizioDeFontes(naoVagas.length, materialDasFontes(ctx, virais, alt.posts_que_renderam), alt.fontes_recentes, [], alt.refs_recentes ?? []);
    naoVagas.forEach((i, k) => fontesDaVaga.set(i, fontes[k]));
  }
  trilhos.forEach((_, i) => { if (mix[i].vaga) formasDoLote[i] = undefined; });
  // Sem nenhuma foto real na conta, o primeiro post pede uma vez: o kit inteiro (sem memória também) ou só as fotos.
  const semFotoReal = !(ctx.midias_founder ?? []).some((f) => !f.gerada_ia);
  const pedirKit: PautaPost["pedir_kit"] = semFotoReal ? ((ctx.memoria_founder ?? []).length ? "fotos" : "kit") : undefined;
  // Seleção antes de escrever: cada post leva o padrão mais forte do nicho para o formato dele, sem repetir.
  const padroes = padraoDeCadaPost(ctx.padroes_fortes ?? [], formatosDoLote);
  // Abertura comprovada em vídeos do nicho: vai para os posts que ficaram sem padrão comprovado do formato deles.
  const videoComprovado = (ctx.padroes_video ?? []).find((v) => v.comprovado) ?? null;
  // Rodada 13: no máximo 1 post do lote termina a legenda em lista numerada (8 de 11 posts terminavam na mesma lista):
  // o primeiro cujo viral salva por lista ou passos, ou, sem viral, o primeiro que pede motivo concreto para salvar.
  const querLista = (i: number) => (origens[i] ? ehViralDeLista(origens[i]!.viral) : mix[i].salvar_concreto);
  const comLista = trilhos.findIndex((_, i) => !mix[i].vaga && querLista(i));
  // Rodada 10: o assunto de cada post, repartido (cada fonte em um post só).
  const conhecimento = ctx.conhecimento_founder;
  const fontesDoLote = [
    ...(
      [
        ["problema_cliente", "o problema do cliente"],
        ["objecao_cliente", "a objeção do cliente"],
        ["diferencial", "o diferencial"],
        ["crenca_contraria", "a crença contrária do founder"],
        ["caso_com_numero", "o caso com número"],
        ["historia", "a história do founder"],
      ] as const
    ).filter(([k]) => conhecimento?.[k]?.trim()).map(([k, nome]) => `${nome}: "${corte(conhecimento![k]!.trim(), 160)}"`),
    ...(ctx.empresa?.site_extraido?.produtos ?? []).map((p) => `o produto ou serviço do site: "${corte(p, 120)}"`),
    ...(ctx.empresa?.site_extraido?.provas ?? []).map((p) => `a prova do site: "${corte(p, 120)}"`),
  ];
  let kFonte = 0;
  const focos = trilhos.map((_, i) => {
    if (fixa?.focos[i]) return fixa.focos[i]!;
    const kAlta = i - (n - nEmAlta);
    if (memoria[i].length) return `o item da memória reservado a este post (${memoria[i][0].id})`;
    if (kAlta >= 0) return `o tema em alta "${emAlta[kAlta].tema}", pelo ângulo desta empresa`;
    return fontesDoLote[kFonte++] ?? `um assunto do site ou dos pilares que nenhum outro post usa (post ${i + 1})`;
  });
  return trilhos.map((trilho, i) => {
    const formato = formatosDoLote[i];
    const k = i - (n - nEmAlta);
    return {
      indice: i,
      post_id: `p${i + 1}`,
      trilho,
      leitor: leitores[i],
      rede: redeDoLeitor(leitores[i], redes),
      ...(publicoDono ? { publico_dono: true } : {}),
      ...(fotoReal(i) ? {} : { sem_foto_real: true }),
      foco: focos[i],
      tipo_pauta: mix[i].vaga ? undefined : tipos[i],
      ...(ctx.conselho ? { conselho: ctx.conselho } : {}),
      ...(arquetipos.get(i) ? { arquetipo: arquetipos.get(i), arquetipos_possiveis: possiveis(arquetipos.get(i)!) } : {}),
      ...(formasDoLote[i] ? { forma: formasDoLote[i]!.id } : {}),
      ...(fontesDaVaga.get(i) ? { fonte_ideia: fontesDaVaga.get(i) } : {}),
      ...(alt && !mix[i].vaga ? { prevencao: true as const } : {}),
      ...(casoComNumero[i] && !mix[i].vaga ? { caso_com_numero: casoComNumero[i] } : {}),
      ...(historico.assuntos_esgotados?.length || historico.formulas_bloqueadas?.length
        ? { evitar: { assuntos: historico.assuntos_esgotados ?? [], formulas: historico.formulas_bloqueadas ?? [] } }
        : {}),
      ...(pedirKit && i === 0 ? { pedir_kit: pedirKit } : {}),
      ...(historico.ficha_incompleta && trilho === "founder" && trilhos.indexOf("founder") === i ? { pedir_ficha: true } : {}),
      objetivo: mix[i].objetivo,
      fala_com_cliente: mix[i].fala_com_cliente,
      vaga: mix[i].vaga,
      // Com viral de origem, o motivo de salvar é o dele (bloco VIRAL DE ORIGEM), não o "motivo concreto" genérico.
      salvar_concreto: origens[i] ? false : mix[i].salvar_concreto,
      ...(i === comLista ? { pode_lista: true } : {}),
      ...(origens[i] ? { origem: origens[i] } : escolha.semViral[i] ? { sem_viral: escolha.semViral[i]! } : {}),
      formato_preferido: formato,
      // O post de vaga fala só da vaga: sem as histórias de clientes, que ficam para os outros posts.
      memoria: mix[i].vaga ? [] : memoria[i],
      tema_em_alta: k >= 0 ? emAlta[k].tema : null,
      midia: midiaDoPost[i],
      abertura_preferida: aberturas.length ? aberturas[i % aberturas.length] : null,
      expressoes: expressoes[i],
      // O padrão genérico e a abertura dos vídeos só no post sem viral de origem (o viral já dá a forma).
      padrao: origens[i] ? null : padroes[i],
      abertura_comprovada:
        videoComprovado && !origens[i] && !padroes[i]?.comprovado
          ? { tipo_gancho: videoComprovado.tipo_gancho, nome: videoComprovado.nome, prova: videoComprovado.prova }
          : null,
    };
  });
}

// Faixa de duração dos vídeos (Rodada 8); na Rodada 16 a história ganhou faixa própria (motor/roteiro-regras.ts).
export { DURACOES_VIDEO, faixaDeDuracao, type DuracaoVideo } from "./roteiro-regras";

/** Pauta de um roteiro de vídeo: os itens da memória reservados a ele (nenhum post usa a mesma história). */
export interface PautaRoteiro {
  indice: number;
  /** Rodada 10: quem assiste e a rede do vídeo, decididos antes de escrever (o modelo não troca a rede). */
  leitor?: Leitor;
  rede?: RedeVideo;
  memoria: { id: string; texto: string; recente?: boolean }[];
  /** Rodada 9: até 2 princípios do cânone para o vídeo (como no post). */
  principios?: { id: string; instrucao: string }[];
  /** Rodada 13: o Reels do radar de que este roteiro nasce (um por roteiro). */
  origem?: CandidatoOrigem | null;
  /** Rodada 15, volta 2: a estratégia do vídeo, decidida pelo estrategista do lote junto com os posts. */
  estrategia?: EstrategiaVaga;
  /** Rodada 15B (Lente): o arquétipo do vídeo, na rotação da marca depois dos posts do lote (motor/arquetipos.ts). */
  arquetipo?: Arquetipo;
  /** Rodada 19, Onda 2 (repertório): ids das regras do motor escolhidas para este vídeo (ausente: todas; vazio: nenhuma do repertório). */
  regras_escolhidas?: string[];
  /** Rodada 15B (Lente): a chamada do vídeo pelo plano de chamadas da pauta (motor/roteiro-regras.ts). */
  chamada?: TipoChamada;
  oferta_direct?: PlanoDaPauta["oferta"];
  /** Rodada 16 (Lente): nicho com conselho de classe (advocacia, saúde): a chamada do vídeo não capta. */
  sem_captacao?: boolean;
}

/** A linha dos princípios no pedido da peça (fora do cache) e o pedido de devolver o id em principio_aplicado. */
function linhaDosPrincipios(ps: { id: string; instrucao: string }[] | undefined): string[] {
  if (!ps?.length) return [];
  return [`- princípios para esta peça (escolhidos para ela; siga a instrução do que servir e ponha o id em "principio_aplicado"; se nenhum servir, "principio_aplicado": null): ${ps.map((x) => `${x.id}: ${x.instrucao}`).join(" | ")}`];
}

/**
 * Rodada 17 (Frente A): as regras que os pedidos leem além do que a pauta já traz. Os princípios aprovados do Bruno (as
 * ligadas, ou uma lista dada na prova curta) entram no pedido de cada peça pela etapa e pelo formato dela; sem regra
 * que sirva, o pedido é o de antes, byte a byte.
 */
export interface OpcoesDoPedido {
  regras?: readonly RegraMotor[];
  /** Rodada 19, Onda 2: ids escolhidos para os roteiros que o pedido escreve juntos (só o pedido do resto). Ausente: todas as regras. */
  escolhidas?: readonly string[];
}

/** principio_aplicado só vale se for um dos ids do pedido da peça; o resto vira null. */
export function principioDoPedido(id: unknown, ps: { id: string }[] | undefined): string | null {
  return typeof id === "string" && !!ps?.some((x) => x.id === id) ? id : null;
}

/**
 * Pauta dos roteiros (Rodada 8): cada vídeo leva itens da memória de histórias que nenhum post e nenhum outro vídeo
 * pegou, preferindo os do perfil do founder. Antes, a chamada única dos roteiros não sabia que história cada post
 * contaria, e em 2 de 5 pautas um roteiro saía por recontar a de um post e era escrito de novo, em série (17 s).
 */
export function pautaDosRoteiros(ctx: ContextoMotor, pauta: PautaPost[], quantos: number, videos: CandidatoOrigem[] = [], recentes: string[] = []): PautaRoteiro[] {
  const itens = ctx.memoria_founder ?? [];
  const historia = (it: (typeof itens)[number]) => it.historia ?? it.id;
  const porId = new Map(itens.map((it) => [it.id, it]));
  const tomadas = new Set(pauta.flatMap((p) => p.memoria.map((m) => porId.get(m.id)).filter(Boolean).map((it) => historia(it!))));
  // Rodada 10: o vídeo fala com a cliente (nunca com candidato a vaga): o leitor sai do público da marca.
  const leitor = leitorDoPost({}, publicoEhEmpresa(ctx.nicho, ctx.publico_alvo));
  const rede = redeDeVideoDoLeitor(leitor, redesDeVideo(ctx.redes ?? []));
  // Rodada 13: um Reels de origem por roteiro (sem repetir, evitando os das últimas pautas da conta).
  const origens = escolherOrigensDeVideo(videos, Math.max(0, quantos), { recentes, conta: contaDoLote(ctx) });
  const out: PautaRoteiro[] = Array.from({ length: Math.max(0, quantos) }, (_, indice) => ({ indice, leitor, rede, memoria: [], ...(origens[indice] ? { origem: origens[indice] } : {}) }));
  for (let rodada = 0; rodada < ITENS_POR_POST; rodada++) {
    for (const r of out) {
      const serve = (it: (typeof itens)[number]) => !tomadas.has(historia(it));
      const livre = itens.find((it) => serve(it) && it.perfil === "founder") ?? itens.find(serve);
      if (!livre) continue;
      tomadas.add(historia(livre));
      r.memoria.push({ id: livre.id, texto: corte(livre.texto, 400), ...(livre.usada_em_pauta_recente ? { recente: true } : {}) });
    }
  }
  // Rodada 15B (Lente): o arquétipo de cada vídeo, na mesma rotação dos posts: depois do último post do lote, sem
  // repetir o anterior; história só com caso reservado ao vídeo, número só com número real (o motor não inventa caso).
  const tipoDoItem = new Map(itens.map((it) => [it.id, it.tipo]));
  const numeroNasFontes = [...(ctx.empresa?.site_extraido?.provas ?? []), ctx.conhecimento_founder?.caso_com_numero ?? ""].some((t) => NUMERO_DE_CASO.test(t));
  const ultimoDoLote = [...pauta].reverse().find((p) => p.arquetipo)?.arquetipo;
  const arquetipos = arquetiposDoLote(out.map((r) => dadosDaVaga(r.memoria.map((m) => ({ tipo: tipoDoItem.get(m.id), texto: m.texto })), numeroNasFontes)), ultimoDoLote ? [ultimoDoLote] : []);
  // Auditoria da Fase 2 (M3): o conselho do contexto, o mesmo do estrategista, do pedido do post e do portão.
  return out.map((r, i) => ({ ...r, arquetipo: arquetipos[i], ...(ctx.conselho ? { sem_captacao: true } : {}) }));
}

const resumoDoRoteiro = (r: PautaRoteiro) =>
  r.estrategia
    ? `vídeo ${r.indice + 1}: sobre ${corte(r.estrategia.assunto, 140)}; gancho "${corte(r.estrategia.gancho, 100)}"`
    : `vídeo ${r.indice + 1}${r.memoria.length ? `: parte de ${r.memoria.map((m) => `"${corte(m.texto, 120)}"`).join(" ou ")}` : ""}`;

const REGRAS_ROTEIRO = `Siga as regras do sistema (seção 12). O vídeo não repete o assunto de nenhum post: parte de outro item da memória ou de outra fonte. Fala com a cliente (nunca de vaga ou de contratar). ${CONECTIVO_NA_FALA} Conta uma história que nenhum post do lote conta. Cada fala até ${MAX_PALAVRAS_FALA} palavras, e a chamada final também (só a fala da causa vai até ${MAX_PALAVRAS_CAUSA}): a duração vem de mais cenas, nunca de fala mais longa.`;

/** Pedido da chamada de um roteiro de vídeo: a pauta dele, a dos posts e a dos outros vídeos, e a duração. */
export function pedidoDoRoteiro(pauta: PautaPost[], roteiros: PautaRoteiro[], k: number, duracao?: DuracaoVideo | null, op: OpcoesDoPedido = {}): string {
  const r = roteiros[k];
  const outros = roteiros.filter((x) => x.indice !== k).map(resumoDoRoteiro);
  const n = pauta.length;
  return [
    "PEDIDO DESTA CHAMADA",
    `O lote tem ${n} post${n > 1 ? "s" : ""} e ${roteiros.length} roteiro${roteiros.length > 1 ? "s" : ""} de vídeo, escritos em chamadas separadas ao mesmo tempo. Nesta chamada, não escreva posts: escreva só o roteiro do vídeo ${k + 1}.`,
    `Os posts do lote: ${pauta.map(resumoDaPauta).join("; ")}. Não use os itens da memória deles nem reconte, com outras palavras, a história deles.`,
    ...(outros.length ? [`O outro vídeo: ${outros.join("; ")}. Escolha outra história, outro gancho e outras primeiras palavras.`] : []),
    REGRAS_ROTEIRO,
    ...(r.rede ? [`- rede: ${r.rede} (escolhida pelo leitor; não troque a rede)`] : []),
    ...(r.leitor
      ? [
          `- quem assiste: ${DESCRICAO_LEITOR[r.leitor].quem}. O vídeo inteiro serve a essa pessoa.`,
          ...(r.chamada ? [] : [`- chamada final: uma só, no fim do vídeo (em "chamada_final"), pedindo uma ação de quem assiste: ${DESCRICAO_LEITOR[r.leitor].chamada}.`]),
        ]
      : []),
    // Rodada 15B (Lente): o plano de chamadas manda também no vídeo; o arquétipo da rotação da marca dá a forma.
    ...(r.chamada
      ? [`- chamada final deste vídeo (o plano de chamadas do founder): ${instrucaoDaChamada(r.chamada, r.oferta_direct)}. Com as suas palavras, ligada ao que o vídeo contou, uma só, em "chamada_final"; nunca pedir para seguir, curtir ou "comenta aqui".`]
      : []),
    ...(r.sem_captacao ? [INSTRUCAO_SEM_CAPTACAO] : []),
    ...(r.arquetipo ? [`- arquétipo: ${DESCRICAO_ARQUETIPO[r.arquetipo]}. O gancho e a ordem das cenas seguem este arquétipo.`] : []),
    // Rodada 16 (Lente): a história contada até o fim e funda (depois da auditoria de cobertura), com os papéis das cenas
    // que o portão confere.
    ...(r.arquetipo === "historia" ? [LINHA_HISTORIA_FUNDA] : []),
    ...(pauta[0]?.evitar?.formulas.length ? [`- fórmulas bloqueadas nesta pauta (não use, nem parecida): ${pauta[0].evitar.formulas.map(nomeDaFormula).join(", ")}.`] : []),
    ...(r.estrategia ? blocoDaEstrategia(r.estrategia, "roteiro") : []),
    r.estrategia
      ? r.memoria.length
        ? `- os itens de memoria_founder desta estratégia (liste em memoria_usada o id que usar; o caso contado vem de um deles): ${r.memoria.map((m) => `${m.id}: "${m.texto}"`).join(" | ")}.`
        : "- sem item da memória nesta estratégia: os fatos acima e as outras fontes."
      : r.memoria.length
      ? `- parta de um destes itens de memoria_founder (liste em memoria_usada o id que usar): ${r.memoria.map((m) => `${m.id}: "${m.texto}"`).join(" | ")}. Ele é o centro do vídeo: conte o caso: quem, o que deu errado, o número ou o momento e o que mudou, sem acrescentar fato que o item não diz. Nada de "muita gente" no lugar dele.`
      : "- sem item da memória reservado para este vídeo: parta de conhecimento_founder ou das outras fontes, sem recontar as histórias dos posts.",
    ...(r.memoria.some((m) => m.recente) ? [`- ${r.memoria.filter((m) => m.recente).map((m) => m.id).join(", ")} já saiu numa das últimas pautas: só com um ângulo novo.`] : []),
    ...linhaDosPrincipios(r.principios),
    // Rodada 19, Onda 2: com o repertório, o vídeo leva só as regras que o estrategista escolheu para ele (sem escolha: todas).
    ...linhasDosPrincipiosDaPeca(regrasDoItem(op.regras, r.regras_escolhidas), "roteiro", formatoDaRegra("roteiro")),
    ...(r.origem ? blocoDaOrigem(r.origem, "roteiro", false, { ganchoDecidido: !!r.estrategia }) : []),
    `- ${faixaDeDuracao(duracao, r.arquetipo)}`,
    'Devolva só este JSON, sem nada fora dele: {"roteiros":[ um roteiro ]}.',
  ].join("\n");
}

function resumoDaPauta(p: PautaPost): string {
  const itens = p.memoria.map((m) => `"${corte(m.texto, 120)}"`).join(" ou ");
  if (p.estrategia) return `post ${p.indice + 1} (${p.trilho}, ${p.fio ? "carrossel de prints" : p.formato_preferido}): sobre ${corte(p.estrategia.assunto, 140)}; gancho "${corte(p.estrategia.gancho, 100)}"`;
  return `post ${p.indice + 1} (${p.trilho}, ${p.formato_preferido}${p.origem ? `, nasce de um viral de capa ${p.origem.viral.receita.capa.layout}` : ""}${p.padrao ? `, padrão "${p.padrao.nome}"` : ""}${p.tema_em_alta ? `, tema em alta "${p.tema_em_alta}"` : ""})${itens ? `: parte de ${itens}` : p.foco ? `: sobre ${corte(p.foco, 140)}` : ""}`;
}

/**
 * O que as checagens depois da escrita cobram, dito antes no pedido de cada post, para o post sair certo de primeira
 * (otimização da pauta: sem raciocínio antes da resposta, os 6 posts caíam na guarda de saúde e voltavam para
 * reescrita). Vai no pedido, fora do CONTEXTO em cache.
 */
export function lembretesDoPedido(op: { saude: boolean; juridico?: boolean; conselho?: string | null }): string {
  return [
    "ANTES DE ESCREVER, pense no gancho: três aberturas possíveis a partir do fato da founder deste post (a cena, a frase dela, o número dela), e fique com a que uma pessoa de fora entende lendo uma vez só, sem a legenda: sujeito e verbo, palavra do dia a dia. O gancho afirma; nunca abre hesitando (\"Talvez\", \"Pode ser que\", \"É provável que\", \"Você pode\", \"Muita gente acha\").",
    "ANTES DE DEVOLVER, leia o post em voz alta, como a founder falaria com um conhecido, e confira. O que falhar aqui volta para reescrita e atrasa a pauta:",
    // Rodada 16, texto claro (guia da Prisma, P8): a lista da fórmula levava o modelo a fugir do "mas" de qualquer jeito;
    // proíbe a fórmula, não a palavra.
    "- nenhum travessão (— ou –) e nenhuma frase que nega para afirmar (\"não é X, é Y\", \"X não é Y. É Z\", \"X, não Y\", \"mais do que X, é Y\"): o proibido é negar uma coisa só para afirmar outra. O \"mas\" e o \"só que\" que contam o que deu errado ou o que mudou são bem-vindos: é assim que a gente conta uma virada;",
    "- nenhuma lâmina nem parágrafo termina em frase de efeito, máxima ou lição (\"Aprendi que\", \"Foi aí que entendi\"): termine no fato, na cena ou no que a pessoa fez;",
    "- no máximo uma pergunta no fim de lâmina na peça inteira; a ponte é a história andando;",
    // Rodada 15: sai "frases curtas, até 20 palavras" (picotava o texto); entra a costura.
    "- frases que se entendem de uma vez e se ligam umas às outras como a gente fala, nunca fatos soltos em frases picotadas; sigla e nome de sistema nunca, jargão só explicado na mesma frase; uma chamada só, no fim;",
    "- quando o tom da marca é do dia a dia (\"você\", \"a gente\"), escreva \"pra\" e \"pro\" como se fala; \"para\" fica no tom formal;",
    `- nenhuma destas expressões: ${EXPRESSOES.map((e) => `"${e}"`).join(", ")}; nada de três adjetivos seguidos nem emojis em fila;`,
    "- nenhuma palavra de marketing no texto que o público lê: gancho, CTA, engajamento, trend, funcionalidade;",
    "- a dor ou a culpa da cliente nunca é argumento de venda (\"quanto mais sofre, mais compra\"): fale do que ela vive com respeito;",
    "- nada de [PREENCHER] no gancho nem em título.",
    // Rodada 16 (voz de IA, como princípio): quem age no texto é gente, e a explicação vira cena.
    "- quem age no texto é gente: nada de ideia abstrata fazendo ação de pessoa (a mudança chega, a confiança nasce, a solução aparece); diga quem fez o quê, onde, com verbo concreto; nada de método anunciado em etapas no lugar da cena;",
    ...(op.saude
      ? ["- é saúde: nenhuma promessa de resultado, nem sutil e nem negando o contrário. Fora: cura ou curar, garantia ou garantido, elimina, resolve (sintoma), melhora ou melhorou (a menopausa, o sono, o corpo), rápido, imediato, de vez, prazo de resultado (em X dias, em poucas semanas, semana a semana), tratamento (para o produto), trata, age ou ataca a causa, sentir a diferença, dinheiro de volta, \"comprovado\" ou \"evidência\" sem link. Conte o que a founder viu e o cuidado, sem dizer o que vai acontecer com o corpo de quem lê."]
      : []),
    ...(op.juridico
      ? ["- é advocacia (regras da OAB): nenhuma promessa de resultado de causa, êxito, indenização ou benefício (\"causa ganha\", \"você vai receber\", \"100% de sucesso\", \"nunca perdemos\"), e nada de preço, desconto ou consulta sem custo como atrativo. Rodada 16 (Provimento 205): nada de caso concreto de cliente nem resultado obtido, nada de valor ou forma de pagamento de honorário, nada de autopromoção ou comparação com colegas, \"especialista\" só com título, nada da estrutura do escritório nem de ostentação, e nada de oferecer resposta a caso individual. Conte a cena que o público vive e como funciona o direito; a sua história de carreira pode, sem cliente nem resultado. Informe o direito e como funciona o caminho."]
      : []),
    ...(op.conselho
      ? [`- ${chamadaSemCaptacao(op.conselho)}.`]
      : []),
  ].join("\n");
}

/** O que a saída precisa do viral de origem de um post ou roteiro (o código monta o viral_origem daqui). */
export function origemDaPauta(c: CandidatoOrigem): OrigemDoPost {
  const template = c.viral.formato === "video" ? undefined : templateDaOrigem(c);
  return {
    viral_origem: viralOrigemDe(c),
    padrao_id: c.viral.padrao_id,
    formato: formatoMotorDoViral(c.viral),
    gatilho_salvar: c.viral.gatilho_salvar,
    gatilho_compartilhar: c.viral.gatilho_compartilhar,
    ...(template ? { template } : {}),
  };
}

/** O roteiro_id que o código põe no roteiro com Reels de origem (o modelo não escreve; a saída casa por ele). */
export const idDoRoteiroDeOrigem = (indice: number) => `origem-v${indice + 1}`;

/** O template do app que segue cada formato de viral (imagem única: pelo desenho da capa, em templateDaOrigem). */
const TEMPLATE_DA_ORIGEM: Partial<Record<string, TemplateId>> = {
  carrossel: "capa-gancho",
  lista: "lista",
  "antes-depois": "antes-depois",
  "print-tweet": "print-x",
  citacao: "citacao",
  "dado-impacto": "dado-impacto",
  "bastidor-founder": "bastidor",
};
/**
 * O template da imagem única que preserva a capa do viral (revisão da R13: sem indicação, o modelo escolhia lista ou
 * antes e depois, que têm desenho próprio, e a capa do viral se perdia): print vira print, número gigante vira número
 * em destaque e o resto, a frase em destaque (todos seguem o desenho da capa na arte).
 */
const TEMPLATE_DA_IMAGEM_UNICA: Partial<Record<LayoutCapa, TemplateId>> = { print: "print-x", "numero-gigante": "dado-impacto" };
/** O template do post que nasce do viral: a lista longa vira carrossel (capa-gancho), não a lista de uma imagem só. */
export const templateDaOrigem = (c: CandidatoOrigem): TemplateId | undefined =>
  c.viral.formato === "lista" && formatoMotorDoViral(c.viral) === "carrossel"
    ? "capa-gancho"
    : c.viral.formato === "imagem-unica"
      ? (TEMPLATE_DA_IMAGEM_UNICA[c.viral.receita.capa.layout] ?? "citacao")
      : TEMPLATE_DA_ORIGEM[c.viral.formato];

/** O desenho da capa do viral em português, para o modelo escrever o texto que cabe nele. */
export const LAYOUT_EM_PALAVRAS: Record<LayoutCapa, string> = {
  "foto-cheia": "foto ocupa a capa toda, texto por cima",
  "foto-metade": "foto numa parte, texto na outra",
  "so-tipografia": "só o texto grande, sem foto",
  "numero-gigante": "um número enorme é o centro da capa",
  print: "print de tweet, conversa, comentário ou notificação",
  "pessoa-falando": "rosto de pessoa em destaque com o texto",
  colagem: "várias imagens ou recortes juntos",
  objeto: "um produto ou objeto em destaque, com pouco texto",
};

/** Palavras de um texto (para o teto do gancho). */
const contarPalavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** O viral do candidato como a régua de palavras lê (motor/regua.ts; o portão lê o mesmo do viral_origem). */
const viralDaRegua = (c: CandidatoOrigem) => ({ dna: c.dna ?? null, capa: c.viral.receita.capa, texto_gancho: c.viral.texto_gancho });

/**
 * Teto de palavras do gancho. Rodada 14 (auditoria, achado 5): com o DNA do viral, o tamanho do gancho do viral com
 * ~20% de folga (o mesmo teto do portão); sem DNA, as do gancho do viral + 2, entre 4 e 12 (régua do Bruno: gancho
 * curto). O teto vale enquanto a frase fica inteira; o gancho segue a construção do viral.
 */
export function tetoDoGancho(c: CandidatoOrigem): number {
  const doDna = tetoDoGanchoPeloDna(viralDaRegua(c));
  if (doDna) return doDna;
  const n = c.viral.receita.capa.palavras || contarPalavras(c.viral.texto_gancho);
  return Math.min(MAX_PALAVRAS_GANCHO_RESERVA, Math.max(4, n + 2));
}

const semAcentoBloco = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Rodada 14 (decisão do Bruno: "forma + construção do gancho do viral; assunto e palavras da empresa"): a construção
 * do gancho de um viral, lida pelo código: tamanho, pessoa gramatical, registro e com quem fala. O post repete a
 * construção com o assunto da empresa; as palavras do viral nunca vão para o post.
 */
export function construcaoDoGancho(t: string): string {
  const g = t.trim();
  const s = semAcentoBloco(g);
  const n = contarPalavras(g);
  const letras = g.replace(/[^\p{L}]/gu, "");
  const pessoa = /\b(eu|meu|minha|me|comigo|mim)\b/.test(s) || /^(?!(?:aqui|ali|daqui|dali|ai|lei|rei|frei)\b)\p{L}+(?:ei|i)\b/u.test(s)
    ? "primeira pessoa (eu, contando o que viveu)"
    : /\b(a gente|nos|nosso|nossa)\b/.test(s)
      ? "primeira pessoa do plural (a gente)"
      : /\b(voce|voces|seu|sua|seus|suas|te|vc)\b/.test(s)
        ? "fala direto com quem lê (você)"
        : "impessoal (sem eu nem você)";
  const registro = [
    /\?\s*$/.test(g) ? "pergunta direta" : null,
    /!/.test(g) ? "exclamação" : null,
    /\bne\b\??/.test(s) ? "informal, com \"né\"" : null,
    letras.length >= 8 && letras === letras.toUpperCase() ? "em caixa alta" : null,
    /["“”]/.test(g) ? "fala entre aspas" : null,
    /(\.\.\.|…|\(continua\))\s*$/.test(g) ? "frase cortada que puxa a próxima" : null,
    /\d/.test(g) ? "com número" : null,
    /,\s*(?:\p{L}+\s){0,4}\p{L}+\s*\?$/u.test(s) && /\bne\b/.test(s) ? "chama um alvo no fim" : null,
    /^(como|por que|o que|quando|quem)\b/.test(s) ? "abre com palavra de pergunta" : null,
  ].filter(Boolean);
  return `${n} palavras; ${pessoa}${registro.length ? `; ${registro.join(", ")}` : "; afirmação seca"}`;
}

/** A composição de uma lâmina do DNA em português (para o texto caber no desenho). */
const COMPOSICAO_EM_PALAVRAS: Record<string, string> = {
  "texto-sobre-foto": "texto por cima de uma foto",
  "foto-topo-texto-base": "foto em cima, texto embaixo",
  "texto-topo-foto-base": "texto em cima, foto embaixo",
  "foto-lado-texto": "foto de um lado, texto do outro",
  "so-texto": "só texto",
  cartao: "texto dentro de um cartão",
  "numero-gigante": "um número enorme",
  lista: "lista de itens",
  comparacao: "dois lados comparados",
  "print-post": "print de post de rede social",
  "print-conversa": "print de conversa ou mensagem",
  "ilustracao-com-texto": "ilustração com texto",
  grafico: "gráfico ou tabela",
  colagem: "várias imagens",
  "foto-sem-texto": "só a foto, sem texto",
  citacao: "frase entre aspas",
};

/**
 * Uma lâmina do DNA vira uma linha do pedido: função, desenho, quanto texto o viral tem, grifo e imagem. Rodada 15
 * (feedback do Bruno: "os textos não se batem"): o número de palavras do viral é a densidade dele, para ler o ritmo, e
 * teto só na capa; nas outras lâminas a história manda (nunca espremer a frase para caber num número).
 */
function laminaDoDna(l: LaminaDna, funcaoReceita: string | undefined): string {
  const t = l.texto;
  const orcamento = t.palavras_titulo || t.palavras_corpo
    ? l.n === 1
      ? `título até ${Math.max(1, t.palavras_titulo)} palavras${t.palavras_corpo ? `, texto até ${t.palavras_corpo}` : ", sem texto pequeno"}`
      : `no viral, ~${t.palavras_titulo + t.palavras_corpo} palavras`
    : "sem texto (a imagem conta)";
  const grifo = t.grifo !== "nenhum" && t.onde_grifo ? `; grifo (${t.grifo}) em ${t.onde_grifo}` : "";
  const imagem = l.imagem.tipo !== "nenhuma" ? `; imagem: ${l.imagem.tipo}${l.imagem.quem !== "ninguem" ? ` (${l.imagem.quem === "criador" ? "quem fala" : l.imagem.quem})` : ""}` : "";
  return `${funcaoReceita || l.funcao} [${COMPOSICAO_EM_PALAVRAS[l.composicao] ?? l.composicao}; ${orcamento}${grifo}${imagem}]`;
}

/** A ponte da receita só vai quando não é pergunta: pergunta em toda lâmina é a marca de IA nº 1 da r13. */
const ponteQueServe = (ponte: string | undefined) => (ponte && !/pergunt|\?/.test(semAcentoBloco(ponte)) ? ponte : "");

/** Isca de engajamento no convite do viral ("comenta SIM", "marca 3 amigos"): o motor não herda. */
const ISCA = /\b(comenta (?:sim|eu quero|quero)|digite (?:sim|eu quero)|marca (?:3|tres) amigos|da (?:dois|2) toques|curte se)\b/;

/** O que se repete entre o principal e os apoios (abertura, capa, número de lâminas), pelo código. */
function padraoComum(c: CandidatoOrigem): string | null {
  const todos = [c, ...(c.apoios ?? [])];
  if (todos.length < 2) return null;
  const v = c.viral;
  const mesmaAbertura = todos.filter((x) => !!v.tipo_gancho && x.viral.tipo_gancho === v.tipo_gancho).length;
  const mesmaCapa = todos.filter((x) => x.viral.receita.capa.layout === v.receita.capa.layout).length;
  const laminas = todos.map((x) => x.viral.receita.laminas.length);
  return [
    mesmaAbertura >= 2 ? `${mesmaAbertura} de ${todos.length} abrem do mesmo jeito` : null,
    mesmaCapa >= 2 ? `${mesmaCapa} de ${todos.length} têm a mesma capa (${LAYOUT_EM_PALAVRAS[v.receita.capa.layout]})` : null,
    `de ${Math.min(...laminas)} a ${Math.max(...laminas)} ${v.formato === "video" ? "momentos" : "lâminas"}`,
  ].filter(Boolean).join("; ");
}

/** Opções do bloco: o template e o trilho do post (o print de tweet tem registro próprio). */
export interface OpcoesBloco {
  template?: TemplateId;
  trilho?: "founder" | "empresa";
  /** Rodada 15: o print vira carrossel de prints (fio). */
  fio?: boolean;
  /** Rodada 15: o gancho já foi escolhido pelo estrategista (o teto e a construção do viral só ajustam). */
  ganchoDecidido?: boolean;
}

/**
 * Rodada 15 (pedido do Bruno: "um carrossel de print tweet explicando a história"): o fio. Um tweet por lâmina, a
 * mesma pessoa, a lâmina 1 com uma linha que abre o mistério, cada tweet puxa o próximo, a resposta só no fim; os
 * tweets variam de tamanho como num fio de verdade; até metade leva imagem anexada (cena), nunca a primeira.
 * Contrato com a arte: docs/rodada-15/contrato-fio.md.
 */
export function blocoDoFio(trilho: "founder" | "empresa" = "founder"): string {
  const bloco = `- é um CARROSSEL DE PRINTS (fio): "formato" print_de_tweet, "template" print-x e "slides_ou_arte" com 3 a ${TETO_LAMINAS_CARROSSEL} lâminas, cada uma um tweet de quem assina (${trilho === "empresa" ? "a marca, em \"a gente\"" : "o founder, na primeira pessoa dele"}): "titulo" vazio e o tweet em "texto". A lâmina 1 é UMA linha só que abre o mistério (o gancho), sem entregar a resposta. Cada tweet seguinte conta um pedaço da história, na voz da pessoa, como ela digitaria no celular, e termina puxando o próximo (um fato que abre uma lacuna, o próximo acontecimento); a dor volta no meio; a resposta do mistério só no fim; o último tweet fecha a história com a chamada, natural. Varie o tamanho como num fio de verdade (tweet curto e seco, tweet um pouco mais longo), sempre até 2 frases curtas (~25 palavras); o resto da história vai para a legenda. Em até metade das lâminas (nunca na 1), o tweet pode levar uma imagem anexada: escreva em "cena", em inglês, a cena dela (objeto, lugar, mãos ou gente anônima com rosto natural); nunca o founder, cliente real, prova ou resultado. Use {"tipo":"grifo","trecho":"..."} no ponto mais forte de 1 ou 2 tweets. A legenda abre a mesma história por outra porta (um bastidor, um detalhe), curta, sem hashtag.`;
  // Rodada 19, Onda 5 (NOTAS_R19=1): o teto de cada tweet é 24 palavras, contado (a arte mede o fio inteiro e a letra depende do maior tweet).
  return notasR19Ligada() ? trocar(bloco, "(~25 palavras)", `(no máximo ${MAX_PALAVRAS_TWEET_DO_FIO} palavras por tweet)`) : bloco;
}

/**
 * Rodada 13: o bloco VIRAL DE ORIGEM do pedido de um post ou roteiro. Rodada 14 ("o motor que clona o viral e fala como
 * gente"): além do mecanismo, a CONSTRUÇÃO do gancho do viral (tamanho, pessoa, registro, com quem fala) e o molde com
 * lacunas que o post preenche com os fatos da empresa; por lâmina, a composição e o orçamento de palavras do DNA (o
 * texto cabe no desenho do viral); o padrão comum com os virais de apoio; no Reels, a leitura do vídeo (transcrição, 3
 * primeiros segundos, cena, cortes, viradas, duração, por que segura). O texto das lâminas e da fala do viral nunca vai
 * como frase a seguir: só para ler a construção.
 */
export function blocoDaOrigem(c: CandidatoOrigem, peca: "post" | "roteiro", podeLista = false, op: OpcoesBloco = {}): string[] {
  const v = c.viral;
  const r = v.receita;
  const dna = c.dna ?? null;
  const video = peca === "roteiro";
  const unidade = video ? "momentos" : "lâminas";
  const numero = v.multiplo && v.fonte !== "simulada" ? `${String(Math.round(v.multiplo * 10) / 10).replace(".", ",")}x o normal do perfil` : null;
  const capa = r.capa;
  const salvaPorLista = salvarPedeItem(v.gatilho_salvar);
  // Rodada 15, volta 2: o gancho do estrategista tem a reserva geral, não o tamanho do viral. Rodada 15B (opção B do
  // Bruno): no post, até 12 palavras em até 2 batidas; no print, o primeiro tweet até 20; no roteiro, o teto de antes.
  const printDoPost = !video && op.template === "print-x";
  const tetoPeca = video ? MAX_PALAVRAS_GANCHO_ROTEIRO_ESTRATEGIA : printDoPost ? MAX_PALAVRAS_TWEET_RESERVA : MAX_PALAVRAS_GANCHO_ESTRATEGIA;
  const teto = op.ganchoDecidido ? tetoPeca : video ? tetoDoGancho(c) : Math.min(tetoDoGancho(c), tetoPeca);
  const batidas = video ? MAX_FRASES_GANCHO_ROTEIRO_ESTRATEGIA : printDoPost ? MAX_FRASES_PRIMEIRO_TWEET : MAX_FRASES_GANCHO_ESTRATEGIA;
  // Rodada 14: as lâminas são as do DNA quando ele leu mais que a receita (a análise antiga parava em 3).
  const n = Math.max(r.laminas.length, video ? 0 : dna?.laminas.length ?? 0);
  const faixa = faixaDeLaminas(n, video ? TETO_MOMENTOS_ROTEIRO : TETO_LAMINAS_CARROSSEL);
  const listaEmCarrossel = !video && v.formato === "lista" && formatoMotorDoViral(v) === "carrossel";
  // Revisão da R13: receita curta (1 ou 2 momentos ou lâminas) num Reels ou num carrossel não vira "uma cena central"
  // nem "uma arte só": fica o mecanismo e a abertura do viral, e o resto segue a estrutura normal do formato.
  const curta = (video || formatoMotorDoViral(v) === "carrossel") && receitaCurta(n);
  const normal = video ? FAIXA_NORMAL_ROTEIRO : FAIXA_NORMAL_CARROSSEL;
  const print = !video && op.template === "print-x";
  const lamina = (k: number) => {
    const d = !video ? dna?.laminas.find((x) => x.n === k + 1) : undefined;
    const rl = r.laminas[k];
    const ponte = ponteQueServe(rl?.ponte);
    return `${k + 1}. ${d ? laminaDoDna(d, rl?.funcao) : rl?.funcao ?? ""}${ponte ? ` (puxa a próxima: ${ponte})` : ""}`;
  };
  const vl = video ? c.video ?? null : null;
  const convite = r.legenda.convite && !ISCA.test(semAcentoBloco(r.legenda.convite)) ? r.legenda.convite : "";
  const comum = padraoComum(c);
  return [
    c.soForma
      ? `VIRAL DE ORIGEM (SÓ A FORMA)${video ? " (Reels)" : ""}: este ${video ? "roteiro" : "post"} copia SÓ A FORMA de um ${video ? "Reels" : "post"} real de outro nicho${numero ? ` que teve ${numero}` : ""}: a estrutura, o ritmo e o tipo de gancho. O assunto, a dor, o público, os exemplos e as palavras dele NÃO valem para esta empresa e nunca entram no texto; o assunto e os fatos são desta empresa.`
      : `VIRAL DE ORIGEM${video ? " (Reels)" : ""}: este ${video ? "roteiro" : "post"} nasce de um ${video ? "Reels" : "post"} real${c.emprestado ? " de outro nicho que fala com o mesmo público desta empresa" : " do nicho"}${numero ? ` que teve ${numero}` : ""}. Siga a forma dele e a construção do gancho; o assunto, os fatos e as palavras são desta empresa.`,
    `- gancho do viral (para ler a construção; nunca copie as palavras): "${v.texto_gancho}"`,
    `- construção do gancho: ${construcaoDoGancho(v.texto_gancho)}.`,
    `- antes de escrever, tire do gancho do viral um molde com lacunas que mantém a construção (a pessoa, o registro, a ordem, com quem fala) e preencha as lacunas com o fato desta empresa; devolva o molde em "molde_gancho". Lacuna de número só com número das fontes; sem número, a lacuna vira outro marcador concreto (nome, lugar, tempo, objeto). Isca ("comenta SIM") ou marca de texto de IA no viral não passam para o post.`,
    // Só pela forma: o mecanismo e a dor são o assunto do viral de outro nicho; ficam de fora.
    ...(c.soForma ? [] : [`- mecanismo: ${r.mecanismo}`, r.dor ? `- dor: ${r.dor.qual}; aparece como ${r.dor.como_aparece}` : "- dor: o viral não trabalha dor; não force uma."]),
    ...(video ? [] : [`- capa: ${LAYOUT_EM_PALAVRAS[capa.layout]}; texto ${capa.tamanho_texto} ${capa.posicao_texto === "centro" ? "no centro" : capa.posicao_texto === "topo" ? "no topo" : "na base"}${capa.caixa_alta ? ", em caixa alta" : ""}${capa.destaque !== "nenhum" ? `, a palavra que importa marcada com ${capa.destaque}` : ""}; fundo ${capa.fundo}${capa.elementos.length ? `; elementos: ${capa.elementos.join(", ")}` : ""}.`]),
    print && op.fio
      ? "- o viral é um print: a forma dele vale para cada tweet do fio (o registro, o tamanho, quem fala); a lâmina 1 segue a construção do tweet dele."
      : curta
      ? `- o viral tem só ${n} ${n === 1 ? (video ? "momento" : "lâmina") : unidade}: siga o mecanismo e a abertura dele; o resto segue a estrutura normal ${video ? `de roteiro (seção 12), de ${normal.min} a ${normal.max} cenas` : `do carrossel (seção 7), de ${normal.min} a ${normal.max} lâminas`}.`
      : `- ${n} ${n === 1 ? (video ? "momento" : "lâmina") : unidade}, em ordem${dna && !video ? " (função, desenho e quanto texto cabe em cada uma)" : ""}: ${Array.from({ length: n }, (_, k) => lamina(k)).join("; ")}.`,
    `- legenda do viral: abre com ${r.legenda.abre_com}; ${r.legenda.tamanho}; ${r.legenda.puxa_para_legenda ? "deixa algo em aberto que só a legenda fecha" : "não depende da legenda"}${convite ? `; convite: "${convite}"` : "; sem convite"}.`,
    ...(v.porque && !c.soForma ? [`- por que funcionou: ${v.porque}`] : []),
    ...(c.apoios?.length
      ? [`- o padrão se repete em mais ${c.apoios.length} ${c.apoios.length === 1 ? "viral" : "virais"} (${comum}); os ganchos deles, só para ver o que é padrão e o que é de um criador só: ${c.apoios.map((a) => `"${a.viral.texto_gancho}" (${construcaoDoGancho(a.viral.texto_gancho)})`).join(" | ")}.`]
      : []),
    ...(vl
      ? [
          `- o vídeo lido: ${Math.round(vl.duracao_s)} s, ${vl.cena.replace(/-/g, " ")}, ${vl.cortes_por_10s} cortes a cada 10 s, tom ${vl.tom}${vl.texto_na_tela.tem ? `; texto na tela (${vl.texto_na_tela.estilo})` : ""}.`,
          `- os 3 primeiros segundos do vídeo: fala "${vl.primeiros_3s.fala}"${vl.primeiros_3s.texto_tela ? `; tela "${vl.primeiros_3s.texto_tela}"` : ""}; imagem: ${vl.primeiros_3s.imagem}.`,
          ...(vl.viradas.length ? [`- as viradas que seguram (segundo e o que acontece): ${vl.viradas.map((x) => `${Math.round(x.s)} s: ${x.o_que}`).join("; ")}.`] : []),
          `- por que segura: ${vl.por_que_segura}`,
          ...(vl.transcricao ? [`- a fala do vídeo (para ler o ritmo e a construção; nunca copie frase, caso, pessoa ou número): "${vl.transcricao.slice(0, 1500)}${vl.transcricao.length > 1500 ? "..." : ""}"`] : []),
        ]
      : []),
    "Como seguir:",
    ...(c.angulo ? [`- ângulo deste ${video ? "roteiro" : "post"} (como o fato da empresa entra no mecanismo do viral): ${c.angulo}`] : []),
    ...(curta || (print && op.fio)
      ? []
      : [`- mesmo mecanismo e mesmo esqueleto: ${n > 1 ? `até ${faixa.max} ${unidade} (no mínimo ${faixa.min})` : "uma arte só"}, na ordem do viral, cada ${video ? "momento" : "lâmina"} com a função ${dna && !video ? "e o orçamento de palavras" : ""} dela${video ? "" : ": o texto cabe no desenho do viral"}. Se o fato da empresa não sustentar todas, use menos e repita o padrão do miolo; nunca estique uma ideia para encher ${video ? "momento" : "lâmina"}.`]),
    // Rodada 15: o orçamento do DNA é teto só na capa; nas outras lâminas é a densidade do viral, e a história manda.
    ...(dna && !video ? [`- o tamanho da capa acima é teto; nas outras lâminas, as palavras do viral mostram o ritmo dele (pouco ou muito texto), não uma meta: ${REGRA_DA_LAMINA} (decisão do Bruno: acima do tamanho do viral); o resto da história vai para outra lâmina ou para a legenda. Nunca esprema uma frase para caber num número nem estique uma ideia curta.`] : []),
    ...(faixa.juntar && !curta
      ? [`- o viral tem ${n} ${unidade} e aqui cabem ${faixa.max}: junte lâminas vizinhas de função parecida (duas que contam o mesmo pedaço viram uma), mantendo a ordem, até ${faixa.max}.`]
      : []),
    ...(listaEmCarrossel
      ? [`- o viral é uma lista em ${n} lâminas: no carrossel, cada item ganha uma lâmina com visual "passo" (o número do item) e, onde o viral junta itens para conferir, visual "checklist"; a capa e o fecho seguem o viral.`]
      : []),
    ...(video
      ? [
          ...(vl ? ["- o roteiro segue o vídeo lido: a abertura nos 3 primeiros segundos na mesma construção, as viradas nos mesmos pontos (proporcionais à duração), o mesmo tipo de cena e o mesmo ritmo de cortes; o caso e as palavras são desta empresa."] : []),
        ]
      : [
          ...(formatoMotorDoViral(v) === "carrossel"
            ? ["- com caso de cliente, a história fica nas lâminas, na ordem quem é, a dor com o número (em R$ quando é dinheiro), a virada e o resultado (antes e hoje em número quando as fontes têm); o produto só como parte da virada; a legenda complementa."]
            : []),
          "- a lâmina 1 é a promessa (o que quem lê vai ver ou ganhar), entendida sozinha; a 2 também se sustenta sozinha (o Instagram reapresenta o carrossel a partir dela); uma ideia por lâmina. O texto grande conta a história; nada de subtítulo longo (ninguém lê o rodapé). Em direcao_capa.cena, descreva a imagem que esse desenho pede.",
        ]),
    `- a ponte entre ${video ? "cenas" : "lâminas"} é a história andando: um fato que abre uma lacuna, uma frase cortada, um número, o próximo acontecimento. No máximo uma pergunta retórica na peça inteira, e só se for a que quem lê faria.`,
    op.ganchoDecidido
      ? `- o gancho é o da estratégia: use como está (até ${teto} palavras, em até ${batidas} frases curtas), ajustando só para soar como gente fala; nunca encurte cortando palavras até virar telegrama. Se a capa do viral pede menos texto, a primeira frase vai no título e o resto no texto da capa.`
      : `- gancho na construção do gancho do viral, com até ${teto} palavras enquanto a frase fica inteira: alguém de fora entende numa leitura fria, sem a legenda e sem saber quem é a marca. Mais forte, nunca mais longo.`,
    "- palavras, fatos, nomes e números 100% do founder (memoria_founder, conhecimento_founder, site, materiais); nunca copie frase, assunto, pessoa ou número do viral. Dinheiro sempre com R$.",
    ...(print && op.fio
      ? [blocoDoFio(op.trilho)]
      : print
        ? [
            `- é um print de tweet: escreva como alguém digitaria no celular, na primeira pessoa de quem assina (${op.trilho === "empresa" ? "a marca: \"a gente\"" : "o founder, com o nome e o @ dele; nunca a marca falando de parente ou de si como pessoa"}). Quem assina conta também a legenda: o caso de um cliente entra em terceira pessoa, na voz de quem assina, nunca no "eu" do cliente. Rodada 15 (pedido do Bruno): o tweet é UMA linha que abre o mistério e bate no emocional, sem entregar a resposta; quem lê entende a frase sozinha e quer saber o resto. A legenda conta a história e resolve o mistério. O título do print fica vazio. ${c.dna ? `Até ${tetoDoTweet(viralDaRegua(c))} palavras` : "De 6 a 20 palavras"}; pode ser seco ou informal; sem slogan, sem sujeito abstrato, sem hashtag.`,
          ]
        : []),
    peca === "post"
      ? salvaPorLista && podeLista
        ? `- o viral salva por ${v.gatilho_salvar === "checklist" ? "checklist" : v.gatilho_salvar === "passo_a_passo" ? "passo a passo" : v.gatilho_salvar === "referencia" ? "ser referência" : "modelo para copiar"} ("gatilho_salvar": "${v.gatilho_salvar}"): entregue isso com os fatos do founder. Este é o único post do lote que pode terminar a legenda em lista numerada.`
        : salvaPorLista
          ? `- o viral salva por ${v.gatilho_salvar} ("gatilho_salvar": "${v.gatilho_salvar}"): entregue nos slides, sem lista numerada no fim da legenda (outro post do lote faz isso).`
          : `- sem lista numerada no fim da legenda: o viral não se sustenta por lista. ${v.gatilho_compartilhar && v.gatilho_compartilhar !== "nenhum" ? `Siga o motivo de compartilhar dele ("gatilho_compartilhar": "${v.gatilho_compartilhar}") e` : "Feche"} com uma chamada só, no jeito do convite do viral, sem "salve e mande para".`
      : "- a chamada final segue o convite do viral, nas palavras do founder; uma só.",
    // Pauta de verificação da R13: "sem lista no fim" virou "sem lista em lugar nenhum" (slide "O que perguntar antes
    // de aprovar" sem nenhuma pergunta).
    ...(peca === "post"
      ? [
          "- a restrição de lista pega só o fim da legenda: slide que promete itens (o que perguntar, passos, sinais, checklist, como fazer) entrega os itens no próprio slide, no texto ou num visual \"checklist\".",
          `- "por_que_este": a frase que o founder lê sobre ESTE post como você o escreveu: como ele abre e aonde leva quem lê, com o fato dele${c.motivo ? ` (por que este viral casa com a empresa, para você usar, não copiar: ${c.motivo})` : ""}; só com o que está no post.`,
        ]
      : []),
  ];
}

/** A melhor nota somada de um gancho (os quatro critérios do estrategista). */
const somaDoGancho = (g: EstrategiaVaga["ganchos"][number]) => g.entende + g.sente_na_pele + g.misterio + g.alguem_liga + (g.mandaria ?? 0);

/**
 * Rodada 15: a estratégia da vaga no pedido do post (o estrategista decidiu; quem escreve executa). Vem no lugar do
 * tipo, do foco, do caso com número, do padrão e do rodízio de objetivo.
 */
export function blocoDaEstrategia(s: EstrategiaVaga, peca: "post" | "roteiro" = "post", op: { conselho?: string | null } = {}): string[] {
  const outros = s.ganchos.filter((g) => g.texto !== s.gancho).sort((a, b) => somaDoGancho(b) - somaDoGancho(a)).slice(0, 2);
  const roteiro = peca === "roteiro";
  const linhaDor = linhaDaDor(s.dor ?? {}, roteiro ? "cena antes da virada (\"papel\": \"dor\")" : "lâmina logo antes ou logo depois da virada");
  return [
    `ESTRATÉGIA DESTE ${roteiro ? "VÍDEO" : "POST"} (decidida antes, por quem leu a conta, os concorrentes, os textos humanos e os virais; ela manda sobre as regras de assunto, tipo, caso e padrão do sistema):`,
    `- o que a empresa quer com ele: ${s.objetivo}`,
    `- quem lê: ${s.leitor}${s.sente ? `; o que sente: ${s.sente}` : ""}`,
    ...(s.teste_do_leitor ? [`- por que ele se importa: ${s.teste_do_leitor}`] : []),
    ...(s.destinatario && !roteiro ? [`- para quem o leitor mandaria este post: ${s.destinatario.quem}${s.destinatario.por_que ? ` (${s.destinatario.por_que})` : ""}. Quando a chamada for de mandar para alguém, nomeie essa pessoa; o post precisa dar motivo para mandar a ela.`] : []),
    `- o assunto (uma afirmação só): ${s.assunto}`,
    // Rodada 16, texto claro: o fio, os termos e a dor que o estrategista escolheu. Depois da auditoria de cobertura
    // (Lente, a história funda), o vídeo também recebe, com as palavras do vídeo (cena, fala) no lugar das do post.
    ...(s.fio ? [roteiro ? `- o fio (toda cena conta só esta história; cena que abre outro assunto, outro personagem, outra causa ou um conselho que a história não preparou sai; o produto entra na chamada, nunca como segunda causa): ${s.fio}` : `- o fio (toda lâmina conta só esta história; lâmina que abre outro assunto, outro personagem, outra causa ou um conselho que a história não preparou sai; o produto entra na chamada, nunca como segunda causa): ${s.fio}`] : []),
    ...(s.termos?.length ? [`- ${rotuloDosTermos()}: ${s.termos.map((t) => `${t.termo} (${t.explicacao})`).join("; ")}`] : []),
    // Consertos da v2 (narração pelo papel e uma história de cada vez): quem age, com o papel, e a outra história que fica fora.
    ...(linhaDosPersonagens(s.personagens ?? []) ? [linhaDosPersonagens(s.personagens ?? [])!] : []),
    ...(s.outra_historia ? [`- fica para outro ${roteiro ? "vídeo" : "post"} e não entra neste (nem na legenda): ${s.outra_historia}`] : []),
    ...(linhaDor ? [linhaDor] : []),
    ...(s.fatos.length ? [`- os fatos que sustentam (só estes e os da memória indicada; com as palavras das fontes): ${s.fatos.map((f) => `"${f}"`).join(" | ")}`] : []),
    `- ${roteiro ? "o gancho (a primeira fala, olhando para a câmera)" : "o gancho"}: "${s.gancho}"${s.por_que_gancho ? ` (${s.por_que_gancho})` : ""}. Use este gancho como está: ajuste só para soar como gente fala, sem perder o mistério nem entregar a resposta${roteiro ? "" : `, e para que ${regraDoGanchoDireto().replace(/^o gancho /, "ele ")}`}; nunca encurte cortando palavras até virar telegrama (se a capa pede menos texto, a primeira frase vai no título e o resto no texto da capa).${outros.length ? ` Outros considerados, só para comparar: ${outros.map((g) => `"${g.texto}"`).join("; ")}.` : ""}`,
    ...(s.fora.length ? [`- fica FORA da peça e da legenda (anti-marketing: deixaria a marca menor): ${s.fora.map((f) => `"${f}"`).join("; ")}`] : []),
    "- falha da empresa ou da entrega dela (atraso, pacote parado, reclamação, erro, produto que chegou ruim) não abre o post nem é a história; no máximo meia frase no meio, como o motivo de uma decisão;",
    ...(s.pensa_da_marca ? [`- o que quem lê deve pensar da marca no fim: ${s.pensa_da_marca}`] : []),
    ...(s.venda ? [`- a venda, clara e sem tom de anúncio: ${s.venda}`] : []),
    s.viral.tipo === "concorrente"
      ? `- a forma vem de um post de concorrente que funcionou (${s.viral.referencia}). Siga a forma e o mecanismo dele${s.viral.o_que_seguir ? ` (${s.viral.o_que_seguir})` : ""}; nunca as palavras, e nunca cite o concorrente.`
      : s.viral.tipo === "nenhum"
        ? "- sem viral de origem: a forma vem da história e dos textos humanos do nicho (escrita_humana no CONTEXTO)."
        : `- a forma vem do viral de origem abaixo${s.viral.o_que_seguir ? `: ${s.viral.o_que_seguir}` : ""}.`,
    ...(roteiro
      ? [
          "COMO ESCREVER O VÍDEO:",
          "- fala como gente fala em voz alta, na voz do founder: frases corridas e ligadas (vírgula, e, então, mas, só que, porque, e aí), nunca uma fila de frases curtas com ponto final; nada de lista lida, frase de efeito ou enfeite (reação dramatizada, comentário sobre a própria história);",
          "- a história fecha e se liga: nada que abre sem explicar (quem, onde, por quê), número só com o que ele mede, palavras que as pessoas falam;",
          "- o mistério da primeira fala só se resolve no fim; a dor de quem assiste volta no meio, antes de cada virada;",
          "- sem sigla, nome de sistema ou jargão em nenhuma fala, tela ou legenda (palavra de quem é do ramo vira a palavra que o dono usa no balcão, mesmo quando o site ou o founder usam o termo; se for indispensável, explique na mesma frase); uma chamada só, no fim, natural e ligada ao que o vídeo contou;",
          "- a legenda conta a mesma história por outra porta, sem repetir a fala.",
          // Depois da auditoria de cobertura: a fluidez, o papel e a ação dos posts, adaptados à fala.
          REGRAS_FALA_ROTEIRO,
        ]
      : []),
    ...(roteiro
      ? []
      : [
          "COMO ESCREVER (vale acima dos números de palavras do sistema):",
          "- aprenda o tom com os textos humanos e a voz da conta em escrita_humana (vocabulário, ritmo, oralidade, quanto falam do produto); nunca copie frase deles;",
          "- humano de verdade (nas lâminas e na LEGENDA): frases corridas e simples como a gente fala, uma ação por frase, ligadas por vírgula, e, porque, só que, então, aí; nunca uma fila de frases soltas com ponto final, sem ligação (é a marca de texto de IA que o leitor já reconhece); nada de frase de efeito colada ao gancho ou no fim de lâmina (a reação dramatizada, o \"tudo mudou\") nem de enfeite que só comenta a história; palavras que as pessoas falam;",
          "- cada lâmina deixa uma razão para passar para a seguinte; no meio, a dor volta (o leitor se reconhece de novo) antes de cada virada; nada de bloco parado nem passo a passo estático;",
          // Rodada 16, texto claro (decisão do Bruno): a régua da lâmina e do post, das constantes de motor/regua.ts.
          `- ${REGRA_DA_LAMINA};`,
          `- ${REGRA_DO_POST};`,
          // Consertos da amostra v2 (notas do Bruno): o título inteiro, a fluidez, o papel, a ação e uma história só.
          `- ${REGRA_DO_TITULO};`,
          `- ${REGRA_DA_FLUIDEZ};`,
          `- ${regraDoPapel()};`,
          `- ${regraDoGanchoDireto()};`,
          `- ${REGRA_DA_ACAO};`,
          `- ${REGRA_UMA_HISTORIA};`,
          "- os títulos contam a história: quem ler só os títulos entende o que aconteceu; nenhum título é o nome da parte da história (\"Por que...\", \"O que eu faço...\", \"Esta é a...\") e nenhuma frase fala do próprio post (slide, lâmina, carrossel);",
          "- conte na ordem do que aconteceu (se o gancho mostra o fim, a lâmina seguinte volta ao começo dizendo quando); a marca de tempo só quando faz a história andar, nunca a mesma abrindo várias lâminas; quem conta só descreve o que viu ou ouviu (o que soube por outra pessoa vem como \"contou\", \"escreveu\");",
          "- a pessoa aparece pelo papel (com o nome junto, se houver) antes do \"ele\" ou \"ela\" e antes de agir; o número diz o que mede na primeira vez; quando o caso tem uma fala (do cliente, do founder, de quem estava lá), ela vai entre aspas numa lâmina, com as palavras de quem disse;",
          "- a história fecha e se liga: nada que abre sem explicar (que lugar, quem, por quê), nenhum número sem o que ele mede, nenhum título que não se entende sozinho; a pessoa da história entra pela provocação (o que ela viveu), nunca por uma lâmina de \"quem é\";",
          "- o mistério do gancho só se resolve no fim, e a promessa é cumprida;",
          "- lista ou passo a passo só dentro da história: no máximo 5 itens, cada um puxado pelo anterior e com a dor de quem lê voltando entre eles; nada de lâminas \"Erro 1 / Correção\" em fila nem de material que repete o assunto de outro post do lote;",
          "- tudo se entende numa leitura, nas lâminas e na legenda: nada de sigla, nome de sistema, jargão (palavra que só quem é do ramo usa: de contador, de banco, de cartório, de clínica, de sistema) ou número sem o que ele mede, mesmo com público técnico e mesmo quando o site ou o founder usam o termo (quem lê é o cliente dele); fale como o dono fala no balcão, com o mesmo cuidado no título, no texto da lâmina e na legenda, e, se um termo for indispensável, explique na mesma frase; a voz é a do founder quando o contexto tem a fala dele;",
          "- o post termina com uma chamada clara, a mesma no fim da última lâmina e no fim da legenda; nenhuma frase fala de como o post é montado (lâmina, item por lâmina, formato);",
          "- o fim fecha a história e faz sentido sozinho e SEMPRE tem uma chamada clara (a do plano), uma só, natural, ligada ao que o post contou; termo que o leitor não conhece é trocado por palavras simples ou explicado;",
          "- a legenda conta a mesma história abrindo por outra porta (um bastidor, um detalhe, a cena), sem repetir a capa.",
          ...blocoAteOFim(s, op),
        ]),
  ];
}

/**
 * Rodada 16 (o post que conta até o fim e vende): o plano da história, a lâmina da causa, o que fazer, o que salvar, o
 * convite ao que a marca vende e o alvo do humor, no pedido do post (o roteiro é da Lente). Princípio geral.
 */
/** Rodada 16 (auditoria, A2): a chamada do post em nicho com conselho de classe, a mesma em todo lugar do pedido. */
export const chamadaSemCaptacao = (conselho: string) =>
  `nicho com conselho de classe (${conselho}): a chamada final não capta (nada de contratar, agendar, levar o caso ao direct ou ao WhatsApp, nem oferecer resposta ao caso de quem lê); ela convida a mandar o post para alguém nomeado pela situação (quem vai passar pela mesma cena), a salvar para a hora de usar ou a entender como funciona (o link leva à página que explica, nunca à agenda)`;

export function blocoAteOFim(s: EstrategiaVaga, op: { conselho?: string | null } = {}): string[] {
  const h = s.historia;
  return [
    "CONTAR ATÉ O FIM E VENDER (Rodada 16):",
    ...(h ? [`- o plano da história: ${[h.gatilho && `abre em ${h.gatilho}`, h.virada && `vira em ${h.virada}`, h.causa && `a causa: ${h.causa}`, h.o_que_fazer && `o que o leitor faz: ${h.o_que_fazer}`].filter(Boolean).join("; ")}.`] : []),
    `- com virada, a causa ganha lâmina própria logo depois dela: uma causa só, com o mecanismo (por que aconteceu, não só o nome), e "papel": "causa" nessa lâmina (só nela). Regra: ${REGRA_DA_CAUSA}; em imagem do dia a dia ou na voz de alguém, sem termo técnico. Lida em voz alta, se soar como explicação de manual, corte ou divida. Na forma em série, a série responde à dúvida que ela mesma abre.`,
    // Rodada 16, texto claro (diagnóstico da Prisma): o exemplo entre parênteses virava título ("O que eu faço desde
    // então") até em post sem caso. Fica o princípio.
    "- o que o leitor faz vem como fala de quem conta ou como cena, com frase pronta para usar ou imagem; nunca com o nome do papel da história nem ordem solta;",
    `- toda peça deixa algo para salvar: a frase pronta, a conta ou o passo que se usa hoje${s.salvar ? ` (aqui: ${s.salvar})` : ""}, dentro das lâminas;`,
    op.conselho
      ? `- o convite: ${chamadaSemCaptacao(op.conselho)}; uma ação só, ligada à cena, sem condição, prazo nem adjetivo de venda.`
      : s.convite
      ? `- o convite ao que a marca vende (na última lâmina e na legenda): ${DESCRICAO_CONVITE[s.convite.mecanismo]}${s.convite.frase ? `; a ideia: ${s.convite.frase}` : ""}. Uma ação só, ligada à cena, sem condição, prazo nem adjetivo de venda e nunca o direct solto (diga para quê); com destinatário quando o post é para mandar.`
      : "- o convite leva ao que a marca vende, ligado à cena: o post é amostra e o convite oferece o resto, ou o convite nomeia de novo o problema da cena, ou o produto já está na cena, ou diz para quem serve. Uma ação só, sem condição, prazo nem adjetivo de venda e nunca o direct solto (diga para quê).",
    `- humor, se houver: o alvo é a situação, o sistema, alguém de fora do público ou a própria marca${s.humor_alvo ? ` (aqui: ${s.humor_alvo})` : ""}; nunca quem lê nem o cliente que a marca quer atrair, nem com carinho;`,
    "- caso contado só se estiver na memória do founder (com o id em memoria_usada); sem ele, a cena do grupo.",
    "- o título da última lâmina não repete o pedido: a chamada fica uma vez só, no texto (o título diz a cena ou o que a pessoa ganha).",
  ];
}

/** Quem lê quando o cliente final da marca é dono de negócio pequeno (padaria, clínica, loja). */
const QUEM_DONO_CLIENTE = "o dono de negócio pequeno que compra desta marca (cliente final): fale do negócio dele, não do seu";

/** Pedido da chamada de um post: a pauta dele e do que tratam os outros. */
export function pedidoDoPost(pauta: PautaPost[], i: number, op: OpcoesDoPedido = {}): string {
  const p = pauta[i];
  const n = pauta.length;
  const outros = pauta.filter((x) => x.indice !== i).map(resumoDaPauta);
  // Rodada 15: com a estratégia do estrategista, o assunto, o objetivo, o tipo e o gancho já estão decididos.
  const s = p.estrategia;
  const linhas = [
    "PEDIDO DESTA CHAMADA",
    `O lote tem ${n} post${n > 1 ? "s" : ""}, escritos em chamadas separadas ao mesmo tempo. Nesta chamada, escreva só o post ${i + 1}, com "post_id": "${p.post_id}". Todas as regras do sistema valem para ele; as regras sobre o lote inteiro já estão distribuídas na pauta abaixo.`,
    "Pauta deste post:",
    `- trilho: ${p.trilho}`,
    `- rede: ${p.rede} (escolhida pelo leitor; não troque a rede)`,
    ...(p.leitor
      ? [
          `- quem lê: ${p.leitor === "cliente_final" && p.publico_dono ? QUEM_DONO_CLIENTE : DESCRICAO_LEITOR[p.leitor].quem}. Escreva para essa pessoa do começo ao fim: o assunto, os exemplos e a chamada final servem a ela.`,
          ...(p.leitor === "cliente_final" && !p.publico_dono
            ? ["- gancho: fala com quem lê, sobre o problema que ele vive, com um caso concreto (uma pessoa, um objeto, um número com o que ele mede), nunca um cenário genérico de \"você\"; nunca de dono para dono (o preço que você cobra, pró-labore, margem, equipe, aperto do negócio). Isso vale também para o bastidor: a sua história abre pelo que ela muda para o cliente."]
            : []),
          ...(p.chamada ? [] : [`- chamada final: uma só, no fim (último slide ou fim da legenda), pedindo uma ação desse leitor: ${p.conselho ? chamadaSemCaptacao(p.conselho) : DESCRICAO_LEITOR[p.leitor].chamada}.`]),
        ]
      : []),
    ...(p.sem_foto_real ? ['- imagem: este post não tem foto real sua. O texto nunca aponta para a imagem ("esta foto", "esta cena", "olha isso"): conte a cena em palavras.'] : []),
    ...(s ? blocoDaEstrategia(s, "post", { conselho: p.conselho }) : []),
    p.objetivo ? `- objetivo (id para "enderecamento.objetivo"): ${p.objetivo}` : "- objetivo: escolha pela seção 5",
    ...(p.tipo_pauta && !s ? [`- tipo de pauta: ${p.tipo_pauta}: ${DESCRICAO_TIPO[p.tipo_pauta]}.`] : []),
    ...(p.arquetipo ? [`- arquétipo: ${DESCRICAO_ARQUETIPO[p.arquetipo]}. O gancho e a ordem das lâminas seguem este arquétipo.`] : []),
    ...(formaPorId(p.forma) ? blocoDaForma(formaPorId(p.forma)!) : []),
    '- imagem: toda lâmina leva "cena" (a capa, as do meio e a última), cada uma com a foto da frase daquela lâmina.',
    ...(p.caso_com_numero && !s
      ? [`- caso com número da memória (${p.caso_com_numero}): use se ele servir à história de quem lê; o número entra onde a história precisa dele, com o que ele mede (em R$ quando é dinheiro), nunca como o centro só por ser número.`]
      : []),
    ...(p.foco && !s ? [`- assunto deste post: ${p.foco}. Os outros posts do lote ficam com outros assuntos: não escreva sobre o assunto dos outros posts.`] : []),
    '- em "assunto", o assunto central do post em 2 a 4 palavras, como o nome de uma pasta.',
    ...(p.evitar?.assuntos.length ? [`- assuntos que já saíram 2 vezes nas últimas peças da marca (não use, nem com outras palavras): ${p.evitar.assuntos.map((a) => `"${a}"`).join(", ")}.`] : []),
    ...(p.evitar?.formulas.length ? [`- fórmulas bloqueadas nesta pauta (não use, nem parecida): ${p.evitar.formulas.map(nomeDaFormula).join(", ")}.`] : []),
    p.origem
      ? `- formato: ${p.formato_preferido} (o do viral de origem; não troque)${templateDaOrigem(p.origem) ? `, template ${templateDaOrigem(p.origem)}` : ""}${p.fio ? ", em carrossel de prints (fio)" : ""}.`
      : s
        ? `- formato: ${p.formato_preferido}${p.fio ? ", em carrossel de prints (fio), template print-x" : ""} (decidido pela estratégia; não troque).`
        : `- formato preferido: ${p.formato_preferido}. Troque só se o material não servir para ele (por exemplo, dado_de_impacto sem número nas fontes), e prefira carrossel.`,
    ...(ARTE_DO_FORMATO[p.formato_preferido] && !p.origem ? [`- arte: ${ARTE_DO_FORMATO[p.formato_preferido]}.`] : []),
    ...(p.fio && !p.origem ? [blocoDoFio(p.trilho)] : []),
    ...(p.origem ? blocoDaOrigem(p.origem, "post", p.pode_lista, { template: templateDaOrigem(p.origem), trilho: p.trilho, fio: p.fio, ganchoDecidido: !!s }) : []),
    ...(!p.origem && !p.pode_lista && !p.salvar_concreto ? ["- a legenda não termina em lista numerada (no lote, só um post faz isso): feche com uma frase e o convite."] : []),
    // Rodada 15 (plano de chamadas): a chamada é a do plano do founder, uma só, humana e ligada à história.
    ...(p.chamada
      ? [`- chamada deste post (o founder escolheu este tipo): ${instrucaoDaChamada(p.chamada, p.oferta_direct)}. Escreva com as suas palavras, ligada à história; nunca o nome do tipo como título ou rótulo. Uma só, no fim (último slide ou fim da legenda), nunca duas e nunca pedir para seguir ou curtir; vale acima do convite do viral e das outras regras de chamada.${p.chamada !== "material_dm" ? ' Nunca "comenta PALAVRA que eu te mando": o material é de outro post.' : ""}`]
      : []),
    ...(p.observacao_chamadas ? [`- o founder escreveu sobre como o público responde (instrução dele, acima das boas práticas e abaixo das regras de fatos e das proibições): "${p.observacao_chamadas}"`] : []),
    // Rodada 15, volta 2 (decisão do Bruno): o material por comentário só no post salvável do lote.
    p.chamada
      ? ""
      : p.conselho
      ? `- ${chamadaSemCaptacao(p.conselho)}.`
      : p.pode_lista && p.rede === "instagram"
      ? '- este é o único post do lote que pode pedir "comenta PALAVRA" para receber um material, só se o founder descreveu o que manda no direct; nunca "este carrossel em PDF"; aí essa é a única chamada.'
      : '- chamada humana, ligada ao que o post contou e ao que a marca vende (o resto do que o post mostrou, o link da bio com o destino, mandar para alguém nomeado); o direct só dizendo para quê; nunca "comenta PALAVRA que eu te mando": o material é de outro post do lote.',
    ...(p.padrao && !s
      ? [`- padrão viral deste post: "${p.padrao.nome}", ${p.padrao.comprovado ? "um padrão comprovado no nicho agora (visto em vários perfis nos últimos 90 dias)" : "da base de posts fortes do nicho"}. Use esse padrão e ponha "${p.padrao.nome}" em padrao_referencia.nome.${
          p.padrao.exemplo
            ? ` Um exemplo dele, só para entender o mecanismo (nunca copie palavras, assunto, pessoas ou números): gancho "${p.padrao.exemplo.gancho}"; estrutura: ${p.padrao.exemplo.estrutura.join(" / ")}${p.padrao.exemplo.por_que ? `; por que funcionou: ${p.padrao.exemplo.por_que}` : ""}. O assunto, a voz e os fatos vêm da founder.`
            : ""
        }${
          rotuloSalvar(p.padrao.gatilho_salvar) ? ` Nos virais dele, quem salva salva por: ${rotuloSalvar(p.padrao.gatilho_salvar).toLowerCase()} ("gatilho_salvar": "${p.padrao.gatilho_salvar}").` : ""
        }${rotuloCompartilhar(p.padrao.gatilho_compartilhar) ? ` Quem compartilha, por: ${rotuloCompartilhar(p.padrao.gatilho_compartilhar).toLowerCase()} ("gatilho_compartilhar": "${p.padrao.gatilho_compartilhar}").` : ""} Se o fato do founder não couber nesse padrão, troque pelo próximo de padroes_fortes do mesmo formato.`]
      : []),
    ...(p.fala_com_cliente
      ? ["- fale com a cliente (publico_alvo): a pessoa que compra e vive o problema. Não fale com candidato a vaga, sócio, investidor nem parceiro, não chame para trabalhar no time e não transforme o post numa lição sobre o time."]
      : []),
    ...(p.vaga
      ? ["- este é o único post de vaga da pauta, no LinkedIn: fale só da vaga. Diga logo no começo que é uma vaga, qual é o cargo, o que a pessoa vai fazer e como se candidatar. Fala com candidatos; não conte história de cliente, de reunião nem aprendizado de venda, e não use a dor da cliente como argumento: o motivo da vaga cabe numa frase simples (o time cresceu, falta alguém para tal tarefa)."]
      : []),
    ...(p.salvar_concreto
      ? ['- este post precisa de um motivo concreto para salvar: "gatilho_salvar" é checklist, passo_a_passo, modelo_para_copiar ou dado_surpreendente (um dado que está na memória ou nas fontes, nunca inventado). "referencia" não vale neste post. Ele nasce de um fato vivido da memória, contado na primeira pessoa, com a cena (quem, o que aconteceu, o que a pessoa disse) e frases curtas; o checklist ou o passo a passo é o que a founder aprendeu com aquilo, nas palavras dela, sem itens repetidos. Nada de manual genérico.']
      : []),
    ...(p.abertura_comprovada && !s
      ? [`- abertura comprovada no nicho agora, em vídeos (${p.abertura_comprovada.nome.toLowerCase()}). Se o fato do founder permitir, abra o gancho desse jeito; o formato do post continua o da pauta.`]
      : []),
    p.memoria.length
      ? FORMAS_EM_SERIE.has(p.forma ?? "")
        ? `- os itens de memoria_founder${s ? " desta estratégia" : ""} são fundo do que o grupo vive (forma em série); ${s?.caso_memoria ? `o caso de ${s.caso_memoria} entra uma vez só, na lâmina de testemunho perto do fim (antes da marca), na voz de quem conta, dando a prova e explicando o termo; fora dele, nenhum caso de cliente, nome ou resultado de cliente nas lâminas` : "sem caso escolhido, não tem lâmina de testemunho: nenhum caso de cliente, nome ou resultado de cliente nas lâminas"}; liste em memoria_usada o id que usar: ${p.memoria.map((m) => `${m.id}: "${m.texto}"`).join(" | ")}`
        : `- ${s ? "os itens de memoria_founder desta estratégia" : "parta de um destes itens de memoria_founder"} (liste em memoria_usada o id que usar): ${p.memoria.map((m) => `${m.id}: "${m.texto}"`).join(" | ")}`
      : s
        ? "- sem item da memória nesta estratégia: os fatos acima e as outras fontes; memoria_usada vazio."
        : "- sem item da memória reservado para este post: use as outras fontes da seção 1b e devolva memoria_usada vazio.",
    ...(p.memoria.some((m) => m.recente)
      ? [`- ${p.memoria.filter((m) => m.recente).map((m) => m.id).join(", ")} já saiu numa das últimas pautas: só use com um ângulo novo (outra cena, outra lição, outro público) e declare esse ângulo em "angulo_novo". Sem ângulo novo, use o outro item ou as outras fontes.`]
      : []),
    ...(p.tema_em_alta
      ? [`- entre no tema em alta "${p.tema_em_alta}", contado pelo ângulo desta empresa (seção 1a). A primeira frase do gancho nomeia o público ou a dor desta empresa (publico_alvo) antes de falar da tendência; se o tema for de outro nicho, nunca abra por ele. ${
          // Os posts de tendência correm juntos: um abre pelo público, o outro pela dor, para não abrirem igual.
          pauta.filter((x) => x.tema_em_alta).indexOf(p) % 2 === 0
            ? "Neste post, abra dizendo quem é o público (quem ela é, o momento que vive)."
            : "Neste post, abra pela dor ou pela situação que o público vive, sem começar pelo nome do público; o público aparece ainda na primeira frase."
        }`]
      : []),
    p.midia
      ? `- foto reservada para este post (midias_founder): ${p.midia.id}: "${p.midia.descricao}". Ponha "midia_id": "${p.midia.id}" só se o post falar do que a foto mostra (a foto ilustra o assunto); se o post tratar de outra coisa, "midia_id" vazio: a capa ilustrativa é melhor que uma foto sem relação. Não use outra foto.`
      : '- nenhuma foto reservada para este post: "midia_id" vazio.',
    ...(p.abertura_preferida && !s ? [`- abertura preferida: ${p.abertura_preferida} (o founder marcou que gosta desse tipo de abertura nos exemplos do onboarding). Use se o material permitir.`] : []),
    p.expressoes?.length
      ? `- das expressões do founder (estilo_founder), este post pode usar só: ${p.expressoes.map((e) => `"${e}"`).join(", ")}, uma vez cada; as outras ficam para os outros posts.`
      : "- não use as expressões de estilo_founder.palavras_que_usa neste post: elas ficam para os outros posts.",
    ...linhaDosPrincipios(p.principios),
    // Rodada 19, Onda 2b (ALTERNANCIA=1): a prevenção da fala e do pensamento inventados, por princípio.
    ...(p.prevencao ? [linhaDaPrevencao()] : []),
    ...linhasDasFalasDaVaga(p.falas),
    // Rodada 19, Onda 2: com o repertório, o post leva só as regras que o estrategista escolheu para a vaga (sem escolha: todas).
    ...linhasDosPrincipiosDaPeca(regrasDoItem(op.regras, p.regras_escolhidas), "post", formatoDaRegra(p.fio ? "fio" : p.formato_preferido)),
    "- não abra frase com muleta (enfim, então, olha, bom, sabe, na real) a não ser que ela esteja na lista acima. A legenda é o texto completo para publicar: o gancho na primeira linha e o corpo depois, nunca só o gancho.",
    ...(outros.length ? [`Os outros posts do lote: ${outros.join("; ")}. Não use os itens da memória deles nem reconte, com outras palavras, a história deles; escolha tese, gancho, primeiras palavras e padrão viral diferentes.`] : []),
    'Devolva só este JSON, sem nada fora dele: {"posts":[{ um post com os campos da saída }],"avisos":[]}. Em "avisos", no máximo 1 aviso sobre este post, só se o founder precisar fazer algo antes de publicar.',
  ];
  return linhas.filter((l) => l !== "").join("\n");
}

/**
 * Pedido de uma das chamadas do resto, que também correm em paralelo: "roteiros" (os vídeos) e "geral" (calendário
 * amarrado aos post_id da pauta, contexto inferido, aprendizados, benchmark, o que aprendi e avisos).
 */
export function pedidoDoResto(pauta: PautaPost[], parte: "roteiros" | "geral" = "geral", duracao?: DuracaoVideo | null, op: OpcoesDoPedido = {}): string {
  const n = pauta.length;
  const comum = [
    "PEDIDO DESTA CHAMADA",
    `O lote tem ${n} post${n > 1 ? "s" : ""}, escritos em outras chamadas ao mesmo tempo. Nesta chamada, não escreva posts.`,
    `Os posts do lote: ${pauta.map(resumoDaPauta).join("; ")}.`,
  ];
  if (parte === "roteiros")
    return [
      ...comum,
      `Devolva só os roteiros de vídeo, com as regras do sistema (seção 12). Eles não repetem o assunto de nenhum desses posts: partam de outro item da memória ou de outra fonte. Os roteiros falam com a cliente (nenhum fala de vaga ou de contratar). ${CONECTIVO_NA_FALA} Cada roteiro conta uma história que nenhum post do lote conta.`,
      `Em cada roteiro, ${faixaDosRoteirosJuntos(duracao)}`,
      // Auditoria da Fase 2 (M4): o caminho junto e o refeito também dizem de qual item veio o caso.
      'Em cada roteiro, liste em "memoria_usada" o id do item de memoria_founder que ele conta (vazio se não conta nenhum).',
      ...linhasDosPrincipiosDaPeca(regrasDoItem(op.regras, op.escolhidas), "roteiro", formatoDaRegra("roteiro")),
      'Devolva só este JSON, sem nada fora dele: {"roteiros":[]}.',
    ].join("\n");
  return [
    ...comum,
    "Devolva o resto da saída, com as regras do sistema: calendario, contexto_inferido, aprendizados, benchmark_concorrentes, o_que_aprendi e avisos. Os roteiros saem em outra chamada: não escreva roteiros.",
    `Em calendario.slots, um slot para cada post, com estes post_id e redes: ${pauta.map((p) => `${p.post_id} ${p.rede}`).join(", ")}. A soma de calendario.frequencia_semana bate com ${n}.`,
    'Devolva só este JSON, sem nada fora dele e sem os campos "posts" e "roteiros": {"calendario":{},"contexto_inferido":{},"aprendizados":{},"benchmark_concorrentes":[],"o_que_aprendi":"","avisos":[]}.',
  ].join("\n");
}

/** O roteiro_id que o código põe no k-ésimo roteiro refeito com Reels de origem (pela ordem da resposta). */
export const idDoRoteiroNovo = (k: number) => `origem-novo-v${k + 1}`;

/**
 * Pedido de roteiros novos, quando a checagem tirou algum (vaga ou história de um post) e a pauta ficaria com menos
 * roteiros que o combinado: n roteiros, com outros assuntos e outras histórias que não as da lista. Revisão da R13:
 * com `origens` (os Reels de origem que nenhum roteiro atual usa), o roteiro k segue o Reels k, como na pauta.
 */
export function pedidoDeRoteirosNovos(
  pauta: PautaPost[],
  n: number,
  evitar: string[],
  duracao?: DuracaoVideo | null,
  origens: CandidatoOrigem[] = [],
  historias: { usadas: string[]; livres: { id: string; texto: string }[] } = { usadas: [], livres: [] },
  op: OpcoesDoPedido = {},
): string {
  // Pauta de verificação da R13: o refeito recontava a mesma história (o pedido só levava os ganchos e o ângulo do
  // casamento, que nomeava a história que bateu). Agora leva as histórias já contadas, as livres e o Reels sem ângulo.
  const comOrigem = origens.slice(0, n).map(({ angulo: _angulo, ...c }) => (void _angulo, c));
  return [
    pedidoDoResto(pauta, "roteiros", duracao, op),
    `Escreva ${n === 1 ? "1 roteiro" : `${n} roteiros`}. Não repita o assunto nem a história de nenhuma destas peças da pauta (nem com outras palavras): ${evitar.map((t) => `"${corte(t, 140)}"`).join("; ")}.`,
    ...(historias.usadas.length ? [`Histórias que a pauta já conta (não reconte nenhuma, nem com outras palavras): ${historias.usadas.map((t) => `"${corte(t, 160)}"`).join("; ")}.`] : []),
    historias.livres.length
      ? `Parta de um destes itens de memoria_founder, que nenhuma peça usou: ${historias.livres.map((m) => `${m.id}: "${corte(m.texto, 300)}"`).join(" | ")}.`
      : "Nenhum item da memória está livre: parta do site, do conhecimento do founder ou dos materiais, sem contar caso de cliente.",
    ...comOrigem.flatMap((c, k) => [`Roteiro ${k + 1} da lista (o código o chama de ${idDoRoteiroNovo(k)}; devolva os roteiros nesta ordem):`, ...blocoDaOrigem(c, "roteiro")]),
  ].join("\n");
}

/** Os Reels de origem da pauta dos roteiros que nenhum roteiro atual usa (ids em `usados`), para o roteiro refeito. */
export function origensLivres(roteiros: PautaRoteiro[], usados: string[]): CandidatoOrigem[] {
  const fora = new Set(usados);
  return roteiros.flatMap((r) => (r.origem && !fora.has(r.origem.viral.id) ? [r.origem] : []));
}

/** Revisão da R13: os roteiros sem Reels de origem vão para o log (a auditoria conta "sem_viral_origem"). Devolve quantos. */
export function logSemOrigemDosRoteiros(roteiros: { viral_origem?: unknown }[], onde: string): number {
  const sem = roteiros.filter((r) => !r.viral_origem).length;
  if (sem) console.info(`[analyze] sem_viral_origem: ${sem} de ${roteiros.length} roteiros sem Reels de origem (${onde})`);
  return sem;
}

/**
 * Filtra o "escrevendo" das chamadas paralelas: só passa o do menor post que ainda não saiu, para a tela não
 * pular de um cartão para outro. Posts passam sempre, na ordem em que ficam prontos.
 */
export function coordenarAoVivo(emitir: (e: EventoDoMotor) => void, quantidade: number) {
  const prontos = new Set<number>();
  const pendente = () => {
    for (let i = 0; i < quantidade; i++) if (!prontos.has(i)) return i;
    return -1;
  };
  return (e: EventoDoMotor) => {
    if (e.tipo === "post") {
      prontos.add(e.indice);
      emitir(e);
    } else if (e.tipo !== "escrevendo" || e.indice === pendente()) emitir(e);
  };
}

export interface OpcoesParalelo {
  sistema: string;
  /** "CONTEXTO:\n{...}", igual em todas as chamadas (é o que fica em cache). */
  prefixo: string;
  pauta: PautaPost[];
  /** Recebe o texto de cada post enquanto ele é escrito (tela ao vivo). */
  aoTextoDoPost?: (indice: number) => (delta: string) => void;
  /** Lembretes do que as checagens cobram (lembretesDoPedido), no fim do pedido de cada post. */
  lembretes?: string;
  /** Rodada 17: as regras do motor (as ligadas, ou a lista dada na prova); cada pedido leva as da sua etapa e formato. */
  regras?: readonly RegraMotor[];
  /**
   * Chamado quando cada post fica pronto (o JSON dele, como a chamada devolveu), antes dos outros: a checagem de cada
   * post corre enquanto os outros ainda são escritos. aoPostsProntos espera todas. Falha aqui só vai para o log.
   */
  aoPost?: (indice: number, texto: string) => Promise<void>;
  /**
   * Chamado quando todos os posts terminaram, com o JSON só dos posts (sem o resto), enquanto a chamada do resto
   * segue. Falha aqui só vai para o log.
   */
  aoPostsProntos?: (texto: string) => Promise<void>;
  sinal?: AbortSignal;
  /**
   * Pauta dos roteiros (pautaDosRoteiros): com ela, uma chamada por vídeo, em paralelo, com a história reservada a
   * cada um. Sem ela, os roteiros saem juntos numa chamada só (como até a Rodada 8).
   */
  roteiros?: PautaRoteiro[];
  /** Duração escolhida pelo founder para os vídeos (sem escolha, o padrão de 45 a 60 s). */
  duracao?: DuracaoVideo | null;
  /**
   * 3ª volta da R10 (tempo): chamado quando os roteiros ficam prontos (e já há um post pronto), antes do último post,
   * com o JSON { posts: [um post], roteiros }: a checagem dos roteiros corre junto com a dos posts. Não é esperado.
   */
  aoRoteiros?: (texto: string) => void;
  /**
   * Revisão da R13: o aquecimento do cache já disparado por quem chama (em paralelo com o casamento, que não depende
   * do prefixo); o lote espera ele em vez de aquecer de novo. Sem ele, o lote aquece como antes.
   */
  aquecido?: Promise<unknown>;
}

export interface ResultadoParalelo {
  /** O JSON de saída como a chamada única devolveria. */
  texto: string;
  postsOk: number;
  postsFalhos: number;
}

async function tentarDuasVezes<T>(gerar: (erroAnterior: string) => Promise<string>, ler: (txt: string) => T | null, sinal?: AbortSignal): Promise<T | null> {
  let erro = "";
  for (let t = 0; t < 2; t++) {
    try {
      const r = ler(await gerar(erro));
      if (r) return r;
      erro = "a resposta não veio no JSON pedido";
    } catch (e) {
      if (sinal?.aborted) return null;
      erro = (e as Error).message.slice(0, 200);
      if (/\b(401|403|429)\b/.test(erro)) return null; // chave inválida ou sem cota: não adianta repetir
    }
  }
  return null;
}

/**
 * Aquece o cache e dispara, ao mesmo tempo, uma chamada por post e a do resto. Post que falha tenta de novo uma
 * vez; o que falhar de novo fica de fora. Sem nenhum post, lança erro (quem chama cai na chamada única).
 */
export async function gerarLoteParalelo(llm: LLM, op: OpcoesParalelo): Promise<ResultadoParalelo> {
  if (!llm.gerarComPrefixo) throw new Error("provedor sem chamada com prefixo");
  // R21: guarda o último erro de rede/servidor para o erro final dizer a causa (quem chama espera e tenta de novo, ou para).
  let ultimoErro = "";
  const gerarSemRegistro = llm.gerarComPrefixo.bind(llm);
  const gerar: typeof gerarSemRegistro = async (...args) => {
    try { return await gerarSemRegistro(...args); } catch (e) { ultimoErro = (e as Error).message.slice(0, 200); throw e; }
  };
  await (op.aquecido ? op.aquecido.catch(() => undefined) : llm.aquecer?.(op.sistema, op.prefixo, op.sinal).catch(() => undefined));
  const comErro = (pedido: string, erro: string) => (erro ? `${pedido}\n\nA resposta anterior veio inválida (${erro}). Corrija e devolva só o JSON.` : pedido);

  const pedido = (i: number) => (op.lembretes ? `${pedidoDoPost(op.pauta, i, { regras: op.regras })}\n\n${op.lembretes}` : pedidoDoPost(op.pauta, i, { regras: op.regras }));
  const posts = op.pauta.map((p) =>
    tentarDuasVezes(
      (erro) => gerar(op.sistema, op.prefixo, comErro(pedido(p.indice), erro), {
        aoTexto: erro ? undefined : op.aoTextoDoPost?.(p.indice),
        sinal: op.sinal,
        rotulo: `post-${p.indice + 1}`,
      }),
      (txt) => {
        const bruto = extrairJson(txt) as { posts?: unknown[]; avisos?: unknown[] } | null;
        const post = Array.isArray(bruto?.posts) ? bruto.posts[0] : null;
        if (!post || typeof post !== "object" || !postMotorSchema.safeParse(post).success) return null;
        const avisos = Array.isArray(bruto?.avisos) ? bruto.avisos.filter((a): a is string => typeof a === "string" && !!a.trim()).slice(0, 1) : [];
        // Rodada 9: o id do princípio só vale se estava no pedido deste post (sem pedido, null).
        // A rede é a do leitor da pauta: o modelo não troca (Rodada 10).
        return { post: { ...(post as Record<string, unknown>), post_id: p.post_id, trilho: p.trilho, rede: p.rede, principio_aplicado: principioDoPedido((post as { principio_aplicado?: unknown }).principio_aplicado, p.principios) }, avisos };
      },
      op.sinal,
    ).then(async (r) => {
      if (r && op.aoPost) {
        await op.aoPost(p.indice, JSON.stringify({ posts: [r.post], avisos: r.avisos }))
          .catch((e: unknown) => console.error(`[analyze] checagem do post ${p.indice + 1} falhou ${e instanceof Error ? e.name : "erro"}`));
      }
      return r;
    }),
  );
  const objeto = (txt: string) => {
    const bruto = extrairJson(txt);
    return bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : null;
  };
  // O resto em duas chamadas paralelas (roteiros e geral): com raciocínio na escrita, a chamada única levava 40 a 55 s
  // e atrasava o fim da pauta; separadas, cada uma escreve metade.
  // Pauta dos roteiros presente (mesmo vazia: o founder não grava vídeo) = roteiros por vídeo, sem a chamada conjunta.
  const [geral, roteirosJuntos] = (op.roteiros !== undefined ? (["geral"] as const) : (["geral", "roteiros"] as const)).map((parte) =>
    tentarDuasVezes(
      (erro) => gerar(op.sistema, op.prefixo, comErro(pedidoDoResto(op.pauta, parte, op.duracao, { regras: op.regras, escolhidas: escolhidasDosRoteiros(op.roteiros) }), erro), { sinal: op.sinal, rotulo: `resto-${parte}` }),
      objeto,
      op.sinal,
    ));
  // Rodada 8: um vídeo por chamada, todas juntas, cada uma com a história reservada (a mais longa não segura as outras).
  const roteiros: Promise<Record<string, unknown> | null> = op.roteiros !== undefined
    ? Promise.all(op.roteiros.map((rt) =>
        tentarDuasVezes(
          (erro) => gerar(op.sistema, op.prefixo, comErro(pedidoDoRoteiro(op.pauta, op.roteiros!, rt.indice, op.duracao, { regras: op.regras }), erro), { sinal: op.sinal, rotulo: `roteiro-${rt.indice + 1}` }),
          (txt) => {
            const o = objeto(txt);
            const r = Array.isArray(o?.roteiros) ? o.roteiros[0] : null;
            // A rede do vídeo é a do leitor da pauta: o modelo não troca (Rodada 10).
            // Rodada 13: o roteiro com Reels de origem leva o id do código (a saída casa o viral_origem por ele).
            // Rodada 16 (Lente): os itens da memória reservados ao vídeo que ele usou (a origem sai no fim da cadeia).
            return r && typeof r === "object" ? ({ ...comMemoriaDoRoteiro(r as Record<string, unknown>, { memoria: rt.memoria }), ...(rt.rede ? { rede: rt.rede } : {}), ...(rt.origem || rt.estrategia ? { roteiro_id: idDoRoteiroDeOrigem(rt.indice) } : {}), ...(rt.arquetipo ? { arquetipo: rt.arquetipo } : {}), ...(rt.chamada ? { chamada_tipo: rt.chamada } : {}), principio_aplicado: principioDoPedido((r as { principio_aplicado?: unknown }).principio_aplicado, rt.principios) } as Record<string, unknown>) : null;
          },
          op.sinal,
        ))).then((rs) => {
        const ok = rs.filter((r): r is Record<string, unknown> => r !== null);
        return ok.length ? { roteiros: ok } : null;
      })
    : roteirosJuntos;
  if (op.aoRoteiros) {
    const aoRoteiros = op.aoRoteiros;
    // O primeiro post que fica pronto (a saída precisa de um post para ser lida).
    const primeiro = new Promise<Record<string, unknown> | null>((resolve) => {
      let faltam = posts.length;
      for (const p of posts) p.then((r) => (r ? resolve(r.post) : --faltam === 0 && resolve(null)), () => --faltam === 0 && resolve(null));
    });
    void Promise.all([roteiros, primeiro]).then(([r, p]) => {
      if (!p || !Array.isArray(r?.roteiros) || !r.roteiros.length) return;
      try {
        aoRoteiros(JSON.stringify({ posts: [p], avisos: [], roteiros: r.roteiros }));
      } catch (e) {
        console.error(`[analyze] checagem antecipada dos roteiros falhou ${e instanceof Error ? e.name : "erro"}`);
      }
    }, () => undefined);
  }
  const resto: Promise<Record<string, unknown> | null> = Promise.all([geral, roteiros]).then(([g, r]) =>
    g || r ? { ...(g ?? {}), ...(Array.isArray(r?.roteiros) ? { roteiros: r.roteiros } : {}) } : null);
  const feitos = await Promise.all(posts);
  const ok = feitos.filter((x) => x !== null);
  if (!ok.length) throw new Error(ultimoErro ? `nenhum post válido nas chamadas paralelas (último erro: ${ultimoErro})` : "nenhum post válido nas chamadas paralelas");
  if (op.aoPostsProntos) {
    const soPosts = { posts: ok.map((x) => x.post), avisos: ok.flatMap((x) => x.avisos).slice(0, 3) };
    await op.aoPostsProntos(JSON.stringify(soPosts)).catch((e: unknown) => console.error(`[analyze] posts prontos falhou ${e instanceof Error ? e.name : "erro"}`));
  }
  const r = await resto;
  const avisosResto = Array.isArray(r?.avisos) ? (r!.avisos as unknown[]).filter((a): a is string => typeof a === "string") : [];
  const saida = {
    ...(r ?? {}),
    posts: ok.map((x) => x.post),
    avisos: [...ok.flatMap((x) => x.avisos), ...avisosResto].slice(0, 3),
  };
  return { texto: JSON.stringify(saida), postsOk: ok.length, postsFalhos: feitos.length - ok.length };
}
