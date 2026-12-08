// Biblioteca de mídias da conta (Rodada 4, Frente B): fotos enviadas pelo founder, do site e do Instagram.
// Envio → JPEG no bucket privado "founders" (midias/<workspace>/<id>.jpg) → registro "pendente" → resposta; a análise
// por visão (Haiku) e o embedding da descrição (Voyage, como a memória) terminam em segundo plano (after).
// Leitura pelo RLS com a sessão; escrita só pelas RPCs de service role da migração 202609300010, que revalidam o dono.
// Nada de URL pública: a tela recebe link assinado curto, e o desenho no servidor lê o arquivo pelo dono.
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { PrivateHttpError } from "@/lib/auth/http";
import { fetchLimited } from "@/lib/brand/fetch";
import { lerPerfilInstagram, usuarioDoInstagram } from "@/lib/brand/instagram";
import { provedorConfigurado } from "@/lib/llm";
import { gerarEmbeddings, provedorEmbeddings } from "@/lib/memoria/embeddings";
import { carregarContexto } from "@/lib/workspace/contexto";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { listarPerfis } from "@/lib/workspace/perfis";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { analisarMidia, ideiaCitaAConta, textoDoEmbedding, type LeituraMidia, type NegocioDaConta } from "./analise";
import {
  analiseMidiaSchema,
  caminhoDoRecorte,
  caminhoVisivel,
  MARCACOES_MIDIA,
  MAX_ARQUIVOS_POR_ENVIO,
  MAX_BYTES_CRU,
  midiaParaCapaAutomatica,
  midiaUsavel,
  ORIGENS_MIDIA,
  pessoasDaMidia,
  SEGUNDOS_LINK_ARQUIVO,
  SEGUNDOS_LINK_LISTA,
  STATUS_MIDIA,
  type Caixa,
  type MarcacaoMidia,
  type Midia,
  type MidiaGuardada,
  type MidiaMotor,
  type OrigemMidia,
  type Ponto,
  type StatusMidia,
} from "./contrato";
import { aceitaFoto, combinaComNegocio, escolherMidias, importada, midiasParaContexto, textoDoPostParaFoto, type PostParaFoto, type Similaridades } from "./escolha";
import { dHash, DISTANCIA_MESMA_FOTO, distanciaDhash, ErroImagemMidia, mesmaImagem, miniaturaParaIA, prepararImagem, recortarImagem, type ImagemPronta } from "./imagem";
import { imagensDoHtml, LADO_MINIMO_IMPORTADA, MAX_IMAGENS_INSTAGRAM, MAX_IMAGENS_SITE } from "./importar";

export * from "./contrato";

export const BUCKET_MIDIAS = "founders";
/** Mídia que ficou "pendente" por mais que isso: o segundo plano morreu no meio. */
const PENDENTE_MAXIMO_MS = 10 * 60_000;
/** Análises ao mesmo tempo (cada uma é uma chamada de visão). */
const ANALISES_SIMULTANEAS = 3;
/** Quanto o motor espera o embedding dos posts: passou disso, escolhe sem similaridade. */
export const PRAZO_ESCOLHA_MS = 8_000;
/** Fotos que se reanalisam de uma vez quando a pessoa confirma a primeira "sou eu". */
const MAX_REANALISE = 12;
/** Arquivo cru do envio direto que ninguém converteu: apagado no próximo envio depois disso. */
const VIDA_ENVIO_CRU_MS = 3600_000;

export const caminhoDaMidia = (workspaceId: string, id: string) => `midias/${workspaceId}/${id}.jpg`;
export const caminhoDoEnvio = (workspaceId: string, id: string) => `midias/${workspaceId}/envio/${id}`;

export interface NovaMidia {
  id: string;
  origem: OrigemMidia;
  caminho: string;
  url_origem: string | null;
  largura: number;
  altura: number;
  bytes: number;
  sha256: string;
  dhash: string;
}

export type CamposAnalise =
  | { status: "analisada"; analise: MidiaGuardada["analise"]; modelo?: string; largura?: number; altura?: number; bytes?: number }
  | { status: "erro"; erro: string; modelo?: string };

export interface MidiasRepository {
  porSha(scope: Scope, sha256: string): Promise<MidiaGuardada | null>;
  /** Preenche o dhash de mídias antigas (só onde está nulo). */
  gravarDhash(scope: Scope, itens: { id: string; dhash: string }[]): Promise<number>;
  /** Endereços de origem que já viraram mídia (para não baixar de novo). */
  urlsImportadas(scope: Scope, urls: string[]): Promise<Set<string>>;
  subir(scope: Scope, caminho: string, bytes: Buffer, upsert?: boolean): Promise<void>;
  baixar(scope: Scope, caminho: string): Promise<Buffer>;
  remover(scope: Scope, caminhos: string[]): Promise<void>;
  criar(scope: Scope, m: NovaMidia): Promise<{ midia: MidiaGuardada; repetida: boolean } | "limite" | null>;
  atualizar(scope: Scope, id: string, campos: CamposAnalise, embedding: number[] | null): Promise<MidiaGuardada | null>;
  marcar(scope: Scope, id: string, marcacao: MarcacaoMidia | null): Promise<MidiaGuardada | null>;
  /** Devolve o caminho do arquivo apagado, ou null. */
  apagar(scope: Scope, id: string): Promise<string | null>;
  buscar(scope: Scope, id: string): Promise<MidiaGuardada | null>;
  listar(scope: Scope, limite: number): Promise<MidiaGuardada[]>;
  /** Ids das analisadas ainda sem embedding. */
  semEmbedding(scope: Scope, limite: number): Promise<string[]>;
  /** Uma lista de {id, similaridade} por vetor de consulta. */
  similaridades(scope: Scope, vetores: number[][]): Promise<{ id: string; similaridade: number }[][]>;
  marcarUsadas(scope: Scope, ids: string[]): Promise<number>;
  linksAssinados(scope: Scope, caminhos: string[], segundos: number): Promise<Map<string, string>>;
  urlDeEnvio(scope: Scope, caminho: string): Promise<string>;
  /** Arquivos crus da pasta de envio do workspace, com a data de criação. */
  enviosCrus(scope: Scope): Promise<{ caminho: string; criado_em: string | null }[]>;
}

export interface DependenciasMidias {
  analisar: (foto: Buffer, op: { referencias?: Buffer[]; negocio?: NegocioDaConta | null; origem: string }) => Promise<LeituraMidia & { modelo: string }>;
  /** Nome da empresa, resumo do negócio e pilares da conta, para a ideia de post e a comparação de marca. */
  negocio?: (scope: Scope) => Promise<NegocioDaConta | null>;
  analiseDisponivel: () => boolean;
  embeddar: (textos: string[], finalidade: "documento" | "consulta") => Promise<number[][] | null>;
  temEmbeddings: () => boolean;
  segundoPlano: (nome: string, tarefa: () => Promise<unknown>) => void;
  /** Baixa uma imagem pública (site, Instagram) com o fetch seguro. */
  baixarUrl: (url: string) => Promise<Buffer>;
  /** HTML de uma página pública. */
  lerPagina: (url: string) => Promise<{ html: string; url: string }>;
  /** Imagens dos posts públicos de um perfil do Instagram. */
  imagensDoInstagram: (usuario: string) => Promise<string[]>;
  /**
   * R17: o aceite das fotos novas por IA está valendo (dado e não revogado). Sem ele, a foto criada com IA não é entregue ao
   * desenho nem ao editor e ninguém a remarca. Ausente (testes e scripts antigos): sem essa checagem.
   */
  consentimentoDoRosto?: (scope: Scope) => Promise<boolean>;
  agora?: () => number;
}

export interface Recusada {
  nome: string;
  codigo: string;
  motivo: string;
}

