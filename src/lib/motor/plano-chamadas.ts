// Rodada 15, plano de chamadas (docs/rodada-15/plano-de-chamadas.md, contrato-chamadas.md): a recomendação de como o
// público responde, antes de cada geração. Determinística e sem IA por conta: parte do que os posts acima da média pedem
// (data/acervo/chamadas.json, pré-computado: nicho, tipo de conta, contas de teste e concorrentes), dos posts da própria
// conta e dos concorrentes quando vierem (classificados em código na hora) e dos objetivos do founder. Cada tipo sai com
// a quantidade, uma linha de porquê com a evidência e o que tende a gerar (nunca garantia).
import { classificarChamada, MULTIPLO_ACIMA, type ChamadaLida, type DadosChamadas, type FrequenciaChamadas } from "@/lib/acervo/chamadas";
import { TIPOS_CHAMADA, type ObjetivoId, type TipoChamada } from "./constantes";
import type { ChamadaRecomendada, EntradaPlano, FonteEvidencia, PlanoRecomendado, PostParaChamada } from "./plano-chamadas-tipos";

/** Peso de cada fonte (antes de pesar pela quantidade de posts que ela tem). */
const PESO: Record<Exclude<FonteEvidencia, "objetivo">, number> = { conta: 3, concorrentes: 3, nicho: 2, tipo_de_conta: 2, geral: 1 };
/** Quantos posts a fonte precisa para valer o peso cheio (abaixo disso, vale proporcional). */
const POSTS_CHEIOS: Record<Exclude<FonteEvidencia, "objetivo">, number> = { conta: 4, concorrentes: 6, nicho: 15, tipo_de_conta: 15, geral: 1 };

/** O que cada objetivo do founder puxa (soma ao placar do tipo). */
export const OBJETIVO_PUXA: Record<ObjetivoId, TipoChamada[]> = {
  gerar_clientes: ["direct", "material_dm"],
  lancar_produto: ["link", "compartilhar"],
  autoridade_founder: ["salvar", "compartilhar"],
  comunidade: ["comentar", "compartilhar"],
  contratar: ["compartilhar", "direct"],
  atrair_investidor: ["sem_chamada", "link"],
};
const NOME_OBJETIVO: Record<ObjetivoId, string> = {
  gerar_clientes: "gerar clientes",
  lancar_produto: "lançar produto",
  autoridade_founder: "ser referência no assunto",
  comunidade: "construir comunidade",
  contratar: "contratar gente boa",
  atrair_investidor: "atrair investidor",
};
/** Quanto um objetivo soma ao placar de cada tipo que ele puxa. */
export const BONUS_OBJETIVO = 0.12;
/** Com produto para apresentar, o direct soma isto (a conversa tem aonde chegar). */
export const BONUS_PRODUTO = 0.06;
/** A chamada de direct quando o founder apresenta o produto no direct. */
export const DIRECT_COM_PRODUTO = { rotulo: "Apresentar o produto no direct", tende_a: "conversa e venda" } as const;
/**
 * O corpus tem muito post de especialista e de notícia sem pedir nada; o produto existe para o público responder. O
 * "sem chamada" pesa menos e fica em até um terço da pauta.
 */
const FATOR_SEM_CHAMADA = 0.6;
/** Ponto de partida quando não há evidência nenhuma (catálogo vazio). */
const PADRAO: Record<TipoChamada, number> = { salvar: 0.2, compartilhar: 0.2, comentar: 0.2, direct: 0.15, material_dm: 0.1, link: 0.05, sem_chamada: 0.1 };

const IDS = TIPOS_CHAMADA.map((t) => t.id) as TipoChamada[];
const doCatalogo = (t: TipoChamada) => TIPOS_CHAMADA.find((x) => x.id === t)!;

/** Classifica na hora os posts da conta ou dos concorrentes e fica com os acima da média deles. */
export function frequenciaDosPosts(posts: PostParaChamada[]): FrequenciaChamadas {
  const acima = posts.filter((p) => p.multiplo !== null && p.multiplo >= MULTIPLO_ACIMA);
  const tipos = acima.map((p) => classificarChamada({ legenda: p.legenda }).tipo);
  const por_tipo: FrequenciaChamadas["por_tipo"] = {};
  const validos = tipos.filter((t): t is ChamadaLida => t !== null);
  for (const t of new Set(validos)) {
    const n = validos.filter((x) => x === t).length;
    por_tipo[t] = { n, parte: n / validos.length, multiplo_mediano: null };
  }
  return { posts: validos.length, por_tipo };
}

/** A parte de cada tipo do plano numa fonte, sem o "seguir/curtir" (que o produto nunca recomenda), renormalizada. */
function partes(f: FrequenciaChamadas): { parte: Record<TipoChamada, number>; posts: number } {
  const n = IDS.reduce((s, t) => s + (f.por_tipo[t]?.n ?? 0), 0);
  const parte = Object.fromEntries(IDS.map((t) => [t, n ? (f.por_tipo[t]?.n ?? 0) / n : 0])) as Record<TipoChamada, number>;
  return { parte, posts: n };
}

