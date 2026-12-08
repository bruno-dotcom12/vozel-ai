// Resposta a uma mensagem da caixa (Rodada 8, onda B): classifica, escreve o rascunho na voz do founder e decide o
// modo. A Forja chama logo depois de gravar a mensagem (src/lib/caixa), dentro de comoServidor e de comContaDoCusto
// quando não há sessão (webhook, cron). Nunca lança erro: falhou, volta "outro", sem rascunho e em "aprovar". O custo
// vai para o livro custos_ia com a tarefa "resposta"; o limite do dia (rascunhos por conta) freia laço e robô.
// Depois das guardas em código, o revisor (Haiku) confere o rascunho: fato que não está na memória (qualquer nicho) e,
// nos regulados (saúde, advocacia, seguros e imóveis), promessa por insinuação. Quando a memória não tem o fato, volta a pergunta para a founder; a resposta dela passa por
// responderComFounder, que a devolve como resposta e a guarda na memória.
import type { Scope } from "@/lib/assinatura/contrato";
import { nichosRegulados } from "@/lib/aprendizado/tiques";
import { provedorConfigurado, type LLM } from "@/lib/llm";
import { comTarefa } from "@/lib/llm/medidor";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import { classificar, type Classificacao } from "./classificar";
import { mensagemCaixaSchema, type MensagemCaixa, type ModosDaConta, type ResultadoResposta } from "./contrato";
import { guardarRascunho, modoDaMensagem } from "./guardas";
import { escreverRascunho, ITENS_NO_RASCUNHO, revisarResposta, type ResultadoRascunho } from "./rascunho";

export * from "./contrato";
export { guardarRascunho, modoDaMensagem, respostaRepetida } from "./guardas";

export const AVISO_FALHA = "Não consegui ler esta mensagem agora. Responda você ou tente de novo daqui a pouco.";
export const AVISO_LIMITE = "O limite de rascunhos de hoje acabou. Amanhã volto a escrever; esta você responde do seu jeito.";
export const AVISO_SEM_IA = "A escrita de respostas está fora do ar agora. Responda do seu jeito.";
export const AVISO_EMOJI = "Mensagem só com emoji: uma curtida ou um emoji de volta basta.";
export const AVISO_CRITICA = "Crítica nunca sai sozinha: leia com calma e aprove só se a resposta for do seu jeito.";
export const AVISO_LEAD = "Pode ser um cliente. Responda logo e siga no privado.";
export const AVISO_INSINUACAO = "Tirei uma frase que dava a entender um resultado. Nesta área, a resposta conta o que você faz sem prometer efeito.";
export const AVISO_INVENTADO = "Tirei uma frase com um fato que não está na sua memória. Se for verdade, conte do seu jeito.";
export const AVISO_SEM_REVISOR = "Não consegui conferir a resposta (fato e promessa). Leia com atenção antes de aprovar.";

export interface OpcoesResponder {
  modos?: ModosDaConta;
  /** Textos das últimas respostas enviadas pela conta (até 20). */
  recentes?: string[];
  /** Nicho confirmado da conta: liga as regras de saúde e da OAB. */
  nicho?: string | null;
  /** Resumo do negócio ou contexto da marca: liga as mesmas regras quando o nicho não está confirmado. */
  marca?: string | null;
  /** Gênero do founder, quando a conta sabe: libera "obrigada" ou "obrigado" no rascunho. */
  genero?: "feminino" | "masculino" | null;
}

export interface DependenciasRespostas {
  /** Haiku para classificar. */
  classificador: () => LLM | null;
  /** Sonnet (editor) para escrever. */
  escritor: () => LLM | null;
  memoria: (scope: Scope, consulta: string) => Promise<MemoriaMotor>;
  /** true: cabe no limite do dia. */
  cabeNoDia: (scope: Scope) => Promise<boolean>;
  /** Haiku para o revisor (fato fora da memória e promessa). Ausente: o mesmo do classificador. */
  revisor?: () => LLM | null;
  /** Guarda a pergunta e a resposta da founder na memória (em segundo plano). */
  aprender?: (scope: Scope, texto: string) => Promise<unknown>;
}

