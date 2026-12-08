// Rodada 13, decisão do Bruno: o CASAMENTO empresa x viral. A cadeia é 1) contexto da empresa, 2) pauta com o assunto
// de cada vaga, 3) casamento: para cada assunto, o viral do nicho cujo mecanismo e dor combinam com ESTA empresa e ESTE
// assunto, 4) post = forma do viral + fatos e voz da empresa + o ângulo do casamento. Antes, escolherOrigens escolhia
// pelo formato, pelo material, pela variedade e pelo múltiplo, sem olhar a empresa nem o assunto.
//
// Uma chamada por pauta, no modelo dos posts sem raciocínio (provedorConfigurado("editor"): Sonnet 5.5, esforço baixo),
// com prazo curto (15 s) para não segurar a pauta. O código confere cada escolha (o viral existe, serve ao material da
// vaga, não repete no lote, no máximo 1 lista); vaga com escolha inválida, ou a chamada inteira falhando ou estourando o
// prazo, fica com a escolha determinística de antes (sem motivo). O assunto de cada vaga não muda: o casamento troca só
// o viral (e com ele o formato) e acrescenta o motivo (para o founder, no "Por que este post") e o ângulo (no pedido).
//
// Rodada 14 (comentário do Bruno sobre o viral do "emprego no Canadá" casado com "conciliar sem dar acesso ao banco":
// "conciliar o quê? não faz sentido a história"): o casamento pode DIZER NÃO. Ele recusa o modelo que não cabe no fato
// da vaga (a vaga pega o próximo), pode trocar o fato da vaga por um fato livre da memória que case melhor com um
// modelo forte (o assunto não fica preso antes da forma) e pode deixar a vaga sem modelo. Emprestado só com o mesmo
// público, nunca pelo setor.
import { z } from "zod";
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";
import { comTarefa } from "@/lib/llm/medidor";
import type { EscolhasMockups } from "@/lib/mockups/contrato";
import {
  comSemelhanca,
  ehViralDeLista,
  escolherComMotivo,
  escolherOrigensDeVideo,
  formatoMotorDoViral,
  ordemDosEmprestados,
  serveAoMaterial,
  type CandidatoOrigem,
  type PerfilDaEmpresa,
  type ViraisDoLote,
} from "@/lib/radar/origem";
import type { SemViral } from "@/lib/radar/sem-viral";
import type { Nicho } from "@/lib/types";
import { ASSUNTO_DO_NICHO } from "@/lib/radar/assunto-nicho";
import { receitaCurta } from "./laminas";
import type { ContextoMotor } from "./contexto";
import { DESCRICAO_LEITOR } from "./leitor";
import { LAYOUT_EM_PALAVRAS, opcoesDeOrigem, pautaDoLote, type HistoricoDaPauta, type PautaPost, type PautaRoteiro } from "./paralelo";

/** Prazo da chamada: passou disso, a pauta segue com a escolha determinística. */
export const PRAZO_CASAMENTO_MS = 15_000;
/** Candidatos de post e de Reels que vão no pedido (os primeiros na ordem de preferência que servem a alguma vaga). */
const MAX_CANDIDATOS_POST = 20;
const MAX_CANDIDATOS_VIDEO = 6;
export const MAX_MOTIVO = 160;
export const MAX_ANGULO = 240;
/** Palavras que o founder não lê no motivo. */
const JARGAO = /\b(vira(l|is|liz\w*)|engajamento|gancho|ganchos|hook|hooks|algoritmo)\b/i;

const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const NUMERO = /\d{2,}|R\$\s*\d|\d\s*%|\d+\s*(mil|reais|anos|meses|dias|horas|clientes|vezes|quilos|kg|semanas)\b/i;

