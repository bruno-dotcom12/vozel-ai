// Publicar pela Zernio (Rodada 5, parte 1): conectar o LinkedIn pessoal e o Instagram profissional da empresa, checar,
// publicar agora ou agendar, acompanhar o estado (webhook e consulta), tentar de novo e cancelar. O banco (migração
// 202609300040) guarda só ids: o perfil da Zernio do workspace, a conta conectada de cada rede e as publicações.
// Leitura pelo RLS com a sessão; escrita só por RPC de service role que revalida o dono.
import { z } from "zod";
import { comFotosDasLaminas } from "@/lib/imagem/chave-lamina";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { aplicarFidelidadeGuardada, fidelidadeBloqueanteLigada, hashDasFontesFieis, motivoDoBloqueioFiel, type EstadoFidelidadePublicacao } from "@/lib/qualidade/fidelidade-bloqueante";
import { legendaComPalavra } from "@/lib/motor/chamada-material";
import type { Scope } from "@/lib/assinatura/contrato";
import type { Cena } from "@/lib/editor/cena";
import { store } from "@/lib/store";
import type { Analise, PostGerado } from "@/lib/types";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { cenaParaPublicar, imagensDaCena, laminasDaCena, textosAlternativos, tamanhoDaPeca, type ImagemPronta, type PersonalizacaoDaArte } from "./imagens";
import {
  checarPublicacao, ehVideo, estadoDoPost, FUSO, hashDoTexto, horaLocal, itensRevisaoQueBloqueiam, legendaDaRede, LIMITE_LEGENDA, MOTIVO_DA_FALHA, NOME_DA_REDE, postFinal,
  sugerirHorarioComFonte, type EdicaoDoPost, type EstadoLido, type EstadoPublicacao, type HorarioPreferido,
} from "./regras";
import * as zernioApi from "./zernio";
import { ErroZernio, zernioDisponivel, type RedeZernio } from "./zernio";

export { zernioDisponivel } from "./zernio";
export type { ProblemaPublicacao } from "./regras";

export const redeSchema = z.enum(["linkedin", "instagram"]);
/**
 * Rodada 8 (A1): o papel da conta no workspace. "empresa": o Instagram ou a página da empresa. "pessoal": o perfil do
 * founder como conta de autoridade (Instagram Creator ou LinkedIn pessoal). Uma conta por rede e por papel.
 */
export const papelSchema = z.enum(["empresa", "pessoal"]);
export type PapelDaConta = z.infer<typeof papelSchema>;
/** O papel de cada rede antes da Rodada 8 (e o padrão ao conectar sem dizer). */
export const PAPEL_PADRAO: Record<RedeZernio, PapelDaConta> = { linkedin: "pessoal", instagram: "empresa" };

export interface RedeConectada {
  id: string;
  rede: RedeZernio;
  /** Rodada 8: empresa ou pessoal (perfil do founder). */
  papel: PapelDaConta;
  /** Rodada 8: "reconectar" quando a Zernio avisou que a conta parou (token vencido ou revogado). */
  situacao: "ativa" | "reconectar";
  situacao_motivo: string | null;
  conta_id: string;
  nome: string | null;
  usuario: string | null;
  foto: string | null;
  conectado_em: string;
}

/**
 * A conta para onde a peça vai: a escolhida (id da linha em redes_conectadas, que tem de ser da rede) ou, sem escolha,
 * a padrão da rede (Instagram: a da empresa; LinkedIn: a pessoal; senão a outra). null: nenhuma conta da rede.
 * Lança 404 conta_invalida quando a escolhida não existe ou é de outra rede.
 */
export function contaParaPublicar(redes: RedeConectada[], rede: RedeZernio, escolhida?: string | null): RedeConectada | null {
  if (escolhida) {
    const c = redes.find((r) => r.id === escolhida);
    if (!c || c.rede !== rede) throw new ErroPublicacao(404, "conta_invalida", "Essa conta não está conectada. Escolha outra em Suas redes.");
    return c;
  }
  const daRede = redes.filter((r) => r.rede === rede);
  return daRede.find((r) => r.papel === PAPEL_PADRAO[rede]) ?? daRede[0] ?? null;
}

export interface Publicacao {
  id: string;
  analise_id: string;
  post_id: string;
  rede: RedeZernio;
  conta_id: string;
  zernio_post_id: string | null;
  estado: EstadoPublicacao;
  agendado_para: string | null;
  publicado_em: string | null;
  link: string | null;
  motivo: string | null;
  tentativas: number;
  atualizado_em: string;
  criado_em?: string;
  /** Legenda do Reels guardado até a véspera (migração 202610010073); post de imagem: null. */
  legenda?: string | null;
}

/** Erro de publicar com campos extras para a tela (a lista de problemas da checagem, o motivo da rede). */
export class ErroPublicacao extends WorkspaceError {
  constructor(status: number, code: string, mensagem: string, readonly extra: Record<string, unknown> = {}) {
    super(status, code, mensagem);
  }
}

export interface PublicacaoRepository {
  perfil(scope: Scope): Promise<string | null>;
  salvarPerfil(scope: Scope, perfilId: string): Promise<string | null>;
  redes(scope: Scope): Promise<RedeConectada[]>;
  salvarRede(scope: Scope, rede: RedeZernio, conta: { id: string; nome: string | null; usuario: string | null; foto: string | null }, papel?: PapelDaConta): Promise<RedeConectada | null>;
  apagarRede(scope: Scope, id: string): Promise<string | null>;
  /** A pauta é deste workspace (lotes_gerados). */
  temPauta(scope: Scope, analiseId: string): Promise<boolean>;
  analise(analiseId: string): Promise<Analise | null>;
  decisao(scope: Scope, analiseId: string, postId: string): Promise<string | null>;
  personalizacao(scope: Scope, analiseId: string, postId: string): Promise<(PersonalizacaoDaArte & { edicao?: EdicaoDoPost | null; revisado?: boolean; fidelidade_publicacao?: EstadoFidelidadePublicacao }) | null>;
  publicacoes(scope: Scope, analiseId: string): Promise<Publicacao[]>;
  publicacao(scope: Scope, id: string): Promise<Publicacao | null>;
  /** O mesmo texto já está agendado, publicando ou publicado nesta conta, em outro post. */
  textoNaConta(scope: Scope, contaId: string, hash: string, fora: { analiseId: string; postId: string }): Promise<boolean>;
  criar(scope: Scope, dados: { analise_id: string; post_id: string; rede: RedeZernio; conta_id: string; estado: "agendado" | "publicando"; agendado_para: string | null; texto_hash: string; legenda?: string | null }): Promise<{ status: "ok"; publicacao: Publicacao } | { status: "conflito" } | { status: "missing" }>;
  atualizar(scope: Scope, id: string, campos: Record<string, unknown>): Promise<Publicacao | null>;
  /** Atualiza pelo id do post na Zernio (webhook). Devolve a publicação e o estado de antes, ou null se não achou. */
  atualizarPorZernio(zernioPostId: string, contaId: string | null, campos: EstadoLido): Promise<{ analise_id: string; post_id: string; antes: EstadoPublicacao } | null>;
}

