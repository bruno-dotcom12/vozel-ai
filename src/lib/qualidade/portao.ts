import { rotulosDeFontePublicadosR20 } from "./rotulos-fonte-r20";
import { casoCompostoComConferenciaObrigatoria, decisoesBrunoR20Ligada, REGRA_JARGAO_R20 } from "@/lib/motor/decisoes-bruno";
import { decisoesBrunoR21Ligada, REGRA_SIGLA_R21 } from "@/lib/motor/decisoes-bruno-r21";
import { plateiaNoPost, regraDaPlateia } from "./plateia-r21";
// Portão de qualidade da Rodada 10 (A1): regras em código, sem IA, que rodam antes de o post sair. Cada regra devolve
// um motivo com código, o que o modelo corrige e o aviso em português simples para o founder. Post reprovado volta ao
// modelo uma vez só com os motivos (aplicarPortao); se reprovar de novo, sai com o item de revisão do portão, que
// bloqueia a peça (motor/revisao.ts). Casos de teste: as 156 notas do Bruno (tests/portao-r10.test.ts).
import type { LLM } from "@/lib/llm";
import { NICHOS_SAUDE, type Nicho, type PostGerado, type TemplateId } from "@/lib/types";
import { corrigirTiques, temTique, TIQUES_R10, type ResultadoTiques, type Tique } from "@/lib/aprendizado/tiques";
import type { CampoMedido, Estouro, MarcaMedida } from "@/lib/render/mede";
import { NOMES_AMBIGUOS, NOMES_COMUNS } from "./nomes";
import { formulasDoTexto, mesmoAssunto, nomeDaFormula } from "./repeticao";
import { guardaMarca } from "./guarda-marca";
import { cenariosInventados } from "./cenarios";
import type { ReceitaViral } from "@/lib/radar/analise-contrato";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { dentroDaFaixa, ehBastidor, faixaDeLaminas, MAX_LAMINAS_BASTIDOR, receitaCurta } from "@/lib/motor/laminas";
import { frasesDoTeto, MAX_PALAVRAS_TWEET_DO_FIO, MAX_PALAVRAS_CAUSA, palavrasDaLamina, REGRA_DA_LAMINA, MAX_FRASES_GANCHO_ESTRATEGIA, MAX_FRASES_PRIMEIRO_TWEET, MAX_PALAVRAS_GANCHO_ESTRATEGIA, MAX_PALAVRAS_GANCHO_RESERVA, MAX_PALAVRAS_TWEET_RESERVA, PALAVRAS_RODAPE_CAPA, salvarPedeItem, tetoDoGanchoPeloDna, tetoDoTweet } from "@/lib/motor/regua";
import { moldeCopiado, textosDoViralRegistrado, trechoCopiado, PALAVRAS_SEGUIDAS_COPIA, type TextosDoViral } from "./copia";
import { AVISO_DA_MARCA, COMO_CORRIGIR, ehAforismo, MARCAS_IA, marcasDaPeca, SIGLAS_COMUNS, type AchadoIa, type MarcaIa, type PecaParaMarcas } from "./marcas-ia";
import { leituraFria, PROMETE_CONTA } from "./leitura-fria";
import { INSTRUCAO_DA_CHAMADA, nomeDaChamada, tiposNoFim } from "@/lib/motor/chamadas";
import { grifoCortaNome } from "@/lib/render/visual";
import { dividirLaminas } from "@/lib/motor/divisor";
import { frasesDaLinha } from "@/lib/motor/pontuacao";
import { FORMAS_EM_SERIE } from "@/lib/motor/formas";
import { portaoR16, type CodigoR16, type ContextoR16 } from "./portao-r16";
import { alertasDoTexto } from "./portao-claro";
import { notasR19Ligada } from "@/lib/motor/notas-r19";
import {
  batidasDe, chamadaDoPost, ehLaminaDeLista, tetoDaLaminaDoPost, palavrasVisiveis, ehPrint, MAX_PALAVRAS_LISTA_LAMINA, ganchoDaCapa, normalizar, PALAVRAS_CONCRETO, PALAVRAS_VAZIAS, palavraRepetida, palavrasDe, provaSoNaLegenda as provaDaLegenda, RE_DE_FORA, RE_REGIONAL,
  temConcretoNoInicio, textoDasLaminas,
} from "./medidas";

export type CodigoPortao =
  | "rotulo-fonte-publicado"
  | "placeholder"
  | "ingles"
  | "cortado"
  | "gancho-longo"
  | "print-x-longo"
  | "tique"
  | "promessa-contavel"
  | "salve-sem-item"
  | "rotulo-duplicado"
  | "paciente-identificavel"
  | "estouro-card"
  | "parede-de-texto"
  | "cta-no-meio"
  | "cta-rede-errada"
  | "sem-item-salvavel"
  | "nome-inventado"
  | "formula-bloqueada"
  | "formula-repetida"
  | "assunto-repetido"
  | "checagem-ia"
  | "concorrente-citado"
  | "assunto-repetido-no-lote"
  | "plateia-generica"
  | "lista-do-servico"
  | "caso-sem-numero"
  | "tela-promete"
  // 3ª volta da R10.
  | "gancho-do-dono"
  | "aponta-sem-foto"
  // Rodada 10: roteiros de vídeo (portao-roteiro.ts).
  // Rodada 16 (Lente): a história do roteiro contada até o fim (a chamada usa os códigos únicos de portao-r16.ts).
  | "historia-sem-causa"
  | "causa-longe-da-virada"
  | "caso-raso"
  | "historia-sem-o-que-fazer"
  | "causa-sem-nucleo"
  | "gancho-enchimento"
  | "gancho-tela-ausente"
  | "tela-cortada"
  | "fala-repetida"
  | "pra-para"
  | "linguagem-exclui"
  | "sem-chamada-final"
  | "pitch-demais"
  | "legenda-copia"
  | "sem-prova-visual"
  // Rodada 13: a régua das notas do Bruno e o viral de origem.
  | "rotulo-repete-destaque"
  | "dinheiro-sem-moeda"
  | "capa-rodape-longo"
  | "lista-repetida-no-lote"
  | "esqueleto-diferente"
  | "cenario-inventado"
  // Pauta de verificação da R13: slide que promete itens (perguntas, passos, sinais) e não entrega.
  | "slide-promete"
  // Rodada 14: trecho longo copiado do texto do viral de origem (gancho, lâminas, fala, transcrição, apoios).
  | "copia-do-viral"
  // Rodada 14, volta 1 do juiz: a peça lida a frio (qualidade/leitura-fria.ts).
  | "narrador-trocado"
  | "capa-promete"
  | "slide-depende-do-visual"
  | "historia-so-na-legenda"
  | "caso-fora-de-ordem"
  | "tweet-sem-contraste"
  | "numero-sem-unidade"
  | "aponta-pro-nada"
  | "isca-sem-material"
  | "caso-sem-valor"
  // Rodada 15 (Forja): sigla ou nome de sistema na tela, carrossel com mais de 10 lâminas, lâmina com mais de ~45 palavras.
  | "sigla-na-tela"
  // R21 (Vegpet p2): reação do público afirmada como fato (muita gente, todo mundo), sem dado das fontes.
  | "plateia-no-post"
  | "laminas-demais"
  | "lamina-longa"
  | "lamina-sem-titulo"
  // Juiz da amostra final da R15 (pedidos explícitos do Bruno): chamada clara no fim da arte e da legenda, nada do
  // bastidor da máquina na tela, grifo que não corta nome, print em 1ª pessoa assinado por gente.
  | "fim-sem-chamada"
  | "bastidor-na-tela"
  | "grifo-corta-nome"
  | "eu-sem-autor"
  // Rodada 15: a checagem barata por IA (checagem-ia.ts) da costura e do anti-marketing: aviso e uma reescrita.
  | "costura-ia"
  | "anti-marketing-ia"
  | "isca-fora-do-material"
  | "capa-repete-titulo"
  | "chamada-fora-do-tipo"
  | "copia-do-concorrente"
  | "termo-ia"
  | "contradicao-ia"
  | "gancho-com-comentario"
  | "fio-sem-chamada"
  // Rodada 15B (F): as regras do prompt do Bruno (gancho, prova numa lâmina, lista que repete, regionalismo).
  | "gancho-repete-palavra"
  | "gancho-pergunta-longa"
  | "prova-so-na-legenda"
  | "lista-repete-lamina"
  | "regionalismo"
  | "gancho-abstrato"
  // Rodada 15C (as marcas de IA que o Bruno apontou, como princípio): o texto que se anuncia e o rótulo de aula.
  | "texto-se-anuncia"
  // Rodada 15C, Fase 3 (prova de pets: "Conta aqui nos comentários" passou): chamada genérica barrada sempre.
  | "chamada-generica"
  | "marca-no-meio-da-serie"
  // Rodada 15C, Fase 3 (o Maestro leu a amostra): gancho pelo nome do cliente, lâmina do meio que explica, caso de
  // cliente na forma em série e título que é só nome de pessoa e marca.
  | "gancho-abre-pelo-nome"
  | "lamina-explica"
  | "caso-na-serie"
  | "titulo-so-nome"
  // Conserto (b) do Maestro: a última lâmina da série vira folheto; frase de efeito e pergunta retórica no fim da lâmina.
  | "fim-da-serie-longo"
  | "fecho-de-efeito"
  // Fase 3: bastidor de founder é imagem única ou carrossel curto.
  | "bastidor-longo"
  | "rotulo-de-aula"
  // Rodada 15B (Lente): as mesmas regras no roteiro de vídeo (fala curta e jargão de consultor).
  | "fala-longa"
  | "jargao-consultor"
  // Rodada 16 (Forja): a causa longa, a chamada que capta, de folheto ou solta no direct, o sujeito abstrato e o caso
  // sem origem na memória (qualidade/portao-r16.ts).
  | CodigoR16
  // Rodada 14: as marcas de texto de IA (qualidade/marcas-ia.ts), conferidas em toda peça, com conta ou sem.
  | MarcaIa;

/**
 * Pauta de verificação da R13: quem cada regra serve. Critério:
 * - "founder": o founder precisa agir, porque só ele resolve (foto que falta, fato, nome ou caso a confirmar,
 *   [PREENCHER], promessa ou dado sensível, concorrente) ou porque sobrou um defeito que quem lê enxerga (texto
 *   cortado, palavra em inglês, texto que não cabe, promessa sem entrega, rede errada);
 * - "interno": a régua do motor (aderência ao esqueleto do viral, tamanho do gancho, tiques, variedade do lote, item
 *   salvável, caso com número, rodapé da capa). O portão pede uma reescrita; se ainda ficar fora, o post segue sem
 *   aviso e o log conta (`<codigo>_apos_reescrita`; o esqueleto, `esqueleto_fora_apos_reescrita`).
 * Record: regra nova sem classe não compila.
 */
export const CLASSE_DO_CODIGO: Record<CodigoPortao, "interno" | "founder"> = {
  // Rodada 16 (Lente): a régua da história do roteiro é interna.
  "historia-sem-causa": "interno",
  "causa-longe-da-virada": "interno",
  "caso-raso": "interno",
  "historia-sem-o-que-fazer": "interno",
  "causa-sem-nucleo": "interno",
  "rotulo-fonte-publicado": "founder",
  placeholder: "founder",
  ingles: "founder",
  cortado: "founder",
  "gancho-longo": "interno",
  "print-x-longo": "interno",
  tique: "interno",
  "promessa-contavel": "founder",
  "salve-sem-item": "founder",
  "rotulo-duplicado": "founder",
  "paciente-identificavel": "founder",
  "estouro-card": "founder",
  "parede-de-texto": "interno",
  "cta-no-meio": "interno",
  "cta-rede-errada": "founder",
  "sem-item-salvavel": "interno",
  "nome-inventado": "founder",
  "formula-bloqueada": "interno",
  "formula-repetida": "interno",
  "assunto-repetido": "interno",
  "checagem-ia": "founder",
  "concorrente-citado": "founder",
  "assunto-repetido-no-lote": "interno",
  "plateia-generica": "interno",
  "lista-do-servico": "interno",
  "caso-sem-numero": "interno",
  "tela-promete": "founder",
  "gancho-do-dono": "interno",
  "aponta-sem-foto": "founder",
  "gancho-enchimento": "interno",
  "gancho-tela-ausente": "interno",
  "tela-cortada": "founder",
  "fala-repetida": "interno",
  "pra-para": "interno",
  "linguagem-exclui": "founder",
  "sem-chamada-final": "interno",
  "pitch-demais": "interno",
  "legenda-copia": "interno",
  "sem-prova-visual": "interno",
  "rotulo-repete-destaque": "interno",
  "dinheiro-sem-moeda": "interno",
  "capa-rodape-longo": "interno",
  "lista-repetida-no-lote": "interno",
  "esqueleto-diferente": "interno",
  "cenario-inventado": "founder",
  "slide-promete": "founder",
  "copia-do-viral": "interno",
  // Rodada 14, volta 1 do juiz. Quem lê vê: a arte e a legenda com pessoas diferentes, a promessa sem entrega e a isca
  // de material sem material (founder). O resto é régua de escrita: reescrita, e o que sobrar vai para o log.
  "narrador-trocado": "founder",
  "capa-promete": "founder",
  "isca-sem-material": "founder",
  "slide-depende-do-visual": "interno",
  "historia-so-na-legenda": "interno",
  "caso-fora-de-ordem": "interno",
  "tweet-sem-contraste": "interno",
  "numero-sem-unidade": "interno",
  "aponta-pro-nada": "interno",
  "caso-sem-valor": "interno",
  // Rodada 15: régua de escrita (reescrita; o que sobrar vai para o log).
  "sigla-na-tela": "interno",
  "plateia-no-post": "interno",
  "laminas-demais": "interno",
  "lamina-longa": "interno",
  "lamina-sem-titulo": "interno",
  "fim-sem-chamada": "interno",
  "bastidor-na-tela": "interno",
  "grifo-corta-nome": "interno",
  "eu-sem-autor": "interno",
  "costura-ia": "interno",
  "anti-marketing-ia": "interno",
  "isca-fora-do-material": "interno",
  "capa-repete-titulo": "interno",
  "chamada-fora-do-tipo": "interno",
  "copia-do-concorrente": "interno",
  "termo-ia": "interno",
  "contradicao-ia": "interno",
  "gancho-com-comentario": "interno",
  "fio-sem-chamada": "interno",
  "gancho-repete-palavra": "interno",
  "gancho-pergunta-longa": "interno",
  "prova-so-na-legenda": "interno",
  "lista-repete-lamina": "interno",
  "regionalismo": "interno",
  "gancho-abstrato": "interno",
  "texto-se-anuncia": "interno",
  "chamada-generica": "interno",
  "marca-no-meio-da-serie": "interno",
  "gancho-abre-pelo-nome": "interno",
  "lamina-explica": "interno",
  "caso-na-serie": "interno",
  "titulo-so-nome": "interno",
  "fim-da-serie-longo": "interno",
  "fecho-de-efeito": "interno",
  "bastidor-longo": "interno",
  "rotulo-de-aula": "interno",
  "fala-longa": "interno",
  "jargao-consultor": "interno",
  // Rodada 16: a régua da história e da chamada é interna (reescrita; o que sobrar vai para o log). A chamada que capta
  // num nicho com conselho fica com o founder: só ele confirma.
  "causa-longa": "interno",
  "chamada-folheto": "interno",
  "direct-solto": "interno",
  "sujeito-abstrato": "interno",
  "chamada-que-capta": "founder",
  // Conserto cirúrgico: régua interna (o conserto cirúrgico e a reescrita do portão atacam; o que sobrar vai ao log).
  "chamada-so-comentario": "interno",
  "folheto-ficha": "interno",
  // Auditoria da Fase 2 (A5): régua interna (reescrita e log) enquanto o falso positivo não estiver medido.
  "caso-sem-origem": "interno",
  // Texto claro (qualidade/portao-claro.ts): régua interna; a reescrita do portão e o conserto cirúrgico atacam, o que
  // sobrar vai para o log.
  "molde-a-mostra": "interno",
  "enumeracao-sem-verbo": "interno",
  "tempo-refrao": "interno",
  "termo-sem-explicacao": "interno",
  "post-longo": "interno",
  // Consertos da amostra v2: a frase partida entre título e texto, o "eu" na frente e o personagem sem papel.
  "titulo-cortado": "interno",
  "eu-na-frente": "interno",
  "personagem-sem-papel": "interno",
  // Rodada 14: régua de voz do motor. O portão pede uma reescrita; o que sobrar vai para o log, não para o founder.
  ...(Object.fromEntries(MARCAS_IA.map((m) => [m, "interno"])) as Record<MarcaIa, "interno">),
};

/** A regra vira aviso para o founder (código desconhecido também: na dúvida, ele vê). */
export const codigoParaFounder = (c: string): boolean => CLASSE_DO_CODIGO[c as CodigoPortao] !== "interno";

/** Como o log e a auditoria contam a regra interna que a reescrita não resolveu. */
export const rotuloInterno = (c: string) => (c === "esqueleto-diferente" ? "esqueleto_fora_apos_reescrita" : `${c.replace(/-/g, "_")}_apos_reescrita`);

/**
 * Separa os motivos: os do founder viram o item de revisão; os internos só vão para o log (`[portao] interno: <id>
 * <rotulos>`), quando `log` (o fim da pauta), para a auditoria contar.
 */
export function soDoFounder<T extends { codigo: string }>(id: string, motivos: T[], log = true): T[] {
  const internos = [...new Set(motivos.filter((m) => !codigoParaFounder(m.codigo)).map((m) => rotuloInterno(m.codigo)))];
  if (log && internos.length) console.info(`[portao] interno: ${id} ${internos.join(",")}`);
  return motivos.filter((m) => codigoParaFounder(m.codigo));
}

export interface Reprovacao extends Tique {
  codigo: CodigoPortao;
}

/** Contrato com a medição do card da Vitral (render/mede.ts): lista vazia = cabe. */
export type { CampoMedido, Estouro };
export type MedeCard = (
  post: PostGerado,
  template: TemplateId,
  marca?: MarcaMedida,
) => Estouro[];

