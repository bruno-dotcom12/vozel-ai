import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null,
    salvarAnalise: async () => undefined,
    contarUso: async () => 0,
    registrarUso: async () => undefined,
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

// LLM de mentira com chamada por prefixo: o pedido diz se é o post N ou o resto; o teste escolhe as respostas.
const llm = vi.hoisted(() => ({
  pedidos: [] as string[],
  aquecido: 0,
  unica: [] as string[],
  resposta: (pedido: string): string => pedido,
  comPrefixo: true,
}));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (sistema: string, prompt: string) => {
      // A revisão de português (modelo rápido) não é a chamada única do motor.
      if (sistema.startsWith("Você revisa o português")) return JSON.stringify({ correcoes: [] });
      if (sistema.startsWith("Você corrige frases de roteiros")) return JSON.stringify({ textos: [] });
      // Rodada 10: a reescrita do portão dos roteiros não é a chamada única do lote.
      if (sistema.startsWith("Você revisa roteiros de vídeo curto")) return JSON.stringify({ roteiros: [] });
      llm.unica.push(prompt);
      return llm.resposta(prompt);
    },
    ...(llm.comPrefixo
      ? {
          aquecer: async () => { llm.aquecido++; },
          gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string, op?: { aoTexto?: (d: string) => void }) => {
            llm.pedidos.push(pedido);
            const r = llm.resposta(pedido);
            op?.aoTexto?.(r);
            return r;
          },
        }
      : {}),
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { coordenarAoVivo, gerarLoteParalelo, pautaDoLote, pedidoDoPost, pedidoDoResto } from "@/lib/motor/paralelo";
import { ajustarPost, aplicarPatch } from "@/lib/aprendizado/ajuste";
import { AVISO_REVISAO_TIQUES } from "@/lib/aprendizado/tiques";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { EventoDoMotor } from "@/lib/motor/contrato";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://r2-${++n}.com.br`, dominio: `r2-${n}.com.br` });
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes", "autoridade_founder"], publico_alvo: "Donas de loja de bairro" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [1, 2, 3, 4, 5, 6, 7].map((k) => ({ id: id(k), perfil: k === 2 ? "empresa" : "founder", tipo: "historia", texto: `História número ${k} do founder.`, fonte: "manual", usado_em_posts: 0, similaridade: null })),
  estilo: {},
};

const postJson = (k: number, extra: object = {}) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: `Legenda do post ${k}.\n\n1. Atenda no mesmo dia.\n2. Anote quem indicou.\n3. Agradeça a indicação.`, hashtags: [], origem_tema: "founder", memoria_usada: [id(k)], ...extra,
});
const resto = JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: ["Aviso do resto"] });
/** Resposta padrão: o post N responde o post N; o resto responde o resto. */
const padrao = (pedido: string) => {
  const m = /escreva só o post (\d+)/.exec(pedido);
  // Rodada 8: um vídeo por chamada.
  const v = /escreva só o roteiro do vídeo (\d+)/.exec(pedido);
  if (v) return JSON.stringify({ roteiros: [{ titulo: `Vídeo ${v[1]}`, rede: "instagram", gancho: `Gancho do vídeo ${v[1]}.`, cenas: [{ fala: "Primeira fala do vídeo." }, { fala: "Segunda fala do vídeo." }, { fala: "Terceira fala do vídeo." }], chamada_final: "Me conta nos comentários." }] });
  return m ? JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] }) : resto;
};

