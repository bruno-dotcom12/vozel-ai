// Rodada 15C, Fase 2 (Ocre): o viral do radar serve de referência para o motor? Regras R1 a R6 da constituição do gosto
// v1 (data/referencias-bruno/03-constituicao-do-gosto-v1.md, seção "Radar"), com o recorte das frases do Bruno
// (fase1/frases-a-fundo.md, seções 8 e 9). Estas regras não julgam o post do motor: decidem se um viral entra como modelo.
// - R1: viraliza pela pessoa, sem design nem história. Na prática: evento da vida pessoal de quem já tem público
//   (casamento, aniversário, luto, prêmio, despedida) ou post apoiado em nome de celebridade. O perfil de pessoa
//   conhecida com conteúdo que se sustenta continua valendo.
// - R2: assunto temporário, a notícia operacional que só serve a quem está naquela situação agora (prazo, regra nova,
//   greve, eleição). Sai o texto; o design pode servir. Novidade que espanta qualquer um, ou contada pela história do
//   autor, fica.
// - R3: história pessoal dos próprios criadores, sem design (só o modelo julga). R4: cara de IA (o modelo, por ora só
//   como aviso: medido, ele marcou posts que o Bruno aprovou).
// - R5: a referência vale por dimensão (texto e estrutura de um lado, design do outro): `serve.texto` e `serve.design`.
// - R6: o que o viral exige (DNA `exige`) e a marca não tem: já é conferido na escolha (origem.ts, faltasDoViral); aqui
//   só fica registrado.
// Código sinaliza; o modelo confirma. A pergunta ao modelo vai dentro da leitura do DNA (dna.ts), que já vê todas as
// lâminas e fica guardada por viral: nenhuma chamada a mais. Sem resposta do modelo, só o sinal forte do código decide.
import { semAcento } from "@/lib/brand/nome";

// ---------- Sinais em código ----------

/** O que o código lê de um viral (radar, DNA e, no acervo, a ficha da conta). */
export interface EntradaReferencia {
  formato?: string | null;
  multiplo?: number | null;
  legenda?: string | null;
  /** O texto visível de cada lâmina (DNA `texto_visivel`, receita ou a leitura das lâminas). */
  textosDaArte?: (string | null | undefined)[];
  /** Quem aparece nas imagens, por lâmina (DNA `imagem.quem`: "criador", "famoso", "cliente"...). */
  quemNaImagem?: (string | null | undefined)[];
  /** O tipo de conta, quando se sabe (ficha do acervo: "founder_pessoal", "midia_noticia"...). */
  tipoDeConta?: string | null;
  /** O que o DNA diz que o viral exige (R6). */
  exige?: readonly string[] | null;
}

export interface SinaisReferencia {
  /** O evento da vida pessoal achado (R1, sinal forte), ou null. */
  evento_pessoal: string | null;
  /** Pessoa conhecida nas imagens (DNA) ou dita na legenda (R1, sinal fraco). */
  celebridade: boolean;
  /** A arte quase sem texto (até MAX_PALAVRAS_SEM_DESIGN palavras), fora do vídeo (R1, sinal fraco). */
  arte_sem_texto: boolean;
  /** Perfil pessoal: conta de founder ou o criador nas imagens (R1, sinal fraco). */
  perfil_pessoal: boolean;
  /** Múltiplo alto para o perfil (R1, sinal fraco). */
  multiplo_alto: boolean;
  /** A marca de notícia operacional com prazo achada (R2), ou null. */
  noticia_com_prazo: string | null;
  /** O que o viral exige da marca (R6). */
  insumo: string[];
}

/** Arte com até isto de palavras não tem texto de que se aprenda. */
export const MAX_PALAVRAS_SEM_DESIGN = 6;
/** Múltiplo a partir do qual o post pode estar vivendo da pessoa e não do conteúdo. */
export const MULTIPLO_ALTO = 10;

const normal = (s: string) => semAcento(s).toLowerCase();
const PRIMEIRA_PESSOA = /\b(eu|meu|minha|meus|minhas|me|mim|comigo|nos|nosso|nossa|nossos|nossas|a gente)\b/;

