// Falas reais do founder no navegador (Rodada 19, Onda 2): o que um cliente disse de verdade, ligado à história a que pertence.
// O dado vive em `falas_reais` no contexto da conta (contrato da Forja: docs/rodada-19/forja-falas.md, falaRealSchema) e a tela grava
// pelo PUT do contexto que já existe, com versão otimista. Aqui ficam só a validação dos campos, a fala que sai deles e a gravação.
import { ErroConta, carregarContextoConta, gravarContextoConta, type ContextoDaConta } from "./conta";
import type { FalaReal, Preferencias } from "@/lib/motor/contrato";

/** Até quantas falas a conta guarda (o mesmo teto do contrato). */
export const MAX_FALAS = 30;
export const LIMITES_FALA = { caso: 300, fala: 300, quem: 80, nome: 80 } as const;

/** O que o formulário edita: tudo texto, a caixa do nome e a história da memória (vazia: sem ligação). */
export type CamposFala = { caso: string; fala: string; quem: string; pode_citar_nome: boolean; nome: string; memoria_id: string };
export const CAMPOS_VAZIOS: CamposFala = { caso: "", fala: "", quem: "", pode_citar_nome: false, nome: "", memoria_id: "" };
export type ErrosFala = Partial<Record<"caso" | "fala" | "quem" | "nome", string>>;

/** O que falta preencher, na frase que a tela mostra. Os mínimos são os do contrato (caso 3, fala 5, quem 2). */
export function errosDaFala(c: CamposFala): ErrosFala {
  const e: ErrosFala = {};
  if (c.caso.trim().length < 3) e.caso = "Conte em uma linha de que história é esta frase.";
  if (c.fala.trim().length < 5) e.fala = "Escreva a frase do jeito que foi dita.";
  if (c.quem.trim().length < 2) e.quem = "Diga quem falou, sem o nome: uma cliente, o gestor.";
  if (c.pode_citar_nome && !c.nome.trim()) e.nome = "Escreva o nome ou desmarque a caixa.";
  return e;
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * O motor deixa de fora a fala que traz o nome de quem falou (no texto, no caso ou em "quem") sem a caixa marcada: não dá para
 * citá-la sem dizer o nome. A tela avisa antes, para o founder escolher.
 */
export function avisoDoNome(c: CamposFala): string | null {
  const nome = c.nome.trim();
  if (!nome || c.pode_citar_nome) return null;
  const n = semAcento(nome);
  return [c.fala, c.caso, c.quem].some((t) => semAcento(t).includes(n)) ? "O nome aparece na frase. Sem marcar a caixa, esta frase não entra nos posts." : null;
}

/**
 * O caso do post, nas palavras que o founder já deu: a primeira frase do trecho da história que o post contou (até 160 caracteres) ou o
 * começo dela, cortado numa palavra. A tela põe isto no campo "De que história é esta frase?" para ele conferir e corrigir.
 */
export function casoDoTrecho(trecho: string): string {
  const t = trecho.replace(/\s+/g, " ").trim();
  const frase = t.match(/^.{20,}?[.!?](?=\s|$)/)?.[0];
  if (frase && frase.length <= 160) return frase;
  if (t.length <= 160) return t;
  return t.slice(0, 160).replace(/\s+\S*$/, "");
}

const novoId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`;

/** O id da fala como o motor a vê: o dela, ou f1, f2... pela ordem. */
export const idDaFala = (f: Pick<FalaReal, "id">, indice: number) => f.id?.trim() || `f${indice + 1}`;

/**
 * A fala que sai do formulário. Edição mantém o id e a origem. O nome fica guardado mesmo com a caixa desmarcada: o motor só o vê
 * marcado, e é por ele que barra a fala que o traz no texto.
 */
export function falaDosCampos(c: CamposFala, base: { id?: string; origem?: FalaReal["origem"] } = {}): FalaReal {
  const nome = c.nome.trim().slice(0, LIMITES_FALA.nome);
  const memoria = c.memoria_id.trim();
  return {
    id: base.id?.trim() || novoId(),
    caso: c.caso.trim().slice(0, LIMITES_FALA.caso),
    fala: c.fala.trim().slice(0, LIMITES_FALA.fala),
    quem: c.quem.trim().slice(0, LIMITES_FALA.quem),
    ...(nome ? { nome } : {}),
    pode_citar_nome: c.pode_citar_nome,
    ...(memoria ? { memoria_id: memoria } : {}),
    ...(base.origem ? { origem: base.origem } : {}),
  };
}

export const camposDaFala = (f: FalaReal): CamposFala => ({
  caso: f.caso,
  fala: f.fala,
  quem: f.quem,
  pode_citar_nome: f.pode_citar_nome === true,
  nome: f.nome ?? "",
  memoria_id: f.memoria_id ?? "",
});

/** A lista com a fala de `id` trocada pela nova (o id é o do motor: o da fala, ou f1, f2... pela ordem). */
export const trocarFala = (lista: readonly FalaReal[], id: string, nova: FalaReal): FalaReal[] => lista.map((f, i) => (idDaFala(f, i) === id ? nova : f));
/** A lista sem a fala de `id`. */
export const tirarFala = (lista: readonly FalaReal[], id: string): FalaReal[] => lista.filter((f, i) => idDaFala(f, i) !== id);

/** As falas da conta. Sem sessão ou sem a rota, o erro sobe e a tela não mostra o bloco. */
export async function lerFalas(): Promise<FalaReal[]> {
  const c = await carregarContextoConta();
  return c.dados?.falas_reais ?? [];
}

/**
 * Muda a lista de falas sobre o contexto mais novo da conta, sem tocar no resto. Se outra aba ou aparelho gravou antes (409),
 * lê de novo e aplica a mesma mudança sobre a lista nova, uma vez. Devolve a lista como ficou gravada.
 */
export async function mudarFalas(mudar: (atuais: FalaReal[]) => FalaReal[]): Promise<FalaReal[]> {
  const gravar = async (c: ContextoDaConta): Promise<FalaReal[]> => {
    const lista = mudar(c.dados?.falas_reais ?? []);
    if (lista.length > MAX_FALAS) throw new ErroConta(400, "falas_demais", `Dá para guardar até ${MAX_FALAS} frases. Apague alguma para acrescentar outra.`);
    const r = await gravarContextoConta(c.versao, { ...(c.dados ?? ({} as Preferencias)), falas_reais: lista });
    return r.dados?.falas_reais ?? lista;
  };
  try {
    return await gravar(await carregarContextoConta());
  } catch (e) {
    if (!(e instanceof ErroConta && e.status === 409)) throw e;
    return gravar(await carregarContextoConta());
  }
}

/** A frase do erro de guardar uma fala: a do servidor quando é da tela (limite, dados), senão a de sempre. */
export function mensagemDeFalas(e: unknown): string {
  if (e instanceof ErroConta && (e.codigo === "falas_demais" || e.codigo === "sem_rede")) return e.message;
  if (e instanceof ErroConta && e.status === 409) return "A sua conta mudou em outra aba. Atualize a página e tente de novo.";
  return "Não deu para guardar agora. Tente de novo.";
}
