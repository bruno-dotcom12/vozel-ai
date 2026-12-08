import { decisoesBrunoR20Ligada, REGRAS_DECISOES_R20 } from "@/lib/motor/decisoes-bruno";
// Rodada 15B: a parte subjetiva do avaliador de 100 pontos, numa chamada ao Claude Sonnet 5.5 separada da que escreveu
// o post. Rodada 15C (Fase 2, aprovada pelo Bruno): a rubrica virou perguntas de sim, não ou não sei, uma por regra
// "modelo" de post da constituição v1 (perguntas.ts), com as âncoras girando (ancoras.ts) e as imagens da peça quando
// houver. As notas por critério saem da média das respostas; "cara de IA" abre o portão voz_ia. O que o código já mede
// vai na mensagem como "já descontado".
import type { PostGerado } from "@/lib/types";
import { blocosDasAncoras } from "./ancoras";
import { blocoDeImagem, chamarAvaliador, MODELO_AVALIADOR, type BlocoAvaliador } from "./chamada";
import { legendaPrincipal, ROTEIRO, textoDoGancho } from "./objetivo";
import { lerResumo, type ResumoCego } from "./fio";
import { notasDasRespostas, PERGUNTAS, perguntasDaForma, perguntasForaDaForma, type OpcoesDaForma, type Pergunta, type Resposta, type RespostaModelo } from "./perguntas";
import { perguntasDasRegras } from "./regras";
import { avaliadorCalibrado } from "./calibracao";
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import { regrasDoItem } from "@/lib/regras-motor/repertorio";
import { notasR19Ligada } from "@/lib/motor/notas-r19";
import { trocar } from "@/lib/motor/notas-r19-texto";
import { formaDoPost, type FormaAprovada } from "@/lib/render/formas";
import { PESOS, type Arquetipo, type Criterio, type Desconto, type EntradaAvaliacao, type ImagemPeca, type Portao } from "./tipos";

export { MODELO_AVALIADOR, ROTEIRO };
/** Todos os critérios da régua passam pelo modelo (pontuação e variação saíram dos pontos na Fase 2). */
export const CRITERIOS_MODELO = Object.keys(PESOS) as Criterio[];
export type NotasModelo = Record<Criterio, { nota: number; motivo: string }>;

// ---------- Rubrica ----------

const NOME_CRITERIO: Record<Criterio, string> = {
  gancho: "Gancho (25 pontos)",
  compartilhavel: "Mandaria para alguém (20 pontos)",
  utilidade: "Salvaria (15 pontos)",
  historia: "História (15 pontos)",
  imagem: "Imagem e design (15 pontos)",
  voz: "Voz (5 pontos)",
  chamada: "Chamada (5 pontos)",
};

const perguntasPorCriterio = () =>
  (Object.keys(PESOS) as Criterio[])
    .map((c) => `### ${NOME_CRITERIO[c]}\n${PERGUNTAS.filter((p) => p.criterio === c).map((p) => `- ${p.id}: ${p.texto}`).join("\n")}`)
    .join("\n\n");

