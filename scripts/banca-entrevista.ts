// Banca da entrevista (Rodada 7), segunda rodada: três braços com o MESMO founder sintético e o MESMO número de
// respostas. Base: jeito antigo (perguntas da semana geradas de uma vez, mais um pedido de "Quero mais perguntas") com
// o extrator velho (o do commit, em scripts/banca-extrator-velho.ts). Antigo + extrator novo: as MESMAS respostas da
// base passadas pelo extrator de hoje (mede só o extrator). Híbrido + extrator novo: a conversa de hoje percorrendo as
// mesmas perguntas da semana como temas, com até 2 aprofundamentos, e os itens que ela mesma mandou para a memória.
// Um agente (Claude pela API) faz o papel do founder a partir de uma ficha com histórias, números e opiniões que só
// saem se a pergunta for boa. Saída: docs/pesquisa/banca-entrevista-hibrido.json (tudo, com o sorteio A/B/C) e
// docs/pesquisa/banca-entrevista-hibrido-cega.md (o que o revisor cego lê: só respostas e itens, com rótulos sorteados).
// Uso: npx tsx --tsconfig tsconfig.json scripts/banca-entrevista.ts (lê .env.local sem imprimir). Teto: US$ 3.
// Com --reextrair: só passa as respostas já salvas pelo extrator de agora (saída com o sufixo -v2).
import { readFileSync, writeFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

interface Ficha {
  id: string;
  empresa: string;
  nicho: string;
  negocio: string;
  publico: string;
  founder: string;
  jeito: string;
  segredos: string;
}

const FICHAS: Ficha[] = [
  {
    id: "fisio",
    empresa: "Movê Fisioterapia",
    nicho: "saude",
    negocio: "Clínica de fisioterapia ortopédica e esportiva em Curitiba, com 3 fisioterapeutas e atendimento individual de 50 minutos.",
    publico: "Adultos de 30 a 60 anos com dor nas costas, joelho ou ombro, e corredores amadores.",
    founder: "Carla, fisioterapeuta, 38 anos, abriu a clínica há 6 anos depois de 8 anos em hospital.",
    jeito: "Fala de um jeito direto e um pouco tímido. Responde curto (2 a 4 frases) e não se estende sozinha.",
    segredos: `HISTÓRIAS (só conte se a pergunta chegar perto; conte o começo e, se perguntarem, a virada e o fim):
1. Seu Antônio, 67 anos, chegou de cadeira de rodas depois de uma cirurgia no quadril, desacreditado pelo médico. Na 3ª semana ele chorou porque conseguiu levantar sozinho. Em 4 meses voltou a caminhar até a padaria. Hoje manda pão para a equipe toda sexta.
2. No 2º ano a clínica quase fechou: um sócio saiu levando metade dos pacientes. Carla passou 3 meses atendendo das 6h às 21h. A virada foi começar a pedir indicação por escrito para cada paciente que recebia alta. Em 6 meses repôs a agenda.
3. Uma corredora que ia desistir da maratona por dor no joelho; o problema era o tênis e a pisada, não o joelho. Correu a maratona do Rio 10 semanas depois.
NÚMEROS (só diga se pedirem número ou prova):
- 82% dos pacientes terminam o tratamento (a média do setor que ela conhece é perto de 50%).
- A agenda tem espera de 9 dias; 60% dos pacientes novos chegam por indicação.
- Sessão custa R$ 180; o pacote de 10 sai por R$ 1.500.
OPINIÕES CONTRÁRIAS (só se perguntarem o que ela pensa diferente do mercado):
- Acha errado atender 3 ou 4 pacientes ao mesmo tempo com aparelho, como muita clínica faz por convênio; por isso não aceita convênio.
- Acha que alongamento antes de correr é superestimado; o que previne lesão é força.
NÃO sabe e não inventa: faturamento exato, número de seguidores.`,
  },
  {
    id: "saas",
    empresa: "Fluxa",
    nicho: "saas_b2b",
    negocio: "SaaS de conciliação financeira para pequenas redes de varejo (5 a 50 lojas): junta vendas de maquininha, banco e ERP e aponta divergências.",
    publico: "Diretores financeiros e donos de redes de varejo pequenas e médias.",
    founder: "Rafael, 34 anos, ex-analista financeiro de uma rede de farmácias, fundou a Fluxa há 3 anos com um sócio técnico.",
    jeito: "Fala rápido, gosta de dado, mas responde de forma genérica se a pergunta for genérica. 2 a 4 frases.",
    segredos: `HISTÓRIAS (só conte se a pergunta chegar perto; o detalhe sai quando pedirem):
1. A ideia nasceu quando ele achou, numa planilha da farmácia onde trabalhava, R$ 212 mil em taxas de maquininha cobradas a mais em um ano. O dono não acreditou até ver o extrato. Rafael pediu demissão 8 meses depois.
2. O primeiro cliente, uma rede de 12 lojas de calçados, quase cancelou no 2º mês porque a integração com o ERP deles quebrava toda segunda. Rafael foi pessoalmente à loja, descobriu que o ERP exportava com fuso errado, corrigiu em uma noite. Esse cliente indicou outros 4.
3. Perdeu um contrato grande para um concorrente mais barato; 7 meses depois o cliente voltou porque o concorrente não achava o erro de antecipação de recebíveis.
NÚMEROS (só diga se pedirem número ou prova):
- Clientes recuperam em média 1,8% do faturamento em taxas e erros no primeiro ano.
- 41 redes clientes; churn anual de 6%.
- O fechamento mensal do financeiro cai de 12 dias para 3.
OPINIÕES CONTRÁRIAS (só se perguntarem o que ele pensa diferente):
- Acha que "automatizar tudo" é mentira do mercado: o valor está em mostrar a exceção para um humano decidir.
- Acha que pequeno varejo não precisa de BI, precisa de conciliação; dashboard bonito sem dado certo só engana.
NÃO sabe e não inventa: valuation, número exato de usuários ativos por dia.`,
  },
  {
    id: "cafe",
    empresa: "Torra Serra",
    nicho: "ecommerce",
    negocio: "Torrefação pequena de café especial em Poços de Caldas que vende pela loja online e por assinatura mensal.",
    publico: "Pessoas de 25 a 45 anos que tomam café em casa e querem sair do café de supermercado.",
    founder: "Júlia, 29 anos, filha de produtor, estudou agronomia e montou a torrefação no galpão da família há 4 anos.",
    jeito: "Conversa com calor, conta coisas da família, mas não dá número se não pedirem. 2 a 4 frases.",
    segredos: `HISTÓRIAS (só conte se a pergunta chegar perto; o detalhe sai quando pedirem):
1. Em 2021 a geada queimou 40% do cafezal do pai. Em vez de vender a safra ruim barata, Júlia criou o lote "Depois da Geada", contando a história no rótulo. Esgotou em 11 dias e virou o café mais pedido da assinatura.
2. Um cliente reclamou que o café chegou "sem gosto"; ela descobriu que ele guardava na geladeira. Mandou um vídeo explicando e um pacote novo. Ele virou assinante por 3 anos e trouxe o escritório inteiro.
3. Quase quebrou quando uma transportadora atrasou 300 pedidos de Natal; ela ligou para cada cliente pessoalmente. Perdeu só 9 assinantes.
NÚMEROS (só diga se pedirem número ou prova):
- 640 assinantes; 71% renovam depois de 6 meses.
- O café sai da torra para a casa do cliente em até 5 dias; no supermercado, dizem que passa de 6 meses.
- Pacote de 250 g por R$ 49.
OPINIÕES CONTRÁRIAS (só se perguntarem o que ela pensa diferente):
- Acha que nota de pontuação (84, 86 pontos) afasta quem está começando; prefere falar de sabor e de quem plantou.
- Acha que café "extraforte" é marketing para esconder grão ruim torrado demais.
NÃO sabe e não inventa: faturamento anual, número de seguidores.`,
  },
];

const SISTEMA_FOUNDER = `Você faz o papel de um founder brasileiro numa entrevista escrita para um sistema que faz os posts dele. Recebe a sua ficha e a pergunta. Responda só com o texto da resposta, em português do Brasil, como se estivesse falando: primeira pessoa, sem listas, sem títulos.
Regras do papel (são o que torna o teste justo):
- Siga o seu jeito de falar da ficha. Resposta curta, 2 a 4 frases, a não ser que a pergunta peça claramente um caso contado do começo ao fim.
- Responda SÓ ao que foi perguntado. Não despeje as suas histórias, números e opiniões de uma vez: eles saem quando a pergunta chega perto deles. Pergunta genérica recebe resposta genérica.
- Número só quando pedirem número, prova ou resultado. Opinião contrária só quando perguntarem o que você pensa diferente do mercado.
- Nunca invente nada fora da ficha. Se não souber, diga que não sabe.`;

async function main() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { gerarPerguntas, perguntasBase } = await import("@/lib/entrevista");
  const { createConversaService } = await import("@/lib/entrevista/conversa");
  const { extrairMemoria } = await import("@/lib/memoria/extrator");
  const velho = await import("./banca-extrator-velho");
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  type Preferencias = import("@/lib/motor/contrato").Preferencias;
  type ExtracaoMemoria = import("@/lib/memoria/extrator").ExtracaoMemoria;

  const rapido = provedorConfigurado("rapido");
  if (!rapido) throw new Error("Sem LLM rapido configurado.");
  const cliente = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  let gasto = 0;
  let gastoFounder = 0;
  const TETO = 3;
  const somar = (usd: number, founder = false) => {
    gasto += usd;
    if (founder) gastoFounder += usd;
    if (gasto > TETO) throw new Error(`Passou do teto: US$ ${gasto.toFixed(3)}`);
  };

  /** O founder (Sonnet 5.5, esforço baixo) responde a partir da ficha e da conversa até aqui. */
  async function responder(f: Ficha, historico: { p: string; r: string }[], pergunta: string): Promise<string> {
    const conversa = historico.map((h) => `Pergunta: ${h.p}\nSua resposta: ${h.r}`).join("\n\n");
    const msg = await cliente.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 700,
      system: SISTEMA_FOUNDER,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: `SUA FICHA\nEmpresa: ${f.empresa}. ${f.negocio}\nPúblico: ${f.publico}\nVocê: ${f.founder}\nJeito de falar: ${f.jeito}\n\nO QUE VOCÊ SABE (não despeje; só o que a pergunta pedir):\n${f.segredos}\n\n${conversa ? `CONVERSA ATÉ AQUI\n${conversa}\n\n` : ""}PERGUNTA AGORA\n${pergunta}` }],
    } as never);
    const m = msg as unknown as { usage: { input_tokens: number; output_tokens: number }; content: { type: string; text?: string }[] };
    somar((m.usage.input_tokens * 2 + m.usage.output_tokens * 10) / 1e6, true);
    return m.content.map((b) => (b.type === "text" ? b.text ?? "" : "")).join("").trim();
  }

  type Extrator = (entrada: { texto: string; fonte: "entrevista" }) => Promise<ExtracaoMemoria>;
  const extratorNovo: Extrator = (e) => extrairMemoria(e, rapido);
  const extratorVelho: Extrator = (e) => velho.extrairMemoria(e, rapido) as Promise<ExtracaoMemoria>;

  async function extrair(pares: { p: string; r: string }[], ex: Extrator) {
    const itens: { tipo: string; texto: string }[] = [];
    let ms = 0;
    let usd = 0;
    for (const x of pares) {
      const t0 = Date.now();
      const { valor, dolares } = await medirCusto(() => ex({ texto: `Pergunta: ${x.p}\nResposta do founder: ${x.r}`, fonte: "entrevista" }));
      ms += Date.now() - t0;
      usd += dolares;
      somar(dolares);
      itens.push(...valor.itens.map((i) => ({ tipo: i.tipo, texto: i.texto })));
    }
    return { itens, ms, usd };
  }

  if (process.argv.includes("--reextrair")) return reextrair(extrair, extratorNovo, () => gasto);

  const resultado: unknown[] = [];
  const cega: string[] = [
    "# Banca cega: entrevista, segunda rodada (material para o revisor)",
    "",
    "Para cada founder há três conjuntos, A, B e C, em ordem sorteada. Cada conjunto traz as respostas que o founder deu e os itens que foram para a memória dele (o que o sistema vai usar para escrever posts). Dois conjuntos podem ter as mesmas respostas: avalie os itens de cada um contra as respostas do próprio conjunto.",
    "",
  ];

  for (const f of FICHAS) {
    console.log(`\n== ${f.empresa}`);
    const contexto = { contexto_empresa: { empresa: f.empresa, entendimento: { negocio: f.negocio, publico: f.publico, segmento: f.nicho } }, founder: { nome: f.founder.split(",")[0] } } as unknown as Preferencias;
    const ctx = { itens: [], perfis: [], contexto, anteriores: [] as string[], ultimaEm: null, hoje: "2026-09-30" };

    // ---------- Jeito antigo: perguntas da semana + "Quero mais perguntas" ----------
    const t0 = Date.now();
    const g1 = await medirCusto(() => gerarPerguntas(ctx, rapido));
    const g2 = await medirCusto(() => gerarPerguntas({ ...ctx, anteriores: g1.valor.map((p) => p.texto) }, rapido));
    const msGeracao = Date.now() - t0;
    somar(g1.dolares + g2.dolares);
    let pauta = [...g1.valor, ...g2.valor.slice(0, 3)].slice(0, 8);
    if (pauta.length < 6) pauta = [...pauta, ...perguntasBase(pauta.map((p) => p.texto), 8 - pauta.length)];
    const perguntasAntigas = pauta.map((p) => p.texto);
    const N = perguntasAntigas.length;
    const antigo: { p: string; r: string }[] = [];
    for (const p of perguntasAntigas) antigo.push({ p, r: await responder(f, antigo, p) });
    const extBase = await extrair(antigo, extratorVelho);
    const extAntigoNovo = await extrair(antigo, extratorNovo);
    console.log(`antigo: ${N} perguntas; extrator velho ${extBase.itens.length} itens, novo ${extAntigoNovo.itens.length}`);

    // ---------- Híbrido: as mesmas perguntas da semana como temas; os itens são os que a conversa mandou para a memória ----------
    let estado: { estado: unknown; versao: number; encerrada: boolean } | null = null;
    const repo = {
      pauta: async () => pauta.map((p) => ({ texto: p.texto, motivo: p.motivo })),
      ler: async () => (estado ? structuredClone(estado) : null),
      salvar: async (_s: unknown, _id: string, e: unknown, encerrada: boolean, versao: number) => {
        if ((estado?.versao ?? 0) !== versao) return "conflito" as const;
        estado = { estado: structuredClone(e), encerrada, versao: versao + 1 };
        return structuredClone(estado);
      },
      gravacao: async () => null,
    };
    const itensHibrido: { tipo: string; texto: string }[] = [];
    let usdExtracaoHibrido = 0;
    const conversa = createConversaService(repo as never, {
      llm: () => rapido, memoria: async () => [], extracaoDisponivel: () => true,
      extrair: async (e) => {
        const { valor, dolares } = await medirCusto(() => extratorNovo(e));
        usdExtracaoHibrido += dolares;
        return valor;
      },
      alimentar: (_s, e) => { itensHibrido.push(...e.extracao.itens.map((i) => ({ tipo: i.tipo, texto: i.texto }))); },
      agora: () => new Date(), esperar: async () => {},
    });
    const scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: "22222222-2222-4222-8222-222222222222" };
    const hibrido: { p: string; r: string; tipo: string }[] = [];
    const tempos: number[] = [];
    let usdConversa = 0;
    let pergunta = perguntasAntigas[0];
    let tipo = "entrevista";
    let medidor = 0;
    let fim = "";
    for (let i = 0; i < N; i++) {
      const r = await responder(f, hibrido, pergunta);
      hibrido.push({ p: pergunta, r, tipo });
      const t1 = Date.now();
      const { valor, dolares } = await medirCusto(() => conversa.responder(scope, { entrevista_id: "33333333-3333-4333-8333-333333333333", pergunta: { texto: pergunta }, resposta: { texto: r } }));
      tempos.push(Date.now() - t1);
      usdConversa += dolares;
      somar(dolares);
      medidor = valor.medidor;
      if (valor.proxima.tipo === "encerrar") {
        fim = valor.proxima.pergunta;
        break;
      }
      pergunta = valor.proxima.pergunta;
      tipo = valor.proxima.tipo;
    }
    const temas = hibrido.filter((h) => h.tipo === "entrevista" || h.tipo === "mudar_tema").length;
    console.log(`híbrido: ${hibrido.length} respostas, ${temas} temas, ${itensHibrido.length} itens, medidor ${medidor}`);

    // ---------- Material cego (A/B/C sorteado) ----------
    const bracos = [
      { chave: "base_antigo_extrator_velho", pares: antigo, itens: extBase.itens },
      { chave: "antigo_extrator_novo", pares: antigo, itens: extAntigoNovo.itens },
      { chave: "hibrido_extrator_novo", pares: hibrido, itens: itensHibrido },
    ].map((b) => ({ ...b, sorte: Math.random() })).sort((a, b) => a.sorte - b.sorte);
    const rotulos = ["A", "B", "C"];
    cega.push(`## Founder ${FICHAS.indexOf(f) + 1}: ${f.empresa} (${f.negocio})`, "");
    bracos.forEach((c, n) => {
      cega.push(`### Conjunto ${rotulos[n]}`, "", "Respostas do founder:", "");
      c.pares.forEach((x, i) => cega.push(`${i + 1}. P: ${x.p}`, `   R: ${x.r}`));
      cega.push("", "Itens que foram para a memória:", "");
      c.itens.forEach((it, i) => cega.push(`- (${i + 1}) [${it.tipo}] ${it.texto}`));
      cega.push("");
    });

    resultado.push({
      founder: f.id, empresa: f.empresa, respostas_por_jeito: N,
      sorteio: Object.fromEntries(bracos.map((b, n) => [rotulos[n], b.chave])),
      antigo: { perguntas: perguntasAntigas, pares: antigo, ms_geracao_perguntas: msGeracao, ms_por_pergunta: Math.round(msGeracao / N), usd_motor: g1.dolares + g2.dolares },
      base_antigo_extrator_velho: { itens: extBase.itens, usd_extracao: extBase.usd, ms_extracao: extBase.ms },
      antigo_extrator_novo: { itens: extAntigoNovo.itens, usd_extracao: extAntigoNovo.usd, ms_extracao: extAntigoNovo.ms },
      hibrido_extrator_novo: {
        pares: hibrido, temas, itens: itensHibrido, ms_por_pergunta: tempos,
        ms_media: Math.round(tempos.reduce((a, b) => a + b, 0) / Math.max(1, tempos.length)),
        usd_conversa_com_extracao: usdConversa, usd_extracao: usdExtracaoHibrido, medidor_final: medidor, encerrou: fim || null,
      },
    });
  }

  writeFileSync("docs/pesquisa/banca-entrevista-hibrido.json", JSON.stringify({ data: "2026-09-30", gasto_total_usd: Math.round(gasto * 10000) / 10000, gasto_founder_simulado_usd: Math.round(gastoFounder * 10000) / 10000, resultado }, null, 2));
  writeFileSync("docs/pesquisa/banca-entrevista-hibrido-cega.md", cega.join("\n") + "\n");
  console.log(`\ngasto total US$ ${gasto.toFixed(4)} (founder simulado US$ ${gastoFounder.toFixed(4)})`);
}

