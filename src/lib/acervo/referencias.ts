// Rodada 15 (F1, item 4 do pedido do acervo): a busca de referências de escrita humana. Dado o que a vaga pede
// (nicho, objetivo, emoção, registro, formato e o tipo de conta da empresa), devolve 3 a 5 textos humanos do acervo, cada
// um com a ficha resumida, e o perfil de escrita que cabe. Código puro (sem rede, sem arquivo): quem chama carrega o
// acervo. Ordem de força (pedido + correção do Maestro, 04/10): mesmo tipo de conta antes de tudo (uma marca de erva
// aprende com marca de consumo, não com plataforma de e-commerce); depois mesmo nicho e objetivo; depois mesmo objetivo
// e registro em nicho de linguagem parecida (o mesmo grupo de nichos); depois mesmo objetivo. Nunca texto em outra
// língua; nunca texto que a ficha marcou como fora de referência. O bloco cabe no prompt (~2.500 caracteres).
import { idiomaDoTexto } from "@/lib/radar/coleta";
import { decidirReferencia, sinaisDeReferencia } from "@/lib/radar/referencia";
import { NICHOS } from "@/lib/types";
import { mascararDados } from "./privacidade";
import { normalizar } from "./contrato";
import type { Emocao, FichaDeEscrita, FormatoAcervo, Nivel, Objetivo, TextoDoCorpus, TipoConta } from "./contrato";

export interface PedidoReferencias {
  nicho: string;
  objetivo: Objetivo;
  emocao?: Emocao | null;
  registro?: Nivel | null;
  formato: FormatoAcervo;
  /** O tipo de conta da EMPRESA que vai postar. Sem ele, a busca não filtra por tipo. */
  tipo_de_conta?: TipoConta | null;
}

/** Um perfil de escrita (por nicho ou por objetivo) gerado pela máquina (data/acervo/perfis/<chave>.json). */
export interface PerfilDeEscrita {
  chave: string;
  tipo: "nicho" | "objetivo" | "tipo_de_conta";
  /** O bloco de texto do perfil, pronto para o prompt. */
  resumo: string;
  [k: string]: unknown;
}

export interface Acervo {
  textos: TextoDoCorpus[];
  fichas: FichaDeEscrita[];
  perfis?: PerfilDeEscrita[];
}

export interface Referencia {
  id: string;
  usuario: string;
  nicho: string;
  formato: FormatoAcervo;
  multiplo: number | null;
  /** Por que entrou (para o log e para a conferência). */
  casou: string[];
  ficha: FichaDeEscrita;
  /** O texto, cortado para caber. */
  trecho: string;
}

export interface ResultadoReferencias {
  referencias: Referencia[];
  perfil: PerfilDeEscrita | null;
  /** O bloco pronto para o prompt (até `teto` caracteres). */
  bloco: string;
}

/**
 * Tipos de conta que escrevem parecido o bastante para servir de referência um ao outro. Marca de produto e founder
 * falando da própria marca contam história de produto; serviço local e especialista falam com o cliente de perto.
 */
export const VIZINHOS: Partial<Record<TipoConta, TipoConta[]>> = {
  marca_produto: ["founder_pessoal"],
  founder_pessoal: ["marca_produto", "criador_especialista"],
  servico_local: ["criador_especialista"],
  criador_especialista: ["servico_local", "founder_pessoal"],
  plataforma_saas: ["founder_pessoal", "criador_especialista"],
};
/** Contas que nunca servem de referência de escrita para uma empresa. */
export const TIPOS_FORA_DA_REFERENCIA: TipoConta[] = ["midia_noticia", "vagas"];
const FORA = TIPOS_FORA_DA_REFERENCIA;

const grupoDe = (nicho: string) => NICHOS.find((n) => n.id === nicho)?.grupo ?? (NICHOS.some((n) => n.id === nicho) ? "digital" : null);

/** Pontua o texto para o pedido. null: não pode entrar. */
/** O texto do acervo serve de referência de escrita pelas regras do radar (radar/referencia.ts), só pelo código. */
export function referenciaDeTexto(f: Pick<FichaDeEscrita, "tipo_de_conta">, t: Pick<TextoDoCorpus, "formato" | "multiplo" | "legenda" | "laminas">): boolean {
  return decidirReferencia(sinaisDeReferencia({ formato: t.formato, multiplo: t.multiplo, legenda: t.legenda, textosDaArte: t.laminas, tipoDeConta: f.tipo_de_conta })).serve.texto;
}

