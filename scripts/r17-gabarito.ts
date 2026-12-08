// Rodada 17 (Ocre, Fase 1; pedido em docs/rodada-17/pedido-fase1-ocre.md): o gabarito das notas do Bruno, num formato só
// e com o texto de cada post junto, para a Prisma rodar uma pergunta do avaliador sem procurar arquivo e para a Forja
// refazer a peça no replay da Fase 3. Sem IA, sem rede, sem custo: só lê arquivos do repositório.
//
//   npx tsx scripts/r17-gabarito.ts             grava data/referencias-bruno/gabarito-notas.json e gabarito-notas.md
//   npx tsx scripts/r17-gabarito.ts --conferir  não grava; mostra as contagens e os avisos
//
// Cada nota segue o notaSchema do contrato (src/lib/regras-motor/contrato.ts), conferido a cada execução, mais os campos
// extras descritos em gabarito-notas.md. O texto (`post.texto`) é o que o Bruno leu na página ou no app, sem nota, balde
// nem metadado. O formato foi combinado com a Prisma (06/10). Para nota nova (a página da amostra gera "notas-pagina-v1"),
// acrescente a fonte em `notasDe...` e rode de novo: a partição treino/teste é por hash do post, então não muda o que já
// estava.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { notaSchema, type Balde, type Nota } from "../src/lib/regras-motor/contrato";

const RAIZ = process.cwd();
const SAIDA_JSON = "data/referencias-bruno/gabarito-notas.json";
const SAIDA_MD = "data/referencias-bruno/gabarito-notas.md";
const SEMENTE = "r17-gabarito-v1";
/** Fatia alvo do teste, por estrato (balde x origem x ouro), sorteada pelo hash do post. */
const TESTE_PCT = 0.3;

const conferirApenas = process.argv.includes("--conferir");

// ---------- tipos ----------

type Fonte = "radar" | "r15c" | "r16-texto" | "r16-v2" | "r8b" | "r10-r13";
type OrigemPost = "instagram" | "motor";
/** Como o balde chegou até aqui. "Ouro" são os três primeiros: o Bruno marcou ou aprovou. */
type RotuloOrigem = "marcado" | "marcado-escala-antiga" | "tabela-aprovada" | "inferido";
type Certeza = "alta" | "media" | "baixa";

interface Lamina {
  n: number;
  titulo?: string;
  texto?: string;
  /** A página não mostra o título da lâmina que continua a frase da anterior (R16). */
  continua?: boolean;
}
interface Fala {
  n: number;
  fala: string;
  tela?: string;
}
interface PostTexto {
  tipo: string;
  gancho: string | null;
  laminas?: Lamina[];
  falas?: Fala[];
  legenda: string;
  chamada_final: string | null;
  /** Tudo na ordem de leitura, como a página mostrou ao Bruno. É o que a pergunta do avaliador lê. */
  texto: string;
  palavras: number;
}

interface Extras {
  fonte: Fonte;
  rodada: string;
  origem_post: OrigemPost;
  rotulo_origem: RotuloOrigem;
  rotulo_certeza: Certeza;
  /** Só nos inferidos: de onde o balde saiu. */
  rotulo_porque?: string;
  parte: "treino" | "teste";
  post: PostTexto;
  /** Onde a peça do motor vive (pasta relativa da amostra, ou o arquivo de notas que a traz embutida). */
  amostra?: string;
  peca_embutida?: boolean;
  /** Arquivo da pauta e id do post dentro dele (peças do motor com pauta em disco). */
  pauta_arquivo?: string;
  pauta_post_id?: string;
  /** O id que o arquivo de notas original usa para o item. */
  id_item: string;
  cartao?: number;
  usuario?: string | null;
  permalink?: string | null;
  multiplo?: number | null;
  motivos?: string[];
  serve_de_referencia?: string | null;
  subnotas?: { gancho: number; salvaria: number; mandaria: number; voz: number };
  exemplo_ouro?: boolean;
}
type NotaGabarito = Nota & Extras;

// Entradas (só o que a leitura usa).
interface CartaoRadar {
  n: number;
  id: string;
  repeticao: boolean;
  origem: OrigemPost;
  rodada: string | null;
  nicho: string;
  formato: string;
  usuario: string | null;
  permalink: string | null;
  multiplo: number | null;
  balde: Balde | null;
  nota: number | null;
  motivos: string[];
  frase: string | null;
  referencia_design: boolean;
}
interface PropostaBalde {
  n: number;
  id: string;
  balde_proposto: string;
  nota_proposta: number | null;
  serve_de_referencia: string | null;
  bruno_confirma: string | null;
}
interface FraseComTexto {
  n: number;
  id: string;
  laminas: string[];
  legenda: string;
}
interface AvaliacaoAmostra {
  id: string;
  vaga?: number;
  nicho: string;
  formato: string;
  balde?: Balde;
  balde_inferido?: Balde;
  nota?: number;
  frase: string;
}
interface Pauta {
  nicho: string;
  analise: { posts?: PautaPost[]; roteiros?: PautaPost[] };
}
interface PautaPost {
  id: string;
  gancho?: string;
  slides?: { titulo?: string; texto?: string; continua?: boolean }[];
  cenas?: { fala?: string; tela?: string }[];
  legendas?: { instagram?: string };
  legenda?: string;
  chamada_final?: string;
}
interface NotaAntiga {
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
  exemplo_ouro: boolean;
  item: {
    tipo: string;
    nicho: string;
    formato: string;
    post?: { gancho?: string; slides?: { titulo?: string; texto?: string }[]; legenda?: string };
    roteiro?: { gancho?: string; cenas?: { fala?: string; tela?: string }[]; chamada_final?: string; legenda?: string };
  };
}

