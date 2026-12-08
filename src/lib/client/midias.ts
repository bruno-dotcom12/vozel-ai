// Biblioteca de mídias no navegador: fotos do founder e do site, analisadas pela IA, usadas nas capas e no editor.
// Rotas: /api/conta/midias (lista e envio), /api/conta/midias/envio (arquivo grande), /api/conta/midias/[id]
// (situação, marcação, apagar) e /api/conta/midias/[id]/arquivo (a imagem). Só com a conta ligada.
import { ErroConta, pedirConta } from "./conta";
import { MAX_LISTAR_MIDIAS } from "@/lib/midias/contrato";
import { ROTULO_USO_DA_FOTO, rotulo } from "@/lib/motor/rotulos";

export type Pessoas = "founder" | "equipe" | "cliente" | "publico" | "nenhuma" | "desconhecido";
export type Marcacao = "founder" | "equipe" | "nao_usar";

export interface AnaliseMidia {
  pessoas: Pessoas;
  quantas_pessoas: number;
  ambiente: string;
  marca_visivel: boolean;
  clima: string;
  descricao: string;
  rosto: { x: number; y: number; w: number; h: number } | null;
  foco: { x: number; y: number };
  serve_para: string[];
  qualidade: number;
  texto_na_imagem: string | null;
  /** Vazia quando a foto não tem ligação com o negócio. */
  ideia_de_post: string | null;
  /** Que tipo de foto é: do negócio, retrato ou pessoal. */
  cena?: "negocio" | "retrato" | "pessoal";
  marcas?: string[];
  /** Marca de outra empresa que aparece na foto: a pessoa decide se a foto pode ir para a capa assim. */
  marca_outra?: string | null;
  /** A pessoa liberou a foto mesmo com a marca de fora. */
  marca_liberada?: boolean;
  /** A pessoa liberou a foto do site ou do Instagram que não combina com o negócio ("Usar mesmo assim"). */
  negocio_liberado?: boolean;
  /** Expressão e ângulo do rosto principal, e se a leitura deles já foi feita (leitura_rosto 1). O pedido de fotos variadas lê. */
  expressao?: "sorriso" | "neutra" | "outra";
  angulo?: "frente" | "tres_quartos" | "perfil";
  leitura_rosto?: 1;
}

export interface Midia {
  id: string;
  /** "gerada_ia": foto do founder criada por IA e aprovada por ele (Rodada 5). */
  origem: "upload" | "site" | "instagram" | "gerada_ia";
  url: string;
  largura: number;
  altura: number;
  status: "pendente" | "analisada" | "erro";
  erro: string | null;
  analise: AnaliseMidia | null;
  marcacao: Marcacao | null;
  /** Quem aparece, já com a marcação da pessoa valendo (vem do servidor). */
  pessoas?: Pessoas;
  /** A mesma foto já estava na biblioteca (em outro tamanho ou formato): não foi analisada de novo. */
  repetida?: boolean;
  usada_em: number;
  criado_em: string;
  /** Com `para` na lista: o quanto combina com o texto (0 a 1). */
  combina?: number;
  /** Foto do site ou do Instagram que não combina com o negócio: as capas não usam, e a tela mostra no fim. */
  fora_do_negocio?: boolean;
  /**
   * R17: foto do Instagram que parece ser do founder e ele ainda não respondeu. A tela pergunta "É você?"
   * (responderSouEu). Antes da resposta, a foto nunca entra como rosto. Some quando ele responde.
   */
  pergunta_founder?: true;
}

export interface Recusada {
  nome: string;
  codigo: string;
  motivo: string;
}

/** Tetos do envio: 10 fotos e 4 MB por pedido (corpo da Vercel); arquivo cru até 15 MB pelo envio direto. */
export const MAX_POR_ENVIO = 10;
export const MAX_CORPO_ENVIO = 4 * 1024 * 1024;
export const MAX_ARQUIVO = 15 * 1024 * 1024;
const LADO_MAIOR = 2048;

/** `midia:<id>` da cena vira o endereço que redireciona para a imagem (só o dono vê). */
export function srcDaMidia(id: string): string {
  return `/api/conta/midias/${encodeURIComponent(id)}/arquivo`;
}

/**
 * Lista da biblioteca. `para`: texto (gancho e título) para ordenar pelo que combina. `usaveis`: só as que podem ir
 * para um post (analisadas, qualidade 3 ou mais, sem "não usar").
 */
