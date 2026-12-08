import { auditoriaR22Ligada } from "@/lib/auditoria-r22/contrato";
import { auditoriaDasPreferencias } from "@/lib/auditoria-r22/contexto";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { templateDaSequencia } from "@/lib/render/lista-carrossel";
import { comFotosDoSite } from "@/lib/imagem/fotos-do-site";
import { comAcervoDeFotos } from "@/lib/brand/com-fotos";
import { createHash, randomBytes } from "node:crypto";
import type { Analise, BrandProfile, Nicho, PerfilInstagram, PostGerado, Rede } from "@/lib/types";
import { PRAZO_POSTS_MS, provedorConfigurado } from "@/lib/llm";
import { nomeDoPerfil } from "@/lib/brand/nome";
import { resumirPreferencias, textoPreferencias } from "@/lib/feedback";
import { montarPrompt, SISTEMA } from "@/lib/llm/prompt";
import { store } from "@/lib/store";
import { contextoViralDoNicho } from "@/lib/virais";
import { comPorQueDoPostFinal, comPorQueEste, comProvaDoRoteiro, ordenarParaOLote, umaNotaPorPauta } from "@/lib/radar/motor";
import { aplicarGuardaDeSaude, aplicarGuardaImobiliaria, aplicarGuardaJuridica, aplicarGuardaSeguros } from "@/lib/motor/guarda-saude";
import { aplicarGuardaDoNicho } from "@/lib/motor/guarda-nicho";
import { comOrigemDoCaso } from "@/lib/motor/origem-caso";
import { cirurgiaDoPost } from "@/lib/motor/cirurgia";
import { portaoR16 } from "@/lib/qualidade/portao-r16";
import { ITEM_SEM_REVISAO, revisarPortugues } from "@/lib/motor/revisao-portugues";
import { comGenteAnonima } from "@/lib/motor/cena-sem-rosto";
import { acabamento, ehDorComoVenda, problemasDeTitulo, semJargao, semPontoDuplo, semPreencherEmTitulo } from "@/lib/motor/acabamento";
import { corrigirTiquesDosRoteiros } from "@/lib/motor/tiques-roteiro";
import { editorFinal, editorFinalLigado } from "@/lib/motor/editor-final";
import { pontuarPost } from "@/lib/motor/pontuacao";
import { dividirLaminas } from "@/lib/motor/divisor";
import { cicloDoPost, cicloLigado, reescreverPost, variacaoNoLote } from "@/lib/motor/ciclo";
import { fidelidadeLigada } from "@/lib/qualidade/fidelidade-juiz";
import { arquetipoDeTroca, arquetiposRecentes, dadosDaVaga } from "@/lib/motor/arquetipos";
import { avaliarGanchos, avaliarPost, type EntradaAvaliacao } from "@/lib/qualidade/avaliador";
import { medirCusto } from "@/lib/llm/medidor";
import { historiasDaPauta, historiasDoTexto, postsRepetidosParaRevisao, repeticoesDoLote, roteirosLimpos } from "@/lib/motor/historias-do-lote";
import { textosVisiveisDoPost, trocarNoPost, trocarNoRoteiro } from "@/lib/motor/campos-visiveis";
import { comRevisao, textosVisiveis, type PecaRevisavel } from "@/lib/motor/revisao";
import { comRegistro } from "@/lib/conhecimento/registro";
import { principioValido } from "@/lib/conhecimento";
import { principiosDoLote } from "@/lib/conhecimento/lote";
import { padroesDeVideoDoNicho, type PadraoVideo } from "@/lib/radar/catalogo-vivo";
import type { ReferenciaNicho } from "@/lib/radar/contrato";
import { veioDe, type InfoOrigens, type PostParaOrigem } from "@/lib/origens";
import { montarCalendario } from "./calendario";
import { analiseLocal } from "./local";
import { nichoDaPauta, palpiteNicho } from "./nicho";
import { nomesConcorrentes } from "@/lib/qualidade/guarda-marca";
import { formulasLocaisDaSemana, registrarFormulasDoLote } from "@/lib/qualidade/repeticao";
import { analiseIASchema, extrairJson, postDaSaida, semTravessao, templateValido, type AnaliseIA } from "./schema";
import { demoPorDominio } from "./demo";
import type { EventoDoMotor, FaltandoAoVivo, Preferencias, RoteiroVideo, VeioDe } from "@/lib/motor/contrato";
import { criarOuvinteAoVivo } from "./ao-vivo";
import { intercalar, postsDoFounder, referenciaDoPadrao } from "@/lib/motor/local-founder";
import { aplicarLinkDestino } from "@/lib/motor/link-destino";
import { conselhoDaConta, consultaDaMemoria, extrairInspiracoes, itensRecentes, montarContexto, redesDoMotor } from "@/lib/motor/contexto";
import { casoRealDaMarca, fontesDaVoz, lerRegionalismo, objetivoDaPessoa, vozRegionalParaOMotor, type RegionalismoLido } from "@/lib/motor/marca-voz";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { MidiaGuardada, MidiaMotor } from "@/lib/midias/contrato";
import type { AprendizadoMotor } from "@/lib/aprendizado/contrato";
import { corrigirTiques, ehNichoDeSaude, ehNichoImobiliario, ehNichoJuridico, ehNichoSeguros, guardaDeSaude, guardaImobiliaria, guardaJuridica, guardaSeguros } from "@/lib/aprendizado/tiques";
import { lerPerfilInstagram } from "@/lib/brand/instagram";
import { postsQueRepetem } from "@/lib/motor/repeticao";
import { aplicarRepeticao, repeticaoLigada } from "@/lib/qualidade/repeticao-entre-posts";
import { usuarioDoInstagram } from "@/lib/brand/instagram-url";
import { filtrarLocal } from "@/lib/motor/local-filtros";
import { aplicarExtras, saidaMotorSchema, saidaParaAnaliseIA, type ResultadoMotor } from "@/lib/motor/saida";
import { montarPromptMotor, sistemaMotor } from "@/lib/llm/prompt-motor";
import { coordenarAoVivo, gerarLoteParalelo, idDoRoteiroDeOrigem, idDoRoteiroNovo, lembretesDoPedido, logSemOrigemDosRoteiros, opcoesDeOrigem, origemDaPauta, origensLivres, pautaDoLote, pautaDosRoteiros, pedidoDeRoteirosNovos, type PautaPost } from "@/lib/motor/paralelo";
import { pedidosDeMaterial, perfilDaMarca, viraisParaOLote, type ViraisDoLote } from "@/lib/radar/origem";
import { casarViraisComPauta } from "@/lib/motor/casamento";
import { fatosDoInstagram, pesquisaDoLote, pesquisaLoteLigada, type ArmazemDaPesquisa } from "@/lib/motor/pesquisa-lote";
import {
  completarEnderecamento,
  contextoDoSite,
  garantirEnderecamento,
  objetivosDoRodizio,
  REVISAR_PUBLICO,
  type ContextoEnderecamento,
} from "@/lib/motor/enderecamento";
import { objetivosDoSite } from "@/lib/motor/inferir";
import { garantirRoteiros, quantosRoteiros } from "@/lib/motor/roteiros-locais";
import { comOrigemNoRoteiro, comPlanoNosRoteiros, pontuarRoteiro, relatosDoCadastro } from "@/lib/motor/roteiro-regras";
import { benchmarkLocal } from "@/lib/motor/benchmark";
import {
  aprendizadosLocais,
  calcularAprendizados,
  desempenhoDosPosts,
  ordenarPorAprendizado,
  pontuacaoAprendida,
  temAprendizado,
} from "@/lib/motor/aprendizados";
import { diaDaSemana } from "@/lib/motor/saida";
import { checarNumeros, comOrigemDosNumeros, fontesRotuladas, humanizarAnalise, humanizarCampos, humanizarTudo, limparFormato, numerosDasFontes, textosDasFontes, trocarNumerosSemFonte } from "@/lib/motor/checar-numeros";
import type { Decisao, ResultadoPost } from "@/lib/feedback";
import { ultimaPorPost } from "@/lib/feedback";
import type { CalendarioItem } from "@/lib/types";
import { textoDaMarca } from "./nicho";
import { aplicarContextoMarca } from "@/lib/contexto/revisao";
import { comIdentidade } from "@/lib/render/identidade";
import { identidadesExistentes } from "@/lib/render/identidades-existentes";
import { comEstiloVisual } from "@/lib/imagem/estilo-do-post";
import { marcarPortao, type ContextoPortao, type Reprovacao } from "@/lib/qualidade/portao";
import { consertarListasDoLote, consertosDeCodigo, ortografia, ortografiaRoteiro, roteiroSemChamadaGenericaDupla, semChamadaGenericaDupla } from "@/lib/qualidade/portao-consertos";
import { visuaisCoerentes } from "@/lib/qualidade/visual-coerente";
import { comChamadaDoMaterial } from "@/lib/motor/chamada-material";
import { autorDoFounder } from "@/lib/motor/autor";
import { humanizarLigado, humanizarPosts } from "@/lib/motor/humanizar";
import { publicoEhDono, publicoEhEmpresa } from "@/lib/motor/leitor";
import { aplicarPortaoComIa } from "@/lib/qualidade/portao-ia";
import { aplicarPortaoRoteiros, marcarPortaoRoteiros } from "@/lib/qualidade/portao-roteiro-ia";
import type { ContextoPortaoRoteiro } from "@/lib/qualidade/portao-roteiro";
import { marcaParaMedir, mede } from "@/lib/render/mede";
import { fichaCompleta, type FichaFounder } from "@/lib/memoria/ficha";
import { fotoDeIAPodeIr } from "@/lib/rosto/uso";
import { atribuirRosto, novoEstadoDoLote, poolDoRosto, quadroDoPost, rostoNaCapaLigado } from "@/lib/rosto/no-post";
import { blocoDaConta, blocoDosConcorrentes, carregarAcervo, escritaHumanaDoLote, lerAcervoDaConta, postsDosConcorrentes, tipoDeContaDaEmpresa, textosDosConcorrentes, tiposDaMesmaLinguagem, type AcervoDaConta } from "@/lib/acervo/no-motor";
import { alternanciaLigada, materialDasFontes, postsQueRenderam } from "@/lib/motor/alternancia";
import { comRepertorioPadrao, escolhidasDosRoteiros } from "@/lib/regras-motor/repertorio";
import { falasDoMotor, textoDaFalaComoFonte } from "@/lib/motor/falas";
import { tirarAspasSemFonte } from "@/lib/motor/falas-sem-fonte";
import { notasR19Ligada } from "@/lib/motor/notas-r19";
import { candidatosDoEstrategista, pautaComEstrategia, pedirEstrategia, PRAZO_ESTRATEGISTA_MS, roteirosComEstrategia, soLinguagemIgual } from "@/lib/motor/estrategista";
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import { regrasLigadas } from "@/lib/regras-motor/repositorio";
import { linhaDaCostura, medirCostura } from "@/lib/motor/costura";
import { aplicarPlano, planoDaPauta, planoDoRecomendado, planoPadrao } from "@/lib/motor/chamadas";
import { semDirectSemCanal, temCanalDeConversa } from "@/lib/motor/canal-r21";
import { recomendarPlanoDoAcervo } from "@/lib/motor/plano-chamadas";
import { OBJETIVOS, type ObjetivoId } from "@/lib/motor/constantes";
import { citacaoSemRepeticao, tituloSemPedido, comChamadaNoFim, comGanchoDoFio, comTituloNasLaminas, semBastidor, semGrifoCortado } from "@/lib/qualidade/portao-consertos";
import { AVISO_APRENDIZADO_INDISPONIVEL, AVISO_FORA_DA_CONTA, AVISO_MEMORIA_INDISPONIVEL, ehFalhaDeConexao, ErroDaPauta, esperasDeReconexaoMs, exigeIa, MSG_IA_INDISPONIVEL, MSG_LIMITE_VISITANTE, MSG_TETO_GLOBAL } from "./erros";
import { conferirFidelidadeFinal } from "@/lib/qualidade/fidelidade-final-servidor";

export const LIMITE_POSTS = 12;

export function novoId(): string {
  return randomBytes(6).toString("base64url");
}

export function chaveUrl(url: string): string {
  const u = new URL(url);
  return (u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "")).toLowerCase();
}

/** Hash curto e estável das preferências: a mesma escolha dá a mesma chave, em qualquer ordem de campos. */
export function hashPreferencias(p: Preferencias): string {
  const ordenar = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(ordenar)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v as Record<string, unknown>)
              .filter(([, x]) => x !== undefined)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, x]) => [k, ordenar(x)]),
          )
        : v;
  return createHash("sha256").update(JSON.stringify(ordenar(p))).digest("base64url").slice(0, 12);
}

/** Hash curto dos resultados informados (o último de cada post). Vazio quando não há nenhum. */
export function hashResultados(resultados: ResultadoPost[] = []): string {
  const rs = ultimaPorPost(resultados).map((r) => [r.post_id, r.curtidas, r.comentarios, r.salvamentos, r.alcance, r.compartilhamentos ?? null]);
  return rs.length ? createHash("sha256").update(JSON.stringify(rs)).digest("base64url").slice(0, 10) : "";
}

/**
 * Chave do cache: a URL, o hash das preferências (preferências diferentes = análise diferente) e, quando o founder
 * já informou números, o hash dos resultados: plano feito antes das métricas não é servido depois delas.
 */
export function chaveCache(url: string, preferencias?: Preferencias | null, resultados?: ResultadoPost[], memoria?: string, aprendizado?: string): string {
  // v2: posts com destaque, direção de capa e padrão viral. Mudou o formato da análise, suba a versão.
  const base = `v2:${chaveUrl(url)}`;
  const comPref = preferencias ? `${base}#m:${hashPreferencias(preferencias)}` : base;
  const r = hashResultados(resultados);
  const comRes = r ? `${comPref}#r:${r}` : comPref;
  // Memória diferente (itens novos, outro rodízio de itens, estilo novo) é outro lote: não serve o cache antigo.
  const comMem = memoria ? `${comRes}#mem:${memoria}` : comRes;
  // Decisão ou regra nova (aprovar, recusar, editar) também: gerar de novo depois de decidir traz outro lote.
  const antiga = aprendizado ? `${comMem}#apr:${aprendizado}` : comMem;
  return `${antiga}${auditoriaR22Ligada() ? "#auditoria-r22:1" : ""}${process.env.FONTE_NATUREZA === "1" ? "#natureza:1" : ""}${process.env.FIDELIDADE_BLOQUEANTE === "1" ? "#fidelidade-bloqueante:1" : ""}${process.env.DECISOES_BRUNO_R20 === "1" ? "#decisoes-bruno-r20:4" : ""}${process.env.RITMO_POR_FRASE === "1" ? "#ritmo-por-frase:1" : ""}${process.env.PRIMARIA_NA_ARTE === "1" ? "#primaria-na-arte:1" : ""}`;
}

/** Hash curto de um texto (chave do cache). */
const hashTexto = (t: string) => createHash("sha256").update(t).digest("base64url").slice(0, 10);

/** Hash curto dos itens e do estilo da memória que vão para o motor. Vazio sem memória. */
export function hashMemoria(m: MemoriaMotor | null | undefined): string {
  if (!m || (!m.itens.length && !Object.keys(m.estilo).length)) return "";
  const dados = [m.itens.map((i) => [i.id, i.texto]), m.estilo];
  return createHash("sha256").update(JSON.stringify(dados)).digest("base64url").slice(0, 10);
}

function redesAtivas(b: BrandProfile): Rede[] {
  const r = (["linkedin", "instagram", "x", "facebook"] as Rede[]).filter((k) => b.handles[k]);
  return r.length ? r : ["linkedin", "instagram"];
}

/** O que ainda muda depois do evento "posts_prontos": vem da chamada do resto. */
function faltandoNoResto(pref: Preferencias): FaltandoAoVivo[] {
  return ["calendario", "roteiros", "estrategia", ...(pref.concorrentes?.length ? (["benchmark"] as const) : [])];
}

/** Converte a saída validada (IA ou motor local) em Analise com ids e calendário. */
export function finalizar(
  id: string,
  brand: BrandProfile,
  saida: AnaliseIA,
  origem: Analise["origem"],
  provedor: string | null,
  avisos: string[],
  /** Com contexto, o endereçamento de cada post é copiado e completado (o que faltar vai para revisão, se pedido). */
  enderecar?: ContextoEnderecamento,
): Analise {
  const limpa = semTravessao(saida);
  const posts: PostGerado[] = limpa.posts.map((p, i) => ({ ...enderecamentoDoPost(p, i, enderecar), ...postDaSaida(p, id, i) }));
  return {
    id,
    url: brand.url,
    nicho: limpa.nicho,
    resumo_negocio: limpa.resumo_negocio,
    publico: limpa.publico,
    tom_de_voz: limpa.tom_de_voz,
    posicionamento: limpa.posicionamento,
    pilares: limpa.pilares,
    diagnostico: limpa.diagnostico,
    estrategia: limpa.estrategia,
    posts,
    calendario: montarCalendario(posts, limpa.estrategia),
    // Perfis lidos antes da correção de nome (ex.: "Solução para empresas" no lugar de "Omie") saem com o nome certo.
    brand: origem === "demo" ? brand : { ...brand, nome: nomeDoPerfil(brand) },
    origem,
    provedor,
    avisos: [...brand.avisos, ...avisos],
    criadoEm: new Date().toISOString(),
  };
}

/** Sem padrao_referencia, usa o nome do padrão da base e o link da fonte verificada, quando o id existe no catálogo. */
function comReferencia(p: PostGerado): PostGerado {
  if (p.padrao_referencia?.nome?.trim()) return p;
  const ref = referenciaDoPadrao(p.padrao_inspirador);
  return ref ? { ...p, padrao_referencia: ref } : p;
}

/** Copia o endereçamento que veio na saída; com contexto, completa o que faltar. */
function enderecamentoDoPost(p: AnaliseIA["posts"][number], i: number, ctx?: ContextoEnderecamento): Pick<PostGerado, "enderecamento" | "precisa_revisao"> {
  if (!ctx) return {};
  const legenda = p.legendas[p.rede_principal] || p.legendas.instagram;
  const { enderecamento, completou } = completarEnderecamento(p.enderecamento, { ...p, legenda }, i, ctx);
  return ctx.marcarRevisao && completou ? { enderecamento, precisa_revisao: [REVISAR_PUBLICO] } : { enderecamento };
}

