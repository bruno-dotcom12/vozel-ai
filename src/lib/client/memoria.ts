// Memória do founder no navegador: o que a conta guardou, com as palavras dele, e o estilo de cada perfil.
// Só existe com a conta ligada (NEXT_PUBLIC_CONTA_ENABLED); as rotas são /api/conta/memoria e /api/conta/memoria/[id].
import type { EstiloMemoria, FonteMemoria, ItemMemoria, PerfilMemoria, TipoMemoria } from "@/lib/memoria/contrato";
import { ErroConta, pedirConta } from "./conta";

export type { EstiloMemoria, FonteMemoria, ItemMemoria, PerfilMemoria, TipoMemoria };
export type EstilosMemoria = Partial<Record<PerfilMemoria, EstiloMemoria>>;

/** Grupos da tela, na ordem em que aparecem. */
export const GRUPOS_MEMORIA: { tipo: TipoMemoria; nome: string }[] = [
  { tipo: "historia", nome: "Histórias" },
  { tipo: "opiniao", nome: "Opiniões" },
  { tipo: "prova", nome: "Provas" },
  { tipo: "cliente", nome: "Clientes" },
  { tipo: "objecao", nome: "Objeções" },
  { tipo: "frase", nome: "Frases" },
  { tipo: "bastidor", nome: "Bastidores" },
  { tipo: "dado", nome: "Números" },
];

/** De onde veio cada item, em linguagem simples. */
export const ORIGEM_MEMORIA: Record<FonteMemoria, string> = {
  onboarding: "do onboarding",
  fala: "da sua fala",
  material: "de um material",
  manual: "você escreveu",
  entrevista: "da entrevista da semana",
  site: "do seu site",
  whatsapp_audio: "de um áudio no WhatsApp",
  whatsapp_texto: "de uma mensagem no WhatsApp",
};

export function usoDoItem(n: number): string {
  if (n <= 0) return "Ainda não entrou em post";
  return n === 1 ? "Entrou em 1 post" : `Entrou em ${n} posts`;
}

export async function carregarMemoria(): Promise<{ itens: ItemMemoria[]; estilo: EstilosMemoria }> {
  const r = await pedirConta<{ itens?: ItemMemoria[]; estilo?: EstilosMemoria }>("/api/conta/memoria?limite=500");
  return { itens: Array.isArray(r.itens) ? r.itens : [], estilo: r.estilo && typeof r.estilo === "object" ? r.estilo : {} };
}

/** Texto livre do founder: o servidor separa em itens e devolve quantos entraram (repetido não entra). */
export async function contarNaMemoria(texto: string): Promise<{ inseridos: number; ids: string[] }> {
  const r = await pedirConta<{ inseridos?: number; ids?: string[] }>("/api/conta/memoria", { method: "POST", body: JSON.stringify({ texto: texto.trim() }) });
  return { inseridos: Number(r.inseridos) || 0, ids: Array.isArray(r.ids) ? r.ids : [] };
}

export async function editarNaMemoria(id: string, campos: { texto?: string; ativo?: boolean }): Promise<ItemMemoria> {
  const r = await pedirConta<{ item: ItemMemoria }>(`/api/conta/memoria/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(campos) });
  return r.item;
}

export async function apagarDaMemoria(id: string): Promise<void> {
  await pedirConta(`/api/conta/memoria/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Erro da memória para a tela, sem jargão. */
export function mensagemDaMemoria(e: unknown): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para ver o que guardamos.";
  if (e.codigo === "duplicate_memory") return "Já existe um item com esse texto.";
  if (e.status === 404) return "Esse item não existe mais. Atualize a página.";
  if (e.status === 400) return "Revise o texto e tente de novo.";
  if (e.status === 429) return "Muitas tentativas seguidas. Espere um minuto e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}
