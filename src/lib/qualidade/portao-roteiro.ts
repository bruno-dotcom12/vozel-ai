// Portão de qualidade dos roteiros de vídeo (Rodada 10), em código, com as mesmas regras de texto dos posts (placeholder,
// inglês, tiques, nome inventado, paciente, fórmula) e as do vídeo que o Bruno comentou nas 51 notas de roteiro: gancho
// curto e sem enchimento, texto de tela do gancho, tela sem palavra cortada, nenhuma frase repetida, "pra"/"para"
// consistente no que aparece escrito, linguagem que não exclui homem ou mulher, chamada só no fim, no máximo 1 cena de
// produto, legenda que não copia o roteiro, algo para salvar na tela e uma prova visual concreta em como_gravar.
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { formulasDoTexto, mesmoAssunto, nomeDaFormula } from "./repeticao";
import { concorrentesNoTexto } from "./guarda-marca";
import {
  corrigirSigla,
  siglaNoRoteiro,
  CTA,
  CHAMADA_GENERICA,
  cenarioInventado,
  FIM_CORTADO,
  frases,
  ganchoDeDono,
  ingles,
  MAX_FRASES_GANCHO,
  MAX_PALAVRAS_GANCHO,
  nomeInventado,
  pacienteNosTrechos,
  palavras,
  placeholder,
  reprovacoesDasMarcas,
  PROMESSA,
  semAcento,
  tiques,
  type ContextoPortao,
  type Reprovacao,
  type TextoDoPost,
  vocabularioDaConta,
} from "./portao";
import { marcasDaPeca } from "./marcas-ia";
import { leituraFriaRoteiro } from "./leitura-fria";
import { MAX_FRASES_GANCHO_ROTEIRO_ESTRATEGIA, MAX_PALAVRAS_GANCHO_ROTEIRO_ESTRATEGIA } from "@/lib/motor/regua";
import { MAX_PALAVRAS_PERGUNTA_GANCHO } from "./portao";
import { JARGAO, palavraRepetida } from "./avaliador/objetivo";
import { MAX_CENAS_HISTORIA, MAX_PALAVRAS_CAUSA, MAX_PALAVRAS_FALA, MAX_PALAVRAS_NUCLEO_CAUSA, MIN_CENAS_CASO } from "@/lib/motor/roteiro-regras";
import { INSTRUCAO_DA_CHAMADA, nomeDaChamada, tiposNoFim } from "@/lib/motor/chamadas";
import { fraseDeFolheto, fraseDirectSolta, fraseQueCapta, frasesDaChamada } from "@/lib/motor/chamada-regras";

export interface ContextoPortaoRoteiro extends ContextoPortao {
  /** O público é só de mulheres (menopausa, gestantes, mães): a linguagem no feminino não exclui ninguém. */
  publicoFeminino?: boolean;
  /** 3ª volta da R10: o vídeo fala com o cliente final que não é dono de negócio (o gancho não fala de dono para dono). */
  falaComCliente?: boolean;
  /** Rodada 16: o founder escolheu vídeo curto (a história cabe em menos cenas; o caso raso não vale). */
  duracaoCurta?: boolean;
  /** Rodada 16: os itens da memória da conta (o caso raso dá à reescrita os fatos do item que o roteiro conta). */
  memoria?: readonly { id: string; texto: string }[];
}

/** Os textos do roteiro com o lugar em português ("no gancho", "na fala da cena 3", "na tela da cena 3"). */
export function textosDoRoteiro(r: RoteiroVideo): TextoDoPost[] {
  return [
    { onde: "no título", tipo: "titulo" as const, texto: r.titulo ?? "" },
    { onde: "no gancho", tipo: "gancho" as const, texto: r.gancho ?? "" },
    { onde: "no texto de tela do gancho", tipo: "titulo" as const, texto: r.gancho_tela ?? "" },
    ...(r.cenas ?? []).flatMap((c, i) => [
      { onde: `na fala da cena ${i + 1}`, tipo: "texto" as const, texto: c.fala ?? "" },
      { onde: `na tela da cena ${i + 1}`, tipo: "titulo" as const, texto: c.tela ?? "" },
    ]),
    { onde: "na chamada final", tipo: "texto" as const, texto: r.chamada_final ?? "" },
    { onde: "na legenda", tipo: "legenda" as const, texto: r.legenda ?? "" },
  ].filter((t) => t.texto.trim());
}

/** Abertura que gasta os 3 primeiros segundos sem dizer nada (comentários do Bruno nas notas de roteiro). */
const ENCHIMENTO: [RegExp, string][] = [
  [/(^|[^\p{L}])pois e([^\p{L}]|$)/u, "pois é"],
  [/eu entendo[^.!?]{0,20}(mas )?olha so/u, "eu entendo, mas olha só"],
  [/(^|[^\p{L}])olha so([^\p{L}]|$)/u, "olha só"],
  [/vou te (explicar|contar|mostrar)/u, "vou te explicar"],
  [/todo (mes|dia|semana)[^.!?]{0,20}alguem me pergunta/u, "todo mês alguém me pergunta"],
  [/eu respondo isso/u, "eu respondo isso"],
  [/ninguem (te )?fala/u, "tem uma coisa que ninguém fala"],
  [/deixa eu te (contar|explicar|falar)/u, "deixa eu te contar"],
  [/(^|[^\p{L}])hoje (eu )?vou (falar|te mostrar|mostrar)/u, "hoje vou falar"],
  [/presta atencao/u, "presta atenção"],
  [/vem comigo/u, "vem comigo"],
];

