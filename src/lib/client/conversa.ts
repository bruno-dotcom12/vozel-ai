// Entrevista em conversa no navegador: uma pergunta escrita por vez, resposta por áudio ou texto, e a IA decide a
// próxima (puxar a história, pedir o número, pedir a opinião contrária, mudar de tema ou encerrar). O contrato é o de
// src/lib/video/contrato.ts. Também traz a conversa de exemplo, que roda inteira no aparelho, para mostrar a tela
// sem conta e sem servidor.
import type { ConversaPedido, ConversaResposta, MaterialConversa, TipoProxima } from "@/lib/video/contrato";
import { ErroConta, pedirConta } from "./conta";

export type { ConversaResposta, MaterialConversa, TipoProxima };

/**
 * Liga a entrevista em conversa na aba "Sobre você". Desligada (padrão), a porta principal são as perguntas da
 * semana. O valor entra no build (NEXT_PUBLIC_), então mudar pede deploy novo. O servidor tem a própria chave
 * (ENTREVISTA_CONVERSA); com ela desligada a rota responde 501 e a tela cai nas perguntas da semana do mesmo jeito.
 */
export const conversaNaTela = () => {
  const v = process.env.NEXT_PUBLIC_ENTREVISTA_CONVERSA?.trim().toLowerCase();
  return v === "1" || v === "true";
};

/** A pergunta que está na tela. "entrevista" é a da semana (a primeira, ou a que veio no e-mail de domingo). */
export interface PerguntaConversa {
  texto: string;
  tipo: TipoProxima | "entrevista";
  id?: string;
  tema?: string;
}

export type RespostaConversa = { texto: string } | { gravacao_id: string } | { pular: true };

export const MATERIAL_VAZIO: MaterialConversa = { historias: [], numeros: [], opinioes: [] };

/** Quem responde a conversa: o servidor de verdade ou o exemplo. */
export interface MotorConversa {
  responder(pergunta: PerguntaConversa, resposta: RespostaConversa): Promise<ConversaResposta>;
}

/** Rota da conversa. Servidor sem ela responde 404 ou 501, e a tela volta para a entrevista antiga. */
export function motorDoServidor(entrevistaId: string): MotorConversa {
  return {
    async responder(pergunta, resposta) {
      const corpo: ConversaPedido = {
        entrevista_id: entrevistaId,
        pergunta: { texto: pergunta.texto.slice(0, 1000), ...(pergunta.tipo ? { tipo: pergunta.tipo } : {}), ...(pergunta.id ? { id: pergunta.id } : {}) },
        resposta,
      };
      const r = await pedirConta<ConversaResposta>("/api/conta/entrevista/conversa", { method: "POST", body: JSON.stringify(corpo) });
      return normalizar(r);
    },
  };
}

/** Resposta do servidor que quer dizer "a conversa ainda não existe aqui". */
export const semConversa = (e: unknown) => e instanceof ErroConta && (e.status === 404 || e.status === 501);

/**
 * Pergunta ao servidor se a conversa existe, sem gravar nada: um pedido vazio volta 400 (pedido inválido) quando a
 * rota existe, e 404/501 quando não. Qualquer outro erro (sessão, rede) conta como "existe": a tela da conversa
 * mostra o erro na hora de responder, com o texto certo.
 */
export async function conversaNoServidor(): Promise<boolean> {
  try {
    await pedirConta("/api/conta/entrevista/conversa", { method: "POST", body: "{}" });
    return true;
  } catch (e) {
    return !semConversa(e);
  }
}

const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : []);

/** Material lido de qualquer lugar (servidor ou aparelho): só listas de frases. */
export function lerMaterial(m: unknown): MaterialConversa {
  const x = (m ?? {}) as Partial<Record<keyof MaterialConversa, unknown>>;
  return { historias: lista(x.historias), numeros: lista(x.numeros), opinioes: lista(x.opinioes) };
}

/** Tolera campo faltando: a tela nunca quebra por um material incompleto. */
export function normalizar(r: ConversaResposta): ConversaResposta {
  const medidor = Number(r?.medidor);
  return {
    proxima: { tipo: r?.proxima?.tipo ?? "encerrar", pergunta: (r?.proxima?.pergunta ?? "").trim(), ...(r?.proxima?.tema ? { tema: r.proxima.tema } : {}) },
    medidor: Number.isFinite(medidor) ? Math.max(0, Math.min(100, Math.round(medidor))) : 0,
    material: lerMaterial(r?.material),
    ...(r?.resposta_transcrita ? { resposta_transcrita: r.resposta_transcrita } : {}),
  };
}

