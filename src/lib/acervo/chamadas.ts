// Rodada 15, plano de chamadas (docs/rodada-15/plano-de-chamadas.md): que chamada um post humano faz (o que ele pede ao
// público), classificada em código por famílias de frases. Serve ao acervo (data/acervo/chamadas.json: o que os posts
// acima da média de cada nicho, tipo de conta e objetivo pedem) e à recomendação (plano-chamadas.ts), que classifica na
// hora os posts da própria conta e dos concorrentes. Sem IA: o que o código não decide volta como null e o script do
// acervo manda à IA barata (só no acervo; a recomendação trata null como "não conta").
import type { TipoChamada } from "@/lib/motor/constantes";

/** Além dos tipos do plano: pedir para seguir ou curtir (o produto nunca recomenda, mas o acervo mede). */
export type ChamadaLida = TipoChamada | "seguir_curtir";

export interface Classificacao {
  tipo: ChamadaLida | null;
  /** O trecho que decidiu (vazio em sem_chamada). */
  trecho: string;
  /** Onde achou: no fecho (fim da legenda ou última lâmina) ou no meio do texto. */
  onde: "fecho" | "meio" | "nenhum";
}

const MAIUSCULA = "A-ZÀÁÂÃÉÊÍÓÔÕÚÇ";

