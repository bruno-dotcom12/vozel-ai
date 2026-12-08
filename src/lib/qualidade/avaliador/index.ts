// Rodada 15B: avaliador de 100 pontos (régua do Bruno, docs/rodada-15/prompt-avaliador-bruno.md, Passo 3). Junta as
// checagens de código (objetivo.ts) e a rubrica do modelo (subjetivo.ts) nos pesos de PESOS:
//   nota do critério = peso x (nota do modelo / 10) - descontos de código, nunca abaixo de zero;
//   pontuação e variação são só código; sem modelo (so_codigo, sem chave ou falha), o modelo conta como 10.
// Número sem origem nas fontes da marca zera o post, independente da nota. `reescrever` lista os critérios que perderam
// ponto, do maior desconto para o menor: é o que o ciclo da Forja reescreve. Contrato: docs/rodada-15b/contrato-avaliador.md.
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { checarGancho, checarTudo, numerosSemOrigem, type FormatoGancho } from "./objetivo";
import { portaoDoFio } from "./fio";
import { provedorConfigurado } from "@/lib/llm";
import { fidelidadeLigada, julgarFidelidade, usoDoJuiz } from "../fidelidade-juiz";
import { avaliarGanchosSubjetivo, avaliarSubjetivo, CRITERIOS_MODELO, ROTEIRO, type NotasModelo, type OpcoesAvaliacao } from "./subjetivo";
import { PESOS, type Arquetipo, type Criterio, type Desconto, type EntradaAvaliacao, type NotaGancho, type Portao, type ResultadoAvaliacao } from "./tipos";

export { NOTA_MINIMA, PESOS } from "./tipos";
export type { EntradaAvaliacao, NotaGancho, ResultadoAvaliacao } from "./tipos";

const CRITERIOS = Object.keys(PESOS) as Criterio[];

/** Critérios que perderam ponto, do maior desconto para o menor (empate: o de mais peso primeiro). */
export function ordemDaReescrita(criterios: Record<Criterio, number>): Criterio[] {
  return CRITERIOS.map((c, i) => ({ c, i, perda: PESOS[c] - criterios[c] }))
    .filter((x) => x.perda > 0)
    .sort((a, b) => b.perda - a.perda || PESOS[b.c] - PESOS[a.c] || a.i - b.i)
    .map((x) => x.c);
}

/** Junta os descontos de código e as notas do modelo (null: só código) numa avaliação, com o portão (sem ponto). */
export function combinar(codigo: Desconto[], modelo: Partial<NotasModelo> | null, semOrigem: string[], dolares: number, portao: Portao[] = []): ResultadoAvaliacao {
  const descontos: Desconto[] = [...codigo];
  const criterios = {} as Record<Criterio, number>;
  for (const c of CRITERIOS) {
    const m = modelo?.[c as keyof NotasModelo];
    const base = m ? Math.round((PESOS[c] * Math.max(0, Math.min(10, m.nota))) / 10) : PESOS[c];
    if (m && base < PESOS[c]) descontos.push({ criterio: c, pontos: PESOS[c] - base, motivo: m.motivo || "O avaliador tirou pontos sem dizer o motivo.", por: "modelo" });
    const doCodigo = codigo.filter((d) => d.criterio === c).reduce((s, d) => s + d.pontos, 0);
    criterios[c] = Math.max(0, base - doCodigo);
  }
  const zerado = semOrigem.length > 0;
  const soma = CRITERIOS.reduce((s, c) => s + criterios[c], 0);
  return {
    nota: zerado ? 0 : soma,
    criterios,
    descontos: descontos.sort((a, b) => CRITERIOS.indexOf(a.criterio) - CRITERIOS.indexOf(b.criterio) || b.pontos - a.pontos),
    zerado,
    ...(zerado ? { motivo_zero: `Número sem origem nas fontes da marca: ${semOrigem.join(", ")}. Tire o número ou use um que a marca informou.` } : {}),
    reescrever: ordemDaReescrita(criterios),
    portao,
    dolares: +dolares.toFixed(5),
  };
}

/** Só a parte objetiva (puro, sem rede): testes e reserva quando o modelo falha. */
export function avaliarObjetivo(post: PostGerado, e: EntradaAvaliacao): ResultadoAvaliacao {
  const c = checarTudo(post, e);
  return combinar(c.descontos, null, numerosSemOrigem(post, e), 0, c.portao);
}

/**
 * O post inteiro: código + uma chamada ao modelo (Sonnet 5.5, perguntas de sim ou não). Se o modelo falhar, devolve a
 * parte objetiva. O portão junta o de código (pontuação, variação) e o do modelo (cara de IA).
 */
export async function avaliarPost(post: PostGerado, e: EntradaAvaliacao, op: OpcoesAvaliacao = {}): Promise<ResultadoAvaliacao> {
  // Rodada 18 (fidelidade aos fatos): o juiz roda ao lado da avaliação, soma o custo e põe o portão, sem mexer na nota.
  // Desligado (sem FIDELIDADE=1), sem a conta na entrada ou em só código, o caminho é o de sempre.
  const juiz = !e.so_codigo && e.fidelidade && fidelidadeLigada() ? (e.fidelidade.llm ?? provedorConfigurado(usoDoJuiz())) : null;
  const fidelidade = juiz && e.fidelidade ? julgarFidelidade(juiz, post, e.fontes, e.fidelidade.conta) : null;
  const r = await avaliarPostSemFidelidade(post, e, op);
  const f = fidelidade ? await fidelidade : null;
  return f ? { ...r, portao: [...r.portao, ...f.portao], dolares: +(r.dolares + f.dolares).toFixed(5) } : r;
}

