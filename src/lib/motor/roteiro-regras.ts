// Rodada 15B (Lente): as regras do prompt do Bruno no roteiro de vídeo, no que é código (puro, sem IA). O roteiro do
// SaaS era a única vaga em que a r14 ainda ganhava: falas de 28 a 40 palavras, didáticas, a mesma explicação duas
// vezes, jargão e um "!" de anúncio (docs/rodada-15/juiz-amostra-final.md). Aqui: o teto da fala (o mesmo no pedido e
// no portão), a chamada do vídeo pelo plano de chamadas e a pontuação determinística no fim da cadeia.
//
// Rodada 16 (Lente): o roteiro que conta até o fim. A história com virada ganha a cena da causa logo depois dela e a cena
// do que fazer antes da chamada (os papéis das cenas, que o portão confere); a história vai até 75 s; o caso diz de qual
// item da memória veio (origem_caso, o mesmo campo dos posts); a chamada vende ligada à cena e, em nicho com conselho de
// classe, não capta (decisão do Bruno, 06/10: envio, salvar ou entender como funciona).
//
// Rodada 16, depois da auditoria de cobertura (decisão do Bruno, 06/10, sobre o roteiro SaaS da v2: «aprofundaria mais
// para ter mais história, senão o roteiro do vídeo fica muito rápido»): a história funda. Mais cenas do caso real da
// memória antes da virada, uma delas com a dor dita por dentro (papel "dor"), e a fala com a fluidez e o papel dos posts
// adaptados a quem grava; a história vai de 65 a 90 s, em 8 a 10 cenas. O portão confere pelos papéis (caso-raso) e a
// reescrita dele só usa os fatos do item da memória que o roteiro conta.
import type { Arquetipo } from "@/lib/qualidade/avaliador/tipos";
import type { PlanoDaPauta } from "./chamadas";
import type { TipoChamada } from "./constantes";
import { conhecimentoPreenchido, type ConhecimentoFounder, type RoteiroVideo } from "./contrato";
import { CHAMADAS_SEM_CAPTACAO } from "./chamada-regras";
import { origemDoCaso } from "./origem-caso";
import { pontuarLegenda, semExclamacao, semTravessao } from "./pontuacao";

/**
 * Teto de palavras de cada fala (cena e chamada final): cerca de 8 segundos a 2,5 palavras por segundo, o tamanho de um
 * corte de Reels. Igual ao teto do primeiro tweet. A duração do vídeo vem de mais cenas (até 6), nunca de fala longa: 12
 * do gancho + 6 cenas de 20 + 20 da chamada dão os 60 s do teto da faixa padrão.
 */
export const MAX_PALAVRAS_FALA = 20;

/**
 * Rodada 16: a fala da causa pode passar do teto, até MAX_PALAVRAS_CAUSA, desde que comece pela frase do porquê (até
 * MAX_PALAVRAS_NUCLEO_CAUSA). Nos virais aprovados a frase do porquê tem mediana de 9 palavras e a lâmina dela é a mais
 * longa do post (data/referencias-bruno/r16/fechos-e-causas.md). Texto claro (decisão do Bruno: "não mexa no roteiro
 * nesta etapa"): a lâmina da causa do post passou a 20 (motor/regua.ts); a fala da causa do roteiro segue em 25, com
 * constante própria.
 */
export const MAX_PALAVRAS_CAUSA = 25;
export const MAX_PALAVRAS_NUCLEO_CAUSA = 14;

/**
 * Cenas por roteiro: 3 a 6; a história vai de 8 a 10 (a causa e o que fazer ganharam cena própria e, depois da
 * auditoria de cobertura, o caso ganhou mais cenas antes da virada, uma delas com a dor por dentro).
 */
export const MAX_CENAS_ROTEIRO = 6;
export const MIN_CENAS_HISTORIA = 8;
export const MAX_CENAS_HISTORIA = 10;
/**
 * Cenas do caso (papel "historia" ou "dor") antes da virada: o momento, o que a pessoa viveu e a dor por dentro. A
 * âncora SaaS que o Bruno achou rápida tinha 2 (a média dos clientes e o "falta braço") e nenhuma de dor.
 */
export const MIN_CENAS_CASO = 3;

/**
 * O papel de cada cena, que o modelo marca e o portão confere: o caso contado, a dor dita por dentro (o que a pessoa
 * pensou ou sentiu naquela hora, antes da virada), a virada, a causa (logo depois da virada) e o que fazer (depois da
 * causa, antes da chamada).
 */
