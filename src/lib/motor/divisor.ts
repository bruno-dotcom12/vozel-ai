import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
// Rodada 15C, Fase 2 (Forja, item 1): o divisor de lâminas, depois da pontuação. Lâmina acima do teto se divide em
// lâminas de até 2 frases, uma ideia por lâmina, em vez de a letra encolher; o carrossel cresce até o teto de lâminas do
// formato (o que não couber fica junto, e o portão pede o corte). Rodada 16, texto claro (decisão do Bruno): o teto é
// de 15 palavras com título e texto juntos (a continuação, sem o título, conta só o texto), e o corte é só entre frases
// completas: a frase única longa nunca se parte, nem na vírgula com conectivo (a "frase órfã" do pets); fica inteira e o
// portão pede a reescrita.
// Auditoria da Fase 2 (o divisor picotava a frase): corta só em fim de frase, nunca dentro de fala entre aspas e nunca
// dentro de uma frase (a frase única longa fica inteira e o portão pede a reescrita); a última lâmina (a da chamada) não
// se divide; a continuação herda o título e a cena da lâmina de origem e leva `continua: true`; o grifo vai só para a
// primeira parte que tem o trecho inteiro. Não divide a capa, o print e o fio (o tweet tem a régua dele), a lista nem o
// post de uma lâmina.
import type { PostGerado, SlidePost } from "@/lib/types";
import { ehLaminaDeLista, ehPrint, MAX_FRASES_POR_LAMINA, palavrasDe, palavrasVisiveis, tetoDaLaminaDoPost, tituloVisivel } from "@/lib/qualidade/medidas";
import { MAX_PALAVRAS_CAUSA, palavrasDaLamina } from "./regua";
import { causaCabeComLetraGrande, corpoDaCausa } from "@/lib/render/causa";
import { frasesDaLinha, pontuarLamina } from "./pontuacao";
import { ehBastidor, MAX_LAMINAS_BASTIDOR, TETO_LAMINAS_CARROSSEL } from "./laminas";

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Conectivos que abrem uma oração completa depois da vírgula (o "e" sai no corte; os outros ficam, com maiúscula). */
const CORTE_ORACAO = /,\s+(e|mas|porque|então|só que|aí)\s+|\s+(e)\s+(?=(?:ele|ela|eles|elas|eu|a gente|você|hoje|depois)\s)/giu;
const MIN_PALAVRAS_ORACAO = 4;

/**
 * Fase 3 (prova de pets 3, decisão do Maestro): a frase única acima do teto se corta entre duas orações completas, na
 * vírgula com conectivo (", e", ", mas", ", porque") ou no "e" seguido de sujeito, o mais perto do meio; nunca dentro
 * de aspas nem com uma parte de menos de 4 palavras. Sem corte assim, a frase fica inteira (o portão pede a reescrita).
 * Rodada 16, texto claro: o divisor não usa mais (a decisão do Bruno é cortar só entre frases completas); fica para
 * quem quiser sugerir o corte à reescrita.
 */