async function memoriaDaConta(scope: Scope, consulta: string): Promise<MemoriaMotor> {
  const { buscarMemoria, lerEstiloMemoria } = await import("@/lib/memoria");
  const [itens, estilo] = await Promise.all([
    buscarMemoria(scope, { consulta, limite: ITENS_NO_RASCUNHO }),
    lerEstiloMemoria(scope),
  ]);
  return { itens, estilo };
}

export const dependenciasPadrao: DependenciasRespostas = {
  classificador: () => provedorConfigurado("rapido"),
  escritor: () => provedorConfigurado("editor"),
  memoria: memoriaDaConta,
  cabeNoDia: async (scope) => (await import("@/lib/workspace/frequency")).cabeNoLimite("resposta_rascunho", scope),
  revisor: () => provedorConfigurado("rapido"),
  aprender: async (scope, texto) => {
    const { alimentarMemoria, fonteIdDoTexto, emSegundoPlano } = await import("@/lib/memoria");
    emSegundoPlano("memória da caixa", () => alimentarMemoria(scope, { texto, fonte: "manual", fonte_id: fonteIdDoTexto("manual", "caixa", texto), perfil: "founder" }));
  },
};

/** O texto que busca a memória: a mensagem e o assunto do post. */
export function consultaDaMensagem(m: MensagemCaixa): string {
  return [m.texto, m.post?.gancho ?? ""].join("\n").trim().slice(0, 1000);
}

function resultado(c: Classificacao, r: Partial<ResultadoRascunho> & { avisos?: string[] }, op: OpcoesResponder, m: MensagemCaixa): ResultadoResposta {
  const texto = r.texto ?? null;
  const modo = modoDaMensagem({
    classe: c.classe, rede: m.rede, confianca: c.confianca, memoria_responde: !!r.memoria_responde,
    rascunho_mexido: !!r.mexeu || !!r.tiques?.length, tem_rascunho: !!texto, modos: op.modos,
  });
  const avisos = [...(r.avisos ?? [])];
  if (c.classe === "critica") avisos.unshift(AVISO_CRITICA);
  if (c.classe === "possivel_cliente") avisos.unshift(AVISO_LEAD);
  return {
    classe: c.classe,
    confianca: Math.round(c.confianca * 100) / 100,
    rascunho: modo === "nunca" ? null : texto,
    modo,
    avisos: [...new Set(avisos)],
    memoria_usada: r.memoria_usada ?? [],
    memoria_responde: !!r.memoria_responde,
    pergunta_founder: modo === "nunca" ? null : r.pergunta_founder ?? null,
  };
}