function gancho(r: RoteiroVideo): Reprovacao[] {
  const g = r.gancho ?? "";
  const out: Reprovacao[] = [];
  const n = palavras(g).length;
  const f = frases(g);
  // Rodada 15, volta 2: a primeira fala que o estrategista escolheu é protegida (era até 18 palavras em até 3 frases).
  // Rodada 15B (Lente): o mesmo teto da capa (12 palavras em até 2 batidas), com o estrategista ou sem.
  const teto = r.estrategia_assunto ? MAX_PALAVRAS_GANCHO_ROTEIRO_ESTRATEGIA : MAX_PALAVRAS_GANCHO;
  const tetoFrases = r.estrategia_assunto ? MAX_FRASES_GANCHO_ROTEIRO_ESTRATEGIA : MAX_FRASES_GANCHO;
  if (n > teto || f > tetoFrases)
    out.push({
      codigo: "gancho-longo",
      corrigir: `a primeira fala tem ${n} palavras e ${f} ${f === 1 ? "frase" : "frases"}: deixe até ${teto} palavras, em até ${tetoFrases} batidas curtas e inteiras (a segunda vira a primeira de ponta-cabeça), com a frase mais forte do roteiro (nunca um telegrama)`,
      aviso: `a primeira fala passa de ${teto} palavras ou de ${tetoFrases} frases`,
    });
  // Rodada 15B (Lente): as regras do gancho do prompt do Bruno, as mesmas do avaliador (qualidade/avaliador/objetivo.ts).
  // "Concreto nas 7 primeiras" fica no prompt e na nota do avaliador: a lista de coisas dele é curta e reprovaria gancho
  // concreto ("o filtro", "a água"), como no portão dos posts.
  const rep = palavraRepetida(g);
  if (rep)
    out.push({
      codigo: "gancho-repete-palavra",
      corrigir: `a primeira fala repete a palavra "${rep}": diga a segunda vez com outra palavra ou corte a repetição, mantendo a virada`,
      aviso: "a primeira fala repete uma palavra",
    });
  const pergunta = g.split(/\n+|(?<=[.!?…])\s+/).find((b) => b.includes("?") && palavras(b).length > MAX_PALAVRAS_PERGUNTA_GANCHO);
  if (pergunta)
    out.push({
      codigo: "gancho-pergunta-longa",
      corrigir: `a pergunta da primeira fala tem ${palavras(pergunta).length} palavras: pergunta só curta (até ${MAX_PALAVRAS_PERGUNTA_GANCHO} palavras), que cutuca uma dor que quem assiste reconhece; ou troque por uma afirmação com algo concreto`,
      aviso: "a primeira fala é uma pergunta longa",
    });
  const ench = ENCHIMENTO.find(([re]) => re.test(semAcento(g)));
  if (ench)
    out.push({
      codigo: "gancho-enchimento",
      corrigir: `a primeira fala gasta os 3 segundos com enchimento ("${ench[1]}"): abra direto pela frase mais forte do roteiro`,
      aviso: `a primeira fala abre com enchimento ("${ench[1]}")`,
    });
  if (!r.gancho_tela?.trim())
    out.push({
      codigo: "gancho-tela-ausente",
      corrigir: "falta o texto de tela dos 3 primeiros segundos (gancho_tela): até 42 caracteres, com as palavras do gancho",
      aviso: "falta o texto na tela do começo do vídeo",
    });
  return out;
}

/** Palavra de medida sem o número antes ("às horas", "minutos" sozinho): o número caiu. */
const MEDIDA_SEM_NUMERO = /(^|[^\p{L}\p{N}])(as|a|de|em|por|ha|ate)\s+(horas|minutos|dias|semanas|meses|anos|reais|segundos)([^\p{L}]|$)/u;
const SO_MEDIDA = /^(horas|minutos|dias|semanas|meses|anos|reais|segundos)$/;

function telaCortada(r: RoteiroVideo): Reprovacao[] {
  const telas = [{ onde: "no texto de tela do gancho", texto: r.gancho_tela ?? "" }, ...(r.cenas ?? []).map((c, i) => ({ onde: `na tela da cena ${i + 1}`, texto: c.tela ?? "" }))];
  const out: Reprovacao[] = [];
  for (const t of telas) {
    const fechada = /[.!?…]$/.test(t.texto.trim());
    const s = semAcento(t.texto.trim()).replace(/[.!?…]+$/, "");
    if (!s) continue;
    const ultima = s.split(/\s+/).pop() ?? "";
    // Frase que fecha com pontuação ("E por quê?") está inteira; a medida sem número vale sempre.
    if (!MEDIDA_SEM_NUMERO.test(s) && !SO_MEDIDA.test(s) && (fechada || !FIM_CORTADO.has(ultima))) continue;
    out.push({
      codigo: "tela-cortada",
      corrigir: `texto de tela com palavra faltando ${t.onde} ("${t.texto.trim()}"): escreva a frase inteira, com o número se houver`,
      aviso: `texto de tela cortado ${t.onde}`,
    });
  }
  return out;
}

const normal = (t: string) => semAcento(t).replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
/** Palavras de 4 letras ou mais (as que carregam o sentido). */
export const conteudo = (t: string) => new Set(normal(t).split(" ").filter((w) => w.length >= 4));
export const sentencas = (t: string) => t.split(/(?<=[.!?…])\s+/).filter((f) => f.trim());

