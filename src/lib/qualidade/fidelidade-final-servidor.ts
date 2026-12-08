import { auditoriaR22Ligada } from "@/lib/auditoria-r22/contrato";
import { fontesComAuditoria } from "@/lib/auditoria-r22/fidelidade";
import type { Analise, PostGerado } from "@/lib/types";
import { provedorConfigurado, type LLM } from "@/lib/llm";
import { julgarFidelidade, usoDoJuiz, type ContaDoJuiz, type ResultadoDoJuiz } from "./fidelidade-juiz";
import { fidelidadeBloqueanteLigada, finalizarFidelidadeBloqueante, hashDasFontesFieis } from "./fidelidade-bloqueante";
import { estabilizarVeredito } from "./fidelidade-estavel-r21";
import { atribuirRepertorio, repertorioLigado } from "@/lib/render/repertorio-r21";
import { reescreverPost } from "@/lib/motor/ciclo";
import { reescreverLegendasCitadas } from "@/lib/motor/cirurgia";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { melhorarMarcaR21 } from "./marca-r21";

export type FontesFidelidade = { textos: string[]; conta: ContaDoJuiz };
/** Adaptador comum do servidor e da prova: o endpoint Claude não aceita bloco de texto vazio. */
export function llmNoPrazoFiel(modelo: LLM, sinal: AbortSignal): LLM {
  return { ...modelo, nome: modelo.nome,
    gerar: (s, p) => modelo.gerarComPrefixo ? modelo.gerarComPrefixo(s, "REESCRITA DE FIDELIDADE", p, { sinal }) : modelo.gerar(s, p),
    ...(modelo.gerarComPrefixo ? { gerarComPrefixo: (s: string, prefixo: string, pedido: string, op?: { rotulo?: string; temperatura?: number }) => modelo.gerarComPrefixo!(s, prefixo, pedido, { ...(op?.temperatura !== undefined ? { temperatura: op.temperatura } : {}), sinal }) } : {}),
  };
}
export async function consertarFidelidadeDoPost(p: PostGerado, r: ResultadoDoJuiz, textos: string[], escritor: LLM, op: { prazoMs: number; sinal: AbortSignal; acabar?: (p: PostGerado) => PostGerado }): Promise<PostGerado | null> {
  // R21: quando TODOS os achados são frases de legendas, só as legendas se reescrevem: reescrever o post inteiro mexe em lâminas
  // que já estavam fiéis e abre novos achados a cada volta.
  const soLegendas = decisoesBrunoR21Ligada() && r.portao.length > 0 && r.portao.every(t => /na legenda [a-z]+\b|na chamada final\b/i.test(t.motivo));
  const corrigido = soLegendas ? null : await reescreverPost(llmNoPrazoFiel(escritor, op.sinal), p, [{ criterio: "historia", motivo: `Corrija os fatos apontados, sem acrescentar afirmações. Preserve os rótulos de exemplos e simulações.\n${r.portao.map(t => t.motivo).join("\n")}\nFONTES:\n${textos.join("\n")}` }], { prazoMs: op.prazoMs, fontesFidelidade: textos });
  // R21: as frases apontadas nas legendas das outras redes também saem (a reescrita acima não as alcança).
  const comLegendas = decisoesBrunoR21Ligada() ? await reescreverLegendasCitadas(llmNoPrazoFiel(escritor, op.sinal), corrigido ?? p, r.portao.map(t => t.motivo), textos, { prazoMs: op.prazoMs }) : (corrigido ?? p);
  const final = decisoesBrunoR21Ligada() ? (comLegendas !== (corrigido ?? p) || corrigido ? comLegendas : null) : corrigido;
  return final ? op.acabar?.(final) ?? final : null;
}
/** R21 (repertório visual, 21 a 23): cada post do lote ganha o look dele; idempotente (post com look fica) e desligado devolve a mesma análise. */
const comRepertorio = (a: Analise): Analise => repertorioLigado() && a.posts.some(p => !p.estilo_lote) ? { ...a, posts: atribuirRepertorio(a.posts.map(p => p), a.brand, { semente: a.brand.dominio }) } : a;
/** Somente fontes que o servidor já conhece; nunca recebe aprovação/hash do cliente. */
export async function conferirFidelidadeFinal(a: Analise, op: {
  fontes?: FontesFidelidade;
  llm?: LLM | null;
  llmConserto?: LLM | null;
  consertar?: boolean;
  prazoMs?: number;
  acabar?: (p: PostGerado) => PostGerado;
} = {}): Promise<Analise> {
  if (!fidelidadeBloqueanteLigada()) return comRepertorio(a);
  const snapshot = op.fontes ?? a.fontes_fidelidade;
  const textos = fontesComAuditoria(snapshot?.textos ?? [], snapshot?.conta.auditoria_r22) as string[];
  const llm = op.llm === undefined ? provedorConfigurado(usoDoJuiz()) : op.llm;
  const prazoMs = Math.max(0, op.prazoMs ?? 60_000);
  const sinal = AbortSignal.timeout(Math.max(1, prazoMs));
  // Provedores com prefixo recebem cancelamento também na fronteira de rede.
  const limitar = (modelo: LLM): LLM => llmNoPrazoFiel(modelo, sinal);
  const limitado = llm ? limitar(llm) : null;
  // R21 (notas do Bruno, rev. 7): antes do juiz de fidelidade, o texto passa pelas regras gerais de marca (apoio que não soma,
  // fraqueza da marca, fecho com atributos, operacional na legenda). O juiz de fidelidade confere o resultado depois.
  const escritorMarca = op.llmConserto === undefined ? (op.llm === undefined ? provedorConfigurado("posts") : op.llm) : op.llmConserto;
  const marcaR21 = decisoesBrunoR21Ligada() && op.consertar && limitado;
  const antes = marcaR21 ? await Promise.all(a.posts.map(async p => {
    const m = await melhorarMarcaR21(p, { juiz: provedorConfigurado("rapido"), escritor: escritorMarca ? limitar(escritorMarca) : null, fontes: textos, brand: a.brand, leitor: provedorConfigurado("rapido") });
    return m.post === p ? p : (op.acabar?.(m.post) ?? m.post);
  })) : a.posts;
  const posts = await Promise.all(antes.map(p => finalizarFidelidadeBloqueante(p, {
    fontes: textos, prazoMs,
    avaliar: x => limitado && snapshot && (!auditoriaR22Ligada() || snapshot.textos.some(t => t.trim())) ? julgarFidelidade(limitado, x, textos, snapshot.conta).then(r => estabilizarVeredito(limitado, r, x, textos, hashDasFontesFieis(textos))) : Promise.resolve({ portao: [], achados: [], critica: "", dolares: 0, verificacao: "indisponivel" }),
    ...(op.consertar && limitado ? { consertar: async (x: PostGerado, r: Awaited<ReturnType<typeof julgarFidelidade>>) => {
      const escritor = op.llmConserto === undefined ? (op.llm === undefined ? provedorConfigurado("posts") : op.llm) : op.llmConserto;
      if (!escritor) return null;
      return consertarFidelidadeDoPost(x, r, textos, escritor, { prazoMs, sinal, acabar: op.acabar });
    } } : {}),
  })));
  return comRepertorio({ ...a, posts, ...(snapshot ? { fontes_fidelidade: snapshot } : {}) });
}
