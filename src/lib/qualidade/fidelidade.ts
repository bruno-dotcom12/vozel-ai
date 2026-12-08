import { auditoriaR22Ligada } from "@/lib/auditoria-r22/contrato";
// Rodada 18, fidelidade aos fatos (decisão do Bruno, 07/10: o serviço não inventa nada; todo fato do post rastreia até o
// contexto da conta). O checar-numeros.ts já segura o número que não está nas fontes. Esta é a camada de código do que ele
// não vê: a fala entre aspas que ninguém disse nas fontes, o nome próprio que as fontes não trazem e o número que as fontes
// têm, mas para medir outra coisa. Ela só levanta pontos a conferir, com o lugar e o trecho da fonte; quem decide é o juiz
// (fidelidade-juiz.ts). Nada aqui depende de nicho, de marca ou de frase: é a forma do texto contra o texto das fontes.
import type { PostGerado, VisualSlide } from "@/lib/types";
import { normalizarNumero, RE_NUMERO } from "@/lib/motor/checar-numeros";

export interface TextoDoPost {
  /** "gancho", "lâmina 3" ou "legenda": o mesmo nome que o motivo do portão usa para a cirurgia achar a lâmina. */
  onde: string;
  texto: string;
  /** Caminho no contrato do post, para distinguir corpo, item visual e crédito. */
  campo?: string;
}

export interface PontoParaConferir {
  tipo: "fala" | "nome" | "numero";
  onde: string;
  /** A frase do post em que o ponto está (até ~200 caracteres). */
  trecho: string;
  /** A fala entre aspas, o nome ou o número com o que vem junto dele. */
  detalhe: string;
  /** Número: os trechos das fontes que têm o mesmo valor, para o juiz comparar o que ele mede. */
  fontes?: string[];
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Texto corrido para comparar trechos: sem acento, sem pontuação, espaço simples. */
export const corrido = (t: string) => semAcento(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const palavras = (t: string) => corrido(t).split(" ").filter(Boolean);
const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

/** As fontes como o juiz e a cirurgia as leem: cada uma numerada, em uma linha, até o limite de caracteres (24 mil). */
export function fontesNumeradas(fontes: readonly (string | null | undefined)[], max = 24_000): string[] {
  let total = 0;
  const out: string[] = [];
  for (const f of fontes.filter((x): x is string => !!x?.trim())) {
    const t = f.trim().replace(/\s+/g, " ");
    if (total + t.length > max) break;
    total += t.length;
    out.push(`[${out.length + 1}] ${t}`);
  }
  return out;
}

/** Os textos do post que o leitor lê, cada um com o lugar: gancho, lâminas (título, texto e visual), legendas, chamada e destaque. */
export function textosDoPost(p: PostGerado): TextoDoPost[] {
  const visual = (v: PostGerado["slides"][number]["visual"]): string[] =>
    !v ? [] : v.tipo === "numero" ? [v.destaque, v.legenda ?? ""] : v.tipo === "checklist" ? v.itens : v.tipo === "comparacao" ? [v.antes, v.depois] : v.tipo === "grifo" ? [v.trecho] : v.tipo === "foto" ? [v.grifo ?? ""] : [];
  if (textoArteFielLigado()) return textosDaArteFiel(p);
  const out: TextoDoPost[] = [];
  const somar = (onde: string, texto: string | undefined) => {
    if (texto?.trim()) out.push({ onde, texto });
  };
  somar("gancho", p.gancho);
  p.slides.forEach((s, k) => {
    somar(`lâmina ${k + 1}`, s.titulo);
    somar(`lâmina ${k + 1}`, s.texto);
    for (const v of visual(s.visual)) somar(`lâmina ${k + 1}`, v);
  });
  for (const [rede, l] of Object.entries(p.legendas ?? {})) somar(rede === p.rede_principal ? "legenda" : `legenda ${rede}`, l);
  somar("chamada final", p.chamada_final);
  somar("destaque", p.destaque);
  return out;
}

/** A frase do texto em que o trecho (índice) está, cortada em 200 caracteres. */
function fraseEm(texto: string, indice: number): string {
  let achada = texto.trim();
  let pos = 0;
  for (const f of frasesDe(texto)) {
    const ini = texto.indexOf(f, pos);
    if (ini < 0) continue;
    if (indice >= ini && indice <= ini + f.length) {
      achada = f;
      break;
    }
    pos = ini + f.length;
  }
  return achada.length > 200 ? `${achada.slice(0, 197)}...` : achada;
}

// --- fala entre aspas ---

/** Fala entre aspas: 4 palavras ou mais (palavra solta e termo entre aspas não são fala). Retas, curvas e francesas. */
export const RE_ASPAS = /(?:"([^"\n]{12,}?)"|“([^“”\n]{12,}?)”|«([^«»\n]{12,}?)»)/gu;
export const MIN_PALAVRAS_FALA = 4;

/** Quanto das sequências de 3 palavras do trecho aparecem nas fontes: 1 é a fala inteira, 0 é nada. */
export function fracaoNasFontes(trecho: string, fontesCorridas: string): number {
  const w = palavras(trecho);
  if (w.length < 3) return fontesCorridas.includes(w.join(" ")) ? 1 : 0;
  const tris = w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(" "));
  return tris.filter((t) => fontesCorridas.includes(t)).length / tris.length;
}

