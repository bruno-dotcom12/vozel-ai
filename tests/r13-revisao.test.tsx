// @vitest-environment jsdom
// Rodada 13, consertos da revisão de código: o @ do viral de origem nunca a um clique, o casamento refaz a distribuição
// do material, Reels de origem lidos do histórico, receita curta, uma lista por lote pelo post marcado, "Por que este
// post" sem repetir o número, réguas numa constante só, molde que preserva a capa, origem só de dado real, consulta
// enxuta, casamento com sinal, cotas próprias e roteiro refeito com o Reels de origem.
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { LLM } from "@/lib/llm";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto, type ContextoMotor } from "@/lib/motor/contexto";
import {
  blocoDaOrigem,
  gerarLoteParalelo,
  idDoRoteiroNovo,
  logSemOrigemDosRoteiros,
  origemDaPauta,
  origensLivres,
  pautaDoLote,
  pautaDosRoteiros,
  pedidoDeRoteirosNovos,
  pedidoDoPost as pedidoDoPostMotor,
} from "@/lib/motor/paralelo";
import { casarViraisComPauta } from "@/lib/motor/casamento";
import { saidaMotorSchema, saidaParaAnaliseIA, type PautaDoPost } from "@/lib/motor/saida";
import { escolherOrigensDeVideo, fontesDeOrigem, viraisParaOLote, viralOrigemDe, type CandidatoOrigem, type ViraisDoLote } from "@/lib/radar/origem";
import * as origemMod from "@/lib/radar/origem";
import { comPorQueEste } from "@/lib/radar/motor";
import { pedidoDoPost as pedidoDosParecidos, urlParecidos } from "@/lib/client/virais";
import { viraisParecidos } from "@/lib/radar/consultas";
import { origemDoPost, PorQueEste } from "@/components/estudio/PorQueEste";
import { createAprendizadoService, viraisDosRoteiros, type AprendizadoRepository } from "@/lib/aprendizado";
import { consertarListasDoLote } from "@/lib/qualidade/portao-consertos";
import { marcarPortao, portao, MAX_PALAVRAS_RODAPE_CAPA } from "@/lib/qualidade/portao";
import { PALAVRAS_RODAPE_CAPA, SALVAR_COM_ITEM } from "@/lib/motor/regua";
import { PALAVRAS_SUB_CAPA, subDaCapa } from "@/lib/render/capa-viral";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { receitaCurta } from "@/lib/motor/laminas";
import { repositorioRadarSupabase } from "@/lib/radar/banco";
import { filtroRadarSchema, type FiltroRadarEntrada } from "@/lib/radar/contrato";
import { checarPost, laminasBatem } from "../scripts/r13-medidas";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { PostGerado } from "@/lib/types";
import { receita, viral } from "./fixtures-r13";

vi.mock("@/lib/radar/miniaturas", () => ({
  urlsDasMiniaturas: vi.fn(async (caminhos: (string | null)[]) => Object.fromEntries(caminhos.filter((c): c is string => !!c).map((c) => [c, `https://assinado.exemplo/${c}?t=1`]))),
}));

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const uid = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [
    { id: uid(1), perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: uid(2), perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
  ] as MemoriaMotor["itens"],
  estilo: {},
};
const cand = (v: ReturnType<typeof viral>, emprestado = false) => ({ viral: v, emprestado }) as unknown as CandidatoOrigem;
const postBase = (extra: Partial<PostGerado> = {}) =>
  ({
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Gancho", slides: [{ titulo: "Gancho", texto: "" }],
    hashtags: [], legendas: { instagram: "", linkedin: "", x: "", facebook: "" }, padrao_inspirador: "carrossel--pergunta", por_que: "", ...extra,
  }) as unknown as PostGerado;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ---------- 1. O @ do viral de origem nunca a um clique ----------

