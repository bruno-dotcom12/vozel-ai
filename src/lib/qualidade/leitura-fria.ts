// Rodada 14, volta 1 do juiz (texto e cadeia): a peça lida a frio, como quem rola o feed. Regras gerais em código, sem
// IA e sem caso, nicho ou frase fixa, que viram motivos do portão (portao.ts e portao-roteiro.ts):
// - quem assina a arte é quem fala na legenda (a mesma pessoa, a mesma cena);
// - o que a capa ou um slide promete (checklist, perguntas, passos, a conta) está nas lâminas; o slide não depende do
//   visual para dizer o número ("Esse foi o gasto" sem o gasto);
// - a história do caso está nas lâminas, na ordem (quem é antes do "ele"), e não só na legenda;
// - o tweet e o gancho se entendem sozinhos: número com o que ele mede, o antes e o depois no mesmo tweet, nada de
//   "isso"/"esse" apontando para algo que quem lê ainda não viu;
// - a isca "comenta X que te mando o PDF" só quando o carrossel entrega o material inteiro (é ele que vai pela DM);
// - o roteiro que promete dinheiro no gancho diz quanto (em R$) antes de acabar.
// Puro. Só tipos vêm do portão (sem import circular).
import type { PostGerado, SlidePost } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Reprovacao } from "./portao";
import { NOMES_AMBIGUOS, NOMES_COMUNS } from "./nomes";
import { tetoDoTweet } from "@/lib/motor/regua";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Frases de um texto (ponto, exclamação, interrogação, reticências ou quebra de linha). */
const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((f) => f.trim()).filter(Boolean);
const curto = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t);
const legendaDe = (p: PostGerado) => p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {}).find(Boolean) ?? "";
const ehCarrossel = (p: PostGerado) => p.template === "capa-gancho" && (p.slides?.length ?? 0) >= 3;
const IMAGEM_UNICA = new Set(["print-x", "citacao", "dado-impacto", "bastidor"]);

/** O texto que a arte da imagem única desenha (no print e na citação, o texto; o título é quem assina). */
export function textoDesenhado(p: PostGerado): string {
  const s = p.slides?.[0];
  if (p.template === "print-x" || p.template === "citacao") return (s?.texto?.trim() || p.gancho || "").trim();
  return (s?.titulo?.trim() || p.gancho || "").trim();
}

/** Os textos do visual do slide (o que a arte desenha além do título e do texto). */
const textosDoVisual = (s: SlidePost): string[] => {
  const v = s.visual;
  if (!v) return [];
  if (v.tipo === "numero") return [v.destaque, v.legenda ?? ""];
  if (v.tipo === "checklist") return v.itens;
  if (v.tipo === "comparacao") return [v.antes, v.depois];
  if (v.tipo === "grifo") return [v.trecho];
  if (v.tipo === "foto") return [v.grifo ?? ""];
  return [];
};

/** Tudo o que as lâminas mostram (título, texto e visual de cada uma; o gancho quando a capa vem sem título). */
export function textoDasLaminas(p: PostGerado): string {
  const slides = p.slides ?? [];
  return [slides[0]?.titulo?.trim() ? "" : p.gancho ?? "", ...slides.flatMap((s) => [s.titulo ?? "", s.texto ?? "", ...textosDoVisual(s)])].join("\n");
}

// ---------------------------------------------------------------- nomes e radicais

/** Palavras com maiúscula que não são personagem nem fato do caso. */
const NAO_E_MARCA_DO_CASO = new Set([
  "seu", "sua", "dona", "dono", "sr", "sra", "dr", "dra", "doutor", "doutora", "instagram", "linkedin", "whatsapp", "facebook",
  "google", "youtube", "tiktok", "pdf", "brasil", "deus", "eu", "voce", "ele", "ela", "hoje", "ontem", "amanha",
]);

/**
 * Nomes de pessoa (lista de nomes comuns) com maiúscula no texto. O nome que também é palavra comum ("Tom", "Mel")
 * só conta depois de artigo ou tratamento ("o Tom").
 */
export function nomesDePessoa(t: string): string[] {
  const out = new Set<string>();
  for (const m of t.matchAll(/(?<![\p{L}])(\p{Lu}[\p{Ll}]{2,})(?![\p{L}])/gu)) {
    const n = semAcento(m[1]);
    if (!NOMES_COMUNS.has(n)) continue;
    if (NOMES_AMBIGUOS.has(n) && !/(?:^|[^\p{L}])(?:o|a|da|do|na|no|com o|com a|dona|seu)\s+$/iu.test(t.slice(0, m.index))) continue;
    out.add(m[1]);
  }
  return [...out];
}

