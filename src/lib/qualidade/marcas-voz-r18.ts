// Rodada 18 (docs/rodada-18/pedido-marcas-voz-forja.md): quatro marcas de voz que o detector de marcas de IA ainda não pegava, em
// código, sem IA. Cada uma é um princípio geral da escrita de máquina (nunca a frase de um caso):
// - papel trocado: a mesma pessoa chamada por papéis diferentes ao longo da peça ("a compradora", depois "a cliente"), o que deixa
//   o leitor sem saber quem fez o quê;
// - gerúndio de enfeite: o gerúndio de efeito pendurado no fim da frase ("..., garantindo que ninguém esqueça"), que explica o que a
//   frase já mostrou;
// - dois-pontos de revelação: "O detalhe: ...", "A verdade: ...", o dois-pontos que sobe a cortina (a ponte de revelação com
//   pergunta já é de marcas-ia.ts);
// - defesa de objeção que ninguém fez: "não estou dizendo que...", "você pode estar pensando que...".
// Puro e sem dependência de marcas-ia.ts (que importa este módulo). Aqui só se DETECTA; o que vira marca é decidido pela taxa humana
// e pela taxa do motor (scripts/r18-marcas-taxas.ts, docs/rodada-18/marcas-voz.md): marca que passa entra em MARCAS_IA.
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const curto = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t.trim());

// ---------- 1. Papel trocado ----------

type Genero = "f" | "m";
/**
 * Os papéis que são a mesma pessoa vista de ângulos diferentes (comprador, cliente, consumidor: quem compra; dono, proprietário,
 * empresário: quem manda no negócio; aluno e estudante; colaborador e funcionário). Dois papéis que são pessoas diferentes
 * (corretora e compradora, médica e paciente) nunca estão no mesmo grupo. Cada papel diz o gênero que aceita ("comum" serve aos dois).
 */
const GRUPOS_DE_PAPEL: { grupo: string; papeis: [string, "f" | "m" | "comum"][] }[] = [
  { grupo: "quem-compra", papeis: [["cliente", "comum"], ["comprador", "m"], ["compradora", "f"], ["consumidor", "m"], ["consumidora", "f"], ["fregues", "m"], ["freguesa", "f"]] },
  { grupo: "quem-manda", papeis: [["dono", "m"], ["dona", "f"], ["proprietario", "m"], ["proprietaria", "f"], ["empresario", "m"], ["empresaria", "f"], ["empreendedor", "m"], ["empreendedora", "f"]] },
  { grupo: "quem-estuda", papeis: [["aluno", "m"], ["aluna", "f"], ["estudante", "comum"]] },
  { grupo: "quem-trabalha", papeis: [["colaborador", "m"], ["colaboradora", "f"], ["funcionario", "m"], ["funcionaria", "f"], ["empregado", "m"], ["empregada", "f"]] },
];
const ARTIGO_FEMININO = new Set(["a", "essa", "aquela", "dessa", "daquela", "da", "na", "pela"]);
const ARTIGO_MASCULINO = new Set(["o", "esse", "aquele", "desse", "daquele", "do", "no", "pelo", "ao"]);
const PAPEL_COM_ARTIGO = new RegExp(`(?<![\\p{L}])(${[...ARTIGO_FEMININO, ...ARTIGO_MASCULINO].join("|")})\\s+(${GRUPOS_DE_PAPEL.flatMap((g) => g.papeis.map(([p]) => p)).join("|")})(?![\\p{L}])`, "gu");

