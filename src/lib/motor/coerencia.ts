// Rodada 13 (pauta de verificação): o que o founder lê sobre o post (o "Por que este post", o por_que) descreve o post
// FINAL. A frase é escrita junto com o post e as reescritas devolvem a nova, mas uma reescrita pode não devolver: esta
// checagem, sem IA, confere que todo termo concreto da frase (número, nome próprio) ainda está no post. Puro.
import type { PostGerado } from "@/lib/types";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "1.800" e "1800" são o mesmo número; "9,2" fica com a vírgula. */
const normalizaNumero = (n: string) => n.replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1");
const NUMERO = /\d+(?:[.,]\d+)*/g;
/** Palavra com maiúscula e minúsculas depois (nome próprio); sigla toda em maiúscula não conta. */
const NOME = /(\p{Lu}[\p{Ll}]{2,})/gu;

/** Os termos concretos de uma frase: números e nomes próprios (fora do começo de frase), sem acento e minúsculos. */
export function termosConcretos(frase: string): string[] {
  const out = new Set<string>();
  for (const m of frase.match(NUMERO) ?? []) out.add(normalizaNumero(m));
  for (const m of frase.matchAll(NOME)) {
    const antes = frase.slice(0, m.index).replace(/["'“”«(\s]+$/u, "");
    if (!antes || /[.!?…:]$/.test(antes)) continue;
    out.add(semAcento(m[1]));
  }
  return [...out];
}

/** Todo texto que o post mostra: gancho, slides (com o visual), legendas, destaque e chamada final. */
export function textoFinalDoPost(p: PostGerado): string {
  const visual = (v: NonNullable<PostGerado["slides"][number]["visual"]>): string[] => {
    switch (v.tipo) {
      case "numero": return [v.destaque, v.legenda ?? ""];
      case "checklist": return v.itens;
      case "comparacao": return [v.antes, v.depois];
      case "grifo": return [v.trecho];
      case "foto": return [v.grifo ?? ""];
      default: return [];
    }
  };
  return [
    p.gancho,
    ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto, ...(s.visual ? visual(s.visual) : [])]),
    ...Object.values(p.legendas ?? {}),
    p.destaque ?? "",
    p.chamada_final ?? "",
  ].filter(Boolean).join("\n");
}

/** A frase só cita número e nome que estão no post final. */
export function cabeNoPost(frase: string, p: PostGerado): boolean {
  const termos = termosConcretos(frase);
  if (!termos.length) return true;
  const texto = textoFinalDoPost(p);
  const numeros = new Set((texto.match(NUMERO) ?? []).map(normalizaNumero));
  const palavras = new Set(semAcento(texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  return termos.every((t) => (/^\d/.test(t) ? numeros.has(t) : palavras.has(t)));
}