/** A frase menor está quase toda na outra (80% das palavras de sentido, com 4 ou mais). */
export function quaseIgual(a: Set<string>, b: Set<string>): boolean {
  const [menor, maior] = a.size <= b.size ? [a, b] : [b, a];
  return menor.size >= 4 && [...menor].filter((w) => maior.has(w)).length / menor.size >= 0.8;
}

function falaRepetida(r: RoteiroVideo): Reprovacao[] {
  const pecas = [{ onde: "o gancho", texto: r.gancho ?? "" }, ...(r.cenas ?? []).map((c, i) => ({ onde: `a cena ${i + 1}`, texto: c.fala ?? "" })), { onde: "a chamada final", texto: r.chamada_final ?? "" }];
  const vistas: { onde: string; frase: string; palavras: Set<string> }[] = [];
  for (const p of pecas) {
    for (const frase of sentencas(p.texto)) {
      const palavras = conteudo(frase);
      const antes = vistas.find((v) => v.onde !== p.onde && quaseIgual(v.palavras, palavras));
      if (antes)
        return [{
          codigo: "fala-repetida",
          corrigir: `${p.onde} repete uma frase que já está em ${antes.onde} ("${frase.trim().slice(0, 80)}"): corte uma das duas`,
          aviso: `frase repetida no vídeo (${antes.onde} e ${p.onde})`,
        }];
      vistas.push({ onde: p.onde, frase, palavras });
    }
  }
  return [];
}

function praPara(r: RoteiroVideo): Reprovacao[] {
  // O que aparece escrito (texto de tela) e o gancho, que também vai para a tela.
  const escrito = semAcento([r.gancho, r.gancho_tela, ...(r.cenas ?? []).map((c) => c.tela)].filter(Boolean).join(" \n "));
  const pra = /(^|[^\p{L}])(pra|pro|pros|pras)([^\p{L}]|$)/u.test(escrito);
  const para = /(^|[^\p{L}])para([^\p{L}]|$)/u.test(escrito);
  return pra && para
    ? [{ codigo: "pra-para", corrigir: 'o texto escrito mistura "pra" e "para": use um só jeito em tudo que aparece na tela', aviso: 'mistura de "pra" e "para" no texto da tela' }]
    : [];
}

/** Você no feminino para um público que tem homem (ou o contrário): "você não está sozinha", "você mesma", "juntas". */
const EXCLUI = /(^|[^\p{L}])(voce\b[^.!?\n]{0,40}\b(sozinha|cansada|preparada|tranquila|perdida|culpada|mesma|bem-vinda|bem vinda)|juntas|todas voces)([^\p{L}]|$)/u;

function linguagemExclui(r: RoteiroVideo, ctx: ContextoPortaoRoteiro): Reprovacao[] {
  if (ctx.publicoFeminino) return [];
  const t = textosDoRoteiro(r).find((x) => EXCLUI.test(semAcento(x.texto)));
  if (!t) return [];
  const m = EXCLUI.exec(semAcento(t.texto))!;
  return [{
    codigo: "linguagem-exclui",
    corrigir: `"${m[2]}" ${t.onde} fala só com mulher: escreva para qualquer pessoa ("você não está só", "você mesmo ou você mesma" vira "você")`,
    aviso: `frase que fala só com mulher ${t.onde}`,
  }];
}

function chamada(r: RoteiroVideo): Reprovacao[] {
  const out: Reprovacao[] = [];
  if (!r.chamada_final?.trim())
    out.push({ codigo: "sem-chamada-final", corrigir: "falta a chamada final: uma fala curta que pede uma ação de quem assiste", aviso: "o vídeo termina sem chamada final" });
  const cenas = r.cenas ?? [];
  const i = cenas.slice(0, -1).findIndex((c) => CTA.test(semAcento(c.fala ?? "")));
  if (i >= 0)
    out.push({
      codigo: "cta-no-meio",
      corrigir: `chamada para agir na cena ${i + 1}: a chamada fica só no fim (chamada final); tire daqui`,
      aviso: `chamada para agir no meio do vídeo (cena ${i + 1})`,
    });
  return out;
}

const PITCH = /(^|[^\p{L}])(o sistema|nosso sistema|o app|nosso app|a plataforma|nossa plataforma|nosso protocolo|o protocolo|nosso servico|nosso produto|nosso plano|a gente oferece|contrate|assine|garanta (ja|o seu|a sua))([^\p{L}]|$)/u;
const GENERICAS_MARCA = new Set(["clinica", "loja", "escritorio", "consultoria", "agencia", "studio", "estudio", "grupo", "centro", "instituto", "nutricao", "odontologia", "estetica", "padaria", "confeitaria"]);

function pitchDemais(r: RoteiroVideo, ctx: ContextoPortao): Reprovacao[] {
  const marca = semAcento(ctx.marca?.nome ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !GENERICAS_MARCA.has(w));
  const cenas = (r.cenas ?? []).map((c) => semAcento(c.fala ?? ""));
  const comPitch = cenas.map((c, i) => ({ c, i })).filter(({ c }) => PITCH.test(c) || marca.some((w) => new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, "u").test(c)));
  if (comPitch.length <= 1) return [];
  return [{
    codigo: "pitch-demais",
    corrigir: `${comPitch.length} cenas falam do produto ou da marca (cenas ${comPitch.map((x) => x.i + 1).join(", ")}): deixe no máximo uma; as outras contam o caso ou ensinam`,
    aviso: "o vídeo vira propaganda em mais de uma cena",
  }];
}

