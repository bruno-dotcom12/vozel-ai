// Guarda final de saúde (depois da reescrita dos tiques): nenhum post ou roteiro de um nicho de saúde sai prometendo
// resultado, em nenhum texto visível (gancho, lâminas, legendas, chamada, "Por que este post", título, falas, telas,
// legenda e dica do roteiro). A frase que ainda promete (cura, solução rápida, prazo de melhora, garantia, "baseado em
// evidência" sem link) vira [PREENCHER] e o item vai para revisão, com o aviso em português simples. A advocacia tem a
// guarda dela, igual (aplicarGuardaJuridica). Rodada 8: o título, o gancho e o texto do gancho na tela do roteiro não
// ficam prometendo o que a guarda tirou do corpo ("Duvidar se funciona é justo, e você tem 7 dias" depois de a garantia
// de 7 dias sair das falas).
import { AVISO_IMOVEIS, AVISO_JURIDICO, AVISO_SAUDE, AVISO_SEGUROS, guardaDeSaude, guardaImobiliaria, guardaJuridica, guardaSeguros } from "@/lib/aprendizado/tiques";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "./contrato";
import { trocarNoPost, trocarNoRoteiro } from "./campos-visiveis";
import { abreSozinha } from "./acabamento";
import { ganchoTelaDoRoteiro, palavrasNaOrdem } from "./saida";

export const AVISO_TITULO_ORFAO = "Ajustei o título ou o começo do vídeo, que falavam de algo que saiu das falas por prometer resultado. Confira se ainda diz o que você quer.";

const PREENCHER_G = /\[PREENCHER[^\]]*\]/g;
const EXTENSO: Record<string, string> = { dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7", oito: "8", nove: "9", dez: "10", quinze: "15", vinte: "20", trinta: "30", sessenta: "60", noventa: "90" };
/** Número ou palavra de promessa (garantia, cura, reembolso, prazo, rápido, comprovado): o que um título pode prometer. */
const TERMO_PROMESSA = /^(\d+%?|garant\w*|cura|curas|curar|curou|curad[oa]s?|reembols\w*|devolv\w*|devolucao|prazos?|rapid\w*|imediat\w*|comprovad\w*|evidencias?)$/;

function termosDePromessa(texto: string): Set<string> {
  const palavras = texto.replace(PREENCHER_G, " ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9%]+/);
  return new Set(palavras.map((w) => EXTENSO[w] ?? w).filter((w) => w && TERMO_PROMESSA.test(w)));
}

const frases = (t: string) => t.split(/(?<=[.!?])\s+/).map((f) => f.trim()).filter(Boolean);

/** As frases do original que a guarda trocou por [PREENCHER]. */
function frasesTiradas(original: string, guardado: string): string[] {
  return frases(original).filter((f) => !guardado.includes(f));
}

/**
 * O título, o gancho e o texto do gancho na tela que ainda falam do que a guarda tirou das falas (um número ou uma
 * palavra de promessa que estava só nas frases tiradas): o título perde o trecho (sem trecho que sobre, vira o gancho);
 * o gancho perde a frase (sem frase que sobre, vira a primeira fala que abre sozinha); o texto na tela segue o gancho.
 */
export function semPromessaOrfa(r: RoteiroVideo, tiradas: string[]): { roteiro: RoteiroVideo; mexeu: boolean } {
  if (!tiradas.length) return { roteiro: r, mexeu: false };
  const corpo = termosDePromessa([...r.cenas.flatMap((c) => [c.fala, c.tela ?? ""]), r.chamada_final].join(" "));
  const orfaos = new Set([...termosDePromessa(tiradas.join(" "))].filter((t) => !corpo.has(t)));
  if (!orfaos.size) return { roteiro: r, mexeu: false };
  const fala = (t: string) => [...termosDePromessa(t)].some((x) => orfaos.has(x));
  let gancho = r.gancho;
  if (fala(gancho)) {
    const sobra = frases(gancho).filter((f) => !fala(f)).join(" ");
    const falas = r.cenas.map((c) => c.fala).filter((f) => !f.includes("[PREENCHER") && !fala(f) && f.trim());
    gancho = sobra || falas.find(abreSozinha) || falas[0] || gancho;
  }
  let titulo = r.titulo;
  if (fala(titulo)) {
    const trechos = titulo.split(/\s*[,;:.!?]+\s*(?:e\s+|mas\s+)?|\s+(?:e|mas)\s+/).map((t) => t.trim()).filter(Boolean);
    const fica = trechos.filter((t) => !fala(t)).join(", ");
    titulo = fica.split(/\s+/).length >= 3 ? fica.charAt(0).toUpperCase() + fica.slice(1) : frases(gancho)[0]?.replace(/[.]$/, "") || gancho;
  }
  let ganchoTela = r.gancho_tela;
  if (ganchoTela && (fala(ganchoTela) || !palavrasNaOrdem(ganchoTela, gancho))) ganchoTela = ganchoTelaDoRoteiro(fala(ganchoTela) ? "" : ganchoTela, gancho);
  if (gancho === r.gancho && titulo === r.titulo && ganchoTela === r.gancho_tela) return { roteiro: r, mexeu: false };
  const roteiro: RoteiroVideo = { ...r, titulo, gancho, gancho_tela: ganchoTela };
  if (!ganchoTela) delete roteiro.gancho_tela;
  return { roteiro, mexeu: true };
}

function marcar<T extends { precisa_revisao?: string[] }>(item: T, mexeu: boolean, aviso: string): T {
  return mexeu ? { ...item, precisa_revisao: [...new Set([...(item.precisa_revisao ?? []), aviso])] } : item;
}

export function aplicarGuardaDeSaude<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; trocados: number } {
  return aplicarGuarda(posts, roteiros, guardaDeSaude, AVISO_SAUDE);
}

/** A mesma guarda para a advocacia: promessa de resultado de causa ou preço como atrativo (regras da OAB). */
export function aplicarGuardaJuridica<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; trocados: number } {
  return aplicarGuarda(posts, roteiros, guardaJuridica, AVISO_JURIDICO);
}

