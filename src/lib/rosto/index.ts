// Fotos novas do founder criadas por IA a partir das fotos dele (Rodada 5, Frente B5). Regras da
// docs/rodada-5-rosto-do-founder.md:
//  - só com consentimento explícito, guardado com data e versão do texto, e revogável (revogar apaga as criadas não
//    aprovadas, marca as aprovadas "nao_usar", limpa as referências guardadas e para de gerar);
//  - referência só de foto enviada pela pessoa e marcada "Sou eu" (ou reconhecida como founder com confiança alta);
//    nunca foto do site/Instagram nem foto criada com IA;
//  - toda foto criada fica "pendente" até o founder aprovar; só a aprovada vira mídia da biblioteca (origem
//    "gerada_ia") e pode entrar num post;
//  - limites por hora e por mês por conta (ROSTO_LIMITE_HORA, ROSTO_LIMITE_MES) e fila global por minuto
//    (ROSTO_VAGAS_MINUTO, 5 na conta OpenAI de hoje), com o custo real de cada imagem registrado.
// Leitura pelo RLS com a sessão; escrita só pelas RPCs de service role da migração 202609300021, que revalidam o dono.
import { randomUUID } from "node:crypto";
import { debitarCreditos, estornarCreditos, type Debito } from "@/lib/creditos";
import { provedorConfigurado } from "@/lib/llm";
import { medirCusto } from "@/lib/llm/medidor";
import sharp from "sharp";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import {
  analisarMidias,
  caminhoDaMidia,
  caminhoDoRecorte,
  caminhoVisivel,
  emSegundoPlano,
  midiasDoMotor,
  supabaseMidiasRepository,
  type MidiaGuardada,
  type MidiasRepository,
} from "@/lib/midias";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { ESTILOS_ROSTO, MAX_ESTILOS_POR_PEDIDO, textoDoErroDaFoto, VARIACOES_POR_BASE, VERSAO_CONSENTIMENTO, type EstadoRosto, type Gerada } from "./estilos";
import { configRosto, ErroRosto, gerarComReferencias, jpegComMetadadoIA, type ConfigRosto, type ResultadoGeracao } from "./provedor";
import { ESTILO_VARIACAO, promptDoRosto } from "./prompt";
import { conferirComVisao, type ResultadoPortao } from "./portao";
import { AVISO_IDADE_FOTO, avisoDeIdadeDoEstilo, coberturaDasReferencias, estiloPedeAviso, faltaParaMelhorar, referenciasDoEstilo } from "./expressao";

export { configRosto } from "./provedor";

/** Referências por pedido: 3 fotos bastaram na comparação; mais não melhorou o rosto e encarece a entrada. */
export const MAX_REFERENCIAS = 3;
/** "Sou eu" antiga sem a leitura de expressão: reanalisada no máximo uma vez neste intervalo (a tela consulta a cada 4 s). */
const REANALISE_ROSTO_MS = 10 * 60_000;
/** "gerando" parado por mais que isso: o segundo plano morreu (servidor reiniciou). */
const GERANDO_MAXIMO_MS = 10 * 60_000;
/** Quanto a fila espera por uma vaga do provedor antes de desistir da foto. */
const ESPERA_MAXIMA_VAGA_MS = 4 * 60_000;
const SEGUNDOS_LINK = 3600;

export interface GeradaGuardada {
  id: string;
  estilo: string;
  base_midia_id: string | null;
  referencias: string[];
  prompt: string;
  estado: Gerada["estado"];
  erro: string | null;
  custo_usd: number | null;
  caminho: string | null;
  largura: number | null;
  altura: number | null;
  criado_em: string;
}

export interface ConsentimentoGuardado {
  versao: string;
  dado_em: string;
  revogado_em: string | null;
}

export interface NovaGerada {
  id: string;
  estilo: string;
  base_midia_id: string | null;
  referencias: string[];
  prompt: string;
  provedor: string;
  modelo: string;
  qualidade: string;
}

export type ResultadoCriar =
  | { status: "ok"; geradas: GeradaGuardada[] }
  | { status: "sem_consentimento" | "limite_hora" | "limite_mes" | "referencia_invalida" };

