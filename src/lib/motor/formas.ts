// Rodada 15C, Fase 3 (mudança do Bruno, 05/10 à noite): a quinta camada da cadeia, "a beleza que estamos criando agora".
// As formas dos posts que o Bruno elogiou nas avaliações (data/referencias-bruno/formas-aprovadas.json), cada uma com a
// frase dele e exemplos. O estrategista escolhe uma forma por vaga (compatível com o formato e o arquétipo, sem repetir
// no lote) e o escritor segue a estrutura dela; o motor copia a FORMA (estrutura, ritmo, design, tipo de gancho e de
// chamada), nunca o assunto nem as frases do exemplo. As outras quatro camadas (marca, redes dela, virais dos
// concorrentes e do nicho) continuam dando o assunto, a voz e a linguagem.
import dados from "../../../data/referencias-bruno/formas-aprovadas.json";
import { ARQUETIPOS, type Arquetipo } from "@/lib/qualidade/avaliador/tipos";
import { MAX_PALAVRAS_CORPO_LAMINA, TETO_CORPO_DA_FORMA } from "@/lib/qualidade/medidas";
import { notasR19Ligada } from "./notas-r19";
import { ARTE_DA_EMOCAO_NOVA, estruturaDaForma } from "./notas-r19-texto";

export type FormatoDaForma = "carrossel" | "imagem" | "print-tweet";

export interface FormaAprovada {
  id: string;
  nome: string;
  formato: FormatoDaForma[];
  arquetipos: Arquetipo[];
  estrutura: string;
  gancho: string;
  chamada: string;
  design: string;
  cuidados: string;
  exemplos: { cartao: number; nicho: string; frase_do_bruno: string; laminas: string[] }[];
}

const FORMATOS = new Set<FormatoDaForma>(["carrossel", "imagem", "print-tweet"]);
const ehArquetipo = (a: string): a is Arquetipo => (ARQUETIPOS as readonly string[]).includes(a);

export const FORMAS_APROVADAS: readonly FormaAprovada[] = (dados.formas as unknown as FormaAprovada[]).map((f) => ({
  ...f,
  formato: f.formato.filter((x) => FORMATOS.has(x)),
  arquetipos: (f.arquetipos as string[]).filter(ehArquetipo),
  exemplos: f.exemplos ?? [],
}));

export const formaPorId = (id: string | null | undefined) => FORMAS_APROVADAS.find((f) => f.id === id);

/** O formato do motor no vocabulário das formas: imagem única, print e carrossel (o fio é carrossel de tweets). */
export function formatoDaForma(formatoMotor: string | null | undefined, fio = false): FormatoDaForma {
  if (fio) return "carrossel";
  if (formatoMotor === "carrossel") return "carrossel";
  if (formatoMotor === "print_de_tweet" || formatoMotor === "print-tweet") return "print-tweet";
  return "imagem";
}

/** As formas que servem ao formato, as do arquétipo primeiro (na ordem do arquivo). */
export function formasCompativeis(formato: FormatoDaForma, arquetipo?: Arquetipo): FormaAprovada[] {
  const servem = FORMAS_APROVADAS.filter((f) => f.formato.includes(formato));
  return arquetipo ? [...servem.filter((f) => f.arquetipos.includes(arquetipo)), ...servem.filter((f) => !f.arquetipos.includes(arquetipo))] : servem;
}

/**
 * Uma forma por vaga, sem repetir no lote: a preferida (do estrategista) quando serve ao formato e ainda está livre;
 * senão a primeira compatível livre (as do arquétipo da vaga primeiro). As vagas com menos opções escolhem antes; sem
 * nenhuma livre, repete a melhor compatível (lote maior que o número de formas do formato).
 */
export function escolherFormas(vagas: { formato: FormatoDaForma; arquetipo?: Arquetipo; preferida?: string | null }[], recentes: readonly string[] = []): (FormaAprovada | undefined)[] {
  const out: (FormaAprovada | undefined)[] = vagas.map(() => undefined);
  const usadas = new Set<string>();
  // Rodada 19 (alternância): as formas dos últimos posts da marca (o mais novo primeiro) vão para o fim da fila, a que a
  // marca usa há mais tempo antes das outras recentes. Sem recentes, a ordem é a de sempre.
  const idade = (id: string) => recentes.indexOf(id);
  const aoFim = (opcoes: FormaAprovada[]) => (recentes.length ? [...opcoes.filter((f) => idade(f.id) < 0), ...opcoes.filter((f) => idade(f.id) >= 0).sort((a, b) => idade(b.id) - idade(a.id))] : opcoes);
  const ordem = vagas.map((v, i) => ({ v, i, opcoes: aoFim(formasCompativeis(v.formato, v.arquetipo)) })).sort((a, b) => a.opcoes.length - b.opcoes.length || a.i - b.i);
  // As preferidas primeiro (o que o estrategista decidiu manda, quando serve). A preferida que a marca usou nos últimos
  // posts só vale se não houver outra forma livre.
  for (const { v, i, opcoes } of ordem) {
    const pref = opcoes.find((f) => f.id === v.preferida);
    const cede = !!pref && idade(pref.id) >= 0 && opcoes.some((f) => idade(f.id) < 0 && !usadas.has(f.id));
    if (pref && !cede && !usadas.has(pref.id)) {
      out[i] = pref;
      usadas.add(pref.id);
    }
  }
  for (const { i, opcoes } of ordem) {
    if (out[i]) continue;
    out[i] = opcoes.find((f) => !usadas.has(f.id)) ?? opcoes[0];
    if (out[i]) usadas.add(out[i]!.id);
  }
  return out;
}