export interface ArquivoEnviado {
  nome: string;
  bytes: Uint8Array;
}

/** Espera a promessa até `ms`; passou disso, devolve `padrao` (ela segue rodando). */
async function comPrazo<T>(p: Promise<T>, ms: number, padrao: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const r = await Promise.race([p, new Promise<T>((res) => { timer = setTimeout(() => res(padrao), ms); })]);
  clearTimeout(timer);
  return r;
}

const nomeCurto = (n: string) => (n || "arquivo").replace(/[\r\n]+/g, " ").slice(0, 120);

/** Foto do Instagram que parece ser do founder e ainda espera a resposta dele ("são você?"). */
export const perguntaDoFounder = (m: Pick<MidiaGuardada, "origem" | "status" | "analise" | "marcacao">): boolean =>
  m.origem === "instagram" && m.status === "analisada" && m.marcacao === null && m.analise?.parece_founder === "pendente";

export function createMidiasService(repository: MidiasRepository, deps: DependenciasMidias) {
  /** Foto criada com IA cujo aceite não está valendo: não sai da biblioteca para o desenho nem para o editor. */
  const iaSemAceite = async (scope: Scope, m: Pick<MidiaGuardada, "origem">): Promise<boolean> =>
    m.origem === "gerada_ia" && !!deps.consentimentoDoRosto && !(await deps.consentimentoDoRosto(scope));

  const agora = deps.agora ?? Date.now;

  /** Situação vista pela tela: pendente parada há muito vira erro "interrompida". */
  function paraTela(m: MidiaGuardada, url: string | null, combina?: number, repetida = false, fora = false): Midia {
    const parada = m.status === "pendente" && agora() - Date.parse(m.criado_em) > PENDENTE_MAXIMO_MS;
    return {
      id: m.id, origem: m.origem, url, largura: m.largura, altura: m.altura,
      status: parada ? "erro" : m.status, erro: parada ? "interrompida" : m.status === "erro" ? m.erro ?? "falhou" : null,
      analise: m.analise, marcacao: m.marcacao, pessoas: pessoasDaMidia(m), usada_em: m.usada_em, criado_em: m.criado_em,
      ...(combina !== undefined ? { combina: Math.round(combina * 1000) / 1000 } : {}),
      ...(repetida ? { repetida: true as const } : {}),
      ...(fora ? { fora_do_negocio: true as const } : {}),
      ...(perguntaDoFounder(m) ? { pergunta_founder: true as const } : {}),
    };
  }

  /** Nomes da conta por workspace, por 5 minutos: a tela consulta a lista a cada poucos segundos. */
  const nomesGuardados = new Map<string, { vale_ate: number; nomes: Promise<string[]> }>();
  function nomesDaConta(scope: Scope): Promise<string[]> {
    const g = nomesGuardados.get(scope.workspaceId);
    if (g && g.vale_ate > agora()) return g.nomes;
    const nomes = (deps.negocio?.(scope) ?? Promise.resolve(null)).then((n) => n?.nomes ?? [], () => []);
    nomesGuardados.set(scope.workspaceId, { vale_ate: agora() + 5 * 60_000, nomes });
    if (nomesGuardados.size > 200) nomesGuardados.delete(nomesGuardados.keys().next().value!);
    // Sem nome (conta ainda sem contexto, ou falha): não guarda, tenta de novo na próxima leitura.
    void nomes.then((n) => { if (!n.length) nomesGuardados.delete(scope.workspaceId); });
    return nomes;
  }

  /**
   * Análise anterior à regra: foto com marca de outra empresa cuja ideia atribui a foto à conta (cita o nome dela) perde
   * a ideia, na resposta e no banco (uma vez só, sem nova visão). As demais passam iguais.
   */
  async function corrigirIdeias(scope: Scope, midias: MidiaGuardada[]): Promise<MidiaGuardada[]> {
    const suspeitas = midias.filter((m) => m.status === "analisada" && m.analise?.marca_outra && m.analise.ideia_de_post);
    if (!suspeitas.length) return midias;
    const nomes = await nomesDaConta(scope);
    const erradas = new Set(suspeitas.filter((m) => ideiaCitaAConta(m.analise!.ideia_de_post, nomes)).map((m) => m.id));
    if (!erradas.size) return midias;
    return Promise.all(midias.map(async (m) => {
      if (!erradas.has(m.id)) return m;
      const analise = { ...m.analise!, ideia_de_post: "" };
      await repository.atualizar(scope, m.id, { status: "analisada", analise }, null)
        .catch((e: unknown) => console.error(`[midias] ideia não corrigida ${e instanceof Error ? e.name : "erro"}`));
      return { ...m, analise };
    }));
  }

  async function comLinks(scope: Scope, lidas: MidiaGuardada[], combina?: Map<string, number>, repetidas?: Set<string>, fora?: Set<string>): Promise<Midia[]> {
    const midias = await corrigirIdeias(scope, lidas);
    const links = midias.length ? await repository.linksAssinados(scope, midias.map(caminhoVisivel), SEGUNDOS_LINK_LISTA).catch(() => new Map<string, string>()) : new Map<string, string>();
    return midias.map((m) => paraTela(m, links.get(caminhoVisivel(m)) ?? null, combina ? combina.get(m.id) ?? 0 : undefined, repetidas?.has(m.id), fora?.has(m.id)));
  }

  /**
   * A mesma foto já na biblioteca em outro tamanho ou formato: dHash a até DISTANCIA_MESMA_FOTO bits. Antes, preenche
   * o dhash das mídias antigas que ainda não têm (até 30 por vez).
   */
  async function mesmaFoto(scope: Scope, img: ImagemPronta): Promise<MidiaGuardada | null> {
    const todas = await repository.listar(scope, 500);
    const sem = todas.filter((m) => !m.dhash).slice(0, 30);
    if (sem.length) {
      const novos: { id: string; dhash: string }[] = [];
      for (const m of sem) {
        try {
          m.dhash = await dHash(await repository.baixar(scope, m.caminho));
          novos.push({ id: m.id, dhash: m.dhash });
        } catch {
          /* arquivo sumiu: fica sem */
        }
      }
      if (novos.length) await repository.gravarDhash(scope, novos).catch(() => 0);
    }
    // As mais parecidas pelo dHash (até 3) passam pela confirmação de proporção e cor contra o original guardado.
    const perto = todas
      .flatMap((m) => (m.dhash ? [{ m, d: distanciaDhash(m.dhash, img.dhash) }] : []))
      .filter((x) => x.d <= DISTANCIA_MESMA_FOTO)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    for (const { m } of perto) {
      const guardada = await repository.baixar(scope, m.caminho).catch(() => null);
      if (guardada && (await mesmaImagem(guardada, img.bytes))) return m;
    }
    return null;
  }

  /** Guarda uma imagem já convertida: repetida devolve a que existe; nova sobe e é registrada como "pendente". */
  async function guardar(scope: Scope, img: ImagemPronta, origem: OrigemMidia, urlOrigem: string | null): Promise<{ midia: MidiaGuardada; nova: boolean }> {
    const existente = (await repository.porSha(scope, img.sha256)) ?? (await mesmaFoto(scope, img));
    if (existente) return { midia: existente, nova: false };
    const id = randomUUID();
    const caminho = caminhoDaMidia(scope.workspaceId, id);
    await repository.subir(scope, caminho, img.bytes);
    const r = await repository.criar(scope, { id, origem, caminho, url_origem: urlOrigem, largura: img.largura, altura: img.altura, bytes: img.bytes.byteLength, sha256: img.sha256, dhash: img.dhash });
    if (r === "limite" || !r || r.repetida) await repository.remover(scope, [caminho]).catch(() => undefined);
    if (r === "limite") throw new WorkspaceError(429, "limite_midias", "Você chegou ao limite de fotos por agora. Tente de novo em uma hora.");
    if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
    return { midia: r.midia, nova: !r.repetida };
  }

  /** Converte e guarda uma lista de arquivos; cada falha vira uma recusa, sem derrubar as outras. */
  async function guardarVarios(scope: Scope, arquivos: { nome: string; bytes: Uint8Array; url?: string }[], origem: OrigemMidia, ladoMinimo = 0) {
    const midias: MidiaGuardada[] = [];
    const novas: string[] = [];
    const repetidas = new Set<string>();
    const recusadas: Recusada[] = [];
    for (const a of arquivos) {
      try {
        if (a.bytes.byteLength > MAX_BYTES_CRU) throw new ErroImagemMidia("formato", "Arquivo acima de 15 MB.");
        const img = await prepararImagem(a.bytes);
        if (Math.min(img.largura, img.altura) < ladoMinimo) throw new ErroImagemMidia("pequena", "Imagem pequena demais.");
        const r = await guardar(scope, img, origem, a.url ?? null);
        if (!midias.some((x) => x.id === r.midia.id)) midias.push(r.midia);
        if (r.nova) novas.push(r.midia.id);
        else repetidas.add(r.midia.id);
      } catch (e) {
        if (e instanceof WorkspaceError && e.status === 429) {
          recusadas.push({ nome: nomeCurto(a.nome), codigo: "limite_midias", motivo: e.message });
          continue;
        }
        if (!(e instanceof ErroImagemMidia)) console.error(`[midias] envio falhou ${e instanceof Error ? e.name : "erro"}`);
        recusadas.push({
          nome: nomeCurto(a.nome),
          codigo: e instanceof ErroImagemMidia ? e.codigo : "falhou",
          motivo: e instanceof ErroImagemMidia ? e.message : "Não deu para guardar esta foto agora. Tente de novo.",
        });
      }
    }
    if (novas.length) deps.segundoPlano("análise", () => analisarVarias(scope, novas));
    return { midias, recusadas, repetidas };
  }

  /** Miniaturas das fotos confirmadas como "sou eu" (até 2), para a IA comparar a pessoa, com os ids delas. */
  async function referencias(scope: Scope): Promise<{ ids: string[]; fotos: Buffer[] }> {
    // Só foto real enviada pela pessoa: foto criada com IA nunca serve de referência (o rosto não pode derivar).
    const confirmadas = (await repository.listar(scope, 200)).filter((m) => m.marcacao === "founder" && m.origem === "upload").slice(0, 2);
    const out = { ids: [] as string[], fotos: [] as Buffer[] };
    for (const m of confirmadas) {
      try {
        out.fotos.push(await miniaturaParaIA(await repository.baixar(scope, caminhoVisivel(m)), 384));
        out.ids.push(m.id);
      } catch {
        /* sem essa referência */
      }
    }
    return out;
  }

  /**
   * Analisa uma mídia: visão sobre o ORIGINAL, que nunca é sobrescrito. Captura de tela: o recorte sai do original e
   * fica à parte (<id>.recorte.jpg), então reanalisar nunca recorta duas vezes; sem recorte, o antigo é apagado.
   * largura e altura passam a ser as do arquivo que a tela vê. Devolve o texto do embedding ou null.
   */
  async function analisarUma(scope: Scope, id: string, refs: { ids: string[]; fotos: Buffer[] }, negocio: NegocioDaConta | null): Promise<{ id: string; texto: string; analise: NonNullable<MidiaGuardada["analise"]>; modelo: string; medidas: { largura: number; altura: number; bytes: number } } | null> {
    const m = await repository.buscar(scope, id);
    if (!m) return null;
    try {
      const original = await repository.baixar(scope, m.caminho);
      // Referência para a foto enviada pela pessoa e para a do Instagram dela (R17), e nunca a própria foto.
      const proprias = refs.ids.map((r, k) => [r, refs.fotos[k]] as const).filter(([r]) => r !== m.id);
      const comRefs = m.origem === "upload" || m.origem === "instagram" ? { ids: proprias.map(([r]) => r), fotos: proprias.map(([, f]) => f) } : { ids: [] as string[], fotos: [] as Buffer[] };
      const lida = await deps.analisar(await miniaturaParaIA(original), { referencias: comRefs.fotos, origem: m.origem, negocio });
      let medidas: { largura: number; altura: number; bytes: number };
      if (lida.recorte) {
        const cortada = await recortarImagem(original, lida.recorte);
        await repository.subir(scope, caminhoDoRecorte(m.caminho), cortada.bytes, true);
        medidas = { largura: cortada.largura, altura: cortada.altura, bytes: cortada.bytes.byteLength };
      } else {
        if (m.analise?.recorte) await repository.remover(scope, [caminhoDoRecorte(m.caminho)]).catch(() => undefined);
        const meta = await sharp(original).metadata();
        medidas = { largura: meta.width ?? m.largura, altura: meta.height ?? m.altura, bytes: original.byteLength };
      }
      // A liberação da marca pela pessoa vale enquanto a marca lida for a mesma.
      const liberada = !!m.analise?.marca_liberada && !!lida.analise.marca_outra && m.analise.marca_outra === lida.analise.marca_outra;
      const analise = {
        ...lida.analise, recorte: lida.recorte,
        ...(comRefs.ids.length ? { referencias: comRefs.ids } : {}),
        ...(liberada ? { marca_liberada: true } : {}),
        // R17: quem respondeu "não" ao "são você?" não é perguntado de novo pela reanálise.
        ...(m.analise?.parece_founder === "nao" ? { parece_founder: "nao" as const } : {}),
      };
      return { id, texto: textoDoEmbedding(lida.analise), analise, modelo: lida.modelo, medidas };
    } catch (e) {
      console.error(`[midias] análise falhou ${e instanceof Error ? e.name : "erro"}`);
      await repository.atualizar(scope, id, { status: "erro", erro: "analise_falhou" }, null).catch(() => null);
      return null;
    }
  }

  /** Segundo plano: analisa (3 por vez), gera os embeddings numa chamada só e grava. */
  async function analisarVarias(scope: Scope, ids: string[]): Promise<number> {
    if (!deps.analiseDisponivel()) {
      for (const id of ids) await repository.atualizar(scope, id, { status: "erro", erro: "analise_indisponivel" }, null).catch(() => null);
      return 0;
    }
    const inicio = agora();
    const [refs, negocio] = await Promise.all([
      referencias(scope).catch(() => ({ ids: [] as string[], fotos: [] as Buffer[] })),
      (deps.negocio?.(scope) ?? Promise.resolve(null)).catch(() => null),
    ]);
    const lidas: NonNullable<Awaited<ReturnType<typeof analisarUma>>>[] = [];
    for (let i = 0; i < ids.length; i += ANALISES_SIMULTANEAS) {
      const parte = await Promise.all(ids.slice(i, i + ANALISES_SIMULTANEAS).map((id) => analisarUma(scope, id, refs, negocio)));
      for (const l of parte) if (l) lidas.push(l);
    }
    const vetores = lidas.length ? await deps.embeddar(lidas.map((l) => l.texto), "documento") : null;
    let gravadas = 0;
    for (const [k, l] of lidas.entries()) {
      const r = await repository.atualizar(scope, l.id, { status: "analisada", analise: l.analise, modelo: l.modelo, ...l.medidas }, vetores?.[k] ?? null).catch(() => null);
      if (r) gravadas++;
    }
    console.info(`[midias] análise: ${gravadas} de ${ids.length} fotos em ${agora() - inicio}ms${refs.ids.length ? ` (com ${refs.ids.length} referências)` : ""}`);
    return gravadas;
  }

  /** Embedding das analisadas que ficaram sem (limite de taxa do provedor): uma chamada para até 30. */
  async function completarEmbeddings(scope: Scope): Promise<number> {
    if (!deps.temEmbeddings()) return 0;
    const ids = await repository.semEmbedding(scope, 30);
    if (!ids.length) return 0;
    const midias = (await Promise.all(ids.map((id) => repository.buscar(scope, id)))).filter((m): m is MidiaGuardada => !!m?.analise);
    if (!midias.length) return 0;
    const vetores = await deps.embeddar(midias.map((m) => textoDoEmbedding(m.analise!)), "documento");
    if (!vetores) return 0;
    let n = 0;
    for (const [k, m] of midias.entries()) {
      if (await repository.atualizar(scope, m.id, { status: "analisada", analise: m.analise }, vetores[k]).catch(() => null)) n++;
    }
    return n;
  }

  /** Apaga os crus da pasta de envio com mais de 1 h. Falha só vai para o log: não segura o envio novo. */
  async function limparEnviosVelhos(scope: Scope): Promise<void> {
    try {
      const velhos = (await repository.enviosCrus(scope))
        .filter((e) => !e.criado_em || agora() - Date.parse(e.criado_em) > VIDA_ENVIO_CRU_MS)
        .map((e) => e.caminho);
      if (velhos.length) await repository.remover(scope, velhos);
    } catch (e) {
      console.error(`[midias] limpeza dos envios falhou ${e instanceof Error ? e.name : "erro"}`);
    }
  }

  /** Similaridade de cada texto com cada mídia, pelo embedding. null sem provedor ou com falha. */
  async function similaridades(scope: Scope, textos: { chave: string; texto: string }[]): Promise<Similaridades | null> {
    if (!textos.length || !deps.temEmbeddings()) return null;
    const vetores = await deps.embeddar(textos.map((t) => t.texto), "consulta");
    if (!vetores) return null;
    const listas = await repository.similaridades(scope, vetores);
    const out: Similaridades = new Map();
    textos.forEach((t, k) => out.set(t.chave, new Map((listas[k] ?? []).map((x) => [x.id, x.similaridade]))));
    return out;
  }

  /** Texto do negócio para comparar com as fotos: o que a empresa faz e os pilares. */
  const textoDoNegocio = (n: NegocioDaConta | null) => [n?.negocio ?? "", (n?.pilares ?? []).slice(0, 8).join("; ")].filter((x) => x.trim()).join("\n").slice(0, 1500);

  /**
   * Só as fotos que combinam com o negócio (combinaComNegocio). Uma consulta de embedding com o texto do negócio, com
   * prazo. Sem texto do negócio na conta, vale só a ideia de post da análise; com o texto, mas a consulta falhou ou
   * passou do prazo, a foto importada fica fora (a capa ilustrativa é o padrão seguro).
   */
  async function doNegocio(scope: Scope, midias: MidiaGuardada[]): Promise<MidiaGuardada[]> {
    if (!midias.some((m) => importada(m) && pessoasDaMidia(m) !== "founder")) return midias;
    const texto = textoDoNegocio(await (deps.negocio?.(scope) ?? Promise.resolve(null)).catch(() => null));
    const sim = texto ? await comPrazo(similaridades(scope, [{ chave: "negocio", texto }]).catch(() => null), 5_000, null) : null;
    const doNeg = sim?.get("negocio");
    const ficam = midias.filter((m) => combinaComNegocio(m, doNeg ? doNeg.get(m.id) ?? null : texto ? null : undefined));
    if (ficam.length < midias.length) console.info(`[midias] ${midias.length - ficam.length} fotos importadas fora do negócio ficaram fora da capa`);
    return ficam;
  }

  /** Similaridade com o negócio por conta, por 5 minutos: a tela consulta a lista a cada poucos segundos. */
  const negocioGuardado = new Map<string, { vale_ate: number; texto: string; sims: Map<string, number> }>();

  /**
   * As fotos analisadas que a capa recusa pelo negócio (combinaComNegocio), para a tela "Suas fotos" mostrar no fim.
   * Mesmo critério do motor, com uma diferença: se a consulta de embedding falha, nenhuma foto é marcada (a tela não
   * esconde foto por uma falha passageira; o motor, sim, deixa a importada fora).
   */
  async function foraDoNegocio(scope: Scope, midias: MidiaGuardada[]): Promise<Set<string>> {
    const candidatas = midias.filter((m) => m.status === "analisada" && m.analise && importada(m) && pessoasDaMidia(m) !== "founder" && m.analise.negocio_liberado !== true);
    if (!candidatas.length) return new Set();
    const texto = textoDoNegocio(await (deps.negocio?.(scope) ?? Promise.resolve(null)).catch(() => null));
    let sims: Map<string, number> | null = null;
    if (texto) {
      const g = negocioGuardado.get(scope.workspaceId);
      if (g && g.vale_ate > agora() && g.texto === texto && candidatas.every((m) => g.sims.has(m.id))) sims = g.sims;
      else {
        const r = await comPrazo(similaridades(scope, [{ chave: "negocio", texto }]).catch(() => null), 5_000, null);
        sims = r?.get("negocio") ?? null;
        if (sims) {
          negocioGuardado.set(scope.workspaceId, { vale_ate: agora() + 5 * 60_000, texto, sims });
          if (negocioGuardado.size > 200) negocioGuardado.delete(negocioGuardado.keys().next().value!);
        }
      }
    }
    // Sem texto do negócio: vale a ideia da análise. Consulta falhou: ninguém é marcado.
    if (texto && !sims) return new Set();
    return new Set(candidatas.filter((m) => !combinaComNegocio(m, sims ? sims.get(m.id) ?? null : undefined)).map((m) => m.id));
  }

  const service = {
    /** Recebe arquivos (multipart) e responde com as mídias guardadas ("pendente") e as recusadas. */
    async enviar(scope: Scope, arquivos: ArquivoEnviado[]): Promise<{ midias: Midia[]; recusadas: Recusada[] }> {
      validScope(scope);
      if (!arquivos.length || arquivos.length > MAX_ARQUIVOS_POR_ENVIO)
        throw new WorkspaceError(400, "invalid_body", `Envie de 1 a ${MAX_ARQUIVOS_POR_ENVIO} fotos por vez.`);
      const r = await guardarVarios(scope, arquivos, "upload");
      return { midias: await comLinks(scope, r.midias, undefined, r.repetidas), recusadas: r.recusadas };
    },

    /**
     * Envio direto ao bucket (arquivo cru até 15 MB): devolve o id e o link para o PUT do arquivo. Antes, apaga os crus
     * da conta com mais de 1 h (enviados e nunca convertidos) e reserva o limite de links por hora (`antesDeGastar`).
     */
    async prepararEnvio(scope: Scope, arquivo: { nome: string; tipo: string; bytes: number }, antesDeGastar?: () => Promise<void>): Promise<{ id: string; url_envio: string }> {
      validScope(scope);
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(arquivo.tipo)) throw new WorkspaceError(415, "formato", "Formato não aceito. Envie JPEG, PNG, WebP ou HEIC.");
      if (!(arquivo.bytes > 0) || arquivo.bytes > MAX_BYTES_CRU) throw new WorkspaceError(413, "grande", "A foto passou de 15 MB.");
      await limparEnviosVelhos(scope);
      await antesDeGastar?.();
      const id = randomUUID();
      return { id, url_envio: await repository.urlDeEnvio(scope, caminhoDoEnvio(scope.workspaceId, id)) };
    },

    /** Converte os arquivos já enviados direto ao bucket e apaga o cru. */
    async concluirEnvios(scope: Scope, ids: string[]): Promise<{ midias: Midia[]; recusadas: Recusada[] }> {
      validScope(scope);
      const validos = [...new Set(ids)].filter((id) => z.uuid().safeParse(id).success);
      if (!validos.length || validos.length > MAX_ARQUIVOS_POR_ENVIO) throw new WorkspaceError(400, "invalid_body", "Envios inválidos.");
      const arquivos: { nome: string; bytes: Uint8Array }[] = [];
      const recusadas: Recusada[] = [];
      for (const id of validos) {
        try {
          arquivos.push({ nome: id, bytes: await repository.baixar(scope, caminhoDoEnvio(scope.workspaceId, id)) });
        } catch {
          recusadas.push({ nome: id, codigo: "envio_missing", motivo: "O arquivo não chegou. Envie de novo." });
        }
      }
      const r = await guardarVarios(scope, arquivos, "upload");
      await repository.remover(scope, validos.map((id) => caminhoDoEnvio(scope.workspaceId, id))).catch(() => undefined);
      return { midias: await comLinks(scope, r.midias, undefined, r.repetidas), recusadas: [...recusadas, ...r.recusadas] };
    },

    /**
     * Lista as mídias; com `para`, ordena pelo que combina com o texto (e cada uma vem com `combina`). `status` filtra
     * pela situação; `usaveis` deixa só as que podem ir para um post (analisadas, qualidade 3 ou mais, sem "não usar").
     */
    async listar(scope: Scope, op: { limite?: number; para?: string; status?: StatusMidia; usaveis?: boolean } = {}): Promise<Midia[]> {
      validScope(scope);
      const limite = Math.min(200, Math.max(1, op.limite ?? 100));
      const filtrar = op.status || op.usaveis;
      const lidas = (await repository.listar(scope, filtrar ? 200 : limite))
        .filter((m) => (!op.status || m.status === op.status) && (!op.usaveis || midiaUsavel(m)));
      // Painel Fotos (usaveis): a que o motor pode usar sozinho primeiro; marca de outra empresa por último.
      const midias = (op.usaveis ? [...lidas].sort((a, b) => Number(midiaParaCapaAutomatica(b)) - Number(midiaParaCapaAutomatica(a))) : lidas).slice(0, limite);
      const para = op.para?.trim();
      // "Suas fotos": a importada que não combina com o negócio vai para o fim, marcada (a ordem do resto não muda).
      const fora = await foraDoNegocio(scope, midias).catch(() => new Set<string>());
      if (!para) {
        const ordem = fora.size ? [...midias.filter((m) => !fora.has(m.id)), ...midias.filter((m) => fora.has(m.id))] : midias;
        return comLinks(scope, ordem, undefined, undefined, fora);
      }
      const sim = await comPrazo(similaridades(scope, [{ chave: "para", texto: para }]).catch(() => null), PRAZO_ESCOLHA_MS, null);
      const combina = sim?.get("para") ?? new Map<string, number>();
      const ordem = [...midias].sort((a, b) => Number(midiaUsavel(b)) - Number(midiaUsavel(a))
        || Number(fora.has(a.id)) - Number(fora.has(b.id))
        || Number(midiaParaCapaAutomatica(b)) - Number(midiaParaCapaAutomatica(a)) || (combina.get(b.id) ?? 0) - (combina.get(a.id) ?? 0));
      return comLinks(scope, ordem, combina, undefined, fora);
    },

    async buscar(scope: Scope, id: string): Promise<Midia> {
      validScope(scope);
      const m = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!m) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      return (await comLinks(scope, [m]))[0];
    },

    /**
     * "Sou eu", "é da equipe", "não usar" ou null. A primeira foto confirmada como "sou eu" vira referência: as fotos
     * com pessoa "desconhecida" são reanalisadas em segundo plano para achar o founder nelas.
     */
    async marcar(scope: Scope, id: string, marcacao: MarcacaoMidia | null, antesDeGastar?: () => Promise<void>): Promise<Midia> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      // R17: a foto criada com IA, sem o aceite valendo, só pode ficar em "não usar" (senão voltaria ao pool de rostos).
      if (marcacao !== "nao_usar") {
        const atual = await repository.buscar(scope, id);
        if (atual && (await iaSemAceite(scope, atual))) throw new WorkspaceError(409, "sem_consentimento", "Esta foto foi criada com uma autorização que está desligada. Autorize de novo em Suas fotos para voltar a usá-la.");
      }
      const antes = marcacao === "founder" ? await repository.listar(scope, 200) : [];
      const m = await repository.marcar(scope, id, marcacao);
      if (!m) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      if (marcacao === "founder" && !antes.some((x) => x.marcacao === "founder" && x.id !== id)) {
        // Foto já analisada com esta referência não paga de novo: alternar a marcação não repete a reanálise.
        const reanalisar = antes
          .filter((x) => x.id !== id && (x.origem === "upload" || x.origem === "instagram") && x.status === "analisada" && x.marcacao === null && x.analise?.pessoas === "desconhecido"
            && x.analise.parece_founder !== "nao" && !x.analise.referencias?.includes(id))
          .slice(0, MAX_REANALISE)
          .map((x) => x.id);
        if (reanalisar.length) {
          // A marcação vale mesmo sem limite de IA sobrando: só a reanálise fica para depois.
          const liberado = await (antesDeGastar?.() ?? Promise.resolve()).then(() => true, (e: unknown) => {
            console.info(`[midias] reanálise adiada: ${e instanceof PrivateHttpError ? e.code : "erro"}`);
            return false;
          });
          if (liberado) deps.segundoPlano("reanálise", () => analisarVarias(scope, reanalisar));
        }
      }
      return (await comLinks(scope, [m]))[0];
    },

    /**
     * A pessoa decide sobre a marca de outra empresa na foto: true libera a foto para o motor pôr sozinho na capa,
     * false volta a evitar. Só para foto analisada com marca de outra empresa.
     */
    async usarMarca(scope: Scope, id: string, usar: boolean): Promise<Midia> {
      validScope(scope);
      const m = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!m) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      if (m.status !== "analisada" || !m.analise?.marca_outra) throw new WorkspaceError(409, "sem_marca", "Esta foto não tem marca de outra empresa.");
      const { marca_liberada: _l, ...resto } = m.analise;
      void _l;
      const r = await repository.atualizar(scope, id, { status: "analisada", analise: usar ? { ...resto, marca_liberada: true } : resto }, null);
      if (!r) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      return (await comLinks(scope, [r]))[0];
    },

    /**
     * "Usar mesmo assim": a pessoa libera a foto importada que não combina com o negócio (o motor passa a poder usar e a
     * tela tira do fim); false volta a evitar. Só para foto analisada vinda do site ou do Instagram.
     */
    async usarMesmoAssim(scope: Scope, id: string, usar: boolean): Promise<Midia> {
      validScope(scope);
      const m = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!m) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      if (m.status !== "analisada" || !m.analise || !importada(m)) throw new WorkspaceError(409, "nao_importada", "Só vale para foto que veio do site ou do Instagram.");
      const { negocio_liberado: _l, ...resto } = m.analise;
      void _l;
      const r = await repository.atualizar(scope, id, { status: "analisada", analise: usar ? { ...resto, negocio_liberado: true } : resto }, null);
      if (!r) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      return (await comLinks(scope, [r], undefined, undefined, usar ? undefined : await foraDoNegocio(scope, [r]).catch(() => new Set<string>())))[0];
    },

    /**
     * Das fotos com estes ids, as que não combinam com o negócio (o mesmo foraDoNegocio da lista "Suas fotos", que
     * respeita o "Usar mesmo assim"). A leitura da pauta usa para bloquear a capa antiga com foto de catálogo
     * (Rodada 8.2, Ocre). Nunca lança: falha vira conjunto vazio.
     */
    /**
     * "São você?" (R17): o founder responde sobre uma foto do Instagram que parece ser dele. Sim: vira "Sou eu" pelo mesmo
     * caminho da marcação (limites e reanálise incluídos). Não: a pergunta fecha e não volta; a foto não é marcada (pode ser
     * da equipe ou de um cliente). Só vale com a pergunta pendente.
     */
    async responderSeEVoce(scope: Scope, id: string, sou: boolean, antesDeGastar?: () => Promise<void>): Promise<Midia> {
      validScope(scope);
      const m = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!m) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      if (!perguntaDoFounder(m)) throw new WorkspaceError(409, "sem_pergunta", "Esta foto não está esperando a pergunta \"são você?\".");
      if (sou) return this.marcar(scope, id, "founder", antesDeGastar);
      const r = await repository.atualizar(scope, id, { status: "analisada", analise: { ...m.analise!, parece_founder: "nao" } }, null);
      if (!r) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      return (await comLinks(scope, [r]))[0];
    },

    async idsForaDoNegocio(scope: Scope, ids: string[]): Promise<Set<string>> {
      validScope(scope);
      const pedidos = new Set(ids.filter((id) => z.uuid().safeParse(id).success));
      if (!pedidos.size) return new Set();
      const midias = (await repository.listar(scope, 200).catch(() => [] as MidiaGuardada[])).filter((m) => pedidos.has(m.id));
      return foraDoNegocio(scope, midias).catch(() => new Set<string>());
    },

    async apagar(scope: Scope, id: string): Promise<void> {
      validScope(scope);
      const caminho = z.uuid().safeParse(id).success ? await repository.apagar(scope, id) : null;
      if (!caminho) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      await repository.remover(scope, [caminho, caminhoDoRecorte(caminho)]).catch((e: unknown) => console.error(`[midias] arquivo não apagado ${e instanceof Error ? e.name : "erro"}`));
    },

    /** Link assinado de 10 minutos para o arquivo (editor, <img>). */
    async linkDoArquivo(scope: Scope, id: string): Promise<string> {
      validScope(scope);
      const m = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!m || (await iaSemAceite(scope, m))) throw new WorkspaceError(404, "not_found", "Foto não encontrada.");
      const url = (await repository.linksAssinados(scope, [caminhoVisivel(m)], SEGUNDOS_LINK_ARQUIVO)).get(caminhoVisivel(m));
      if (!url) unavailable();
      return url;
    },

    /**
     * A foto como data URI JPEG (lado maior `lado`, padrão 1600), para o desenho no servidor (Satori), só do dono.
     * null quando não existe ou não é do workspace.
     */
    async dataUri(scope: Scope, id: string, op: { lado?: number } = {}): Promise<{ uri: string; largura: number; altura: number; rosto: Caixa | null; foco: Ponto; gerada_ia: boolean } | null> {
      validScope(scope);
      const m = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!m || (await iaSemAceite(scope, m))) return null;
      const lado = Math.min(2048, Math.max(256, Math.round(op.lado ?? 1600)));
      const { data, info } = await sharp(await repository.baixar(scope, caminhoVisivel(m)))
        .resize({ width: lado, height: lado, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 86 })
        .toBuffer({ resolveWithObject: true });
      return {
        uri: `data:image/jpeg;base64,${data.toString("base64")}`,
        largura: info.width, altura: info.height,
        rosto: m.analise?.rosto ?? null, foco: m.analise?.foco ?? { x: 0.5, y: 0.5 },
        // Foto criada com IA: a marca interna que as travas e o aviso ao founder usam. O arquivo baixado não leva metadado de IA (decisão do Bruno, 06/10; rosto/provedor.ts, ROTULAR_ARQUIVO_COMO_IA).
        gerada_ia: m.origem === "gerada_ia",
      };
    },

    /**
     * Importa as fotos que já existem: do site (og:image e fotos grandes) e dos posts públicos do Instagram. Endereço
     * já importado não é baixado de novo; imagem pequena (ícone, selo) fica de fora.
     */
    async importar(scope: Scope, op: { site?: string | null; instagram?: string | null; imagensInstagram?: string[] }): Promise<{ midias: Midia[]; recusadas: Recusada[] }> {
      validScope(scope);
      const alvos: { url: string; origem: OrigemMidia }[] = [];
      if (op.site) {
        try {
          const pagina = await deps.lerPagina(op.site);
          for (const url of imagensDoHtml(pagina.html, pagina.url, MAX_IMAGENS_SITE)) alvos.push({ url, origem: "site" });
        } catch {
          /* site fora do ar: segue com o resto */
        }
      }
      const doIg = [...(op.imagensInstagram ?? [])];
      if (op.instagram) doIg.push(...(await deps.imagensDoInstagram(op.instagram).catch(() => [] as string[])));
      for (const url of [...new Set(doIg)].slice(0, MAX_IMAGENS_INSTAGRAM)) alvos.push({ url, origem: "instagram" });
      if (!alvos.length) return { midias: [], recusadas: [] };
      const ja = await repository.urlsImportadas(scope, alvos.map((a) => a.url));
      const novos = alvos.filter((a) => !ja.has(a.url));
      const midias: Midia[] = [];
      const recusadas: Recusada[] = [];
      for (const origem of ORIGENS_MIDIA) {
        const destes = novos.filter((a) => a.origem === origem);
        if (!destes.length) continue;
        const baixados: { nome: string; bytes: Uint8Array; url: string }[] = [];
        for (const a of destes) {
          try {
            baixados.push({ nome: a.url, bytes: await deps.baixarUrl(a.url), url: a.url });
          } catch {
            recusadas.push({ nome: nomeCurto(a.url), codigo: "download", motivo: "Não deu para baixar esta imagem." });
          }
        }
        const r = await guardarVarios(scope, baixados, origem, LADO_MINIMO_IMPORTADA);
        midias.push(...(await comLinks(scope, r.midias, undefined, r.repetidas)));
        recusadas.push(...r.recusadas);
      }
      console.info(`[midias] importação: ${midias.length} fotos, ${recusadas.length} recusadas, ${alvos.length - novos.length} já estavam`);
      return { midias, recusadas };
    },

    // ---------- Motor ----------

    /**
     * Mídias para o motor: todas as usáveis que combinam com o negócio (para a escolha) e as até 8 que vão no CONTEXTO.
     * Completa antes, com prazo, o embedding das que ficaram sem.
     */
    async paraMotor(scope: Scope): Promise<{ todas: MidiaGuardada[]; contexto: MidiaMotor[] }> {
      validScope(scope);
      await comPrazo(completarEmbeddings(scope).catch(() => 0), 5_000, 0);
      const todas = await doNegocio(scope, (await corrigirIdeias(scope, await repository.listar(scope, 200))).filter(midiaParaCapaAutomatica));
      const contexto = midiasParaContexto(todas).map((m) => ({
        id: m.id,
        pessoas: pessoasDaMidia(m) ?? "desconhecido",
        ...(m.origem === "gerada_ia" ? { gerada_ia: true as const } : {}),
        ...(m.analise!.cena ? { cena: m.analise!.cena } : {}),
        descricao: m.analise!.descricao,
        ideia_de_post: m.analise!.ideia_de_post,
        serve_para: m.analise!.serve_para,
      }));
      return { todas, contexto };
    },

    /** Escolhe a foto de cada post (ver escolha.ts). Similaridade com prazo; sem ela, só a regra do trilho. */
    async escolherParaPosts(
      scope: Scope,
      posts: (PostParaFoto & { gancho: string; slides?: { titulo: string; texto: string }[]; direcao_capa?: { cena: string } })[],
      todas: MidiaGuardada[],
      enviadas: Set<string>,
    ): Promise<Map<string, string>> {
      validScope(scope);
      if (!todas.length) return new Map();
      const candidatos = posts.filter(aceitaFoto).slice(0, 12);
      const sim = await comPrazo(
        similaridades(scope, candidatos.map((p) => ({ chave: p.id, texto: textoDoPostParaFoto(p) }))).catch(() => null),
        PRAZO_ESCOLHA_MS,
        null,
      );
      const escolha = escolherMidias(candidatos, todas, sim, enviadas);
      return new Map([...escolha].map(([post, m]) => [post, m.id]));
    },

    async marcarUsadas(scope: Scope, ids: string[]): Promise<number> {
      validScope(scope);
      const validos = [...new Set(ids)].filter((id) => z.uuid().safeParse(id).success).slice(0, 30);
      return validos.length ? repository.marcarUsadas(scope, validos) : 0;
    },

    /** Reanalisa (testes e reparo). */
    analisarVarias,
  };
  return service;
}

