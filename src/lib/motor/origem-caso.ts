// Rodada 16 (história verdadeira; Bruno, sobre o roteiro: "ver se é mesmo a história da pessoa"): todo caso contado
// grava de qual item da memória do founder veio (id e trecho), em `origem_caso`. O código preenche a partir de
// `memoria_usada` (o modelo nunca escreve o trecho); caso contado sem item da memória não sai: o portão
// (qualidade/portao.ts, "caso-sem-origem") pede para tirar o caso ou contar o que está na memória.
// Princípio geral, sem frase de caso: um "caso" é alguém (cliente, aluno, paciente, tutor...) que fez, disse ou viveu
// algo contado a quem atende (o relato em primeira pessoa de quem atende), nunca a cena do grupo em terceira pessoa.
import type { PostGerado } from "@/lib/types";
import { historiasDoTexto, type ItemDeHistoria } from "./historias-do-lote";
import { textosVisiveisDoPost } from "./campos-visiveis";

/**
 * Tamanho do trecho do item da memória que a página da amostra mostra (o mesmo no post e no roteiro; o item já chega ao
 * CONTEXTO cortado em 400).
 */
export const TRECHO_ORIGEM = 400;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const corte = (t: string, n: number) => {
  const limpo = t.replace(/\s+/g, " ").trim();
  return limpo.length > n ? `${limpo.slice(0, n - 1).trimEnd()}…` : limpo;
};

export interface OrigemDoCaso {
  /** Os ids da memória que a peça usou: os declarados que existem; sem nenhum, os que o texto conta. */
  memoria_usada: string[];
  /** O primeiro deles, com o trecho do item (do código, nunca do modelo). */
  origem_caso?: { memoria_id: string; trecho: string };
}

