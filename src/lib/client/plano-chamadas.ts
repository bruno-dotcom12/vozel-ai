// Rodada 15 (plano de chamadas, docs/rodada-15/plano-de-chamadas.md e contrato-chamadas.md): a conta do bloco "Como
// você quer que o seu público responda?" que a tela mostra antes de gerar. Puro (vai ao navegador): o componente
// (components/estudio/PlanoDeChamadas.tsx) e os testes usam as mesmas funções.
import { MAX_DESCRICAO_MATERIAL, MAX_OBSERVACAO_CHAMADAS, TIPOS_CHAMADA, type OfertaDirect, type TipoChamada } from "@/lib/motor/constantes";
import type { PlanoChamadas } from "@/lib/motor/contrato";
import type { ChamadaRecomendada, FonteEvidencia, PlanoRecomendado } from "@/lib/motor/plano-chamadas-tipos";

/** A recomendação que a tela recebe: a saída de recomendarPlano do Ocre (contrato-chamadas.md). */
export type RecomendacaoChamadas = PlanoRecomendado;

export type Contagem = Partial<Record<TipoChamada, number>>;

/** Teto por tipo numa pauta (o motor apara igual: material no direct no máximo 1, a Onda C). */
export const TETO_POR_TIPO: Partial<Record<TipoChamada, number>> = { material_dm: 1 };

/** Porquê e o que tende a trazer, por tipo, para a recomendação provisória. */
const PORQUE_PADRAO: Record<TipoChamada, string> = {
  salvar: "Guia, lista e passo a passo que valem guardar sustentam a autoridade.",
  compartilhar: "O post que a pessoa manda para alguém é o que mais leva a conta a gente nova.",
  comentar: "Uma pergunta fácil de responder abre a conversa com quem já segue.",
  material_dm: "Um post que entrega o material inteiro vira conversa no direct com quem tem interesse.",
  direct: "Ligado à dor do post, é o caminho mais curto até virar cliente.",
  link: "Leva quem se interessou direto para onde você quer.",
  sem_chamada: "Post de bastidor e de marca perde força quando pede alguma coisa.",
};

/**
 * Recomendação PROVISÓRIA (dados de exemplo), a mesma ordem do planoPadrao do motor por objetivo, enquanto o
 * recomendarPlano do Ocre (por evidência do acervo, da conta e dos concorrentes) não chega à tela. Três quartos da pauta
 * com chamada combinada; o resto o motor decide.
 */
export function recomendacaoProvisoria(objetivos: readonly string[], quantidade: number): RecomendacaoChamadas {
  const ordem: TipoChamada[] =
    objetivos.includes("gerar_clientes") || objetivos.includes("lancar_produto")
      ? ["material_dm", "compartilhar", "direct", "salvar"]
      : objetivos.includes("comunidade")
        ? ["comentar", "compartilhar", "salvar", "direct"]
        : ["salvar", "compartilhar", "direct", "comentar"];
  const alvo = Math.max(1, quantidade - Math.floor(quantidade / 4));
  const c: Contagem = {};
  for (let k = 0, n = 0; n < alvo && k < alvo * 4; k++) {
    const t = ordem[k % ordem.length];
    if ((c[t] ?? 0) >= (TETO_POR_TIPO[t] ?? Infinity)) continue;
    c[t] = (c[t] ?? 0) + 1;
    n++;
  }
  const chamadas = ordem.filter((t) => c[t]).map((t) => ({ tipo: t, quantidade: c[t]!, rotulo: tipoDaChamada(t).nome, porque: PORQUE_PADRAO[t], tende_a: tipoDaChamada(t).tende }));
  return { quantidade, chamadas, resumo: resumoDoPlano(chamadas), evidencia: [{ fonte: "objetivo", posts: 0 }] };
}

const NOME_DA_FONTE: Record<FonteEvidencia, string> = {
  conta: "da sua conta",
  concorrentes: "dos seus concorrentes",
  nicho: "do seu nicho",
  tipo_de_conta: "de contas como a sua",
  objetivo: "",
  geral: "de perfis grandes",
};

/**
 * "Com base em 42 posts acima da média do seu nicho e dos seus concorrentes." Sem posts contados (só o objetivo):
 * "Com base no seu objetivo."
 */
export function linhaDaEvidencia(r: RecomendacaoChamadas | null): string | null {
  if (!r) return null;
  const comPosts = r.evidencia.filter((e) => e.posts > 0 && NOME_DA_FONTE[e.fonte]);
  if (!comPosts.length) return r.evidencia.some((e) => e.fonte === "objetivo") ? "Com base no seu objetivo." : null;
  const total = comPosts.reduce((a, e) => a + e.posts, 0);
  const fontes = comPosts.map((e) => NOME_DA_FONTE[e.fonte]);
  const juntas = fontes.length > 1 ? `${fontes.slice(0, -1).join(", ")} e ${fontes[fontes.length - 1]}` : fontes[0];
  return `Com base em ${total} ${total === 1 ? "post" : "posts"} acima da média ${juntas}.`;
}

export const tipoDaChamada = (id: TipoChamada) => TIPOS_CHAMADA.find((t) => t.id === id)!;

/** As chamadas com quantidade, na ordem do catálogo, sem zeros. */
export function chamadasDaContagem(c: Contagem): PlanoChamadas["chamadas"] {
  return TIPOS_CHAMADA.map((t) => ({ tipo: t.id, quantidade: Math.max(0, Math.floor(c[t.id] ?? 0)) })).filter((x) => x.quantidade > 0);
}