/** Palavras de 5 letras ou mais que não dizem do que a frase trata. */
const VAZIAS = new Set(["porque", "quando", "depois", "agora", "sobre", "entre", "mesmo", "mesma", "ainda", "muito", "muita", "todos", "todas", "nossa", "nosso", "minha", "meus", "dessa", "desse", "nessa", "nesse", "aquela", "aquele", "outra", "outro", "tinha", "estava", "fazer", "tempo", "coisa", "pessoa", "sempre", "nunca", "antes", "cada", "isso", "aqui", "assim", "tambem", "apenas", "foram", "eram", "sobra", "hoje"]);
/** Radicais (5 letras) das palavras de 5 letras ou mais, sem as vazias e sem os nomes próprios. */
function radicais(t: string, fora: Set<string> = new Set()): Set<string> {
  const out = new Set<string>();
  for (const w of semAcento(t).match(/\p{L}{5,}/gu) ?? []) if (!VAZIAS.has(w) && !fora.has(w)) out.add(w.slice(0, 5));
  return out;
}

// ---------------------------------------------------------------- 1. quem assina é quem fala

/**
 * Quem age na frase é o "eu" de quem assina: "eu", "comigo" ou o verbo no pretérito da 1ª pessoa ("fechei"). O
 * possessivo sozinho não conta: em "meu cliente virava madrugada", quem age é o cliente, contado por quem assina.
 */
const EU = /(?:^|[^\p{L}])(eu|comigo|\p{L}{2,}ei)(?=$|[^\p{L}])/iu;
/** Parágrafo narrado por alguém na primeira pessoa (inclui "me" e o verbo no pretérito da 1ª pessoa: "fechei", "comecei"). */
const NARRADO_POR_EU = /(?:^|[^\p{L}])(eu|meu|minha|meus|minhas|comigo|me|mim|\p{L}{2,}ei)(?=$|[^\p{L}])/iu;

/**
 * A arte fala na 1ª pessoa de quem assina, e a legenda conta a MESMA cena (as mesmas palavras de conteúdo) como sendo de
 * outra pessoa com nome, em 3ª pessoa. Ex. do juiz: o tweet assinado pela founder diz "eu e a Dani virando madrugada na
 * planilha" e a legenda diz que quem virava madrugada com a Dani era o cliente. Devolve o nome da outra pessoa e o trecho.
 */
export function narradorDaLegenda(p: PostGerado): { nome: string; trecho: string } | null {
  // Sem autor, a marca assina: o "eu" da arte continua sendo de quem publica, nunca do cliente da legenda.
  const doAutor = new Set(semAcento(p.autor?.nome?.trim() ?? "").split(/\s+/).filter(Boolean));
  const desenhado = IMAGEM_UNICA.has(p.template) ? [textoDesenhado(p)] : [p.gancho ?? "", ...(p.slides ?? []).flatMap((s) => [s.titulo ?? "", s.texto ?? ""])];
  const frasesEu = desenhado.flatMap(frasesDe).filter((f) => EU.test(f));
  if (!frasesEu.length) return null;
  const nomesEu = new Set(frasesEu.flatMap(nomesDePessoa).map(semAcento));
  const deEu = radicais(frasesEu.join(" "), nomesEu);
  for (const par of legendaDe(p).split(/\n\s*\n/)) {
    if (NARRADO_POR_EU.test(par)) continue;
    const outros = nomesDePessoa(par).filter((n) => !doAutor.has(semAcento(n)) && !nomesEu.has(semAcento(n)));
    if (!outros.length) continue;
    const fora = new Set(nomesDePessoa(par).map(semAcento));
    const comum = [...radicais(par, fora)].filter((r) => deEu.has(r));
    if (comum.length >= 2) return { nome: outros[0], trecho: curto(frasesEu[0], 60) };
  }
  return null;
}

export function narradorTrocado(p: PostGerado): Reprovacao[] {
  const achou = narradorDaLegenda(p);
  if (!achou) return [];
  const autor = p.autor?.nome?.trim() || "quem assina";
  const primeiro = p.autor?.nome?.trim() ? autor.split(/\s+/)[0] : "quem assina";
  return [{
    codigo: "narrador-trocado",
    corrigir: `a arte fala na primeira pessoa de quem assina (${autor}: "${achou.trecho}") e a legenda conta a mesma cena como sendo de ${achou.nome}: a peça inteira é de uma pessoa só, na mesma voz. Se a cena é de ${achou.nome}, a arte conta em terceira pessoa, na voz de ${primeiro} ("meu cliente", "o ${achou.nome}"); se a cena é de ${primeiro}, a legenda conta na primeira pessoa`,
    aviso: `a arte e a legenda contam a mesma cena com pessoas diferentes (${primeiro} e ${achou.nome})`,
  }];
}

// ---------------------------------------------------------------- 2. promessa da capa e slide que depende do visual

