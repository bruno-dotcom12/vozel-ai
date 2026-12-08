// Reunião de sexta (Rodada 8): as três frases e o que espera aprovação, sem IA e sem inventar.
import { describe, expect, it } from "vitest";
import { montarEmpurrao, montarReuniao, semanaDaReuniao, tipoDaReuniao, type EntradaReuniao } from "@/lib/reuniao/sexta";
import { createReuniaoService } from "@/lib/reuniao";
import { montarEmailReuniao } from "@/lib/email/avisos";
import { fraseConfere, redigirReuniao } from "@/lib/reuniao/redacao";
import type { AprendizadosCalculados } from "@/lib/motor/aprendizados";
import type { PostResultado } from "@/lib/resultados/contrato";

const AGORA = new Date("2026-10-02T19:00:00Z"); // sexta, 16h em Brasília

function post(id: string, p: Partial<PostResultado> & { dias?: number; alcance?: number; salvos?: number; envios?: number } = {}): PostResultado {
  const alcance = p.alcance ?? null;
  const salvos = p.salvos ?? null;
  const envios = p.envios ?? null;
  return {
    analise_id: "a1", post_id: id, gancho: `Gancho ${id}.`, formato: "carrossel", padrao_id: null, rede: "instagram",
    publicado_em: new Date(AGORA.getTime() - (p.dias ?? 2) * 86_400_000).toISOString(), link: null, miniatura: null, fonte: "zernio", janela: "7d",
    numeros: { alcance, visualizacoes: null, curtidas: 50, comentarios: 3, salvamentos: salvos, compartilhamentos: envios, seguidores_ganhos: null, cliques_site: null },
    taxa_guardar: alcance && (salvos !== null || envios !== null) ? ((salvos ?? 0) + (envios ?? 0)) / alcance : null,
    sinais: 0,
    ...p,
  };
}

const entrada = (e: Partial<EntradaReuniao>): EntradaReuniao => ({ agora: AGORA, posts: [], sinais: [], aprendizado: null, pendentes: { posts: 0, mensagens: 0 }, ...e });

const grupo = (chave: string, nome: string, media: number, n: number, vs: "acima" | "abaixo" | "na mediana") => ({ chave, nome, n, engajamento_medio_pct: media, vs_mediana: vs, amostra_pequena: n < 3 });