export const SISTEMA_CASAMENTO = `Você casa cada vaga de uma pauta de redes sociais com um post real que deu muito certo no nicho (um modelo, chamado de viral nos dados). Cada vaga chega com um fato da empresa (o assunto); você escolhe a forma: o modelo cujo mecanismo e cuja dor combinam com esta empresa, com o público dela e com o fato da vaga.

Regras:
- Case pelo mecanismo (como o post prende e faz a pessoa querer a próxima lâmina) e pela dor (o que o público vive), nunca pelo tema da superfície: um modelo de outro assunto serve se o mecanismo dele cabe no fato da empresa.
- Leia como uma pessoa de fora: imagine o post desta empresa feito na forma do modelo. Se a história não fica de pé (quem lê perguntaria "isso o quê?", o desejo do modelo não é o desejo deste público, o fato teria que ser torcido), o modelo não serve a essa vaga: ponha o id dele em "recusa" da vaga. A vaga fica com o próximo que sirva.
- Se um fato de "fatos_livres" casar melhor com um modelo forte do que o fato da vaga, troque: devolva o id do fato em "memoria_id" (cada fato numa vaga só). Sem troca, "memoria_id" vazio.
- Se nenhum modelo couber na vaga, devolva "viral_id" vazio: a vaga segue sem modelo. Melhor sem modelo do que com um que não cabe.
- Prefira o modelo do próprio nicho. O emprestado ("emprestado": true) só quando fala com o MESMO público desta empresa (quem lê vive a mesma dor ou o mesmo desejo) e casa claramente melhor; nunca por ser do mesmo setor.
- O modelo com "so_forma": true é de outro nicho e vale SÓ pela forma (formato, número de lâminas, abertura, capa, o que faz salvar ou mandar); o assunto, a dor e o público dele não contam, e por isso o pedido não os traz. Use quando a forma serve ao assunto da vaga e nenhum modelo do próprio nicho serve.
- Cada modelo em uma vaga só: nunca repetir modelo no lote.
- Varie entre as vagas o desenho da capa e o tipo de abertura.
- No máximo 1 vaga do lote com modelo de lista ("lista": true).
- Escolha só entre os modelos que a vaga lista em "servem" (eles cabem no material que a empresa tem); vaga de vídeo só com modelo de vídeo.
- "motivo": para o dono da empresa, em português simples, uma frase de até ${MAX_MOTIVO} caracteres: por que essa forma serve a ele e a esse assunto. Sem o número do modelo (a tela mostra o número ao lado) e, no modelo emprestado, sem dizer "no seu nicho". Nunca escreva viral, engajamento, gancho, hook nem algoritmo. A frase diz a forma (como o post abre e aonde leva quem lê) ligada a um fato desta empresa, com as palavras dela.
- Quem fala na peça é quem assina (o dono da empresa ou a marca): o caso de um cliente entra contado por ele, nunca na voz do cliente. O motivo e o ângulo nunca dizem "uma frase do [cliente]".
- Prefira o fato que só esta empresa viveu. Fato que qualquer empresa do nicho ou da mesma época contaria igual (um acontecimento que todo mundo atravessou, a origem que todo negócio conta) é fórmula gasta: se houver um fato livre próprio que case com um modelo forte, troque.
- "angulo": para quem vai escrever, até ${MAX_ANGULO} caracteres: como o fato da empresa (o caso, o número, a frase do dono) entra no mecanismo do modelo.

Responda só com JSON, uma escolha por vaga: {"escolhas":[{"vaga":"p1","viral_id":"","memoria_id":"","recusa":[],"motivo":"","angulo":""}]}`;

/** O tom da empresa em palavras (as réguas de 0 a 1 do tom de voz). */
function tomEmPalavras(t: ContextoMotor["tom_de_voz"] | undefined): string {
  if (!t) return "";
  const lado = (v: number, baixo: string, alto: string) => (v <= 0.35 ? baixo : v >= 0.65 ? alto : null);
  return [lado(t.formal_descontraido, "formal", "descontraído"), lado(t.tecnico_simples, "técnico", "simples"), lado(t.serio_humor, "sério", "com humor"), lado(t.cauteloso_provocador, "cauteloso", "provocador")]
    .filter(Boolean)
    .join(", ");
}