export interface ContextoPortao extends ContextoR16 {
  nicho?: Nicho | string | null;
  /** Volta final: os textos conhecidos dos concorrentes da conta (o portão contra cópia). */
  textosDosConcorrentes?: string[];
  /** Nicho de saúde (sem isso, decide por NICHOS_SAUDE). */
  saude?: boolean;
  marca?: MarcaMedida;
  /** Nomes próprios e termos que não contam como inglês nem como paciente (produto, cidade, termo do nicho). */
  ignorar?: string[];
  /** Medição do card (da Vitral). Sem ela, o portão não mede estouro. */
  mede?: MedeCard;
  /**
   * [PREENCHER] fica fora do portão: o prompt pede esse marcador quando falta um dado do founder, e a revisão de
   * sempre já bloqueia a peça com ele (ITEM_PREENCHER). Chaves e colchetes vazios continuam.
   */
  ignorarPreencher?: boolean;
  /**
   * Rodada 10 (A3): o texto da memória e dos materiais da marca (site, conhecimento do founder, Instagram, áudio).
   * Personagem com nome que não está aqui foi inventado. Sem ele, a regra do nome não roda.
   */
  fontes?: string;
  /** Rodada 10 (A4): fórmulas que a marca usou nos últimos 15 posts ou que outra marca usou nesta semana (ids). */
  formulasBloqueadas?: string[];
  /** Rodada 10 (A4): assuntos que já saíram 2 vezes nos últimos 15 posts da marca. */
  assuntosEsgotados?: string[];
  /**
   * Rodada 10, segunda volta: os números de cada item da memória (por id). O post que usou um caso com número e
   * perdeu o número reprova: o caso é o centro, a lista nasce dele.
   */
  numerosDaMemoria?: Map<string, string[]>;
  /** Rodada 10 (Forja): nomes de concorrente desta marca (guarda-marca.ts) e se o founder pediu a comparação por escrito. */
  concorrentes?: string[];
  citaConcorrente?: boolean;
  /**
   * 3ª volta da R10: o público final da marca é dono de negócio pequeno (publicoEhDono). Sem isso, o gancho de quem
   * escreve para o cliente final não fala de dono para dono (pró-labore, cobrar pouco, aperto do negócio).
   */
  publicoDono?: boolean;
  /** 3ª volta da R10: as fotos reais da conta (ids). Texto que aponta para a imagem só com uma delas no post. */
  fotosReais?: Set<string>;
  /** Rodada 13: a receita do viral de origem pelo id (o esqueleto que o post segue). Sem ela, a regra não roda. */
  receitaDe?: (id: string) => ReceitaViral | undefined;
  /** Rodada 14: palavras do público da marca (o gancho que nomeia o público mira o leitor, no placar do gancho). */
  publicoTermos?: string[];
  /**
   * Rodada 14 (auditoria, achado 9): os textos de um viral pelo id (o gancho e o que o pedido mostrou dele). Sem ele,
   * vale o registro do lote (qualidade/copia.ts), preenchido por radar/origem.ts.
   */
  textosDoViral?: (id: string) => TextosDoViral | undefined;
  /**
   * Rodada 15B: o regionalismo que a marca usa ("gaúcho", ...) ou null quando ela não usa: sem ele, "teu", "bah", "tri"
   * reprovam; com ele, reprovam quando a chamada fala com gente de fora da região. Sem a informação (undefined), a regra
   * não roda.
   */
  regionalismo?: string | null;
}

/** Começo do item de revisão do portão (bloqueia a peça: motor/revisao.ts), em português simples. */
export const PREFIXO_PORTAO = "Antes de publicar, confira";
/** O começo de antes (pautas guardadas até a pauta de verificação da R13): continua valendo na leitura. */
export const PREFIXO_PORTAO_ANTIGO = "Não passou na conferência de qualidade";
/** O item é do portão (o de agora ou o das pautas guardadas). */
export const ehItemDoPortao = (x: string) => x.startsWith(PREFIXO_PORTAO) || x.startsWith(PREFIXO_PORTAO_ANTIGO);
/** Teto do gancho sem DNA do viral (com DNA, tetosDoPost: o tamanho do gancho do viral com folga). */
export const MAX_PALAVRAS_GANCHO = MAX_PALAVRAS_GANCHO_RESERVA;
/**
 * Frases no gancho (decisão do Bruno, 01/10): até 2 frases curtas, somando até 12 palavras. Nas notas dele, os ganchos
 * curtos de 2 frases ("900 fotos no casamento. Entreguei 140.") tiveram a maior nota de gancho (3,6 contra 2,8).
 */
export const MAX_FRASES_GANCHO = 2;
/** Teto do tweet sem DNA do viral (com DNA, tetosDoPost). */
export const MAX_PALAVRAS_PRINT_X = MAX_PALAVRAS_TWEET_RESERVA;

export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const REDES: Record<string, string> = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" };

/** Um texto visível da peça e o lugar dele em português ("no gancho", "na cena 3"). Vale para post e roteiro. */
export interface TextoDoPost {
  onde: string;
  tipo: "gancho" | "titulo" | "texto" | "legenda";
  texto: string;
}

/** Todos os textos visíveis do post, com o lugar em português ("no gancho", "no slide 2", "na legenda do X"). */
function textosDoPost(p: PostGerado): TextoDoPost[] {
  return [
    { onde: "no gancho", tipo: "gancho" as const, texto: p.gancho ?? "" },
    ...(p.slides ?? []).flatMap((s, i) => [
      { onde: i === 0 ? "no título da capa" : `no título do slide ${i + 1}`, tipo: "titulo" as const, texto: s.titulo ?? "" },
      { onde: i === 0 ? "no texto da capa" : `no texto do slide ${i + 1}`, tipo: "texto" as const, texto: s.texto ?? "" },
    ]),
    ...Object.entries(p.legendas ?? {}).map(([rede, texto]) => ({ onde: `na legenda do ${REDES[rede] ?? rede}`, tipo: "legenda" as const, texto: texto ?? "" })),
  ].filter((t) => t.texto.trim());
}

const curto = (t: string, n = 80) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t);

/** Palavras (sem acento, minúsculas) da marca e do que o contexto manda ignorar. */
function termosIgnorados(ctx: ContextoPortao): Set<string> {
  const fontes = [ctx.marca?.nome ?? "", ctx.marca?.arroba ?? "", ...(ctx.ignorar ?? [])];
  return new Set(fontes.flatMap((f) => semAcento(f).split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 2));
}

// ---------- Regras ----------

const PLACEHOLDERS: [RegExp, boolean][] = [
  [/\[\s*PREENCHER[^\]]*\]/i, true],
  [/\{\{[^}]*\}\}/, false],
  [/\[\s*\]/, false],
  [/\[[A-ZÁÉÍÓÚÂÊÔÃÕÇ_ ]{3,30}\]/, false],
];

export function placeholder(textos: TextoDoPost[], ctx: ContextoPortao): Reprovacao[] {
  const out: Reprovacao[] = [];
  for (const t of textos) {
    for (const [re, ehPreencher] of PLACEHOLDERS) {
      if (ehPreencher && ctx.ignorarPreencher) continue;
      const m = re.exec(t.texto);
      if (!m) continue;
      out.push({
        codigo: "placeholder",
        corrigir: `marcador sobrando ${t.onde} ("${m[0]}"): reescreva a frase sem ele, sem inventar número, nome ou fato que o texto não tenha`,
        aviso: `ficou um trecho para completar ${t.onde}`,
      });
      break;
    }
  }
  return out;
}

/**
 * Palavras comuns em inglês que nunca são português. De fora: as que existem em português ("for", "come", "more",
 * "some", "time", "real", "case", "data", "to", "look", "show", "top") e os termos emprestados que o nicho usa
 * (check-up, feedback, delivery, post, reels, site, link).
 */
const INGLES = new Set([
  "only", "just", "the", "and", "with", "without", "about", "because", "but", "now", "then", "here", "there", "what",
  "why", "how", "when", "where", "which", "who", "really", "very", "actually", "maybe", "anyway", "sorry", "please",
  "thanks", "this", "that", "these", "those", "your", "you", "our", "they", "their", "will", "would", "should", "could",
  "every", "never", "always", "still", "already", "though", "although", "from", "into", "have", "has", "been", "being",
  "get", "got", "need", "want", "know", "think", "first", "last", "next", "after", "before", "less", "any", "many",
  "much", "other", "also", "too", "again", "even", "ever", "yet", "since", "until", "while", "today", "tomorrow",
  "yesterday", "everything", "nothing", "something", "anything", "everyone", "someone", "people", "things", "thing",
  "make", "made", "take", "going", "gonna", "wanna", "is", "are", "was", "were", "it", "we", "she", "my", "by", "or",
  "if", "in", "on", "at", "of", "it's", "don't", "can't", "i'm", "you're", "we're", "isn't", "doesn't", "won't", "let's",
]);

/** Trecho entre aspas (citação, slogan) não conta. */
const ENTRE_ASPAS = /"[^"\n]{1,80}"|“[^”\n]{1,80}”|«[^»\n]{1,80}»/g;

export function ingles(textos: TextoDoPost[], ctx: ContextoPortao): Reprovacao[] {
  const ignorar = termosIgnorados(ctx);
  const out: Reprovacao[] = [];
  for (const t of textos) {
    const tokens = t.texto.replace(ENTRE_ASPAS, " ").split(/\s+/).filter(Boolean);
    const limpa = (x: string | undefined) => (x ?? "").replace(/^[^\p{L}']+|[^\p{L}']+$/gu, "").replace(/’/g, "'");
    // Vizinho em inglês ou com maiúscula: é nome de pesquisa, título ou marca ("State of the Global Workplace").
    const vizinhoDeNome = (x: string | undefined) => !!x && !/[.!?:]$/.test(x) && (INGLES.has(limpa(x).toLowerCase()) || /^\p{Lu}/u.test(limpa(x)));
    for (const [k, token] of tokens.entries()) {
      // Hashtag, @, link, domínio e palavra composta ("on-line") ficam de fora.
      if (/^[#@]/.test(token) || /:\/\/|www\.|\w\.\w|-/.test(token)) continue;
      const w = limpa(token).toLowerCase();
      if (!INGLES.has(w) || ignorar.has(w)) continue;
      if (vizinhoDeNome(tokens[k - 1]) || (!/[.!?:,;]$/.test(token) && vizinhoDeNome(tokens[k + 1]))) continue;
      const i = t.texto.indexOf(token);
      out.push({
        codigo: "ingles",
        corrigir: `palavra em inglês "${token.replace(/[^\p{L}']/gu, "")}" ${t.onde} ("${curto(t.texto.slice(Math.max(0, i - 20), i + 60).trim())}"): troque pela palavra em português`,
        aviso: `palavra em inglês no meio do texto ${t.onde}`,
      });
      break;
    }
  }
  return out;
}

/**
 * Palavras que não fecham frase: texto que termina nelas foi cortado. De fora as que fecham ("cada um", "era meu",
 * "e quando", "essa").
 */
export const FIM_CORTADO = new Set([
  "de", "da", "do", "das", "dos", "em", "no", "na", "nos", "nas", "para", "pra", "pro", "por", "pelo", "pela", "pelos",
  "pelas", "com", "sem", "a", "o", "as", "os", "e", "ou", "que", "se", "mas", "como", "ao", "aos", "à", "às", "entre",
  "sobre", "lhe",
]);
const FECHA = /[.!?…)"”»'*:]$|\p{Extended_Pictographic}️?$/u;
/** Texto de slide com mais palavras que isto é prosa: precisa fechar com pontuação. */
const PROSA = 25;
/** Última linha da legenda com até isto de palavras e sem ponto é título, não frase cortada. */
const LINHA_CURTA = 8;

function cortado(textos: TextoDoPost[]): Reprovacao[] {
  const out: Reprovacao[] = [];
  for (const t of textos) {
    const s = t.texto.trim();
    if (FECHA.test(s)) continue;
    const ultimo = s.split(/\s+/).pop() ?? "";
    // Legenda que fecha com hashtag, @ ou link está inteira.
    if (/^[#@]|:\/\/|www\./.test(ultimo)) continue;
    const fimRuim = FIM_CORTADO.has(ultimo.toLowerCase().replace(/[^\p{L}]/gu, ""));
    // Sem ponto no fim: na legenda, só quando a última linha é uma frase longa (linha curta é título de slide que o
    // motor juntou à legenda); no slide, só quando o texto é prosa.
    const ultimaLinha = s.split("\n").pop() ?? "";
    const semPonto = (t.tipo === "legenda" && palavras(ultimaLinha).length > LINHA_CURTA) || (t.tipo === "texto" && palavras(s).length > PROSA);
    if (!fimRuim && !semPonto) continue;
    out.push({
      codigo: "cortado",
      corrigir: `texto cortado no fim ${t.onde} ("...${s.slice(-40).trim()}"): termine a frase`,
      aviso: `texto cortado no meio da frase ${t.onde}`,
    });
  }
  return out;
}

/**
 * Frases do texto: ponto, exclamação, interrogação ou reticências seguidos de espaço ou do fim. Rodada 15B: a quebra de
 * linha também fecha a frase (a pontuação da régua põe cada frase e cada batida do gancho numa linha, sem ponto).
 */
export const frases = (t: string) => t.split(/[.!?…]+(?=\s|$)|\n+/).filter((f) => /[\p{L}\p{N}]/u.test(f)).length;

/**
 * Rodada 14 (auditoria, achado 5): os tetos do post. Com o DNA do viral de origem, o gancho (e o tweet do print) segue
 * o tamanho do gancho do viral com ~20% de folga (motor/regua.ts, o mesmo do pedido); sem DNA, a reserva de sempre
 * (12 palavras em até 2 frases; tweet de 20).
 */
export function tetosDoPost(p: Pick<PostGerado, "viral_origem" | "estrategia_assunto">): { gancho: number; frases: number; tweet: number; primeiroTweet: number } {
  // Rodada 15B (decisão do Bruno, opção B): o gancho de capa (carrossel e imagem) e o do estrategista vão até 12 palavras
  // em até 2 batidas, mesmo com viral de origem longo; no print e no fio, o primeiro tweet vai até 20 (ou o do viral).
  const primeiroTweet = Math.min(MAX_PALAVRAS_TWEET_RESERVA, tetoDoTweet(p.viral_origem));
  if (p.estrategia_assunto) return { gancho: MAX_PALAVRAS_GANCHO_ESTRATEGIA, frases: MAX_FRASES_GANCHO_ESTRATEGIA, tweet: Math.max(MAX_PALAVRAS_TWEET_RESERVA, tetoDoTweet(p.viral_origem)), primeiroTweet: MAX_PALAVRAS_TWEET_RESERVA };
  const dinamico = tetoDoGanchoPeloDna(p.viral_origem);
  const gancho = Math.min(dinamico ?? MAX_PALAVRAS_GANCHO, MAX_PALAVRAS_GANCHO);
  return { gancho, frases: Math.min(dinamico ? frasesDoTeto(dinamico) : MAX_FRASES_GANCHO, MAX_FRASES_GANCHO), tweet: tetoDoTweet(p.viral_origem), primeiroTweet };
}

function ganchoLongo(p: PostGerado): Reprovacao[] {
  if (decisoesBrunoR20Ligada()) return [];
  // Rodada 15B (régua comum, medidas.ts): o gancho é o que aparece na capa (o título, mais o subtítulo quando ele é a
  // segunda batida; no print e no fio, o primeiro tweet), com as batidas contadas como o avaliador conta.
  const alvos = [{ onde: "o gancho", texto: ganchoDaCapa(p) }];
  const tetos = tetosDoPost(p);
  // No print e no fio, o gancho é o primeiro tweet (a lâmina inteira): até 20 palavras.
  const tweet = p.template === "print-x" || !!p.fio;
  const teto = tweet ? { gancho: tetos.primeiroTweet, frases: MAX_FRASES_PRIMEIRO_TWEET } : tetos;
  const out: Reprovacao[] = [];
  for (const a of alvos) {
    const n = palavrasDe(a.texto).length;
    const f = batidasDe(a.texto);
    if (n <= teto.gancho && f <= teto.frases) continue;
    out.push({
      codigo: "gancho-longo",
      corrigir: `${a.onde} tem ${n} palavras e ${f} ${f === 1 ? "frase" : "frases"}: deixe até ${teto.gancho} palavras no total, em ${teto.frases === 2 ? "uma ou duas frases curtas" : `até ${teto.frases} frases curtas`}, com a parte mais forte`,
      aviso: `${a.onde} passa de ${teto.gancho} palavras ou de ${teto.frases === 2 ? "duas" : teto.frases} frases`,
    });
  }
  return out;
}

function printXLongo(p: PostGerado): Reprovacao[] {
  if (decisoesBrunoR20Ligada()) return [];
  if (p.template !== "print-x") return [];
  const s = p.slides?.[0];
  const tweet = (s?.texto?.trim() || s?.titulo?.trim()) ?? "";
  const n = palavras(tweet).length;
  const teto = tetosDoPost(p).tweet;
  if (n <= teto) return [];
  return [{
    codigo: "print-x-longo",
    corrigir: `o tweet da arte tem ${n} palavras: deixe só a frase mais forte, até ${teto} palavras; o resto fica na legenda`,
    aviso: `o tweet da arte passa de ${teto} palavras`,
  }];
}

export function tiques(textos: TextoDoPost[]): Reprovacao[] {
  const out: Reprovacao[] = [];
  for (const tique of TIQUES_R10) {
    const onde = textos.filter((t) => temTique(t.texto, tique)).map((t) => t.onde);
    if (!onde.length) continue;
    out.push({
      codigo: "tique",
      corrigir: `"${tique}" ${onde.join(", ")}: tire a expressão e reescreva a frase dizendo o fato, sem trocar por outra muleta`,
      aviso: `a expressão "${tique}" ${onde[0]}`,
    });
  }
  return out;
}

const NUMEROS: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const POR_EXTENSO = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];
/**
 * Coisas que se contam numa lista (não unidade de medida: minutos, dias, anos, reais; nem o que a história conta:
 * "tentou em três lugares").
 */
const CONTAVEIS = "perguntas|passos|dicas|erros|sinais|coisas|motivos|razoes|formas|maneiras|itens|regras|mitos|segredos|etapas|truques|habitos|cuidados|licoes|ideias|exemplos|documentos|pontos|lanches|exames|tipos|estrategias|ferramentas|beneficios|vantagens|duvidas|crencas|frases|perguntinhas|checagens|alimentos|receitas|exercicios|clausulas";
export const PROMESSA = new RegExp(`(?:^|[^\\p{L}\\p{N}])(\\d{1,2}|${Object.keys(NUMEROS).join("|")})\\s+(${CONTAVEIS})(?=[^\\p{L}]|$)`, "u");
/** Slide de item numerado: "1. ...", "2) ...", "Sinal 1: ...", "Passo 2 ...". */
const SLIDE_NUMERADO = /^\s*(\d{1,2}\s*[.)º°:-]|\d{1,2}\s|(sinal|passo|pergunta|erro|dica|item|etapa|regra|motivo|mito|cuidado|checklist)\s+\d{1,2}\b|\p{L}+\s+\d{1,2}\s*[:.)-])/iu;
/** Linha de lista na legenda: número, marcador ou emoji de número/check. */
const LINHA_LISTA = /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑]|\d️?⃣)\s*\S/u;

