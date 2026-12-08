// R21, regra geral nascida da Vegpet p2 (11/10): reação do público não é fato. "Muita gente já foi refazendo a conta" (legenda do
// Facebook) era uma cena inventada: as fontes traziam a notícia, não a reação das pessoas. A trava de plateia genérica existia só no
// roteiro de vídeo (`PLATEIA`, portao-roteiro.ts) e na voz do founder (prompt); aqui ela vale para lâminas e TODAS as legendas.
// Frase com número, atribuição à fonte ou pergunta fica; a que a própria fonte traz também. Ligado só com R20+R21.
import type { PostGerado } from "@/lib/types";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const corrido = (t: string) => semAcento(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Afirmação sobre o que as pessoas fazem, sentem ou comentam, sem dado. */
export const PLATEIA_R21 = /(^|[^\p{L}])(muita gente|muitas pessoas|muitos (?:tutores|donos|clientes|pais|alunos|empreendedores|consumidores|brasileiros)|todo mundo|toda gente|tem gente que|a maioria (?:das pessoas|dos [\p{L}]+|das [\p{L}]+)|quase todo mundo|quase ninguem|ninguem (?:quer|gosta|faz|tem|vai|precisa|liga|pensa|lembra|repara|percebe|checa|confere|sabe)|as pessoas (?:ja|estao|costumam|sempre|nunca|ficam|acham))([^\p{L}]|$)/u;
/** O que torna a frase uma afirmação com apoio: número, atribuição a uma fonte. */
const COM_APOIO = /\d|segundo|de acordo com|pesquisa|levantamento|estudo|dados d[eo]/;

export interface AchadoPlateia { onde: "lamina" | "legenda" | "chamada"; i?: number; rede?: string; frase: string; termo: string }

const frases = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

/** Primeira frase de plateia sem apoio de um texto, ou null. `fontes` salva a frase que a própria fonte traz. */
function acharEm(texto: string, fontes: readonly (string | null | undefined)[]): { frase: string; termo: string } | null {
  const dasFontes = corrido(fontes.filter(Boolean).join(" "));
  for (const f of frases(texto)) {
    if (/\?\s*$/.test(f)) continue;
    const n = semAcento(f);
    const m = PLATEIA_R21.exec(n);
    if (!m || COM_APOIO.test(n)) continue;
    if (dasFontes && dasFontes.includes(corrido(f))) continue;
    return { frase: f, termo: m[2] };
  }
  return null;
}

/** As frases de plateia sem apoio nas lâminas, em todas as legendas e na chamada final. */
export function plateiaNoPost(p: PostGerado, fontes: readonly (string | null | undefined)[] = []): AchadoPlateia[] {
  if (!decisoesBrunoR21Ligada()) return [];
  const achados: AchadoPlateia[] = [];
  p.slides.forEach((s, i) => {
    const a = acharEm(`${s.titulo ?? ""}\n${s.texto ?? ""}`, fontes);
    if (a) achados.push({ onde: "lamina", i, ...a });
  });
  for (const [rede, legenda] of Object.entries(p.legendas ?? {})) {
    const a = legenda ? acharEm(legenda, fontes) : null;
    if (a) achados.push({ onde: "legenda", rede, ...a });
  }
  const c = p.chamada_final ? acharEm(String(p.chamada_final), fontes) : null;
  if (c) achados.push({ onde: "chamada", ...c });
  return achados;
}

export const regraDaPlateia = (termo: string) => `A frase afirma o que as pessoas fazem, sentem ou comentam («${termo}»), e as FONTES não trazem esse dado. Reação do público não é fato: escreva como condição para o leitor («se você...») ou como pergunta, ou use só o que as FONTES dizem. Mantenha o resto da frase e os números.`;