/** O resumo compacto da empresa para o casamento: o que vende, público, dores e objeções, diferencial, casos e números, tom. */
export function resumoDaEmpresa(ctx: ContextoMotor): string {
  const site = ctx.empresa?.site_extraido;
  const k = ctx.conhecimento_founder;
  const casos = [
    ...(ctx.memoria_founder ?? []).filter((m) => NUMERO.test(m.texto)).slice(0, 4).map((m) => corte(m.texto, 160)),
    ...(k?.caso_com_numero ? [corte(k.caso_com_numero, 160)] : []),
    ...(site?.provas ?? []).filter((p) => /\d/.test(p)).slice(0, 3).map((p) => corte(p, 120)),
  ];
  const tom = tomEmPalavras(ctx.tom_de_voz);
  return [
    `- nicho: ${ctx.nicho}`,
    site?.proposta ? `- o que vende: ${corte(site.proposta, 220)}${site.produtos?.length ? ` (${site.produtos.slice(0, 3).map((p) => corte(p, 60)).join("; ")})` : ""}` : null,
    `- público: ${corte(ctx.publico_alvo, 200)}`,
    k?.problema_cliente ? `- dor do cliente: ${corte(k.problema_cliente, 200)}` : null,
    k?.objecao_cliente ? `- objeção do cliente: ${corte(k.objecao_cliente, 200)}` : null,
    k?.diferencial ? `- diferencial: ${corte(k.diferencial, 200)}` : null,
    casos.length ? `- casos e números disponíveis: ${casos.join(" | ")}` : "- casos e números disponíveis: nenhum (nada de modelo que dependa de número)",
    tom ? `- tom: ${tom}` : null,
  ]
    .filter((l): l is string => !!l)
    .join("\n");
}

/** A vaga tem história, bastidor ou foto real reservada (o modelo de bastidor precisa disso). */
function vagaComBastidor(ctx: ContextoMotor, p: PautaPost): boolean {
  const tipo = new Map((ctx.memoria_founder ?? []).map((m) => [m.id, m.tipo]));
  return !p.sem_foto_real || p.memoria.some((m) => ["historia", "bastidor"].includes(String(tipo.get(m.id))));
}

interface EntradaPedido {
  empresa: string;
  pauta: PautaPost[];
  roteiros: PautaRoteiro[];
  posts: CandidatoOrigem[];
  videos: CandidatoOrigem[];
  /** Os ids de post que servem a cada vaga (pelo material); sem isso, todos. */
  servem?: string[][];
  /** Rodada 14: os fatos da memória que nenhuma vaga reservou (a vaga pode trocar o fato por um destes). */
  livres?: { id: string; texto: string }[];
}

const linhaDoCandidato = (c: CandidatoOrigem) => {
  const v = c.viral;
  const r = v.receita;
  return JSON.stringify({
    id: v.id,
    formato: v.formato === "video" ? "video" : formatoMotorDoViral(v),
    laminas: r.laminas.length,
    abertura: v.tipo_gancho,
    // Rodada 19: o que veio só pela forma não leva o mecanismo, a dor nem o porquê (são o assunto de outro nicho).
    ...(c.soForma ? { so_forma: true } : { mecanismo: corte(r.mecanismo, 240), dor: r.dor ? corte(`${r.dor.qual}; aparece como ${r.dor.como_aparece}`, 200) : null }),
    capa: LAYOUT_EM_PALAVRAS[r.capa.layout],
    salva_por: v.gatilho_salvar,
    compartilha_por: v.gatilho_compartilhar,
    por_que: v.porque && !c.soForma ? corte(v.porque, 200) : null,
    numero: v.multiplo && v.fonte !== "simulada" ? `${String(Math.round(v.multiplo * 10) / 10).replace(".", ",")}x o normal do perfil` : null,
    emprestado: c.emprestado,
    lista: v.formato !== "video" && ehViralDeLista(v),
  });
};

