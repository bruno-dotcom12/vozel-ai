import { lerLinhasJson } from "./ao-vivo";
import { reencaixarFotos } from "@/lib/imagem/chave-lamina";
import { pngDaCenaLocal, urlPngDaCena } from "./cenas";
import { avisarCreditosMudaram, avisarSemCreditos, erroDeCredito } from "./creditos";
import type { Cena } from "@/lib/editor/cena";
import { adaptarSlides } from "@/lib/render/adaptar";
import { semDnaNoPayload } from "@/lib/render/sem-dna";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Analise, BrandProfile, PostGerado, Rede, TemplateId } from "@/lib/types";

/** Texto que o founder mudou no "Customizar". Campo ausente segue o original do motor. */
export interface EdicaoPost {
  gancho?: string;
  slides?: { titulo: string; texto: string }[];
  legendas?: Partial<Record<Rede, string>>;
}

export interface Personalizacao {
  cor?: string | null;
  template?: TemplateId | null;
  edicao?: EdicaoPost | null;
  /** URL pública da imagem criada com IA (bucket "posts"). A arte a usa como fundo. */
  foto?: string | null;
  /**
   * R18: a imagem de cada lâmina (posição → URL ou "midia:<id>"; 0 é a capa) e a chave do texto de cada uma, para a foto
   * seguir a lâmina se o texto mudar de lugar. Guardadas com o post, vão para a arte, o editor e a publicação.
   */
  fotos_laminas?: Record<string, string> | null;
  chaves_laminas?: Record<string, string> | null;
  /** O founder marcou "Revisei" no "Precisa revisar" do post (libera publicar pelo app; a Forja também grava). */
  revisado?: boolean;
  /** Resultado devolvido pelo servidor ao salvar; não autoriza publicação no cliente. */
  fidelidade_publicacao?: import("@/lib/qualidade/fidelidade-bloqueante").EstadoFidelidadePublicacao;
  /**
   * R17 (Frente C): o rosto da capa que a pessoa escolheu. `null` é "Sem rosto neste post" (capa e chamada final); um id é a
   * foto da biblioteca que ela trocou. Vai ao pedido de imagem no lugar do que o engine gravou no post.
   */
  rosto_midia_id?: string | null;
}

/** Limites do payload ?d= da rota de arte (mesmos do zod de lá). Os campos de edição respeitam esses tamanhos. */
export const LIMITES_EDICAO = { gancho: 300, titulo: 300, texto: 700 } as const;

export function temEdicao(pers: Personalizacao | undefined): boolean {
  const e = pers?.edicao;
  return !!e && (e.gancho !== undefined || e.slides !== undefined || Object.keys(e.legendas ?? {}).length > 0);
}

/** O post com o texto editado aplicado. Sem edição, devolve o próprio post. */
export function postEditado(post: PostGerado, pers: Personalizacao | undefined): PostGerado {
  const e = pers?.edicao;
  // R17: a escolha do rosto da pessoa (inclusive "sem rosto", null) vale mais que a do engine, com ou sem edição de texto.
  const rosto = pers && pers.rosto_midia_id !== undefined ? { rosto_midia_id: pers.rosto_midia_id } : null;
  const conferido = pers?.fidelidade_publicacao ? {
    fidelidade_publicacao: pers.fidelidade_publicacao,
    ...(pers.fidelidade_publicacao.estado === "aprovado" && post.avaliacao ? { avaliacao: { ...post.avaliacao, portao: (post.avaliacao.portao ?? []).filter(x => x.regra !== "fidelidade") } } : {}),
  } : null;
  if (!e || !temEdicao(pers)) return rosto || conferido ? { ...post, ...rosto, ...conferido } : post;
  return {
    ...post,
    ...rosto,
    ...conferido,
    gancho: e.gancho ?? post.gancho,
    slides: e.slides ?? post.slides,
    legendas: { ...post.legendas, ...e.legendas },
  };
}

const TAMANHO_POR_REDE: Record<Rede, string> = { instagram: "feed", facebook: "feed", linkedin: "linkedin", x: "x" };