/** Quantos itens o post entrega: slides numerados, itens de lista/checklist ou linhas de lista numa legenda. */
function itensEntregues(p: PostGerado): number {
  const numerados = (p.slides ?? []).slice(1).filter((s) => SLIDE_NUMERADO.test(s.titulo ?? "") || SLIDE_NUMERADO.test(s.texto ?? "")).length;
  const deLista = p.template === "lista" || p.template === "checklist" ? Math.max(0, (p.slides?.length ?? 0) - 1) : 0;
  const naLegenda = Math.max(0, ...Object.values(p.legendas ?? {}).map((l) => (l ?? "").split("\n").filter((x) => LINHA_LISTA.test(x)).length));
  const noVisual = Math.max(0, ...(p.slides ?? []).map((s) => (s.visual?.tipo === "checklist" ? s.visual.itens.length : 0)));
  return Math.max(numerados, deLista, naLegenda, noVisual);
}

function promessaContavel(p: PostGerado): Reprovacao[] {
  const capa = [p.gancho, p.slides?.[0]?.titulo, p.slides?.[0]?.texto].filter(Boolean).map((x) => semAcento(x!));
  for (const t of capa) {
    const m = PROMESSA.exec(t);
    if (!m) continue;
    const n = NUMEROS[m[1]] ?? Number(m[1]);
    const coisa = m[2];
    const entregues = itensEntregues(p);
    if (n < 2 || entregues === n) return [];
    const nome = (k: number) => `${k} (${POR_EXTENSO[k] ?? k})`;
    return [{
      codigo: "promessa-contavel",
      corrigir: entregues
        ? `a capa promete ${n} ${coisa} e o post entrega ${entregues}: acerte o número da capa e de onde mais aparecer para ${entregues}, sem criar slide novo`
        : `a capa promete ${n} ${coisa} e o post não mostra nenhum: ponha os ${n} itens na legenda, um por linha (só com o que o post já diz, sem inventar), ou tire o número da capa`,
      aviso: entregues ? `a capa promete ${nome(n)} ${coisa} e o post entrega ${nome(entregues)}` : `a capa promete ${n} ${coisa} e o post não mostra a lista`,
    }];
  }
  return [];
}

export const PEDE_SALVAR = /(^|[^\p{L}])(salve|salva (este|esse|o post|o carrossel|pra|para)|guarde (este|esse|o post|o carrossel|pra|para))([^\p{L}]|$)/u;

/** O post tem o que salvar: lista, passos, checklist, número em destaque ou um visual que seja isso. */
/** O título de cada item da lista do post (slides numerados, slides de lista ou checklist, linhas de lista da legenda). */
function itensDaLista(p: PostGerado): string[] {
  const slides = p.slides ?? [];
  const numerados = slides.slice(1).filter((s) => SLIDE_NUMERADO.test(s.titulo ?? "")).map((s) => s.titulo ?? "");
  if (numerados.length >= 2) return numerados;
  if (p.template === "lista" || p.template === "checklist") return slides.slice(1).map((s) => s.titulo || s.texto || "");
  const leg = p.legendas?.[p.rede_principal] ?? "";
  return leg.split("\n").filter((x) => LINHA_LISTA.test(x));
}

/** O título sem a numeração ("Passo 1:", "2.", "Hábito 3:"). */
const semNumeracao = (t: string) => t.replace(/^\s*(\d{1,2}\s*[.)º°:-]|\p{L}+\s+\d{1,2}\s*[:.)-]|\d{1,2}\s)\s*/u, "").trim();

/** Item que fala do que a empresa faz ou oferece, não do que quem lê faz. */
const DO_SERVICO = /(^|[^\p{L}])(nosso|nossa|nossos|nossas|a gente|aqui na|aqui no|o sistema|a plataforma|o app|o painel|nosso time|contrate|assine|acompanhamento|cuidado continuo|atendimento personalizado)([^\p{L}]|$)/u;

/**
 * Lista que só descreve o serviço da empresa (banca da R10: "cuidado contínuo", "deixe a baixa automática"): metade ou
 * mais dos itens falam do que a empresa faz. Não conta como item para salvar.
 */
export function listaDoServico(p: PostGerado, ctx: ContextoPortao = {}): boolean {
  const itens = itensDaLista(p);
  if (itens.length < 2) return false;
  const marca = [...termosIgnorados({ marca: ctx.marca })].filter((w) => w.length >= 4 && !["clinica", "loja", "escritorio", "agencia", "studio", "estudio"].includes(w));
  // O item é da empresa quando o título nomeia o serviço ou a marca. (Pelo infinitivo, como "Esterilizar os
  // instrumentos", pegava também instruções boas para quem lê, como "Fechar o projeto antes da marreta": fica com o
  // prompt e a checagem por IA.)
  const doServico = itens.filter((t) => {
    const s = semAcento(semNumeracao(t));
    return DO_SERVICO.test(s) || marca.some((w) => new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, "u").test(s));
  }).length;
  return doServico / itens.length >= 0.5;
}

function listaServico(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  if (!listaDoServico(p, ctx)) return [];
  return [{
    codigo: "lista-do-servico",
    corrigir: "a lista descreve o que a empresa faz, não o que quem lê faz: troque por ações de quem lê (o que conferir, perguntar, medir ou fazer), nascidas do caso do post, sem falar do produto",
    aviso: "a lista fala do serviço da empresa, não do que quem lê leva",
  }];
}

// 3ª volta da R10 (banca: "professor cobrando pouco" para o pai do aluno, "pró-labore" para o paciente, bastidor do
// aluguel atrasado para quem vai comprar casa): o gancho de dono para dono, quando quem lê é o cliente final.
const DONO_PARA_DONO = /(?:^|[^\p{L}])(pro.?labore|margem de lucro|faturamento|faturei|faturamos|precific\w*|(cobro|cobramos|cobrando|cobrar|cobra) (pouco|barato|menos|caro)|quanto cobrar|(trabalhando|trabalhar|trabalho) de graca|colegas? de profissao|folha de pagamento|inadimplen\w*|captar (clientes|pacientes|alunos)|lotar a agenda|aluguel (da sala|atrasado)|socia? saiu|anuncio pago|fechar a empresa|minha empresa|seu negocio|sua empresa)(?=[^\p{L}]|$)/u;

/** O gancho (ou a capa) fala de dono para dono? Serve aos posts e aos roteiros. */
export function ganchoDeDono(textos: string[]): string | null {
  for (const t of textos) {
    const m = DONO_PARA_DONO.exec(semAcento(t));
    if (m) return m[1];
  }
  return null;
}

function ganchoDoDono(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  if (p.leitor !== "cliente_final" || ctx.publicoDono) return [];
  const achou = ganchoDeDono([p.gancho ?? "", p.slides?.[0]?.titulo ?? ""]);
  if (!achou) return [];
  return [{
    codigo: "gancho-do-dono",
    corrigir: `o gancho fala de dono para dono ("${achou}"), mas quem lê é o cliente: reescreva o gancho e a capa falando com ele, sobre o problema que ele vive, e deixe a vida do negócio para o meio do texto, se ela servir a ele`,
    aviso: "o gancho fala com outro dono de negócio, não com o seu cliente",
  }];
}

// 3ª volta da R10 (banca: "Mandei esta cena" com um filhote criado por IA): texto que aponta para a imagem promete uma
// foto real.
const APONTA_IMAGEM = /(?:^|[^\p{L}])((?:esta|essa|nesta|nessa|desta|dessa) (?:foto|cena|imagem)|olha (?:isso|so|esta|essa|aqui|a foto)|veja (?:esta|essa|a) (?:foto|imagem|cena)|na foto|na imagem)(?=[^\p{L}]|$)/u;

function apontaSemFoto(p: PostGerado, textos: TextoDoPost[], ctx: ContextoPortao): Reprovacao[] {
  const reais = ctx.fotosReais ?? new Set<string>();
  const temFotoReal = (!!p.midia_id && reais.has(p.midia_id)) || (p.slides ?? []).some((s) => s.visual?.tipo === "foto" && reais.has(s.visual.midia_id));
  if (temFotoReal) return [];
  const onde = textos.find((t) => APONTA_IMAGEM.test(semAcento(t.texto)));
  if (!onde) return [];
  const trecho = APONTA_IMAGEM.exec(semAcento(onde.texto))![1];
  return [{
    codigo: "aponta-sem-foto",
    corrigir: `o texto aponta para a imagem ("${trecho}" ${onde.onde}), mas o post não tem foto real: tire a referência à imagem e conte a cena em palavras`,
    aviso: "o texto aponta para uma foto, mas a imagem do post não é uma foto real sua",
  }];
}

function temItemSalvavel(p: PostGerado, ctx: ContextoPortao = {}): boolean {
  if (p.template === "dado-impacto") return true;
  if (listaDoServico(p, ctx)) return false;
  if ((p.slides ?? []).some((s) => s.visual && ["checklist", "passo", "numero", "comparacao"].includes(s.visual.tipo))) return true;
  return itensEntregues(p) >= 2;
}

function salveSemItem(p: PostGerado, textos: TextoDoPost[]): Reprovacao[] {
  const onde = textos.find((t) => PEDE_SALVAR.test(semAcento(t.texto)));
  if (!onde || temItemSalvavel(p)) return [];
  return [{
    codigo: "salve-sem-item",
    corrigir: `o post pede para salvar ${onde.onde} mas não tem lista, passos nem checklist: tire o pedido de salvar, ou ponha na legenda de 3 a 5 itens concretos que o post já sustenta, um por linha, sem inventar`,
    aviso: "o post pede para salvar, mas não tem nada para guardar",
  }];
}

function rotuloDuplicado(p: PostGerado): Reprovacao[] {
  if (p.template !== "antes-depois") return [];
  const out: Reprovacao[] = [];
  for (const [i, rotulo] of [[0, "antes"], [1, "depois"]] as const) {
    const s = p.slides?.[i];
    const re = new RegExp(`^\\s*${rotulo}\\s*[:\\-–]`, "i");
    if (!s || !(re.test(s.titulo ?? "") || re.test(s.texto ?? ""))) continue;
    out.push({
      codigo: "rotulo-duplicado",
      corrigir: `a arte já escreve "${rotulo.toUpperCase()}" em cima do slide ${i + 1}: tire "${rotulo[0].toUpperCase()}${rotulo.slice(1)}:" do começo do título e do texto`,
      aviso: `o rótulo "${rotulo}" aparece duas vezes na arte`,
    });
  }
  return out;
}