/** Famílias de frase por tipo, na ordem de força: a primeira que casa no fecho decide. */
const FAMILIAS: [ChamadaLida, RegExp[]][] = [
  [
    "material_dm",
    [
      // "Comenta GUIA", "comente “QUERO”" (palavra em caixa alta ou entre aspas)
      new RegExp(`\\b(?:[Cc]oment(?:a|e|em)|[Dd]igit(?:a|e|em)|[Ee]screv(?:a|e|am))\\s+(?:a\\s+palavra\\s+)?(?:\\d{1,4}\\b|["“'«]\\s*[\\p{L}\\s]{2,24}["”'»]|[${MAIUSCULA}]{2,}(?:\\s+[${MAIUSCULA}]{2,})*\\b)`, "u"),
      /\b(?:te|lhe|vou te|a gente te|eu te|que eu)\s+(?:mando|envio|mandamos|enviamos|manda)\b[^.!?\n]{0,60}\b(?:direct|dm|inbox|privado|material|pdf|guia|e-?book|lista|planilha|checklist|link)\b/i,
      /\breceb[ae]\s+(?:o|a|os|as|um|uma|gratuitamente)?\s*[^.!?\n]{0,40}\b(?:no|na|por|pelo)\s+(?:direct|dm|inbox|privado|e-?mail)\b/i,
    ],
  ],
  [
    "direct",
    [
      /\b(?:me\s+)?(?:chama|chame|chamem|manda\s+(?:uma\s+)?(?:mensagem|msg)|mande\s+(?:uma\s+)?(?:mensagem|msg)|fala\s+com(?:igo|\s+a\s+gente)|fale\s+com(?:igo|\s+a\s+gente)|entre\s+em\s+contato|entra\s+em\s+contato)\b[^.!?\n]{0,40}\b(?:no|na|pelo|pela|por|via)\s+(?:direct|dm|inbox|whats|whatsapp|zap|privado|telefone|\[telefone\]|\[link do whatsapp\])/i,
      /\b(?:me\s+chama|me\s+chame|chama\s+a\s+gente|chame\s+a\s+gente)\b/i,
      /\[link do WhatsApp\]|\[telefone\]/,
      /\b(?:agende|agenda|marque|marca)\s+(?:j[aá]\s+)?(?:a\s+|o\s+)?(?:sua|seu|uma|um)\s+(?:consulta|avalia[cç][aã]o|hor[aá]rio|visita|reuni[aã]o|conversa|sess[aã]o|aula\s+experimental)\b/i,
      /\b(?:pe[cç]a|solicite|fa[cç]a)\s+(?:j[aá]\s+)?(?:o\s+)?(?:seu\s+|sua\s+)?or[cç]amento\b/i,
    ],
  ],
  [
    "link",
    [
      /\blink\s+(?:na|da|no|nos|do|dos)\s+(?:bio|perfil|stories|story|destaque|destaques|coment[aá]rio)/i,
      /\b(?:acesse|acessa|clique|clica|cadastre-se|inscreva-se|se\s+inscreva|garanta\s+(?:j[aá]\s+)?(?:a\s+sua|o\s+seu|sua|seu)|compre\s+(?:j[aá]|agora|no\s+site|pelo\s+site)|vem\s+conferir\s+no\s+site|confira\s+no\s+site|baixe\s+(?:o|agora))\b/i,
      /\b(?:www\.|https?:\/\/)\S+|\b[a-z0-9-]+\.(?:com|info|org|net|io|ai|app|me|news|jus|gov|edu)(?:\.br)?\b|\b[a-z0-9-]+\.br\b/i,
      /\b(?:saiba|veja|leia|confira|descubra)\s+(?:mais|tudo|os\s+detalhes|a\s+mat[eé]ria|mais\s+detalhes)\b[^.!?\n]{0,40}\b(?:site|portal|blog|link|bio|canal|youtube|podcast|spotify|mat[eé]ria)\b/i,
      /\b(?:acessar|acesso)\s+(?:o|ao)\s+(?:site|portal|link|blog)\b/i,
      /\b(?:leia|confira|veja|assista)\b[^.!?\n]{0,40}\b(?:no|na|em)\s+(?:meu\s+|nosso\s+)?(?:linkedin|blog|site|youtube|spotify|canal)\b/i,
      /\bdispon[ií]ve(?:l|is)\s+(?:j[aá]\s+)?(?:nas?\s+lojas?\s+e\s+(?:no\s+)?site|no\s+site|em\s+nosso\s+site|no\s+nosso\s+site|no\s+app)\b/i,
      /\binscri[cç][õo]es\s+(?:abertas|pelo|no|na)\b/i,
    ],
  ],
  [
    "salvar",
    [
      /\b(?:salv[ae]|salvem|guard[ae])\s+(?:j[aá]\s+)?(?:esse|este|o|pra|para|aqui|a[ií]|nos|esta|essa)(?![\p{L}\p{N}])/iu,
    ],
  ],
  [
    "compartilhar",
    [
      /\b(?:compartilh[ae]|compartilhem|mand[ae]|mandem|envi[ae]|enviem|encaminh[ae])\s+(?:esse|este|essa|esta|o\s+post|o\s+v[ií]deo|pra|para|com|a)\b[^.!?\n]{0,50}\b(?:quem|amig[oa]s?|algu[eé]m|s[oó]ci[oa]|m[aã]e|pai|equipe|colega|time|fam[ií]lia|namorad[oa]|marido|esposa|chefe|cliente|grupo)/i,
      /\bmarqu?e\s+(?:aqui\s+)?(?:algu[eé]m|um\s+amig|uma\s+amig|quem|o\s+amig|a\s+amig|seu|sua|aquel[ae])/i,
      /\bmarca\s+(?:aqui\s+)?(?:algu[eé]m|um\s+amig|uma\s+amig|quem|o\s+amig|a\s+amig|aquel[ae])/i,
    ],
  ],
  [
    "comentar",
    [
      /\b(?:conta|contem|conte|me\s+conta|me\s+conte|comenta|comente|comentem|deixa|deixe|escreve|escreva|responde|responda)\b[^.!?\n]{0,50}\b(?:coment[aá]rios?|aqui\s+embaixo|aqui\s+em\s+baixo|abaixo|aqui)\b/i,
      /\bconta\s+(?:pra|para)\s+(?:gente|mim|n[oó]s)\b/i,
      /\b(?:deixem|contem|digam|escrevam)\b[^.!?\n]{0,40}\bcoment[aá]rios?\b/i,
      /\b(?:aqui\s+)?nos\s+coment[aá]rios\b/i,
      /\b(?:e\s+voc[eê]|e\s+vc|e\s+tu|e\s+a[ií])\s*[,?]/i,
      /\b(?:qual|quais|quem|como|o\s+que|voc[eê]|vc|tu|j[aá]\s+aconteceu|voc[eê]s)\b[^?\n]{0,120}\?\s*(?:[\p{Extended_Pictographic}\u{FE0F}\s]*)$/iu,
    ],
  ],
  ["seguir_curtir", [/\b(?:segue|siga|sigam|siga-nos|curte|curta|curtam|deix[ae]\s+(?:o\s+)?seu\s+like|ativ[ae]\s+(?:o\s+|as\s+)?(?:sininho|notifica[cç][õo]es))\b/i]],
];

/** O fecho: os dois últimos parágrafos da legenda (até 400 caracteres) e a última lâmina com texto. */
export function fechoDoTexto(legenda: string, laminas: string[] = []): string {
  const pars = legenda.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const fim = pars.slice(-2).join("\n").slice(-400);
  const ultimaLamina = [...laminas].reverse().find((l) => l.trim()) ?? "";
  return `${fim}\n${ultimaLamina.slice(-300)}`;
}