describe("1. o viral de origem fora dos virais parecidos", () => {
  const origem = viralOrigemDe(cand(viral("orig", { multiplo: 7 })));
  const ref = {
    padrao: { id: "carrossel--pergunta", formato: "carrossel", tipo_gancho: "pergunta" },
    exemplos: [{ id: "base-1" }],
    vivos: [{ id: "outro", formato: "carrossel", tipo_gancho: "pergunta", multiplo: 6, publicado_em: null, perfil: { usuario: "x", nome: null } }],
    forca: { comprovado: true, virais_90d: 4, perfis: 3, multiplo_medio: 6, na_base: 0 },
  } as never;

  it("virais_ref não leva o id do viral de origem", () => {
    const r = comPorQueEste(postBase({ viral_origem: origem }), [ref], "fintech");
    expect(r.virais_ref).toEqual(["outro", "base-1"]);
    const so = comPorQueEste(postBase({ viral_origem: origem }), [], "fintech");
    expect(so.virais_ref ?? []).not.toContain("orig");
  });

  it("pauta antiga com o id de origem em virais_ref: o pedido dos parecidos tira e pede para excluir", () => {
    const p = pedidoDosParecidos("fintech", postBase({ viral_origem: origem, virais_ref: ["orig", "outro"] } as never));
    expect(p.ids).toEqual(["outro"]);
    expect(p.excluir).toEqual(["orig"]);
    expect(urlParecidos(p)).toMatch(/[?&]sem=orig(&|$)/);
  });

  it("viraisParecidos nunca devolve o viral excluído, mesmo do mesmo padrão", async () => {
    const antes = await viraisParecidos({ nicho: "fintech", limite: 6 });
    expect(antes.virais.length).toBeGreaterThan(0);
    const alvo = antes.virais[0].id;
    const depois = await viraisParecidos({ nicho: "fintech", ids: [alvo], excluir: [alvo], limite: 6 });
    expect(depois.virais.map((v) => v.id)).not.toContain(alvo);
  });
});

// ---------- 2. O casamento refaz a distribuição do material ----------

describe("2. casamento com o material redistribuído", () => {
  const foto = (k: number) => ({ id: `foto-${k}`, pessoas: "founder", descricao: `Foto ${k} do founder no escritório`, ideia_de_post: "", serve_para: [] });
  const base = montarContexto(cora, pref, { memoria });
  const ctx = { ...base, midias_founder: [foto(1)] } as unknown as ContextoMotor;
  const virais: ViraisDoLote = {
    nicho: "fintech",
    posts: [
      viral("car", { multiplo: 12, layout: "foto-cheia", tipo: "pergunta" }),
      viral("pt", { formato: "print-tweet", multiplo: 30, layout: "print", tipo: "polemica" }),
      viral("cit", { formato: "citacao", multiplo: 3, layout: "so-tipografia", tipo: "contraintuitivo" }),
    ].map((v) => cand(v)),
    videos: [],
  };
  const pauta0 = pautaDoLote(ctx, 2, null, {}, virais);

  it("a vaga que vira print solta a foto; a que vira capa com foto recebe a foto", async () => {
    // Antes do casamento: p1 com o print (sem foto), p2 com o carrossel (com a foto).
    const fixos = pautaDoLote(ctx, 2, null, {}, virais, { origens: [virais.posts[1], virais.posts[0]], memoria: pauta0.map((p) => p.memoria), focos: pauta0.map((p) => p.foco) });
    expect(fixos[0].formato_preferido).toBe("print_de_tweet");
    expect(fixos[0].midia).toBeNull();
    expect(fixos[1].formato_preferido).toBe("carrossel");
    expect(fixos[1].midia?.id).toBe("foto-1");
    expect(fixos[1].sem_foto_real).toBeUndefined();
    // O casamento troca: p1 vira carrossel e p2 vira print.
    const llm = { nome: "f", gerar: async () => JSON.stringify({ escolhas: [{ vaga: "p1", viral_id: "car" }, { vaga: "p2", viral_id: "pt" }] }) } as LLM;
    const r = await casarViraisComPauta(llm, { ctx, pauta: fixos, roteiros: [], virais });
    expect(r.pauta.map((p) => p.formato_preferido)).toEqual(["carrossel", "print_de_tweet"]);
    expect(r.pauta[0].midia?.id).toBe("foto-1");
    expect(r.pauta[0].sem_foto_real).toBeUndefined();
    expect(r.pauta[1].midia).toBeNull();
    expect(r.pauta[1].sem_foto_real).toBe(true);
    // O assunto de cada vaga fica.
    expect(r.pauta.map((p) => p.foco)).toEqual(fixos.map((p) => p.foco));
    expect(r.pauta.map((p) => p.memoria)).toEqual(fixos.map((p) => p.memoria));
  });
});