// ---------- utilitários ----------

const ler = <T>(rel: string): T => JSON.parse(readFileSync(path.join(RAIZ, rel), "utf8")) as T;
const limpar = (s: string | null | undefined): string => (s ?? "").replace(/\r\n?/g, "\n").trim();
const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
const contarPalavras = (s: string) => (s.match(/\S+/g) ?? []).length;
const avisos: string[] = [];
const aviso = (m: string) => avisos.push(m);

/** Minúsculas, sem acento e sem pontuação, para comparar uma citação do Bruno com o texto do post. */
const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// ---------- o texto do post, como o Bruno leu ----------

interface Partes {
  tipo: string;
  gancho: string | null;
  laminas?: Lamina[];
  falas?: Fala[];
  legenda: string;
  chamada_final: string | null;
  /** O app antigo (r8b a r13) mostrava a chamada final do roteiro; as páginas da r15 em diante não. */
  mostrarChamada?: boolean;
}

function montarPost(p: Partes): PostTexto {
  const blocos: string[] = [];
  if (p.falas?.length) {
    if (p.gancho) blocos.push(`Gancho: ${p.gancho}`);
    for (const f of p.falas) blocos.push([`Fala ${f.n}: ${f.fala}`, f.tela ? `Na tela: ${f.tela}` : ""].filter(Boolean).join("\n"));
    if (p.mostrarChamada && p.chamada_final) blocos.push(`Chamada final: ${p.chamada_final}`);
  }
  for (const l of p.laminas ?? []) {
    const linhas = [l.continua ? "" : (l.titulo ?? ""), l.texto ?? ""].map(limpar).filter(Boolean);
    if (linhas.length) blocos.push([`Lâmina ${l.n}`, ...linhas].join("\n"));
  }
  if (p.legenda) blocos.push(`Legenda\n${p.legenda}`);
  const texto = blocos.join("\n\n");
  return {
    tipo: p.tipo,
    gancho: p.gancho,
    ...(p.laminas?.length ? { laminas: p.laminas } : {}),
    ...(p.falas?.length ? { falas: p.falas } : {}),
    legenda: p.legenda,
    chamada_final: p.chamada_final,
    texto,
    palavras: contarPalavras(texto),
  };
}

/** Post de pauta (r15 a r16): lâmina com título e texto, ou roteiro com falas; legenda do Instagram. */
function postDePauta(p: PautaPost, tipo: string): PostTexto {
  const legenda = limpar(p.legendas?.instagram ?? p.legenda);
  const gancho = limpar(p.gancho) || null;
  const chamada_final = limpar(p.chamada_final) || null;
  if (p.cenas?.length) {
    const falas = p.cenas.map((c, i) => ({ n: i + 1, fala: limpar(c.fala), ...(limpar(c.tela) ? { tela: limpar(c.tela) } : {}) }));
    return montarPost({ tipo, gancho, falas, legenda, chamada_final });
  }
  const laminas = (p.slides ?? []).map((s, i) => ({
    n: i + 1,
    ...(limpar(s.titulo) ? { titulo: limpar(s.titulo) } : {}),
    ...(limpar(s.texto) ? { texto: limpar(s.texto) } : {}),
    ...(s.continua ? { continua: true } : {}),
  }));
  return montarPost({ tipo, gancho, laminas, legenda, chamada_final });
}

// ---------- índice das pautas (id da peça = prefixo + sha1("nicho|id do post")[:10]) ----------

interface AchadoPauta {
  arquivo: string;
  post: PautaPost;
}
function indicePautas(pasta: string, prefixo: string): Map<string, AchadoPauta> {
  const idx = new Map<string, AchadoPauta>();
  for (const nome of readdirSync(path.join(RAIZ, pasta)).filter((f) => f.endsWith(".json") && !f.startsWith("escolhidos")).sort()) {
    const arquivo = `${pasta}/${nome}`;
    const d = ler<Pauta>(arquivo);
    for (const p of [...(d.analise.posts ?? []), ...(d.analise.roteiros ?? [])]) {
      idx.set(prefixo + sha1(`${d.nicho}|${p.id}`).slice(0, 10), { arquivo, post: p });
    }
  }
  return idx;
}

// ---------- as fontes ----------

const baseNota = (n: Omit<Nota, "laminas" | "referencia_design" | "frase"> & Partial<Pick<Nota, "laminas" | "referencia_design" | "frase">>): Nota =>
  notaSchema.parse({ laminas: [], referencia_design: false, frase: "", ...n });

