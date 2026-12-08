import { casoCompostoComConferenciaObrigatoria, decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
// Rodada 16 (Forja, pedido da Fase 2): as regras do portão em código para o post que conta até o fim e vende. Todas
// são princípio geral, nunca a frase de um caso, um nicho fixo ou um exemplo das notas do Bruno:
// - "causa-longa": a lâmina da causa (papel "causa") passa de ALERTA_PALAVRAS_CAUSA: o porquê começa por uma frase curta,
//   dita como gente fala; o resto só se for imagem concreta ("para não ficar longo e chato de ler", Bruno, 06/10);
// - "chamada-que-capta": em nicho com conselho de classe (advocacia; os de saúde com conselho), a chamada não capta
//   (contratar, agendar, levar o caso ao direct); vira envio para alguém nomeado, salvar para usar ou entender como
//   funciona (decisão do Bruno, 06/10);
// - "chamada-folheto": condição, prazo ou adjetivo de venda na chamada (o que fez os posts do nicho soarem como folheto,
//   pelo estudo do Ocre: data/referencias-bruno/r16/fechos-e-causas.md);
// - "direct-solto": a chamada que só manda para o direct, sem dizer para quê (o juiz zerou a chamada em 5 de 10);
// - "sujeito-abstrato": a coisa abstrata fazendo ação de gente ("a confiança nasce", "a mudança chega"), a voz de IA do
//   imobiliário da r15c, lida como princípio (quem age no post é gente, com verbo concreto);
// - "caso-sem-origem": caso contado sem item da memória do founder que o sustente (história verdadeira);
// - o texto claro (qualidade/portao-claro.ts): molde-a-mostra, enumeracao-sem-verbo, tempo-refrao, termo-sem-explicacao
//   e post-longo.
import type { PostGerado } from "@/lib/types";
import { ALERTA_PALAVRAS_CAUSA, FRASE_DO_PORQUE, MAX_PALAVRAS_CAUSA, palavrasDaLamina } from "@/lib/motor/regua";
import { casoSemOrigem } from "@/lib/motor/origem-caso";
import { chamadaDoPost } from "./medidas";
import { fraseDeConvite, fraseDeFolheto, fraseDirectSolta, fraseQueCapta, frasesDaChamada, fraseSoComentario } from "@/lib/motor/chamada-regras";
import type { Tique } from "@/lib/aprendizado/tiques";
import { portaoClaro, type CodigoClaro } from "./portao-claro";

export type CodigoR16 = CodigoClaro | "causa-longa" | "chamada-que-capta" | "chamada-folheto" | "direct-solto" | "sujeito-abstrato" | "caso-sem-origem" | "chamada-so-comentario" | "folheto-ficha";

/** O que o portão da R16 precisa do contexto: o conselho de classe do nicho e os ids da memória do founder. */
export interface ContextoR16 {
  /** "OAB", "CFO", "CFN", "CFP", "CFM": o nicho tem conselho que veda captação (motor/guarda-nicho.ts, conselhoDoNicho). */
  conselho?: string | null;
  /** Os ids dos itens da memória do founder. Sem eles (conta sem memória), a regra do caso sem origem não roda. */
  idsDaMemoria?: ReadonlySet<string>;
  /** O nome da marca (a ficha técnica na lâmina final fala dela). */
  marca?: { nome: string };
}

type Reprovacao = Tique & { codigo: CodigoR16; laminas?: number[] };

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const curto = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t);
const frases = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

