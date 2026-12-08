// Rodada 16 (consertos da auditoria da Fase 2, Fronteira Forja e Lente): a fonte única das regras da chamada, para o
// post, o roteiro e a guarda da OAB julgarem a mesma frase do mesmo jeito. Antes, a captação estava escrita três vezes
// e o folheto duas, com listas diferentes (a mesma frase reprovava no vídeo e passava no post). Puro, sem IA.
//
// Os princípios (estudo do Ocre e decisão do Bruno, 06/10):
// - captação: o convite para contratar este profissional (contratar, agendar ou marcar com ele, levar o caso dele ao
//   direct, falar com o advogado dele). "Consulta" ou "avaliação" sozinhas não captam: "salva para mostrar na sua
//   próxima consulta" e "antes de agendar a avaliação no INSS" informam;
// - folheto: condição, prazo ou adjetivo de venda;
// - direct solto: a frase que só manda para o direct, sem dizer para quê.
import type { TipoChamada } from "./constantes";

export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** As frases de um texto (pontuação final ou quebra de linha). */
export const frasesDaChamada = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

/** Os tipos de chamada que não captam: mandar para alguém, salvar e ir entender como funciona (o link explica). */
export const CHAMADAS_SEM_CAPTACAO: readonly TipoChamada[] = ["compartilhar", "salvar", "link"];

/** O canal do próprio profissional (onde a conversa com ele acontece): o agendamento nele é captação. */
const CANAL = "(?:link|bio|direct|dm|inbox|whats\\w*|zap|site|escritorio|consultorio|clinica|agenda)";
/** O que se agenda ou se marca com o profissional. */
const ENCONTRO = "(?:consulta|avaliacao|sessao|horario|conversa|atendimento|reuniao|visita|aula experimental|orcamento)";
/** O lugar ou a pessoa do próprio profissional: "meu consultório", "nossa clínica", "um dos nossos". */
const PROPRIO = "(?:meu|minha|meus|minhas|nosso|nossa|nossos|nossas|o meu|a minha|o nosso|a nossa)";
/** O profissional: o advogado, o dentista, o médico... */
const PROFISSIONAL = "(?:advogad|dentista|nutricionista|psicolog|medic|especialista|escritorio|clinica|consultorio|equipe|time)";
/** O imperativo de agendar ou marcar, formal e informal ("agende", "agenda", "marque", "marca"). */
const AGENDE = "(?:agende|agendem|agenda|marque|marquem|marca|reserve|reserva)";
/** O imperativo de chamar ou escrever ("chama", "me chama", "manda mensagem", "fala"). */
const CHAME = "(?:(?:me |nos )?(?:chama|chame|chamem|escreve|escreva|manda (?:uma )?mensagem|mande (?:uma )?mensagem|fala|fale|clica|clique)(?: a gente)?)";

/**
 * Captação, no texto sem acento: o convite para contratar, agendar ou levar o caso a ESTE profissional. Auditoria
 * curta (B1): o imperativo informal ("agenda", "marca", "contrata"), o infinitivo depois do canal ("no direct para
 * agendar"), o caso de quem lê levado ao direct ("me manda seu caso") e "fale comigo" captam. A orientação geral
 * ("fale com um advogado de confiança", "agende uma consulta com um dentista de confiança") e o lugar de fora ("agende
 * a avaliação no INSS") não captam. Uma expressão só, exportada para a guarda da OAB e o roteiro.
 */
export const CAPTA = new RegExp(
  [
    // Contratar este profissional.
    "\\b(?:me|nos) contrat(?:e|a|em)\\b",
    `\\bcontrat(?:e|a|em) (?:a gente|${PROPRIO} ${PROFISSIONAL})`,
    // Agendar ou marcar o encontro, sem um lugar de fora e sem "com um profissional" genérico.
    `\\b${AGENDE}(?: ja| agora| hoje)? (?:sua |uma |seu |um |o seu |a sua |a |o )?${ENCONTRO}\\b(?!\\s+com (?:um|uma)\\b)(?!\\s+(?:no|na|nos|nas|em|junto a|junto ao)\\s+(?!${PROPRIO}\\b)(?!${CANAL}\\b))`,
    `\\bquer (?:marcar|agendar|reservar) (?:sua |uma |seu |um |a sua |o seu )?${ENCONTRO}\\b`,
    `\\b${ENCONTRO} (?:comigo|com a gente|conosco|aqui no ${CANAL})\\b`,
    // O canal do profissional com o motivo de captar ("no direct para agendar", "pelo whats que eu resolvo").
    `\\b${CHAME} (?:no|na|pelo|pela) ${CANAL}\\b[^.!?]{0,40}\\b(?:para|pra) (?:agendar|marcar|reservar|contratar|fechar|${ENCONTRO})`,
    `\\b${CHAME} (?:no|na|pelo|pela) ${CANAL}\\b[^.!?]{0,50}\\b(?:resolv|cuid|analis|defend|ajud|olh|atend|avali)`,
    // O caso, a situação ou o problema de quem lê levado ao profissional.
    "\\b(?:me|nos) (?:manda|mande|envia|envie|conta|conte|traz|traga)\\w* (?:o |a )?(?:seu|sua|teu|tua) (?:caso|situacao|processo|problema)\\b",
    "\\b(?:resolv(?:o|emos)|cuido|cuidamos) (?:d)?(?:o |a )?(?:seu|sua) (?:caso|processo|problema|situacao)\\b",
    // Falar com este profissional (nunca "com um profissional de confiança").
    "\\b(?:fale|fala|falem|converse|conversa) (?:comigo|com a gente|conosco)\\b",
    `\\bfale com (?:${PROPRIO}|um dos nossos|uma das nossas) ${PROFISSIONAL}`,
    // O orçamento pedido a este profissional.
    `\\b(?:peca|pede|pecam|solicite|solicita|faca|faz)\\w* (?:o |um |seu |o seu )?orcamento\\b(?=[^.!?]{0,30}\\b(?:no|na|pelo|pela|aqui|comigo|com a gente|conosco)\\b)`,
    "\\b(?:peca|pede|solicite|solicita) (?:seu|o seu) orcamento\\b",
    "\\b(?:link|whatsapp|contato) (?:esta |ta )?na bio (?:para|pra) (?:agendar|falar|contratar|marcar)\\b",
    "\\bentre em contato (?:para|e) (?:agendar|resolver|marcar)\\b",
  ].join("|"),
);