/** Classifica a mensagem e escreve o rascunho. Nunca lança erro. */
export async function responderMensagem(scope: Scope, entrada: MensagemCaixa, op: OpcoesResponder = {}, deps: DependenciasRespostas = dependenciasPadrao): Promise<ResultadoResposta> {
  const lida = mensagemCaixaSchema.safeParse(entrada);
  if (!lida.success) {
    console.error("[respostas] mensagem fora do formato");
    return { classe: "outro", confianca: 0, rascunho: null, modo: "aprovar", avisos: [AVISO_FALHA], memoria_usada: [], memoria_responde: false, pergunta_founder: null };
  }
  const m = lida.data;
  return comTarefa("resposta", async () => {
    let c: Classificacao = { classe: "outro", confianca: 0, fonte: "reserva" };
    try {
      c = await classificar(m, deps.classificador());
      if (c.classe === "spam") return resultado(c, {}, op, m);
      // Só emoji ou marcação, decidido sem IA: não precisa de rascunho.
      if (c.fonte === "sinais") return resultado(c, { avisos: c.classe === "elogio" ? [AVISO_EMOJI] : [] }, op, m);
      if (!(await deps.cabeNoDia(scope))) return resultado(c, { avisos: [AVISO_LIMITE] }, op, m);
      const escritor = deps.escritor();
      if (!escritor) return resultado(c, { avisos: [AVISO_SEM_IA] }, op, m);
      const memoria = await deps.memoria(scope, consultaDaMensagem(m));
      const regulado = nichosRegulados(op.nicho, op.marca ?? "");
      let r = await escreverRascunho(escritor, { mensagem: m, classe: c.classe, memoria, recentes: op.recentes, genero: op.genero }, regulado);
      if (r.texto) {
        const rev = await revisarResposta((deps.revisor ?? deps.classificador)(), {
          mensagem: m.texto, rascunho: r.texto,
          memoria: memoria.itens.slice(0, ITENS_NO_RASCUNHO).map((i) => i.texto),
          post: [m.post?.gancho, m.post?.legenda].filter(Boolean).join("\n"),
          regulado: regulado.saude || regulado.juridico || regulado.seguros || regulado.imobiliario,
        });
        // Frase tirada ou revisor fora do ar: vai para aprovação, com o aviso do que aconteceu.
        if (!rev.conferido) r = { ...r, mexeu: true, avisos: [...r.avisos, AVISO_SEM_REVISOR] };
        else if (rev.tiradas.length) r = {
          ...r, texto: rev.texto, mexeu: true,
          avisos: [...r.avisos, ...(rev.motivos.includes("promessa") ? [AVISO_INSINUACAO] : []), ...(rev.motivos.includes("inventado") ? [AVISO_INVENTADO] : [])],
        };
      }
      return resultado(c, r, op, m);
    } catch (e) {
      console.error(`[respostas] rascunho falhou (${e instanceof Error ? e.name : "erro"})`);
      return resultado(c, { avisos: [AVISO_FALHA] }, op, m);
    }
  });
}

/**
 * A founder respondeu a pergunta que a memória não sabia. O texto dela vai como resposta, palavra por palavra (só
 * aparado); as guardas só avisam, não cortam nada, porque é a fala dela. A pergunta e a resposta entram na memória
 * (fonte "manual"), em segundo plano, para a próxima mensagem igual já ter resposta. Nunca lança erro.
 */
export async function responderComFounder(
  scope: Scope,
  e: { mensagem: MensagemCaixa; pergunta: string; resposta: string },
  op: Pick<OpcoesResponder, "nicho" | "marca"> = {},
  deps: Pick<DependenciasRespostas, "aprender"> = dependenciasPadrao,
): Promise<{ texto: string; avisos: string[] }> {
  const texto = (e.resposta ?? "").replace(/\r/g, "").trim().slice(0, 2200);
  const avisos: string[] = [];
  try {
    if (!texto) return { texto, avisos: ["A resposta está vazia."] };
    const regulado = nichosRegulados(op.nicho, op.marca ?? "");
    const conferida = guardarRascunho(texto, { tipo: e.mensagem.tipo, rede: e.mensagem.rede, ...regulado, daFounder: true });
    // A guarda tiraria algo: na fala da founder, só avisa (ela decide).
    for (const a of conferida.avisos) if (!/Escreva a sua|Tirei um link/.test(a)) avisos.push(a.replace(/^Tirei/, "Atenção: a guarda tiraria"));
    const pergunta = e.pergunta.replace(/\s+/g, " ").trim();
    await (deps.aprender?.(scope, `${pergunta}\n${texto}`) ?? Promise.resolve()).catch((err: unknown) => {
      console.error(`[respostas] não guardou na memória (${err instanceof Error ? err.name : "erro"})`);
    });
  } catch (err) {
    console.error(`[respostas] responderComFounder (${err instanceof Error ? err.name : "erro"})`);
  }
  return { texto, avisos: [...new Set(avisos)] };
}