/** O pedido da chamada: a empresa, as vagas com o assunto e o que serve a cada uma, e os modelos candidatos. */
export function pedidoDoCasamento(e: EntradaPedido): string {
  const idsPost = e.posts.map((c) => c.viral.id);
  const vagasPost = e.pauta.map((p, i) =>
    JSON.stringify({
      vaga: p.post_id,
      perfil: p.trilho,
      ...(p.leitor ? { quem_le: DESCRICAO_LEITOR[p.leitor].quem } : {}),
      ...(p.tipo_pauta ? { tipo: p.tipo_pauta } : {}),
      assunto: p.foco ?? null,
      memoria: p.memoria.map((m) => ({ id: m.id, texto: corte(m.texto, 220) })),
      ...(p.tema_em_alta ? { tema_em_alta: p.tema_em_alta } : {}),
      ...(p.vaga ? { vaga_de_emprego: true } : {}),
      servem: e.servem?.[i] ?? idsPost,
    }));
  const vagasVideo = e.roteiros.map((r) =>
    JSON.stringify({ vaga: `v${r.indice + 1}`, video: true, memoria: r.memoria.map((m) => corte(m.texto, 220)), servem: e.videos.map((c) => c.viral.id) }));
  return [
    "EMPRESA",
    e.empresa,
    "",
    "VAGAS (cada uma com o fato dela; escolha a forma, recuse o que não cabe ou troque o fato por um livre)",
    ...vagasPost,
    ...vagasVideo,
    "",
    ...(e.livres?.length ? ["FATOS LIVRES (nenhuma vaga usa; uma vaga pode trocar o fato dela por um destes)", ...e.livres.map((m) => JSON.stringify({ id: m.id, texto: corte(m.texto, 220) })), ""] : []),
    "MODELOS DE POST",
    ...(e.posts.length ? e.posts.map(linhaDoCandidato) : ["(nenhum)"]),
    ...(e.roteiros.length ? ["", "MODELOS DE VÍDEO", ...(e.videos.length ? e.videos.map(linhaDoCandidato) : ["(nenhum)"])] : []),
  ].join("\n");
}

const respostaSchema = z.object({
  escolhas: z
    .array(
      z
        .object({
          vaga: z.string().trim().max(10),
          // Rodada 14 (auditoria, achado 3): "" é "nenhum cabe" (a vaga fica sem modelo); id que não se lê (número,
          // objeto, texto enorme) vira null e a vaga volta para a escolha determinística normal.
          viral_id: z.string().trim().max(120).nullable().catch(null),
          memoria_id: z.string().trim().max(120).optional().catch(undefined),
          recusa: z.array(z.string().trim().max(120)).max(40).optional().catch(undefined),
          motivo: z.string().optional().catch(undefined),
          angulo: z.string().optional().catch(undefined),
        })
        .passthrough(),
    )
    .max(30),
});

/** O motivo cita o número do modelo ("7x", "o normal do perfil"): o número é do código, ao lado da miniatura. */
const MOTIVO_COM_NUMERO = /\d+(?:[.,]\d+)?\s*x\b|o normal do perfil|\bvezes o normal\b/i;

/**
 * Motivo para o founder: uma frase curta, sem jargão, sem o número do modelo (uma fonte só para o número) e, no viral
 * emprestado, sem "seu nicho"; fora disso, sem motivo (a tela mostra a frase de sempre, com o número do código).
 */
const motivoLimpo = (m: string | undefined, emprestado = false) => {
  const t = (m ?? "").replace(/\s+/g, " ").trim();
  const serve = t && t.length <= MAX_MOTIVO && !JARGAO.test(t) && !/[—–]/.test(t) && !MOTIVO_COM_NUMERO.test(t) && !(emprestado && /\bseu nicho\b/i.test(t));
  return serve ? t : undefined;
};
const anguloLimpo = (a: string | undefined) => {
  const t = (a ?? "").replace(/\s+/g, " ").trim();
  return t ? corte(t, MAX_ANGULO) : undefined;
};

export interface EntradaCasamento {
  ctx: ContextoMotor;
  pauta: PautaPost[];
  roteiros: PautaRoteiro[];
  virais: ViraisDoLote | null | undefined;
  escolhas?: EscolhasMockups | null;
  historico?: HistoricoDaPauta;
  prazoMs?: number;
  /** A pessoa saiu: o casamento para (sem chamada nova) e a pauta segue com a escolha determinística. */
  sinal?: AbortSignal;
}

export interface ResultadoCasamento {
  pauta: PautaPost[];
  roteiros: PautaRoteiro[];
  /** Vagas (posts e roteiros) com o viral escolhido pela IA. */
  pela_ia: number;
  vagas: number;
  erro?: string;
}

/**
 * A pauta com os virais novos: o assunto de cada vaga (o foco e os itens da memória) fica; o viral e o formato mudam, e
 * a pauta refaz tudo o que depende do formato (revisão da R13): as fotos reservadas (só nos formatos com capa), o
 * "sem foto real", o bastidor sem material, o mix (motivo concreto para salvar), o tipo, o padrão e a única lista.
 */