// ---------- Repositório Supabase ----------

const COLUNAS = "id, workspace_id, origem, caminho, url_origem, largura, altura, status, erro, analise, marcacao, usada_em, ultimo_uso, criado_em, dhash";
const linhaSchema = z.object({
  id: z.uuid(),
  workspace_id: z.uuid(),
  origem: z.enum(ORIGENS_MIDIA),
  caminho: z.string().min(1),
  url_origem: z.string().nullable(),
  largura: z.number().int(),
  altura: z.number().int(),
  status: z.enum(STATUS_MIDIA),
  erro: z.string().nullable(),
  analise: z.unknown().nullable(),
  marcacao: z.enum(MARCACOES_MIDIA).nullable(),
  usada_em: z.number().int().nonnegative(),
  ultimo_uso: z.string().nullable(),
  criado_em: z.string(),
  dhash: z.string().regex(/^[0-9a-f]{16}$/).nullable().optional().catch(null),
});

export function midiaDaLinha(data: unknown, scope: Scope): MidiaGuardada {
  const r = linhaSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId || !r.data.caminho.startsWith(`midias/${scope.workspaceId}/`)) unavailable();
  const { workspace_id: _ws, analise, ...m } = r.data;
  void _ws;
  const a = analise ? analiseMidiaSchema.safeParse(analise) : null;
  return { ...m, analise: a?.success ? a.data : null };
}

