// Rodada 19 (Prisma, Onda 2; decisão do Bruno de 07/10): o voto "fora do tema do nicho" refeito como SEGUNDA OPINIÃO só nos
// descartes por tema sem explicação, atrás de RADAR_SEGUNDA_OPINIAO=1. Sem a chave, a análise é a de sempre. Sem IA paga.
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import { analisarViraisPendentes, lerAnaliseViral, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { camposParaAplicar, comSegundaOpiniao, elegivelNaGuardada, precisaDeSegundaOpiniao, propostaDaSegundaOpiniao, segundaOpiniaoLigada, sqlDaAplicacao, votoBrutoDoModelo, type LinhaGuardada } from "@/lib/radar/tema-do-nicho";

afterEach(() => vi.unstubAllEnvs());

const RESPOSTA = {
  formato: "carrossel", tipo_gancho: "numero", texto_gancho: "Idoso perdeu peso. A família acha normal. Ninguém pergunta por quê.",
  estrutura: ["Capa: a frase", "Lâmina 2: o risco", "Última: o que fazer"],
  padrao_visual: { fundo: "sólido escuro", contraste: "alto", densidade_texto: "media", uso_rosto: false, estilo: "título enorme" },
  gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem", emocao: "curiosidade", tipo_conteudo: "educativo",
  serve_de_modelo: true, tema_do_nicho: false, desinformacao: false, idioma: "pt",
  por_que: "Desmonta um comportamento tratado como normal e entrega um checklist de conduta para consulta.",
};
const carrossel = { media_type: "CAROUSEL_ALBUM", media_product_type: "FEED" };
const lida = (extra: Record<string, unknown> = {}) => lerAnaliseViral({ ...RESPOSTA, ...extra }, carrossel)!;

describe("o voto bruto do modelo fica à parte (a gravação recusa chave nova)", () => {
  it("votoBrutoDoModelo devolve o serve_de_modelo e o motivo que o modelo deu; a análise gravada não ganha campo", () => {
    const a = lida({ serve_de_modelo: true });
    expect(votoBrutoDoModelo(a)).toEqual({ modelo_ia: true, motivo_ia: null, fe: false });
    expect(votoBrutoDoModelo(lida({ serve_de_modelo: false, motivo_nao_modelo: "campanha de marca" }))).toEqual({ modelo_ia: false, motivo_ia: "campanha de marca", fe: false });
    expect(votoBrutoDoModelo(lida({ texto_gancho: "Pai nosso não é uma reza para decorar" }))?.fe).toBe(true);
    expect(Object.keys(a)).not.toContain("modelo_ia");
    expect(votoBrutoDoModelo({ ...a })).toBeUndefined();
  });
});

describe("quem precisa de segunda opinião", () => {
  const precisa = (extra: Record<string, unknown> = {}) => {
    const a = lida(extra);
    return precisaDeSegundaOpiniao(a, votoBrutoDoModelo(a));
  };
  it("o descarte só por tema, sem explicação, de post (não vídeo) de tipo que vira modelo, quando o modelo aprovava o resto", () => {
    expect(lida().motivo_nao_modelo).toBe("Fora do tema do nicho");
    expect(precisa()).toBe(true);
    for (const tipo of ["opiniao", "historia", "bastidor"]) expect(precisa({ tipo_conteudo: tipo })).toBe(true);
  });
  it("não precisa: vídeo, motivo com explicação, tipo que não vira modelo, quem já é modelo", () => {
    const a = lida();
    expect(precisaDeSegundaOpiniao({ ...a, formato: "video" }, votoBrutoDoModelo(a))).toBe(false);
    expect(precisa({ motivo_nao_modelo: "política e eleição", serve_de_modelo: false })).toBe(false);
    for (const tipo of ["humor", "noticia", "promocao", "outro"]) expect(precisa({ tipo_conteudo: tipo })).toBe(false);
    expect(precisa({ tema_do_nicho: true })).toBe(false);
  });
  it("não gasta quando a resposta não muda: o modelo já tinha dito 'não serve', ou o gancho é de fé, ou não há voto bruto", () => {
    expect(precisa({ serve_de_modelo: false })).toBe(false);
    expect(precisa({ texto_gancho: "Pai nosso não é uma reza para decorar" })).toBe(false);
    expect(precisaDeSegundaOpiniao(lida(), undefined)).toBe(false);
  });
});

describe("comSegundaOpiniao: o tema vira 'dentro' e o código refaz a conta dos outros critérios", () => {
  it("dentro, com o modelo e o código de acordo: vira modelo, sem motivo", () => {
    const a = lida();
    const n = comSegundaOpiniao(a, votoBrutoDoModelo(a)!, { dentro: true, motivo: "fala de saúde do idoso" });
    expect(n).toMatchObject({ tema_do_nicho: true, serve_de_modelo: true, motivo_nao_modelo: null });
  });
  it("dentro, mas o próprio modelo tinha dito 'não serve': continua fora, pelo motivo dele (a segunda opinião é só do tema)", () => {
    const a = lida({ serve_de_modelo: false, motivo_nao_modelo: "campanha de marca com estúdio" });
    // O descarte foi por tema (vem antes na conta); depois do tema, o voto do modelo derruba.
    const n = comSegundaOpiniao(a, votoBrutoDoModelo(a)!, { dentro: true, motivo: "x" });
    expect(n.tema_do_nicho).toBe(true);
    expect(n.serve_de_modelo).toBe(false);
    expect(n.motivo_nao_modelo).toMatch(/campanha de marca/);
  });
  it("dentro, mas o post depende do que o founder não tem: continua fora", () => {
    const a = lida({ depende_de: ["celebridade"] });
    expect(comSegundaOpiniao(a, votoBrutoDoModelo(a)!, { dentro: true, motivo: "x" })).toMatchObject({ tema_do_nicho: true, serve_de_modelo: false });
  });
  it("fora: a análise volta igual", () => {
    const a = lida();
    expect(comSegundaOpiniao(a, votoBrutoDoModelo(a)!, { dentro: false, motivo: "autoajuda" })).toBe(a);
  });
});

// ---------- o laço da análise ----------

const post = (extra: Partial<PostPendente> = {}): PostPendente => ({
  id: "17900000000000001", nicho: "medicina", usuario: "clinica", media_type: "CAROUSEL_ALBUM", media_product_type: "FEED", legenda: "Salve",
  media_url: "https://cdn.exemplo/capa.jpg", thumbnail_url: null, filhos_urls: ["https://cdn.exemplo/1.jpg"], curtidas: 9000, comentarios: 200,
  visualizacoes: null, multiplo: 6, seguidores_na_leitura: 80_000, ...extra,
});
const jpeg = () => sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#222" } }).jpeg().toBuffer();
const repoFalso = (fila: PostPendente[]) => {
  const gravados: { id: string; campos: Record<string, unknown> }[] = [];
  const repo: RepositorioAnalise = {
    pendentes: async ({ limite }) => fila.slice(0, limite),
    custoDesde: async () => 0,
    gravar: async (id, campos) => void gravados.push({ id, campos }),
    guardarMiniatura: async () => undefined,
  };
  return { repo, gravados };
};
/** A IA falsa: a análise (com visão) devolve `analise`; a segunda opinião (gerar) devolve `voto`. */
const llmFalso = (analise: unknown, voto: (pedido: string) => string | Error) => {
  const chamadas = { analise: 0, voto: 0, pedidos: [] as string[] };
  const llm: LLM = {
    nome: "claude:claude-haiku-4-5",
    gerarComAnexos: async () => {
      chamadas.analise++;
      anotarUso("[ia] anexos claude-haiku-4-5 entrada=3000 saida=400 ms=900");
      return "```json\n" + JSON.stringify(analise) + "\n```";
    },
    gerar: async (_s, pedido) => {
      chamadas.voto++;
      chamadas.pedidos.push(pedido);
      anotarUso("[ia] gerar claude-haiku-4-5 entrada=700 saida=60 ms=500");
      const r = voto(pedido);
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return { llm, chamadas };
};
const DENTRO = (pedido: string) => JSON.stringify({ votos: [{ id: (JSON.parse(pedido).posts as { id: string }[])[0].id, dentro: true, motivo: "fala de saúde do idoso" }] });
const FORA = (pedido: string) => JSON.stringify({ votos: [{ id: (JSON.parse(pedido).posts as { id: string }[])[0].id, dentro: false, motivo: "autoajuda" }] });

describe("a análise com RADAR_SEGUNDA_OPINIAO=1", () => {
  it("a chave: só com 1", () => {
    expect(segundaOpiniaoLigada({ RADAR_SEGUNDA_OPINIAO: "1" })).toBe(true);
    expect(segundaOpiniaoLigada({ RADAR_SEGUNDA_OPINIAO: "0" })).toBe(false);
    expect(segundaOpiniaoLigada({})).toBe(false);
  });

  it("descarte por tema sem explicação + voto 'dentro': grava como modelo, soma o custo da segunda chamada e não grava campo novo", async () => {
    vi.stubEnv("RADAR_SEGUNDA_OPINIAO", "1");
    const { repo, gravados } = repoFalso([post()]);
    const { llm, chamadas } = llmFalso(RESPOSTA, DENTRO);
    const r = await analisarViraisPendentes({ llm, repositorio: repo, baixar: jpeg });
    expect(r.analisados).toBe(1);
    expect(chamadas.voto).toBe(1);
    expect(gravados[0].campos).toMatchObject({ status: "ok", serve_de_modelo: true, tema_do_nicho: true, motivo_nao_modelo: null });
    expect(Object.keys(gravados[0].campos)).not.toContain("modelo_ia");
    expect(Object.keys(gravados[0].campos)).not.toContain("segunda_opiniao");
    // O custo das duas chamadas (a análise e a segunda opinião) está no que foi gravado e no resultado.
    expect(gravados[0].campos.custo_usd as number).toBeGreaterThan(0.005);
    expect(r.custo_usd).toBeCloseTo(gravados[0].campos.custo_usd as number, 6);
    // O pedido da segunda opinião é do post: nicho, gancho e o que o nicho cobre; não leva o voto de hoje.
    expect(chamadas.pedidos[0]).toContain("Idoso perdeu peso");
    expect(chamadas.pedidos[0]).not.toMatch(/tema_do_nicho|serve_de_modelo/);
  });

  it("voto 'fora': grava como sempre, 'Fora do tema do nicho'", async () => {
    vi.stubEnv("RADAR_SEGUNDA_OPINIAO", "1");
    const { repo, gravados } = repoFalso([post()]);
    const { llm, chamadas } = llmFalso(RESPOSTA, FORA);
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: jpeg });
    expect(chamadas.voto).toBe(1);
    expect(gravados[0].campos).toMatchObject({ serve_de_modelo: false, tema_do_nicho: false, motivo_nao_modelo: "Fora do tema do nicho" });
  });

  it("a segunda chamada que falha ou volta torta não derruba a análise: grava como sempre", async () => {
    vi.stubEnv("RADAR_SEGUNDA_OPINIAO", "1");
    for (const voto of [() => new Error("caiu"), () => "não sei", () => '{"votos": [{"id": "outro", "dentro": true}]}']) {
      const { repo, gravados } = repoFalso([post()]);
      const r = await analisarViraisPendentes({ llm: llmFalso(RESPOSTA, voto).llm, repositorio: repo, baixar: jpeg });
      expect(r).toMatchObject({ analisados: 1, falhas: 0 });
      expect(gravados[0].campos).toMatchObject({ status: "ok", serve_de_modelo: false, motivo_nao_modelo: "Fora do tema do nicho" });
    }
  });

  it("sem a chave, nenhuma segunda chamada: a análise é a de sempre", async () => {
    const { repo, gravados } = repoFalso([post()]);
    const { llm, chamadas } = llmFalso(RESPOSTA, DENTRO);
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: jpeg });
    expect(chamadas.voto).toBe(0);
    expect(gravados[0].campos).toMatchObject({ serve_de_modelo: false, motivo_nao_modelo: "Fora do tema do nicho" });
  });

  it("quem já é modelo, quem foi descartado com motivo e o humor não gastam a segunda chamada", async () => {
    vi.stubEnv("RADAR_SEGUNDA_OPINIAO", "1");
    for (const resposta of [{ ...RESPOSTA, tema_do_nicho: true }, { ...RESPOSTA, motivo_nao_modelo: "política e eleição" }, { ...RESPOSTA, tipo_conteudo: "humor" }]) {
      const { repo } = repoFalso([post()]);
      const { llm, chamadas } = llmFalso(resposta, DENTRO);
      await analisarViraisPendentes({ llm, repositorio: repo, baixar: jpeg });
      expect(chamadas.voto).toBe(0);
    }
  });
});