// ---------- Leitura para a tela ----------

export type GrupoMaterial = keyof MaterialConversa;
export const GRUPOS_MATERIAL: { chave: GrupoMaterial; titulo: string; um: string; varios: string; artigo: "um" | "uma" }[] = [
  { chave: "historias", titulo: "Histórias", um: "história", varios: "histórias", artigo: "uma" },
  { chave: "numeros", titulo: "Números", um: "número", varios: "números", artigo: "um" },
  { chave: "opinioes", titulo: "Opiniões", um: "opinião", varios: "opiniões", artigo: "uma" },
];

export const contagem = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Frase do medidor "o que já tenho para os seus posts", sem prometer resultado. */
export function leituraDoMedidor(m: number): string {
  if (m >= 100) return "Já dá para a próxima pauta";
  if (m >= 70) return "Quase lá";
  if (m >= 35) return "Juntando material";
  if (m > 0) return "Começando";
  return "Nada ainda";
}

/** Uma linha de ajuda embaixo da pergunta, pelo que a IA quer agora. */
export function ajudaDoTipo(t: PerguntaConversa["tipo"]): string {
  switch (t) {
    case "puxar_historia":
      return "Conte como foi: o começo, a virada e como terminou.";
    case "pedir_numero":
      return "Um número aproximado já serve.";
    case "opiniao_contraria":
      return "Pode discordar. O que vale é o que você pensa.";
    case "mudar_tema":
      return "Outro assunto, para variar os posts.";
    default:
      return "Fale do seu jeito. Um minuto basta.";
  }
}

/** Itens que entraram no material entre uma resposta e outra, com o grupo de cada um. */
export function novidades(antes: MaterialConversa, depois: MaterialConversa): { grupo: GrupoMaterial; texto: string }[] {
  const novos: { grupo: GrupoMaterial; texto: string }[] = [];
  for (const { chave } of GRUPOS_MATERIAL) {
    const vistos = new Set(antes[chave]);
    for (const t of depois[chave]) if (!vistos.has(t)) novos.push({ grupo: chave, texto: t });
  }
  return novos;
}

// ---------- Conversa de exemplo ----------

type Passo = { tipo: TipoProxima; pergunta: string; tema: string; rende: GrupoMaterial | null; medidor: number };

/** Founder de exemplo: um software de agenda para clínicas. `rende` é o grupo que a resposta a esta pergunta enche. */
const ROTEIRO: Passo[] = [
  { tipo: "puxar_historia", tema: "Cliente que quase desistiu", pergunta: "Qual foi a última vez que um cliente quase desistiu de você? Conte o que aconteceu.", rende: "historias", medidor: 20 },
  { tipo: "puxar_historia", tema: "Cliente que quase desistiu", pergunta: "E o que fez ele mudar de ideia? Conte o momento exato da virada.", rende: null, medidor: 34 },
  { tipo: "pedir_numero", tema: "Cliente que quase desistiu", pergunta: "Isso tem número? Quantas faltas a clínica tinha por mês antes e quantas tem agora, mais ou menos.", rende: "numeros", medidor: 55 },
  { tipo: "opiniao_contraria", tema: "Faltas", pergunta: "Muita gente no seu mercado diz que a culpa das faltas é do paciente. Você concorda?", rende: "opinioes", medidor: 72 },
  { tipo: "mudar_tema", tema: "Antes de comprar", pergunta: "Mudando de assunto: que pergunta os clientes fazem antes de comprar que você já cansou de responder?", rende: null, medidor: 80 },
  { tipo: "puxar_historia", tema: "Antes de comprar", pergunta: "Me dê um exemplo de uma vez em que essa dúvida quase custou uma venda.", rende: "historias", medidor: 100 },
];