export function marcaMinima(b: BrandProfile) {
  // Só o que a arte precisa. Mantém a URL curta.
  return {
    nome: b.nome,
    dominio: b.dominio,
    url: b.url,
    logo: b.logo,
    handles: b.handles,
    paleta: { ...b.paleta, todas: [] },
    fontes: { titulo: b.fontes.titulo, corpo: b.fontes.corpo },
    ...(b.identidade ? { identidade: b.identidade } : {}),
  };
}

function base64url(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Quantas imagens o post gera com o template escolhido (se o template mudou, conta os slides readaptados). */
export function totalSlides(post: PostGerado, template: TemplateId) {
  if (template !== "capa-gancho") return 1;
  const slides = template === post.template ? post.slides : adaptarSlides(post, template);
  return Math.max(1, slides.length);
}

/**
 * Artes prontas em public/ (demo dos jurados) enquanto o post estiver como veio: as lâminas do carrossel (`imagens`)
 * ou a arte única (`imagem`). A primeira é a capa. Qualquer personalização (texto, cor, modelo ou foto) devolve null
 * e a arte volta a ser desenhada por /api/render.
 */
export function artesProntas(analise: Analise, original: PostGerado, opts: Personalizacao = {}): string[] | null {
  const lista = original.imagens?.length ? original.imagens : original.imagem ? [original.imagem] : [];
  if (!lista.length) return null;
  const outraCor = !!opts.cor && opts.cor.toLowerCase() !== analise.brand.paleta.primaria.toLowerCase();
  if (temEdicao(opts) || outraCor || opts.foto || (opts.template ?? original.template) !== original.template) return null;
  return lista;
}

/** Quantas lâminas o post mostra e baixa: as do carrossel pronto, se houver, ou as do desenho. */
export function totalDeLaminas(analise: Analise, original: PostGerado, pers: Personalizacao = {}) {
  const prontas = artesProntas(analise, original, pers);
  if (prontas && prontas.length > 1) return prontas.length;
  const post = postEditado(original, pers);
  return totalSlides(post, pers.template ?? post.template);
}

/**
 * URL da arte. Leva o post junto em ?d= para funcionar mesmo quando a análise não ficou salva
 * no servidor (Vercel sem Supabase). A legenda fica de fora para a URL não crescer.
 * Post com arte pronta em public/ (`imagem` ou as lâminas de `imagens`) devolve esse caminho enquanto não for personalizado.
 */
export function urlArte(
  analise: Analise,
  original: PostGerado,
  opts: Personalizacao & { slide?: number; tamanho?: string; base?: string } = {},
) {
  const q = new URLSearchParams();
  const editado = temEdicao(opts);
  const post = postEditado(original, opts);
  const template = opts.template ?? post.template;
  const outraCor = !!opts.cor && opts.cor.toLowerCase() !== analise.brand.paleta.primaria.toLowerCase();
  // Arte pronta (demo dos jurados): vale enquanto o post estiver como veio. Qualquer personalização volta ao desenho.
  const prontas = artesProntas(analise, original, opts);
  if (prontas && (opts.slide ?? 0) < prontas.length) return `${opts.base ?? ""}${prontas[opts.slide ?? 0]}`;
  if (opts.slide) q.set("slide", String(opts.slide));
  if (opts.tamanho) q.set("tamanho", opts.tamanho);
  if (opts.template && opts.template !== post.template) q.set("template", opts.template);
  if (outraCor) q.set("cor", opts.cor!);
  if (opts.foto) q.set("foto", opts.foto);
  // Na demo, a rota acha o post pelo id no arquivo pré-processado; os posts montados na hora
  // a partir do que o founder contou não estão lá, então vão com os dados na URL.
  // Post editado vai sempre com os dados na URL.
  if (editado || analise.origem !== "demo" || post.origem_tema === "founder") {
    const { legendas: _l, ...semLegenda } = post;
    void _l;
    // Rodada 14: as imagens das lâminas pelo DNA (capa e internas) que /api/imagem devolveu e o navegador guardou; o
    // DNA do viral não vai na URL (passava do teto da rota): a rota acha pelo id do viral.
    // R15C: cada imagem vai para a lâmina com o texto para o qual foi gerada (não para a posição antiga).
    // R18: as da personalização (guardadas com o post) valem mais que as que sobraram no navegador.
    const dosPost = laminasDaPers(post, opts);
    const guardadas = Object.keys(dosPost).length ? dosPost : fotosDasLaminasAtuais(analise.id, post).fotos;
    const fotosLaminas = (post as { fotos_laminas?: Record<string, string> }).fotos_laminas ?? (Object.keys(guardadas).length ? guardadas : undefined);
    const enxuto = semDnaNoPayload(semLegenda);
    q.set("d", base64url(JSON.stringify({ post: fotosLaminas ? { ...enxuto, fotos_laminas: fotosLaminas } : enxuto, brand: marcaMinima(analise.brand) })));
  }
  q.set("t", template);
  // A rota procura primeiro o post pelo id (demo e análises salvas) e só depois lê ?d=. Com o id original,
  // o texto editado seria ignorado; o sufixo faz a busca falhar e a rota desenhar o que veio em ?d=.
  const idCaminho = editado ? `${post.id}-editado` : post.id;
  return `${opts.base ?? ""}/api/render/${encodeURIComponent(idCaminho)}?${q.toString()}`;
}

/** R18: as fotos das lâminas da personalização, cada uma na lâmina com o texto para o qual foi gerada (vazio sem fotos). */
export function laminasDaPers(post: Pick<PostGerado, "slides">, pers: Pick<Personalizacao, "fotos_laminas" | "chaves_laminas"> | undefined): Record<string, string> {
  return pers?.fotos_laminas ? reencaixarFotos(post.slides, pers.fotos_laminas, pers.chaves_laminas).fotos : {};
}

/** Templates que usam a imagem criada com IA (no carrossel, só a capa). Os outros seguem só com cor. */
export const TEMPLATES_COM_FOTO: TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "print-x", "bastidor", "lista", "checklist"];

