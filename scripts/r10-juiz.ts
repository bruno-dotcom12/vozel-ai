// Juiz automático da Rodada 10 (Bloco 3, Prisma): dá nota a um post na régua do Bruno (nota 0 a 10, gancho, salvaria,
// mandaria e voz de 1 a 5, aprovaria sim/pouco/refaria). É uma prévia: não substitui a nota do Bruno no /admin/notas.
// A rubrica saiu dos 156 comentários dele (data/qualidade/notas-bruno-r8b.json, versão r8b; as 30 da r8 usaram régua mais
// leve e ficam fora). Calibração: 40 notas separadas para teste (sorteio fixo, estratificado por "aprovaria"); das 116
// do treino saem os exemplos do prompt e um conjunto de ajuste (dev) para mexer na rubrica sem olhar o teste.
//
// O juiz lê texto: a arte vai descrita em palavras (molde, tipo de imagem, elementos visuais), porque o Bruno avaliou a
// arte desenhada e o arquivo das notas guarda só os dados dela. Sonnet 5.5 sem raciocínio; Haiku 4.5 para comparar.
// Custo no custos_ia como prova:r10-juiz (o livro tira o nome do script). Teto deste script: US$ 2.
//
//   npx tsx --tsconfig tsconfig.json scripts/r10-juiz.ts dividir
//   npx tsx --tsconfig tsconfig.json scripts/r10-juiz.ts rodar --conjunto dev|teste --modelo sonnet|haiku [--limite N]
//   npx tsx --tsconfig tsconfig.json scripts/r10-juiz.ts medir --conjunto dev|teste --modelo sonnet|haiku
//   npx tsx --tsconfig tsconfig.json scripts/r10-juiz.ts prompt        (imprime o sistema, sem chamar a IA)
// Saídas em data/qualidade/r10/juiz/. O r10-amostra.ts importa julgar() e paraJuiz().
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { ItemNota } from "@/lib/qualidade/notas";

const RAIZ = process.cwd();
const NOTAS = path.join(RAIZ, "data/qualidade/notas-bruno-r8b.json");
const PASTA = path.join(RAIZ, "data/qualidade/r10/juiz");
const DIVISAO = path.join(PASTA, "divisao.json");
const GASTO = path.join(RAIZ, "data/qualidade/r10/gasto.json");
/** Teto do juiz (calibração) dentro dos US$ 4 da Prisma nesta etapa. */
const TETO_JUIZ_USD = 2;
const TAM_TESTE = 40;
const TAM_DEV = 30;
/** Muda quando a rubrica ou os exemplos mudam: as respostas ficam guardadas por versão. */
/**
 * v1 venceu no dev (erro médio da nota 1,03 e 0,97 em duas rodadas, correlação 0,44 e 0,49). A v3 (nota em dois passos,
 * "núcleo bom começa em 6") deixou passar mais posts, mas os errados: correlação 0,33 (docs/pesquisa/r10-juiz.md).
 */
export const VERSAO_JUIZ = "v1";

