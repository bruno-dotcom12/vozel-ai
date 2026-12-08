// Rodada 17 (Vitral): o que a tela /admin/regras sabe da API da Forja (/api/admin/regras) e como ela traduz o contrato
// (src/lib/regras-motor/contrato.ts) para as palavras do Bruno. Formato da API, combinado com a Forja em 06/10:
//   GET  → 200 { regras: RegraMotor[], contagem: { <estado>: n }, armazenamento: "banco" | "local", aviso: string }
//   POST { id, acao, principio?, pergunta?, comentario? } → 200 { regra } (já no novo estado)
//          acao: "aprovar" | "editar_e_aprovar" | "recusar" | "desligar"; `comentario` vale em qualquer ação;
//          `principio` ausente mantém; `pergunta: null` tira a pergunta e ausente mantém.
//   Transições: aprovar e editar_e_aprovar só de "proposta"; recusar de "proposta" ou "aprovada" (ainda sem prova);
//   desligar só de "ligada". Os estados recusada, reprovada_na_prova e desligada são finais (sem botão).
//   Erros: { erro } em português (400 corpo ou limites do contrato, 404 id, 503 sem tabela), 409 { erro, regra } (o
//   estado não permite a ação; a tela atualiza com `regra`) e 422 { erro, achados } (a edição caiu na trava sob medida).
// A tela lê tudo de forma tolerante: uma regra fora do formato fica de fora (e a tela avisa), nunca derruba a lista.
import { z } from "zod";
import {
  BALDES,
  ESTADOS_REGRA,
  regraMotorSchema,
  type Alcance,
  type Balde,
  type Etapa,
  type EstadoRegra,
  type PerguntaProposta,
} from "@/lib/regras-motor/contrato";

// A origem de cada citação traz, além do contrato antigo, de onde a frase saiu (a Forja acrescenta estes campos
// opcionais em contrato.ts; até chegarem na rodada-17, a tela os lê por aqui e nada quebra se faltarem).
const origemSchema = z.object({
  nota_id: z.string(),
  post_id: z.string(),
  frase: z.string(),
  amostra: z.string(),
  nicho: z.string().optional(),
  formato: z.string().optional(),
  balde: z.enum(BALDES).optional(),
  lamina: z.number().int().positive().optional(),
});
export const regraDaTelaSchema = regraMotorSchema.extend({ origem: z.array(origemSchema) });
export type RegraDaTela = z.infer<typeof regraDaTelaSchema>;
export type OrigemDaTela = z.infer<typeof origemSchema>;

export type AcaoRegra = "aprovar" | "editar_e_aprovar" | "recusar" | "desligar";
export interface PedidoDecisao {
  id: string;
  acao: AcaoRegra;
  principio?: string;
  pergunta?: PerguntaProposta | null;
  comentario?: string;
}
export interface Achado {
  trecho: string;
  de_onde: string;
}
export interface ListaRegras {
  regras: RegraDaTela[];
  /** Quantas vieram fora do formato e ficaram de fora da tela. */
  ignoradas: number;
  aviso: string;
  armazenamento: string | null;
}

export type AdminFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Erro de chamada à API, já com texto para a tela; `regra` e `achados` vêm nos casos 409 e 422. */
export class ErroRegras extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
    readonly regra: RegraDaTela | null = null,
    readonly achados: Achado[] = [],
  ) {
    super(mensagem);
  }
}

const ROTA = "/api/admin/regras";
const SEM_CONEXAO = "Sem conexão. Tente de novo.";

const objeto = (d: unknown): Record<string, unknown> => (d && typeof d === "object" ? (d as Record<string, unknown>) : {});

export function lerRegra(d: unknown): RegraDaTela | null {
  const r = regraDaTelaSchema.safeParse(d);
  return r.success ? r.data : null;
}