export interface CamposConclusao {
  estado: "pendente" | "erro";
  erro?: string;
  custo_usd?: number;
  segundos?: number;
  caminho?: string;
  largura?: number;
  altura?: number;
  bytes?: number;
  sha256?: string;
  dhash?: string;
}

export interface RostoRepository {
  consentimento(scope: Scope): Promise<ConsentimentoGuardado | null>;
  darConsentimento(scope: Scope, versao: string): Promise<ConsentimentoGuardado | null>;
  revogar(scope: Scope): Promise<{ caminhos: string[]; apagadas: number } | null>;
  listar(scope: Scope, limite: number): Promise<GeradaGuardada[]>;
  criar(scope: Scope, itens: NovaGerada[], limiteHora: number, limiteMes: number): Promise<ResultadoCriar | null>;
  concluir(scope: Scope, id: string, campos: CamposConclusao): Promise<GeradaGuardada | null>;
  decidir(scope: Scope, id: string, decisao: "aprovada" | "recusada"): Promise<{ gerada: GeradaGuardada; midiaCriada: boolean } | "estado_invalido" | null>;
  /** Devolve o caminho do arquivo (ou "" quando não havia arquivo), ou null quando não achou. */
  apagar(scope: Scope, id: string): Promise<string | null>;
  reservarVaga(scope: Scope, limite: number): Promise<boolean>;
}

export interface DependenciasRosto {
  midias: Pick<MidiasRepository, "listar" | "baixar" | "subir" | "remover" | "linksAssinados">;
  gerar: (entrada: { prompt: string; referencias: Buffer[] }, cfg: ConfigRosto) => Promise<ResultadoGeracao>;
  /** O provedor está ligado (tem chave). */
  provedorLigado: () => boolean;
  analisar: (scope: Scope, ids: string[]) => Promise<unknown>;
  segundoPlano: (nome: string, tarefa: () => Promise<unknown>) => void;
  config?: () => ConfigRosto;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
  /**
   * Créditos do piloto (Rodada 11): cada foto debita antes (referência foto:<id>) e a que falha é estornada. Sem isto
   * (testes antigos), não cobra.
   */
  creditos?: {
    debitar: (scope: Scope, referencia: string) => Promise<Debito>;
    estornar: (scope: Scope, referencia: string, motivo: string) => Promise<unknown>;
  };
  /**
   * Rodada 18: o portão de idade e parecença. Lê a foto nova contra as referências; a que falha é refeita uma vez e, na segunda falha, não
   * vai ao founder (erro "envelheceu" ou "nao_parecida" e o crédito volta). Sem isto (testes antigos, ROSTO_PORTAO=0), a foto vai como sempre.
   */
  conferir?: (nova: Buffer, referencias: Buffer[]) => Promise<ResultadoPortao>;
}

/** Quantas vezes a foto é gerada até passar no portão: a primeira e uma refeita. */
const TENTATIVAS_DO_PORTAO = 2;

/**
 * Fotos que podem servir de referência: enviadas pela pessoa, "Sou eu" (ou founder com confiança alta), sem "não usar".
 * R17 (decisão do Bruno, 07/10): a foto do Instagram dela também, mas só depois que ela mesma confirmou ("Sou eu"): sem a
 * confirmação, no perfil há clientes, equipe e amigos. Foto do site e foto criada com IA nunca.
 */
export function referenciasElegiveis(midias: MidiaGuardada[]): MidiaGuardada[] {
  return midias
    .filter((m) => m.marcacao !== "nao_usar" && (
      (m.origem === "upload" && (m.marcacao === "founder" || (m.status === "analisada" && m.analise?.pessoas === "founder")))
      || (m.origem === "instagram" && m.marcacao === "founder")))
    .sort((a, b) => Number(b.marcacao === "founder") - Number(a.marcacao === "founder") || (b.analise?.qualidade ?? 0) - (a.analise?.qualidade ?? 0));
}