export interface AnalisarOpcoes {
  quantidade: number;
  email?: string | null;
  /** Chaves de uso para o limite da demo (e-mail e IP); todas precisam estar abaixo do limite. */
  identificadores: string[];
  /**
   * Rodada 20: quem pede tem conta e paga em créditos. Sem limite por acesso (LIMITE_ANALISES_POR_EMAIL); vale só o
   * teto contra script. Ausente: visitante, com o limite do acesso (acima dele, erro claro, nunca pauta sem IA).
   */
  comCreditos?: boolean;
  /**
   * Padrão (desde 11/10): a pauta exige IA. Se a IA falhar depois das novas tentativas (falha de conexão espera e tenta até 3
   * vezes), a análise para com ErroDaPauta "ia_indisponivel" e a rota estorna o crédito, em vez de devolver a pauta feita sem IA.
   * `false` (ou PAUTA_EXIGE_IA=0) volta à versão sem IA com aviso.
   */
  exigirIa?: boolean;
  /**
   * Rodada 20: sessão aberta em outro site que não a marca da conta. A pauta entra na conta (para reabrir, personalizar
   * e decidir), sem memória, regras nem fotos da marca da conta. Ausente: só a marca da conta registra (aprendizado).
   */
  registrarNaConta?: (analiseId: string) => Promise<void>;
  forcarNovo?: boolean;
  /** Onboarding em camadas. Com preferências, o motor novo (PROMPT_MOTOR_POSTS.md) entra no lugar do prompt antigo. */
  preferencias?: Preferencias;
  /** Geração ao vivo: o post sendo escrito e cada post pronto saem por aqui enquanto a IA escreve. */
  aoVivo?: (e: EventoDoMotor) => void;
  /** Cancela a chamada da IA quando a pessoa fecha a página. */
  sinal?: AbortSignal;
  /**
   * Rodada 17: uma lista de regras do motor dada (a prova curta e o replay): é usada como está, sem ler o banco, e passa
   * pelo mesmo filtro das ligadas (regrasParaEtapa; quem testa passa a regra com estado "ligada"). Lista vazia = o motor
   * de antes. Ausente: o motor lê as regras ligadas (repositório, cache de 60 s; nunca lança).
   */
  regras?: readonly RegraMotor[];
  /**
   * Pauta antecipada (onboarding, antes do clique em "Gerar"): roda igual, mas não conta no uso, não registra o lote
   * nem marca a memória usada. O clique confirma (POST /api/analyze/confirmar); descartada, não deixa rastro na conta.
   */
  antecipada?: boolean;
  /**
   * Memória do founder (só com conta): busca os itens do lote pela consulta e marca os que os posts usaram.
   * Ausente = fluxo de antes, sem memória.
   */
  memoria?: {
    buscar: (consulta: string) => Promise<MemoriaMotor>;
    marcarUsados: (ids: string[]) => Promise<void>;
    /** Rodada 10: a ficha fixa do founder (completa com a memória o que faltar). Ausente = sem ficha. */
    ficha?: (nome: string | null) => Promise<FichaFounder | null>;
  };
  /**
   * Aprendizado com as decisões do founder (só com conta): sorteia o grupo de controle, carrega regras, aprovados
   * parecidos e temas a evitar, e registra o lote gerado. Ausente = fluxo de antes.
   */
  aprendizado?: {
    /** Sorteia o grupo de controle; conta com poucos lotes decididos nunca cai nele. */
    sortearControle: () => Promise<boolean>;
    /** dominio: a marca da pauta; exemplos de estilo e regras só de pautas dela. */
    carregar: (consulta: string, controle: boolean, dominio?: string) => Promise<AprendizadoMotor>;
    registrarLote: (analiseId: string, info: { controle: boolean; regras: number; exemplos: number }) => Promise<void>;
    /** Rodada 17: a história escolhida em "Próximas histórias" virou pauta; sai da lista. Ausente = nada a marcar. */
    usarHistoria?: (texto: string) => Promise<void>;
  };
  /**
   * Biblioteca de mídias da conta (só com conta): as fotos usáveis vão no CONTEXTO (até 8) e, depois de escritos os
   * posts, cada post com capa recebe a foto que mais combina (midia_id). Ausente = fluxo de antes, capa por IA.
   */
  /**
   * "Veio de:" com as datas reais da memória da conta (só com conta). Ausente ou com falha: a origem sai do que o motor
   * já sabe (itens da memória usados e origem do tema), sem data.
   */
  origens?: (posts: PostParaOrigem[]) => Promise<Record<string, VeioDe[]>>;
  /**
   * Rodada 19 (pesquisa a cada lote): o cache da pesquisa da conta (tabela pesquisa_lote). Só com PESQUISA_LOTE=1 e conta:
   * ausente (visitante, teste), não há pesquisa e o motor é o de sempre.
   */
  pesquisa?: ArmazemDaPesquisa;
  /**
   * Rodada 15: a análise da própria conta e dos concorrentes no Instagram (F1b e F1c). Ausente: o motor procura pelo @
   * da empresa e do founder (tabela acervo_instagram ou os arquivos do repo); null: sem acervo da conta.
   */
  acervoConta?: AcervoDaConta | null;
  midias?: {
    /** rosto.liberado: a conta deu consentimento e tem foto "Sou eu" (o post pode oferecer criar foto com IA). */
    carregar: () => Promise<{ todas: MidiaGuardada[]; contexto: MidiaMotor[]; rosto?: { liberado: boolean; consentimento?: boolean } }>;
    escolher: (posts: MidiaParaEscolha[], todas: MidiaGuardada[], enviadas: Set<string>) => Promise<Map<string, string>>;
    marcarUsadas: (ids: string[]) => Promise<void>;
  };
  /**
   * Rodada 19, Onda 5 (item 10): quem mede o motor (a prova) recebe o que a cirurgia reescreveu de cada post, adotado ou não; o post final só leva o
   * registro dela. Sem este campo, nada muda.
   */
  candidatoDaCirurgia?: (c: { id: string; original: PostGerado; candidato: PostGerado; adotada: boolean; registro: unknown }) => void;
}

type MidiaParaEscolha = Pick<PostGerado, "id" | "template" | "trilho" | "midia_id" | "gancho" | "slides" | "direcao_capa" | "formato_motor">;

// Teto global por instância, para nenhum script esgotar a cota da IA numa noite.
const usoGlobal = { dia: "", total: 0 };
function dentroDoTetoGlobal(): boolean {
  const hoje = new Date().toISOString().slice(0, 10);
  if (usoGlobal.dia !== hoje) Object.assign(usoGlobal, { dia: hoje, total: 0 });
  return usoGlobal.total < Number(process.env.LIMITE_GLOBAL_DIA || 60);
}

/** Quanto o lote espera pela pesquisa a cada lote (a busca que passar disso termina sozinha e grava o cache). */
export const ESPERA_MAXIMA_DA_PESQUISA_MS = 50_000;

/** Tempo máximo somado das chamadas de IA, abaixo do maxDuration da rota, para sobrar tempo ao motor local. */
const PRAZO_IA_MS = PRAZO_POSTS_MS;

/**
 * Fluxo do motor: demo pré-processada, cache por URL, uma chamada de IA, e motor local como rede de segurança.
 * Nunca lança erro por falha de IA: sempre devolve uma análise utilizável.
 */
