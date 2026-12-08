// Rodada 13, princípio do Bruno: "estamos criando um motor automático e não um roteiro específico para cada empresa /
// nicho / contexto". Nada sob medida: o prompt ensina princípios (sem frases dos posts avaliados), o portão barra
// qualquer caso apresentado como real que não está nas fontes da marca (não uma lista de cenários) e os candidatos ao
// casamento saem do radar inteiro, ordenados pela semelhança com o contexto DESTA empresa (sem tabela à mão e sem IA).
import { describe, expect, it } from "vitest";
import type { PostGerado, Rede } from "@/lib/types";
import type { FiltroRadarEntrada, ViralRadar } from "@/lib/radar/contrato";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { SISTEMA_CASAMENTO } from "@/lib/motor/casamento";
import { portao, type ContextoPortao } from "@/lib/qualidade/portao";
import { cenariosInventados } from "@/lib/qualidade/cenarios";
import { semelhancas, termosDe } from "@/lib/radar/semelhanca";
import { buscaComCache, escolherOrigens, MAX_POSTS_DO_LOTE, perfilDaMarca, viraisParaOLote, type CandidatoOrigem } from "@/lib/radar/origem";
import { AGORA_R13, receita, viral } from "./fixtures-r13";

// ---------- 1. O prompt ensina princípios, sem frases de posts avaliados ----------