/** Os nomes próprios de um texto (palavra com maiúscula fora do começo da frase), sem acento e em minúsculas. */
function nomesProprios(texto: string): Set<string> {
  const out = new Set<string>();
  for (const f of texto.split(/(?<=[.!?…])\s+|\n+/)) {
    const ws = f.trim().split(/\s+/);
    ws.forEach((w, i) => {
      const limpo = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      if (i > 0 && /^\p{Lu}\p{Ll}{2,}$/u.test(limpo)) out.add(semAcento(limpo));
    });
  }
  return out;
}
const numeros = (t: string) => new Set((t.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")));
const radicais = (t: string) => new Set((semAcento(t).match(/\p{L}{5,}/gu) ?? []).map((w) => w.slice(0, 5)));
/** O tipo de item que guarda um caso (o resto, opinião, frase, objeção, é o que o founder pensa). */
const TIPOS_DE_CASO = new Set(["historia", "cliente", "prova", "bastidor", "dado", "caso"]);

/**
 * Conserto cirúrgico (item 5): qual item da memória o post conta. Pontua cada candidato pelo que é dele e aparece no
 * post: nome próprio (o personagem: 3 pontos cada), número (2), palavras próprias (a parte do item que o post repete);
 * o item de caso (história, cliente, prova) ganha da opinião parecida. Sem nome, número nem 2 palavras próprias em
 * comum, não é a origem.
 */
export function itemDoCaso(texto: string, candidatos: readonly ItemDeHistoria[]): ItemDeHistoria | undefined {
  const nomesPost = nomesProprios(texto);
  const numsPost = numeros(texto);
  const radPost = radicais(texto);
  const pontos = candidatos.map((i) => {
    const nomes = [...nomesProprios(i.texto)].filter((n) => nomesPost.has(n)).length;
    const nums = [...numeros(i.texto)].filter((n) => numsPost.has(n)).length;
    const rad = [...radicais(i.texto)].filter((r) => radPost.has(r)).length;
    const tipo = (i as ItemDeHistoria & { tipo?: string }).tipo;
    const deCaso = !tipo || TIPOS_DE_CASO.has(tipo);
    const marcas = nomes * 3 + nums * 2;
    return { i, ok: marcas > 0 || rad >= 2, valor: marcas * 10 + rad + (deCaso ? 5 : 0) };
  });
  return pontos.filter((x) => x.ok).sort((a, b) => b.valor - a.valor)[0]?.i;
}

/**
 * Auditoria da Fase 2 (Fronteira e A5): a origem do caso, uma função só para o post e o roteiro. Os candidatos são os
 * ids que a peça declarou em memoria_usada (se existem na memória) e, sem declaração, os itens que o texto conta
 * (historiasDoTexto, a mesma régua da história repetida no lote). A origem é o candidato que tem o caso contado
 * (itemDoCaso): o personagem, o número e a cena que aparecem no post, nunca a opinião parecida.
 */
export function origemDoCaso(texto: string, memoriaUsada: readonly unknown[] | null | undefined, itens: readonly ItemDeHistoria[] | null | undefined): OrigemDoCaso {
  const lista = [...(itens ?? [])];
  const porId = new Map(lista.map((i) => [i.id, i]));
  const declarados = [...new Set((memoriaUsada ?? []).filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter((x) => porId.has(x)))];
  const historias = declarados.length ? new Set<string>() : historiasDoTexto(texto, lista);
  const doTexto = lista.filter((i) => historias.has(i.historia ?? i.id)).map((i) => i.id);
  const usados = declarados.length ? declarados : doTexto;
  const item = itemDoCaso(texto, usados.map((id) => porId.get(id)!)) ?? (usados.length ? porId.get(usados[0]) : undefined);
  return { memoria_usada: item ? [item.id, ...usados.filter((id) => id !== item.id)] : usados, ...(item ? { origem_caso: { memoria_id: item.id, trecho: corte(item.texto, TRECHO_ORIGEM) } } : {}) };
}

type ComOrigem = { memoria_usada?: string[]; origem_caso?: { memoria_id: string; trecho: string } };

/**
 * O post com a origem do caso (origemDoCaso pelo texto visível do post). Sem item, os dois campos saem: o modelo
 * nunca escreve o trecho.
 */
export function comOrigemDoCaso<P extends PostGerado & ComOrigem>(p: P, itens: readonly ItemDeHistoria[] | null | undefined): P {
  const o = origemDoCaso(textosVisiveisDoPost(p).map((x) => x.texto).join(" "), p.memoria_usada, itens);
  const { origem_caso: _o, memoria_usada: _m, ...resto } = p;
  void [_o, _m];
  return { ...resto, ...(o.memoria_usada.length ? { memoria_usada: o.memoria_usada } : {}), ...(o.origem_caso ? { origem_caso: o.origem_caso } : {}) } as P;
}

/**
 * O caso (auditorias A5 e M1), pelas duas pontas: a cena genérica do grupo em terceira pessoa ("a cliente chegou e pediu
 * desconto") e a frase comum ("ninguém me contou", "o banco me ligou", "o verão chegou aqui") ficam fora; dentro, o
 * relato de quem atende e o personagem com resultado ou fato datado ("uma aluna perdeu 8 kg em dois meses", "teve um
 * aluno que desistiu na terceira aula").
 * - quem atende, em primeira pessoa, com uma pessoa como objeto ("atendi uma família", nunca "atendi uma ligação");
 * - alguém que contou, disse ou procurou quem conta, sendo esse alguém uma pessoa indicada ("uma cliente", "minha
 *   aluna") ou pelo nome ("a Joana"), nunca "ninguém", "alguém" nem uma instituição com artigo definido ("o banco");
 * - a pessoa indicada que voltou ou veio "aqui";
 * - o personagem indefinido ("uma aluna", "um aluno que") com um verbo no passado e um resultado com número ou ordinal.
 * Duas listas curtas ficam, porque o que separam é gramática e não nicho: o que não é pessoa depois de "um/uma" na
 * abertura (tempo, estudo, coisa) e o que se "atende" sem ser gente (ligação, mensagem).
 */
/** Depois de "um/uma", o que não é personagem: tempo, estudo e coisa. */
const NAO_PESSOA = "(?:vez|dia|noite|manha|tarde|hora|semana|mes|ano|epoca|tempo|estudo|pesquisa|levantamento|relatorio|dado|artigo|grafico|coisa|parte|forma|maneira|ideia|regra|lei|duvida|pergunta|conta|nota|planilha|empresa|marca|loja|encontro|evento|projeto|curso|livro|video|post|produto|feedback)";
/** O que se atende sem ser gente. */
const NAO_GENTE = "(?:ligacao|chamada|telefonema|mensagem|email|e-mail|pedido|demanda|reclamacao|solicitacao|encomenda)";
/** Quem não conta como personagem do relato. */
const NINGUEM = "(?:ninguem|alguem|nunca|quem|isso|isto|ele|ela|eles|elas|todo mundo|a vida|o tempo)";
const INDICADO = `(?:uma?|minha|meu|minhas|meus|essa|esse|aquela|aquele|uma das minhas|um dos meus)`;
const RELATOU = "(?:contou|contaram|disse|disseram|escreveu|escreveram|mandou|mandaram|ligou|ligaram|procurou|procuraram|perguntou|perguntaram|pediu|pediram|agradeceu|agradeceram)";
const CASO_CONTADO = [
  // Quem atende, com uma pessoa como objeto.
  new RegExp(`(?:^|[^\\p{L}])(?:atendi|atendemos|recebi|recebemos|acompanhei|acompanhamos) (?:uma?|um casal|uma familia|essa|esse|aquela|aquele)(?! ${NAO_GENTE}\\b)(?! ${NAO_PESSOA}\\b)(?=[^\\p{L}])`, "u"),
  // A pessoa indicada que contou, ligou, procurou ("uma cliente me contou", "minha aluna nos escreveu").
  new RegExp(`(?:^|[^\\p{L}])${INDICADO} (?!${NAO_PESSOA}\\b)\\p{L}+(?: \\p{L}+)? (?:me|nos) ${RELATOU}(?=[^\\p{L}]|$)`, "u"),
  // A pessoa indicada que voltou ou veio aqui.
  new RegExp(`(?:^|[^\\p{L}])${INDICADO} (?!${NAO_PESSOA}\\b)\\p{L}+ (?:voltou|voltaram|veio|vieram|chegou|chegaram|apareceu|apareceram) (?:aqui|no meu|na minha|no nosso|na nossa)(?=[^\\p{L}]|$)`, "u"),
  // O personagem indefinido com resultado: o verbo no passado e um número ou um ordinal na mesma frase.
  new RegExp(`(?:^|[^\\p{L}])(?:teve |tinha )?uma? (?!${NAO_PESSOA}\\b)\\p{L}{3,}(?: que)? \\p{L}+(?:ou|eu|iu|aram|eram|iram)\\b[^.!?]*(?:\\d|\\b(?:dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|primeira|primeiro|segunda|segundo|terceira|terceiro|quarta|quarto|quinta|quinto|ultima|ultimo)\\b)`, "u"),
];
/** O nome de alguém que contou a quem atende ("A Joana me contou"), lido no texto com maiúsculas. */
const NOME_RELATOU = new RegExp(`(?:^|[^\\p{L}])(?:a |o )?(\\p{Lu}\\p{Ll}{2,}) (?:me|nos) ${RELATOU}(?=[^\\p{L}]|$)`, "u");

/** A frase conta um caso. */
function ehCaso(frase: string): boolean {
  const s = semAcento(frase);
  if (CASO_CONTADO.some((re) => re.test(s))) return true;
  const nome = frase.match(NOME_RELATOU)?.[1];
  return !!nome && !new RegExp(`^${NINGUEM}$`).test(semAcento(nome));
}

/** A frase do post que conta um caso (nas lâminas e na legenda), ou null. */
export function fraseDeCaso(p: Pick<PostGerado, "gancho" | "slides" | "legendas" | "rede_principal">): string | null {
  const textos = [p.gancho ?? "", ...(p.slides ?? []).flatMap((s) => [s.titulo ?? "", s.texto ?? ""]), p.legendas?.[p.rede_principal] ?? ""];
  for (const t of textos) {
    const f = t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean).find(ehCaso);
    if (f) return f;
  }
  return null;
}

/** O caso contado sem item da memória que o sustente: a frase, para o portão citar. */
export function casoSemOrigem(p: PostGerado & ComOrigem, ids?: ReadonlySet<string>): string | null {
  const validos = (p.memoria_usada ?? []).filter((id) => !ids || ids.has(id));
  if (validos.length) return null;
  return fraseDeCaso(p);
}