beforeEach(() => {
  Object.assign(llm, { pedidos: [], aquecido: 0, unica: [], resposta: padrao, comPrefixo: true });
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("pauta do lote", () => {
  it("reparte os itens da memória sem repetir, alterna trilho no perfil ambos e põe o tema em alta no fim", () => {
    // Rodada 15C (decisão do Bruno): tema em alta só com o pedido da marca (aqui, no objetivo escrito).
    const p = { ...pref, perfil_alvo: "ambos" as const, objetivo_livre: "comentar as tendências do setor", pesquisa_mercado: { mercado: "", concorrentes: [], em_alta: [{ tema: "Pix parcelado", gancho: "", por_que: "", quem: "" }], virais_ao_vivo: [] } };
    const pauta = pautaDoLote(montarContexto(cora, p, { memoria, redes: ["instagram", "linkedin"] }), 3);
    expect(pauta.map((x) => x.trilho)).toEqual(["founder", "empresa", "founder"]);
    expect(pauta.map((x) => x.post_id)).toEqual(["p1", "p2", "p3"]);
    // Rodada 10: a rede sai do leitor, sem rodízio (donas de loja de bairro estão no Instagram).
    expect(pauta.map((x) => x.rede)).toEqual(["instagram", "instagram", "instagram"]);
    const ids = pauta.flatMap((x) => x.memoria.map((m) => m.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(pauta[1].memoria[0].id).toBe(id(2)); // o item da empresa vai para o post da empresa
    expect(pauta.map((x) => x.tema_em_alta)).toEqual([null, null, "Pix parcelado"]);
    // Bastidor é do founder: no trilho da empresa vira estático.
    expect(pauta.every((x) => x.trilho === "founder" || x.formato_preferido !== "bastidor")).toBe(true);
  });

  it("respeita os formatos permitidos, carrossel primeiro", () => {
    const pauta = pautaDoLote(montarContexto(cora, { ...pref, formatos_permitidos: ["citacao", "carrossel"] }, { memoria }), 3);
    expect(pauta.map((x) => x.formato_preferido)).toEqual(["carrossel", "citacao", "carrossel"]);
  });

  it("o pedido de cada post diz o post_id, os itens dele e os dos outros; o do resto amarra o calendário", () => {
    const pauta = pautaDoLote(montarContexto(cora, pref, { memoria }), 3);
    const p2 = pedidoDoPost(pauta, 1);
    expect(p2).toContain('escreva só o post 2, com "post_id": "p2"');
    expect(p2).toContain(pauta[1].memoria[0].id);
    expect(p2).toContain("Os outros posts do lote: post 1");
    expect(pedidoDoResto(pauta)).toContain(`p1 ${pauta[0].rede}, p2 ${pauta[1].rede}, p3 ${pauta[2].rede}`);
    expect(pedidoDoResto(pauta)).toContain("não escreva posts");
    expect(pedidoDoResto(pauta)).toContain("não escreva roteiros");
    expect(pedidoDoResto(pauta, "roteiros")).toContain('{"roteiros":[]}');
  });
});

describe("geração em paralelo", () => {
  const pauta = () => pautaDoLote(montarContexto(cora, pref, { memoria }), 3);
  const falso = (resposta: (pedido: string) => string) => ({
    nome: "falso",
    gerar: vi.fn(),
    aquecer: vi.fn(async () => undefined),
    gerarComPrefixo: vi.fn(async (_s: string, _p: string, pedido: string) => resposta(pedido)),
  }) as unknown as LLM & { aquecer: ReturnType<typeof vi.fn>; gerarComPrefixo: ReturnType<typeof vi.fn> };

  it("aquece o cache uma vez, junta os posts na ordem da pauta com o post_id dela e o resto", async () => {
    const m = falso(padrao);
    const r = await gerarLoteParalelo(m, { sistema: "S", prefixo: "CONTEXTO", pauta: pauta() });
    expect(m.aquecer).toHaveBeenCalledTimes(1);
    // 3 posts, o resto geral e os roteiros.
    expect(m.gerarComPrefixo).toHaveBeenCalledTimes(5);
    const saida = JSON.parse(r.texto);
    expect(saida.posts.map((p: { post_id: string; gancho: string }) => [p.post_id, p.gancho])).toEqual([["p1", "Abertura do post 1"], ["p2", "Abertura do post 2"], ["p3", "Abertura do post 3"]]);
    expect(saida.o_que_aprendi).toBe("Aprendi algo");
    expect(saida.avisos).toEqual(["Aviso do resto"]);
    expect(r).toMatchObject({ postsOk: 3, postsFalhos: 0 });
  });

  it("roteiros saem numa chamada própria e entram na saída junto com o resto geral", async () => {
    const m = falso((pedido) => {
      if (pedido.includes('{"roteiros":[]}')) return JSON.stringify({ roteiros: [{ titulo: "Vídeo" }], avisos: ["ignorado"] });
      if (pedido.includes("não escreva roteiros")) return JSON.stringify({ o_que_aprendi: "Geral", avisos: ["Aviso geral"], roteiros: [{ titulo: "não devia" }] });
      return padrao(pedido);
    });
    const saida = JSON.parse((await gerarLoteParalelo(m, { sistema: "S", prefixo: "C", pauta: pauta() })).texto);
    expect(saida.roteiros).toEqual([{ titulo: "Vídeo" }]);
    expect(saida.o_que_aprendi).toBe("Geral");
    expect(saida.avisos).toEqual(["Aviso geral"]);
  });

  it("post inválido tenta de novo uma vez; falhando de novo, fica de fora; sem nenhum post, erro", async () => {
    let tentativas = 0;
    const m = falso((pedido) => {
      if (pedido.includes("escreva só o post 2")) { tentativas++; return "sem json"; }
      return padrao(pedido);
    });
    const r = await gerarLoteParalelo(m, { sistema: "S", prefixo: "C", pauta: pauta() });
    expect(tentativas).toBe(2);
    expect(r).toMatchObject({ postsOk: 2, postsFalhos: 1 });
    await expect(gerarLoteParalelo(falso(() => "{}"), { sistema: "S", prefixo: "C", pauta: pauta() })).rejects.toThrow(/nenhum post/);
  });

  it("ao vivo: só o menor post pendente aparece como escrevendo; posts passam na ordem em que ficam prontos", () => {
    const eventos: EventoDoMotor[] = [];
    const emitir = coordenarAoVivo((e) => eventos.push(e), 3);
    emitir({ tipo: "escrevendo", indice: 1, gancho: null });
    emitir({ tipo: "escrevendo", indice: 0, gancho: "a" });
    emitir({ tipo: "post", indice: 0, post: {} as PostGerado, previa: true });
    emitir({ tipo: "escrevendo", indice: 2, gancho: null });
    emitir({ tipo: "escrevendo", indice: 1, gancho: "b" });
    expect(eventos.map((e) => `${e.tipo}${"indice" in e ? e.indice : ""}`)).toEqual(["escrevendo0", "post0", "escrevendo1"]);
  });
});

describe("analisar com o motor em paralelo", () => {
  it("usa uma chamada por post, emite cada post ao vivo com o índice certo e marca a memória", async () => {
    const eventos: EventoDoMotor[] = [];
    const marcarUsados = vi.fn(async () => undefined);
    const a = await analisar(marca(), { quantidade: 3, identificadores: [], preferencias: pref, memoria: { buscar: async () => memoria, marcarUsados }, aoVivo: (e) => eventos.push(e) });
    expect(a.origem).toBe("ia");
    expect(llm.aquecido).toBe(1);
    expect(llm.pedidos).toHaveLength(5);
    // Rodada 14: as reescritas de voz (tiques e portão, sempre ligadas) também usam gerar; a chamada única é a da pauta.
    expect(llm.unica.filter((p) => p.startsWith("CONTEXTO:"))).toHaveLength(0);
    expect(a.posts.map((p) => p.gancho)).toEqual(["Abertura do post 1", "Abertura do post 2", "Abertura do post 3"]);
    // Cada post sai na tela já checado, com o id da posição dele na pauta (o mesmo da final); antes, só o evento da capa.
    const aoVivo = eventos.filter((e): e is Extract<EventoDoMotor, { tipo: "post" }> => e.tipo === "post").sort((x, y) => x.indice - y.indice);
    expect(aoVivo.map((e) => [e.indice, e.post.id, e.post.gancho, e.checado])).toEqual([0, 1, 2].map((i) => [i, `${a.id}-p${i + 1}`, `Abertura do post ${i + 1}`, true]));
    const capas = eventos.filter((e): e is Extract<EventoDoMotor, { tipo: "capa" }> => e.tipo === "capa");
    expect(capas.map((e) => e.post.id).sort()).toEqual([1, 2, 3].map((i) => `${a.id}-p${i}`));
    expect(marcarUsados).toHaveBeenCalledWith([id(1), id(2), id(3)]);
    expect(a.o_que_aprendi).toBe("Aprendi algo");
  });

  it("posts prontos saem antes do resto, com o mesmo id e os mesmos posts da final; memória marcada uma vez", async () => {
    const eventos: EventoDoMotor[] = [];
    const marcarUsados = vi.fn(async () => undefined);
    let restoPedido = false;
    llm.resposta = (pedido) => {
      if (pedido.includes("não escreva posts")) restoPedido = true;
      return padrao(pedido);
    };
    const final = await analisar(marca(), {
      quantidade: 3, identificadores: [], preferencias: { ...pref, concorrentes: ["https://outra.com.br"] },
      memoria: { buscar: async () => memoria, marcarUsados },
      aoVivo: (e) => eventos.push(e),
    });
    const prontos = eventos.find((e): e is Extract<EventoDoMotor, { tipo: "posts_prontos" }> => e.tipo === "posts_prontos")!;
    expect(prontos.faltando).toEqual(["calendario", "roteiros", "estrategia", "benchmark"]);
    expect(prontos.analise.posts).toHaveLength(3);
    // Calendário provisório: um slot por post.
    expect(new Set(prontos.analise.calendario.map((c) => c.post_id))).toEqual(new Set(prontos.analise.posts.map((p) => p.id)));
    expect(restoPedido).toBe(true);
    expect(final.id).toBe(prontos.analise.id);
    expect(final.posts).toEqual(prontos.analise.posts);
    expect(final.o_que_aprendi).toBe("Aprendi algo");
    expect(prontos.analise.o_que_aprendi).toBeUndefined();
    expect(marcarUsados).toHaveBeenCalledTimes(1);
  });

  it("roteiro que sai na checagem (vaga) é escrito de novo: a pauta não fica com menos roteiros que o combinado", async () => {
    const roteiro = (gancho: string, fala: string) => ({ roteiro_id: "v", titulo: gancho, rede: "instagram", duracao_seg: 30, gancho, cenas: [{ fala: gancho }, { fala }], chamada_final: "Me conta nos comentários.", legenda: fala, origem_tema: "founder" });
    let pedidosDeNovo = 0;
    llm.resposta = (pedido) => {
      if (pedido.includes("Escreva 1 roteiro")) {
        pedidosDeNovo++;
        return JSON.stringify({ roteiros: [roteiro("Qual vitrine chama mais gente na calçada?", "Mudei a vitrine de lugar e reparei em quem parava.")] });
      }
      // Um vídeo por chamada (Rodada 8): o 2º fala de vaga e sai na checagem.
      if (pedido.includes("escreva só o roteiro do vídeo 1")) return JSON.stringify({ roteiros: [roteiro("O que muda quando a loja abre mais cedo?", "Abri mais cedo por um mês e anotei quem entrava.")] });
      if (pedido.includes("escreva só o roteiro do vídeo 2")) return JSON.stringify({ roteiros: [roteiro("Estou contratando uma pessoa para o balcão.", "A vaga é para quem gosta de atender.")] });
      return padrao(pedido);
    };
    const eventos: EventoDoMotor[] = [];
    const final = await analisar(marca(), { quantidade: 4, identificadores: [], preferencias: pref, aoVivo: (e) => eventos.push(e) });
    expect(pedidosDeNovo).toBe(1);
    expect(final.roteiros).toHaveLength(2);
    expect(final.roteiros!.map((r) => r.gancho)).toEqual(["O que muda quando a loja abre mais cedo?", "Qual vitrine chama mais gente na calçada?"]);
    expect(new Set(final.roteiros!.map((r) => r.id)).size).toBe(2);
    expect(final.avisos.join(" ")).not.toContain("Saiu 1 roteiro");
  });

  it("resto que falha depois dos posts prontos: final só com os posts, sem erro", async () => {
    llm.resposta = (pedido) => (pedido.includes("não escreva posts") ? "sem json" : padrao(pedido));
    const eventos: EventoDoMotor[] = [];
    const final = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref, aoVivo: (e) => eventos.push(e) });
    const prontos = eventos.find((e) => e.tipo === "posts_prontos") as Extract<EventoDoMotor, { tipo: "posts_prontos" }>;
    expect(final.id).toBe(prontos.analise.id);
    expect(final.posts.map((p) => p.gancho)).toEqual(["Abertura do post 1", "Abertura do post 2"]);
  });

  it("paralelo sem post nenhum cai na chamada única; MOTOR_PARALELO=0 desliga", async () => {
    const unica = JSON.stringify({ posts: [postJson(9)], roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
    llm.resposta = (pedido) => (pedido.startsWith("CONTEXTO:") ? unica : "{}");
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.pedidos.length).toBeGreaterThan(0);
    expect(llm.unica.filter((p) => p.startsWith("CONTEXTO:"))).toHaveLength(1);
    expect(a.posts[0].gancho).toBe("Abertura do post 9");

    Object.assign(llm, { pedidos: [], unica: [] });
    vi.stubEnv("MOTOR_PARALELO", "0");
    await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.pedidos).toHaveLength(0);
    expect(llm.unica.filter((p) => p.startsWith("CONTEXTO:"))).toHaveLength(1);
  });
});

describe("ajuste por pedido", () => {
  const post = (): PostGerado => ({
    id: "a-p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho",
    gancho: "Fechei 12 lojas sem anúncio", slides: [{ titulo: "Fechei 12 lojas sem anúncio", texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
    legendas: { instagram: "Fechei 12 lojas. 🚀", linkedin: "Fechei 12 lojas.", x: "", facebook: "" }, hashtags: ["#varejo"], padrao_inspirador: "x", por_que: "",
    destaque: "12 lojas",
  } as PostGerado);
  const modelo = (...respostas: string[]) => {
    let i = 0;
    return { nome: "falso", gerar: vi.fn(async () => respostas[Math.min(i++, respostas.length - 1)]) } as unknown as LLM & { gerar: ReturnType<typeof vi.fn> };
  };

  it("aplica só o patch: legenda por rede, destaque conferido no título novo, hashtag com #", () => {
    const novo = aplicarPatch(post(), { slides: [{ titulo: "Doze lojas sem gastar com anúncio", texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }], legendas: { instagram: "Fechei 12 lojas." }, hashtags: ["lojas"], destaque: "sem gastar com anúncio" });
    expect(novo.legendas).toEqual({ instagram: "Fechei 12 lojas.", linkedin: "Fechei 12 lojas.", x: "", facebook: "" });
    expect(novo.destaque).toBe("sem gastar com anúncio");
    expect(novo.hashtags).toEqual(["#lojas"]);
    expect(novo.gancho).toBe("Fechei 12 lojas sem anúncio");
    // Destaque antigo que não está mais no título sai.
    expect(aplicarPatch(post(), { slides: [{ titulo: "Outro título", texto: "" }] }).destaque).toBeUndefined();
  });

  it("pedido claro: post novo, mudanças e refazer_capa; número inventado vira [PREENCHER]", async () => {
    const m = modelo(JSON.stringify({ status: "ok", patch: { gancho: "Fechei 12 lojas e depois 40", legendas: { instagram: "Fechei 12 lojas." } }, mudancas: ["Gancho novo", "Tirei o emoji"], refazer_capa: false }));
    const r = await ajustarPost(post(), "tira o emoji e muda o gancho", { llm: m, rapido: null });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.post.gancho).toContain("[PREENCHER");
    expect(r.post.gancho).not.toContain("40");
    expect(r.post.legendas.instagram).toBe("Fechei 12 lojas.");
    expect(r.mudancas).toEqual(["Gancho novo", "Tirei o emoji"]);
    expect(r.refazer_capa).toBe(false);
    // Número dito no pedido vale como fonte.
    const m2 = modelo(JSON.stringify({ status: "ok", patch: { gancho: "Fechei 40 lojas sem anúncio" }, mudancas: ["Número atualizado"], refazer_capa: false }));
    const r2 = await ajustarPost(post(), "agora são 40 lojas", { llm: m2, rapido: null });
    expect(r2.status === "ok" && r2.post.gancho).toBe("Fechei 40 lojas sem anúncio");
  });

  it("mudar a imagem pede capa nova; pedido ambíguo vira pergunta; tique que sobra vai para revisão", async () => {
    const capa = await ajustarPost(post(), "troca a imagem por algo mais calmo", { llm: modelo(JSON.stringify({ status: "ok", patch: { direcao_capa: { cena: "A calm empty shop at dawn", estilo: "fotografia" } }, mudancas: ["Imagem nova"], refazer_capa: false })), rapido: null });
    expect(capa.status === "ok" && capa.refazer_capa).toBe(true);
    const pergunta = await ajustarPost(post(), "muda aquilo", { llm: modelo(JSON.stringify({ status: "pergunta", pergunta: "O que você quer mudar: o gancho ou a legenda?" })), rapido: null });
    expect(pergunta).toEqual({ status: "pergunta", pergunta: "O que você quer mudar: o gancho ou a legenda?" });
    const tique = await ajustarPost(post(), "mais forte", { llm: modelo(JSON.stringify({ status: "ok", patch: { gancho: "Indicação não é sorte, é método" }, mudancas: ["Gancho mais forte"], refazer_capa: false })), rapido: null });
    expect(tique.status === "ok" && tique.post.precisa_revisao?.some((x) => x.startsWith(AVISO_REVISAO_TIQUES))).toBe(true);
  });

  it("resposta fora do formato tenta de novo uma vez; falhando de novo, erro", async () => {
    const m = modelo("lixo", JSON.stringify({ status: "ok", patch: { gancho: "Fechei 12 lojas" }, mudancas: ["Curto"], refazer_capa: false }));
    expect((await ajustarPost(post(), "mais curto", { llm: m, rapido: null })).status).toBe("ok");
    expect(m.gerar).toHaveBeenCalledTimes(2);
    await expect(ajustarPost(post(), "mais curto", { llm: modelo("lixo"), rapido: null })).rejects.toThrow(/ajuste sem resposta válida/);
  });
});

describe("pauta antecipada e abort (otimização 2)", () => {
  const aprendizadoFalso = () => ({
    sortearControle: vi.fn(async () => true),
    carregar: vi.fn(async () => ({ regras: [{ perfil: "founder", regra: "Sem gíria" }], exemplos: [], temas_a_evitar: [], assinatura: "a" }) as never),
    registrarLote: vi.fn(async () => undefined),
  });

  it("antecipada: roda igual, mas não conta no uso, não sorteia controle, não registra o lote nem marca a memória", async () => {
    const { store } = await import("@/lib/store");
    const uso = vi.spyOn(store, "registrarUso");
    const aprendizado = aprendizadoFalso();
    const marcarUsados = vi.fn(async () => undefined);
    const a = await analisar(marca(), { quantidade: 3, identificadores: ["ip:1"], preferencias: pref, memoria: { buscar: async () => memoria, marcarUsados }, aprendizado, antecipada: true });
    expect(a.origem).toBe("ia");
    expect(uso).not.toHaveBeenCalled();
    expect(aprendizado.sortearControle).not.toHaveBeenCalled();
    expect(aprendizado.registrarLote).not.toHaveBeenCalled();
    expect(marcarUsados).not.toHaveBeenCalled();
    expect(a.antecipada).toEqual({ regras: 1, exemplos: 0 });
  });

  it("pauta normal: conta no uso, registra o lote e não leva o campo da antecipada", async () => {
    const { store } = await import("@/lib/store");
    const uso = vi.spyOn(store, "registrarUso");
    const aprendizado = aprendizadoFalso();
    const a = await analisar(marca(), { quantidade: 3, identificadores: ["ip:1"], preferencias: pref, aprendizado });
    expect(uso).toHaveBeenCalled();
    expect(aprendizado.registrarLote).toHaveBeenCalledTimes(1);
    expect(a.antecipada).toBeUndefined();
  });

  it("abortada: nada de pauta sem IA, gravação nem registro", async () => {
    const { store } = await import("@/lib/store");
    const salvar = vi.spyOn(store, "salvarAnalise");
    const ctl = new AbortController();
    llm.resposta = () => {
      ctl.abort();
      throw new Error("abortado");
    };
    const aprendizado = aprendizadoFalso();
    await expect(analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref, aprendizado, sinal: ctl.signal })).rejects.toThrow(/abortada/);
    expect(salvar).not.toHaveBeenCalled();
    expect(aprendizado.registrarLote).not.toHaveBeenCalled();
  });
});
