// Rodada 15C (Fase 2): perguntas sim/não/não sei, pares nas duas ordens, Bradley-Terry, âncoras e as contas do teste
// congelado (Wilson, isotônica, bootstrap por peça). Tudo puro ou com a chamada ao modelo injetada (sem rede).
import { describe, expect, it } from "vitest";
import { notasDasRespostas, PERGUNTAS, type RespostaModelo } from "@/lib/qualidade/avaliador/perguntas";
import { PESOS } from "@/lib/qualidade/avaliador/tipos";
import { ancorasDaRotacao, ANCORAS } from "@/lib/qualidade/avaliador/ancoras";
import { bradleyTerry, compararPosts, formatoDoPar, type PecaParaComparar } from "@/lib/qualidade/avaliador/pares";
import { bootstrapPorPeca, isotonica, wilson } from "@/lib/qualidade/avaliador/estatistica";
import { checarHistoria, checarImagem, checarVariacao } from "@/lib/qualidade/avaliador/objetivo";
import { pecaEmTexto, rotacaoPadrao } from "@/lib/qualidade/avaliador/subjetivo";
import { variacaoNoLote } from "@/lib/motor/ciclo";
import type { PostGerado, SlidePost } from "@/lib/types";
import type { Arquetipo, EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const post = (slides: SlidePost[], x: Partial<PostGerado> = {}): PostGerado => ({
  id: "t", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: slides[0]?.titulo ?? "", slides,
  legendas: { instagram: "" } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", ...x,
});
const entrada = (x: Partial<EntradaAvaliacao> = {}): EntradaAvaliacao => ({ fontes: [], arquetipos_recentes: [], nicho: "pets", regionalismo: null, objetivo: null, so_codigo: true, ...x });

const todas = (r: RespostaModelo["r"]): RespostaModelo[] => PERGUNTAS.map((p) => ({ id: p.id, r: p.ruim_se_sim ? (r === "sim" ? "nao" : r === "nao" ? "sim" : r) : r, motivo: "" }));

describe("perguntas da constituição v1", () => {
  it("todo critério da régua tem pergunta, os ids não se repetem e nenhuma é do radar", () => {
    for (const c of Object.keys(PESOS)) expect(PERGUNTAS.some((p) => p.criterio === c), c).toBe(true);
    expect(new Set(PERGUNTAS.map((p) => p.id)).size).toBe(PERGUNTAS.length);
    expect(PERGUNTAS.some((p) => /^R\d/.test(p.regra))).toBe(false);
  });

  it("tudo bom dá 10 em cada critério e nenhum portão", () => {
    const { notas, portao } = notasDasRespostas(todas("sim"));
    expect(Object.values(notas).every((n) => n.nota === 10)).toBe(true);
    expect(portao).toEqual([]);
  });

  it("não sei vale meio, e sem resposta conta como não sei", () => {
    expect(notasDasRespostas(todas("nao_sei")).notas.gancho.nota).toBe(5);
    expect(notasDasRespostas([]).notas.historia.nota).toBe(5);
  });

  it("cara de IA tira ponto da voz; o portão voz_ia só abre com V1 e V5 juntos e a frase do post citada (06/10)", () => {
    const texto = "Capa\nA história de uma dona de ótica.\nEla pagava taxa a mais.";
    const com = (v1: "sim" | "nao", v5: "sim" | "nao", m: string) =>
      todas("sim").map((x) => (x.id === "V1" ? { id: "V1", r: v1, motivo: m } : x.id === "V5" ? { id: "V5", r: v5, motivo: m } : x));
    const citado = 'A capa se anuncia: "A história de uma dona de ótica".';
    const r = notasDasRespostas(com("sim", "sim", citado), null, texto);
    expect(r.notas.voz.nota).toBeLessThan(10);
    expect(r.portao).toEqual([{ regra: "voz_ia", motivo: citado }]);
    // Só V1, ou só V5: tira ponto, não abre o portão.
    expect(notasDasRespostas(com("sim", "nao", citado), null, texto).portao).toEqual([]);
    expect(notasDasRespostas(com("nao", "sim", citado), null, texto).portao).toEqual([]);
    // Motivo genérico, sem citação: não abre.
    expect(notasDasRespostas(com("sim", "sim", "O texto tem cara de IA."), null, texto).portao).toEqual([]);
    // Citação que não está no post (paráfrase do modelo): não abre.
    expect(notasDasRespostas(com("sim", "sim", 'Frases como "uma frase que não existe aqui"'), null, texto).portao).toEqual([]);
  });

  it("citação vale entre aspas de qualquer tipo ou entre parênteses, com 3 palavras ou mais, conferida no texto", async () => {
    const { citacoesNoPost } = await import("@/lib/qualidade/avaliador/perguntas");
    const texto = "Cada porta nova embaralha a anterior. Aí três visitas bastam. Cobrar faz parte do serviço.";
    expect(citacoesNoPost("Frases montadas (Cada porta nova embaralha a anterior, Aí três visitas bastam)", texto)).toHaveLength(2);
    expect(citacoesNoPost("como 'Cobrar faz parte do serviço' e «Aí três visitas bastam»", texto)).toHaveLength(2);
    expect(citacoesNoPost('só "Cobrar faz" (duas palavras)', texto)).toEqual([]);
    // Sem o texto da peça (só imagem), basta a citação de 3 palavras ou mais.
    expect(citacoesNoPost('cita "uma frase qualquer aqui"')).toHaveLength(1);
  });

  it("amostra r15c: o falso positivo da fitness (motivo sem citar frase) não abre; os que citam frase do post abrem", async () => {
    const amostra = (await import("@/lib/qualidade/avaliador/__fixtures__/amostra-r15c-voz.json")).default as {
      posts: { nicho: string; id: string; gancho: string | null; slides: { titulo: string; texto: string }[]; legenda: string; portao_gravado: string[] }[];
    };
    const abre: Record<string, boolean> = {};
    for (const p of amostra.posts.filter((x) => x.portao_gravado.length)) {
      const texto = [p.gancho ?? "", ...p.slides.flatMap((s) => [s.titulo, s.texto]), p.legenda].join("\n");
      const m = p.portao_gravado[0];
      const respostas = todas("sim").map((x) => (x.id === "V1" || x.id === "V5" ? { id: x.id, r: "sim" as const, motivo: m } : x));
      abre[`${p.nicho}:${p.id}`] = notasDasRespostas(respostas, null, texto).portao.length > 0;
    }
    expect(Object.keys(abre)).toHaveLength(7);
    for (const [k, v] of Object.entries(abre)) expect(v, k).toBe(!k.startsWith("fitness"));
  });

  it("o motivo do critério vem das respostas ruins", () => {
    const r = todas("sim").map((x) => (x.id === "C1" ? { id: "C1", r: "nao" as const, motivo: "Ninguém pensa em para quem mandar." } : x));
    const { notas } = notasDasRespostas(r);
    // Rodada 16 (texto claro): a K3 (a dor dita por dentro) entrou no critério; uma ruim em quatro dá 7,5.
    expect(notas.compartilhavel.nota).toBeCloseTo(7.5, 1);
    expect(notas.compartilhavel.motivo).toBe("Ninguém pensa em para quem mandar.");
  });
});

describe("âncoras", () => {
  it("os 8 pares da v0, o par 6 x 11 de 05/10 e as 24 referências", () => {
    expect(ANCORAS.pares).toHaveLength(9);
    expect(ANCORAS.pares.some((p) => p.bom.id.endsWith("379401") && p.ruim.id.endsWith("db1374"))).toBe(true);
    expect(ANCORAS.referencias).toHaveLength(24);
  });

  it("cada rotação traz pares diferentes e equilibra quem vence (o bom aparece como A e como B)", () => {
    const r0 = ancorasDaRotacao(0);
    const r1 = ancorasDaRotacao(1);
    expect(r0.pares.map((p) => p.bom.id)).not.toEqual(r1.pares.map((p) => p.bom.id));
    const lados = [0, 1, 2, 3].flatMap((k) => ancorasDaRotacao(k).pares.map((p) => p.bomEm));
    expect(lados.filter((l) => l === "A").length).toBe(lados.filter((l) => l === "B").length);
  });

  it("nunca usa peça excluída (o teste congelado) como âncora", () => {
    const fora = [ANCORAS.referencias[0].id, ANCORAS.pares[0].bom.id];
    for (let k = 0; k < 8; k++) {
      const a = ancorasDaRotacao(k, { excluir: fora });
      expect(a.referencias.some((r) => fora.includes(r.id))).toBe(false);
      expect(a.pares.some((p) => fora.includes(p.bom.id) || fora.includes(p.ruim.id))).toBe(false);
    }
  });
});

describe("pares nas duas ordens", () => {
  const a: PecaParaComparar = { id: "a", formato: "carrossel", texto: "post A" };
  const b: PecaParaComparar = { id: "b", formato: "carrossel", texto: "post B" };

  it("as duas ordens concordam: vence", async () => {
    // O juiz falso escolhe sempre o post A, esteja ele em 1º ou em 2º.
    const chamar = async (primeiro: PecaParaComparar) => ({ escolha: primeiro.id === "a" ? ("1" as const) : ("2" as const), certeza: "alta" as const, motivo: "", dolares: 0.01 });
    const r = await compararPosts(a, b, { chamar });
    expect(r.vencedor).toBe("a");
    expect(r.ordens).toHaveLength(2);
    expect(r.dolares).toBeCloseTo(0.02);
  });

  it("as ordens discordam (viés de posição): empate, que vai para a fila do Bruno", async () => {
    const chamar = async () => ({ escolha: "1" as const, certeza: "media" as const, motivo: "", dolares: 0 });
    expect((await compararPosts(a, b, { chamar })).vencedor).toBe("empate");
  });

  it("versões da mesma vaga (juiz às cegas entre rodadas) podem ter formatos diferentes, com a opção vaga", async () => {
    const chamar = async (primeiro: PecaParaComparar) => ({ escolha: primeiro.id === "a" ? ("1" as const) : ("2" as const), certeza: "alta" as const, motivo: "", dolares: 0 });
    const r = await compararPosts(a, { id: "c", formato: "unico" }, { chamar, vaga: true });
    expect(r.vencedor).toBe("a");
  });

  it("só compara peças do mesmo formato (print e imagem são post único)", async () => {
    const chamar = async () => ({ escolha: "1" as const, certeza: "alta" as const, motivo: "", dolares: 0 });
    await expect(compararPosts(a, { id: "c", formato: "unico" }, { chamar })).rejects.toThrow(/formato/);
    expect(formatoDoPar("print-tweet")).toBe("unico");
    expect(formatoDoPar("imagem")).toBe("unico");
    expect(formatoDoPar("bastidor-founder")).toBe("unico");
    expect(formatoDoPar("carrossel")).toBe("carrossel");
  });
});

describe("Bradley-Terry", () => {
  it("recupera a ordem de quem ganha mais, e empate conta meio", () => {
    const res = [
      { a: "x", b: "y", vencedor: "x" as const },
      { a: "y", b: "z", vencedor: "y" as const },
      { a: "x", b: "z", vencedor: "x" as const },
      { a: "x", b: "y", vencedor: "empate" as const },
    ];
    const f = bradleyTerry(["x", "y", "z"], res);
    expect(f.x).toBeGreaterThan(f.y);
    expect(f.y).toBeGreaterThan(f.z);
  });

  it("peça sem nenhum par fica na média", () => {
    const f = bradleyTerry(["x", "y", "w"], [{ a: "x", b: "y", vencedor: "x" }]);
    expect(f.w).toBeCloseTo(1, 5);
  });
});

describe("contas do teste congelado", () => {
  it("Wilson: 4 de 8 dá de 22% a 78% (a conta do 02-regua)", () => {
    const [lo, hi] = wilson(4, 8);
    expect(lo).toBeCloseTo(0.215, 2);
    expect(hi).toBeCloseTo(0.785, 2);
    expect(wilson(0, 0)).toEqual([0, 1]);
  });

  it("isotônica: ajuste que nunca desce, pela média dos blocos que violam", () => {
    const f = isotonica([1, 2, 3, 4], [1, 3, 2, 4]);
    expect([1, 2, 3, 4].map(f)).toEqual([1, 2.5, 2.5, 4]);
    // Fora da faixa: o valor da ponta; no meio de dois pontos: interpolado.
    expect(f(0)).toBe(1);
    expect(f(10)).toBe(4);
  });

  it("bootstrap por peça: mesma semente, mesmo intervalo; o intervalo contém o ponto", () => {
    const pares = Array.from({ length: 30 }, (_, i) => ({ a: `p${i % 10}`, b: `q${i % 7}`, certo: i % 3 !== 0 }));
    const acerto = (ps: { certo: boolean }[]) => ps.filter((p) => p.certo).length / ps.length;
    const i1 = bootstrapPorPeca(pares, acerto, { reamostras: 300, semente: 7 });
    const i2 = bootstrapPorPeca(pares, acerto, { reamostras: 300, semente: 7 });
    expect(i1).toEqual(i2);
    expect(i1[0]).toBeLessThanOrEqual(acerto(pares));
    expect(i1[1]).toBeGreaterThanOrEqual(acerto(pares));
  });
});

describe("consertos da auditoria da Fase 2 (itens 9 a 11)", () => {
  it("variação: dentro do lote, compara com o post anterior (a rotação pode repetir o último da marca no 3º post)", () => {
    const lote: { arquetipo: Arquetipo }[] = [{ arquetipo: "cena_do_grupo" }, { arquetipo: "erro_comum" }, { arquetipo: "confronto" }, { arquetipo: "cena_do_grupo" }];
    const daMarca: Arquetipo[] = ["confronto"];
    const portoes = lote.map((p, i) => checarVariacao(post([{ titulo: "Capa", texto: "" }], { arquetipo: p.arquetipo }), entrada({ arquetipos_recentes: variacaoNoLote(lote, i, 0, daMarca).recentes })));
    expect(portoes.every((x) => x.length === 0)).toBe(true);
    // O 1º igual ao último da marca e o 2º igual ao 1º abrem o portão.
    const repetido: { arquetipo: Arquetipo }[] = [{ arquetipo: "confronto" }, { arquetipo: "confronto" }];
    expect(repetido.map((p, i) => checarVariacao(post([{ titulo: "Capa", texto: "" }], { arquetipo: p.arquetipo }), entrada({ arquetipos_recentes: variacaoNoLote(repetido, i, 0, daMarca).recentes })).length)).toEqual([1, 1]);
  });

  it("imagem: a lâmina de continuação herda a imagem e não conta contra (nem a favor)", () => {
    const comContinuacao = post([
      { titulo: "Capa", texto: "", cena: "Foto de um labrador" },
      { titulo: "2", texto: "", cena: "Foto do pátio" },
      { titulo: "2", texto: "continuação", continua: true },
      { titulo: "2", texto: "continuação", continua: true },
      { titulo: "Fim", texto: "" },
    ]);
    expect(checarImagem(comContinuacao)).toEqual([]);
    expect(pecaEmTexto(comContinuacao)).toMatch(/\[imagem: a mesma da lâmina 2\]/);
  });

  it("imagem: lâmina do meio sem cena num post de foto é foto gerada pela frase, não 'sem imagem'", () => {
    const p = post([{ titulo: "Capa", texto: "", cena: "Foto" }, { titulo: "Meio", texto: "texto" }, { titulo: "Fim", texto: "Manda" }], { estilo_visual: "foto_ia_realista" });
    const t = pecaEmTexto(p);
    expect(t).toMatch(/2\. Meio[\s\S]*foto gerada pela frase/);
    expect(t).not.toMatch(/2\. Meio[\s\S]*sem imagem \(só texto\)[\s\S]*3\. Fim/);
  });

  it("lista: o mesmo teto do portão e do motor (medidas.ts: lâmina de lista até 25)", () => {
    const vinte = "palavra ".repeat(20).trim();
    const lista = "- um item com algumas palavras aqui\n- outro item com mais palavras ainda aqui\n- terceiro item " + vinte.slice(0, 20);
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "Passo 1", texto: vinte }]))).toEqual([]);
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: lista }]))).toEqual([]);
  });

  it("âncoras girando em produção: a rodada sai do id do post (estável para o mesmo post, varia entre posts)", () => {
    expect(rotacaoPadrao("p-1")).toBe(rotacaoPadrao("p-1"));
    const rodadas = new Set(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map(rotacaoPadrao));
    expect(rodadas.size).toBeGreaterThan(1);
  });
});

