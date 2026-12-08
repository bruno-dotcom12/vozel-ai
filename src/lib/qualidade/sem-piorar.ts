// Rodada 16 (prova 2, o Maestro nos registros): a reescrita do portão (aplicarPortaoComIa → corrigirTiques) trocou um
// gancho bom do estrategista por um de 16 palavras que ria da cliente, e no pets deixou 5 portões abertos. Aqui, campo
// por campo, o que a reescrita mudou só fica se não piora: a capa (gancho e primeira lâmina juntos), cada lâmina e a
// legenda. Volta ao original o campo que abre mais portões de código do que fecha, o gancho que passa do teto e cresce,
// e o gancho que a checagem do ciclo diz que ri do cliente (a mesma do avaliador dos ganchos).
import type { PostGerado } from "@/lib/types";
import { portao, type ContextoPortao } from "./portao";
import { MAX_PALAVRAS_GANCHO_ESTRATEGIA, MAX_PALAVRAS_TWEET_RESERVA } from "@/lib/motor/regua";

const palavras = (t: string) => (t ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const legendaDe = (p: PostGerado) => p.legendas?.[p.rede_principal] ?? "";
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type Campo = { tipo: "capa" } | { tipo: "lamina"; i: number } | { tipo: "legenda" };

/** O original com um campo da versão reescrita. */
function comCampo(antes: PostGerado, depois: PostGerado, c: Campo): PostGerado {
  if (c.tipo === "capa") return { ...antes, gancho: depois.gancho, slides: [depois.slides[0], ...antes.slides.slice(1)] };
  if (c.tipo === "legenda") return { ...antes, legendas: { ...antes.legendas, [antes.rede_principal]: legendaDe(depois) } };
  return { ...antes, slides: antes.slides.map((s, k) => (k === c.i ? depois.slides[c.i] : s)) };
}

/**
 * A versão reescrita, campo por campo, sem piorar. `riDoCliente`: a checagem do gancho (o avaliador dos ganchos com a
 * pergunta do alvo do humor); sem ela, só o código decide. Com número de lâminas diferente, a reescrita fica inteira
 * ou não fica: só a capa e a legenda se comparam.
 */
export async function semPiorar(antes: PostGerado, depois: PostGerado, ctx: ContextoPortao = {}, riDoCliente?: (gancho: string, p: PostGerado) => Promise<boolean>): Promise<PostGerado> {
  if (igual(antes, depois)) return depois;
  const codigos0 = new Set(portao(antes, ctx).map((r) => r.codigo));
  // Piora quando abre mais portões do que fecha (a troca de um portão grande por um menor, como o tweet longo que vira um
  // gancho um pouco abstrato, não é piora).
  const abreNovo = (p: PostGerado) => {
    const agora = new Set(portao(p, ctx).map((r) => r.codigo));
    const abertos = [...agora].filter((c) => !codigos0.has(c)).length;
    const fechados = [...codigos0].filter((c) => !agora.has(c)).length;
    return abertos > fechados;
  };
  const mesmas = antes.slides.length === depois.slides.length;
  const campos: Campo[] = [
    ...(antes.gancho !== depois.gancho || !igual(antes.slides[0], depois.slides[0]) ? [{ tipo: "capa" as const }] : []),
    ...(mesmas ? antes.slides.map((s, i) => ({ tipo: "lamina" as const, i })).filter((c) => c.i > 0 && !igual(antes.slides[c.i], depois.slides[c.i])) : []),
    ...(legendaDe(antes) !== legendaDe(depois) ? [{ tipo: "legenda" as const }] : []),
  ];
  // Lâminas a mais ou a menos: a reescrita ou fica toda (se não abre portão novo) ou volta toda.
  if (!mesmas) return abreNovo(depois) ? antes : depois;
  const teto = depois.template === "print-x" ? MAX_PALAVRAS_TWEET_RESERVA : MAX_PALAVRAS_GANCHO_ESTRATEGIA;
  let fica = antes;
  for (const c of campos) {
    const cand = comCampo(antes, depois, c);
    if (abreNovo(cand)) continue;
    if (c.tipo === "capa") {
      const n0 = palavras(antes.gancho);
      const n1 = palavras(depois.gancho);
      if (n1 > teto && n1 > n0) continue;
      if (depois.gancho !== antes.gancho && riDoCliente && (await riDoCliente(depois.gancho, depois).catch(() => false))) continue;
    }
    fica = comCampo(fica, depois, c);
  }
  // O resto do post (assunto, por que este, visuais trocados com o texto) segue a reescrita quando algum campo ficou.
  if (fica === antes) return antes;
  const { gancho: _g, slides: _s, legendas: _l, ...resto } = depois;
  void [_g, _s, _l];
  return { ...resto, gancho: fica.gancho, slides: fica.slides, legendas: fica.legendas } as PostGerado;
}
