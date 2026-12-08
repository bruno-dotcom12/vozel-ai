// Rodada 10: o portão com a checagem por IA da Lente (checagem-ia.ts: promessa que o código não conta, fato, privacidade
// e "a marca postaria isso?"). Fica fora do portao.ts porque a checagem importa o portão. Os bloqueios da IA entram na
// mesma reescrita única das regras; depois, a IA confere de novo só os posts reescritos que tinham bloqueio dela (no
// máximo 1 chamada a mais por post). O que sobrar vira o item do portão (bloqueia); sugestão vira item que não bloqueia;
// IA fora do ar ou sem chave: só as regras do código.
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { corrigirTiques, type ResultadoTiques } from "@/lib/aprendizado/tiques";
import { checarPostsComIa, TIPOS_SO_AVISO, type ContextoChecagem, type ProblemaChecagem, type ResultadoChecagem } from "./checagem-ia";
import { marcarPortao, portao, PREFIXO_PORTAO, type ContextoPortao, type Reprovacao } from "./portao";
import { consertarPost, consertosDeCodigo } from "./portao-consertos";
import { MARCAS_IA } from "./marcas-ia";
import { semPiorar } from "./sem-piorar";
import type { RegraMotor } from "@/lib/regras-motor/contrato";

export interface OpcoesPortaoIa {
  /** A checagem por IA (padrão: checarPostsComIa com ctxIa). */
  checar?: (posts: PostGerado[]) => Promise<ResultadoChecagem[]>;
  ctxIa?: ContextoChecagem;
  prazoMs?: number;
  fatos?: string[];
  /** Segunda reescrita só com os motivos que sobraram (padrão: sim; o motor desliga quando falta tempo). */
  segundaVolta?: boolean;
  /**
   * Rodada 16 (prova 2): a checagem do gancho reescrito (o avaliador dos ganchos com o alvo do humor). Sem ela, o freio
   * da reescrita (sem-piorar.ts) só usa o código.
   */
  ganchoRiDoCliente?: (gancho: string, p: PostGerado) => Promise<boolean>;
  /** Rodada 17: as regras ligadas do motor; a reescrita do portão leva o princípio das que servem a cada post. */
  regras?: readonly RegraMotor[];
}

export interface ResultadoPortaoIa extends ResultadoTiques {
  /** Bloqueios da IA que sobraram, por post: o fim do lote os mantém no item do portão. */
  pendentesIa: Map<string, Reprovacao[]>;
  /** Os códigos de cada post na primeira passada (para o log e para medir quantos foram barrados e por qual regra). */
  primeiraPassada: Map<string, string[]>;
  /** Posts que o modelo reescreveu (os consertos em código não contam): só eles voltam à revisão de português. */
  reescritosPeloModelo: Set<string>;
}

/** O texto que a IA conferiu: o problema dela vale só para esse texto (reescrito, só vale a nova conferência). */
const assinatura = (p: PostGerado) => JSON.stringify([p.gancho, p.slides.map((s) => [s.titulo, s.texto]), p.legendas]);

/** Sugestão da IA que vira item de revisão: só a que o founder precisa conferir (fato, privacidade). */
const SUGESTAO_DO_FOUNDER = new Set<string>(["fato", "privacidade"]);

const comoReprovacao = (x: ProblemaChecagem): Reprovacao => ({
  codigo: "checagem-ia",
  corrigir: `${x.corrigir} (${x.onde}: "${x.trecho}")`,
  aviso: x.motivo,
});