/** Resposta de POST /api/imagem. */
export interface ImagemCriada {
  /** "" quando a capa do viral não leva imagem (Rodada 14; só no pedido automático). */
  url: string;
  direcao: string;
  /** Rodada 14: a imagem de cada lâmina pelo DNA do viral (índice → URL ou midia:<id>). */
  fotos_laminas?: Record<string, string>;
  /** R15C: a chave do texto de cada lâmina com imagem (a imagem fica presa ao texto, não à posição). */
  chaves_laminas?: Record<string, string>;
  /** Rodada 14: o viral pedia o founder e a conta não tem foto dele. */
  pedir_foto?: boolean;
  /** Rodada 14: a capa gerada não passou na conferência (texto, logo) e ficou de fora. */
  capa_recusada?: boolean;
}

/** Frase para a capa que a conferência recusou duas vezes (nada foi cobrado por ela). */
export const MSG_CAPA_RECUSADA = "A imagem da capa saiu com texto ou marca e não passou na nossa conferência. Tente de novo.";

/**
 * Pede a imagem do post com IA (direção de arte do Claude, imagem da OpenAI). Leva o texto editado, para a cena
 * bater com o que vai na arte. `variacao` maior que 0 pede outra cena ("Gerar outra"). `aoParcial` recebe a
 * prévia borrada enquanto a capa é pintada, quando o servidor manda em NDJSON. `automatica`: a tela pediu sozinha (a
 * capa da primeira pauta entra no custo dela; reauditoria, A1).
 */