export interface DependenciasPublicacao {
  zernio: Pick<typeof zernioApi, "criarPerfil" | "urlDeConexao" | "listarContas" | "desconectarConta" | "subirImagem" | "criarPost" | "buscarPost" | "cancelarPost" | "reagendarPost" | "tentarDeNovo">;
  /** A cena da peça no formato da rede de destino. */
  cena: (scope: Scope, analise: Analise, post: PostGerado, pers: PersonalizacaoDaArte | null, rede: RedeZernio) => Promise<Cena>;
  imagens: (scope: Scope, analiseId: string, postId: string, cena: Cena, rede: RedeZernio) => Promise<ImagemPronta[]>;
  /** Encurta a legenda para o tamanho da rede (IA), ou null. Ausente: não há como encurtar. */
  adaptarLegenda?: (scope: Scope, legenda: string, rede: RedeZernio) => Promise<string | null>;
  /** Guarda a legenda da rede na edição do post (post_personalizacoes), junto do que já estava. */
  guardarLegenda?: (scope: Scope, analiseId: string, postId: string, pers: (PersonalizacaoDaArte & { edicao?: EdicaoDoPost | null }) | null, rede: RedeZernio, legenda: string) => Promise<void>;
  /**
   * Onda C (Rodada 11): a palavra do material aprovado do post (material_dm), ou null. Quando o founder aprovou o
   * material com outra palavra, a chamada "Comenta PALAVRA que eu te mando" da legenda troca a palavra antes da prévia
   * e da Zernio (legendaComPalavra, do motor). Ausente ou com falha: a legenda fica como está.
   */
  palavraDoMaterial?: (scope: Scope, postId: string) => Promise<string | null>;
  /** Mudar o horário de um Reels (serviço do vídeo: guardado até a véspera, link novo). */
  reagendarVideo?: (scope: Scope, pub: Publicacao, quando: string) => Promise<Publicacao>;
  /** O post saiu na rede: registra como "Já postei" (resultados do motor e da tela). */
  postado?: (p: { analise_id: string; post_id: string }) => Promise<void>;
  /** Guarda "Revisei" na personalização do post, junto do que já estava. */
  guardarRevisado?: (scope: Scope, analiseId: string, postId: string, pers: (PersonalizacaoDaArte & { edicao?: EdicaoDoPost | null }) | null) => Promise<void>;
  /**
   * Horários preferidos para a sugestão: os do próprio público (8 posts ou mais publicados pela Zernio na conta) ou,
   * antes disso, os do nicho (virais do radar). Falha ou ausente: a janela fixa da rede.
   */
  horarios?: (scope: Scope, rede: RedeZernio, contaId: string | null, nicho: Analise["nicho"]) => Promise<HorarioPreferido[]>;
  agora?: () => Date;
}

function indisponivel(): never {
  const d = zernioDisponivel();
  throw new ErroPublicacao(503, "publicacao_indisponivel", d.motivo ?? "Publicar nas redes não está disponível agora.");
}

/** Consulta a Zernio para publicação parada há mais que isto (o webhook pode não ter chegado). */
const SINCRONIZAR_DEPOIS_MS = 20_000;
const MAX_SINCRONIZAR = 5;