export function lerLista(d: unknown): ListaRegras {
  const corpo = objeto(d);
  const itens = Array.isArray(corpo.regras) ? corpo.regras : [];
  const regras = itens.flatMap((x) => lerRegra(x) ?? []);
  return {
    regras,
    ignoradas: itens.length - regras.length,
    aviso: typeof corpo.aviso === "string" ? corpo.aviso : "",
    armazenamento: typeof corpo.armazenamento === "string" ? corpo.armazenamento : null,
  };
}

function lerAchados(d: unknown): Achado[] {
  if (!Array.isArray(d)) return [];
  return d.flatMap((a) => {
    const o = objeto(a);
    return typeof o.trecho === "string" ? [{ trecho: o.trecho, de_onde: typeof o.de_onde === "string" ? o.de_onde : "" }] : [];
  });
}

export async function listarRegras(adminFetch: AdminFetch): Promise<ListaRegras> {
  let r: Response;
  try {
    r = await adminFetch(ROTA);
  } catch {
    throw new ErroRegras(SEM_CONEXAO, 0);
  }
  const d = objeto(await r.json().catch(() => ({})));
  if (!r.ok) {
    const rotaAusente = r.status === 404 && typeof d.erro !== "string";
    throw new ErroRegras(rotaAusente ? "A rota de regras ainda não está no ar neste ambiente." : typeof d.erro === "string" ? d.erro : "Não deu para carregar agora.", r.status);
  }
  return lerLista(d);
}

/** Manda a decisão do Bruno. Devolve a regra no novo estado (ou null, se o servidor não a mandou: aí a tela recarrega). */
export async function decidirRegra(adminFetch: AdminFetch, pedido: PedidoDecisao): Promise<RegraDaTela | null> {
  let r: Response;
  try {
    r = await adminFetch(ROTA, { method: "POST", body: JSON.stringify(pedido) });
  } catch {
    throw new ErroRegras(SEM_CONEXAO, 0);
  }
  const d = objeto(await r.json().catch(() => ({})));
  if (!r.ok) {
    throw new ErroRegras(typeof d.erro === "string" ? d.erro : "Não deu para salvar agora. Tente de novo.", r.status, lerRegra(d.regra), lerAchados(d.achados));
  }
  return lerRegra(d.regra);
}

// ---------- O que cada estado permite (as transições da Forja) ----------

export function acoesDoEstado(estado: EstadoRegra): AcaoRegra[] {
  if (estado === "proposta") return ["aprovar", "editar_e_aprovar", "recusar"];
  if (estado === "aprovada") return ["recusar"];
  if (estado === "ligada") return ["desligar"];
  return [];
}

export function contarPorEstado(regras: readonly RegraDaTela[]): Record<EstadoRegra, number> {
  const conta = Object.fromEntries(ESTADOS_REGRA.map((e) => [e, 0])) as Record<EstadoRegra, number>;
  for (const r of regras) conta[r.estado]++;
  return conta;
}

/** A data mais recente que interessa em cada aba, para a lista andar do mais novo para o mais antigo. */
export function ordenarRegras(regras: readonly RegraDaTela[]): RegraDaTela[] {
  const quando = (r: RegraDaTela) => Date.parse(r.ligada_em ?? r.decidida_em ?? r.criada_em) || 0;
  return [...regras].sort((a, b) => quando(b) - quando(a));
}

// ---------- Palavras do Bruno ----------

export const ABAS: { estado: EstadoRegra; rotulo: string; ajuda: string }[] = [
  { estado: "proposta", rotulo: "Propostas", ajuda: "Esperando a sua decisão. Aprovar leva a regra para a prova curta; ela só liga se não piorar os posts." },
  { estado: "aprovada", rotulo: "Aprovadas", ajuda: "Você aprovou. Falta a prova curta: a mesma pauta feita com e sem a regra, lida às cegas. Se a versão com a regra não perder, ela liga sozinha." },
  { estado: "ligada", rotulo: "Ligadas", ajuda: "O motor segue estas regras em todo post novo, de todas as contas. Você pode desligar quando quiser." },
  { estado: "reprovada_na_prova", rotulo: "Reprovadas na prova", ajuda: "Na prova, o post com a regra perdeu em algum par. Estas regras não ligam." },
  { estado: "recusada", rotulo: "Recusadas", ajuda: "Você recusou. O motor não usa." },
  { estado: "desligada", rotulo: "Desligadas", ajuda: "Você desligou. O motor deixou de usar." },
];