// ---------- 3. Reels de origem no histórico ----------

describe("3. os Reels de origem das últimas pautas", () => {
  it("lê o viral_origem dos roteiros salvos", () => {
    expect(viraisDosRoteiros([{ viral_origem: { id: "r9" } }, { titulo: "sem" }, null, { viral_origem: { id: "" } }])).toEqual(["r9"]);
    expect(viraisDosRoteiros("x")).toEqual([]);
  });

  it("o motor recebe os Reels em historico_marca.virais_recentes", async () => {
    const scope = { workspaceId: "11111111-1111-4111-8111-111111111111", userId: "22222222-2222-4222-8222-222222222222", accessToken: "t" };
    const deps = { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" as const }), segundoPlano: () => {}, agora: () => new Date("2026-10-02T12:00:00Z") };
    const repo = {
      listarRegras: async () => [],
      resumoDecisoes: async () => ({ total: 0, aprovados: 0, ultima: null }),
      temasRecusados: async () => [],
      pautasRecentes: async () => ({ ganchos: [], memoria: [], posts: [{ gancho: "A", texto: "A", viral_origem_id: "v1" }], virais_roteiros: ["r9", "v1"] }),
      formulasDaSemana: async () => [],
    } as unknown as AprendizadoRepository;
    const a = await createAprendizadoService(repo, deps as never).paraMotor(scope, "tema", { dominio: "m.com.br" });
    expect(a.historico_marca?.virais_recentes).toEqual(["v1", "r9"]);
  });
});

// ---------- 4. Receita curta ----------

describe("4. receita com 1 ou 2 momentos ou lâminas", () => {
  it("receita curta é a de menos de 3", () => {
    expect(receitaCurta(1)).toBe(true);
    expect(receitaCurta(2)).toBe(true);
    expect(receitaCurta(3)).toBe(false);
  });

  it("Reels de origem: prefere receita com 3 momentos ou mais, mesmo com múltiplo menor", () => {
    const curto = cand(viral("r-curto", { formato: "video", multiplo: 40, laminas: 1 }));
    const longo = cand(viral("r-longo", { formato: "video", multiplo: 5, laminas: 4 }));
    expect(escolherOrigensDeVideo([curto, longo], 1, {}).map((c) => c?.viral.id)).toEqual(["r-longo"]);
    expect(escolherOrigensDeVideo([curto, longo], 2, {}).map((c) => c?.viral.id)).toEqual(["r-longo", "r-curto"]);
  });

  it("roteiro de receita curta: só o mecanismo e a abertura; o resto na estrutura normal, sem 'uma cena central'", () => {
    const b = blocoDaOrigem(cand(viral("r1", { formato: "video", laminas: 1 })), "roteiro").join("\n");
    expect(b).not.toMatch(/cena central/);
    expect(b).toContain("Pergunta que o dono não sabe responder");
    expect(b).toMatch(/estrutura normal/);
    expect(b).toMatch(/3 a 6 cenas/);
    expect(b).not.toMatch(/1\. capa: a pergunta que incomoda/);
  });

  it("roteiro de receita com 4 momentos segue os momentos", () => {
    const b = blocoDaOrigem(cand(viral("r2", { formato: "video", laminas: 4 })), "roteiro").join("\n");
    expect(b).toMatch(/1\. capa: a pergunta que incomoda/);
    expect(b).not.toMatch(/estrutura normal/);
  });

  it("carrossel nunca recebe 'uma arte só'; com receita curta, a faixa normal do carrossel", () => {
    const b = blocoDaOrigem(cand(viral("c1", { formato: "carrossel", laminas: 1 })), "post").join("\n");
    expect(b).not.toMatch(/arte só/);
    expect(b).toMatch(/5 a 7 lâminas/);
    // Imagem única de 1 lâmina continua com uma arte só.
    expect(blocoDaOrigem(cand(viral("i1", { formato: "imagem-unica", laminas: 1 })), "post").join("\n")).toMatch(/arte só/);
  });

  it("o portão e a auditoria não cobram a sequência de uma receita curta", () => {
    const r = receita({ laminas: 2 });
    const slides = Array.from({ length: 6 }, (_, k) => ({ titulo: `Lâmina ${k + 1}`, texto: "" }));
    const p = postBase({ slides, viral_origem: viralOrigemDe(cand(viral("c2", { laminas: 2 }))) });
    expect(portao(p, { receitaDe: () => r }).map((x) => x.codigo)).not.toContain("esqueleto-diferente");
    const linha = checarPost(p, { id: "c2", nicho: "fintech", formato: "carrossel", modelo: true, receita: r, texto_gancho: "x" }, { molde: "so-tipografia", foto: false, rosto: false });
    expect(linha.laminas_bate).toBeNull();
    expect(laminasBatem(6, 6)).toBe(true);
  });
});

// ---------- 5. Uma lista por lote, pelo post marcado ----------

describe("5. a lista fica no post marcado com pode_lista", () => {
  const comLista = (id: string, extra: Partial<PostGerado> = {}) =>
    postBase({ id, legendas: { instagram: "Abertura.\n1. Primeiro item\n2. Segundo item\n3. Terceiro item\nFim.", linkedin: "", x: "", facebook: "" }, ...extra });

  it("a pauta leva pode_lista ao post gerado", () => {
    const c = cand(viral("orig"));
    const pautaPorPostId = new Map<string, PautaDoPost>([["p1", { rede: "instagram", origem: origemDaPauta(c), pode_lista: true }], ["p2", { rede: "instagram" }]]);
    const post = (id: string) => ({ post_id: id, rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "G?", slides_ou_arte: [{ titulo: "G?", texto: "" }, { titulo: "A", texto: "" }], legenda: "L." });
    const r = saidaParaAnaliseIA(saidaMotorSchema.parse({ posts: [post("p1"), post("p2")] }), { brand: cora, palpite: "fintech", quantidade: 2, redes: ["instagram"], pautaPorPostId });
    expect(r.extrasPosts[0].pode_lista).toBe(true);
    expect(r.extrasPosts[1].pode_lista).toBeUndefined();
  });

  it("o conserto e a marcação mantêm a lista do post marcado, não a do primeiro", () => {
    const posts = [comLista("a"), comLista("b", { pode_lista: true } as never), comLista("c")];
    const consertados = consertarListasDoLote(posts);
    expect(consertados[1]).toBe(posts[1]);
    expect(consertados[0].legendas.instagram).not.toMatch(/^1\./m);
    expect(consertados[2].legendas.instagram).not.toMatch(/^1\./m);
    // Pauta de verificação da R13: a lista repetida é régua interna; quem conta é o log.
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    marcarPortao(posts);
    const linhas = log.mock.calls.flat().join("\n");
    log.mockRestore();
    const contou = (id: string) => new RegExp(`interno: ${id} .*lista_repetida_no_lote_apos_reescrita`).test(linhas);
    expect(["a", "b", "c"].map(contou)).toEqual([true, false, true]);
  });

  it("sem post marcado com lista, fica a do primeiro (como antes)", () => {
    const posts = [comLista("a"), comLista("b")];
    expect(consertarListasDoLote(posts)[0]).toBe(posts[0]);
  });
});

// ---------- 6. "Por que este post" sem repetir ----------

describe("6. Por que este post: o número uma vez, a nota de emprestado uma vez", () => {
  const o = (emprestado: boolean, motivo?: string) => ({ ...viralOrigemDe(cand(viral("orig", { multiplo: 7, dias: 12 }), emprestado)), ...(motivo ? { motivo } : {}) });

  it("comPorQueEste não repete a prova nem a nota do viral de origem (a origem mostra)", () => {
    const r = comPorQueEste(postBase({ viral_origem: o(true), por_que_este: { frase: "Abre com a pergunta que o seu cliente evita." } }), [], "fintech");
    expect(r.por_que_este?.prova).toBeUndefined();
    expect(r.por_que_este?.nota_prova).toBeUndefined();
  });

  it("frase de reserva sem motivo: 'no seu nicho' só quando não é emprestado", () => {
    const proprio = comPorQueEste(postBase({ viral_origem: o(false) }), [], "fintech").por_que_este!.frase;
    const emprestado = comPorQueEste(postBase({ viral_origem: o(true) }), [], "fintech").por_que_este!.frase;
    expect(proprio).toMatch(/no seu nicho/);
    expect(emprestado).toMatch(/num negócio parecido com o seu/);
    expect(emprestado).not.toMatch(/no seu nicho/);
  });

  // Pauta de verificação da R13: o motivo do casamento é insumo; o founder lê o porquê escrito com o post final.
  it("com motivo, a origem mostra só o número do código", () => {
    const r = origemDoPost(postBase({ viral_origem: o(false, "Abre com a pergunta que o seu cliente não sabe responder.") }))!;
    expect(r.frase).not.toContain("Abre com a pergunta que o seu cliente não sabe responder.");
    expect(r.frase).toContain("7x o normal do perfil");
  });

  it("pauta antiga (prova e nota guardadas) com viral emprestado: o número e a nota aparecem uma vez", () => {
    const post = postBase({
      viral_origem: o(true),
      por_que_este: { frase: "Abre com a pergunta.", prova: "Um post assim, de um nicho vizinho com o mesmo público, teve 7x o normal do perfil, há 12 dias.", nota_prova: origemMod.NOTA_EMPRESTADO },
    });
    const { container } = render(<PorQueEste post={post} nicho="fintech" />);
    const texto = container.textContent ?? "";
    expect(texto.match(/7x/g)).toHaveLength(1);
    expect(texto.match(/nicho (vizinho|parecido)/g)?.length ?? 0).toBeLessThanOrEqual(2);
    expect(texto).not.toContain(origemMod.NOTA_EMPRESTADO);
    expect(texto.match(/poucos exemplos/g)).toHaveLength(1);
  });

  it("o casamento descarta motivo com número (o número é do código) e 'seu nicho' em viral emprestado", async () => {
    const ctx = montarContexto(cora, pref, { memoria });
    const virais: ViraisDoLote = { nicho: "fintech", posts: [cand(viral("a1", { multiplo: 9 })), cand(viral("e1", { multiplo: 8, nicho: "contabilidade" }), true)], videos: [] };
    const pauta = pautaDoLote(ctx, 2, null, {}, virais);
    const llm = {
      nome: "f",
      gerar: async () =>
        JSON.stringify({ escolhas: [{ vaga: "p1", viral_id: "a1", motivo: "Segue um formato que teve 9x o normal: abre com uma pergunta." }, { vaga: "p2", viral_id: "e1", motivo: "Funciona muito no seu nicho com a conta do mês." }] }),
    } as LLM;
    const r = await casarViraisComPauta(llm, { ctx, pauta, roteiros: [], virais });
    expect(r.pauta[0].origem?.viral.id).toBe("a1");
    expect(r.pauta[0].origem?.motivo).toBeUndefined();
    expect(r.pauta[1].origem?.viral.id).toBe("e1");
    expect(r.pauta[1].origem?.motivo).toBeUndefined();
  });
});

// ---------- 7 e 8. Réguas numa constante só ----------

describe("7 e 8. réguas numa constante só", () => {
  it("o texto pequeno da capa tem uma régua só, de 10 palavras", () => {
    expect(PALAVRAS_RODAPE_CAPA).toBe(10);
    expect(PALAVRAS_SUB_CAPA).toBe(PALAVRAS_RODAPE_CAPA);
    expect(MAX_PALAVRAS_RODAPE_CAPA).toBe(PALAVRAS_RODAPE_CAPA);
    expect(SISTEMA_MOTOR).toContain(`até ${PALAVRAS_RODAPE_CAPA} palavras (ninguém lê o rodapé)`);
    const onze = "um dois três quatro cinco seis sete oito nove dez onze";
    expect(subDaCapa(onze)).toBe("");
    expect(subDaCapa("um dois três quatro cinco seis sete oito nove dez")).toBe("um dois três quatro cinco seis sete oito nove dez");
    const p = postBase({ slides: [{ titulo: "Gancho", texto: onze }, { titulo: "x", texto: "" }] });
    expect(portao(p).map((r) => r.codigo)).toContain("capa-rodape-longo");
  });

  it("os gatilhos que pedem item vêm de um módulo só", () => {
    expect(origemMod.SALVAR_COM_ITEM).toBe(SALVAR_COM_ITEM);
    expect([...SALVAR_COM_ITEM]).toEqual(["checklist", "passo_a_passo", "referencia", "modelo_para_copiar"]);
  });
});

// ---------- 9. O molde que preserva a capa do viral ----------

describe("9. viral de imagem única com o molde indicado", () => {
  const ctx = montarContexto(cora, pref, { memoria });
  const unica = (layout: "so-tipografia" | "print" | "numero-gigante") => cand(viral(`u-${layout}`, { formato: "imagem-unica", layout, laminas: 1 }));

  it("o pedido indica o template que segue a capa do viral", () => {
    for (const [layout, tpl] of [["so-tipografia", "citacao"], ["print", "print-x"], ["numero-gigante", "dado-impacto"]] as const) {
      const pauta = pautaDoLote(ctx, 1, null, {}, { nicho: "fintech", posts: [unica(layout)], videos: [] });
      expect(pedidoDoPostMotor(pauta, 0)).toContain(`template ${tpl}`);
    }
  });

  it("o modelo escolheu um template sem a capa do viral: a saída volta para o indicado", () => {
    const c = unica("so-tipografia");
    const pautaPorPostId = new Map<string, PautaDoPost>([["p1", { rede: "instagram", origem: origemDaPauta(c) }]]);
    const post = { post_id: "p1", rede: "instagram", formato: "estatico", template: "lista", gancho: "G?", slides_ou_arte: [{ titulo: "G?", texto: "A frase." }], legenda: "L." };
    const r = saidaParaAnaliseIA(saidaMotorSchema.parse({ posts: [post] }), { brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId });
    expect(r.analise.posts[0].template).toBe("citacao");
    expect(r.extrasPosts[0].viral_origem?.id).toBe(c.viral.id);
  });

  it("a auditoria conta a capa do viral perdida como falha", () => {
    const vo = viralOrigemDe(unica("so-tipografia"));
    const p = postBase({ formato: "lista", template: "lista", formato_motor: "estatico", viral_origem: vo } as never);
    const l = checarPost(p, { id: vo.id, nicho: "fintech", formato: "imagem-unica", modelo: true, receita: receita({ laminas: 1 }), texto_gancho: "x" }, { molde: null, foto: false, rosto: false });
    expect(l.capa_perdida).toBe(true);
    expect(l.molde_bate).toBe(false);
  });
});

// ---------- 10 e 11. Origem só de dado real, consulta enxuta ----------

describe("10 e 11. a consulta dos virais de origem", () => {
  it("fora de teste, só a Meta serve de origem", () => {
    expect(fontesDeOrigem({ NODE_ENV: "production" })).toEqual(["meta-business-discovery"]);
    expect(fontesDeOrigem({ NODE_ENV: "development" })).toEqual(["meta-business-discovery"]);
    expect(fontesDeOrigem({ NODE_ENV: "test" })).toContain("simulada");
  });

  it("pede só virais e a leitura enxuta", async () => {
    const filtros: FiltroRadarEntrada[] = [];
    await viraisParaOLote("fintech", { buscar: async (f) => (filtros.push(f), []) });
    expect(filtros.length).toBeGreaterThan(0);
    for (const f of filtros) expect(f.so_virais).toBe(true);
  });

  it("a leitura enxuta não traz a análise inteira", async () => {
    let selecionado = "";
    const cadeia: Record<string, unknown> = {};
    for (const m of ["eq", "in", "gte", "or", "order", "neq"]) cadeia[m] = () => cadeia;
    cadeia.limit = async () => ({ data: [], error: null });
    const cliente = { from: () => ({ select: (s: string) => ((selecionado = s), cadeia) }) };
    const repo = repositorioRadarSupabase(() => cliente as never);
    await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }), Date.now(), { enxuto: true });
    expect(selecionado).not.toContain("nicho_analises(*)");
    expect(selecionado).toMatch(/nicho_analises\([^)]*receita[^)]*\)/);
    expect(selecionado).not.toMatch(/evidencia/);
    await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }), Date.now());
    expect(selecionado).toContain("nicho_analises(*)");
  });
});