const vetorTexto = (v: number[] | null) => (v ? JSON.stringify(v) : null);

function respostaComMidia(data: unknown, scope: Scope): MidiaGuardada | null {
  if (!data || typeof data !== "object") unavailable();
  const r = data as { status?: unknown; midia?: unknown };
  if (r.status === "missing") return null;
  if (r.status !== "ok") unavailable();
  return midiaDaLinha(r.midia, scope);
}

export const supabaseMidiasRepository: MidiasRepository = {
  async porSha(scope, sha256) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("midias").select(COLUNAS).eq("workspace_id", scope.workspaceId).eq("sha256", sha256).maybeSingle();
    if (error) unavailable();
    return data ? midiaDaLinha(data, scope) : null;
  },
  async gravarDhash(scope, itens) {
    if (!itens.length) return 0;
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("gravar_dhash_midias", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_itens: itens.slice(0, 100) });
    if (error || !Number.isSafeInteger(data)) unavailable();
    return data as number;
  },
  async urlsImportadas(scope, urls) {
    if (!urls.length) return new Set();
    const client = await clientFor(scope);
    const { data, error } = await client.from("midias").select("url_origem").eq("workspace_id", scope.workspaceId).in("url_origem", urls.slice(0, 60));
    if (error || !Array.isArray(data)) unavailable();
    return new Set(data.map((l) => (l as { url_origem?: unknown }).url_origem).filter((x): x is string => typeof x === "string"));
  },
  async subir(scope, caminho, bytes, upsert = false) {
    const client = await serviceFor(scope);
    const { error } = await client.storage.from(BUCKET_MIDIAS).upload(caminho, bytes, { contentType: "image/jpeg", upsert, cacheControl: "3600" });
    const e = error as { status?: unknown; statusCode?: unknown; message?: unknown } | null;
    // Caminho com id novo que já existe: foi a tentativa anterior que chegou.
    if (e && !upsert && (e.status === 409 || e.statusCode === "409" || /already exists/i.test(String(e.message)))) return;
    if (error) throw new WorkspaceError(503, "dependency_unavailable", "Não deu para guardar a foto agora. Tente de novo.");
  },
  async baixar(scope, caminho) {
    const client = await serviceFor(scope);
    const { data, error } = await client.storage.from(BUCKET_MIDIAS).download(caminho);
    if (error || !data) throw new WorkspaceError(404, "not_found", "Arquivo não encontrado.");
    return Buffer.from(await data.arrayBuffer());
  },
  async remover(scope, caminhos) {
    const doWorkspace = caminhos.filter((c) => c.startsWith(`midias/${scope.workspaceId}/`));
    if (!doWorkspace.length) return;
    const client = await serviceFor(scope);
    const { error } = await client.storage.from(BUCKET_MIDIAS).remove(doWorkspace);
    if (error) unavailable();
  },
  async criar(scope, m) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("criar_midia", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_midia: m });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; midia?: unknown; repetida?: unknown };
    if (r.status === "missing") return null;
    if (r.status === "limite") return "limite";
    if (r.status !== "ok") unavailable();
    return { midia: midiaDaLinha(r.midia, scope), repetida: r.repetida === true };
  },
  async atualizar(scope, id, campos, embedding) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("atualizar_midia", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_midia_id: id, p_campos: campos, p_embedding: vetorTexto(embedding),
    });
    if (error) unavailable();
    return respostaComMidia(data, scope);
  },
  async marcar(scope, id, marcacao) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("marcar_midia", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_midia_id: id, p_marcacao: marcacao });
    if (error) unavailable();
    // R17: a função recusa a remarcação de foto de IA sem o aceite valendo (migração 202610060220).
    if ((data as { status?: unknown } | null)?.status === "sem_consentimento") throw new WorkspaceError(409, "sem_consentimento", "Esta foto foi criada com uma autorização que está desligada. Autorize de novo em Suas fotos para voltar a usá-la.");
    return respostaComMidia(data, scope);
  },
  async apagar(scope, id) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_midia", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_midia_id: id });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; caminho?: unknown };
    if (r.status === "missing") return null;
    if (r.status !== "ok" || typeof r.caminho !== "string") unavailable();
    return r.caminho;
  },
  async buscar(scope, id) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("midias").select(COLUNAS).eq("id", id).eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    return data ? midiaDaLinha(data, scope) : null;
  },
  async listar(scope, limite) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("midias").select(COLUNAS).eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.map((l) => midiaDaLinha(l, scope));
  },
  async semEmbedding(scope, limite) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("midias").select("id, workspace_id")
      .eq("workspace_id", scope.workspaceId).eq("status", "analisada").is("embedding", null).limit(limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((l) => {
      const r = z.object({ id: z.uuid(), workspace_id: z.uuid() }).safeParse(l);
      return r.success && r.data.workspace_id === scope.workspaceId ? [r.data.id] : [];
    });
  },
  async similaridades(scope, vetores) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("similaridade_midias_lote", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_embeddings: vetores });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; itens?: unknown };
    if (r.status === "missing") return [];
    if (r.status !== "ok" || !Array.isArray(r.itens)) unavailable();
    const item = z.object({ id: z.uuid(), similaridade: z.number() });
    return r.itens.map((lista) => (Array.isArray(lista) ? lista.flatMap((x) => { const p = item.safeParse(x); return p.success ? [p.data] : []; }) : []));
  },
  async marcarUsadas(scope, ids) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("marcar_midias_usadas", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_ids: ids });
    if (error || !Number.isSafeInteger(data)) unavailable();
    return data as number;
  },
  async linksAssinados(scope, caminhos, segundos) {
    const doWorkspace = caminhos.filter((c) => c.startsWith(`midias/${scope.workspaceId}/`));
    if (!doWorkspace.length) return new Map();
    const client = await serviceFor(scope);
    const { data, error } = await client.storage.from(BUCKET_MIDIAS).createSignedUrls(doWorkspace, segundos);
    if (error || !Array.isArray(data)) unavailable();
    return new Map(data.flatMap((d) => (d.path && d.signedUrl && !d.error ? [[d.path, d.signedUrl] as [string, string]] : [])));
  },
  async enviosCrus(scope) {
    const client = await serviceFor(scope);
    const pasta = `midias/${scope.workspaceId}/envio`;
    const { data, error } = await client.storage.from(BUCKET_MIDIAS).list(pasta, { limit: 1000 });
    if (error || !Array.isArray(data)) unavailable();
    return data.filter((o) => o.name && o.id).map((o) => ({ caminho: `${pasta}/${o.name}`, criado_em: o.created_at ?? null }));
  },
  async urlDeEnvio(scope, caminho) {
    const client = await serviceFor(scope);
    const { data, error } = await client.storage.from(BUCKET_MIDIAS).createSignedUploadUrl(caminho);
    if (error || !data?.signedUrl) unavailable();
    return data.signedUrl;
  },
};