export const VAZIO_DA_ABA: Record<EstadoRegra, string> = {
  proposta: "Nenhuma proposta esperando você. Quando você baixar as notas na página da amostra e a equipe gerar as propostas, elas aparecem aqui.",
  aprovada: "Nenhuma regra esperando a prova curta.",
  ligada: "Nenhuma regra ligada ainda. As que passarem na prova curta aparecem aqui.",
  reprovada_na_prova: "Nenhuma regra reprovada na prova.",
  recusada: "Nenhuma regra recusada.",
  desligada: "Nenhuma regra desligada.",
};

export const ROTULO_ETAPA: Record<Etapa, string> = {
  estrategista: "escolha da pauta",
  escritor: "texto do post",
  roteiro: "roteiro do vídeo",
  legenda: "legenda",
  arte: "direção de arte",
  imagem: "imagem",
};

const ROTULO_FORMATO: Record<string, string> = {
  carrossel: "carrossel",
  "imagem-unica": "imagem única",
  imagem: "imagem única",
  "print-tweet": "print de tweet",
  citacao: "citação",
  lista: "lista",
  "antes-depois": "antes e depois",
  "dado-impacto": "dado de impacto",
  "bastidor-founder": "bastidor do founder",
  roteiro: "roteiro de vídeo",
  fio: "fio de prints",
  video: "vídeo",
};
export const rotuloFormato = (f: string) => ROTULO_FORMATO[f] ?? f.replace(/[-_]/g, " ");

export const ROTULO_BALDE: Record<Balde, string> = { postaria: "postaria", editaria: "editaria", jogaria: "jogaria fora" };

const ROTULO_CRITERIO: Record<string, string> = {
  gancho: "gancho",
  compartilhavel: "mandaria para alguém",
  utilidade: "salvaria",
  historia: "história",
  imagem: "imagem e design",
  voz: "voz do founder",
  chamada: "chamada",
};
export const rotuloCriterio = (c: string) => ROTULO_CRITERIO[c] ?? c.replace(/[-_]/g, " ");

export function listaEmPortugues(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

export function descreverAlcance(a: Alcance): { etapas: string; formatos: string } {
  return {
    etapas: listaEmPortugues(a.etapas.map((e) => ROTULO_ETAPA[e])),
    formatos: a.formatos.length ? listaEmPortugues(a.formatos.map(rotuloFormato)) : "todos",
  };
}

/** Uma nota do Bruno pode virar mais de uma citação (a frase geral e a de uma lâmina): junta as da mesma nota. */
export interface NotaDeOrigem {
  nota_id: string;
  nicho?: string;
  formato?: string;
  balde?: Balde;
  geral: string | null;
  laminas: { n: number; frase: string }[];
}
export function agruparOrigem(origem: readonly OrigemDaTela[]): NotaDeOrigem[] {
  const porNota = new Map<string, NotaDeOrigem>();
  for (const o of origem) {
    const nota = porNota.get(o.nota_id) ?? { nota_id: o.nota_id, nicho: o.nicho, formato: o.formato, balde: o.balde, geral: null, laminas: [] };
    nota.nicho ??= o.nicho;
    nota.formato ??= o.formato;
    nota.balde ??= o.balde;
    if (o.lamina) nota.laminas.push({ n: o.lamina, frase: o.frase });
    else nota.geral = o.frase;
    porNota.set(o.nota_id, nota);
  }
  return [...porNota.values()].map((n) => ({ ...n, laminas: [...n.laminas].sort((a, b) => a.n - b.n) }));
}

export const quando = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