export async function listarMidias(opcoes: { para?: string; limite?: number; usaveis?: boolean } = {}): Promise<Midia[]> {
  const q = new URLSearchParams();
  // A rota recusa acima do teto (auditoria da noite, A10: 500 dava 400 e a tela achava a biblioteca vazia).
  if (opcoes.limite) q.set("limite", String(Math.min(Math.max(1, Math.round(opcoes.limite)), MAX_LISTAR_MIDIAS)));
  if (opcoes.usaveis) q.set("usaveis", "1");
  if (opcoes.para?.trim()) q.set("para", opcoes.para.trim().slice(0, 500));
  const r = await pedirConta<{ midias?: Midia[] }>(`/api/conta/midias${q.size ? `?${q}` : ""}`);
  return Array.isArray(r.midias) ? r.midias : [];
}

export async function lerMidia(id: string): Promise<Midia> {
  return (await pedirConta<{ midia: Midia }>(`/api/conta/midias/${encodeURIComponent(id)}`)).midia;
}

export async function marcarMidia(id: string, marcacao: Marcacao | null): Promise<Midia> {
  return (await pedirConta<{ midia: Midia }>(`/api/conta/midias/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ marcacao }) })).midia;
}

/**
 * Responde "É você?" numa foto do Instagram (R17). `true`: vira Sou eu, pelo mesmo caminho da marcação (com a reanálise das
 * outras fotos). `false`: fecha a pergunta e ela não volta; a foto não é marcada nem vira "não usar" (pode ser da equipe
 * ou de cliente). 409: não há pergunta pendente (já respondida em outro lugar).
 */
export async function responderSouEu(id: string, souEu: boolean): Promise<Midia> {
  return (await pedirConta<{ midia: Midia }>(`/api/conta/midias/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ sou_eu: souEu }) })).midia;
}

/** Foto com marca de outra empresa: `true` deixa o motor usar na capa sozinho; `false` volta a segurar. */
export async function liberarMarca(id: string, usar: boolean): Promise<Midia> {
  return (await pedirConta<{ midia: Midia }>(`/api/conta/midias/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ usar_marca: usar }) })).midia;
}

/** "Usar mesmo assim" na foto que não combina com o negócio: true libera para as capas, false volta a evitar. */
export async function usarMesmoAssim(id: string, usar: boolean): Promise<Midia> {
  return (await pedirConta<{ midia: Midia }>(`/api/conta/midias/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ usar_mesmo_assim: usar }) })).midia;
}