/** Lâmina que o Bruno citou pelo número, ou pela capa e pela última (conferido à mão nas frases). */
const LAMINAS_CITADAS: Record<string, { n: number | "ultima"; frase: string }[]> = {
  "r16-9cdb020e02": [{ n: 4, frase: "Lâmina 4 ('Eu parei com ela por 40 minutos e ensinei só a levantar de uma cadeira com controle') não está humanizada." }],
  "r16-29aeab0876": [{ n: 3, frase: "Lâmina 3: 'Por que a erva queima' numa fonte e 'a minha boca?' em outra, dentro do mesmo texto." }],
  "r16-f6aee9dec6": [{ n: 1, frase: "Gancho ruim porque a capa não tem imagem: a pessoa tem de arrastar para ver uma imagem; a frase com imagem no fundo, como nos outros." }],
  "r16-eb1b96a83b": [{ n: 1, frase: "Gancho: não entendi nada, muito ruim, sem imagem ('Vânia apagou a mensagem de cobrança da mensalidade antes de enviar': quem envia? é só apagar?)." }],
  "r15c-3e2d38fe88": [{ n: "ultima", frase: "o ultimo post / call to action ficou ruim, nao convidou para assinar a creche, a fonte esta pequena para a pessoa escrever oq o cachorro aprontou" }],
};

function laminasCitadas(id: string, post: PostTexto): Nota["laminas"] {
  const total = post.laminas?.length ?? 0;
  return (LAMINAS_CITADAS[id] ?? []).map((c) => ({ n: c.n === "ultima" ? total : c.n, frase: c.frase }));
}

/** Radar (05/10): 85 cartões com frase. 14 com balde dele, 69 com a proposta da Prisma que ele aprovou, 2 incertos fora. */
function notasDoRadar(): NotaGabarito[] {
  const cartoes = ler<{ avaliacoes: CartaoRadar[] }>("data/referencias-bruno/avaliacoes-bruno.json").avaliacoes;
  const propostas = new Map(ler<{ propostas: PropostaBalde[] }>("data/referencias-bruno/fase1/tabela-baldes.json").propostas.map((p) => [p.id, p]));
  const textos = new Map(ler<FraseComTexto[]>("data/referencias-bruno/fase1/frases-com-texto.json").map((t) => [t.id, t]));
  const pautasR15 = indicePautas("data/qualidade/r15/amostra/pautas", "r15-");
  const saida: NotaGabarito[] = [];
  for (const c of cartoes) {
    const frase = limpar(c.frase);
    if (!frase || c.repeticao) continue;
    let balde: Balde | null = c.balde;
    let rotulo: RotuloOrigem = "marcado";
    let nota: number | null = c.nota;
    let serve: string | null = null;
    if (!balde) {
      const pr = propostas.get(c.id);
      if (!pr) {
        aviso(`radar: cartão ${c.n} (${c.id}) tem frase, não tem balde e não está na tabela de baldes: fora do gabarito.`);
        continue;
      }
      if (pr.balde_proposto === "incerto") {
        aviso(`radar: cartão ${c.n} (${c.id}) ficou sem balde ("incerto" na tabela que o Bruno aprovou): fora do gabarito.`);
        continue;
      }
      if (!/^ok/i.test(pr.bruno_confirma ?? "")) aviso(`radar: cartão ${c.n} (${c.id}): "${pr.bruno_confirma}" na confirmação da tabela.`);
      balde = pr.balde_proposto === "jogaria fora" ? "jogaria" : (pr.balde_proposto as Balde);
      rotulo = "tabela-aprovada";
      nota = pr.nota_proposta;
      serve = pr.serve_de_referencia;
    }
    const t = textos.get(c.id);
    if (!t) {
      aviso(`radar: cartão ${c.n} (${c.id}) sem texto em frases-com-texto.json: fora do gabarito.`);
      continue;
    }
    // Peça do motor: a pauta traz título, texto, tela e legenda (o frases-com-texto concorda onde tem texto, conferido
    // abaixo, mas vem vazio no roteiro). Post de Instagram: o texto lido das imagens e a legenda, como estão no arquivo.
    const achado = c.origem === "motor" ? pautasR15.get(c.id) : undefined;
    if (c.origem === "motor" && !achado) throw new Error(`radar: pauta r15 de ${c.id} não achada`);
    const textosLam = t.laminas.map(limpar).filter(Boolean);
    const post = achado
      ? postDePauta(achado.post, c.formato)
      : montarPost({
          tipo: c.formato,
          gancho: null,
          laminas: textosLam.map((x, i) => ({ n: i + 1, texto: x })),
          legenda: limpar(t.legenda),
          chamada_final: null,
        });
    if (achado && textosLam.length && normalizar(textosLam.join(" ")) !== normalizar((post.laminas ?? []).map((l) => `${l.titulo ?? ""} ${l.texto ?? ""}`).join(" "))) {
      aviso(`radar: cartão ${c.n} (${c.id}): o texto de frases-com-texto.json difere da pauta r15; vale a pauta.`);
    }
    saida.push({
      ...baseNota({
        id: `radar-${c.id}`,
        post_id: c.id,
        nicho: c.nicho,
        formato: c.formato,
        balde,
        ...(nota !== null ? { nota } : {}),
        frase,
        referencia_design: c.referencia_design,
      }),
      fonte: "radar",
      rodada: c.origem === "motor" ? "r15" : "radar",
      origem_post: c.origem,
      rotulo_origem: rotulo,
      rotulo_certeza: "alta",
      parte: "treino",
      post,
      id_item: c.id,
      cartao: c.n,
      usuario: c.usuario,
      permalink: c.permalink,
      multiplo: c.multiplo,
      motivos: c.motivos,
      serve_de_referencia: serve,
      ...(c.origem === "motor"
        ? { amostra: "data/qualidade/r15/amostra", ...(achado ? { pauta_arquivo: achado.arquivo, pauta_post_id: achado.post.id } : {}) }
        : {}),
    });
  }
  return saida;
}