export async function aplicarPortaoComIa(entrada: PostGerado[], llm: LLM | null, ctx: ContextoPortao = {}, op: OpcoesPortaoIa = {}): Promise<ResultadoPortaoIa> {
  // Rodada 13: o que a régua do Bruno resolve em código (rótulo repetido, R$, rodapé da capa) sai consertado antes, sem
  // pagar reescrita; a primeira passada ainda conta esses códigos (para medir).
  const deCodigo = new Map(entrada.map((p) => [p.id, portao(p, ctx).map((x) => x.codigo)] as const));
  const posts = entrada.map((p) => consertosDeCodigo(p, ctx));
  const checar = op.checar ?? ((ps: PostGerado[]) => checarPostsComIa(ps, op.ctxIa ?? {}));
  const bloqueios = new Map<string, Reprovacao[]>();
  const sugestoes = new Map<string, string[]>();
  // Rodada 15: costura e anti-marketing (sempre sugestão) entram só na primeira reescrita, para o texto que a IA leu.
  const daEscrita = new Map<string, Reprovacao[]>();
  const ler = (lista: PostGerado[], rs: ResultadoChecagem[]) => {
    for (const p of lista) {
      const r = rs.find((x) => x.post_id === p.id);
      if (!r || r.status !== "ok") continue;
      bloqueios.set(assinatura(p), r.problemas.filter((x) => x.gravidade === "bloqueio").map(comoReprovacao));
      const escrita = r.problemas.filter((x) => TIPOS_SO_AVISO.has(x.tipo));
      if (escrita.length) {
        daEscrita.set(assinatura(p), escrita.map((x): Reprovacao => ({ codigo: x.tipo === "costura" ? "costura-ia" : x.tipo === "anti_marketing" ? "anti-marketing-ia" : x.tipo === "termo" ? "termo-ia" : "contradicao-ia", corrigir: `${x.corrigir} (${x.onde}: "${x.trecho}")`, aviso: x.motivo })));
        console.info(`[analyze] escrita por IA: ${p.id} ${escrita.map((x) => x.tipo).join(",")}`);
      }
      sugestoes.set(p.id, r.problemas.filter((x) => x.gravidade === "sugestao" && SUGESTAO_DO_FOUNDER.has(x.tipo)).map((x) => x.motivo));
    }
  };
  ler(posts, await checar(posts).catch(() => []));
  const daIa = (p: PostGerado) => bloqueios.get(assinatura(p)) ?? [];
  const primeiraPassada = new Map<string, string[]>(posts.map((p) => [p.id, [...new Set([...(deCodigo.get(p.id) ?? []), ...[...portao(p, ctx), ...daIa(p)].map((x) => x.codigo)])]]));
  const motivos = (p: PostGerado) => [...portao(p, ctx), ...daIa(p), ...(daEscrita.get(assinatura(p)) ?? [])];
  const rodada = (lista: PostGerado[], quais = motivos) => corrigirTiques(lista, llm, {
    soSaude: true,
    alemDisso: quais,
    voltas: 1,
    rotuloRevisao: PREFIXO_PORTAO,
    prazoMs: op.prazoMs,
    fatos: op.fatos,
    regras: op.regras,
  });
  // Segunda volta da R10: o que a reescrita não resolveu e dá para resolver em código (tweet que não coube vira
  // carrossel, gancho fica com a frase que cabe, chamada sai do meio) sai resolvido sem ir para o founder.
  // Rodada 14: as marcas de voz (marcas-ia.ts) não contam nessa conta: o conserto em código mira o formato, e a voz do
  // texto consertado é a mesma de antes.
  const doFormato = (cs: string[]) => cs.filter((c) => !(MARCAS_IA as readonly string[]).includes(c));
  const consertar = (lista: PostGerado[]) => lista.map((p) => {
    const cods = portao(p, ctx).map((x) => x.codigo);
    if (!cods.length) return p;
    const c = consertarPost(p, cods);
    return doFormato(portao(c, ctx).map((x) => x.codigo)).length < doFormato(cods).length ? c : p;
  });
  const pedidos = new Map(posts.map((p) => [p.id, new Set(motivos(p).map((m) => m.corrigir))] as const));
  // Rodada 16 (prova 2): a reescrita só fica, campo por campo, se não piora (sem-piorar.ts).
  const freio = (base: PostGerado[], novos: PostGerado[]) => Promise.all(novos.map((p, i) => semPiorar(base[i], p, ctx, op.ganchoRiDoCliente)));
  const r = { ...(await rodada(posts)) };
  r.posts = await freio(posts, r.posts);
  const reescritosPeloModelo = new Set(r.posts.filter((p, i) => assinatura(p) !== assinatura(posts[i])).map((p) => p.id));
  let atuais = consertar(r.posts);
  // O que ainda reprova vai a uma 2ª reescrita, só com os motivos que sobraram. 3ª volta da R10 (tempo e custo): só os
  // motivos novos, que a 1ª reescrita trouxe; o mesmo pedido que o modelo já não resolveu vai para o founder.
  const novos = (p: PostGerado) => motivos(p).filter((m) => !pedidos.get(p.id)?.has(m.corrigir));
  const falhos = atuais.filter((p) => novos(p).length);
  if (llm && falhos.length && op.segundaVolta !== false) {
    const r2 = { ...(await rodada(falhos, novos)) };
    r2.posts = await freio(falhos, r2.posts);
    r2.posts.forEach((p, i) => { if (assinatura(p) !== assinatura(falhos[i])) reescritosPeloModelo.add(p.id); });
    const porId = new Map(r2.posts.map((p) => [p.id, p]));
    atuais = consertar(atuais.map((p) => porId.get(p.id) ?? p));
  }
  // A IA confere de novo só os posts reescritos que tinham bloqueio dela.
  const tinhaBloqueio = new Set(posts.filter((p) => daIa(p).length).map((p) => p.id));
  const reconferir = atuais.filter((p, i) => tinhaBloqueio.has(p.id) && assinatura(p) !== assinatura(posts[i]));
  if (reconferir.length) ler(reconferir, await checar(reconferir).catch(() => []));
  const pendentesIa = new Map(atuais.map((p) => [p.id, daIa(p)] as const).filter(([, l]) => l.length));
  // O log da régua interna fica para o fim da pauta (marcarPortao do lote), uma vez por post.
  const marcados = marcarPortao(atuais, ctx, (p) => pendentesIa.get(p.id) ?? [], { log: false }).map((p) => {
    const s = sugestoes.get(p.id) ?? [];
    return s.length ? { ...p, precisa_revisao: [...new Set([...(p.precisa_revisao ?? []), ...s])] } : p;
  });
  const reprovados = new Set(posts.filter((p) => portao(p, ctx).length || daIa(p).length).map((p) => p.id));
  const corrigidos = marcados.filter((p) => reprovados.has(p.id) && !(p.precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).length;
  return { posts: marcados, reprovados: reprovados.size, corrigidos, pendentesIa, primeiraPassada, reescritosPeloModelo };
}