export function pontuar(f: FichaDeEscrita, t: TextoDoCorpus, p: PedidoReferencias): { pontos: number; casou: string[] } | null {
  if (!f.serve_de_referencia || FORA.includes(f.tipo_de_conta)) return null;
  // Rodada 15C (R1 a R6 do radar, só o código): fora o post de evento da vida pessoal e a notícia com prazo.
  if (!referenciaDeTexto(f, t)) return null;
  if (idiomaDoTexto(`${t.legenda}\n${t.laminas.join("\n")}`) !== "pt") return null;
  const casou: string[] = [];
  let pontos = 0;
  if (p.tipo_de_conta) {
    if (f.tipo_de_conta === p.tipo_de_conta) {
      pontos += 16;
      casou.push("tipo_de_conta");
    } else if (VIZINHOS[p.tipo_de_conta]?.includes(f.tipo_de_conta)) {
      pontos += 6;
      casou.push("tipo_vizinho");
    }
  }
  const mesmoNicho = t.nicho === p.nicho;
  const mesmoGrupo = !mesmoNicho && grupoDe(t.nicho) !== null && grupoDe(t.nicho) === grupoDe(p.nicho);
  const mesmoObjetivo = f.objetivo === p.objetivo;
  const mesmoRegistro = !!p.registro && f.registro.nivel === p.registro;
  if (mesmoNicho && mesmoObjetivo) {
    pontos += 12;
    casou.push("nicho+objetivo");
  } else if (mesmoObjetivo && mesmoRegistro && mesmoGrupo) {
    pontos += 9;
    casou.push("objetivo+registro+grupo");
  } else if (mesmoObjetivo) {
    pontos += 6;
    casou.push("objetivo");
  } else if (mesmoNicho) {
    pontos += 4;
    casou.push("nicho");
  }
  if (mesmoRegistro) pontos += 2;
  if (p.emocao && f.emocao === p.emocao) {
    pontos += 2;
    casou.push("emocao");
  }
  if (t.formato === p.formato) pontos += 1;
  // Gancho que provoca vale mais que gancho que só anuncia ou narra um dado (o feedback do Bruno sobre a r14).
  if (f.provoca.some((x) => x === "pergunta_direta" || x === "confissao" || x === "contradicao" || x === "curiosidade" || x === "voce" || x === "cena")) pontos += 1;
  if (f.provoca.length === 1 && (f.provoca[0] === "nenhuma" || f.provoca[0] === "dado")) pontos -= 1;
  if (!f.vicios.includes("nenhum")) pontos -= 1;
  if (!casou.length) return null;
  return { pontos, casou };
}

const corta = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);

/** O texto humano para o prompt: capa e lâminas (se houver) e a legenda, cortados, sem telefone, e-mail nem @ de terceiro. */
export function trechoDoTexto(t: TextoDoCorpus, max: number): string {
  const laminas = t.laminas.filter((l) => l.trim()).map((l) => mascararDados(l.replace(/\s*\n\s*/g, " "), t.usuario));
  const arte = laminas.length ? `Lâminas: ${laminas.map((l, i) => `[${i + 1}] ${l}`).join(" ")}\n` : "";
  const parteArte = corta(arte, Math.floor(max * 0.45));
  return `${parteArte}Legenda: ${corta(mascararDados(t.legenda, t.usuario).replace(/\n{2,}/g, "\n"), Math.max(120, max - parteArte.length - 9))}`;
}

const linhaDaFicha = (f: FichaDeEscrita) =>
  [
    `provoca: ${f.provoca.join(", ")}; fala em ${f.pessoa}; ${f.emocao}`,
    f.costura.como && `liga as frases: ${f.costura.como}${f.costura.conectivos.length ? ` (${f.costura.conectivos.slice(0, 4).map((c) => `"${c}"`).join(", ")})` : ""}`,
    `fecha com ${f.fecho.tipo.replace(/_/g, " ")}`,
    !f.vicios.includes("nenhum") && `não copiar: ${f.vicio_detalhe || f.vicios.join(", ")}`,
  ]
    .filter(Boolean)
    .join("; ");

/** O perfil que cabe: o do nicho, senão o do tipo de conta, senão o do objetivo. */
export function perfilDoPedido(perfis: PerfilDeEscrita[] | undefined, p: PedidoReferencias): PerfilDeEscrita | null {
  const ps = perfis ?? [];
  return (
    ps.find((x) => x.tipo === "nicho" && x.chave === p.nicho) ??
    (p.tipo_de_conta ? ps.find((x) => x.tipo === "tipo_de_conta" && x.chave === p.tipo_de_conta) : undefined) ??
    ps.find((x) => x.tipo === "objetivo" && x.chave === p.objetivo) ??
    null
  );
}

/**
 * As referências do pedido: até `max` (padrão 4, mínimo 3 quando há) textos, no máximo 1 por perfil do Instagram (para
 * não virar a voz de uma conta só), com o bloco pronto para o prompt dentro de `teto` caracteres (padrão 2.500; o
 * perfil de escrita vai à parte).
 */