/** r15c (06/10): 10 posts do motor, balde e nota marcados por ele; o texto vem da pauta da amostra. */
function notasDaR15c(): NotaGabarito[] {
  const arq = ler<{ avaliacoes: (AvaliacaoAmostra & { balde: Balde })[] }>("data/referencias-bruno/avaliacoes-amostra-r15c.json");
  const pautas = indicePautas("data/qualidade/r15c/amostra/pautas", "r15c-");
  return arq.avaliacoes.map((a) => {
    const achado = pautas.get(a.id);
    if (!achado) throw new Error(`r15c: pauta de ${a.id} não achada`);
    const post = postDePauta(achado.post, a.formato);
    return {
      ...baseNota({
        id: `r15c-${a.id.replace(/^r15c-/, "")}`,
        post_id: a.id,
        ...(a.vaga ? { vaga: a.vaga } : {}),
        nicho: a.nicho,
        formato: a.formato,
        balde: a.balde,
        ...(a.nota !== undefined ? { nota: a.nota } : {}),
        frase: limpar(a.frase),
        laminas: laminasCitadas(a.id, post),
      }),
      fonte: "r15c" as const,
      rodada: "r15c",
      origem_post: "motor" as const,
      rotulo_origem: "marcado" as const,
      rotulo_certeza: "alta" as const,
      parte: "treino" as const,
      post,
      id_item: a.id,
      amostra: "data/qualidade/r15c/amostra",
      pauta_arquivo: achado.arquivo,
      pauta_post_id: achado.post.id,
    };
  });
}

/** r16, leitura do texto (v1, sem imagem): ele não marcou balde; o Maestro tirou da frase. */
function notasDaR16Texto(): NotaGabarito[] {
  const arq = ler<{ avaliacoes: AvaliacaoAmostra[] }>("data/referencias-bruno/avaliacoes-texto-r16.json");
  const v1 = indicePautas("data/qualidade/r16/amostra/pautas-v1", "r16-");
  // O roteiro de SaaS é o mesmo nas duas leituras; a pasta pautas-v1 não tem o nicho, a v2 tem a mesma peça.
  const v2 = indicePautas("data/qualidade/r16/amostra/pautas-v2", "r16-");
  return arq.avaliacoes.map((a) => {
    const achado = v1.get(a.id) ?? v2.get(a.id);
    if (!achado) throw new Error(`r16-texto: pauta de ${a.id} não achada`);
    const post = postDePauta(achado.post, a.formato);
    return {
      ...baseNota({
        id: `r16-texto-${a.id}`,
        post_id: a.id,
        ...(a.vaga ? { vaga: a.vaga } : {}),
        nicho: a.nicho,
        formato: a.formato,
        balde: a.balde_inferido as Balde,
        frase: limpar(a.frase),
        laminas: laminasCitadas(a.id, post),
      }),
      fonte: "r16-texto" as const,
      rodada: "r16-texto",
      origem_post: "motor" as const,
      rotulo_origem: "inferido" as const,
      rotulo_certeza: "media" as const,
      rotulo_porque: "Ele leu o texto sem imagem e mandou as frases no chat sem marcar balde; o Maestro inferiu o balde da frase (jogaria só com crítica, editaria com ressalva, postaria com elogio).",
      parte: "treino" as const,
      post,
      id_item: a.id,
      amostra: "data/qualidade/r16/amostra",
      pauta_arquivo: achado.arquivo,
      pauta_post_id: achado.post.id,
    };
  });
}