export const MODELOS = { sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-4-5" } as const;
export type ModeloJuiz = keyof typeof MODELOS;

// ---------- Notas do Bruno ----------

export interface NotaBruno {
  id: number;
  amostra_versao: string;
  item_id: string;
  aprovaria: "sim" | "pouco" | "refaria";
  nota: number;
  gancho: number;
  salvaria: number;
  mandaria: number;
  voz: number;
  mudaria: string;
  item: ItemNota;
}

export function carregarNotas(): NotaBruno[] {
  const todas = JSON.parse(readFileSync(NOTAS, "utf8")) as NotaBruno[];
  return todas.filter((n) => n.amostra_versao.startsWith("r8b"));
}

const hash = (s: string) => createHash("sha1").update(s).digest("hex");

/**
 * Divisão fixa: em cada grupo de "aprovaria", ordena pelo hash do item e separa a parte proporcional para o teste
 * (40 de 156). Do resto, os EXEMPLOS vão ao prompt e o dev são os 30 primeiros pelo hash entre os que sobraram.
 */
export function dividir(notas: NotaBruno[]): { teste: string[]; treino: string[]; dev: string[] } {
  const teste: string[] = [];
  for (const grupo of ["pouco", "refaria", "sim"] as const) {
    const g = notas.filter((n) => n.aprovaria === grupo).sort((a, b) => hash(`r10-juiz|${a.item_id}`).localeCompare(hash(`r10-juiz|${b.item_id}`)));
    teste.push(...g.slice(0, Math.round((g.length * TAM_TESTE) / notas.length)).map((n) => n.item_id));
  }
  const treino = notas.map((n) => n.item_id).filter((id) => !teste.includes(id));
  const exemplos = new Set(EXEMPLOS.map((e) => e.item_id));
  const dev = treino.filter((id) => !exemplos.has(id)).sort((a, b) => hash(`r10-dev|${a}`).localeCompare(hash(`r10-dev|${b}`))).slice(0, TAM_DEV);
  return { teste, treino, dev };
}

// ---------- O post como o juiz lê ----------

/** O que o juiz precisa saber de um post, além do texto: a arte em palavras e o que se repete na leva. */
export interface ContextoJuiz {
  /** Ganchos e títulos dos outros posts da mesma marca na mesma leva (para "a marca repete a tese"). */
  outrosDaMarca?: string[];
  /** Fórmulas clonadas que este post usa e quantas OUTRAS marcas da leva também usam (contagem do servidor). */
  formulasNaLeva?: { nome: string; outrasMarcas: number }[];
  /** Nomes de personagem deste post que aparecem em OUTRAS marcas da leva. */
  nomesNaLeva?: { nome: string; outrasMarcas: number }[];
  /** Descrição da imagem quando ela é foto real enviada pelo founder (kit). */
  fotoReal?: string;
  /** Molde novo da Rodada 10 (print-x sem círculos, carrossel com elemento visual por slide). */
  moldeNovo?: boolean;
}

const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const frases = (t: string) => t.split(/(?<=[.!?])\s+/).filter((f) => f.trim()).length;

/** Tipo de imagem do item: o arquivo das notas guarda o caminho do R2 (retrato ou capa por IA). */
function imagemDoItem(item: ItemNota, ctx: ContextoJuiz): string {
  if (ctx.fotoReal) return `foto real enviada pelo founder (${ctx.fotoReal})`;
  const foto = item.arte?.foto ?? "";
  if (/\/retratos\//.test(foto)) return "foto do founder gerada por IA (retrato de pessoa inventada, com cara de IA)";
  if (/\/capas\//.test(foto)) return "capa ilustrativa gerada por IA (cena de banco de imagem, sem gente real do negócio)";
  if (item.arte?.post.imagem || item.arte?.post.imagens?.length) return "imagem pronta da marca";
  return "sem imagem";
}

function descreverVisual(v: NonNullable<ItemNota["post"]>["slides"][number] & { visual?: import("@/lib/types").VisualSlide }): string {
  const x = v.visual;
  if (!x) return "";
  if (x.tipo === "numero") return ` [visual: número em destaque "${x.destaque}"${x.legenda ? ` com legenda "${x.legenda}"` : ""}]`;
  if (x.tipo === "checklist") return ` [visual: checklist com caixinhas: ${x.itens.map((i) => `"${i}"`).join(", ")}]`;
  if (x.tipo === "passo") return ` [visual: passo ${x.numero} com ícone${x.icone ? ` ${x.icone}` : ""} e seta]`;
  if (x.tipo === "comparacao") return ` [visual: comparação lado a lado, antes "${x.antes}" x depois "${x.depois}"]`;
  if (x.tipo === "grifo") return ` [visual: trecho grifado "${x.trecho}"]`;
  return ` [visual: foto real do founder${x.grifo ? ` com grifo "${x.grifo}"` : ""}]`;
}

/** A arte descrita em palavras, do jeito que o Bruno a viu no /admin/notas. */
function descreverArte(item: ItemNota, ctx: ContextoJuiz): string {
  const img = imagemDoItem(item, ctx);
  const tpl = item.arte?.post.template ?? "";
  const slides = (item.arte?.post.slides ?? item.post?.slides ?? []) as (NonNullable<ItemNota["post"]>["slides"][number] & { visual?: import("@/lib/types").VisualSlide })[];
  const comVisual = slides.filter((s) => s.visual).length;
  if (item.arte?.origem === "demo") return `Arte desenhada pela própria marca (post real publicado), imagem: ${img}.`;
  switch (item.formato) {
    case "carrossel":
      if (ctx.moldeNovo || comVisual)
        return `Carrossel: capa com ${img} e o gancho; ${comVisual} de ${slides.length} slides com elemento visual além do texto (descrito em cada slide abaixo); os demais no molde de texto.`;
      return `Carrossel: capa com ${img} e o gancho; os slides seguintes estão todos no mesmo molde só de texto (número do slide, título e parágrafo em fundo liso), sem ícone, foto, número em destaque ou caixinha.`;
    case "print-tweet":
      return ctx.moldeNovo
        ? `Card de print de tweet limpo (nome e @ da marca), ${img === "sem imagem" ? "sem imagem" : `com ${img}`}.`
        : "Card de print de tweet com nome e @ da marca, sem imagem, sobre fundo com círculos cinza e uma linha azul solta que parece erro de layout.";
    case "antes-depois":
      return img === "sem imagem" ? "Antes e depois em dois blocos de texto, sem nenhuma foto." : `Antes e depois com ${img}.`;
    case "roteiro":
      return "Roteiro de vídeo (o Bruno leu o roteiro, não há vídeo gravado).";
    default:
      return `${tpl === "citacao" ? "Imagem única com o texto da arte por cima" : `Arte (${tpl || item.formato})`}, imagem: ${img}.`;
  }
}

/** O texto que o juiz lê para um item (post ou roteiro). Contagens em código, para o juiz não errar a conta. */
export function paraJuiz(item: ItemNota, ctx: ContextoJuiz = {}): string {
  const l: string[] = [`Marca: ${item.marca} (nicho: ${item.nicho}) | Formato: ${item.formato} | Rede: ${item.rede}`, `Arte: ${descreverArte(item, ctx)}`];
  if (item.roteiro) {
    const r = item.roteiro;
    l.push(`Título: ${r.titulo} | Duração: ${r.duracao_seg} s`);
    l.push(`Gancho falado (${palavras(r.gancho)} palavras, ${frases(r.gancho)} frase(s)): "${r.gancho}"`);
    if (r.gancho_tela) l.push(`Gancho na tela: "${r.gancho_tela}"`);
    l.push("Cenas:");
    r.cenas.forEach((c, i) => l.push(`  ${i + 1}. fala: "${c.fala}"${c.tela ? ` | tela: "${c.tela}"` : " | tela: (nada)"}`));
    l.push(`Chamada final: "${r.chamada_final ?? ""}"`);
    if (r.dica_gravacao) l.push(`Dica de gravação: ${r.dica_gravacao}`);
    l.push(`Legenda: ${r.legenda ? `"${r.legenda}"` : "(vazia)"}`);
  } else {
    const p = item.post ?? { gancho: item.arte?.post.gancho ?? "", slides: item.arte?.post.slides ?? [], legenda: "", hashtags: item.arte?.post.hashtags ?? [] };
    const slides = (item.arte?.post.slides ?? p.slides) as (NonNullable<ItemNota["post"]>["slides"][number] & { visual?: import("@/lib/types").VisualSlide })[];
    l.push(`Gancho (${palavras(p.gancho)} palavras, ${frases(p.gancho)} frase(s)): "${p.gancho}"`);
    if (item.arte?.post.destaque) l.push(`Grifo na arte: "${item.arte.post.destaque}"`);
    l.push(item.formato === "carrossel" ? "Slides:" : "Texto da arte:");
    slides.forEach((s, i) => {
      const t = [s.titulo, s.texto].filter(Boolean).join(" / ");
      l.push(`  ${i + 1}. ${t ? `"${t}"` : "(vazio)"} (${palavras(t)} palavras)${descreverVisual(s)}`);
    });
    l.push(`Legenda: ${p.legenda ? `"${p.legenda}"` : "(vazia)"}`);
    if (p.hashtags?.length) l.push(`Hashtags: ${p.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}`);
  }
  if (ctx.outrosDaMarca?.length) l.push(`Outros posts desta marca na mesma leva: ${ctx.outrosDaMarca.map((g) => `"${g}"`).join("; ")}`);
  for (const f of ctx.formulasNaLeva ?? []) l.push(`Fórmula: usa ${f.nome}, que também aparece em ${f.outrasMarcas} outra(s) marca(s) da leva.`);
  for (const n of ctx.nomesNaLeva ?? []) l.push(`Nome de personagem: "${n.nome}" também aparece em ${n.outrasMarcas} outra(s) marca(s) da leva.`);
  return l.join("\n");
}

const textoDoItem = (it: ItemNota) =>
  it.roteiro ? [it.roteiro.gancho, it.roteiro.gancho_tela, ...it.roteiro.cenas.map((c) => `${c.fala} ${c.tela ?? ""}`), it.roteiro.chamada_final, it.roteiro.legenda].join("\n") : [it.post?.gancho, ...(it.post?.slides ?? []).map((s) => `${s.titulo} ${s.texto}`), it.post?.legenda].join("\n");

/**
 * Contexto da leva para cada item: os outros posts da marca e as fórmulas e nomes que se repetem entre marcas, como o
 * Bruno viu ao avaliar o estoque em sequência. Contagem em código (repeticao.ts e nomes.ts do Ocre).
 */
export async function contextoDaLeva(itens: ItemNota[]): Promise<Map<string, ContextoJuiz>> {
  const { formulasDoTexto, nomeDaFormula } = await import("@/lib/qualidade/repeticao");
  const { NOMES_COMUNS, NOMES_AMBIGUOS } = await import("@/lib/qualidade/nomes");
  const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nomesDe = (t: string) => {
    const achados = new Set<string>();
    for (const m of t.matchAll(/(?:\b(Seu|Dona|Dr\.|Dra\.|o|a)\s+)?\b([A-ZÁÉÍÓÚÂÊÔÃÕ][a-záéíóúâêôãõç]{2,})\b/g)) {
      const n = semAcento(m[2]);
      if (!NOMES_COMUNS.has(n)) continue;
      if (NOMES_AMBIGUOS.has(n) && !m[1]) continue;
      achados.add(m[2]);
    }
    return achados;
  };
  const porItem = itens.map((it) => ({ it, formulas: formulasDoTexto(textoDoItem(it)), nomes: nomesDe(textoDoItem(it)) }));
  const marcasCom = (pred: (x: (typeof porItem)[number]) => boolean, marca: string) => new Set(porItem.filter((x) => x.it.marca !== marca && pred(x)).map((x) => x.it.marca)).size;
  const mapa = new Map<string, ContextoJuiz>();
  for (const x of porItem) {
    const outros = itens.filter((o) => o.marca === x.it.marca && o.id !== x.it.id).map((o) => (o.roteiro ? o.roteiro.gancho : o.post?.gancho ?? o.arte?.post.gancho ?? "").slice(0, 140));
    const formulasNaLeva = x.formulas.map((f) => ({ nome: nomeDaFormula(f), outrasMarcas: marcasCom((o) => o.formulas.includes(f), x.it.marca) })).filter((f) => f.outrasMarcas > 0);
    const nomesNaLeva = [...x.nomes].map((n) => ({ nome: n, outrasMarcas: marcasCom((o) => o.nomes.has(n), x.it.marca) })).filter((n) => n.outrasMarcas > 0);
    mapa.set(x.it.id, { outrosDaMarca: outros, ...(formulasNaLeva.length ? { formulasNaLeva } : {}), ...(nomesNaLeva.length ? { nomesNaLeva } : {}) });
  }
  return mapa;
}

// ---------- Rubrica e exemplos ----------

/**
 * Exemplos do treino que vão ao prompt (nenhum está no teste: dividir() confere). Espalhados por nota (2 a 8) e formato,
 * com o comentário inteiro do Bruno.
 */
export const EXEMPLOS: { item_id: string }[] = [
  "n-18e1b79e0a", // 2, print-tweet: arte não gerada, "Only quando"
  "q-fab847885e", // 2, imagem única: parede de texto, clichê
  "q-e1d59184ff", // 3, antes e depois de pet sem foto
  "q-61072435ce", // 3, print-tweet de 50 palavras com boa história
  "q-8abcbd611f", // 3, roteiro com clickbait de IA
  "q-0c477b8cc4", // 4, carrossel "Sabe quem...?" com erro técnico
  "q-39a6641ce3", // 4, roteiro que promete o guardanapo e erra o Simples
  "q-349ae1b5a0", // 5, carrossel com erro de lógica (Florianópolis) e tese repetida
  "q-fd5ad5416d", // 5, imagem única: caso excelente em parede de texto
  "q-341d90e04e", // 6, carrossel da falta de energia (dos melhores)
  "q-fc0508adac", // 6, roteiro que encara a objeção de preço
  "q-4e62e0c61a", // 7, print-tweet vulnerável, longo
  "q-c4c3c172f1", // 7, roteiro 31 de 38
  "q-c9e5877b8b", // 8, carrossel com história e checklist, visual fraco
].map((item_id) => ({ item_id }));

export const RUBRICA = `Você é o juiz de qualidade de posts de redes sociais escritos por IA para founders brasileiros de pequenos negócios. Dê a nota que o Bruno, dono do produto, daria. Ele é exigente: a nota média dele é 4,5 de 10 e nenhum post do estoque passou sem edição. Seja tão duro quanto ele.

O que o Bruno mede (de 1 a 5, e a nota geral de 0 a 10):
- gancho: a primeira frase (no post, o texto da capa ou da arte; no vídeo, a primeira fala e o texto na tela) para o scroll? 5 = curto (até 12 palavras, 1 ou 2 frases curtas), concreto, com número, contraste ou tensão real ("38 pessoas, nenhuma onça.", "31 de 38 subiram a média. E os outros 7?", "900 fotos. Entreguei 140."). 4 = curto e curioso, mas dá para afiar. 3 = ok mas morno, ou bom e longo demais (3 frases, mais de 12 palavras, responde a própria pergunta). 2 = título de lista ou tutorial, frase institucional, pergunta genérica com enchimento ("eu entendo, mas olha só"). 1 = clichê vazio, contraditório, sem gancho na arte (só CTA), ou clickbait de IA ("tem uma coisa que ninguém fala que muda tudo").
- salvaria: tem item concreto que dá vontade de guardar? 4 a 5 = checklist, passo a passo, perguntas, valores ou tabela úteis E entregues inteiros. 3 = algo útil, mas genérico, espremido num parágrafo ou incompleto. 2 = quase nada aplicável. 1 = nada para salvar, propaganda disfarçada, ou "salve este post" sem nada para salvar.
- mandaria: alguém mandaria para um amigo, sócio, pai, tutor, casal? 4 = emoção forte ou utilidade clara para alguém específico ("marca aí quem insiste"). 3 = médio. 2 = baixo. 1 = ninguém manda anúncio, FAQ de produto ou parede de texto.
- voz: soa como o founder contando com detalhes concretos dele (lugar, hora, objeto, número, pessoa)? 4 a 5 = história pessoal específica e voz própria. 3 = média. 2 = voz institucional de marca, folder. 1 = texto genérico de IA.

Lista do que derruba a nota (cada item é um defeito que o Bruno apontou várias vezes):
1. Gancho enterrado: a melhor frase está na legenda, no fim ou numa cena do meio, e a capa abre com algo mais fraco. Gancho longo (mais de 12 palavras, 3 frases) ou que entrega a resposta.
2. Nada para salvar: o post fala de um checklist, de "3 perguntas", de uma conta, e não mostra. Ou o "passo a passo" é rotina interna da empresa ou óbvio ("junte os papéis").
3. Sem elemento visual: carrossel com todos os slides no mesmo molde só de texto; tweet sem imagem; antes e depois sem foto; nicho visual (pet, arquitetura, fotografia, turismo, agro, padaria, estética) sem foto do bicho, do lugar, do projeto, do produto. Foto ou capa gerada por IA conta pouco: "cara de IA", "banco de imagem", e pior quando não bate com o tema (savana no Pantanal, planta de arquitetura num post de contabilidade, golden retriever no lugar da shih tzu da história).
4. Parede de texto: print de tweet com mais de 20 palavras (os de 40 a 55 palavras foram nota 2 a 4), arte de imagem única com parágrafo, arte que junta gancho e CTA.
5. Canal errado: público final (tutor de pet, paciente, pais, noivos, turista, freguês, motorista, aluna 40+, morador de bairro) no LinkedIn. LinkedIn é para lição de founder para founder, gestor, RH, B2B. Público desencontrado: lição para outro dono de negócio com CTA para o cliente final, ou o contrário.
6. Fórmula clonada e repetição: "[X] é caro?", "Sabe quem...?", "quase fechei", "cliente chorou", "prefiro perder cliente", ritual da equipe com café, pandemia de 2020, "quem salvou minha X foi Y", origem "em 20XX eu atendia N numa clínica grande e saí". A mesma tese da marca repetida em vários posts ("6ª peça com a mesma mensagem") e o mesmo nome de personagem em várias marcas (Marlene, Camila, Renata, Rogério, Seu Antônio) pesam muito.
7. Promessa quebrada: a capa promete 5 itens e entrega 4; promete "veja a conta" e não mostra; "em duas horas" e o passo diz dois meses; título diz uma coisa e o texto outra.
8. Erro factual ou de lógica que um entendido corrige nos comentários: Simples Nacional sobre o lucro, NR-1 atribuída ao SESI, cor do solo como sinal de acidez, Florianópolis "longe do Sul", números que não batem entre slide e legenda. Risco ético: caso de paciente identificável (nome + diagnóstico, horário), médico admitindo erro, funcionária trabalhando de graça.
9. Bug que impede sair: [PREENCHER] ou placeholder, texto cortado no meio, frase quebrada sem pontuação, palavra em inglês no meio ("Only quando"), rótulo duplicado (ANTES + Antes:), arte não gerada, nome da marca estourando o card, hashtag com erro, aspas soltas.
10. Anúncio disfarçado: FAQ de produto, horário de funcionamento, lista de serviços, autopromoção sem ensinar nada; tiques de IA ("vamos com calma", "sem pressa", "no seu ritmo", "sem enrolação", "né" e "juro" forçados); linguagem que exclui ("você não está sozinha" para todos).

O que sobe a nota: história real com começo, tensão, virada e fim (de preferência com número e nome que a marca tem); objeção do cliente encarada com prova ("Meu pão é mais caro? Sim, uns 20%."); transparência com número próprio ("31 de 38... e os outros 7?"); objeto concreto que vira história (a gaveta com bala e bolinha para quem tem medo); ritual visual com motivo ("Sem foto, não é serviço feito."); checklist útil e coerente com o que a capa promete; CTA no fim coerente com o leitor; direção de arte de verdade (número gigante, contraste, ícone, seta, caixinha, foto real).

Como o Bruno chega na nota geral (0 a 10):
- 8: história bem construída com tensão e virada, gancho forte, item salvável e CTA certo; o que falta é só visual (molde só texto, foto de IA). É o teto do estoque.
- 6 a 7: um ponto forte claro (gancho com número, objeção encarada, tensão real, transparência) e defeitos pequenos e corrigíveis.
- 4 a 5: tema ou história bons, mas 2 ou mais defeitos grandes da lista (gancho enterrado, nada para salvar, sem imagem em nicho visual, canal errado, fórmula ou tese repetida, promessa quebrada, erro factual).
- 3: anúncio disfarçado, tweet longo sem imagem, ou muitos defeitos juntos.
- 1 a 2: bug que impede publicar (placeholder, texto cortado, arte não gerada, parede de texto ilegível) ou clichê vazio sem nada.
- 9 a 10: pronto para postar sem editar, com foto real e direção de arte (ainda não apareceu).
"aprovaria": "sim" só com nota 9 ou 10 (postaria sem editar); "pouco" com nota 6 a 8 (editaria pouco); "refaria" com nota 5 ou menos. A nota 5 é sempre "refaria".

Responda só com JSON, sem nada fora dele, nesta ordem:
{"comentario": "2 a 3 frases secas no jeito do Bruno: o que funciona, o que derruba, a correção principal",
 "checagens": {"gancho_curto_com_tensao": true, "item_salvavel": true, "elemento_visual": true, "canal_certo": true, "sem_formula_repetida": true, "promessa_cumprida": true, "sem_erro_factual": true, "sem_bug": true},
 "gancho": 1, "salvaria": 1, "mandaria": 1, "voz": 1, "nota": 0, "aprovaria": "refaria"}`;

/** O sistema do juiz: rubrica e exemplos com as notas do Bruno (vai em cache de prompt). */
export function sistemaDoJuiz(notas: NotaBruno[], leva: Map<string, ContextoJuiz>): string {
  const porId = new Map(notas.map((n) => [n.item_id, n]));
  const exemplos = EXEMPLOS.map((e, i) => {
    const n = porId.get(e.item_id);
    if (!n) throw new Error(`exemplo ${e.item_id} não está nas notas`);
    return [
      `### Exemplo ${i + 1}`,
      paraJuiz(n.item, leva.get(n.item_id)),
      `Nota do Bruno: nota ${n.nota}, gancho ${n.gancho}, salvaria ${n.salvaria}, mandaria ${n.mandaria}, voz ${n.voz}, aprovaria ${n.aprovaria}.`,
      `Comentário do Bruno: ${n.mudaria.trim()}`,
    ].join("\n");
  });
  return `${RUBRICA}\n\n## Exemplos avaliados pelo Bruno\n\n${exemplos.join("\n\n")}`;
}

// ---------- A chamada ----------

export interface NotaJuiz {
  comentario: string;
  checagens: Record<string, boolean>;
  gancho: number;
  salvaria: number;
  mandaria: number;
  voz: number;
  nota: number;
  aprovaria: "sim" | "pouco" | "refaria";
}

async function validar(v: unknown): Promise<NotaJuiz> {
  const { z } = await import("zod");
  const n15 = z.coerce.number().int().min(1).max(5);
  return z
    .object({
      comentario: z.string().default(""),
      checagens: z.record(z.string(), z.boolean()).default({}),
      gancho: n15,
      salvaria: n15,
      mandaria: n15,
      voz: n15,
      nota: z.coerce.number().int().min(0).max(10),
      aprovaria: z.enum(["sim", "pouco", "refaria"]),
    })
    .parse(v);
}

const clientes = new Map<string, import("@anthropic-ai/sdk").default>();

/**
 * Uma nota do juiz. O sistema (rubrica e exemplos) vai com cache de 5 minutos nos dois modelos (passa do mínimo de
 * 4.096 tokens do Haiku). Sonnet 5.5 sem raciocínio antes da resposta (semRaciocinio, como o editor do motor).
 */
export async function julgar(sistema: string, post: string, modelo: ModeloJuiz = "sonnet", tentativa = 0): Promise<NotaJuiz> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { parametrosDoPedido, linhaUso, modeloNovo, BETA_FALLBACK } = await import("@/lib/llm");
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const { extrairJson } = await import("@/lib/engine/schema");
  const id = MODELOS[modelo];
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error("Sem ANTHROPIC_API_KEY.");
  let c = clientes.get(id);
  if (!c) {
    c = new Anthropic({ apiKey: chave, timeout: 90_000, maxRetries: 2, ...(modeloNovo(id) ? { defaultHeaders: { "anthropic-beta": BETA_FALLBACK } } : {}) });
    clientes.set(id, c);
  }
  const pedido = {
    ...parametrosDoPedido(id, { maxTokens: 1200, semPensar: true }, sistema, `Avalie este post:\n\n${post}`),
    system: [{ type: "text" as const, text: sistema, cache_control: { type: "ephemeral" as const } }],
  };
  const t0 = Date.now();
  const msg = await c.messages.create(pedido as unknown as import("@anthropic-ai/sdk").default.MessageCreateParamsNonStreaming);
  registrarLinhaIa(linhaUso(msg.model || id, "juiz", msg.usage, Date.now() - t0));
  const txt = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    return await validar(extrairJson(txt));
  } catch (e) {
    // Resposta fora do formato (nota fora da faixa, campo faltando): uma nova tentativa, depois desiste.
    if (tentativa > 0) throw e;
    return julgar(sistema, post, modelo, tentativa + 1);
  }
}

// ---------- Gasto local (soma por parte; o livro custos_ia tem o detalhe) ----------

export function lerGasto(): Record<string, number> {
  return existsSync(GASTO) ? (JSON.parse(readFileSync(GASTO, "utf8")) as Record<string, number>) : {};
}
export function somarGasto(parte: string, usd: number): void {
  const g = lerGasto();
  g[parte] = Math.round(((g[parte] ?? 0) + usd) * 1e6) / 1e6;
  mkdirSync(path.dirname(GASTO), { recursive: true });
  writeFileSync(GASTO, JSON.stringify(g, null, 2) + "\n");
}

// ---------- Rodar e medir ----------

const arquivoRespostas = (conjunto: string, modelo: ModeloJuiz) => path.join(PASTA, `respostas-${conjunto}-${modelo}-${VERSAO_JUIZ}.json`);

async function rodar(conjunto: "dev" | "teste", modelo: ModeloJuiz, limite: number) {
  const { medirCusto } = await import("@/lib/llm/medidor");
  const notas = carregarNotas();
  const div = JSON.parse(readFileSync(DIVISAO, "utf8")) as ReturnType<typeof dividir>;
  const leva = await contextoDaLeva(notas.map((n) => n.item));
  const sistema = sistemaDoJuiz(notas, leva);
  const arq = arquivoRespostas(conjunto, modelo);
  const feitas = existsSync(arq) ? (JSON.parse(readFileSync(arq, "utf8")) as Record<string, NotaJuiz & { ms: number; usd: number }>) : {};
  const fila = div[conjunto].filter((id) => !feitas[id]).slice(0, limite);
  const porId = new Map(notas.map((n) => [n.item_id, n]));
  console.log(`${conjunto} ${modelo} ${VERSAO_JUIZ}: ${fila.length} a julgar (${Object.keys(feitas).length} já feitas), sistema com ${sistema.length} caracteres`);
  const uma = async (id: string) => {
    const g = lerGasto();
    if ((g.juiz ?? 0) + 0.03 > TETO_JUIZ_USD) throw new Error(`Teto do juiz: US$ ${(g.juiz ?? 0).toFixed(3)} gastos de ${TETO_JUIZ_USD}.`);
    const n = porId.get(id)!;
    const t0 = Date.now();
    try {
      const { valor, dolares } = await medirCusto(() => julgar(sistema, paraJuiz(n.item, leva.get(id)), modelo));
      somarGasto("juiz", dolares);
      feitas[id] = { ...valor, ms: Date.now() - t0, usd: dolares };
      writeFileSync(arq, JSON.stringify(feitas, null, 1) + "\n");
      console.log(`${id}: juiz ${valor.nota} (${valor.aprovaria}) x Bruno ${n.nota} (${n.aprovaria}), US$ ${dolares.toFixed(4)}`);
    } catch (e) {
      console.error(`${id} falhou: ${e instanceof Error ? e.message : e}`);
      if (e instanceof Error && e.message.startsWith("Teto")) throw e;
    }
  };
  // A primeira sozinha escreve o cache; as outras leem, 4 por vez.
  if (fila.length) await uma(fila[0]);
  for (let i = 1; i < fila.length; i += 4) await Promise.all(fila.slice(i, i + 4).map(uma));
}

const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
function pearson(a: number[], b: number[]) {
  const ma = media(a);
  const mb = media(b);
  const num = a.reduce((s, x, i) => s + (x - ma) * (b[i] - mb), 0);
  const den = Math.sqrt(a.reduce((s, x) => s + (x - ma) ** 2, 0) * b.reduce((s, x) => s + (x - mb) ** 2, 0));
  return den ? num / den : NaN;
}
const postos = (xs: number[]) => {
  const ord = xs.map((x, i) => ({ x, i })).sort((p, q) => p.x - q.x);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < ord.length; ) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1].x === ord[i].x) j++;
    for (let k = i; k <= j; k++) r[ord[k].i] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
};