/**
 * A legenda copia o roteiro: 65% ou mais das frases dela têm 75% das palavras de sentido já ditas nas falas, ou ela
 * abre com o gancho (calibrado nos 51 roteiros das notas: pega todos os que o Bruno citou).
 */
function legendaCopia(r: RoteiroVideo): Reprovacao[] {
  const leg = (r.legenda ?? "").trim();
  if (!leg) return [];
  const dito = conteudo([r.gancho, ...(r.cenas ?? []).map((c) => c.fala), r.chamada_final].filter(Boolean).join(" "));
  const frasesLeg = leg.split(/(?<=[.!?…])\s+|\n+/).map(conteudo).filter((s) => s.size >= 3);
  if (!frasesLeg.length) return [];
  const copiada = (f: Set<string>) => [...f].filter((w) => dito.has(w)).length / f.size >= 0.75;
  const parte = frasesLeg.filter(copiada).length / frasesLeg.length;
  const abreComGancho = normal(leg).startsWith(normal(r.gancho ?? "").slice(0, 40)) && normal(r.gancho ?? "").length >= 10;
  if (parte < 0.65 && !abreComGancho) return [];
  return [{
    codigo: "legenda-copia",
    corrigir: "a legenda repete o roteiro: abra com um gancho próprio ou uma pergunta que puxe comentário, e traga o que o vídeo não diz",
    aviso: "a legenda repete o que o vídeo fala",
  }];
}

const NUMERADA = /^\s*(\d{1,2}\s*[.)º°:-]|\d{1,2}\s|(sinal|passo|pergunta|erro|dica|item|etapa)\s+\d)/i;

/** Algo para salvar no que aparece escrito: lista numerada, "3 sinais" ou uma conta com números. */
function semItemSalvavel(r: RoteiroVideo): Reprovacao[] {
  const telas = [r.gancho_tela ?? "", ...(r.cenas ?? []).map((c) => c.tela ?? "")].filter((t) => t.trim());
  const numeradas = telas.filter((t) => NUMERADA.test(t)).length;
  const contavel = telas.some((t) => PROMESSA.test(semAcento(t)));
  const conta = telas.some((t) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).length >= 2);
  if (numeradas >= 2 || contavel || conta) return [];
  return [{
    codigo: "sem-item-salvavel",
    corrigir: "o vídeo não deixa nada para salvar na tela: ponha nas telas os itens que a fala já dá (3 sinais, 3 perguntas, os passos ou a conta), um por cena, e feche com eles",
    aviso: "o vídeo não deixa nada para salvar na tela",
  }];
}

/** Pedido de imagem que não prova nada. */
const GENERICO = /(image(m|ns) (do|da|de|dos|das) |image(m|ns) ilustrativ|banco de imagem|b-roll generic|paisagem bonita|cenas? (do|da) cidade)/u;
/** Pedido que mostra um objeto que prova (o filtro, a matrícula, os dois pães). */
const MOSTRA = /(^|[^\p{L}])(mostre|mostrar|mostra|filme|filmar|close|segure|segurando|aponte|abra|coloque|lado a lado|a mao|na mao)/u;

function semProvaVisual(r: RoteiroVideo): Reprovacao[] {
  const pedidos = [...(r.cenas ?? []).map((c) => c.como_gravar ?? ""), r.dica_gravacao ?? ""].map(semAcento).filter((t) => t.trim());
  const generico = pedidos.find((p) => GENERICO.test(p));
  if (generico) {
    const trecho = GENERICO.exec(generico)![0];
    const inicio = generico.indexOf(trecho);
    return [{
      codigo: "sem-prova-visual",
      corrigir: `o pedido de gravação é genérico ("${generico.slice(inicio, inicio + 40).trim()}"): peça em como_gravar o objeto que prova o que a fala diz (o documento grifado, o antes e o depois, o produto na mão)`,
      aviso: "o vídeo pede imagem genérica, sem a prova do que fala",
    }];
  }
  if (pedidos.some((p) => MOSTRA.test(p))) return [];
  return [{
    codigo: "sem-prova-visual",
    corrigir: "o vídeo não pede nenhuma prova visual: em como_gravar, diga o objeto que prova o que a fala diz (o documento grifado, o antes e o depois, o produto na mão) e como mostrar",
    aviso: "o vídeo não mostra a prova do que fala",
  }];
}

/**
 * Plateia genérica no lugar do caso (revisão dos 24 roteiros da banca: 21 sem caso real, e o lugar dele era "muita
 * gente chega aqui com esse medo", "todo tutor me pergunta isso").
 */
const PLATEIA = /(^|[^\p{L}])(muita gente|todo mundo|tod[oa] (tutor|tutora|dono|dona|cliente|paciente|aluno|aluna|pai|mae|produtor)|a (duvida|frase|pergunta) que mais (aparece|ouco|escuto)|(me )?perguntam? isso|ouco isso|escuto isso)([^\p{L}]|$)/u;