/** Hash estável (FNV-1a) para a ordem sorteada por semente. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}
/** Folga de pontos dentro da qual a semente sorteia a ordem (o mesmo degrau da ordem de força). */
export const FOLGA_SORTEIO = 2;

/**
 * As referências do pedido. `semente` (o id do founder, da conta ou da vaga): sem ela, a busca é determinística e
 * founders do mesmo nicho e objetivo recebem as mesmas referências (auditoria R15); com ela, os candidatos de pontos
 * parecidos (até FOLGA_SORTEIO abaixo do melhor de cada degrau) saem numa ordem própria daquela semente, estável.
 */
export function buscarReferencias(acervo: Acervo, p: PedidoReferencias, op: { max?: number; teto?: number; semente?: string } = {}): ResultadoReferencias {
  const max = Math.min(5, Math.max(3, op.max ?? 4));
  const teto = op.teto ?? 2500;
  const textos = new Map(acervo.textos.map((t) => [t.id, t]));
  const candidatos = acervo.fichas
    .map((f) => {
      const t = textos.get(f.id);
      const r = t ? pontuar(f, t, p) : null;
      return t && r ? { f, t, ...r } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.pontos - a.pontos || (b.t.multiplo ?? 0) - (a.t.multiplo ?? 0) || a.f.id.localeCompare(b.f.id));
  if (op.semente && candidatos.length) {
    // Degraus de FOLGA_SORTEIO pontos a partir do melhor; dentro de cada degrau, a ordem da semente.
    const melhor = candidatos[0].pontos;
    const degrau = (x: (typeof candidatos)[number]) => Math.floor((melhor - x.pontos) / (FOLGA_SORTEIO + 1));
    candidatos.sort((a, b) => degrau(a) - degrau(b) || hash(`${op.semente}:${a.f.id}`) - hash(`${op.semente}:${b.f.id}`));
  }
  const escolhidos: typeof candidatos = [];
  const contas = new Set<string>();
  for (const c of candidatos) {
    if (escolhidos.length >= max) break;
    if (contas.has(c.t.usuario)) continue;
    contas.add(c.t.usuario);
    escolhidos.push(c);
  }
  // Cada referência ganha a mesma fatia do teto; o cabeçalho e a linha da ficha saem dela.
  const fatia = escolhidos.length ? Math.floor(teto / escolhidos.length) : teto;
  const referencias: Referencia[] = [];
  const partes: string[] = [];
  for (const [i, c] of escolhidos.entries()) {
    const cabeca = `${i + 1}. @${c.t.usuario} (${c.t.nicho}, ${c.t.formato}${c.t.multiplo ? `, ${c.t.multiplo}x o normal da conta` : ""})`;
    const ficha = corta(linhaDaFicha(c.f), Math.floor(fatia * 0.35));
    const trecho = trechoDoTexto(c.t, Math.max(150, fatia - cabeca.length - ficha.length - 8));
    referencias.push({ id: c.t.id, usuario: c.t.usuario, nicho: c.t.nicho, formato: c.t.formato, multiplo: c.t.multiplo, casou: c.casou, ficha: c.f, trecho });
    partes.push(`${cabeca}\n${trecho}\nComo funciona: ${ficha}`);
  }
  let bloco = partes.join("\n\n");
  if (bloco.length > teto) bloco = corta(bloco, teto);
  return { referencias, perfil: perfilDoPedido(acervo.perfis, p), bloco };
}

/**
 * Trechos que o texto gerado repete do acervo: sequências de `minPalavras` palavras seguidas (sem pontuação nem caixa)
 * iguais às de algum texto humano. Para conferir depois de escrever (o acervo ensina o tom, nunca a frase).
 */
export function trechosRepetidos(gerado: string, textos: Pick<TextoDoCorpus, "id" | "legenda" | "laminas">[], minPalavras = 6): { id: string; trecho: string }[] {
  const palavras = (t: string) => normalizar(t).split(" ").filter(Boolean);
  const g = palavras(gerado);
  if (g.length < minPalavras) return [];
  const janelas = new Set<string>();
  for (let i = 0; i + minPalavras <= g.length; i++) janelas.add(g.slice(i, i + minPalavras).join(" "));
  const achados: { id: string; trecho: string }[] = [];
  for (const t of textos) {
    const w = palavras(`${t.laminas.join("\n")}\n${t.legenda}`);
    for (let i = 0; i + minPalavras <= w.length; i++) {
      const j = w.slice(i, i + minPalavras).join(" ");
      if (janelas.has(j)) {
        achados.push({ id: t.id, trecho: j });
        break;
      }
    }
  }
  return achados;
}
