// Rodada 17 (Prisma, Frente A): a validação de uma regra proposta antes de chegar ao Bruno. O modelo é simulado (sem
// custo). Duplicata e conflito com o que o motor já tem; a pergunta no gabarito das notas; os posts aprovados que a
// regra reprovaria. O parecer é "seguir" ou "segurar", com motivo legível; nunca descarta sozinha e nunca lança.
import { describe, expect, it, vi } from "vitest";
import { validacaoSchema, type Proposta, type RegraMotor } from "@/lib/regras-motor/contrato";
import type { NotaDoGabarito } from "@/lib/regras-motor/gabarito";
import { validarProposta, type ChamarModelo, type ItemCatalogo } from "@/lib/regras-motor/validar";

type Parametros = Parameters<ChamarModelo>[0];

const proposta = (extra: Partial<Proposta> = {}): Proposta => ({
  principio: "Cada lâmina entrega uma coisa que o leitor pode usar na mesma hora, dita com as palavras dele.",
  por_que: "A nota elogiou o que dava para usar na hora.",
  alcance: { etapas: ["escritor"], formatos: [] },
  pergunta: null,
  portao_em_codigo: null,
  ja_coberto_por: [],
  ...extra,
});

const catalogo: ItemCatalogo[] = [
  { id: "REGRA_DO_PAPEL", tipo: "regua", texto: "Toda pessoa que age aparece pelo papel antes ou junto da primeira ação, sem abrir a frase com eu." },
  { id: "REGRA_DA_LAMINA", tipo: "regua", texto: "Até 15 palavras por lâmina, frase completa, uma ideia por lâmina." },
  { id: "U1", tipo: "pergunta", texto: "O post entrega algo concreto para guardar e usar depois (lista, passos, a conta, a frase pronta)?" },
];

/** Um modelo falso: `resp` devolve o JSON de cada chamada; `chamadas` guarda o que foi pedido. */
const modelo = (resp: (p: Parametros) => unknown, dolares = 0.004) => {
  const chamadas: Parametros[] = [];
  const fn: ChamarModelo = async (p) => {
    chamadas.push(p);
    return { json: resp(p), dolares };
  };
  return Object.assign(fn, { chamadas });
};
const semConflito = { duplicata_de: "", motivo_duplicata: "", conflitos: [] };