/** A lâmina da causa acima do alerta: pede a frase do porquê curta e o resto só como imagem concreta. */
export function causaLonga(p: PostGerado): Reprovacao[] {
  if (decisoesBrunoR20Ligada()) return [];
  const slides = p.slides ?? [];
  const k = slides.findIndex((s) => s.papel === "causa");
  if (k < 0) return [];
  const s = slides[k];
  const n = palavrasDaLamina(s);
  if (n <= ALERTA_PALAVRAS_CAUSA) return [];
  return [{
    codigo: "causa-longa",
    corrigir: `a lâmina ${k + 1} (a da causa) tem ${n} palavras: comece pelo porquê numa frase de ${FRASE_DO_PORQUE.min} a ${FRASE_DO_PORQUE.max} palavras, como gente fala em voz alta, e deixe o resto só se for uma imagem concreta do dia a dia; até ${ALERTA_PALAVRAS_CAUSA} palavras (teto ${MAX_PALAVRAS_CAUSA}). Se ela soa como explicação de manual, corte ou divida em duas lâminas`,
    aviso: "a lâmina que explica a causa ficou longa",
  }];
}

/** Em nicho com conselho de classe, a chamada do fim não capta. */
export function chamadaQueCapta(p: PostGerado, ctx: ContextoR16): Reprovacao[] {
  if (!ctx.conselho) return [];
  const f = frasesDaChamada(chamadaDoPost(p)).find(fraseQueCapta);
  if (!f) return [];
  return [{
    codigo: "chamada-que-capta",
    corrigir: `a chamada capta cliente ("${curto(f)}"), o que o ${ctx.conselho} não permite na publicidade: troque por mandar o post para alguém nomeado (quem vive a cena do post), salvar para usar na situação ou entender como funciona; nada de contratar, agendar ou levar o caso ao direct`,
    aviso: `chamada para contratar, que o ${ctx.conselho} não permite`,
  }];
}

export function chamadaFolheto(p: PostGerado): Reprovacao[] {
  const f = frasesDaChamada(chamadaDoPost(p)).find(fraseDeFolheto);
  if (!f) return [];
  return [{
    codigo: "chamada-folheto",
    corrigir: `a chamada tem condição, prazo ou adjetivo de venda ("${curto(f)}"): o convite é a continuação do que o post já deu (a amostra e o resto, o problema da cena com o nome dele, o produto dentro da cena ou para quem serve), com uma ação só, sem condição, prazo nem adjetivo`,
    aviso: "chamada com cara de folheto",
  }];
}

export function directSolto(p: PostGerado): Reprovacao[] {
  const fs = frasesDaChamada(chamadaDoPost(p));
  const f = fs.find((x) => fraseDirectSolta(x, fs));
  if (!f) return [];
  return [{
    codigo: "direct-solto",
    corrigir: `a chamada só manda para o direct ("${curto(f)}"): diga para quê, ligado à cena do post e ao que a marca vende (o resto do que o post mostrou, o problema da cena com o nome dele, para quem serve), ou troque por mandar para alguém nomeado`,
    aviso: "chamada para o direct sem dizer para quê",
  }];
}

/** Substantivo abstrato que não age (decisão, escolha, segurança...). */
const ABSTRATO = "(?:decisao|escolha|seguranca|mudanca|diferenca|virada|confianca|tranquilidade|solucao|transformacao|clareza|calma|leveza|liberdade|certeza|resposta|jornada|conquista)";
/** Verbo de gente (começar, nascer, morar, falar, pedir...): dito da coisa abstrata, é sempre a ideia agindo. */
const DE_GENTE = "(?:comeca|comecou|nasce|nasceu|mora|morava|fala|falou|pede|pediu|bate|bateu|anda|andou|cresce|cresceu|acontece|aconteceu|vive|abre|abriu|entra|entrou)";
/** Verbo de chegada (vir, chegar, aparecer, surgir): é fato quando a frase diz quando, quanto ou onde. */
const DE_CHEGADA = "(?:vem|veio|chega|chegou|aparece|apareceu|surge|surgiu)";
const INICIO = "^(?:e |mas |ai |entao )?(?:a|o|cada|toda|todo|essa|esse|sua|seu|uma|um) ";
const SUJEITO_DE_GENTE = new RegExp(`${INICIO}${ABSTRATO} ${DE_GENTE}(?![\\p{L}])`, "u");
const SUJEITO_DE_CHEGADA = new RegExp(`${INICIO}${ABSTRATO} ${DE_CHEGADA}(?![\\p{L}])(.*)$`, "u");
/** O complemento concreto: um número, uma palavra de tempo ou um lugar com nome ("no extrato", "na terça"). */
const CONCRETO = /\d|\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta|cem|mil)\b|\b(dia|dias|semana|semanas|mes|meses|ano|anos|hora|horas|minuto|minutos|ontem|hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|manha|tarde|noite)\b|\b(no|na|nos|nas|pelo|pela|do|da) (?!(?:forma|hora certa|medida|vida|alma|cabeca|coracao)\b)\p{L}{3,}/u;

