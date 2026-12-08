// "Pedir ajuste" do vídeo de exemplo, sem servidor: entende alguns pedidos do jeito que o founder fala e responde
// como a rota /ajuste (proposta com resumo, pergunta com opções, ou "isso ainda não dá"). As operações passam pelo
// mesmo aplicarOperacoes da Forja (validação e resumo iguais aos do servidor). Só para a tela de exemplo e os
// testes; o de verdade é a IA no servidor.
import { aplicarOperacoes, CORES_POR_NOME, resumoDasRecusas, type AjusteResposta, type Operacao } from "@/lib/video/ajuste";
import { trechosFinais, type EdicaoVideo, type EstiloLegenda, type Transcricao } from "@/lib/video/contrato";
import { encurtarPelasFrases } from "@/lib/video/encurtar";

const sem = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const CORES: [RegExp, string][] = [
  [/amarel/, CORES_POR_NOME.amarelo],
  [/verde/, CORES_POR_NOME.verde],
  [/roxo|roxa/, CORES_POR_NOME.roxo],
  [/laranja/, CORES_POR_NOME.laranja],
  [/vermelh/, CORES_POR_NOME.vermelho],
  [/rosa/, CORES_POR_NOME.rosa],
  [/azul/, CORES_POR_NOME.azul],
  [/branc/, CORES_POR_NOME.branco],
];

const ESTILOS: [RegExp, EstiloLegenda][] = [
  [/caixa|fundo/, "caixa"],
  [/discreta|pequena|rodape/, "discreta"],
  [/salta|pula|karaoke/, "salta"],
  [/frase|limpa/, "frase"],
  [/destaque|colorida|na cor/, "destaque"],
];

export const NAO_DA = "Isso ainda não dá. Dá para cortar um trecho, mudar o começo e o fim, o texto do gancho, a legenda, a capa e a duração.";

/** Frases da fala que estão no vídeo final (para perguntar qual parte cortar). */
function frasesNoFinal(t: Transcricao, e: EdicaoVideo): { ini_ms: number; fim_ms: number; texto: string }[] {
  const trechos = trechosFinais(e);
  const dentro = (ms: number) => trechos.some((x) => ms >= x.ini_ms && ms < x.fim_ms);
  const saida: { ini_ms: number; fim_ms: number; texto: string }[] = [];
  let atual: typeof t.palavras = [];
  const fechar = () => {
    if (atual.length) saida.push({ ini_ms: atual[0].ini_ms, fim_ms: atual.at(-1)!.fim_ms, texto: atual.map((x) => x.texto).join(" ") });
    atual = [];
  };
  for (const p of t.palavras) {
    if (!dentro((p.ini_ms + p.fim_ms) / 2)) continue;
    atual.push(p);
    if (/[.!?]$/.test(p.texto)) fechar();
  }
  fechar();
  return saida;
}

/** Até ~42 caracteres, cortando na palavra. */
const curta = (t: string) => (t.length <= 42 ? t : `${t.slice(0, 42).replace(/\s+\S*$/, "").replace(/[,;:]$/, "")}…`);

/** O pedido em operações, ou uma pergunta, ou "não dá". Vários pedidos na mesma frase viram várias operações. */
function interpretar(pedido: string, e: EdicaoVideo, t: Transcricao): { operacoes: Operacao[]; resumo?: string[]; pergunta?: AjusteResposta["pergunta"]; nao_da?: string } {
  const p = sem(pedido);
  if (/zoom|musica|trilha|efeito|transica|filtro|imagem por cima|foto por cima|emoji|figurinha/.test(p)) return { operacoes: [], nao_da: NAO_DA };

  const ops: Operacao[] = [];
  const gancho = /gancho\s*[:=]\s*(.+)$/i.exec(pedido)?.[1]?.trim().replace(/^["'“]|["'”]$/g, "");
  if (gancho) return { operacoes: [{ tipo: "gancho", texto: gancho }] };

  if (/legenda|letra|palavra|cor\b/.test(p)) {
    const cor = CORES.find(([re]) => re.test(p));
    if (cor) ops.push({ tipo: "legenda_cor", cor: cor[1] });
    const estilo = ESTILOS.find(([re]) => re.test(p));
    if (estilo) ops.push({ tipo: "legenda_estilo", estilo: estilo[1] });
  }
  const porBloco = /\b([234])\s*palavras?/.exec(p);
  if (porBloco) ops.push({ tipo: "palavras_por_bloco", n: Number(porBloco[1]) });

  const segundos = /(\d{2})\s*(s\b|seg)/.exec(p);
  const resumo: string[] = [];
  if (segundos) {
    // Como no servidor: frases inteiras do meio, a abertura e a chamada ficam (encurtar.ts).
    const fim = Math.max(e.aparar.fim_ms, ...t.palavras.map((x) => x.fim_ms));
    const r = encurtarPelasFrases(Number(segundos[1]), e, t, fim);
    ops.push(...r.operacoes);
    resumo.push(...r.resumo);
  }

  if (/capa/.test(p)) {
    const lista = frasesNoFinal(t, e);
    const meio = lista[Math.floor(lista.length / 2)];
    if (meio) ops.push({ tipo: "capa", quadro_ms: meio.ini_ms });
  }

  if (/\b(corta|cortar|tira|tirar|remove)\b/.test(p)) {
    const lista = frasesNoFinal(t, e);
    // A opção é a citação da fala (sem tempo), como o servidor manda; a escolha volta em "Ele escolheu: [...]".
    const citacao = (f: { texto: string }) => `“${curta(f.texto)}”`;
    const resposta = /ele escolheu: \[(.+?)\]\.\)$/i.exec(pedido.replace(/\s+$/, ""))?.[1];
    const escolhida = resposta ? lista.find((f) => citacao(f) === resposta) : null;
    if (!escolhida)
      return {
        operacoes: [],
        pergunta: {
          texto: "Qual parte você quer tirar?",
          opcoes: lista.slice(0, 4).map(citacao),
        },
      };
    ops.push({ tipo: "cortar", ini_ms: escolhida.ini_ms, fim_ms: escolhida.fim_ms });
  }

  if (!ops.length) return { operacoes: [], nao_da: "Não entendi o que mudar. Tente assim: “corta a parte do preço”, “legenda amarela” ou “deixa com 30 segundos”." };
  return { operacoes: ops, ...(resumo.length ? { resumo } : {}) };
}

export function ajusteDeExemplo(pedido: string, e: EdicaoVideo, t: Transcricao): AjusteResposta {
  const i = interpretar(pedido, e, t);
  if (i.pergunta || i.nao_da) return { operacoes: [], resumo: [], edicao: e, ...(i.pergunta ? { pergunta: i.pergunta } : {}), ...(i.nao_da ? { nao_da: i.nao_da } : {}) };
  const r = aplicarOperacoes(e, i.operacoes, t, 0);
  if (!r.aplicadas.length) return { operacoes: [], resumo: [], edicao: e, nao_da: resumoDasRecusas(r.recusadas)[0] ?? NAO_DA };
  return { operacoes: r.aplicadas, resumo: [...(i.resumo ?? []), ...r.resumo, ...resumoDasRecusas(r.recusadas)], edicao: r.edicao };
}