describe("validarProposta: duplicata e conflito", () => {
  it("duplicata: o modelo diz que o motor já tem a regra; segura, diz qual e para cedo (uma chamada só)", async () => {
    const llm = modelo(() => ({ duplicata_de: "U1", motivo_duplicata: "A pergunta U1 já cobra algo concreto para usar depois.", conflitos: [] }));
    const v = await validarProposta(proposta({ pergunta: { texto: "A lâmina entrega algo que o leitor usa hoje?", criterio: "utilidade", ruim_se_sim: false } }), { catalogo, llm });
    expect(v.parecer).toBe("segurar");
    expect(v.duplicata_de).toBe("U1");
    expect(v.motivo).toMatch(/já existe/i);
    expect(v.motivo).toMatch(/algo concreto para guardar/);
    expect(llm.chamadas).toHaveLength(1);
    expect(v.pergunta_no_gabarito).toBeNull();
    expect(v.custo_usd).toBeCloseTo(0.004, 5);
    expect(validacaoSchema.safeParse(v).success).toBe(true);
  });

  it("conflito: o modelo aponta uma regra que a nova contradiz; segura com o porquê e para cedo", async () => {
    const llm = modelo(() => ({ duplicata_de: "", motivo_duplicata: "", conflitos: [{ regra: "REGRA_DA_LAMINA", porque: "pede lâmina longa e a régua limita a 15 palavras." }] }));
    const v = await validarProposta(proposta(), { catalogo, llm });
    expect(v.parecer).toBe("segurar");
    expect(v.conflitos).toEqual([{ regra: "REGRA_DA_LAMINA", porque: "pede lâmina longa e a régua limita a 15 palavras." }]);
    expect(v.motivo).toMatch(/contradiz/i);
    expect(v.motivo).toMatch(/15 palavras/);
    expect(llm.chamadas).toHaveLength(1);
  });

  it("o modelo só pode citar ids que estavam na lista: id inventado é ignorado", async () => {
    const llm = modelo(() => ({ duplicata_de: "REGRA_QUE_NAO_EXISTE", motivo_duplicata: "x", conflitos: [{ regra: "OUTRA_INVENTADA", porque: "y" }] }));
    const v = await validarProposta(proposta(), { catalogo, llm });
    expect(v.duplicata_de).toBeNull();
    expect(v.conflitos).toEqual([]);
    expect(v.parecer).toBe("seguir");
  });

  it("a mesma regra reescrita quase igual: segura sem chamar o modelo (custo zero)", async () => {
    const llm = modelo(() => semConflito);
    const v = await validarProposta(proposta({ principio: "Até 15 palavras por lâmina, frase completa, uma ideia por lâmina cada uma." }), { catalogo, llm });
    expect(v.parecer).toBe("segurar");
    expect(v.duplicata_de).toBe("REGRA_DA_LAMINA");
    expect(llm.chamadas).toHaveLength(0);
    expect(v.custo_usd).toBe(0);
  });

  it("nada parecido no motor: não gasta com a conferência e segue", async () => {
    const llm = modelo(() => semConflito);
    const v = await validarProposta(proposta({ principio: "Gaivota sobrevoa oceano azul distante." }), { catalogo, llm });
    expect(llm.chamadas).toHaveLength(0);
    expect(v.parecer).toBe("seguir");
    expect(v.motivo).toMatch(/nenhuma regra parecida/i);
  });

  it("regra igual que o Bruno já recusou (ou que reprovou na prova) segura e diz isso", async () => {
    const recusada = { id: "9c1d2e3f-0000-4000-8000-000000000001", estado: "recusada", principio: "Cada lâmina entrega uma coisa que o leitor pode usar na mesma hora, dita com as palavras dele.", pergunta: null, comentario_bruno: "Isso é conselho abstrato, não quero." } as unknown as RegraMotor;
    const llm = modelo(() => semConflito);
    const v = await validarProposta(proposta(), { catalogo, regras: [recusada], llm });
    expect(v.parecer).toBe("segurar");
    expect(v.duplicata_de).toBe(recusada.id);
    expect(v.motivo).toMatch(/você já recusou/i);
    expect(v.motivo).toMatch(/conselho abstrato/);
  });

  it("critério da pergunta fora dos sete da régua: segura sem chamar o modelo e diz quais valem", async () => {
    const llm = modelo(() => semConflito);
    const v = await validarProposta(proposta({ pergunta: { texto: "O texto tem o defeito que a regra proíbe?", criterio: "estilo", ruim_se_sim: true } }), { catalogo, llm });
    expect(v.parecer).toBe("segurar");
    expect(v.motivo).toMatch(/estilo/);
    expect(v.motivo).toMatch(/gancho/);
    expect(llm.chamadas).toHaveLength(0);
  });
});