/** A ideia abstrata agindo no lugar de gente (a frase de chegada com tempo, número ou lugar é fato e passa). */
export function ideiaAgindo(frase: string): boolean {
  const t = semAcento(frase).replace(/^[^\p{L}]+/u, "");
  if (SUJEITO_DE_GENTE.test(t)) return true;
  const m = t.match(SUJEITO_DE_CHEGADA);
  return !!m && !CONCRETO.test(m[1] ?? "");
}

/** A coisa abstrata fazendo ação de gente, nas lâminas e no gancho (a legenda conta a história com mais folga). */
export function sujeitoAbstrato(p: PostGerado): Reprovacao[] {
  const textos = [{ onde: "no gancho", texto: p.gancho ?? "" }, ...(p.slides ?? []).flatMap((s, i) => [{ onde: `na lâmina ${i + 1}`, texto: s.titulo ?? "" }, { onde: `na lâmina ${i + 1}`, texto: s.texto ?? "" }])];
  for (const t of textos) {
    const f = frases(t.texto).find(ideiaAgindo);
    if (!f) continue;
    return [{
      codigo: "sujeito-abstrato",
      corrigir: `${t.onde}, uma coisa abstrata faz a ação ("${curto(f)}"): quem age no post é gente; diga quem faz o quê, com verbo concreto e a cena (quem senta, quem visita, quem decide e onde)`,
      aviso: "frase em que uma ideia abstrata age no lugar de uma pessoa",
    }];
  }
  return [];
}

/** Caso contado sem item da memória: tirar o caso ou contar o que está na memória. */
export function casoSemOrigemNoPost(p: PostGerado & { memoria_usada?: string[] }, ctx: ContextoR16): Reprovacao[] {
  // C10: a origem pode estar no site/respostas, não apenas na memória.
  // Só cede quando a conferência completa no servidor é obrigatória (falha bloqueia).
  if (casoCompostoComConferenciaObrigatoria()) return [];
  if (!ctx.idsDaMemoria?.size) return [];
  const f = casoSemOrigem(p, ctx.idsDaMemoria);
  if (!f) return [];
  return [{
    codigo: "caso-sem-origem",
    corrigir: `o post conta um caso que não está na memória do founder ("${curto(f)}"): conte só caso que está na memória (e ponha o id em memoria_usada) ou troque pela cena que o grupo do público vive, sem personagem de cliente`,
    aviso: "caso contado que não está na sua memória",
  }];
}

/**
 * Rodada 16 (conserto cirúrgico, item 3): fora de nicho com conselho, a última lâmina que só pergunta ou pede comentário,
 * sem convite a nenhuma ação (salvar, mandar, conhecer, o link, o direct com motivo), não leva ao que a marca vende (a
 * U7 do avaliador). Na imagem única a lâmina é a capa: ali a chamada vive na legenda, e a regra não roda.
 */