function comOrigens(e: EntradaCasamento, origens: (CandidatoOrigem | null)[], trocas: (PautaPost["memoria"][number] | undefined)[] = [], semViral: (SemViral | null)[] = []): PautaPost[] {
  return pautaDoLote(e.ctx, e.pauta.length, e.escolhas, e.historico ?? {}, e.virais, {
    origens,
    semViral,
    memoria: e.pauta.map((p, i) => (trocas[i] ? [trocas[i]!] : p.memoria)),
    focos: e.pauta.map((p, i) => (trocas[i] ? `o item da memória reservado a este post (${trocas[i]!.id})` : p.foco)),
  });
}

/**
 * Rodada 14: os fatos da memória que nenhuma vaga (post ou roteiro) reservou, uma história só uma vez, para o
 * casamento poder trocar o fato de uma vaga por um que case melhor com um modelo forte.
 */
export function fatosLivres(ctx: ContextoMotor, pauta: PautaPost[], roteiros: PautaRoteiro[], max = 8): { id: string; texto: string }[] {
  const itens = ctx.memoria_founder ?? [];
  const historia = (id: string) => itens.find((it) => it.id === id)?.historia ?? id;
  const tomadas = new Set([...pauta.flatMap((p) => p.memoria), ...roteiros.flatMap((r) => r.memoria)].map((m) => historia(m.id)));
  const vistas = new Set<string>();
  return itens
    .filter((it) => {
      const h = it.historia ?? it.id;
      if (tomadas.has(h) || vistas.has(h)) return false;
      vistas.add(h);
      return true;
    })
    .slice(0, max)
    .map((it) => ({ id: it.id, texto: corte(it.texto, 400) }));
}

/**
 * O perfil desta empresa para a semelhança com os virais, agora com o assunto de cada vaga (foco, itens da memória e
 * tema em alta) decidido pela pauta.
 */
export function perfilDoLote(ctx: ContextoMotor, pauta: PautaPost[], roteiros: PautaRoteiro[] = []): PerfilDaEmpresa {
  const site = ctx.empresa?.site_extraido;
  const k = ctx.conhecimento_founder;
  const juntar = (xs: (string | null | undefined)[]) => xs.map((x) => x?.trim()).filter(Boolean).join(". ");
  return {
    vende: juntar([site?.proposta, ...(site?.produtos ?? []).slice(0, 5)]),
    publico: ctx.publico_alvo,
    dores: juntar([k?.problema_cliente, k?.objecao_cliente]),
    assuntos: juntar([
      ...pauta.flatMap((p) => [p.foco, p.tema_em_alta, ...p.memoria.map((m) => m.texto)]),
      ...roteiros.flatMap((r) => r.memoria.map((m) => m.texto)),
    ]),
    ...(ctx.nicho in ASSUNTO_DO_NICHO ? { nicho: ASSUNTO_DO_NICHO[ctx.nicho as Nicho] } : {}),
  };
}

/**
 * Os candidatos na ordem do pedido: os do nicho da conta como vieram; os emprestados pela semelhança com esta empresa
 * e com o assunto das vagas (a tabela de vizinhos só desempata).
 */
function pelaSemelhanca(lista: CandidatoOrigem[], perfil: PerfilDaEmpresa, nicho: Nicho | null): CandidatoOrigem[] {
  const emprestados = lista.filter((c) => c.emprestado);
  if (emprestados.length < 2) return lista;
  const ordenados = comSemelhanca(emprestados, perfil).sort(ordemDosEmprestados(nicho));
  const fora = (c: CandidatoOrigem) => Number(!!c.viral.idioma && c.viral.idioma !== "pt");
  return [...lista.filter((c) => !c.emprestado), ...ordenados].sort((a, b) => fora(a) - fora(b));
}

/** Os candidatos do pedido: sem os das últimas pautas quando sobram bastantes, na ordem de preferência, até o teto. */
function paraOPedido(lista: CandidatoOrigem[], recentes: Set<string>, vagas: number, teto: number): CandidatoOrigem[] {
  const novos = lista.filter((c) => !recentes.has(c.viral.id));
  return (novos.length >= vagas ? novos : lista).slice(0, teto);
}

/**
 * O casamento da pauta: uma chamada que escolhe o viral de cada vaga (posts e roteiros) pela empresa e pelo assunto.
 * Nunca lança. Sem modelo, sem viral ou com a chamada falhando, devolve a pauta como veio (escolha determinística).
 */