export const RUBRICA = `Você é o avaliador de qualidade de um produto que escreve posts de Instagram (carrossel, post de uma imagem, print de texto e roteiro de vídeo) para pequenos negócios brasileiros. Você não escreveu o post. Julgue como o Bruno, o dono do produto: o post tem chance real de viralizar, de ser mandado para alguém, de ser salvo e de construir a autoridade da marca? A voz que ele quer: qualquer brasileiro lê e entende de primeira, e ainda assim o texto provoca.

Leia como quem rola o feed: primeiro só a capa (ou a primeira fala), depois o resto uma vez, a legenda por último e com pouco peso. Quando houver imagens, olhe a arte como ela aparece no celular: letra, imagem, grifo, quanto texto cabe em cada lâmina.

Responda cada pergunta abaixo com "sim", "nao" ou "nao_sei". Use "nao_sei" quando a peça não dá para saber (por exemplo, não há legenda nem texto além da imagem, ou o post não ensina em passos). Na dúvida entre sim e não, pense no que o Bruno diria rolando o feed: ele é duro, e "mais ou menos" é "nao". Para cada resposta ruim (um "nao", ou o "sim" das perguntas V1, V5 e H12), escreva em "motivo" uma frase específica sobre a peça. No "sim" de V1 e V5, cite entre aspas a frase exata do post que tem a marca de IA; no "sim" de H12, a frase exata que ri do cliente; sem frase para citar, a resposta é "nao". No "nao" de K1, K2, K4 e K5, cite entre aspas a frase exata do post onde o leitor se perde, que abre o outro caminho, que salta da lâmina anterior ou em que alguém age sem o papel dito. Nas outras, diga qual lâmina, qual frase e o que faria a resposta virar, sem reescrever o post. Se der exemplo de como ficaria, use só fatos, nomes e números que já estão na peça: nunca invente número, valor ou caso. Para as respostas boas, "motivo" fica vazio.

As regras mecânicas (contagem de palavras, travessão, ponto final, exclamação, jargão de uma lista, número sem origem, arquétipo repetido) já foram medidas em código e vêm na mensagem como "já descontado": não responda pior por causa delas.

O que o Bruno disse em 05/10, para guiar as respostas:
- Gancho: os ganchos que ele elogia «atacam um sentimento» de muita gente, pegam o emocional e dão curiosidade para arrastar para o lado. Título, slogan e frase de folheto não param ninguém. A frase de efeito solta vale pouco: ele a quer abrindo ou fechando uma história.
- Mandaria para alguém: ele postaria o que «ataca muita gente no mesmo cenário». O cenário do grupo vem antes do personagem: o leitor manda para o colega que vive a mesma cena. Personagem que só é de uma história (o leitor não se vê nele) não faz ninguém mandar. Humor de nicho também vai longe, desde que sirva à marca.
- Salvaria: passo a passo com imagem é o que ele mais aponta como «alta taxa de salvamento», quando cada passo entrega a coisa pronta (a frase, o número, o lugar), não um conselho.
- História: história boa «com poucas frases»; ele reprova «muito texto» e «sem história».
- Imagem: ele reprova carrossel sem imagem e imagem que não tem a ver com o texto. Gosta de foto atrás do texto (visível, sem véu forte), de várias imagens com uma frase no meio e de fonte com personalidade. Pede menos texto e letra maior.
- Voz: «texto com muita cara de inteligência artificial» e «texto não humanizado» derrubam o post, mesmo bem escrito. As marcas de IA que ele aponta: o texto se anuncia ("a história de...", "eu mostro..."), rótulos e esqueleto de aula, tudo explicado como relatório (idade, mês, tempo, tudo dito), e nenhuma fala de gente. O que ele aprova tem diálogo, citação, exagero, ironia, e deixa o leitor completar.
- Texto: capa com até umas 12 palavras; pouco texto por lâmina e letra grande (o tamanho da lâmina mudou em 06/10, abaixo).
- Post que viraliza só pela fama de quem posta não conta como mérito: julgue o post.

O que o Bruno disse em 06/10 (vale sobre 05/10 quando os dois se contradizem):
- História até o fim: ele reprova a história que corre rápido e deixa o leitor sem saber por que aquilo aconteceu. Pouco texto por lâmina, mas a causa, a virada e o que o leitor faz estão lá; mais detalhe e ganchos ao longo, não menos.
- Chamada: a última lâmina chama para o que a marca vende, ligada à cena. Perguntar ao leitor algo da cena sem convidar para o produto, ou o direct genérico, é chamada ruim.
- Humor: «meme tem que tomar cuidado para o contexto da marca». O humor ri da situação, do sistema ou de um terceiro, nunca do cliente que a marca quer atrair.
- Imagem: ele pede «imagens mais reais tb com pessoas» e uma capa com alguém. Gente na foto, com rosto natural (de lado, em movimento, parcial), conta a favor; o que derruba é a cara posada de IA e a foto que não mostra a cena da lâmina.
- Letra: a mesma família de letra do começo ao fim, grande o bastante para ler no celular.

O que o Bruno disse em 06/10 sobre o texto, lendo 8 posts sem imagem (vale sobre o que veio antes):
- Clareza antes de brevidade. Ele reprovou 5 de 8 por «a pessoa fica confusa ao ler para saber o que está acontecendo», «difícil leitura, não entendi a dor nem a problemática» e «decide um caminho e aprofunde nele». Quem nunca ouviu falar da marca tem de entender de primeira o que aconteceu, com quem e por quê: a pessoa apresentada antes de agir, quem conta dizendo quem é, o número com o que ele mede, a palavra do ramo explicada na primeira vez com as palavras de quem lê, uma história e uma causa só.
- Texto: frase completa sempre, até 15 palavras por lâmina contando título e texto, e mais lâminas quando precisar; a lâmina da causa até cerca de 20; o post inteiro perto de 70 a 120 palavras nas lâminas. Frase sem verbo, lista no lugar de frase, frase cortada no meio e título que é o nome da parte da história ("Por que...", "O que eu faço...") são defeito, não estilo.
- Dor: ele aprovou quando a dor é dita por dentro e pediu mais «validação de dor»: o que a pessoa pensa naquela hora, nas palavras dela, e o que ela perde.

O que o Bruno disse em 06/10, vendo a amostra com imagem e arte (vale sobre o que veio antes):
- Fluidez: «as frases não estão se coligando», «não faz a pessoa ficar», «falta fluidez entre as lâminas». Cada lâmina continua a anterior: o sujeito retomado, a ligação de quem conta a um amigo, cadência simples, uma ação por frase. A lâmina que repete a anterior, volta no tempo ou pula um passo faz o leitor parar.
- Quem é quem: todo personagem entra pelo papel e pela ação, direto, para o leitor saber o que está acontecendo; nome próprio só junto do papel; quem conta não abre a frase com "eu": a ação é dita pelo papel. O termo do ramo vem explicado logo depois de quem o usa.
- Uma história de cada vez: a segunda causa ou o segundo assunto fica para outro post.
- Gancho direto: quem não conhece a marca entende na capa o que aconteceu e com quem, sem precisar perguntar quem fez ou por quê.
- Voz nas lâminas de ação: a ação dita como gente conta, com o porquê e o sentimento, e não como relatório de procedimento.
- Arte: capa sempre com foto atrás do gancho; fonte com personalidade, nunca simples demais; a mesma família do começo ao fim e uma frase nunca em duas fontes.

## Perguntas

${perguntasPorCriterio()}

## Resumo cego

Antes das perguntas, preencha "resumo" lendo só as lâminas (ou as falas), sem a legenda e sem supor o que a marca quis dizer: em "quem", a pessoa ou o grupo de quem o post fala; em "frase", uma frase com quem, o que aconteceu e por quê; em "causas", cada motivo diferente que as lâminas dão para o que aconteceu, um por item (a mesma causa dita duas vezes conta uma; sem causa, lista vazia). Se as lâminas não deixam saber quem é ou por que aconteceu, diga isso na frase.

Responda só com o JSON pedido: o resumo e uma resposta para cada pergunta, na ordem.`;