/** Regra B1 da tabela de baldes (docs: analise-avaliacoes-v1.md) aplicada às frases da r16-v2, que não trazem balde. */
const V2_INFERIDO: Record<string, { balde: Balde; certeza: Certeza; porque: string }> = {
  "r16-0f72c3c041": { balde: "editaria", certeza: "baixa", porque: "gostou das imagens e do gancho, mas diz que a história não está boa, que faltou história e que a voz não é humana" },
  "r16-9cdb020e02": { balde: "editaria", certeza: "media", porque: "'Tá bom'; pede humanizar a lâmina 4, uma fonte melhor e fluidez entre as lâminas" },
  "r16-29aeab0876": { balde: "editaria", certeza: "media", porque: "'A história está boa'; só aponta a fonte que muda dentro do texto e pede uma história por vez" },
  "r16-f6aee9dec6": { balde: "editaria", certeza: "media", porque: "'História legal mas confusa'; reclama do gancho sem imagem na capa e de quem pediu a matrícula" },
  "r16-eb1b96a83b": { balde: "jogaria", certeza: "media", porque: "'não entendi nada, muito ruim'; só elogia a chamada final e a forma de contar" },
  "r16-a7a00f7d31": { balde: "editaria", certeza: "media", porque: "'Legal a história'; pede para aprofundar" },
  "r16-959d833882": { balde: "postaria", certeza: "alta", porque: "'Gostei... Um bom post', sem pedir mudança; também marca como referência de design" },
  "r16-41f0f1230a": { balde: "editaria", certeza: "baixa", porque: "'Não entendi a história', mas elogia fotos e fontes e diz 'continue'" },
};

/** r16-v2 (06/10, com arte): só frases, sem balde nem nota. Pets e fintech têm `id_v2`; as notas usam esses ids. */
function notasDaR16V2(): NotaGabarito[] {
  const arq = ler<{ avaliacoes: AvaliacaoAmostra[] }>("data/referencias-bruno/avaliacoes-amostra-r16-v2.json");
  const v2 = indicePautas("data/qualidade/r16/amostra/pautas-v2", "r16-");
  return arq.avaliacoes.map((a) => {
    const achado = v2.get(a.id);
    const inf = V2_INFERIDO[a.id];
    if (!achado || !inf) throw new Error(`r16-v2: pauta ou balde de ${a.id} não achado`);
    const post = postDePauta(achado.post, a.formato);
    return {
      ...baseNota({
        id: `r16-v2-${a.id}`,
        post_id: a.id,
        ...(a.vaga ? { vaga: a.vaga } : {}),
        nicho: a.nicho,
        formato: a.formato,
        balde: inf.balde,
        frase: limpar(a.frase),
        laminas: laminasCitadas(a.id, post),
        referencia_design: a.id === "r16-959d833882",
      }),
      fonte: "r16-v2" as const,
      rodada: "r16-v2",
      origem_post: "motor" as const,
      rotulo_origem: "inferido" as const,
      rotulo_certeza: inf.certeza,
      rotulo_porque: `Ele falou por áudio, sem marcar balde nem nota; balde tirado da frase (Ocre, regra B1 da tabela de baldes): ${inf.porque}.`,
      parte: "treino" as const,
      post,
      id_item: a.id,
      amostra: "data/qualidade/r16/amostra",
      pauta_arquivo: achado.arquivo,
      pauta_post_id: achado.post.id,
    };
  });
}

/** Escala antiga do app (src/lib/qualidade/notas.ts): "Sim", "Editaria pouco", "Refaria" = postaria, editaria, jogaria. */
const BALDE_ANTIGO: Record<NotaAntiga["aprovaria"], Balde> = { sim: "postaria", pouco: "editaria", refaria: "jogaria" };

function notasAntigas(arquivo: string, fonte: "r8b" | "r10-r13"): NotaGabarito[] {
  return ler<NotaAntiga[]>(arquivo).map((a) => {
    const it = a.item;
    const rodada = a.amostra_versao.split("-")[0];
    const post = it.roteiro
      ? montarPost({
          tipo: it.formato,
          gancho: limpar(it.roteiro.gancho) || null,
          falas: (it.roteiro.cenas ?? []).map((c, i) => ({ n: i + 1, fala: limpar(c.fala), ...(limpar(c.tela) ? { tela: limpar(c.tela) } : {}) })),
          legenda: limpar(it.roteiro.legenda),
          chamada_final: limpar(it.roteiro.chamada_final) || null,
          mostrarChamada: true,
        })
      : montarPost({
          tipo: it.formato,
          gancho: limpar(it.post?.gancho) || null,
          laminas: (it.post?.slides ?? []).map((s, i) => ({
            n: i + 1,
            ...(limpar(s.titulo) ? { titulo: limpar(s.titulo) } : {}),
            ...(limpar(s.texto) ? { texto: limpar(s.texto) } : {}),
          })),
          legenda: limpar(it.post?.legenda),
          chamada_final: null,
        });
    return {
      ...baseNota({
        id: `${fonte}-${a.item_id}`,
        post_id: a.item_id,
        nicho: it.nicho,
        formato: it.formato,
        balde: BALDE_ANTIGO[a.aprovaria],
        nota: a.nota,
        frase: limpar(a.mudaria),
      }),
      fonte,
      rodada,
      origem_post: "motor" as const,
      rotulo_origem: "marcado-escala-antiga" as const,
      rotulo_certeza: "alta" as const,
      parte: "treino" as const,
      post,
      id_item: a.item_id,
      amostra: arquivo,
      peca_embutida: true,
      subnotas: { gancho: a.gancho, salvaria: a.salvaria, mandaria: a.mandaria, voz: a.voz },
      exemplo_ouro: a.exemplo_ouro,
    };
  });
}