export async function criarImagemIA(
  analise: Analise,
  original: PostGerado,
  pers: Personalizacao,
  variacao = 0,
  aoParcial?: (dataUrl: string) => void,
  opcoes: { automatica?: boolean } = {},
): Promise<ImagemCriada> {
  const { legendas: _l, ...post } = postEditado(original, pers);
  void _l;
  const corte = (s: string | undefined, n: number) => (s ? s.slice(0, n) : undefined);
  let res: Response;
  try {
    res = await fetch("/api/imagem", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        post: { ...post, template: pers.template ?? post.template },
        brand: marcaMinima(analise.brand),
        // Rodada 14: de quem é o post e o tipo de pauta decidem quem pode aparecer nas imagens.
        perfil: { trilho: post.trilho, tipo_pauta: post.tipo_pauta, formato_motor: post.formato_motor },
        contexto: {
          nicho: analise.nicho,
          publico: corte(analise.publico, 600),
          tom: corte(analise.tom_de_voz, 400),
          resumo: corte(analise.resumo_negocio, 1200),
        },
        variacao,
        ...(aoParcial ? { aoVivo: true } : {}),
        ...(opcoes.automatica ? { automatica: true } : {}),
      }),
    });
  } catch {
    throw new Error("Sem conexão com o servidor. Confira a internet e tente de novo.");
  }
  if (aoParcial && res.ok && (res.headers.get("content-type") ?? "").includes("ndjson")) {
    let final: ImagemCriada | null = null;
    await lerLinhasJson<{ tipo: string; imagem?: string; url?: string | null; direcao?: string; mensagem?: string; status?: number; fotos_laminas?: Record<string, string>; chaves_laminas?: Record<string, string>; pedir_foto?: boolean; capa_recusada?: boolean }>(res, (e) => {
      // "progresso" (uma lâmina pronta) só mantém a conexão viva: nada a mostrar.
      if (e.tipo === "parcial" && e.imagem) aoParcial(e.imagem);
      else if (e.tipo === "pronta" && (e.url || e.fotos_laminas)) final = { url: e.url ?? "", direcao: e.direcao ?? "", fotos_laminas: e.fotos_laminas, chaves_laminas: e.chaves_laminas, pedir_foto: e.pedir_foto, capa_recusada: e.capa_recusada };
      else if (e.tipo === "erro") {
        // Créditos do piloto (Rodada 11): sem crédito, a frase do servidor (com o contato) e o aviso da tela.
        const credito = erroDeCredito(200, e);
        if (credito) avisarSemCreditos();
        throw new Error(credito ?? (e.mensagem || "Não deu para criar a imagem agora. Tente de novo."));
      }
    });
    if (!final) throw new Error("A imagem parou no meio. Tente de novo.");
    avisarCreditosMudaram();
    return guardarLaminas(analise.id, original.id, final, opcoes.automatica);
  }
  const dados = (await res.json().catch(() => null)) as (Omit<Partial<ImagemCriada>, "url"> & { url?: string | null; erro?: string }) | null;
  const credito = erroDeCredito(res.status, dados);
  if (credito) {
    avisarSemCreditos();
    throw new Error(credito);
  }
  if (!res.ok || !(dados?.url || dados?.fotos_laminas)) throw new Error(dados?.erro || "Não deu para criar a imagem agora. Tente de novo.");
  avisarCreditosMudaram();
  return guardarLaminas(analise.id, original.id, { url: dados.url ?? "", direcao: dados.direcao ?? "", fotos_laminas: dados.fotos_laminas, chaves_laminas: dados.chaves_laminas, pedir_foto: dados.pedir_foto, capa_recusada: dados.capa_recusada }, opcoes.automatica);
}

/**
 * Rodada 14: guarda as imagens das lâminas no navegador (a arte lê em urlArte) e o pedido de foto do founder (o aviso do
 * estúdio lê em lerPedirFoto). A capa recusada pela conferência vira erro (também na automática, para um clique tentar
 * de novo); no pedido do founder, a capa sem imagem (o modelo de capa do viral não leva foto) ganha uma frase clara.
 */
function guardarLaminas(analiseId: string, postId: string, r: ImagemCriada, automatica?: boolean): ImagemCriada {
  if (r.fotos_laminas && Object.keys(r.fotos_laminas).length) gravarFotosLaminas(analiseId, postId, r.fotos_laminas, r.chaves_laminas);
  if (r.pedir_foto !== undefined) gravarPedirFoto(analiseId, postId, r.pedir_foto);
  if (r.capa_recusada) throw new Error(MSG_CAPA_RECUSADA);
  if (!r.url && !automatica) throw new Error("A capa deste post segue um modelo sem imagem. As imagens das outras lâminas já estão no post.");
  return r;
}