describe("reunião de sexta", () => {
  it("semana sem post: diz que não há número, não inventa motivo, e a próxima pauta segue o contexto", () => {
    const r = montarReuniao(entrada({}));
    expect(r.funcionou).toMatch(/Nenhum post seu foi publicado/);
    expect(r.porque).toMatch(/não dá para dizer/);
    expect(r.muda).toMatch(/Quando os números chegarem/);
    expect(r.aprovar).toEqual([]);
    expect(r.semana).toBe("2026-09-28");
  });

  it("o melhor da semana sai pelo salvar e enviar por alcance, com o número, e post velho não conta", () => {
    const r = montarReuniao(entrada({ posts: [post("p1", { alcance: 1000, salvos: 10, envios: 5 }), post("p2", { alcance: 1000, salvos: 40, envios: 10 }), post("velho", { dias: 20, alcance: 100, salvos: 90 })] }));
    expect(r.funcionou).toBe("“Gancho p2” foi o seu melhor post da semana: 5 salvamentos e envios a cada 100 pessoas que viram.");
    expect(r.numeros).toMatchObject({ publicados: 2, medidos: 2, alcance: 2000, comentarios: 6 });
  });

  it("lead vem antes de qualquer número", () => {
    const r = montarReuniao(entrada({
      posts: [post("p1", { alcance: 1000, salvos: 50 }), post("p2", { alcance: 1000, salvos: 1 })],
      sinais: [{ id: "s", tipo: "lead", texto: null, analise_id: "a1", post_id: "p2", publicacao_id: null, criado_em: AGORA.toISOString() }],
    }));
    expect(r.funcionou).toBe("“Gancho p2” trouxe 1 lead nesta semana.");
    expect(r.numeros.negocio).toBe(1);
  });

  it("o porquê e o que muda vêm do mesmo cálculo do motor, só com diferença clara", () => {
    const aprendizado: AprendizadosCalculados = {
      n_posts: 8, metrica: "salvar_compartilhar", mediana_engajamento_pct: 1.2,
      por_formato: [grupo("carrossel", "Carrossel", 3.4, 4, "acima"), grupo("citacao", "Citação", 0.4, 3, "abaixo")],
      por_origem_tema: [], por_padrao: [], por_rede: [],
    };
    const r = montarReuniao(entrada({ posts: [post("p1", { alcance: 1000, salvos: 30 })], aprendizado }));
    expect(r.porque).toBe("Carrossel é o formato que mais rende para você: 3,4 salvamentos e envios a cada 100 pessoas em 4 posts, contra 1,2 na sua média.");
    expect(r.muda).toBe("Na próxima pauta: mais espaço para carrossel, menos para citação.");
  });

  it("amostra pequena: o porquê diz que é cedo em vez de dar um motivo", () => {
    const aprendizado: AprendizadosCalculados = { n_posts: 2, mediana_engajamento_pct: 1, por_formato: [grupo("carrossel", "Carrossel", 3, 2, "acima")], por_origem_tema: [], por_padrao: [], por_rede: [] };
    const r = montarReuniao(entrada({ posts: [post("p1", { alcance: 1000, salvos: 30 })], aprendizado }));
    expect(r.porque).toMatch(/Ainda é cedo para dizer por quê: com 2 posts medidos/);
  });

  it("vídeo com skip rate bem menor que os outros: o porquê é o começo do vídeo", () => {
    const extras = new Map([
      ["a1|v1", { skip_rate: 0.3, retencao_aprox: 0.5, parcial: true }],
      ["a1|v2", { skip_rate: 0.55, retencao_aprox: 0.3, parcial: false }],
      ["a1|v3", { skip_rate: 0.5, retencao_aprox: 0.3, parcial: false }],
    ]);
    const r = montarReuniao(entrada({ posts: [post("v1", { alcance: 1000, salvos: 20 }), post("v2", { alcance: 1000, salvos: 2, dias: 10 }), post("v3", { alcance: 1000, salvos: 2, dias: 12 })], extras }));
    expect(r.funcionou).toMatch(/leitura de 24 h, ainda pode subir/);
    expect(r.porque).toBe("O começo do vídeo segurou: 30% pularam nos 3 primeiros segundos, contra 53% nos seus outros vídeos.");
    expect(r.parcial).toBe(true);
  });

  it("o que espera aprovação: posts da pauta e respostas da caixa, com plural certo", () => {
    const r = montarReuniao(entrada({ pendentes: { posts: 1, mensagens: 3 } }));
    expect(r.aprovar).toEqual([
      { aba: "pauta", quantos: 1, texto: "1 post da pauta espera o seu sim ou não." },
      { aba: "caixa", quantos: 3, texto: "3 comentários e mensagens esperam a sua resposta." },
    ]);
  });

  it("nenhuma frase com travessão, grátis ou viral", () => {
    const r = montarReuniao(entrada({ posts: [post("p1", { alcance: 1000, salvos: 30 })] }));
    for (const t of [r.funcionou, r.porque, r.muda]) expect(t).not.toMatch(/—|–|grát|gratuit|viral/i);
  });

  it("a semana é a segunda de Brasília", () => {
    expect(semanaDaReuniao(new Date("2026-10-05T02:00:00Z"))).toBe("2026-09-28"); // domingo 23h em Brasília
  });
});

describe("redação da reunião (Haiku com checagem)", () => {
  const base = montarReuniao(entrada({ posts: [post("p1", { alcance: 1000, salvos: 40, envios: 10 }), post("p2", { alcance: 1000, salvos: 10 })] }));
  const llm = (resposta: object | string) => ({ nome: "falso", gerar: async () => (typeof resposta === "string" ? resposta : JSON.stringify(resposta)) });

  it("frase nova com os mesmos números e o mesmo título entra; a que muda número volta para a versão do código", async () => {
    const { reuniao, reescritas } = await redigirReuniao(base, llm({
      funcionou: "O post “Gancho p1” foi o destaque: 5 em cada 100 pessoas que viram salvaram ou mandaram.",
      porque: "Foram 9 posts medidos e deu certo.",
      muda: base.muda,
    }));
    expect(reuniao.funcionou).toBe("O post “Gancho p1” foi o destaque: 5 em cada 100 pessoas que viram salvaram ou mandaram.");
    expect(reuniao.porque).toBe(base.porque);
    expect(reescritas).toBe(2);
  });

  it("título trocado, palavra proibida ou resposta quebrada: fica tudo sem IA", async () => {
    expect((await redigirReuniao(base, llm({ funcionou: "“Outro post” foi o melhor: 5 a cada 100." }))).reuniao.funcionou).toBe(base.funcionou);
    expect(fraseConfere("Rendeu 5 a cada 100.", "Rendeu 5 a cada 100 e vai viralizar.")).toBe(false);
    expect(fraseConfere("Rendeu 5 a cada 100.", "Rendeu 5 a cada 100 — ótimo.")).toBe(false);
    expect(await redigirReuniao(base, llm("sem json"))).toEqual({ reuniao: base, reescritas: 0 });
    expect(await redigirReuniao(base, null)).toEqual({ reuniao: base, reescritas: 0 });
  });

  it("modelo que não responde no prazo não segura a reunião", async () => {
    const lento = { nome: "lento", gerar: () => new Promise<string>(() => {}) };
    expect((await redigirReuniao(base, lento, { prazoMs: 20 })).reescritas).toBe(0);
  });
});

