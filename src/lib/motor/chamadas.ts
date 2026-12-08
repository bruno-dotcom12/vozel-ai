// Rodada 15 (plano de chamadas, docs/rodada-15/plano-de-chamadas.md): o lado do motor. O founder escolhe como o
// público responde (ou aceita o recomendado); aqui: o plano que vale para a pauta, a instrução de cada tipo para quem
// escreve, a distribuição pelas vagas quando o estrategista não decide, e a família de frases de cada tipo que o
// portão confere (uma chamada só, do tipo combinado). Puro, sem IA. A recomendação por evidência é do Ocre
// (recomendarPlano, src/lib/motor/plano-chamadas.ts); sem ela, o padrão por objetivo daqui.
import { TIPOS_CHAMADA, type OfertaDirect, type TipoChamada } from "./constantes";
import { CHAMADAS_SEM_CAPTACAO } from "./chamada-regras";
import type { PlanoChamadas } from "./contrato";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O plano já resolvido para a pauta: quantos posts de cada tipo, o que o motor decide e a observação do founder. */
export interface PlanoDaPauta {
  chamadas: { tipo: TipoChamada; quantidade: number }[];
  /** Posts sem tipo combinado (o motor decide). */
  livres: number;
  observacao?: string;
  /** Volta final: o que o founder manda no direct (sem "material" com descrição, não há material_dm no plano). */
  oferta?: { tipo: OfertaDirect; descricao?: string };
  /** "recomendado" (o founder não mexeu) ou "escolhido". */
  modo: PlanoChamadas["modo"];
}

/**
 * O padrão quando não há escolha do founder nem recomendação por evidência: gerar clientes puxa direct e o material no
 * direct; autoridade puxa salvar; comunidade puxa comentar; o alcance (compartilhar) entra sempre. Até a quantidade.
 */
export function planoPadrao(quantidade: number, objetivos: string[] = [], oferta?: PlanoChamadas["oferta_direct"]): PlanoChamadas {
  // Volta final (decisão do Bruno): o material no direct só é recomendado com um material de verdade para mandar.
  const comMaterial = temMaterial(oferta);
  const ordem: TipoChamada[] = objetivos.includes("gerar_clientes") || objetivos.includes("lancar_produto")
    ? [comMaterial ? "material_dm" : "direct", "compartilhar", comMaterial ? "direct" : "salvar", "salvar"]
    : objetivos.includes("comunidade")
      ? ["comentar", "compartilhar", "salvar", "direct"]
      : ["salvar", "compartilhar", "direct", "comentar"];
  const n = Math.max(0, quantidade);
  const chamadas = ordem.slice(0, Math.min(n, ordem.length)).map((tipo) => ({ tipo, quantidade: 1 }));
  return { modo: "recomendado", chamadas };
}

/**
 * A recomendação do Ocre (`PlanoRecomendado` de src/lib/motor/plano-chamadas.ts: quantidade, chamadas com tipo,
 * quantidade, rótulo, porquê e o que tende a gerar, resumo e evidência) como o plano que o motor lê. Só lê tipo e
 * quantidade (o resto é da tela). Estrutural: não depende do arquivo do Ocre.
 */
export function planoDoRecomendado(r: { chamadas: { tipo: TipoChamada; quantidade: number }[] } | null | undefined, reserva: PlanoChamadas): PlanoChamadas {
  const chamadas = (r?.chamadas ?? []).filter((c) => c.quantidade > 0).map((c) => ({ tipo: c.tipo, quantidade: c.quantidade }));
  return chamadas.length ? { modo: "recomendado", chamadas } : reserva;
}

/** O founder tem um material de verdade para mandar no direct (escolheu "material" e descreveu o que é). */
export const temMaterial = (o: PlanoChamadas["oferta_direct"] | null | undefined) => o?.tipo === "material" && !!o.descricao?.trim();

