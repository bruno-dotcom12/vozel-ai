// Rodada 17 (decisão do Maestro e do Bruno): as reescritas do motor leem as regras ligadas. Na R16, a reescrita sem a regra
// desfez o trabalho de quem escreveu com ela. Cada reescrita que pede texto ao modelo (tiques em trechos e no post inteiro,
// portão dos posts, ciclo, cirurgia, tiques e portão dos roteiros) leva o princípio das regras da sua etapa e do seu
// formato; sem regra aplicável, o pedido é o de hoje, byte a byte.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import type { PostGerado, Rede } from "@/lib/types";
import type { ResultadoChecagem } from "@/lib/qualidade/checagem-ia";
import { corrigirTiques, SISTEMA_TIQUES_TRECHOS } from "@/lib/aprendizado/tiques";
import { reescreverPost } from "@/lib/motor/ciclo";
import { cirurgiaDoPost, reescreverAlvos, type AlvosDaCirurgia } from "@/lib/motor/cirurgia";
import { corrigirTiquesDosRoteiros } from "@/lib/motor/tiques-roteiro";
import { aplicarPortaoComIa } from "@/lib/qualidade/portao-ia";
import { aplicarPortaoRoteiros } from "@/lib/qualidade/portao-roteiro-ia";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { CABECALHO_DA_REESCRITA, CABECALHO_DOS_PRINCIPIOS, linhasDosPrincipiosDaReescrita } from "@/lib/regras-motor/principios";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const P_ESCRITOR = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P_LEGENDA = "A legenda se entende sozinha, sem depender das lâminas para dizer do que o post fala.";
const P_ROTEIRO = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";
const P_ESTRATEGIA = "A escolha do assunto parte de um fato que o founder viveu, e não de uma ideia geral do nicho dele.";