/** Formas em série: toda lâmina do meio é mais uma cena ou item do leitor (Maestro, depois da prova de pets 3). */
export const FORMAS_EM_SERIE: ReadonlySet<string> = new Set(["cena_do_grupo_meme", "lista_de_identificacao", "emocao_em_serie"]);

/** O que a arte da forma lê do texto (contrato com o Vitral, src/lib/render/formas.ts). */
const COMO_A_ARTE_LE: Record<string, string> = {
  passo_a_passo_com_imagem: 'o título de cada passo começa com "Passo N: " (a arte liga o número grande) e cada passo tem a "cena" dele',
  serie_de_tweets_com_foto: "é carrossel de prints (fio): um tweet por lâmina, com \"cena\" em cada tweet que leva foto",
  lista_de_identificacao: "um item por lâmina: um traço ou uma situação do leitor, que ele marca 'sou eu' (nunca um cuidado ou serviço da marca), curto, cada um com a \"cena\" dele",
  emocao_em_serie: "a mesma abertura em cada lâmina, uma ideia por lâmina, \"cena\" em todas",
  cena_do_grupo_meme: "cada lâmina uma situação do grupo, texto curto em cima e a \"cena\" da situação",
};

/** Rodada 19, Onda 5 (NOTAS_R19=1, T5): a emoção em série deixa de pedir a mesma abertura curta em cada lâmina; as outras formas ficam como estão. */
const comoAArteLe = (id: string) => (id === "emocao_em_serie" && notasR19Ligada() ? ARTE_DA_EMOCAO_NOVA : COMO_A_ARTE_LE[id]);

/**
 * O texto da forma sem os trechos entre aspas (os exemplos que o Maestro citou dos posts reais): a prova de pets copiou
 * "Coisas que eu acho chique" da estrutura da lista para o gancho. A forma vai sem as frases dos exemplos.
 */
export const semExemplos = (t: string) => t.replace(/\s*\([^)]*['"‘“][^)]*\)/g, "").replace(/['"‘“][^'"’”]{3,}['"’”]/g, "…").replace(/\s{2,}/g, " ").trim();

/** O bloco da forma no pedido do escritor (e da reescrita do ciclo). */
/**
 * Rodada 16 (Bruno: "siga as avaliações que já fiz"): de onde vem a graça nos memes que ele aprovou, como princípio (sem
 * frase de exemplo nem nicho). O estrategista e o escritor da forma meme recebem igual.
 */
export const HUMOR_DO_MEME = "o humor do meme vem de um destes dois lugares: (a) a ironia em primeira pessoa do próprio grupo, que ri da própria vida ou do que o mundo faz com ele; ou (b) um terceiro com quem o grupo lida no dia a dia (alguém de fora do público do post, o sistema, a conta), dito para alguém do mesmo grupo; a foto real da cena faz a reação; nunca a segunda pessoa (\"você\") como alvo da piada, nem o cliente que a marca quer atrair";

export function blocoDaForma(f: FormaAprovada): string[] {
  // Sem as frases dos exemplos (a prova de pets copiou o título da forma): só quantas lâminas e o tamanho delas.
  const ex = f.exemplos[0]?.laminas ?? [];
  const exemplo = ex.length ? `${ex.length} lâmina(s) no exemplo, cada uma com cerca de ${Math.round(ex.reduce((s, l) => s + l.split(/\s+/).length, 0) / ex.length)} palavras` : "";
  return [
    `FORMA APROVADA (o Bruno elogiou: copie a forma, nunca o assunto nem as frases do exemplo): ${f.nome}`,
    `- estrutura: ${semExemplos(estruturaDaForma(f))}`,
    `- gancho: ${semExemplos(f.gancho)} (com tensão: o gancho prende pela curiosidade ou pelo sentimento, nunca é só o título da forma)`,
    `- chamada: ${semExemplos(f.chamada)}`,
    `- design: ${f.design}`,
    `- cuidados: ${f.cuidados}`,
    ...(COMO_A_ARTE_LE[f.id] ? [`- para a arte: ${comoAArteLe(f.id)}`] : []),
    ...(f.id === "cena_do_grupo_meme" ? [`- ${HUMOR_DO_MEME}`] : []),
    "- o post fala do leitor e da cena dele (o que ele vive, sente, faz); a marca entra no fim, como a saída para a cena, nunca como folheto dos cuidados ou serviços dela",
    ...(FORMAS_EM_SERIE.has(f.id) ? [
      "- forma em série: cada lâmina do meio é mais uma cena do leitor (nunca caso de cliente nem a marca); a marca entra só na última lâmina, em uma frase, sem virar anúncio; a última lâmina é a marca em uma frase e a chamada, cada uma com até 14 palavras",
      "- em série, os fatos e a memória da marca são fundo do que o grupo vive; nenhum caso de cliente, nome ou resultado de cliente: cada lâmina do meio mostra (uma cena, uma fala, um objeto) e nunca explica",
      // Rodada 16, texto claro (decisão do Bruno): a série em carrossel ganha o testemunho, que dá a prova e explica o
      // termo (o imobiliário perdeu a única história humana com a regra de nenhum caso).
      ...(f.id !== "cena_do_grupo_meme" ? ["- a exceção é a lâmina de testemunho, perto do fim e antes da marca: o caso real da memória do founder que a pauta indicar, na voz de quem conta (o que viu, o que a pessoa disse), dando a prova e explicando o termo; sem caso na memória, não tem testemunho"] : []),
    ] : []),
    `- frases curtas desde o começo: cada frase com até ${TETO_CORPO_DA_FORMA[f.id] ?? MAX_PALAVRAS_CORPO_LAMINA} palavras`,
    ...(exemplo ? [`- como o exemplo se desenha (só a forma): ${exemplo}`] : []),
  ];
}