export interface Medida {
  n: number;
  mae: Record<string, number>;
  maeBase: Record<string, number>;
  vies: Record<string, number>;
  pearsonNota: number;
  spearmanNota: number;
  acertoAprovaria: number;
  acertoBase: number;
  acertoBalanceado: number;
  poucoCertos: string;
  refariaCertos: string;
  acertoPelaNota: number;
}

/** Concordância do juiz com o Bruno num conjunto. Base: chutar a média do treino e "refaria" sempre. */
export function medirConcordancia(pares: { bruno: NotaBruno; juiz: NotaJuiz }[], treino: NotaBruno[]): Medida {
  const campos = ["nota", "gancho", "salvaria", "mandaria", "voz"] as const;
  const mae: Record<string, number> = {};
  const maeBase: Record<string, number> = {};
  const vies: Record<string, number> = {};
  for (const c of campos) {
    const base = media(treino.map((t) => t[c]));
    mae[c] = media(pares.map((p) => Math.abs(p.juiz[c] - p.bruno[c])));
    maeBase[c] = media(pares.map((p) => Math.abs(base - p.bruno[c])));
    vies[c] = media(pares.map((p) => p.juiz[c] - p.bruno[c]));
  }
  // "sim" do juiz conta do lado do "pouco" (os dois são aprováveis com pouca ou nenhuma edição).
  const lado = (a: string) => (a === "refaria" ? "refaria" : "pouco");
  const certo = pares.filter((p) => lado(p.juiz.aprovaria) === lado(p.bruno.aprovaria)).length;
  const pouco = pares.filter((p) => lado(p.bruno.aprovaria) === "pouco");
  const refaria = pares.filter((p) => lado(p.bruno.aprovaria) === "refaria");
  const poucoOk = pouco.filter((p) => lado(p.juiz.aprovaria) === "pouco").length;
  const refariaOk = refaria.filter((p) => lado(p.juiz.aprovaria) === "refaria").length;
  return {
    n: pares.length,
    mae,
    maeBase,
    vies,
    pearsonNota: pearson(pares.map((p) => p.juiz.nota), pares.map((p) => p.bruno.nota)),
    spearmanNota: pearson(postos(pares.map((p) => p.juiz.nota)), postos(pares.map((p) => p.bruno.nota))),
    acertoAprovaria: certo / pares.length,
    acertoBase: refaria.length / pares.length,
    acertoBalanceado: ((pouco.length ? poucoOk / pouco.length : 0) + (refaria.length ? refariaOk / refaria.length : 0)) / 2,
    poucoCertos: `${poucoOk} de ${pouco.length}`,
    refariaCertos: `${refariaOk} de ${refaria.length}`,
    acertoPelaNota: pares.filter((p) => (p.juiz.nota >= 6 ? "pouco" : "refaria") === lado(p.bruno.aprovaria)).length / pares.length,
  };
}

