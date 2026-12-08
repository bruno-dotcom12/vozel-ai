// Rodada 18 (Prisma, pedido do Bruno de 07/10): juízes binários pelo método de Hamel Husain. A análise de erro (data/qualidade/r18/hamel/)
// mostrou por que o Bruno joga fora um post que o avaliador de hoje deixa passar: o começo não dá motivo para parar, o texto soa a
// modelo de linguagem, o post afirma sem mostrar caso. Cada modo vira UM juiz: Pass ou Fail, crítica antes do veredito, exemplos só
// do treino (um Pass claro, um Fail claro e um de borda) e nada de "na dúvida, não". Aqui ficam as definições, o pedido ao modelo,
// a leitura da resposta e as regras que juntam os veredictos como funções puras; quem chama o modelo e mede é
// scripts/r18-juizes.ts. Só vai ao ar atrás de AVALIADOR_JUIZES=1 e depois de passar no critério fixado antes do teste.
import { POSTS_DOS_EXEMPLOS } from "./juizes-exemplos";

/** Os juízes estão ligados? Chave AVALIADOR_JUIZES=1. Desligada, o avaliador é o de sempre, byte a byte. */
export const avaliadorComJuizes = (): boolean => process.env.AVALIADOR_JUIZES === "1";

export const MODOS_DE_JUIZ = ["gancho", "voz_ia", "caso_real"] as const;
export type ModoDeJuiz = (typeof MODOS_DE_JUIZ)[number];
export type Veredito = "Pass" | "Fail";

interface Exemplo {
  /** O id do post no gabarito do Bruno (parte de treino); o texto vem de juizes-exemplos.ts. */
  id: string;
  /** O formato, como aparece no pedido. */
  formato: string;
  critica: string;
  resultado: Veredito;
  /** Exemplo de borda: perto da linha entre Pass e Fail. */
  borda?: boolean;
}

interface Juiz {
  id: ModoDeJuiz;
  /** O que este juiz avalia, em uma frase. */
  criterio: string;
  pass: string;
  fail: string;
  /** O que NÃO entra neste critério (cada juiz olha uma coisa só). */
  fora: string;
  exemplos: readonly Exemplo[];
}