function plateiaGenerica(r: RoteiroVideo): Reprovacao[] {
  const pecas = [{ onde: "o gancho", texto: r.gancho ?? "" }, ...(r.cenas ?? []).map((c, i) => ({ onde: `a cena ${i + 1}`, texto: c.fala ?? "" }))];
  const p = pecas.find((x) => PLATEIA.test(semAcento(x.texto)));
  if (!p) return [];
  return [{
    codigo: "plateia-generica",
    corrigir: `${p.onde} fala de uma plateia genérica ("${PLATEIA.exec(semAcento(p.texto))![2]}"): troque por um caso concreto (quem, o que deu errado, o número ou o momento, o que mudou) do material, ou por um teste que quem assiste faz junto na câmera`,
    aviso: "o vídeo fala de \"muita gente\" em vez de contar um caso",
  }];
}

const ORDINAL_FALA = /^\s*(primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa])\b|^\s*(\d{1,2}\s*[.)º°:-]|(sinal|passo|pergunta|erro|dica|item|etapa)\s+\d)/i;

/** A tela promete "3 perguntas" e a fala entrega menos. */
function telaPromete(r: RoteiroVideo): Reprovacao[] {
  const telas = [r.gancho_tela ?? "", ...(r.cenas ?? []).map((c) => c.tela ?? "")];
  const prometidos = telas.map((t) => PROMESSA.exec(semAcento(t))).filter((m): m is RegExpExecArray => !!m);
  if (!prometidos.length) return [];
  const m = prometidos[0];
  const NUMEROS: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
  const n = NUMEROS[m[1]] ?? Number(m[1]);
  // A tela que promete ("3 sinais de...") não conta como item.
  const nasTelas = telas.filter((t) => NUMERADA.test(t) && !PROMESSA.test(semAcento(t))).length;
  const nasFalas = (r.cenas ?? []).filter((c) => ORDINAL_FALA.test(c.fala ?? "")).length;
  const entregues = Math.max(nasTelas, nasFalas);
  if (n < 2 || entregues >= n) return [];
  return [{
    codigo: "tela-promete",
    corrigir: `a tela promete ${n} ${m[2]} e o vídeo entrega ${entregues}: entregue os ${n}, um por cena (fala e tela numeradas), ou acerte o número da tela`,
    aviso: `a tela promete ${n} ${m[2]} e o vídeo mostra ${entregues}`,
  }];
}

/**
 * Rodada 15B (Lente; juiz da amostra final: falas de 28 a 40 palavras, didáticas, que cansam antes da dor): cada fala
 * (cena e chamada final) até MAX_PALAVRAS_FALA, o tamanho de um corte. A duração vem de mais cenas, não de fala longa.
 */
function falaLonga(r: RoteiroVideo): Reprovacao[] {
  // Rodada 16: a fala da causa vai até MAX_PALAVRAS_CAUSA (começando pela frase curta do porquê, ver causaSemNucleo).
  const pecas = [
    ...(r.cenas ?? []).map((c, i) => ({ onde: `a fala da cena ${i + 1}`, texto: c.fala ?? "", teto: c.papel === "causa" ? MAX_PALAVRAS_CAUSA : MAX_PALAVRAS_FALA })),
    { onde: "a chamada final", texto: r.chamada_final ?? "", teto: MAX_PALAVRAS_FALA },
  ];
  const longas = pecas.map((p) => ({ ...p, n: palavras(p.texto).length })).filter((p) => p.n > p.teto);
  if (!longas.length) return [];
  const maxCenas = r.arquetipo === "historia" ? MAX_CENAS_HISTORIA : 6;
  return [{
    codigo: "fala-longa",
    corrigir: `${longas.map((p) => `${p.onde} tem ${p.n} palavras`).join("; ")}: cada fala vai até ${MAX_PALAVRAS_FALA} palavras (a da causa até ${MAX_PALAVRAS_CAUSA}), uma ideia por cena, dita como gente fala; corte a explicação, nunca diga a mesma coisa duas vezes, e se a história precisar, divida em duas cenas (até ${maxCenas})`,
    aviso: "fala longa demais para um corte de vídeo",
  }];
}

/**
 * Rodada 16: a história contada até o fim (estudo do Ocre, fechos-e-causas.md). Com virada, a causa vem na cena seguinte
 * e o que fazer depois dela; a história (arquétipo) precisa das três. Vale pelos papéis que o modelo marca nas cenas.
 */
function historiaAteOFim(r: RoteiroVideo): Reprovacao[] {
  const cenas = r.cenas ?? [];
  const idx = (p: string) => cenas.findIndex((c) => c.papel === p);
  const virada = idx("virada");
  const causa = idx("causa");
  const fazer = cenas.findIndex((c, i) => c.papel === "o_que_fazer" && i > Math.max(causa, virada));
  const ehHistoria = r.arquetipo === "historia";
  if (!ehHistoria && virada < 0) return [];
  const out: Reprovacao[] = [];
  if (causa < 0) {
    out.push({
      codigo: "historia-sem-causa",
      corrigir: `a história ${virada < 0 ? "não marca a virada nem" : "tem virada mas não"} diz por quê: logo depois da virada, uma cena só com a causa ("papel": "causa"), uma causa só e com o mecanismo, começando por uma frase curta com o porquê, em imagem do dia a dia ou na voz de alguém, sem termo técnico; marque também a virada ("papel": "virada")`,
      aviso: "a história não explica por que aconteceu",
    });
  } else if (virada >= 0 && causa !== virada + 1) {
    out.push({
      codigo: "causa-longe-da-virada",
      corrigir: `a causa está na cena ${causa + 1} e a virada na cena ${virada + 1}: a cena da causa vem logo depois da virada, para quem assiste saber por que antes de perder o fio`,
      aviso: "a causa aparece longe da virada",
    });
  }
  if (ehHistoria && fazer < 0) {
    out.push({
      codigo: "historia-sem-o-que-fazer",
      corrigir: `depois da causa, uma cena com o que quem assiste faz ("papel": "o_que_fazer"): o que você faz desde então, em primeira pessoa, uma frase pronta para usar, uma imagem ou uma pergunta que devolve a decisão; nunca rótulo de aula`,
      aviso: "a história não diz o que quem assiste pode fazer",
    });
  }
  return out;
}