export const PAPEIS_CENA = ["historia", "dor", "virada", "causa", "o_que_fazer"] as const;
/** Os papéis por extenso, para os prompts (seção 12, reescrita do portão). */
export const LISTA_PAPEIS_CENA = "historia, dor, virada, causa ou o_que_fazer";
export type PapelCena = (typeof PAPEIS_CENA)[number];

const ehPapel = (x: unknown): x is PapelCena => typeof x === "string" && (PAPEIS_CENA as readonly string[]).includes(x.trim());
/** Virada e causa aparecem numa cena só; o caso e o que fazer podem ocupar mais de uma. */
const PAPEL_UNICO = new Set<PapelCena>(["virada", "causa"]);
/** Radicais (5 letras) das palavras de 4 letras ou mais da fala, sem acento: o que diz que duas falas são a mesma cena. */
const radicaisDaFala = (t: string) => new Set((t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((w) => w.slice(0, 5)));
/** Metade dos radicais da fala menor em comum (e pelo menos 2): a reescrita da mesma cena. */
const MIN_PARTE_MESMA_CENA = 0.5;

function cenaMaisParecida(fala: string, antigas: readonly { fala: string; papel?: PapelCena }[]): { fala: string; papel?: PapelCena } | undefined {
  const r = radicaisDaFala(fala);
  let melhor: { c: (typeof antigas)[number]; nota: number } | undefined;
  for (const c of antigas) {
    const a = radicaisDaFala(c.fala);
    const comum = [...r].filter((w) => a.has(w)).length;
    const nota = comum / Math.max(1, Math.min(r.size, a.size));
    if (comum >= 2 && nota >= MIN_PARTE_MESMA_CENA && (!melhor || nota > melhor.nota)) melhor = { c, nota };
  }
  return melhor?.c;
}

/**
 * Auditoria da Fase 2 (A1): toda reescrita do roteiro (o portão, o ajuste do founder) remontava as cenas só com fala,
 * tela e como gravar, e o papel sumia: o portão via uma história sem causa e descartava a reescrita que consertava a
 * chamada. Aqui o papel volta: o que o modelo devolveu, se for da lista; senão o da cena antiga mais parecida, ou o da
 * cena de mesmo lugar quando nenhuma se parece e o número de cenas é o mesmo. Virada e causa ficam numa cena só.
 */
export function comPapeisDasCenas<C extends { fala: string; papel?: unknown }>(
  novas: readonly C[],
  antigas: readonly { fala: string; papel?: PapelCena }[],
): (Omit<C, "papel"> & { papel?: PapelCena })[] {
  const doModelo = novas.map((c) => (ehPapel(c.papel) ? (c.papel.trim() as PapelCena) : undefined));
  const usados = new Set(doModelo.filter((p): p is PapelCena => !!p && PAPEL_UNICO.has(p)));
  const mesmoLugar = novas.length === antigas.length;
  return novas.map((c, i) => {
    const { papel: _p, ...resto } = c;
    void _p;
    let papel = doModelo[i];
    if (!papel) {
      // A cena antiga mais parecida primeiro (o mesmo número de cenas não quer dizer a mesma ordem: a reescrita pode juntar
      // duas e dividir outra); a do mesmo lugar só quando nenhuma se parece (fala reescrita por inteiro).
      const reserva = (cenaMaisParecida(c.fala, antigas) ?? (mesmoLugar ? antigas[i] : undefined))?.papel;
      if (reserva && !(PAPEL_UNICO.has(reserva) && usados.has(reserva))) papel = reserva;
      if (papel && PAPEL_UNICO.has(papel)) usados.add(papel);
    }
    return papel ? { ...resto, papel } : resto;
  });
}

/** Faixa de duração dos vídeos pela escolha do founder (Rodada 8). Sem escolha, o padrão: 45 a 60 s. */
export const DURACOES_VIDEO = { padrao: { min: 45, max: 60 }, curto: { min: 30, max: 45 } } as const;
export type DuracaoVideo = keyof typeof DURACOES_VIDEO;

/**
 * Rodada 16: a história no padrão vai de 65 a 90 s. Era de 55 a 75 s (5 momentos em 6 a 8 cenas), e o roteiro SaaS da
 * v2, com 55 s, ainda saiu «muito rápido» para o Bruno. Agora o caso ganha cenas antes da virada (o momento, o que a
 * pessoa viveu, a dor por dentro): 8 a 10 cenas de 17 a 19 palavras, mais o gancho e a chamada, dão de 165 a 220
 * palavras, de 65 a 90 s a 2,5 palavras por segundo. 90 s é o teto da duração calculada (duracaoDoRoteiro) e o que um
 * Reels falado com história segura; a duração vem de mais cenas, nunca de fala mais longa. O curto escolhido pelo
 * founder fica curto: a história cabe em menos cenas, sem perder a causa nem o que fazer.
 */
export const DURACAO_HISTORIA = { min: 65, max: 90 } as const;

/** Palavras faladas por segundo (a mesma conta de duracaoDoRoteiro). */
const PALAVRAS_POR_SEGUNDO = 2.5;

export function faixaDoRoteiro(d: DuracaoVideo | null | undefined, arquetipo?: Arquetipo | null): { min: number; max: number } {
  if (d === "curto") return { ...DURACOES_VIDEO.curto };
  return arquetipo === "historia" ? { ...DURACAO_HISTORIA } : { ...DURACOES_VIDEO.padrao };
}

export function faixaDeDuracao(d: DuracaoVideo | null | undefined, arquetipo?: Arquetipo | null): string {
  const f = faixaDoRoteiro(d, arquetipo);
  const p = (s: number) => Math.round((s * PALAVRAS_POR_SEGUNDO) / 5) * 5;
  return `duração: ${f.min} a ${f.max} segundos de fala, cerca de ${p(f.min)} a ${p(f.max)} palavras somando gancho, cenas e chamada final; "duracao_seg" nessa faixa. Cada cena acrescenta algo (um passo, um detalhe da história, um exemplo); nada de encher com repetição.`;
}

/** O caminho dos roteiros juntos (sem pauta por vídeo, sem arquétipo): a faixa da história e a dos outros vídeos. */
export function faixaDosRoteirosJuntos(d: DuracaoVideo | null | undefined): string {
  if (d === "curto") return faixaDeDuracao(d);
  const h = faixaDoRoteiro(d, "historia");
  const p = (s: number) => Math.round((s * PALAVRAS_POR_SEGUNDO) / 5) * 5;
  return `${faixaDeDuracao(d)} O roteiro que conta uma história com virada e causa vai de ${h.min} a ${h.max} segundos de fala (cerca de ${p(h.min)} a ${p(h.max)} palavras, até ${MAX_CENAS_HISTORIA} cenas).`;
}

/**
 * Rodada 16: as regras da história contada até o fim, na seção 12 do sistema (princípio geral, nunca a frase de um caso).
 * Do estudo do Ocre: a causa numa lâmina própria logo depois da virada (10 de 16 virais com porquê), em imagem do dia a
 * dia ou na voz de alguém; o que fazer em primeira pessoa, frase pronta, imagem ou pergunta, nunca rótulo de aula.
 */
export const REGRAS_HISTORIA_ROTEIRO = [
  `  - História contada até o fim, que segura: o gancho prende no primeiro segundo e, a cada virada, a cena anterior termina com a promessa do que vem (um detalhe que falta, uma pergunta que a cena seguinte responde), sem anunciar ("e foi aí que tudo mudou", "sabe o que é pior?"). Cada cena traz um fato novo do caso.`,
  `  - Toda história com virada diz por quê: logo depois da virada, uma cena só com a causa, uma causa só e com o mecanismo (o que acontece, na ordem em que acontece), começando por uma frase curta com o porquê (cerca de 9 a 12 palavras), em imagem do dia a dia ou na voz de alguém, sem termo técnico. É a única fala que pode ir até ${MAX_PALAVRAS_CAUSA} palavras.`,
  `  - Depois da causa, o que quem assiste faz: o que você faz desde então, em primeira pessoa, uma frase pronta para usar, uma imagem ou uma pergunta que devolve a decisão; nunca rótulo de aula ("Dica", "Evite", "A causa:", "O segredo é") nem na fala nem na tela. Essa cena é o que vale salvar.`,
  `  - Em cada cena, "papel": "historia" (o caso), "dor" (a dor por dentro), "virada", "causa" ou "o_que_fazer". A história tem todos, nessa ordem, com a causa logo depois da virada; o vídeo de outro arquétipo marca os que tiver.`,
].join("\n");

/**
 * Depois da auditoria de cobertura (decisão do Bruno, 06/10): a história funda, na seção 12 e no pedido do vídeo.
 * Princípio geral, das notas dele e do guia de escrita humana (P5, a dor por dentro), nunca a frase de um caso.
 */
export const REGRAS_HISTORIA_FUNDA = [
  `  - História funda, que não passa rápido: antes da virada, pelo menos ${MIN_CENAS_CASO} cenas do caso real (quem é e onde, o que estava acontecendo, o que a pessoa tentou ou quanto custou), cada uma com um fato novo do item da memória, na ordem em que aconteceu; o gancho promete, as cenas do caso fazem quem assiste viver junto, e só então a virada.`,
  `  - Uma dessas cenas é a dor por dentro ("papel": "dor"): o que a pessoa pensou ou sentiu naquela hora, como ela diria (a dúvida, o medo, a pergunta que não sai da cabeça), e o que ela perde, com o número quando o item tem; de quem viveu o caso ou de quem assiste, nunca da marca, e sem frase de empatia solta ("sei como é").`,
  `  - Tudo das fontes: as cenas do caso usam só o que o item da memória conta (quem, onde, quanto, quando), sem fato que o item não diz (nome, número, acontecimento). Se o item é curto, a cena se divide em o que aconteceu e o que a pessoa pensou, nunca ganha fato novo.`,
].join("\n");

/**
 * A fala que se liga e diz quem é quem: a fluidez e a narração pelo papel dos posts (motor/regua.ts, REGRA_DA_FLUIDEZ e
 * REGRA_DO_PAPEL), adaptadas ao vídeo, que é falado por quem grava. A primeira pessoa fica (é a voz de quem aparece),
 * mas quem grava diz uma vez o próprio papel na história, e todo outro personagem entra pelo papel e pela ação.
 */
export const REGRAS_FALA_ROTEIRO = [
  `  - Cada cena continua a anterior, como numa conversa: retome quem age (pelo papel, pelo nome já apresentado ou por "ele", "ela") e, quando a história anda, ligue com a palavra de quem conta ("aí", "só que", "foi quando", "mas", "então", "no dia seguinte"); uma ação por frase, sem salto de assunto, de pessoa ou de tempo entre uma cena e outra. Muleta abrindo fala (Enfim, Olha, Bom) não.`,
  `  - Quem é quem pelo papel: quem grava fala em primeira pessoa, mas diz uma vez, na primeira cena em que age, qual é o papel dela na história (quem atendia, quem fechava o caixa, quem vendia); todo outro personagem entra pelo papel e pela ação ("a cliente queria fechar no mesmo dia"), com o nome só junto do papel na primeira vez; o termo que o papel usa é explicado na fala logo depois, dizendo o que é e para que serve.`,
  `  - A cena em que alguém age conta como gente conta para um amigo: o que fez, por que fez e o que sentiu ou viu acontecer; nunca relatório de procedimento.`,
].join("\n");

/** O pedido do vídeo de história (pedidoDoRoteiro): as cenas e a história funda numa linha. */
export const LINHA_HISTORIA_FUNDA = `- história até o fim e funda: pelo menos ${MIN_CENAS_CASO} cenas do caso antes da virada (uma delas a dor por dentro, "papel": "dor"), a virada, a causa logo na cena seguinte e o que fazer antes da chamada, cada cena com o "papel" dela; ${MIN_CENAS_HISTORIA} a ${MAX_CENAS_HISTORIA} cenas, com uma promessa do que vem antes de cada virada, e só fatos do item da memória.`;

/** O conectivo na fala do vídeo (REGRAS_ROTEIRO dos três caminhos): a muleta não abre fala; a palavra que liga a história, sim. */
export const CONECTIVO_NA_FALA = `Nenhuma fala começa com muleta (Enfim, Olha, Bom); "aí", "só que", "então" e "foi quando" abrem a fala quando ligam a cena à anterior.`;

/** Rodada 16: a chamada que vende no vídeo, pelos quatro mecanismos do Ocre (seção 12 do sistema). */
export const REGRAS_CHAMADA_ROTEIRO = `  - A chamada final vende sem folheto: ela continua o que o vídeo já deu (oferece o resto do que o vídeo mostrou), nomeia de novo o problema da cena com as palavras do vídeo, diz para quem serve ou traz o produto que já estava dentro do caso. Uma ação só, sem condição, prazo nem adjetivo de venda, e nunca o direct solto ("me chama no direct" sem dizer sobre o quê). Mandar para alguém diz quem, do mesmo grupo da cena ou na mesma situação; salvar diz para quando. Com "conselho" no CONTEXTO (profissão com conselho de classe), a chamada não capta: nenhum pedido a quem assiste para contratar, agendar ou orçar com este profissional, nem para levar ao direct o caso de quem assiste; ela convida a mandar para alguém nomeado pela situação, a salvar para a hora de usar ou a entender como funciona. Orientar a procurar um profissional de confiança pode.`;

// Rodada 16: em nicho com conselho de classe que veda captação, a chamada não capta (decisão do Bruno, 06/10). O conselho
// é calculado uma vez no contexto (ctx.conselho, conselhoDaConta) e a lista dos tipos que não captam mora em
// motor/chamada-regras.ts, a fonte única do post e do roteiro (auditoria da Fase 2, M3 e fronteira).
export const INSTRUCAO_SEM_CAPTACAO = `- nicho com conselho de classe: a chamada final não capta cliente. Nenhum pedido a quem assiste para contratar, agendar ou orçar com este profissional, nem para levar ao direct o caso de quem assiste; orientar a procurar um profissional de confiança pode. Ela convida a mandar o vídeo para alguém nomeado pela situação (quem vai passar pelo mesmo), a salvar para a hora de usar ou a entender como funciona (o link leva à página que explica, nunca à agenda).`;

/**
 * A chamada do vídeo pelo plano de chamadas da pauta (decisão do Bruno, 05/10: "o plano de chamadas manda"): o tipo que
 * o plano mais pede (no empate, a ordem do plano). Fora: o material no direct (no máximo 1 no lote, e ele é de um post)
 * e o "sem chamada" (todo vídeo termina pedindo uma ação). Sem plano ou sem tipo que sirva, undefined: vale a chamada
 * do leitor, como antes.
 */
export function chamadaDoRoteiro(plano: Pick<PlanoDaPauta, "chamadas"> | null | undefined, op: { semCaptacao?: boolean } = {}): TipoChamada | undefined {
  const tipos = [...(plano?.chamadas ?? [])]
    .map((c, i) => ({ ...c, i }))
    .filter((c) => c.quantidade > 0 && c.tipo !== "material_dm" && c.tipo !== "sem_chamada")
    .filter((c) => !op.semCaptacao || CHAMADAS_SEM_CAPTACAO.includes(c.tipo))
    .sort((a, b) => b.quantidade - a.quantidade || a.i - b.i);
  // Rodada 16: sem captação e sem tipo que sirva no plano, o envio (o que os aprovados de advocacia do Bruno fazem).
  return tipos[0]?.tipo ?? (op.semCaptacao ? "compartilhar" : undefined);
}

/** Os roteiros da pauta com a chamada do plano e o que o founder manda no direct (a instrução do direct usa). */
export function comPlanoNosRoteiros<R extends { chamada?: TipoChamada; oferta_direct?: PlanoDaPauta["oferta"]; sem_captacao?: boolean }>(roteiros: R[], plano: PlanoDaPauta | null | undefined): R[] {
  return roteiros.map((r) => {
    const tipo = chamadaDoRoteiro(plano, { semCaptacao: r.sem_captacao });
    if (!tipo) return r;
    return { ...r, chamada: tipo, ...(plano?.oferta && !r.sem_captacao ? { oferta_direct: plano.oferta } : {}) };
  });
}

/** Rodada 16: o aviso do roteiro de história cujo caso não está no que o founder contou (o motor não inventa caso). */
export const AVISO_CASO_SEM_ORIGEM = "Confira se este caso aconteceu mesmo com você ou com um cliente seu: ele não está no que você nos contou. Se não aconteceu, troque por um caso seu antes de gravar.";

const textosDoBruto = (r: Record<string, unknown>): string => {
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  const cenas = Array.isArray(r.cenas) ? r.cenas : [];
  return [s(r.gancho), ...cenas.map((c) => (typeof c === "string" ? c : c && typeof c === "object" ? s((c as { fala?: unknown }).fala) : "")), s(r.chamada_final), s(r.legenda)].join(" ");
};

/**
 * Caminho separado (uma chamada por vídeo): memoria_usada só com os itens reservados ao vídeo, os declarados ou, sem
 * declaração, os que o texto conta. A origem do caso não sai aqui: sai no fim da cadeia (comOrigemNoRoteiro), por onde
 * passam os três caminhos do roteiro (auditoria da Fase 2, M4).
 */
export function comMemoriaDoRoteiro<R extends Record<string, unknown>>(r: R, op: { memoria: readonly { id: string; texto: string }[] }): Omit<R, "origem_caso"> & { memoria_usada: string[] } {
  const { origem_caso: _o, ...resto } = r;
  void _o;
  return { ...resto, memoria_usada: origemDoCaso(textosDoBruto(r), Array.isArray(r.memoria_usada) ? r.memoria_usada : [], op.memoria).memoria_usada };
}

/** O roteiro conta uma história: pelo arquétipo ou pela virada marcada numa cena (o caminho junto não tem arquétipo). */
const contaHistoria = (r: Pick<RoteiroVideo, "arquetipo" | "cenas">) => r.arquetipo === "historia" || (r.cenas ?? []).some((c) => c.papel === "virada");

/**
 * Auditoria curta (M2): o que o founder contou no cadastro também é dele. As respostas viram itens da memória numa
 * extração em segundo plano; na primeira pauta da conta nova a memória ainda pode estar vazia e o CONTEXTO já traz a
 * história. Estes itens ("cadastro:<campo>") entram depois dos da memória: com o item já extraído, a origem é ele.
 */
export function relatosDoCadastro(c: ConhecimentoFounder | null | undefined): { id: string; texto: string }[] {
  return Object.entries(conhecimentoPreenchido(c) ?? {}).map(([campo, texto]) => ({ id: `cadastro:${campo}`, texto: String(texto) }));
}

/**
 * Fim da cadeia dos roteiros (os três caminhos: separado, junto e refeito): de qual item da memória veio o caso (o mesmo
 * campo dos posts). Vale o id declarado que existe na memória; sem declaração, o item que o texto conta. A origem que
 * o modelo escreveu nunca passa. História sem item (da memória ou do cadastro, relatosDoCadastro) vai para revisão, com
 * memória na conta ou sem (auditoria curta, M2: o founder novo também confere se o caso aconteceu).
 */
export function comOrigemNoRoteiro<R extends RoteiroVideo>(
  r: R,
  itens: readonly { id: string; texto: string }[] | null | undefined,
  cadastro: readonly { id: string; texto: string }[] = [],
): R {
  // A mesma origem dos posts (motor/origem-caso.ts): o id declarado que existe na memória ou o item que o texto conta.
  // Primeiro só a memória, depois só o cadastro: numa lista só, o item extraído e a resposta de mesmo texto se anulam.
  const texto = textosDoBruto(r as unknown as Record<string, unknown>);
  const daMemoria = origemDoCaso(texto, r.memoria_usada, itens ?? []);
  const o = daMemoria.origem_caso || !cadastro.length ? daMemoria : origemDoCaso(texto, r.memoria_usada, cadastro);
  const { origem_caso: _o, memoria_usada: _m, ...resto } = r;
  void [_o, _m];
  const semOrigem = !o.origem_caso && contaHistoria(r);
  return {
    ...resto,
    ...(o.memoria_usada.length ? { memoria_usada: o.memoria_usada } : {}),
    ...(o.origem_caso ? { origem_caso: o.origem_caso } : {}),
    ...(semOrigem ? { precisa_revisao: [...new Set([...(r.precisa_revisao ?? []), AVISO_CASO_SEM_ORIGEM])] } : {}),
  } as R;
}


/** Texto de tela (o que aparece escrito): sem exclamação, sem travessão e sem ponto final (pergunta fica com o "?"). */
const pontuarTela = (t: string | undefined) => (t ? semExclamacao(semTravessao(t)).trim().replace(/(?<![.…])\.(["”’»)]*)$/u, "$1") : t);
/** Fala: é dita, não lida; o ponto ajuda quem grava a respirar. Só sem exclamação (fora de fala literal) e travessão. */
const pontuarFala = (t: string) => (t ? semExclamacao(semTravessao(t)) : t);

/**
 * O roteiro com a pontuação da régua, no fim da cadeia: sem exclamação fora de fala literal entre aspas e sem travessão
 * em nada; texto de tela sem ponto final; a legenda segue fala corrida (como a do post). Idempotente.
 */
export function pontuarRoteiro<R extends RoteiroVideo>(r: R): R {
  return {
    ...r,
    titulo: pontuarTela(r.titulo) ?? r.titulo,
    gancho: pontuarFala(r.gancho),
    ...(r.gancho_tela !== undefined ? { gancho_tela: pontuarTela(r.gancho_tela) } : {}),
    cenas: (r.cenas ?? []).map((c) => ({ ...c, fala: pontuarFala(c.fala), ...(c.tela !== undefined ? { tela: pontuarTela(c.tela) } : {}) })),
    chamada_final: pontuarFala(r.chamada_final),
    legenda: pontuarLegenda(r.legenda),
  };
}