/** Rodada 16 (texto claro): o resumo cego vem antes das respostas, para o modelo ler o fio antes de julgar. */
export const SCHEMA_RESPOSTAS = {
  type: "object",
  properties: {
    resumo: {
      type: "object",
      properties: { quem: { type: "string" }, frase: { type: "string" }, causas: { type: "array", items: { type: "string" } } },
      required: ["quem", "frase", "causas"],
      additionalProperties: false,
    },
    respostas: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string", enum: PERGUNTAS.map((p) => p.id) }, r: { type: "string", enum: ["sim", "nao", "nao_sei"] }, motivo: { type: "string" } },
        required: ["id", "r", "motivo"],
        additionalProperties: false,
      },
    },
  },
  required: ["resumo", "respostas"],
  additionalProperties: false,
};

/**
 * O schema com as perguntas das regras do motor (Rodada 17): o mesmo, com os ids RM- a mais. Sem elas, devolve o próprio
 * SCHEMA_RESPOSTAS (a chamada fica igual à de sempre).
 */
export function schemaDasRespostas(regrasDoMotor: readonly Pergunta[]): typeof SCHEMA_RESPOSTAS {
  if (!regrasDoMotor.length) return SCHEMA_RESPOSTAS;
  return {
    ...SCHEMA_RESPOSTAS,
    properties: {
      ...SCHEMA_RESPOSTAS.properties,
      respostas: {
        ...SCHEMA_RESPOSTAS.properties.respostas,
        items: {
          ...SCHEMA_RESPOSTAS.properties.respostas.items,
          properties: { ...SCHEMA_RESPOSTAS.properties.respostas.items.properties, id: { type: "string", enum: [...PERGUNTAS.map((p) => p.id), ...regrasDoMotor.map((p) => p.id)] } },
        },
      },
    },
  };
}