/** Os fatos do caso: o texto dos itens da memória que o roteiro conta (memoria_usada), na ordem dele. */
export function fatosDoCaso(r: RoteiroVideo, memoria: readonly { id: string; texto: string }[] | undefined): string[] {
  const usados = Array.isArray(r.memoria_usada) ? r.memoria_usada : [];
  return usados.map((id) => memoria?.find((m) => m.id === id)?.texto ?? "").filter(Boolean);
}

/**
 * Depois da auditoria de cobertura (decisão do Bruno, 06/10: «aprofundaria mais para ter mais história, senão o roteiro do
 * vídeo fica muito rápido»): o vídeo que conta uma história tem pelo menos MIN_CENAS_CASO cenas do caso antes da virada
 * (papel "historia" ou "dor"), uma delas com a dor por dentro. Confere pelos papéis, nunca pela frase de sentimento (o
 * guia de escrita humana, P5: um detector de frase premiaria o tique). O curto escolhido pelo founder fica de fora. A
 * correção leva os fatos do item da memória que o roteiro conta: a reescrita aprofunda sem inventar.
 */
function casoRaso(r: RoteiroVideo, ctx: ContextoPortaoRoteiro): Reprovacao[] {
  const cenas = r.cenas ?? [];
  if (ctx.duracaoCurta) return [];
  const virada = cenas.findIndex((c) => c.papel === "virada");
  if (r.arquetipo !== "historia" && virada < 0) return [];
  const causa = cenas.findIndex((c) => c.papel === "causa");
  const limite = virada >= 0 ? virada : causa >= 0 ? causa : cenas.length;
  const antes = cenas.slice(0, limite).filter((c) => c.papel === "historia" || c.papel === "dor");
  const temDor = cenas.some((c) => c.papel === "dor");
  if (antes.length >= MIN_CENAS_CASO && temDor) return [];
  const falta = [
    ...(antes.length < MIN_CENAS_CASO ? [`a história tem ${antes.length} ${antes.length === 1 ? "cena" : "cenas"} do caso antes da virada e passa rápido: pelo menos ${MIN_CENAS_CASO}, cada uma com um fato novo do caso, na ordem em que aconteceu (quem é e onde, o que estava acontecendo, o que a pessoa tentou ou quanto custou)`] : []),
    ...(!temDor ? [`nenhuma cena diz a dor por dentro: antes da virada, uma cena ("papel": "dor") com o que a pessoa pensou ou sentiu naquela hora, como ela diria, e o que ela perde`] : []),
  ];
  const fatos = fatosDoCaso(r, ctx.memoria);
  const fonte = fatos.length
    ? `Use só os fatos do caso que já estão no roteiro e estes, do item da memória que ele conta, sem fato novo: ${fatos.map((f) => `«${f}»`).join(" ")}`
    : "Sem fato novo (nome, número, acontecimento): divida o caso que já está no roteiro em o que aconteceu e o que a pessoa pensou";
  return [{
    codigo: "caso-raso",
    corrigir: `${falta.join("; ")}. ${fonte}. Mantenha o gancho, a virada, a causa, o que fazer e a chamada; até ${MAX_CENAS_HISTORIA} cenas, cada fala até ${MAX_PALAVRAS_FALA} palavras`,
    aviso: "a história passa rápido demais: falta o caso contado e a dor de quem viveu",
  }];
}

/** A fala da causa que passa do teto da fala começa pela frase curta do porquê (mediana de 9 palavras nos aprovados). */
function causaSemNucleo(r: RoteiroVideo): Reprovacao[] {
  const i = (r.cenas ?? []).findIndex((c) => c.papel === "causa" && palavras(c.fala ?? "").length > MAX_PALAVRAS_FALA);
  if (i < 0) return [];
  const nucleo = sentencas(r.cenas[i].fala)[0] ?? "";
  if (palavras(nucleo).length <= MAX_PALAVRAS_NUCLEO_CAUSA) return [];
  return [{
    codigo: "causa-sem-nucleo",
    corrigir: `a fala da causa (cena ${i + 1}) é longa e não começa pela frase do porquê: abra com uma frase curta, de até ${MAX_PALAVRAS_NUCLEO_CAUSA} palavras, que diz por que aconteceu, e só depois o detalhe concreto`,
    aviso: "a causa longa demais para ser dita de uma vez",
  }];
}

/**
 * Rótulo de aula na tela ou abrindo a fala ("Dica:", "Evite:", "A causa:", "O segredo é"), a marca de IA do cartão que
 * o Bruno recusou. Confere o texto sem acento (o \b do JavaScript não vê letra acentuada).
 */