// ---------- partição treino/teste ----------

const ehOuro = (n: NotaGabarito) => n.rotulo_origem !== "inferido";

/**
 * Por post (nunca o mesmo post dos dois lados), estratificada por ouro x balde x origem, ordenada pelo hash com semente.
 * Postaria e jogaria de ouro são as duas classes que a validação compara: cada uma leva ao teste ao menos
 * MINIMO_TESTE posts (ou metade, se o estrato for menor), para a taxa de acerto não depender de 3 ou 4 posts. É o caso
 * da postaria de origem motor, a classe rara.
 */
const MINIMO_TESTE = 6;
function particionar(notas: NotaGabarito[]) {
  const porPost = new Map<string, NotaGabarito[]>();
  for (const n of notas) porPost.set(n.post_id, [...(porPost.get(n.post_id) ?? []), n]);
  const estratos = new Map<string, { ids: string[]; claro: boolean }>();
  for (const [postId, grupo] of porPost) {
    const mestre = grupo.find(ehOuro) ?? grupo[0];
    const chave = `${ehOuro(mestre) ? "ouro" : "inferido"}|${mestre.balde}|${mestre.origem_post}`;
    const e = estratos.get(chave) ?? { ids: [], claro: ehOuro(mestre) && mestre.balde !== "editaria" };
    e.ids.push(postId);
    estratos.set(chave, e);
  }
  const teste = new Set<string>();
  for (const { ids, claro } of estratos.values()) {
    ids.sort((a, b) => sha1(`${SEMENTE}|${a}`).localeCompare(sha1(`${SEMENTE}|${b}`)));
    const base = Math.round(ids.length * TESTE_PCT);
    const alvo = ids.length < 2 ? 0 : Math.max(1, base, claro ? Math.min(MINIMO_TESTE, Math.ceil(ids.length / 2)) : 0);
    for (const id of ids.slice(0, alvo)) teste.add(id);
  }
  for (const n of notas) n.parte = teste.has(n.post_id) ? "teste" : "treino";
}

// ---------- conferência da citação do Bruno contra o texto ligado ----------

function conferirCitacoes(notas: NotaGabarito[]) {
  for (const n of notas.filter((x) => x.fonte === "r15c" || x.fonte === "r16-texto" || x.fonte === "r16-v2")) {
    const trechos = [...n.frase.matchAll(/['‘’"“”]([^'‘’"“”]{12,})['‘’"“”]/g)].flatMap((m) => m[1].split(/\.{2,}|…/)).map(normalizar).filter((t) => t.length >= 12);
    if (!trechos.length) continue;
    const alvo = normalizar(n.post.texto);
    const achados = trechos.filter((t) => alvo.includes(t)).length;
    // Ele cita de memória ("pra" por "para"), então só avisa quando nenhum trecho aparece.
    if (achados === 0) aviso(`${n.id}: nenhum dos ${trechos.length} trechos entre aspas da frase aparece no texto ligado (conferir se é o texto que ele leu).`);
  }
}

// ---------- contagens e o .md ----------

const contar = <T extends string>(xs: T[]) => xs.reduce<Record<string, number>>((acc, x) => ((acc[x] = (acc[x] ?? 0) + 1), acc), {});
const tabela = (cab: string[], linhas: (string | number)[][]) =>
  [`| ${cab.join(" | ")} |`, `|${cab.map(() => "---").join("|")}|`, ...linhas.map((l) => `| ${l.join(" | ")} |`)].join("\n");

const BALDES_ORDEM: Balde[] = ["postaria", "editaria", "jogaria"];
const FONTES_ORDEM: Fonte[] = ["radar", "r15c", "r16-texto", "r16-v2", "r8b", "r10-r13"];
const DESCRICAO_FONTE: Record<Fonte, string> = {
  radar: "cartões do radar (05/10): 95 posts reais que viralizaram e 10 peças da r15; `avaliacoes-bruno.json`, texto em `fase1/frases-com-texto.json`",
  r15c: "amostra r15c (06/10): 10 posts do motor com balde e nota; `avaliacoes-amostra-r15c.json`",
  "r16-texto": "r16, leitura só do texto (06/10): 8 posts, sem balde (o Maestro inferiu); `avaliacoes-texto-r16.json`",
  "r16-v2": "r16 v2, com arte (06/10): 8 posts, por áudio, sem balde nem nota; `avaliacoes-amostra-r16-v2.json`",
  r8b: "notas antigas da r8 e r8b (setembro): escala Sim / Editaria pouco / Refaria; `data/qualidade/notas-bruno-r8b.json`",
  "r10-r13": "notas antigas da r10 e r13: mesma escala antiga; `data/qualidade/r14/juiz/notas-bruno-r10-r13.json`",
};

