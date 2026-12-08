// Rodada 16, Fase 2 (Forja): o post que conta até o fim e vende. A lâmina da causa (papel "causa", uma só), a origem do
// caso na memória, os portões novos (causa longa, chamada que capta em nicho com conselho, chamada de folheto, direct
// solto, sujeito abstrato, caso sem origem), a guarda de publicidade da OAB, o humor contra o cliente no ciclo e o plano
// da história no estrategista. Regra geral: nenhuma frase de caso, nicho fixo ou exemplo das notas do Bruno no prompt.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { blocoAteOFim, lembretesDoPedido, pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { conviteValido, lerEstrategia, pedidoDoEstrategista, planoDaHistoria, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { comUmaCausa } from "@/lib/motor/saida";
import { comOrigemDoCaso, fraseDeCaso, TRECHO_ORIGEM } from "@/lib/motor/origem-caso";
import { conselhoDoNicho } from "@/lib/motor/guarda-nicho";
import { causaLonga, chamadaFolheto, chamadaQueCapta, directSolto, portaoR16, sujeitoAbstrato } from "@/lib/qualidade/portao-r16";
import { CLASSE_DO_CODIGO, portao } from "@/lib/qualidade/portao";
import { corrigirTiques, guardaJuridica, tiquesDosTextos } from "@/lib/aprendizado/tiques";
import type { LLM } from "@/lib/llm";
import { cicloDoPost, pedidosDaReescrita, PEDIDO_HUMOR, SISTEMA_REESCRITA_CICLO } from "@/lib/motor/ciclo";
import { ALERTA_PALAVRAS_CAUSA, MAX_PALAVRAS_CAUSA, PRINCIPIOS_DA_V2 } from "@/lib/motor/regua";
import { SISTEMA_CIRURGIA } from "@/lib/motor/cirurgia";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { PostGerado } from "@/lib/types";
import type { ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const post = (slides: { titulo?: string; texto?: string; papel?: "causa" }[], legenda = "", extra: Partial<PostGerado> & Record<string, unknown> = {}): PostGerado =>
  ({
    id: "t-p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: slides[0]?.titulo ?? "",
    slides: slides.map((s) => ({ titulo: s.titulo ?? "", texto: s.texto ?? "", ...(s.papel ? { papel: s.papel } : {}) })),
    legendas: { instagram: legenda } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", ...extra,
  }) as PostGerado;

const palavras = (n: number) => Array.from({ length: n }, (_, i) => `palavra${i}`).join(" ");

describe("a lâmina da causa", () => {
  it("uma causa só: fica a primeira marcada fora da capa", () => {
    const s = comUmaCausa([{ titulo: "capa", texto: "", papel: "causa" as const }, { titulo: "a", texto: "", papel: "causa" as const }, { titulo: "b", texto: "", papel: "causa" as const }]);
    expect(s.map((x) => x.papel ?? null)).toEqual([null, "causa", null]);
  });

  // Texto claro (decisão do Bruno, 06/10: "mais curto"): o teto passou de 25 a 20, o mesmo número do alerta.
  it("o teto é 20 e o alerta do portão é acima de 20", () => {
    expect(MAX_PALAVRAS_CAUSA).toBe(20);
    expect(ALERTA_PALAVRAS_CAUSA).toBe(20);
    expect(causaLonga(post([{ titulo: "capa" }, { titulo: "Por que queimou", texto: palavras(16), papel: "causa" }]))).toEqual([]);
    const r = causaLonga(post([{ titulo: "capa" }, { titulo: "Por que queimou", texto: palavras(20), papel: "causa" }]));
    expect(r[0]?.codigo).toBe("causa-longa");
    expect(r[0].corrigir).toMatch(/9 a 12 palavras/);
    // Sem lâmina de causa, a régua de sempre.
    expect(causaLonga(post([{ titulo: "capa" }, { titulo: "x", texto: palavras(30) }]))).toEqual([]);
  });
});

describe("a reescrita guarda o papel da lâmina", () => {
  it("a lâmina da causa reescrita pelos tiques continua sendo a causa", async () => {
    const p = { ...post([{ titulo: "Capa que abre" }, { titulo: "Por que", texto: "Não é sorte, é método.", papel: "causa" }, { titulo: "Fim", texto: "Salva para a próxima." }]), id: "a" };
    const llm: LLM = { nome: "falso", gerar: async () => JSON.stringify({ posts: [{ id: "a", gancho: "Capa que abre", slides: [{ titulo: "Capa que abre", texto: "" }, { titulo: "Por que", texto: "Era o método." }, { titulo: "Fim", texto: "Salva para a próxima." }] }] }) } as LLM;
    const r = await corrigirTiques([p], llm, { soSaude: false });
    expect(r.posts[0].slides[1].texto).toBe("Era o método.");
    expect(r.posts[0].slides[1].papel).toBe("causa");
  });
});

describe("origem do caso", () => {
  const itens = [{ id: "m1", texto: `Atendi uma família que ${palavras(80)}` }, { id: "m2", texto: "Outro item." }];

  it("grava o id e o trecho do primeiro item válido de memoria_usada; id inventado sai", () => {
    const p = comOrigemDoCaso({ ...post([{ titulo: "capa" }]), memoria_usada: ["inventado", "m1"] } as PostGerado & { memoria_usada: string[] }, itens) as PostGerado & { memoria_usada?: string[]; origem_caso?: { memoria_id: string; trecho: string } };
    expect(p.memoria_usada).toEqual(["m1"]);
    expect(p.origem_caso?.memoria_id).toBe("m1");
    expect(p.origem_caso!.trecho.length).toBeLessThanOrEqual(TRECHO_ORIGEM);
    const sem = comOrigemDoCaso({ ...post([{ titulo: "capa" }]), memoria_usada: ["inventado"] } as PostGerado & { memoria_usada: string[] }, itens) as PostGerado & { origem_caso?: unknown; memoria_usada?: unknown };
    expect(sem.origem_caso).toBeUndefined();
    expect(sem.memoria_usada).toBeUndefined();
  });

  it("caso contado sem item da memória abre o portão (com memória na conta); a cena do grupo passa", () => {
    const caso = post([{ titulo: "capa" }, { texto: "Uma cliente me contou que desistiu na terceira semana." }]);
    expect(fraseDeCaso(caso)).toMatch(/cliente me contou/);
    expect(portaoR16(caso, { idsDaMemoria: new Set(["m1"]) }).map((r) => r.codigo)).toContain("caso-sem-origem");
    expect(portaoR16({ ...caso, memoria_usada: ["m1"] } as PostGerado, { idsDaMemoria: new Set(["m1"]) }).map((r) => r.codigo)).not.toContain("caso-sem-origem");
    // Sem memória na conta, a regra não roda.
    expect(portaoR16(caso, {}).map((r) => r.codigo)).not.toContain("caso-sem-origem");
    const cena = post([{ titulo: "capa" }, { texto: "Você chega em casa e o cachorro já está na porta." }]);
    expect(fraseDeCaso(cena)).toBeNull();
    // Auditoria da Fase 2 (A5): régua interna enquanto o falso positivo não estiver medido.
    expect(CLASSE_DO_CODIGO["caso-sem-origem"]).toBe("interno");
  });
});

describe("a chamada que vende", () => {
  it("nicho com conselho: contratar, agendar ou levar o caso ao direct não passa; mandar para alguém e salvar passam", () => {
    expect(conselhoDoNicho("advocacia")).toBe("OAB");
    expect(conselhoDoNicho("odontologia")).toBe("CFO");
    expect(conselhoDoNicho("pets")).toBeNull();
    expect(conselhoDoNicho(null, true)).toBe("OAB");
    const capta = post([{ titulo: "capa" }, { texto: "Agende sua consulta pelo link da bio." }]);
    expect(chamadaQueCapta(capta, { conselho: "OAB" })[0]?.codigo).toBe("chamada-que-capta");
    expect(chamadaQueCapta(capta, {})).toEqual([]);
    expect(chamadaQueCapta(post([{ titulo: "capa" }, { texto: "Me chama no direct que eu resolvo o seu caso." }]), { conselho: "OAB" })).toHaveLength(1);
    expect(chamadaQueCapta(post([{ titulo: "capa" }, { texto: "Manda para o sócio que vai assinar o contrato na semana que vem." }]), { conselho: "OAB" })).toEqual([]);
    expect(chamadaQueCapta(post([{ titulo: "capa" }, { texto: "Salva para ler antes de assinar o próximo contrato." }]), { conselho: "CFO" })).toEqual([]);
  });

  it("condição, prazo ou adjetivo de venda vira folheto", () => {
    expect(chamadaFolheto(post([{ titulo: "capa" }, { texto: "Condições especiais só hoje, garanta a sua vaga." }]))[0]?.codigo).toBe("chamada-folheto");
    expect(chamadaFolheto(post([{ titulo: "capa" }, { texto: "Na creche, o dia dele tem grupo e soneca. O link da bio mostra a rotina." }]))).toEqual([]);
  });

  it("o direct solto não passa; o direct que diz para quê passa", () => {
    expect(directSolto(post([{ titulo: "capa" }, { texto: "Me chama no direct." }]))[0]?.codigo).toBe("direct-solto");
    expect(directSolto(post([{ titulo: "capa" }, { texto: "Chama a gente no direct!" }]))).toHaveLength(1);
    expect(directSolto(post([{ titulo: "capa" }, { texto: "Me chama no direct que eu te mostro como é um dia aqui." }]))).toEqual([]);
    expect(directSolto(post([{ titulo: "capa" }, { titulo: "Me chama no direct", texto: "Conta quanto tempo isso te toma, que eu te mostro o caminho." }]))).toEqual([]);
    expect(directSolto(post([{ titulo: "capa" }, { titulo: "Me chama no direct", texto: "Me conta como está a sua semana." }]))).toHaveLength(1);
  });

  it("os códigos novos entram no portão e na classe certa", () => {
    const p = post([{ titulo: "capa" }, { texto: "Me chama no direct." }]);
    expect(portao(p, { conselho: null }).map((r) => r.codigo)).toContain("direct-solto");
    expect(CLASSE_DO_CODIGO["chamada-que-capta"]).toBe("founder");
    for (const c of ["causa-longa", "chamada-folheto", "direct-solto", "sujeito-abstrato"] as const) expect(CLASSE_DO_CODIGO[c]).toBe("interno");
  });
});

describe("voz: quem age é gente", () => {
  it("coisa abstrata fazendo ação de pessoa abre o portão; a pessoa agindo passa", () => {
    expect(sujeitoAbstrato(post([{ titulo: "capa" }, { titulo: "A confiança nasce na primeira conversa" }]))[0]?.codigo).toBe("sujeito-abstrato");
    expect(sujeitoAbstrato(post([{ titulo: "capa" }, { texto: "E a mudança chega devagar." }]))).toHaveLength(1);
    expect(sujeitoAbstrato(post([{ titulo: "capa" }, { titulo: "Eu sento com o casal antes da primeira visita" }]))).toEqual([]);
    expect(sujeitoAbstrato(post([{ titulo: "capa" }, { texto: "A escolha ficou com a filha mais nova." }]))).toEqual([]);
  });
});

describe("guarda de publicidade da OAB", () => {
  it("caso de cliente, resultado obtido, valor, autopromoção, estrutura e captação viram [PREENCHER]", () => {
    for (const t of [
      // Auditoria da Fase 2 (A3): o resultado é vedado com quem foi atendido ou com o valor.
      "Renegociamos o contrato do cliente antes da renovação.",
      "A multa do cliente caiu de 30% para 10% depois da nossa conversa.",
      "Fechei com um cliente por R$ 800 no primeiro mês.",
      "Somos o melhor escritório da cidade.",
      "Meu escritório fica numa sala com vista para o mar.",
      "Agende sua consulta pelo link da bio.",
      "Manda sua dúvida no direct que eu respondo.",
      "Sou especialista em direito do trabalho.",
      "Parcelamos os honorários em 10 vezes.",
    ]) expect(guardaJuridica(t).mexeu, t).toBe(true);
  });

  it("explicar o direito, a cena do público, a própria carreira e o acordo do cliente com a outra parte passam", () => {
    for (const t of [
      "O contrato de fornecedor costuma ter renovação automática com multa.",
      "Quando eu trabalhava num escritório grande, passei um ano sem falar com um dono de empresa.",
      "Passamos duas semanas organizando papel e negociando um acordo parcelado.",
      "Antes de assinar, leia a cláusula de rescisão e veja quanto custa sair.",
    ]) expect(guardaJuridica(t).mexeu, t).toBe(false);
  });

  it("vira tique para a reescrita, com o rótulo e o caminho", () => {
    const t = tiquesDosTextos([{ onde: "slide 2", texto: "Agende sua consulta comigo." }], { juridico: true, soSaude: true });
    expect(t.some((x) => /OAB/.test(x.corrigir) && /captação/.test(x.corrigir))).toBe(true);
  });

  it("na advocacia, o caso de cliente da memória não entra no contexto de quem escreve; a prova sem resultado fica", () => {
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas", contexto_empresa: { versao: 1, empresa: "x", revisao: 0, materiais: [], entendimento: { nicho: "advocacia", negocio: "escritório de advocacia para pequenos negócios", segmento: "advocacia", publico: "donos de pequenos negócios", evidencias: [], duvidas: [], fonte: "ia" } } });
    const memoria = {
      itens: [
        { id: "a1", perfil: "founder", tipo: "cliente", texto: "Um dono de padaria leu o contrato comigo.", fonte: "manual", usado_em_posts: 0, similaridade: null },
        { id: "a2", perfil: "founder", tipo: "historia", texto: "Abri o escritório depois de anos atendendo só departamento jurídico.", fonte: "manual", usado_em_posts: 0, similaridade: null },
        { id: "a3", perfil: "founder", tipo: "prova", texto: "Três contratos revistos no último mês.", fonte: "manual", usado_em_posts: 0, similaridade: null },
      ],
      estilo: {},
    } as unknown as MemoriaMotor;
    const ctx = montarContexto(cora, pref, { memoria, nicho: "advocacia" as never });
    // Auditoria da Fase 2 (A3): a prova sem resultado nem cliente ("três contratos revistos") fica; o caso de cliente sai.
    expect((ctx.memoria_founder ?? []).map((m) => m.id)).toEqual(["a2", "a3"]);
  });
});

describe("humor contra o cliente no ciclo", () => {
  const avaliacao = (portao: ResultadoAvaliacao["portao"], nota = 85): ResultadoAvaliacao => ({
    nota, criterios: { gancho: 25, compartilhavel: 20, utilidade: 15, historia: 10, imagem: 10, voz: 3, chamada: 2 }, descontos: [], zerado: false, reescrever: [], portao, dolares: 0,
  });

  it("o pedido de reescrita vem primeiro, com a frase citada", () => {
    const pedidos = pedidosDaReescrita(avaliacao([{ regra: "humor_contra_cliente", motivo: "\"frase citada\" põe o leitor como bobo" }]));
    expect(pedidos[0].criterio).toBe("historia");
    expect(pedidos[0].motivo).toContain(PEDIDO_HUMOR);
    expect(pedidos[0].motivo).toContain("frase citada");
  });

  it("com nota acima de 80, o portão de humor ainda pede uma reescrita", async () => {
    const p = post([{ titulo: "capa" }, { texto: "x" }]);
    let reescritas = 0;
    const r = await cicloDoPost(p, {
      avaliar: async (x) => (x.gancho === "novo" ? avaliacao([], 86) : avaliacao([{ regra: "humor_contra_cliente", motivo: "\"x\"" }], 88)),
      reescrever: async (x) => (reescritas++, { ...x, gancho: "novo" }),
      acabar: (x) => x,
      prazoMs: 200_000,
    });
    expect(reescritas).toBe(1);
    expect(r.notas).toEqual([88, 86]);
    // O humor contra o cliente é "editaria": a versão sem ele fica, mesmo com nota menor.
    expect(r.post.gancho).toBe("novo");
    expect(r.post.avaliacao?.portao).toEqual([]);
  });

  it("a reescrita do ciclo sabe do alvo do humor e da chamada sem direct solto", () => {
    expect(SISTEMA_REESCRITA_CICLO).toMatch(/alvo da piada/);
    expect(SISTEMA_REESCRITA_CICLO).toMatch(/direct solto/);
  });
});

describe("o estrategista planeja a história até o fim e o convite", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
  const memoria = {
    itens: [
      { id: "m1", perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
      { id: "m2", perfil: "founder", tipo: "dado", texto: "Metade dos clientes chega depois do problema.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    ],
    estilo: {},
  } as unknown as MemoriaMotor;
  const ctx = montarContexto(cora, pref, { memoria });
  const pauta = pautaDoLote(ctx, 2, null, {}, null);
  const e: EntradaEstrategista = { ctx, pauta, candidatos: [], servem: [[], []], concorrentes: [] };
  const vaga = (v: string, extra: Record<string, unknown> = {}) => ({
    vaga: v, objetivo_do_post: "x", leitor: "dono", o_que_o_leitor_sente: "medo", teste_do_leitor: "perde dinheiro", assunto: `assunto ${v}`,
    fatos_que_sustentam: [], memoria_usada: [], forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel",
    ganchos: [{ texto: "Eu fechava o caixa no papel toda noite", tipo: "confissão", entende: 9, sente_na_pele: 9, misterio: 8, alguem_liga: 8 }],
    gancho_escolhido: "Eu fechava o caixa no papel toda noite", por_que_este: "", fora_por_anti_marketing: [], o_que_o_leitor_pensa_da_marca: "", a_venda: "", ...extra,
  });

  it("o prompt pede o plano, o convite por mecanismo, o alvo do humor e o caso da memória", () => {
    for (const campo of ['"historia"', '"convite"', '"humor_alvo"', '"caso_memoria"', '"salvar"']) expect(SISTEMA_ESTRATEGISTA).toContain(campo);
    expect(SISTEMA_ESTRATEGISTA).toMatch(/amostra[\s\S]*renomeia[\s\S]*na_cena[\s\S]*para_quem/);
  });

  it("lê o plano e o convite; mecanismo inventado sai; o caso da memória entra na memória da vaga", () => {
    const lido = lerEstrategia(JSON.stringify({ o_que_funciona: [], vagas: [
      vaga("p1", { historia: { gatilho: "a noite do caixa", virada: "a conta não fechou", causa: "a venda do cartão cai dois dias depois", o_que_fazer: "eu anoto a data de cada venda" }, convite: { mecanismo: "Na cena", frase: "o app já está no balcão" }, caso_memoria: "m1", salvar: "a conta do dia" }),
      vaga("p2", { convite: { mecanismo: "folheto", frase: "compre já" }, caso_memoria: "inventado" }),
    ] }), e)!;
    const p1 = lido.vagas.get("p1")!;
    expect(p1.historia?.causa).toMatch(/dois dias/);
    expect(p1.convite).toEqual({ mecanismo: "na_cena", frase: "o app já está no balcão" });
    expect(p1.caso_memoria).toBe("m1");
    expect(p1.memoria_usada).toContain("m1");
    expect(p1.salvar).toBe("a conta do dia");
    const p2 = lido.vagas.get("p2")!;
    expect(p2.convite).toBeUndefined();
    expect(p2.caso_memoria).toBeUndefined();
    expect(planoDaHistoria({ gatilho: "x", virada: "y", causa: "", o_que_fazer: "" })).toBeUndefined();
    expect(conviteValido({ mecanismo: "para-quem", frase: "" })?.mecanismo).toBe("para_quem");
  });

  it("a vaga de nicho com conselho avisa que o convite não capta", () => {
    const prefAdv = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas", contexto_empresa: { versao: 1, empresa: "x", revisao: 0, materiais: [], entendimento: { nicho: "advocacia", negocio: "escritório de advocacia para pequenos negócios", segmento: "advocacia", publico: "donos de pequenos negócios", evidencias: [], duvidas: [], fonte: "ia" } } });
    const ctxAdv = montarContexto(cora, prefAdv, { memoria, nicho: "advocacia" as never });
    const pautaAdv = pautaDoLote(ctxAdv, 1, null, {}, null);
    expect(pedidoDoEstrategista({ ctx: ctxAdv, pauta: pautaAdv, candidatos: [], servem: [[]], concorrentes: [] })).toMatch(/conselho de classe \(OAB\)/);
    expect(pedidoDoEstrategista(e)).not.toMatch(/conselho de classe/);
  });
});

describe("o pedido do escritor", () => {
  const estrategia = {
    objetivo: "x", leitor: "y", sente: "z", teste_do_leitor: "", assunto: "a", fatos: [], memoria_usada: [], viral: { tipo: "nenhum" as const, id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 },
    formato: "carrossel" as const, ganchos: [], gancho: "g", por_que_gancho: "", fora: [], pensa_da_marca: "", venda: "",
    historia: { gatilho: "a cena", virada: "a virada", causa: "o porquê", o_que_fazer: "o que eu faço" }, convite: { mecanismo: "amostra" as const, frase: "o resto" }, salvar: "a conta",
  };

  // Texto claro: o que fazer vem como fala de quem conta ou como cena (sai o exemplo "o que eu faço desde então", que
  // virava título).
  it("leva a lâmina da causa com o papel, o que fazer na fala de quem conta, algo para salvar e o convite pelo mecanismo", () => {
    const b = blocoAteOFim(estrategia).join("\n");
    expect(b).toContain('"papel": "causa"');
    expect(b).toMatch(/9 a 12 palavras/);
    expect(b).toMatch(/fala de quem conta ou como cena/);
    expect(b).toMatch(/a conta/);
    expect(b).toMatch(/oferece o resto/);
    expect(b).toMatch(/nunca o direct solto/);
  });

  it("os lembretes falam do conselho só quando há; a OAB lista o que o Provimento veda; a voz pede gente agindo", () => {
    expect(lembretesDoPedido({ saude: false, conselho: "OAB" })).toMatch(/conselho de classe \(OAB\)/);
    expect(lembretesDoPedido({ saude: false })).not.toMatch(/conselho de classe/);
    expect(lembretesDoPedido({ saude: false, juridico: true })).toMatch(/caso concreto de cliente/);
    expect(lembretesDoPedido({ saude: false })).toMatch(/quem age no texto é gente/);
  });

  it("a chamada genérica do pedido não sugere o direct solto", () => {
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const ctx = montarContexto(cora, preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos" }), {});
    const pauta = pautaDoLote(ctx, 1, null, {}, null);
    expect(pedidoDoPost(pauta, 0)).not.toMatch(/me chama no direct, o link/);
  });

  it("nenhuma frase das notas do Bruno nem do caso no prompt", () => {
    const tudo = [SISTEMA_ESTRATEGISTA, blocoAteOFim(estrategia).join("\n"), ...PRINCIPIOS_DA_V2, SISTEMA_CIRURGIA, lembretesDoPedido({ saude: true, juridico: true, conselho: "OAB" }), PEDIDO_HUMOR, SISTEMA_REESCRITA_CICLO].join("\n").toLowerCase();
    for (const f of ["fingindo que sabe", "creche", "erva", "água quente", "moagem", "a decisão começa", "a escolha vem", "porta nova", "matrícula", "labrador", "thor", "vânia", "escola de inglês", "corretora", "mensalidade", "40 minutos", "resolver no mesmo dia", "filho de um cliente", "\"só a\"", "a duração"]) expect(tudo, f).not.toContain(f);
  });
});