const regra = (principio: string, etapas: Etapa[], extra: Partial<RegraMotor> = {}, formatos: string[] = []) =>
  novaRegra({ estado: "ligada", principio, alcance: { etapas, formatos }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z", ...extra });

describe("linhasDosPrincipiosDaReescrita", () => {
  it("sem regra, sem regra aplicável ou sem regra ligada: nada", () => {
    expect(linhasDosPrincipiosDaReescrita(undefined, "post", ["carrossel"])).toEqual([]);
    expect(linhasDosPrincipiosDaReescrita([], "post", ["carrossel"])).toEqual([]);
    expect(linhasDosPrincipiosDaReescrita([regra(P_ROTEIRO, ["roteiro"]), regra(P_ESTRATEGIA, ["estrategista"])], "post", ["carrossel"])).toEqual([]);
    expect(linhasDosPrincipiosDaReescrita([regra(P_ESCRITOR, ["escritor"], { estado: "desligada" }), regra(P_ESCRITOR, ["escritor"], { estado: "aprovada" })], "post", ["carrossel"])).toEqual([]);
    expect(linhasDosPrincipiosDaReescrita([regra(P_ESCRITOR, ["escritor"], {}, ["print-tweet"])], "post", ["carrossel"])).toEqual([]);
  });

  it("o post leva as regras do escritor e da legenda (sem repetir), cada uma dizendo onde vale; o roteiro, só as do roteiro", () => {
    const regras = [regra(P_ESCRITOR, ["escritor"]), regra(P_LEGENDA, ["legenda"]), regra(P_ROTEIRO, ["roteiro"]), regra(P_ESTRATEGIA, ["estrategista"])];
    const post = linhasDosPrincipiosDaReescrita(regras, "post", ["carrossel"]);
    expect(post[0]).toBe(CABECALHO_DA_REESCRITA);
    expect(post.slice(1)).toEqual([`1. (nas lâminas) ${P_ESCRITOR}`, `2. (na legenda) ${P_LEGENDA}`]);
    expect(linhasDosPrincipiosDaReescrita(regras, "roteiro", ["roteiro"])).toEqual([CABECALHO_DA_REESCRITA, `1. ${P_ROTEIRO}`]);
    const ambas = linhasDosPrincipiosDaReescrita([regra(P_ESCRITOR, ["escritor", "legenda"])], "post", ["carrossel"]);
    expect(ambas.slice(1)).toEqual([`1. ${P_ESCRITOR}`]);
  });

  it("a cirurgia sem legenda não leva a regra que só vale na legenda", () => {
    const regras = [regra(P_ESCRITOR, ["escritor"]), regra(P_LEGENDA, ["legenda"])];
    expect(linhasDosPrincipiosDaReescrita(regras, "post", ["carrossel"], { legenda: false }).slice(1)).toEqual([`1. (nas lâminas) ${P_ESCRITOR}`]);
    expect(linhasDosPrincipiosDaReescrita([regra(P_LEGENDA, ["legenda"])], "post", ["carrossel"], { legenda: false })).toEqual([]);
  });

  it("vários formatos (os trechos de vários posts): a regra entra se serve a algum deles", () => {
    const regras = [regra(P_ESCRITOR, ["escritor"], {}, ["print-tweet"])];
    expect(linhasDosPrincipiosDaReescrita(regras, "post", ["carrossel", "print-tweet"]).slice(1)).toEqual([`1. (nas lâminas) ${P_ESCRITOR}`]);
    expect(linhasDosPrincipiosDaReescrita(regras, "post", ["carrossel"])).toEqual([]);
  });

  it("só o princípio: nunca o porquê, a origem, a pergunta nem o comentário do Bruno; sem travessão; cabeçalho diferente do da escrita", () => {
    const r = regra(P_ESCRITOR, ["escritor"], { comentario_bruno: "COMENTARIO-SECRETO", pergunta: { texto: "PERGUNTA-SECRETA?", criterio: "voz", ruim_se_sim: true } });
    const txt = linhasDosPrincipiosDaReescrita([r], "post", ["carrossel"]).join("\n");
    expect(txt).toContain(P_ESCRITOR);
    expect(txt).not.toMatch(/COMENTARIO-SECRETO|PERGUNTA-SECRETA|a história ficou confusa|amostra-teste/);
    expect(txt).not.toMatch(/—|–/);
    expect(CABECALHO_DA_REESCRITA).not.toBe(CABECALHO_DOS_PRINCIPIOS);
    expect(CABECALHO_DA_REESCRITA).toMatch(/a correção pedida não os desfaz/);
  });
});

// ---------- Os pedidos de cada reescrita ----------

const gravador = (resposta = "{}") => {
  const chamadas: { sistema: string; prompt: string }[] = [];
  const llm: LLM = { nome: "falso", gerar: async (sistema, prompt) => (chamadas.push({ sistema, prompt }), resposta) };
  return { llm, chamadas };
};

const postBase = (gancho = "O Simples sobre o lucro", slide2 = "O Simples incide sobre o faturamento."): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho,
  slides: [{ titulo: gancho, texto: "" }, { titulo: "1. Pague pelo faturamento", texto: slide2 }, { titulo: "2. Guarde as notas", texto: "Anote tudo." }, { titulo: "3. Fale com o contador", texto: "Toda semana. Salve para o fechamento." }],
  legendas: { instagram: `${gancho}.\n\nSalve e use no fechamento do mês.` } as Record<Rede, string>,
  hashtags: [], padrao_inspirador: "", por_que: "",
});
const respostaDoPost = JSON.stringify({ posts: [], gancho: "x", slides: [], legendas: {} });
const sempreLucro = async (posts: PostGerado[]): Promise<ResultadoChecagem[]> =>
  posts.map((p) => ({ post_id: p.id, status: "ok", ms: 1, problemas: /lucro/.test(p.gancho) ? [{ tipo: "fato" as const, gravidade: "bloqueio" as const, onde: "gancho", trecho: "lucro", motivo: "o Simples é sobre o faturamento", corrigir: "troque lucro por faturamento" }] : [] }));

const roteiroBase = (gancho = "Seu ar pinga água? O filtro pede socorro.", fala = "Abri esse filtro ontem, olha a poeira."): RoteiroVideo => ({
  id: "v1", titulo: "Três sinais de filtro sujo", rede: "instagram", duracao_seg: 45,
  gancho, gancho_tela: "Seu ar pinga água?",
  cenas: [
    { fala, tela: "Filtro de 6 meses", como_gravar: "Mostre o filtro sujo em close, na mão." },
    { fala: "Primeiro sinal: cheiro de mofo quando liga.", tela: "1. Cheiro de mofo" },
    { fala: "Segundo: o ar sai fraco mesmo no máximo.", tela: "2. Ar fraco" },
    { fala: "Terceiro: pinga água na parede.", tela: "3. Pinga água" },
  ],
  chamada_final: "Salve e confira o seu antes do verão.",
  legenda: "Quanto tempo faz que você não olha o filtro do ar?\n\nConta aqui embaixo.",
});
const roteiroEnchido = () => roteiroBase("Pois é, todo mês alguém me pergunta isso. Seu ar pinga água?");
const semIa = async (rs: RoteiroVideo[]): Promise<ResultadoChecagem[]> => rs.map((r) => ({ post_id: r.id, status: "pulado", problemas: [], ms: 0 }));