// Rodada 14: posts cujo viral pedia o founder e a conta ainda não tem foto dele ("pedir_foto" de /api/imagem).
const CHAVE_PEDIR_FOTO = (analiseId: string) => `socialai:pedir-foto:${analiseId}`;
/** Avisa a tela (o card do post) que o pedido de foto mudou. */
export const EVENTO_PEDIR_FOTO = "socialai:pedir-foto";

export function lerPedirFoto(analiseId: string): Set<string> {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_PEDIR_FOTO(analiseId)) ?? "[]") as unknown;
    return new Set(Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function gravarPedirFoto(analiseId: string, postId: string, pedir: boolean) {
  try {
    const atual = lerPedirFoto(analiseId);
    if (pedir === atual.has(postId)) return;
    if (pedir) atual.add(postId);
    else atual.delete(postId);
    localStorage.setItem(CHAVE_PEDIR_FOTO(analiseId), JSON.stringify([...atual]));
  } catch {
    /* sem armazenamento: o aviso vale só nesta visita */
  }
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_PEDIR_FOTO, { detail: { analiseId, postId, pedir } }));
  } catch {
    /* fora do navegador */
  }
}

// Rodada 14: as imagens das lâminas pelo DNA, por análise e post (inclusive a foto real do founder, "midia:<id>").
const CHAVE_FOTOS_LAMINAS = (analiseId: string) => `socialai:fotos-laminas:${analiseId}`;
const SRC_LAMINA = /^(https:\/\/|midia:[0-9a-f-]{36}$)/;

export function lerFotosLaminas(analiseId: string): Record<string, Record<string, string>> {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_FOTOS_LAMINAS(analiseId)) ?? "null") as unknown;
    if (!j || typeof j !== "object") return {};
    const out: Record<string, Record<string, string>> = {};
    for (const [post, mapa] of Object.entries(j as Record<string, unknown>)) {
      if (!mapa || typeof mapa !== "object") continue;
      const bons = Object.entries(mapa as Record<string, unknown>).filter((e): e is [string, string] => /^\d{1,2}$/.test(e[0]) && typeof e[1] === "string" && SRC_LAMINA.test(e[1]));
      if (bons.length) out[post] = Object.fromEntries(bons);
    }
    return out;
  } catch {
    return {};
  }
}

export function gravarFotosLaminas(analiseId: string, postId: string, fotos: Record<string, string>, chaves?: Record<string, string>) {
  try {
    const todas = lerFotosLaminas(analiseId);
    // R15C: com as chaves (o servidor devolve o mapa inteiro do post), o mapa novo substitui o velho: as posições podem
    // ter mudado. Sem elas (resposta antiga), soma como antes.
    todas[postId] = chaves ? { ...fotos } : { ...todas[postId], ...fotos };
    localStorage.setItem(CHAVE_FOTOS_LAMINAS(analiseId), JSON.stringify(todas));
    const ch = lerChavesLaminas(analiseId);
    if (chaves) ch[postId] = { ...chaves };
    localStorage.setItem(CHAVE_CHAVES_LAMINAS(analiseId), JSON.stringify(ch));
  } catch {
    /* navegador sem armazenamento: segue só nesta visita */
  }
  // R18: a personalização do post acompanha (e, com a conta, leva as fotos junto com o post). Sem armazenamento também avisa.
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_FOTOS_LAMINAS, { detail: { analiseId, postId } }));
  } catch {
    /* fora do navegador */
  }
}

/** Avisa a tela que as imagens das lâminas de um post mudaram (detail: { analiseId, postId }). */
export const EVENTO_FOTOS_LAMINAS = "socialai:fotos-laminas-mudaram";

// R15C: a chave do texto de cada lâmina com imagem, por análise e post (chave-lamina.ts).
const CHAVE_CHAVES_LAMINAS = (analiseId: string) => `socialai:fotos-laminas-chaves:${analiseId}`;