// ---------- Dependências reais ----------

/** Nome da empresa, resumo do negócio e pilares, do contexto e dos perfis salvos. Falha vira null (análise sem negócio). */
export async function negocioDaConta(scope: Scope): Promise<NegocioDaConta | null> {
  const [contexto, perfis] = await Promise.all([carregarContexto(scope).catch(() => null), listarPerfis(scope).catch(() => [])]);
  const c = contexto?.dados?.contexto_empresa;
  const empresa = perfis.find((p) => p.tipo === "empresa");
  const nomes = [c?.empresa, empresa?.perfil.nome].map((x) => x?.trim()).filter((x): x is string => !!x);
  const pilares = [...new Set(perfis.flatMap((p) => p.perfil.pilares ?? []).map((x) => x.trim()).filter(Boolean))];
  const negocio = c?.entendimento?.negocio?.trim() || null;
  return nomes.length || negocio || pilares.length ? { nomes: [...new Set(nomes)], negocio, pilares } : null;
}

/** Roda depois da resposta (after) e, fora de uma requisição (script, teste), na hora sem esperar. Falha só no log. */
export function emSegundoPlano(nome: string, tarefa: () => Promise<unknown>): void {
  const rodar = async () => {
    try {
      await tarefa();
    } catch (e) {
      console.error(`[midias] ${nome} falhou ${e instanceof Error ? e.name : "erro"}`);
    }
  };
  try {
    after(rodar);
  } catch {
    void rodar();
  }
}

