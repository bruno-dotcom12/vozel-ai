// Tiques de texto de IA também nos roteiros (título, gancho, falas, telas, chamada, legenda), pela mesma lista de
// campos visíveis: travessão, "não é X, é Y", expressões proibidas, três adjetivos, emojis em fila. O texto com tique vai
// ao modelo rápido numa chamada só; a correção só entra se o tique sumir sem mexer em número nem em [PREENCHER]. O que
// sobrar vai para revisão, em português simples.
import { z } from "zod";
import { extrairJson } from "@/lib/engine/schema";
import type { LLM } from "@/lib/llm";
import { tiquesDosTextos, type OpcoesTiques, type Tique } from "@/lib/aprendizado/tiques";
import type { RoteiroVideo } from "./contrato";
import { trocarNoRoteiro, type CampoVisivel } from "./campos-visiveis";
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import { blocoDosPrincipiosDaReescrita } from "@/lib/regras-motor/principios";
import { regrasDosItens } from "@/lib/regras-motor/repertorio";

const NOME_CAMPO: Partial<Record<CampoVisivel, string>> = {
  roteiro_titulo: "roteiro (título)",
  roteiro_gancho: "roteiro (gancho)",
  roteiro_fala: "roteiro (fala)",
  roteiro_tela: "roteiro (texto na tela)",
  roteiro_chamada: "roteiro (chamada final)",
  roteiro_legenda: "legenda do roteiro",
  roteiro_dica: "roteiro (dica de gravação)",
};

/**
 * Rodada 16 (Lente): as marcas de roteiro de IA que só aparecem na fala, ditas em voz alta: a ponte retórica que anuncia
 * a virada em vez de contar ("sabe o que é pior?", "foi aí que tudo mudou"), o bordão de criador ("fica até o fim",
 * "spoiler") e a frase de efeito que fecha sem dizer nada ("simples assim", "e tá tudo bem"). Lista geral de tiques de
 * roteiro, sem frase de nenhum caso. Conferida sem acento.
 */
export const TIQUES_FALA: [RegExp, string][] = [
  [/\bsabe o que (?:e|foi) (?:pior|melhor|mais)\b/, "sabe o que é pior"],
  [/\bsabe qual (?:e|foi) o segredo\b/, "sabe qual é o segredo"],
  [/\b(?:e )?foi (?:ai|entao) que tudo mudou\b/, "foi aí que tudo mudou"],
  [/\b(?:isso|aquilo|ela|ele) mudou tudo\b/, "isso mudou tudo"],
  [/\bmudou tudo\.?$/, "mudou tudo"],
  [/\bplot twist\b/, "plot twist"],
  [/\bspoiler\b/, "spoiler"],
  [/\badivinha (?:so|o que)\b/, "adivinha"],
  [/\ba (?:verdade|real) e que\b/, "a verdade é que"],
  [/\bsimples assim\b/, "simples assim"],
  [/\bno fim do dia\b/, "no fim do dia"],
  [/\be (?:ta|esta) tudo bem\b/, "e tá tudo bem"],
  [/\bfica (?:comigo|ate o (?:fim|final))\b/, "fica até o fim"],
  [/\bse voce chegou ate aqui\b/, "se você chegou até aqui"],
  [/\bmoral da historia\b/, "moral da história"],
  [/\bo resto e historia\b/, "o resto é história"],
  [/\bfaz sentido\s*(?:pra voce|para voce)?\s*\?/, "faz sentido?"],
  [/\bbora la\b/, "bora lá"],
  [/\bpasme\b/, "pasme"],
];

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Frases de até 4 palavras em fila: 3 ou mais seguidas numa fala é o telegrama de roteiro de IA. */
const MAX_PALAVRAS_FRASE_TELEGRAMA = 4;
const FILA_TELEGRAMA = 3;

/** Os tiques que só valem na fala (gancho, falas das cenas e chamada final). */
export function tiquesDaFala(texto: string, onde: string): Tique[] {
  const t = semAcento(texto);
  const out: Tique[] = [];
  for (const [re, rotulo] of TIQUES_FALA)
    if (re.test(t)) out.push({ corrigir: `"${rotulo}" ${onde}: conte o fato que vem a seguir em vez de anunciar; tire a expressão`, aviso: `fala de roteiro de IA ("${rotulo}") ${onde}` });
  const frases = texto.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter(Boolean);
  let fila = 0;
  let maior = 0;
  for (const f of frases) {
    fila = f.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length <= MAX_PALAVRAS_FRASE_TELEGRAMA ? fila + 1 : 0;
    maior = Math.max(maior, fila);
  }
  if (maior >= FILA_TELEGRAMA)
    out.push({ corrigir: `frases curtas em fila ${onde}: junte numa frase corrida, como a gente fala ("e", "porque", "só que"), sem mudar o fato`, aviso: `frases curtas em fila ${onde}, com cara de texto de IA` });
  return out;
}

const CAMPOS_FALADOS = new Set<CampoVisivel>(["roteiro_gancho", "roteiro_fala", "roteiro_chamada"]);
const ONDE_FALA: Partial<Record<CampoVisivel, string>> = { roteiro_gancho: "no gancho", roteiro_fala: "na fala", roteiro_chamada: "na chamada final" };