describe("validarProposta: erro, gasto e texto", () => {
  it("se o modelo falha, segura com 'não deu para medir' e nunca lança", async () => {
    const llm: ChamarModelo = async () => {
      throw new Error("O avaliador recusou a peça.");
    };
    const v = await validarProposta(proposta(), { catalogo, llm });
    expect(v.parecer).toBe("segurar");
    expect(v.motivo).toMatch(/não deu para medir/i);
    expect(validacaoSchema.safeParse(v).success).toBe(true);
  });

  it("confere o teto antes de cada chamada paga e anota cada gasto com o rótulo", async () => {
    const conferir = vi.fn();
    const gastos: [string, number][] = [];
    const llm = modelo(() => semConflito, 0.006);
    const v = await validarProposta(proposta(), { catalogo, llm, conferirTeto: conferir, aoGastar: (r, d) => gastos.push([r, d]) });
    expect(conferir).toHaveBeenCalledTimes(1);
    expect(conferir.mock.calls[0][0]).toBeGreaterThan(0);
    expect(gastos).toEqual([["validar-duplicata", 0.006]]);
    expect(v.custo_usd).toBeCloseTo(0.006, 5);
  });

  it("o teto estourado (conferirTeto lança) vira 'segurar', não erro", async () => {
    const llm = modelo(() => semConflito);
    const v = await validarProposta(proposta(), {
      catalogo,
      llm,
      conferirTeto: () => {
        throw new Error("Teto de prisma (US$ 1.4): gasto US$ 1.40, a etapa pede US$ 0.01.");
      },
    });
    expect(v.parecer).toBe("segurar");
    expect(v.motivo).toMatch(/Teto de prisma/);
    expect(llm.chamadas).toHaveLength(0);
  });

  it("o motivo fala português claro: sem travessão, sem 'grátis', com até 800 caracteres", async () => {
    const llm = modelo(() => ({ duplicata_de: "U1", motivo_duplicata: "Repete a U1.", conflitos: [{ regra: "REGRA_DA_LAMINA", porque: "limita a lâmina." }] }));
    const v = await validarProposta(proposta(), { catalogo, llm });
    expect(v.motivo).not.toMatch(/—|grátis|gratuito|free/i);
    expect(v.motivo.length).toBeLessThanOrEqual(800);
  });
});

// ---------- a pergunta no gabarito das notas ----------

const nota = (id: string, balde: NotaDoGabarito["balde"], o: Partial<NotaDoGabarito> = {}): NotaDoGabarito => ({
  id,
  post_id: id,
  nicho: "pets",
  formato: "carrossel",
  balde,
  parte: "teste",
  origem_post: "motor",
  ouro: true,
  teste_equilibrado: false,
  texto: `1. Texto do post ${id}.\n2. Segue a história do ${id}.`,
  ...o,
});
const defeito = (id: string, balde: NotaDoGabarito["balde"], o: Partial<NotaDoGabarito> = {}) => nota(id, balde, { texto: `1. DEFEITO no post ${id}.\n2. Segue.`, ...o });
const varias = (prefixo: string, n: number, f: (id: string) => NotaDoGabarito) => Array.from({ length: n }, (_, i) => f(`${prefixo}${i + 1}`));

/** Gabarito de referência: 8 postaria e 8 jogaria no teste; 6 postaria no treino. */
const gabarito = (): NotaDoGabarito[] => [
  ...varias("pt", 8, (id) => nota(id, "postaria")),
  ...varias("jt", 8, (id) => defeito(id, "jogaria")),
  ...varias("pr", 6, (id) => nota(id, "postaria", { parte: "treino" })),
];

