import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import {
  errosDeFidelidade,
  EXTRACAO_VAZIA,
  extrairMemoria,
  itemExtraidoSchema,
  lerExtracao,
  MAX_ITENS_EXTRACAO,
  MIN_PALAVRAS_ESTILO,
  palavrasDoFounder,
  perfilDoItem,
  SISTEMA_EXTRATOR,
} from "@/lib/memoria/extrator";
import { LIMITE_TEXTO_ITEM, LIMITE_TEXTO_NARRADO, LIMITE_TEXTO_ORIGINAL, limiteDoTexto } from "@/lib/memoria/contrato";

const FALA =
  "Eu comecei vendendo bolo no WhatsApp da minha mãe. Hoje a gente atende 120 lojas em Campinas. " +
  "Acho que marketing de influenciador é dinheiro jogado fora para loja pequena. " +
  "O cliente sempre pergunta se precisa de CNPJ, e não precisa. Tipo assim, é simples mesmo.";

/** Fala com mais de 80 palavras: dá para tirar estilo. */
const FALA_LONGA =
  `${FALA} Eu sempre explico para o dono da loja que o primeiro pedido é pequeno de propósito, porque ele precisa ver o bolo ` +
  "chegando inteiro antes de confiar. Na real, quem compra de mim quer saber se chega no horário, não quer saber de receita. " +
  "Por isso eu mesmo faço a primeira entrega de cada loja nova, converso com o balconista e mostro como guardar na vitrine.";

