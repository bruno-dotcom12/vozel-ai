// Rodada 16, consertos da auditoria da Fase 2 (docs/rodada-16/auditoria-fase2.md, seção Forja). Cada bloco começa pelo
// cenário que a Prisma provou e soma as frases que precisam continuar barradas.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { conselhoDaConta, montarContexto } from "@/lib/motor/contexto";
import { chamadaDeReservaDoPost, planoDaPauta } from "@/lib/motor/chamadas";
import { CAPTA, CHAMADAS_SEM_CAPTACAO, fraseDeFolheto, fraseDirectSolta, fraseQueCapta } from "@/lib/motor/chamada-regras";
import { comChamadaNoFim } from "@/lib/qualidade/portao-consertos";
import { AVISO_IMOVEIS, AVISO_JURIDICO, AVISO_SAUDE, AVISO_SEGUROS, guardaJuridica } from "@/lib/aprendizado/tiques";
import { nivelDoItem } from "@/lib/motor/revisao";
import { portao } from "@/lib/qualidade/portao";
import { causaLonga, sujeitoAbstrato } from "@/lib/qualidade/portao-r16";
import { CLASSE_DO_CODIGO } from "@/lib/qualidade/portao";
import { comOrigemDoCaso, fraseDeCaso, origemDoCaso } from "@/lib/motor/origem-caso";
import { cicloDoPost, pedidosDaReescrita, reescreverPost, SISTEMA_REESCRITA_CICLO } from "@/lib/motor/ciclo";
import { blocoAteOFim, pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { lerEstrategia, pedidoDoEstrategista, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { MAX_PALAVRAS_CAUSA } from "@/lib/motor/regua";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import type { ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const post = (slides: { titulo?: string; texto?: string; papel?: "causa" }[], legenda = "", extra: Record<string, unknown> = {}): PostGerado =>
  ({
    id: "t-p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: slides[0]?.titulo ?? "",
    slides: slides.map((s) => ({ titulo: s.titulo ?? "", texto: s.texto ?? "", ...(s.papel ? { papel: s.papel } : {}) })),
    legendas: { instagram: legenda } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", ...extra,
  }) as PostGerado;
const palavras = (n: number) => Array.from({ length: n }, (_, i) => `palavra${i}`).join(" ");
const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const entendimento = (nicho: string) => ({ versao: 1, empresa: "x", revisao: 0, materiais: [], entendimento: { nicho, negocio: "escritório", segmento: nicho, publico: "donos de pequenos negócios", evidencias: [], duvidas: [], fonte: "ia" } });
const prefDe = (nicho?: string) => preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas", ...(nicho ? { contexto_empresa: entendimento(nicho) } : {}) });

describe("A2: a chamada de reserva e o plano dos posts respeitam o conselho", () => {
  it("a reserva nunca devolve direct em nicho com conselho (nem pelo tipo, nem pelo objetivo)", () => {
    expect(chamadaDeReservaDoPost({ chamada_tipo: "direct" })).toMatch(/direct/);
    for (const p of [{ chamada_tipo: "direct" as const }, { objetivo: "gerar_clientes" }, { chamada_tipo: "material_dm" as const }, { chamada_tipo: "comentar" as const }]) {
      const f = chamadaDeReservaDoPost({ ...p, semCaptacao: true });
      expect(f, JSON.stringify(p)).not.toMatch(/direct/i);
      expect(fraseQueCapta(f)).toBe(false);
    }
  });

  it("o cenário da Prisma: a frase que captava saiu, e o fim da cadeia põe uma reserva que não capta", () => {
    const p = post([{ titulo: "Capa" }, { titulo: "Meio", texto: "Leia a cláusula de renovação antes de assinar." }, { titulo: "Fim", texto: "O contrato renova sozinho." }], "O contrato renova sozinho.", { chamada_tipo: "direct" });
    const r = comChamadaNoFim(p, true, { semCaptacao: true });
    expect(r.reservou).toBe(true);
    const texto = JSON.stringify([r.post.slides, r.post.legendas]);
    expect(texto).not.toMatch(/direct/i);
  });

  it("o plano da pauta não pede captação em nicho com conselho: direct, material no direct e comentar viram o que não capta", () => {
    const plano = planoDaPauta(4, { modo: "escolhido", chamadas: [{ tipo: "direct", quantidade: 2 }, { tipo: "material_dm", quantidade: 1 }, { tipo: "salvar", quantidade: 1 }], oferta_direct: { tipo: "material", descricao: "o guia" } } as never, { modo: "recomendado", chamadas: [] }, { semCaptacao: true });
    expect(plano.chamadas.every((c) => CHAMADAS_SEM_CAPTACAO.includes(c.tipo))).toBe(true);
    expect(plano.chamadas.reduce((s, c) => s + c.quantidade, 0)).toBe(4);
    const livre = planoDaPauta(4, { modo: "escolhido", chamadas: [{ tipo: "direct", quantidade: 2 }] } as never, { modo: "recomendado", chamadas: [] });
    expect(livre.chamadas.map((c) => c.tipo)).toContain("direct");
  });

  it("o pedido do post em nicho com conselho nunca diz direct e nada de direct juntos", () => {
    const ctx = montarContexto(cora, prefDe("advocacia"), { nicho: "advocacia" as never });
    expect(ctx.conselho).toBe("OAB");
    const pauta = pautaDoLote(ctx, 2, null, {}, null);
    for (let i = 0; i < pauta.length; i++) {
      const pedido = pedidoDoPost(pauta, i);
      expect(pedido).not.toMatch(/me chama no direct|direct só dizendo|comprar ou agendar/);
      expect(pedido).toMatch(/conselho de classe \(OAB\)/);
    }
    // Sem conselho, o direct com o para quê continua possível.
    const livre = montarContexto(cora, prefDe(), {});
    expect(livre.conselho ?? null).toBeNull();
    expect(pedidoDoPost(pautaDoLote(livre, 1, null, {}, null), 0)).not.toMatch(/conselho de classe/);
  });

  it("o estrategista não deixa a vaga com chamada que capta em nicho com conselho", () => {
    const ctx = montarContexto(cora, prefDe("advocacia"), { nicho: "advocacia" as never });
    const pauta = pautaDoLote(ctx, 1, null, {}, null);
    const e: EntradaEstrategista = { ctx, pauta, candidatos: [], servem: [[]], concorrentes: [] };
    const lido = lerEstrategia(JSON.stringify({ o_que_funciona: [], vagas: [{ vaga: "p1", objetivo_do_post: "x", leitor: "y", o_que_o_leitor_sente: "z", teste_do_leitor: "", assunto: "a", fatos_que_sustentam: [], memoria_usada: [], forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel", ganchos: [{ texto: "Eu assinei sem ler a cláusula", tipo: "x", entende: 9, sente_na_pele: 9, misterio: 8, alguem_liga: 8 }], gancho_escolhido: "Eu assinei sem ler a cláusula", por_que_este: "", fora_por_anti_marketing: [], o_que_o_leitor_pensa_da_marca: "", a_venda: "", chamada: "direct" }] }), e)!;
    expect(lido.vagas.get("p1")!.chamada).not.toBe("direct");
    expect(pedidoDoEstrategista(e)).toMatch(/conselho de classe \(OAB\)/);
  });
});

describe("A3: a guarda da OAB informa e não apaga o que a OAB permite", () => {
  const INFORMATIVAS = [
    "Antes de agendar a avaliação no INSS, separe os laudos.",
    "O pagamento da dívida pode ser parcelado em até 12 vezes.",
    "A loja não pode recusar a forma de pagamento que você escolheu.",
    "Meu escritório fica no centro de Campinas.",
    "Os honorários de sucumbência ficam entre 10% e 20%.",
    "Consegui entender a causa do atraso.",
    "Quando ganhamos tempo no prazo, o processo anda.",
    // A lâmina da causa, na advocacia, não some.
    "O contrato renovou sozinho porque a cláusula de renovação automática não foi cancelada a tempo.",
    "A multa existe porque o contrato prevê rescisão antecipada.",
    "O influenciador e especialista em aviação explicou o caso.",
  ];
  const BARRADAS = [
    "Renegociamos o contrato do cliente antes da renovação.",
    "A multa do cliente caiu de 30% para 10% depois da nossa conversa.",
    "Fechei com um cliente por R$ 800 no primeiro mês.",
    "Somos o melhor escritório da cidade.",
    "Meu escritório fica numa sala com vista para o mar.",
    "Agende sua consulta pelo link da bio.",
    "Me chama no direct que eu resolvo o seu caso.",
    "Manda sua dúvida no direct que eu respondo.",
    "Sou especialista em direito do trabalho.",
    "Parcelamos os honorários em 10 vezes.",
    "Nossos honorários começam em R$ 300.",
    "Conseguimos a indenização para a cliente em três meses.",
    "Ganhamos a causa da dona de padaria.",
    "Passei as férias em Miami com a família, no meu carro novo.",
  ];
  it("as 7 frases da Prisma e a causa explicada passam", () => {
    for (const t of INFORMATIVAS) expect(guardaJuridica(t).mexeu, t).toBe(false);
  });
  it("captar, mercantilizar, prometer, expor caso e usar o honorário como atrativo continuam barrados", () => {
    for (const t of BARRADAS) expect(guardaJuridica(t).mexeu, t).toBe(true);
  });
  it("o [PREENCHER] da OAB diz o motivo certo (não fala em prometer resultado de saúde)", () => {
    const r = guardaJuridica("Agende sua consulta pelo link da bio.");
    expect(r.texto).toMatch(/\[PREENCHER/);
    expect(r.texto).not.toMatch(/prometer resultado\]/);
  });
  it("a memória: o endereço do escritório e a história da carreira ficam; caso de cliente e resultado saem", () => {
    const memoria = {
      itens: [
        { id: "e1", perfil: "founder", tipo: "bastidor", texto: "Meu escritório fica no centro de Campinas, perto do fórum.", fonte: "manual", usado_em_posts: 0, similaridade: null },
        { id: "e2", perfil: "founder", tipo: "cliente", texto: "O Renato, dono de padaria, ia assinar sem ler. Eu li junto com ele.", fonte: "manual", usado_em_posts: 0, similaridade: null },
        { id: "e3", perfil: "founder", tipo: "prova", texto: "Atendemos donos de pequenos negócios há 8 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
        { id: "e4", perfil: "founder", tipo: "prova", texto: "Para uma cliente, a multa caiu de 30% para 10%.", fonte: "manual", usado_em_posts: 0, similaridade: null },
      ],
      estilo: {},
    } as unknown as MemoriaMotor;
    const ctx = montarContexto(cora, prefDe("advocacia"), { memoria, nicho: "advocacia" as never });
    expect((ctx.memoria_founder ?? []).map((m) => m.id).sort()).toEqual(["e1", "e3"]);
  });
  it("o item de revisão da OAB bloqueia enquanto há [PREENCHER] (todas as guardas, pelas próprias constantes)", () => {
    for (const a of [AVISO_SAUDE, AVISO_JURIDICO, AVISO_SEGUROS, AVISO_IMOVEIS]) {
      expect(nivelDoItem(a), a).toBe("bloqueia");
      expect(nivelDoItem(a, false), a).toBe("sugestao");
    }
  });
});

describe("A4: a lâmina da causa pela régua dela", () => {
  const causa = (n: number) => post([{ titulo: "Capa" }, { titulo: "Virou", texto: "Ela parou." }, { titulo: "Por que", texto: palavras(n), papel: "causa" }, { titulo: "Fim", texto: "Salva para a próxima." }]);
  // Texto claro (decisão do Bruno): o teto da causa é 20, o mesmo do alerta (título "Por que" + texto contam juntos).
  it("o portão não manda dividir a causa de até 20 palavras; acima disso, causa longa e lâmina longa", () => {
    const codigos = (n: number) => portao(causa(n)).map((r) => r.codigo);
    expect(codigos(16)).not.toContain("lamina-longa");
    expect(codigos(16)).not.toContain("causa-longa");
    expect(codigos(MAX_PALAVRAS_CAUSA)).toContain("causa-longa");
    expect(codigos(MAX_PALAVRAS_CAUSA)).toContain("lamina-longa");
    // A lâmina comum segue a régua de sempre.
    expect(portao(post([{ titulo: "Capa" }, { titulo: "Meio", texto: palavras(20) }, { titulo: "Fim", texto: "Salva." }])).map((r) => r.codigo)).toContain("lamina-longa");
    expect(causaLonga(causa(22))[0].corrigir).toMatch(/9 a 12/);
  });
  it("a reescrita do ciclo conhece a régua da causa e devolve o papel", () => {
    expect(SISTEMA_REESCRITA_CICLO).toMatch(/"papel": "causa"/);
    expect(SISTEMA_REESCRITA_CICLO).toMatch(new RegExp(`${MAX_PALAVRAS_CAUSA} palavras`));
  });
  it("na reescrita que divide lâminas, só a primeira metade da causa fica com o papel", async () => {
    const p = causa(10);
    const llm: LLM = {
      nome: "falso",
      gerar: async () => JSON.stringify({ gancho: "Capa", slides: [{ titulo: "Capa", texto: "" }, { titulo: "Virou", texto: "Ela parou." }, { titulo: "Por que", texto: "Primeira parte do porquê." }, { titulo: "Por que", texto: "Segunda parte do porquê." }, { titulo: "Fim", texto: "Salva para a próxima." }], legendas: { instagram: "" } }),
    } as LLM;
    const r = await reescreverPost(llm, p, [{ criterio: "historia", motivo: "x" }]);
    expect(r!.slides.map((s) => s.papel ?? null)).toEqual([null, null, "causa", null, null]);
  });
});

describe("A5: caso-sem-origem só com caso de verdade, e o post acha o item pelo texto", () => {
  it("as 4 cenas da Prisma não são caso", () => {
    for (const t of ["A cliente chegou e pediu desconto de novo.", "Depois de três meses a conta chegou.", "Teve uma vez que eu esqueci a senha.", "O pai chegou atrasado na reunião da escola."])
      expect(fraseDeCaso(post([{ titulo: "Capa" }, { texto: t }])), t).toBeNull();
  });
  it("o relato de quem atende continua sendo caso", () => {
    for (const t of ["Atendi uma família que tinha perdido tudo.", "Uma cliente me contou que desistiu na terceira semana.", "Ontem uma aluna voltou aqui chorando.", "Semana passada um tutor me ligou desesperado."])
      expect(fraseDeCaso(post([{ titulo: "Capa" }, { texto: t }])), t).not.toBeNull();
  });
  it("sem memoria_usada, o post acha o item da memória pelo texto e não abre o portão", () => {
    const itens = [{ id: "m1", texto: "Atendi uma família de Joinville que perdeu a padaria depois da enchente de 2023 e recomeçou do zero no bairro." }];
    const p = post([{ titulo: "Capa" }, { texto: "Atendi uma família que perdeu a padaria na enchente de 2023." }, { texto: "Eles recomeçaram do zero no mesmo bairro em Joinville." }]);
    const com = comOrigemDoCaso(p, itens) as PostGerado & { memoria_usada?: string[]; origem_caso?: { memoria_id: string } };
    expect(com.memoria_usada).toEqual(["m1"]);
    expect(com.origem_caso?.memoria_id).toBe("m1");
    expect(portao(com, { idsDaMemoria: new Set(["m1"]) }).map((r) => r.codigo)).not.toContain("caso-sem-origem");
    // A mesma função serve ao roteiro: texto, ids declarados e itens.
    expect(origemDoCaso("Atendi uma família que perdeu a padaria na enchente de 2023, em Joinville, e recomeçou do zero.", [], itens).origem_caso?.memoria_id).toBe("m1");
  });
  it("o caso sem origem é régua interna (reescrita e log), não aviso ao founder, enquanto o falso positivo não está medido", () => {
    expect(CLASSE_DO_CODIGO["caso-sem-origem"]).toBe("interno");
  });
});

describe("M2: sujeito abstrato pega a ideia agindo, não o fato concreto", () => {
  it("o fato com tempo, lugar ou número passa", () => {
    for (const t of ["A resposta veio em dois dias.", "A diferença aparece no extrato.", "A mudança chegou na terça.", "A escolha ficou com a filha mais nova."])
      expect(sujeitoAbstrato(post([{ titulo: "Capa" }, { texto: t }])), t).toEqual([]);
  });
  it("a ideia abstrata agindo como gente continua barrada (o imobiliário da r15c inclusive)", () => {
    for (const t of ["A confiança nasce na primeira conversa.", "E a mudança chega devagar.", "A escolha vem com segurança.", "A decisão começa antes da primeira visita."])
      expect(sujeitoAbstrato(post([{ titulo: "Capa" }, { texto: t }])), t).toHaveLength(1);
  });
});

describe("M3: o conselho do nicho num lugar só", () => {
  it("advocacia pelo título do site, sem o nicho confirmado: o contexto, o estrategista e o portão veem o mesmo conselho", () => {
    const brand = { ...cora, title: "Advocacia trabalhista para pequenos negócios", site_extraido: undefined } as typeof cora;
    expect(conselhoDaConta(brand, prefDe(), null)).toBe("OAB");
    const ctx = montarContexto(brand, prefDe(), {});
    expect(ctx.conselho).toBe("OAB");
    const pauta = pautaDoLote(ctx, 1, null, {}, null);
    expect(pedidoDoEstrategista({ ctx, pauta, candidatos: [], servem: [[]], concorrentes: [] })).toMatch(/conselho de classe \(OAB\)/);
    expect(pauta[0].conselho).toBe("OAB");
  });
});

describe("fonte única da chamada (post e roteiro)", () => {
  it("captação é verbo de contratar o profissional + o objeto; salvar e mandar para alguém passam", () => {
    for (const f of ["Agende sua consulta pelo link da bio.", "Me chama no direct que eu resolvo o seu caso.", "Marque uma avaliação comigo.", "Fale com um dos nossos advogados hoje.", "Contrate a gente antes de assinar.", "Me contrata e eu cuido disso."]) expect(fraseQueCapta(f), f).toBe(true);
    for (const f of ["Salva para mostrar na sua próxima consulta.", "Manda para a amiga que tem avaliação amanhã.", "Antes de agendar a avaliação no INSS, separe os laudos.", "Manda para o sócio que vai assinar."]) expect(fraseQueCapta(f), f).toBe(false);
    expect(CAPTA).toBeInstanceOf(RegExp);
  });
  it("folheto junta as duas listas (post e roteiro)", () => {
    for (const f of ["Condições especiais só esta semana.", "Aproveite a oferta especial.", "Corre que acaba.", "Últimas vagas, garanta a sua.", "Preço especial para quem chegar."]) expect(fraseDeFolheto(f), f).toBe(true);
    expect(fraseDeFolheto("O link da bio mostra a rotina.")).toBe(false);
  });
  it("o direct solto: sozinho reprova; com a oferta na frase ao lado, passa", () => {
    expect(fraseDirectSolta("Me chama no direct.")).toBe(true);
    expect(fraseDirectSolta("Me chama no direct.", ["que eu te mostro como funciona"])).toBe(false);
    for (const f of ["Me chama no direct para a gente conversar.", "Me chama no direct pra bater um papo.", "Chama a gente no direct pra trocar uma ideia."]) expect(fraseDirectSolta(f), f).toBe(true);
  });
});

describe("fronteira: listas literais viraram princípio", () => {
  it("ostentação sem lista de destinos: o luxo da viagem do advogado contado como exibição", () => {
    // Auditoria curta (B2): ostentação só com o bem ou o luxo ("passei as férias estudando" é história).
    for (const t of ["Passei as férias num resort em Miami com a família.", "Fomos para Lisboa de primeira classe."]) expect(guardaJuridica(t).mexeu, t).toBe(true);
    expect(guardaJuridica("O cliente que viaja a trabalho precisa guardar os recibos.").mexeu).toBe(false);
  });
  it("caso não depende da lista de papéis: a dentista e o motorista também contam, no relato de quem atende", () => {
    expect(fraseDeCaso(post([{ titulo: "Capa" }, { texto: "Um motorista me contou que trabalhava 14 horas por dia." }]))).not.toBeNull();
  });
});

describe("custo: o humor contra o cliente só reescreve com o portão aberto", () => {
  const avaliacao = (portao: ResultadoAvaliacao["portao"], nota = 85): ResultadoAvaliacao => ({ nota, criterios: { gancho: 25, compartilhavel: 20, utilidade: 15, historia: 10, imagem: 10, voz: 3, chamada: 2 }, descontos: [], zerado: false, reescrever: [], portao, dolares: 0 });
  it("nota acima de 80 e sem portão: nenhuma reescrita", async () => {
    let reescritas = 0;
    await cicloDoPost(post([{ titulo: "Capa" }]), { avaliar: async () => avaliacao([], 88), reescrever: async (x) => (reescritas++, x), acabar: (x) => x, prazoMs: 200_000 });
    expect(reescritas).toBe(0);
  });
  it("o pedido do humor junta-se ao da história num item só", () => {
    const r = { ...avaliacao([{ regra: "humor_contra_cliente", motivo: "\"frase\"" }], 70), reescrever: ["historia" as const], descontos: [{ criterio: "historia" as const, pontos: 5, motivo: "a causa não aparece", por: "modelo" as const }] };
    const pedidos = pedidosDaReescrita(r);
    expect(pedidos.filter((p) => p.criterio === "historia")).toHaveLength(1);
    expect(pedidos[0].motivo).toMatch(/frase/);
    expect(pedidos[0].motivo).toMatch(/a causa não aparece/);
  });
});

describe("baixa: o caso da memória reservado por outra vaga não fica", () => {
  it("caso_memoria já usado na vaga anterior sai da segunda", () => {
    const memoria = { itens: [{ id: "m1", perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null }], estilo: {} } as unknown as MemoriaMotor;
    const ctx = montarContexto(cora, prefDe(), { memoria });
    const pauta = pautaDoLote(ctx, 2, null, {}, null);
    const vaga = (v: string) => ({ vaga: v, objetivo_do_post: "x", leitor: "y", o_que_o_leitor_sente: "z", teste_do_leitor: "", assunto: `a ${v}`, fatos_que_sustentam: [], memoria_usada: [], forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel", ganchos: [{ texto: `Eu fechava o caixa no papel ${v}`, tipo: "x", entende: 9, sente_na_pele: 9, misterio: 8, alguem_liga: 8 }], gancho_escolhido: `Eu fechava o caixa no papel ${v}`, por_que_este: "", fora_por_anti_marketing: [], o_que_o_leitor_pensa_da_marca: "", a_venda: "", caso_memoria: "m1" });
    const lido = lerEstrategia(JSON.stringify({ o_que_funciona: [], vagas: [vaga("p1"), vaga("p2")] }), { ctx, pauta, candidatos: [], servem: [[], []], concorrentes: [] })!;
    expect(lido.vagas.get("p1")!.caso_memoria).toBe("m1");
    expect(lido.vagas.get("p2")!.caso_memoria).toBeUndefined();
  });
});

describe("blocoAteOFim em nicho com conselho", () => {
  it("o convite não manda vender: envio, salvar, entender", () => {
    const s = { objetivo: "x", leitor: "y", sente: "z", teste_do_leitor: "", assunto: "a", fatos: [], memoria_usada: [], viral: { tipo: "nenhum" as const, id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel" as const, ganchos: [], gancho: "g", por_que_gancho: "", fora: [], pensa_da_marca: "", venda: "" };
    const b = blocoAteOFim(s, { conselho: "OAB" }).join("\n");
    expect(b).toMatch(/não capta/);
    expect(b).not.toMatch(/leva ao que a marca vende/);
  });
});