/** O aceite das fotos novas por IA está valendo? Sem resposta do banco, não: a foto de IA não sai por engano. */
async function consentimentoDoRostoAtivo(scope: Scope): Promise<boolean> {
  try {
    const client = await clientFor(scope);
    const { data, error } = await client.from("rosto_consentimentos").select("revogado_em").eq("workspace_id", scope.workspaceId).maybeSingle();
    return !error && !!data && !data.revogado_em;
  } catch {
    return false;
  }
}

const service = createMidiasService(supabaseMidiasRepository, {
  consentimentoDoRosto: consentimentoDoRostoAtivo,
  analisar: (foto, op) => analisarMidia(foto, op, provedorConfigurado("rapido", "midias")),
  negocio: negocioDaConta,
  analiseDisponivel: () => !!provedorConfigurado("rapido", "midias")?.gerarComAnexos,
  embeddar: (textos, finalidade) => gerarEmbeddings(textos, finalidade),
  temEmbeddings: () => provedorEmbeddings() !== null,
  segundoPlano: emSegundoPlano,
  baixarUrl: async (url) => (await fetchLimited(url, { timeoutMs: 8000, maxBytes: MAX_BYTES_CRU, accept: "image/*" })).body,
  lerPagina: async (url) => {
    const r = await fetchLimited(url, { timeoutMs: 8000, maxBytes: 3_000_000 });
    return { html: r.body.toString("utf8"), url: r.finalUrl };
  },
  imagensDoInstagram: async (texto) => {
    const usuario = usuarioDoInstagram(texto);
    if (!usuario) return [];
    return (await lerPerfilInstagram(usuario, 8000)).posts.flatMap((p) => (p.imagem ? [p.imagem] : []));
  },
});