export async function casarViraisComPauta(llm: LLM | null, e: EntradaCasamento): Promise<ResultadoCasamento> {
  const vagas = e.pauta.length + e.roteiros.length;
  const sem = (erro?: string): ResultadoCasamento => ({ pauta: e.pauta, roteiros: e.roteiros, pela_ia: 0, vagas, ...(erro ? { erro } : {}) });
  const doLote = { posts: e.virais?.posts ?? [], videos: e.virais?.videos ?? [] };
  if (!llm || !vagas || (!doLote.posts.length && !(doLote.videos.length && e.roteiros.length))) return sem();
  if (e.sinal?.aborted) return sem("abortado");
  const opcoes = opcoesDeOrigem(e.ctx, e.pauta.length, e.escolhas, e.historico ?? {});
  const recentes = new Set(opcoes.recentes ?? []);
  // O que serve a cada vaga pelo material (o bastidor só onde há história, bastidor ou foto real reservada).
  const servePost = (c: CandidatoOrigem, i: number) => serveAoMaterial(c, opcoes, i) && (c.viral.formato !== "bastidor-founder" || vagaComBastidor(e.ctx, e.pauta[i]));
  // Motor automático: os emprestados vão na ordem da semelhança com esta empresa e com o assunto das vagas (no pedido
  // e na escolha determinística das vagas que a IA não resolver).
  const perfil = perfilDoLote(e.ctx, e.pauta, e.roteiros);
  const posts = pelaSemelhanca(doLote.posts, perfil, e.virais?.nicho ?? null);
  const videos = pelaSemelhanca(doLote.videos, perfil, e.virais?.nicho ?? null);
  const candidatosPost = paraOPedido(posts.filter((c) => e.pauta.some((_, i) => servePost(c, i))), recentes, e.pauta.length, MAX_CANDIDATOS_POST);
  // Reels com 3 momentos ou mais primeiro (a receita curta só dá a abertura); a ordem de preferência fica no resto.
  const videosNaOrdem = [...videos].sort((a, b) => Number(receitaCurta(a.viral.receita.laminas.length)) - Number(receitaCurta(b.viral.receita.laminas.length)));
  const candidatosVideo = e.roteiros.length ? paraOPedido(videosNaOrdem, recentes, e.roteiros.length, MAX_CANDIDATOS_VIDEO) : [];
  const livres = fatosLivres(e.ctx, e.pauta, e.roteiros);
  const pedido = pedidoDoCasamento({
    empresa: resumoDaEmpresa(e.ctx),
    pauta: e.pauta,
    roteiros: e.roteiros,
    posts: candidatosPost,
    videos: candidatosVideo,
    servem: e.pauta.map((_, i) => candidatosPost.filter((c) => servePost(c, i)).map((c) => c.viral.id)),
    livres,
  });
  let escolhas: z.infer<typeof respostaSchema>["escolhas"];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let aoSair: (() => void) | undefined;
  try {
    const prazo = new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new Error("prazo")), e.prazoMs ?? PRAZO_CASAMENTO_MS);
    });
    // A pessoa saiu no meio: para de esperar (a chamada não aceita sinal; a resposta, se vier, é ignorada).
    const saiu = new Promise<never>((_, rej) => {
      aoSair = () => rej(new Error("abortado"));
      e.sinal?.addEventListener("abort", aoSair, { once: true });
    });
    const txt = await Promise.race([comTarefa("casamento", () => llm.gerar(SISTEMA_CASAMENTO, pedido)), prazo, saiu]);
    const lido = respostaSchema.safeParse(extrairJson(txt));
    if (!lido.success) throw new Error("resposta fora do formato");
    escolhas = lido.data.escolhas;
  } catch (err) {
    const erro = err instanceof Error ? err.message.slice(0, 80) : "erro";
    console.info(`[analyze] casamento: 0 de ${vagas} vagas pela IA (${erro}; segue a escolha determinística)`);
    return sem(erro);
  } finally {
    if (timer) clearTimeout(timer);
    if (aoSair) e.sinal?.removeEventListener("abort", aoSair);
  }
  const porVaga = new Map(escolhas.map((x) => [x.vaga.toLowerCase(), x]));
  const fixo = (lista: CandidatoOrigem[], vaga: string, extra: (c: CandidatoOrigem) => boolean = () => true): CandidatoOrigem | undefined => {
    const x = porVaga.get(vaga);
    const c = x ? lista.find((y) => y.viral.id === x.viral_id) : undefined;
    if (!x || !c || !extra(c)) return undefined;
    const motivo = motivoLimpo(x.motivo, c.emprestado);
    const angulo = anguloLimpo(x.angulo);
    return { ...c, ...(motivo ? { motivo } : {}), ...(angulo ? { angulo } : {}) };
  };
  const fixosPost = e.pauta.map((p, i) => fixo(posts, p.post_id, (c) => c.viral.formato !== "bastidor-founder" || vagaComBastidor(e.ctx, e.pauta[i])));
  const fixosVideo = e.roteiros.map((r) => fixo(videos, `v${r.indice + 1}`));
  // Rodada 14: o que o casamento recusou em cada vaga sai da escolha dela. Auditoria (achado 3): "viral_id" vazio é
  // "nenhum dos que eu vi cabe": a vaga fica SEM modelo (o motor já tem o caminho sem viral), nunca com um viral de fora
  // do pedido, que a IA nem viu.
  const excluir = e.pauta.map((p) => {
    const x = porVaga.get(p.post_id.toLowerCase());
    if (!x) return undefined;
    const recusa = new Set((x.recusa ?? []).filter(Boolean));
    return recusa.size ? recusa : undefined;
  });
  const semModelo = e.pauta.map((p) => porVaga.get(p.post_id.toLowerCase())?.viral_id === "");
  // Rodada 14: a troca do fato da vaga por um fato livre (cada fato numa vaga só).
  const usadosLivres = new Set<string>();
  const trocas = e.pauta.map((p) => {
    const id = porVaga.get(p.post_id.toLowerCase())?.memoria_id;
    const m = id ? livres.find((x) => x.id === id) : undefined;
    if (!m || usadosLivres.has(m.id)) return undefined;
    usadosLivres.add(m.id);
    return { id: m.id, texto: m.texto };
  });
  // O código confere (existe, serve ao material, sem repetir, no máximo 1 lista) e completa as vagas que sobraram.
  // Rodada 19: a vaga que fica sem viral guarda por quê (o casamento "nenhum cabe", a recusa por assunto, o material, o lote).
  const escolhaPost = posts.length
    ? escolherComMotivo(posts, e.pauta.length, { ...opcoes, fixos: fixosPost, excluir, semModelo, funil: e.virais?.funil })
    : { origens: e.pauta.map(() => null), semViral: e.pauta.map((p) => p.sem_viral ?? null) };
  const origensPost = escolhaPost.origens;
  const semModeloVideo = e.roteiros.map((r) => porVaga.get(`v${r.indice + 1}`)?.viral_id === "");
  const origensVideo = escolherOrigensDeVideo(videos, e.roteiros.length, { recentes: opcoes.recentes, conta: opcoes.conta, fixos: fixosVideo, semModelo: semModeloVideo });
  const daIa = (o: CandidatoOrigem | null, f: CandidatoOrigem | undefined) => !!o && !!f && o.viral.id === f.viral.id;
  const pelaIa = origensPost.filter((o, i) => daIa(o, fixosPost[i])).length + origensVideo.filter((o, i) => daIa(o, fixosVideo[i])).length;
  const recusas = excluir.filter(Boolean).length;
  const trocou = trocas.filter(Boolean).length;
  const vazias = [...semModelo, ...semModeloVideo].filter(Boolean).length;
  console.info(`[analyze] casamento: ${pelaIa} de ${vagas} vagas pela IA${recusas ? `, ${recusas} com recusa` : ""}${vazias ? `, ${vazias} sem modelo` : ""}${trocou ? `, ${trocou} com o fato trocado` : ""}`);
  return {
    pauta: comOrigens(e, origensPost, trocas, escolhaPost.semViral),
    roteiros: e.roteiros.map((r, i) => {
      const o = origensVideo[i];
      if (o) return { ...r, origem: o };
      const { origem: _o, ...resto } = r;
      void _o;
      return resto;
    }),
    pela_ia: pelaIa,
    vagas,
  };
}