/** Promessa de conta ("a conta para fazer", "faça a conta", "como calcular"). Texto sem acento. */
export const PROMETE_CONTA = "a conta (?:para|pra|que|do|da|de|certa)|fa(?:ca|z|zer) a conta|como calcular|calcule";
/** O que a capa promete entregar nas lâminas. Texto sem acento. */
// Promessa com número ("3 passos") fica com a regra da promessa contável do portão.
const CAPA_PROMETE = new RegExp(`(?:^|[^\\p{L}])(o que (?:perguntar|conferir|checar|olhar|observar|pedir|levar|evitar)|checklist|passo a passo|${PROMETE_CONTA})(?=[^\\p{L}]|$)`, "u");
const LINHA_LISTA = /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑]|\d️?⃣)\s*\S/u;
const SLIDE_NUMERADO = /^\s*(\d{1,2}\s*[.)º°:-]|(sinal|passo|pergunta|erro|dica|item|etapa|regra|motivo)\s+\d{1,2}\b)/iu;
/** Conta escrita ("R$ 2.200 dividido por 38", "91 - 58 = 33"). */
const CONTA_ESCRITA = /\d[\d.,]*\s*(?:[÷/×x*=+-]|dividid\p{L}* por|vezes|menos|mais)\s*(?:r\$\s*)?\d/iu;

/** As lâminas entregam itens (checklist com 2 ou mais, passos, slides numerados, linhas de lista ou perguntas). */
function laminasEntregamItens(p: PostGerado): boolean {
  const meio = (p.slides ?? []).slice(1);
  if (meio.some((s) => s.visual?.tipo === "checklist" && s.visual.itens.length >= 2)) return true;
  if (meio.filter((s) => s.visual?.tipo === "passo").length >= 2) return true;
  if (meio.filter((s) => SLIDE_NUMERADO.test(s.titulo ?? "") || SLIDE_NUMERADO.test(s.texto ?? "")).length >= 2) return true;
  return meio.some((s) => (s.texto ?? "").split("\n").filter((l) => LINHA_LISTA.test(l)).length >= 2 || frasesDe(s.texto ?? "").filter((f) => /\?$/.test(f)).length >= 2);
}

/**
 * A capa (gancho, título ou subtítulo) promete itens ou a conta e as lâminas não entregam. Na imagem única, a entrega
 * vale também na legenda, um item por linha.
 */
export function capaPromete(p: PostGerado): Reprovacao[] {
  const capa = [p.gancho, p.slides?.[0]?.titulo, p.slides?.[0]?.texto].filter(Boolean).map((x) => semAcento(x!));
  const m = capa.map((t) => CAPA_PROMETE.exec(t)).find(Boolean);
  if (!m) return [];
  const conta = new RegExp(PROMETE_CONTA, "u").test(m[1]);
  if (laminasEntregamItens(p)) return [];
  if (conta && (p.slides ?? []).slice(1).some((s) => CONTA_ESCRITA.test(`${s.titulo} ${s.texto}`))) return [];
  if (!ehCarrossel(p) && legendaDe(p).split("\n").filter((l) => LINHA_LISTA.test(l)).length >= 2) return [];
  return [{
    codigo: "capa-promete",
    corrigir: `a capa promete "${m[1]}" e as lâminas não entregam: ponha num slide ${conta ? "a conta inteira (os números e a operação, ou os passos da conta)" : "os itens prometidos"} num visual "checklist" com os itens completos, com o que o post já diz; sem isso, tire a promessa da capa`,
    aviso: `a capa promete ${conta ? "uma conta" : "itens"} que as lâminas não mostram`,
  }];
}

/** Frase que aponta para o número do visual em vez de dizê-lo ("Esse foi o gasto", "este valor"). Texto sem acento. */
const APONTA_VISUAL = /^(?:esse|este|essa|esta|isso|isto|aquele|aquela)\s+(?:foi|era|e|eram|foram|sao|virou|passou|ficou|caiu|subiu)\b|(?:^|[^\p{L}])(?:esse|este|essa|esta|aquele|aquela)\s+(?:valor|numero|total|gasto|custo|resultado|preco|dado|percentual|indice|prazo|tempo)(?=[^\p{L}]|$)/u;

/**
 * O slide diz o número só pelo visual: o texto aponta ("Esse foi o gasto mensal") e não tem o número. Se a arte não
 * desenhar o visual (ou o visual sair na conferência), a frase fica apontando para o nada.
 */