export async function analisar(brand: BrandProfile, op: AnalisarOpcoes): Promise<Analise> {
  const inicioAnalise = Date.now();
  // Tempo e custo de cada etapa da pauta, numa linha de log no fim ("[analyze] etapas: ...").
  const etapas: { nome: string; ms: number; dolares: number }[] = [];
  const etapa = async <T,>(nome: string, fn: () => Promise<T>): Promise<T> => {
    const t = Date.now();
    const m = await medirCusto(fn);
    etapas.push({ nome, ms: Date.now() - t, dolares: m.dolares });
    return m.valor;
  };
  brand = await comAcervoDeFotos(aplicarContextoMarca(brand, op.preferencias?.contexto_empresa));
  const quantidade = Math.min(LIMITE_POSTS, Math.max(1, Math.round(op.quantidade)));
  // Rodada 19: cópia rasa, porque a pesquisa a cada lote põe `pesquisa_lote` aqui (só em memória) sem mexer no objeto de quem chamou.
  const pref = op.preferencias ? { ...op.preferencias } : null;
  const llm = provedorConfigurado("posts");

  // 1. Empresas de exemplo: resposta instantânea e idêntica em qualquer cenário de palco.
  // Objetivos do rodízio quando o post não traz um: os do onboarding ou, sem ele, os que o site sugere.
  const objetivos = pref ? objetivosDoRodizio(pref) : objetivosDoSite(textoDaMarca(brand), palpiteNicho(brand).nicho);
  const enderecarSite = (marcarRevisao: boolean, publico?: string | null) =>
    contextoDoSite(brand, { objetivos, publico: pref?.publico_alvo || publico, gatilho: "site", marcarRevisao });

  const demo = demoPorDominio(brand.dominio);
  if (demo && !pref?.contexto_empresa && (!llm || !op.forcarNovo)) {
    const ctxDemo = enderecarSite(false, demo.contexto_inferido?.publico);
    const doSite = garantirEnderecamento(demo, ctxDemo).posts.map(comReferencia);
    // Com "O que só você sabe" preenchido, os posts do founder (motor local, instantâneo) entram intercalados na frente.
    const doFounder: PostGerado[] = pref
      ? postsDoFounder(pref.conhecimento_founder, {
          perfil_alvo: pref.perfil_alvo,
          publico: ctxDemo.publico,
          redes: demo.estrategia.map((e) => e.rede),
          hashtags: demo.posts[0]?.hashtags,
          nomeFounder: pref.founder?.nome,
          marca: demo.brand.nome,
        }).map(({ post, extras }, i) => ({
          ...extras,
          id: `${demo.id}-f${i + 1}`,
          rede_principal: post.rede_principal,
          formato: post.formato,
          template: templateValido(post.template, post.formato),
          gancho: post.gancho,
          slides: post.slides,
          legendas: post.legendas,
          hashtags: post.hashtags,
          padrao_inspirador: post.padrao_inspirador,
          por_que: post.por_que,
        }))
      : [];
    const posts = intercalar(semTravessao(doFounder), doSite).slice(0, quantidade);
    const total = doSite.length + doFounder.length;
    const calendario = montarCalendario(posts, demo.estrategia);
    // Roteiros de vídeo montados na hora, sem IA: das respostas do founder ou dos posts da demo.
    const comRoteiros = garantirRoteiros(
      { ...demo, id: `demo-${demo.id}`, posts, calendario },
      { conhecimento: pref?.conhecimento_founder, perfil_alvo: pref?.perfil_alvo, publico: ctxDemo.publico, semVideo: pref?.grava_video === "nao" },
    );
    const pronta: Analise = {
      ...demo,
      id: `demo-${demo.id}`,
      posts,
      calendario,
      roteiros: semTravessao(comRoteiros.roteiros),
      origem: "demo",
      avisos: [
        "Exemplo pré-processado do modo demo, gerado a partir do site público da empresa.",
        ...(doFounder.length ? ["Os posts marcados como vindos do que você contou foram montados na hora, a partir das suas respostas."] : []),
        ...(total < quantidade ? [`Este exemplo tem ${total} posts prontos; mostramos todos.`] : []),
      ],
    };
    return conferirFidelidadeFinal(aplicarLinkDestino(pronta, pref?.link_destino), { llm: null });
  }

  // Rodada 19 (Onda 2, item 3): a pesquisa a cada lote. Com PESQUISA_LOTE=1 e conta, o cache da conta (7 dias) ou uma busca na
  // web (no máximo 3) devolve fatos reais e públicos, cada um com o link e a data; vão para ctx.noticias (a fonte "notícia" da
  // alternância) e para as fontes do portão de números e do juiz de fidelidade. Começa agora, em paralelo, e o lote não
  // espera mais que ESPERA_MAXIMA_DA_PESQUISA_MS: a busca que passar disso ainda termina e grava o cache para o próximo.
  const pesquisaLida =
    pref && llm && op.pesquisa && pesquisaLoteLigada()
      ? Promise.race([
          etapa("pesquisa do lote", () => {
            const n = nichoDaPauta(brand, pref);
            return pesquisaDoLote({ llm: provedorConfigurado("pesquisa"), armazem: op.pesquisa!, brand, pref, nicho: n === "outro" ? null : n });
          }),
          new Promise<null>((r) => {
            const t = setTimeout(() => r(null), ESPERA_MAXIMA_DA_PESQUISA_MS);
            (t as { unref?: () => void }).unref?.();
          }),
        ]).catch(() => null)
      : Promise.resolve(null);

  // Histórico da marca: decisões, números informados e as análises de origem. Entra na chave do cache,
  // no CONTEXTO da IA e na ordem do motor local.
  // Grupo de controle (conta): 10% dos lotes saem sem regras, exemplos e memória, para medir se a personalização
  // melhorou a aprovação. A flag fica no servidor (lotes_gerados), nunca na análise que vai para a tela.
  // Só entra no sorteio a conta com lotes decididos o bastante: quem está começando sempre vê o produto completo.
  // A antecipada nunca entra no controle (é a primeira pauta, e a confirmação registra o lote como normal).
  const controle = pref && op.aprendizado && !op.antecipada
    ? await op.aprendizado.sortearControle().catch((e: unknown) => {
        console.error(`[analyze] sorteio do controle indisponível: ${e instanceof Error ? e.name : "erro"}`);
        return false;
      })
    : false;
  const consulta = pref ? consultaDaMemoria(brand, pref) : "";
  const avisosDaLeitura: string[] = [];
  // Memória do founder (conta): lida junto com o histórico; falha vira "sem memória" e a análise segue.
  const memoriaLida: Promise<MemoriaMotor | null> =
    pref && op.memoria && !controle
      ? Promise.resolve().then(() => op.memoria!.buscar(consulta)).catch((e: unknown) => {
          console.error(`[analyze] memória indisponível: ${e instanceof Error ? e.name : "erro"}`);
          avisosDaLeitura.push(AVISO_MEMORIA_INDISPONIVEL);
          return null;
        })
      : Promise.resolve(null);
  // Regras, aprovados parecidos e temas a evitar (conta): falha vira "sem aprendizado".
  const aprendizadoLido: Promise<AprendizadoMotor | null> =
    pref && op.aprendizado
      ? Promise.resolve().then(() => op.aprendizado!.carregar(consulta, controle, brand.dominio)).catch((e: unknown) => {
          console.error(`[analyze] aprendizado indisponível: ${e instanceof Error ? e.name : "erro"}`);
          avisosDaLeitura.push(AVISO_APRENDIZADO_INDISPONIVEL);
          return null;
        })
      : Promise.resolve(null);
  // Fotos da biblioteca (conta): falha vira "sem fotos" e as capas seguem por IA.
  const midiasLidas: Promise<{ todas: MidiaGuardada[]; contexto: MidiaMotor[]; rosto?: { liberado: boolean; consentimento?: boolean } } | null> =
    pref && op.midias
      ? op.midias.carregar().catch((e: unknown) => {
          console.error(`[analyze] mídias indisponíveis: ${e instanceof Error ? e.name : "erro"}`);
          return null;
        })
      : Promise.resolve(null);
  // Rodada 10: a ficha fixa do founder vale também no grupo de controle (é fato, não personalização).
  const fichaLida: Promise<FichaFounder | null> =
    pref && op.memoria?.ficha && !op.antecipada
      ? op.memoria.ficha(pref.founder?.nome?.trim() || pref.perfis?.founder?.nome?.trim() || null).catch(() => null)
      : Promise.resolve(null);
  const hist = await historicoDaMarca(brand);
  const [memoria, aprendizado, midias, ficha] = await Promise.all([memoriaLida, aprendizadoLido, midiasLidas, fichaLida]);
  const desempenho = desempenhoDosPosts(hist.resultados, hist.postsAnteriores, hist.calendarioAnterior, aprendizado?.sinais_posts ?? []);
  const calc = calcularAprendizados(desempenho);
  // Lote de controle nunca aproveita o cache de um lote personalizado, nem o contrário.
  const assinaturaAprendizado = [controle ? "ctl" : "", aprendizado?.assinatura ?? ""].filter(Boolean).join(":");
  // Fotos novas na biblioteca mudam o lote (assunto e capa): entram na chave junto com a memória.
  const assinaturaMidias = [midias?.contexto.length ? `fotos:${hashTexto(midias.contexto.map((m) => m.id).join(","))}` : "", process.env.DECISOES_BRUNO_R20 === "1" && brand.fotos_site?.length ? `site:${hashTexto(JSON.stringify(brand.fotos_site))}` : ""].filter(Boolean).join(":");
  const urlChave = chaveCache(brand.url, pref, hist.resultados, [hashMemoria(memoria), assinaturaMidias].filter(Boolean).join(":"), assinaturaAprendizado);
  // Rodada 17: a história que o founder escolheu em "Próximas histórias" (o motor a conta na primeira vaga de post).
  const historiaPedida = pref?.historia_pedida?.trim() || undefined;
  // Lote gerado com conta fica registrado com o grupo (normal ou controle) para as métricas e para a pauta voltar da
  // conta (reabrir, personalizar). Rodada 20: a falha não é engolida; a pauta sai com o aviso de que não ficou na conta.
  const registrarLote = async (a: Analise) => {
    if (op.antecipada) return;
    const naConta = pref && op.aprendizado
      ? op.aprendizado.registrarLote(a.id, { controle, regras: aprendizado?.regras.length ?? 0, exemplos: aprendizado?.exemplos.length ?? 0 })
      : op.registrarNaConta?.(a.id);
    if (!naConta) return;
    try {
      await naConta;
    } catch (e) {
      console.error(`[analyze] não registrou o lote: ${e instanceof Error ? e.name : "erro"}`);
      a.avisos = [...a.avisos, AVISO_FORA_DA_CONTA];
    }
    // A história escolhida virou pauta: sai da lista. Falha só vai para o log, a pauta já está pronta.
    if (historiaPedida && pref && op.aprendizado) {
      await op.aprendizado.usarHistoria?.(historiaPedida)
        .catch((e: unknown) => console.error(`[analyze] não marcou a história como usada: ${e instanceof Error ? e.name : "erro"}`));
    }
  };

  // 2. Cache: mesma URL e mesma quantidade não pagam de novo.
  if (!op.forcarNovo) {
    try {
      const c = await store.buscarCache(urlChave, quantidade);
      if (c) {
        // Datas novas a partir de hoje e a marca como está agora (paleta ou @ podem ter mudado).
        // Análises salvas antes do endereçamento: completa pelo gancho e pede para confirmar o público.
        const comEnd = garantirEnderecamento(c, {
          ...enderecarSite(true, c.contexto_inferido?.publico),
          gatilho: c.origem === "local" ? "site" : "gancho",
        });
        const calendario = montarCalendario(c.posts, c.estrategia);
        const comRoteiros = garantirRoteiros(
          { ...comEnd, calendario },
          { conhecimento: pref?.conhecimento_founder, perfil_alvo: pref?.perfil_alvo, publico: pref?.publico_alvo, reagendar: true, semVideo: pref?.grava_video === "nao" },
        );
        const doCache = aplicarLinkDestino(
          {
            ...comRoteiros,
            // O aviso descreve a leitura deste pedido, inclusive depois de recuperar a fonte.
            avisos: [...comRoteiros.avisos.filter(a => a !== AVISO_MEMORIA_INDISPONIVEL && a !== AVISO_APRENDIZADO_INDISPONIVEL), ...avisosDaLeitura],
            brand: { ...c.brand, paleta: brand.paleta, handles: brand.handles, fontes: brand.fontes },
            origem: "cache",
          },
          pref?.link_destino,
        );
        // O campo da antecipada é do pedido, não da pauta guardada: sai, e volta só se este pedido for antecipado.
        delete doCache.antecipada;
        if (op.antecipada && pref && op.aprendizado) doCache.antecipada = { regras: aprendizado?.regras.length ?? 0, exemplos: aprendizado?.exemplos.length ?? 0 };
        // Guardada antes dos filtros de texto: sai limpa, sem regravar o cache.
        if (process.env.FIDELIDADE_BLOQUEANTE === "1") {
          const conferida = await conferirFidelidadeFinal(humanizarAnalise(doCache));
          await registrarLote(conferida);
          return conferida;
        }
        await registrarLote(doCache);
        return humanizarAnalise(doCache);
      }
    } catch {
      /* cache indisponível não impede a análise */
    }
  }

  // Páginas dos concorrentes informados: lidas uma vez, em paralelo com o resto (4 s no máximo cada).
  // Servem ao CONTEXTO da IA e ao benchmark sem IA. A demo nunca chega aqui: continua instantânea.
  const concorrenciaExtraida: Promise<Record<string, string>> = pref?.concorrentes?.length
    ? extrairInspiracoes(pref.concorrentes.map((url) => ({ url }))).catch(() => ({}))
    : Promise.resolve({});

  // Instagram do founder, pelo @ que ele informou: bio e legendas recentes dão a voz dele aos posts no nome dele.
  // Leitura pública, em paralelo; se o perfil não abrir, a análise segue sem ele.
  // Sem @ no onboarding, vale o do perfil do founder salvo na conta.
  const founderIg = llm ? usuarioDoInstagram(arrobaOuLink(instagramDoFounder(pref))) : null;
  const founderInstagramLido: Promise<PerfilInstagram | null> = founderIg ? lerPerfilInstagram(founderIg, 6000).catch(() => null) : Promise.resolve(null);

  // Rodada 15 (Forja, F2/F3): o estrategista do lote (ESTRATEGISTA=0 desliga), o acervo de escrita humana e a análise
  // da própria conta e dos concorrentes, lidos em paralelo (arquivo e banco; nada de IA nem de Instagram aqui).
  const estrategistaLigado = !!llm && !!pref && process.env.ESTRATEGISTA !== "0";
  const acervoLido = estrategistaLigado ? carregarAcervo() : Promise.resolve(null);
  const contaLida: Promise<AcervoDaConta | null> = !estrategistaLigado
    ? Promise.resolve(null)
    : op.acervoConta !== undefined
      ? Promise.resolve(op.acervoConta)
      : lerAcervoDaConta({ empresa: brand.handles?.instagram ?? pref?.perfis?.empresa?.instagram, founder: founderIg }).catch(() => null);

  // Rodada 10 (Forja C1): o nicho da pauta. Confirmado vale; confirmado "outro" vira nicho_vizinho ?? "outro", nunca a
  // pesquisa nem o palpite por palavra-chave (o caso Apple pegou e-commerce emprestado). Sem nada confirmado, a
  // pesquisa e depois o palpite. Tudo que o modelo vê usa este.
  const nichoPauta = nichoDaPauta(brand, pref);
  /** Só para o rótulo da análise e para o motor local sem IA, que precisam de um nicho da lista. */
  const palpite: Nicho = nichoPauta === "outro" ? palpiteNicho(brand).nicho : nichoPauta;
  // Rodada 15B (Vitral, H): a identidade visual da marca, gerada pelo nicho e pelas cores na primeira pauta e gravada na
  // análise; as próximas reutilizam a mesma (a que veio na marca fica).
  brand = comIdentidade(brand, palpite, await identidadesExistentes(brand.dominio));
  /** O nicho de referências, provas e CONTEXTO: com "outro" sem vizinho, nenhum. */
  const nichoRefs = nichoPauta === "outro" ? null : nichoPauta;
  const avisos: string[] = [...avisosDaLeitura];
  const id = novoId();
  // Seleção antes de escrever (Rodada 6): os padrões do nicho pela força (radar, base curada e números dos clientes do
  // nicho), ajustados pelo que funcionou com o founder e pelas escolhas dos mockups. Lidos uma vez por lote.
  let referenciasLote: ReferenciaNicho[] = [];
  // Padrões de vídeo do nicho (radar): guiam os roteiros e inspiram a abertura dos posts sem padrão comprovado.
  let videosLote: PadraoVideo[] = [];
  // Rodada 13 ("cada post nasce de um viral real"): os modelos do nicho com receita (ou do vizinho), lidos uma vez por
  // lote; a pauta dá um a cada post e a cada roteiro.
  let viraisLote: ViraisDoLote | null = null;
  const referenciasDoLote = async (): Promise<ReferenciaNicho[]> => {
    if (!referenciasLote.length) {
      // Rodada 10 (Forja): nicho "outro" só usa o vizinho; sem vizinho, nenhuma referência emprestada de outro nicho.
      // Rodada 13 (motor automático): os virais de origem saem do radar inteiro, pela semelhança com esta empresa, e
      // a empresa de nicho "outro" sem vizinho também recebe (todos marcados emprestados).
      const perfil = perfilDaMarca(brand, pref);
      const [refs, videos, virais] = await Promise.all([
        nichoRefs ? contextoViralDoNicho(nichoRefs, 12) : Promise.resolve([] as ReferenciaNicho[]),
        nichoRefs ? padroesDeVideoDoNicho(nichoRefs).catch(() => [] as PadraoVideo[]) : Promise.resolve([] as PadraoVideo[]),
        viraisParaOLote(nichoRefs, { perfil }).catch(() => null),
      ]);
      referenciasLote = ordenarParaOLote(refs, { escolhas: pref?.mockups, notaFounder: pontuacaoAprendida(calc) }).slice(0, 10);
      videosLote = videos;
      viraisLote = virais;
    }
    return referenciasLote;
  };
  const founderInstagram = await founderInstagramLido;
  // O que o founder disse na memória também é fonte: número dito por ele passa pela checagem.
  const legendasFounder = [
    ...(founderInstagram ? [founderInstagram.bio, ...founderInstagram.posts.map((p) => p.legenda)] : []),
    ...(memoria?.itens.map((i) => i.texto) ?? []),
  ];
  const temFounder =
    !!(pref?.conhecimento_founder && Object.values(pref.conhecimento_founder).some((v) => v?.trim())) ||
    !!pref?.founder?.transcricao_audio?.trim() ||
    !!founderInstagram?.posts.some((p) => p.legenda.trim()) ||
    !!memoria?.itens.length;

  // Texto da IA: as checagens de cada post, as dos roteiros e as do lote (o que depende de mais de um post).
  const saude = ehNichoDeSaude(pref?.contexto_empresa?.entendimento.nicho ?? palpite, `${textoDaMarca(brand)} ${pref?.contexto_empresa?.entendimento.negocio ?? ""}`);
  // Advocacia: nada de promessa de resultado de causa nem de preço como atrativo (regras da OAB), com a mesma
  // estrutura da guarda de saúde (tique na checagem, [PREENCHER] no que sobrar).
  const juridico = ehNichoJuridico(pref?.contexto_empresa?.entendimento.nicho ?? palpite, textoDaMarca(brand));
  // Rodada 8: seguros (Susep) e imóveis, com a mesma estrutura (tique na checagem, [PREENCHER] no que sobrar).
  const seguros = ehNichoSeguros(pref?.contexto_empresa?.entendimento.nicho ?? palpite, textoDaMarca(brand));
  const imobiliario = ehNichoImobiliario(pref?.contexto_empresa?.entendimento.nicho ?? palpite, textoDaMarca(brand));
  // Rodada 9: as regras do conselho do nicho (guarda-nicho.ts) só marcam para revisão, depois das guardas acima.
  const nichoDaGuarda = pref?.contexto_empresa?.entendimento.nicho ?? palpite;
  /** Frase que promete o que o nicho não permite (saúde, advocacia, seguros ou imóveis). */
  const prometeDemais = (x: string) =>
    (saude && guardaDeSaude(x).mexeu) || (juridico && guardaJuridica(x).mexeu) || (seguros && guardaSeguros(x).mexeu) || (imobiliario && guardaImobiliaria(x).mexeu);
  const comConta = !!(pref && op.aprendizado);
  const expressoes = [...(memoria?.estilo.founder?.palavras_que_usa ?? []), ...(memoria?.estilo.empresa?.palavras_que_usa ?? [])];
  // Rodada 19: os fatos da pesquisa (e os posts da própria conta que o cron já coletou, só como fonte da fidelidade) entram
  // em pref.pesquisa_lote antes das fontes serem derivadas e do CONTEXTO ser montado.
  if (pref && op.pesquisa && pesquisaLoteLigada()) {
    const achou = await pesquisaLida;
    const doInstagram = fatosDoInstagram(await contaLida.catch(() => null));
    const base = achou?.pesquisa;
    const fatos = [...(base?.fatos ?? []), ...doInstagram];
    if (fatos.length) pref.pesquisa_lote = { feita_em: base?.feita_em ?? new Date().toISOString(), status: base?.status ?? "vazia", fatos, buscas: base?.buscas ?? 0, custo_usd: base?.custo_usd ?? 0 };
    console.info(`[analyze] pesquisa do lote: ${achou ? `${achou.origem}, ${base?.fatos.length ?? 0} fatos` : "sem pesquisa neste lote"}${doInstagram.length ? `; ${doInstagram.length} posts da conta` : ""}`);
  }
  const fontesNum = numerosDasFontes(textosDasFontes(brand, pref, legendasFounder));
  // Rodada 15B (D): as mesmas fontes, cada uma com o nome, para gravar de onde veio cada número do post.
  const fontesOrigem = fontesRotuladas(brand, pref, [
    ...(founderInstagram ? [founderInstagram.bio, ...founderInstagram.posts.map((p) => p.legenda)] : []).map((texto) => ({ fonte: "conta_instagram" as const, texto })),
    ...(memoria?.itens.map((i) => ({ fonte: "memoria" as const, texto: i.texto })) ?? []),
  ]);
  const textoFontes = textosDasFontes(brand, pref, legendasFounder).filter(Boolean).join("\n");
  // Rodada 15B (E): o ciclo do avaliador de 100 pontos (CICLO_AVALIADOR=1) e o que o avaliador precisa além do post.
  // O regionalismo é o do portão (regionalismoDaMarca, do Ocre; o acervo da conta o atualiza depois, por isso é lido na
  // hora) e o objetivo, o foco da pessoa pelo contexto (objetivoDaPessoa).
  const ciclo = cicloLigado();
  const fontesDaAvaliacao = textosDasFontes(brand, pref, legendasFounder);
  // Rodada 17 (Frente A): as regras do motor que o Bruno aprovou a partir das notas dele e que passaram na prova curta. A
  // mesma lista vai aos pedidos (estrategista, post, legenda, roteiro) e ao avaliador (a pergunta delas, que só tira ponto).
  // Lista dada em op.regras (prova curta, replay) é usada como está; sem ela, as ligadas (repositório, cache de 60 s, nunca lança).
  const regrasDoMotor = op.regras ?? (llm ? await regrasLigadas() : []);
  // Rodada 17: a história que o founder escolheu para esta pauta ("Fazer um post sobre isso"); a primeira vaga de post a conta.
  const entradaAvaliacao = (): EntradaAvaliacao => ({
    fontes: fontesDaAvaliacao,
    arquetipos_recentes: arquetiposRecentes(aprendizado?.historico_marca?.arquetipos_recentes ?? []),
    nicho: String(nichoDaGuarda ?? "outro"),
    regionalismo: ctxPortao.regionalismo ?? null,
    objetivo: objetivoDaPessoa({ objetivos: pref?.objetivos, objetivo_livre: pref?.objetivo_livre }).foco,
    ...(regrasDoMotor.length ? { regras: regrasDoMotor } : {}),
    // Rodada 18 (fidelidade aos fatos): a conta do juiz. Com founder na conta a fala dele é normal; sem ele, a voz é de marca.
    ...(fidelidadeLigada() ? { fidelidade: { conta: { ...(auditoriaR22Ligada() ? { auditoria_r22: auditoriaDasPreferencias(pref) } : {}), marca: nomeDoPerfil(brand), voz: pref?.founder?.nome?.trim() ? { tipo: "founder" as const, nome: pref.founder.nome.trim() } : { tipo: "marca" as const } } } } : {}),
  });
  // Fórmulas bloqueadas: as da marca e de outras marcas na semana (servidor) e as de outras marcas que terminaram neste
  // processo (registro local: lotes sem conta ou ainda não salvos).
  const formulasBloqueadas = [...new Set([...(aprendizado?.historico_marca?.formulas_bloqueadas ?? []), ...formulasLocaisDaSemana(brand.dominio)])];
  // Rodada 10: o portão de qualidade (qualidade/portao.ts), com a medição do card (render/mede.ts). [PREENCHER] fica
  // com a revisão de sempre: o prompt pede o marcador quando falta um dado do founder. Personagem com nome que não está
  // nas fontes da marca foi inventado (o nome do founder e o da marca não contam).
  const publicoDaMarca = pref?.contexto_empresa?.entendimento.publico || pref?.publico_alvo?.trim() || "";
  // Rodada 17: o jeito regional lido (marcação do founder, contexto, legendas do Instagram: a ordem de lerRegionalismo, que
  // regionalismoDaMarca só reduz ao nome do jeito). Fica na análise para a tela "Sobre você" mostrar; o acervo da conta
  // o atualiza mais adiante, junto do CONTEXTO.
  let vozLida: RegionalismoLido | null = lerRegionalismo(fontesDaVoz(pref, { empresa: brand.instagram, founder: founderInstagram }));
  const ctxPortao: ContextoPortao = {
    nicho: nichoDaGuarda,
    saude,
    // R19 (A1): com as fontes e a fonte do título da identidade, para o portão medir o texto na fonte em que a arte o desenha.
    marca: { nome: nomeDoPerfil(brand), arroba: brand.handles?.x ?? brand.handles?.instagram, ...marcaParaMedir(brand) },
    ignorar: [pref?.founder?.nome, pref?.perfis?.founder?.nome, pref?.perfis?.empresa?.nome].filter((x): x is string => !!x?.trim()),
    fontes: textoFontes,
    formulasBloqueadas,
    // Segunda volta da R10: o caso com número da memória não pode perder o número no post.
    numerosDaMemoria: new Map(
      (memoria?.itens ?? [])
        .filter((i) => ["historia", "cliente", "prova", "dado"].includes(i.tipo))
        .map((i) => [i.id, (i.texto.match(/\d+(?:[.,]\d+)*/g) ?? []).filter((n) => n.replace(/\D/g, "").length >= 2)] as const)
        .filter(([, ns]) => ns.length),
    ),
    // Rodada 10 (Forja): nome de concorrente no post bloqueia, salvo pedido do founder por escrito (ficha da marca).
    concorrentes: nomesConcorrentes({ marca: nomeDoPerfil(brand), ficha: pref?.contexto_empresa?.entendimento.ficha, pesquisa: pref?.pesquisa_mercado, urls: pref?.concorrentes }),
    citaConcorrente: pref?.contexto_empresa?.entendimento.ficha?.cita_concorrente === true,
    assuntosEsgotados: aprendizado?.historico_marca?.assuntos_esgotados,
    mede,
    ignorarPreencher: true,
    // 3ª volta da R10: público de donos de negócio pequeno (o gancho pode falar do negócio deles) e as fotos reais
    // da conta (texto que aponta para a imagem só com uma delas no post).
    publicoDono: publicoEhDono(publicoDaMarca),
    fotosReais: new Set([
      ...(midias?.contexto ?? []).filter((m) => !m.gerada_ia).map((m) => m.id),
      ...(midias?.todas ?? []).filter((m) => m.origem !== "gerada_ia").map((m) => m.id),
    ]),
    // Rodada 14: as palavras do público (o gancho que nomeia o público mira o leitor, no placar do gancho).
    publicoTermos: [...new Set(publicoDaMarca.split(/[^\p{L}]+/u).filter((w) => w.length >= 5))].slice(0, 12),
    // Rodada 15B (Ocre, motor/marca-voz.ts): o regionalismo configurado na marca (ou null: "teu", "bah" reprovam). As
    // legendas do acervo da conta entram depois, quando ele é lido.
    regionalismo: vozLida?.jeito ?? null,
    // Rodada 16: o conselho de classe do nicho (a chamada não capta) e os ids da memória (caso só com origem nela).
    conselho: conselhoDaConta(brand, pref, palpite),
    ...(memoria?.itens.length ? { idsDaMemoria: new Set(memoria.itens.map((i) => i.id)) } : {}),
    // Rodada 13: o esqueleto do viral de origem de cada post (lido junto com as referências do lote).
    receitaDe: (idViral) => [...(viraisLote?.posts ?? []), ...(viraisLote?.videos ?? [])].find((c) => c.viral.id === idViral)?.viral.receita,
  };
  // Rodada 10: o portão dos roteiros; público só de mulheres (menopausa, gestantes, mães) pode ser tratado no feminino.
  const ctxRoteiro: ContextoPortaoRoteiro = {
    ...ctxPortao,
    publicoFeminino: /\b(mulher|mulheres|maes|mamaes|gestantes?|menopausa|noivas|elas)\b/.test((pref?.contexto_empresa?.entendimento.publico ?? pref?.publico_alvo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()),

    falaComCliente: !publicoEhEmpresa(nichoDaGuarda, publicoDaMarca) && !publicoEhDono(publicoDaMarca),
    // Rodada 16 (Lente, a história funda): o curto escolhido pelo founder e os itens da memória (a reescrita do caso raso
    // aprofunda só com os fatos do item que o roteiro conta).
    duracaoCurta: pref?.duracao_video === "curto",
    ...(memoria?.itens.length ? { memoria: memoria.itens.map((i) => ({ id: i.id, texto: i.texto })) } : {}),
  };
  const sobra = () => (decisoesBrunoR21Ligada() ? 900_000 : 285_000) - (Date.now() - inicioAnalise);
  /** Posts de tema em alta (pela posição na pauta, lida no id do post) e o público que o gancho deles nomeia. */
  const tendenciaDe = (posts: PostGerado[]) => {
    const pauta = pautaAtual as { tema_em_alta: string | null }[] | null;
    const publico = pref?.contexto_empresa?.entendimento.publico?.trim() || pref?.publico_alvo?.trim() || "";
    if (!pauta || !publico) return undefined;
    const ids = posts.filter((p) => !!pauta[Number(/-p(\d+)$/.exec(p.id)?.[1] ?? 0) - 1]?.tema_em_alta).map((p) => p.id);
    return ids.length ? { posts: ids, publico } : undefined;
  };
  /** Gancho ou título que perderia o texto para a checagem de números, a guarda de saúde ou o tom. */
  const tituloComProblema = (p: PostGerado) =>
    problemasDeTitulo(p, { numerosSemFonte: (x) => trocarNumerosSemFonte(x, fontesNum).trocados > 0, saude: saude || juridico || seguros || imobiliario, promessaDeSaude: prometeDemais });

  /**
   * Checagens de um post que não dependem dos outros, na ordem: formato; tiques de texto de IA e, em saúde, promessa de
   * resultado (modelo rápido; o que sobrar vai uma vez ao modelo dos posts, com a frase exata); português (modelo rápido,
   * e o dos posts só no gancho que o detector marcar); acabamento sem IA; reescrita do post que perderia o gancho ou um
   * título para as guardas; números sem fonte, guarda de saúde e nenhum [PREENCHER] em gancho ou título. Com uma lista,
   * as chamadas cobrem a lista inteira (e os tiques também olham a repetição entre os posts dela).
   */
  // Peças (por id) em que a revisão de português não rodou (prazo, erro ou sem tempo): uma nova tentativa curta no fim
  // da pauta, quando a escrita já acabou; se falhar de novo, a peça ganha o item de sugestão (ITEM_SEM_REVISAO).
  /** O que a peça diz (gancho, slides e legendas), para saber se uma etapa reescreveu. */
  const textoDaPeca = (p: PostGerado) => JSON.stringify([p.gancho, p.slides, p.legendas]);
  const semPortugues = new Set<string>();
  // Rodada 10: o que a checagem por IA ainda acusa em cada post (por id), para o fim do lote manter no item do portão.
  const iaPendentes = new Map<string, Reprovacao[]>();
  const checarPosts = async (posts: PostGerado[], rotulo: string): Promise<PostGerado[]> => {
    // Rodada 16 (auditoria, A5): o item da memória que o post conta é achado pelo texto antes do portão (sem
    // memoria_usada, o caso verdadeiro virava "caso sem origem").
    let lista = limparFormato(posts, temFounder).map(revisaoHumana).map((p) => comOrigemDoCaso(p, memoria?.itens));
    // Rodada 19, Onda 5 (NOTAS_R19=1, T1): a fala entre aspas que as fontes não trazem perde as aspas, antes de qualquer outra etapa (o
    // português arruma a pontuação logo depois). A fala real do founder (falas_reais) conta como fonte e passa.
    if (notasR19Ligada()) {
      const fontesDaFala = [...fontesDaAvaliacao, ...falasDoMotor(pref?.falas_reais).map(textoDaFalaComoFonte)];
      lista = lista.map((p) => {
        const r = tirarAspasSemFonte(p, fontesDaFala);
        if (r.tiradas.length) console.info(`[analyze] aspas sem fonte${rotulo}: ${p.id} ${r.tiradas.length} fala(s) sem aspas`);
        return r.post;
      });
    }
    // Rodada 14: a humanização (Opus 5.5, uma chamada por peça), antes das checagens: reescreve só a voz; o código
    // descarta a reescrita que muda número, nome, lâminas ou orçamento. HUMANIZAR=opus liga.
    if (humanizarLigado() && sobra() > 60_000) {
      const h = await etapa(`humanizar${rotulo}`, () => humanizarPosts(lista, provedorConfigurado("humanizar"), { prazoMs: Math.min(60_000, sobra() - 45_000) }));
      lista = h.posts;
      console.info(`[analyze] humanizar${rotulo}: ${h.humanizados} de ${posts.length} reescritos${h.descartados ? `, ${h.descartados} descartados` : ""}${h.falhas ? `, ${h.falhas} falhas` : ""}`);
    }
    // Rodada 14: as checagens de voz (travessão, "não é X, é Y", expressões, trio) rodam sempre, com conta ou sem (na
    // amostra r13, o lote sem conta saía sem elas). Com conta, entram também as expressões e os ganchos da conta.
    if (sobra() > 15_000) {
      const t = await etapa(`tiques${rotulo}`, () => corrigirTiques(lista, provedorConfigurado("rapido", "tiques"), {
        prazoMs: Math.min(40_000, sobra() - 5_000),
        reserva: provedorConfigurado("posts"),
        regras: regrasDoMotor,
        saude,
        juridico,
        seguros,
        imobiliario,
        soSaude: false,
        expressoes,
        ganchosAnteriores: aprendizado?.ganchos_recentes,
        aberturasAnteriores: aprendizado?.aberturas_recentes,
        tendencia: tendenciaDe(lista),
      }));
      if (t.reprovados) {
        lista = t.posts;
        console.info(`[analyze] tiques${rotulo}: ${t.reprovados} posts reprovados, ${t.corrigidos} corrigidos${saude ? " (saúde)" : ""}`);
      }
    }
    if (sobra() > 12_000) {
      const r = await etapa(`português${rotulo}`, () => revisarPortugues(lista, provedorConfigurado("rapido"), { forte: provedorConfigurado("posts"), prazoMs: Math.min(25_000, sobra() - 8_000) }));
      if (r.corrigidos) {
        lista = r.posts;
        console.info(`[analyze] português${rotulo}: ${r.corrigidos} correções`);
      }
      if (!r.rodou) for (const p of lista) semPortugues.add(p.id);
    } else for (const p of lista) semPortugues.add(p.id);
    lista = acabamento(lista, undefined, textoFontes).posts;
    const comTitulo = lista.filter((p) => tituloComProblema(p).length).length;
    if (comTitulo && sobra() > 30_000) {
      const fatos = (memoria?.itens ?? []).filter((i) => !ehDorComoVenda(i.texto) && !prometeDemais(i.texto)).map((i) => i.texto).slice(0, 20);
      const r = await etapa(`reescrita de títulos${rotulo}`, () =>
        corrigirTiques(lista, provedorConfigurado("posts"), { soSaude: true, saude, juridico, seguros, imobiliario, alemDisso: tituloComProblema, fatos, regras: regrasDoMotor, prazoMs: Math.min(60_000, sobra() - 20_000) }));
      // A reescrita vem depois do acabamento: o jargão que ela trouxer sai de novo.
      lista = r.posts.map((p) => trocarNoPost(p, semJargao));
      console.info(`[analyze] reescrita de títulos${rotulo}: ${comTitulo} posts, ${r.corrigidos} limpos`);
    }
    // Rodada 10: o portão, com a checagem por IA da Lente (promessa, fato, privacidade). Reprovado volta uma vez ao
    // modelo dos posts com os motivos; reprovado de novo (ou sem tempo para a volta), sai com o item do portão, que
    // bloqueia a peça. Sem tempo, nem a IA roda: só as regras do código.
    {
      const comTempo = sobra() > 30_000;
      const r = await etapa(`portão${rotulo}`, () => aplicarPortaoComIa(lista, comTempo ? provedorConfigurado("posts") : null, ctxPortao, {
        prazoMs: Math.min(30_000, sobra() - 20_000),
        regras: regrasDoMotor,
        // A 2ª reescrita (só os motivos que sobraram) só com folga de tempo na pauta.
        segundaVolta: sobra() > 60_000,
        ctxIa: { nicho: nichoDaGuarda, marca: { nome: nomeDoPerfil(brand) }, fontes: textoFontes, fichaMarca: pref?.contexto_empresa?.entendimento.ficha },
        // Rodada 16 (prova 2): o gancho reescrito pelo portão passa pela checagem do humor (com o ciclo ligado).
        ...(ciclo && comTempo ? { ganchoRiDoCliente: async (g: string, p: PostGerado) => !!(await avaliarGanchos([{ texto: g, arquetipo: p.arquetipo ?? "cena_do_grupo" }], entradaAvaliacao()))[0]?.ri_do_cliente } : {}),
        ...(comTempo ? {} : { checar: async () => [] }),
      }));
      for (const [id, l] of r.pendentesIa) iaPendentes.set(id, l);
      // Rodada 10: os códigos da primeira passada, para a Prisma medir quantos foram barrados e por qual regra.
      for (const [id, cods] of r.primeiraPassada) if (cods.length) console.info(`[analyze] portão: ${id} ${cods.join(",")}`);
      const antes = new Map(lista.map((p) => [p.id, textoDaPeca(p)]));
      if (r.reprovados) {
        lista = r.posts.map((p) => trocarNoPost(p, semJargao));
        console.info(`[analyze] portão${rotulo}: ${r.reprovados} posts reprovados, ${r.corrigidos} limpos na reescrita`);
      } else lista = r.posts;
      // Banca da R10 ("horário combado"): o texto que a reescrita do portão escreveu passa de novo pelo português.
      const reescritos = lista.filter((p) => r.reescritosPeloModelo.has(p.id) && antes.get(p.id) !== textoDaPeca(p));
      if (reescritos.length && sobra() > 12_000) {
        const pt = await etapa(`português depois do portão${rotulo}`, () => revisarPortugues(reescritos, provedorConfigurado("rapido"), { forte: provedorConfigurado("posts"), prazoMs: Math.min(15_000, sobra() - 8_000) }));
        if (pt.corrigidos) {
          const novos = new Map(pt.posts.map((p) => [p.id, p]));
          lista = lista.map((p) => novos.get(p.id) ?? p);
          console.info(`[analyze] português depois do portão${rotulo}: ${pt.corrigidos} correções`);
        }
      }
    }
    lista = checarNumeros(lista, undefined, fontesNum).posts;
    // Pontas da 3ª volta da R10: o visual do slide diz a verdade sobre o texto (número só quando é dado, antes e depois
    // só do mesmo caso, passo só em sequência de passos); o dado de impacto sem dado vira imagem única.
    lista = lista.map((p) => {
      const v = visuaisCoerentes(p, fontesNum);
      if (v.codigos.length) console.info(`[analyze] visual: ${p.id} ${v.codigos.join(",")}`);
      return v.post;
    });
    if (saude) lista = aplicarGuardaDeSaude(lista, undefined).posts;
    if (juridico) lista = aplicarGuardaJuridica(lista, undefined).posts;
    if (seguros) lista = aplicarGuardaSeguros(lista, undefined).posts;
    if (imobiliario) lista = aplicarGuardaImobiliaria(lista, undefined).posts;
    lista = aplicarGuardaDoNicho(lista, undefined, nichoDaGuarda).posts;
    // 3ª volta da R10: ortografia em código (palavra repetida, hashtag com acento ou repetida) e, no post com item
    // salvável, a chamada do material por DM no fim da legenda (Onda C).
    // Últimos consertos da R15: nenhum [PREENCHER] fora o do registro no texto visível (a frase sai) e nenhuma lâmina do
    // meio sem título quando as outras têm.
    // Juiz da amostra final da R15 (pedidos explícitos do Bruno): nada do bastidor da máquina na tela, grifo que não corta
    // nome e sempre uma chamada clara no fim da última lâmina e da legenda (a que a peça já tem, senão a simples do tipo).
    // Rodada 15B (C): por último, a pontuação da régua (frase por linha, gancho em duas batidas, sem exclamação).
    // Rodada 16: de qual item da memória veio o caso contado (origem_caso, para a página da amostra).
    return semPreencherEmTitulo(lista, undefined).posts.map((p) => comOrigemDoCaso(comOrigemDosNumeros(dividirLaminas(pontuarPost(comChamadaNoFim(semGrifoCortado(semBastidor(comTituloNasLaminas(tituloSemPedido(comGanchoDoFio(comChamadaDoMaterial(citacaoSemRepeticao(ortografia(p)))))))), true, { semCaptacao: !!ctxPortao.conselho }).post)), fontesOrigem), memoria?.itens));
  };

  /** Os roteiros: formato, português (modelo rápido), tiques, acabamento, números, saúde e as regras de fala e título. */
  /**
   * A parte com IA da checagem dos roteiros: português, tiques, o portão e o português do que o portão reescreveu.
   * Recebe os roteiros já com limparFormato e revisaoHumana.
   */
  const revisarRoteiros = async (entrada: RoteiroVideo[]): Promise<RoteiroVideo[]> => {
    let lista = entrada;
    if (sobra() > 12_000) {
      const r = await etapa("português dos roteiros", () => revisarPortugues([], provedorConfigurado("rapido"), { forte: provedorConfigurado("posts"), roteiros: lista, prazoMs: Math.min(20_000, sobra() - 8_000) }));
      if (r.corrigidos && r.roteiros) lista = r.roteiros;
      if (!r.rodou) for (const x of lista) semPortugues.add(x.id);
    } else for (const x of lista) semPortugues.add(x.id);
    if (sobra() > 12_000) {
      const r = await etapa("tiques dos roteiros", () => corrigirTiquesDosRoteiros(lista, provedorConfigurado("rapido", "tiques"), { prazoMs: Math.min(20_000, sobra() - 8_000), regras: regrasDoMotor }));
      if (r.roteiros) lista = r.roteiros;
      if (r.corrigidos || r.restantes) console.info(`[analyze] tiques dos roteiros: ${r.corrigidos} corrigidos, ${r.restantes} para revisão`);
    }
    // Rodada 10: o portão dos roteiros (regras de código e checagem por IA da Lente), com uma reescrita única.
    {
      const comTempo = sobra() > 30_000;
      const r = await etapa("portão dos roteiros", () => aplicarPortaoRoteiros(lista, comTempo ? provedorConfigurado("posts") : null, ctxRoteiro, {
        prazoMs: Math.min(30_000, sobra() - 20_000),
        regras: regrasDoMotor,
        segundaVolta: sobra() > 60_000,
        ctxIa: { nicho: nichoDaGuarda, marca: { nome: nomeDoPerfil(brand) }, fontes: textoFontes, fichaMarca: pref?.contexto_empresa?.entendimento.ficha },
        ...(comTempo ? {} : { checar: async () => [] }),
      }));
      for (const [id, l] of r.pendentesIa) iaPendentes.set(id, l);
      for (const [id, cods] of r.primeiraPassada) if (cods.length) console.info(`[analyze] portão: ${id} ${cods.join(",")}`);
      if (r.reprovados) console.info(`[analyze] portão dos roteiros: ${r.reprovados} reprovados, ${r.corrigidos} limpos na reescrita`);
      const conteudo = (x: RoteiroVideo) => JSON.stringify([x.titulo, x.gancho, x.gancho_tela, x.cenas, x.chamada_final, x.legenda]);
      const antes = new Map(lista.map((x) => [x.id, conteudo(x)]));
      lista = r.roteiros;
      // O roteiro que o portão reescreveu passa de novo pelo português (banca da R10).
      const reescritos = lista.filter((x) => r.reescritosPeloModelo.has(x.id) && antes.get(x.id) !== conteudo(x));
      if (reescritos.length && sobra() > 12_000) {
        const pt = await etapa("português depois do portão dos roteiros", () => revisarPortugues([], provedorConfigurado("rapido"), { forte: provedorConfigurado("posts"), roteiros: reescritos, prazoMs: Math.min(15_000, sobra() - 8_000) }));
        if (pt.corrigidos && pt.roteiros) {
          const novos = new Map(pt.roteiros.map((x) => [x.id, x]));
          lista = lista.map((x) => novos.get(x.id) ?? x);
        }
      }
    }
    return lista;
  };
  /** O texto que a parte com IA lê e reescreve (para casar a checagem antecipada com o roteiro final). */
  const textoDoRoteiro = (x: RoteiroVideo) => JSON.stringify([x.titulo, x.gancho, x.gancho_tela, x.cenas, x.chamada_final, x.legenda, x.precisa_revisao, x.assunto]);
  /**
   * 3ª volta da R10 (tempo): a checagem com IA dos roteiros começa quando eles ficam prontos, junto com a dos posts
   * (gerarLoteParalelo, aoRoteiros). O roteiro final que tiver o mesmo texto usa esse resultado; o resto passa agora.
   */
  let roteirosAntecipados: { entrada: Map<string, string>; saida: Promise<RoteiroVideo[] | null> } | null = null;
  const CAMPOS_REVISADOS = ["titulo", "gancho", "gancho_tela", "cenas", "chamada_final", "legenda", "precisa_revisao", "assunto"] as const;
  const anteciparRoteiros = (roteiros: RoteiroVideo[] | undefined) => {
    if (!roteiros?.length) return;
    const entrada = limparFormato(roteiros, temFounder).map(revisaoHumana);
    roteirosAntecipados = {
      entrada: new Map(entrada.map((x) => [x.id, textoDoRoteiro(x)])),
      saida: revisarRoteiros(entrada).catch((e: unknown) => {
        console.error(`[analyze] checagem antecipada dos roteiros falhou ${e instanceof Error ? e.name : "erro"}`);
        return null;
      }),
    };
  };

  const checarRoteiros = async (roteiros: RoteiroVideo[] | undefined, posts: PostGerado[]): Promise<RoteiroVideo[] | undefined> => {
    if (!roteiros?.length) return roteiros;
    let lista = limparFormato(roteiros, temFounder).map(revisaoHumana);
    // A checagem antecipada só é esperada quando algum roteiro daqui tem o mesmo texto (os provisórios da versão de
    // posts prontos e os roteiros novos de completarRoteiros passam pelo caminho de sempre, sem esperar).
    const antecipada = roteirosAntecipados;
    const casam = new Set(antecipada ? lista.filter((x) => antecipada.entrada.get(x.id) === textoDoRoteiro(x)).map((x) => x.id) : []);
    const prontos = new Map<string, RoteiroVideo>();
    if (antecipada && casam.size) {
      roteirosAntecipados = null;
      for (const x of (await antecipada.saida) ?? []) if (casam.has(x.id)) prontos.set(x.id, x);
    }
    const faltam = lista.filter((x) => !prontos.has(x.id));
    if (prontos.size) console.info(`[analyze] roteiros checados antes do fim dos posts: ${prontos.size} de ${lista.length}`);
    const revisados = new Map((faltam.length ? await revisarRoteiros(faltam) : []).map((x) => [x.id, x]));
    lista = lista.map((x) => {
      const pronto = prontos.get(x.id);
      if (!pronto) return revisados.get(x.id) ?? x;
      const out = { ...x } as Record<string, unknown>;
      for (const k of CAMPOS_REVISADOS) {
        if (pronto[k] === undefined) delete out[k];
        else out[k] = pronto[k];
      }
      return out as unknown as RoteiroVideo;
    });
    let fim: RoteiroVideo[] | undefined = (acabamento([], lista, textoFontes).roteiros ?? []).map(ortografiaRoteiro);
    fim = checarNumeros([], fim, fontesNum).roteiros;
    if (saude) fim = aplicarGuardaDeSaude([], fim).roteiros;
    if (juridico) fim = aplicarGuardaJuridica([], fim).roteiros;
    if (seguros) fim = aplicarGuardaSeguros([], fim).roteiros;
    if (imobiliario) fim = aplicarGuardaImobiliaria([], fim).roteiros;
    fim = aplicarGuardaDoNicho([], fim, nichoDaGuarda).roteiros;
    const limpos = roteirosLimpos(posts, semPreencherEmTitulo([], fim).roteiros, memoria?.itens ?? []);
    if (limpos.removidos) console.info(`[analyze] roteiros: ${limpos.removidos} fora (vaga ou história repetida)`);
    return limpos.roteiros;
  };

  /**
   * A nova tentativa da revisão de português nas peças em que ela não rodou: uma chamada por peça (pedido menor), com
   * prazo curto (até 15 s), quando a escrita já acabou. No começo de checarLote, as guardas sem IA dele passam depois;
   * chamada depois do lote (`depois`: roteiros de novo, versão final dos posts prontos), as guardas passam aqui. A peça
   * que ficar sem revisão ganha o item de sugestão, em vez de passar calada.
   */
  const portuguesDeNovo = async (c: Analise, depois = false): Promise<void> => {
    const faltam = (ids: { id: string }[]) => ids.filter((x) => semPortugues.has(x.id)).length;
    const total = faltam(c.posts) + faltam(c.roteiros ?? []);
    if (!total) return;
    const prazo = () => Math.min(15_000, sobra() - 8_000);
    const rapido = provedorConfigurado("rapido");
    const forte = provedorConfigurado("posts");
    if (prazo() >= 5_000) {
      await etapa("português de novo", () => Promise.all([
        ...c.posts.map(async (p, i) => {
          if (!semPortugues.has(p.id)) return;
          const r = await revisarPortugues([p], rapido, { forte, prazoMs: prazo() });
          if (!r.rodou) return;
          semPortugues.delete(p.id);
          if (r.corrigidos) c.posts[i] = depois ? guardasSemIA([trocarNoPost(r.posts[0], semJargao)], undefined).posts[0] : trocarNoPost(r.posts[0], semJargao);
        }),
        ...(c.roteiros ?? []).map(async (x, i) => {
          if (!semPortugues.has(x.id)) return;
          const r = await revisarPortugues([], rapido, { forte, roteiros: [x], prazoMs: prazo() });
          if (!r.rodou) return;
          semPortugues.delete(x.id);
          if (r.corrigidos && r.roteiros && c.roteiros) c.roteiros[i] = depois ? guardasSemIA([], r.roteiros).roteiros?.[0] ?? x : r.roteiros[0];
        }),
      ]));
    }
    // Depois do lote, os níveis da revisão já foram calculados: a peça marcada (ou corrigida) passa por eles de novo.
    const sem = <T extends PecaRevisavel & { id: string }>(x: T): T => {
      const y = semPortugues.has(x.id) ? { ...x, precisa_revisao: [...new Set([...(x.precisa_revisao ?? []), ITEM_SEM_REVISAO])] } : x;
      return depois && x.revisao ? comRevisao(y) : y;
    };
    c.posts = c.posts.map(sem);
    if (c.roteiros) c.roteiros = c.roteiros.map(sem);
    const ficaram = faltam(c.posts) + faltam(c.roteiros ?? []);
    console.info(`[analyze] português de novo: ${total - ficaram} de ${total} peças revisadas na segunda tentativa${ficaram ? `, ${ficaram} com o aviso` : ""}`);
    // Cada peça tem uma segunda tentativa só: a próxima chamada (roteiros de novo) cuida só das peças novas.
    semPortugues.clear();
  };

  /** As guardas sem IA (números sem fonte, saúde, OAB, Susep, imóveis e nenhum [PREENCHER] em título) numa peça revista depois do lote. */
  const guardasSemIA = (posts: PostGerado[], roteiros: RoteiroVideo[] | undefined) => {
    let r = checarNumeros(posts, roteiros, fontesNum);
    if (saude) r = aplicarGuardaDeSaude(r.posts, r.roteiros);
    if (juridico) r = aplicarGuardaJuridica(r.posts, r.roteiros);
    if (seguros) r = aplicarGuardaSeguros(r.posts, r.roteiros);
    if (imobiliario) r = aplicarGuardaImobiliaria(r.posts, r.roteiros);
    return semPreencherEmTitulo(r.posts, r.roteiros);
  };

  /**
   * Rodada 15B (E, passos 4 e 5 do ciclo): cada post vai ao avaliador; abaixo de 80, a reescrita ataca só os critérios
   * de texto que perderam ponto e o post reescrito passa de novo pelas guardas sem IA, pela pontuação e pela origem dos
   * números; até 2 voltas (a 3ª só com folga). Os posts correm juntos; o prazo é o que sobra da rota menos a folga das
   * checagens do lote. Sem o ciclo ligado ou sem tempo, os posts saem como vieram.
   */
  const cicloDosPosts = async (posts: PostGerado[], rotulo: string, indiceNoLote = 0): Promise<PostGerado[]> => {
    const escritor = provedorConfigurado("posts");
    if (!ciclo || !escritor || !posts.length || sobra() < 60_000) return posts;
    const prazoMs = Math.min(150_000, sobra() - 45_000);
    // Auditoria da Fase 2: número real da marca inteira e caso real pelos itens da memória que o post usou.
    const numeroDaMarca = casoRealDaMarca({ memoria: memoria?.itens, conhecimento: { historia: pref?.conhecimento_founder?.historia ?? undefined, caso_com_numero: pref?.conhecimento_founder?.caso_com_numero ?? undefined }, provasDoSite: brand.provas }).numero;
    const tipoDoItem = new Map((memoria?.itens ?? []).map((m) => [m.id, m]));
    const dadosDoPost = (p: PostGerado) => dadosDaVaga((p.memoria_usada ?? []).map((id) => tipoDoItem.get(id)).filter((m): m is NonNullable<typeof m> => !!m).map((m) => ({ tipo: m.tipo, texto: m.texto })), numeroDaMarca);
    return etapa(`ciclo${rotulo}`, () => Promise.all(posts.map(async (p, i) => {
      // A variação compara com o post anterior do lote; só o primeiro do lote compara com o último da marca (a rotação
      // não repete dentro do lote). Na versão de um post só, o anterior não está aqui: compara com nada.
      const { recentes, evitar } = variacaoNoLote(posts, i, indiceNoLote, entradaAvaliacao().arquetipos_recentes);
      const r = await cicloDoPost(p, {
        avaliar: (x) => avaliarPost(x, { ...entradaAvaliacao(), arquetipos_recentes: recentes }),
        reescrever: (x, pedidos) => reescreverPost(escritor, x, pedidos, { prazoMs: 40_000, regras: regrasDoMotor }),
        // CICLO_VOLTAS=0: só avalia e grava a nota, sem reescrever (a amostra da Fase 3, enquanto a reescrita não sobe a nota).
        ...(process.env.CICLO_VOLTAS !== undefined ? { voltas: Number(process.env.CICLO_VOLTAS) || 0, terceiraSeSobrarMs: Infinity } : {}),
        // Portão de variação aberto: o próximo arquétipo que a vaga sustenta, sem repetir os vizinhos do lote.
        outroArquetipo: (atual) => arquetipoDeTroca(atual, dadosDoPost(p), evitar),
        // Rodada 16 (amostra v2): o texto reescrito pelo ciclo e pela cirurgia passa de novo pela ortografia em código.
        acabar: (x) => comOrigemDosNumeros(dividirLaminas(pontuarPost(ortografia(guardasSemIA([trocarNoPost(x, semJargao)], undefined).posts[0]))), fontesOrigem),
        // Rodada 16 (decisão do Bruno): o conserto cirúrgico só nas lâminas citadas, uma volta, também em produção.
        cirurgia: async (x, rx) => {
          const feita = await cirurgiaDoPost(x, rx, {
            llm: escritor,
            avaliar: (y) => avaliarPost(y, { ...entradaAvaliacao(), arquetipos_recentes: recentes }),
            codigos: (y) => portaoR16(y, ctxPortao),
            acabar: (y) => comOrigemDosNumeros(dividirLaminas(pontuarPost(ortografia(guardasSemIA([trocarNoPost(y, semJargao)], undefined).posts[0]))), fontesOrigem),
            prazoMs: 40_000,
            regras: regrasDoMotor,
            // Rodada 18: a volta por fidelidade troca a frase pelo fato das fontes (só leva com o gatilho de fidelidade).
            ...(fidelidadeLigada() ? { fontes: fontesDaAvaliacao } : {}),
          });
          if (op.candidatoDaCirurgia && feita.candidato) op.candidatoDaCirurgia({ id: x.id, original: x, candidato: feita.candidato.post, adotada: JSON.stringify(feita.post.slides) !== JSON.stringify(x.slides), registro: feita.registro });
          return feita;
        },
        prazoMs,
      });
      console.info(`[analyze] ciclo${rotulo}: ${p.id} nota ${r.notas.join(" > ")} (${r.post.avaliacao?.voltas ?? 0} voltas, ${(r.ms / 1000).toFixed(1)} s, US$ ${r.dolares.toFixed(4)})`);
      return r.post;
    })));
  };

  /**
   * O que depende de mais de um post: expressão ou abertura repetida entre posts (quando cada post foi checado
   * sozinho), a mesma história em dois posts (o de depois é reescrito a partir de um fato que nenhum outro conta),
   * o editor final, as guardas de novo nos reescritos, post que repete um já publicado e a memória usada.
   */
  const checarLote = async (c: Analise, checadosUmAUm: boolean): Promise<void> => {
    c.avisos = humanizarTudo(c.avisos);
    c.diagnostico = humanizarTudo(c.diagnostico);
    c.estrategia = humanizarTudo(c.estrategia);
    c.pilares = humanizarTudo(c.pilares);
    await portuguesDeNovo(c);
    // Rodada 14: a repetição de muleta e de abertura entre os posts do lote também vale sem conta.
    if (checadosUmAUm && sobra() > 15_000) {
      const t = await etapa("tiques do lote", () => corrigirTiques(c.posts, provedorConfigurado("rapido", "tiques"), {
        soLote: true,
        expressoes,
        reserva: provedorConfigurado("posts"),
        regras: regrasDoMotor,
        prazoMs: Math.min(30_000, sobra() - 5_000),
      }));
      if (t.reprovados) {
        const antes = new Map(c.posts.map((p) => [p.id, textoDaPeca(p)]));
        c.posts = t.posts;
        console.info(`[analyze] tiques do lote: ${t.reprovados} posts reprovados, ${t.corrigidos} corrigidos`);
        // Rodada 15, volta 2 (amostra: "descobrir uma cliente a dívida" saiu desta reescrita, depois da revisão): o que a
        // reescrita do lote mudou passa de novo pela revisão de português.
        const mudados = c.posts.filter((p) => antes.get(p.id) !== textoDaPeca(p));
        if (mudados.length && sobra() > 10_000) {
          const pt = await etapa("português depois dos tiques do lote", () => revisarPortugues(mudados, provedorConfigurado("rapido"), { forte: provedorConfigurado("posts"), prazoMs: Math.min(15_000, sobra() - 5_000) }));
          if (pt.corrigidos) {
            const novos = new Map(pt.posts.map((p) => [p.id, p]));
            c.posts = c.posts.map((p) => novos.get(p.id) ?? p);
            console.info(`[analyze] português depois dos tiques do lote: ${pt.corrigidos} correções`);
          }
        }
      }
    }
    // Uma volta de reescrita pelo modelo dos posts, com os fatos da memória, para a mesma história em dois posts (e o
    // título que a reescrita estragar), com teto de 12 s. O que ainda sobrar vai para revisão, sem IA
    // (postsRepetidosParaRevisao): uma segunda volta custava US$ 0,045 e 9 s e limpava pouco (medição da otimização).
    {
      const itens = memoria?.itens ?? [];
      const rep = repeticoesDoLote(c.posts, [], itens);
      const retrato = c.posts;
      const usadas = new Set(retrato.filter((p) => !rep.posts.has(p.id)).flatMap((p) => [...historiasDoTexto(textosVisiveisDoPost(p).map((x) => x.texto).join(" "), itens)]));
      const fatos = itens.filter((i) => !usadas.has(i.historia ?? i.id) && !ehDorComoVenda(i.texto) && !prometeDemais(i.texto)).map((i) => i.texto).slice(0, 20);
      // Cada post repetido recebe um fato diferente: dois posts reescritos juntos não caem na mesma história nova.
      const fatoDe = new Map([...rep.posts.keys()].map((id, k) => [id, fatos[k]] as const).filter(([, f]) => !!f));
      // Confere contra a versão atual dos outros posts: dois reescritos que caírem na mesma história voltam os dois.
      const original = new Map(retrato.map((x) => [x.id, x]));
      const repetida = (p: PostGerado, lote: PostGerado[] = retrato) => {
        if (!rep.posts.has(p.id)) return [];
        const outros = lote.filter((x) => x.id !== p.id);
        // O post já reescrito vale pelo texto: a memoria_usada ainda é a da história antiga (sem isso, a reescrita
        // nunca contava como limpa; medição da otimização: 0 de 2 posts limpos, duas vezes).
        const atual = p === original.get(p.id) ? p : { ...p, memoria_usada: undefined };
        const r = repeticoesDoLote([...outros, atual], [], itens).posts.get(p.id);
        const fato = fatoDe.get(p.id);
        const base = fato ? `a partir deste fato de FATOS DA FOUNDER: "${fato}"` : "a partir de outro fato de FATOS DA FOUNDER";
        return r ? [{ corrigir: `este post reconta a mesma história de outro post do lote: reescreva o post inteiro ${base}, com outra cena e outro aprendizado`, aviso: "este post conta a mesma história de outro post" }] : [];
      };
      const problemas = (p: PostGerado, lote?: PostGerado[]) => [...(rep.posts.has(p.id) ? tituloComProblema(p) : []), ...repetida(p, lote)];
      const comProblema = c.posts.filter((p) => problemas(p).length).length;
      if (comProblema && sobra() > 30_000) {
        const r = await etapa("reescrita (histórias)", () => corrigirTiques(c.posts, provedorConfigurado("posts"), { soSaude: true, saude, juridico, seguros, imobiliario, alemDisso: problemas, fatos, regras: regrasDoMotor, voltas: 1, prazoMs: Math.min(TETO_REESCRITA_HISTORIAS_MS, sobra() - 20_000) }));
        // O post reescrito por repetir história passa a declarar a história que conta agora, não a antiga; se ele já
        // tinha saído checado na tela ao vivo, a capa de lá pode não casar mais com o assunto.
        c.posts = r.posts.map((p, i) => {
          if (!rep.posts.has(p.id) || p === retrato[i]) return p;
          const hs = historiasDoTexto(textosVisiveisDoPost(p).map((x) => x.texto).join(" "), itens);
          return { ...trocarNoPost(p, semJargao), memoria_usada: itens.filter((m) => hs.has(m.historia ?? m.id)).map((m) => m.id), ...(checadosUmAUm ? { refazer_capa: true as const } : {}) };
        });
        console.info(`[analyze] reescrita (histórias): ${comProblema} posts, ${r.corrigidos} limpos`);
      }
    }
    // Editor final (EDITOR_FINAL=1): o modelo dos posts lê a pauta inteira com uma rubrica fixa e troca só os trechos
    // com problema; as guardas sem IA logo abaixo conferem as trocas de novo.
    if (editorFinalLigado() && sobra() > 30_000) {
      const m = await medirCusto(() => editorFinal(c.posts, c.roteiros, provedorConfigurado("editor"), { prazoMs: Math.min(40_000, sobra() - 20_000), saude }));
      c.posts = m.valor.posts.map((p) => trocarNoPost(p, semJargao));
      c.roteiros = m.valor.roteiros;
      console.info(`[analyze] editor final: ${m.valor.problemas} problemas, ${m.valor.trocas} trechos trocados, ${m.valor.pendentes} para revisão, ${(m.valor.ms / 1000).toFixed(1)} s, US$ ${m.dolares.toFixed(4)}`);
    }
    // As guardas sem IA de novo (os posts reescritos acima ainda não passaram por elas); nos outros, nada muda.
    {
      const checado = checarNumeros(c.posts, c.roteiros, fontesNum);
      if (checado.trocados) console.info(`[analyze] ${checado.trocados} números sem fonte trocados por [PREENCHER]`);
      c.posts = checado.posts;
      c.roteiros = checado.roteiros;
      if (saude) {
        const guarda = aplicarGuardaDeSaude(c.posts, c.roteiros);
        if (guarda.trocados) console.info(`[analyze] saúde: ${guarda.trocados} frases com promessa de resultado trocadas por [PREENCHER]`);
        c.posts = guarda.posts;
        c.roteiros = guarda.roteiros;
      }
      if (juridico) {
        const guarda = aplicarGuardaJuridica(c.posts, c.roteiros);
        if (guarda.trocados) console.info(`[analyze] advocacia: ${guarda.trocados} frases com promessa de resultado trocadas por [PREENCHER]`);
        c.posts = guarda.posts;
        c.roteiros = guarda.roteiros;
      }
      for (const [ligada, aplicar, nome] of [[seguros, aplicarGuardaSeguros, "seguros"], [imobiliario, aplicarGuardaImobiliaria, "imóveis"]] as const) {
        if (!ligada) continue;
        const guarda = aplicar(c.posts, c.roteiros);
        if (guarda.trocados) console.info(`[analyze] ${nome}: ${guarda.trocados} frases com promessa trocadas por [PREENCHER]`);
        c.posts = guarda.posts;
        c.roteiros = guarda.roteiros;
      }
      {
        const guarda = aplicarGuardaDoNicho(c.posts, c.roteiros, nichoDaGuarda);
        if (guarda.marcados) console.info(`[analyze] regras do nicho (${nichoDaGuarda}): ${guarda.marcados} peças para revisão`);
        c.posts = guarda.posts;
        c.roteiros = guarda.roteiros;
      }
      const f = semPreencherEmTitulo(c.posts, c.roteiros);
      const marcados = postsRepetidosParaRevisao(f.posts, memoria?.itens ?? []);
      c.posts = marcados.posts;
      if (marcados.marcados) console.info(`[analyze] histórias: ${marcados.marcados} posts ainda repetidos, para revisão`);
      const limpos = roteirosLimpos(c.posts, f.roteiros, memoria?.itens ?? []);
      c.roteiros = limpos.roteiros;
      if (limpos.removidos) console.info(`[analyze] roteiros: ${limpos.removidos} fora (vaga ou história repetida)`);
    }
    // Post que repete trecho do que a conta já publicou no Instagram não sai como novo sem aviso.
    const publicadas = [...(brand.instagram?.posts ?? []), ...(founderInstagram?.posts ?? [])].map((p) => p.legenda);
    const repetem = postsQueRepetem(c.posts, publicadas);
    if (repetem.length) {
      const quais = repetem.map((i) => i + 1).join(", ");
      c.avisos = [...c.avisos, `${repetem.length > 1 ? `Os posts ${quais} repetem` : `O post ${quais} repete`} um trecho de um post que você já publicou. Reescreva antes de publicar.`];
      console.info(`[analyze] ${repetem.length} posts repetem legenda já publicada`);
    }
    // Rodada 19 (item 6): a repetição ENTRE posts (estrutura, jeito de abrir, frase, fecho, nome de personagem) contra os
    // posts anteriores da marca e contra o próprio lote, em código. Só com REPETICAO=1: guarda os achados no post
    // (`repeticao`) e acrescenta o aviso; não reescreve nem descarta nada (decisão do Bruno depois da prova).
    if (repeticaoLigada()) {
      const r = aplicarRepeticao(c.posts, hist.postsAnteriores, { ignorar: [brand.nome, pref?.founder?.nome ?? ""].filter(Boolean) });
      if (r.total) {
        c.posts = r.posts;
        c.avisos = [...c.avisos, ...r.avisos];
        console.info(`[analyze] repetição entre posts: ${r.total} achados em ${r.posts.filter((p) => p.repeticao?.length).length} de ${r.posts.length} posts`);
      }
    }
    // Itens da memória que os posts usaram: só ids que foram de fato para o motor, marcados como usados. Sempre
    // filtra, mesmo sem memória: sem itens, o modelo às vezes põe ali nomes de campo ("historia", "diferencial").
    const enviados = new Set(memoria?.itens.map((i) => i.id) ?? []);
    c.posts = c.posts.map((p) => {
      if (!p.memoria_usada) return p;
      const { memoria_usada, ...resto } = p;
      const validos = memoria_usada.filter((id) => enviados.has(id));
      return validos.length ? { ...resto, memoria_usada: validos } : resto;
    });
    // História das últimas pautas só volta com ângulo novo declarado; sem ele, o founder confere antes de publicar.
    // Dois posts do lote com a mesma história (mesma chave) também vão para conferir.
    const recentes = itensRecentes(memoria, aprendizado?.memoria_recente);
    const historiaDe = new Map((memoria?.itens ?? []).map((i) => [i.id, i.historia ?? i.id]));
    const primeiroDaHistoria = new Map<string, number>();
    c.posts = c.posts.map((p, i) => {
      const avisos: string[] = [];
      if (p.memoria_usada?.some((id) => recentes.has(id)) && !p.angulo_novo?.trim()) avisos.push(AVISO_HISTORIA_RECENTE);
      for (const h of new Set((p.memoria_usada ?? []).map((id) => historiaDe.get(id) ?? id))) {
        const outro = primeiroDaHistoria.get(h);
        if (outro !== undefined && outro !== i) avisos.push(`Este post conta a mesma história do post ${outro + 1}. Troque um dos dois antes de publicar.`);
        else primeiroDaHistoria.set(h, i);
      }
      return avisos.length ? { ...p, precisa_revisao: [...new Set([...(p.precisa_revisao ?? []), ...avisos])] } : p;
    });
    // Rodada 8 (auditoria e banca): ponto duplo no fim de frase (o gancho com ponto colado ao ponto da legenda), depois
    // de todas as reescritas. Reticências ("...") ficam.
    // Rodada 8.1: o nível de cada item de revisão (só "bloqueia" tira a peça das prontas), sem texto de sistema.
    // Rodada 9: principio_aplicado sempre presente, com um id do cânone ou null (desligado, null).
    // Rodada 9: o registro no conselho (CRO, OAB...) salvo na conta entra no lugar do [PREENCHER] que pede o registro;
    // sem registro salvo, a peça ganha o item que pede o registro uma vez.
    // Rodada 10: o portão confere de novo, sem IA, depois de todas as reescritas do lote (o item fica só se ainda reprovar).
    // Rodada 13: antes, o que o código resolve (R$, rótulo repetido, rodapé da capa e lista numerada em mais de um post).
    c.posts = consertarListasDoLote(c.posts.map((p) => consertosDeCodigo(p, ctxPortao)));
    c.posts = marcarPortao(c.posts, ctxPortao, (p) => iaPendentes.get(p.id) ?? []);
    if (c.roteiros) c.roteiros = marcarPortaoRoteiros(c.roteiros, ctxRoteiro, (r) => iaPendentes.get(r.id) ?? []);
    // Rodada 16 (auditoria da Fase 2, M4): a origem do caso de cada roteiro, aqui, por onde passam os três caminhos (um
    // vídeo por chamada, os roteiros juntos e os refeitos); antes do nível da revisão, que lê o aviso de caso sem origem.
    // Auditoria curta (M2): com o que o founder respondeu no cadastro, que pode ainda não ter virado memória.
    const cadastro = relatosDoCadastro(pref?.conhecimento_founder);
    if (c.roteiros) c.roteiros = c.roteiros.map((r) => comOrigemNoRoteiro(r, memoria?.itens, cadastro));
    const registro = pref?.registro_profissional ?? null;
    const nichoDaConta = pref?.contexto_empresa?.entendimento.nicho ?? c.nicho;
    c.posts = c.posts.map((p) => ({ ...comRevisao(comRegistro(trocarNoPost(p, semPontoDuplo), registro, nichoDaConta, trocarNoPost, textosVisiveis)), principio_aplicado: principioValido(p.principio_aplicado) }));
    if (c.roteiros) c.roteiros = c.roteiros.map((r) => ({ ...comRevisao(comRegistro(trocarNoRoteiro(r, semPontoDuplo), registro, nichoDaConta, trocarNoRoteiro, textosVisiveis)), principio_aplicado: principioValido(r.principio_aplicado) }));
    // Rodada 15B (C): a pontuação da régua no fim da cadeia, depois do editor final, das reescritas do lote e do portão
    // (o portão conta a quebra de linha como fim de frase), antes da arte. (D) Com ela, a origem de cada número.
    // Rodada 15C: depois da pontuação, o divisor (lâmina acima de 12 palavras de corpo vira duas).
    // Antes do deploy (Bruno, 06/10): gente anônima com rosto na cena; o founder e o cliente com nome na memória saem
    // (dele, só a foto real); com "só objetos", ninguém de rosto.
    const gente = { quem: pref?.quem_aparece, founder: [pref?.founder?.nome, pref?.perfis?.founder?.nome], memoria: (memoria?.itens ?? []).map((i) => i.texto) };
    c.posts = c.posts.map((p) => comGenteAnonima(comOrigemDosNumeros(dividirLaminas(pontuarPost(p)), fontesOrigem), gente));
    // Rodada 15B (Lente): no roteiro, sem exclamação fora de fala literal, sem travessão e tela sem ponto final.
    // Fase 3 (Maestro, opção A): a oração de chamada genérica sai quando a frase já tem outra chamada.
    if (c.roteiros) c.roteiros = c.roteiros.map((r) => pontuarRoteiro(roteiroSemChamadaGenericaDupla(r)));
    c.posts = c.posts.map((p) => ({ ...p, legendas: Object.fromEntries(Object.entries(p.legendas).map(([rede, l]) => [rede, semChamadaGenericaDupla(l)])) as typeof p.legendas }));
    // Rodada 15B (Vitral, G): o estilo visual único de cada post (foto real, foto realista da IA ou tipografia).
    const estilos = comEstiloVisual(c.posts, aprendizado?.historico_marca?.estilos_recentes ?? []);
    c.posts = estilos.posts;
    if (estilos.tipografiaDemais.length) console.info(`[analyze] post sem imagem nenhuma no lote (imagem sempre, R15C): ${estilos.tipografiaDemais.join(", ")}`);
    if (memoria?.itens.length && op.memoria && !op.antecipada) {
      const usados = [...new Set(c.posts.flatMap((p) => p.memoria_usada ?? []))];
      if (usados.length) {
        await op.memoria.marcarUsados(usados).catch((e: unknown) => console.error(`[analyze] não marcou a memória usada: ${e instanceof Error ? e.name : "erro"}`));
      }
    }
  };

  /** A análise montada a partir da saída, antes das checagens: endereçamento, extras do motor, referências e roteiros. */
  const montar = (saida: AnaliseIA, motor: ResultadoMotor | null, provedor: string | null): Analise => {
    // Endereçamento: a IA manda o dela (o que faltar é completado pelo gancho e vai para revisão);
    // o motor local tira o gatilho das dores reais do site.
    const ctxEnd: ContextoEnderecamento = provedor
      ? { ...enderecarSite(true, motor?.extrasAnalise.contexto_inferido?.publico || saida.publico), gatilho: "gancho" }
      : enderecarSite(false, motor?.extrasAnalise.contexto_inferido?.publico);
    const base = finalizar(id, brand, saida, provedor ? "ia" : "local", provedor, avisos, motor ? undefined : ctxEnd);
    const comExtras = garantirEnderecamento(motor ? aplicarExtras(base, motor) : base, ctxEnd);
    const comRoteiros = garantirRoteiros(
      { ...comExtras, posts: umaNotaPorPauta(comExtras.posts.map(comReferencia).map((p) => comPorQueEste(p, referenciasLote, nichoRefs ?? palpite))) },
      { conhecimento: pref?.conhecimento_founder, perfil_alvo: pref?.perfil_alvo, publico: ctxEnd.publico, semVideo: pref?.grava_video === "nao" },
    );
    // A prova do roteiro: a do Reels de origem (Rodada 13) ou a do padrão de vídeo do nicho.
    if (comRoteiros.roteiros) comRoteiros.roteiros = comRoteiros.roteiros.map((r) => comProvaDoRoteiro(r, videosLote, nichoRefs ?? palpite));
    return comRoteiros;
  };

  /**
   * A pauta nunca sai com menos roteiros que o combinado (1 em pauta de até 3 posts, 2 nas outras): se a checagem
   * tirou algum (vaga ou história de um post), o modelo escreve outro, que passa pelas mesmas checagens; se ainda
   * faltar, a pauta sai com um aviso.
   */
  const completarRoteiros = async (c: Analise): Promise<void> => {
    const minimo = quantosRoteiros(quantidade, pref?.grava_video);
    let lista = c.roteiros ?? [];
    if (lista.length >= minimo) return;
    // Pauta de verificação da R13: o pedido leva as histórias que a pauta já conta e os itens livres da memória (antes,
    // só os ganchos, e o refeito recontava a mesma história: 2 voltas, 0 de 1). Até duas tentativas com item livre;
    // sem item livre, uma só (o modelo parte do site e dos materiais).
    const itens = memoria?.itens ?? [];
    const tentativas = historiasDaPauta(c.posts, lista, itens).livres.length ? 2 : 1;
    for (let tentativa = 0; tentativa < tentativas && lista.length < minimo && gerarRoteirosDeNovo && sobra() > 25_000; tentativa++) {
      const faltam = minimo - lista.length;
      const evitar = [...c.posts.map((p) => p.gancho), ...lista.map((r) => r.titulo || r.gancho)];
      // Os Reels de origem dos roteiros que ficaram: o refeito pega um dos que sobraram.
      const usados = lista.flatMap((r) => (r.viral_origem ? [r.viral_origem.id] : []));
      const historias = historiasDaPauta(c.posts, lista, itens);
      const novos = await etapa("roteiros de novo", () => gerarRoteirosDeNovo!(faltam, evitar, usados, { usadas: historias.usadas, livres: historias.livres.map((i) => ({ id: i.id, texto: i.texto })) })).catch(() => [] as RoteiroVideo[]);
      if (!novos.length) continue;
      const maior = Math.max(0, ...lista.map((r) => Number(/-v(\d+)$/.exec(r.id)?.[1] ?? 0)));
      const comId = novos.slice(0, faltam).map((r, k) => ({ ...r, id: `${id}-v${maior + tentativa * 10 + k + 1}` }));
      const checados = (await checarRoteiros(comId, c.posts)) ?? [];
      const antes = lista.length;
      lista = roteirosLimpos(c.posts, [...lista, ...checados], memoria?.itens ?? []).roteiros ?? lista;
      console.info(`[analyze] roteiros de novo: ${lista.length - antes} de ${faltam} entraram`);
    }
    c.roteiros = lista;
    if (lista.length < minimo) {
      c.avisos = [...c.avisos, lista.length
        ? "Saiu 1 roteiro de vídeo desta vez: o outro contava a mesma história de um post. Peça outro no painel, se quiser dois."
        : "Desta vez não saiu roteiro de vídeo. Peça outros no painel."];
    }
  };

  /**
   * Monta a análise a partir da saída (da IA ou do motor local): endereçamento, extras do motor, roteiros e, no texto
   * da IA, as checagens. Modos (motor em paralelo com checagem por post):
   * - soPost: um post só, checado sozinho assim que fica pronto, com o id da posição dele na pauta; nada do lote;
   * - checados: os posts já checados um a um entram no lugar dos da saída, e só o lote e os roteiros são checados;
   * - postsProntos: a versão de posts prontos já saiu; os posts são esses, e só o resto (roteiros) passa pelas checagens.
   */
  const fechar = async (
    saida: AnaliseIA,
    motor: ResultadoMotor | null,
    provedor: string | null,
    modo?: { soPost: number } | { checados: PostGerado[] } | { postsProntos: PostGerado[] },
  ): Promise<Analise> => {
    const postsProntos = modo && "postsProntos" in modo ? modo.postsProntos : undefined;
    const soPost = modo && "soPost" in modo ? modo.soPost : undefined;
    const checados = modo && "checados" in modo ? modo.checados : undefined;
    const comRoteiros = montar(saida, motor, provedor);
    const normalizarSequencias = () => {
      comRoteiros.posts = comRoteiros.posts.map(p => { const template = templateDaSequencia(p.template, p); return template === p.template ? p : { ...p, template }; });
    };
    normalizarSequencias();
    // Roteiros que vieram do modelo (não os provisórios, montados sem IA na versão de posts prontos): só nesses a pauta
    // completa o que faltar.
    const roteirosDoModelo = !!provedor && !!motor?.roteiros?.length;
    // Um post só: o id é o da posição dele na pauta (o mesmo da versão final), e só as checagens dele.
    if (soPost !== undefined) {
      const [p] = comRoteiros.posts;
      comRoteiros.posts = p && provedor ? await checarPosts([{ ...p, id: `${id}-p${soPost + 1}` }], ` (post ${soPost + 1})`) : [];
      comRoteiros.posts = await cicloDosPosts(comRoteiros.posts, ` (post ${soPost + 1})`, soPost);
      normalizarSequencias();
      // Pauta de verificação da R13: o porquê descreve o post depois das reescritas.
      comRoteiros.posts = comRoteiros.posts.map((x) => comPorQueDoPostFinal(x, referenciasLote));
      // R17: o rosto de quem conta já na prévia, para a capa que a tela pinta ao vivo sair com ele.
      comRoteiros.posts = comRoteiros.posts.map((x) => comFotosDoSite(comRostoDoFounder(x, soPost), brand));
      return conferirFidelidadeFinal(process.env.FIDELIDADE_BLOQUEANTE === "1" ? aplicarLinkDestino(comRoteiros, pref?.link_destino) : comRoteiros, { fontes: { textos: fontesDaAvaliacao.filter((x): x is string => !!x), conta: { ...(auditoriaR22Ligada() ? { auditoria_r22: auditoriaDasPreferencias(pref) } : {}), marca: nomeDoPerfil(brand), voz: pref?.founder?.nome?.trim() ? { tipo: "founder", nome: pref.founder.nome } : { tipo: "marca" } } }, consertar: true, prazoMs: decisoesBrunoR21Ligada() ? 300_000 : Math.max(0, sobra() - 8_000), acabar: x => guardasSemIA([x], undefined).posts[0] });
    }
    // Versão final depois da de posts prontos: os posts são os mesmos que a tela já recebeu (ids e textos), já
    // checados; aqui só o resto (roteiros, calendário, estratégia) passa pelas checagens.
    if (postsProntos) comRoteiros.posts = postsProntos;
    if (checados) comRoteiros.posts = umaNotaPorPauta(checados);
    normalizarSequencias();
    if (provedor && postsProntos) {
      comRoteiros.avisos = humanizarTudo(comRoteiros.avisos);
      comRoteiros.diagnostico = humanizarTudo(comRoteiros.diagnostico);
      comRoteiros.estrategia = humanizarTudo(comRoteiros.estrategia);
      comRoteiros.pilares = humanizarTudo(comRoteiros.pilares);
      comRoteiros.roteiros = await checarRoteiros(comRoteiros.roteiros, comRoteiros.posts);
      if (roteirosDoModelo) await completarRoteiros(comRoteiros);
      await portuguesDeNovo(comRoteiros, true);
    } else if (provedor) {
      // O que o founder lê em "revisar" sai sem nome técnico ("o CONTEXTO não detalha" vira "o que você me passou não detalha").
      if (!checados) comRoteiros.posts = await cicloDosPosts(await checarPosts(comRoteiros.posts, ""), "");
      comRoteiros.roteiros = await checarRoteiros(comRoteiros.roteiros, comRoteiros.posts);
      await checarLote(comRoteiros, !!checados);
      if (roteirosDoModelo) await completarRoteiros(comRoteiros);
      await portuguesDeNovo(comRoteiros, true);
    }
    // Pauta de verificação da R13: o "Por que este post" e o por_que descrevem o post final (depois do portão, das
    // histórias repetidas e do editor): a frase que cita número ou nome que o post não tem dá lugar à de reserva.
    normalizarSequencias();
    comRoteiros.posts = comRoteiros.posts.map((p) => comPorQueDoPostFinal(p, referenciasLote));
    // Foto real de cada post com capa (conta com biblioteca). Na versão final depois da de posts prontos, os posts já
    // vêm com a foto escolhida. midia_id que o modelo pôs sem biblioteca, ou que não foi escolhido, sai.
    if (!postsProntos) comRoteiros.posts = await etapa("fotos e origens", async () => aplicarOrigens((await aplicarFotos(comRoteiros.posts)).map(p => comFotosDoSite(p, brand))));
    const aprendizados = comRoteiros.aprendizados ?? aprendizadosLocais(calc) ?? undefined;
    // Benchmark: o da IA (mesma chamada) ou, sem ele, o resumo local do que a página de cada concorrente mostra.
    const benchmark = comRoteiros.benchmark_concorrentes?.length
      ? comRoteiros.benchmark_concorrentes
      : pref?.concorrentes?.length
        ? benchmarkLocal(pref.concorrentes, await concorrenciaExtraida)
        : [];
    // As fórmulas deste lote entram no registro local da semana (trava entre marcas no mesmo processo).
    registrarFormulasDoLote(brand.dominio, [
      ...comRoteiros.posts.map((p) => [p.gancho, ...p.slides.flatMap((s) => [s.titulo, s.texto]), p.legendas[p.rede_principal] ?? ""].join("\n")),
      ...(comRoteiros.roteiros ?? []).map((r) => [r.gancho, ...r.cenas.map((c) => c.fala), r.chamada_final].join("\n")),
    ]);
    return conferirFidelidadeFinal(aplicarLinkDestino(
      {
        ...comRoteiros,
        roteiros: semTravessao(comRoteiros.roteiros),
        ...(aprendizados ? { aprendizados: semTravessao(aprendizados) } : {}),
        ...(benchmark.length ? { benchmark_concorrentes: semTravessao(benchmark) } : {}),
        ...(brand.sem_site ? { sem_site: true } : {}),
        ...(vozLida ? { regionalismo_lido: vozLida } : {}),
        // Rodada 10: empresa "outro" sem vizinho: o rótulo de nicho não vale (nenhuma tela nem referência usa).
        ...(nichoPauta === "outro" ? { sem_nicho: true as const } : {}),
      },
      pref?.link_destino,
    ), { fontes: { textos: fontesDaAvaliacao.filter((x): x is string => !!x), conta: { ...(auditoriaR22Ligada() ? { auditoria_r22: auditoriaDasPreferencias(pref) } : {}), marca: nomeDoPerfil(brand), voz: pref?.founder?.nome?.trim() ? { tipo: "founder", nome: pref.founder.nome } : { tipo: "marca" } } }, consertar: true, prazoMs: decisoesBrunoR21Ligada() ? 300_000 : Math.max(0, sobra() - 8_000), acabar: x => guardasSemIA([x], undefined).posts[0] });
  };

  /**
   * Rodada 17 (Frente C): o rosto de quem conta na capa e na chamada final do carrossel (rosto/no-post.ts). Um estado por
   * lote, dividido entre a prévia de cada post (ramo soPost de fechar) e aplicarFotos, para nenhuma foto se repetir.
   * `rostoFeito` guarda os posts que a prévia já decidiu: a versão final os mantém, igual ao que a tela já pintou.
   */
  const rostosDoLote = novoEstadoDoLote();
  const rostoFeito = new Set<string>();
  const comRostoDoFounder = (p: PostGerado, posicao: number): PostGerado => {
    if (!midias?.todas || !op.midias || !rostoNaCapaLigado() || rostoFeito.has(p.id)) return p;
    rostoFeito.add(p.id);
    const dna = (p.viral_origem as { dna?: { quadro?: string } } | undefined)?.dna;
    const pool = poolDoRosto(midias.todas, { consentimentoIA: midias.rosto?.consentimento ?? midias.rosto?.liberado ?? false, quadro: quadroDoPost(dna?.quadro) });
    const a = atribuirRosto(p, posicao, pref?.quem_aparece, pool, rostosDoLote, { total: p.slides.length, semCapa: !!p.midia_id, ...(p.midia_id ? { excluirDoFecho: p.midia_id } : {}) });
    const ids = [a.capa, a.fecho].filter((x): x is string => !!x);
    if (ids.length) void op.midias.marcarUsadas(ids).catch((e: unknown) => console.error(`[analyze] não marcou os rostos usados: ${e instanceof Error ? e.name : "erro"}`));
    return {
      ...p,
      ...(a.capa ? { rosto_midia_id: a.capa } : {}),
      ...(a.fecho ? { rosto_fecho_midia_id: a.fecho } : {}),
      ...(a.pedido ? { pedido_rosto: a.pedido } : {}),
    };
  };

  /**
   * Escolhe a foto de cada post e marca as usadas. Falha ou demora vira "sem foto": a capa segue por IA. R17: depois da
   * foto do assunto (midia_id), cada post do founder recebe o rosto dele (rosto_midia_id) ou o pedido de foto
   * (pedido_rosto); com consentimento e foto "Sou eu" (liberado), o pedido vira a oferta de criar fotos por IA (custa, nunca
   * gera sozinho).
   */
  async function aplicarFotos(posts: PostGerado[]): Promise<PostGerado[]> {
    const limpo = (p: PostGerado): PostGerado => {
      const { midia_id: _m, oferecer_foto_ia: _o, ...resto } = p;
      void _m; void _o;
      return resto;
    };
    if (!midias || !op.midias) return posts.map(limpo);
    let escolha = new Map<string, string>();
    if (midias.todas.length) {
      try {
        escolha = await op.midias.escolher(posts, midias.todas, new Set(midias.contexto.map((m) => m.id)));
        if (escolha.size) {
          console.info(`[analyze] fotos da biblioteca em ${escolha.size} de ${posts.length} posts`);
          await op.midias.marcarUsadas([...escolha.values()]).catch((e: unknown) => console.error(`[analyze] não marcou as fotos usadas: ${e instanceof Error ? e.name : "erro"}`));
        }
      } catch (e) {
        console.error(`[analyze] escolha das fotos falhou: ${e instanceof Error ? e.name : "erro"}`);
        escolha = new Map();
      }
    }
    return posts.map((p, i) => {
      const base = limpo(p);
      const id = escolha.get(p.id);
      const comFoto = comRostoDoFounder(id ? { ...base, midia_id: id } : base, i);
      return comFoto.pedido_rosto && midias.rosto?.liberado && fotoDeIAPodeIr(comFoto) ? { ...comFoto, oferecer_foto_ia: true as const } : comFoto;
    });
  }

  /** O "Veio de:" de cada post. Nunca derruba a análise: sem a leitura da conta, fica a origem que o motor já sabe. */
  async function aplicarOrigens(posts: PostGerado[]): Promise<PostGerado[]> {
    const daConta = op.origens ? await op.origens(posts).catch((e: unknown) => {
      console.error(`[analyze] origens indisponíveis: ${e instanceof Error ? e.name : "erro"}`);
      return {} as Record<string, VeioDe[]>;
    }) : {};
    const info: InfoOrigens = { memoria: new Map((memoria?.itens ?? []).map((i) => [i.id, { fonte: i.fonte, criado_em: null }])), midias: new Map() };
    return posts.map((p) => {
      const v = daConta[p.id]?.length ? daConta[p.id] : veioDe(p, info);
      return v.length ? { ...p, veio_de: v } : p;
    });
  }

  let saida: AnaliseIA | null = null;
  /** Motor em paralelo: escreve roteiros novos (com o CONTEXTO em cache) quando a checagem tirou algum. */
  let gerarRoteirosDeNovo: ((n: number, evitar: string[], usados?: string[], historias?: { usadas: string[]; livres: { id: string; texto: string }[] }) => Promise<RoteiroVideo[]>) | null = null;
  /** Motor em paralelo sem tela ao vivo: os posts já checados um a um, para o fim checar só o lote. */
  let checadosDoLote: PostGerado[] | null = null;
  // Versão com os posts prontos (motor em paralelo, ao vivo): sai antes do resto, com o mesmo id e os mesmos posts.
  let preliminar: Analise | null = null;
  /** Pauta do lote em paralelo: a checagem de tiques sabe quais posts entram num tema em alta. */
  let pautaAtual: PautaPost[] | null = null;
  /** Rodada 13: o Reels de origem de cada roteiro do lote em paralelo (pelo roteiro_id do código). */
  let roteiroPorId: Map<string, ReturnType<typeof origemDaPauta>> | undefined;
  /** Rodada 15, volta 2: o assunto da estratégia de cada roteiro (o gancho falado é protegido no portão). */
  let estrategiaPorRoteiro: Map<string, string> | undefined;
  let regrasPorRoteiro: Map<string, string[]> | undefined;
  let motor: ResultadoMotor | null = null;
  let provedor: string | null = null;

  if (llm) {
    // Rodada 20: limite nunca vira pauta sem IA escondida. Teto contra script (todos) e limite do acesso (só visitante,
    // quem tem conta paga em créditos) param a pauta com erro claro, antes de qualquer chamada de IA.
    if (!dentroDoTetoGlobal()) throw new ErroDaPauta(MSG_TETO_GLOBAL, 503, "teto_global");
    if (!op.comCreditos) {
      const limite = Number(process.env.LIMITE_ANALISES_POR_EMAIL || 3);
      let usados = 0;
      try {
        usados = Math.max(0, ...(await Promise.all(op.identificadores.map((k) => store.contarUso(k)))));
      } catch {
        /* sem contagem, segue */
      }
      if (usados >= limite) throw new ErroDaPauta(MSG_LIMITE_VISITANTE, 429, "limite_visitante");
    }
    {
      // Registra antes de chamar: requisições em paralelo não furam o limite.
      usoGlobal.total++;
      // A antecipada só conta no uso quando o clique confirma (o limite acima vale igual).
      if (!op.antecipada) await Promise.all(op.identificadores.map((k) => store.registrarUso(k, brand.url).catch(() => undefined)));
      const inicio = Date.now();
      const contexto = await etapa("referências do nicho", referenciasDoLote);
      let sistema = SISTEMA;
      let prompt: string;
      // Interpreta a resposta: devolve a saída pronta ou a mensagem de erro para a nova tentativa.
      let interpretar: (txt: string) => { saida: AnaliseIA; motor?: ResultadoMotor } | { erro: string };
      const erroZod = (issues: { path: PropertyKey[]; message: string }[]) =>
        issues.slice(0, 4).map((i) => `${i.path.map(String).join(".")}: ${i.message}`).join("; ");
      let ouvinte: { receber: (delta: string) => void } | null = null;
      // Motor com preferências no Claude: uma chamada por post e uma para o resto, em paralelo (primeira tentativa).
      let paralelo: (() => Promise<string>) | null = null;

      if (pref) {
        const redes = redesDoMotor(brand, pref);
        const ctx = await etapa("contexto", () => contextoDoMotor(brand, pref, hist, { palpite: nichoRefs, quantidade, redes, referencias: contexto, padroesVideo: videosLote, concorrenciaExtraida, founderInstagram, memoria, aprendizado, midias: midias?.contexto ?? null, ficha }));
        // Rodada 15: a escrita humana no CONTEXTO (em cache em todas as chamadas da escrita): textos humanos que
        // funcionaram, o perfil de escrita do tipo de conta, a voz da própria conta e o resumo dos concorrentes.
        const [acervoMotor, acervoConta] = await Promise.all([acervoLido, contaLida]);
        // Volta final: o portão contra cópia também olha os textos dos concorrentes (forma, nunca cópia).
        ctxPortao.textosDosConcorrentes = textosDosConcorrentes(acervoConta?.concorrentes);
        // Rodada 15B: as legendas do acervo da conta também dizem se a marca fala com regionalismo (o mesmo valor no
        // CONTEXTO do escritor e do estrategista e no portão).
        const textosDaConta = [...(acervoConta?.conta?.textos ?? []), ...(pref.perfil_alvo !== "empresa" ? acervoConta?.founder?.textos ?? [] : [])];
        if (textosDaConta.length) {
          const voz = lerRegionalismo(fontesDaVoz(pref, { empresa: brand.instagram, founder: founderInstagram, extras: textosDaConta }));
          vozLida = voz;
          ctx.voz_regional = vozRegionalParaOMotor(voz);
          ctxPortao.regionalismo = voz?.jeito ?? null;
        }
        const trilhoDaConta = pref.perfil_alvo === "founder" ? "founder" : "empresa";
        const escrita = estrategistaLigado ? escritaHumanaDoLote(acervoMotor, { nicho: ctx.nicho, objetivos: ctx.objetivos, trilho: trilhoDaConta }) : null;
        const contaPropria = acervoConta?.conta ?? null;
        const contaFounder = acervoConta?.founder ?? null;
        const blocoConta = [blocoDaConta(contaPropria, "a conta da empresa", 1200), blocoDaConta(contaFounder, "a conta do founder", 1200)].filter(Boolean).join("\n\n");
        const concorrentesResumo = acervoConta?.concorrentes ? [acervoConta.concorrentes.resumo, acervoConta.concorrentes.lacuna ? `Lacuna: ${acervoConta.concorrentes.lacuna}` : ""].filter(Boolean).join(" ") : "";
        if (escrita || blocoConta || concorrentesResumo) {
          ctx.escrita_humana = {
            ...(escrita ? { referencias: escrita.referencias, ...(escrita.perfil ? { perfil: escrita.perfil } : {}) } : {}),
            ...(blocoConta ? { conta: blocoConta } : {}),
            ...(concorrentesResumo ? { concorrentes: concorrentesResumo.slice(0, 900) } : {}),
          };
        }
        if (estrategistaLigado) console.info(`[analyze] escrita humana: ${escrita?.ids.length ?? 0} referências${contaPropria || contaFounder ? ", conta própria" : ""}${acervoConta?.concorrentes?.concorrentes.length ? `, ${acervoConta.concorrentes.concorrentes.length} concorrentes` : ""}`);
        // Dia e horário com número real do founder: só neles o modelo pode dizer "sua audiência".
        const horariosComDado = desempenho.flatMap((d) => {
          const dia = diaDaSemana(d.dia_semana);
          return d.engajamento_pct !== null && dia !== null && d.horario ? [`${dia}|${d.horario}`] : [];
        });
        // Rodada 10: as fotos reais da conta (sem as de IA): visual de foto e antes e depois só com elas.
        const fotosReais = new Set((midias?.contexto ?? []).filter((m) => !m.gerada_ia).map((m) => m.id));
        const configOuvinte = {
          id,
          adaptador: { brand, palpite, quantidade, redes, preferencias: pref, padroes: contexto.map((c) => c.padrao), horariosComDado, fotosReais },
          fontes: numerosDasFontes(textosDasFontes(brand, pref, legendasFounder)),
          temFounder,
        };
        ouvinte = op.aoVivo ? criarOuvinteAoVivo({ ...configOuvinte, quantidade, emitir: op.aoVivo }) : null;
        sistema = sistemaMotor();
        prompt = montarPromptMotor(ctx);
        if (llm.gerarComPrefixo && process.env.MOTOR_PARALELO !== "0") {
          // Rodada 9 (CONHECIMENTO_ENABLED, com mapa_nicho no CONTEXTO): até 2 princípios do cânone por peça, no código,
          // com a semente da pauta; sem repetir os das últimas pautas da conta.
          // Rodada 10: a rotação de pauta, os assuntos esgotados e as fórmulas bloqueadas da marca.
          const historicoDaPauta = {
            ...(aprendizado?.historico_marca ?? {}),
            formulas_bloqueadas: formulasBloqueadas,
            // A ficha sem ano ou origem: o primeiro post do founder pede (só com conta, onde a ficha existe).
            ficha_incompleta: !!op.memoria?.ficha && pref.perfil_alvo !== "empresa" && !fichaCompleta(ficha),
            // Rodada 19 (ALTERNANCIA=1): a fonte da ideia em rodízio e as formas recentes evitadas. Sem a chave, a pauta é a de antes.
            ...(alternanciaLigada()
              ? {
                  alternancia: {
                    fontes_recentes: aprendizado?.historico_marca?.fontes_recentes ?? [],
                    refs_recentes: aprendizado?.historico_marca?.refs_recentes ?? [],
                    formas_recentes: aprendizado?.historico_marca?.formas_recentes ?? [],
                    posts_que_renderam: postsQueRenderam(acervoConta),
                  },
                }
              : {}),
          };
          // Cada etapa leva os princípios da sua etapa e formato (estrategista, post, legenda, roteiro); sem nenhum, o motor é o de antes.
          if (regrasDoMotor.length) console.info(`[analyze] regras do motor: ${regrasDoMotor.length}`);
          // Rodada 15 (item 5): emprestado só com a mesma linguagem desta empresa (ficha do acervo); sem ficha, sai.
          const lidos = viraisLote as ViraisDoLote | null;
          if (estrategistaLigado && lidos && acervoMotor) {
            const emprestados = (v: ViraisDoLote) => [...v.posts, ...v.videos].filter((c) => c.emprestado).length;
            const filtrados = soLinguagemIgual(lidos, acervoMotor.linguagem, { tipos: tiposDaMesmaLinguagem(ctx.nicho, trilhoDaConta) });
            if (emprestados(filtrados) !== emprestados(lidos)) console.info(`[analyze] emprestados: ${emprestados(filtrados)} de ${emprestados(lidos)} com a mesma linguagem`);
            viraisLote = filtrados;
          }
          let pautaSemPrincipios = pautaDoLote(ctx, quantidade, pref.mockups, historicoDaPauta, viraisLote);
          if (historiaPedida) {
            const primeira = pautaSemPrincipios.findIndex((p) => !p.vaga);
            if (primeira >= 0) pautaSemPrincipios[primeira] = { ...pautaSemPrincipios[primeira], foco: historiaPedida };
          }
          // Rodada 13: quantos posts ficaram sem viral de origem (a auditoria conta pelo log).
          const semOrigem = pautaSemPrincipios.filter((p) => !p.origem).length;
          if (semOrigem) console.info(`[analyze] sem_viral_origem: ${semOrigem} de ${pautaSemPrincipios.length} posts sem viral com receita (${nichoRefs ?? "sem nicho"})`);
          let roteirosSemPrincipios = process.env.ROTEIROS_SEPARADOS !== "0"
            ? pautaDosRoteiros(ctx, pautaSemPrincipios, quantosRoteiros(quantidade, pref.grava_video), (viraisLote as ViraisDoLote | null)?.videos ?? [], aprendizado?.historico_marca?.virais_recentes ?? [])
            : [];
          // Revisão da R13: o aquecimento do cache (sistema e CONTEXTO, que não dependem da pauta) começa já, em paralelo
          // com o casamento; o lote espera ele em vez de aquecer de novo. O resultado não muda.
          const aquecimento = llm.aquecer ? llm.aquecer(sistemaMotor(), prompt, op.sinal).catch(() => undefined) : undefined;
          // Rodada 13 (decisão do Bruno): o casamento empresa x viral. Com o assunto de cada vaga decidido, uma chamada
          // curta escolhe o viral que casa com esta empresa e este assunto (motivo e ângulo); o que não valer fica com a
          // escolha determinística acima. CASAMENTO=0 desliga. A pessoa saiu: o casamento para.
          // Rodada 15 (Forja, F2): o ESTRATEGISTA do lote (Opus 5.5) corre junto com o casamento. Com estratégia, os posts
          // seguem a dela (objetivo, leitor, assunto, forma, gancho, o que fica fora, a venda); o casamento fica com os
          // roteiros e com as vagas que o estrategista não resolveu. Sem estratégia (erro, prazo), a pauta de antes.
          // Rodada 15 (plano de chamadas): o que o founder escolheu antes de gerar ou, sem escolha, o recomendado.
          // O recomendado vem da evidência (Ocre, plano-chamadas.ts): a própria conta, os concorrentes, o nicho, o tipo de
          // conta e o objetivo, sem IA. Sem nada que sirva (ou com erro), o padrão por objetivo.
          const reservaDoPlano = planoPadrao(quantidade, ctx.objetivos, pref.plano_chamadas?.oferta_direct);
          const recomendado = await recomendarPlanoDoAcervo({
            nicho: ctx.nicho,
            tipo_de_conta: tipoDeContaDaEmpresa(ctx.nicho, trilhoDaConta),
            objetivos: ctx.objetivos.filter((o): o is ObjetivoId => OBJETIVOS.some((x) => x.id === o)),
            quantidade,
            conta: { usuario: acervoConta?.conta?.usuario ?? acervoConta?.founder?.usuario ?? null },
            concorrentes: { chave: acervoConta?.chave ?? null },
          })
            .then((r) => planoDoRecomendado(r, reservaDoPlano))
            .catch(() => reservaDoPlano);
          // Rodada 16 (auditoria, A2): em nicho com conselho, o plano não pede captação.
          const planoPautaBase = planoDaPauta(quantidade, pref.plano_chamadas, recomendado, { semCaptacao: !!ctx.conselho });
          // R21 (Vegpet p2 e Papelaria p1): sem canal de conversa nas fontes, o direct recomendado vira o link da loja.
          const semCanal = semDirectSemCanal(planoPautaBase, {
            temCanal: temCanalDeConversa([brand.description, ...(brand.paragrafos ?? []), ...(brand.paginas ?? []).map((x) => x.texto), JSON.stringify(brand.headings ?? {}), JSON.stringify(pref.contexto_empresa?.entendimento ?? {}), JSON.stringify(pref.conhecimento_founder ?? {})]),
            temSite: !!brand.url && !brand.url.startsWith("@") && !brand.sem_site,
          });
          if (semCanal.trocados) console.info(`[analyze] plano de chamadas: ${semCanal.trocados} direct sem canal nas fontes, trocado por link ou compartilhar`);
          const planoPauta = semCanal.plano;
          console.info(`[analyze] plano de chamadas (${planoPauta.modo}): ${planoPauta.chamadas.map((c) => `${c.quantidade} ${c.tipo}`).join(", ") || "o motor decide"}${planoPauta.livres ? `; ${planoPauta.livres} livre(s)` : ""}${planoPauta.observacao ? "; com observação do founder" : ""}`);
          if (alternanciaLigada()) console.info(`[analyze] alternancia: fontes ${pautaSemPrincipios.map((p) => `${p.post_id} ${p.fonte_ideia?.tipo ?? "sem"}${p.fonte_ideia?.caiu_de?.length ? ` (pulou ${p.fonte_ideia.caiu_de.join("/")})` : ""}${p.fonte_ideia?.ref ? ` ${p.fonte_ideia.ref}` : ""}`).join(", ")}; formas ${pautaSemPrincipios.map((p) => `${p.post_id} ${p.forma ?? "sem"}`).join(", ")}`);
          const pautaDeterministica = pautaSemPrincipios;
          const roteirosDeterministicos = roteirosSemPrincipios;
          // Rodada 15, volta 2: os Reels candidatos dos roteiros (os que a conta não usou nas últimas pautas primeiro, os do
          // nicho antes dos emprestados), até 6; o estrategista decide os roteiros junto com os posts.
          const recentesVideo = new Set(aprendizado?.historico_marca?.virais_recentes ?? []);
          const candidatosVideo = [...((viraisLote as ViraisDoLote | null)?.videos ?? [])]
            .sort((a, b) => Number(recentesVideo.has(a.viral.id)) - Number(recentesVideo.has(b.viral.id)) || Number(a.emprestado) - Number(b.emprestado) || (b.viral.multiplo ?? 0) - (a.viral.multiplo ?? 0))
            .slice(0, 6);
          const linguagemDaEmpresa = { tipos: tiposDaMesmaLinguagem(ctx.nicho, trilhoDaConta) };
          // O prazo desconta o tempo já gasto: a escrita em paralelo e as checagens precisam de ~130 s depois dele. Sem
          // ~40 s de folga, a pauta segue sem estratégia (revisão independente da R15).
          const prazoDoEstrategista = Math.min(PRAZO_ESTRATEGISTA_MS, sobra() - 130_000);
          if (estrategistaLigado && prazoDoEstrategista < 40_000) console.info(`[analyze] estrategista: pulado (sobram ${Math.round(sobra() / 1000)} s)`);
          const doEstrategista = estrategistaLigado && prazoDoEstrategista >= 40_000
            ? (() => {
                const { candidatos, servem } = candidatosDoEstrategista(ctx, pautaDeterministica, viraisLote as ViraisDoLote | null, acervoMotor?.linguagem, linguagemDaEmpresa, pref.mockups, historicoDaPauta);
                const entrada = {
                  ctx,
                  pauta: pautaDeterministica,
                  candidatos,
                  servem,
                  roteiros: roteirosDeterministicos,
                  candidatosVideo,
                  plano: planoPauta,
                  concorrentes: postsDosConcorrentes(acervoConta?.concorrentes),
                  conta: blocoConta || undefined,
                  blocoConcorrentes: blocoDosConcorrentes(acervoConta?.concorrentes) || undefined,
                  referencias: escrita?.referencias,
                  perfil: escrita?.perfil,
                  linguagem: acervoMotor?.linguagem,
                  // Rodada 19 (ALTERNANCIA=1): o histórico da marca e o material de cada fonte da ideia.
                  ...(alternanciaLigada() ? { alternancia: { material: materialDasFontes(ctx, viraisLote as ViraisDoLote | null, postsQueRenderam(acervoConta)), posts: aprendizado?.historico_marca?.posts_recentes ?? [] }, repertorio: { descansando: aprendizado?.historico_marca?.regras_recentes ?? [] }, ...(falasDoMotor(pref.falas_reais).length ? { falas: falasDoMotor(pref.falas_reais) } : {}) } : {}),
                };
                return etapa("estrategista do lote", () =>
                  pedirEstrategia(provedorConfigurado("estrategista"), { ...entrada, regras: regrasDoMotor, historiaPedida, escolhas: pref.mockups, historico: historicoDaPauta, virais: viraisLote as ViraisDoLote | null, sinal: op.sinal, prazoMs: prazoDoEstrategista, ...(ciclo ? { avaliarGanchos: (gs: Parameters<typeof avaliarGanchos>[0]) => avaliarGanchos(gs, entradaAvaliacao()) } : {}) })).then((r) => ({ r, candidatos }));
              })()
            : Promise.resolve(null);
          const casamento = process.env.CASAMENTO !== "0" && viraisLote
            ? etapa("casamento empresa x viral", () =>
                casarViraisComPauta(provedorConfigurado("editor"), { ctx, pauta: pautaSemPrincipios, roteiros: roteirosSemPrincipios, virais: viraisLote as ViraisDoLote, escolhas: pref.mockups, historico: historicoDaPauta, sinal: op.sinal }))
            : Promise.resolve(null);
          const [casado, estrategia] = await Promise.all([casamento, doEstrategista]);
          if (casado) {
            pautaSemPrincipios = casado.pauta;
            roteirosSemPrincipios = casado.roteiros;
          }
          if (estrategia?.r.estrategia) {
            pautaSemPrincipios = pautaComEstrategia(ctx, casado?.pauta ?? pautaDeterministica, estrategia.r.estrategia, estrategia.candidatos, pref.mockups, historicoDaPauta, viraisLote as ViraisDoLote | null);
            roteirosSemPrincipios = roteirosComEstrategia(ctx, casado?.roteiros ?? roteirosDeterministicos, estrategia.r.estrategia, candidatosVideo);
            // Rodada 19, Onda 2 (ALTERNANCIA=1): o viral só sai com motivo; o log diz quais o código manteve (largou sem motivo).
            if (alternanciaLigada()) {
              const mantidos = pautaSemPrincipios.filter((p) => p.estrategia?.viral.mantido).map((p) => `${p.post_id} ${p.origem?.viral.id ?? "?"}`);
              if (mantidos.length) console.info(`[analyze] viral mantido pelo código (o estrategista largou sem dizer o motivo): ${mantidos.join(", ")}`);
            }
            const vs = [...estrategia.r.estrategia.vagas.values()];
            // A estratégia de cada vaga no log (a amostra e a auditoria leem daqui).
            for (const [vaga, v] of estrategia.r.estrategia.vagas) console.info(`[analyze] estrategia ${vaga}: ${JSON.stringify({ objetivo: v.objetivo, leitor: v.leitor, sente: v.sente, assunto: v.assunto, forma: `${v.viral.tipo}:${v.viral.id}`, forma_copiavel: v.viral.forma_copiavel, formato: v.formato, gancho: v.gancho, fora: v.fora, venda: v.venda })}`);
            console.info(`[analyze] estrategista: ${vs.length} de ${pautaDeterministica.length + roteirosDeterministicos.length} vagas em ${(estrategia.r.ms / 1000).toFixed(1)}s (forma: ${vs.filter((v) => v.viral.tipo === "radar").length} do radar, ${vs.filter((v) => v.viral.tipo === "concorrente").length} de concorrente, ${vs.filter((v) => v.viral.tipo === "nenhum").length} sem; ${vs.filter((v) => v.formato === "fio").length} fio)`);
          } else if (estrategia) console.info(`[analyze] estrategista: sem estratégia (${estrategia.r.erro ?? "erro"}; segue a pauta de antes) em ${(estrategia.r.ms / 1000).toFixed(1)}s`);
          // Rodada 15: o plano de chamadas nas vagas (com estratégia ou sem); o aviso do estrategista vai ao founder.
          pautaSemPrincipios = aplicarPlano(pautaSemPrincipios, planoPauta);
          // Rodada 15B (Lente): o plano manda também na chamada do vídeo (o tipo que o plano mais pede).
          roteirosSemPrincipios = comPlanoNosRoteiros(roteirosSemPrincipios, planoPauta);
          // Rodada 19, Onda 2 (ALTERNANCIA=1): as regras do motor viram repertório. A vaga que o estrategista não decidiu (erro, prazo,
          // vaga omitida) fica sem regra do repertório, e não com todas. Sem a chave ou sem estrategista, as regras valem como sempre.
          if (alternanciaLigada() && estrategistaLigado && regrasDoMotor.length) {
            pautaSemPrincipios = comRepertorioPadrao(pautaSemPrincipios, regrasDoMotor);
            roteirosSemPrincipios = comRepertorioPadrao(roteirosSemPrincipios, regrasDoMotor);
            console.info(`[analyze] repertorio: ${[...pautaSemPrincipios, ...roteirosSemPrincipios.map((r) => ({ ...r, post_id: `v${r.indice + 1}` }))].filter((v) => v.regras_escolhidas !== undefined).map((v) => `${v.post_id} ${v.regras_escolhidas!.map((i) => i.slice(0, 8)).join("+") || "nenhuma"}`).join(", ") || "sem regra de repertório"}`);
          }
          for (const v of estrategia?.r.estrategia?.vagas.values() ?? []) if (v.chamada_aviso) avisos.push(`Sobre as chamadas: ${v.chamada_aviso}`);
          // Rodada 14: viral do próprio nicho que ficou de fora porque exige o que a conta não tem (foto do founder, de
          // cliente, antes e depois, print real) vira pedido ao founder nos avisos da pauta ("mande a foto X").
          if (viraisLote) for (const pedido of pedidosDeMaterial((viraisLote as ViraisDoLote).posts, opcoesDeOrigem(ctx, quantidade, pref.mockups, historicoDaPauta).material)) avisos.push(pedido);
          // Rodada 13: os roteiros sem Reels de origem também vão para o log (a auditoria conta).
          logSemOrigemDosRoteiros(roteirosSemPrincipios.map((r) => (r.origem ? { viral_origem: r.origem } : {})), "pauta");
          const comPrincipios = ctx.mapa_nicho
            ? principiosDoLote(pautaSemPrincipios, roteirosSemPrincipios, "instagram", {
                semente: id,
                nicho: ctx.mapa_nicho.nicho,
                consciencia: ctx.mapa_nicho.persona.nivel_consciencia,
                recentes: [...new Set(hist.postsAnteriores.map((x) => x.principio_aplicado).filter((x): x is string => !!x))],
              })
            : { posts: pautaSemPrincipios, roteiros: roteirosSemPrincipios };
          const pauta = comPrincipios.posts;
          pautaAtual = pauta;
          // Rodada 19 (item 7): por que cada post ficou sem viral de origem, uma linha por post (a amostra e a auditoria leem daqui).
          for (const p of pauta) if (!p.origem && p.sem_viral) console.info(`[analyze] sem_viral ${p.post_id}: ${p.sem_viral.etapa} (${p.sem_viral.funil.map((f) => `${f.passo}=${f.restam}`).join(" > ") || "sem funil"}) ${p.sem_viral.porque}`);
          // Rodada 13: o Reels de origem de cada roteiro, pelo id que o código põe na chamada dele.
          roteiroPorId = new Map(comPrincipios.roteiros.flatMap((r) => (r.origem ? [[idDoRoteiroDeOrigem(r.indice), origemDaPauta(r.origem)] as const] : [])));
          estrategiaPorRoteiro = new Map(comPrincipios.roteiros.flatMap((r) => (r.estrategia ? [[idDoRoteiroDeOrigem(r.indice), r.estrategia.assunto] as const] : [])));
          regrasPorRoteiro = new Map(comPrincipios.roteiros.flatMap((r) => (r.regras_escolhidas ? [[idDoRoteiroDeOrigem(r.indice), r.regras_escolhidas] as const] : [])));
          const emitir = op.aoVivo ? coordenarAoVivo(op.aoVivo, quantidade) : null;
          const prefixo = prompt;
          const aoVivo = op.aoVivo;
          // Checagem por post: cada post é checado sozinho assim que fica pronto (enquanto os outros ainda são escritos)
          // e sai na tela já checado, com o id da posição dele na pauta. O lote e os roteiros são checados no fim.
          const checados = new Map<number, PostGerado>();
          const postsChecados = (n: number) => {
            const lista = [...checados.entries()].sort(([a], [b]) => a - b).map(([, p]) => p);
            return lista.length === n ? lista : null;
          };
          paralelo = async () => {
            const r = await etapa("escrita e checagem dos posts", () => gerarLoteParalelo(llm, {
              sistema: sistemaMotor(),
              prefixo,
              pauta,
              sinal: op.sinal,
              aquecido: aquecimento,
              regras: regrasDoMotor,
              lembretes: lembretesDoPedido({ saude, juridico, conselho: ctx.conselho }),
              // Rodada 8: um vídeo por chamada, com a história reservada, e a duração escolhida pelo founder.
              ...(process.env.ROTEIROS_SEPARADOS !== "0" ? { roteiros: comPrincipios.roteiros } : {}),
              duracao: pref.duracao_video ?? null,
              // 3ª volta da R10 (tempo): a checagem com IA dos roteiros começa quando eles ficam prontos.
              aoRoteiros: (texto) => {
                if (op.sinal?.aborted) return;
                const lido = interpretar(texto);
                if ("saida" in lido) anteciparRoteiros(montar(lido.saida, lido.motor ?? null, llm.nome).roteiros);
              },
              // Enquanto escreve: o gancho e, quando o post fecha, o evento "capa" (a tela começa a pintar a capa).
              aoTextoDoPost: emitir ? (i) => criarOuvinteAoVivo({ ...configOuvinte, quantidade: 1, indiceInicial: i, emitir, soCapa: true }).receber : undefined,
              aoPost: async (indice, texto) => {
                if (op.sinal?.aborted) return; // a pessoa saiu: nada de checagem nova
                const lido = interpretar(texto);
                if (!("saida" in lido)) return;
                const um = await fechar(lido.saida, lido.motor ?? null, llm.nome, { soPost: indice });
                const post = um.posts[0];
                if (!post) return;
                // Rodada 15 (item 7): quanto as checagens mexeram na costura (palavras por frase, frases ligadas).
                const cru = lido.saida.posts[0];
                if (cru) console.info(linhaDaCostura(post.id, medirCostura(cru), medirCostura(post)));
                checados.set(indice, post);
                emitir?.({ tipo: "post", indice, post, previa: true, checado: true });
                console.info(`[analyze] post ${indice + 1} checado aos ${((Date.now() - inicioAnalise) / 1000).toFixed(1)}s`);
              },
              // Posts prontos antes do resto: a tela abre o painel com eles, e o resto chega no evento final.
              aoPostsProntos: aoVivo
                ? async (texto) => {
                    if (op.sinal?.aborted) return;
                    const lido = interpretar(texto);
                    if (!("saida" in lido)) return;
                    const lista = postsChecados(lido.saida.posts.length);
                    preliminar = await etapa("checagem do lote", () => fechar(lido.saida, lido.motor ?? null, llm.nome, lista ? { checados: lista } : undefined));
                    await registrarLote(preliminar);
                    aoVivo({ tipo: "posts_prontos", analise: preliminar, faltando: faltandoNoResto(pref) });
                    console.info(`[analyze] posts prontos em ${Math.round((Date.now() - inicio) / 1000)}s`);
                  }
                : undefined,
            }));
            console.info(`[analyze] lote em paralelo: ${r.postsOk} posts${r.postsFalhos ? `, ${r.postsFalhos} falharam` : ""} em ${Math.round((Date.now() - inicio) / 1000)}s`);
            checadosDoLote = postsChecados(r.postsOk);
            const textoDoLote = r.texto;
            gerarRoteirosDeNovo = async (n, evitar, usados = [], historias) => {
              // Revisão da R13: o roteiro refeito segue o Reels de origem que o roteiro tirado tinha (o que nenhum roteiro
              // atual usa); o código põe o id pela ordem da resposta, como na pauta.
              const livres = origensLivres(comPrincipios.roteiros, usados).slice(0, n);
              const txt = await llm.gerarComPrefixo!(sistemaMotor(), prefixo, pedidoDeRoteirosNovos(pauta, n, evitar, pref.duracao_video ?? null, livres, historias, { regras: regrasDoMotor, escolhidas: escolhidasDosRoteiros(comPrincipios.roteiros) }), { sinal: op.sinal, rotulo: "roteiros-de-novo" });
              const brutos = (extrairJson(txt) as { roteiros?: unknown } | null)?.roteiros;
              if (!Array.isArray(brutos) || !brutos.length) return [];
              // O id é sempre do código: o do modelo nunca casa com um Reels de origem por acaso.
              const novos = brutos.map((r, k) => (r && typeof r === "object" ? { ...(r as object), roteiro_id: livres[k] ? idDoRoteiroNovo(k) : `sem-origem-v${k + 1}` } : r));
              livres.forEach((c, k) => roteiroPorId?.set(idDoRoteiroNovo(k), origemDaPauta(c)));
              const lido = interpretar(JSON.stringify({ ...(JSON.parse(textoDoLote) as object), roteiros: novos }));
              const feitos = "saida" in lido ? (montar(lido.saida, lido.motor ?? null, llm.nome).roteiros ?? []) : [];
              logSemOrigemDosRoteiros(feitos, "roteiros de novo");
              return feitos;
            };
            return r.texto;
          };
        }
        interpretar = (txt) => {
          const bruto = saidaMotorSchema.safeParse(extrairJson(txt));
          if (!bruto.success) return { erro: erroZod(bruto.error.issues) };
          // Rodada 10: a rede de cada post é a do leitor da pauta (o modelo não troca).
          // Rodada 13: o viral de origem de cada post (o código monta o viral_origem; o modelo nunca escreve).
          const pautaPorPostId = pautaAtual
            ? new Map(pautaAtual.map((p) => [p.post_id, { rede: p.rede, leitor: p.leitor, tipo_pauta: p.tipo_pauta, ...(p.arquetipo ? { arquetipo: p.arquetipo } : {}), ...(p.forma ? { forma: p.forma } : {}), ...(p.fonte_ideia ? { fonte_ideia: p.fonte_ideia.tipo, ...(p.fonte_ideia.ref ? { fonte_ref: p.fonte_ideia.ref } : {}) } : {}), ...(p.regras_escolhidas ? { regras_usadas: p.regras_escolhidas } : {}), ...(p.falas?.length ? { falas_usadas: p.falas.map((f) => f.id) } : {}), pedir_kit: p.pedir_kit, ...(p.pode_lista ? { pode_lista: true } : {}), ...(p.fio ? { fio: true } : {}), ...(p.estrategia ? { estrategia_assunto: p.estrategia.assunto } : {}), ...(p.estrategia?.fio ? { fio_da_historia: p.estrategia.fio } : {}), ...(p.estrategia?.termos?.length ? { termos: p.estrategia.termos } : {}), ...(p.estrategia?.dor ? { dor: p.estrategia.dor } : {}), ...(p.estrategia?.personagens?.length ? { personagens: p.estrategia.personagens } : {}), ...(p.estrategia?.outra_historia ? { outra_historia: p.estrategia.outra_historia } : {}), ...(p.chamada ? { chamada_tipo: p.chamada } : {}), ...(p.chamada === "material_dm" && p.oferta_direct?.descricao ? { material_descricao: p.oferta_direct.descricao } : {}), ...(p.origem ? { origem: origemDaPauta(p.origem) } : p.sem_viral ? { sem_viral: p.sem_viral } : {}) }]))
            : undefined;
          const r = saidaParaAnaliseIA(bruto.data, { brand, palpite, quantidade, redes, preferencias: pref, padroes: contexto.map((c) => c.padrao), horariosComDado, pautaPorPostId, fotosReais, roteiroPorId, estrategiaPorRoteiro, regrasPorRoteiro, autor: autorDoFounder(ctx) });
          const v = analiseIASchema.safeParse(r.analise);
          if (!v.success) return { erro: erroZod(v.error.issues) };
          return { saida: v.data, motor: { ...r, analise: v.data } };
        };
      } else {
        const aprendido = aprendizadosLocais(calc);
        const preferencias = [
          textoPreferencias(resumirPreferencias(hist.decisoes, hist.resultados)),
          aprendido ? `O que os números dos posts publicados mostram:\n- ${[...aprendido.funcionou, ...aprendido.nao_funcionou].join("\n- ")}\n${aprendido.ajuste}` : "",
        ]
          .filter(Boolean)
          .join("\n\n");
        prompt = montarPrompt({ brand, palpite, padroes: contexto, quantidade, redes: redesAtivas(brand), preferencias });
        interpretar = (txt) => {
          const parsed = analiseIASchema.safeParse(extrairJson(txt));
          if (!parsed.success) return { erro: erroZod(parsed.error.issues) };
          return { saida: { ...parsed.data, posts: parsed.data.posts.slice(0, quantidade) } };
        };
      }
      let erroAnterior = "";
      // Segunda tentativa só se a primeira falhou rápido o bastante para a nova caber inteira nos 300 s da rota.
      // Falha de conexão (rede, servidor sobrecarregado) não é resposta ruim do modelo: espera e tenta de novo, até 3 vezes no total,
      // antes de desistir (R21). Nunca vira pauta sem IA em silêncio: ou volta a IA, ou a pessoa/harness recebe o erro claro.
      const esperasDaRede = esperasDeReconexaoMs();
      let falhasDeRede = 0;
      for (let tentativa = 0; tentativa < (falhasDeRede > 0 ? 3 : 2) && !saida && (tentativa === 0 || Date.now() - inicio < 290_000 - PRAZO_IA_MS); tentativa++) {
        if (tentativa > 0 && erroAnterior && ehFalhaDeConexao(erroAnterior)) {
          const espera = esperasDaRede[Math.min(tentativa, esperasDaRede.length) - 1] ?? 0;
          if (espera > 0) await new Promise((r) => setTimeout(r, espera));
        }
        // Nova tentativa escreve tudo de novo numa chamada: os posts checados na primeira não valem para ela.
        if (tentativa > 0) checadosDoLote = null;
        // Rodada 13: a chamada única não leva o viral de origem no pedido; nenhum post dela finge que nasceu de um.
        if (tentativa > 0 && pautaAtual) {
          pautaAtual = (pautaAtual as PautaPost[]).map(({ origem: _o, ...p }) => (void _o, p));
          roteiroPorId = undefined;
          estrategiaPorRoteiro = undefined;
          regrasPorRoteiro = undefined;
          console.info("[analyze] sem_viral_origem: nova tentativa em chamada única, sem viral de origem");
        }
        try {
          const promptAtual = erroAnterior ? `${prompt}\n\nA resposta anterior veio inválida (${erroAnterior}). Corrija e devolva só o JSON.` : prompt;
          // Primeira tentativa ao vivo, quando a tela pediu e o provedor transmite; a nova tentativa vai inteira.
          const txt =
            tentativa === 0 && paralelo
              ? await paralelo()
              : tentativa === 0 && ouvinte && llm.gerarEmStream
              ? await llm.gerarEmStream(sistema, promptAtual, ouvinte.receber, op.sinal)
              : await llm.gerar(sistema, promptAtual);
          const r = interpretar(txt);
          if ("saida" in r) {
            saida = r.saida;
            motor = r.motor ?? null;
            provedor = llm.nome;
          } else {
            erroAnterior = r.erro;
          }
        } catch (e) {
          if (op.sinal?.aborted) break; // a pessoa saiu: não paga outra tentativa
          erroAnterior = (e as Error).message.slice(0, 200);
          if (ehFalhaDeConexao(erroAnterior)) falhasDeRede++;
          if (/HTTP (401|403|429)/.test(erroAnterior)) break; // chave inválida ou sem cota: não adianta repetir
        }
      }
      if (!saida && !op.sinal?.aborted && exigeIa(op)) {
        // R21: com a IA configurada e exigida, falha de IA para aqui com o motivo, em vez de pauta feita sem IA.
        console.error("[analyze] IA falhou e a pauta exige IA:", pref?.contexto_empresa ? "contexto privado" : erroAnterior);
        throw new ErroDaPauta(MSG_IA_INDISPONIVEL, 503, "ia_indisponivel");
      }
      if (!saida) {
        console.error("[analyze] IA falhou:", pref?.contexto_empresa ? "Falha ao gerar com contexto privado" : erroAnterior);
        avisos.push("A IA não respondeu direito desta vez. Esta versão foi feita sem IA, a partir do seu site. Tente de novo em instantes para a versão completa.");
      }
    }
  }

  // A pessoa saiu (ou a tela descartou a pauta antecipada): nada de pauta sem IA, gravação, registro nem memória.
  if (op.sinal?.aborted) throw new Error("pauta abortada");

  if (!saida) {
    const contexto = await referenciasDoLote();
    // O que funcionou com o founder sobe na fila (padrões e posts); sem número informado, a ordem não muda.
    const nota = pontuacaoAprendida(calc);
    const padroes = ordenarPorAprendizado(
      contexto.map((c) => c.padrao),
      (p) => nota({ formato: p.formato, padrao_inspirador: p.id }),
    );
    if (pref) {
      // Revisão da R13: a pauta sem IA não nasce de viral; o log conta para a auditoria.
      console.info(`[analyze] sem_viral_origem: pauta sem IA (motor local), ${quantidade} posts sem viral de origem`);
      // Gera candidatos a mais para sobrar post depois dos filtros de formato e proibição.
      const bruto = analiseLocal(brand, palpite, padroes, Math.min(36, quantidade * 3), redesDoMotor(brand, pref));
      motor = filtrarLocal(bruto, pref, { quantidade, marca: nomeDoPerfil(brand), nota });
      saida = motor.analise;
    } else if (temAprendizado(calc)) {
      const bruto = analiseLocal(brand, palpite, padroes, Math.min(36, quantidade * 3), redesAtivas(brand));
      saida = { ...bruto, posts: ordenarPorAprendizado(bruto.posts, nota).slice(0, quantidade) };
    } else {
      saida = analiseLocal(brand, palpite, padroes, quantidade, redesAtivas(brand));
    }
    if (!llm) avisos.push("Esta versão foi feita sem IA, a partir do texto do seu site.");
  }

  // Atribuída dentro do paralelo: o TypeScript não enxerga a atribuição no callback.
  const prontos = preliminar as Analise | null;
  const checadosFinal = checadosDoLote as PostGerado[] | null;
  const analise = await etapa(prontos ? "checagem dos roteiros" : "checagens", () =>
    fechar(saida!, motor, provedor, prontos ? { postsProntos: prontos.posts } : provedor && checadosFinal ? { checados: checadosFinal } : undefined));
  // Avisos que só a versão com os posts prontos tinha (post que repete um já publicado) seguem na final.
  if (prontos) analise.avisos = [...new Set([...analise.avisos, ...prontos.avisos])];
  if (op.sinal?.aborted) throw new Error("pauta abortada");
  // Antecipada com conta: o que o registro do lote vai precisar quando o clique confirmar.
  if (op.antecipada && pref && op.aprendizado) analise.antecipada = { regras: aprendizado?.regras.length ?? 0, exemplos: aprendizado?.exemplos.length ?? 0 };
  try {
    // Só análises feitas pela IA entram no cache; as do motor local são baratas e podem melhorar depois.
    if (provedor) await store.salvarAnalise(analise, urlChave, op.email, quantidade);
    else await store.salvarAnalise(analise, `local:${urlChave}`, op.email, quantidade);
  } catch (e) {
    console.error("[analyze] não salvou:", (e as Error).message);
  }
  await registrarLote(analise);
  if (etapas.length) console.info(`[analyze] etapas: ${etapas.map((e) => `${e.nome} ${(e.ms / 1000).toFixed(1)}s US$${e.dolares.toFixed(4)}`).join(" | ")} | total ${((Date.now() - inicioAnalise) / 1000).toFixed(1)}s`);
  return analise;
}

export interface HistoricoMarca {
  decisoes: Decisao[];
  resultados: ResultadoPost[];
  postsAnteriores: PostGerado[];
  calendarioAnterior: CalendarioItem[];
}

/** Teto da reescrita de um post que reconta a história de outro: passou disso, o post vai para revisão. */
export const TETO_REESCRITA_HISTORIAS_MS = 12_000;

export const AVISO_HISTORIA_RECENTE = "Essa história já saiu numa das suas últimas pautas. Confira se o post traz algo novo antes de publicar.";

/** precisa_revisao sem nome técnico, só em português simples. */
function revisaoHumana<T extends { precisa_revisao?: string[]; dica_gravacao?: string }>(item: T): T {
  const r = item.precisa_revisao?.length ? { ...item, precisa_revisao: humanizarTudo(item.precisa_revisao) } : item;
  // A dica de gravação do roteiro também é lida pelo founder.
  return typeof r.dica_gravacao === "string" && r.dica_gravacao ? { ...r, dica_gravacao: humanizarCampos(r.dica_gravacao) } : r;
}

/** Decisões, números informados e as análises em que os posts nasceram (no máximo 5 leituras). Falha vira vazio. */
export async function historicoDaMarca(brand: BrandProfile): Promise<HistoricoMarca> {
  try {
    const [decisoes, resultados] = await Promise.all([store.listarDecisoes(brand.dominio), store.listarResultados(brand.dominio)]);
    const ids = [...new Set([...decisoes, ...resultados].map((d) => d.analise_id))].slice(-5);
    const analises = await Promise.all(ids.map((i) => store.buscarAnalise(i).catch(() => null)));
    return {
      decisoes: decisoes ?? [],
      resultados: resultados ?? [],
      postsAnteriores: analises.flatMap((a) => a?.posts ?? []),
      calendarioAnterior: analises.flatMap((a) => a?.calendario ?? []),
    };
  } catch {
    return { decisoes: [], resultados: [], postsAnteriores: [], calendarioAnterior: [] };
  }
}

/** O @ do founder chega como "@fulano", "fulano" ou link; o leitor do Instagram quer @ ou link. */
/** @ do founder: o digitado no onboarding e, na falta dele, o do perfil da conta. */
export function instagramDoFounder(pref: Preferencias | null | undefined): string {
  return pref?.founder?.instagram?.trim() || pref?.perfis?.founder?.instagram?.trim() || "";
}

function arrobaOuLink(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  if (!t || t.startsWith("@") || /instagram\.com/i.test(t)) return t;
  return "@" + t;
}

/** Monta o CONTEXTO do motor: histórico já lido, inspirações e concorrentes lidos em paralelo pelo fetch seguro. */
async function contextoDoMotor(
  brand: BrandProfile,
  pref: Preferencias,
  historico: HistoricoMarca,
  x: {
    /** O nicho das referências e provas (null: "outro" sem vizinho; o CONTEXTO fica com o nicho confirmado). */
    palpite: Nicho | null;
    quantidade: number;
    redes: Rede[];
    referencias: Awaited<ReturnType<typeof contextoViralDoNicho>>;
    padroesVideo?: PadraoVideo[];
    /** Leitura dos concorrentes já disparada em analisar (a mesma serve ao benchmark sem IA). */
    concorrenciaExtraida: Promise<Record<string, string>>;
    founderInstagram: PerfilInstagram | null;
    memoria: MemoriaMotor | null;
    aprendizado: AprendizadoMotor | null;
    midias: MidiaMotor[] | null;
    ficha?: FichaFounder | null;
  },
) {
  const [inspiracoesExtraidas, concorrenciaExtraida] = await Promise.all([extrairInspiracoes(pref.inspiracoes), x.concorrenciaExtraida]);
  return montarContexto(brand, pref, {
    ...(x.palpite ? { nicho: x.palpite } : {}),
    quantidade: x.quantidade,
    redes: x.redes,
    referencias: x.referencias,
    padroesVideo: x.padroesVideo,
    inspiracoesExtraidas,
    concorrenciaExtraida,
    founderInstagram: x.founderInstagram,
    memoria: x.memoria,
    aprendizado: x.aprendizado,
    midias: x.midias,
    ficha: x.ficha ?? null,
    // Rodada 19, Onda 2b (ALTERNANCIA=1): o escritor recebe o site e a memória com o corte do que o juiz da fidelidade lê.
    ...(alternanciaLigada() ? { alternancia: true } : {}),
    ...historico,
  });
}