export const enviarMidias = service.enviar.bind(service);
export const prepararEnvioMidia = service.prepararEnvio.bind(service);
export const concluirEnviosMidia = service.concluirEnvios.bind(service);
export const listarMidias = service.listar.bind(service);
export const buscarMidia = service.buscar.bind(service);
export const marcarMidia = service.marcar.bind(service);
export const usarMarcaDaMidia = service.usarMarca.bind(service);
export const usarMidiaMesmoAssim = service.usarMesmoAssim.bind(service);
export const responderSeEVoceDaMidia = service.responderSeEVoce.bind(service);
export const midiasForaDoNegocio = service.idsForaDoNegocio.bind(service);
export const apagarMidia = service.apagar.bind(service);
export const linkDoArquivoMidia = service.linkDoArquivo.bind(service);
export const dataUriDaMidia = service.dataUri.bind(service);
export const importarMidias = service.importar.bind(service);
/** Analisa mídias já guardadas (em segundo plano de quem chamou): a foto criada com IA, depois de aprovada. */
export const analisarMidias = service.analisarVarias.bind(service);

/** Última importação automática por workspace nesta instância: o site não é relido a cada lote. */
const importadosEm = new Map<string, number>();
const INTERVALO_IMPORTACAO_MS = 6 * 3600_000;