/** Os textos do roteiro com tique, cada um com um id estável (campo e posição). */
export function tiquesDoRoteiro(r: RoteiroVideo, op: OpcoesTiques = {}): { id: string; texto: string; tiques: Tique[] }[] {
  const out: { id: string; texto: string; tiques: Tique[] }[] = [];
  let n = 0;
  trocarNoRoteiro(r, (texto, campo) => {
    const id = `${campo}:${n++}`;
    const tiques = tiquesDoCampo(texto, campo, op);
    if (tiques.length) out.push({ id, texto, tiques });
    return texto;
  });
  return out;
}

/** Os tiques de um texto do roteiro: os de todo texto e, na fala, os de roteiro falado. */
function tiquesDoCampo(texto: string, campo: CampoVisivel, op: OpcoesTiques): Tique[] {
  return [
    ...tiquesDosTextos([{ onde: NOME_CAMPO[campo] ?? campo, texto }], op),
    // O gancho_tela também passa como roteiro_gancho; texto curto de tela não forma fila, e a lista é de fala.
    ...(CAMPOS_FALADOS.has(campo) && !op.soSaude ? tiquesDaFala(texto, ONDE_FALA[campo] ?? "") : []),
  ];
}

export const SISTEMA_TIQUES_ROTEIRO = `Você corrige frases de roteiros de vídeo curtos em português do Brasil. Para cada item, reescreva o texto resolvendo o problema indicado, com o mesmo sentido, o mesmo tom falado e sem acrescentar fato, número, promessa ou travessão. Mantenha qualquer [PREENCHER: ...] como está. Responda só com JSON: {"textos":[{"id":"","texto":"o texto inteiro já corrigido"}]}.`;

const respostaSchema = z.object({ textos: z.array(z.object({ id: z.string(), texto: z.string().trim().min(2).max(3000) })).max(80).catch([]) });
const numeros = (t: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");
const preencher = (t: string) => (t.match(/\[PREENCHER/g) ?? []).length;

function revisar(r: RoteiroVideo, avisos: string[]): RoteiroVideo {
  return avisos.length ? { ...r, precisa_revisao: [...new Set([...(r.precisa_revisao ?? []), ...avisos.map((a) => `Revise o roteiro: ${a}.`)])] } : r;
}

/** Corrige os tiques dos roteiros (uma chamada ao modelo rápido para o lote). Sem modelo ou com falha: vão para revisão. */
export async function corrigirTiquesDosRoteiros(
  roteiros: RoteiroVideo[] | undefined,
  llm: LLM | null,
  op: OpcoesTiques & { prazoMs?: number; regras?: readonly RegraMotor[] } = {},
): Promise<{ roteiros: RoteiroVideo[] | undefined; corrigidos: number; restantes: number }> {
  if (!roteiros?.length) return { roteiros, corrigidos: 0, restantes: 0 };
  const achados = roteiros.map((r) => tiquesDoRoteiro(r, op));
  const pedidos = achados.flatMap((lista, ri) => lista.map((x) => ({ id: `${ri}|${x.id}`, texto: x.texto, corrigir: x.tiques.map((t) => t.corrigir) })));
  if (!pedidos.length) return { roteiros, corrigidos: 0, restantes: 0 };
  const correcoes = new Map<string, string>();
  if (llm) {
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const prazo = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("prazo")), op.prazoMs ?? 20_000); });
      // Rodada 17: o roteiro foi escrito com as regras ligadas de roteiro; a correção da fala não as desfaz.
      // Rodada 19, Onda 2: só as regras que o estrategista escolheu para os roteiros com fala a corrigir (sem escolha guardada: todas).
      const principios = blocoDosPrincipiosDaReescrita(regrasDosItens(op.regras, [...new Set(pedidos.map((pd) => roteiros[Number(pd.id.split("|")[0])]))]), "roteiro", ["roteiro"]);
      const txt = await Promise.race([llm.gerar(SISTEMA_TIQUES_ROTEIRO, `${principios ? `${principios}\n\n` : ""}ITENS:\n${JSON.stringify(pedidos)}`), prazo]);
      clearTimeout(timer);
      for (const c of respostaSchema.parse(extrairJson(txt) ?? {}).textos) correcoes.set(c.id, c.texto);
    } catch (e) {
      console.error(`[analyze] tiques dos roteiros não corrigidos: ${e instanceof Error ? e.message.slice(0, 40) : "erro"}`);
    }
  }
  let corrigidos = 0;
  let restantes = 0;
  const novos = roteiros.map((r, ri) => {
    const lista = achados[ri];
    if (!lista.length) return r;
    const avisos: string[] = [];
    let n = 0;
    const roteiro = trocarNoRoteiro(r, (texto, campo) => {
      const id = `${campo}:${n++}`;
      const achado = lista.find((x) => x.id === id);
      if (!achado) return texto;
      const novo = correcoes.get(`${ri}|${id}`);
      const valida = !!novo && numeros(novo) === numeros(texto) && preencher(novo) === preencher(texto) && !/[—–]/.test(novo)
        && tiquesDoCampo(novo, campo, op).length < achado.tiques.length;
      if (valida) {
        corrigidos++;
        return novo!;
      }
      restantes++;
      avisos.push(...achado.tiques.map((t) => t.aviso));
      return texto;
    });
    return revisar(roteiro, avisos);
  });
  return { roteiros: novos, corrigidos, restantes };
}
