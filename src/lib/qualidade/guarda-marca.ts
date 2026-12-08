// Guarda da marca (Rodada 10, Forja C1): nome de concorrente no post bloqueia, salvo quando o founder pediu a comparação
// por escrito (decisão do Bruno, 01/10: "nunca, salvo pedido do founder"). Antes a regra estava só no prompt, e o caso
// da apple.com saiu comparando Apple x Samsung. Em código, sem IA: o portão do Ocre (portao.ts) chama guardaMarca e
// manda o "corrigir" para a reescrita única. semConcorrentes tira o nome da objeção do onboarding antes de ela virar tema.
// Só import type do portão e dos tiques: a checagem da Lente importa o portão, e import de valor faria ciclo.
import type { Tique } from "@/lib/aprendizado/tiques";
import type { FichaMarca } from "@/lib/brand/ficha";
import { semAcento } from "@/lib/brand/nome";
import type { PostGerado } from "@/lib/types";

export interface ReprovacaoMarca extends Tique {
  codigo: "concorrente-citado";
}

const compacto = (s: string) => semAcento(s).toLowerCase().replace(/\s+/g, " ").trim();
/** "Samsung Brasil", "Grupo Boticário" e "Conta Azul Ltda" também aparecem no texto só como "Samsung", "Boticário" e "Conta Azul". */
const SUFIXO = /\s+(do brasil|brasil|br|ltda\.?|s\.?\/?a\.?|inc\.?|group|holding)$/i;
const PREFIXO = /^(grupo|banco)\s+/i;
/** Partes do endereço que não são o nome da empresa. */
const HOST_GENERICO = new Set(["www", "com", "br", "net", "org", "io", "app", "co", "site", "loja", "shop", "store"]);

function variantes(nome: string): string[] {
  const n = nome.replace(/\s+/g, " ").trim();
  const base = n.replace(SUFIXO, "").replace(PREFIXO, "").trim();
  return [...new Set([n, base].filter((x) => x.length >= 3))];
}

/** "https://www.motorola.com.br/" vira "Motorola"; endereço curto demais ("mi.com") não vira nome. */
function nomeDoHost(url: string): string | null {
  try {
    const partes = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().split(".").filter((p) => !HOST_GENERICO.has(p));
    const p = partes[partes.length - 1];
    return p && p.length >= 4 ? p[0].toUpperCase() + p.slice(1) : null;
  } catch {
    return null;
  }
}

export interface FontesConcorrentes {
  /** Nome da própria marca: nunca entra na lista. */
  marca?: string | null;
  ficha?: Pick<FichaMarca, "concorrentes"> | null;
  /** Concorrentes confirmados da pesquisa na web (pesquisa_mercado.concorrentes). */
  pesquisa?: { concorrentes?: { nome: string; url?: string }[] } | null;
  /** Links de concorrente que o founder informou (preferencias.concorrentes) ou que a pesquisa achou. */
  urls?: string[] | null;
}

/** Todos os nomes de concorrente conhecidos para esta marca, sem repetir e sem a própria marca. */
export function nomesConcorrentes(f: FontesConcorrentes): string[] {
  const marca = compacto(f.marca ?? "");
  const escritos = [...(f.ficha?.concorrentes ?? []), ...(f.pesquisa?.concorrentes ?? []).map((c) => c.nome)];
  // Nome tirado do endereço ("Madrepaesartesanais") só quando nenhum nome escrito é o mesmo sem espaço e sem acento.
  const juntos = new Set(escritos.map((n) => compacto(n).replace(/[^a-z0-9]/g, "")));
  const doHost = [...(f.urls ?? []), ...(f.pesquisa?.concorrentes ?? []).map((c) => c.url ?? "")]
    .map((u) => (u ? nomeDoHost(u) : null))
    .filter((n): n is string => !!n && !juntos.has(n.toLowerCase()));
  const brutos = [...escritos, ...doHost];
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const b of brutos) {
    if (!b) continue;
    for (const v of variantes(b)) {
      const k = compacto(v);
      if (vistos.has(k) || (marca && (k === marca || ` ${k} `.includes(` ${marca} `)))) continue;
      vistos.add(k);
      out.push(v);
    }
  }
  return out;
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LETRA = "\\p{L}\\p{N}";

/**
 * O trecho achado está escrito como nome? Cada palavra que começa com maiúscula no nome precisa começar com maiúscula
 * no texto: "fermento natural" e "Pão da casa" são palavras comuns; "Fermento Natural" e "Pão da Casa" são as marcas
 * (teste real do pão caseiro, 01/10). Nome todo em minúscula ("iFood" começa em minúscula) vale como está.
 */
function escritoComoNome(trecho: string, nome: string): boolean {
  const t = trecho.split(/\s+/);
  return nome
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .every((p, i) => !/^\p{Lu}/u.test(p) || /^\p{Lu}/u.test(t[i] ?? ""));
}

const reNome = (nome: string) => new RegExp(`(?<![${LETRA}])${escapar(semAcento(nome).replace(/\s+/g, " ").trim()).replace(/ /g, "\\s+")}(?![${LETRA}])`, "giu");