function llmFalso(resposta: unknown): LLM & { prompts: string[]; sistemas: string[] } {
  const l = {
    nome: "falso",
    prompts: [] as string[],
    sistemas: [] as string[],
    async gerar(sistema: string, prompt: string) {
      l.sistemas.push(sistema);
      l.prompts.push(prompt);
      return typeof resposta === "string" ? resposta : JSON.stringify(resposta);
    },
  };
  return l;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("schema do item extraído", () => {
  const schema = itemExtraidoSchema(FALA);

  it("aceita item com trecho literal e número dito no texto", () => {
    const r = schema.safeParse({ tipo: "prova", perfil: "empresa", texto: "A gente atende 120 lojas em Campinas.", texto_original: "Hoje a gente atende 120 lojas em Campinas." });
    expect(r.success).toBe(true);
  });

  it("recusa número inventado quando o texto não tem", () => {
    const r = schema.safeParse({ tipo: "prova", perfil: "empresa", texto: "A gente atende 150 lojas em Campinas.", texto_original: "Hoje a gente atende 120 lojas em Campinas." });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toMatch(/número que o texto não diz: 150/);
    const porcento = schema.safeParse({ tipo: "dado", perfil: "empresa", texto: "Crescemos 40% no ano.", texto_original: "Hoje a gente atende 120 lojas" });
    expect(porcento.success).toBe(false);
  });

  it("recusa trecho original que não está no texto, mas tolera caixa, acento e aspas", () => {
    expect(schema.safeParse({ tipo: "historia", texto: "Comecei no WhatsApp da minha mãe.", texto_original: "Comecei vendendo pão na feira" }).success).toBe(false);
    const ok = schema.safeParse({ tipo: "historia", texto: "Comecei vendendo bolo no WhatsApp da minha mãe.", texto_original: "“EU COMECEI vendendo bolo no whatsapp da minha mae”" });
    expect(ok.success).toBe(true);
    expect(ok.data!.perfil).toBe("founder"); // perfil ausente vira founder
  });
});

describe("leitura da resposta", () => {
  it("descarta item a item, sem derrubar a extração, e tira repetidos", () => {
    const bom = { tipo: "opiniao", perfil: "founder", texto: "Influenciador é dinheiro jogado fora para loja pequena.", texto_original: "marketing de influenciador é dinheiro jogado fora para loja pequena" };
    const r = lerExtracao(
      {
        itens: [
          bom,
          { ...bom, texto: "  influenciador é dinheiro jogado fora para loja pequena. " },
          { tipo: "prova", texto: "Atendemos 300 lojas.", texto_original: "Hoje a gente atende 120 lojas" },
          { tipo: "inventado", texto: "x", texto_original: "x" },
          "lixo",
        ],
        estilo: null,
      },
      FALA,
      { fonte: "fala" },
    );
    expect(r.itens).toEqual([bom]);
    expect(r.descartados).toBe(4);
  });

  it("perfil forçado vale para todos e o teto de itens é respeitado", () => {
    const item = (i: number) => ({ tipo: "frase", perfil: "founder", texto: `Frase ${"é simples mesmo".slice(0, 5 + (i % 10))} ${"abcdefghijklmnopqrstu"[i]}`, texto_original: "é simples mesmo" });
    const r = lerExtracao({ itens: Array.from({ length: 20 }, (_, i) => item(i)) }, FALA, { fonte: "material", perfil: "empresa" });
    expect(r.itens.length).toBeLessThanOrEqual(MAX_ITENS_EXTRACAO);
    expect(r.itens.every((i) => i.perfil === "empresa")).toBe(true);
  });

  it("estilo só de fala do founder, e palavra 'que usa' precisa estar no texto", () => {
    const estilo = { tom: "Direto e simples", palavras_que_usa: ["tipo assim", "sinergia"], palavras_proibidas: ["disruptivo"], ganchos_preferidos: ["história"], tamanho_frase: "curta", emojis: null };
    const daFala = lerExtracao({ itens: [], estilo }, FALA_LONGA, { fonte: "fala" });
    expect(daFala.estilo).toEqual({ tom: "Direto e simples", palavras_que_usa: ["tipo assim"], palavras_proibidas: ["disruptivo"], ganchos_preferidos: ["história"], tamanho_frase: "curta", emojis: null });
    expect(lerExtracao({ itens: [], estilo }, FALA_LONGA, { fonte: "material", perfil: "empresa" }).estilo).toBeNull();
    expect(lerExtracao({ itens: [], estilo: { palavras_que_usa: [] } }, FALA_LONGA, { fonte: "fala" }).estilo).toBeNull();
  });

  it("texto com menos de 80 palavras do founder não dá estilo (a gravação de 9 segundos)", () => {
    const curta = "Fala, bebê, como é que estamos? Hoje eu quero te contar algo novo sobre a loja.";
    const estilo = { tom: "Informal", palavras_que_usa: ["bebê", "fala", "algo novo", "como é que estamos"], tamanho_frase: "curta" };
    expect(palavrasDoFounder(curta)).toBeLessThan(MIN_PALAVRAS_ESTILO);
    expect(lerExtracao({ itens: [], estilo }, curta, { fonte: "fala" }).estilo).toBeNull();
    expect(palavrasDoFounder(FALA_LONGA)).toBeGreaterThanOrEqual(MIN_PALAVRAS_ESTILO);
    // Na resposta a uma pergunta, a pergunta não conta.
    const pergunta = `Pergunta: ${"Conte uma história real de um cliente ou do seu negócio. ".repeat(10)}\nResposta do founder: ${curta}`;
    expect(palavrasDoFounder(pergunta)).toBe(palavrasDoFounder(curta));
    expect(lerExtracao({ itens: [], estilo }, pergunta, { fonte: "entrevista" }).estilo).toBeNull();
  });

  it("saudação, vocativo e palavrão nunca viram 'palavras que usa', mesmo em fala longa", () => {
    const texto = `Fala, bebê, como é que estamos? Mano, ${FALA_LONGA}`;
    const r = lerExtracao({ itens: [], estilo: { tom: "Informal", palavras_que_usa: ["Fala", "bebê", "como é que estamos", "mano", "na real", "tipo assim"] } }, texto, { fonte: "fala" });
    expect(r.estilo?.palavras_que_usa).toEqual(["na real", "tipo assim"]);
  });
});

describe("perfil do item", () => {
  const item = (texto: string, perfil: "founder" | "empresa" = "empresa") => ({ perfil, texto, texto_original: texto });

  it("primeira pessoa do singular é do founder, mesmo falando de empresa ou cliente (o teste real)", () => {
    expect(perfilDoItem(item("Eu vendi para uma empresa B2B com 20 clientes dentro dela."), "fala")).toBe("founder");
    expect(perfilDoItem(item("Uma cliente comprou meu produto e melhorou."), "fala")).toBe("founder");
    expect(perfilDoItem(item("Comecei atendendo clínicas pequenas."), "entrevista")).toBe("founder");
    expect(perfilDoItem(item("Atendi 30 lojas no primeiro ano."), "manual")).toBe("founder");
  });

  it("empresa só quando o modelo disse e o trecho é institucional; na dúvida, founder", () => {
    expect(perfilDoItem(item("Temos um ótimo canal de distribuição."), "fala")).toBe("empresa");
    expect(perfilDoItem(item("Nosso produto chega em 24 horas."), "entrevista")).toBe("empresa");
    expect(perfilDoItem(item("A empresa atende o Brasil todo."), "manual")).toBe("empresa");
    expect(perfilDoItem(item("Cliente pequeno demora a decidir."), "fala")).toBe("founder");
    expect(perfilDoItem(item("Nosso produto chega em 24 horas.", "founder"), "fala")).toBe("founder");
  });

  it("material e site são sempre da empresa", () => {
    expect(perfilDoItem(item("Eu criei a marca em 2019.", "founder"), "material")).toBe("empresa");
    expect(perfilDoItem(item("Entrega em todo o Brasil.", "founder"), "site")).toBe("empresa");
  });

  it("a leitura da resposta aplica a regra; perfil forçado continua valendo", () => {
    const texto = "Eu vendi para uma empresa B2B com 20 clientes dentro dela. Uma cliente comprou meu produto e melhorou. Temos um ótimo canal de distribuição.";
    const itens = [
      { tipo: "cliente", perfil: "empresa", texto: "Vendi para uma empresa B2B com 20 clientes dentro dela.", texto_original: "Eu vendi para uma empresa B2B com 20 clientes dentro dela." },
      { tipo: "cliente", perfil: "empresa", texto: "Uma cliente comprou meu produto e melhorou.", texto_original: "Uma cliente comprou meu produto e melhorou." },
      { tipo: "prova", perfil: "empresa", texto: "Temos um ótimo canal de distribuição.", texto_original: "Temos um ótimo canal de distribuição." },
    ];
    expect(lerExtracao({ itens }, texto, { fonte: "fala" }).itens.map((i) => i.perfil)).toEqual(["founder", "founder", "empresa"]);
    expect(lerExtracao({ itens }, texto, { fonte: "fala", perfil: "empresa" }).itens.every((i) => i.perfil === "empresa")).toBe(true);
    expect(lerExtracao({ itens: itens.map((i) => ({ ...i, perfil: "founder" })) }, texto, { fonte: "material" }).itens.every((i) => i.perfil === "empresa")).toBe(true);
  });

  it("extrairMemoria devolve o perfil corrigido mesmo com o LLM errando", async () => {
    const texto = "Eu vendi para uma empresa B2B com 20 clientes dentro dela. Uma cliente comprou meu produto e melhorou.";
    const llm = llmFalso({
      itens: [
        { tipo: "cliente", perfil: "empresa", texto: "Vendi para uma empresa B2B com 20 clientes dentro dela.", texto_original: "Eu vendi para uma empresa B2B com 20 clientes dentro dela." },
        { tipo: "prova", perfil: "empresa", texto: "Uma cliente comprou meu produto e melhorou.", texto_original: "Uma cliente comprou meu produto e melhorou." },
      ],
      estilo: null,
    });
    const r = await extrairMemoria({ texto, fonte: "fala" }, llm);
    expect(r.itens.map((i) => i.perfil)).toEqual(["founder", "founder"]);
  });
});

describe("prompt do extrator", () => {
  it("regra de perfil: primeira pessoa é founder, empresa só institucional ou material/site, na dúvida founder", () => {
    expect(SISTEMA_EXTRATOR).toMatch(/primeira pessoa do singular/);
    expect(SISTEMA_EXTRATOR).toContain("Eu vendi para uma empresa B2B com 20 clientes dentro dela");
    expect(SISTEMA_EXTRATOR).toMatch(/FONTE é material ou site/);
    expect(SISTEMA_EXTRATOR).toMatch(/Na dúvida, "founder"/);
  });

  it("tipos: ativo ou capacidade da empresa é prova, opinião é crença sobre o mercado", () => {
    expect(SISTEMA_EXTRATOR).toMatch(/prova: .*ativo ou capacidade da empresa/);
    expect(SISTEMA_EXTRATOR).toContain("temos um ótimo canal de distribuição");
    expect(SISTEMA_EXTRATOR).toMatch(/opiniao: crença ou posição dele sobre o mercado/);
    expect(SISTEMA_EXTRATOR).toMatch(/Falar bem de si ou da empresa NÃO é opinião/);
  });

  it("estilo: mínimo de palavras e nada de saudação, vocativo, palavrão ou muleta", () => {
    expect(SISTEMA_EXTRATOR).toContain(`pelo menos ${MIN_PALAVRAS_ESTILO} palavras`);
    expect(SISTEMA_EXTRATOR).toMatch(/Ignore saudação/);
    expect(SISTEMA_EXTRATOR).toMatch(/"bebê", "amor", "mano", "galera"/);
    expect(SISTEMA_EXTRATOR).toMatch(/palavrão e muleta/);
  });
});

describe("extrairMemoria", () => {
  it("chama o LLM com o texto e as regras e devolve só os itens válidos", async () => {
    const llm = llmFalso({
      itens: [
        { tipo: "cliente", perfil: "empresa", texto: "O cliente pergunta se precisa de CNPJ, e não precisa.", texto_original: "O cliente sempre pergunta se precisa de CNPJ, e não precisa." },
        { tipo: "prova", perfil: "empresa", texto: "Faturamos 2 milhões no ano.", texto_original: "Hoje a gente atende 120 lojas em Campinas." },
      ],
      estilo: null,
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const r = await extrairMemoria({ texto: FALA, fonte: "whatsapp_audio" }, llm);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0].tipo).toBe("cliente");
    expect(llm.prompts[0]).toContain("FONTE: whatsapp_audio");
    expect(llm.prompts[0]).toContain(FALA);
    expect(llm.sistemas[0]).toBe(SISTEMA_EXTRATOR);
    expect(SISTEMA_EXTRATOR).toMatch(/Nunca invente/);
    expect(SISTEMA_EXTRATOR).toMatch(/Número só se foi dito literalmente/);
    expect(SISTEMA_EXTRATOR).toMatch(/Ignore o genérico/);
    expect(SISTEMA_EXTRATOR).toMatch(/No máximo 15 itens/);
    expect(SISTEMA_EXTRATOR).not.toMatch(/[—–]/);
    expect(info.mock.calls.flat().join(" ")).toMatch(/\[memoria\] extrator descartou 1 itens/);
  });

  it("sem LLM, em DEMO_MODE, texto curto ou resposta quebrada: extração vazia sem erro", async () => {
    expect(await extrairMemoria({ texto: FALA, fonte: "fala" }, null)).toEqual(EXTRACAO_VAZIA);
    vi.stubEnv("DEMO_MODE", "1");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-teste");
    expect(await extrairMemoria({ texto: FALA, fonte: "fala" })).toEqual(EXTRACAO_VAZIA);
    const llm = llmFalso("não é json");
    expect(await extrairMemoria({ texto: "oi", fonte: "manual" }, llm)).toEqual(EXTRACAO_VAZIA);
    expect(llm.prompts).toHaveLength(0);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await extrairMemoria({ texto: FALA, fonte: "fala" }, llm)).toEqual(EXTRACAO_VAZIA);
    const quebra: LLM = { nome: "x", gerar: async () => { throw new Error("HTTP 500"); } };
    expect(await extrairMemoria({ texto: FALA, fonte: "fala" }, quebra)).toEqual(EXTRACAO_VAZIA);
  });
});