export function lerChavesLaminas(analiseId: string): Record<string, Record<string, string>> {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_CHAVES_LAMINAS(analiseId)) ?? "null") as unknown;
    if (!j || typeof j !== "object") return {};
    const out: Record<string, Record<string, string>> = {};
    for (const [post, mapa] of Object.entries(j as Record<string, unknown>)) {
      if (!mapa || typeof mapa !== "object") continue;
      const bons = Object.entries(mapa as Record<string, unknown>).filter((e): e is [string, string] => /^\d{1,2}$/.test(e[0]) && typeof e[1] === "string" && /^[0-9a-f]{8}$/.test(e[1]));
      if (bons.length) out[post] = Object.fromEntries(bons);
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * R15C: as imagens das lâminas do post de agora, cada uma na lâmina com o texto para o qual foi gerada (o divisor pode ter
 * mudado as posições; o texto pode ter mudado depois da prévia). `perdidas`: imagens cuja lâmina não existe mais.
 */
export function fotosDasLaminasAtuais(analiseId: string, post: Pick<PostGerado, "id" | "slides">): { fotos: Record<string, string>; perdidas: number } {
  return reencaixarFotos(post.slides, lerFotosLaminas(analiseId)[post.id], lerChavesLaminas(analiseId)[post.id]);
}

// Imagens criadas com IA ficam no navegador, por análise: recarregar a página não perde o que já foi pago.
const CHAVE_FOTOS = (analiseId: string) => `socialai:fotos:${analiseId}`;

export function lerFotos(analiseId: string): Record<string, string> {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_FOTOS(analiseId)) ?? "null") as unknown;
    if (!j || typeof j !== "object") return {};
    return Object.fromEntries(Object.entries(j).filter(([, v]) => typeof v === "string" && /^https:\/\//.test(v)));
  } catch {
    return {};
  }
}

export function gravarFoto(analiseId: string, postId: string, url: string | null) {
  try {
    const fotos = lerFotos(analiseId);
    if (url) fotos[postId] = url;
    else delete fotos[postId];
    localStorage.setItem(CHAVE_FOTOS(analiseId), JSON.stringify(fotos));
  } catch {
    /* navegador sem armazenamento: segue só em memória */
  }
}

