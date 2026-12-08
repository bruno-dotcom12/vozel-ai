// O catálogo do que o motor já tem (Rodada 17, Frente A; Forja): uma linha por item, para o proponente decidir se a nota
// do Bruno já está coberta e para a validação da Prisma achar duplicata e conflito. Tudo sai do código (régua, seções do
// sistema, estrategista, perguntas do avaliador, portões e regras ligadas), nunca de uma lista escrita à mão: regra nova
// entra sozinha, e tests/r17-regras-catalogo.test.ts barra portão sem descrição. Só o servidor e os scripts usam.
import * as regua from "@/lib/motor/regua";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { REGRA_DA_CHAMADA } from "@/lib/motor/plano-chamadas-tipos";
import { SISTEMA_ESTRATEGISTA } from "@/lib/motor/estrategista";
import { PERGUNTAS } from "@/lib/qualidade/avaliador/perguntas";
import { CLASSE_DO_CODIGO } from "@/lib/qualidade/portao";
import { DESCRICAO_DOS_PORTOES } from "./catalogo-portoes";
import { z } from "zod";
import type { RegraMotor } from "./contrato";

export type TipoDoItem = "regua" | "sistema" | "estrategista" | "pergunta" | "portao" | "regra_ligada";

export interface ItemDoCatalogo {
  /** O nome que `ja_coberto_por` usa: REGRA_*, id da pergunta (H12), código do portão, id da regra ligada. */
  id: string;
  tipo: TipoDoItem;
  /** Uma linha só. */
  texto: string;
}

const MAX_LINHA = 700;
const MAX_RESUMO = 320;

const umaLinha = (t: string) => t.replace(/\s+/g, " ").trim();
const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** A régua: as REGRA_* da régua e as da chamada, com o texto inteiro (é o que o motor manda ao modelo). */
function itensDaRegua(): ItemDoCatalogo[] {
  const daRegua = Object.entries(regua).flatMap(([k, v]) => (/^REGRA_/.test(k) && typeof v === "string" ? [{ id: k, tipo: "regua" as const, texto: corte(umaLinha(v), MAX_LINHA) }] : []));
  const daChamada = Object.entries(REGRA_DA_CHAMADA).map(([tipo, v]) => ({ id: `REGRA_DA_CHAMADA.${tipo}`, tipo: "regua" as const, texto: corte(`Chamada "${tipo}": ${umaLinha(v)}`, MAX_LINHA) }));
  return [...daRegua, ...daChamada];
}

/** Uma linha por seção "## n. Título" do sistema do motor: o título e o começo da seção. */
function itensDoSistema(): ItemDoCatalogo[] {
  return SISTEMA_MOTOR.split(/^## /m)
    .slice(1)
    .map((bloco) => {
      const [titulo, ...corpo] = bloco.split("\n");
      const numero = /^(\d+[a-z]?)\./.exec(titulo)?.[1];
      const primeiro = umaLinha(corpo.join("\n").trim().split(/\n\s*\n/)[0] ?? "");
      return {
        id: `SISTEMA_MOTOR §${numero ?? umaLinha(titulo).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}`,
        tipo: "sistema" as const,
        texto: corte(primeiro ? `${umaLinha(titulo)}: ${primeiro}` : umaLinha(titulo), MAX_RESUMO),
      };
    })
    .filter((i) => i.texto.length > 10 && !/^SISTEMA_MOTOR §sa[ií]da/.test(i.id));
}

/** Uma linha por passo numerado do sistema do estrategista. */
function itensDoEstrategista(): ItemDoCatalogo[] {
  return SISTEMA_ESTRATEGISTA.split("\n").flatMap((l) => {
    const m = /^(\d+)\.\s+(.+)$/.exec(l.trim());
    return m ? [{ id: `ESTRATEGISTA §${m[1]}`, tipo: "estrategista" as const, texto: corte(umaLinha(m[2]), MAX_RESUMO) }] : [];
  });
}

const itensDasPerguntas = (): ItemDoCatalogo[] => PERGUNTAS.map((p) => ({ id: p.id, tipo: "pergunta" as const, texto: corte(`[${p.criterio}] ${umaLinha(p.texto)}`, MAX_LINHA) }));

const itensDosPortoes = (): ItemDoCatalogo[] =>
  Object.keys(CLASSE_DO_CODIGO).map((codigo) => ({ id: codigo, tipo: "portao" as const, texto: DESCRICAO_DOS_PORTOES[codigo] ?? codigo.replace(/-/g, " ") }));

/**
 * Tudo o que o motor já tem, uma linha cada. `ligadas`: as regras ligadas (só o estado "ligada" entra), com o princípio
 * vigente: nota que repete uma delas vira `ja_coberto_por` com o id da regra.
 */
export function catalogoDoMotor(ligadas: readonly RegraMotor[] = []): ItemDoCatalogo[] {
  return [
    ...itensDaRegua(),
    ...itensDoSistema(),
    ...itensDoEstrategista(),
    ...itensDasPerguntas(),
    ...itensDosPortoes(),
    ...ligadas.filter((r) => r.estado === "ligada").map((r) => ({ id: r.id, tipo: "regra_ligada" as const, texto: corte(umaLinha(r.principio), MAX_LINHA) })),
  ];
}

const itemDoArquivoSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tipo: z.enum(["regua", "sistema", "estrategista", "pergunta", "portao", "regra_ligada"]),
  texto: z.string().min(1).max(MAX_LINHA + 40).refine((t) => !/\n/.test(t), "o texto de cada item cabe numa linha"),
});

/**
 * O catálogo de outro momento do motor, de um arquivo `{ itens }` (ou só a lista): o teste do replay roda o proponente com o
 * catálogo de antes da R16 (data/qualidade/r17/replay/catalogo-antes-da-r16.json) para ver se ele chega sozinho às regras que a
 * equipe fez à mão. Confere o formato e que nenhum id se repita.
 */
export function catalogoDeArquivo(json: unknown): ItemDoCatalogo[] {
  const lista = Array.isArray(json) ? json : json && typeof json === "object" && "itens" in json ? (json as { itens: unknown }).itens : null;
  const lido = z.array(itemDoArquivoSchema).safeParse(lista);
  if (!lido.success) throw new Error(`Catálogo fora do formato: ${lido.error.issues[0]?.path.join(".") || "(raiz)"}: ${lido.error.issues[0]?.message ?? "inválido"}.`);
  if (!lido.data.length) throw new Error("Catálogo vazio.");
  const vistos = new Set<string>();
  for (const i of lido.data) {
    if (vistos.has(i.id)) throw new Error(`Catálogo com id repetido: ${i.id}.`);
    vistos.add(i.id);
  }
  return lido.data;
}