/** O teste real de 73 s: a história tem começo, virada e fim, e ainda um fato à parte (o documentário). */
const FALA_HISTORIA =
  "Teve uma cliente que achou que estava na menopausa, comprou o meu protocolo, usou e não funcionou, e ela reclamou bastante comigo. " +
  "Depois a médica dela viu que não era menopausa. Anos depois, já na menopausa de verdade, ela lembrou do PDF, usou de novo, " +
  "funcionou, e ela me mandou mensagem pedindo desculpas. A gente conversou e isso virou um documentário nas redes.";

describe("histórias completas", () => {
  it("contrato: 700 para história e cliente, 400 para os demais, 1500 no trecho original", () => {
    expect(limiteDoTexto("historia")).toBe(700);
    expect(limiteDoTexto("cliente")).toBe(700);
    for (const t of ["opiniao", "prova", "objecao", "frase", "bastidor", "dado"] as const) expect(limiteDoTexto(t)).toBe(LIMITE_TEXTO_ITEM);
    expect(LIMITE_TEXTO_NARRADO).toBe(700);
    expect(LIMITE_TEXTO_ORIGINAL).toBe(1500);
  });

  it("schema: história e cliente até 700; os demais até 400", () => {
    const fonte = `${"a".repeat(800)} fim`;
    const schema = itemExtraidoSchema(fonte);
    const item = (tipo: string, n: number) => ({ tipo, perfil: "founder", texto: "a".repeat(n), texto_original: "a".repeat(50) });
    expect(schema.safeParse(item("historia", 700)).success).toBe(true);
    expect(schema.safeParse(item("cliente", 650)).success).toBe(true);
    expect(schema.safeParse(item("historia", 701)).success).toBe(false);
    expect(schema.safeParse(item("opiniao", 400)).success).toBe(true);
    const longa = schema.safeParse(item("opiniao", 401));
    expect(longa.success).toBe(false);
    expect(longa.error!.issues[0].message).toMatch(/maior que 400 caracteres para opiniao/);
    expect(schema.safeParse(item("dado", 500)).success).toBe(false);
  });

  it("o trecho original guarda até 1500 caracteres do texto", () => {
    const fonte = "eu conto a história inteira de novo ".repeat(60);
    const r = itemExtraidoSchema(fonte).safeParse({ tipo: "historia", texto: "Eu conto a história inteira.", texto_original: fonte.slice(0, 1800) });
    expect(r.success).toBe(true);
    expect(r.data!.texto_original).toHaveLength(1500);
  });

  it("a história entra com começo, virada e fim, e o documentário vira um item à parte", () => {
    const historia =
      "Uma cliente achou que estava na menopausa, usou o meu protocolo, não funcionou e reclamou. A médica viu que não era menopausa. " +
      "Anos depois, já na menopausa, ela lembrou do PDF, usou de novo, funcionou e me pediu desculpas.";
    const r = lerExtracao(
      {
        itens: [
          { tipo: "historia", perfil: "founder", texto: historia, texto_original: FALA_HISTORIA.slice(0, FALA_HISTORIA.indexOf(" A gente conversou")) },
          { tipo: "prova", perfil: "founder", texto: "A história dessa cliente virou um documentário nas redes.", texto_original: "isso virou um documentário nas redes" },
        ],
      },
      FALA_HISTORIA,
      { fonte: "fala" },
    );
    expect(r.descartados).toBe(0);
    expect(r.itens.map((i) => i.tipo)).toEqual(["historia", "prova"]);
    // A virada (não funcionou, não era menopausa) e o fim (funcionou, desculpas) ficam no item.
    expect(r.itens[0].texto).toMatch(/não funcionou/);
    expect(r.itens[0].texto).toMatch(/não era menopausa/);
    expect(r.itens[0].texto).toMatch(/desculpas/);
    expect(r.itens[0].texto.length).toBeGreaterThan(LIMITE_TEXTO_ITEM - 200);
    expect(r.itens[0].texto_original).toContain("pedindo desculpas");
  });

  it("migração: troca os checks pelo nome real, 700 para história e cliente, 400 nos demais, 1500 no original", () => {
    const sql = readFileSync(path.resolve(import.meta.dirname, "../supabase/migrations/202609290001_memoria_historias_longas.sql"), "utf8");
    expect(sql).toMatch(/drop constraint memoria_itens_texto_check;/);
    expect(sql).toMatch(/drop constraint memoria_itens_texto_original_check;/);
    expect(sql.match(/case when (v_item->>'tipo'|tipo|p_campos->>'tipo') in \('historia', 'cliente'\) then 700 else 400 end/g)).toHaveLength(3);
    expect(sql.match(/<= 1500|> 1500/g)).toHaveLength(2);
    for (const f of ["inserir_memoria_itens(uuid, uuid, text, text, jsonb)", "editar_memoria_item(uuid, uuid, uuid, jsonb, text)"]) {
      expect(sql).toContain(`revoke all on function public.${f} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function public.${f} to service_role;`);
    }
  });

  it("prompt: história em três tempos com exemplo, itens separados e nada de conhecimento geral", async () => {
    expect(SISTEMA_EXTRATOR).toMatch(/começo \(a situação\), virada \(o que deu errado, a dúvida, a surpresa\) e fim \(o resultado\)/);
    expect(SISTEMA_EXTRATOR).toMatch(/Nunca pule a virada/);
    expect(SISTEMA_EXTRATOR).toMatch(/Até 650 caracteres/);
    expect(SISTEMA_EXTRATOR).toMatch(/Até 300 caracteres/);
    expect(SISTEMA_EXTRATOR).toMatch(/Até 1500 caracteres/);
    expect(SISTEMA_EXTRATOR).toMatch(/Exemplo de história bem guardada/);
    expect(SISTEMA_EXTRATOR).toMatch(/Mal guardada \(perdeu a virada\)/);
    expect(SISTEMA_EXTRATOR).toMatch(/separe em itens: a história é um item, e o que veio dela/);
    // Conhecimento geral não é memória do founder (o teste real gravou "Os sintomas da menopausa incluem suor.").
    expect(SISTEMA_EXTRATOR).toMatch(/Não extraia conhecimento geral/);
    expect(SISTEMA_EXTRATOR).toMatch(/os sintomas da menopausa incluem suor/);
    expect(SISTEMA_EXTRATOR).toMatch(/dado: número, resultado ou fato objetivo do negócio dele ou da experiência dele/);
    expect(SISTEMA_EXTRATOR).toMatch(/Conhecimento geral NÃO é dado/);
    const llm = llmFalso({ itens: [] });
    await extrairMemoria({ texto: FALA_HISTORIA, fonte: "fala" }, llm);
    expect(llm.sistemas[0]).toBe(SISTEMA_EXTRATOR);
  });
});