/**
 * Segunda passada do extrator: as MESMAS respostas da rodada (docs/pesquisa/banca-entrevista-hibrido.json) passam pelo
 * extrator de agora, nos dois jeitos; a base (extrator velho) fica com os itens que já tinha. Saída com o sufixo -v2.
 */
async function reextrair(
  extrair: (pares: { p: string; r: string }[], ex: never) => Promise<{ itens: { tipo: string; texto: string }[]; usd: number; ms: number }>,
  extrator: unknown,
  gasto: () => number,
) {
  type Linha = { founder: string; empresa: string; antigo: { pares: { p: string; r: string }[] }; base_antigo_extrator_velho: { itens: { tipo: string; texto: string }[] }; hibrido_extrator_novo: { pares: { p: string; r: string }[] } };
  const antes = JSON.parse(readFileSync("docs/pesquisa/banca-entrevista-hibrido.json", "utf8")) as { resultado: Linha[] };
  const resultado: unknown[] = [];
  const cega: string[] = [
    "# Banca cega: entrevista, terceira passada (material para o revisor)",
    "",
    "Para cada founder há três conjuntos, A, B e C, em ordem sorteada. Cada conjunto traz as respostas que o founder deu e os itens que foram para a memória dele (o que o sistema vai usar para escrever posts). Dois conjuntos podem ter as mesmas respostas: avalie os itens de cada um contra as respostas do próprio conjunto.",
    "",
  ];
  for (const [n, r] of antes.resultado.entries()) {
    const antigo = await extrair(r.antigo.pares, extrator as never);
    const hibrido = await extrair(r.hibrido_extrator_novo.pares, extrator as never);
    console.log(`${r.empresa}: antigo ${antigo.itens.length} itens, híbrido ${hibrido.itens.length} (base ${r.base_antigo_extrator_velho.itens.length})`);
    const bracos = [
      { chave: "base_antigo_extrator_velho", pares: r.antigo.pares, itens: r.base_antigo_extrator_velho.itens },
      { chave: "antigo_extrator_novo2", pares: r.antigo.pares, itens: antigo.itens },
      { chave: "hibrido_extrator_novo2", pares: r.hibrido_extrator_novo.pares, itens: hibrido.itens },
    ].map((b) => ({ ...b, sorte: Math.random() })).sort((a, b) => a.sorte - b.sorte);
    const rotulos = ["A", "B", "C"];
    cega.push(`## Founder ${n + 1}: ${r.empresa} (${FICHAS.find((f) => f.id === r.founder)?.negocio ?? ""})`, "");
    bracos.forEach((c, k) => {
      cega.push(`### Conjunto ${rotulos[k]}`, "", "Respostas do founder:", "");
      c.pares.forEach((x, i) => cega.push(`${i + 1}. P: ${x.p}`, `   R: ${x.r}`));
      cega.push("", "Itens que foram para a memória:", "");
      c.itens.forEach((it, i) => cega.push(`- (${i + 1}) [${it.tipo}] ${it.texto}`));
      cega.push("");
    });
    resultado.push({
      founder: r.founder, empresa: r.empresa, sorteio: Object.fromEntries(bracos.map((b, k) => [rotulos[k], b.chave])),
      antigo_extrator_novo2: { itens: antigo.itens, usd_extracao: antigo.usd, ms_extracao: antigo.ms },
      hibrido_extrator_novo2: { itens: hibrido.itens, usd_extracao: hibrido.usd, ms_extracao: hibrido.ms },
    });
  }
  writeFileSync("docs/pesquisa/banca-entrevista-hibrido-v2.json", JSON.stringify({ data: "2026-09-30", gasto_total_usd: Math.round(gasto() * 10000) / 10000, resultado }, null, 2));
  writeFileSync("docs/pesquisa/banca-entrevista-hibrido-cega-v2.md", cega.join("\n") + "\n");
  console.log(`\ngasto US$ ${gasto().toFixed(4)}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