export function createPublicacaoService(repository: PublicacaoRepository, deps: DependenciasPublicacao) {
  const agora = () => deps.agora?.() ?? new Date();

  /** Chegou a publicado agora (e não antes): o post conta como postado. Falha só vai para o log. */
  async function seVirouPostado(antes: EstadoPublicacao, depois: Publicacao | { analise_id: string; post_id: string; estado: EstadoPublicacao } | null) {
    if (!depois || depois.estado !== "publicado" || antes === "publicado") return;
    await deps.postado?.({ analise_id: depois.analise_id, post_id: depois.post_id })
      .catch((e: unknown) => console.error(`[publicacao] não registrou o postado ${e instanceof Error ? e.name : "erro"}`));
  }

  async function perfilDoWorkspace(scope: Scope): Promise<string> {
    const existente = await repository.perfil(scope);
    if (existente) return existente;
    const criado = await deps.zernio.criarPerfil(`vozel-${scope.workspaceId}`);
    const guardado = await repository.salvarPerfil(scope, criado);
    if (!guardado) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
    return guardado;
  }

  /** O post, a pauta e o que o founder fez com ele (decisão e personalização). A pauta tem que ser do workspace. */
  async function contexto(scope: Scope, analiseId: string, postId: string) {
    // As leituras vão juntas; nada volta antes de conferir que a pauta é do workspace.
    // Um erro das outras leituras só vale depois dessa conferência (pauta de outro workspace é sempre 404).
    const guardar = <T,>(p: Promise<T>) => p.then((v) => ({ v }), (erro: unknown) => ({ erro }));
    const [temPauta, lidaAnalise, lidaDecisao, pers] = await Promise.all([
      repository.temPauta(scope, analiseId),
      guardar(repository.analise(analiseId)),
      guardar(repository.decisao(scope, analiseId, postId)),
      guardar(repository.personalizacao(scope, analiseId, postId)),
    ]);
    if (!temPauta) throw new ErroPublicacao(404, "post_nao_encontrado", "Post não encontrado.");
    if ("erro" in lidaAnalise) throw lidaAnalise.erro;
    if ("erro" in lidaDecisao) throw lidaDecisao.erro;
    if ("erro" in pers && fidelidadeBloqueanteLigada()) throw new ErroPublicacao(409, "fidelidade_bloqueada", "Não foi possível ler a edição conferida. Abra a pauta e salve o texto para conferir novamente.");
    const personalizacao = "v" in pers ? pers.v : null;
    const analise = lidaAnalise.v;
    const decisao = lidaDecisao.v;
    const original = analise?.posts.find((p) => p.id === postId);
    if (!analise || !original) throw new ErroPublicacao(404, "post_nao_encontrado", "Post não encontrado.");
    const editado = postFinal(original, personalizacao?.edicao ?? null);
    // A palavra que vale é a do material aprovado; a do motor é só a sugestão.
    const palavra = deps.palavraDoMaterial ? await deps.palavraDoMaterial(scope, postId).catch(() => null) : null;
    const postComPalavra = palavra ? { ...editado, legendas: Object.fromEntries(Object.entries(editado.legendas).map(([rede, l]) => [rede, typeof l === "string" ? legendaComPalavra(l, palavra) : l])) as PostGerado["legendas"] } : editado;
    const fontesHash = fidelidadeBloqueanteLigada() ? hashDasFontesFieis(analise.fontes_fidelidade?.textos ?? []) : undefined;
    const post = fidelidadeBloqueanteLigada()
      ? aplicarFidelidadeGuardada(postComPalavra, analise.fontes_fidelidade ? (personalizacao?.edicao ? personalizacao.fidelidade_publicacao : personalizacao?.fidelidade_publicacao ?? original.fidelidade_publicacao) : undefined, fontesHash, !!personalizacao?.fidelidade_publicacao)
      : postComPalavra;
    return { analise, post, aprovado: decisao === "aprovado", pers: personalizacao, fontesHash };
  }

  async function montarChecagem(scope: Scope, analiseId: string, postId: string, rede: RedeZernio, revisadoAgora = false, contaEscolhida: string | null = null) {
    const [c, redes] = await Promise.all([contexto(scope, analiseId, postId), repository.redes(scope)]);
    const conta = contaParaPublicar(redes, rede, contaEscolhida);
    const legenda = legendaDaRede(c.post, rede);
    const hash = hashDoTexto(legenda);
    const [cena, jaPublicado] = await Promise.all([
      deps.cena(scope, c.analise, c.post, c.pers, rede),
      conta ? repository.textoNaConta(scope, conta.conta_id, hash, { analiseId, postId }) : false,
    ]);
    const problemas = checarPublicacao({
      post: c.post, rede, legenda, aprovado: c.aprovado, conta: conta ? { id: conta.id, nome: conta.nome ?? conta.usuario ?? NOME_DA_REDE[rede] } : null,
      laminas: laminasDaCena(cena), jaPublicado, revisado: revisadoAgora || c.pers?.revisado === true,
    });
    if (fidelidadeBloqueanteLigada()) {
      const motivo = motivoDoBloqueioFiel(c.post, c.fontesHash);
      if (motivo && !problemas.some(p => p.codigo === "fidelidade_bloqueada")) problemas.push({ codigo: "fidelidade_bloqueada", mensagem: `Rascunho bloqueado: ${motivo}`, bloqueia: true });
      if (!motivo) {
        // Uma cena salva pode divergir do texto aprovado. Sem juiz nesta fronteira, só a mesma escrita é liberada.
        const template = (c.pers?.template as PostGerado["template"] | null) ?? c.post.template;
        const modelo = cenaDoModelo(comFotosDasLaminas(c.post, c.pers), c.analise.brand, template, tamanhoDaPeca(rede, template), c.pers?.foto ?? null, { cor: c.pers?.cor ?? undefined });
        const textos = (v: Cena) => v.laminas.map(l => l.camadas.filter(x => x.tipo === "texto").map(x => x.tipo === "texto" ? x.texto.replace(/\s+/g, " ").trim() : "").filter(Boolean).sort()).map(x => JSON.stringify(x));
        if (JSON.stringify(textos(cena)) !== JSON.stringify(textos(modelo))) problemas.push({ codigo: "fidelidade_bloqueada", mensagem: "Rascunho bloqueado: o texto da arte difere do texto conferido. Volte ao editor, salve o texto e confira novamente.", bloqueia: true });
      }
    }
    const slot = c.analise.calendario.find((s) => s.post_id === postId);
    const preferidos = deps.horarios ? await deps.horarios(scope, rede, conta?.conta_id ?? null, c.analise.nicho).catch(() => []) : [];
    const s = sugerirHorarioComFonte(rede, agora(), slot ? { data: slot.data, horario: slot.horario, rede: slot.rede } : null, preferidos);
    return { ...c, conta, legenda, cena, hash, problemas, sugestao: s.iso, sugestao_fonte: s.fonte };
  }

  /** Sobe as imagens e cria o post na Zernio; atualiza a publicação com o id e o estado. Falha vira "falhou". */
  async function enviar(scope: Scope, pub: Publicacao, ch: Awaited<ReturnType<typeof montarChecagem>>, quando: string | null, inicio = Date.now()): Promise<Publicacao> {
    // Tempo de cada etapa no log (sem dado da conta), para achar o que atrasa a publicação.
    const tempos: string[] = [`checagem ${Date.now() - inicio}ms`];
    const marcar = (etapa: string, desde: number) => { tempos.push(`${etapa} ${Date.now() - desde}ms`); return Date.now(); };
    let t = Date.now();
    try {
      const imagens = await deps.imagens(scope, pub.analise_id, pub.post_id, ch.cena, pub.rede);
      t = marcar(`arte(${imagens.length})`, t);
      // Todas de uma vez; Promise.all mantém a ordem das lâminas.
      const urls = await Promise.all(imagens.map((img, i) => deps.zernio.subirImagem(img.bytes, `${pub.post_id}-${i + 1}.${img.tipo === "image/png" ? "png" : "jpg"}`, img.tipo)));
      t = marcar("subir", t);
      const criado = await deps.zernio.criarPost({
        texto: ch.legenda, rede: pub.rede, contaId: pub.conta_id, imagens: urls,
        // Rodada 8: o texto de cada lâmina vira o texto alternativo da imagem.
        textosAlternativos: textosAlternativos(ch.cena).slice(0, urls.length),
        quando: quando ? { local: horaLocal(quando), fuso: FUSO } : null,
        idempotencia: `${pub.id}-${pub.tentativas}`,
      });
      marcar("criar", t);
      console.log(`[publicacao] ${pub.rede} tempos: ${tempos.join(", ")}, total ${Date.now() - inicio}ms`);
      const lido = estadoDoPost(criado, pub.conta_id);
      // Recém-criado sem estado final: agendado (com data) ou publicando (agora).
      const estado = lido.estado === "publicando" && quando ? "agendado" : lido.estado;
      const nova = (await repository.atualizar(scope, pub.id, { zernio_post_id: criado._id, ...lido, estado })) ?? pub;
      await seVirouPostado(pub.estado, nova);
      return nova;
    } catch (e) {
      const motivo = motivoDoErro(e);
      console.log(`[publicacao] ${pub.rede} tempos até falhar: ${tempos.join(", ")}, total ${Date.now() - inicio}ms`);
      // O motivo da tela é traduzido; o log guarda o que a Zernio disse, para saber a causa.
      console.error(`[publicacao] ${pub.rede} recusado: ${e instanceof ErroZernio ? `${e.status} ${e.code ?? "-"} ${e.tipo ?? "-"} ${e.message}` : e instanceof Error ? e.name : "erro"}`);
      await repository.atualizar(scope, pub.id, { estado: "falhou", motivo }).catch(() => null);
      throw new ErroPublicacao(502, "rede_falhou", motivo, { motivo, publicacao_id: pub.id });
    }
  }

  return {
    // ---------- Redes ----------

    async listarRedes(scope: Scope): Promise<{ disponivel: boolean; motivo?: string; contas: RedeConectada[] }> {
      validScope(scope);
      const d = zernioDisponivel();
      return { ...d, contas: await repository.redes(scope) };
    },

    /** URL do OAuth da rede (a Zernio volta para `volta`, que já leva o papel escolhido). */
    async conectar(scope: Scope, rede: RedeZernio, volta: string): Promise<string> {
      validScope(scope);
      if (!zernioDisponivel().disponivel) indisponivel();
      const perfil = await perfilDoWorkspace(scope);
      return deps.zernio.urlDeConexao(rede, perfil, volta);
    },

    /**
     * Volta do OAuth: confere que o perfil é o deste workspace e que a conta está nele e é da rede pedida, e guarda
     * só o id, o nome, o @ e a foto. Nada da URL é aceito sem essa conferência.
     */
    async retornoDaConexao(scope: Scope, p: { rede: RedeZernio; perfilId: string | null; contaId: string | null; papel?: PapelDaConta }): Promise<RedeConectada> {
      validScope(scope);
      if (!zernioDisponivel().disponivel) indisponivel();
      const perfil = await repository.perfil(scope);
      if (!perfil || !p.perfilId || perfil !== p.perfilId || !p.contaId) throw new ErroPublicacao(400, "conexao_invalida", "A conexão não foi concluída. Tente conectar de novo.");
      const conta = (await deps.zernio.listarContas(perfil)).find((c) => c._id === p.contaId);
      if (!conta || conta.platform !== p.rede) throw new ErroPublicacao(400, "conexao_invalida", "A conexão não foi concluída. Tente conectar de novo.");
      const salva = await repository.salvarRede(scope, p.rede, {
        id: conta._id, nome: conta.displayName?.slice(0, 200) ?? null, usuario: conta.username?.slice(0, 200) ?? null,
        foto: conta.profilePicture && /^https:\/\//.test(conta.profilePicture) ? conta.profilePicture.slice(0, 2000) : null,
      }, p.papel ?? PAPEL_PADRAO[p.rede]);
      if (!salva) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      return salva;
    },

    async desconectar(scope: Scope, id: string): Promise<void> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success) throw new ErroPublicacao(404, "not_found", "Conta não encontrada.");
      const contaId = await repository.apagarRede(scope, id);
      if (!contaId) throw new ErroPublicacao(404, "not_found", "Conta não encontrada.");
      // Tira também na Zernio; se falhar, a conta já saiu daqui e não publica mais.
      if (zernioDisponivel().disponivel) await deps.zernio.desconectarConta(contaId).catch(() => undefined);
    },

    // ---------- Publicar ----------

    /** revisado: o founder marcou "Revisei estes pontos" agora (a tela reconfere com ele). */
    async checar(scope: Scope, analiseId: string, postId: string, rede: RedeZernio, revisado = false, contaEscolhida: string | null = null) {
      validScope(scope);
      const ch = await montarChecagem(scope, analiseId, postId, rede, revisado, contaEscolhida);
      return {
        problemas: ch.problemas,
        sugestao_horario: ch.sugestao,
        /** De onde veio a sugestão: "calendario", "seu_publico", "nicho" ou "janela". */
        sugestao_fonte: ch.sugestao_fonte,
        conta: ch.conta ? { id: ch.conta.id, nome: ch.conta.nome ?? ch.conta.usuario ?? NOME_DA_REDE[rede], papel: ch.conta.papel, situacao: ch.conta.situacao } : null,
        peca: { legenda: ch.legenda, laminas: laminasDaCena(ch.cena) },
      };
    },

    /**
     * A peça do post para a rede (um fato, vários formatos): a mesma cena e a legenda da rede. Mudar só o formato não
     * chama IA; quando a legenda passa do limite da rede, a IA encurta uma vez e a legenda nova fica guardada na edição
     * do post (a próxima vez já vem pronta). gerada: se a legenda saiu agora da IA.
     */
    async pecaDaRede(scope: Scope, analiseId: string, postId: string, rede: RedeZernio): Promise<{ legenda: string; laminas: number; gerada: boolean; cabe: boolean }> {
      validScope(scope);
      const c = await contexto(scope, analiseId, postId);
      const legenda = legendaDaRede(c.post, rede);
      const laminas = laminasDaCena(await deps.cena(scope, c.analise, c.post, c.pers, rede));
      if (legenda.length <= LIMITE_LEGENDA[rede]) return { legenda, laminas, gerada: false, cabe: true };
      const curta = deps.adaptarLegenda ? await deps.adaptarLegenda(scope, legenda, rede) : null;
      if (!curta) return { legenda, laminas, gerada: false, cabe: false };
      await deps.guardarLegenda?.(scope, analiseId, postId, c.pers, rede, curta).catch((e: unknown) => console.error(`[publicacao] não guardou a legenda ${e instanceof Error ? e.name : "erro"}`));
      return { legenda: curta, laminas, gerada: true, cabe: true };
    },

    /** Publica agora (quando null) ou agenda. Só post aprovado, com conta da rede e sem problema na checagem. */
    async publicar(scope: Scope, e: { analiseId: string; postId: string; rede: RedeZernio; quando: string | null; revisado?: boolean; conta?: string | null }): Promise<Publicacao> {
      validScope(scope);
      if (!zernioDisponivel().disponivel) indisponivel();
      if (e.quando && new Date(e.quando).getTime() < agora().getTime() + 5 * 60e3) {
        throw new ErroPublicacao(400, "horario_invalido", "Escolha um horário daqui a pelo menos 5 minutos.");
      }
      const inicio = Date.now();
      const ch = await montarChecagem(scope, e.analiseId, e.postId, e.rede, e.revisado === true, e.conta ?? null);
      if (!ch.aprovado) throw new ErroPublicacao(409, "nao_aprovado", "Aprove o post antes de publicar.");
      if (!ch.conta) throw new ErroPublicacao(409, "sem_conta_da_rede", `Conecte o seu ${NOME_DA_REDE[e.rede]} em Sobre você, em Suas redes.`);
      if (ch.conta.situacao === "reconectar") throw new ErroPublicacao(409, "reconectar_conta", `O ${NOME_DA_REDE[e.rede]} ${ch.conta.usuario ? `@${ch.conta.usuario} ` : ""}precisa ser conectado de novo em Suas redes.`);
      if (ch.problemas.some((p) => p.bloqueia)) throw new ErroPublicacao(422, "checagem", "O post tem algo a ajustar antes de publicar.", { problemas: ch.problemas });
      // "Revisei" fica guardado no post: vale depois de recarregar e para publicar em outra rede.
      if (e.revisado && itensRevisaoQueBloqueiam(ch.post).length > 0 && ch.pers?.revisado !== true) {
        await deps.guardarRevisado?.(scope, e.analiseId, e.postId, ch.pers).catch((x: unknown) => console.error(`[publicacao] não guardou o revisado ${x instanceof Error ? x.name : "erro"}`));
      }
      const r = await repository.criar(scope, {
        analise_id: e.analiseId, post_id: e.postId, rede: e.rede, conta_id: ch.conta.conta_id,
        estado: e.quando ? "agendado" : "publicando", agendado_para: e.quando, texto_hash: ch.hash,
      });
      if (r.status === "missing") throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      if (r.status === "conflito") throw new ErroPublicacao(409, "ja_agendado", `Este post já está agendado ou publicado nesta conta do ${NOME_DA_REDE[e.rede]}.`);
      return enviar(scope, r.publicacao, ch, e.quando, inicio);
    },

    /** Publicações da pauta. As paradas há mais de 20 s são conferidas na Zernio (até 5 por vez). */
    async listar(scope: Scope, analiseId: string): Promise<Publicacao[]> {
      validScope(scope);
      const lista = await repository.publicacoes(scope, analiseId);
      if (!zernioDisponivel().disponivel) return lista;
      const velhas = lista.filter((p) => p.zernio_post_id && (p.estado === "publicando" || (p.estado === "agendado" && p.agendado_para && new Date(p.agendado_para) <= agora()))
        && agora().getTime() - new Date(p.atualizado_em).getTime() > SINCRONIZAR_DEPOIS_MS).slice(0, MAX_SINCRONIZAR);
      const novas = new Map<string, Publicacao>();
      await Promise.all(velhas.map(async (p) => {
        const z2 = await deps.zernio.buscarPost(p.zernio_post_id!).catch(() => null);
        if (!z2) return;
        const lido = estadoDoPost(z2, p.conta_id);
        const nova = await repository.atualizar(scope, p.id, { ...lido }).catch(() => null);
        if (nova) novas.set(p.id, nova);
        await seVirouPostado(p.estado, nova);
      }));
      return lista.map((p) => novas.get(p.id) ?? p);
    },

    /** Tenta de novo uma publicação que falhou (na Zernio, se ela chegou lá; senão manda de novo). */
    async tentar(scope: Scope, id: string): Promise<Publicacao> {
      validScope(scope);
      if (!zernioDisponivel().disponivel) indisponivel();
      const pub = z.uuid().safeParse(id).success ? await repository.publicacao(scope, id) : null;
      if (!pub) throw new ErroPublicacao(404, "not_found", "Publicação não encontrada.");
      if (pub.estado !== "falhou") throw new ErroPublicacao(409, "nao_falhou", "Só dá para tentar de novo uma publicação que falhou.");
      if (fidelidadeBloqueanteLigada()) {
        const redesAgora = await repository.redes(scope);
        const contaDaPub = redesAgora.find(r => r.conta_id === pub.conta_id && r.rede === pub.rede);
        const ch = await montarChecagem(scope, pub.analise_id, pub.post_id, pub.rede, false, contaDaPub?.id ?? null);
        const problemas = ch.problemas.filter(p => p.bloqueia && p.codigo !== "ja_publicado");
        if (pub.zernio_post_id && !problemas.some(p => p.codigo === "fidelidade_bloqueada")) problemas.push({ codigo: "fidelidade_bloqueada", mensagem: "Rascunho bloqueado: não é possível confirmar o texto já enviado à rede. Confira o texto e crie uma nova publicação.", bloqueia: true });
        if (problemas.length) throw new ErroPublicacao(422, "checagem", "O post tem algo a ajustar antes de publicar.", { problemas });
      }
      const quando = pub.agendado_para && new Date(pub.agendado_para).getTime() > agora().getTime() + 5 * 60e3 ? pub.agendado_para : null;
      const marcada = (await repository.atualizar(scope, pub.id, { estado: quando ? "agendado" : "publicando", motivo: null, tentativa: true })) ?? pub;
      if (pub.zernio_post_id) {
        try {
          const z2 = await deps.zernio.tentarDeNovo(pub.zernio_post_id);
          if (!z2) return marcada;
          const nova = (await repository.atualizar(scope, pub.id, { ...estadoDoPost(z2, pub.conta_id) })) ?? marcada;
          await seVirouPostado(pub.estado, nova);
          return nova;
        } catch (e) {
          const motivo = motivoDoErro(e);
          await repository.atualizar(scope, pub.id, { estado: "falhou", motivo }).catch(() => null);
          throw new ErroPublicacao(502, "rede_falhou", motivo, { motivo, publicacao_id: pub.id });
        }
      }
      // Falhou antes de chegar à Zernio: monta e manda de novo (a checagem vale outra vez).
      const inicio = Date.now();
      const redesAgora = await repository.redes(scope);
      const contaDaPub = redesAgora.find((r) => r.conta_id === pub.conta_id && r.rede === pub.rede);
      if (!contaDaPub) {
        await repository.atualizar(scope, pub.id, { estado: "falhou", motivo: "A conta desta publicação foi desconectada. Conecte de novo e publique." }).catch(() => null);
        throw new ErroPublicacao(409, "sem_conta_da_rede", "A conta desta publicação foi desconectada. Conecte de novo em Suas redes.");
      }
      const ch = await montarChecagem(scope, pub.analise_id, pub.post_id, pub.rede, false, contaDaPub.id);
      if (ch.problemas.some((p) => p.bloqueia && p.codigo !== "ja_publicado")) {
        await repository.atualizar(scope, pub.id, { estado: "falhou", motivo: ch.problemas[0].mensagem }).catch(() => null);
        throw new ErroPublicacao(422, "checagem", "O post tem algo a ajustar antes de publicar.", { problemas: ch.problemas });
      }
      return enviar(scope, marcada, ch, quando, inicio);
    },

    /** Cancela uma publicação agendada. */
    async cancelar(scope: Scope, id: string): Promise<Publicacao> {
      validScope(scope);
      const pub = z.uuid().safeParse(id).success ? await repository.publicacao(scope, id) : null;
      if (!pub) throw new ErroPublicacao(404, "not_found", "Publicação não encontrada.");
      if (pub.estado !== "agendado") throw new ErroPublicacao(409, "nao_agendado", "Só dá para cancelar uma publicação agendada.");
      if (pub.zernio_post_id) {
        if (!zernioDisponivel().disponivel) indisponivel();
        try {
          await deps.zernio.cancelarPost(pub.zernio_post_id);
        } catch (e) {
          if (!(e instanceof ErroZernio && e.status === 404)) throw new ErroPublicacao(502, "rede_falhou", motivoDoErro(e));
        }
      }
      return (await repository.atualizar(scope, pub.id, { estado: "cancelado" })) ?? pub;
    },

    /**
     * Muda o horário de uma publicação agendada, na Zernio e aqui (5 minutos à frente, no mínimo). Reels vai para o
     * serviço do vídeo (pode estar guardado até a véspera). 409 nao_agendado se já saiu ou foi cancelada.
     */
    async reagendar(scope: Scope, id: string, quandoPedido: string): Promise<Publicacao> {
      validScope(scope);
      const pub = z.uuid().safeParse(id).success ? await repository.publicacao(scope, id) : null;
      if (!pub) throw new ErroPublicacao(404, "not_found", "Publicação não encontrada.");
      if (ehVideo(pub.analise_id) && deps.reagendarVideo) return deps.reagendarVideo(scope, pub, quandoPedido);
      if (pub.estado !== "agendado" || !pub.zernio_post_id) throw new ErroPublicacao(409, "nao_agendado", "Só dá para mudar o horário de uma publicação agendada.");
      const quando = new Date(quandoPedido);
      if (Number.isNaN(quando.getTime())) throw new ErroPublicacao(400, "horario_invalido", "Horário inválido.");
      if (quando.getTime() < agora().getTime() + 5 * 60e3) throw new ErroPublicacao(400, "horario_invalido", "Escolha um horário daqui a pelo menos 5 minutos.");
      if (!zernioDisponivel().disponivel) indisponivel();
      const iso = quando.toISOString();
      try {
        await deps.zernio.reagendarPost(pub.zernio_post_id, { local: horaLocal(iso), fuso: FUSO });
      } catch (e) {
        throw new ErroPublicacao(502, "rede_falhou", motivoDoErro(e), { motivo: motivoDoErro(e) });
      }
      return (await repository.atualizar(scope, pub.id, { agendado_para: iso })) ?? { ...pub, agendado_para: iso };
    },

    /** Evento do webhook da Zernio (assinatura já conferida). Devolve quantas publicações atualizou. */
    async eventoZernio(evento: unknown): Promise<number> {
      const e = evento as { event?: unknown; post?: unknown };
      const post = typeof e?.event === "string" && e.event.startsWith("post.") ? postDoWebhook(e.post) : null;
      if (!post) return 0;
      const contas = [...new Set((post.platforms ?? []).map((p) => p.accountId).filter((x): x is string => typeof x === "string"))];
      let n = 0;
      for (const conta of contas.length ? contas : [null]) {
        const lido = estadoDoPost(post, conta);
        const r = await repository.atualizarPorZernio(post._id, conta, lido);
        if (!r) continue;
        n++;
        await seVirouPostado(r.antes, { analise_id: r.analise_id, post_id: r.post_id, estado: lido.estado });
      }
      return n;
    },
  };
}