/** O que a pessoa respondeu, em uma linha curta: a primeira frase, cortada numa palavra inteira. */
export function resumoDaResposta(texto: string, grupo: GrupoMaterial | null = null, max = 90): string {
  const limpo = texto.replace(/\s+/g, " ").trim();
  const frases = limpo.split(/(?<=[.!?])\s+/);
  // Para número, começa na frase que tem o número; frase curta demais ("Foi em março.") ganha a seguinte.
  const inicio = Math.max(0, grupo === "numeros" ? frases.findIndex((f) => /\d/.test(f)) : 0);
  let frase = frases[inicio] ?? "";
  for (let i = inicio + 1; frase.length < 30 && i < frases.length; i++) frase = `${frase} ${frases[i]}`;
  const semPonto = frase.replace(/[.!?]+$/, "");
  if (semPonto.length <= max) return semPonto;
  const corte = semPonto.slice(0, max);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), max * 0.6)).trim()}…`;
}

/** Áudio de exemplo "transcrito": o áudio não sai do aparelho, então a transcrição é a de um founder de exemplo. */
export const FALAS_DE_EXEMPLO = [
  "Foi em março. Uma clínica de fisioterapia pediu para cancelar porque achou que a agenda não resolvia nada.",
  "Eu mostrei o relatório das faltas da semana, paciente por paciente. Ela viu que o lembrete tinha segurado seis consultas.",
  "Eles tinham umas 40 faltas por mês. Hoje ficam em 11, mais ou menos.",
  "Não concordo. Paciente falta porque a clínica facilita. Se confirmar na véspera, quase ninguém some.",
  "Se dá para usar pelo celular. Todo mundo pergunta isso, mesmo depois de ver a demonstração.",
  "Uma dentista quase fechou com outro sistema porque achou que o nosso só funcionava no computador. Mandei um vídeo de 30 segundos da tela do celular e ela assinou no mesmo dia.",
];

/**
 * Conversa de exemplo, inteira no aparelho: segue o roteiro acima, monta o material com as respostas da pessoa e
 * espera um pouco antes de cada pergunta, como o servidor. `pular` passa para o próximo assunto.
 */
export function motorDeExemplo(opcoes: { esperaMs?: number; esperar?: (ms: number) => Promise<void> } = {}): MotorConversa {
  const esperar = opcoes.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const material: MaterialConversa = { historias: [], numeros: [], opinioes: [] };
  let passo = 0;
  let medidor = 0;
  return {
    async responder(_pergunta, resposta) {
      await esperar(opcoes.esperaMs ?? 1100);
      const atual = ROTEIRO[Math.min(passo, ROTEIRO.length - 1)];
      if ("pular" in resposta) {
        // Pula para o primeiro passo de outro tema (ou encerra, se não houver).
        const outro = ROTEIRO.findIndex((p, i) => i > passo && p.tema !== atual.tema);
        passo = outro === -1 ? ROTEIRO.length : outro;
      } else {
        const texto = "texto" in resposta ? resposta.texto : FALAS_DE_EXEMPLO[passo % FALAS_DE_EXEMPLO.length];
        if (atual.rende) {
          const item = resumoDaResposta(texto, atual.rende);
          if (item && !material[atual.rende].includes(item)) material[atual.rende].push(item);
        }
        medidor = Math.max(medidor, atual.medidor);
        passo += 1;
      }
      const copia = { historias: [...material.historias], numeros: [...material.numeros], opinioes: [...material.opinioes] };
      const transcrita = "gravacao_id" in resposta ? { resposta_transcrita: FALAS_DE_EXEMPLO[(passo - 1) % FALAS_DE_EXEMPLO.length] } : {};
      const prox = ROTEIRO[passo];
      if (!prox)
        return { proxima: { tipo: "encerrar", pergunta: "Obrigado por contar." }, medidor: Math.max(medidor, 100), material: copia, ...transcrita };
      return { proxima: { tipo: prox.tipo, pergunta: prox.pergunta, tema: prox.tema }, medidor, material: copia, ...transcrita };
    },
  };
}

/** O que o founder de exemplo "fala" no áudio para esta pergunta. */
export function falaDeExemplo(pergunta: string): string {
  const i = ROTEIRO.findIndex((p) => p.pergunta === pergunta);
  return FALAS_DE_EXEMPLO[Math.max(0, i) % FALAS_DE_EXEMPLO.length];
}

/** Primeira pergunta do exemplo (no real, vem da entrevista da semana). */
export const PRIMEIRA_DE_EXEMPLO: PerguntaConversa = { texto: ROTEIRO[0].pergunta, tipo: "entrevista", tema: ROTEIRO[0].tema };
