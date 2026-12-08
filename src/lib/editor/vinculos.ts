// Ligação entre as caixas de texto da cena e os campos do post (o `vinculo` de src/lib/editor/cena.ts). Puro:
// roda no servidor e no navegador. O "Pedir ajuste" do cartão muda o post e aplicarPostNaCena leva a mudança para as
// caixas; editar a caixa muda o post, e edicaoDosVinculos dá o antes e depois que vai para as decisões.
import type { LadoEdicao } from "@/lib/aprendizado/contrato";
import { limpar } from "@/lib/render/templates";
import type { PostGerado } from "@/lib/types";
import type { CamadaTexto, Cena, Vinculo } from "./cena";

type Slides = PostGerado["slides"];

/** O título dos slides do meio do carrossel aparece sem o número ("1. Combine antes" vira "Combine antes"). */
function semNumero(cena: Pick<Cena, "modelo">, vinculo: Vinculo): boolean {
  return cena.modelo === "capa-gancho" && /^slides\.([1-9]\d*)\.titulo$/.test(vinculo);
}

/** O valor do campo que a caixa mostra, como a arte mostra (sem emoji nem [PREENCHER]). */
export function textoDoCampo(cena: Pick<Cena, "modelo">, post: Pick<PostGerado, "gancho" | "slides">, vinculo: Vinculo): string | null {
  let valor: string | undefined;
  if (vinculo === "gancho") valor = post.gancho;
  else {
    const [, i, campo] = vinculo.split(".");
    valor = post.slides[Number(i)]?.[campo as "titulo" | "texto"];
  }
  if (valor === undefined) return null;
  const t = limpar(valor);
  return semNumero(cena, vinculo) ? limpar(t.replace(/^\d+[.)]\s*/, "")) : t;
}

/** Leva o texto do post para as caixas vinculadas. Caixa cujo campo sumiu (slide apagado) fica como está. */
export function aplicarPostNaCena(cena: Cena, post: Pick<PostGerado, "gancho" | "slides">): Cena {
  let mudou = false;
  const laminas = cena.laminas.map((l) => ({
    ...l,
    camadas: l.camadas.map((c) => {
      if (c.tipo !== "texto" || !c.vinculo) return c;
      const novo = textoDoCampo(cena, post, c.vinculo);
      if (novo === null || novo === c.texto || !novo) return c;
      mudou = true;
      return { ...c, texto: novo.slice(0, 1200) };
    }),
  }));
  return mudou ? { ...cena, laminas } : cena;
}

/** Caixas vinculadas da cena, pela ordem das lâminas (a primeira de cada vínculo vale). */
function porVinculo(cena: Cena): Map<Vinculo, CamadaTexto> {
  const m = new Map<Vinculo, CamadaTexto>();
  for (const l of cena.laminas) for (const c of l.camadas) if (c.tipo === "texto" && c.vinculo && !m.has(c.vinculo)) m.set(c.vinculo, c);
  return m;
}

/** O post com o texto das caixas vinculadas da cena (o que o founder editou na arte). */
export function postDaCena(cena: Cena, post: Pick<PostGerado, "gancho" | "slides">): { gancho: string; slides: Slides } {
  const caixas = porVinculo(cena);
  let gancho = post.gancho;
  const slides = post.slides.map((s) => ({ ...s }));
  for (const [vinculo, c] of caixas) {
    const atual = textoDoCampo(cena, post, vinculo);
    if (atual === null || atual === c.texto) continue;
    if (vinculo === "gancho") gancho = c.texto;
    else {
      const [, i, campo] = vinculo.split(".");
      const s = slides[Number(i)];
      if (!s) continue;
      // Slide do meio do carrossel: o número do título volta na frente, como estava no post.
      const numero = semNumero(cena, vinculo) ? (s.titulo.match(/^\d+[.)]\s*/)?.[0] ?? "") : "";
      s[campo as "titulo" | "texto"] = campo === "titulo" ? `${numero}${c.texto}` : c.texto;
    }
  }
  return { gancho, slides };
}

/**
 * Antes e depois dos campos do post que a edição da cena mudou (só as chaves que mudaram, com as mesmas chaves nos
 * dois lados), no formato de /api/conta/decisoes. null quando nada vinculado mudou.
 */
export function edicaoDosVinculos(cenaNova: Cena, post: Pick<PostGerado, "gancho" | "slides">): { antes: LadoEdicao; depois: LadoEdicao } | null {
  const depois = postDaCena(cenaNova, post);
  const antes: LadoEdicao = {};
  const novo: LadoEdicao = {};
  if (depois.gancho !== post.gancho) {
    antes.gancho = post.gancho;
    novo.gancho = depois.gancho;
  }
  if (JSON.stringify(depois.slides) !== JSON.stringify(post.slides)) {
    antes.slides = post.slides.map((s) => ({ titulo: s.titulo, texto: s.texto }));
    novo.slides = depois.slides.map((s) => ({ titulo: s.titulo, texto: s.texto }));
  }
  return Object.keys(novo).length ? { antes, depois: novo } : null;
}