/**
 * O post do webhook no formato do GET /posts. No webhook o id vem em `id` (não `_id`) e cada rede traz `publishedUrl`
 * e `error` (não `platformPostUrl` e `errorMessage`); aceita os dois para não depender de qual chegar. Sem id: null.
 */
function postDoWebhook(bruto: unknown): zernioApi.PostZernio | null {
  if (!bruto || typeof bruto !== "object") return null;
  const p = bruto as Record<string, unknown>;
  const id = typeof p.id === "string" ? p.id : typeof p._id === "string" ? p._id : null;
  if (!id) return null;
  const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
  const platforms = (Array.isArray(p.platforms) ? p.platforms : []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object").map((x) => ({
    platform: texto(x.platform) ?? "",
    accountId: texto(x.accountId),
    status: texto(x.status),
    platformPostUrl: texto(x.publishedUrl) ?? texto(x.platformPostUrl),
    publishedAt: texto(x.publishedAt) ?? texto(p.publishedAt),
    errorMessage: texto(x.error) ?? texto(x.errorMessage),
    errorCategory: texto(x.errorCategory),
  }));
  return { _id: id, status: texto(p.status) ?? "", platforms };
}

/** O motivo da falha em português, sem a mensagem crua da Zernio. */
export function motivoDoErro(e: unknown): string {
  if (e instanceof ErroZernio) {
    if (e.status === 401 || e.status === 403) return "A conexão com o serviço de publicação falhou. Avise o suporte.";
    if (e.status === 409) return "A rede recusou porque o mesmo texto foi publicado há pouco ou a conta precisa ser conectada de novo.";
    if (e.status === 429) return MOTIVO_DA_FALHA.platform_rate_limit;
    if (e.status === 422 || e.status === 400) return MOTIVO_DA_FALHA.user_content;
    return MOTIVO_DA_FALHA.platform_error;
  }
  return MOTIVO_DA_FALHA.system_error;
}