/** O plano da pauta: o do founder (aparado à quantidade) ou o recomendado. Material no direct no máximo 1 (Onda C). */
export function planoDaPauta(quantidade: number, escolhido: PlanoChamadas | null | undefined, recomendado: PlanoChamadas, op: { semCaptacao?: boolean } = {}): PlanoDaPauta {
  const base = escolhido?.chamadas?.some((c) => c.quantidade > 0) ? escolhido : { ...recomendado, observacao: escolhido?.observacao ?? recomendado.observacao };
  let sobra = Math.max(0, quantidade);
  const chamadas: PlanoDaPauta["chamadas"] = [];
  const oferta = escolhido?.oferta_direct;
  // Sem material para mandar, o material no direct vira o direct que apresenta o produto (ou salvar).
  // Últimos consertos da R15 (Bruno: "sempre uma chamada clara no fim"): no recomendado, "sem chamada" vira mandar para
  // alguém; só fica quando o founder escolheu de propósito.
  const escolheu = !!escolhido?.chamadas?.some((c) => c.quantidade > 0);
  // Rodada 16 (auditoria, A2): em nicho com conselho de classe, o plano não pede captação (direct, material no direct,
  // comentário que vira consulta): o tipo vira mandar para alguém (o que os aprovados de advocacia do Bruno fazem).
  const semCaptar = (t: TipoChamada): TipoChamada => (op.semCaptacao && !CHAMADAS_SEM_CAPTACAO.includes(t) && t !== "sem_chamada" ? "compartilhar" : t);
  // Rodada 16 (prova 2: o pets fechou em "conta aqui"): fora de nicho com conselho, o plano recomendado não fecha só em
  // comentário; o tipo vira o direct que leva ao que a marca vende. O "comentar" que o founder escolheu fica.
  const semSoComentario = (t: TipoChamada): TipoChamada => (t === "comentar" && !escolheu && !op.semCaptacao ? "direct" : t);
  const troca = (t: TipoChamada): TipoChamada =>
    semCaptar(semSoComentario(t === "material_dm" && !temMaterial(oferta) ? (oferta?.tipo === "produto" ? "direct" : "salvar") : t === "sem_chamada" && !escolheu ? "compartilhar" : t));
  for (const c0 of base.chamadas) {
    const c = { ...c0, tipo: troca(c0.tipo) };
    const q = Math.min(sobra, Math.max(0, Math.floor(c.quantidade)), c.tipo === "material_dm" ? 1 : Infinity);
    if (q <= 0) continue;
    const ja = chamadas.find((x) => x.tipo === c.tipo);
    if (ja) ja.quantidade += q;
    else chamadas.push({ tipo: c.tipo, quantidade: q });
    sobra -= q;
  }
  const observacao = (escolhido?.observacao ?? base.observacao)?.trim();
  return { chamadas, livres: sobra, ...(observacao ? { observacao } : {}), ...(oferta && !op.semCaptacao ? { oferta: { tipo: oferta.tipo, ...(oferta.descricao?.trim() ? { descricao: oferta.descricao.trim() } : {}) } } : {}), modo: escolhido?.chamadas?.some((c) => c.quantidade > 0) ? escolhido.modo : "recomendado" };
}

/**
 * Juiz da amostra final da R15 (pedido do Bruno: toda peça termina com chamada clara): a chamada simples do tipo,
 * quando a escrita e a reescrita não deixaram nenhuma. Sem tipo, pelo objetivo. "a gente" quando a empresa fala.
 */
