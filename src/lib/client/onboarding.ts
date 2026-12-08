// Apoio do onboarding em camadas (telas 1, 2 e 3). Tudo aqui roda no navegador e não chama IA.
import type { ConhecimentoFounder, FormatoMotor, Frequencia, ObjetivoId, PesquisaMercado, Preferencias, SugestaoConcorrente, SugestoesOnboarding, TomDeVoz } from "@/lib/motor/contrato";
import { avisarCreditosMudaram, avisarSemCreditos, erroDeCredito } from "./creditos";
import { pesquisaMercadoSchema } from "@/lib/motor/contrato";
import type { BrandProfile } from "@/lib/types";
import { semContextoPrivado } from "@/lib/contexto/revisao";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";

export type PerfilAlvo = Preferencias["perfil_alvo"];
export type RedeArroba = "instagram" | "linkedin" | "x";

export const PERFIS: { id: PerfilAlvo; nome: string }[] = [
  { id: "founder", nome: "Eu, founder" },
  { id: "empresa", nome: "A empresa" },
  { id: "ambos", nome: "Os dois" },
];

export const REDES_ARROBA: { id: RedeArroba; nome: string }[] = [
  { id: "instagram", nome: "Instagram" },
  { id: "linkedin", nome: "LinkedIn" },
  { id: "x", nome: "X" },
];