describe("formas aprovadas (post.forma): perguntas e tetos pela forma, sem forma tudo como antes", () => {
  it("sem forma, as perguntas são as de sempre", async () => {
    const { perguntasDaForma } = await import("@/lib/qualidade/avaliador/perguntas");
    expect(perguntasDaForma(null)).toEqual(PERGUNTAS);
  });

  it("forma em série: virada e encadeamento perguntam pelo fio da série, e responder sim dá 10 na história", async () => {
    const { perguntasDaForma } = await import("@/lib/qualidade/avaliador/perguntas");
    for (const f of ["cena_do_grupo_meme", "emocao_em_serie", "lista_de_identificacao", "passo_a_passo_com_imagem"] as const) {
      const ps = perguntasDaForma(f);
      const h2 = ps.find((p) => p.id === "H2")!;
      expect(h2.texto, f).not.toEqual(PERGUNTAS.find((p) => p.id === "H2")!.texto);
      expect(h2.texto).not.toMatch(/virada/);
    }
  });

  it("meme e frase sobre foto não perdem por G4 e G5: elas nem entram na conta", async () => {
    const { perguntasDaForma } = await import("@/lib/qualidade/avaliador/perguntas");
    for (const f of ["cena_do_grupo_meme", "frase_sobre_foto"] as const) expect(perguntasDaForma(f).some((p) => p.id === "G4" || p.id === "G5"), f).toBe(false);
    const r = todas("sim").map((x) => (x.id === "G4" || x.id === "G5" ? { ...x, r: "nao" as const } : x));
    expect(notasDasRespostas(r, "cena_do_grupo_meme").notas.gancho.nota).toBe(10);
    expect(notasDasRespostas(r).notas.gancho.nota).toBe(5);
  });

  it("emoção em série: a abertura repetida é a forma, não tique de IA", async () => {
    const { perguntasDaForma } = await import("@/lib/qualidade/avaliador/perguntas");
    expect(perguntasDaForma("emocao_em_serie").find((p) => p.id === "V1")!.texto).toMatch(/abertura/);
  });

  it("o cargo ou o grupo do público conta como elemento concreto nas 7 primeiras", async () => {
    const { temConcretoNoInicio } = await import("@/lib/qualidade/medidas");
    expect(temConcretoNoInicio("ser vet e ouvir isso de novo")).toBe(true);
    expect(temConcretoNoInicio("Todo corretor já viveu essa semana")).toBe(true);
    expect(temConcretoNoInicio("quando a estagiária pergunta de novo")).toBe(true);
    expect(temConcretoNoInicio("Você tá esperando ficar pior para ter permissão?")).toBe(false);
  });

  // Rodada 16, texto claro (Forja): o teto de todos passou a 15 (MAX_PALAVRAS_CORPO_LAMINA), acima dos 14 do meme; o
  // meme segue no teto dele e o post sem forma reprova acima de 15.
  it("teto de palavras do meme pela forma (14); sem forma, o teto de sempre", () => {
    const quatorze = "palavra ".repeat(14).trim();
    const dezesseis = "palavra ".repeat(16).trim();
    const meme = post([{ titulo: "Capa", texto: "" }, { titulo: "", texto: quatorze }], { forma: "cena_do_grupo_meme" } as Partial<PostGerado>);
    expect(checarHistoria(meme)).toEqual([]);
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "", texto: quatorze }]))).toEqual([]);
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "", texto: dezesseis }]))).not.toEqual([]);
  });

  it("a mensagem da peça diz a forma e troca as perguntas para ela", async () => {
    const { blocoDaForma } = await import("@/lib/qualidade/avaliador/subjetivo");
    expect(blocoDaForma(null)).toBe("");
    const b = blocoDaForma("cena_do_grupo_meme");
    expect(b).toMatch(/H2:/);
    expect(b).toMatch(/não responda G4 nem G5|Não responda G4 e G5/i);
  });
});