// ---------- a proposta para as análises já gravadas (scripts/r19-segunda-opiniao.ts) ----------

const guardada = (extra: Partial<LinhaGuardada> = {}): LinhaGuardada => ({
  post_id: "17900000000000001", nicho: "medicina", formato: "carrossel", tipo_conteudo: "educativo",
  texto_gancho: "Idoso perdeu peso. A família acha normal. Ninguém pergunta por quê.", por_que: "Desmonta um comportamento tratado como normal.",
  estrutura: ["Capa", "O risco", "O que fazer"], depende_de: ["nenhum"], gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem",
  desinformacao: false, serve_de_modelo: false, tema_do_nicho: false, motivo_nao_modelo: "Fora do tema do nicho", ...extra,
});

describe("quais análises gravadas entram na proposta", () => {
  it("o descarte só por tema, sem explicação, de post que não é vídeo e de tipo que vira modelo", () => {
    expect(elegivelNaGuardada(guardada(), false)).toBe(true);
  });
  it("ficam de fora: gancho de fé, vídeo, motivo com explicação, tipo que não vira modelo, quem já é modelo", () => {
    expect(elegivelNaGuardada(guardada(), true)).toBe(false);
    expect(elegivelNaGuardada(guardada({ formato: "video" }), false)).toBe(false);
    expect(elegivelNaGuardada(guardada({ motivo_nao_modelo: "Fora do tema do nicho: política" }), false)).toBe(false);
    expect(elegivelNaGuardada(guardada({ tipo_conteudo: "humor" }), false)).toBe(false);
    expect(elegivelNaGuardada(guardada({ serve_de_modelo: true, tema_do_nicho: true, motivo_nao_modelo: null }), false)).toBe(false);
  });
});