/** Início do mês corrente em Brasília (o mesmo corte da RPC). */
export function inicioDoMes(agora: number): number {
  const d = new Date(agora - 3 * 3600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + 3 * 3600_000;
}

export function createRostoService(repository: RostoRepository, deps: DependenciasRosto) {
  const agora = deps.agora ?? Date.now;
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const config = deps.config ?? (() => configRosto());
  /** Quando cada "Sou eu" antiga foi mandada reanalisar (expressão e ângulo), para não repetir a cada consulta. */
  const reanalisadas = new Map<string, number>();

  /**
   * Rodada 10: "Sou eu" analisada antes da leitura de expressão e ângulo vai para a reanálise (a mesma análise de
   * visão de sempre, uma vez), para liberar os estilos sérios e de perfil quando a foto for neutra ou de lado.
   */
  function reanalisarSemExpressao(scope: Scope, elegiveis: MidiaGuardada[]): void {
    const antigas = elegiveis.filter(
      (m) => m.status === "analisada" && m.analise && m.analise.leitura_rosto !== 1 && agora() - (reanalisadas.get(m.id) ?? -Infinity) > REANALISE_ROSTO_MS,
    );
    if (!antigas.length) return;
    for (const m of antigas) reanalisadas.set(m.id, agora());
    deps.segundoPlano("expressão das fotos Sou eu", () => deps.analisar(scope, antigas.map((m) => m.id)));
  }

  async function paraTela(scope: Scope, geradas: GeradaGuardada[]): Promise<Gerada[]> {
    const comArquivo = geradas.filter((g) => g.caminho && (g.estado === "pendente" || g.estado === "aprovada"));
    // Rodada 10: a foto original (a primeira referência) vai junto, para a tela mostrar a criada lado a lado com ela.
    const midiasDasReferencias = comArquivo.some((g) => g.referencias.length) ? await deps.midias.listar(scope, 200).catch(() => [] as MidiaGuardada[]) : [];
    const caminhoDaMidia = new Map(midiasDasReferencias.map((m) => [m.id, m.caminho]));
    const referenciasDe = (g: GeradaGuardada) => g.referencias.flatMap((id) => midiasDasReferencias.find((m) => m.id === id) ?? []);
    // Rodada 18: a foto criada de um estilo sério ou de perfil sem referência séria ou de lado leva o aviso de idade para a hora de aprovar.
    const avisoDaFoto = (g: GeradaGuardada): string | undefined => {
      const estilo = ESTILOS_ROSTO.find((e) => e.id === g.estilo);
      const refs = referenciasDe(g);
      return estilo && refs.length && estiloPedeAviso(estilo, coberturaDasReferencias(refs)) ? AVISO_IDADE_FOTO : undefined;
    };
    const original = (g: GeradaGuardada) => (g.referencias[0] ? caminhoDaMidia.get(g.referencias[0]) ?? null : null);
    const caminhos = [...new Set([...comArquivo.map((g) => g.caminho!), ...comArquivo.flatMap((g) => original(g) ?? [])])];
    const links = caminhos.length
      ? await deps.midias.linksAssinados(scope, caminhos, SEGUNDOS_LINK).catch(() => new Map<string, string>())
      : new Map<string, string>();
    return geradas.map((g) => ({
      id: g.id,
      url: (g.caminho && links.get(g.caminho)) || "",
      referencia_url: (comArquivo.includes(g) && links.get(original(g) ?? "")) || null,
      estilo: g.estilo,
      estado: g.estado,
      erro: g.erro,
      ...(g.erro ? { erro_texto: textoDoErroDaFoto(g.erro)! } : {}),
      base_midia_id: g.base_midia_id,
      ...(avisoDaFoto(g) ? { aviso: avisoDaFoto(g)! } : {}),
      largura: g.largura ?? 1024,
      altura: g.altura ?? 1536,
      criado_em: g.criado_em,
    }));
  }

  /** Espera uma vaga do minuto no provedor (fila global). false: desistiu depois de ESPERA_MAXIMA_VAGA_MS. */
  async function vaga(scope: Scope, cfg: ConfigRosto): Promise<boolean> {
    const limite = agora() + ESPERA_MAXIMA_VAGA_MS;
    while (agora() < limite) {
      if (await repository.reservarVaga(scope, cfg.vagasPorMinuto).catch(() => false)) return true;
      // Espera o próximo minuto, com um pouco de folga espalhada para as contas não baterem juntas.
      await esperar(60_000 - (agora() % 60_000) + Math.floor(Math.random() * 2000));
    }
    return false;
  }

  /** Segundo plano: baixa as referências, gera cada foto na sua vaga, guarda (sem metadado de IA no arquivo, decisão do Bruno; ROTULAR_ARQUIVO_COMO_IA em provedor.ts) e registra o custo. */
  async function processar(scope: Scope, geradas: GeradaGuardada[]): Promise<void> {
    const cfg = config();
    const midias = new Map((await deps.midias.listar(scope, 200)).map((m) => [m.id, m]));
    const cache = new Map<string, Promise<Buffer | null>>();
    const referencia = (id: string) => {
      if (!cache.has(id)) {
        const m = midias.get(id);
        cache.set(id, m
          ? deps.midias.baixar(scope, caminhoVisivel(m))
            .then((b) => sharp(b).rotate().resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer())
            .catch(() => null)
          : Promise.resolve(null));
      }
      return cache.get(id)!;
    };
    await Promise.all(geradas.map(async (g) => {
      let gasto = 0;
      const erro = async (codigo: string) => {
        await repository.concluir(scope, g.id, { estado: "erro", erro: codigo, ...(gasto ? { custo_usd: Math.round(gasto * 10_000) / 10_000 } : {}) }).catch(() => null);
        await deps.creditos?.estornar(scope, `foto:${g.id}`, `foto não criada: ${codigo}`).catch(() => null);
      };
      try {
        const refs = (await Promise.all(g.referencias.map(referencia))).filter((b): b is Buffer => !!b);
        if (!refs.length) return void (await erro("sem_referencia"));
        let r: ResultadoGeracao | null = null;
        let segundos = 0;
        let motivo: "idade" | "parecenca" | null = null;
        for (let tentativa = 0; tentativa < TENTATIVAS_DO_PORTAO; tentativa++) {
          if (!(await vaga(scope, cfg))) return void (await erro("fila_cheia"));
          const feita = await deps.gerar({ prompt: g.prompt, referencias: refs }, cfg);
          gasto += feita.custo_usd;
          segundos += feita.segundos;
          const c = deps.conferir ? await deps.conferir(feita.bytes, refs).catch(() => null) : null;
          gasto += c?.dolares ?? 0;
          if (!c || c.veredito.ok) {
            r = feita;
            break;
          }
          motivo = c.veredito.motivo;
          console.info(`[rosto] portão: foto refeita por ${motivo} (tentativa ${tentativa + 1} de ${TENTATIVAS_DO_PORTAO})`);
        }
        if (!r) return void (await erro(motivo === "idade" ? "envelheceu" : "nao_parecida"));
        const final = await jpegComMetadadoIA(r.bytes);
        const caminho = caminhoDaMidia(scope.workspaceId, g.id);
        await deps.midias.subir(scope, caminho, final.bytes, true);
        await repository.concluir(scope, g.id, {
          estado: "pendente", caminho, largura: final.largura, altura: final.altura, bytes: final.bytes.byteLength,
          sha256: final.sha256, dhash: final.dhash, custo_usd: Math.round(gasto * 10_000) / 10_000, segundos: Math.round(segundos * 10) / 10,
        });
      } catch (e) {
        console.error(`[rosto] geração falhou ${e instanceof ErroRosto ? e.codigo : e instanceof Error ? e.name : "erro"}`);
        await erro(e instanceof ErroRosto ? e.codigo : "falhou");
      }
    }));
  }

  return {
    /** Consentimento, referências, limites e as fotos criadas (as "gerando" paradas há muito viram erro "interrompida"). */
    async estado(scope: Scope): Promise<EstadoRosto> {
      validScope(scope);
      const cfg = config();
      const [c, geradas, midias] = await Promise.all([repository.consentimento(scope), repository.listar(scope, 200), deps.midias.listar(scope, 200)]);
      const paradas = geradas.filter((g) => g.estado === "gerando" && agora() - Date.parse(g.criado_em) > GERANDO_MAXIMO_MS);
      for (const g of paradas) {
        await repository.concluir(scope, g.id, { estado: "erro", erro: "interrompida" }).catch(() => null);
        Object.assign(g, { estado: "erro", erro: "interrompida" });
      }
      const mes = inicioDoMes(agora());
      const valendo = !!c && !c.revogado_em;
      const elegiveis = referenciasElegiveis(midias);
      if (valendo) reanalisarSemExpressao(scope, elegiveis);
      const cobertura = coberturaDasReferencias(elegiveis);
      return {
        consentimento: { dado: valendo, em: valendo ? c!.dado_em : null, versao: valendo ? c!.versao : null },
        preparo: null,
        referencias: elegiveis.length,
        estilos_liberados: ESTILOS_ROSTO.map((e) => e.id),
        avisos_de_estilo: Object.fromEntries(ESTILOS_ROSTO.flatMap((e) => { const a = avisoDeIdadeDoEstilo(e, cobertura); return a ? [[e.id, a]] : []; })),
        falta_para_liberar: faltaParaMelhorar(cobertura),
        limites: {
          por_hora: cfg.limiteHora, por_mes: cfg.limiteMes,
          usados_mes: geradas.filter((g) => g.estado !== "erro" && Date.parse(g.criado_em) >= mes).length,
        },
        geradas: await paraTela(scope, geradas),
      };
    },

    /** Consentimento com a versão do texto que a tela mostrou (tem de ser a atual). */
    async consentir(scope: Scope, versao: string): Promise<EstadoRosto["consentimento"]> {
      validScope(scope);
      if (versao !== VERSAO_CONSENTIMENTO) throw new WorkspaceError(409, "versao_desatualizada", "O texto de autorização mudou. Recarregue a página e leia de novo.");
      const c = await repository.darConsentimento(scope, versao);
      if (!c) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      return { dado: true, em: c.dado_em, versao: c.versao };
    },

    /**
     * Revoga: para de gerar, apaga as criadas não aprovadas (e os arquivos), limpa as referências guardadas e marca as
     * aprovadas (mídias "gerada_ia") como "nao_usar": ficam na biblioteca para a pessoa apagar, mas saem dos posts.
     */
    async revogar(scope: Scope): Promise<{ ok: true; apagadas: number }> {
      validScope(scope);
      const r = await repository.revogar(scope);
      if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      const caminhos = r.caminhos.flatMap((c) => [c, caminhoDoRecorte(c)]);
      if (caminhos.length) await deps.midias.remover(scope, caminhos).catch((e: unknown) => console.error(`[rosto] arquivos não apagados ${e instanceof Error ? e.name : "erro"}`));
      return { ok: true, apagadas: r.apagadas };
    },

    /**
     * Pede fotos novas: um estilo por foto (até 4), ou, só com a foto base, VARIACOES_POR_BASE variações dela. Sem
     * consentimento, 403; sem foto "Sou eu" que sirva de referência (ou base que não é dela), 409; acima dos limites,
     * 429. Responde na hora com as fotos "gerando"; a geração segue em segundo plano, na fila de vagas do provedor.
     */
    async gerar(scope: Scope, pedido: { estilos: string[]; base_midia_id?: string | null }): Promise<Gerada[]> {
      validScope(scope);
      const c = await repository.consentimento(scope);
      if (!c || c.revogado_em) throw new WorkspaceError(403, "sem_consentimento", "Autorize antes de criar fotos com IA.");
      if (!deps.provedorLigado()) throw new WorkspaceError(503, "rosto_indisponivel", "A criação de fotos com IA não está ligada agora.");
      const estilos = [...new Set(pedido.estilos)];
      if (estilos.length > MAX_ESTILOS_POR_PEDIDO || estilos.some((e) => !ESTILOS_ROSTO.some((x) => x.id === e)))
        throw new WorkspaceError(400, "estilo_invalido", `Escolha até ${MAX_ESTILOS_POR_PEDIDO} estilos da lista.`);
      const base = pedido.base_midia_id ?? null;
      if (!estilos.length && !base) throw new WorkspaceError(400, "estilo_invalido", "Escolha ao menos um estilo.");
      const elegiveis = referenciasElegiveis(await deps.midias.listar(scope, 200));
      if (!elegiveis.length) throw new WorkspaceError(409, "sem_referencia", "Marque ao menos uma foto sua como Sou eu para servir de referência.");
      if (base && !elegiveis.some((m) => m.id === base))
        throw new WorkspaceError(409, "sem_referencia", "Essa foto não serve de base: use uma foto sua marcada como Sou eu.");
      // Rodada 10 bloqueava o estilo sério ou de perfil sem uma "Sou eu" sem sorrir ou de lado (o rosto saía mais velho). Rodada 18
      // (decisão do Bruno, 07/10): gera assim mesmo; a tela avisa na escolha (avisos_de_estilo) e na aprovação (Gerada.aviso).
      // A base vai primeiro (o prompt da variação fala da primeira referência); no estilo pronto, as "Sou eu" de
      // expressão e ângulo mais parecidos com ele.
      const referenciasDe = (estilo: string) =>
        base ? [...new Set([base, ...elegiveis.map((m) => m.id)])].slice(0, MAX_REFERENCIAS) : referenciasDoEstilo(elegiveis, estilo, MAX_REFERENCIAS);
      const cfg = config();
      const pedidos = estilos.length ? estilos : Array.from({ length: VARIACOES_POR_BASE }, () => ESTILO_VARIACAO);
      // Rodada 10: cada foto sai com uma roupa do guarda-roupa, e a rotação segue de um pedido para o outro (conta as
      // já criadas), para não repetir a roupa até dar a volta.
      const jaCriadas = (await repository.listar(scope, 200).catch(() => [])).length;
      const itens: NovaGerada[] = pedidos.map((estilo, k) => ({
        id: randomUUID(), estilo, base_midia_id: base, referencias: referenciasDe(estilo), prompt: promptDoRosto(estilo, jaCriadas + k)!,
        provedor: cfg.provedor, modelo: cfg.modelo, qualidade: cfg.qualidade,
      }));
      // Créditos: todas as fotos do pedido ou nenhuma (sem crédito para todas, as já debitadas voltam).
      const cobradas: string[] = [];
      const devolver = (motivo: string) => Promise.all(cobradas.map((ref) => deps.creditos!.estornar(scope, ref, motivo).catch(() => null)));
      if (deps.creditos) {
        try {
          for (const i of itens) {
            const d = await deps.creditos.debitar(scope, `foto:${i.id}`);
            if (d.cobrado) cobradas.push(d.referencia);
          }
        } catch (e) {
          await devolver("pedido sem crédito para todas as fotos");
          throw e;
        }
      }
      const r = await repository.criar(scope, itens, cfg.limiteHora, cfg.limiteMes).catch(async (e: unknown) => {
        await devolver("fotos não criadas");
        throw e;
      });
      if (r?.status !== "ok") await devolver("fotos não criadas");
      if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      if (r.status === "sem_consentimento") throw new WorkspaceError(403, "sem_consentimento", "Autorize antes de criar fotos com IA.");
      if (r.status === "referencia_invalida") throw new WorkspaceError(409, "sem_referencia", "Marque ao menos uma foto sua como Sou eu para servir de referência.");
      if (r.status !== "ok")
        throw new WorkspaceError(429, r.status, r.status === "limite_hora" ? "Você chegou ao limite de fotos criadas nesta hora." : "Você chegou ao limite de fotos criadas neste mês.");
      deps.segundoPlano("geração do rosto", () => processar(scope, r.geradas));
      return paraTela(scope, r.geradas);
    },

    /** Aprovar vira mídia da biblioteca (e é analisada); recusar apaga o arquivo e tira da biblioteca. */
    async decidir(scope: Scope, id: string, decisao: "aprovada" | "recusada"): Promise<Gerada> {
      validScope(scope);
      const r = z.uuid().safeParse(id).success ? await repository.decidir(scope, id, decisao) : null;
      if (!r) throw new WorkspaceError(404, "not_found", "Essa foto não existe mais.");
      if (r === "estado_invalido") throw new WorkspaceError(409, "estado_invalido", "Essa foto ainda não está pronta ou já foi recusada.");
      if (decisao === "aprovada" && r.midiaCriada) deps.segundoPlano("análise da foto aprovada", () => deps.analisar(scope, [id]));
      if (decisao === "recusada" && r.gerada.caminho)
        await deps.midias.remover(scope, [r.gerada.caminho, caminhoDoRecorte(r.gerada.caminho)]).catch(() => undefined);
      return (await paraTela(scope, [r.gerada]))[0];
    },

    async apagar(scope: Scope, id: string): Promise<void> {
      validScope(scope);
      const caminho = z.uuid().safeParse(id).success ? await repository.apagar(scope, id) : null;
      if (caminho === null) throw new WorkspaceError(404, "not_found", "Essa foto não existe mais.");
      if (caminho) await deps.midias.remover(scope, [caminho, caminhoDoRecorte(caminho)]).catch(() => undefined);
    },

    /** R17: o aceite está valendo agora (dado e não revogado). Foto de IA só entra em post, na arte e no pool com ele. */
    async consentimentoAtivo(scope: Scope): Promise<boolean> {
      validScope(scope);
      const c = await repository.consentimento(scope);
      return !!c && !c.revogado_em;
    },

    /** Para o motor: pode oferecer criar foto com IA (consentimento valendo e referência "Sou eu"). */
    async liberado(scope: Scope): Promise<boolean> {
      validScope(scope);
      const [c, midias] = await Promise.all([repository.consentimento(scope), deps.midias.listar(scope, 200)]);
      return !!c && !c.revogado_em && referenciasElegiveis(midias).length > 0;
    },

    /** Processa (testes). */
    processar,
  };
}

// ---------- Repositório Supabase ----------

const linhaSchema = z.object({
  id: z.uuid(),
  workspace_id: z.uuid(),
  estilo: z.string(),
  base_midia_id: z.uuid().nullable(),
  referencias: z.array(z.uuid()),
  prompt: z.string(),
  estado: z.enum(["gerando", "pendente", "aprovada", "recusada", "erro"]),
  erro: z.string().nullable(),
  custo_usd: z.coerce.number().nullable(),
  caminho: z.string().nullable(),
  largura: z.number().int().nullable(),
  altura: z.number().int().nullable(),
  criado_em: z.string(),
});

export function geradaDaLinha(data: unknown, scope: Scope): GeradaGuardada {
  const r = linhaSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId) unavailable();
  if (r.data.caminho && !r.data.caminho.startsWith(`midias/${scope.workspaceId}/`)) unavailable();
  const { workspace_id: _ws, ...g } = r.data;
  void _ws;
  return g;
}