export function chamadaSoComentario(p: PostGerado, ctx: ContextoR16 = {}): Reprovacao[] {
  const slides = p.slides ?? [];
  if (ctx.conselho || slides.length < 2) return [];
  const ultima = slides[slides.length - 1];
  const fs = [...frasesDaChamada(`${ultima.titulo ?? ""}\n${ultima.texto ?? ""}`), ...frasesDaChamada(p.chamada_final ?? "")];
  const pergunta = fs.find(fraseSoComentario);
  // O produto dentro da cena também é convite (um dos quatro jeitos do Ocre): a frase da marca, do "aqui" ou do "a
  // gente" que não é pergunta nem ficha técnica ("Aqui ele passa um dia de avaliação antes de entrar no grupo").
  const nome = ctx.marca?.nome ? semAcento(ctx.marca.nome).split(/\s+/).slice(0, 2).join(" ") : "";
  const produtoNaCena = (f: string) => {
    const t = semAcento(f);
    return !fraseSoComentario(f) && ((!!nome && t.includes(nome)) || /\b(aqui|a gente|nosso|nossa|com a gente)\b/.test(t)) && itensDe(f) < 3;
  };
  if (!pergunta || fs.some((f) => fraseDeConvite(f) || produtoNaCena(f))) return [];
  return [{
    codigo: "chamada-so-comentario",
    corrigir: `a última lâmina só pergunta ou pede comentário ("${curto(pergunta)}"): feche com um convite ao que a marca vende ligado à cena (o post é amostra e o convite oferece o resto, o convite nomeia de novo o problema da cena, o produto dentro da cena, ou para quem serve), uma ação só; a pergunta pode ficar, o convite vem com ela`,
    aviso: "a última lâmina só pede comentário",
  }];
}

/** Separadores de uma enumeração (vírgula, "e", ponto e vírgula), contados no texto com acento ("é" não é "e"). */
const ITENS = /,\s+|;\s+|\s+e\s+/g;
const itensDe = (f: string) => f.toLowerCase().match(ITENS)?.length ?? 0;
/**
 * Rodada 16 (conserto cirúrgico, item 4): na penúltima ou na última lâmina, a frase que fala da marca (o nome, "aqui",
 * "a gente", "nosso") e lista três atributos ou mais é ficha técnica, cara de folheto (a H5 do avaliador).
 */
export function folhetoFicha(p: PostGerado, ctx: ContextoR16 = {}): Reprovacao[] {
  const slides = p.slides ?? [];
  if (slides.length < 2) return [];
  const nome = ctx.marca?.nome ? semAcento(ctx.marca.nome).split(/\s+/).slice(0, 2).join(" ") : "";
  for (const k of [slides.length - 2, slides.length - 1]) {
    if (k < 1) continue;
    const s = slides[k];
    const f = frases(`${s.titulo ?? ""}\n${s.texto ?? ""}`).find((x) => {
      const t = semAcento(x);
      const daMarca = (nome && t.includes(nome)) || /\b(aqui|a gente|nosso|nossa|nossos|nossas|com a gente)\b/.test(t);
      return daMarca && itensDe(x) >= 3;
    });
    if (!f) continue;
    return [{
      codigo: "folheto-ficha",
      corrigir: `a lâmina ${k + 1} lista os atributos do produto ("${curto(f)}"): é ficha técnica, cara de folheto; a venda entra por um dos quatro jeitos (o post é amostra e o convite oferece o resto, o convite nomeia de novo o problema da cena, o produto dentro da cena, para quem serve), com um atributo só, o que responde à cena`,
      aviso: "a lâmina final virou ficha técnica do produto",
    }];
  }
  return [];
}

/** Todas as regras da R16, na ordem. */
export function portaoR16(p: PostGerado, ctx: ContextoR16 = {}): Reprovacao[] {
  return [...causaLonga(p), ...chamadaQueCapta(p, ctx), ...chamadaFolheto(p), ...directSolto(p), ...chamadaSoComentario(p, ctx), ...folhetoFicha(p, ctx), ...sujeitoAbstrato(p), ...casoSemOrigemNoPost(p, ctx), ...portaoClaro(p)];
}