function gerarMd(notas: NotaGabarito[]): string {
  const ouro = notas.filter(ehOuro);
  const postsUnicos = new Set(notas.map((n) => n.post_id)).size;
  const porFonteBalde = FONTES_ORDEM.map((f) => {
    const doF = notas.filter((n) => n.fonte === f);
    return [f, doF.length, ...BALDES_ORDEM.map((b) => doF.filter((n) => n.balde === b).length)];
  });
  const formatos = contar(notas.map((n) => n.formato));
  const porFormato = Object.entries(formatos)
    .sort((a, b) => b[1] - a[1])
    .map(([f, q]) => [f, q, ...BALDES_ORDEM.map((b) => notas.filter((n) => n.formato === f && n.balde === b).length)]);
  const celulas = (lista: NotaGabarito[]) =>
    (["motor", "instagram"] as OrigemPost[]).flatMap((o) =>
      BALDES_ORDEM.map((b) => [o, b, lista.filter((n) => n.origem_post === o && n.balde === b && n.parte === "teste").length, lista.filter((n) => n.origem_post === o && n.balde === b && n.parte === "treino").length]),
    );
  const origens = contar(notas.map((n) => n.rotulo_origem));
  const jogariaMotorTeste = ouro.filter((n) => n.parte === "teste" && n.origem_post === "motor" && n.balde === "jogaria").length;
  const postariaMotorTeste = ouro.filter((n) => n.parte === "teste" && n.origem_post === "motor" && n.balde === "postaria").length;
  return `# Gabarito das notas do Bruno (R17, Ocre)

Gerado por \`scripts/r17-gabarito.ts\` (sem IA, sem custo). Arquivo: \`data/referencias-bruno/gabarito-notas.json\`. Para a Prisma validar a pergunta
proposta (parte de teste) e para o replay da Fase 3. **${notas.length} notas sobre ${postsUnicos} posts** (o roteiro de SaaS da r16 tem nota na leitura do
texto e na v2; os dois ficam juntos).

## Formato (combinado com a Prisma)
Cada nota é o \`notaSchema\` do contrato (conferido a cada execução) mais: \`fonte\`, \`rodada\`, \`origem_post\`, \`rotulo_origem\`, \`rotulo_certeza\`,
\`parte\`, \`post\`, \`id_item\` e, conforme o caso, \`amostra\`, \`pauta_arquivo\`, \`pauta_post_id\`, \`usuario\`, \`permalink\`, \`multiplo\`, \`motivos\`,
\`serve_de_referencia\`, \`subnotas\`, \`exemplo_ouro\`, \`rotulo_porque\`.
- \`id\`: \`<fonte>-<post_id>\`. \`post_id\`: o id da peça (o mesmo do nome das artes: \`r16-0f72c3c041-s1.png\`). \`formato\` fica como o arquivo de origem trouxe
  (o radar usa "imagem"; a Prisma normaliza para "imagem-unica"). \`balde\` só com o enum do contrato.
- \`origem_post\`: **instagram** (post real que viralizou; no radar o balde mede "serve de referência" e design, não só o texto) ou **motor** (peça gerada;
  \`amostra\` aponta a pasta, ou o arquivo de notas quando a peça vem embutida: \`peca_embutida\`).
- \`rotulo_origem\`: **marcado** (ele marcou o balde), **marcado-escala-antiga** (Sim / Editaria pouco / Refaria = postaria / editaria / jogaria),
  **tabela-aprovada** (proposta da Prisma que ele aprovou em 05/10) e **inferido** (ele não marcou; balde tirado da frase, com \`rotulo_certeza\` e
  \`rotulo_porque\`). **Ouro = os três primeiros.** Só o ouro entra na conta de acertos.
- \`post.texto\`: o que ele leu, na ordem da página (lâminas "Lâmina n" com título e texto, ou "Fala n" e "Na tela" no roteiro, e "Legenda"), sem nota, balde nem
  metadado. Também em \`post.laminas\` / \`post.falas\`. Em r16-texto vale a v1; em r16-v2, a v2 (\`pautas-v2\`; pets e fintech foram refeitos depois).
- \`laminas\` (do contrato): só quando a frase dele cita a lâmina (número, capa ou "último"), com o trecho literal.
- \`parte\`: ${Math.round(TESTE_PCT * 100)}% de teste por estrato (ouro ou inferido x balde x origem), sorteado pelo hash do post com semente fixa (\`${SEMENTE}\`): o mesmo post
  nunca cai nos dois lados e rodar de novo dá o mesmo resultado. Treino e teste têm a mesma proporção de baldes, com um piso: postaria e jogaria de ouro levam ao teste ao menos
  ${MINIMO_TESTE} posts por origem (ou metade do estrato, se menor), porque a postaria do motor é rara. Para acerto sem viés de maioria, use a taxa de
  acerto de postaria e a de jogaria separadas (acerto balanceado).

## Quantas por fonte e balde
${tabela(["fonte", "notas", ...BALDES_ORDEM], porFonteBalde)}

${FONTES_ORDEM.map((f) => `- **${f}**: ${DESCRICAO_FONTE[f]}`).join("\n")}

## Quantas por formato e balde
${tabela(["formato", "notas", ...BALDES_ORDEM], porFormato)}

## Quanto é ouro
- **ouro: ${ouro.length}** (marcado ${origens["marcado"] ?? 0}, marcado-escala-antiga ${origens["marcado-escala-antiga"] ?? 0}, tabela-aprovada ${origens["tabela-aprovada"] ?? 0}); inferido: ${origens["inferido"] ?? 0}.
- origem_post: ${Object.entries(contar(notas.map((n) => n.origem_post)))
    .map(([o, q]) => `${o} ${q}`)
    .join(", ")}.
- r8b e r10-r13 vêm de versões antigas do motor (setembro, até r13) e da escala antiga; o campo \`rodada\` deixa filtrar só o que é recente (r15, r15c, r16).

## Teste ouro por origem e balde (pedido da Prisma)
${tabela(["origem_post", "balde", "teste", "treino"], celulas(ouro))}

${
  jogariaMotorTeste >= 6
    ? `Há ${jogariaMotorTeste} jogaria ouro de origem motor no teste (mínimo pedido: 6)${postariaMotorTeste < 6 ? `, mas só ${postariaMotorTeste} postaria ouro de origem motor: a postaria é a classe rara (poucos posts do motor ele aprovou)` : ""}.`
    : `Atenção: só ${jogariaMotorTeste} jogaria ouro de origem motor no teste (mínimo pedido: 6).`
}

## Inferidos (fora da conta de acertos)
${tabela(
  ["fonte", "notas", ...BALDES_ORDEM],
  FONTES_ORDEM.map((f) => {
    const doF = notas.filter((n) => n.fonte === f && !ehOuro(n));
    return [f, doF.length, ...BALDES_ORDEM.map((b) => doF.filter((n) => n.balde === b).length)];
  }).filter((l) => l[1] !== 0),
)}
As 8 notas da r16-v2 são as de menor certeza (balde tirado de áudio sem marca). As de "baixa" certeza: ${notas
    .filter((n) => n.rotulo_certeza === "baixa")
    .map((n) => `${n.nicho} (${n.fonte})`)
    .join(", ")}.

## Fora do gabarito
- Cartões do radar sem frase: 20 (inclui as 5 repetições escondidas) e os 2 que a tabela deixou sem balde (78 e 83, só falam de estilo).
- \`data/qualidade/r14/feedback-bruno-04-10.md\` e \`data/qualidade/r15/feedback-bruno-amostra-v1.md\`: fala corrida de 04/10, sem balde nem nota, sobre versões
  antigas das amostras; precisam do Bruno (ou do Maestro) para virar balde.
- \`data/qualidade/r15c/avaliar/respostas.json\`: respostas "sim/não" sobre referências do radar (design serve, vive da pessoa...), não são notas de balde.
- Notas por lâmina: o Bruno quase nunca nomeia a lâmina; as poucas que ele nomeou estão em \`laminas\`. A página nova de notas (R17) deve gravar por lâmina.
${avisos.length ? `\n## Avisos da geração\n${avisos.map((a) => `- ${a}`).join("\n")}\n` : ""}`;
}