export const JUIZES: Readonly<Record<ModoDeJuiz, Juiz>> = {
  gancho: {
    id: "gancho",
    criterio: "o começo do post (o título da primeira lâmina, as primeiras falas do roteiro, ou a primeira linha da legenda se for imagem única) dá ao leitor uma razão específica para continuar.",
    pass: "o começo abre uma tensão, uma cena, uma promessa concreta ou uma pergunta que o leitor desse negócio quer ver respondida: há algo em jogo, um detalhe específico, um contraste ou uma situação que ele reconhece. Pode ser curto. Não entrega o desfecho.",
    fail: "o começo não dá razão para parar: é título de lista ou de blog, promessa genérica, verdade que ninguém contesta, pergunta retórica sem nada em jogo, apresentação da marca ou do serviço antes de qualquer motivo, ou uma abertura longa que gasta duas ou três frases antes de dizer algo. A melhor frase estar escondida mais adiante no post não salva um começo fraco.",
    fora: "Não julgue o resto do post, a arte, nem se o começo é verdadeiro.",
    exemplos: [
      {
        id: "r15c-68d518b62d",
        formato: "carrossel",
        critica: "A abertura 'Dia 9, a planilha ainda tem R$ 312 sobrando sem explicação' põe uma cena e um número que quem fecha o mês na mão reconhece. Há algo em jogo (dinheiro sem explicação) e o leitor quer saber de onde vem. Não entrega o desfecho.",
        resultado: "Pass",
      },
      {
        id: "r8b-q-1bc921bafc",
        formato: "carrossel",
        critica: "O título da primeira lâmina, '4 conferências antes de assinar contrato com fornecedor', é título de lista: diz o assunto e não põe nada em jogo. O que prenderia (o dono da padaria quase assinando uma renovação de 24 meses sem ler) só aparece nas lâminas 2 e 3, depois de o leitor já ter passado.",
        resultado: "Fail",
      },
      {
        id: "r8b-q-b9fcca05d0",
        formato: "bastidor-founder",
        critica: "'Passei um ano sem falar com um único dono de empresa' é uma frase pessoal e específica, o que ajuda. Mas é um relato do autor e não deixa claro o que está em jogo para quem lê; sem promessa nem pergunta, o leitor não tem motivo para seguir. Está no limite, mais morno do que vazio.",
        resultado: "Fail",
        borda: true,
      },
      {
        id: "radar-ig-18109003340044032",
        formato: "carrossel",
        critica: "'coisas que eu acho muito chique' é curto e sem número, mas é uma abertura de lista que o público desse perfil reconhece e que convida a ver quais são e a se identificar. Num post de identificação isso basta: o leitor quer saber se concorda.",
        resultado: "Pass",
        borda: true,
      },
    ],
  },
  voz_ia: {
    id: "voz_ia",
    criterio: "o texto soa como escrito por uma pessoa específica, e não por um modelo de linguagem, e não repete a si mesmo dentro do post.",
    pass: "soa a alguém falando: há detalhes que só quem viveu a situação teria, ritmo irregular, opinião, uma frase que não é de molde. Pode ter estrutura paralela se cada item traz um fato diferente.",
    fail: "o texto é dominado por marcas de modelo de linguagem: frases-moldura simétricas ('não é X, é Y', listas de três), abstrações e adjetivos genéricos no lugar de coisas, moral da história anunciada, abertura ou fecho de efeito sem substância, o mesmo esqueleto repetido lâmina após lâmina, a mesma ideia dita duas vezes dentro das lâminas, frases do mesmo tamanho em fila, e nenhum detalhe que só aquela pessoa teria. Uma marca isolada não reprova: reprova quando as marcas dominam o texto e não aparece nenhum sinal de uma pessoa específica.",
    fora: "Repetir um molde ou uma ideia de OUTROS posts da marca não pode ser visto aqui: não julgue isso. A legenda recontar o que as lâminas dizem é normal em carrossel e não conta como repetição. Texto curto e funcional (um aviso, uma vaga, uma promoção) não soa a modelo só por ser seco. Não julgue o gancho nem se há caso.",
    exemplos: [
      {
        id: "r15c-68d518b62d",
        formato: "carrossel",
        critica: "O texto tem detalhes de quem viveu o fechamento do mês ('R$ 312', 'o Pix caiu com nome errado', 'a diferença muda de nome, não some') e um comentário pessoal na legenda ('dois dias foram embora atrás de uma diferença que era só taxa de antecipação'). O ritmo varia e não há moral anunciada. As lâminas 2 a 5 têm estrutura paralela, mas cada uma traz um fato diferente.",
        resultado: "Pass",
      },
      {
        id: "r15c-325928efe3",
        formato: "carrossel",
        critica: "As lâminas seguem o mesmo molde (título afirmativo e uma frase de apoio) e vivem de abstrações: 'A decisão começa antes da primeira visita', 'Aí três visitas bastam', 'A escolha vem com segurança.'. Esta última é um fecho de efeito sem substância. Não há um detalhe que só essa pessoa teria.",
        resultado: "Fail",
      },
      {
        id: "r8b-q-8abcbd611f",
        formato: "roteiro",
        critica: "A abertura 'tem uma coisa que ninguém fala que muda tudo' é frase de efeito que promete sem dizer, e o fecho 'treinar é ter um lugar onde você é tratada pelo nome, onde você pertence' é moral anunciada. A cena do café na recepção é concreta, mas o texto em volta é de molde. Está no limite, porque a cena é boa.",
        resultado: "Fail",
        borda: true,
      },
    ],
  },
  caso_real: {
    id: "caso_real",
    criterio: "o post sustenta a ideia com pelo menos um caso específico (uma pessoa, um momento, um número, uma cena) em vez de só afirmar ou descrever um processo.",
    pass: "há pelo menos uma cena ou um caso concreto que apoia a mensagem: uma pessoa (com nome, ou um tipo bem definido de cliente) numa situação com um detalhe específico (um número, um momento, um lugar, um objeto), ou o relato de algo que o próprio autor viveu. Uma cena reconhecível com número ou tempo conta, mesmo sem nome. Post de identificação, humor ou opinião curta, que não tenta ensinar nem provar nada, não precisa de caso.",
    fail: "o post só afirma, explica ou lista passos, sem nenhuma cena; ou anuncia o caso e nunca o conta ('um cliente me disse', 'três perguntas simples' sem dizer quais); ou a 'cena' é só uma situação genérica, sem nenhum detalhe específico ('muita gente...', 'quem já passou por isso...'); ou o detalhe que daria substância está como lacuna a preencher.",
    fora: "Não julgue se o caso é verdadeiro, só se o texto o mostra. Não julgue o gancho nem a voz.",
    exemplos: [
      {
        id: "r8b-q-1bc921bafc",
        formato: "carrossel",
        critica: "O post conta um caso específico: o Renato, dono de padaria no Estreito, ia assinar com o fornecedor de farinha, o autor leu o contrato com ele e achou renovação automática por 24 meses. Há quem, onde, o que aconteceu e o desfecho (renegociaram antes de assinar). Os passos seguem do caso.",
        resultado: "Pass",
      },
      {
        id: "r8b-q-0734ec38f8",
        formato: "roteiro",
        critica: "O vídeo descreve como é a consulta (sono, trabalho, família, a geladeira, o retorno de 40 minutos), mas não mostra nenhum paciente, momento ou resultado. 'Muita gente estranha quando eu conto o tempo' é uma afirmação geral. Falta uma cena ou um caso que mostre o processo funcionando.",
        resultado: "Fail",
      },
      {
        id: "r8b-q-b9fcca05d0",
        formato: "bastidor-founder",
        critica: "Há um relato específico (o rapaz da loja de bicicleta, a conversa de duas horas), o que ajuda. Mas a parte que daria substância, 'três perguntas simples', é anunciada e nunca contada, e o fecho ('eu sabia muito e explicava mal') é uma conclusão, não um fato. O caso existe, mas o leitor não leva nada dele.",
        resultado: "Fail",
        borda: true,
      },
      {
        id: "radar-ig-18109003340044032",
        formato: "carrossel",
        critica: "É um post de identificação ('coisas que eu acho muito chique'), que não tenta ensinar nem provar nada. Não traz um caso, e não precisa: o que ele pede do leitor é reconhecer-se na lista.",
        resultado: "Pass",
        borda: true,
      },
    ],
  },
};