// ---------- 12. Casamento com o sinal e em paralelo com o aquecimento ----------

describe("12. casamento com o sinal; aquecimento em paralelo", () => {
  const ctx = montarContexto(cora, pref, { memoria });
  const virais: ViraisDoLote = { nicho: "fintech", posts: [cand(viral("a1")), cand(viral("a2", { multiplo: 3 }))], videos: [] };
  const pauta = pautaDoLote(ctx, 2, null, {}, virais);

  it("pessoa saiu antes: nada é chamado", async () => {
    const gerar = vi.fn(async () => "{}");
    const c = new AbortController();
    c.abort();
    const r = await casarViraisComPauta({ nome: "f", gerar } as LLM, { ctx, pauta, roteiros: [], virais, sinal: c.signal });
    expect(gerar).not.toHaveBeenCalled();
    expect(r.pauta).toBe(pauta);
    expect(r.pela_ia).toBe(0);
  });

  it("pessoa saiu no meio: o casamento para sem esperar o prazo", async () => {
    const c = new AbortController();
    const inicio = Date.now();
    const pendente = casarViraisComPauta({ nome: "f", gerar: () => new Promise<string>(() => {}) } as LLM, { ctx, pauta, roteiros: [], virais, sinal: c.signal, prazoMs: 5000 });
    setTimeout(() => c.abort(), 10);
    const r = await pendente;
    expect(Date.now() - inicio).toBeLessThan(1000);
    expect(r.pela_ia).toBe(0);
  });

  it("aquecimento já disparado: o lote não aquece de novo", async () => {
    const aquecer = vi.fn(async () => {});
    const post = { post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "G", slides_ou_arte: [{ titulo: "G", texto: "" }], legenda: "L." };
    const llm = { nome: "f", gerar: async () => "", aquecer, gerarComPrefixo: async () => JSON.stringify({ posts: [post], avisos: [] }) } as unknown as LLM;
    const p1 = pautaDoLote(ctx, 1);
    let aquecido = false;
    await gerarLoteParalelo(llm, { sistema: "s", prefixo: "p", pauta: p1, roteiros: [], aquecido: Promise.resolve().then(() => void (aquecido = true)) });
    expect(aquecer).not.toHaveBeenCalled();
    expect(aquecido).toBe(true);
    await gerarLoteParalelo(llm, { sistema: "s", prefixo: "p", pauta: p1, roteiros: [] });
    expect(aquecer).toHaveBeenCalledTimes(1);
  });
});