/** A frase capta cliente (para o profissional desta conta). */
export const fraseQueCapta = (frase: string) => CAPTA.test(semAcento(frase));

/** Condição, prazo ou adjetivo de venda: a lista de post e a de roteiro juntas. */
export const FOLHETO = /\bcondic(ao|oes) (especial|especiais|imperdive\w*|unica|exclusivas?)\b|\bimperdive(l|is)\b|\bpor tempo limitado\b|\bso (hoje|esta semana|ate (hoje|amanha|sexta|domingo|o fim))\b|\bultimas vagas\b|\bvagas limitadas\b|\bencerra (hoje|amanha|em breve)\b|\bgaranta (ja|o seu|a sua|sua|seu|agora)\b|\baproveite\b|\bpromocao\b|\bdesconto\b|\boferta (especial|imperdivel|unica|exclusiva)\b|\bnao perca\b|\bcorre (que|pra)\b|\b(preco|valor) especial\b/;

export const fraseDeFolheto = (frase: string) => FOLHETO.test(semAcento(frase));

/**
 * A frase que só manda para o direct ("Me chama no direct.", "Chama a gente no direct!"), inclusive com o convite que não
 * diz nada ("para a gente conversar", "pra bater um papo": o caso do roteiro que o juiz zerou, apontado pela Lente).
 */
const SO_DIRECT = /^(e |entao |qualquer coisa,? |se quiser,? )?(e so |so )?((me|nos) )?(chama|chame|manda|mande|envia|envie)( um| uma)?( a gente)? (no |na |pelo |um |uma )?(direct|dm|inbox|mensagem|whats\w*|zap)( (pra|para) (mim|a gente|nos))?( (pra|para) (a gente |nos |eu |te |você |voce )?(conversar|conversarmos|bater um papo|trocar uma ideia|falar|falarmos))?( aqui)?[.!…]*$/;
/** A frase vizinha que diz o que a marca dá no direct ("que eu te mostro", "eu te mando"): aí o direct tem para quê. */
const OFERECE = /\b(eu|a gente|nos) (te |lhe )?(mostr|mand|envi|explic|lev|apresent)\w*|\b(te|lhe) (mostro|mando|envio|explico|levo|apresento)\b/;

/** A frase só manda para o direct, e nenhuma das outras frases da chamada diz o que a marca oferece lá. */
export function fraseDirectSolta(frase: string, outras: readonly string[] = []): boolean {
  if (!SO_DIRECT.test(semAcento(frase).replace(/["“”]/g, "").trim())) return false;
  return !outras.some((x) => x !== frase && OFERECE.test(semAcento(x)));
}

/**
 * Rodada 16 (conserto cirúrgico, item 3): a frase que só pergunta ou só pede comentário ("Me conta aqui nos
 * comentários", "Seu cachorro é do time da bagunça ou da sombra?").
 */
const SO_COMENTARIO = /\b(me conta|conta pra (mim|gente|a gente)|conta aqui|comenta|comente|comentem|deixa (aqui )?nos comentarios|nos comentarios|me diz|me fala|responde aqui)\b/;
export const fraseSoComentario = (frase: string) => /\?\s*["”»]?\s*$/.test(frase.trim()) || SO_COMENTARIO.test(semAcento(frase));

/**
 * O convite a uma ação além de responder: salvar, mandar a alguém, conhecer, ir ao link ou ao direct com um motivo,
 * experimentar, reservar, e o uso do que o post deu ("confira", "use", "anote"). É ele que leva ao que a marca vende (ou, com conselho, ao envio e ao salvar).
 */
const CONVITE = /\b(confira|confere|use|usa|anote|anota|leia|le antes|teste|testa|tente|tenta|faca isso|salva|salve|guarda|guarde|manda|mande|envia|envie|encaminha|encaminhe|conhec[ae]|vem (ver|conhecer|passar)|venha|experiment[ae]|link|bio|site|direct|whats\w*|chama|chame|clica|clique|reserv[ae]|agend[ae]|marqu?e (um|uma|sua|seu|o|a)|inscrev[ae]|leve|traga|traz|baixe|baixa|peca|pede|faca o|faz o)\b/;
export const fraseDeConvite = (frase: string) => CONVITE.test(semAcento(frase));
