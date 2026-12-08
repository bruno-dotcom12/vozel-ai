// Confere se um post novo repete trecho de um post que a conta já publicou no Instagram. Sem IA: sequências de
// palavras iguais, sem acento e pontuação. A regra do prompt proíbe reescrever o que já saiu; isto pega o que escapar.
import type { PostGerado } from "@/lib/types";

const palavras = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

function sequencias(t: string, n: number): Set<string> {
  const p = palavras(t);
  const out = new Set<string>();
  for (let i = 0; i + n <= p.length; i++) out.add(p.slice(i, i + n).join(" "));
  return out;
}

/** Índices (base 0) dos posts que repetem `n` palavras seguidas de alguma legenda já publicada. */
export function postsQueRepetem(posts: PostGerado[], publicadas: string[], n = 8): number[] {
  const ja = new Set(publicadas.flatMap((l) => [...sequencias(l, n)]));
  if (!ja.size) return [];
  return posts.flatMap((p, i) => {
    const texto = [p.gancho, ...p.slides.flatMap((s) => [s.titulo, s.texto]), ...Object.values(p.legendas ?? {})].join(" \n ");
    return [...sequencias(texto, n)].some((s) => ja.has(s)) ? [i] : [];
  });
}
