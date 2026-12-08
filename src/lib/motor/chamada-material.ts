// Rodada 11, Onda C (pedido da Forja), na 3ª volta da R10: o post com item salvável (o carrossel que vira PDF por DM)
// termina com "Comenta PALAVRA que eu te mando em PDF para salvar." O post já mostra os itens: a chamada vende o que a
// DM traz de diferente, o PDF (com a página de contato). A palavra sai do assunto do post (banca: CHECKLIST em 17 de 20);
// sem ela, a do material (material/dm.ts). O motor só sugere: na publicação, se o founder aprovou o material com outra
// palavra, legendaComPalavra troca a palavra. A tela do material sugere a mesma (palavraDaChamada).
//
// Rodada 14 (auditoria r13: chamada dupla ou tripla em 9 de 20 peças, "Comenta ESTRESSE que a gente te manda em PDF"
// num post sobre luto): a chamada do material TROCA a chamada da legenda e do último slide (comentar, marcar, mandar,
// salvar, chamar no WhatsApp), nunca soma; e só entra quando o post tem um material de verdade para mandar (os itens
// do post) e salva por item. Troca só a chamada de verdade (frase imperativa no fim), nunca narração.
//
// Rodada 14, volta 1 do juiz: "o material de verdade" é o carrossel inteiro (o PDF que a DM manda): pelo menos 3 itens
// num checklist ou em passos e conteúdo além da capa e do fecho (materialCompleto).
import { palavraSugerida, temItemSalvavel } from "@/lib/material/dm";
import { palavraValida } from "@/lib/caixa/contrato-onda-c";
import { semAcento } from "@/lib/qualidade/portao";
import { ehFraseDeChamada } from "@/lib/qualidade/marcas-ia";
import { materialCompleto } from "@/lib/qualidade/leitura-fria";
import type { PostGerado } from "@/lib/types";
// Rodada 13: os gatilhos de salvar que pedem item (módulo puro: a tela importa este arquivo).
import { salvarPedeItem } from "./regua";


/** Palavras do assunto que não dizem do que o material trata. */
const VAGAS = new Set(["resultado", "resultados", "comeco", "inicio", "caso", "casos", "historia", "erro", "erros", "dicas", "coisa", "coisas", "primeiro", "primeira", "cliente", "clientes", "regra", "regras", "antes", "depois", "quando", "sobre", "porque", "durante"]);

/**
 * A palavra que a pessoa comenta: a palavra mais longa do assunto do post (5 letras ou mais), sem nome próprio e sem
 * palavra vaga; sem ela, a do material (CHECKLIST, PERGUNTAS, PASSOS, LISTA). Sempre no formato do material_dm.
 */
export function palavraDoPost(p: Pick<PostGerado, "template" | "slides" | "assunto">): string {
  const candidatas = (p.assunto ?? "")
    .split(/[^\p{L}]+/u)
    // Maiúscula fora do começo é nome próprio (pessoa, marca, cidade): não vira palavra de comentário.
    .filter((w, i) => w.length >= 5 && (i === 0 || w === w.toLowerCase()) && !VAGAS.has(semAcento(w)));
  const melhor = candidatas.sort((a, b) => b.length - a.length)[0];
  return (melhor && palavraValida(melhor)) || palavraSugerida(p);
}
const CHAMADA_DM = /(Comenta )(\S{2,30})( que (?:eu te mando|a gente te manda))/u;
/** A chamada inteira, como o motor escreve (a de agora e a da 3ª volta), para trocar pela de agora. */
const CHAMADA_DO_MOTOR = /^Comenta \S{2,30} que (?:eu te mando|a gente te manda)[^\n]*$/u;
const SO_HASHTAGS = /^\s*(#[\p{L}\p{N}_]+\s*)+$/u;
const ITEM = /^\s*(\d+[.)]|[-•✓])\s/m;