type Regras = readonly RegraMotor[] | undefined;
interface Cenario {
  nome: string;
  /** A regra que serve a esta reescrita. */
  serve: RegraMotor;
  /** Regras que NÃO servem a esta reescrita (outra etapa). */
  naoServem: RegraMotor[];
  /** Roda a reescrita com o gravador e devolve o primeiro pedido ao modelo. */
  rodar: (regras: Regras) => Promise<{ sistema: string; prompt: string }>;
}

const alvos: AlvosDaCirurgia = { laminas: [1], legenda: false, gatilhos: [], motivos: new Map([[1, ["a lâmina repete a anterior"]]]) };
const doPost = [regra(P_ROTEIRO, ["roteiro"]), regra(P_ESTRATEGIA, ["estrategista"])];
const doRoteiro = [regra(P_ESCRITOR, ["escritor"]), regra(P_LEGENDA, ["legenda"]), regra(P_ESTRATEGIA, ["estrategista"])];
const primeiro = async (g: ReturnType<typeof gravador>, tarefa: Promise<unknown>) => {
  await tarefa;
  expect(g.chamadas.length, "a reescrita não chamou o modelo").toBeGreaterThan(0);
  return g.chamadas[0];
};

const CENARIOS: Cenario[] = [
  {
    nome: "tiques em trechos (corrigirTiques, primeira volta)",
    serve: regra(P_ESCRITOR, ["escritor"]), naoServem: doPost,
    rodar: (regras) => { const g = gravador(JSON.stringify({ trechos: [] })); return primeiro(g, corrigirTiques([postBase("Gancho comum", "Não é sorte. É método.")], g.llm, { regras })); },
  },
  {
    nome: "tiques no post inteiro (corrigirTiques com alemDisso)",
    serve: regra(P_ESCRITOR, ["escritor"]), naoServem: doPost,
    rodar: (regras) => { const g = gravador(respostaDoPost); return primeiro(g, corrigirTiques([postBase()], g.llm, { regras, soSaude: true, voltas: 1, alemDisso: () => [{ corrigir: "troque lucro por faturamento", aviso: "fato" }] })); },
  },
  {
    nome: "portão dos posts (aplicarPortaoComIa)",
    serve: regra(P_ESCRITOR, ["escritor"]), naoServem: doPost,
    rodar: (regras) => { const g = gravador(respostaDoPost); return primeiro(g, aplicarPortaoComIa([postBase()], g.llm, {}, { checar: sempreLucro, regras })); },
  },
  {
    nome: "ciclo (reescreverPost)",
    serve: regra(P_ESCRITOR, ["escritor"]), naoServem: doPost,
    rodar: (regras) => { const g = gravador(respostaDoPost); return primeiro(g, reescreverPost(g.llm, postBase(), [{ criterio: "gancho", motivo: "sem virada." }], { regras })); },
  },
  {
    nome: "cirurgia (reescreverAlvos)",
    serve: regra(P_ESCRITOR, ["escritor"]), naoServem: doPost,
    rodar: (regras) => { const g = gravador(JSON.stringify({ laminas: [], legenda: "" })); return primeiro(g, reescreverAlvos(g.llm, postBase(), alvos, { regras })); },
  },
  {
    nome: "tiques dos roteiros (corrigirTiquesDosRoteiros)",
    serve: regra(P_ROTEIRO, ["roteiro"]), naoServem: doRoteiro,
    rodar: (regras) => { const g = gravador(JSON.stringify({ textos: [] })); return primeiro(g, corrigirTiquesDosRoteiros([roteiroBase(undefined, "Abri o filtro. Simples assim.")], g.llm, { regras })); },
  },
  {
    nome: "portão dos roteiros (aplicarPortaoRoteiros)",
    serve: regra(P_ROTEIRO, ["roteiro"]), naoServem: doRoteiro,
    rodar: (regras) => { const g = gravador(JSON.stringify({ roteiros: [] })); return primeiro(g, aplicarPortaoRoteiros([roteiroEnchido()], g.llm, {}, { checar: semIa, regras })); },
  },
];