// ---------- Supabase ----------

const redeLinhaBase = z.object({
  id: z.string(), rede: redeSchema, conta_id: z.string(), nome: z.string().nullable(), usuario: z.string().nullable(), foto: z.string().nullable(), conectado_em: z.string(),
  // Antes da 202610010076 as colunas não existem: o papel de sempre da rede e "ativa".
  papel: papelSchema.optional(), situacao: z.enum(["ativa", "reconectar"]).optional().catch(undefined), situacao_motivo: z.string().nullable().optional(),
});
/** A linha de redes_conectadas no formato da tela, antes e depois da migração 202610010076. */
export function lerRede(d: unknown): RedeConectada | null {
  const r = redeLinhaBase.safeParse(d);
  if (!r.success) return null;
  const { papel, situacao, situacao_motivo, ...resto } = r.data;
  return { ...resto, papel: papel ?? PAPEL_PADRAO[r.data.rede], situacao: situacao ?? "ativa", situacao_motivo: situacao_motivo ?? null };
}
const pubLinha = z.object({
  id: z.string(), analise_id: z.string(), post_id: z.string(), rede: redeSchema, conta_id: z.string(), zernio_post_id: z.string().nullable(),
  estado: z.enum(["agendado", "publicando", "publicado", "falhou", "cancelado"]), agendado_para: z.string().nullable(), publicado_em: z.string().nullable(),
  link: z.string().nullable(), motivo: z.string().nullable(), tentativas: z.number().int(), atualizado_em: z.string(),
  criado_em: z.string().optional(),
  legenda: z.string().nullable().optional(),
});
// Tudo (*): a leitura funciona antes e depois da coluna legenda (202610010073); o zod fica com o que usa.
const COLUNAS_PUB = "*";
const lerPub = (d: unknown): Publicacao | null => { const r = pubLinha.safeParse(d); return r.success ? r.data : null; };