export async function apagarMidia(id: string): Promise<void> {
  await pedirConta(`/api/conta/midias/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/**
 * Reduz a foto no navegador antes de mandar (lado maior 2048, JPEG 0,88: uns 300 a 700 KB). Se o navegador não
 * abre o arquivo (HEIC no Chrome), devolve null e ele vai cru.
 */
export async function reduzirFoto(arquivo: File): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  try {
    const bmp = await createImageBitmap(arquivo);
    const f = Math.min(1, LADO_MAIOR / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * f);
    canvas.height = Math.round(bmp.height * f);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    return await new Promise<Blob | null>((ok) => canvas.toBlob((b) => ok(b), "image/jpeg", 0.88));
  } catch {
    return null;
  }
}

/** Em lotes de até 10 fotos e 4 MB (o que passa disso vai no lote seguinte). */
export function emLotes<T extends { tamanho: number }>(itens: T[], maxItens = MAX_POR_ENVIO, maxBytes = MAX_CORPO_ENVIO): T[][] {
  const lotes: T[][] = [];
  let atual: T[] = [];
  let bytes = 0;
  for (const it of itens) {
    if (atual.length && (atual.length >= maxItens || bytes + it.tamanho > maxBytes)) {
      lotes.push(atual);
      atual = [];
      bytes = 0;
    }
    atual.push(it);
    bytes += it.tamanho;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

const nomeJpeg = (nome: string) => nome.replace(/\.[^.]+$/, "") + ".jpg";
/** HEIC que o navegador deixa sem tipo: o servidor precisa do content-type para aceitar. */
const tipoDoArquivo = (a: File) => a.type || (/\.hei[cf]$/i.test(a.name) ? "image/heic" : "application/octet-stream");
const comTipo = (a: File): Blob => (a.type ? a : new Blob([a], { type: tipoDoArquivo(a) }));

/** Traz as fotos do site e dos posts públicos do Instagram da marca para a biblioteca. */
export async function importarFotos(origem: { site?: string; instagram?: string }): Promise<{ midias: Midia[]; recusadas: Recusada[] }> {
  const r = await pedirConta<{ midias?: Midia[]; recusadas?: Recusada[] }>("/api/conta/midias/importar", { method: "POST", body: JSON.stringify(origem) });
  return { midias: r.midias ?? [], recusadas: r.recusadas ?? [] };
}

/** Arquivo cru grande (até 15 MB): pede um endereço de envio, manda direto e depois registra. */
async function enviarGrande(arquivo: File): Promise<string> {
  const r = await pedirConta<{ id: string; url_envio: string }>("/api/conta/midias/envio", {
    method: "POST",
    body: JSON.stringify({ nome: arquivo.name, tipo: tipoDoArquivo(arquivo), bytes: arquivo.size }),
  });
  let res: Response;
  try {
    res = await fetch(r.url_envio, { method: "PUT", headers: { "content-type": tipoDoArquivo(arquivo) }, body: arquivo });
  } catch {
    throw new ErroConta(0, "sem_rede", "Sem conexão com o servidor. Confira a internet e tente de novo.");
  }
  if (!res.ok) throw new ErroConta(res.status, "envio_falhou", "Não deu para enviar essa foto agora.");
  return r.id;
}

/**
 * Manda várias fotos: reduz no navegador, junta em lotes e chama a rota. Arquivo que o navegador não abre vai cru se
 * couber; se não couber, vai pelo envio direto. `onProgresso` recebe quantas já foram. Foto repetida volta como a que
 * já existe; recusadas vêm com o motivo em português.
 */
export async function enviarFotos(arquivos: File[], onProgresso?: (feitas: number, total: number) => void): Promise<{ midias: Midia[]; recusadas: Recusada[] }> {
  const midias: Midia[] = [];
  const recusadas: Recusada[] = [];
  const prontos: { nome: string; blob: Blob; tamanho: number }[] = [];
  const grandes: File[] = [];
  let feitas = 0;
  for (const a of arquivos) {
    if (a.size > MAX_ARQUIVO) {
      recusadas.push({ nome: a.name, codigo: "grande", motivo: "Passa de 15 MB. Mande uma versão menor." });
      continue;
    }
    const reduzida = await reduzirFoto(a);
    if (reduzida) prontos.push({ nome: nomeJpeg(a.name), blob: reduzida, tamanho: reduzida.size });
    else if (a.size <= MAX_CORPO_ENVIO) prontos.push({ nome: a.name, blob: comTipo(a), tamanho: a.size });
    else grandes.push(a);
  }
  const total = prontos.length + grandes.length;
  for (const lote of emLotes(prontos)) {
    const form = new FormData();
    for (const p of lote) form.append("arquivos", p.blob, p.nome);
    const r = await pedirConta<{ midias?: Midia[]; recusadas?: Recusada[] }>("/api/conta/midias", { method: "POST", body: form });
    midias.push(...(r.midias ?? []));
    recusadas.push(...(r.recusadas ?? []));
    feitas += lote.length;
    onProgresso?.(feitas, total);
  }
  if (grandes.length) {
    const envios: string[] = [];
    for (const g of grandes) {
      try {
        envios.push(await enviarGrande(g));
      } catch (e) {
        recusadas.push({ nome: g.name, codigo: "envio_falhou", motivo: e instanceof Error ? e.message : "Não deu para enviar." });
      }
      feitas++;
      onProgresso?.(feitas, total);
    }
    if (envios.length) {
      const r = await pedirConta<{ midias?: Midia[]; recusadas?: Recusada[] }>("/api/conta/midias", { method: "POST", body: JSON.stringify({ envios }) });
      midias.push(...(r.midias ?? []));
      recusadas.push(...(r.recusadas ?? []));
    }
  }
  return { midias, recusadas };
}

// ---------- A análise em linguagem simples ----------

const PESSOAS: Record<Pessoas, string> = {
  founder: "Você aparece",
  equipe: "Alguém da equipe",
  cliente: "Um cliente",
  publico: "Pessoas do público",
  nenhuma: "Sem pessoas",
  desconhecido: "Alguém que a gente não reconhece",
};

const MARCACAO: Record<Marcacao, string> = { founder: "Sou eu", equipe: "É da equipe", nao_usar: "Não usar em post" };

export function rotuloMarcacao(m: Marcacao): string {
  return MARCACAO[m];
}

/** Quem aparece na foto: o do servidor (com a marcação valendo) ou, em resposta antiga, a marcação e a análise. */
export function quemAparece(m: Midia): Pessoas {
  if (m.pessoas) return m.pessoas;
  if (m.marcacao === "founder" || m.marcacao === "equipe") return m.marcacao;
  return m.analise?.pessoas ?? "desconhecido";
}

/** Para que a foto serve, em linguagem simples: a chave da análise ("prova_social") nunca aparece na tela. */
const usoDaFoto = (x: string) => rotulo(ROTULO_USO_DA_FOTO, x);

/** O que a IA viu na foto, em até três linhas curtas para a tela. */
export function descreverMidia(m: Midia): { titulo: string; detalhes: string[]; ideia: string | null } {
  if (m.status === "pendente") return { titulo: "Analisando a foto…", detalhes: [], ideia: null };
  if (m.status === "erro" || !m.analise) return { titulo: "Não deu para analisar esta foto. Ela fica guardada, mas não entra nas capas.", detalhes: [], ideia: null };
  const a = m.analise;
  const quem = PESSOAS[quemAparece(m)];
  const detalhes = [quem + (a.quantas_pessoas > 1 ? ` (${a.quantas_pessoas} pessoas)` : ""), a.qualidade >= 4 ? "Boa para capa" : a.qualidade <= 2 ? "Qualidade baixa para post" : "Serve para post"];
  if (a.cena === "pessoal") detalhes.push("Foto pessoal");
  if (a.serve_para.length) detalhes.push(`Combina com: ${a.serve_para.slice(0, 3).map(usoDaFoto).join(", ")}`);
  return { titulo: a.descricao, detalhes, ideia: a.ideia_de_post?.trim() || null };
}

/** Erro das mídias para a tela, sem jargão. */
export function mensagemDasMidias(e: unknown): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para ver suas fotos.";
  if (e.status === 404) return "Suas fotos ainda não estão disponíveis aqui.";
  if (e.status === 409 && e.codigo !== "sem_rede") return "Essa foto não tem marca de outra empresa. Atualize a página.";
  if (e.status === 413) return "Fotos grandes demais. Mande menos de cada vez.";
  if (e.status === 429) return "Muitos envios seguidos. Espere um minuto e tente de novo.";
  if (e.status === 400 || e.status === 415) return e.message || "Esse arquivo não é uma foto que a gente abre.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

// ---------- Selos e ordem no editor ----------

export type Selo = { tipo: "ia" | "voce" | "equipe" | "pessoal" | "marca" | "combina" | "analisando" | "fora" | "pergunta"; texto: string };

/** Selos curtos de uma foto: quem aparece, se é pessoal, se tem marca de fora, se combina com o post. */
export function selosDaMidia(m: Midia): Selo[] {
  const s: Selo[] = [];
  if (m.origem === "gerada_ia") s.push({ tipo: "ia", texto: "Criada com IA" });
  if (m.status === "pendente") s.push({ tipo: "analisando", texto: "Analisando" });
  const a = m.analise;
  const quem = quemAparece(m);
  if (quem === "founder") s.push({ tipo: "voce", texto: "Você" });
  else if (quem === "equipe") s.push({ tipo: "equipe", texto: "Equipe" });
  if (m.pergunta_founder) s.push({ tipo: "pergunta", texto: "Confirme: é você?" });
  if (a?.cena === "pessoal") s.push({ tipo: "pessoal", texto: "Foto pessoal" });
  if (m.fora_do_negocio) s.push({ tipo: "fora", texto: m.origem === "instagram" ? "Do Instagram · não combina" : "Do site · não combina" });
  if (temMarcaDeFora(m)) s.push({ tipo: "marca", texto: `Aparece a marca ${a!.marca_outra}` });
  else if ((m.combina ?? 0) >= 0.6) s.push({ tipo: "combina", texto: "Combina" });
  return s;
}

/** Tem marca de outra empresa ainda não liberada: só vai para a capa se a pessoa quiser. A ordem vem do servidor. */
export const temMarcaDeFora = (m: Midia) => !!m.analise?.marca_outra && !m.analise.marca_liberada;

/**
 * O que dizer depois de enviar ou importar: quantas entraram, quantas já estavam na biblioteca (a mesma foto em outro
 * tamanho ou formato) e quais não entraram, com o motivo.
 */
export function resumoDoEnvio(r: { midias: Midia[]; recusadas: Recusada[] }, verbo: "enviadas" | "trazidas" = "enviadas"): { tipo: "ok" | "erro"; texto: string; novas: number } {
  const novas = r.midias.filter((m) => !m.repetida).length;
  const repetidas = r.midias.length - novas;
  const partes: string[] = [];
  if (novas) partes.push(novas === 1 ? `1 foto ${verbo === "enviadas" ? "enviada" : "trazida"}. A IA está olhando o que tem nela.` : `${novas} fotos ${verbo}. A IA está olhando o que tem nelas.`);
  if (repetidas) partes.push(repetidas === 1 ? "1 já estava na biblioteca." : `${repetidas} já estavam na biblioteca.`);
  if (r.recusadas.length) partes.push(`Não entraram: ${r.recusadas.map((x) => `${x.nome} (${x.motivo})`).join("; ")}.`);
  if (!partes.length) partes.push(verbo === "trazidas" ? "Não achamos fotos novas que sirvam." : "Nenhuma foto entrou.");
  return { tipo: r.recusadas.length ? "erro" : "ok", texto: partes.join(" "), novas };
}