describe("semana sem post: empurrão ou nada (decisão do Bruno, 01/10)", () => {
  it("com post na semana é reunião; sem post e com peça pronta, empurrão; sem nenhum dos dois, nada", () => {
    expect(tipoDaReuniao(entrada({ posts: [post("p1")], pendentes: { posts: 0, mensagens: 0 } }))).toBe("reuniao");
    expect(tipoDaReuniao(entrada({ posts: [post("velho", { dias: 20 })], pendentes: { posts: 5, mensagens: 0 } }))).toBe("empurrao");
    expect(tipoDaReuniao(entrada({ pendentes: { posts: 0, mensagens: 3 } }))).toBe("nada");
  });

  it("o empurrão diz quantas peças estão prontas, sem cobrança, e leva para aprovar", () => {
    const r = montarEmpurrao(entrada({ pendentes: { posts: 5, mensagens: 0 } }))!;
    expect(r.tipo).toBe("empurrao");
    expect(r.funcionou).toBe("5 posts da sua pauta estão prontos, com capa e legenda. Quando der, é só revisar e aprovar: leva poucos minutos.");
    expect(r.funcionou).not.toMatch(/não publicou|nenhum post|deveria|precisa|atrasad/i);
    expect(r.aprovar).toEqual([{ aba: "pauta", quantos: 5, texto: "5 posts prontos esperam o seu sim ou não." }]);
    expect(montarEmpurrao(entrada({ pendentes: { posts: 1, mensagens: 0 } }))!.funcionou).toMatch(/^1 post da sua pauta está pronto/);
    expect(montarEmpurrao(entrada({}))).toBeNull();
  });

  it("e-mail do empurrão: assunto com a contagem, botão para /app e o descadastro da reunião", () => {
    const r = montarEmpurrao(entrada({ pendentes: { posts: 5, mensagens: 0 } }))!;
    const e = montarEmailReuniao(r, { nome: "Ana Souza", marca: "Método Claro", linkResultados: "https://v/r", linkPauta: "https://v/app", linkCaixa: "https://v/c", linkDescadastro: "https://v/d", linkPreferencias: "https://v/p" });
    expect(e.assunto).toBe("Ana, 5 posts prontos para Método Claro");
    expect(e.texto).toContain("Ver os posts prontos: https://v/app");
    expect(e.texto).toContain("Parar de receber este: https://v/d");
    expect(`${e.assunto} ${e.texto}`).not.toMatch(/—|–|grát|viral|não publicou|O que funcionou/i);
  });

  it("serviço: 'nada' não reserva nem envia; empurrão não chama a IA; reunião passa pela redação", async () => {
    const chamadas: string[] = [];
    const servico = (pendentes: { posts: number; mensagens: number }, posts: ReturnType<typeof post>[]) => createReuniaoService({
      disponivel: () => true, contas: async () => ["ws1"], ligada: async () => true,
      dono: async () => ({ userId: "u1", email: "f@x.com" }),
      reservar: async () => (chamadas.push("reservar"), true),
      concluir: async (_ws, _s, r) => void chamadas.push(`concluir:${r.status}:${r.conteudo?.tipo}`),
      entrada: async () => ({ posts, sinais: [], aprendizado: null, pendentes, marca: "Método Claro", nome: "Ana" }),
      redigir: async (r) => (chamadas.push("redigir"), r),
      links: () => ({ linkResultados: "r", linkPauta: "p", linkCaixa: "c", linkDescadastro: "d", linkPreferencias: "pr", cabecalhos: {} }),
      enviar: async (e) => (chamadas.push(`enviar:${e.assunto}`), "id"),
      comoServidor: (_s, fn) => fn(),
      agora: () => AGORA,
    });
    expect(await servico({ posts: 0, mensagens: 2 }, []).processarConta("ws1")).toEqual({ status: "pulado", motivo: "sem post na semana e sem peça pronta" });
    expect(chamadas).toEqual([]);
    expect((await servico({ posts: 3, mensagens: 0 }, []).processarConta("ws1")).status).toBe("enviado");
    expect(chamadas).toEqual(["reservar", "enviar:Ana, 3 posts prontos para Método Claro", "concluir:enviado:empurrao"]);
    chamadas.length = 0;
    expect((await servico({ posts: 0, mensagens: 0 }, [post("p1", { alcance: 100, salvos: 5 })]).processarConta("ws1")).status).toBe("enviado");
    expect(chamadas).toEqual(["reservar", "redigir", "enviar:Ana, a sua semana em 3 frases", "concluir:enviado:reuniao"]);
  });
});