/** A fala entre aspas é de quem a disse: o papel dito ali não é o do texto. */
const semFalas = (t: string) => t.replace(/["“”][^"“”]*["“”]/g, " ");

/**
 * A mesma pessoa chamada por dois papéis da mesma família ao longo da peça (os textos na ordem em que o leitor os lê). Só conta o
 * papel dito com artigo definido no singular, e só o par do mesmo gênero. Devolve o lugar do segundo papel e os dois trechos.
 */
export function papelTrocadoDe(textos: { onde: string; texto: string }[]): { onde: string; trecho: string } | null {
  const vistos = new Map<string, Map<string, string>>();
  for (const t of textos) {
    for (const m of semAcento(semFalas(t.texto)).matchAll(PAPEL_COM_ARTIGO)) {
      const [, artigo, papel] = m;
      const genero: Genero = ARTIGO_FEMININO.has(artigo) ? "f" : "m";
      const grupo = GRUPOS_DE_PAPEL.find((g) => g.papeis.some(([p]) => p === papel))!;
      const aceita = grupo.papeis.find(([p]) => p === papel)![1];
      if (aceita !== "comum" && aceita !== genero) continue;
      const chave = `${grupo.grupo}|${genero}`;
      const dosVistos = vistos.get(chave) ?? new Map<string, string>();
      const outro = [...dosVistos.entries()].find(([p]) => p !== papel);
      if (outro) return { onde: t.onde, trecho: `"${outro[1]}" e "${artigo} ${papel}"` };
      if (!dosVistos.has(papel)) dosVistos.set(papel, `${artigo} ${papel}`);
      vistos.set(chave, dosVistos);
    }
  }
  return null;
}

// ---------- 2. Gerúndio de enfeite ----------

/** Os gerúndios que descrevem o efeito ou o valor do que a frase acabou de dizer (e não uma ação narrada). */
const GERUNDIOS_DE_EFEITO = [
  "garantindo", "assegurando", "reforcando", "fortalecendo", "ampliando", "elevando", "consolidando", "evidenciando", "destacando", "reafirmando", "refletindo",
  "gerando", "promovendo", "proporcionando", "possibilitando", "permitindo", "facilitando", "otimizando", "potencializando", "impulsionando", "demonstrando", "revelando",
];
const GERUNDIO_NO_FIM = new RegExp(`,\\s+(?:${GERUNDIOS_DE_EFEITO.join("|")})\\b[^.!?\\n]{0,90}(?:[.!?]|$)`, "gmu");

/** Cada gerúndio de efeito pendurado, depois de vírgula, no fim da frase. */
export function gerundiosDeEnfeiteDe(texto: string): string[] {
  return [...semAcento(texto).matchAll(GERUNDIO_NO_FIM)].map((m) => curto(texto.slice(m.index, m.index + m[0].length)));
}

// ---------- 3. Dois-pontos de revelação ----------

const SUBSTANTIVOS_DE_REVELACAO = ["detalhe", "segredo", "truque", "problema", "motivo", "erro", "diferenca", "ponto", "pulo do gato", "verdade", "resposta", "curioso", "melhor", "pior", "mais importante", "mais curioso", "resultado"];
const DOIS_PONTOS_DE_REVELACAO = new RegExp(
  `(?:^|[.!?]\\s+|\\n)(?:(?:mas|e|so que|ai|entao)\\s+)?(?:(?:o|a|um|uma)\\s+(?:${SUBSTANTIVOS_DE_REVELACAO.join("|")})(?:\\s+\\p{L}+){0,2}|spoiler|plot twist)\\s*:\\s+\\S`,
  "gu",
);

/** Cada dois-pontos que sobe a cortina: o substantivo de revelação com artigo, no começo da frase ("O detalhe: ...", "Spoiler: ..."). */
export function doisPontosDeRevelacaoDe(texto: string): string[] {
  return [...semAcento(texto).matchAll(DOIS_PONTOS_DE_REVELACAO)].map((m) => curto(texto.slice(m.index, m.index + m[0].length).replace(/^[.!?\s]+/, "")));
}

// ---------- 4. Defesa de objeção que ninguém fez ----------

/** As formas de se defender de antemão, na ordem em que valem (a primeira que cobre o trecho leva; as outras não o contam de novo). */
const FORMAS_DE_DEFESA: [string, RegExp][] = [
  ["nao-estou-dizendo", /\bnao (?:estou|to|quero|vou) (?:dizendo|falando|afirmando|sugerindo|querendo dizer)\s+que\b|\bnao (?:estou|to) (?:aqui )?(?:para|pra) (?:dizer|falar)\s+que\b/gu],
  ["nao-quer-dizer", /\b(?:isso|isto|aquilo|nada disso) nao (?:quer dizer|significa) que\b/gu],
  ["nao-entenda-mal", /\bnao me (?:entenda|leve) mal\b/gu],
  ["sei-que-pensa", /\bsei (?:que|o que) (?:voce|voces) (?:deve|devem|vai|vao|pode|podem|esta|estao) (?:estar )?(?:pensando|achando|se perguntando|dizendo)\b|\beu sei o que voce esta pensando\b/gu],
  ["voce-pode-pensar", /\bvoce (?:pode|deve|talvez|provavelmente) (?:estar )?(?:pensando|se perguntando|achando)\b|\bvoces (?:podem|devem) (?:estar )?(?:pensando|se perguntando)\b/gu],
  ["antes-que-perguntem", /\bantes que (?:alguem|voce|voces|me) (?:pergunte|perguntem|pense|pensem|diga|digam|fale)\b/gu],
];

/** Cada defesa contra objeção que ninguém fez, com o nome da forma. Uma por trecho. */
export function defesasDeObjecaoDe(texto: string): { trecho: string; forma: string }[] {
  const s = semAcento(texto);
  const ocupado: [number, number][] = [];
  const out: { trecho: string; forma: string; ini: number }[] = [];
  for (const [forma, re] of FORMAS_DE_DEFESA) {
    for (const m of s.matchAll(re)) {
      const ini = m.index;
      const fim = ini + m[0].length;
      if (ocupado.some(([a, b]) => ini < b && fim > a)) continue;
      ocupado.push([ini, fim]);
      out.push({ trecho: curto(texto.slice(ini, fim)), forma, ini });
    }
  }
  return out.sort((a, b) => a.ini - b.ini).map(({ trecho, forma }) => ({ trecho, forma }));
}