export function slideDependeDoVisual(p: PostGerado): Reprovacao[] {
  // Todos os slides num motivo só: a reescrita que conserta um e deixa o outro não conta como melhora.
  const achados: { i: number; frase: string; numero: string }[] = [];
  (p.slides ?? []).forEach((s, i) => {
    if (i === 0 || (s.visual?.tipo !== "numero" && s.visual?.tipo !== "comparacao")) return;
    const texto = `${s.titulo ?? ""}\n${s.texto ?? ""}`;
    if (/\d/.test(texto)) return;
    const frase = frasesDe(texto).find((f) => APONTA_VISUAL.test(semAcento(f)));
    if (!frase) return;
    achados.push({ i, frase, numero: s.visual.tipo === "numero" ? s.visual.destaque : `${s.visual.antes} / ${s.visual.depois}` });
  });
  if (!achados.length) return [];
  const lista = achados.map((a) => `slide ${a.i + 1}: "${curto(a.frase, 50)}" (${curto(a.numero, 40)})`).join("; ");
  return [{
    codigo: "slide-depende-do-visual",
    corrigir: `${achados.length === 1 ? "um slide aponta" : "estes slides apontam"} para o número do desenho sem dizer o número (${lista}): escreva na própria frase o número que ela aponta, para cada slide se entender mesmo sem a arte do número`,
    aviso: `${achados.length === 1 ? `o slide ${achados[0].i + 1} fala` : "alguns slides falam"} de um número que só aparece no desenho`,
  }];
}

// ---------------------------------------------------------------- 3. a história nas lâminas, na ordem

/** Os fatos do caso num texto: números (sem ano solto de hashtag) e nomes próprios no meio da frase. */
function fatosDoCaso(t: string, ignorar: Set<string>): Set<string> {
  const out = new Set<string>();
  // Sem hashtag e sem o marcador das linhas de lista ("1. Atenda no mesmo dia": nem o 1 nem o "Atenda" são do caso).
  const limpo = t.replace(/#[\p{L}\p{N}_]+/gu, " ").replace(/^\s*(?:\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑]|\d️?⃣)\s*/gmu, "");
  for (const n of limpo.match(/\d+(?:[.,]\d+)*/g) ?? []) out.add(n.replace(/\D/g, ""));
  for (const f of frasesDe(limpo)) {
    const tokens = f.split(/\s+/);
    tokens.forEach((tk, k) => {
      if (k === 0) return;
      const w = tk.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      if (!/^\p{Lu}\p{Ll}{2,}$/u.test(w)) return;
      const s = semAcento(w);
      if (NAO_E_MARCA_DO_CASO.has(s) || ignorar.has(s)) return;
      out.add(s);
    });
  }
  return out;
}

/**
 * Carrossel cuja história (os números e os nomes do caso) mora na legenda: mais fatos do caso ficam só na legenda do que
 * aparecem nas lâminas. As lâminas viram anúncio e quem não abre a legenda não vê o caso.
 */
export function historiaSoNaLegenda(p: PostGerado, marca: string[] = []): Reprovacao[] {
  if (!ehCarrossel(p)) return [];
  const ignorar = new Set(marca.flatMap((m) => semAcento(m).split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 2));
  const naLegenda = fatosDoCaso(legendaDe(p), ignorar);
  const lam = semAcento(textoDasLaminas(p));
  const numerosLam = new Set((textoDasLaminas(p).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/\D/g, "")));
  const esta = (f: string) => (/^\d+$/.test(f) ? numerosLam.has(f) : new RegExp(`(?:^|[^\\p{L}])${f}(?=[^\\p{L}]|$)`, "u").test(lam));
  const fora = [...naLegenda].filter((f) => !esta(f));
  const dentro = naLegenda.size - fora.length;
  // Mais que o dobro do que as lâminas já contam: a legenda pode complementar com um ou dois fatos de contexto.
  if (fora.length < 2 || fora.length < 2 * dentro + 2) return [];
  return [{
    codigo: "historia-so-na-legenda",
    corrigir: `a história do caso está só na legenda (${fora.slice(0, 4).join(", ")} não aparecem nas lâminas): leve o caso para os slides, na ordem quem é, a dor (com o número, em R$ quando é dinheiro), a virada e o resultado; o produto entra só como parte da virada, e a legenda complementa`,
    aviso: "a história do caso ficou só na legenda; as lâminas não contam",
  }];
}

/**
 * Pessoa apresentada pelo papel ("um dono de academia", "a cliente", "meu tio"): o "ele" depois dela tem a quem se
 * referir. Vocabulário geral de papéis de gente, não de caso.
 */
const PESSOA_PELO_PAPEL = /(?:^|[^\p{L}])(?:um|uma|o|a|os|as|esse|essa|meu|minha|nosso|nossa|seu|sua)\s+(?:\p{L}+\s+)?(?:dono|dona|donos|cliente|clientes|paciente|aluno|aluna|tutor|tutora|filho|filha|pai|mae|marido|esposa|mulher|homem|senhor|senhora|menino|menina|rapaz|moca|financeiro|financeira|gerente|diretor|diretora|medico|medica|advogado|advogada|professor|professora|comprador|compradora|vendedor|vendedora|morador|moradora|motorista|avo|tio|tia|primo|prima|irmao|irma|amigo|amiga|socio|socia|colega|chefe|funcionario|funcionaria|empresario|empresaria|profissional|pessoa|noiva|noivo|vizinho|vizinha|contador|contadora|corretor|corretora|bancario|bancaria|tecnico|tecnica|atleta|treinador|treinadora|nutricionista|psicologo|psicologa|dentista|engenheiro|engenheira|arquiteto|arquiteta|fotografo|fotografa)(?=[^\p{L}]|$)/u;