describe("a proposta de cada análise gravada", () => {
  it("voto 'dentro' e o resto das regras de acordo: vira modelo, com o antes e o depois", () => {
    const p = propostaDaSegundaOpiniao(guardada(), { dentro: true, motivo: "fala de saúde do idoso" });
    expect(p.de).toEqual({ serve_de_modelo: false, tema_do_nicho: false, motivo_nao_modelo: "Fora do tema do nicho" });
    expect(p.para).toEqual({ serve_de_modelo: true, tema_do_nicho: true, motivo_nao_modelo: null });
    expect(p).toMatchObject({ post_id: "17900000000000001", viraModelo: true });
    // O voto bruto do modelo não está gravado: a proposta diz que assumiu 'serve' e por quê.
    expect(p.hipotese).toMatch(/serve/i);
  });
  it("voto 'dentro', mas o post depende do que o founder não tem: o tema corrige e continua fora, com o motivo da regra", () => {
    const p = propostaDaSegundaOpiniao(guardada({ depende_de: ["celebridade"] }), { dentro: true, motivo: "x" });
    expect(p.viraModelo).toBe(false);
    expect(p.para.tema_do_nicho).toBe(true);
    expect(p.para.serve_de_modelo).toBe(false);
    expect(p.para.motivo_nao_modelo).toBeTruthy();
    expect(p.para.motivo_nao_modelo).not.toBe("Fora do tema do nicho");
  });
  it("desinformação gravada como nula (análise antiga) conta como 'não'", () => {
    expect(propostaDaSegundaOpiniao(guardada({ desinformacao: null }), { dentro: true, motivo: "x" }).viraModelo).toBe(true);
  });
  it("voto 'fora': nada muda", () => {
    const p = propostaDaSegundaOpiniao(guardada(), { dentro: false, motivo: "autoajuda" });
    expect(p.para).toEqual(p.de);
    expect(p.viraModelo).toBe(false);
    expect(camposParaAplicar(p)).toBeNull();
  });
});