const SCHEMA_GANCHOS = {
  type: "object",
  properties: {
    ganchos: {
      type: "array",
      items: {
        type: "object",
        properties: { i: { type: "integer" }, nota: { type: "integer" }, motivo: { type: "string" }, ri_do_cliente: { type: "boolean" } },
        required: ["i", "nota", "motivo", "ri_do_cliente"],
        additionalProperties: false,
      },
    },
  },
  required: ["ganchos"],
  additionalProperties: false,
};

/**
 * Rodada 19, Onda 5 (NOTAS_R19=1, T2): o gancho que se entende sozinho e só afirma o que as fontes contam. A primeira pergunta é a do juiz às cegas
 * (J3, da Prisma); a segunda é a fidelidade aplicada ao gancho, antes de ele ser escolhido (depois da escolha já não há conserto).
 */
const PERGUNTAS_DOS_GANCHOS_R19 =
  'Duas perguntas a mais por gancho, lendo as FONTES da marca acima: "entende_de_primeira": Dá para entender de primeira, sem conhecer o ramo? Responda false se uma pessoa de fora precisa reler, se há palavra do ramo que o gancho não explica ou se a cena fica pela metade; "alem_das_fontes": o gancho afirma desfecho, tempo, número ou detalhe do caso que as fontes não trazem? Responda true se afirma (sem fontes acima, responda false).';
const CORTE_DAS_FONTES_DOS_GANCHOS = 7000;

function pedidoDosGanchosR19(pedido: string, fontes: readonly (string | null | undefined)[]): string {
  const texto = fontes.filter((f): f is string => !!f?.trim()).join("\n").slice(0, CORTE_DAS_FONTES_DOS_GANCHOS).trim();
  const bloco = texto ? `## Fontes da marca (o que ela contou ao sistema; o gancho só pode afirmar o que está aqui)\n${texto}\n\n` : "";
  const comFontes = trocar(pedido, "## Ganchos candidatos para a primeira tela do mesmo post", `${bloco}## Ganchos candidatos para a primeira tela do mesmo post`);
  return trocar(
    comFontes,
    'Responda com o JSON: {"ganchos": [{"i": 1, "nota": 0-10, "motivo": "uma frase", "ri_do_cliente": false}, ...]}',
    `${PERGUNTAS_DOS_GANCHOS_R19} Responda com o JSON: {"ganchos": [{"i": 1, "nota": 0-10, "motivo": "uma frase", "ri_do_cliente": false, "entende_de_primeira": true, "alem_das_fontes": false}, ...]}`,
  );
}

const ITEM_DOS_GANCHOS = SCHEMA_GANCHOS.properties.ganchos.items;
const SCHEMA_GANCHOS_R19 = {
  ...SCHEMA_GANCHOS,
  properties: {
    ganchos: {
      ...SCHEMA_GANCHOS.properties.ganchos,
      items: {
        ...ITEM_DOS_GANCHOS,
        properties: { ...ITEM_DOS_GANCHOS.properties, entende_de_primeira: { type: "boolean" }, alem_das_fontes: { type: "boolean" } },
        required: [...ITEM_DOS_GANCHOS.required, "entende_de_primeira", "alem_das_fontes"],
      },
    },
  },
};

// ---------- A peça em texto ----------

const NOME_ARQUETIPO: Record<Arquetipo, string> = { cena_do_grupo: "cena do grupo", historia: "história", numero: "número", erro_comum: "erro comum", confronto: "confronto" };

function tipoDaPeca(post: PostGerado): string {
  if (post.padrao_inspirador === ROTEIRO) return "roteiro de vídeo curto (cada item é uma fala; o que aparece escrito na tela vem em [tela])";
  if (post.formato === "print-tweet") return "print de texto (um post de rede social com foto e nome de quem escreve)";
  if (post.slides.length === 1) return "post único";
  return `carrossel de ${post.slides.length} lâminas`;
}