describe.each(CENARIOS)("a reescrita $nome", (c) => {
  it("com uma regra ligada da etapa, o princípio entra no pedido e o sistema não muda", async () => {
    const base = await c.rodar(undefined);
    const com = await c.rodar([c.serve]);
    expect(com.prompt).toContain(c.serve.principio);
    expect(com.prompt).toContain(CABECALHO_DA_REESCRITA);
    expect(com.prompt.split(c.serve.principio)).toHaveLength(2);
    expect(com.sistema).toBe(base.sistema);
    expect(com.prompt).not.toMatch(/—|–/);
    // O resto do pedido segue igual: tirado o bloco, é o de hoje.
    const bloco = linhasDosPrincipiosDaReescrita([c.serve], c.serve.alcance.etapas.includes("roteiro") ? "roteiro" : "post", [c.serve.alcance.etapas.includes("roteiro") ? "roteiro" : "carrossel"]).join("\n");
    const compacto = (t: string) => t.replace(/\n{2,}/g, "\n").trim();
    expect(compacto(com.prompt.replace(bloco, ""))).toBe(compacto(base.prompt));
  });

  it("sem regra aplicável (omitida, vazia, de outra etapa, desligada ou de outro formato), o pedido é o de hoje, byte a byte", async () => {
    const base = await c.rodar(undefined);
    expect(base.prompt).not.toContain(CABECALHO_DA_REESCRITA);
    expect(base.prompt).not.toContain(CABECALHO_DOS_PRINCIPIOS);
    for (const regras of [[], c.naoServem, [{ ...c.serve, estado: "desligada" as const }], [{ ...c.serve, alcance: { ...c.serve.alcance, formatos: ["print-tweet"] } }]]) {
      expect(await c.rodar(regras)).toEqual(base);
    }
  });
});

describe("os princípios nas reescritas de vários posts", () => {
  it("os trechos de posts de formatos diferentes levam as regras que servem a algum deles, uma vez só", async () => {
    const g = gravador(JSON.stringify({ trechos: [] }));
    const a = postBase("Gancho comum", "Não é sorte. É método.");
    const b = { ...postBase("Outro gancho", "Não é talento. É treino."), id: "p2" };
    await corrigirTiques([a, b], g.llm, { regras: [regra(P_ESCRITOR, ["escritor"])], voltas: 1 });
    expect(g.chamadas).toHaveLength(1);
    expect(g.chamadas[0].sistema).toBe(SISTEMA_TIQUES_TRECHOS);
    expect(g.chamadas[0].prompt.split(P_ESCRITOR)).toHaveLength(2);
  });

  it("no post inteiro, cada post leva o bloco com o formato dele", async () => {
    const g = gravador(respostaDoPost);
    const tweet = { ...postBase(), id: "p2", formato: "print-tweet" as const };
    const regras = [regra(P_ESCRITOR, ["escritor"], {}, ["carrossel"])];
    await corrigirTiques([postBase(), tweet], g.llm, { regras, soSaude: true, voltas: 1, alemDisso: () => [{ corrigir: "troque lucro por faturamento", aviso: "fato" }] });
    const porId = (id: string) => g.chamadas.find((x) => x.prompt.includes(`"id":"${id}"`))!;
    expect(porId("p1").prompt).toContain(P_ESCRITOR);
    expect(porId("p2").prompt).not.toContain(P_ESCRITOR);
  });
});

describe("a cirurgia", () => {
  const r = { nota: 70, criterios: {}, descontos: [], zerado: false, reescrever: [], portao: [], dolares: 0, respostas: [] } as unknown as ResultadoAvaliacao;
  const resposta = JSON.stringify({ laminas: [{ i: 1, titulo: "Pague pelo faturamento", texto: "O Simples incide sobre o faturamento do mês." }], legenda: "" });

  it("cirurgiaDoPost entrega as regras à reescrita das lâminas", async () => {
    const g = gravador(resposta);
    const deps = (regras?: readonly RegraMotor[]) => ({ llm: g.llm, avaliar: async () => r, codigos: () => [{ codigo: "chamada-folheto", corrigir: "troque a chamada", laminas: [1] }], ...(regras ? { regras } : {}) });
    await cirurgiaDoPost(postBase(), r, deps());
    await cirurgiaDoPost(postBase(), r, deps([regra(P_ESCRITOR, ["escritor"])]));
    expect(g.chamadas).toHaveLength(2);
    expect(g.chamadas[0].prompt).not.toContain(CABECALHO_DA_REESCRITA);
    expect(g.chamadas[1].prompt).toContain(P_ESCRITOR);
  });

  it("a regra que só vale na legenda entra quando a legenda é alvo da cirurgia, e só então", async () => {
    const regras = [regra(P_LEGENDA, ["legenda"])];
    const comLegenda = gravador(resposta);
    await reescreverAlvos(comLegenda.llm, postBase(), { ...alvos, legenda: true }, { regras });
    expect(comLegenda.chamadas[0].prompt).toContain(P_LEGENDA);
    const semLegenda = gravador(resposta);
    await reescreverAlvos(semLegenda.llm, postBase(), { ...alvos, legenda: false }, { regras });
    expect(semLegenda.chamadas[0].prompt).not.toContain(P_LEGENDA);
    expect(semLegenda.chamadas[0].prompt).not.toContain(CABECALHO_DA_REESCRITA);
  });
});