// ---------- 13. Cotas das rotas públicas ----------

describe("13. cotas", () => {
  it("cores do feed: limite por IP", async () => {
    vi.stubEnv("LIMITE_CORES_FEED_POR_IP", "1");
    vi.doMock("@/lib/brand/instagram", () => ({ usuarioDoInstagram: (s: string) => s.replace(/^@/, ""), lerPerfilInstagram: async () => ({ posts: [] }) }));
    vi.resetModules();
    const { POST } = await import("@/app/api/brand/cores-feed/route");
    const pedir = () => POST(new Request("http://x/api/brand/cores-feed", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "9.9.9.9" }, body: JSON.stringify({ instagram: "@perfil" }) }));
    expect((await pedir()).status).toBe(200);
    expect((await pedir()).status).toBe(429);
    vi.doUnmock("@/lib/brand/instagram");
  });

  it("miniatura com cota própria: os parecidos esgotados não travam a miniatura", async () => {
    vi.stubEnv("LIMITE_VIRAIS_POR_IP", "1");
    vi.resetModules();
    const { reservarConsultaVirais } = await import("@/lib/radar/limite");
    expect(reservarConsultaVirais("8.8.8.8")).toBe(true);
    expect(reservarConsultaVirais("8.8.8.8")).toBe(false);
    const { GET } = await import("@/app/api/virais/miniatura/route");
    const r = await GET(new Request("http://x/api/virais/miniatura?caminho=fintech%2Fabc.webp", { headers: { "x-real-ip": "8.8.8.8" } }));
    expect(r.status).toBe(307);
  });
});