/** A fala conta como dita nas fontes quando a maior parte dela está lá (a pontuação e a caixa mudam, as palavras não). */
export const LIMITE_FALA_NAS_FONTES = 0.7;

// --- nome próprio ---

/** Palavras que se escrevem com maiúscula e não são nome de cliente, parceiro ou empresa (dia, mês, rede, sigla comum). */
const NAO_E_NOME = new Set(
  [
    "segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo", "janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
    "instagram", "whatsapp", "google", "linkedin", "tiktok", "youtube", "facebook", "pix", "ia", "cnpj", "cpf", "mei", "pdf", "sms", "seo", "roi", "crm", "erp", "api", "app", "site", "reels", "stories", "direct", "brasil", "natal", "pascoa",
    "eu", "voce", "ele", "ela", "nos", "eles", "elas", "mas", "so", "aqui", "hoje", "ontem", "amanha", "depois", "antes", "quando", "foi", "era", "tinha", "fez", "ficou", "disse", "sao", "paulo", "rio", "janeiro",
  ].map(semAcento),
);
const LIGACOES = new Set(["de", "da", "do", "das", "dos", "e"]);

interface NomeAchado {
  nome: string;
  indice: number;
}

/**
 * Sequências de palavras com maiúscula no meio da frase ("Rua Augusta", "Distribuidora Aurora"). A palavra que abre a frase
 * não entra (toda frase abre com maiúscula): quem confere essas é o juiz, que lê o post inteiro.
 */