/** O nome aparece no texto (sem acento, sem diferença de caixa, mas escrito como nome)? */
function ocorre(texto: string, nome: string): boolean {
  if (!nome.trim()) return false;
  for (const m of semAcento(texto).matchAll(reNome(nome))) if (escritoComoNome(m[0], nome)) return true;
  return false;
}

/** Os concorrentes citados no texto, na ordem da lista. */
export function concorrentesNoTexto(texto: string, nomes: string[]): string[] {
  return nomes.filter((n) => ocorre(texto, n));
}

export interface OpcoesGuarda {
  concorrentes: string[];
  /** O founder pediu a comparação pelo nome (ficha.cita_concorrente === true). */
  permitido?: boolean;
}

/** Os textos do post onde um nome pode aparecer, com o lugar em português. */
function textosDoPost(p: PostGerado): { onde: string; texto: string }[] {
  return [
    { onde: "no gancho", texto: p.gancho ?? "" },
    ...(p.slides ?? []).map((s, i) => ({ onde: i === 0 ? "na capa" : `no slide ${i + 1}`, texto: `${s.titulo ?? ""}\n${s.texto ?? ""}` })),
    ...Object.entries(p.legendas ?? {}).map(([rede, t]) => ({ onde: `na legenda (${rede})`, texto: t ?? "" })),
    { onde: "nas hashtags", texto: (p.hashtags ?? []).join(" ") },
  ];
}

const lista = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

/** Reprova o post que cita concorrente pelo nome. Lista vazia: passou. */
export function guardaMarca(p: PostGerado, op: OpcoesGuarda): ReprovacaoMarca[] {
  if (op.permitido || !op.concorrentes.length) return [];
  const achados = new Map<string, string[]>();
  for (const { onde, texto } of textosDoPost(p)) {
    if (!texto.trim()) continue;
    for (const nome of concorrentesNoTexto(texto, op.concorrentes)) achados.set(nome, [...(achados.get(nome) ?? []), onde]);
  }
  if (!achados.size) return [];
  const nomes = [...achados.keys()];
  const lugares = [...new Set([...achados.values()].flat())];
  return [
    {
      codigo: "concorrente-citado",
      corrigir: `Tire o nome ${lista(nomes)} (${lista(lugares)}) e diga a alternativa de forma neutra ("o jeito de sempre", "outras marcas", "a opção comum"), contando só o jeito desta empresa. Não descreva o concorrente de um jeito que dê para reconhecer.`,
      aviso: `O post cita ${lista(nomes)}, ${nomes.length > 1 ? "marcas concorrentes" : "uma marca concorrente"}. Não citamos concorrente pelo nome, a não ser que você peça.`,
    },
  ];
}

const MARCA = "\u0000C\u0000";
const ARTIGO: Record<string, string> = { da: "da", do: "da", das: "da", dos: "da", na: "na", no: "na", nas: "na", nos: "na", pela: "pela", pelo: "pela", a: "a", o: "a", as: "a", os: "a" };

/**
 * O texto sem o nome dos concorrentes, para a objeção do onboarding virar tema sem citar ninguém:
 * "se é melhor que os concorrentes como Samsung" vira "se é melhor que os concorrentes";
 * "acham que a Contabilizei é mais barata" vira "acham que a concorrência é mais barata".
 */
export function semConcorrentes(texto: string, nomes: string[]): string {
  const presentes = concorrentesNoTexto(texto, nomes).sort((a, b) => b.length - a.length);
  if (!presentes.length) return texto;
  let s = texto.normalize("NFC");
  for (const nome of presentes) {
    const alvo = escapar(nome.replace(/\s+/g, " ").trim()).replace(/ /g, "\\s+");
    const re = new RegExp(`(?<![${LETRA}])${alvo}(?![${LETRA}])`, "giu");
    s = s.replace(re, (m) => (escritoComoNome(m, nome) ? MARCA : m));
  }
  const C = escapar(MARCA);
  s = s
    .replace(new RegExp(`${C}(\\s*(,|\\be\\b|\\bou\\b)\\s*${C})+`, "gu"), MARCA)
    .replace(new RegExp(`\\s*\\(\\s*(?:(?:e|ou)\\s+)?(?:(?:da|do|das|dos|na|no|a|o)\\s+)?${C}\\s*\\)`, "giu"), "")
    .replace(new RegExp(`(concorrentes?|concorrência)\\s*,?\\s*(?:como|tipo|feito|inclusive|por exemplo|a exemplo d[aeo]s?)\\s+(?:(?:a|o|as|os)\\s+)?${C}`, "giu"), "$1")
    .replace(new RegExp(`(^|[^\\p{L}])(da|do|das|dos|na|no|nas|nos|pela|pelo|a|o|as|os)\\s+${C}`, "giu"), (_, antes: string, art: string) => `${antes}${ARTIGO[art.toLowerCase()]} concorrência`)
    .replace(new RegExp(C, "g"), "a concorrência")
    .replace(/\s+([,.;!?)])/g, "$1")
    .replace(/,\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return s;
}