const consentimentoSchema = z.object({ workspace_id: z.uuid(), versao: z.string(), dado_em: z.string(), revogado_em: z.string().nullable() });
function consentimentoDaLinha(data: unknown, scope: Scope): ConsentimentoGuardado {
  const r = consentimentoSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId) unavailable();
  return { versao: r.data.versao, dado_em: r.data.dado_em, revogado_em: r.data.revogado_em };
}

const COLUNAS = "id, workspace_id, estilo, base_midia_id, referencias, prompt, estado, erro, custo_usd, caminho, largura, altura, criado_em";

async function rpc(scope: Scope, nome: string, args: Record<string, unknown>) {
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc(nome, { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, ...args });
  if (error) unavailable();
  return data as unknown;
}

const comStatus = (d: unknown) => (d && typeof d === "object" ? (d as Record<string, unknown>) : unavailable());

export const supabaseRostoRepository: RostoRepository = {
  async consentimento(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("rosto_consentimentos").select("workspace_id, versao, dado_em, revogado_em").eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    return data ? consentimentoDaLinha(data, scope) : null;
  },
  async darConsentimento(scope, versao) {
    const r = comStatus(await rpc(scope, "dar_consentimento_rosto", { p_versao: versao }));
    if (r.status === "missing") return null;
    if (r.status !== "ok") unavailable();
    return consentimentoDaLinha(r.consentimento, scope);
  },
  async revogar(scope) {
    const r = comStatus(await rpc(scope, "revogar_consentimento_rosto", {}));
    if (r.status === "missing") return null;
    if (r.status !== "ok" || !Array.isArray(r.caminhos) || !Number.isSafeInteger(r.apagadas)) unavailable();
    return { caminhos: (r.caminhos as unknown[]).filter((c): c is string => typeof c === "string" && c.startsWith(`midias/${scope.workspaceId}/`)), apagadas: r.apagadas as number };
  },
  async listar(scope, limite) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("rosto_geradas").select(COLUNAS).eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.map((l) => geradaDaLinha(l, scope));
  },
  async criar(scope, itens, limiteHora, limiteMes) {
    const r = comStatus(await rpc(scope, "criar_rosto_geradas", { p_itens: itens, p_limite_hora: limiteHora, p_limite_mes: limiteMes }));
    if (r.status === "missing") return null;
    if (r.status === "sem_consentimento" || r.status === "limite_hora" || r.status === "limite_mes" || r.status === "referencia_invalida") return { status: r.status };
    if (r.status !== "ok" || !Array.isArray(r.geradas)) unavailable();
    return { status: "ok", geradas: r.geradas.map((g) => geradaDaLinha(g, scope)) };
  },
  async concluir(scope, id, campos) {
    const r = comStatus(await rpc(scope, "concluir_rosto_gerada", { p_id: id, p_campos: campos }));
    if (r.status === "missing") return null;
    if (r.status !== "ok") unavailable();
    return geradaDaLinha(r.gerada, scope);
  },
  async decidir(scope, id, decisao) {
    const r = comStatus(await rpc(scope, "decidir_rosto_gerada", { p_id: id, p_decisao: decisao }));
    if (r.status === "missing") return null;
    if (r.status === "estado_invalido") return "estado_invalido";
    if (r.status !== "ok") unavailable();
    return { gerada: geradaDaLinha(r.gerada, scope), midiaCriada: r.midia_criada === true };
  },
  async apagar(scope, id) {
    const r = comStatus(await rpc(scope, "apagar_rosto_gerada", { p_id: id }));
    if (r.status === "missing") return null;
    if (r.status !== "ok") unavailable();
    return typeof r.caminho === "string" && r.caminho.startsWith(`midias/${scope.workspaceId}/`) ? r.caminho : "";
  },
  async reservarVaga(scope, limite) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("reservar_vaga_imagem", { p_limite: limite });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
};