/** Os ids dos posts usados como exemplo (saem do conjunto de desenvolvimento e do teste). */
export const IDS_DOS_EXEMPLOS: readonly string[] = [...new Set(Object.values(JUIZES).flatMap((j) => j.exemplos.map((e) => e.id)))];

const BASE = `Você avalia posts de Instagram de pequenos negócios, escritos por IA para o dono postar em seu nome. Você julga UM critério só, e mais nada. A arte não está aqui: só o texto (as lâminas ou as falas, e a legenda). O veredito é binário, Pass ou Fail, sem meio-termo: decida pelo que o texto mostra, comparando com as definições abaixo. Antes de cada veredito escreva a crítica (2 a 4 frases), citando entre aspas trechos do post. Cada post é independente: julgue um por vez.`;

function blocoDeExemplo(e: Exemplo, i: number): string {
  const texto = POSTS_DOS_EXEMPLOS[e.id];
  if (!texto) throw new Error(`Sem texto para o exemplo ${e.id}.`);
  return [`### Exemplo ${i + 1}: ${e.resultado === "Pass" ? "PASS" : "FAIL"}${e.borda ? " (de borda)" : ""}`, `Post (${e.formato}):`, texto.trim(), `Crítica: ${e.critica}`, `Resultado: ${e.resultado}`].join("\n");
}

/** O sistema do juiz: critério, definições e exemplos. Igual para qualquer post (vai com cache). */
export function sistemaDoJuiz(modo: ModoDeJuiz): string {
  const j = JUIZES[modo];
  return [
    BASE,
    `## O critério\nO post passa se ${j.criterio}`,
    `## Definições\nPASS: ${j.pass}\n\nFAIL: ${j.fail}\n\n${j.fora}`,
    `## Exemplos\n${j.exemplos.map(blocoDeExemplo).join("\n\n")}`,
  ].join("\n\n");
}

export interface PostParaJuiz { formato: string; texto: string }

/** O pedido: os posts do lote, na ordem, e a forma da resposta. */
export function pedidoDoJuiz(posts: readonly PostParaJuiz[]): string {
  return [
    "## Os posts",
    ...posts.flatMap((p, i) => [`### Post ${i + 1} (${p.formato})`, p.texto.trim(), ""]),
    `Julgue o critério para cada um dos ${posts.length} posts, um por vez. Para cada post escreva a crítica primeiro e só depois o resultado.`,
    'Responda só com o JSON: {"veredictos": [{"k": 1, "critica": "...", "resultado": "Pass" | "Fail"}, ...]}, um item para cada post.',
  ].join("\n");
}