/** Seguros (Susep, Rodada 8): cobertura total e indenização garantida viram [PREENCHER]. */
export function aplicarGuardaSeguros<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; trocados: number } {
  return aplicarGuarda(posts, roteiros, guardaSeguros, AVISO_SEGUROS);
}

/** Imóveis (Rodada 8): valorização, rentabilidade e investimento sem risco viram [PREENCHER]. */
export function aplicarGuardaImobiliaria<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; trocados: number } {
  return aplicarGuarda(posts, roteiros, guardaImobiliaria, AVISO_IMOVEIS);
}

function aplicarGuarda<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
  guarda: (texto: string) => { texto: string; mexeu: boolean },
  aviso: string,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; trocados: number } {
  let trocados = 0;
  const guardar = () => {
    let mexeu = false;
    const f = (texto: string) => {
      const r = guarda(texto);
      if (r.mexeu) {
        trocados++;
        mexeu = true;
      }
      return r.texto;
    };
    return { f, mexeu: () => mexeu };
  };
  const novos = posts.map((p) => {
    const g = guardar();
    const post = trocarNoPost(p, g.f);
    return marcar(post, g.mexeu(), aviso);
  });
  const novosRoteiros = roteiros?.map((r) => {
    const g = guardar();
    const tiradas: string[] = [];
    const roteiro = trocarNoRoteiro(r, (texto) => {
      const novo = g.f(texto);
      if (novo !== texto) tiradas.push(...frasesTiradas(texto, novo));
      return novo;
    });
    const orfa = semPromessaOrfa(roteiro, tiradas);
    return marcar(marcar(orfa.roteiro, orfa.mexeu, AVISO_TITULO_ORFAO), g.mexeu(), aviso);
  });
  return { posts: novos, roteiros: novosRoteiros, trocados };
}