/** Descobre a rede pelo link colado. Um @ solto não diz a rede, então devolve null e vale o seletor. */
export function detectarRede(valor: string): RedeArroba | null {
  const v = valor.trim().toLowerCase();
  if (/linkedin\.com|^in\//.test(v)) return "linkedin";
  if (/instagram\.com|instagr\.am/.test(v)) return "instagram";
  if (/(^|\/\/|\.|^www\.)(x|twitter)\.com/.test(v)) return "x";
  return null;
}

/** As três perguntas do passo "O que só você sabe", na ordem da tela. */
export const PERGUNTAS_FOUNDER: { id: "problema_cliente" | "objecao_cliente" | "diferencial"; pergunta: string; exemplo: string }[] = [
  {
    id: "problema_cliente",
    pergunta: "Qual problema você resolve para o seu cliente?",
    exemplo: "Ex.: Dono de loja perde venda porque demora para responder no WhatsApp.",
  },
  {
    id: "objecao_cliente",
    pergunta: "Qual dúvida mais aparece antes de alguém comprar?",
    exemplo: "Ex.: Se precisa trocar de sistema para usar.",
  },
  {
    id: "diferencial",
    pergunta: "Por que o cliente escolhe vocês e não outra opção?",
    exemplo: "Ex.: A gente configura tudo em um dia, sem precisar de TI.",
  },
];

/** Bloco opcional "Para seus posts terem a sua cara", depois das três principais. */
export const PERGUNTAS_EXTRAS: { id: "historia" | "crenca_contraria" | "caso_com_numero"; pergunta: string; exemplo: string }[] = [
  {
    id: "historia",
    pergunta: "Conte uma história real de um cliente ou do seu negócio",
    exemplo: "Ex.: Uma cliente quase desistiu no primeiro mês e hoje indica a gente para as amigas.",
  },
  {
    id: "crenca_contraria",
    pergunta: "No que você discorda do que todo mundo no seu mercado fala?",
    exemplo: "Ex.: Todo mundo diz para postar todo dia. Eu acho que dois posts bons por semana vendem mais.",
  },
  {
    id: "caso_com_numero",
    pergunta: "Um resultado real, com número, que você já entregou",
    exemplo: "Ex.: Uma clínica reduziu as faltas de 30% para 8% em dois meses.",
  },
];

export const PERFIS_VALIDOS = PERFIS.map((p) => p.id);

/** O que a tela 2 mostra quando /api/inferir não responde. */
export function sugestoesPadrao(perfil: PerfilAlvo): SugestoesOnboarding {
  const objetivos: ObjetivoId[] = perfil === "founder" ? ["autoridade_founder", "gerar_clientes"] : ["gerar_clientes"];
  const tom: TomDeVoz = { formal_descontraido: 0.5, tecnico_simples: 0.5, serio_humor: 0.3, cauteloso_provocador: 0.4 };
  return {
    nicho: "outro",
    publico_alvo: "",
    objetivos,
    tom_de_voz: tom,
    exemplo_tom: fraseDoTom(tom),
    formatos: ["carrossel", "estatico", "dado_de_impacto", "bastidor"],
    frequencia: "constante",
    porque_frequencia: "3 Reels e 1 carrossel no Instagram e 3 posts no LinkedIn: o maior ganho de alcance, numa gravação de 30 a 40 minutos por semana.",
  };
}

const faixa = (v: number) => (v < 0.34 ? 0 : v > 0.66 ? 2 : 1);

/**
 * Frase de exemplo montada por combinação das réguas. Cada régua mexe numa parte:
 * cauteloso/provocador decide a afirmação, técnico/simples a explicação, sério/humor o fecho
 * e formal/descontraído o jeito de falar em todas elas.
 */
export function fraseDoTom(t: TomDeVoz): string {
  const solto = t.formal_descontraido >= 0.5;
  const afirmacoes = solto
    ? [
        "Pelo que a gente vê, muita equipe ainda perde tempo com relatório feito na mão.",
        "Todo mundo ainda perde horas com relatório feito na mão.",
        "Relatório feito na mão é dinheiro jogado fora. Pronto, falei.",
      ]
    : [
        "Nossos dados indicam que parte das equipes ainda perde tempo com relatórios manuais.",
        "A maioria das equipes ainda perde horas com relatórios manuais.",
        "Relatórios manuais são o maior desperdício da sua operação.",
      ];
  const explicacoes = solto
    ? [
        "Com a API puxando e consolidando os dados sozinha, o fechamento sai em minutos.",
        "Quando os números se juntam sozinhos, o fechamento sai em minutos.",
        "Com tudo num lugar só, o que levava dias fica pronto rapidinho.",
      ]
    : [
        "Com integração via API e consolidação automática, o ciclo de fechamento cai de dias para minutos.",
        "Quando os dados se consolidam sozinhos, o fechamento cai de dias para minutos.",
        "Com tudo em um só lugar, o que levava dias fica pronto em minutos.",
      ];
  const fechos = solto ? ["", "Seu café agradece.", "Sobra tempo até para responder o grupo da família."] : ["", "Sua equipe agradece.", "E ainda sobra tempo para o cafezinho com calma."];
  return [afirmacoes[faixa(t.cauteloso_provocador)], explicacoes[faixa(t.tecnico_simples)], fechos[faixa(t.serio_humor)]]
    .filter(Boolean)
    .join(" ");
}

/** Adivinha o tipo da inspiração pelo link, só para dar uma pista ao motor. */
export function tipoDaInspiracao(url: string): "post" | "perfil" | "video" {
  const u = url.toLowerCase();
  if (/youtube\.com|youtu\.be|tiktok\.com|\/reel|vimeo\.com/.test(u)) return "video";
  if (/\/(p|posts|status|feed\/update)\//.test(u)) return "post";
  try {
    const partes = new URL(u).pathname.split("/").filter(Boolean);
    if (partes.length <= 1 || (partes[0] === "in" && partes.length <= 2) || (partes[0] === "company" && partes.length <= 2)) return "perfil";
  } catch {
    /* link inválido é filtrado antes */
  }
  return "post";
}

/** Completa o https:// e devolve null se não parecer um link. */
export function normalizarLink(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  const comProtocolo = /^https?:\/\//i.test(t) ? t : `https://${t.replace(/^\/+/, "")}`;
  try {
    const u = new URL(comProtocolo);
    return /\.[a-z]{2,}$/i.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Até 3 links de concorrentes, completos e sem repetição. O que não parece link fica de fora. */
export function normalizarConcorrentes(links: string[]): string[] {
  const vistos = new Set<string>();
  for (const l of links) {
    const u = normalizarLink(l);
    if (u && u.length <= 500) vistos.add(u);
  }
  return [...vistos].slice(0, 3);
}

/**
 * Sugestões de concorrentes e pesquisa de mercado do POST /api/concorrentes. Com busca na web leva de 20 a 45 s.
 * Qualquer falha (rota ausente, tempo esgotado, resposta estranha) vira lista vazia: os campos manuais continuam valendo.
 */
export async function buscarSugestoesConcorrentes(
  brand: BrandProfile,
  publico: string,
  sinal?: AbortSignal,
  contexto?: ContextoConfirmado,
): Promise<{ sugestoes: SugestaoConcorrente[]; pesquisa?: PesquisaMercado }> {
  // Controlador próprio em vez de AbortSignal.any, que falta em iPhone mais antigo.
  const ctrl = new AbortController();
  const parar = () => ctrl.abort();
  const relogio = setTimeout(parar, 95000);
  sinal?.addEventListener("abort", parar);
  let corpo: { sugestoes?: unknown; pesquisa?: unknown };
  try {
    const res = await fetch("/api/concorrentes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brand, publico: publico.trim().slice(0, 300) || undefined, contexto }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      // Créditos do piloto (Rodada 11): sem crédito, a frase com o contato (a tela mostra o aviso, não "não achamos").
      const credito = erroDeCredito(res.status, await res.json().catch(() => null));
      if (credito) {
        avisarSemCreditos();
        throw new Error(credito);
      }
      throw new Error(String(res.status));
    }
    corpo = (await res.json()) as { sugestoes?: unknown; pesquisa?: unknown };
    avisarCreditosMudaram();
  } finally {
    clearTimeout(relogio);
    sinal?.removeEventListener("abort", parar);
  }
  const vistos = new Set<string>();
  const out: SugestaoConcorrente[] = [];
  for (const s of Array.isArray(corpo?.sugestoes) ? corpo.sugestoes : []) {
    if (!s || typeof s !== "object") continue;
    const { nome, url, motivo, fonte, confianca, pre_marcar } = s as Partial<SugestaoConcorrente>;
    const link = typeof url === "string" ? normalizarLink(url) : null;
    if (!link || link.length > 500 || vistos.has(link) || typeof nome !== "string" || !nome.trim()) continue;
    vistos.add(link);
    out.push({
      nome: nome.trim().slice(0, 80),
      url: link,
      motivo: typeof motivo === "string" ? motivo.trim().slice(0, 200) : "",
      fonte: fonte === "base_nicho" ? "base_nicho" : "ia",
      // A tela marca sozinha só o que o servidor garantiu; sem esses campos, nada vem marcado.
      ...(confianca === "alta" || confianca === "media" ? { confianca } : {}),
      ...(pre_marcar === true ? { pre_marcar: true } : {}),
    });
  }
  const pesquisa = corpo?.pesquisa ? pesquisaMercadoSchema.safeParse(corpo.pesquisa) : null;
  return { sugestoes: out.slice(0, 6), ...(pesquisa?.success ? { pesquisa: pesquisa.data } : {}) };
}

/** Acrescenta uma transcrição ao texto já escrito, sem apagar o que já tinha (separado por espaço, cortado no limite do campo). */
export function acrescentarTexto(base: string, novo: string, max: number): string {
  return [base.trim(), novo.trim()].filter(Boolean).join(" ").slice(0, max);
}

// ---------- Resposta gravada (com a conta ligada) ----------

/** Transcrição de uma resposta gravada. Vai para as preferências (motor e memória), mas a tela não mostra o texto. */
export interface RespostaGravada {
  texto: string;
  duracaoS: number;
}

/** Um campo do onboarding: o que a pessoa escreveu (visível) e a gravação (escondida). */
export interface RespostaDoCampo {
  escrito: string;
  gravada: RespostaGravada | null;
}

/** Valor que vai para as preferências: o escrito e, por trás, a transcrição, no limite do campo. */
export function juntarResposta(r: RespostaDoCampo, max: number): string {
  // Sem gravação, o escrito vai como está (o espaço no fim é a pessoa ainda digitando).
  if (!r.gravada?.texto.trim()) return r.escrito.slice(0, max);
  return acrescentarTexto(r.escrito, r.gravada.texto, max);
}

/** Duração para a tela: "45 s", "1 min", "1 min 12 s". */
export function duracaoFalada(segundos: number): string {
  const t = Math.max(1, Math.round(segundos));
  const min = Math.floor(t / 60);
  const s = t % 60;
  if (!min) return `${s} s`;
  return s ? `${min} min ${s} s` : `${min} min`;
}

const CHAVE_GRAVADAS = "socialai:respostas-gravadas";
type Guardada = RespostaDoCampo & { valor: string };
/** Cópia na memória da página: vale mesmo sem sessionStorage (aba anônima, armazenamento bloqueado). */
const gravadasDaPagina = new Map<string, Guardada>();

function lerGravadas(): Record<string, Guardada> {
  try {
    const bruto = sessionStorage.getItem(CHAVE_GRAVADAS);
    const g = bruto ? JSON.parse(bruto) : null;
    return g && typeof g === "object" ? (g as Record<string, Guardada>) : {};
  } catch {
    return {};
  }
}

/**
 * Lembra como o valor de um campo foi montado (escrito + gravação), para a tela voltar a esconder a transcrição
 * quando o passo abre de novo. Sem gravação, esquece: o valor inteiro é o que a pessoa escreveu.
 */
export function lembrarResposta(campo: string, r: RespostaDoCampo, valor: string) {
  if (r.gravada) gravadasDaPagina.set(campo, { ...r, valor });
  else gravadasDaPagina.delete(campo);
  try {
    const todas = lerGravadas();
    if (r.gravada) todas[campo] = { ...r, valor };
    else delete todas[campo];
    sessionStorage.setItem(CHAVE_GRAVADAS, JSON.stringify(todas));
  } catch {
    /* sem armazenamento: vale a cópia da página */
  }
}

/**
 * Separa o valor de um campo em escrito e gravação. Só separa quando o valor é o mesmo que a tela montou; qualquer
 * outro valor (resposta salva de antes, texto trocado em outra tela) é tratado como escrito.
 */
export function respostaDoCampo(campo: string, valor: string): RespostaDoCampo {
  const g = gravadasDaPagina.get(campo) ?? lerGravadas()[campo];
  if (g && g.valor === valor && g.gravada && typeof g.gravada.texto === "string" && typeof g.escrito === "string")
    return { escrito: g.escrito, gravada: { texto: g.gravada.texto, duracaoS: Number(g.gravada.duracaoS) || 0 } };
  return { escrito: valor, gravada: null };
}

/** Respostas salvas, só com texto (as três principais e as do bloco opcional). */
export function saberSalvo(cf: ConhecimentoFounder | undefined): Partial<Record<keyof ConhecimentoFounder, string>> {
  const out: Partial<Record<keyof ConhecimentoFounder, string>> = {};
  if (!cf || typeof cf !== "object") return out;
  for (const [k, v] of Object.entries(cf)) if (typeof v === "string") out[k as keyof ConhecimentoFounder] = v.slice(0, 600);
  return out;
}

// ---------- Memória local por domínio ----------

const CHAVE = (dominio: string) => `socialai:preferencias:${dominio}`;

export function lerPreferenciasSalvas(dominio: string): Preferencias | null {
  try {
    const bruto = localStorage.getItem(CHAVE(dominio));
    if (!bruto) return null;
    const p = JSON.parse(bruto) as Preferencias;
    return p && typeof p === "object" && Array.isArray(p.objetivos) ? p : null;
  } catch {
    return null;
  }
}

export function salvarPreferencias(dominio: string, p: Preferencias) {
  try {
    localStorage.setItem(CHAVE(dominio), JSON.stringify(semContextoPrivado(p)));
  } catch {
    /* navegador sem armazenamento: segue sem lembrar */
  }
}

// ---------- Última empresa sem site ----------

const CHAVE_EMPRESA = "socialai:empresa-sem-site";

/** Lembra o que a pessoa contou na tela da empresa, para não digitar tudo de novo ao voltar. */
export function lerEmpresaSalva<T extends object>(): Partial<T> | null {
  try {
    const bruto = localStorage.getItem(CHAVE_EMPRESA);
    const e = bruto ? JSON.parse(bruto) : null;
    return e && typeof e === "object" ? (e as Partial<T>) : null;
  } catch {
    return null;
  }
}

export function salvarEmpresa(e: object) {
  try {
    localStorage.setItem(CHAVE_EMPRESA, JSON.stringify(e));
  } catch {
    /* navegador sem armazenamento: segue sem lembrar */
  }
}

export type { FormatoMotor, Frequencia, ObjetivoId, Preferencias, SugestoesOnboarding, TomDeVoz };