describe("o que a aplicação escreve", () => {
  it("só os três campos do tema, e só quando o voto foi 'dentro'", () => {
    const p = propostaDaSegundaOpiniao(guardada(), { dentro: true, motivo: "x" });
    expect(camposParaAplicar(p)).toEqual({ tema_do_nicho: true, serve_de_modelo: true, motivo_nao_modelo: null });
    const q = propostaDaSegundaOpiniao(guardada({ depende_de: ["producao_cara"] }), { dentro: true, motivo: "x" });
    expect(Object.keys(camposParaAplicar(q)!).sort()).toEqual(["motivo_nao_modelo", "serve_de_modelo", "tema_do_nicho"]);
  });
});

describe("o SQL que o Maestro roda (o script nunca escreve no banco: a tabela recusa escrita direta)", () => {
  const dentro = (extra: Partial<LinhaGuardada> = {}) => propostaDaSegundaOpiniao(guardada(extra), { dentro: true, motivo: "x" });
  const fora = (extra: Partial<LinhaGuardada> = {}) => propostaDaSegundaOpiniao(guardada(extra), { dentro: false, motivo: "x" });

  it("um UPDATE por voto 'dentro', só nos três campos, com a trava que não desfaz análise mais nova", () => {
    const sql = sqlDaAplicacao([dentro({ post_id: "111" }), fora({ post_id: "222" }), dentro({ post_id: "333", depende_de: ["celebridade"] })]);
    expect(sql).toMatch(/^-- /);
    expect(sql).toContain("begin;");
    expect(sql).toContain("commit;");
    expect(sql.match(/update public\.nicho_analises/g)).toHaveLength(2);
    expect(sql).toContain("where post_id = '111'");
    expect(sql).not.toContain("'222'");
    // A trava: só mexe em quem ainda está como o script leu.
    expect(sql).toContain("and status = 'ok' and serve_de_modelo = false and motivo_nao_modelo = 'Fora do tema do nicho'");
    expect(sql).toContain("set tema_do_nicho = true, serve_de_modelo = true, motivo_nao_modelo = null");
    // O que continua fora ganha o tema certo e o motivo da regra.
    expect(sql).toMatch(/where post_id = '333'/);
    expect(sql).toMatch(/serve_de_modelo = false, motivo_nao_modelo = '[^']+'/);
  });
  it("o cabeçalho conta quantos viram modelo; aspas no texto são escapadas; nada a aplicar não gera UPDATE", () => {
    const sql = sqlDaAplicacao([dentro({ post_id: "1" }), dentro({ post_id: "2", depende_de: ["producao_cara"] })]);
    expect(sql).toMatch(/Mudam o tema: 2 análises\. Viram modelo: 1\./);
    const p = dentro({ post_id: "x'; drop table nicho_analises; --" });
    expect(sqlDaAplicacao([p])).toContain("'x''; drop table nicho_analises; --'");
    expect(sqlDaAplicacao([fora()])).not.toContain("update public.nicho_analises");
  });
});