export function partirOracoes(f: string, teto: number): string[] {
  if (decisoesBrunoR20Ligada()) return [f];
  if (palavrasDe(f).length <= teto) return [f];
  const aspas = (i: number) => (f.slice(0, i).match(/["“”]/g) ?? []).length % 2 === 1;
  const cortes = [...f.matchAll(CORTE_ORACAO)]
    .map((m) => ({ i: m.index!, fim: m.index! + m[0].length, con: (m[1] ?? m[2] ?? "").toLowerCase() }))
    .filter((c) => !aspas(c.i))
    .filter((c) => palavrasDe(f.slice(0, c.i)).length >= MIN_PALAVRAS_ORACAO && palavrasDe(f.slice(c.fim)).length >= MIN_PALAVRAS_ORACAO);
  if (!cortes.length) return [f];
  const meio = f.length / 2;
  const c = [...cortes].sort((a, b) => Math.abs(a.i - meio) - Math.abs(b.i - meio))[0];
  const a = `${f.slice(0, c.i).trim().replace(/[,;]$/, "")}.`;
  const resto = f.slice(c.fim).trim();
  const b = c.con === "e" ? resto : `${c.con} ${resto}`;
  return [...partirOracoes(a, teto), ...partirOracoes(`${b[0].toUpperCase()}${b.slice(1)}`, teto)];
}

/** As frases completas do corpo (fim de frase de verdade; a fala entre aspas fica inteira). */
const frasesDoCorpo = (texto: string) => texto.split(/\n+/).map((l) => l.trim()).filter(Boolean).flatMap(frasesDaLinha);

/**
 * As frases do corpo em grupos de até `teto` palavras e 2 frases. O primeiro grupo divide a lâmina com o título
 * (`titulo` palavras); os outros são continuação, sem o título.
 */
function grupos(texto: string, teto: number, titulo = 0): string[][] {
  const out: string[][] = [];
  let atual: string[] = [];
  let n = titulo;
  for (const f of frasesDoCorpo(texto)) {
    const k = palavrasDe(f).length;
    if (atual.length && (n + k > teto || atual.length >= MAX_FRASES_POR_LAMINA)) {
      out.push(atual);
      atual = [];
      n = 0;
    }
    atual.push(f);
    n += k;
  }
  if (atual.length) out.push(atual);
  return out;
}

/**
 * A lâmina pode se dividir: corpo de prosa acima do teto. R16 (Vitral, item 4): a lâmina da causa vai até
 * MAX_PALAVRAS_CAUSA e só se divide acima dele ou se não couber com a letra grande em todas as composições da arte.
 */
const divisivel = (s: SlidePost, teto: number, causa = false) => {
  if (ehLaminaDeLista(s)) return false;
  const n = palavrasDe(s.texto ?? "").length;
  // Só se divide o que tem duas frases ou mais: a frase única fica inteira.
  if (frasesDoCorpo(s.texto ?? "").length < 2) return false;
  // Rodada 16 (conserto cirúrgico, item 6): a lâmina da causa conta título e texto, a mesma conta do portão e da prova;
  // a continuação dela herda o título (não é texto novo) e mede só o texto, para o divisor seguir idempotente.
  if (causa) return (s.papel === "causa" ? palavrasDaLamina(s) : n) > MAX_PALAVRAS_CAUSA || (n > teto && !causaCabeComLetraGrande(s.texto ?? ""));
  // Texto claro: título e texto juntos, como a arte mostra.
  return palavrasVisiveis(s) > teto;
};

/**
 * R16: a causa que precisa se dividir vira DUAS lâminas (decisão do Bruno: «parte em duas»), cortadas entre frases ou
 * orações completas no ponto que deixa as duas mais parecidas. Uma frase só, sem corte de oração: fica inteira (o portão
 * pede a reescrita), como nas outras lâminas.
 */
function duasPartes(texto: string): string[][] {
  const unidades = frasesDoCorpo(texto);
  if (unidades.length < 2) return [unidades];
  const n = (us: string[]) => us.reduce((t, f) => t + palavrasDe(f).length, 0);
  let melhor = 1;
  for (let k = 2; k < unidades.length; k++) {
    if (Math.abs(n(unidades.slice(0, k)) - n(unidades.slice(k))) < Math.abs(n(unidades.slice(0, melhor)) - n(unidades.slice(melhor)))) melhor = k;
  }
  return [unidades.slice(0, melhor), unidades.slice(melhor)];
}

/**
 * Auditoria curta (R16): a causa longa sai partida de UMA vez, em quantas partes precisar, cada uma até
 * MAX_PALAVRAS_CAUSA e com a letra grande; antes saíam duas, e a segunda passada partia a continuação de novo (o divisor
 * deixava de ser idempotente). Cada corte segue entre frases ou orações, no ponto que deixa as partes parecidas.
 */
function partesDaCausa(texto: string, teto: number, titulo = 0): string[][] {
  const [a, b] = duasPartes(texto);
  if (!b) return [a];
  // Conserto cirúrgico (item 6): a primeira parte segue sendo a lâmina da causa e leva o título, que conta (`titulo`
  // palavras); sem descontar, a segunda passada a partia de novo.
  const precisa = (us: string[], extra: number) => {
    const t = us.join("\n");
    const n = palavrasDe(t).length;
    return n + extra > MAX_PALAVRAS_CAUSA || (n > teto && !causaCabeComLetraGrande(t));
  };
  return [
    ...(a.length > 1 && precisa(a, titulo) ? partesDaCausa(a.join("\n"), teto, titulo) : [a]),
    ...(b.length > 1 && precisa(b, 0) ? partesDaCausa(b.join("\n"), teto) : [b]),
  ];
}

/** As partes de uma lâmina, cada uma com a pontuação da régua; a continuação herda o título e a cena. */
function partes(s: SlidePost, gs: string[][]): SlidePost[] {
  const semPonto = (f: string) => f.replace(/(?<![.…])[.!]$/, "");
  const textos = gs.map((g) => pontuarLamina(g.map(semPonto).join("\n")));
  // O grifo vai para a primeira parte que tem o trecho inteiro (sem ela, fica na primeira e a arte o ignora).
  const doGrifo = s.visual?.tipo === "grifo" ? Math.max(0, textos.findIndex((t) => normal(t).includes(normal((s.visual as { trecho: string }).trecho)))) : 0;
  // R16: a primeira parte segue sendo a lâmina da causa; a continuação leva só `continua`.
  const papel = s.papel;
  return textos.map((texto, k) => ({
    titulo: s.titulo,
    texto,
    ...(papel && k === 0 ? { papel } : {}),
    ...(s.cena ? { cena: s.cena } : {}),
    ...(s.visual && k === doGrifo ? { visual: s.visual } : {}),
    // Auditoria curta: a continuação que ainda se divide segue continuação na primeira parte.
    ...(k > 0 || s.continua ? { continua: true as const } : {}),
  }));
}

/**
 * O post com as lâminas longas divididas (até `teto` lâminas no total). Puro e idempotente: passar duas vezes dá o
 * mesmo post.
 */
export function dividirLaminas<P extends PostGerado>(p: P, teto = TETO_LAMINAS_CARROSSEL): P {
  if (decisoesBrunoR20Ligada()) return p;
  const slides = p.slides ?? [];
  const ultima = slides.length - 1;
  // A capa e a última (a chamada) nunca se dividem.
  // Fase 3: o teto é o da forma do post (o meme vai até 14). Texto claro: título e texto juntos.
  const tetoCorpo = tetoDaLaminaDoPost(p);
  // R16: a causa e a continuação dela medem pelo teto da causa.
  const causa = (i: number) => corpoDaCausa(slides, i);
  if (slides.length < 3 || ehPrint(p) || !slides.slice(1, ultima).some((s, k) => divisivel(s, tetoCorpo, causa(k + 1)))) return p;
  // Fase 3: o bastidor de founder é carrossel curto (até MAX_LAMINAS_BASTIDOR lâminas).
  let sobra = (ehBastidor(p as never) ? Math.min(teto, MAX_LAMINAS_BASTIDOR) : teto) - slides.length;
  const novos: SlidePost[] = [slides[0]];
  slides.slice(1).forEach((s, k) => {
    if (k + 1 === ultima || sobra <= 0 || !divisivel(s, tetoCorpo, causa(k + 1))) return void novos.push(s);
    let gs = causa(k + 1) ? partesDaCausa(s.texto ?? "", tetoCorpo, s.papel === "causa" ? palavrasDe(s.titulo ?? "").length : 0) : grupos(s.texto ?? "", tetoCorpo, palavrasDe(tituloVisivel(s)).length);
    // O que passa do teto de lâminas fica junto na última parte que cabe.
    if (gs.length - 1 > sobra) gs = [...gs.slice(0, sobra), gs.slice(sobra).flat()];
    if (gs.length < 2) return void novos.push(s);
    sobra -= gs.length - 1;
    novos.push(...partes(s, gs));
  });
  return { ...p, slides: novos };
}