/** Frase que abre com "ele/ela" (a pessoa de quem se fala). */
const ABRE_COM_PRONOME = /^(ele|ela|eles|elas)(?=[^\p{L}]|$)/iu;

/**
 * O caso fora de ordem: um slide fala de "ele"/"ela" antes de o post apresentar a pessoa (o nome só aparece num slide
 * depois). Quem lê o carrossel não sabe de quem se fala.
 */
export function casoForaDeOrdem(p: PostGerado): Reprovacao[] {
  // Rodada 16, texto claro: vale também no fio de prints (o "Ela tem uma escola" da fintech passou por ser fio).
  if (!ehCarrossel(p) && !(p.fio && (p.slides?.length ?? 0) >= 3)) return [];
  const slides = p.slides ?? [];
  const nomesNa = (i: number) => nomesDePessoa(i === 0 ? `${p.gancho ?? ""} ${slides[0]?.titulo ?? ""} ${slides[0]?.texto ?? ""}` : `${slides[i].titulo ?? ""} ${slides[i].texto ?? ""}`);
  const primeiro = slides.findIndex((_, i) => nomesNa(i).length > 0);
  if (primeiro <= 1) return [];
  for (let i = 1; i < primeiro; i++) {
    const texto = `${slides[i].titulo ?? ""}\n${slides[i].texto ?? ""}`;
    const frase = frasesDe(texto).find((f) => ABRE_COM_PRONOME.test(f));
    if (!frase) continue;
    // A pessoa já apareceu pelo papel antes do "ele" (na capa, nos slides anteriores ou no começo deste): está em ordem.
    const antes = [p.gancho ?? "", ...slides.slice(0, i).flatMap((s) => [s.titulo ?? "", s.texto ?? ""]), texto.slice(0, texto.indexOf(frase))].join("\n");
    if (PESSOA_PELO_PAPEL.test(semAcento(antes))) return [];
    const nome = nomesNa(primeiro)[0];
    return [{
      codigo: "caso-fora-de-ordem",
      corrigir: `o slide ${i + 1} fala de "${ABRE_COM_PRONOME.exec(frase)![1].toLowerCase()}" ("${curto(frase, 50)}") antes de o post apresentar ${nome} (slide ${primeiro + 1}): conte na ordem, quem é primeiro, depois a dor com o número, a virada e o resultado`,
      aviso: `o carrossel fala de alguém antes de dizer quem é (slide ${i + 1})`,
    }];
  }
  return [];
}

// ---------------------------------------------------------------- 4. o tweet e o gancho se entendem sozinhos

/** Palavras que, logo depois de um número, não dizem o que ele mede. */
const NAO_E_UNIDADE = new Set(["e", "ou", "a", "o", "as", "os", "de", "da", "do", "para", "pra", "em", "no", "na", "por", "com", "que", "se", "mas", "ja", "so", "ate", "e,", "foi", "era", "eram", "hoje", "agora", "depois", "antes"]);
/** Palavras que, antes do número, já dizem o que ele é ("nota 10", "às 7", "turma de 2024"). */
const ANTES_DIZ = new Set(["as", "das", "dos", "aos", "nota", "numero", "n", "top", "versao", "capitulo", "pagina", "sala", "turma", "nivel", "fase", "parte", "episodio", "temporada", "lote", "cada"]);
/** Marca de antes e depois (o número mede uma mudança). */
const MUDANCA = /(?:^|[^\p{L}])(hoje|agora|depois|antes|virou|viraram|caiu|caiam|passou|passaram|baixou|subiu|fecha|fechava|levava|leva|era|eram)(?=[^\p{L}]|$)/u;

/** Os números de um texto e se cada um diz o que mede (unidade, R$, %, ou a palavra logo depois). */
export function numerosDoTexto(t: string): { n: string; comUnidade: boolean }[] {
  const out: { n: string; comUnidade: boolean }[] = [];
  const s = semAcento(t);
  for (const m of s.matchAll(/(r\$\s*)?(\d+(?:[.,]\d+)*)(\s*(?:%|°|º|ª|x|h\b|min\b|k\b|mil\b|milh\p{L}*|bilh\p{L}*))?/gu)) {
    const n = m[2];
    if (/^(19|20)\d{2}$/.test(n)) continue;
    const antes = s.slice(0, m.index).trim().split(/\s+/).pop()?.replace(/[^\p{L}]/gu, "") ?? "";
    const depois = s.slice(m.index! + m[0].length).trim();
    const prox = depois.split(/\s+/)[0]?.replace(/[^\p{L}\p{N}]/gu, "") ?? "";
    const faixa = NAO_E_UNIDADE.has(prox) && /^\d/.test(depois.split(/\s+/)[1] ?? "");
    const comUnidade = !!m[1] || !!m[3] || ANTES_DIZ.has(antes) || faixa || (!!prox && /^\p{L}/u.test(prox) && !NAO_E_UNIDADE.has(prox));
    out.push({ n, comUnidade });
  }
  return out;
}