export const supabasePublicacaoRepository: PublicacaoRepository = {
  async perfil(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("zernio_perfis").select("perfil_id").eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    return typeof (data as { perfil_id?: unknown } | null)?.perfil_id === "string" ? (data as { perfil_id: string }).perfil_id : null;
  },
  async salvarPerfil(scope, perfilId) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_zernio_perfil", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_perfil_id: perfilId });
    if (error) unavailable();
    return typeof data === "string" ? data : null;
  },
  async redes(scope) {
    const client = await clientFor(scope);
    // Tudo (*): a leitura funciona antes e depois das colunas papel e situacao (202610010076).
    const { data, error } = await client.from("redes_conectadas").select("*").eq("workspace_id", scope.workspaceId).order("conectado_em", { ascending: true });
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => { const r = lerRede(d); return r ? [r] : []; });
  },
  async salvarRede(scope, rede, conta, papel) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_conta_de_rede", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_rede: rede, p_papel: papel ?? PAPEL_PADRAO[rede],
      p_conta_id: conta.id, p_nome: conta.nome, p_usuario: conta.usuario, p_foto: conta.foto,
    });
    if (error) unavailable();
    return lerRede(data);
  },
  async apagarRede(scope, id) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_rede_conectada", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id });
    if (error) unavailable();
    return typeof data === "string" ? data : null;
  },
  async temPauta(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id").eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).maybeSingle();
    if (error) unavailable();
    return !!data;
  },
  analise(analiseId) {
    return store.buscarAnalise(analiseId);
  },
  async decisao(scope, analiseId, postId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("decisoes_posts").select("decisao").eq("workspace_id", scope.workspaceId).eq("tipo", "post")
      .eq("analise_id", analiseId).eq("post_id", postId).maybeSingle();
    if (error) unavailable();
    return typeof (data as { decisao?: unknown } | null)?.decisao === "string" ? (data as { decisao: string }).decisao : null;
  },
  async personalizacao(scope, analiseId, postId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("post_personalizacoes").select("dados").eq("workspace_id", scope.workspaceId)
      .eq("analise_id", analiseId).eq("post_id", postId).maybeSingle();
    if (error || !data) return null;
    const d = (data as { dados?: unknown }).dados;
    return d && typeof d === "object" ? (d as PersonalizacaoDaArte & { edicao?: EdicaoDoPost | null }) : null;
  },
  async publicacoes(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("publicacoes").select(COLUNAS_PUB).eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId)
      .order("criado_em", { ascending: false }).limit(200);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => { const p = lerPub(d); return p ? [p] : []; });
  },
  async publicacao(scope, id) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("publicacoes").select(COLUNAS_PUB).eq("workspace_id", scope.workspaceId).eq("id", id).maybeSingle();
    if (error) unavailable();
    return data ? lerPub(data) : null;
  },
  async textoNaConta(scope, contaId, hash, fora) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("publicacoes").select("analise_id, post_id").eq("workspace_id", scope.workspaceId)
      .eq("conta_id", contaId).eq("texto_hash", hash).in("estado", ["agendado", "publicando", "publicado"]).limit(5);
    if (error || !Array.isArray(data)) unavailable();
    return data.some((d) => (d as { analise_id: string; post_id: string }).analise_id !== fora.analiseId || (d as { post_id: string }).post_id !== fora.postId);
  },
  async criar(scope, dados) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("criar_publicacao", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_dados: dados });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; publicacao?: unknown };
    if (r.status === "missing" || r.status === "conflito") return { status: r.status };
    const p = lerPub(r.publicacao);
    if (r.status !== "ok" || !p) unavailable();
    return { status: "ok", publicacao: p };
  },
  async atualizar(scope, id, campos) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("atualizar_publicacao", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id, p_campos: campos });
    if (error) unavailable();
    return data ? lerPub(data) : null;
  },
  async atualizarPorZernio(zernioPostId, contaId, campos) {
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) unavailable();
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // O estado de antes, para saber se o post acabou de sair (e contar como postado uma vez só).
    let q = client.from("publicacoes").select("analise_id, post_id, estado").eq("zernio_post_id", zernioPostId);
    if (contaId) q = q.eq("conta_id", contaId);
    const antes = await q.maybeSingle();
    if (antes.error) unavailable();
    const a = antes.data as { analise_id: string; post_id: string; estado: EstadoPublicacao } | null;
    if (!a) return null;
    const { data, error } = await client.rpc("atualizar_publicacao_zernio", { p_zernio_post_id: zernioPostId, p_conta_id: contaId, p_campos: campos });
    if (error) unavailable();
    return data === true ? { analise_id: a.analise_id, post_id: a.post_id, antes: a.estado } : null;
  },
};