describe("o prompt sem exemplos literais das notas", () => {
  const LITERAIS = [
    "agendamento na sua casa", "nossa embalagem", "fluxo de caixa", "8 dias úteis", "R$ 11 mil", "11 mil reais",
    "distribuidora de bebidas", "sabe como dá para economizar assim",
  ];
  it("o SISTEMA_MOTOR não traz nenhuma frase dos posts da amostra", () => {
    for (const l of LITERAIS) expect(SISTEMA_MOTOR, l).not.toContain(l);
  });
  it("a régua continua, como princípio: gancho, dor vivida, ponte, rótulo, moeda e caso real só das fontes", () => {
    const regua = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 6c."), SISTEMA_MOTOR.indexOf("## 7."));
    // Rodada 14: pergunta e contradição viraram formas possíveis, nunca obrigação; o princípio é a leitura fria.
    expect(regua).toMatch(/leitura fria/);
    expect(regua).toMatch(/nunca obrigação/);
    expect(regua).toMatch(/Dor que dói/);
    expect(regua).toMatch(/Ponte entre lâminas/);
    expect(regua).toMatch(/não repete o número em destaque/);
    expect(regua).toMatch(/R\$ \[valor\]/);
    expect(regua).toMatch(/caso apresentado como real/i);
    // Sem caso concreto entre aspas na régua: só marcadores esquemáticos.
    const aspas = [...regua.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    for (const a of aspas) expect(a, a).toMatch(/\[|^salve|^mande/);
  });
  it("o casamento descreve a forma do motivo, sem caso", () => {
    expect(SISTEMA_CASAMENTO).not.toMatch(/8 dias/);
    expect(SISTEMA_CASAMENTO).not.toMatch(/Exemplo: "/);
  });
  it("o pedido de reescrita do dinheiro sem R$ usa marcador, não cifra de post", () => {
    const p = post({ gancho: "Ela perdeu 11 mil reais em 3 meses." });
    const r = portao(p).find((x) => x.codigo === "dinheiro-sem-moeda");
    expect(r?.corrigir).toMatch(/R\$ \[valor\]/);
    expect(r?.corrigir).not.toMatch(/"R\$ 11 mil"/);
  });
});

// ---------- 2. Caso inventado, em qualquer nicho ----------

const post = (extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Você sabe o que perde por mês?",
  slides: [{ titulo: "Você sabe o que perde por mês?", texto: "" }, { titulo: "O caso", texto: "Ele viu o buraco." }, { titulo: "E você?", texto: "Conta aqui." }],
  legendas: { instagram: "Um texto qualquer." } as Record<Rede, string>, hashtags: [], padrao_inspirador: "", por_que: "", leitor: "decisor_empresa",
  gatilho_compartilhar: "identidade", ...extra,
});
const codigos = (p: PostGerado, ctx: ContextoPortao = {}) => portao(p, ctx).map((r) => r.codigo);

describe("caso apresentado como real que não está nas fontes", () => {
  it("tipo de cliente inventado reprova em qualquer nicho; com ele nas fontes, passa", () => {
    const casos = [
      ["O dono de uma distribuidora de bebidas me ligou às 22h.", "Atendemos clínicas."],
      ["Semana passada atendemos uma clínica veterinária que perdia 30 consultas.", "Escritório de contabilidade para pequenas empresas."],
      ["Um cliente nosso, dono de uma loja de roupas, parou de vender no Pix.", "Fazemos manutenção de ar-condicionado em consultórios."],
      ["Uma padaria do bairro me procurou porque o forno não esquentava.", "Instalamos energia solar em residências."],
    ];
    for (const [texto, fontes] of casos) {
      expect(codigos(post({ gancho: texto }), { fontes }), texto).toContain("cenario-inventado");
      expect(codigos(post({ gancho: texto }), { fontes: `${fontes} ${texto}` }), texto).not.toContain("cenario-inventado");
    }
  });
  it("nome de empresa inventado reprova; o da marca e o das fontes passam", () => {
    const p = post({ legendas: { instagram: "Na loja Bella Moda, o caixa fechava no vermelho todo mês." } as Record<Rede, string> });
    expect(codigos(p, { fontes: "Consultoria de varejo." })).toContain("cenario-inventado");
    expect(codigos(p, { fontes: "Atendemos a loja Bella Moda desde 2020." })).not.toContain("cenario-inventado");
    expect(codigos(p, { fontes: "Consultoria de varejo.", marca: { nome: "Bella Moda" } })).not.toContain("cenario-inventado");
  });
  it("falar com o leitor ou do papel da pessoa não é caso: passa", () => {
    for (const texto of [
      "Se você é dono de uma distribuidora, conta quanto custa o atraso.",
      "Um cliente me ligou às 22h com o caixa no vermelho.",
      "Quem tem uma clínica pequena sabe o que é fechar o mês no susto.",
      "Atendemos uma pequena empresa que perdia o prazo todo mês.",
    ]) expect(codigos(post({ gancho: texto }), { fontes: "Escritório de contabilidade." }), texto).not.toContain("cenario-inventado");
  });
  it("sem fontes, a regra não roda", () => {
    expect(codigos(post({ gancho: "O dono de uma distribuidora de bebidas me ligou." }))).not.toContain("cenario-inventado");
  });
  it("o pedido de reescrita manda usar o caso do founder, falar do papel ou deixar [PREENCHER]", () => {
    const r = portao(post({ gancho: "Atendemos uma clínica veterinária em crise." }), { fontes: "Contabilidade." }).find((x) => x.codigo === "cenario-inventado");
    expect(r?.corrigir).toMatch(/clinica veterinaria|clínica veterinária/);
    expect(r?.corrigir).toMatch(/\[PREENCHER/);
  });
  it("cenariosInventados devolve o cenário, sem repetir", () => {
    expect(cenariosInventados("Atendemos uma clínica veterinária. Atendemos uma clínica veterinária.", "Contabilidade.")).toEqual(["clinica veterinaria"]);
  });
});

// ---------- 3. Semelhança sem IA ----------

describe("semelhança por termos", () => {
  it("normaliza acento, plural e caixa e tira palavras vazias", () => {
    expect(termosDe("As Clínicas e a clínica DO bairro")).toEqual(termosDe("clinica clinicas bairro"));
    expect(termosDe("de para com que uma")).toEqual([]);
  });
  it("o documento que fala do mesmo assunto ganha; o determinismo é total", () => {
    const consulta = [{ texto: "banho e tosa de cachorro, tutor que tem medo de deixar o pet", peso: 1 }];
    const docs = [
      [{ texto: "impostos, MEI e nota fiscal da pequena empresa", peso: 1 }],
      [{ texto: "o tutor que tem medo do banho do cachorro no pet shop", peso: 1 }],
      [{ texto: "receita de bolo para vender na padaria", peso: 1 }],
    ];
    const s = semelhancas(consulta, docs);
    expect(s[1]).toBeGreaterThan(s[0]);
    expect(s[1]).toBeGreaterThan(s[2]);
    expect(semelhancas(consulta, docs)).toEqual(s);
    expect(semelhancas([{ texto: "", peso: 1 }], docs)).toEqual([0, 0, 0]);
  });
});

// ---------- 4. Candidatos do radar inteiro, pela semelhança com a empresa ----------

/** Banco falso: devolve os virais do filtro (nicho, se houver) dentro do período. */
const banco = (virais: ViralRadar[]) => {
  const pedidos: FiltroRadarEntrada[] = [];
  const buscar = async (f: FiltroRadarEntrada) => {
    pedidos.push(f);
    return virais.filter((v) => (!f.nicho || v.nicho === f.nicho) && AGORA_R13 - Date.parse(v.publicado_em!) <= (f.periodo_dias ?? 90) * 86_400_000);
  };
  return { buscar, pedidos };
};
const comMecanismo = (id: string, nicho: ViralRadar["nicho"], mecanismo: string, extra: Parameters<typeof viral>[1] = {}) => {
  const v = viral(id, { nicho, ...extra });
  return { ...v, porque: "", receita: { ...receita(), mecanismo, dor: { qual: mecanismo, como_aparece: "na capa" } } } as ViralRadar;
};

describe("viraisParaOLote pela semelhança", () => {
  const radar = [
    comMecanismo("fin", "fintech", "imposto atrasado, boleto e nota fiscal que o contador cobra", { multiplo: 90 }),
    comMecanismo("pet1", "pets", "tutor com medo de deixar o cachorro no banho e tosa", { multiplo: 4 }),
    comMecanismo("pet2", "pets", "cachorro que volta do banho estressado e o tutor que não volta", { multiplo: 3 }),
    comMecanismo("car", "automotivo", "oficina que troca peça sem precisar", { multiplo: 50 }),
    comMecanismo("reel", "pets", "tutor que filma o cachorro com medo", { formato: "video", multiplo: 5 }),
  ];
  const perfil = { vende: "banho e tosa com busca em casa", publico: "tutores de cachorro", dores: "medo de deixar o pet com estranhos, cachorro estressado no banho" };

  it("nicho 'outro' (null) recebe candidatos do radar inteiro, todos emprestados, o mais parecido primeiro", async () => {
    const { buscar } = banco(radar);
    const r = await viraisParaOLote(null, { buscar, agora: AGORA_R13, perfil });
    expect(r.nicho).toBeNull();
    expect(r.posts.length).toBeGreaterThan(0);
    expect(r.posts.every((c) => c.emprestado)).toBe(true);
    expect(r.posts.slice(0, 2).map((c) => c.viral.id).sort()).toEqual(["pet1", "pet2"]);
    expect(r.videos.map((c) => c.viral.id)).toContain("reel");
    // E a pauta dá viral de origem a ele.
    const o = escolherOrigens(r.posts, 2, { material: { fotosReais: 0, temNumero: true, bastidores: 0 } });
    expect(o.every((c) => !!c)).toBe(true);
    expect(o[0]!.viral.id).toMatch(/^pet/);
  });

  it("nicho próprio primeiro; os emprestados pela semelhança (não pela tabela de vizinhos nem pelo múltiplo)", async () => {
    const proprio = comMecanismo("adv", "advocacia", "direito do cliente que ninguém explica", { multiplo: 2 });
    const { buscar } = banco([proprio, ...radar]);
    const r = await viraisParaOLote("advocacia", { buscar, agora: AGORA_R13, perfil });
    expect(r.posts[0].viral.id).toBe("adv");
    expect(r.posts[0].emprestado).toBe(false);
    expect(r.posts.slice(1, 3).map((c) => c.viral.id).sort()).toEqual(["pet1", "pet2"]);
    expect(r.posts.slice(1).every((c) => c.emprestado)).toBe(true);
    expect(r.posts[1].semelhanca).toBeGreaterThan(r.posts.at(-1)!.semelhanca ?? 0);
  });

  it("sem texto da empresa, a tabela de vizinhos desempata (reserva)", async () => {
    const { buscar } = banco([comMecanismo("longe", "agro", "a safra que se perde no campo", { multiplo: 80 }), comMecanismo("perto", "contabilidade", "o imposto que vence sem aviso", { multiplo: 2 })]);
    const r = await viraisParaOLote("advocacia", { buscar, agora: AGORA_R13 });
    expect(r.posts.map((c) => c.viral.id)).toEqual(["perto", "longe"]);
  });

  it("uma leitura do radar inteiro (mais a do nicho), nunca uma por vizinho", async () => {
    const { buscar, pedidos } = banco(radar);
    await viraisParaOLote("advocacia", { buscar, agora: AGORA_R13, perfil });
    expect(pedidos.length).toBeLessThanOrEqual(2);
    expect(pedidos.filter((p) => !p.nicho)).toHaveLength(1);
    expect(pedidos.every((p) => p.so_virais)).toBe(true);
  });

  it("limita os candidatos do lote", async () => {
    // Rodada 14: emprestado só com o mesmo público (aqui, tutores de cachorro estressado).
    const muitos = Array.from({ length: MAX_POSTS_DO_LOTE + 15 }, (_, i) => comMecanismo(`m${i}`, "agro", "o tutor do cachorro estressado no banho", { multiplo: i + 1 }));
    const { buscar } = banco(muitos);
    const r = await viraisParaOLote(null, { buscar, agora: AGORA_R13, perfil });
    expect(r.posts.length).toBe(MAX_POSTS_DO_LOTE);
  });

  it("a leitura padrão fica em cache por alguns minutos", async () => {
    let leituras = 0;
    const ler = async () => (leituras++, radar);
    const f = { periodo_dias: 365 as const, so_virais: true };
    await buscaComCache(f, ler, 1_000);
    await buscaComCache(f, ler, 1_000 + 60_000);
    expect(leituras).toBe(1);
    await buscaComCache(f, ler, 1_000 + 60 * 60_000);
    expect(leituras).toBe(2);
  });
});

describe("escolha determinística entre emprestados", () => {
  it("o emprestado mais parecido com a empresa vem antes do de maior múltiplo", () => {
    const longe = { viral: viral("longe", { nicho: "agro", multiplo: 90 }), emprestado: true, semelhanca: 0.02 } as CandidatoOrigem;
    const perto = { viral: viral("perto", { nicho: "pets", multiplo: 3 }), emprestado: true, semelhanca: 0.6 } as CandidatoOrigem;
    expect(escolherOrigens([longe, perto], 1, { material: { fotosReais: 0, temNumero: true, bastidores: 0 } })[0]?.viral.id).toBe("perto");
  });
});

describe("perfilDaMarca", () => {
  it("junta o que vende, o público e as dores do contexto confirmado e do conhecimento do founder", () => {
    const p = perfilDaMarca(
      { title: "Banho e tosa", description: "Pet shop com busca em casa", headings: { h1: ["Seu cachorro limpo"], h2: [] } } as never,
      { contexto_empresa: { entendimento: { negocio: "banho e tosa", segmento: "pets", publico: "tutores" } }, conhecimento_founder: { problema_cliente: "medo de deixar o pet", objecao_cliente: "preço" }, publico_alvo: "tutores de cachorro" } as never,
    );
    expect(p.vende).toMatch(/banho e tosa/);
    expect(p.vende).toMatch(/busca em casa/);
    expect(p.publico).toMatch(/tutores/);
    expect(p.dores).toMatch(/medo de deixar o pet/);
    expect(p.dores).toMatch(/preço/);
  });
});

// ---------- 5. O casamento leva os emprestados mais parecidos com a empresa e as vagas ----------

describe("candidatos do casamento", () => {
  it("entre muitos emprestados, o pedido leva o que fala do assunto das vagas, mesmo com múltiplo baixo", async () => {
    const { DEMOS } = await import("@/lib/engine/demo");
    const { preferenciasSchema } = await import("@/lib/motor/contrato");
    const { montarContexto } = await import("@/lib/motor/contexto");
    const { pautaDoLote } = await import("@/lib/motor/paralelo");
    const { casarViraisComPauta } = await import("@/lib/motor/casamento");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
    const memoria = {
      itens: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu dinheiro com boleto atrasado e cobrança esquecida.", fonte: "manual", usado_em_posts: 0, similaridade: null }],
      estilo: {},
    };
    const ctx = montarContexto(cora, pref, { memoria: memoria as never });
    const outros = Array.from({ length: 25 }, (_, i) => ({ viral: comMecanismo(`o${i}`, "agro", "safra de soja e trator no campo", { multiplo: 90 - i }), emprestado: true }) as CandidatoOrigem);
    const certo = { viral: comMecanismo("certo", "contabilidade", "boleto atrasado e cobrança esquecida que somem com o dinheiro", { multiplo: 2 }), emprestado: true } as CandidatoOrigem;
    const virais = { nicho: "fintech" as const, posts: [...outros, certo], videos: [] };
    const pauta = pautaDoLote(ctx, 2, null, {}, virais as never);
    const pedidos: string[] = [];
    const llm = { nome: "falso", gerar: async (_s: string, p: string) => (pedidos.push(p), "{\"escolhas\":[]}") };
    await casarViraisComPauta(llm, { ctx, pauta, roteiros: [], virais: virais as never });
    expect(pedidos[0]).toMatch(/"id":"certo"/);
    expect(pedidos[0].split("\n").filter((l) => l.startsWith('{"id":"') && l.includes('"mecanismo"')).length).toBeLessThanOrEqual(20);
  });
});