describe("fidelidade do item ao que o founder disse", () => {
  const erros = (texto: string, fonte: string, original = fonte) => errosDeFidelidade(texto, original, fonte);

  it("número com outra unidade ou outro assunto é erro; o mesmo número com a mesma unidade passa", () => {
    const fonte = "Resposta do founder: A Dra. Paula me indicou para 4 redes de academias. O fechamento caiu de 12 para 3 dias.";
    expect(erros("A Dra. Paula me indicou para 4 pessoas.", fonte)).toEqual([expect.stringContaining("4 pessoas")]);
    expect(erros("A Dra. Paula me indicou para 4 redes de academias.", fonte)).toEqual([]);
    expect(erros("Reduzi o fechamento de 12 dias para 3.", fonte)).toEqual([]);
    expect(erros("O fechamento caiu 12 horas.", fonte)).toEqual([expect.stringContaining("12 horas")]);
  });

  it("porcentagem não vira contagem, e contagem não vira porcentagem", () => {
    const fonte = "As faltas caíram 30% em seis meses e fechei com 40 alunos.";
    expect(erros("30 alunos deixaram de faltar.", fonte)).toEqual([expect.stringContaining("30")]);
    expect(erros("As faltas caíram 30%.", fonte)).toEqual([]);
    expect(erros("40% dos alunos voltaram.", fonte)).toEqual([expect.stringContaining("40%")]);
  });

  it("nome próprio só como foi dito (acento e caixa não contam)", () => {
    const fonte = "O seu Antônio voltou a caminhar até a padaria em Curitiba.";
    expect(erros("O seu Antonio voltou a caminhar até a padaria.", fonte)).toEqual([]);
    expect(erros("O seu Joaquim voltou a caminhar até a padaria.", fonte)).toEqual([expect.stringContaining("Joaquim")]);
    expect(erros("Ele caminhou em Londrina.", fonte)).toEqual([expect.stringContaining("Londrina")]);
  });

  it("generalizar é erro: palavra absoluta que ele não disse, ou ressalva que sumiu", () => {
    const fonte = "Uma parte dos médicos já não acreditava muito. O cliente quase cancelou.";
    expect(erros("Os médicos nunca acreditavam.", fonte, "Uma parte dos médicos já não acreditava muito."))
      .toEqual(expect.arrayContaining([expect.stringContaining("nunca"), expect.stringContaining("uma parte")]));
    expect(erros("O médico não acreditava.", fonte, "já não acreditava muito")).toEqual([expect.stringContaining("não ... muito")]);
    expect(erros("O cliente cancelou.", fonte, "O cliente quase cancelou.")).toEqual([expect.stringContaining("quase")]);
    expect(erros("Uma parte dos médicos já não acreditava muito.", fonte, "Uma parte dos médicos já não acreditava muito.")).toEqual([]);
    expect(erros("Todo mundo pergunta de CNPJ.", "O cliente sempre pergunta se precisa de CNPJ.")).toEqual([expect.stringContaining("todos")]);
  });

  it("ressalva com outras palavras precisa continuar: acho, normalmente, pelo que dizem, sem levantamento", () => {
    const cafe = "o de supermercado, pelo que dizem, passa de 6 meses até chegar na xícara.";
    expect(erros("O café de supermercado passa de 6 meses até chegar na xícara.", cafe)).toEqual([expect.stringContaining("pelo que dizem")]);
    expect(erros("Segundo o que dizem, o café de supermercado passa de 6 meses até chegar na xícara.", cafe)).toEqual([]);
    const preco = "Normalmente, depois da primeira xícara, a conversa sobre preço muda de tom.";
    expect(erros("Depois da primeira xícara, a conversa sobre preço muda de tom.", preco)).toEqual([expect.stringContaining("normalmente")]);
    const obj = "objeção mais comum eu não tenho um levantamento. O que eu mais lembro de ouvir é o cara achar que já tem isso resolvido.";
    expect(erros("O diretor financeiro acha que já tem isso resolvido.", obj)).toEqual([expect.stringContaining("sem levantamento")]);
    expect(erros("Sem levantamento, pelo que ele lembra de ouvir, o diretor acha que já tem isso resolvido.", obj)).toEqual([]);
  });

  it("resultado dos clientes não vira do founder", () => {
    const fonte = "O dado que eu tenho: nos clientes, o fechamento mensal do financeiro cai de 12 dias para 3 depois da Fluxa.";
    expect(erros("Reduzi o fechamento de 12 dias para 3 dias.", fonte)).toEqual([expect.stringContaining("clientes")]);
    expect(erros("Nos clientes, o fechamento mensal cai de 12 dias para 3.", fonte)).toEqual([]);
  });

  it("aspas só com o que ele disse; fala ao entrevistador não é item", () => {
    const fonte = "Não lembro a frase exata do dono. A descrença virou vontade de corrigir.";
    expect(erros('O dono disse "tá, então como a gente corrige isso".', fonte)).toEqual([expect.stringContaining("citação")]);
    expect(erros("Não quero inventar uma conversa que não aconteceu.", "Não quero inventar uma conversa que não aconteceu.")).toEqual([expect.stringContaining("entrevistador")]);
  });

  it("o schema recusa o item infiel e a extração segue com os fiéis", () => {
    const fonte = "Pergunta: Como veio a indicação?\nResposta do founder: A Dra. Paula me indicou para 4 redes de academias.";
    const r = lerExtracao({
      itens: [
        { tipo: "prova", perfil: "founder", texto: "Fui indicada para 4 pessoas.", texto_original: "me indicou para 4 redes de academias" },
        { tipo: "prova", perfil: "founder", texto: "A Dra. Paula me indicou para 4 redes de academias.", texto_original: "A Dra. Paula me indicou para 4 redes de academias." },
      ],
    }, fonte, { fonte: "entrevista" });
    expect(r.itens.map((i) => i.texto)).toEqual(["A Dra. Paula me indicou para 4 redes de academias."]);
    expect(r.descartados).toBe(1);
    expect(itemExtraidoSchema(fonte).safeParse({ tipo: "prova", texto: "Todas as redes me indicaram.", texto_original: "me indicou" }).success).toBe(false);
  });

  it("prompt: número com a unidade, nome igual e nada de generalizar", () => {
    expect(SISTEMA_EXTRATOR).toContain("\"4 redes\" continua \"4 redes\"");
    expect(SISTEMA_EXTRATOR).toMatch(/Não generalize/);
  });
});