export function chamadaDeReservaDoPost(p: { chamada_tipo?: TipoChamada; objetivo?: string; trilho?: string; semCaptacao?: boolean }): string {
  const empresa = p.trilho === "empresa";
  const tipo0: TipoChamada = p.chamada_tipo && p.chamada_tipo !== "sem_chamada" && p.chamada_tipo !== "material_dm"
    ? p.chamada_tipo
    : p.chamada_tipo === "material_dm" || p.objetivo === "gerar_clientes" || p.objetivo === "lancar_produto"
      ? "direct"
      : p.objetivo === "comunidade" || p.objetivo === "autoridade_founder" ? "comentar" : "compartilhar";
  // Rodada 16 (auditoria, A2): a reserva entra depois de todas as guardas; em nicho com conselho, nunca capta (o tipo que
  // capta vira salvar, que não depende de destinatário que a reserva não conhece).
  const tipo: TipoChamada = p.semCaptacao && !CHAMADAS_SEM_CAPTACAO.includes(tipo0) ? "salvar" : tipo0;
  switch (tipo) {
    case "salvar":
      return "Salva este post para ter à mão quando precisar.";
    case "comentar":
      // Rodada 15C (prova de pets): pedir comentário com "nos comentários" é chamada genérica; fica só a pergunta real.
      // Fase 3: "conta pra gente" também é genérica; fica só a pergunta real.
      return empresa ? "E com você, já aconteceu assim?" : "E com você, já aconteceu assim?";
    case "direct":
      return empresa ? "Se isso acontece com você, chama a gente no direct." : "Se isso acontece com você, me chama no direct.";
    case "link":
      return "O link está na bio para você ver de perto.";
    default:
      return "Manda este post para alguém que precisa ler isso.";
  }
}

/**
 * Rodada 16 (U7, estudo do Ocre em data/referencias-bruno/r16/fechos-e-causas.md): os quatro jeitos de o convite à marca
 * não soar como folheto. O estrategista escolhe um por vaga; quem escreve segue a descrição.
 */
export const MECANISMOS_CONVITE = ["amostra", "renomeia", "na_cena", "para_quem"] as const;
export type MecanismoConvite = (typeof MECANISMOS_CONVITE)[number];
export const DESCRICAO_CONVITE: Record<MecanismoConvite, string> = {
  amostra: "o post entrega uma parte do que a marca vende e o convite oferece o resto",
  renomeia: "o convite nomeia de novo o problema da cena, com as palavras do post, antes da oferta",
  na_cena: "o produto já está dentro da cena, como parte do que acontece",
  para_quem: "o convite diz para quem do público a oferta serve, pela situação",
};

/**
 * Rodada 16 (prova 2: a reescrita do portão não sabia da chamada que vende e fechou em "conta aqui"): o princípio da
 * chamada, uma constante só para a reescrita do portão e quem mais precisar.
 */
export const PRINCIPIO_DA_CHAMADA = `a chamada final convida para o que a marca vende, ligada à cena, por um destes jeitos: ${MECANISMOS_CONVITE.map((m) => DESCRICAO_CONVITE[m]).join("; ")}; uma ação só, sem condição, prazo nem adjetivo de venda; nunca o direct solto nem só "comenta aqui": a pergunta pode ficar, mas a última lâmina fecha com o convite; em nicho com conselho de classe, o convite não capta (mandar para alguém nomeado, salvar para usar, entender como funciona)`;

/** Como escrever cada tipo (para o estrategista e para quem escreve): humano, ligado à história, uma só. */
export const INSTRUCAO_DA_CHAMADA: Record<TipoChamada, string> = {
  salvar: "pedir para guardar o post para usar depois, só se ele tem algo que vale guardar (lista, guia, passos, régua), dito pelo uso concreto (\"salva para a próxima vez que...\")",
  compartilhar: "pedir para mandar o post para uma pessoa certa, que o post deixa óbvia (o sócio, quem cuida do financeiro, a amiga que vive isso)",
  comentar: "uma pergunta real e fácil de responder, ligada à história, que a pessoa quer responder; nunca \"comenta SIM\" nem pergunta morta; a pergunta pode ficar, mas a última lâmina fecha com o convite ao que a marca vende (Rodada 16)",
  material_dm: "\"comenta PALAVRA que eu te mando\" o material que o founder descreveu (nunca \"este carrossel em PDF\"); é a única chamada",
  direct: "chamar no direct para o que a marca vende, humano e ligado à dor do post, dizendo para quê (ver como funciona no caso de quem lê, conhecer o serviço); nunca o direct solto",
  link: "ir ao link da bio ou ao site, com o destino claro (o kit, a agenda, a página) e por que ir",
  sem_chamada: "nenhum pedido: o post termina na história (fato, cena ou virada), sem chamada para ação",
};