/**
 * Eventos da vida pessoal. `sempre`: valem em qualquer pessoa do discurso (o casamento de um casal, o luto de alguém);
 * os outros só quando quem posta fala de si (primeira pessoa ou conta pessoal): "84 prêmios do design brasileiro" é
 * notícia, "fui reconhecido no prêmio" é evento pessoal.
 */
const EVENTOS: { evento: string; re: RegExp; sempre?: boolean }[] = [
  { evento: "luto", re: /\b(faleceu|falecimento|luto|descanse em paz|nossos (profundos )?sentimentos|deixou este mundo|in memoriam|completaria \d+ anos)\b|\b(19|20)\d\d\s*[-–]\s*(19|20)\d\d\b/, sempre: true },
  { evento: "casamento", re: /\b(casamento|casei|casou|noivado|noivos|disse(ram)? (o )?["“]?sim|lua de mel|cerimonia de casamento)\b/, sempre: true },
  // "Parabéns" sozinho também é para um time ou um cliente: só conta dito a alguém da família ou ao amor.
  { evento: "aniversário", re: /\b(aniversario|feliz dia d[aoe]s?|anos de vida)\b|\bparabens\b[^.!?\n]{0,30}\b(amor|mae|pai|filh[oa]s?|esposa|marido|irm[aã]o?s?|vo|vida)\b/ },
  { evento: "prêmio", re: /\b(premio|trofeu|premiad[oa]|homenagead[oa]|fui reconhecid[oa]|ser reconhecid[oa])\b/ },
  { evento: "despedida", re: /\b(despedida|me despeco|novo capitulo|capitulo em pausa|novo desafio profissional|fim de um ciclo|obrigad[ao],? (escola|mocidade|equipe|time))\b/ },
  { evento: "viagem ou festa com amigos", re: /\b(viagem|final de semana|fim de semana|ferias|show|festival)\b[^.!?]{0,80}\b(amig[oa]s|parceir[oa]|familia|galera)\b/ },
];

/**
 * Notícia operacional com prazo: ato de governo ou de órgão, prazo, greve, eleição, regra nova. Princípio geral (vale
 * para qualquer nicho), nunca o assunto de um caso.
 */
const PRAZO: { marca: string; re: RegExp }[] = [
  { marca: "ato oficial", re: /\b(resolucao|portaria|decreto|instrucao normativa|medida provisoria|diario oficial|lei n|lei complementar|dou extra)\b/ },
  // Prazo só com data junto (mês, ano ou dia): "por 30 dias" e "antes que seja tarde" não são aviso com prazo.
  { marca: "prazo", re: /\b(prazos?|vencimento|vence|ate o dia|prorroga\w*|adiad[oa]|a partir de)\b[^.!?\n]{0,80}\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|(19|20)\d\d|dia \d+|\d+\/\d+)\b/ },
  { marca: "greve", re: /\b(greve|paralisacao)\b/ },
  // "Candidato" também é de vaga de emprego: a eleição só pelo voto e pela urna.
  { marca: "eleição", re: /\b(eleicao|eleicoes|vote|votar|votacao|urnas?|segundo turno)\b/ },
  { marca: "regra nova", re: /\b(novas? regras?|o que muda|muda(m|ram)? as regras|nova decisao|passa a valer|entra em vigor)\b/ },
];

const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Os sinais em código de um viral. Puro, sem rede. */
export function sinaisDeReferencia(e: EntradaReferencia): SinaisReferencia {
  const legenda = normal(e.legenda ?? "");
  const arte = normal((e.textosDaArte ?? []).filter(Boolean).join("\n"));
  const texto = `${arte}\n${legenda}`;
  const quem = (e.quemNaImagem ?? []).filter(Boolean) as string[];
  const perfilPessoal = e.tipoDeConta === "founder_pessoal" || quem.includes("criador");
  const falaDeSi = perfilPessoal || PRIMEIRA_PESSOA.test(legenda);
  const evento = EVENTOS.find((x) => x.re.test(texto) && (x.sempre || falaDeSi))?.evento ?? null;
  const video = e.formato === "video" || e.formato === "reels";
  return {
    evento_pessoal: evento,
    celebridade: quem.includes("famoso") || /\b(famos[oa]s?|celebridade|artista consagrad[oa])\b/.test(legenda),
    arte_sem_texto: !video && palavras(arte) <= MAX_PALAVRAS_SEM_DESIGN,
    perfil_pessoal: perfilPessoal,
    multiplo_alto: (e.multiplo ?? 0) >= MULTIPLO_ALTO,
    noticia_com_prazo: PRAZO.find((p) => p.re.test(texto))?.marca ?? null,
    insumo: [...new Set(e.exige ?? [])],
  };
}

// ---------- A pergunta ao modelo ----------

export const RESPOSTAS = ["sim", "nao", "nao_sei"] as const;
export type Resposta = (typeof RESPOSTAS)[number];

/** O que o modelo responde (R1 a R4 e a dimensão do design, R5). */
export interface RespostaReferencia {
  vive_da_pessoa: Resposta;
  temporario: Resposta;
  historia_dos_criadores_sem_design: Resposta;
  cara_de_ia: Resposta;
  design_serve: Resposta;
}

/**
 * As perguntas, para ir na leitura do DNA (dna.ts) ou num pedido próprio. Princípios do Bruno, nunca o caso: o modelo
 * responde "sim", "nao" ou "nao_sei".
 */
export const PERGUNTAS_REFERENCIA = `"referencia": se este post serve de referência para outra marca. Responda cada uma com "sim", "nao" ou "nao_sei":
  "vive_da_pessoa": o post faz sucesso pelo vínculo com quem posta ou com uma pessoa conhecida, e não por um conteúdo que se sustenta sozinho? "sim" para evento da vida pessoal de quem já tem público (casamento, aniversário, luto, prêmio, despedida, viagem ou festa com amigos) e para post que se apoia no nome ou na foto de uma celebridade. Perfil de pessoa conhecida com uma ideia, um ensino, uma história com virada ou design trabalhado: "nao".
  "temporario": é notícia ou aviso que só serve a quem está naquela situação agora (prazo, regra nova, decisão de órgão, greve, eleição)? Novidade que espanta qualquer pessoa, ou que o autor conta pela própria história, é "nao".
  "historia_dos_criadores_sem_design": é o registro da vida dos próprios criadores (por onde passaram, o que fizeram juntos), sem design trabalhado e sem nada que quem lê leve para si?
  "cara_de_ia": as imagens ou o texto têm cara de feitos por IA (ilustração genérica de IA, pessoas plásticas, texto de frases feitas em fila)?
  "design_serve": o design (fonte, composição, foto com texto, grifo, cores) serve de modelo para outro post, qualquer que seja o assunto?`;

/** O formato da resposta, para colar no exemplo de JSON do pedido. */
export const EXEMPLO_REFERENCIA = `"referencia":{"vive_da_pessoa":"nao","temporario":"nao","historia_dos_criadores_sem_design":"nao","cara_de_ia":"nao","design_serve":"nao_sei"}`;

const resposta = (v: unknown): Resposta => {
  const t = typeof v === "boolean" ? (v ? "sim" : "nao") : normal(String(v ?? "")).replace(/[\s-]+/g, "_");
  return t === "sim" || t === "s" || t === "yes" ? "sim" : t === "nao" || t === "n" || t === "no" ? "nao" : "nao_sei";
};

/** A resposta do modelo, tolerante (campo que falta vira "nao_sei"). Sem o bloco, null. */
export function lerRespostaReferencia(bruto: unknown): RespostaReferencia | null {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const b = bruto as Record<string, unknown>;
  const r = (b.referencia && typeof b.referencia === "object" ? b.referencia : b) as Record<string, unknown>;
  const campos = ["vive_da_pessoa", "temporario", "historia_dos_criadores_sem_design", "cara_de_ia", "design_serve"] as const;
  if (!campos.some((c) => c in r)) return null;
  return Object.fromEntries(campos.map((c) => [c, resposta(r[c])])) as unknown as RespostaReferencia;
}

// ---------- A decisão ----------

export type CodigoRadar = "R1" | "R2" | "R3" | "R4" | "R6";

export interface MotivoReferencia {
  codigo: CodigoRadar;
  motivo: string;
  /** Quem decidiu: o código (sinal forte), o modelo, ou os dois. */
  por: "codigo" | "modelo" | "codigo+modelo";
  /** Só registra, não tira o viral (R4 até a pergunta ser calibrada; R6, que a escolha confere com o material). */
  so_aviso?: true;
}

export interface DecisaoReferencia {
  /** R5: serve como texto e estrutura (o viral de origem e a escrita seguem ele) e como design. */
  serve: { texto: boolean; design: boolean };
  motivos: MotivoReferencia[];
}

const quem = (codigo: boolean, modelo: boolean): MotivoReferencia["por"] => (codigo && modelo ? "codigo+modelo" : modelo ? "modelo" : "codigo");

/**
 * Serve de referência, por dimensão (R5). O código sinaliza e o modelo confirma; o sinal forte do código vale sozinho:
 * - R1 (sai inteiro): o modelo diz que vive da pessoa; ou evento da vida pessoal; ou pessoa conhecida com a arte sem
 *   texto; ou "sem design nem história" ao pé da letra: o modelo diz que o design não serve e a arte não conta nada.
 * - R2 (sai o texto, o design pode servir): notícia com prazo no código ou temporário pelo modelo.
 * - R3 (sai inteiro): só o modelo.
 * - R4: só aviso. Medido nos 90 posts reais, o "cara de IA" do modelo marcou 8, e só 1 era o que o Bruno chamou de IA
 *   (docs/rodada-15c/radar-criterios.md); tira só quando a pergunta for calibrada.
 * - R6: registro (a escolha confere o insumo com o material da marca, origem.ts).
 */
export function decidirReferencia(s: SinaisReferencia, m?: RespostaReferencia | null): DecisaoReferencia {
  const motivos: MotivoReferencia[] = [];
  const r1Codigo = !!s.evento_pessoal || (s.celebridade && s.arte_sem_texto);
  const r1Modelo = m?.vive_da_pessoa === "sim" || (m?.design_serve === "nao" && s.arte_sem_texto);
  if (r1Codigo || r1Modelo) {
    const motivo = s.evento_pessoal ? `evento da vida pessoal (${s.evento_pessoal})` : s.celebridade ? "apoiado em pessoa conhecida, sem design nem história" : "vive da pessoa, sem design nem história";
    motivos.push({ codigo: "R1", motivo, por: quem(r1Codigo, r1Modelo) });
  }
  const r2Codigo = !!s.noticia_com_prazo;
  const r2Modelo = m?.temporario === "sim";
  if (r2Codigo || r2Modelo) motivos.push({ codigo: "R2", motivo: `assunto temporário${s.noticia_com_prazo ? ` (${s.noticia_com_prazo})` : ""}; o design pode servir`, por: quem(r2Codigo, r2Modelo) });
  if (m?.historia_dos_criadores_sem_design === "sim") motivos.push({ codigo: "R3", motivo: "história dos próprios criadores, sem design", por: "modelo" });
  if (m?.cara_de_ia === "sim") motivos.push({ codigo: "R4", motivo: "cara de IA (aviso)", por: "modelo", so_aviso: true });
  if (s.insumo.length) motivos.push({ codigo: "R6", motivo: `exige ${s.insumo.join(", ")} da marca`, por: "codigo", so_aviso: true });
  const fora = motivos.some((x) => (x.codigo === "R1" || x.codigo === "R3") && !x.so_aviso);
  const temporario = motivos.some((x) => x.codigo === "R2");
  return {
    serve: { texto: !fora && !temporario, design: !fora && m?.design_serve !== "nao" },
    motivos,
  };
}
