// Rodada 15B, G (prompt do Bruno, "Imagem"): o prompt de imagem é montado pela CENA da lâmina, em cinco partes: quem,
// onde, fazendo o quê, a luz e o ângulo de foto de celular. Realista, nunca estúdio, nunca o assunto genérico de banco de
// imagem (mesa com caderno e xícara, reunião de escritório, coração de papel). Puro: vale para a capa sem DNA
// (direcao.ts), para as lâminas pelo DNA (dna.ts) e para a cena que o motor escreve com o post.

/** A cena da lâmina em cinco partes, em inglês (o que o modelo de imagem entende melhor). */
export interface CenaEstruturada {
  /** Quem aparece, sem rosto identificável quando a lâmina não permite ("a woman in her sixties seen from behind"). */
  quem: string;
  /** Onde, o lugar concreto e brasileiro ("a small neighborhood gym in Belo Horizonte, rubber floor"). */
  onde: string;
  /** Fazendo o quê: a ação que a frase da lâmina conta. */
  fazendo: string;
  /** A luz que o lugar tem de verdade ("late afternoon sun through a side window"). */
  luz: string;
  /** O ângulo de quem segura o celular ("phone at chest height, slightly tilted"). */
  angulo: string;
}

const CAMPOS: (keyof CenaEstruturada)[] = ["quem", "onde", "fazendo", "luz", "angulo"];

const limpo = (s: unknown, max = 220) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().replace(/[.;,\s]+$/, "").slice(0, max) : "");

/** Lê as cinco partes de um objeto da IA. Falta "onde" ou "fazendo" (o que faz a cena ser do post): null. */
export function lerCenaEstruturada(x: unknown): CenaEstruturada | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const c = Object.fromEntries(CAMPOS.map((k) => [k, limpo(o[k])])) as unknown as CenaEstruturada;
  if (c.onde.length < 6 || c.fazendo.length < 6) return null;
  return c;
}

