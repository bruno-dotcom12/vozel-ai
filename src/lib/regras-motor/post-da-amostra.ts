// O post de uma nota, lido da pasta da amostra (Rodada 17, Frente A; Forja): o proponente precisa do texto do post (lâminas,
// legenda, falas) para entender a nota do Bruno e para a trava sob medida. Só scripts e o servidor local usam (a Vercel não
// leva data/qualidade). O `post_id` da nota é o id do post na amostra: o id cru da pauta ("vv0bDfDP-p1") ou o que a página
// da amostra monta, "<prefixo>-<sha1 de nicho|id, 10 primeiros>", com qualquer prefixo (r16-, r17-...).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export interface LaminaLida {
  n: number;
  titulo: string;
  texto: string;
  papel?: string;
  /** A continuação sem título da frase da lâmina anterior. */
  continua: boolean;
}

export interface PostLido {
  /** O id do post na pauta (o cru). */
  id: string;
  nicho: string;
  /** O formato do app ("carrossel", "imagem-unica"...), ou "roteiro". */
  formato: string;
  marca?: string;
  autor?: string;
  personagens: { quem: string; papel?: string }[];
  gancho: string;
  /** As lâminas do carrossel, ou as falas do roteiro (o título é o que aparece na tela, se houver). */
  laminas: LaminaLida[];
  legenda: string;
  chamada_final: string;
  /** Tudo o que o leitor vê, junto, para a trava sob medida. */
  texto: string;
}

type Bruto = Record<string, unknown>;
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const lista = (v: unknown): Bruto[] => (Array.isArray(v) ? v.filter((x): x is Bruto => !!x && typeof x === "object") : []);
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);

function lerPost(p: Bruto, nicho: string, marca: string | undefined, roteiro: boolean): PostLido {
  const laminas: LaminaLida[] = roteiro
    ? lista(p.cenas).map((c, i) => ({ n: i + 1, titulo: texto(c.tela) || texto(c.texto_tela), texto: texto(c.fala), continua: false }))
    : lista(p.slides).map((s, i) => ({ n: i + 1, titulo: texto(s.titulo), texto: texto(s.texto), papel: texto(s.papel) || undefined, continua: s.continua === true }));
  const legenda = texto((p.legendas as Bruto | undefined)?.instagram) || texto(p.legenda);
  const personagens = lista(p.personagens).flatMap((x) => (texto(x.quem) ? [{ quem: texto(x.quem), ...(texto(x.papel) ? { papel: texto(x.papel) } : {}) }] : []));
  const autor = texto((p.autor as Bruto | undefined)?.nome) || undefined;
  const gancho = texto(p.gancho);
  const chamada = texto(p.chamada_final);
  return {
    id: texto(p.id),
    nicho,
    formato: roteiro ? "roteiro" : texto(p.formato) || "carrossel",
    marca,
    autor,
    personagens,
    gancho,
    laminas,
    legenda,
    chamada_final: chamada,
    texto: [gancho, ...laminas.flatMap((l) => [l.titulo, l.texto]), legenda, chamada].filter(Boolean).join("\n"),
  };
}

/**
 * Procura o post em `<raiz>/<amostra>/pautas*` (a pasta `pautas` primeiro, depois as versões anteriores, `pautas-v1`...).
 * null se a amostra ou o post não existe: quem chama decide (o proponente segue só com a nota).
 */
export function acharPostDaAmostra(amostra: string, postId: string, raiz: string = process.cwd()): PostLido | null {
  const base = path.resolve(raiz, amostra);
  if (!existsSync(base)) return null;
  const pastas = readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("pautas"))
    .map((d) => d.name)
    .sort((a, b) => (a === "pautas" ? -1 : b === "pautas" ? 1 : a.localeCompare(b)));
  for (const pasta of pastas) {
    for (const arquivo of readdirSync(path.join(base, pasta)).filter((f) => f.endsWith(".json")).sort()) {
      let doc: Bruto;
      try {
        doc = JSON.parse(readFileSync(path.join(base, pasta, arquivo), "utf8")) as Bruto;
      } catch {
        continue;
      }
      const nicho = texto(doc.nicho) || arquivo.replace(/\.json$/, "");
      const analise = (doc.analise ?? {}) as Bruto;
      const marca = texto((analise.brand as Bruto | undefined)?.nome) || undefined;
      for (const [itens, roteiro] of [[lista(analise.posts), false], [lista(analise.roteiros), true]] as const) {
        const achado = itens.find((p) => texto(p.id) === postId || (!!texto(p.id) && postId.endsWith(`-${hash(`${nicho}|${texto(p.id)}`)}`)));
        if (achado) return lerPost(achado, nicho, marca, roteiro);
      }
    }
  }
  return null;
}