function nomesNoTexto(texto: string): NomeAchado[] {
  const out: NomeAchado[] = [];
  const re = /(?<![\p{L}\d])\p{Lu}[\p{L}\d'’-]+(?:\s+(?:(?:de|da|do|das|dos|e)\s+)?\p{Lu}[\p{L}\d'’-]+)*/gu;
  for (const m of texto.matchAll(re)) {
    const ini = m.index ?? 0;
    const antes = texto.slice(0, ini).replace(/[\s"“«'‘(\[-]+$/u, "");
    const abreFrase = antes === "" || /[.!?…:\n]$/u.test(antes);
    // Sem a palavra que abre a frase; o resto da sequência ainda vale ("Hoje Distribuidora Aurora..." perde só "Hoje").
    const toks = m[0].split(/\s+/);
    const uteis = abreFrase ? toks.slice(1) : toks;
    while (uteis.length && LIGACOES.has(semAcento(uteis[0]))) uteis.shift();
    while (uteis.length && LIGACOES.has(semAcento(uteis[uteis.length - 1]))) uteis.pop();
    if (!uteis.length) continue;
    const nome = uteis.join(" ");
    if (uteis.every((t) => NAO_E_NOME.has(semAcento(t)))) continue;
    out.push({ nome, indice: ini + (m[0].length - nome.length) });
  }
  return out;
}

// --- número com a grandeza ---

const SO_LIGACAO = new Set(
  "de da do das dos em no na nos nas a o as os um uma uns umas por para pra com que e ou ao aos mais menos muito pouco ate cerca quase so apenas cada tambem ja ainda nao".split(" "),
);
/** O que acompanha o número e não diz o que ele mede. */
const UNIDADES = new Set(["reais", "real", "mil", "milhao", "milhoes", "bilhao", "bilhoes", "por", "cento", "vezes", "vez", "x", "k"]);
const raiz = (w: string) => w.slice(0, 5);
/** Verbo no passado ou no gerúndio ("cresceu", "subiram", "fechando"): perto do número ele aparece em qualquer texto e não diz o que o número mede. */
const pareceVerbo = (w: string) => /(ou|eu|iu|ndo|aram|eram|iram|ava|avam)$/.test(w);
const paraMedir = (w: string) => w.length >= 4 && !/\d/.test(w) && !SO_LIGACAO.has(w) && !pareceVerbo(w);

/** A primeira palavra que diz o que o número mede, logo depois dele (pulando ligações e unidades), na mesma frase. */
function medidaDepois(texto: string, fim: number): string | null {
  const resto = texto.slice(fim).split(/[.!?…;:\n]/)[0];
  for (const w of palavras(resto).slice(0, 6)) {
    if (SO_LIGACAO.has(w) || UNIDADES.has(w) || /^\d/.test(w)) continue;
    return w;
  }
  return null;
}

/** As palavras de quatro letras ou mais que vêm antes do número, na mesma frase (as quatro mais perto). */
function palavrasAntes(texto: string, ini: number): string[] {
  const antes = texto.slice(0, ini).split(/[.!?…;:\n]/).pop() ?? "";
  return palavras(antes).filter(paraMedir).slice(-4);
}

/** O mesmo valor que o do post, por extenso ("1,2 mil" e "1.200"). */
function valoresDoNumero(numero: string, unidade?: string): Set<string> {
  const base = normalizarNumero(numero);
  const u = unidade?.trim().toLowerCase() ?? "";
  const mult = /^milh/.test(u) ? 1e6 : /^bilh/.test(u) ? 1e9 : u === "mil" || u === "k" ? 1e3 : 1;
  return new Set([base, mult === 1 ? base : String(Math.round(Number(base) * mult))]);
}

interface OcorrenciaNaFonte {
  /** Até ~160 caracteres em volta do número, na fonte. */
  trecho: string;
  depois: string[];
  ao_redor: string[];
}

/** O que vem depois do número, até a vírgula, o ponto ou o próximo número: a oração dele, sem a grandeza do vizinho. */
const ateOFimDaOracao = (t: string) => t.split(/[,.;:!?…\n]|\s[+-]?\d/)[0];
/** O que vem antes do número, desde a vírgula, o ponto ou o número anterior. */
const desdeOInicioDaOracao = (t: string) => (t.split(/[,.;:!?…\n]/).pop() ?? "").replace(/^[\s\S]*\d[\d.,%]*\s*/, "");

function ocorrenciasNasFontes(valores: Set<string>, fontes: string[]): OcorrenciaNaFonte[] {
  const out: OcorrenciaNaFonte[] = [];
  for (const f of fontes) {
    for (const m of f.matchAll(RE_NUMERO)) {
      const v = valoresDoNumero(m[2], m[3]);
      if (![...v].some((x) => valores.has(x))) continue;
      const ini = m.index ?? 0;
      const fim = ini + m[0].length;
      const trecho = f.slice(Math.max(0, ini - 70), Math.min(f.length, fim + 90)).replace(/\s+/g, " ").trim();
      const depois = palavras(ateOFimDaOracao(f.slice(fim))).slice(0, 6).filter((w) => !SO_LIGACAO.has(w) && !UNIDADES.has(w));
      const antes = palavras(desdeOInicioDaOracao(f.slice(0, ini))).filter(paraMedir).slice(-4);
      out.push({ trecho, depois, ao_redor: [...antes, ...depois.filter(paraMedir)] });
    }
  }
  return out;
}

function numerosNoTexto(texto: string, fontes: string[]): PontoParaConferir[] {
  const out: PontoParaConferir[] = [];
  for (const m of texto.replace(/https?:\/\/\S+/g, " ").matchAll(RE_NUMERO)) {
    const [inteiro, reais, numero, unidade] = m as unknown as [string, string | undefined, string, string | undefined];
    const n = normalizarNumero(numero);
    const valor = Number(n);
    // A mesma régua do checar-numeros: ano e número pequeno sem unidade são estrutura do post, não dado.
    if (!reais && !unidade && ((/^\d{4}$/.test(n) && valor >= 1990 && valor <= 2040) || valor <= 10)) continue;
    const achadas = ocorrenciasNasFontes(valoresDoNumero(numero, unidade), fontes);
    // Sem o número nas fontes quem trata é o checar-numeros; aqui só o que está lá.
    if (!achadas.length) continue;
    const ini = m.index ?? 0;
    const medida = medidaDepois(texto, ini + inteiro.length);
    // A grandeza é a palavra logo depois do número. No fim da frase, ela vem antes: pelo menos metade das palavras que medem,
    // antes do número, tem de estar na oração dele nas fontes (um substantivo só em comum, como o sujeito, não basta).
    const antes = palavrasAntes(texto, ini);
    const igual = medida
      ? achadas.some((o) => o.depois.some((w) => raiz(w) === raiz(medida)))
      : !antes.length || achadas.some((o) => antes.filter((w) => o.ao_redor.some((x) => raiz(x) === raiz(w))).length / antes.length >= 0.5);
    if (igual) continue;
    out.push({ tipo: "numero", onde: "", trecho: fraseEm(texto, ini), detalhe: `${inteiro.trim()}${medida ? ` (${medida})` : ""}`, fontes: [...new Set(achadas.map((o) => o.trecho))].slice(0, 3) });
  }
  return out;
}

/**
 * Os pontos do post que pedem conferência contra as fontes. `conhecidos`: nomes que são da conta (a marca, o founder) e
 * nunca contam como nome de terceiro. Fontes vazias: nada a conferir (sem contexto, o juiz não tem o que comparar).
 */
export function pontosParaConferir(p: PostGerado, fontes: (string | null | undefined)[], conhecidos: string[] = []): PontoParaConferir[] {
  const textos = fontes.filter((f): f is string => !!f?.trim());
  if (!textos.length) return [];
  const corridas = ` ${corrido(textos.join(" \n "))} `;
  const conhecidosCorridos = new Set(conhecidos.flatMap((c) => palavras(c)));
  const pontos: PontoParaConferir[] = [];
  const vistos = new Set<string>();
  const somar = (x: PontoParaConferir) => {
    // O mesmo ponto na legenda de cada rede (e repetido na capa e no texto) conta uma vez: o juiz lê o post inteiro.
    const chave = `${x.tipo}|${corrido(x.detalhe)}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    pontos.push(x);
  };
  for (const { onde, texto } of textosDoPost(p)) {
    for (const m of texto.matchAll(RE_ASPAS)) {
      const fala = (m[1] ?? m[2] ?? m[3] ?? "").trim();
      if (palavras(fala).length < MIN_PALAVRAS_FALA) continue;
      if (fracaoNasFontes(fala, corridas) >= LIMITE_FALA_NAS_FONTES) continue;
      somar({ tipo: "fala", onde, trecho: fraseEm(texto, m.index ?? 0), detalhe: fala });
    }
    for (const { nome, indice } of nomesNoTexto(texto)) {
      const w = palavras(nome);
      if (w.every((t) => corridas.includes(` ${t} `) || conhecidosCorridos.has(t))) continue;
      somar({ tipo: "nome", onde, trecho: fraseEm(texto, indice), detalhe: nome });
    }
    for (const n of numerosNoTexto(texto, textos)) somar({ ...n, onde });
  }
  return pontos;
}

/** Extração e correção ampliadas são opt-in; não importa renderer nem módulo Node. */
export const textoArteFielLigado = () => process.env.FONTE_NATUREZA === "1" || process.env.DECISOES_BRUNO_R20 === "1" || auditoriaR22Ligada();

/** Exaustivo sobre VisualSlide: novo tipo exige implementar sua extração. IDs, ícones e foto não são texto. */
function camposDoVisual(v: VisualSlide): { campo: string; texto: string }[] {
 switch (v.tipo) {
  case "numero": return [{ campo: "destaque", texto: v.destaque }, ...(v.legenda ? [{ campo: "legenda", texto: v.legenda }] : [])];
  case "checklist": return v.itens.map((texto, i) => ({ campo: `itens.${i}`, texto }));
  case "passo": return [{ campo: "numero", texto: String(v.numero) }];
  case "comparacao": return [{ campo: "antes", texto: v.antes }, { campo: "depois", texto: v.depois }];
  case "grifo": return [{ campo: "trecho", texto: v.trecho }];
  case "foto": return v.grifo ? [{ campo: "grifo", texto: v.grifo }] : [];
  default: { const completo: never = v; return completo; }
 }
}

/** Contrato real dos templates/DNA: títulos/corpos, visual e autor; série é derivada do título da capa.
 * DNA contém receita de layout/viral de referência, não afirmações novas do post; cenas são instruções de foto.
 * Rótulos estáticos (Antes/Depois, progressão) são gerados pelo template. Não lê URLs, IDs, diagnóstico ou fonte viral.
 */
function textosDaArteFiel(p: PostGerado): TextoDoPost[] {
 const out: TextoDoPost[] = [];
 const somar = (onde: string, campo: string, texto?: string) => { if (texto?.trim()) out.push({ onde, campo, texto }); };
 somar("gancho", "gancho", p.gancho);
 p.slides.forEach((s, k) => {
  somar(`lâmina ${k + 1} (título)`, `slides.${k}.titulo`, s.titulo);
  somar(`lâmina ${k + 1} (texto)`, `slides.${k}.texto`, s.texto);
  if (s.visual) for (const v of camposDoVisual(s.visual)) somar(`lâmina ${k + 1} (visual.${v.campo})`, `slides.${k}.visual.${v.campo}`, v.texto);
 });
 for (const [rede, l] of Object.entries(p.legendas ?? {})) somar(rede === p.rede_principal ? "legenda" : `legenda ${rede}`, `legendas.${rede}`, l);
 somar("chamada final", "chamada_final", p.chamada_final);
 somar("destaque", "destaque", p.destaque);
 somar("assinatura (nome)", "autor.nome", p.autor?.nome);
 somar("assinatura (@)", "autor.arroba", p.autor?.arroba);
 return out;
}