async function avaliarPostSemFidelidade(post: PostGerado, e: EntradaAvaliacao, op: OpcoesAvaliacao): Promise<ResultadoAvaliacao> {
  const { descontos, portao } = checarTudo(post, e);
  const semOrigem = numerosSemOrigem(post, e);
  if (e.so_codigo || !process.env.ANTHROPIC_API_KEY) return combinar(descontos, null, semOrigem, 0, portao);
  try {
    const m = await avaliarSubjetivo(post, e, descontos, op);
    // Rodada 16: as respostas vão junto (o conserto cirúrgico lê a U7 e a H11), e o resumo cego (o motor compara com o fio).
    // Rodada 16 (combinado com a Forja): o fio que o estrategista gravou no post contra o resumo cego das lâminas.
    const doFio = portaoDoFio(post as { fio_da_historia?: unknown }, m.resumo);
    return { ...combinar(descontos, m.notas, semOrigem, m.dolares, [...portao, ...m.portao, ...(doFio ? [doFio] : [])]), respostas: m.respostas, ...(m.resumo ? { resumo: m.resumo } : {}) };
  } catch (erro) {
    console.warn(`[avaliador] o modelo falhou, fica só a parte de código: ${erro instanceof Error ? erro.message : "erro"}`);
    return combinar(descontos, null, semOrigem, 0, portao);
  }
}

/** Rodada 19, Onda 5: pontos que o gancho perde (de 25) por não se entender de primeira e por afirmar o que as fontes não trazem. */
export const PENA_GANCHO_OPACO = 6;
export const PENA_GANCHO_ALEM_DAS_FONTES = 8;

/**
 * Os ganchos candidatos (passo 2 do ciclo) numa chamada só: nota de 0 a 25 (a régua do critério gancho) = 25 x (nota do
 * modelo / 10) - descontos de código do gancho. Sem modelo, só o código. A ordem da resposta é a da entrada.
 * `formato` (opcional): "print" para o 1º tweet do print e do fio (teto de 20 palavras); sem ele, a capa (12 e 2 batidas).
 */
export async function avaliarGanchos(ganchos: { texto: string; arquetipo: Arquetipo; formato?: FormatoGancho }[], e: EntradaAvaliacao): Promise<NotaGancho[]> {
  const codigo = ganchos.map((g) => checarGancho(g.texto, "", g.formato ?? "capa"));
  let modelo: { nota: number; motivo: string; ri_do_cliente?: boolean; entende_de_primeira?: boolean; alem_das_fontes?: boolean }[] | null = null;
  if (!e.so_codigo && process.env.ANTHROPIC_API_KEY && ganchos.length) {
    try {
      modelo = (await avaliarGanchosSubjetivo(ganchos, e)).notas;
    } catch (erro) {
      console.warn(`[avaliador] o modelo falhou nos ganchos, fica só o código: ${erro instanceof Error ? erro.message : "erro"}`);
    }
  }
  return ganchos.map((g, i) => {
    const m = modelo?.[i];
    const base = m ? Math.round((PESOS.gancho * m.nota) / 10) : PESOS.gancho;
    const menos = codigo[i].reduce((s, d) => s + d.pontos, 0);
    // Rodada 19, Onda 5 (NOTAS_R19=1, T2): o gancho que uma pessoa de fora não entende de primeira, ou que afirma o que as fontes não trazem, perde pontos
    // antes de ser escolhido (as respostas só vêm do avaliador com a chave ligada).
    const opaco = m?.entende_de_primeira === false;
    const alemDasFontes = m?.alem_das_fontes === true;
    const penas = (opaco ? PENA_GANCHO_OPACO : 0) + (alemDasFontes ? PENA_GANCHO_ALEM_DAS_FONTES : 0);
    return {
      texto: g.texto,
      arquetipo: g.arquetipo,
      nota: Math.max(0, base - menos - penas),
      motivos: [
        ...codigo[i].map((d) => d.motivo),
        ...(m && m.nota < 10 && m.motivo ? [m.motivo] : []),
        ...(opaco ? ["uma pessoa de fora não entende de primeira (palavra do ramo sem explicação, cena pela metade ou precisa reler)"] : []),
        ...(alemDasFontes ? ["afirma desfecho, tempo, número ou detalhe que as fontes não trazem"] : []),
      ],
      ...(m?.ri_do_cliente ? { ri_do_cliente: true } : {}),
    };
  });
}

/**
 * Um roteiro de vídeo na forma de post, para a mesma régua: cada fala vira uma lâmina (o texto da tela como título),
 * a primeira é o gancho falado. Marca interna em `padrao_inspirador` para a rubrica ler como roteiro.
 */
export function postDoRoteiro(r: RoteiroVideo): PostGerado {
  return {
    id: r.id,
    rede_principal: r.rede === "linkedin" ? "linkedin" : "instagram",
    formato: "carrossel",
    template: "capa-gancho",
    gancho: r.gancho,
    slides: [{ titulo: r.gancho_tela ?? "", texto: r.gancho }, ...r.cenas.map((c) => ({ titulo: c.tela ?? "", texto: c.fala })), { titulo: "", texto: r.chamada_final }],
    legendas: { [r.rede === "linkedin" ? "linkedin" : "instagram"]: r.legenda } as PostGerado["legendas"],
    hashtags: [],
    padrao_inspirador: ROTEIRO,
    por_que: "",
    // Rodada 19, Onda 2: o avaliador do vídeo só faz a pergunta das regras que o roteiro recebeu.
    ...(r.regras_usadas ? { regras_usadas: r.regras_usadas } : {}),
  };
}

export { CRITERIOS_MODELO };
export { compararPosts, bradleyTerry, formatoDoPar, placarDoJuiz, veredictoDaVaga, type PecaParaComparar, type ResultadoPar } from "./pares";
export { avaliarPeca } from "./subjetivo";