function nomeArquivo(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

/**
 * Cena da arte de um post no ZIP: a salva na conta (versão e quantas lâminas, de listarCenasDaConta) ou a que só
 * existe no navegador (a própria cena, sem conta).
 */
export type CenaDoZip = { versao: number; laminas: number } | { cena: Cena };

/** Baixa todas as artes e legendas num ZIP organizado por post. Post com cena baixa as lâminas da cena. */
export async function baixarZip(
  analise: Analise,
  personalizacoes: Record<string, Personalizacao>,
  onProgresso?: (feito: number, total: number) => void,
  cenas: Record<string, CenaDoZip> = {},
) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const tarefas: { pasta: string; arquivo: string; url?: string; baixar?: () => Promise<Blob> }[] = [];

  analise.posts.forEach((original, i) => {
    const pers = personalizacoes[original.id] ?? {};
    const post = postEditado(original, pers);
    const template = pers.template ?? post.template;
    const pasta = `${String(i + 1).padStart(2, "0")}-${post.rede_principal}-${nomeArquivo(post.gancho)}`;
    const cena = cenas[original.id];
    if (cena) {
      const n = "cena" in cena ? cena.cena.laminas.length : cena.laminas;
      const marca = { nome: analise.brand.nome, handle: analise.brand.handles?.[post.rede_principal] ?? analise.brand.handles?.instagram ?? "", logo: analise.brand.logo ?? null, dominio: analise.brand.dominio };
      for (let s = 0; s < n; s++) {
        const arquivo = n > 1 ? `slide-${s + 1}.png` : "arte.png";
        if ("cena" in cena) tarefas.push({ pasta, arquivo, baixar: () => pngDaCenaLocal(cena.cena, s, marca) });
        else tarefas.push({ pasta, arquivo, url: urlPngDaCena(analise.id, original.id, cena.versao, s) });
      }
    } else {
      const n = totalDeLaminas(analise, original, pers);
      const tamanho = template === "capa-gancho" ? "feed" : TAMANHO_POR_REDE[post.rede_principal];
      for (let s = 0; s < n; s++) {
        tarefas.push({ pasta, arquivo: n > 1 ? `slide-${s + 1}.png` : "arte.png", url: urlArte(analise, original, { ...pers, slide: s, tamanho }) });
      }
    }
    const agenda = analise.calendario.find((c) => c.post_id === post.id);
    const legendas = [
      `# ${post.gancho}`,
      agenda ? `Publicar em ${agenda.data.split("-").reverse().join("/")} (${agenda.dia_semana}) às ${agenda.horario}, no ${agenda.rede}.` : "",
      "",
      "## Instagram",
      post.legendas.instagram,
      "",
      "## LinkedIn",
      post.legendas.linkedin,
      "",
      "## X",
      post.legendas.x,
      "",
      "## Facebook",
      post.legendas.facebook,
      "",
      post.hashtags.length ? `Hashtags: ${post.hashtags.map((h) => "#" + h).join(" ")}` : "",
    ].join("\n");
    zip.file(`${pasta}/legendas.md`, legendas);
  });

  let feito = 0;
  let falhas = 0;
  const fila = [...tarefas];
  const trabalhadores = Array.from({ length: 4 }, async () => {
    while (fila.length) {
      const t = fila.shift()!;
      try {
        let blob: Blob;
        if (t.baixar) blob = await t.baixar();
        else {
          const res = await fetch(t.url!, { credentials: "same-origin" });
          if (!res.ok) throw new Error(String(res.status));
          blob = await res.blob();
        }
        zip.file(`${t.pasta}/${t.arquivo}`, blob);
      } catch {
        falhas++;
      }
      onProgresso?.(++feito, tarefas.length);
    }
  });
  await Promise.all(trabalhadores);
  if (falhas === tarefas.length) throw new Error("Não conseguimos baixar as artes agora. Confira a internet e tente de novo.");

  const csv = (s: string) => `"${s.replace(/"/g, "'")}"`;
  const roteiros = analise.roteiros ?? [];
  const calendario = [
    "data,dia,horario,rede,tipo,conteudo",
    ...analise.calendario.map((c) => {
      const p = analise.posts.find((x) => x.id === c.post_id);
      const texto = p ? postEditado(p, personalizacoes[p.id]).gancho : "";
      return `${c.data},${c.dia_semana},${c.horario},${c.rede},postar,${csv(texto)}`;
    }),
    ...roteiros
      .filter((r) => r.agenda)
      .map((r) => `${r.agenda!.data},${r.agenda!.dia_semana},${r.agenda!.horario},${r.rede},gravar,${csv(r.titulo)}`),
  ].join("\n");
  zip.file("calendario.csv", calendario);
  if (roteiros.length) zip.file("roteiros.md", roteirosEmTexto(roteiros));

  const blob = await zip.generateAsync({ type: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `vozel-${nomeArquivo(analise.brand.nome)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return { falhas, total: tarefas.length };
}

const NOMES_REDE_VIDEO: Record<RoteiroVideo["rede"], string> = { instagram: "Instagram", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube" };

/** Os roteiros de vídeo em Markdown, para ler no celular na hora de gravar. */
export function roteirosEmTexto(roteiros: RoteiroVideo[]): string {
  const blocos = roteiros.map((r, i) => {
    const quando = r.agenda ? `Publicar em ${r.agenda.data.split("-").reverse().join("/")} (${r.agenda.dia_semana}) às ${r.agenda.horario}.` : "";
    return [
      `# Vídeo ${i + 1}: ${r.titulo}`,
      `${NOMES_REDE_VIDEO[r.rede] ?? r.rede}, cerca de ${r.duracao_seg} segundos. ${quando}`.trim(),
      "",
      "## Primeiros 3 segundos",
      r.gancho,
      "",
      "## Cenas",
      ...r.cenas.map((c, k) => `${k + 1}. ${c.fala}${c.tela ? `\n   Na tela: ${c.tela}` : ""}`),
      "",
      "## Para fechar",
      r.chamada_final,
      ...(r.dica_gravacao ? ["", "## Dica de gravação", r.dica_gravacao] : []),
      "",
      "## Legenda",
      r.legenda,
      ...(r.precisa_revisao?.length ? ["", "## Revisar antes de gravar", ...r.precisa_revisao.map((x) => `- ${x}`)] : []),
    ].join("\n");
  });
  return blocos.join("\n\n---\n\n") + "\n";
}