/** Nome próprio depois de artigo ou tratamento ("a Camila", "Seu Antônio", "paciente Marlene"). */
const NOME_APOS = /(?<=(?:^|[^\p{L}])(?:[Aa]|[Oo]|[Dd]a|[Dd]o|[Nn]a|[Nn]o|[Cc]om a|[Cc]om o|[Dd]ona|[Ss]eu|[Ss]r\.?|[Ss]ra\.?|[Pp]aciente)\s+)([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{2,})/gu;
const NAO_E_NOME = new Set(["seu", "sua", "dona", "senhor", "senhora", "doutor", "doutora", "dra", "dr", "instagram", "linkedin", "facebook", "whatsapp", "google", "brasil", "sus", "anvisa", "unimed"]);
/** Horário marcado ("às 19h", "das 14:30"), não duração ("consulta de 1h15"). Texto sem acento. */
const HORARIO = /\b(as|das|ate as)\s+\d{1,2}(h\d{0,2}|:\d{2})(?![\p{L}\p{N}])/u;
const DIAGNOSTICO = /\b(diagnostic\w*|depressao|ansiedade|panico|bipolar|tdah|autismo|autista|diabetes|diabetic\w*|hipertens\w*|cancer|tumor|avc|infarto|hiv|burnout|transtorno|sindrome|fibromialgia|artrose|hernia|obesidade|anorexia|bulimia|compulsao)\b/;

function pacienteIdentificavel(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  // Cada slide (título e texto juntos), cada parágrafo de legenda e o gancho.
  return pacienteNosTrechos([
    { onde: "no gancho", texto: p.gancho ?? "" },
    ...(p.slides ?? []).map((s, i) => ({ onde: i === 0 ? "na capa" : `no slide ${i + 1}`, texto: `${s.titulo ?? ""}. ${s.texto ?? ""}` })),
    ...Object.entries(p.legendas ?? {}).flatMap(([rede, l]) => (l ?? "").split(/\n\s*\n/).map((texto) => ({ onde: `na legenda do ${REDES[rede] ?? rede}`, texto }))),
  ], ctx);
}

/** Em saúde, nome de paciente com horário ou diagnóstico no mesmo trecho (post ou roteiro). */
export function pacienteNosTrechos(trechos: { onde: string; texto: string }[], ctx: ContextoPortao): Reprovacao[] {
  const saude = ctx.saude ?? (!!ctx.nicho && (NICHOS_SAUDE as readonly string[]).includes(ctx.nicho));
  if (!saude) return [];
  const ignorar = termosIgnorados(ctx);
  for (const t of trechos) {
    const nomes = [...t.texto.matchAll(NOME_APOS)].map((m) => m[1]).filter((n) => !NAO_E_NOME.has(semAcento(n)) && !ignorar.has(semAcento(n)));
    if (!nomes.length) continue;
    const s = semAcento(t.texto);
    const detalhe = HORARIO.test(s) ? "horário" : DIAGNOSTICO.test(s) ? "diagnóstico" : null;
    if (!detalhe) continue;
    return [{
      codigo: "paciente-identificavel",
      corrigir: `dado de paciente identificável ${t.onde} (${nomes[0]} com ${detalhe}): tire o nome e o ${detalhe}, fale de "uma paciente" ou de um caso sem detalhe que identifique; o conselho da área não permite expor paciente`,
      aviso: `paciente que dá para identificar ${t.onde} (nome com ${detalhe})`,
    }];
  }
  return [];
}

function estouro(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  if (!ctx.mede) return [];
  let medidas: Estouro[];
  try {
    medidas = ctx.mede(p, p.template, ctx.marca) ?? [];
  } catch (e) {
    console.error(`[portao] a medição do card falhou: ${e instanceof Error ? e.name : "erro"}`);
    return [];
  }
  return medidas.map((m) => ({
    codigo: m.motivo === "parede-de-texto" ? "parede-de-texto" : "estouro-card",
    corrigir: m.motivo === "parede-de-texto" ? `${m.aviso}: corte o texto desse slide pela metade, fique com o essencial` : `${m.aviso}: encurte esse texto até caber`,
    aviso: m.aviso,
  }));
}

// ---------- Rodada 10 (A3): chamada final, item salvável e nome inventado ----------

/** Chamada para agir (não conta "salve" nem "mande para alguém", que podem fechar qualquer slide). Texto sem acento. */
export const CTA = /(?:^|[^\p{L}])(comente|comenta|me chama|me chame|chama a gente|chame a gente|chama no direct|chame no direct|agende|marque (sua|uma|a sua)|link na bio|clique|fale com a gente|mande (uma )?mensagem|peca (seu|um|o seu) orcamento|pelo whatsapp|no whatsapp|no direct)(?=[^\p{L}]|$)/u;

function ctaNoMeio(p: PostGerado): Reprovacao[] {
  const slides = p.slides ?? [];
  const carrossel = p.template === "capa-gancho" && slides.length >= 3;
  const alvo = carrossel ? slides.slice(0, -1) : slides;
  const i = alvo.findIndex((s) => CTA.test(semAcento(`${s.titulo ?? ""} ${s.texto ?? ""}`)));
  if (i < 0) return [];
  return [{
    codigo: "cta-no-meio",
    corrigir: carrossel
      ? `chamada para agir no slide ${i + 1}: a chamada fica só no último slide e no fim da legenda; tire daqui`
      : "a arte mistura o post com a chamada para agir: tire a chamada da arte e deixe só no fim da legenda",
    aviso: carrossel ? `chamada para agir no meio do carrossel (slide ${i + 1})` : "a arte mistura o post com a chamada para agir",
  }];
}

const REDE_CITADA = /(?:^|[^\p{L}])(?:aqui no|aqui pelo|no meu|pelo meu|no nosso|pelo nosso)\s+(linkedin|instagram|insta|facebook|twitter)(?=[^\p{L}]|$)/u;
const REDE_DO_NOME: Record<string, string> = { linkedin: "linkedin", instagram: "instagram", insta: "instagram", facebook: "facebook", twitter: "x" };

function ctaRedeErrada(p: PostGerado): Reprovacao[] {
  // Só a arte e a legenda da rede do post: as das outras redes são cópias adaptadas.
  const textos = [...(p.slides ?? []).flatMap((s) => [s.titulo ?? "", s.texto ?? ""]), p.legendas?.[p.rede_principal] ?? ""];
  for (const t of textos) {
    const m = REDE_CITADA.exec(semAcento(t));
    if (!m || REDE_DO_NOME[m[1]] === p.rede_principal) continue;
    const nome = REDES[REDE_DO_NOME[m[1]]] ?? m[1];
    return [{
      codigo: "cta-rede-errada",
      corrigir: `o post é do ${REDES[p.rede_principal] ?? p.rede_principal} e a chamada fala do ${nome}: troque para a rede do post ou tire a menção`,
      aviso: `a chamada cita o ${nome}, mas o post sai no ${REDES[p.rede_principal] ?? p.rede_principal}`,
    }];
  }
  return [];
}

function semItemSalvavel(p: PostGerado, textos: TextoDoPost[], ctx: ContextoPortao): Reprovacao[] {
  if (p.leitor === "candidato" || p.leitor === "investidor") return [];
  // Rodada 13 (8 de 11 posts terminavam na mesma lista): o post de um viral que não salva por lista se sustenta pelo
  // motivo de compartilhar dele; o item salvável só é cobrado quando o viral de origem salva por lista ou passos.
  if (p.viral_origem && !salvarPedeItem(p.gatilho_salvar)) return [];
  // Rodada 15: o post que o estrategista decidiu (identificação, desejo, história) se sustenta pela estratégia; a lista
  // colada na legenda só para ter o que salvar virava texto de IA.
  if (p.estrategia_assunto && !salvarPedeItem(p.gatilho_salvar)) return [];
  // Com pedido de salvar, a regra de salvar sem item já explica; lista do serviço tem a regra dela.
  if (listaDoServico(p, ctx) || temItemSalvavel(p, ctx) || textos.some((t) => PEDE_SALVAR.test(semAcento(t.texto)))) return [];
  return [{
    codigo: "sem-item-salvavel",
    corrigir: "o post não tem nada para guardar: ponha na legenda (ou nos slides) de 3 a 5 itens concretos, um por linha (passos, perguntas, valores ou checklist), só com o que o post já sustenta, sem inventar",
    aviso: "o post não tem nada que dê vontade de salvar (passos, perguntas ou checklist)",
  }];
}

/** Nome comum depois de artigo ou tratamento, ou com maiúscula no meio da frase (o ambíguo, só depois de artigo). */
function nomesDoTexto(t: string): string[] {
  const out = new Set<string>();
  for (const m of t.matchAll(NOME_APOS)) if (NOMES_COMUNS.has(semAcento(m[1]))) out.add(m[1]);
  for (const m of t.matchAll(/(?<=^|[^\p{L}])(\p{Lu}[\p{Ll}]{2,})(?=[^\p{L}]|$)/gu)) {
    const n = semAcento(m[1]);
    if (NOMES_COMUNS.has(n) && !NOMES_AMBIGUOS.has(n)) out.add(m[1]);
  }
  return [...out];
}

export function nomeInventado(textos: TextoDoPost[], ctx: ContextoPortao): Reprovacao[] {
  if (ctx.fontes === undefined) return [];
  const fontes = ` ${semAcento(ctx.fontes).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const ignorar = termosIgnorados(ctx);
  const out: Reprovacao[] = [];
  const vistos = new Set<string>();
  for (const t of textos) {
    const novos = nomesDoTexto(t.texto).filter((n) => {
      const k = semAcento(n);
      return !vistos.has(k) && !ignorar.has(k) && !fontes.includes(` ${k} `);
    });
    if (!novos.length) continue;
    novos.forEach((n) => vistos.add(semAcento(n)));
    out.push({
      codigo: "nome-inventado",
      corrigir: `nome que não está na memória nem nos materiais ${t.onde} (${novos.join(", ")}): personagem só com nome que o founder contou; troque por "uma cliente", "um cliente", "uma aluna" ou pelo papel da pessoa, sem dar outro nome`,
      aviso: `nome de pessoa que não está nos seus materiais (${novos.join(", ")})`,
    });
  }
  return out;
}

/** Todo o texto do post numa linha (gancho, slides e legenda da rede do post). */
const textoDoPost = (p: PostGerado) => [p.gancho, ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto]), p.legendas?.[p.rede_principal] ?? ""].join("\n");

function formulaBloqueada(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  if (!ctx.formulasBloqueadas?.length) return [];
  return formulasDoTexto(textoDoPost(p)).filter((f) => ctx.formulasBloqueadas!.includes(f)).map((f) => ({
    codigo: "formula-bloqueada" as const,
    corrigir: `o post usa a fórmula ${nomeDaFormula(f)}, que já saiu nesta marca nas últimas peças ou em outra marca nesta semana: reescreva sem ela, com outra abertura e outra cena do material`,
    aviso: `fórmula repetida (${nomeDaFormula(f)})`,
  }));
}

function assuntoRepetido(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  const igual = p.assunto && ctx.assuntosEsgotados?.find((a) => mesmoAssunto(a, p.assunto!));
  if (!igual) return [];
  return [{
    codigo: "assunto-repetido",
    corrigir: `o assunto "${p.assunto}" já saiu 2 vezes nas últimas peças desta marca: escreva o post sobre outro assunto do material e devolva o assunto novo em "assunto"`,
    aviso: `assunto que já saiu 2 vezes nas últimas peças (${igual})`,
  }];
}

// ---------- Rodada 13: a régua das notas do Bruno ----------

/** Texto para comparar: sem acento, minúsculo, só letras, números e espaço. */
const comparavel = (t: string) => semAcento(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Slide de número em destaque cujo título repete o número ("... em [N] [unidade]" sobre "[N] [unidade]"). */
export function tituloRepeteDestaque(s: { titulo?: string; visual?: { tipo: string; destaque?: string } }): boolean {
  if (s.visual?.tipo !== "numero" || !s.visual.destaque?.trim() || !s.titulo?.trim()) return false;
  const titulo = ` ${comparavel(s.titulo)} `;
  const destaque = comparavel(s.visual.destaque);
  return !!destaque && titulo.trim() !== destaque && titulo.includes(` ${destaque} `);
}

function rotuloRepeteDestaque(p: PostGerado): Reprovacao[] {
  const i = (p.slides ?? []).findIndex(tituloRepeteDestaque);
  if (i < 0) return [];
  return [{
    codigo: "rotulo-repete-destaque",
    corrigir: `o título do slide ${i + 1} repete o número em destaque: tire o título ou escreva nele o que o número não diz`,
    aviso: `o título do slide ${i + 1} repete o número em destaque`,
  }];
}

const NUM = "\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,2})?";
const MULT = "\\s*(?:mil|milh(?:ão|ao|ões|oes)|bilh(?:ão|ao|ões|oes)|bi|k)(?![\\p{L}])";
/** Depois do número (e do "mil"), só pontuação, fim ou uma palavra que não conta coisa ("em 3 meses", "por mês"). */
const DEPOIS = "(?=\\s*(?:[.,;:!?)…]|$)|\\s+(?:em|no|na|nos|nas|por|de|do|da|ao|à|todo|toda|todos|todas|num|numa|só|so|e|com|sem|para|pra|até|ate|antes|depois|a mais|a menos|este|esse|neste|nesse|naquele|naquela|ali|aqui)(?![\\p{L}]))";
const SEM_MOEDA = "(?<![$€£]\\s?)(?<![\\p{L}\\p{N},.])";
/** "11 mil reais", "300 reais": vira "R$ 11 mil", "R$ 300". */
const REAIS = new RegExp(`${SEM_MOEDA}(${NUM})(${MULT})?\\s+reais(?![\\p{L}])`, "giu");
/** Verbo ou nome de dinheiro com "mil" ou "milhões" ("perdeu 11 mil em 3 meses", "fatura 2 milhões"). */
const VERBO_DINHEIRO = "cust\\p{L}*|gast\\p{L}*|perd\\p{L}*|fatur\\p{L}*|economiz\\p{L}*|pag\\p{L}*|lucr\\p{L}*|cobr\\p{L}*|sobr\\p{L}*|invest\\p{L}*|dev\\p{L}*|vale|valia|prejuízo de|prejuizo de|multa de|economia de|custo de|gasto de|perda de|lucro de|faturamento de|salário de|salario de|preço de|preco de|valor de";
const MEIO = "(\\s+(?:quase\\s+|mais de\\s+|menos de\\s+|cerca de\\s+|uns\\s+|umas\\s+)?)";
const COM_MIL = new RegExp(`(?<![\\p{L}])(${VERBO_DINHEIRO})${MEIO}(${NUM}${MULT})${DEPOIS}`, "giu");
/** Verbo que só se usa com dinheiro, com valor de 100 para cima ou centavos ("custa 150 por mês"). */
const VERBO_SO_DINHEIRO = "custa|custam|custou|custava|custaram|pagou|paguei|pagamos|pagava|cobra|cobrou|cobrava|cobramos|faturou|faturei|faturamos|gastou|gastei|gastamos|economizou|economizei|economizamos";
const SEM_MIL = new RegExp(`(?<![\\p{L}])(${VERBO_SO_DINHEIRO})${MEIO}((?:[1-9]\\d{2,}|\\d{1,3}\\.\\d{3})(?:,\\d{2})?|\\d+,\\d{2})${DEPOIS}`, "giu");

/** O texto com R$ no dinheiro que veio sem moeda. Puro: o que não é dinheiro fica igual. */
export function comMoeda(t: string): string {
  if (!t) return t;
  return t
    .replace(REAIS, (_m, n: string, mult: string | undefined) => `R$ ${n}${mult ?? ""}`)
    .replace(COM_MIL, (_m, verbo: string, meio: string, valor: string) => `${verbo}${meio}R$ ${valor}`)
    .replace(SEM_MIL, (_m, verbo: string, meio: string, valor: string) => `${verbo}${meio}R$ ${valor}`);
}

/** Palavras que dizem que o número em destaque é dinheiro. */
const CONTEXTO_DINHEIRO = /(?:^|[^\p{L}])(reais|r\$|dinheiro|fatur\p{L}*|cust\p{L}*|gast\p{L}*|preju[ií]zo|lucr\p{L}*|economi\p{L}*|pre[cç]o|pag\p{L}*|boleto\p{L}*|sal[aá]rio|ticket)(?=[^\p{L}]|$)/iu;
const DESTAQUE_VALOR = new RegExp(`^\\s*(?:${NUM}${MULT}|(?:[1-9]\\d{2,}|\\d{1,3}\\.\\d{3})(?:,\\d{2})?)\\s*$`, "iu");

/** O número em destaque do slide é dinheiro sem R$ ("11 mil" num slide sobre o custo do atraso). */
export function destaqueSemMoeda(s: { titulo?: string; texto?: string; visual?: { tipo: string; destaque?: string; legenda?: string } }): boolean {
  if (s.visual?.tipo !== "numero" || !s.visual.destaque || !DESTAQUE_VALOR.test(s.visual.destaque)) return false;
  return CONTEXTO_DINHEIRO.test([s.titulo, s.texto, s.visual.legenda].filter(Boolean).join(" "));
}

/** Os textos que o post mostra (gancho, slides, número em destaque, legendas, destaque e chamada final). */
function textosComDinheiro(p: PostGerado): string[] {
  return [
    p.gancho,
    ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto, s.visual?.tipo === "numero" ? s.visual.legenda ?? "" : ""]),
    ...Object.values(p.legendas ?? {}),
    p.destaque ?? "",
    p.chamada_final ?? "",
  ].filter((t): t is string => !!t);
}

function dinheiroSemMoeda(p: PostGerado): Reprovacao[] {
  const t = textosComDinheiro(p).find((x) => comMoeda(x) !== x);
  const destaque = (p.slides ?? []).findIndex(destaqueSemMoeda);
  if (!t && destaque < 0) return [];
  return [{
    codigo: "dinheiro-sem-moeda",
    corrigir: `valor em dinheiro sem R$ (${t ? `"${curto(t, 60)}"` : `o número em destaque do slide ${destaque + 1}`}): escreva sempre com R$ ("R$ [valor]", "R$ [valor] mil")`,
    aviso: "valor em dinheiro sem o R$",
  }];
}

/** Palavras do subtítulo da capa do carrossel acima disso: ninguém lê (a história vai no texto grande). */
export const MAX_PALAVRAS_RODAPE_CAPA = PALAVRAS_RODAPE_CAPA;

/** Palavras que não contam na comparação do título com o texto da capa. */
const VAZIAS_CAPA = new Set(["como", "onde", "quando", "porque", "para", "pelo", "pela", "sobre", "esta", "esse", "essa", "isso", "aqui", "voce", "seus", "suas", "mais", "menos", "muito", "ficou", "fica", "tudo", "nada", "quem", "qual", "quais", "cada", "toda", "todo", "ainda", "depois", "antes", "entre", "nunca", "sempre", "agora", "hoje", "tem", "ter", "faz", "fazer"]);
const radicaisDaCapa = (t: string) =>
  new Set(semAcento(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !VAZIAS_CAPA.has(w)).map((w) => w.slice(0, 6)));

/**
 * Rodada 15, volta 2 (amostra: "Onde está a diferença?" com "Onde procurar a diferença do caixa" embaixo): o texto da
 * capa que só repete o título com outras palavras (as palavras de conteúdo do menor dos dois quase todas no outro).
 */
export function capaRepeteTitulo(titulo: string, texto: string): boolean {
  const a = radicaisDaCapa(titulo);
  const b = radicaisDaCapa(texto);
  const menor = a.size <= b.size ? a : b;
  const maior = menor === a ? b : a;
  const comuns = [...menor].filter((w) => maior.has(w)).length;
  return menor.size > 0 && comuns >= Math.max(1, Math.ceil(menor.size * 0.6)) && (comuns >= 2 || menor.size === 1);
}

function capaRepete(p: PostGerado): Reprovacao[] {
  const s = p.slides?.[0];
  if (p.template !== "capa-gancho" || !s?.texto?.trim() || !capaRepeteTitulo(s.titulo ?? p.gancho ?? "", s.texto)) return [];
  return [{ codigo: "capa-repete-titulo", corrigir: "o texto da capa repete o título com outras palavras: tire o texto da capa ou ponha nele o que o título não diz", aviso: "o texto da capa repete o título" }];
}

/**
 * Rodada 15 (plano de chamadas): o post saiu com a chamada do tipo que o founder combinou (a família de frases do tipo
 * no último slide ou nos dois últimos parágrafos da legenda); "sem_chamada", sem nenhuma. Uma só já é a marca
 * chamada-dupla. Errou: uma reescrita (interno).
 */
function chamadaForaDoTipo(p: PostGerado): Reprovacao[] {
  const tipo = p.chamada_tipo;
  // Últimos consertos da R15: o fio sempre fecha com uma chamada clara (a não ser que o founder tenha pedido sem chamada).
  if (p.fio && tipo && tipo !== "sem_chamada") {
    const ultimo = p.slides?.[p.slides.length - 1];
    const fimDoFio = tiposNoFim([`${ultimo?.titulo ?? ""}\n${ultimo?.texto ?? ""}`]);
    // Só o fio que termina sem chamada nenhuma; chamada de outro tipo é a regra de baixo (chamada-fora-do-tipo).
    if (!fimDoFio.size)
      return [{ codigo: "fio-sem-chamada", corrigir: `o último tweet do fio não fecha com a chamada${tipo ? ` combinada ("${nomeDaChamada(tipo)}": ${INSTRUCAO_DA_CHAMADA[tipo]})` : ""}: termine o fio com uma chamada clara, humana e ligada à história`, aviso: "o fio termina sem chamada" }];
  }
  if (!tipo) return [];
  const ultimo = (p.slides ?? []).length > 1 ? p.slides[p.slides.length - 1] : undefined;
  const legenda = (p.legendas?.[p.rede_principal] ?? "").split(/\n\s*\n/).filter((x) => x.trim() && !/^(#\S+\s*)+$/.test(x.trim()));
  const fim = [ultimo ? `${ultimo.titulo ?? ""}\n${ultimo.texto ?? ""}` : "", ...legenda.slice(-2), p.chamada_final ?? ""];
  const achados = tiposNoFim(fim);
  if (tipo === "sem_chamada") {
    const pede = [...achados].filter((t) => t !== "comentar");
    if (!pede.length) return [];
    return [{ codigo: "chamada-fora-do-tipo", corrigir: `o founder pediu este post sem chamada e o fim pede uma ação (${pede.join(", ")}): termine na história, sem pedir nada`, aviso: "o post pede uma ação que o founder não quis" }];
  }
  if (achados.has(tipo)) return [];
  return [{ codigo: "chamada-fora-do-tipo", corrigir: `a chamada combinada com o founder para este post é "${nomeDaChamada(tipo)}" (${INSTRUCAO_DA_CHAMADA[tipo]}): troque a chamada do fim por ela, uma só, ligada ao que o post contou`, aviso: "a chamada do post não é a que você escolheu" }];
}

/** Os parágrafos da legenda que se leem (sem o bloco de hashtags). */
const paragrafosDaLegenda = (p: PostGerado) => (p.legendas?.[p.rede_principal] ?? "").split(/\n\s*\n/).filter((x) => x.trim() && !/^(#\S+\s*)+$/.test(x.trim()));

/**
 * Juiz da amostra final da R15 (pedido do Bruno: "sempre uma chamada clara no fim"; a fitness saiu sem convite nem na
 * arte nem na legenda): a última lâmina do carrossel e o fim da legenda pedem uma ação. "Sem chamada" só quando o
 * founder escolheu. O fio tem a regra dele para o último tweet (fio-sem-chamada); aqui entra a legenda dele.
 */
export function fimSemChamadaEm(p: PostGerado): { lamina: boolean; legenda: boolean } {
  if (p.chamada_tipo === "sem_chamada") return { lamina: false, legenda: false };
  const slides = p.slides ?? [];
  const ultimo = slides.length > 1 ? slides[slides.length - 1] : undefined;
  const lamina = !!ultimo && !p.fio && !tiposNoFim([`${ultimo.titulo ?? ""}\n${ultimo.texto ?? ""}`]).size;
  const pars = paragrafosDaLegenda(p);
  const legenda = pars.length > 0 && !tiposNoFim(pars.slice(-2)).size;
  return { lamina, legenda };
}

function fimSemChamada(p: PostGerado): Reprovacao[] {
  const f = fimSemChamadaEm(p);
  if (!f.lamina && !f.legenda) return [];
  const onde = f.lamina && f.legenda ? "a última lâmina e a legenda terminam" : f.lamina ? "a última lâmina termina" : "a legenda termina";
  const tipo = p.chamada_tipo && p.chamada_tipo !== "sem_chamada" ? ` (a combinada: "${nomeDaChamada(p.chamada_tipo)}", ${INSTRUCAO_DA_CHAMADA[p.chamada_tipo]})` : "";
  return [{
    codigo: "fim-sem-chamada",
    corrigir: `${onde} sem pedir nada: feche com uma chamada clara${tipo}, a mesma na última lâmina e no fim da legenda, humana e ligada ao que o post contou`,
    aviso: "o post termina sem chamada",
  }];
}

/**
 * Juiz da amostra final da R15 ("Quatro meses de diferença, um item por lâmina" na capa): frase que descreve como o
 * post é montado (lâmina, slide, item por lâmina, gancho, chamada, formato) é bastidor da máquina e nunca vai para a
 * tela. "Arrasta para o lado" é fala de gente e fica.
 */
const BASTIDOR = /(?:^|[^\p{L}])(l[aâ]minas?|(?:um|uma|cada)\s+\p{L}+\s+por\s+(?:slide|p[aá]gina|tela|card)|slides?\s+(?:a|por)\s+slide|neste carrossel|este carrossel|nesse carrossel|chamada final|call to action)(?=[^\p{L}]|$)/iu;
export const fraseDeBastidor = (f: string) => BASTIDOR.test(f);

function bastidorNaTela(p: PostGerado): Reprovacao[] {
  for (const t of textosDoPostInteiro(p)) {
    const f = frasesDoTexto(t.texto).find(fraseDeBastidor);
    if (f) return [{ codigo: "bastidor-na-tela", corrigir: `${t.onde}, a frase "${f.trim()}" fala de como o post é montado (bastidor): tire e, se fizer falta, diga o que a pessoa ganha lendo`, aviso: "uma frase fala de como o post é montado" }];
  }
  return [];
}

export { grifoCortaNome } from "@/lib/render/visual";

function grifoCortado(p: PostGerado): Reprovacao[] {
  for (const [i, s] of (p.slides ?? []).entries()) {
    const trecho = s.visual?.tipo === "grifo" ? s.visual.trecho : s.visual?.tipo === "foto" ? s.visual.grifo : undefined;
    if (trecho && grifoCortaNome(`${s.titulo ?? ""}\n${s.texto ?? ""}`, trecho))
      return [{ codigo: "grifo-corta-nome", corrigir: `o grifo da lâmina ${i + 1} ("${trecho}") corta um nome no meio: grife a virada da frase, nunca parte de um nome`, aviso: "o grifo corta um nome" }];
  }
  return [];
}

/**
 * Juiz da amostra final da R15 (o print em 1ª pessoa assinado pela marca): no print e no fio, que imitam o post de uma
 * pessoa, o "eu" precisa de alguém que assine. Sem autor (o founder sem nome no contexto), o texto fala como a empresa.
 */
const EU = /(^|[^\p{L}])(eu|comigo|me chamo)(?=$|[^\p{L}])/iu;
function euSemAutor(p: PostGerado): Reprovacao[] {
  if ((p.template !== "print-x" && !p.fio) || p.autor?.nome?.trim()) return [];
  const textos = [p.gancho ?? "", ...(p.slides ?? []).map((s) => `${s.titulo ?? ""} ${s.texto ?? ""}`)];
  if (!textos.some((t) => EU.test(t))) return [];
  return [{ codigo: "eu-sem-autor", corrigir: "o print é assinado pela marca e o texto fala em \"eu\": escreva como a empresa fala (\"a gente\", \"aqui na empresa\"), sem inventar uma pessoa", aviso: "o print em 1ª pessoa sai assinado pela marca" }];
}

function capaRodapeLongo(p: PostGerado): Reprovacao[] {
  if (decisoesBrunoR20Ligada()) return [];
  if (p.template !== "capa-gancho" || palavras(p.slides?.[0]?.texto ?? "").length <= MAX_PALAVRAS_RODAPE_CAPA) return [];
  return [{
    codigo: "capa-rodape-longo",
    corrigir: `o subtítulo da capa tem mais de ${MAX_PALAVRAS_RODAPE_CAPA} palavras: ninguém lê o rodapé; ponha a história no título grande e deixe o subtítulo vazio ou com até ${MAX_PALAVRAS_RODAPE_CAPA} palavras`,
    aviso: "o subtítulo da capa é longo demais para ser lido",
  }];
}

function esqueletoDiferente(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  const r = p.viral_origem && ctx.receitaDe ? ctx.receitaDe(p.viral_origem.id) : undefined;
  // Rodada 14: as lâminas do DNA quando ele leu mais que a receita (a análise antiga parava em 3).
  const n = Math.max(r?.laminas.length ?? 0, p.viral_origem?.dna?.laminas.length ?? 0);
  if (!r || p.formato !== "carrossel" || receitaCurta(n)) return [];
  // A mesma faixa do pedido e da auditoria (src/lib/motor/laminas.ts).
  const faixa = faixaDeLaminas(n);
  const tem = p.slides?.length ?? 0;
  if (dentroDaFaixa(tem, faixa)) return [];
  const juntar = faixa.juntar ? ` (junte lâminas vizinhas de função parecida, na mesma ordem, até ${faixa.max})` : "";
  const funcoes = r.laminas.length >= n ? r.laminas.map((l) => l.funcao) : (p.viral_origem?.dna?.laminas ?? []).map((l) => l.funcao);
  return [{
    codigo: "esqueleto-diferente",
    corrigir: `o viral de origem tem ${n} lâminas e o post tem ${tem} slides: reescreva com de ${faixa.min} a ${faixa.max} slides, na sequência do viral (${funcoes.map((f, k) => `${k + 1}. ${f}`).join("; ")})${juntar}, sem esticar uma ideia para encher slide, com os fatos do founder`,
    aviso: "o post ficou com outro número de slides que o modelo dele",
  }];
}

/**
 * Caso apresentado como real (tipo de cliente e negócio dele, cenário, nome de empresa) que não está nas fontes da
 * marca, em qualquer nicho (src/lib/qualidade/cenarios.ts). O nome de pessoa fica com a regra do nome inventado. Sem
 * fontes, não roda. Posts e roteiros.
 */
export function cenarioInventado(textos: { texto: string }[], ctx: ContextoPortao): Reprovacao[] {
  if (ctx.fontes === undefined) return [];
  const achados = cenariosInventados(textos.map((t) => t.texto).join("\n"), ctx.fontes, termosIgnorados(ctx)).slice(0, 3);
  if (!achados.length) return [];
  const lista = achados.map((a) => `"${a}"`).join(", ");
  return [{
    codigo: "cenario-inventado",
    corrigir: `caso contado como real com ${lista}, que não está na memória nem nos materiais desta marca: use um caso que o founder contou; sem caso nas fontes, fale do tipo de cliente sem contar como caso acontecido ou deixe [PREENCHER: o caso real] para o founder`,
    aviso: `caso que não está nos seus materiais (${achados.join(", ")})`,
  }];
}

// ---------- Pauta de verificação da R13: slide que promete itens ----------

/** Título que promete itens que se contam ("o que perguntar", "3 passos", "checklist", "sinais"). Texto sem acento. */
// Rodada 14 (juiz: "A conta para fazer" sem a conta): a promessa da conta também.
export const PROMETE_ITENS = new RegExp(`(?:^|[^\\p{L}])(o que (?:perguntar|conferir|checar|olhar|observar|pedir|levar|fazer|evitar)|perguntas|\\d{1,2} (?:passos|dicas|sinais|erros|perguntas|itens|cuidados|coisas|motivos|regras|etapas)|passo a passo|checklist|sinais|dicas|${PROMETE_CONTA})(?=[^\\p{L}]|$)`, "u");
/** Título que promete explicar um como ("Como saber se o filtro está sujo"). */
const PROMETE_COMO = /^como\s/;
/** O título promete perguntas (os itens podem vir das perguntas da legenda). */
export const PROMETE_PERGUNTAS = /pergunt/;

/** Quantos itens o slide entrega: checklist do visual, linhas de lista ou frases do texto. */
function itensDoSlide(s: { texto?: string; visual?: { tipo: string; itens?: string[] } }): number {
  const texto = s.texto ?? "";
  const linhas = texto.split("\n").filter((l) => LINHA_LISTA.test(l)).length;
  const sentencas = texto.split(/(?<=[.!?…])\s+/).filter((f) => palavras(f).length >= 2).length;
  return Math.max(s.visual?.tipo === "checklist" ? (s.visual.itens?.length ?? 0) : 0, linhas, sentencas);
}

/** Índices dos slides do meio cujo título promete itens (ou um como) que o slide não entrega. */
export function slidesQuePrometem(p: PostGerado): number[] {
  const slides = p.slides ?? [];
  const numeradosDepois = (i: number) => slides.slice(i + 1).filter((s) => SLIDE_NUMERADO.test(s.titulo ?? "") || s.visual?.tipo === "passo").length;
  return slides.flatMap((s, i) => {
    if (i === 0) return [];
    const t = semAcento(s.titulo ?? "").trim();
    if (PROMETE_ITENS.test(t)) return itensDoSlide(s) >= 2 || numeradosDepois(i) >= 2 ? [] : [i];
    if (PROMETE_COMO.test(t) && i < slides.length - 1) return palavras(s.texto ?? "").length >= 4 || s.visual ? [] : [i];
    return [];
  });
}

function slidePromete(p: PostGerado): Reprovacao[] {
  const [i] = slidesQuePrometem(p);
  if (i === undefined) return [];
  const titulo = p.slides[i].titulo;
  return [{
    codigo: "slide-promete",
    corrigir: `o título do slide ${i + 1} ("${curto(titulo, 60)}") promete itens e o slide não entrega: ponha no slide os itens que ele promete (no texto, um por frase, ou num visual "checklist"), com o que o post já diz; a regra "sem lista numerada no fim" vale só para o fim da legenda`,
    aviso: `o slide ${i + 1} ("${curto(titulo, 50)}") promete itens que não aparecem`,
  }];
}

/** Linha de lista numerada ("1. ...", "2) ...", "1️⃣ ..."). */
export const LINHA_NUMERADA = /^\s*(\d{1,2}\s*[.)º°-]|\d️?⃣)\s*\S/u;

/** A legenda da rede do post tem lista numerada (2 linhas numeradas ou mais). */
/**
 * Revisão da R13: o post do lote que fica com a lista numerada: o que a pauta marcou (pode_lista) e tem a lista; sem
 * ele, o primeiro com lista. -1 sem nenhuma lista.
 */
export function postComListaDoLote(posts: PostGerado[]): number {
  const marcado = posts.findIndex((p) => p.pode_lista && temListaNumerada(p));
  return marcado >= 0 ? marcado : posts.findIndex(temListaNumerada);
}

export function temListaNumerada(p: PostGerado): boolean {
  const leg = p.legendas?.[p.rede_principal] ?? "";
  return leg.split("\n").filter((l) => LINHA_NUMERADA.test(l)).length >= 2;
}

// ---------- Rodada 14: marcas de texto de IA ----------

/** Os achados do detector viram motivos do portão: um por marca, com até 3 lugares e o trecho de cada um. */
export function reprovacoesDasMarcas(achados: AchadoIa[]): Reprovacao[] {
  const porMarca = new Map<MarcaIa, AchadoIa[]>();
  for (const a of achados) porMarca.set(a.marca, [...(porMarca.get(a.marca) ?? []), a]);
  return [...porMarca.entries()].map(([marca, xs]) => ({
    codigo: marca,
    corrigir: `${COMO_CORRIGIR[marca]} (${xs.slice(0, 3).map((x) => `${x.onde}: "${x.trecho}"`).join("; ")})`,
    aviso: `${AVISO_DA_MARCA[marca]} ${xs[0].onde}`,
  }));
}

/** A peça do post como o detector lê (a legenda da rede principal). */
export const pecaDoPost = (p: PostGerado): PecaParaMarcas => ({
  gancho: p.gancho,
  laminas: p.slides,
  legenda: p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {}).find(Boolean) ?? "",
  template: p.template,
  hashtags: p.hashtags,
});

/**
 * Rodada 14 (auditoria, achado 7): o vocabulário da conta (as fontes da marca e as palavras do público). Termo técnico
 * que aparece aqui é do dia a dia de quem lê: não é jargão.
 */
export const vocabularioDaConta = (ctx: Pick<ContextoPortao, "fontes" | "publicoTermos">) => [ctx.fontes ?? "", ...(ctx.publicoTermos ?? [])].join(" ");

/**
 * Rodada 14 (auditoria, achado 9): o post não copia o texto do viral de origem. Sequência de 6 ou mais palavras seguidas
 * igual ao gancho do viral (principal ou apoio), à fala ou à tela dos 3 primeiros segundos, à transcrição do Reels ou ao
 * texto visível das lâminas, ou o molde do gancho preenchido com as palavras do próprio viral, volta para a reescrita.
 * O trecho que também está nas fontes da marca (a fala do próprio founder) fica.
 */
export function copiaDoViral(p: PostGerado, ctx: ContextoPortao = {}): Reprovacao[] {
  const o = p.viral_origem;
  if (!o) return [];
  const ler = ctx.textosDoViral ?? textosDoViralRegistrado;
  const principal = ler(o.id);
  const fontes = [
    ...[o.id, ...(o.apoio ?? []).map((a) => a.id)].flatMap((id) => {
      const t = ler(id);
      return t ? [t.gancho, ...t.outros] : [];
    }),
    ...(o.dna?.laminas ?? []).map((l) => l.texto_visivel),
    ...(o.video ? [o.video.transcricao, o.video.primeiros_3s.fala, o.video.primeiros_3s.texto_tela] : []),
  ].filter((x): x is string => !!x?.trim());
  if (!fontes.length) return [];
  const daMarca = (trecho: string) => !!ctx.fontes && trechoCopiado(trecho, [ctx.fontes], Math.min(PALAVRAS_SEGUIDAS_COPIA, trecho.split(" ").length)) !== null;
  const out: Reprovacao[] = [];
  for (const t of textosDoPost(p)) {
    const trecho = trechoCopiado(t.texto, fontes);
    if (!trecho || daMarca(trecho)) continue;
    out.push({
      codigo: "copia-do-viral",
      corrigir: `${t.onde}, o trecho "${curto(trecho)}" repete o texto do viral de origem: siga a construção dele com as palavras, os fatos e o assunto desta empresa`,
      aviso: "um trecho repete o texto do post que serviu de modelo",
    });
    break;
  }
  const molde = principal?.gancho ? moldeCopiado(p.gancho ?? "", principal.gancho) : null;
  if (molde) {
    out.push({
      codigo: "copia-do-viral",
      corrigir: `o gancho preenche o molde do viral com as palavras do próprio viral (${molde.slice(0, 5).join(", ")}): mantenha a construção e troque as lacunas pelos fatos desta empresa`,
      aviso: "o gancho repete as palavras do post que serviu de modelo",
    });
  }
  return out;
}

/**
 * Volta final (decisão do Bruno: o post do concorrente é forma, nunca cópia): 6 palavras seguidas iguais a um texto de
 * concorrente (gancho, abertura, legenda) vão para a reescrita.
 */
export function copiaDoConcorrente(p: PostGerado, ctx: ContextoPortao = {}): Reprovacao[] {
  const fontes = ctx.textosDosConcorrentes ?? [];
  if (!fontes.length) return [];
  for (const t of textosDoPost(p)) {
    const trecho = trechoCopiado(t.texto, fontes);
    if (!trecho) continue;
    return [{
      codigo: "copia-do-concorrente",
      corrigir: `${t.onde}, o trecho "${curto(trecho)}" repete o texto de um concorrente: use só a forma dele (a estrutura, o mecanismo), com as palavras, os fatos e o assunto desta empresa`,
      aviso: "um trecho repete o texto de um concorrente",
    }];
  }
  return [];
}

/** As marcas de IA do post (sempre: com conta ou sem; regra interna, vai para a reescrita). */
/**
 * Rodada 15 (feedback do Bruno: "frases muito específicas, tipo caixa, tipo ERP... faça com que seja mais natural"):
 * sigla ou nome de sistema no gancho e no que a arte mostra. Sigla é palavra de 2 a 6 maiúsculas fora das do dia a
 * dia (PIX, CPF, MEI...) e fora do nome da marca; texto todo em caixa alta é estilo, não sigla. Nome de sistema é o
 * termo técnico de software que o dono não fala no balcão. Regra geral: vale para qualquer nicho.
 */
const SISTEMA = /(?:^|[^\p{L}])(erp|crm|api|saas|sku|tef|pdv|nf-?e|xml|sped|cnab|ofx|dashboard|backoffice|sdk|webhook|gateway|b2b|b2c|kpi|ocr|software de gestao)(?=[^\p{L}]|$)/u;
/**
 * Juiz da amostra final da R15 ("adquirente" de título, "baixa automática" na legenda, "inadimplência" seis vezes):
 * termo de quem é do ramo (banco, contador, cartório, clínica, sistema, marketing), com a palavra que o dono usa no
 * balcão. Regra geral, de vários ramos, sem caso: vale em toda lâmina, fala e legenda, mesmo quando o site ou o founder
 * usam o termo (quem lê é o cliente dele). Explicado na mesma frase, fica.
 */
const TERMOS_DO_RAMO: [RegExp, string][] = [
  [/inadimplen\p{L}*/u, "quem atrasa o pagamento, conta atrasada"],
  [/adquirentes?/u, "a empresa da maquininha"],
  [/concilia(?:cao|coes)|conciliar (?:o |os |a |as )?(?:extratos?|pagamentos?|vendas?|caixa|contas?|recebimentos?)/u, "conferir o que entrou com o que foi vendido"],
  [/(?:dar|deu|dei|da|dando|fazer a|faz a) baixa (?:n[oa]s? |d[oa]s? )?(?:pagamentos?|boletos?|titulos?|parcelas?|sistema)|baixa (?:automatica|manual)|a baixa (?:e|fica|foi|sai) (?:automatica|manual|feita)/u, "marcar como pago"],
  [/recebiveis/u, "o dinheiro que você tem para receber"],
  [/chargebacks?/u, "o cliente pede o dinheiro de volta no cartão"],
  [/liquidacao (?:financeira|do pagamento)/u, "quando o dinheiro cai na conta"],
  [/regua de cobranca/u, "a sequência de avisos de cobrança"],
  [/ticket medio/u, "quanto cada cliente gasta"],
  [/margem de contribuicao/u, "quanto sobra de cada venda"],
  [/lancamentos? (?:contabe?is|contabil|no sistema|financeiros?)/u, "o que foi anotado no sistema"],
  // Rodada 15B (Lente; juiz: "lançado não é recebido" no roteiro): o lançamento do sistema, não o de produto.
  [/lancad[oa]s? (?:x|e|nao e|versus|contra) (?:o |a )?recebid[oa]s?|(?:seu|meu|nosso|proprio) lancamento(?! d[eo]s? )/u, "o que foi anotado no sistema"],
  [/onboarding/u, "os primeiros dias do cliente"],
  [/leads?/u, "quem demonstrou interesse"],
  [/funil(?: de vendas)?/u, "o caminho até a compra"],
  [/taxa de conversao/u, "quantos compram"],
  [/integrac(?:ao|oes) (?:com|entre|via|nativa|de sistemas?)/u, "ligar um sistema no outro"],
  [/parametriza\p{L}*/u, "configurar"],
  [/averbacao/u, "o registro da mudança no cartório"],
  [/alienacao fiduciaria/u, "o imóvel fica no nome do banco até quitar"],
  [/laudemio/u, "a taxa que se paga ao dono do terreno"],
  [/litigios?/u, "briga na justiça"],
  [/jurisprudencia/u, "o que a justiça costuma decidir"],
  [/transito em julgado/u, "quando não cabe mais recurso"],
  [/anamnese/u, "a primeira conversa sobre a sua saúde"],
  [/comorbidades?/u, "outro problema de saúde junto"],
  [/psicoeducacao/u, "entender o que acontece com você"],
  [/hipertrofia/u, "ganhar músculo"],
  [/sarcopenia/u, "perda de músculo com a idade"],
  [/periodizacao/u, "o plano do treino ao longo dos meses"],
  [/propriocepcao/u, "o equilíbrio do corpo"],
  [/enriquecimento ambiental/u, "brinquedos e atividades para o bicho"],
  [/dessensibilizacao/u, "acostumar aos poucos"],
];
const RE_RAMO = TERMOS_DO_RAMO.map(([re, dono]) => [new RegExp(`(?:^|[^\\p{L}])(${re.source})(?=[^\\p{L}]|$)`, "u"), dono] as const);

/** O termo do ramo da frase (sem acento, minúsculo) e a palavra do dono, ou null. */
export function termoDoRamo(frase: string): { termo: string; dono: string } | null {
  const s = semAcento(frase);
  for (const [re, dono] of RE_RAMO) {
    const m = re.exec(s);
    if (m && !explicada(frase, m[1])) return { termo: m[1], dono };
  }
  return null;
}

const ENFASE = new Set(["isso", "esse", "essa", "este", "esta", "nada", "tudo", "aqui", "sim", "nao", "mais", "nem", "so", "bem", "mal", "eu", "voce", "ele", "ela", "nos", "hoje", "ja", "agora", "todo", "toda", "dia", "mes", "ano", "vai", "foi", "era", "tem", "ter", "fiz", "faz", "pra", "para", "com", "sem", "que", "quem", "como", "onde", "mas", "por", "pelo", "pela", "meu", "minha", "seu", "sua", "deu", "vez", "erro", "medo", "caro", "pago", "pior", "dor", "fim"]);
/**
 * A frase explica o termo na mesma frase (parêntese, "ou seja", "isto é", "que é", "quer dizer", aposto com vírgula
 * logo depois do termo): aí a sigla pode ficar (pedido do Bruno: sigla só explicada).
 */
const EXPLICA_TERMO = /\(|\bou seja\b|\bisto e\b|\bque e\b|\bquer dizer\b|\bque significa\b|\bconhecid\p{L}* como\b/u;
const explicada = (frase: string, termo: string) => {
  const s = semAcento(frase);
  const i = s.indexOf(semAcento(termo));
  return EXPLICA_TERMO.test(s) || (i >= 0 && /^\s*,\s*(?:o|a|os|as|um|uma|aquele|aquela)\s/.test(s.slice(i + termo.length)));
};
const frasesDoTexto = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).filter((f) => f.trim());

export function siglaNaTela(textos: { onde: string; texto: string }[], marca: string[] = []): string | null {
  const daMarca = new Set(marca.flatMap((m) => semAcento(m).split(/[^\p{L}\p{N}]+/u)).filter(Boolean));
  for (const t of textos) {
    // Hashtag não conta (#fintech); a regra olha o texto que se lê.
    const limpo = t.texto.replace(/(?:^|\s)#\S+/g, " ");
    const letras = limpo.replace(/[^\p{L}]/gu, "");
    const maiusculas = letras.replace(/[^\p{Lu}]/gu, "").length;
    if (letras.length >= 8 && maiusculas / letras.length >= 0.6) continue;
    for (const frase of frasesDoTexto(limpo)) {
      for (const m of frase.matchAll(/(?<![\p{L}\p{N}])(\p{Lu}[\p{Lu}\p{N}]{1,5})(?![\p{L}\p{N}])/gu)) {
        const w = m[1];
        if (SIGLAS_COMUNS.has(semAcento(w).toUpperCase()) || daMarca.has(semAcento(w)) || /^\d/.test(w)) continue;
        // Caixa alta de ênfase ("NUNCA", "ISSO", "SIM") não é sigla: palavra com vogal e de 5 letras ou mais, ou da lista
        // das curtas do dia a dia.
        const s = semAcento(w);
        if (/[aeiou]/.test(s) && (s.length >= 5 || ENFASE.has(s))) continue;
        if (explicada(frase, w)) continue;
        return `"${w}" ${t.onde}`;
      }
      const s = SISTEMA.exec(semAcento(frase));
      if (s && !daMarca.has(s[1]) && !explicada(frase, s[1])) return `"${s[1]}" ${t.onde}`;
      const r = termoDoRamo(frase);
      if (r && !daMarca.has(r.termo)) return `"${r.termo}" ${t.onde} (o dono diz: ${r.dono})`;
    }
  }
  return null;
}

/**
 * O texto inteiro do post: o que a arte mostra (gancho, títulos e textos das lâminas, itens do visual) e a legenda.
 * Rodada 15 (pedido do Bruno: "sem sigla nem jargão mesmo com público técnico"): a legenda também conta.
 */
const textosDoPostInteiro = (p: PostGerado) => [
  { onde: "no gancho", texto: p.gancho ?? "" },
  ...(p.slides ?? []).flatMap((s, i) => [
    { onde: `na lâmina ${i + 1}`, texto: s.titulo ?? "" },
    { onde: `na lâmina ${i + 1}`, texto: s.texto ?? "" },
    ...(s.visual?.tipo === "checklist" ? s.visual.itens.map((x) => ({ onde: `na lâmina ${i + 1}`, texto: x })) : []),
  ]),
  { onde: "na legenda", texto: p.legendas?.[p.rede_principal] ?? "" },
];

/** A mesma régua no roteiro: a primeira fala, o texto de tela, a fala de cada cena, a chamada e a legenda. */
export function siglaNoRoteiro(r: Pick<RoteiroVideo, "gancho" | "gancho_tela" | "cenas" | "chamada_final" | "legenda">, marca: string[] = []): string | null {
  return siglaNaTela([
    { onde: "na primeira fala", texto: r.gancho ?? "" },
    { onde: "no texto de tela", texto: r.gancho_tela ?? "" },
    ...(r.cenas ?? []).flatMap((c, i) => [{ onde: `na cena ${i + 1}`, texto: c.fala ?? "" }, { onde: `na tela da cena ${i + 1}`, texto: c.tela ?? "" }]),
    { onde: "na chamada final", texto: r.chamada_final ?? "" },
    { onde: "na legenda", texto: r.legenda ?? "" },
  ], marca);
}

export const corrigirSigla = (achou: string) =>
  decisoesBrunoR21Ligada() ? `${achou}: ${REGRA_SIGLA_R21}` : decisoesBrunoR20Ligada() ? `${achou}: ${REGRA_JARGAO_R20}` : `sigla, nome de sistema ou termo do ramo sem explicação (${achou}): diga o que a coisa é com as palavras de quem lê, como o dono fala no balcão ("o sistema da empresa", "a maquininha", "a nota fiscal"), em todo o texto, mesmo com público técnico; se o termo for indispensável, explique na mesma frase`;

/** R21: reação do público afirmada como fato, nas lâminas e na legenda da rede principal (as outras legendas, a fidelidade final alcança). */
function plateiaSemFonte(p: PostGerado): Reprovacao[] {
  const achado = plateiaNoPost(p).find((a) => a.onde === "lamina" || (a.onde === "legenda" && a.rede === p.rede_principal));
  if (!achado) return [];
  return [{ codigo: "plateia-no-post", corrigir: `${achado.onde === "lamina" ? `a lâmina ${(achado.i ?? 0) + 1}` : "a legenda"}: «${achado.frase}». ${regraDaPlateia(achado.termo)}`, aviso: "o post afirma a reação do público sem dado", ...(achado.onde === "lamina" ? { laminas: [achado.i ?? 0] } : { legenda: true }) }];
}

function siglaOuSistema(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  const achou = siglaNaTela(textosDoPostInteiro(p), [ctx.marca?.nome ?? "", ...(ctx.ignorar ?? [])]);
  if (!achou) return [];
  // R21: a lâmina (ou a legenda) onde a sigla mora, para o conserto cirúrgico reescrever só ali.
  const lamina = /l[âa]mina (\d+)/i.exec(achou);
  const onde = decisoesBrunoR21Ligada() ? { ...(lamina ? { laminas: [Number(lamina[1]) - 1] } : {}), ...(/legenda/i.test(achou) ? { legenda: true } : {}) } : {};
  return [{ codigo: "sigla-na-tela", corrigir: corrigirSigla(achou), aviso: "sigla ou nome técnico que quem lê pode não entender", ...onde }];
}

/**
 * Últimos consertos da R15 (pedido do Bruno: gancho de uma ideia): a oração final que só comenta a cena, sem informação
 * nova (a reação de quem conta: ficar olhando, parar, calar, pensar; "e tudo mudou"), colada com vírgula, "mas", "e" ou
 * ponto. Curta (até 6 palavras). Devolve o gancho sem ela e o trecho, ou null.
 */
const REACAO = /^(?:mas |e |so que |ai )?(?:eu )?(?:(?:so |ate )?(?:fiquei|fico|ficou)(?: so)? (?:olhando|quieto|quieta|parado|parada|pensando|calado|calada|sem reacao|sem palavras)|(?:so )?(?:olhei|parei|calei|pensei|sorri|respirei|travei|gelei|congelei|engoli seco|nao disse nada|nao falei nada)|tudo mudou|e tudo mudou|foi ai que tudo mudou|nunca mais fui o mesmo|nunca mais fui a mesma)[.!…]*$/;
export function comentarioNoGancho(gancho: string): { sem: string; trecho: string } | null {
  const g = gancho.trim();
  const m = /^(.*\S)(?:,\s*|\.\s+|\s+(?=(?:mas|e)\s))([^,.!?]+[.!…]?)$/u.exec(g);
  if (!m) return null;
  const [, antes, depois] = m;
  const s = semAcento(depois.trim()).replace(/[!…]+$/, "");
  if (palavras(depois).length > 6 || !REACAO.test(s)) return null;
  const base = antes.trim().replace(/[,;:]$/, "");
  return { sem: /[.!?…]$/.test(base) ? base : `${base}.`, trecho: depois.trim() };
}

function ganchoComComentario(p: PostGerado): Reprovacao[] {
  const c = comentarioNoGancho(p.gancho ?? "");
  if (!c) return [];
  return [{ codigo: "gancho-com-comentario", corrigir: `o gancho termina com uma oração que só comenta a cena ("${c.trecho}"): deixe o gancho com uma ideia só, sem ela`, aviso: "o gancho tem um comentário que não acrescenta nada" }];
}

/** Rodada 15: no máximo 10 lâminas (decisão do Bruno; o Instagram aceita mais, mas ninguém lê). */
export const MAX_LAMINAS = 10;
/**
 * Volta final (decisão do Bruno: "absurdamente muito texto, as pessoas não leem"): por lâmina, título de até 8 palavras
 * e até 2 frases curtas (~25 palavras); o resto da história vai para a legenda. Vale acima da densidade do viral. A capa
 * segue a régua do gancho. Linha de lista conta como item, não como frase.
 */
export const MAX_PALAVRAS_LAMINA = 25;
/** Rodada 19, Onda 5 (NOTAS_R19=1): o tweet do fio vai até 24 palavras (a arte mede o fio inteiro); sem a chave, até 25 como sempre. */
const tetoDoTweetNoFio = () => (notasR19Ligada() ? MAX_PALAVRAS_TWEET_DO_FIO : MAX_PALAVRAS_LAMINA);
export const MAX_PALAVRAS_TITULO_LAMINA = 8;
export const MAX_FRASES_LAMINA = 2;

function laminasDemais(p: PostGerado): Reprovacao[] {
  const n = p.slides?.length ?? 0;
  if (n <= MAX_LAMINAS) return [];
  return [{ codigo: "laminas-demais", corrigir: `o carrossel tem ${n} lâminas: deixe até ${MAX_LAMINAS}, cortando a parte menos forte da história (nunca apertando o texto)`, aviso: `carrossel com mais de ${MAX_LAMINAS} lâminas` }];
}

/**
 * Últimos consertos da R15 (lâmina 2 do imobiliário com título vazio no meio do carrossel): no carrossel de lâminas com
 * título, a lâmina do meio sem título enquanto as outras têm. O fio (prints sem título) e o carrossel que não usa
 * título em nenhuma lâmina do meio ficam de fora.
 */
export function lacunaDeTitulo(p: PostGerado): number {
  if (p.template !== "capa-gancho" || p.fio) return -1;
  const slides = p.slides ?? [];
  const meio = slides.map((s, i) => ({ s, i })).filter(({ i }) => i > 0 && i < slides.length - 1);
  const com = meio.filter(({ s }) => (s.titulo ?? "").trim());
  if (!com.length) return -1;
  return meio.find(({ s }) => !(s.titulo ?? "").trim())?.i ?? -1;
}

function laminaSemTitulo(p: PostGerado): Reprovacao[] {
  const i = lacunaDeTitulo(p);
  if (i < 0) return [];
  return [{
    codigo: "lamina-sem-titulo",
    corrigir: `a lâmina ${i + 1} está sem título no meio do carrossel: escreva um título de até ${MAX_PALAVRAS_TITULO_LAMINA} palavras que diga o que ela mostra, sem repetir o texto dela`,
    aviso: `a lâmina ${i + 1} ficou sem título`,
  }];
}

function laminaLonga(original: PostGerado): Reprovacao[] {
  if (decisoesBrunoR20Ligada()) return [];
  const linhaDeLista = /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑❌⚠️])\s*\S/u;
  // Rodada 15C (Forja, item 1): no carrossel, o teto da lâmina (texto claro: 15 com título e texto), medido DEPOIS do divisor (o que ele
  // resolve sozinho, dividindo a lâmina, não vai à reescrita paga). O print e o fio seguem a régua do tweet (~25).
  const tweet = ehPrint(original);
  const p = tweet ? original : dividirLaminas(original);
  // Auditoria da Fase 2: a lâmina de lista ou de passo vai até 25 (a mesma régua do avaliador, medidas.ts), e o número
  // da lâmina no pedido é o do post que vai à reescrita (sem as continuações do divisor).
  let origem = 0;
  // Rodada 19, Onda 5 (T4, NOTAS_R19=1): o teto de 15 palavras vale também para o cartão único (a imagem de uma lâmina só, que a capa isenta), cada
  // lâmina longa é um achado com o índice dela (a cirurgia conserta lâmina a lâmina) e não só a primeira.
  const r19 = notasR19Ligada();
  const cartaoUnico = r19 && (p.slides?.length ?? 0) === 1;
  const achados: Reprovacao[] = [];
  for (const [i, s] of (p.slides ?? []).entries()) {
    if (!s.continua) origem = i === 0 ? 0 : origem + 1;
    if (i === 0 && !cartaoUnico) continue;
    // Rodada 16 (auditoria, A4): a lâmina da causa tem a régua dela (até MAX_PALAVRAS_CAUSA, com uma frase a mais: a
    // frase do porquê e a imagem concreta); o tamanho fino é do portão causa-longa (alerta acima de 20).
    const causa = !tweet && s.papel === "causa";
    // Texto claro (decisão do Bruno): na prosa, título e texto juntos, como a arte mostra (a continuação sem o título);
    // o tweet e a lista seguem medindo o corpo.
    const lista = ehLaminaDeLista(s);
    const prosa = !tweet && !lista;
    const tetoCorpo = tweet ? tetoDoTweetNoFio() : causa ? MAX_PALAVRAS_CAUSA : lista ? MAX_PALAVRAS_LISTA_LAMINA : tetoDaLaminaDoPost(original);
    const titulo = s.titulo ?? "";
    const texto = s.texto ?? "";
    const nTitulo = palavras(titulo).length;
    const nTexto = palavras(texto).length;
    // Rodada 15B: cada linha é uma frase (a pontuação da régua põe uma frase por linha, sem ponto).
    const frasesTexto = texto.split("\n").filter((l) => l.trim() && !linhaDeLista.test(l)).flatMap((l) => l.split(/(?<=[.!?…])\s+/)).filter((f) => /[\p{L}\p{N}]/u.test(f)).length;
    // Fase 3 (prova de pets): a frase mais longa da lâmina vai citada, para a reescrita partir em frases de até 12.
    const fraseLonga = tweet || causa || lista ? undefined : texto.split("\n").flatMap(frasesDaLinha).map((f) => ({ f, n: palavras(f).length })).sort((a, b) => b.n - a.n)[0];
    const n = causa ? palavrasDaLamina(s) : prosa ? palavrasVisiveis(s) : nTexto;
    const motivos = [
      // O cartão único mede só as palavras que a arte mostra: o título dele é o gancho, que tem a régua do gancho.
      !cartaoUnico && nTitulo > MAX_PALAVRAS_TITULO_LAMINA ? `título com ${nTitulo} palavras` : null,
      !cartaoUnico && frasesTexto > MAX_FRASES_LAMINA + (causa ? 1 : 0) ? `${frasesTexto} frases` : null,
      // A causa conta título e texto (palavrasDaLamina), igual ao divisor e à prova; a prosa, o que a arte mostra.
      n > tetoCorpo ? `${n} palavras${causa ? " na lâmina da causa" : prosa ? " com título e texto" : " de corpo"}` : null,
    ].filter(Boolean);
    if (!motivos.length) continue;
    const achado: Reprovacao = {
      codigo: "lamina-longa",
      corrigir: cartaoUnico
        ? `a imagem tem uma lâmina só e ela tem texto demais (${motivos.join(", ")}): ${REGRA_DA_LAMINA}; uma ideia só no cartão, e o que sobrar vai para a legenda; as frases continuam ligadas`
        : `${fraseLonga && fraseLonga.n > tetoDaLaminaDoPost(original) ? `a frase "${fraseLonga.f}" tem ${fraseLonga.n} palavras: diga em duas frases inteiras, cada uma com quem faz e o que faz (ponto entre elas), nunca cortando a frase no meio. ` : ""}a lâmina ${origem + 1} tem texto demais (${motivos.join(", ")}): ${prosa ? `${REGRA_DA_LAMINA}; título de até ${MAX_PALAVRAS_TITULO_LAMINA} palavras` : `deixe título de até ${MAX_PALAVRAS_TITULO_LAMINA} palavras e até ${MAX_FRASES_LAMINA} frases curtas (até ${tetoCorpo} palavras de corpo)`}; o resto da história vai para outra lâmina ou para a legenda; as frases continuam ligadas`,
      aviso: "lâmina com texto demais para ler no feed",
      // O índice só vale quando o divisor não mexeu na ordem das lâminas (o post que a cirurgia recebe já passou por ele).
      ...(r19 && p.slides.length === original.slides.length ? { laminas: [i] } : {}),
    };
    if (!r19) return [achado];
    achados.push(achado);
  }
  return achados;
}

// ---------- Rodada 15B (F): as regras do prompt do Bruno, como princípio ----------

/** O gancho da capa sem palavra de conteúdo repetida ("perdia" duas vezes cansa e tira a força da virada). */
function ganchoRepetePalavra(p: PostGerado): Reprovacao[] {
  const repetida = palavraRepetida(ganchoDaCapa(p));
  if (!repetida) return [];
  return [{
    codigo: "gancho-repete-palavra",
    corrigir: `o gancho repete a palavra "${repetida}": diga a segunda vez com outra palavra ou corte a repetição, mantendo a virada`,
    aviso: "o gancho repete uma palavra",
  }];
}

/**
 * Nas 7 primeiras palavras do gancho, algo concreto (número, nome, dia ou hora, gente, lugar ou objeto do dia a dia),
 * medido como o avaliador mede (medidas.ts). Gancho abstrato não para a rolagem.
 */
function ganchoAbstrato(p: PostGerado): Reprovacao[] {
  const gancho = ganchoDaCapa(p);
  if (!gancho.trim() || temConcretoNoInicio(gancho, textoDasLaminas(p))) return [];
  return [{
    codigo: "gancho-abstrato",
    corrigir: `o gancho não tem nada concreto nas ${PALAVRAS_CONCRETO} primeiras palavras: abra com uma pessoa com nome, um número das fontes, um objeto ou um lugar que quem lê enxerga`,
    aviso: "o gancho começa abstrato",
  }];
}

/** Pergunta no gancho só curta, que cutuca uma dor que o leitor reconhece: a batida com "?" vai até 9 palavras. */
export const MAX_PALAVRAS_PERGUNTA_GANCHO = 9;
function ganchoPerguntaLonga(p: PostGerado): Reprovacao[] {
  const batidas = (p.gancho ?? "").split(/\n+|(?<=[.!?…])\s+/);
  const longa = batidas.find((b) => b.includes("?") && palavras(b).length > MAX_PALAVRAS_PERGUNTA_GANCHO);
  if (!longa) return [];
  return [{
    codigo: "gancho-pergunta-longa",
    corrigir: `a pergunta do gancho tem ${palavras(longa).length} palavras: pergunta só curta (até ${MAX_PALAVRAS_PERGUNTA_GANCHO} palavras), que cutuca uma dor que o leitor reconhece; ou troque por uma afirmação com algo concreto`,
    aviso: "o gancho é uma pergunta longa",
  }];
}

/**
 * Rodada 15C: o texto que narra o próprio post ("a história de uma...", "eu mostro como", "neste post", "vou te contar")
 * é marca de IA para o Bruno: gente não anuncia o que vai dizer. "Manda este post para" (a chamada) não conta.
 */
const SE_ANUNCIA = new RegExp(
  String.raw`(^|[.!?\n]\s*)(a|uma) hist[óo]ria d[eoa]s? |\b(eu|a gente|n[óo]s)\s+(te\s+|lhe\s+)?mostr(o|amos|a) (como|o que|por que)\b|\bvou (te |lhe )?(mostrar|contar|explicar)\b|\b(neste|nesse|este|esse) (post|v[ií]deo|texto|conte[úu]do) (voc[eê] )?(vai|v[aã]o|mostra|traz|explica|conta)\b|\b(neste|nesse) (post|v[ií]deo|texto)\b|\b(aqui|abaixo) (voc[eê] )?(vai|v[aã]o) (ver|descobrir|aprender|entender)\b|\b(deslize|deslizem|arrast[ae]m?|pass[ae] (pro|para o) lado)\b|\b(neste|nesse) carrossel\b`,
  "iu",
);
function textoSeAnuncia(p: PostGerado): Reprovacao[] {
  for (const t of textosDoPost(p)) {
    const m = t.texto.match(SE_ANUNCIA);
    if (!m) continue;
    return [{
      codigo: "texto-se-anuncia",
      corrigir: `${t.onde}, o texto anuncia o próprio post ("${m[0].trim()}"): tire o anúncio e comece pelo que aconteceu, como gente conta`,
      aviso: "o texto anuncia o próprio post",
    }];
  }
  return [];
}

/** Chamada genérica (regra do Bruno): pedir comentário "aqui"/"nos comentários", "siga para mais", "curta e compartilhe". */
export const CHAMADA_GENERICA = /\b(coment[ea]m?|comenta|cont[ae]) (aqui|a[ií]|abaixo|embaixo|pra gente|para a gente|pra mim|para mim)\b|\bmar(?:c|qu)[ae] (quem|algu[eé]m|um[a]? amig[oa]|o amigo|a amiga)\b|\b(aqui )?nos coment[aá]rios\b|\bdeix[ea] (seu|um|o seu) coment[aá]rio\b|\bsig[ae]m? (a gente |o perfil )?(para|pra) mais\b|\bme sig[ae]\b|\bcurt[ae] e compartilh/iu;
function chamadaGenerica(p: PostGerado): Reprovacao[] {
  // Fase 3 (Maestro): vale na legenda inteira, não só no fim ("comenta aqui" no meio da legenda também é genérico).
  const legenda = (p.legendas?.[p.rede_principal] ?? "").split(/\n+/).filter((l) => !/^\s*#/.test(l)).join("\n");
  const m = `${chamadaDoPost(p)}\n${legenda}`.match(CHAMADA_GENERICA);
  if (!m) return [];
  return [{
    codigo: "chamada-generica",
    corrigir: `a chamada do fim é genérica ("${m[0]}"): troque por uma específica, ligada ao post (o que salvar ou para quem mandar, nomeando a pessoa); se o post pede comentário, deixe só a pergunta real, sem "comente aqui" nem "nos comentários"`,
    aviso: "chamada genérica no fim",
  }];
}

/** Fase 3 (prova de pets 3): na forma em série, a marca só na última lâmina; no meio, o post vira anúncio. */
function marcaNoMeioDaSerie(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  const nome = ctx.marca?.nome?.trim();
  if (!nome || !FORMAS_EM_SERIE.has(p.forma ?? "")) return [];
  // O nome inteiro ou o começo dele com duas palavras ("Casa Certa" de "Casa Certa Maceió Imóveis"); uma palavra só
  // ("Erva" de "Erva & Cuia") é palavra do assunto.
  const so = (t: string) => ` ${semAcento(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const palavras = so(nome).trim().split(" ");
  const alvos = [...new Set([palavras.join(" "), ...(palavras.length > 2 ? [palavras.slice(0, 2).join(" ")] : [])])].map((x) => ` ${x} `);
  const slides = p.slides ?? [];
  const i = slides.findIndex((s, k) => k > 0 && k < slides.length - 1 && alvos.some((a) => so(`${s.titulo ?? ""} ${s.texto ?? ""}`).includes(a)));
  if (i < 0) return [];
  return [{
    codigo: "marca-no-meio-da-serie",
    corrigir: `a lâmina ${i + 1} fala da marca (${nome}) no meio da série: troque por mais uma cena do leitor; a marca entra só na última lâmina, em uma frase`,
    aviso: "a marca aparece no meio da série",
  }];
}

/** Nome comum de pessoa ou bicho (o ambíguo, como "Mel" ou "Rosa", fica de fora). */
const ehNomeComum = (w: string) => NOMES_COMUNS.has(semAcento(w)) && !NOMES_AMBIGUOS.has(semAcento(w));

/**
 * Fase 3 (amostra: "ninguém quer saber quem é a Vânia"): o gancho não abre pelo nome de um cliente. O grupo e a cena
 * vêm antes do personagem; o nome entra só depois da dor posta.
 */
function ganchoAbrePeloNome(p: PostGerado): Reprovacao[] {
  // Só o gancho: o título da capa que é só nome é do titulo-so-nome.
  for (const t of [(p.gancho ?? "").split("\n")[0]]) {
    const m = t.trim().match(/^(?:(?:a|o|dona|seu|sr\.?|sra\.?)\s+)?(\p{Lu}\p{Ll}{2,})(?=[^\p{L}]|$)/iu);
    if (!m || !/^\p{Lu}/u.test(m[1]) || !ehNomeComum(m[1])) continue;
    return [{
      codigo: "gancho-abre-pelo-nome",
      corrigir: `o gancho abre pelo nome de uma pessoa (${m[1]}): quem lê ainda não conhece ninguém; abra pela cena que o grupo do público vive (o que acontece, onde, quando) e deixe o nome, se couber, para depois da dor posta`,
      aviso: "o gancho abre pelo nome de uma pessoa",
    }];
  }
  return [];
}

/**
 * Fase 3: a lâmina do meio mostra (uma cena, uma fala, um objeto) e nunca explica. A frase que explica ou generaliza
 * ("É o que acontece...", "Muita gente acha que...", "A verdade é que...") é a voz de IA que o Bruno reprova.
 */
const EXPLICA_E = /^(?:é|foi|era) (?:o que|isso que|assim que|por isso|exatamente)(?![\p{L}])/iu;
const EXPLICA = /^(?:isso (?:acontece|mostra|prova|explica|significa|quer dizer)|ou seja|(?:muita gente|muitas pessoas|a maioria(?: das pessoas)?|todo mundo|quase todo mundo|poucos|pouca gente) (?:acha|pensa|acredita|esquece|nao sabe|nao percebe|ignora)|a verdade e que|o (?:segredo|problema|ponto|detalhe|motivo) (?:e|esta em) que|(?:na|em) (?:pratica|resumo|outras palavras)|a questao e|o que (?:pouca gente|ninguem|muitos) (?:sabe|percebe|conta|fala))\b/u;
function laminaExplica(p: PostGerado): Reprovacao[] {
  const slides = p.slides ?? [];
  for (const [i, s] of slides.entries()) {
    if (i === 0 || i === slides.length - 1) continue;
    for (const campo of [s.titulo ?? "", s.texto ?? ""]) {
      const f = campo.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).find((x) => EXPLICA_E.test(x.replace(/^[^\p{L}]+/u, "")) || EXPLICA.test(semAcento(x).replace(/^[^\p{L}]+/u, "")));
      if (!f) continue;
      return [{
        codigo: "lamina-explica",
        corrigir: `a lâmina ${i + 1} explica em vez de mostrar ("${curto(f, 60)}"): troque por uma cena, uma fala ou um objeto que deixe quem lê concluir sozinho`,
        aviso: "uma lâmina do meio explica em vez de mostrar",
      }];
    }
  }
  return [];
}

/** Resultado contado de alguém ("Em dois meses as reclamações pararam"): é caso, não cena do leitor. */
const RESULTADO_CONTADO = /^(?:em|depois de|apos|com) (?:\d+|um|uma|dois|duas|tres|quatro|cinco|seis|poucos|poucas|algumas|alguns) (?:dias|semanas|meses|anos|sessoes|aulas)\b/u;
/** Cliente sem nome que conta ou faz algo ("Uma cliente escreveu", "o aluno voltou"): também é caso. */
const CLIENTE_CONTANDO = /(?:^|[^\p{L}])(?:uma?|a|o|minha|meu|nossa|nosso) (?:cliente|aluna|aluno|paciente|tutora|tutor|compradora|comprador|leitora|leitor) (?:escreveu|contou|disse|falou|mandou|voltou|comprou|chegou|ligou|me disse|me contou|me mandou)(?=[^\p{L}]|$)/u;

/**
 * Fase 3 (o Wagner voltou no pets): na forma em série, a lâmina do meio é mais uma cena do leitor; caso de cliente
 * (nome de pessoa ou resultado contado) não entra.
 */
function casoNaSerie(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  // C10: a origem pode estar no site/respostas, não apenas na memória.
  // Só cede quando a conferência completa no servidor é obrigatória (falha bloqueia).
  if (casoCompostoComConferenciaObrigatoria()) return [];
  if (!FORMAS_EM_SERIE.has(p.forma ?? "")) return [];
  const ignorar = termosIgnorados(ctx);
  const slides = p.slides ?? [];
  for (const [i, s] of slides.entries()) {
    if (i === 0 || i === slides.length - 1) continue;
    const t = `${s.titulo ?? ""}\n${s.texto ?? ""}`;
    const nomes = nomesDoTexto(t).filter((n) => !ignorar.has(semAcento(n)));
    const resultado = t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).find((x) => RESULTADO_CONTADO.test(semAcento(x)) || CLIENTE_CONTANDO.test(semAcento(x)));
    if (!nomes.length && !resultado) continue;
    return [{
      codigo: "caso-na-serie",
      corrigir: `a lâmina ${i + 1} conta o caso de alguém (${nomes.length ? nomes.join(", ") : `"${curto(resultado!, 50)}"`}) no meio da série: troque por mais uma cena que o próprio leitor vive, sem nome nem resultado de cliente`,
      aviso: "caso de cliente no meio da série",
    }];
  }
  return [];
}

/** Fase 3: título que é só nome de pessoa e marca ("Fulana de Tal, Marca") não diz nada a quem lê. */
const LIGA_NOME = new Set(["de", "da", "do", "das", "dos", "e"]);
function tituloSoNome(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  const marca = ctx.marca?.nome?.trim();
  for (const [i, s] of (p.slides ?? []).entries()) {
    let t = (s.titulo ?? "").trim();
    if (!t) continue;
    if (marca) t = t.replace(new RegExp(marca.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), " ");
    const palavras = t.split(/[^\p{L}]+/u).filter(Boolean);
    if (!palavras.length || palavras.length > 6) continue;
    const soNome = palavras.every((w) => /^\p{Lu}/u.test(w) || LIGA_NOME.has(w.toLowerCase())) && palavras.some(ehNomeComum);
    if (!soNome) continue;
    return [{
      codigo: "titulo-so-nome",
      corrigir: `o título ${i === 0 ? "da capa" : `do slide ${i + 1}`} é só nome ("${curto(s.titulo ?? "", 50)}"): título diz o que acontece ou o que quem lê ganha; o nome, se couber, vai no texto`,
      aviso: "título que é só um nome",
    }];
  }
  return [];
}

/** Fim de série (conserto b do Maestro): a última lâmina leva a marca em uma frase e a chamada, cada uma até 14 palavras. */
const MAX_PALAVRAS_FIM_DA_SERIE = 14;
function fimDaSerieLongo(p: PostGerado): Reprovacao[] {
  const slides = p.slides ?? [];
  if (!FORMAS_EM_SERIE.has(p.forma ?? "") || slides.length < 2) return [];
  const fs = frasesDoBloco(slides.at(-1)!.texto ?? "");
  const longa = decisoesBrunoR20Ligada() ? undefined : fs.find((f) => palavrasDe(f).length > MAX_PALAVRAS_FIM_DA_SERIE);
  if (fs.length <= 2 && !longa) return [];
  return [{
    codigo: "fim-da-serie-longo",
    corrigir: longa
      ? `a última lâmina tem a frase "${curto(longa, 60)}" com ${palavrasDe(longa).length} palavras: o fim da série é a marca em uma frase e a chamada, cada uma com até ${MAX_PALAVRAS_FIM_DA_SERIE} palavras, sem folheto`
      : `a última lâmina tem ${fs.length} frases: o fim da série é a marca em uma frase e a chamada, nada mais`,
    aviso: "a última lâmina da série virou folheto",
  }];
}

/** As frases de um texto, uma linha por vez (a linha sem ponto é uma frase). */
const frasesDoBloco = (t: string) => t.split(/\n+/).flatMap((l) => frasesDaLinha(l)).filter((f) => palavrasDe(f).length);
/** Oração que começa por preposição ou conjunção ("pra ninguém ver", "que ninguém nota"): é parte da cena, não máxima. */
const SUBORDINADA = /^(?:pra|para|pro|pros|sem|com|de|do|da|que|quando|se|como|porque|enquanto|ate|depois|antes|ao|aos|no|na|nos|nas|em|por|pelo|pela)\s/u;
/** Fase 3: bastidor de founder com mais lâminas que um carrossel curto. */
function bastidorLongo(p: PostGerado): Reprovacao[] {
  const n = (p.slides ?? []).length;
  if (!ehBastidor(p as never) || n <= MAX_LAMINAS_BASTIDOR) return [];
  return [{
    codigo: "bastidor-longo",
    corrigir: `o bastidor tem ${n} lâminas: bastidor de founder é imagem única (1 lâmina, a cena e a frase) ou carrossel curto (até ${MAX_LAMINAS_BASTIDOR} lâminas); junte o que repete e deixe o resto na legenda`,
    aviso: "bastidor longo demais",
  }];
}

/** Opinião que embrulha a máxima ("Eu acho que cobrar cedo..."): sai antes de medir. */
const OPINIAO = /^(?:eu acho que|eu acredito que|acho que|acredito que|pra mim|para mim|a verdade e que|no fim(?: das contas| do dia)?)\s*,?\s*/u;
/** "quem X é Y": a sentença geral montada ("quem estraga é o atraso"). */
const QUEM_E = /(?:^|,\s*)(?:quem|o que) \p{L}+ (?:e|sao|era|foi) (?:o|a|os|as|um|uma|sempre|deixar|fazer|ter|nao)\b/u;
/** Pergunta de confirmação no fim ("..., não acha?", "..., né?"): retórica, ninguém responde. */
const PERGUNTA_RETORICA = /,\s*(?:nao acha|nao e mesmo|nao e|ne|certo|concorda|sabia|percebe|ve so)\s*\?+\s*$/u;

/**
 * Conserto (b): a lâmina que termina em frase de efeito (máxima, "quem X é Y", também embrulhada em "eu acho que" ou numa
 * oração depois da vírgula) ou em pergunta retórica é voz de IA. Cena, fala de gente e pergunta real passam.
 */
function fechoDeEfeito(p: PostGerado): Reprovacao[] {
  const slides = p.slides ?? [];
  // O gancho (a capa) também não fecha em pergunta retórica ("..., né?"): quem lê não tem o que responder.
  const g = frasesDoBloco(p.gancho ?? "").find((f) => PERGUNTA_RETORICA.test(semAcento(f).replace(/["“”]/g, "").trim()));
  if (g) return [{ codigo: "fecho-de-efeito", corrigir: `o gancho fecha numa pergunta retórica ("${curto(g, 60)}"): abra pela cena ou por uma pergunta real, que quem lê responderia`, aviso: "pergunta retórica no gancho" }];
  for (const [i, s] of slides.entries()) {
    if (i === 0) continue;
    const fs = frasesDoBloco(`${s.titulo ?? ""}\n${s.texto ?? ""}`);
    const ultima = fs.at(-1);
    if (!ultima) continue;
    const n = semAcento(ultima).replace(/["“”]/g, "").trim();
    if (PERGUNTA_RETORICA.test(n)) {
      return [{ codigo: "fecho-de-efeito", corrigir: `a lâmina ${i + 1} fecha numa pergunta retórica ("${curto(ultima, 60)}"): termine no fato ou na cena; pergunta só se for real, para quem lê responder`, aviso: "pergunta retórica no fim da lâmina" }];
    }
    // A última frase que não é pergunta (a chamada da última lâmina fica de fora).
    const afirmacao = [...fs].reverse().find((f) => !/\?\s*["”]?$/.test(f));
    if (!afirmacao || /^["“]/.test(afirmacao.trim())) continue;
    // A frase inteira solta fica com as marcas de IA (calibradas pela taxa humana); aqui, a máxima embrulhada em
    // opinião, a oração depois da vírgula e o "quem X é Y".
    const inteira = semAcento(afirmacao).replace(/[.!…]+$/, "").trim().replace(/^(?:e|mas|entao)\s+/, "");
    const a = inteira.replace(OPINIAO, "");
    const oracoes = a.split(/,\s*(?:e |mas )?/).slice(1).map((x) => x.trim()).filter((o) => o && !SUBORDINADA.test(o));
    const efeito = QUEM_E.test(a) || oracoes.some((o) => ehAforismo(o)) || (a !== inteira && ehAforismo(a));
    if (!efeito) continue;
    return [{
      codigo: "fecho-de-efeito",
      corrigir: `a lâmina ${i + 1} fecha em frase de efeito ("${curto(afirmacao, 60)}"): termine no fato, na cena ou no que a pessoa fez, sem sentença geral`,
      aviso: "frase de efeito no fim da lâmina",
    }];
  }
  return [];
}

/**
 * Rodada 15C: rótulo de aula no título da lâmina (DICA 1, EVITE, USE, "O que acontece:", título todo em maiúsculas) é
 * esqueleto de aula, marca de IA. "Passo 1: anote quem pagou" (o passo com o que fazer) não conta.
 */
const ROTULO_AULA = /^(dica|regra|li[cç][aã]o|mito|verdade|erro)\s*\d*\s*[.:-]|^(evite|use|fa[cç]a|n[aã]o fa[cç]a|aten[cç][aã]o|importante|resumo|conclus[aã]o|o que acontece|o problema|a solu[cç][aã]o|por que isso importa)\s*[.:!]?$/iu;
function rotuloDeAula(p: PostGerado): Reprovacao[] {
  for (const [i, s] of (p.slides ?? []).entries()) {
    if (i === 0) continue;
    const t = (s.titulo ?? "").trim();
    if (!t) continue;
    const letras = t.replace(/[^\p{L}]/gu, "");
    const maiusculas = letras.length >= 8 && letras === letras.toUpperCase() && palavrasDe(t).length >= 2;
    if (!ROTULO_AULA.test(t) && !/:$/.test(t) && !maiusculas) continue;
    return [{
      codigo: "rotulo-de-aula",
      corrigir: `o título da lâmina ${i + 1} ("${t}") é rótulo de aula: troque pelo que acontece naquela lâmina, dito como gente diz, sem maiúsculas nem dois-pontos`,
      aviso: "título com cara de aula",
    }];
  }
  return [];
}

/** O detalhe mais forte (número, resultado) nunca fica escondido só na legenda (medidas.ts, a mesma régua do avaliador). */
function provaSoNaLegenda(p: PostGerado): Reprovacao[] {
  const r = provaDaLegenda(p);
  if (!r.escondida) return [];
  return [{
    codigo: "prova-so-na-legenda",
    corrigir: `o número ou o resultado mais forte da história está só na legenda (${r.numeros.slice(0, 3).join(", ")}): ponha a prova numa lâmina, com o que ela mede, sem inventar nenhum`,
    aviso: "a prova da história está só na legenda",
  }];
}

/** As palavras de conteúdo de um texto (a lista comum de palavras vazias, medidas.ts), sem acento e sem o plural simples. */
const conteudo = (t: string) => palavrasDe(t).map(normalizar).filter((w) => !PALAVRAS_VAZIAS.has(w)).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w));

/** Itens de lista de uma lâmina: o checklist do visual ou as linhas com marcador do texto. */
function itensDaLamina(s: PostGerado["slides"][number]): string[] {
  if (s.visual?.tipo === "checklist") return s.visual.itens;
  const linhas = (s.texto ?? "").split("\n").filter((l) => /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑✓])\s*\S/u.test(l));
  return linhas.length >= 2 ? linhas : [];
}

/** A lâmina do meio não repete em lista o que a anterior já disse em texto. */
function listaRepeteLamina(p: PostGerado): Reprovacao[] {
  const slides = p.slides ?? [];
  for (let i = 2; i < slides.length; i++) {
    const itens = itensDaLamina(slides[i]);
    if (itens.length < 2) continue;
    const antes = new Set(conteudo(`${slides[i - 1].titulo ?? ""} ${slides[i - 1].texto ?? ""}`).filter((w) => w.length >= 4));
    const repetem = itens.filter((it) => {
      const ws = conteudo(it).filter((w) => w.length >= 4);
      return ws.length > 0 && ws.filter((w) => antes.has(w)).length / ws.length >= 0.6;
    }).length;
    if (repetem / itens.length < 2 / 3) continue;
    return [{
      codigo: "lista-repete-lamina",
      corrigir: `a lista da lâmina ${i + 1} repete o que a lâmina ${i} já disse: troque a lista por algo novo (o próximo passo, a prova, o que muda) ou junte as duas lâminas`,
      aviso: "uma lâmina repete em lista o que a anterior disse",
    }];
  }
  return [];
}

function regionalismo(p: PostGerado, ctx: ContextoPortao): Reprovacao[] {
  if (ctx.regionalismo === undefined) return [];
  const textos = textosDoPost(p);
  const achado = textos.map((t) => t.texto.match(RE_REGIONAL)?.[0]).find(Boolean);
  if (!achado) return [];
  if (ctx.regionalismo === null) {
    return [{ codigo: "regionalismo", corrigir: `"${achado}" é fala regional e a marca não fala assim: escreva no português que qualquer brasileiro lê (você, seu)`, aviso: "fala regional que a marca não usa" }];
  }
  if (!RE_DE_FORA.test(chamadaDoPost(p))) return [];
  return [{ codigo: "regionalismo", corrigir: `a chamada fala com gente de fora da região e o texto usa "${achado}": com quem é de fora, a voz fica neutra (você, seu) no post inteiro`, aviso: "fala regional num post para gente de fora da região" }];
}

export function marcasIa(p: PostGerado, ctx: ContextoPortao = {}): Reprovacao[] {
  return reprovacoesDasMarcas(marcasDaPeca(pecaDoPost(p), { publico: ctx.publicoTermos, vocabulario: vocabularioDaConta(ctx) }));
}

// ---------- Portão ----------

/** Os motivos de reprovação do post (lista vazia: passou). Puro, sem IA. */
export function portao(p: PostGerado, ctx: ContextoPortao = {}): Reprovacao[] {
  const textos = textosDoPost(p);
  const todos = [
    ...rotulosDeFontePublicadosR20(p),
    ...placeholder(textos, ctx),
    ...ingles(textos, ctx),
    ...cortado(textos),
    ...ganchoLongo(p),
    ...printXLongo(p),
    ...tiques(textos),
    ...promessaContavel(p),
    ...salveSemItem(p, textos),
    ...rotuloDuplicado(p),
    ...pacienteIdentificavel(p, ctx),
    ...estouro(p, ctx),
    ...ctaNoMeio(p),
    ...ctaRedeErrada(p),
    ...semItemSalvavel(p, textos, ctx),
    ...listaServico(p, ctx),
    // Rodada 15: sai a cobrança do número do caso no gancho e nos slides (casoSemNumero): a história decide.
    ...ganchoDoDono(p, ctx),
    ...apontaSemFoto(p, textos, ctx),
    ...nomeInventado(textos, ctx),
    ...formulaBloqueada(p, ctx),
    ...assuntoRepetido(p, ctx),
    ...guardaMarca(p, { concorrentes: ctx.concorrentes ?? [], permitido: ctx.citaConcorrente }),
    ...rotuloRepeteDestaque(p),
    ...dinheiroSemMoeda(p),
    ...capaRodapeLongo(p),
    ...capaRepete(p),
    ...chamadaForaDoTipo(p),
    ...ganchoComComentario(p),
    ...ganchoRepetePalavra(p),
    ...ganchoAbstrato(p),
    ...textoSeAnuncia(p),
    ...chamadaGenerica(p),
    ...marcaNoMeioDaSerie(p, ctx),
    ...ganchoAbrePeloNome(p),
    ...laminaExplica(p),
    ...casoNaSerie(p, ctx),
    ...tituloSoNome(p, ctx),
    ...fimDaSerieLongo(p),
    ...bastidorLongo(p),
    ...fechoDeEfeito(p),
    ...rotuloDeAula(p),
    ...ganchoPerguntaLonga(p),
    ...provaSoNaLegenda(p),
    ...listaRepeteLamina(p),
    ...regionalismo(p, ctx),
    ...esqueletoDiferente(p, ctx),
    ...cenarioInventado(textos, ctx),
    ...slidePromete(p),
    ...siglaOuSistema(p, ctx),
    ...plateiaSemFonte(p),
    ...laminasDemais(p),
    ...laminaLonga(p),
    ...laminaSemTitulo(p),
    ...fimSemChamada(p),
    ...bastidorNaTela(p),
    ...grifoCortado(p),
    ...euSemAutor(p),
    ...copiaDoViral(p, ctx),
    ...copiaDoConcorrente(p, ctx),
    ...marcasIa(p, ctx),
    // Rodada 14, volta 1 do juiz: quem assina é quem fala, promessa entregue nas lâminas, história nas lâminas e na
    // ordem, tweet e gancho que se entendem sozinhos, isca de material só com o material inteiro.
    ...leituraFria(p, [ctx.marca?.nome ?? "", ...(ctx.ignorar ?? [])]),
    // Rodada 16: a história até o fim e a chamada que vende (qualidade/portao-r16.ts).
    ...portaoR16(p, ctx),
  ];
  const vistos = new Set<string>();
  return todos.filter((r) => (vistos.has(r.corrigir) ? false : (vistos.add(r.corrigir), true)));
}

/** O item de revisão que o founder lê, com até três motivos em português simples. */
export function avisoDoPortao(reprovacoes: Reprovacao[]): string {
  return `${PREFIXO_PORTAO}: ${[...new Set(reprovacoes.map((r) => r.aviso))].slice(0, 3).join("; ")}.`;
}

/**
 * Confere de novo, sem IA, e deixa no post só o item do portão de agora: troca o antigo, tira quando o post passa.
 * Serve ao fim da pauta, depois das reescritas do lote.
 */
export function marcarPortao(posts: PostGerado[], ctx: ContextoPortao = {}, extras?: (p: PostGerado) => Reprovacao[], op: { log?: boolean } = {}): PostGerado[] {
  // A mesma fórmula em dois posts do lote: o de depois vai para revisão (no máximo 1 por marca a cada 15 posts).
  const usadas = new Set<string>();
  const repetidas = posts.map((p) => {
    const fs = formulasDoTexto(textoDoPost(p));
    const rep = fs.filter((f) => usadas.has(f));
    fs.forEach((f) => usadas.add(f));
    return rep.map((f): Reprovacao => ({
      codigo: "formula-repetida",
      corrigir: `a fórmula ${nomeDaFormula(f)} já está em outro post deste lote: reescreva sem ela`,
      aviso: `fórmula repetida em outro post da pauta (${nomeDaFormula(f)})`,
    }));
  });
  // O mesmo assunto em mais de 2 posts do lote: do 3º em diante vai para revisão (no máximo 2 peças por tese).
  const assuntoDemais = posts.map((p, i): Reprovacao[] => {
    if (!p.assunto) return [];
    const antes = posts.slice(0, i).filter((x) => x.assunto && mesmoAssunto(x.assunto, p.assunto!)).length;
    return antes >= 2
      ? [{ codigo: "assunto-repetido-no-lote", corrigir: `o assunto "${p.assunto}" já está em 2 posts deste lote: escreva sobre outro assunto do material`, aviso: `assunto que já está em 2 posts desta pauta (${p.assunto})` }]
      : [];
  });
  // Rodada 13: lista numerada na legenda em mais de um post do lote (virava "cara de IA"): os outros vão para revisão.
  const ficaComLista = postComListaDoLote(posts);
  const listaDemais = posts.map((p, i): Reprovacao[] =>
    ficaComLista >= 0 && i !== ficaComLista && temListaNumerada(p)
      ? [{ codigo: "lista-repetida-no-lote", corrigir: "outro post deste lote já termina em lista numerada: conte em frases, sem numerar", aviso: "lista numerada repetida em outro post da pauta" }]
      : []);
  return posts.map((p, i) => {
    // extras: o que a checagem por IA ainda acusa (portao-ia.ts), que as regras de código não veem.
    // Pauta de verificação da R13: só o que o founder precisa agir vira item; a régua interna vai para o log.
    const r = soDoFounder(p.id, [...portao(p, ctx), ...repetidas[i], ...assuntoDemais[i], ...listaDemais[i], ...(extras?.(p) ?? [])], op.log !== false);
    // Depois da auditoria de cobertura (decisão do Bruno): o tamanho do post é alerta, só no log.
    if (op.log !== false) for (const a of [...alertasDoTexto(p), ...alertasDePalavrasR20(p)]) console.info(`[portao] alerta: ${p.id} ${a.codigo.replace(/-/g, "_")}`);
    const antes = p.precisa_revisao ?? [];
    const outros = antes.filter((x) => !ehItemDoPortao(x));
    if (!r.length && outros.length === antes.length) return p;
    const lista = r.length ? [...outros, avisoDoPortao(r)] : outros;
    return { ...p, precisa_revisao: lista };
  });
}

/**
 * O portão com uma reescrita: os posts reprovados vão ao modelo uma vez, com os motivos; o que ainda reprovar sai com
 * o item do portão. Sem modelo, só marca. Nunca lança erro.
 */
export async function aplicarPortao(posts: PostGerado[], llm: LLM | null, ctx: ContextoPortao = {}, op: { prazoMs?: number; fatos?: string[] } = {}): Promise<ResultadoTiques> {
  const r = await corrigirTiques(posts, llm, {
    soSaude: true,
    alemDisso: (p) => portao(p, ctx),
    voltas: 1,
    rotuloRevisao: PREFIXO_PORTAO,
    prazoMs: op.prazoMs,
    fatos: op.fatos,
  });
  // Pauta de verificação da R13: o item fica só com o que o founder precisa agir.
  return { ...r, posts: marcarPortao(r.posts, ctx, undefined, { log: false }) };
}

/** Diagnóstico puro: contagem informa a revisão visual; não reprova nem dispara reescrita. */
export function alertasDePalavrasR20(p: PostGerado): { codigo: string; aviso: string }[] {
 if (!decisoesBrunoR20Ligada()) return [];
 const achados = (p.slides ?? []).flatMap((s, i) => {
  const n = palavrasDaLamina(s);
  const alvo = i === 0 ? tetosDoPost(p).gancho : s.papel === "causa" ? MAX_PALAVRAS_CAUSA : tetoDaLaminaDoPost(p);
  return n > alvo ? [{codigo:"palavras-referencia", aviso:`Lâmina ${i + 1}: ${n} palavras, referência ${alvo}; conferir clareza e leitura na arte sem picotar frases.`}] : [];
 });
 return achados;
}