/**
 * Depois de um lote com conta, importa em segundo plano as fotos do site lido e dos posts do Instagram da marca (as
 * que ainda não estão na biblioteca). No máximo uma vez a cada 6 h por conta e instância. Nunca segura a resposta.
 */
export function importarDaMarcaEmSegundoPlano(scope: Scope, marca: { url: string; sem_site?: boolean; instagram?: { posts: { imagem: string | null }[] } }): void {
  const agora = Date.now();
  if (agora - (importadosEm.get(scope.workspaceId) ?? 0) < INTERVALO_IMPORTACAO_MS) return;
  importadosEm.set(scope.workspaceId, agora);
  if (importadosEm.size > 500) importadosEm.delete(importadosEm.keys().next().value!);
  const imagensInstagram = (marca.instagram?.posts ?? []).flatMap((p) => (p.imagem ? [p.imagem] : []));
  const site = marca.sem_site || !/^https?:\/\//i.test(marca.url) ? null : marca.url;
  if (!site && !imagensInstagram.length) return;
  emSegundoPlano("importação da marca", () => service.importar(scope, { site, imagensInstagram }));
}

/** Ponte da conta para o motor: mídias do lote, escolha da foto de cada post e marcação do que foi usado. */
export function midiasDoMotor(scope: Scope) {
  return {
    carregar: () => service.paraMotor(scope),
    escolher: (posts: Parameters<typeof service.escolherParaPosts>[1], todas: MidiaGuardada[], enviadas: Set<string>) =>
      service.escolherParaPosts(scope, posts, todas, enviadas),
    marcarUsadas: (ids: string[]) => service.marcarUsadas(scope, ids).then(() => undefined),
  };
}
export type MidiasDoMotor = ReturnType<typeof midiasDoMotor>;