const ROTULO_AULA = /^\s*(?:\d+[.)]\s*)?(?:(?:dica|evite|use|regra|licao|atencao)(?: \d+)?\s*:|dica \d+|o segredo e\b|(?:a|o) (?:causa|problema|solucao|virada|motivo|licao|erro)\s*:|o que (?:acontece|fazer)\s*:)/;

function rotuloDeAula(r: RoteiroVideo): Reprovacao[] {
  const achado = (r.cenas ?? []).flatMap((c, i) => [{ onde: `na tela da cena ${i + 1}`, t: c.tela ?? "" }, { onde: `na fala da cena ${i + 1}`, t: c.fala ?? "" }]).find((x) => ROTULO_AULA.test(semAcento(x.t)));
  if (!achado) return [];
  return [{
    codigo: "rotulo-de-aula",
    corrigir: `rótulo de aula ${achado.onde} ("${achado.t.slice(0, 40)}"): diga a coisa direto, como numa conversa, sem "Dica", "Evite", "A causa:" nem "O segredo é"`,
    aviso: `rótulo de aula ${achado.onde}`,
  }];
}

// Rodada 16 (U7): a chamada que vende. Auditoria da Fase 2 (M1 e fronteira): as regras moram numa fonte só
// (motor/chamada-regras.ts), com um código cada, e o vídeo julga a mesma frase como o post: o direct solto, o folheto
// (condição, prazo, adjetivo de venda) e, com conselho de classe no contexto, a captação.
function chamadaQueVende(r: RoteiroVideo, ctx: ContextoPortaoRoteiro): Reprovacao[] {
  const frases = frasesDaChamada(r.chamada_final ?? "");
  if (!frases.length) return [];
  const out: Reprovacao[] = [];
  const folheto = frases.find(fraseDeFolheto);
  if (folheto)
    out.push({
      codigo: "chamada-folheto",
      corrigir: `a chamada tem tom de folheto ("${folheto.slice(0, 80)}"): tire condição, prazo e adjetivo de venda; ofereça o resto do que o vídeo deu, ligado à cena, com uma ação só`,
      aviso: "chamada com tom de anúncio",
    });
  const capta = ctx.conselho ? frases.find(fraseQueCapta) : undefined;
  if (capta)
    out.push({
      codigo: "chamada-que-capta",
      corrigir: `a chamada capta cliente ("${capta.slice(0, 80)}"), o que o ${ctx.conselho} não permite na publicidade: troque por mandar o vídeo para alguém nomeado pela situação, salvar para a hora de usar ou entender como funciona`,
      aviso: "chamada que capta cliente, o que o conselho de classe não permite",
    });
  const solta = frases.find((f) => fraseDirectSolta(f, frases));
  if (solta)
    out.push({
      codigo: "direct-solto",
      corrigir: `a chamada só manda para o direct ("${solta.slice(0, 80)}"): diga sobre o quê, com as palavras do vídeo (o problema da cena, o que a pessoa leva), numa ação só`,
      aviso: "chamada final solta, sem dizer para quê",
    });
  return out;
}

const palavraInteira = (t: string, w: string) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu").test(t);

/** Jargão de consultor ("otimizar", "solução", "jornada", "a ponte entre"): a mesma lista do avaliador. */
function jargaoConsultor(r: RoteiroVideo): Reprovacao[] {
  const t = textosDoRoteiro(r).find((x) => JARGAO.some((j) => palavraInteira(x.texto, j)));
  if (!t) return [];
  const achou = JARGAO.filter((j) => palavraInteira(t.texto, j));
  return [{
    codigo: "jargao-consultor",
    corrigir: `jargão de consultor ${t.onde} (${achou.map((j) => `"${j}"`).join(", ")}): diga com as palavras de quem assiste, como numa conversa, contando o que acontece em vez de nomear o conceito`,
    aviso: "jargão de consultor no vídeo",
  }];
}