function naArte(v: PostGerado["slides"][number]["visual"]): string {
  if (!v) return "";
  if (v.tipo === "numero") return `[na arte, número grande: ${v.destaque}${v.legenda ? `, ${v.legenda}` : ""}]`;
  if (v.tipo === "checklist") return `[na arte, lista: ${v.itens.join("; ")}]`;
  if (v.tipo === "grifo") return `[na arte, grifado: ${v.trecho}]`;
  if (v.tipo === "comparacao") return `[na arte, antes: ${v.antes} | depois: ${v.depois}]`;
  if (v.tipo === "passo") return `[na arte, passo ${v.numero}]`;
  if (v.tipo === "foto") return `[na arte, foto real do negócio${v.grifo ? `, grifado: ${v.grifo}` : ""}]`;
  return "";
}

/** O que a imagem de cada lâmina mostra, a partir do que o post traz (cena da lâmina, foto real, direção da capa). */
function imagemDaLamina(post: PostGerado, i: number): string {
  const s = post.slides[i];
  // A continuação (divisor) mostra a mesma imagem da lâmina de origem.
  if (s.continua) {
    let j = i;
    while (j > 0 && post.slides[j].continua) j--;
    return `a mesma da lâmina ${j + 1}`;
  }
  if (s.cena) return s.cena;
  if (s.visual?.tipo === "foto") return "foto real enviada pelo negócio";
  if (i === 0 && post.midia_id) return "foto real enviada pelo negócio";
  if (i === 0 && post.direcao_capa?.cena) return `${post.direcao_capa.estilo === "fotografia" ? "foto" : post.direcao_capa.estilo}: ${post.direcao_capa.cena}`;
  // Carrossel de foto: a arte gera a foto das lâminas do meio pela frase (imagem/dna.ts, planoSemDna); a chamada final não.
  const foto = post.estilo_visual === "foto_ia_realista" || post.estilo_visual === "foto_real";
  if (foto && i > 0 && i < post.slides.length - 1) return "foto gerada pela frase desta lâmina (sem descrição)";
  return "sem imagem (só texto)";
}

export function pecaEmTexto(post: PostGerado): string {
  const roteiro = post.padrao_inspirador === ROTEIRO;
  const l: string[] = [`Tipo: ${tipoDaPeca(post)}${post.estilo_visual ? `; estilo visual declarado: ${post.estilo_visual}` : ""}`, `Primeira tela: ${textoDoGancho(post)}`, roteiro ? "Falas:" : "Lâminas:"];
  for (const [i, s] of post.slides.entries()) {
    // Rodada 16 (opção A): a continuação aparece sem o título; o avaliador lê como ela aparece.
    const partes = roteiro ? [s.texto, s.titulo ? `[tela: ${s.titulo}]` : ""] : s.continua && (s.texto ?? "").trim() ? [`(continua a lâmina anterior) ${s.texto}`, naArte(s.visual)] : [s.titulo, s.texto, naArte(s.visual)];
    l.push(`  ${i + 1}. ${partes.filter(Boolean).join("\n     ")}`);
    if (!roteiro) l.push(`     [imagem: ${imagemDaLamina(post, i)}]`);
  }
  const legenda = legendaPrincipal(post);
  if (legenda) l.push(`Legenda:\n${legenda}`);
  return l.join("\n");
}

function sobreAMarca(post: PostGerado | null, e: EntradaAvaliacao): string {
  return [
    `Nicho: ${e.nicho}`,
    `Objetivo da marca: ${e.objetivo ?? "não informado (padrão: visualização, depois salvar e compartilhar, depois autoridade)"}`,
    `Regionalismo configurado: ${e.regionalismo ?? "nenhum (voz neutra)"}`,
    ...(post ? [`Arquétipo do post: ${post.arquetipo ? NOME_ARQUETIPO[post.arquetipo] : "não informado"}`] : []),
  ].join("\n");
}

// ---------- As chamadas ----------