/** A instrução do tipo com o que o founder manda no direct (o material descrito; o produto no direct). */
export function instrucaoDaChamada(t: TipoChamada, oferta?: PlanoDaPauta["oferta"]): string {
  if (t === "material_dm" && oferta?.descricao) return `"comenta PALAVRA que eu te mando" e o que o founder manda: ${oferta.descricao} (diga o que é, com as palavras dele; nunca "este carrossel em PDF"); é a única chamada`;
  if (t === "direct" && oferta?.tipo === "produto") return "chamar no direct para conhecer o produto, humano e ligado à dor do post (o que a pessoa ganha ao conversar), sem tom de anúncio";
  return INSTRUCAO_DA_CHAMADA[t];
}

/** O tipo em palavras, para o pedido. */
export const nomeDaChamada = (t: TipoChamada) => TIPOS_CHAMADA.find((x) => x.id === t)?.nome ?? t;

/** O plano em linhas para o pedido do estrategista. */
export function planoNoPedido(p: PlanoDaPauta): string[] {
  return [
    ...p.chamadas.map((c) => `- ${c.quantidade} ${c.quantidade === 1 ? "post" : "posts"} com "${c.tipo}" (${nomeDaChamada(c.tipo)}): ${instrucaoDaChamada(c.tipo, p.oferta)}`),
    ...(p.livres ? [`- ${p.livres} ${p.livres === 1 ? "post" : "posts"} com a chamada que você decidir (um tipo da lista: ${TIPOS_CHAMADA.map((t) => t.id).filter((t) => (t !== "material_dm" || p.oferta?.descricao) && (t !== "sem_chamada" || p.chamadas.some((c) => c.tipo === "sem_chamada"))).join(", ")})`] : []),
    `- o que o founder pode mandar no direct: ${p.oferta?.tipo === "material" && p.oferta.descricao ? `um material: ${p.oferta.descricao}` : p.oferta?.tipo === "produto" ? "apresentar o produto (sem material para mandar)" : "nada por enquanto (nunca prometa material no direct)"}`,
    ...(p.observacao ? [`- o founder escreveu (instrução dele: vale acima das boas práticas e abaixo das regras de fatos e das proibições): "${p.observacao}"`] : []),
  ];
}

/**
 * Distribui o plano pelas vagas que ficaram sem tipo (o estrategista não decidiu ou decidiu fora do plano): o material
 * no direct vai à vaga preferida (o post salvável do Instagram), o resto na ordem. As vagas que já têm tipo contam.
 */
export function distribuirChamadas(vagas: { id: string; tipo?: TipoChamada; prefereMaterial?: boolean; instagram?: boolean; prefereCompartilhar?: boolean }[], plano: PlanoDaPauta): Map<string, TipoChamada> {
  const out = new Map<string, TipoChamada>();
  const falta = new Map(plano.chamadas.map((c) => [c.tipo, c.quantidade] as const));
  for (const v of vagas) {
    if (!v.tipo || !falta.get(v.tipo)) continue;
    out.set(v.id, v.tipo);
    falta.set(v.tipo, falta.get(v.tipo)! - 1);
  }
  const livres = () => vagas.filter((v) => !out.has(v.id));
  if (falta.get("material_dm")) {
    const alvo = livres().find((v) => v.prefereMaterial && v.instagram) ?? livres().find((v) => v.instagram);
    if (alvo) {
      out.set(alvo.id, "material_dm");
      falta.set("material_dm", 0);
    }
  }
  // Fase 3: compartilhar vai primeiro para as vagas de forma em série (o meme pede mandar para o colega do grupo); os
  // outros tipos, primeiro para as que não preferem compartilhar.
  for (const [tipo, q] of [...falta].sort(([a], [b]) => Number(b === "compartilhar") - Number(a === "compartilhar"))) {
    for (let k = 0; k < q; k++) {
      const v = tipo === "compartilhar" ? livres().find((x) => x.prefereCompartilhar) ?? livres()[0] : livres().find((x) => !x.prefereCompartilhar) ?? livres()[0];
      if (!v) break;
      out.set(v.id, tipo === "material_dm" ? "salvar" : tipo);
    }
  }
  return out;
}