const service = createPublicacaoService(supabasePublicacaoRepository, {
  zernio: zernioApi,
  cena: cenaParaPublicar,
  imagens: imagensDaCena,
  palavraDoMaterial: async (scope, postId) => (await (await import("@/lib/material")).materialAprovado(scope, postId))?.palavra ?? null,
  adaptarLegenda: async (scope, legenda, rede) => {
    const [{ provedorConfigurado }, { reserveProviderFrequency }, { legendaNoTamanho }] = await Promise.all([import("@/lib/llm"), import("@/lib/workspace/frequency"), import("./peca")]);
    const llm = provedorConfigurado("rapido");
    if (!llm) return null;
    await reserveProviderFrequency(scope);
    return legendaNoTamanho(llm, legenda, rede);
  },
  reagendarVideo: async (scope, pub, quando) => (await import("@/lib/video/publicar")).reagendarReels(scope, pub, quando),
  // Publicado pela Zernio = "Já postei": entra nos resultados da marca (o que ensina o motor), como o botão da tela.
  postado: async ({ analise_id, post_id }) => {
    const a = await store.buscarAnalise(analise_id);
    const post = a?.posts.find((p) => p.id === post_id);
    if (!a || !post) return;
    await store.salvarResultado({ analise_id, post_id, dominio: a.brand.dominio, formato: post.formato, curtidas: null, comentarios: null, salvamentos: null, alcance: null });
  },
  horarios: async (scope, rede, contaId, nicho) => {
    const [{ melhoresHorariosDoPublico }, { horariosDoNicho }] = await Promise.all([import("./metricas"), import("@/lib/radar/horarios")]);
    if (contaId) {
      const client = await clientFor(scope);
      const { count } = await client
        .from("publicacoes")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", scope.workspaceId)
        .eq("rede", rede)
        .eq("estado", "publicado");
      const doPublico = await melhoresHorariosDoPublico({ contaId, rede, publicados: count ?? 0 });
      if (doPublico.length) {
        const dias = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
        return doPublico.map((h) => ({ dia: dias.indexOf(h.dia_semana), hora: h.horario, fonte: "seu_publico" as const })).filter((h) => h.dia >= 0);
      }
    }
    return (await horariosDoNicho(nicho, rede)).map((h) => ({ dia: h.dia, hora: h.hora, fonte: "nicho" as const }));
  },
  guardarRevisado: async (scope, analiseId, postId, pers) => {
    const { salvarPersonalizacao } = await import("@/lib/pautas");
    await salvarPersonalizacao(scope, analiseId, postId, { ...(pers ?? {}), revisado: true } as never);
  },
  guardarLegenda: async (scope, analiseId, postId, pers, rede, legenda) => {
    const { salvarPersonalizacao } = await import("@/lib/pautas");
    const edicao = { ...(pers?.edicao ?? {}), legendas: { ...(pers?.edicao?.legendas ?? {}), [rede]: legenda } };
    await salvarPersonalizacao(scope, analiseId, postId, { ...(pers ?? {}), edicao } as never);
  },
});
export const listarRedes = service.listarRedes.bind(service);
export const conectarRede = service.conectar.bind(service);
export const retornoDaConexao = service.retornoDaConexao.bind(service);
export const desconectarRede = service.desconectar.bind(service);
export const checarPublicacaoDoPost = service.checar.bind(service);
export const publicarPost = service.publicar.bind(service);
export const pecaDaRede = service.pecaDaRede.bind(service);
export const listarPublicacoes = service.listar.bind(service);
export const tentarPublicacao = service.tentar.bind(service);
export const cancelarPublicacao = service.cancelar.bind(service);
export const reagendarPublicacao = service.reagendar.bind(service);
export const eventoZernio = service.eventoZernio.bind(service);