// ---------- 14. Roteiro refeito com o Reels de origem ----------

describe("14. roteiro refeito e caminhos sem origem", () => {
  const ctx = montarContexto(cora, pref, { memoria });
  const r1 = cand(viral("r1", { formato: "video", laminas: 4 }));
  const r2 = cand(viral("r2", { formato: "video", laminas: 4, multiplo: 3 }));
  const pauta = pautaDoLote(ctx, 2);
  const roteiros = pautaDosRoteiros(ctx, pauta, 2, [r1, r2]);

  it("as origens que nenhum roteiro atual usa ficam livres para o refeito", () => {
    expect(origensLivres(roteiros, ["r1"]).map((c) => c.viral.id)).toEqual(["r2"]);
    expect(origensLivres(roteiros, ["r1", "r2"])).toEqual([]);
  });

  it("o pedido do roteiro refeito leva o Reels de origem", () => {
    const pedido = pedidoDeRoteirosNovos(pauta, 1, ["gancho"], null, [r2]);
    expect(pedido).toContain("VIRAL DE ORIGEM (Reels)");
    expect(pedido).toContain(idDoRoteiroNovo(0));
    expect(pedidoDeRoteirosNovos(pauta, 1, ["gancho"], null)).not.toContain("VIRAL DE ORIGEM");
  });

  it("roteiro sem Reels de origem vai para o log da auditoria", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(logSemOrigemDosRoteiros([{ viral_origem: viralOrigemDe(r1) }, {}], "roteiros de novo")).toBe(1);
    expect(info.mock.calls.flat().join("\n")).toMatch(/sem_viral_origem: 1 de 2 roteiros sem Reels de origem \(roteiros de novo\)/);
    expect(logSemOrigemDosRoteiros([{ viral_origem: viralOrigemDe(r1) }], "x")).toBe(0);
  });
});