const achar = (texto: string, tipos?: ChamadaLida[]): { tipo: ChamadaLida; trecho: string } | null => {
  for (const [tipo, rs] of FAMILIAS) {
    if (tipos && !tipos.includes(tipo)) continue;
    for (const r of rs) {
      // A pergunta ao leitor só vale no fim do texto (linha a linha).
      const alvo = tipo === "comentar" && r.flags.includes("u") && r.source.endsWith("$") ? texto.split("\n").map((l) => l.trim()).filter(Boolean).slice(-2) : [texto];
      for (const a of alvo) {
        const m = a.match(r);
        if (m) return { tipo, trecho: m[0].trim().slice(0, 140) };
      }
    }
  }
  return null;
};

/**
 * A chamada de um texto. No fecho, a primeira família que casa (na ordem de força); fora dele, só as que pedem ação
 * clara (material, direct, link) contam. Nada achado: sem_chamada quando o fecho é frase de efeito, resumo ou nada
 * (`fechoDaFicha`, da ficha de escrita); senão null (a IA decide no acervo).
 */
export function classificarChamada(t: { legenda: string; laminas?: string[] }, fechoDaFicha?: string | null): Classificacao {
  const noFecho = achar(fechoDoTexto(t.legenda, t.laminas ?? []));
  if (noFecho) return { ...noFecho, onde: "fecho" };
  const noMeio = achar(`${(t.laminas ?? []).join("\n")}\n${t.legenda}`, ["material_dm", "direct", "link"]);
  if (noMeio) return { ...noMeio, onde: "meio" };
  // A ficha leu o fecho como pergunta e há pergunta no fim: é pedir resposta (o código só não achou a forma da frase).
  if (fechoDaFicha === "pergunta") {
    const linha = fechoDoTexto(t.legenda, t.laminas ?? []).split("\n").map((l) => l.trim()).filter((l) => l.includes("?")).pop();
    if (linha) return { tipo: "comentar", trecho: linha.slice(-140), onde: "fecho" };
  }
  if (fechoDaFicha === undefined || fechoDaFicha === null) return { tipo: "sem_chamada", trecho: "", onde: "nenhum" };
  if (["frase_de_efeito", "resumo", "sem_fecho"].includes(fechoDaFicha)) return { tipo: "sem_chamada", trecho: "", onde: "nenhum" };
  return { tipo: null, trecho: "", onde: "nenhum" };
}

// ---------- O que o acervo mede (data/acervo/chamadas.json) ----------

export interface ParteDoTipo {
  n: number;
  /** Fração dos posts do grupo (0 a 1). */
  parte: number;
  /** Mediana do múltiplo (sobre a média da própria conta) dos posts com este tipo. */
  multiplo_mediano: number | null;
}

export interface FrequenciaChamadas {
  posts: number;
  por_tipo: Partial<Record<ChamadaLida, ParteDoTipo>>;
}

export interface DadosChamadas {
  versao: 1;
  gerado_em: string;
  /** Corpus do radar (posts acima da média, sem notícia nem vaga). */
  geral: FrequenciaChamadas;
  nicho: Record<string, FrequenciaChamadas>;
  tipo_de_conta: Record<string, FrequenciaChamadas>;
  /** Pelo objetivo do post na ficha (educar, opinião...). */
  objetivo: Record<string, FrequenciaChamadas>;
  /** Contas de teste (F1b): os posts acima da média da própria conta (múltiplo >= 1,2) e todos. */
  contas: Record<string, { acima: FrequenciaChamadas; todos: FrequenciaChamadas }>;
  /** Concorrentes por conta (F1c, a chave de data/acervo/concorrentes/<chave>.json). */
  concorrentes: Record<string, { usuarios: string[]; acima: FrequenciaChamadas; todos: FrequenciaChamadas }>;
}

/** Acima da média da própria conta (o mesmo corte do F1b). */
export const MULTIPLO_ACIMA = 1.2;

export function frequencia(itens: { tipo: ChamadaLida | null; multiplo: number | null }[]): FrequenciaChamadas {
  const validos = itens.filter((i): i is { tipo: ChamadaLida; multiplo: number | null } => i.tipo !== null);
  const por_tipo: FrequenciaChamadas["por_tipo"] = {};
  const tipos = [...new Set(validos.map((i) => i.tipo))];
  for (const t of tipos) {
    const xs = validos.filter((i) => i.tipo === t);
    const ms = xs.map((i) => i.multiplo).filter((m): m is number => m !== null).sort((a, b) => a - b);
    const mediana = ms.length ? (ms.length % 2 ? ms[(ms.length - 1) / 2] : (ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2) : null;
    por_tipo[t] = { n: xs.length, parte: Math.round((xs.length / validos.length) * 1000) / 1000, multiplo_mediano: mediana === null ? null : Math.round(mediana * 100) / 100 };
  }
  return { posts: validos.length, por_tipo };
}