// ---------- O portão: a chamada saiu do tipo combinado ----------

/** A família de frases de cada tipo (texto sem acento). */
const FAMILIA: Record<Exclude<TipoChamada, "sem_chamada">, RegExp> = {
  material_dm: /(?:^|[^\p{L}])(comenta|comente|digita|digite)\s+["“]?\p{L}{2,30}["”]?\s+(?:que|e)\s+(?:eu\s+te\s+mando|a\s+gente\s+te\s+manda|te\s+mando|recebe)/u,
  salvar: /(?:^|[^\p{L}])(salv[ae]|salvem|guard[ae]|guardem)(?=[^\p{L}]|$)/u,
  compartilhar: /(?:^|[^\p{L}])(mand[ae]|mandem|envi[ae]|compartilh\p{L}*|marca?\s+(?:alguem|quem|um[a]?\s+amig\p{L}*))(?=[^\p{L}]|$)/u,
  comentar: /(?:^|[^\p{L}])(coment[ae]|comentem|me cont[ae]|cont[ae] (?:aqui|pra mim|para mim|pra gente|nos comentarios)|responde|responda)(?=[^\p{L}]|$)|\?\s*$/u,
  direct: /(?:^|[^\p{L}])(direct|dm|inbox|me chama|me chame|chama (?:a gente|no)|manda (?:uma )?mensagem|fala comigo|whatsapp)(?=[^\p{L}]|$)/u,
  link: /(?:^|[^\p{L}])(link|site|acess[ae]|clica|clique)(?=[^\p{L}]|$)/u,
};

/** Os tipos de chamada que aparecem no fim da peça (último slide e os dois últimos parágrafos da legenda). */
export function tiposNoFim(fim: string[]): Set<TipoChamada> {
  const achados = new Set<TipoChamada>();
  for (const t of fim) {
    const s = semAcento(t);
    if (FAMILIA.material_dm.test(s)) {
      achados.add("material_dm");
      continue;
    }
    for (const tipo of ["salvar", "compartilhar", "direct", "link", "comentar"] as const) if (FAMILIA[tipo].test(s)) achados.add(tipo);
  }
  return achados;
}

/** O que a aplicação do plano lê de cada vaga da pauta. */
interface VagaComChamada {
  post_id: string;
  rede: string;
  formato_preferido: string;
  pode_lista?: boolean;
  estrategia?: { chamada?: TipoChamada };
  chamada?: TipoChamada;
  observacao_chamadas?: string;
  oferta_direct?: PlanoDaPauta["oferta"];
}

/**
 * O plano nas vagas da pauta: a chamada que o estrategista decidiu (já conferida) fica; as outras o código distribui
 * (o material no direct no post salvável do Instagram que a pauta marcou, senão num carrossel do Instagram). A
 * observação do founder vai a todas. Sem plano, a pauta fica como veio.
 */
export function aplicarPlano<P extends VagaComChamada>(pauta: P[], plano: PlanoDaPauta | null | undefined): (P & Pick<VagaComChamada, "chamada" | "observacao_chamadas" | "oferta_direct">)[] {
  if (!plano || (!plano.chamadas.length && !plano.observacao)) return pauta;
  const tipos = distribuirChamadas(
    pauta.map((p) => ({ id: p.post_id, tipo: p.estrategia?.chamada, prefereMaterial: !!p.pode_lista || p.formato_preferido === "carrossel", instagram: p.rede === "instagram" })),
    plano,
  );
  return pauta.map((p) => {
    const t0 = tipos.get(p.post_id) ?? p.estrategia?.chamada;
    // Sem material descrito, nunca material no direct (nem na vaga livre).
    const t = t0 === "material_dm" && !plano.oferta?.descricao ? (plano.oferta?.tipo === "produto" ? "direct" : "salvar") : t0;
    return { ...p, ...(t ? { chamada: t } : {}), ...(plano.observacao ? { observacao_chamadas: plano.observacao } : {}), ...(plano.oferta ? { oferta_direct: plano.oferta } : {}) };
  });
}