/**
 * O número da frase que mede uma mudança e não diz o que mede ("Hoje fecha em 3."). Com outro número com unidade no
 * mesmo texto, a unidade vale para os dois ("3 dias úteis (antes levava 7,5)").
 */
export function numeroSolto(t: string): string | null {
  // No texto curto (gancho, tweet), a unidade dita numa frase vale para a seguinte ("Fechava em 8 dias. Hoje, 3.").
  if (numerosDoTexto(t).some((x) => x.comUnidade)) return null;
  for (const f of frasesDe(t)) {
    if (!MUDANCA.test(semAcento(f))) continue;
    if (numerosDoTexto(f).some((x) => !x.comUnidade)) return f;
  }
  return null;
}

/**
 * O tweet (o texto que a arte do print desenha) carrega o contraste inteiro e se entende sem a legenda: número com o que
 * ele mede, o antes junto do depois, e nada do que importa só no título (a arte do print não desenha o título).
 */
export function tweetSemContraste(p: PostGerado): Reprovacao[] {
  if (p.template !== "print-x") return [];
  const tweet = textoDesenhado(p);
  const motivos: string[] = [];
  const titulo = p.slides?.[0]?.titulo ?? "";
  const autor = semAcento(p.autor?.nome ?? "");
  const numerosTweet = new Set(numerosDoTexto(tweet).map((x) => x.n.replace(/\D/g, "")));
  const perdidos = numerosDoTexto(titulo).filter((x) => !numerosTweet.has(x.n.replace(/\D/g, "")));
  if (p.slides?.[0]?.texto?.trim() && titulo.trim() && semAcento(titulo) !== autor && perdidos.length) motivos.push(`o título ("${curto(titulo, 50)}") não aparece na arte do print e leva o ${perdidos[0].n} junto`);
  const solto = numeroSolto(tweet);
  if (solto) motivos.push(`"${curto(solto, 50)}" tem número sem dizer o que ele mede`);
  // Rodada 15 (pedido do Bruno: o print único é UMA linha que abre o mistério): sai a cobrança do contraste inteiro
  // (o antes e o depois no mesmo tweet); fica o número que se entende sozinho e o título que a arte não desenha.
  if (!motivos.length) return [];
  return [{
    codigo: "tweet-sem-contraste",
    corrigir: `${motivos.join("; ")}: o tweet se entende sozinho, com o número e o que ele mede, em até ${tetoDoTweet(p.viral_origem)} palavras, na voz de quem assina; deixe o título do print vazio`,
    aviso: "o tweet não se entende sem a legenda",
  }];
}

/** Demonstrativo que aponta para algo que quem lê o gancho ainda não viu. */
// Só o demonstrativo que aponta para trás (isso, esse): "estes papéis", "estas perguntas" apontam para o que o post vai
// mostrar, e isso o leitor vê em seguida.
const DEMONSTRATIVO = /(?:^|[^\p{L}])(isso|disso|nisso|esse|essa|esses|essas|desse|dessa|desses|dessas|nesse|nessa|nesses|nessas)(?=[^\p{L}]|$)(\s+\p{L}+)?/iu;
/** Depois do demonstrativo, o tempo ("esse mês", "nesta semana") tem referente: o agora. */
const TEMPO = /^(mes|semana|ano|dia|fim|hora|momento|segunda|terca|quarta|quinta|sexta|sabado|domingo|verao|inverno|natal|manha|tarde|noite|inicio|comeco|vez)$/;

/** O demonstrativo da primeira frase que não aponta para nada (null quando o gancho se entende sozinho). */
export function apontaProNada(t: string): string | null {
  const primeira = frasesDe(t)[0] ?? "";
  // "está" (verbo) não é "esta": a busca é no texto com acento.
  const m = DEMONSTRATIVO.exec(primeira.toLowerCase());
  if (!m) return null;
  const depois = primeira.toLowerCase().slice(m.index + m[0].length);
  if (/^\s*:/.test(depois) || /:/.test(depois)) return null;
  const seguinte = semAcento((m[2] ?? "").trim());
  if (seguinte && TEMPO.test(seguinte)) return null;
  return m[1];
}