/** Rodada 15B (Lente): a chamada final é a do plano de chamadas (o tipo que o código pôs no roteiro). */
function chamadaForaDoTipo(r: RoteiroVideo): Reprovacao[] {
  const tipo = r.chamada_tipo;
  if (!tipo || tipo === "sem_chamada" || !r.chamada_final?.trim()) return [];
  const legenda = (r.legenda ?? "").split(/\n\s*\n/).filter((x) => x.trim() && !/^(#\S+\s*)+$/.test(x.trim()));
  if (tiposNoFim([r.chamada_final, ...legenda.slice(-1)]).has(tipo)) return [];
  return [{
    codigo: "chamada-fora-do-tipo",
    corrigir: `a chamada combinada no plano para este vídeo é "${nomeDaChamada(tipo)}" (${INSTRUCAO_DA_CHAMADA[tipo]}): troque a chamada final por ela, uma só, ligada ao que o vídeo contou`,
    aviso: "a chamada do vídeo não é a do plano",
  }];
}

/** Fase 3 (Maestro: a legenda do roteiro do SaaS terminou em "comenta aqui"): a chamada genérica vale no roteiro também. */
function chamadaGenericaRoteiro(r: RoteiroVideo): Reprovacao[] {
  const ultima = r.cenas?.[r.cenas.length - 1]?.fala ?? "";
  const legenda = (r.legenda ?? "").split(/\n+/).filter((l) => !/^\s*#/.test(l)).join("\n");
  const m = [r.chamada_final ?? "", ultima, legenda].join("\n").match(CHAMADA_GENERICA);
  if (!m) return [];
  return [{
    codigo: "chamada-generica",
    corrigir: `a chamada é genérica ("${m[0]}"): troque por uma específica, ligada ao vídeo (o que salvar ou para quem mandar, nomeando a pessoa); se pede comentário, deixe só a pergunta real, sem "comenta aqui" nem "nos comentários"`,
    aviso: "chamada genérica no vídeo",
  }];
}

/** Os motivos de reprovação do roteiro (lista vazia: passou). Puro, sem IA. */
export function portaoRoteiro(r: RoteiroVideo, ctx: ContextoPortaoRoteiro = {}): Reprovacao[] {
  const textos = textosDoRoteiro(r);
  const formulas = ctx.formulasBloqueadas?.length
    ? formulasDoTexto(textos.map((t) => t.texto).join("\n")).filter((f) => ctx.formulasBloqueadas!.includes(f)).map((f): Reprovacao => ({
        codigo: "formula-bloqueada",
        corrigir: `o roteiro usa a fórmula ${nomeDaFormula(f)}, que já saiu nesta marca ou em outra nesta semana: conte de outro jeito`,
        aviso: `fórmula repetida (${nomeDaFormula(f)})`,
      }))
    : [];
  // Rodada 10 (Forja): nome de concorrente no roteiro, salvo pedido do founder por escrito.
  const citados = ctx.citaConcorrente || !ctx.concorrentes?.length ? [] : [...new Set(textos.flatMap((t) => concorrentesNoTexto(t.texto, ctx.concorrentes!)))];
  const concorrente: Reprovacao[] = citados.length
    ? [{
        codigo: "concorrente-citado",
        corrigir: `tire o nome ${citados.join(", ")} e diga a alternativa de forma neutra ("o jeito de sempre", "outras marcas"), contando só o jeito desta empresa`,
        aviso: `o vídeo cita ${citados.join(", ")}, marca concorrente. Não citamos concorrente pelo nome, a não ser que você peça.`,
      }]
    : [];
  const esgotado = r.assunto && ctx.assuntosEsgotados?.find((a) => mesmoAssunto(a, r.assunto!));
  const assunto: Reprovacao[] = esgotado
    ? [{
        codigo: "assunto-repetido",
        corrigir: `o assunto "${r.assunto}" já saiu 2 vezes nas últimas peças desta marca: conte outro assunto do material e devolva o assunto novo em "assunto"`,
        aviso: `assunto que já saiu 2 vezes nas últimas peças (${esgotado})`,
      }]
    : [];
  const achou = ctx.falaComCliente ? ganchoDeDono([r.gancho ?? "", r.gancho_tela ?? ""]) : null;
  const dono: Reprovacao[] = achou
    ? [{
        codigo: "gancho-do-dono",
        corrigir: `o gancho fala de dono para dono ("${achou}"), mas quem assiste é o cliente: reescreva o gancho e a tela do gancho falando com ele, sobre o problema que ele vive`,
        aviso: "o gancho fala com outro dono de negócio, não com o seu cliente",
      }]
    : [];
  // Rodada 15 (pedido do Bruno): sigla, nome de sistema ou termo do ramo sem explicação, na fala, na tela e na legenda.
  const sigla = siglaNoRoteiro(r, [ctx.marca?.nome ?? "", ...(ctx.ignorar ?? [])]);
  const todos = [
    ...(sigla ? [{ codigo: "sigla-na-tela" as const, corrigir: corrigirSigla(sigla), aviso: "sigla ou nome técnico que quem assiste pode não entender" }] : []),
    ...dono,
    ...concorrente,
    ...assunto,
    ...placeholder(textos, ctx),
    ...ingles(textos, ctx),
    ...gancho(r),
    ...falaLonga(r),
    ...historiaAteOFim(r),
    ...casoRaso(r, ctx),
    ...causaSemNucleo(r),
    ...rotuloDeAula(r),
    ...chamadaQueVende(r, ctx),
    ...chamadaGenericaRoteiro(r),
    ...jargaoConsultor(r),
    ...chamadaForaDoTipo(r),
    ...telaCortada(r),
    ...falaRepetida(r),
    ...praPara(r),
    ...tiques(textos),
    ...linguagemExclui(r, ctx),
    ...chamada(r),
    ...pitchDemais(r, ctx),
    ...legendaCopia(r),
    ...semItemSalvavel(r),
    ...semProvaVisual(r),
    ...plateiaGenerica(r),
    ...telaPromete(r),
    ...nomeInventado(textos, ctx),
    ...cenarioInventado(textos, ctx),
    ...pacienteNosTrechos(textos.map((t) => ({ onde: t.onde, texto: t.texto })), ctx),
    ...formulas,
    // Rodada 14, volta 1 do juiz: gancho com "esse"/"isso" sem referente e dinheiro prometido sem o valor em R$.
    ...leituraFriaRoteiro(r),
    // Rodada 14: as marcas de texto de IA, com as cenas faladas no lugar das lâminas (régua interna: reescrita).
    ...reprovacoesDasMarcas(
      marcasDaPeca(
        { tipo: "roteiro", gancho: r.gancho, laminas: (r.cenas ?? []).map((c) => ({ texto: c.fala })), legenda: r.legenda, chamada_final: r.chamada_final },
        { publico: ctx.publicoTermos, vocabulario: vocabularioDaConta(ctx) },
      ),
    ),
  ];
  const vistos = new Set<string>();
  return todos.filter((x) => (vistos.has(x.corrigir) ? false : (vistos.add(x.corrigir), true)));
}