/** Rodadas de âncoras usadas em produção: poucas, para o cache das âncoras servir a vários posts. */
export const RODADAS_PRODUCAO = 4;
/** A rodada de âncoras de uma peça em produção: estável para o mesmo id, variando entre peças. */
export function rotacaoPadrao(id: string): number {
  let h = 0;
  for (const c of id ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % RODADAS_PRODUCAO;
}

const frase = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
const nota10 = (v: unknown) => Math.max(0, Math.min(10, Math.round(Number(v) || 0)));

function lerRespostas(j: unknown, regrasDoMotor: readonly Pergunta[] = []): RespostaModelo[] {
  const itens = ((j as { respostas?: { id?: unknown; r?: unknown; motivo?: unknown }[] })?.respostas ?? []);
  if (!Array.isArray(itens) || !itens.length) throw new Error("O avaliador não devolveu as respostas.");
  const ok = new Set([...PERGUNTAS, ...regrasDoMotor].map((p) => p.id));
  return itens
    .filter((x) => typeof x.id === "string" && ok.has(x.id))
    .map((x) => ({ id: x.id as string, r: (x.r === "sim" || x.r === "nao" ? x.r : "nao_sei") as Resposta, motivo: frase(x.motivo) }));
}

/**
 * A forma aprovada do post na mensagem: as perguntas que mudam para ela (mesmo id, texto da forma) e as que não se
 * respondem. A rubrica do sistema (com cache) não muda. Sem forma, nada.
 */
export function blocoDaForma(forma: FormaAprovada | null | undefined, op: OpcoesDaForma = {}): string {
  if (!forma) return "";
  const original = new Map(PERGUNTAS.map((p) => [p.id, p.texto]));
  const ps = perguntasDaForma(forma, op);
  const trocadas = ps.filter((p) => original.get(p.id) !== p.texto).map((p) => `- ${p.id}: ${p.texto}`);
  const semResposta = new Set(perguntasForaDaForma(forma, op));
  const fora = [
    semResposta.has("G4") ? "\nNão responda G4 e G5: nesta forma a graça ou o impacto vêm de uma vez, na primeira tela." : "",
    // Rodada 16 (prova de texto): a cena do grupo em imagem única é a própria cena; a causa e a saída podem ficar na legenda.
    semResposta.has("H11") ? "\nNão responda H11 nem K3: nesta forma, em imagem única, a peça é a própria cena e não há lâmina para a causa, para o que fazer nem para a dor dita por dentro. A chamada, o que salvar e o humor seguem valendo." : "",
    semResposta.has("K4") ? "\nNão responda K4: a peça tem uma lâmina só, sem anterior para continuar." : "",
  ].join("");
  return `## A forma deste post: ${forma.replace(/_/g, " ")}\nÉ uma forma que o Bruno aprovou. Julgue a peça dentro dela.${trocadas.length ? ` Para esta peça, estas perguntas substituem as de mesmo id:\n${trocadas.join("\n")}` : ""}${fora}`;
}

/**
 * As perguntas das regras do motor que o Bruno aprovou (Rodada 17), na mensagem e não na rubrica do sistema (que fica em
 * cache e não muda). Sem regra, nada.
 */
export function blocoDasRegras(regrasDoMotor: readonly Pergunta[]): string {
  if (!regrasDoMotor.length) return "";
  const linhas = regrasDoMotor.map((p) => `- ${p.id} (${NOME_CRITERIO[p.criterio].replace(/ \(.*$/, "")}): ${p.texto}${p.ruim_se_sim ? " (aqui o sim é o defeito: se for sim, cite entre aspas a frase do post)" : ""}`);
  return `## Perguntas das regras que o Bruno aprovou\nVêm de regras gerais que ele aprovou ao ler posts. Responda cada uma como as outras (sim, nao ou nao_sei, com motivo específico quando a resposta for ruim); nao_sei quando a pergunta não se aplica a esta peça.\n${linhas.join("\n")}`;
}

/** O formato da peça para o alcance das regras: o de `Formato` em lib/types, ou "roteiro" (o roteiro vira post de carrossel só na régua). */
export const formatoDaPeca = (post: PostGerado): string => (post.padrao_inspirador === ROTEIRO ? "roteiro" : post.formato);

/** Uma peça para o avaliador: o texto (pode faltar, na mídia do radar) e as imagens (podem faltar, no post sem arte). */
export interface PecaAvaliada {
  texto?: string;
  imagens?: ImagemPeca[];
  /** A forma aprovada que o post segue (`post.forma`), para as perguntas da forma. */
  forma?: FormaAprovada | null;
  /** Rodada 16: a peça tem uma lâmina só (a cena do grupo em imagem única não responde H11). */
  imagemUnica?: boolean;
  /** Cabeçalho sobre a marca e o post (nicho, objetivo, arquétipo). */
  contexto?: string;
  /** Rodada 17: as regras do motor (só as ligadas valem) e o formato da peça, para o alcance delas. */
  regras?: readonly RegraMotor[];
  formato?: string;
}

export interface OpcoesAvaliacao {
  /** A rodada de âncoras (quem chama gira). */
  rotacao?: number;
  /** Ids que nunca entram como âncora (as peças do teste congelado). */
  excluir?: string[];
  imagemDaReferencia?: (id: string) => ImagemPeca | null;
  /** Rodada 18: a calibração do portão texto_confuso. Sem ela, vale a chave AVALIADOR_CALIBRADO (calibracao.ts). */
  calibrado?: boolean;
}

/** As respostas do modelo para a peça, as notas de 0 a 10 por critério e o portão de voz. */
export async function avaliarPeca(
  peca: PecaAvaliada,
  jaDescontado: Desconto[] = [],
  op: OpcoesAvaliacao = {},
): Promise<{ respostas: RespostaModelo[]; notas: NotasModelo; portao: Portao[]; dolares: number; resumo?: ResumoCego }> {
  const fixos = blocosDasAncoras(op.rotacao ?? 0, { excluir: op.excluir, imagemDaReferencia: op.imagemDaReferencia });
  const imgs = peca.imagens ?? [];
  const descontados = jaDescontado.length ? jaDescontado.map((d) => `- ${d.criterio}: ${d.motivo}`).join("\n") : "- nada";
  const daForma: OpcoesDaForma = { imagemUnica: !!peca.imagemUnica };
  const forma = blocoDaForma(peca.forma, daForma);
  const regrasDoMotor = perguntasDasRegras(peca.regras, peca.formato);
  const daRegra = blocoDasRegras(regrasDoMotor);
  const blocos: BlocoAvaliador[] = [
    { type: "text", text: `${peca.contexto ? `## A marca\n${peca.contexto}\n\n` : ""}${forma ? `${forma}\n\n` : ""}${daRegra ? `${daRegra}\n\n` : ""}## A peça${imgs.length ? ` (${imgs.length} imagem(ns) a seguir, a primeira é a capa)` : ""}\n${peca.texto ?? "(só as imagens)"}` },
    ...imgs.map(blocoDeImagem),
    { type: "text", text: `## Já descontado pelo código (não responda pior por isso)\n${descontados}\n\nResponda com o JSON: {"resumo": {"quem": "", "frase": "", "causas": []}, "respostas": [{"id": "G2", "r": "sim" | "nao" | "nao_sei", "motivo": "uma frase ou vazio"}, ...]}, uma resposta para cada pergunta${daRegra ? ", inclusive as das regras aprovadas (ids RM-)" : ""}.` },
  ];
  const { json, dolares } = await chamarAvaliador(rubricaDoAvaliador(), fixos, blocos, schemaDasRespostas(regrasDoMotor), "avaliador-post");
  const respostas = lerRespostas(json, regrasDoMotor);
  const { notas, portao } = notasDasRespostas(respostas, peca.forma, peca.texto, daForma, regrasDoMotor, (op.calibrado ?? avaliadorCalibrado()) ? "quatro_de_cinco" : "producao");
  const resumo = lerResumo(json);
  return { respostas, notas, portao, dolares, ...(resumo ? { resumo } : {}) };
}

/** A peça do post do motor: o texto montado (lâminas, imagem de cada uma, legenda), as imagens, a forma e o desenho. */
export function pecaDoPost(post: PostGerado, e: EntradaAvaliacao): PecaAvaliada {
  return { texto: pecaEmTexto(post), imagens: e.imagens, contexto: sobreAMarca(post, e), forma: formaDoPost(post as { forma?: unknown }), imagemUnica: post.formato === "imagem-unica" || (post.slides?.length ?? 0) <= 1, regras: regrasDoItem(e.regras, post.regras_usadas), formato: formatoDaPeca(post) };
}

/** O post do motor: o texto montado (lâminas, imagem de cada uma, legenda) e as imagens, quando `e.imagens` traz. */
export async function avaliarSubjetivo(post: PostGerado, e: EntradaAvaliacao, jaDescontado: Desconto[], op: OpcoesAvaliacao = {}) {
  return avaliarPeca(pecaDoPost(post, e), jaDescontado, { ...op, rotacao: op.rotacao ?? rotacaoPadrao(post.id) });
}

/** Os ganchos candidatos de uma vez (uma chamada): nota de 0 a 10 de tensão e virada, com o motivo. */
export async function avaliarGanchosSubjetivo(
  ganchos: { texto: string; arquetipo: Arquetipo; formato?: "capa" | "print" }[],
  e: EntradaAvaliacao,
): Promise<{ notas: { nota: number; motivo: string; ri_do_cliente?: boolean; entende_de_primeira?: boolean; alem_das_fontes?: boolean }[]; dolares: number }> {
  const lista = ganchos.map((g, i) => `${i + 1}. [${NOME_ARQUETIPO[g.arquetipo]}${g.formato === "print" ? ", primeiro tweet de print" : ", capa"}] ${g.texto}`).join("\n");
  const pedido = `## A marca\n${sobreAMarca(null, e)}\n\n## Ganchos candidatos para a primeira tela do mesmo post\n${lista}\n\nAqui não responda as perguntas: dê a cada gancho uma nota de 0 a 10 só pelo critério Gancho (G2, G5, G6: tensão, curiosidade e dor na pele). Contagem de palavras, algo concreto nas 7 primeiras e palavra repetida já são medidos em código. Em "ri_do_cliente", a pergunta H12 para o gancho (Rodada 16): lido pelo cliente que a marca quer atrair, a piada lhe atribui um defeito de caráter (fingido, ignorante, preguiçoso, ridículo), mesmo com carinho, ou faz o próprio leitor ("você") enganar, se fazer de esperto ou de bobo? Mostrar com carinho uma dificuldade que o grupo vive é "false"; sem humor, "false". Responda com o JSON: {"ganchos": [{"i": 1, "nota": 0-10, "motivo": "uma frase", "ri_do_cliente": false}, ...]}, um item para cada gancho, na ordem.`;
  // Rodada 19, Onda 5 (NOTAS_R19=1, T2): o avaliador lê as fontes da marca e responde duas perguntas a mais por gancho.
  const notasR19 = notasR19Ligada();
  const { json, dolares } = await chamarAvaliador(rubricaDoAvaliador(), [], [{ type: "text", text: notasR19 ? pedidoDosGanchosR19(pedido, e.fontes) : pedido }], notasR19 ? SCHEMA_GANCHOS_R19 : SCHEMA_GANCHOS, "avaliador-ganchos");
  const itens = ((json as { ganchos?: { i?: unknown; nota?: unknown; motivo?: unknown }[] })?.ganchos ?? []);
  const notas = ganchos.map((_, i) => {
    const x = itens.find((y) => Number(y.i) === i + 1) ?? itens[i];
    if (!x) throw new Error("O avaliador não devolveu nota para todos os ganchos.");
    const extra = x as { ri_do_cliente?: unknown; entende_de_primeira?: unknown; alem_das_fontes?: unknown };
    return {
      nota: nota10(x.nota),
      motivo: frase(x.motivo),
      ...(extra.ri_do_cliente === true ? { ri_do_cliente: true } : {}),
      ...(notasR19 && typeof extra.entende_de_primeira === "boolean" ? { entende_de_primeira: extra.entende_de_primeira } : {}),
      ...(notasR19 && typeof extra.alem_das_fontes === "boolean" ? { alem_das_fontes: extra.alem_das_fontes } : {}),
    };
  });
  return { notas, dolares };
}

export function rubricaDoAvaliador(): string {
 if (!decisoesBrunoR20Ligada()) return RUBRICA;
 return `${RUBRICA}\n\nDECISÕES DE 09/10 (substituem réguas numéricas e técnicas obrigatórias conflitantes):\n${REGRAS_DECISOES_R20}\nNão desconte nem abra portão por quantidade de palavras. Julgue clareza, fluidez e leitura da composição real.`;
}