/** Os lugares que quem lê vê a frio: o gancho, o título da capa e, no print, o tweet. */
function textosFrios(p: PostGerado): { onde: string; texto: string }[] {
  const capa = p.slides?.[0]?.titulo ?? "";
  return [
    { onde: "o gancho", texto: p.gancho ?? "" },
    ...(capa.trim() && capa.trim() !== p.gancho?.trim() && !IMAGEM_UNICA.has(p.template) ? [{ onde: "o título da capa", texto: capa }] : []),
    ...(p.template === "print-x" || p.template === "citacao" ? [{ onde: "a frase da arte", texto: textoDesenhado(p) }] : []),
  ].filter((x) => x.texto.trim());
}

/** Gancho, capa ou tweet com "isso"/"esse ..." sem referente, ou com número que não diz o que mede. */
export function ganchoNaoSeEntende(p: PostGerado): Reprovacao[] {
  const out: Reprovacao[] = [];
  for (const x of textosFrios(p)) {
    const pal = apontaProNada(x.texto);
    if (pal) {
      out.push({
        codigo: "aponta-pro-nada",
        corrigir: `${x.onde} usa "${pal}" sem dizer o quê ("${curto(x.texto, 60)}"): quem lê a frio não sabe a que "${pal}" se refere; diga a coisa com o nome dela (o número, o objeto, o fato)`,
        aviso: `${x.onde} fala de "${pal}" sem dizer o quê`,
      });
      break;
    }
  }
  if (p.template !== "print-x") {
    const g = textosFrios(p).find((x) => numeroSolto(x.texto));
    if (g) {
      out.push({
        codigo: "numero-sem-unidade",
        corrigir: `${g.onde} tem número sem dizer o que ele mede ("${curto(numeroSolto(g.texto)!, 60)}"): ponha a unidade junto do número (dias, R$, clientes...) e, se é uma mudança, o antes e o depois`,
        aviso: `${g.onde} tem um número que não diz o que mede`,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- 5. isca de PDF só com o material inteiro

/** Itens que o carrossel entrega como material (checklist, passos ou slides numerados). */
function itensDoMaterial(p: Pick<PostGerado, "template" | "slides">): number {
  const slides = p.slides ?? [];
  if (p.template === "checklist" || p.template === "lista") return Math.max(0, slides.length - 1);
  const meio = slides.slice(1);
  const checklist = Math.max(0, ...meio.map((s) => (s.visual?.tipo === "checklist" ? s.visual.itens.length : 0)));
  const passos = meio.filter((s) => s.visual?.tipo === "passo").length;
  const numerados = meio.filter((s) => SLIDE_NUMERADO.test(s.titulo ?? "")).length;
  return Math.max(checklist, passos, numerados);
}

/** Itens mínimos de um material que vale mandar pela DM. */
export const MIN_ITENS_MATERIAL = 3;
/** Lâminas mínimas do carrossel que vira PDF (capa, pelo menos 2 de conteúdo e o fecho). */
export const MIN_LAMINAS_MATERIAL = 4;

/**
 * O carrossel entrega o material inteiro nas lâminas (é ele que vai em PDF pela DM, Onda C): 3 itens ou mais num
 * checklist, em passos ou em slides numerados, e um carrossel com conteúdo além da capa e do fecho.
 */
export function materialCompleto(p: Pick<PostGerado, "template" | "slides">): boolean {
  if (p.template === "checklist" || p.template === "lista") return itensDoMaterial(p) >= MIN_ITENS_MATERIAL;
  return p.template === "capa-gancho" && (p.slides?.length ?? 0) >= MIN_LAMINAS_MATERIAL && itensDoMaterial(p) >= MIN_ITENS_MATERIAL;
}

/** Pedido de comentário em troca de material ("comenta X que te mando o PDF"). Texto sem acento. */
const ISCA_DE_MATERIAL = /(?:^|[^\p{L}])(comenta|comente|comentem|digita|digite)(?=[^\p{L}])[^.!?\n]{0,80}(?:pdf|material|checklist|lista|guia|planilha|e-?book|arquivo|passo a passo)(?=[^\p{L}]|$)/u;

/** A legenda ou o último slide oferecem o material por comentário sem o carrossel entregar o material inteiro. */
export function iscaSemMaterial(p: PostGerado): Reprovacao[] {
  const ultimo = (p.slides ?? []).length > 1 ? p.slides[p.slides.length - 1] : undefined;
  const onde = [legendaDe(p), ultimo ? `${ultimo.titulo ?? ""} ${ultimo.texto ?? ""}` : ""].find((t) => ISCA_DE_MATERIAL.test(semAcento(t)));
  // Rodada 15, volta 2 (decisão do Bruno): no lote do estrategista, o material por comentário só no post salvável do
  // Instagram que a pauta marcou; nos outros, chamada humana.
  const doMaterial = p.chamada_tipo ? p.chamada_tipo === "material_dm" : !!p.pode_lista;
  if (onde && (p.estrategia_assunto || p.chamada_tipo) && (!doMaterial || p.rede_principal !== "instagram")) {
    return [{
      codigo: "isca-fora-do-material",
      corrigir: "este post não é o material salvável do lote: troque o pedido de comentário por uma chamada humana, ligada ao que o post contou (me chama no direct, o link da bio, mandar para alguém); uma chamada só",
      aviso: "o post pede comentário em troca de material sem ser o post do material",
    }];
  }
  // Volta final: o material descrito pelo founder é dele (não é o carrossel em PDF): a régua do material inteiro não vale.
  if (!onde || materialCompleto(p) || p.material_descricao) return [];
  return [{
    codigo: "isca-sem-material",
    corrigir: `o post oferece um material por comentário e as lâminas não entregam o material inteiro (pelo menos ${MIN_ITENS_MATERIAL} itens num checklist ou em passos, num carrossel com conteúdo além da capa e do fecho): tire a oferta e feche com outra chamada, ou entregue o conteúdo inteiro nas lâminas; a chamada nunca ocupa o lugar do conteúdo nem promete o que as lâminas não têm`,
    aviso: "o post promete um material que as lâminas não entregam",
  }];
}

// ---------------------------------------------------------------- roteiro: o caso até o fim

/** O gancho (ou o título) promete dinheiro. Texto sem acento. */
// Uma soma certa ("esse dinheiro", "o prejuízo", "quanto custou"), não a pergunta genérica ("já perdeu dinheiro?").
const PROMETE_DINHEIRO = /(?:^|[^\p{L}])((?:esse|essa|este|esta|desse|dessa|nesse|nessa|o|um|todo|toda|quanto|quanta)\s+(?:dinheiro|grana|prejuizo|rombo|valor)|quanto (?:custou|custava|perdeu|perdia|sumiu|vazou))(?=[^\p{L}]|$)/u;
/** Valor em dinheiro dito ("R$ 1.200", "1.200 reais", "mil reais"). Texto sem acento. */
const VALOR = /r\$\s*\d|\d[\d.,]*\s*(?:mil\s+)?reais|(?:^|[^\p{L}])mil reais/u;

/**
 * O roteiro que promete dinheiro no gancho (ou no título) e não diz quanto: o caso abre e não fecha. Comentário do juiz:
 * "o 'esse dinheiro' do gancho nunca aparece".
 */
export function roteiroSemValor(r: RoteiroVideo): Reprovacao[] {
  const abertura = semAcento([r.gancho, r.gancho_tela, r.titulo].filter(Boolean).join(" \n "));
  const m = PROMETE_DINHEIRO.exec(abertura);
  if (!m) return [];
  const corpo = semAcento([...(r.cenas ?? []).flatMap((c) => [c.fala ?? "", c.tela ?? ""]), r.chamada_final ?? ""].join(" \n "));
  if (VALOR.test(corpo)) return [];
  return [{
    codigo: "caso-sem-valor",
    corrigir: `o gancho fala de dinheiro ("${m[1]}") e nenhuma cena diz quanto: conte o caso até o fim, na ordem (quem é, o que a pessoa disse, o que você achou, quanto era em R$ e o que mudou), antes de qualquer dado geral; sem o valor nas fontes, tire o dinheiro do gancho`,
    aviso: "o vídeo promete um valor em dinheiro e não diz quanto",
  }];
}

/** O gancho do roteiro (falado ou na tela) com "esse"/"isso" sem referente. */
export function roteiroApontaProNada(r: RoteiroVideo): Reprovacao[] {
  for (const [onde, t] of [["o gancho", r.gancho ?? ""], ["o texto de tela do gancho", r.gancho_tela ?? ""]] as const) {
    const pal = apontaProNada(t);
    if (!pal) continue;
    return [{
      codigo: "aponta-pro-nada",
      corrigir: `${onde} usa "${pal}" sem dizer o quê ("${curto(t, 60)}"): quem assiste a frio não sabe a que "${pal}" se refere; diga a coisa com o nome dela (o valor, o objeto, o fato)`,
      aviso: `${onde} fala de "${pal}" sem dizer o quê`,
    }];
  }
  return [];
}

/** Todas as regras de leitura fria do post (o portão junta com as dele). */
export function leituraFria(p: PostGerado, marca: string[] = []): Reprovacao[] {
  return [
    ...narradorTrocado(p),
    ...capaPromete(p),
    ...slideDependeDoVisual(p),
    ...historiaSoNaLegenda(p, marca),
    ...casoForaDeOrdem(p),
    ...tweetSemContraste(p),
    ...ganchoNaoSeEntende(p),
    ...iscaSemMaterial(p),
  ];
}

/** As regras de leitura fria do roteiro. */
export function leituraFriaRoteiro(r: RoteiroVideo): Reprovacao[] {
  return [...roteiroApontaProNada(r), ...roteiroSemValor(r)];
}