// Rodada 14 (auditoria independente, achado 1, crítico): antes, "pedido" era qualquer parágrafo com um verbo de ação
// em qualquer lugar ("a cliente manda para a gente o extrato", "a certidão salva o comprador", "com um clique") e a
// legenda perdia a história inteira. Agora a chamada de verdade é só a frase que ABRE com o verbo no imperativo (depois
// de um emoji, de "Então"/"E agora" ou de um "Se ..., "), e só no fim da legenda (os 2 últimos parágrafos). A pergunta
// que puxa a chamada ("Quer o passo a passo? Comenta...") sai junto. Parágrafo de narração nunca sai. A régua da frase
// de chamada mora em qualidade/marcas-ia.ts (ehFraseDeChamada), a mesma da chamada dupla.
export { ehFraseDeChamada };
const frasesDoTexto = (t: string) => t.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter(Boolean);
const ehPergunta = (f: string) => /\?\s*["”')]*\s*\S{0,4}\s*$/u.test(f.trim());

/**
 * O texto sem as frases de chamada do fim (e sem a pergunta que puxa a chamada logo antes dela). O começo e o meio do
 * texto ficam como estão. Devolve o texto que sobrou ("" se era só chamada).
 */
function semChamadaNoFim(t: string): string {
  const fs = frasesDoTexto(t);
  let fim = fs.length;
  let tirou = false;
  while (fim > 0) {
    const f = fs[fim - 1];
    if (ehFraseDeChamada(f)) {
      tirou = true;
      fim--;
    } else if (tirou && ehPergunta(f)) {
      fim--;
    } else break;
  }
  return tirou ? fs.slice(0, fim).join(" ").trim() : t.trim();
}

/** A frase do slide que pede ação sai; o resto do slide fica. */
const semPedidos = (t: string) =>
  frasesDoTexto(t)
    .filter((f) => !ehFraseDeChamada(f))
    .join(" ")
    .trim();

/**
 * Os parágrafos da legenda sem a chamada antiga: nos 2 últimos parágrafos (nunca no primeiro, o gancho), as frases de
 * chamada do fim saem; o parágrafo que era só chamada sai inteiro. A chamada do próprio motor sai de onde estiver.
 * Narração fica sempre, mesmo com "manda", "salva" ou "clique" no meio.
 */
export function semChamadaDaLegenda(partes: string[]): string[] {
  const out = partes.map((par, i) => (i > 0 && CHAMADA_DO_MOTOR.test(par.trim()) ? "" : par));
  for (let i = out.length - 1; i >= Math.max(1, out.length - 2); i--) {
    if (!out[i] || ITEM.test(out[i])) continue;
    out[i] = semChamadaNoFim(out[i]);
  }
  return out.filter((par) => par.trim());
}

/**
 * A legenda do Instagram termina com a chamada do material, no lugar da chamada antiga do fim da legenda (o primeiro
 * parágrafo, o gancho, e toda a narração ficam). O último slide perde o pedido dele e fica com a mesma chamada, para a
 * peça pedir uma coisa só. Sem item salvável ou com um viral que não salva por item, o post fica como veio.
 */
export function comChamadaDoMaterial(p: PostGerado): PostGerado {
  const legenda = p.legendas?.instagram;
  // Rodada 15, volta 2 (decisão do Bruno): o material por comentário só no post salvável do Instagram que a pauta marcou
  // (no máximo 1 por pauta, pode_lista); história e caso ficam com a chamada humana da escrita (direct, link).
  // Plano de chamadas (Rodada 15): com o plano, só no post que o founder combinou como material no direct.
  if (p.rede_principal !== "instagram" || (p.chamada_tipo ? p.chamada_tipo !== "material_dm" : !p.pode_lista)) return p;
  // Volta final (decisão do Bruno): com o plano, a chamada promete o material que o founder descreveu (nunca "este
  // carrossel em PDF"); sem material descrito, não há chamada de material. O material é dele: as travas do PDF do
  // carrossel (lâminas que entregam o material inteiro) não valem aqui.
  const descricao = p.chamada_tipo === "material_dm" ? p.material_descricao?.trim() : undefined;
  if (p.chamada_tipo === "material_dm" && !descricao) return p;
  if (descricao) return legenda?.trim() ? comFraseDoMaterial(p, legenda, `Comenta ${palavraDoPost(p)} que ${p.trilho === "empresa" ? "a gente te manda" : "eu te mando"} ${minuscula(descricao).replace(/[.!]+$/, "")}.`) : p;
  // Rodada 14, volta 1 do juiz (a isca "te mando o PDF" num carrossel de 3 lâminas, no lugar do conteúdo): o PDF é o
  // próprio carrossel, então a chamada só entra quando as lâminas entregam o material inteiro (qualidade/leitura-fria.ts).
  if (!legenda?.trim() || !temItemSalvavel(p) || !materialCompleto(p)) return p;
  // Rodada 13 (convites variados): o post de um viral que não salva por lista fica com o convite no jeito do viral.
  // Rodada 14: o mesmo sem viral (post que não salva por item não promete material).
  if ((p.viral_origem || p.gatilho_salvar) && !salvarPedeItem(p.gatilho_salvar)) return p;
  const quem = p.trilho === "empresa" ? "a gente te manda" : "eu te mando";
  const palavra = palavraDoPost(p);
  return comFraseDoMaterial(p, legenda, `Comenta ${palavra} que ${quem} em PDF para salvar.`, `Comenta ${palavra} que ${quem} o PDF.`);
}

const minuscula = (t: string) => (t ? t[0].toLowerCase() + t.slice(1) : t);

/**
 * A chamada do material no lugar da outra: no fim da legenda (antes das hashtags) e no último slide, quando ele pede uma
 * ação. Uma chamada só.
 */
function comFraseDoMaterial(p: PostGerado, legenda: string, frase: string, curta = frase): PostGerado {
  const partes = legenda.trim().split(/\n\s*\n/);
  const tags: string[] = [];
  while (partes.length > 1 && SO_HASHTAGS.test(partes[partes.length - 1])) tags.unshift(partes.pop()!);
  // Rodada 15, volta 2 (decisão do Bruno): a chamada do material SUBSTITUI a outra chamada (nunca duas): as frases que
  // pedem outra ação nos dois últimos parágrafos saem.
  // Parágrafo de lista fica como está; no resto, só as frases de chamada saem (o texto que não mudou fica igual).
  const semChamada = semChamadaDaLegenda(partes).map((par, i, todos) => {
    if (i === 0 || i < todos.length - 2 || ITEM.test(par)) return par;
    const fs = frasesDoTexto(par);
    const ficam = fs.filter((f) => !ehFraseDeChamada(f));
    return ficam.length === fs.length ? par : ficam.join(" ");
  }).filter((par) => par.trim());
  const corpo = [...semChamada, frase];
  // O último slide do carrossel: a frase que pede outra ação vira a mesma chamada (curta, como cabe na arte).
  const slides = p.slides ?? [];
  const ultimo = slides.length > 1 ? slides[slides.length - 1] : null;
  const ehPedido = (t: string) => frasesDoTexto(t).length > 0 && frasesDoTexto(t).every((f) => ehFraseDeChamada(f) || ehPergunta(f)) && frasesDoTexto(t).some(ehFraseDeChamada);
  const pedeNoSlide = !!ultimo && (ehPedido(ultimo.titulo ?? "") || frasesComPedido(ultimo.texto ?? ""));
  const slidesNovos = pedeNoSlide && ultimo
    ? [...slides.slice(0, -1), ehPedido(ultimo.titulo ?? "") ? { ...ultimo, titulo: curta, texto: semPedidos(ultimo.texto ?? "") } : { ...ultimo, texto: [semPedidos(ultimo.texto ?? ""), curta].filter(Boolean).join(" ") }]
    : slides;
  return {
    ...p,
    slides: slidesNovos,
    ...(p.chamada_final !== undefined ? { chamada_final: frase } : {}),
    legendas: { ...p.legendas, instagram: [...corpo, ...tags].join("\n\n") },
  };
}

/** O texto tem alguma frase que pede ação. */
const frasesComPedido = (t: string) => frasesDoTexto(t).some(ehFraseDeChamada);

/** A palavra da chamada que já está na legenda (a sugestão da tela do material), no formato do material_dm. */
export function palavraDaChamada(legenda: string): string | null {
  const m = CHAMADA_DM.exec(legenda);
  return m ? palavraValida(m[2]) : null;
}

/** Na publicação: a palavra do material aprovado pelo founder no lugar da sugerida. Sem a chamada, a legenda fica igual. */
export function legendaComPalavra(legenda: string, palavra: string): string {
  const nova = palavra.trim().toUpperCase();
  return nova ? legenda.replace(CHAMADA_DM, (_m, a: string, _b: string, c: string) => `${a}${nova}${c}`) : legenda;
}