export function contagemDe(chamadas: { tipo: TipoChamada; quantidade: number }[] | undefined): Contagem {
  const out: Contagem = {};
  for (const x of chamadas ?? []) out[x.tipo] = (out[x.tipo] ?? 0) + x.quantidade;
  return out;
}

export const somaDe = (c: Contagem) => Object.values(c).reduce<number>((a, n) => a + (n ?? 0), 0);

/**
 * A recomendação cortada na quantidade da pauta (a soma nunca passa dela; o que sobra fica "o motor decide"). A ordem
 * da recomendação é a de prioridade: quem vem primeiro fica quando falta lugar.
 */
export function recomendadoNaPauta(r: RecomendacaoChamadas | null, quantidade: number, comMaterial = true): ChamadaRecomendada[] {
  if (!r) return [];
  let resta = Math.max(0, quantidade);
  const out: ChamadaRecomendada[] = [];
  // Sem material para mandar, o material no direct sai da recomendação (o post fica para o motor decidir).
  for (const x of r.chamadas.filter((c) => comMaterial || c.tipo !== "material_dm")) {
    const n = Math.min(resta, Math.max(0, Math.floor(x.quantidade)));
    if (n <= 0) continue;
    out.push({ ...x, quantidade: n });
    resta -= n;
  }
  return out;
}

export type OfertaDoDirect = NonNullable<PlanoChamadas["oferta_direct"]>;

/** O material no direct só existe quando o founder tem um material para mandar (decisão do Bruno, volta final). */
export const temMaterial = (o: OfertaDoDirect | null | undefined) => o?.tipo === "material" && !!o.descricao?.trim();

/** A oferta como vai para a geração: a descrição só no material, aparada em MAX_DESCRICAO_MATERIAL. */
export function ofertaLimpa(tipo: OfertaDirect | null, descricao: string): OfertaDoDirect | undefined {
  if (!tipo) return undefined;
  const d = descricao.trim().slice(0, MAX_DESCRICAO_MATERIAL);
  return tipo === "material" && d ? { tipo, descricao: d } : { tipo };
}

/**
 * O plano que vai para a geração. Recomendado: SEM quantidades (o motor calcula o recomendado por evidência no servidor;
 * mandar os números da tela faria o motor usá-los no lugar dele), só a observação e a oferta do direct, se houver.
 * Escolhido: a contagem (sem material no direct quando não há material).
 */
export function planoParaGerar(modo: PlanoChamadas["modo"], contagem: Contagem, observacao: string, oferta?: OfertaDoDirect): PlanoChamadas {
  const obs = observacao.trim().slice(0, MAX_OBSERVACAO_CHAMADAS);
  const chamadas = modo === "recomendado" ? [] : chamadasDaContagem(temMaterial(oferta) ? contagem : { ...contagem, material_dm: 0 });
  return { modo, chamadas, ...(obs ? { observacao: obs } : {}), ...(oferta ? { oferta_direct: oferta } : {}) };
}

/** Vai nas preferências? Ausente = o recomendado (contrato): só a escolha ajustada, com observação ou com a oferta do direct. */
export const planoVaiNaGeracao = (p: PlanoChamadas | null | undefined): p is PlanoChamadas => !!p && (p.modo === "escolhido" || !!p.observacao?.trim() || !!p.oferta_direct);

/**
 * Ajusta um tipo em +1 ou -1 sem deixar a soma passar da pauta nem ficar negativa. Devolve a contagem nova (a mesma,
 * se não dá).
 */
export function ajustar(c: Contagem, tipo: TipoChamada, delta: 1 | -1, quantidade: number): Contagem {
  const atual = c[tipo] ?? 0;
  if (delta > 0 && (somaDe(c) >= quantidade || atual >= (TETO_POR_TIPO[tipo] ?? Infinity))) return c;
  if (delta < 0 && atual <= 0) return c;
  return { ...c, [tipo]: atual + delta };
}

/** A contagem guardada cabe na pauta de agora? Se a pauta encolheu, corta dos últimos tipos até caber. */
export function caberNaPauta(c: Contagem, quantidade: number): Contagem {
  let excesso = somaDe(c) - quantidade;
  if (excesso <= 0) return c;
  const out = { ...c };
  for (const t of [...TIPOS_CHAMADA].reverse()) {
    const n = out[t.id] ?? 0;
    const tira = Math.min(n, excesso);
    if (tira > 0) {
      out[t.id] = n - tira;
      excesso -= tira;
    }
    if (excesso <= 0) break;
  }
  return out;
}

const posts = (n: number) => (n === 1 ? "1 post" : `${n} posts`);

/** "1 post: Material no direct · 2 posts: Mandar para alguém". */
export function resumoDoPlano(chamadas: { tipo: TipoChamada; quantidade: number }[]): string {
  return chamadas
    .filter((x) => x.quantidade > 0)
    .map((x) => `${posts(x.quantidade)}: ${tipoDaChamada(x.tipo).nome}`)
    .join(" · ");
}

/** A linha do que fica para o motor ("O motor escolhe a chamada dos outros 2 posts."), ou null se não sobra nenhum. */
export function sobraParaOMotor(soma: number, quantidade: number): string | null {
  const resta = quantidade - soma;
  if (resta <= 0) return null;
  return resta === 1 ? "O motor escolhe a chamada do outro post." : `O motor escolhe a chamada dos outros ${resta} posts.`;
}