function medir(conjunto: "dev" | "teste", modelo: ModeloJuiz) {
  const notas = carregarNotas();
  const div = JSON.parse(readFileSync(DIVISAO, "utf8")) as ReturnType<typeof dividir>;
  const feitas = JSON.parse(readFileSync(arquivoRespostas(conjunto, modelo), "utf8")) as Record<string, NotaJuiz & { ms: number; usd: number }>;
  const porId = new Map(notas.map((n) => [n.item_id, n]));
  const pares = div[conjunto].filter((id) => feitas[id]).map((id) => ({ bruno: porId.get(id)!, juiz: feitas[id] }));
  const treino = div.treino.map((id) => porId.get(id)!);
  const m = medirConcordancia(pares, treino);
  const usd = Object.values(feitas).map((f) => f.usd);
  const ms = Object.values(feitas).map((f) => f.ms);
  const f2 = (x: number) => x.toFixed(2).replace(".", ",");
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  console.log(`\n${conjunto} ${modelo} ${VERSAO_JUIZ}: ${m.n} itens`);
  console.log("| Medida | Juiz | Chute (média do treino) | Viés do juiz |");
  console.log("|---|---|---|---|");
  for (const c of ["nota", "gancho", "salvaria", "mandaria", "voz"]) console.log(`| Erro médio ${c} | ${f2(m.mae[c])} | ${f2(m.maeBase[c])} | ${m.vies[c] >= 0 ? "+" : ""}${f2(m.vies[c])} |`);
  console.log(`| Correlação da nota (Pearson / Spearman) | ${f2(m.pearsonNota)} / ${f2(m.spearmanNota)} | 0 | |`);
  console.log(`| Acerto refaria x pouco | ${pc(m.acertoAprovaria)} | ${pc(m.acertoBase)} (sempre refaria) | |`);
  console.log(`| Acerto balanceado (média dos dois lados) | ${pc(m.acertoBalanceado)} | 50% | |`);
  console.log(`| "Pouco" do Bruno que o juiz achou / "refaria" que achou | ${m.poucoCertos} / ${m.refariaCertos} | | |`);
  console.log(`| Custo médio e tempo médio por nota | US$ ${media(usd).toFixed(4)} / ${(media(ms) / 1000).toFixed(1)} s | | |`);
  writeFileSync(path.join(PASTA, `medida-${conjunto}-${modelo}-${VERSAO_JUIZ}.json`), JSON.stringify(m, null, 2) + "\n");
  // Os maiores erros, para ajustar a rubrica (só no dev).
  if (conjunto === "dev")
    for (const p of [...pares].sort((a, b) => Math.abs(b.juiz.nota - b.bruno.nota) - Math.abs(a.juiz.nota - a.bruno.nota)).slice(0, 8))
      console.log(`\n${p.bruno.item_id} ${p.bruno.item.formato} ${p.bruno.item.marca}: juiz ${p.juiz.nota} x Bruno ${p.bruno.nota}\n  juiz: ${p.juiz.comentario}\n  Bruno: ${p.bruno.mudaria.slice(0, 300)}`);
}