/** As cinco partes viram o parágrafo da cena, na ordem em que um fotógrafo descreve a foto. */
export function cenaDosCampos(c: CenaEstruturada): string {
  const sujeito = c.quem && !/^(no one|nobody|none|ninguém)$/i.test(c.quem) ? `${c.quem}, ${c.fazendo}` : c.fazendo;
  return [
    `Candid phone photo: ${sujeito}, ${c.onde}.`,
    c.luz ? `Light: ${c.luz}.` : "",
    c.angulo ? `Camera: ${c.angulo}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Ângulos de foto de celular, para a regra quando a IA não deu o seu (variam pela lâmina). */
export const ANGULOS_DE_CELULAR = [
  "shot on a phone at chest height, slightly tilted, natural perspective",
  "phone held above, looking down at the scene",
  "over-the-shoulder phone shot, close and informal",
  "phone at arm's length, eye level, a bit off-center",
] as const;

export const anguloDeCelular = (i: number) => ANGULOS_DE_CELULAR[Math.abs(i) % ANGULOS_DE_CELULAR.length];

/**
 * O estilo de toda imagem gerada (um só por carrossel: foto realista). Vale como linha fixa do prompt, por cima do que a
 * cena disser.
 */
export const FOTO_REALISTA_EN =
  "Photorealistic, like a real photo a person took on a good phone in that place: available light, real textures, small imperfections, slightly uneven framing. Not a studio shot, no seamless backdrop, no softbox lighting, no glossy CGI, no stock-photo posing, no illustration, no cartoon, no 3D render. Not too clean, tidy or symmetrical: no flawless airbrushed skin, no perfect advertising light, everyday clutter left where it is.";

/**
 * R16 (Vitral, item 2; juiz da 15C: mãos numa mesa no lugar do cachorro latindo, um mecânico onde o texto falava de
 * extrato): o assunto e a ação da cena são o herói da foto, nunca um substituto genérico por perto. Linha fixa do prompt
 * da capa e das lâminas.
 */
export const HEROI_DA_CENA_EN =
  "Show exactly the subject and the action described above as the hero of the frame, clearly visible and recognizable at a glance; never swap them for a nearby generic stand-in (hands resting on a table, a person doing something else, another trade or another place).";

// ---------------------------------------------------------------- o que derruba a confiança

/**
 * Cenas de banco de imagem (o assunto genérico no lugar da cena do texto): nunca viram imagem. Princípio geral, sem nicho:
 * a metáfora pronta (coração, lâmpada, quebra-cabeça, alvo, foguete, xadrez, ampulheta), a mesa arrumada de escritório e
 * a reunião posada.
 */
const GENERICAS: { motivo: string; re: RegExp }[] = [
  { motivo: "símbolo de papel ou objeto-metáfora (coração, sinal de proibido)", re: /\b(paper|cut-?out|felt|origami|cardboard|wooden|3d|red|pink)\s+(hearts?|heart shapes?)\b|\bhearts?\s+(shape|symbol|cut-?out)|\b(prohibition|no-entry|forbidden|stop)\s+(sign|symbol)|cora[cç](?:[aã]o|[oõ]es)\s+(?:de\s+(?:papel|linha|feltro|l[aã])|recortad)|sinal\s+de\s+proibid/i },
  { motivo: "metáfora de banco de imagem (lâmpada, quebra-cabeça, alvo, foguete, xadrez, ampulheta)", re: /\b(light ?bulbs?|puzzle pieces?|jigsaw|dartboards?|bullseye|targets? with (an )?arrows?|rockets?|chess (pieces?|board)|hourglass(es)?|piggy banks?|crossroads? signs?|compass rose)\b|l[aâ]mpadas?\s+acesa|quebra-cabe[cç]as?|\bfoguetes?\b|\bcofrinhos?\b|\bampulhetas?\b|alvo\s+com\s+flecha|pe[cç]as?\s+de\s+xadrez/i },
  { motivo: "reunião de escritório posada", re: /\b(business|office|corporate|team|boardroom|conference)\s+(meetings?|rooms?|tables?)\b|\b(people|colleagues|coworkers|team members?)\s+(sitting\s+)?(around|at)\s+(a|the)\s+(conference |meeting |office )?table\b|\b(?:around|at)\s+(?:a|the)\s+[\w\s-]{0,24}?table\b[^.]{0,60}\bmeetings?\b|\bmeetings?\b[^.]{0,60}\b(?:around|at)\s+(?:a|the)\s+[\w\s-]{0,24}?table\b|\bhandshakes?\b|\bhigh-?fives?\b|reuni[aã]o\s+(?:de|no|em)\s+(?:escrit[oó]rio|sala de reuni)|aperto\s+de\s+m[aã]os?/i },
  { motivo: "mesa arrumada com caderno e xícara", re: /^(?=[\s\S]*\b(desks?|tables?|workspace|mesa|escrivaninha)\b)(?=[\s\S]*\b(notebooks?|notepads?|planners?|journals?|cadernos?|bloco de notas)\b)(?=[\s\S]*\b(coffee|cups?|mugs?|x[ií]caras?|caf[eé]|caneca)\b)/i },
  // R16: "not posing", "never posing", "without posing" e "nobody is posing" são o contrário da pose (o Sonnet escreve assim
  // a cena com gente).
  { motivo: "gente sorrindo para a câmera", re: /(?<!\b(?:not|never|no|without|nobody|(?:nobody|no one|no-one) is)\s+)\b(smiling|smiles)\s+(at|to(ward)?s?)\s+the\s+camera\b|\bthumbs? up\b|(?<!\b(?:not|never|no|without|nobody|(?:nobody|no one|no-one) is)\s+)\bposing\b/i },
];

/** Os motivos de banco de imagem que a cena tem (vazio: a cena é do texto). */
export function cenaGenerica(cena: string): string[] {
  return GENERICAS.filter((g) => g.re.test(cena)).map((g) => g.motivo);
}

/** Estética de estúdio (fundo contínuo, luz de estúdio, set na cor da marca): o Bruno pediu foto de celular, nunca isso. */
const ESTUDIO = /\b(studio (light|lighting|shot|photo\w*|backdrop)|seamless( [a-z-]+)? (backdrop|background)|softbox(es)?|set design|art-?directed still life|on a (colou?red|pastel|solid) (backdrop|background)|pedestal|plinth|product shot on|3d (illustration|render)|flat (vector )?illustration|cartoon|isometric|clay render)\b/i;

export function cenaDeEstudio(cena: string): boolean {
  return ESTUDIO.test(cena);
}

/**
 * R16 (a capa do pets refeito, recusada 4 vezes: a cena pedia o cachorro mordido; o gerador não desenha o ferimento e a
 * conferência recusa o que falta, ou recusa a criança): a cena nunca pede o dano (ferimento, sangue, mordida, machucado)
 * nem criança. Ela mostra a emoção da situação (o tutor aflito no portão), não o dano. "no blood", "without children"
 * não contam.
 */
const DANO = /\b(wound(?:s|ed)?|injur(?:y|ies|ed)|blood(?:y|stained)?|bleed(?:s|ing)?|bitten|bite (?:marks?|wounds?)|scratch(?:es|ed)? (?:on|marks?)|bruis(?:e|es|ed|ing)|scar(?:s|red)?|stitches|bandag(?:e|es|ed)|limp(?:s|ing)?|child(?:ren)?|kids?|bab(?:y|ies)|toddlers?|infants?)\b(?!-)/gi;
export function danoNaCena(cena: string): string[] {
  const sem = cena.replace(/\b(?:no|without|never|not)\s+(?:a |an |any |visible )?[a-z-]+(?:\s+(?:or|and|nor)\s+[a-z-]+)*/gi, " ");
  return [...new Set((sem.match(DANO) ?? []).map((t) => t.toLowerCase()))];
}

/**
 * R16 (o pets refeito: a capa "worried-looking dog" recusada 4 vezes, porque o gerador não dá expressão ao bicho e a
 * conferência cobrava a preocupação dele): a emoção nunca é pedida ao bicho. Ela fica em quem vive a situação (o dono, o
 * cliente, quem trabalha); o bicho aparece natural, fazendo o que faz.
 */
const EMOCOES_EN = "worried|scared|anxious|sad|nervous|frightened|upset|distressed|guilty|ashamed|stressed|shaken|afraid|fearful|terrified|traumati[sz]ed|hurt|crying|desperate|depressed|lonely|confused";
const BICHOS_EN = "dogs?|pupp(?:y|ies)|cats?|kittens?|labradors?|retrievers?|poodles?|bulldogs?|animals?|pets?|horses?|birds?|parrots?|rabbits?|bunn(?:y|ies)";
const EMOCAO_NO_BICHO = new RegExp(`\\b(?:(?:${EMOCOES_EN})(?:-looking)?\\s+(?:\\w+\\s+)?(?:${BICHOS_EN})|(?:${BICHOS_EN})\\s+(?:that\\s+)?(?:looks?|looking|seems?|appears?|is|with\\s+an?)\\s+(?:\\w+\\s+)?(?:${EMOCOES_EN}))\\b`, "gi");
export function emocaoNoBicho(cena: string): string[] {
  return [...new Set((cena.match(EMOCAO_NO_BICHO) ?? []).map((t) => t.toLowerCase()))];
}

/** A linha do prompt da imagem quando a cena tem bicho (o mesmo princípio de emocaoNoBicho, para o gerador). */
export const BICHO_NATURAL_EN =
  "Any animal behaves naturally, doing what it does (sniffing, resting, playing, walking), with real, slightly uneven fur and real proportions, never groomed for a photo shoot and never asked to show an emotion: the feeling of the moment shows on the person who lives it.";

/** Tudo que tira a cena da regra (genérica, de estúdio, que pede o dano, ou a emoção ao bicho), para a segunda chance e para cair na regra. */
export function problemasDeCena(cena: string): string[] {
  const dano = danoNaCena(cena);
  const bicho = emocaoNoBicho(cena);
  return [
    ...cenaGenerica(cena),
    ...(cenaDeEstudio(cena) ? ["estética de estúdio ou ilustração"] : []),
    ...(dano.length ? [`pede o dano ou criança (${dano.join(", ")}): mostre a emoção da situação, não o dano`] : []),
    ...(bicho.length ? [`pede a emoção ao bicho (${bicho.join(", ")}): a emoção fica em quem vive a situação; o bicho aparece natural`] : []),
  ];
}

// ---------------------------------------------------------------- gente na foto (R15C, pedido-pessoas, 06/10)

/**
 * Como a pessoa entra na foto: ninguém, gente anônima inventada com rosto natural, sem rosto (mãos, corpo cortado abaixo
 * dos ombros) ou personagem (que hoje sai como a anônima, em foto).
 */
export type Gente = "nenhuma" | "generica" | "sem-rosto" | "personagem";

/**
 * R15C (Bruno, 06/10: "imagens mais reais, com pessoas"; a capa "mais apelativa, com uma pessoa"): no automático e em
 * "pessoas", gente anônima com o rosto natural. "Só objetos" tira a gente; "eu" quer o founder, que só entra pela foto
 * real dele, então a pessoa gerada fica sem rosto (um rosto inventado ali passaria por ele).
 */
export function genteDaPreferencia(pref: string | null | undefined): Gente {
  return pref === "objetos" ? "nenhuma" : pref === "eu" ? "sem-rosto" : "generica";
}

/** A linha de gente no prompt da imagem. */
export const GENTE_EN: Record<Gente, string> = {
  nenhuma: "No people in the image.",
  // R15C (amostra da Fase 3): "de costas" ainda saía com perfil, cabelo e nuca. O corte é explícito: só mãos e braços, ou
  // o corpo cortado abaixo dos ombros; cabeça fora do quadro.
  "sem-rosto": "No identifiable person and no face: people appear only as hands and forearms doing the action, or a body cropped below the shoulders, with the head out of the frame. Never a profile, the back of a head, hair or a neck. If the scene needs a person, show their hands.",
  generica:
    "Any person is an invented, anonymous, ordinary Brazilian adult (not a model, not a celebrity) with a natural face: seen in profile, in motion, from behind, partly in the frame, or facing the camera only when the moment calls for it. Caught mid-action on a phone, never posing for the camera, never a studio portrait or stock-photo look; real skin texture and ordinary clothes. The face must not resemble any real or famous person. Never a child.",
  // R15B: personagem desenhado saiu (um estilo por carrossel); se ainda vier, é uma pessoa comum em foto.
  personagem:
    "Any person is an invented, anonymous, ordinary Brazilian adult (not a model, not a celebrity) with a natural face, caught mid-action on a phone, never posing; the face must not resemble any real or famous person. Never a child.",
};

/** Pessoa real na cena (o founder, o CEO, alguém "parecido com", um famoso): a IA nunca desenha; a cena é reescrita. */
const PESSOA_REAL = /\b(co-?founder|founder|ceo|resembl\w*|look-?alike|likeness|celebrit\w*|famous (person|actor|actress|singer|athlete|influencer))\b/gi;
export function pessoaRealNaCena(cena: string): string[] {
  return [...new Set((cena.match(PESSOA_REAL) ?? []).map((t) => t.toLowerCase()))];
}

/** Pose de estúdio ou de banco de imagem (retrato posado, sorriso de propaganda): a foto deixa de parecer real. */
const POSE_DE_ESTUDIO = /(?<!\b(?:not|never|no|without|nobody|(?:nobody|no one|no-one) is)\s+)\b(pos(?:ing|es|ed) for (?:the|a) (?:camera|photo)|posed (?:portrait|photo|shot)|studio portrait|headshot|stock[- ]photo\w*|corporate portrait|professional portrait|model pose|fashion model|smil\w+ (?:at|into|to) the camera|thumbs? up|perfect smile)\b/gi;
export function poseDeEstudio(cena: string): string[] {
  return [...new Set((cena.match(POSE_DE_ESTUDIO) ?? []).map((t) => t.toLowerCase()))];
}

/**
 * As regras da cena que valem nos dois sistemas (capa sem DNA e lâminas pelo DNA), em português, no mesmo texto: quem lê
 * a lâmina reconhece a frase na foto.
 */
export const REGRAS_DA_CENA = `A cena é montada pela FRASE da lâmina, em cinco partes, todas em inglês:
- "quem": quem aparece, do tipo que o texto diz (idade, ofício), dentro do que "gente" permite; "no one" quando ninguém aparece. Gente com rosto natural, como numa foto de celular: de lado, em movimento, de costas, parcial, ou de frente quando a cena pede (a capa, a emoção). A pessoa é sempre anônima: nunca o founder (dele, só a foto real) nem um cliente real com nome; nesses casos, as mãos, o lugar ou o objeto.
- "onde": o lugar concreto onde a frase acontece, no Brasil, do jeito que ele é: onde o negócio trabalha ou onde o cliente vive o que a frase conta (numa oficina mecânica, o elevador com o carro suspenso e o carrinho de ferramentas). Nunca um cenário neutro.
- "fazendo": a ação ou o momento que a frase conta, com o verbo dela e as pessoas do tipo que o texto diz (numa padaria, a massa sendo sovada no balcão antes de o dia clarear). Objeto parado só quando a frase é sobre ele.
- "luz": a luz que esse lugar tem de verdade (janela, fim de tarde, lâmpada fria do teto). Nunca luz de estúdio.
- "angulo": o ângulo de quem tirou a foto com o celular (altura do peito, de cima, por cima do ombro).
Nunca peça o que o gerador não desenha ou a conferência recusa: ferimento, sangue, mordida, machucado, criança. Mostre a emoção da situação (quem se preocupa, no lugar onde acontece), não o dano.
A emoção da frase (medo, preocupação, alívio) fica no rosto ou no gesto de quem vive a situação (o dono, o cliente, quem trabalha), nunca pedida ao bicho: o bicho aparece natural, fazendo o que faz.
Quem olha a foto reconhece a frase da lâmina nela. O assunto da frase (o bicho, a pessoa, o objeto ou o lugar que ela cita) é o herói da foto: mãos sobre uma mesa, outra pessoa ou outro ofício no lugar dele não servem. Frase abstrata (a causa, a conta, o conselho): o momento concreto em que aquilo acontece, com o objeto ou o gesto que o leitor reconhece.
Nunca cite na cena celular, telefone, tela, monitor, computador, notebook, tablet, teclado, calculadora, maquininha, cartão, dinheiro, boleto, nota, recibo, contrato, documento, planilha, calendário, relógio, livro, cardápio, placa ou etiqueta: a cena que cita um deles é descartada (eles saem com texto). Quando a frase fala de mensagem, conta, extrato ou cobrança, mostre a pessoa e o momento em volta: a cara de quem hesita ou se irrita, o gesto, a conversa, o lugar.
Proibido: assunto genérico de banco de imagem (mesa com caderno e xícara, reunião de escritório em volta da mesa, aperto de mãos, coração de papel, sinal de proibido, lâmpada, alvo, quebra-cabeça, foguete, cofrinho), gente posando para a câmera (pose de estúdio, sorriso de propaganda), qualquer texto legível na imagem (tela, papel, placa, rótulo), fundo contínuo, objeto num pedestal, set na cor da marca, ilustração, desenho, 3D. Sempre foto realista de celular.`;