export const SCHEMA_DO_JUIZ = {
  type: "object",
  properties: {
    veredictos: {
      type: "array",
      items: {
        type: "object",
        properties: { k: { type: "integer" }, critica: { type: "string" }, resultado: { type: "string", enum: ["Pass", "Fail"] } },
        required: ["k", "critica", "resultado"],
        additionalProperties: false,
      },
    },
  },
  required: ["veredictos"],
  additionalProperties: false,
};

export interface VereditoDoPost { critica: string; resultado: Veredito }

/** Lê a resposta do modelo: um veredito por post (k de 1 a n); post sem veredito válido fica null (nunca vira Pass por omissão). */
export function lerVeredictos(json: unknown, n: number): (VereditoDoPost | null)[] {
  const dados = (json as { veredictos?: { k?: unknown; critica?: unknown; resultado?: unknown }[] } | null)?.veredictos;
  const saida: (VereditoDoPost | null)[] = Array.from({ length: n }, () => null);
  if (!Array.isArray(dados)) return saida;
  for (const d of dados) {
    const k = Number(d?.k);
    if (!Number.isInteger(k) || k < 1 || k > n || saida[k - 1]) continue;
    if (d.resultado !== "Pass" && d.resultado !== "Fail") continue;
    saida[k - 1] = { critica: typeof d.critica === "string" ? d.critica.trim() : "", resultado: d.resultado };
  }
  return saida;
}

// ---------- A checagem em código: parede de texto ----------

/** O maior número de palavras numa lâmina (título e texto juntos); null quando o post não tem lâminas (roteiro, imagem única). */
export function maxPalavrasPorLamina(texto: string): number | null {
  const antesDaLegenda = texto.split(/^Legenda\s*$/m)[0] ?? texto;
  const partes = antesDaLegenda.split(/^Lâmina \d+\s*$/m).slice(1);
  if (partes.length === 0) return null;
  return Math.max(...partes.map((p) => p.split(/\s+/).filter(Boolean).length));
}

/** Acima disto, uma lâmina é parede de texto. O corte (40) foi escolhido só no treino, antes de qualquer teste. */
export const LIMITE_PALAVRAS_POR_LAMINA = 40;
export const temParedeDeTexto = (texto: string): boolean => (maxPalavrasPorLamina(texto) ?? 0) > LIMITE_PALAVRAS_POR_LAMINA;

// ---------- Juntar os veredictos ----------

/**
 * Quando o avaliador novo segura o post (para o motor consertar ou para avisar o founder):
 * - qualquer: algum dos três juízes diz Fail;
 * - dois_de_tres: pelo menos dois dizem Fail;
 * - gancho_ou_voz: o do gancho ou o da voz diz Fail;
 * - so_gancho: só o do gancho;
 * - qualquer_ou_parede: qualquer um dos três, ou parede de texto (a checagem em código);
 * - so_voz, so_caso: só o juiz da voz de IA, só o do caso real;
 * - voz_ou_caso: o da voz ou o do caso; voz_ou_caso_ou_parede: e também a parede de texto.
 */
export const REGRAS_DOS_JUIZES = ["qualquer", "dois_de_tres", "gancho_ou_voz", "so_gancho", "qualquer_ou_parede", "so_voz", "so_caso", "voz_ou_caso", "voz_ou_caso_ou_parede"] as const;
/** As regras da segunda volta, só com os dois juízes que continuaram (o do gancho saiu: não separou no desenvolvimento). */
export const REGRAS_DA_VOLTA_2: readonly RegraDosJuizes[] = ["so_voz", "so_caso", "voz_ou_caso", "voz_ou_caso_ou_parede"];
export type RegraDosJuizes = (typeof REGRAS_DOS_JUIZES)[number];

export type VeredictosDoPost = Partial<Record<ModoDeJuiz, Veredito | null>>;

export function seguraPost(regra: RegraDosJuizes, v: VeredictosDoPost, parede = false): boolean {
  const falha = (m: ModoDeJuiz) => v[m] === "Fail";
  const quantas = MODOS_DE_JUIZ.filter(falha).length;
  switch (regra) {
    case "qualquer": return quantas >= 1;
    case "dois_de_tres": return quantas >= 2;
    case "gancho_ou_voz": return falha("gancho") || falha("voz_ia");
    case "so_gancho": return falha("gancho");
    case "qualquer_ou_parede": return quantas >= 1 || parede;
    case "so_voz": return falha("voz_ia");
    case "so_caso": return falha("caso_real");
    case "voz_ou_caso": return falha("voz_ia") || falha("caso_real");
    case "voz_ou_caso_ou_parede": return falha("voz_ia") || falha("caso_real") || parede;
  }
}