interface Fonte {
  fonte: Exclude<FonteEvidencia, "objetivo">;
  peso: number;
  posts: number;
  parte: Record<TipoChamada, number>;
  /** Para o porquê ("dos seus concorrentes (@a, @b)"). */
  nome: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Abaixo desta parte, a fonte não é argumento no porquê. */
const EVIDENCIA_MINIMA = 0.1;
/** Abaixo de tantos posts, o porquê diz "2 de 3 posts" em vez de porcentagem. */
const POSTS_PARA_PORCENTAGEM = 10;
const NOME_TIPO_CONTA: Record<string, string> = {
  marca_produto: "marcas de produto", servico_local: "negócios locais", plataforma_saas: "plataformas e SaaS", criador_especialista: "especialistas que ensinam",
  founder_pessoal: "founders que falam da própria empresa",
};

function porqueDe(tipo: TipoChamada, fontes: Fonte[], objetivos: ObjetivoId[]): string {
  const melhor = [...fontes].filter((f) => f.parte[tipo] > 0).sort((a, b) => b.peso * b.parte[tipo] - a.peso * a.parte[tipo])[0];
  const puxam = objetivos.filter((o) => OBJETIVO_PUXA[o]?.includes(tipo)).map((o) => NOME_OBJETIVO[o]);
  const objetivo = puxam.length ? `combina com o seu objetivo de ${puxam.join(" e ")}` : "";
  const maiuscula = (t: string) => `${t[0].toUpperCase()}${t.slice(1)}`;
  // Evidência fraca (menos de 10% da fonte) não vira argumento: vale o objetivo, ou o equilíbrio da pauta.
  if (!melhor || melhor.parte[tipo] < EVIDENCIA_MINIMA) return objetivo ? `${maiuscula(objetivo)}.` : "Equilibra a pauta com um pedido diferente dos outros posts.";
  const n = Math.round(melhor.parte[tipo] * melhor.posts);
  // Com poucos posts, a conta em números ("2 de 3"), nunca uma porcentagem que parece mais do que é.
  const quanto = melhor.posts < POSTS_PARA_PORCENTAGEM ? `${n} de ${melhor.posts} posts` : `${pct(melhor.parte[tipo])} dos posts`;
  const base = melhor.fonte === "conta" ? `Aparece em ${quanto} acima da média da sua própria conta` : `Aparece em ${quanto} acima da média ${melhor.nome}`;
  return `${base}${objetivo ? ` e ${objetivo}` : ""}.`;
}

const FRASE_RESUMO: Record<TipoChamada, string> = {
  salvar: "para salvar", compartilhar: "para mandar a alguém", comentar: "pedindo comentário", material_dm: "com material no direct",
  direct: "para chamar no direct", link: "levando ao link", sem_chamada: "sem pedir nada",
};

/**
 * O plano recomendado. `dados`: o acervo de chamadas (data/acervo/chamadas.json); sem ele, só os posts que vierem e os
 * objetivos. Uma chamada por post; soma = quantidade. Determinístico: a mesma entrada dá o mesmo plano.
 */
export function recomendarPlano(entrada: EntradaPlano, dados?: DadosChamadas | null): PlanoRecomendado {
  const q = Math.max(0, Math.floor(entrada.quantidade));
  const fontes: Fonte[] = [];
  const somar = (fonte: Fonte["fonte"], f: FrequenciaChamadas | null | undefined, nome: string) => {
    if (!f) return;
    const { parte, posts } = partes(f);
    if (!posts) return;
    fontes.push({ fonte, posts, parte, nome, peso: PESO[fonte] * Math.min(1, posts / POSTS_CHEIOS[fonte]) });
  };
  const contaPosts = entrada.conta?.posts?.length ? frequenciaDosPosts(entrada.conta.posts) : null;
  const usuario = entrada.conta?.usuario?.replace(/^@/, "").toLowerCase();
  somar("conta", contaPosts ?? (usuario ? dados?.contas[usuario]?.acima : null), "da sua conta");
  const concPosts = entrada.concorrentes?.posts?.length ? frequenciaDosPosts(entrada.concorrentes.posts) : null;
  const chave = entrada.concorrentes?.chave ?? null;
  const conc = chave ? dados?.concorrentes[chave] : undefined;
  somar("concorrentes", concPosts ?? conc?.acima, conc?.usuarios.length ? `dos seus concorrentes (${conc.usuarios.map((u) => `@${u}`).join(", ")})` : "dos seus concorrentes");
  somar("nicho", dados?.nicho[entrada.nicho], "do seu nicho");
  if (entrada.tipo_de_conta) somar("tipo_de_conta", dados?.tipo_de_conta[entrada.tipo_de_conta], `de ${NOME_TIPO_CONTA[entrada.tipo_de_conta] ?? "contas como a sua"}`);
  somar("geral", dados?.geral, "do radar");

  // O placar: a média das partes pesada pelas fontes, mais o que os objetivos puxam.
  const pesoTotal = fontes.reduce((s, f) => s + f.peso, 0);
  const placar = Object.fromEntries(
    IDS.map((t) => [t, pesoTotal ? fontes.reduce((s, f) => s + f.peso * f.parte[t], 0) / pesoTotal : PADRAO[t]]),
  ) as Record<TipoChamada, number>;
  const objetivos = (entrada.objetivos ?? []).filter((o) => OBJETIVO_PUXA[o]);
  for (const o of objetivos) for (const t of OBJETIVO_PUXA[o]) placar[t] += BONUS_OBJETIVO;
  placar.sem_chamada *= FATOR_SEM_CHAMADA;
  // O que dá para mandar no direct: sem material, nada de material no direct; com produto, o direct apresenta o produto
  // e ganha peso (a conversa tem aonde chegar).
  const oferta = entrada.oferta_direct?.tipo ?? "nada";
  // Material só com o que ele descreveu (a chamada promete o material dele, nunca "este carrossel em PDF").
  const temMaterial = oferta === "material" && !!entrada.oferta_direct?.descricao?.trim();
  if (!temMaterial) placar.material_dm = 0;
  if (oferta === "produto") placar.direct += BONUS_PRODUTO;

  // Tetos por tipo: material no direct é uma oferta (1, ou 2 em pauta de 8 ou mais); link só 1 sem lançamento; sem
  // chamada até um terço; nenhum tipo passa da metade da pauta (arredondada para cima).
  const teto: Record<TipoChamada, number> = {
    salvar: Math.ceil(q / 2), compartilhar: Math.ceil(q / 2), comentar: Math.ceil(q / 2), direct: Math.ceil(q / 2),
    material_dm: !temMaterial ? 0 : q >= 8 ? 2 : 1,
    link: objetivos.includes("lancar_produto") ? Math.ceil(q / 2) : 1,
    sem_chamada: Math.floor(q / 3),
  };
  // Distribuição pelo método de D'Hondt (cada vaga vai ao tipo com o maior placar dividido pelas vagas que já tem + 1).
  const vagas = Object.fromEntries(IDS.map((t) => [t, 0])) as Record<TipoChamada, number>;
  for (let k = 0; k < q; k++) {
    // Com evidência e abaixo do teto; senão, qualquer um abaixo do teto pelo ponto de partida (o tipo sem evidência não
    // passa na frente de quem tem).
    const comEvidencia = IDS.filter((t) => vagas[t] < teto[t] && placar[t] > 0);
    const valor = (t: TipoChamada) => (comEvidencia.length ? placar[t] : PADRAO[t]) / (vagas[t] + 1);
    const candidatos = comEvidencia.length ? comEvidencia : IDS.filter((t) => vagas[t] < teto[t]);
    const escolha = candidatos.sort((a, b) => valor(b) - valor(a) || IDS.indexOf(a) - IDS.indexOf(b))[0];
    if (!escolha) break;
    vagas[escolha]++;
  }
  const chamadas: ChamadaRecomendada[] = IDS.filter((t) => vagas[t] > 0)
    .sort((a, b) => vagas[b] - vagas[a] || placar[b] - placar[a])
    .map((t) => {
      const c: ChamadaRecomendada = { tipo: t, quantidade: vagas[t], rotulo: doCatalogo(t).nome, porque: porqueDe(t, fontes, objetivos), tende_a: doCatalogo(t).tende };
      if (t !== "direct" || oferta !== "produto") return c;
      // Com produto, chamar no direct é apresentar o produto.
      return { ...c, rotulo: DIRECT_COM_PRODUTO.rotulo, tende_a: DIRECT_COM_PRODUTO.tende_a, porque: `${c.porque.replace(/\.$/, "")}; no direct, você apresenta o produto.` };
    });
  const evidencia: PlanoRecomendado["evidencia"] = fontes.map((f) => ({ fonte: f.fonte, posts: f.posts }));
  if (objetivos.length) evidencia.push({ fonte: "objetivo", posts: 0 });
  const frase = (t: TipoChamada) => (t === "direct" && oferta === "produto" ? "apresentando o produto no direct" : FRASE_RESUMO[t]);
  const resumo = chamadas.map((c) => `${c.quantidade} ${c.quantidade === 1 ? "post" : "posts"} ${frase(c.tipo)}`).join(" · ");
  return { quantidade: q, chamadas, resumo, evidencia };
}

let carregado: Promise<DadosChamadas | null> | null = null;

/** O acervo de chamadas (data/acervo/chamadas.json), carregado uma vez; indisponível, null (a recomendação segue sem ele). */
export function dadosDeChamadas(): Promise<DadosChamadas | null> {
  carregado ??= import("../../../data/acervo/chamadas.json")
    .then((m) => ((m as { default?: unknown }).default ?? m) as DadosChamadas)
    .catch((e: unknown) => {
      console.error(`[chamadas] chamadas.json indisponível: ${e instanceof Error ? e.name : "erro"}`);
      return null;
    });
  return carregado;
}

/** A recomendação com o acervo carregado (servidor). */
export async function recomendarPlanoDoAcervo(entrada: EntradaPlano): Promise<PlanoRecomendado> {
  return recomendarPlano(entrada, await dadosDeChamadas());
}