// ---------- Linha de comando ----------

function carregarEnv() {
  for (const l of readFileSync(path.join(RAIZ, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const argv = process.argv;
const opc = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);

async function principal() {
  carregarEnv();
  mkdirSync(PASTA, { recursive: true });
  const cmd = argv[2];
  if (cmd === "dividir") {
    const notas = carregarNotas();
    const d = dividir(notas);
    const exemplosNoTeste = EXEMPLOS.filter((e) => d.teste.includes(e.item_id));
    if (exemplosNoTeste.length) throw new Error(`Exemplo no teste: ${exemplosNoTeste.map((e) => e.item_id).join(", ")}`);
    writeFileSync(DIVISAO, JSON.stringify(d, null, 1) + "\n");
    const porId = new Map(notas.map((n) => [n.item_id, n]));
    const resumo = (ids: string[]) => `${ids.length} (pouco ${ids.filter((i) => porId.get(i)!.aprovaria === "pouco").length}, nota média ${media(ids.map((i) => porId.get(i)!.nota)).toFixed(2)})`;
    console.log(`teste ${resumo(d.teste)}; treino ${resumo(d.treino)}; dev ${resumo(d.dev)}; exemplos ${EXEMPLOS.length}`);
    return;
  }
  if (cmd === "prompt") {
    const notas = carregarNotas();
    const s = sistemaDoJuiz(notas, await contextoDaLeva(notas.map((n) => n.item)));
    console.log(s);
    console.error(`${s.length} caracteres`);
    return;
  }
  const conjunto = opc("--conjunto") as "dev" | "teste";
  const modelo = (opc("--modelo") ?? "sonnet") as ModeloJuiz;
  if (!["dev", "teste"].includes(conjunto) || !MODELOS[modelo]) throw new Error("Use --conjunto dev|teste e --modelo sonnet|haiku.");
  if (cmd === "rodar") return rodar(conjunto, modelo, Number(opc("--limite")) || Infinity);
  if (cmd === "medir") return medir(conjunto, modelo);
  throw new Error("Use dividir, prompt, rodar ou medir.");
}

// Só roda pela linha de comando (o r10-amostra.ts importa as funções).
if (/r10-juiz\.ts$/.test(argv[1] ?? ""))
  principal()
    .then(() => console.log(`gasto juiz: US$ ${(lerGasto().juiz ?? 0).toFixed(4)} de ${TETO_JUIZ_USD}`))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