/**
 * Rodada 18: o portão de idade e parecença de produção. Lê a foto nova contra as referências e mede o que a leitura custou. O nível é o
 * "posts" (Sonnet), não o "rapido" (Haiku): na calibração com 16 fotos e o revisor cego, o Sonnet concordou em 15 (US$ 0,006 por foto) e
 * pegou as duas fotos com óculos inventados e rosto bem mais velho; o Haiku, em 13, deixou as duas passarem. ROSTO_PORTAO=0 desliga (sem
 * variável nova na Vercel: sem ela, o portão está ligado).
 */
export async function conferirFotoDeProducao(nova: Buffer, referencias: Buffer[], llm: Parameters<typeof conferirComVisao>[2] = provedorConfigurado("posts")): Promise<ResultadoPortao> {
  if ((process.env.ROSTO_PORTAO ?? "").trim() === "0") return { veredito: { ok: true }, lido: false };
  const menor = (b: Buffer) => sharp(b).resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  const [n, ...rs] = await Promise.all([nova, ...referencias].map(menor));
  const { valor, dolares } = await medirCusto(() => conferirComVisao(n, rs, llm));
  return { ...valor, dolares };
}

const service = createRostoService(supabaseRostoRepository, {
  midias: supabaseMidiasRepository,
  gerar: (entrada, cfg) => gerarComReferencias(entrada, cfg),
  provedorLigado: () => !!process.env.OPENAI_API_KEY,
  analisar: (scope, ids) => analisarMidias(scope, ids),
  segundoPlano: emSegundoPlano,
  conferir: (nova, referencias) => conferirFotoDeProducao(nova, referencias),
  creditos: {
    debitar: (scope, referencia) => debitarCreditos(scope, "foto_founder_ia", { referencia }),
    estornar: (scope, referencia, motivo) => estornarCreditos(scope, referencia, motivo),
  },
});

export const estadoDoRosto = service.estado.bind(service);
export const consentirRosto = service.consentir.bind(service);
export const revogarRosto = service.revogar.bind(service);
export const gerarRosto = service.gerar.bind(service);
export const decidirRosto = service.decidir.bind(service);
export const apagarRosto = service.apagar.bind(service);
export const rostoLiberado = service.liberado.bind(service);
export const consentimentoDoRosto = service.consentimentoAtivo.bind(service);

/**
 * Ponte da conta para o motor com as fotos e o rosto: as mídias de sempre e, junto, se o motor pode oferecer criar
 * foto com IA (não gera sozinho, por causa do custo).
 */
export function midiasERostoDoMotor(scope: Scope) {
  const base = midiasDoMotor(scope);
  return {
    ...base,
    carregar: async () => {
      const [m, liberado, consentimento] = await Promise.all([base.carregar(), rostoLiberado(scope).catch(() => false), consentimentoDoRosto(scope).catch(() => false)]);
      return { ...m, rosto: { liberado, consentimento } };
    },
  };
}