/** O modelo falso das perguntas: responde "ruim" nos posts que `ruim` aceita, "bom" nos outros. */
const leitor = (ruim: (textoDoPost: string, k: number) => boolean, ruimSeSim = false) =>
  modelo((p) => {
    const blocos = [...(p.fixo ?? "").matchAll(/### Post (\d+)[^\n]*\n([\s\S]*?)(?=\n### Post \d+|$)/g)];
    return { respostas: blocos.map((b) => ({ k: Number(b[1]), r: ruim(b[2], Number(b[1])) ? (ruimSeSim ? "sim" : "nao") : ruimSeSim ? "nao" : "sim", motivo: ruim(b[2], Number(b[1])) ? "Tem o defeito." : "" })) };
  });
const perguntaDaRegra = { texto: "O post está livre do defeito que a regra proíbe?", criterio: "historia", ruim_se_sim: false };
const comPergunta = (extra: Partial<Proposta> = {}) => proposta({ principio: "Gaivota sobrevoa oceano azul distante.", pergunta: perguntaDaRegra, ...extra });

describe("validarProposta: a pergunta no gabarito", () => {
  it("pergunta que separa o que ele postaria do que jogaria: segue, com acertos em total e nenhum aprovado reprovado", async () => {
    const llm = leitor((t) => t.includes("DEFEITO"));
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm });
    expect(v.parecer).toBe("seguir");
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 16, total: 16 });
    expect(v.quebra_aprovados).toEqual([]);
    expect(v.falso_positivo_acervo).toEqual({ reprovados: 0, total: 14 });
    expect(v.motivo).toMatch(/acertou o seu lado em 16 de 16/);
    expect(v.extra.acuracia_balanceada).toBe(1);
    expect(llm.chamadas).toHaveLength(3); // 22 posts, até 8 por chamada
    expect(validacaoSchema.safeParse(v).success).toBe(true);
  });

  it("pergunta que não separa nada (sempre bom): não trava, mas o motivo diz que 8 de 16 é cara ou coroa", async () => {
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm: leitor(() => false) });
    expect(v.parecer).toBe("seguir");
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 8, total: 16 });
    expect(v.motivo).toMatch(/8 de 16/);
    expect(v.motivo).toMatch(/separa pouco/);
    expect(v.motivo).toMatch(/cara ou coroa/);
  });

  it("pergunta invertida (marca como ruim o que ele aprova, não o que joga fora): segura", async () => {
    const llm = leitor((t) => !t.includes("DEFEITO"));
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm });
    expect(v.parecer).toBe("segurar");
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 0, total: 16 });
    expect(v.motivo).toMatch(/mais o que você aprova do que o que você joga fora/);
  });

  it("separa um pouco (entre 50% e 60% de acerto balanceado): segue, com o aviso 'separa pouco'", async () => {
    // jogaria: 5 de 8 marcados (63%); postaria: 4 de 8 passam (50%) => balanceada 0,56
    const llm = leitor((t) => (t.includes("DEFEITO") && /post jt[1-5]\./.test(t)) || /post pt[1-4]\./.test(t));
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito().filter((n) => !n.id.startsWith("pr")), llm });
    expect(v.extra.acuracia_balanceada).toBeCloseTo(0.5625, 3);
    expect(v.parecer).toBe("seguir");
    expect(v.motivo).toMatch(/separa pouco/);
  });

  it("pergunta dura demais (sempre ruim): segura e lista os aprovados que ela reprovaria", async () => {
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm: leitor(() => true) });
    expect(v.parecer).toBe("segurar");
    expect(v.quebra_aprovados).toHaveLength(14);
    expect(v.quebra_aprovados).toContain("pt1");
    expect(v.motivo).toMatch(/reprovaria 14 dos 14 posts que você aprovou/);
  });

  it("separa bem mas reprova a maioria dos aprovados (9 de 14): segura pelo que quebra", async () => {
    const llm = leitor((t) => t.includes("DEFEITO") || /do (pt[1-6]|pr[1-3])\./.test(t));
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm });
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 10, total: 16 });
    expect(v.quebra_aprovados.sort()).toEqual(["pr1", "pr2", "pr3", "pt1", "pt2", "pt3", "pt4", "pt5", "pt6"]);
    expect(v.parecer).toBe("segurar");
    expect(v.motivo).toMatch(/reprovaria 9 dos 14/);
  });

  it("reprovar menos da metade dos aprovados é normal (as perguntas que o avaliador já usa reprovam 38% a 50%): segue e informa", async () => {
    const llm = leitor((t) => t.includes("DEFEITO") || /do (pt[1-4]|pr[1-3])\./.test(t));
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm });
    expect(v.quebra_aprovados).toHaveLength(7);
    expect(v.parecer).toBe("seguir");
    expect(v.motivo).toMatch(/reprovaria 7 dos 14/);
  });

  it("quando o sim é o defeito (ruim_se_sim) o resultado é o mesmo, com o pedido dizendo isso ao modelo", async () => {
    const llm = leitor((t) => t.includes("DEFEITO"), true);
    const v = await validarProposta(comPergunta({ pergunta: { ...perguntaDaRegra, ruim_se_sim: true } }), { catalogo: [], gabarito: gabarito(), llm });
    expect(v.parecer).toBe("seguir");
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 16, total: 16 });
    expect(llm.chamadas[0].usuario).toMatch(/o sim é o defeito/);
    expect(llm.chamadas[0].usuario).toContain(perguntaDaRegra.texto);
  });

  it("cada chamada leva até 8 posts, cada um julgado sozinho, e a mesma rubrica em cache no sistema", async () => {
    const llm = leitor(() => false);
    await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm });
    for (const c of llm.chamadas) {
      expect([...(c.fixo ?? "").matchAll(/### Post \d+/g)].length).toBeLessThanOrEqual(8);
      expect(c.sistema).toMatch(/cada post é independente/i);
    }
    expect(new Set(llm.chamadas.map((c) => c.sistema)).size).toBe(1);
  });

  it("os posts vão num bloco fixo (para o cache) e a pergunta depois: duas propostas seguidas partilham o mesmo bloco", async () => {
    const llmA = leitor(() => false);
    const llmB = leitor(() => false);
    await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm: llmA });
    await validarProposta(comPergunta({ pergunta: { ...perguntaDaRegra, texto: "Uma pergunta bem diferente sobre o mesmo conjunto de posts?" } }), { catalogo: [], gabarito: gabarito(), llm: llmB });
    expect(llmA.chamadas.map((c) => c.fixo)).toEqual(llmB.chamadas.map((c) => c.fixo));
    expect(llmA.chamadas[0].fixo).not.toContain(perguntaDaRegra.texto);
    expect(llmA.chamadas[0].usuario).toContain(perguntaDaRegra.texto);
    expect(llmA.chamadas[0].usuario).not.toMatch(/### Post/);
  });

  it("reserva para o próximo lote o que o último custou: se o cache esquentou e o lote ficou barato, cabem mais lotes no mesmo teto", async () => {
    const custos = [0.02, 0.01, 0.01];
    let i = 0;
    const llm: ChamarModelo = async (p) => ({ json: { respostas: [...(p.fixo ?? "").matchAll(/### Post (\d+)/g)].map((m) => ({ k: Number(m[1]), r: "sim", motivo: "" })) }, dolares: custos[i++] ?? 0.01 });
    // 22 posts = 3 lotes. Com reserva fixa de US$ 0,025 o terceiro não caberia em 0,05 (0,03 + 0,025); com a do último custo, cabe.
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm, teto_usd: 0.05 });
    expect(i).toBe(3);
    expect(v.custo_usd).toBeCloseTo(0.04, 5);
    expect(v.extra.amostra_reduzida).toBeUndefined();
  });

  it("o post de origem da nota (excluir_post_ids) e o que não é ouro nunca vão ao modelo", async () => {
    const g = [...gabarito(), nota("inferido1", "jogaria", { ouro: false, texto: "1. SOMENTE_INFERIDO." }), nota("treinoj", "jogaria", { parte: "treino", texto: "1. SOMENTE_TREINO." })];
    const llm = leitor(() => false);
    await validarProposta(comPergunta(), { catalogo: [], gabarito: g, excluir_post_ids: ["pt1", "jt1"], llm });
    const tudo = llm.chamadas.map((c) => `${c.fixo ?? ""}\n${c.usuario}`).join("\n");
    expect(tudo).not.toMatch(/SOMENTE_INFERIDO|SOMENTE_TREINO|post pt1\.|post jt1\./);
    expect(tudo).toMatch(/post pt2\./);
  });

  it("prefere o teste de posts do motor (a nota do radar mede a referência); sem posts do motor bastantes, usa todos e avisa", async () => {
    const real = (id: string, balde: NotaDoGabarito["balde"]) => nota(id, balde, { origem_post: "instagram" });
    const g = [...varias("rp", 5, (id) => real(id, "postaria")), ...varias("rj", 5, (id) => defeito(id, "jogaria", { origem_post: "instagram" })), nota("mp1", "postaria"), defeito("mj1", "jogaria")];
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: g, llm: leitor((t) => t.includes("DEFEITO")) });
    expect(v.extra.origem_do_teste).toBe("todas");
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 12, total: 12 });
    expect(v.motivo).toMatch(/Instagram/);
    const g2 = [...g, ...varias("mp", 3, (id) => nota(`x${id}`, "postaria")), ...varias("mj", 3, (id) => defeito(`x${id}`, "jogaria"))];
    const v2 = await validarProposta(comPergunta(), { catalogo: [], gabarito: g2, llm: leitor((t) => t.includes("DEFEITO")) });
    expect(v2.extra.origem_do_teste).toBe("motor");
    expect(v2.pergunta_no_gabarito?.total).toBe(8);
  });

  it("respeita o alcance por formato quando sobram posts desse formato no teste", async () => {
    const g = [...varias("c", 5, (id) => nota(`c${id}`, "postaria")), ...varias("c", 5, (id) => defeito(`d${id}`, "jogaria")), ...varias("r", 4, (id) => nota(`r${id}`, "postaria", { formato: "roteiro" })), ...varias("r", 4, (id) => defeito(`s${id}`, "jogaria", { formato: "roteiro" }))];
    const llm = leitor((t) => t.includes("DEFEITO"));
    const v = await validarProposta(comPergunta({ alcance: { etapas: ["roteiro"], formatos: ["roteiro"] } }), { catalogo: [], gabarito: g, llm });
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 8, total: 8 });
    const v2 = await validarProposta(comPergunta({ alcance: { etapas: ["roteiro"], formatos: ["imagem-unica"] } }), { catalogo: [], gabarito: g, llm });
    expect(v2.extra.alcance_ignorado_no_teste).toBe(true);
  });

  it("fica dentro do teto de gasto: para de testar aprovados do treino e diz que a amostra foi reduzida", async () => {
    const llm = modelo((p) => ({ respostas: [...(p.fixo ?? "").matchAll(/### Post (\d+)/g)].map((m) => ({ k: Number(m[1]), r: "sim", motivo: "" })) }), 0.02);
    const v = await validarProposta(comPergunta(), { catalogo: [], gabarito: gabarito(), llm, teto_usd: 0.05 });
    expect(llm.chamadas).toHaveLength(2);
    expect(v.custo_usd).toBeCloseTo(0.04, 5);
    expect(v.extra.amostra_reduzida).toBe(true);
    expect(v.pergunta_no_gabarito).toEqual({ acertos: 8, total: 16 });
    expect(v.extra.aprovados_testados).toBe(8);
  });

  it("sem gabarito, ou com poucos posts de teste, segura com 'não deu para medir' e não chama o modelo", async () => {
    const llm = leitor(() => false);
    const sem = await validarProposta(comPergunta(), { catalogo: [], gabarito: null, llm });
    expect(sem.parecer).toBe("segurar");
    expect(sem.motivo).toMatch(/não deu para medir/i);
    const pouco = await validarProposta(comPergunta(), { catalogo: [], gabarito: [nota("a", "postaria"), defeito("b", "jogaria")], llm });
    expect(pouco.parecer).toBe("segurar");
    expect(pouco.motivo).toMatch(/poucos posts/i);
    expect(llm.chamadas).toHaveLength(0);
  });

  it("proposta sem pergunta (só princípio): não mexe no gabarito e diz que a prova curta decide", async () => {
    const llm = leitor(() => false);
    const v = await validarProposta(proposta({ principio: "Gaivota sobrevoa oceano azul distante." }), { catalogo: [], gabarito: gabarito(), llm });
    expect(llm.chamadas).toHaveLength(0);
    expect(v.parecer).toBe("seguir");
    expect(v.pergunta_no_gabarito).toBeNull();
    expect(v.motivo).toMatch(/prova curta/);
  });

  it("portão em código só descrito não é medido: o aviso vai no motivo e a proposta segue", async () => {
    const v = await validarProposta(proposta({ principio: "Gaivota sobrevoa oceano azul distante.", portao_em_codigo: "Reprovar lâmina com mais de 20 palavras." }), { catalogo: [], gabarito: gabarito(), llm: leitor(() => false) });
    expect(v.parecer).toBe("seguir");
    expect(v.motivo).toMatch(/portão em código/);
    expect(v.motivo).toMatch(/Forja/);
  });
});