// ---------- principal ----------

function main() {
  const todas: NotaGabarito[] = [
    ...notasDoRadar(),
    ...notasDaR15c(),
    ...notasDaR16Texto(),
    ...notasDaR16V2(),
    ...notasAntigas("data/qualidade/notas-bruno-r8b.json", "r8b"),
    ...notasAntigas("data/qualidade/r14/juiz/notas-bruno-r10-r13.json", "r10-r13"),
  ];
  const ids = new Set<string>();
  for (const n of todas) {
    if (ids.has(n.id)) throw new Error(`id repetido: ${n.id}`);
    ids.add(n.id);
    if (!n.post.texto) aviso(`${n.id}: post sem texto.`);
  }
  particionar(todas);
  conferirCitacoes(todas);

  const arquivo = {
    versao: "gabarito-notas-v1",
    gerado_em: new Date().toISOString().slice(0, 10),
    quem: "Bruno",
    gerado_por: "scripts/r17-gabarito.ts (Ocre, R17)",
    particao: {
      regra: `30% de teste por estrato (ouro ou inferido x balde x origem_post), por post, ordenado pelo sha1 de semente|post_id; piso de ${MINIMO_TESTE} posts no teste para postaria e jogaria de ouro`,
      teste_pct: TESTE_PCT,
      semente: SEMENTE,
      treino: todas.filter((n) => n.parte === "treino").length,
      teste: todas.filter((n) => n.parte === "teste").length,
    },
    notas: todas,
  };
  const md = gerarMd(todas);
  if (conferirApenas) {
    console.log(md);
    console.log(`\n(sem gravar: --conferir) ${todas.length} notas, ${avisos.length} avisos`);
    return;
  }
  writeFileSync(path.join(RAIZ, SAIDA_JSON), JSON.stringify(arquivo, null, 2) + "\n");
  writeFileSync(path.join(RAIZ, SAIDA_MD), md);
  console.log(`gravado ${SAIDA_JSON} (${todas.length} notas, ${arquivo.particao.teste} no teste) e ${SAIDA_MD}; ${avisos.length} avisos`);
  for (const a of avisos) console.log(" -", a);
  if (!existsSync(path.join(RAIZ, SAIDA_JSON))) throw new Error("gravação falhou");
}

main();
