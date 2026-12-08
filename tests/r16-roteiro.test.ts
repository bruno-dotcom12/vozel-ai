// Rodada 16 (Lente): o roteiro que conta até o fim. História mais longa que segura (ganchos ao longo, a causa numa cena
// logo depois da virada, o que fazer sem aula), história verdadeira (de qual item da memória veio), chamada que vende
// ligada à cena (sem captação em nicho com conselho de classe) e a voz falada sem tique de IA.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import type { TipoChamada } from "@/lib/motor/constantes";
import { preferenciasSchema, type RoteiroVideo } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pautaDosRoteiros, pedidoDeRoteirosNovos, pedidoDoResto, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import {
  AVISO_CASO_SEM_ORIGEM,
  chamadaDoRoteiro,
  comMemoriaDoRoteiro,
  comOrigemNoRoteiro,
  relatosDoCadastro,
  REGRAS_CHAMADA_ROTEIRO,
  INSTRUCAO_SEM_CAPTACAO,
  comPapeisDasCenas,
  comPlanoNosRoteiros,
  DURACAO_HISTORIA,
  faixaDoRoteiro,
  MAX_CENAS_HISTORIA,
  MAX_PALAVRAS_CAUSA,
  MAX_PALAVRAS_FALA,
} from "@/lib/motor/roteiro-regras";
import { roteirosLocais } from "@/lib/motor/roteiros-locais";
import { CHAMADAS_SEM_CAPTACAO, fraseDeFolheto, fraseDirectSolta, fraseQueCapta } from "@/lib/motor/chamada-regras";
import { CLASSE_DO_CODIGO } from "@/lib/qualidade/portao";
import { roteiroMotorSchema } from "@/lib/motor/saida";
import { tiquesDoRoteiro } from "@/lib/motor/tiques-roteiro";
import { portaoRoteiro } from "@/lib/qualidade/portao-roteiro";
import { aplicarPortaoRoteiros, SISTEMA_PORTAO_ROTEIRO } from "@/lib/qualidade/portao-roteiro-ia";
import { aplicarPatchRoteiro } from "@/lib/aprendizado/ajuste";
import type { LLM } from "@/lib/llm";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

/** Uma história contada até o fim, com os papéis das cenas marcados (marca e caso fictícios, só para o teste). */
const historia = (): RoteiroVideo => ({
  id: "h-v1",
  titulo: "A diferença de dois dias no caixa",
  rede: "instagram",
  duracao_seg: 65,
  arquetipo: "historia",
  gancho: "Dois dias atrás de 40 reais. E o erro nem era meu.",
  gancho_tela: "Dois dias atrás de 40 reais",
  cenas: [
    { fala: "Eu fechava o caixa da padaria do meu pai toda noite, e naquela semana faltavam 40 reais.", papel: "historia", como_gravar: "Mostre o caderno do caixa aberto." },
    { fala: "Conferi nota por nota com a calculadora, e quanto mais eu conferia, menos fazia sentido.", papel: "historia" },
    { fala: "No segundo dia achei: a maquininha descontava uma taxa que ninguém tinha anotado.", papel: "virada", como_gravar: "Mostre o extrato da maquininha de perto." },
    { fala: "A taxa sai antes do dinheiro cair, então o caderno conta um valor que nunca chega na conta.", papel: "causa" },
    { fala: "Desde então eu anoto o valor que caiu, e não o da venda, numa coluna só para isso.", papel: "o_que_fazer", tela: "Anote o que caiu, não o que vendeu" },
  ],
  chamada_final: "Manda para quem fecha o caixa aí e ainda anota o valor da venda.",
  legenda: "Foram dois dias para achar uma taxa que estava no extrato o tempo todo.",
  origem_tema: "founder",
});

const codigos = (r: RoteiroVideo, ctx = {}) => portaoRoteiro(r, { marca: { nome: "Padaria Teste" }, ...ctx }).map((x) => x.codigo);

describe("história contada até o fim (o portão do roteiro)", () => {
  it("a história com virada, causa logo depois e o que fazer passa nas regras novas", () => {
    expect(codigos(historia()).filter((c) => c.startsWith("historia-") || c.startsWith("causa-") || c.startsWith("chamada-"))).toEqual([]);
  });

  it("virada sem cena de causa reprova pedindo o porquê logo depois da virada", () => {
    const r = historia();
    const sem = { ...r, cenas: r.cenas.filter((c) => c.papel !== "causa") };
    const rep = portaoRoteiro(sem).find((x) => x.codigo === "historia-sem-causa");
    expect(rep?.corrigir).toMatch(/logo depois da virada/);
  });

  it("a causa longe da virada (ou antes dela) reprova", () => {
    const r = historia();
    const [a, b, virada, causa, fazer] = r.cenas;
    expect(codigos({ ...r, cenas: [a, causa, b, virada, fazer] })).toContain("causa-longe-da-virada");
  });

  it("história sem o que fazer depois da causa reprova; com rótulo de aula também", () => {
    const r = historia();
    expect(codigos({ ...r, cenas: r.cenas.slice(0, -1) })).toContain("historia-sem-o-que-fazer");
    const aula = { ...r, cenas: r.cenas.map((c) => (c.papel === "o_que_fazer" ? { ...c, tela: "DICA: anote o que caiu" } : c)) };
    expect(codigos(aula)).toContain("rotulo-de-aula");
    const rotulo = { ...r, cenas: r.cenas.map((c) => (c.papel === "causa" ? { ...c, tela: "A causa: a taxa da maquininha" } : c)) };
    expect(codigos(rotulo)).toContain("rotulo-de-aula");
  });

  it("história sem papéis marcados reprova; outro arquétipo sem papéis não", () => {
    const sem = { ...historia(), cenas: historia().cenas.map((c) => ({ fala: c.fala, ...(c.tela ? { tela: c.tela } : {}) })) };
    expect(codigos(sem)).toContain("historia-sem-causa");
    expect(codigos({ ...sem, arquetipo: "erro_comum" as const })).not.toContain("historia-sem-causa");
  });

  it(`a fala da causa pode ir até ${MAX_PALAVRAS_CAUSA} palavras, começando por uma frase curta; as outras seguem ${MAX_PALAVRAS_FALA}`, () => {
    const r = historia();
    const causa22 = "A taxa sai antes do dinheiro cair. Então o caderno conta um valor de venda que nunca chega inteiro na conta do banco.";
    const comCausa = (fala: string) => ({ ...r, cenas: r.cenas.map((c) => (c.papel === "causa" ? { ...c, fala } : c)) });
    expect(codigos(comCausa(causa22))).not.toContain("fala-longa");
    expect(codigos(comCausa(`${causa22} E ninguém na padaria olhava o extrato da maquininha.`))).toContain("fala-longa");
    const nucleoLongo = "A maquininha da padaria tira uma taxa de cada venda no cartão antes de o dinheiro cair na conta do banco, e o caderno não sabe.";
    expect(codigos(comCausa(nucleoLongo))).toContain("causa-sem-nucleo");
    const outra = { ...r, cenas: r.cenas.map((c, i) => (i === 0 ? { ...c, fala: causa22 } : c)) };
    expect(codigos(outra)).toContain("fala-longa");
  });

  it(`a história pode ter até ${MAX_CENAS_HISTORIA} cenas na saída`, () => {
    const cenas = Array.from({ length: MAX_CENAS_HISTORIA + 1 }, (_, i) => ({ fala: `cena ${i + 1}`, papel: "historia" }));
    const r = roteiroMotorSchema.parse({ gancho: "Dois dias atrás de 40 reais", cenas });
    expect(r.cenas).toHaveLength(MAX_CENAS_HISTORIA);
    const papel = (c: object) => (c as { papel?: string }).papel;
    expect(papel(r.cenas[0])).toBe("historia");
    const ruim = roteiroMotorSchema.parse({ gancho: "g", cenas: [{ fala: "a", papel: "aula" }, { fala: "b" }] });
    expect(papel(ruim.cenas[0])).toBeUndefined();
  });
});

describe("a duração do roteiro de história", () => {
  it("história no padrão ganha a faixa mais longa; o curto escolhido pelo founder fica curto", () => {
    expect(faixaDoRoteiro("padrao", "historia")).toEqual(DURACAO_HISTORIA);
    expect(faixaDoRoteiro(null, "historia")).toEqual(DURACAO_HISTORIA);
    expect(faixaDoRoteiro("padrao", "numero")).toEqual({ min: 45, max: 60 });
    expect(faixaDoRoteiro("curto", "historia")).toEqual({ min: 30, max: 45 });
    // Depois da auditoria de cobertura (Bruno: «aprofundaria mais»), a história sobe até 90 s, o teto da duração calculada.
    expect(DURACAO_HISTORIA.max).toBeLessThanOrEqual(90);
  });
});

describe("a chamada que vende (pelos mecanismos do Ocre)", () => {
  // Auditoria da Fase 2 (M1 e fronteira): uma fonte só (motor/chamada-regras.ts, da Forja) e um código por regra.
  it("o 'me chama no direct' solto reprova (o da r15c inclusive); o direct que diz sobre o quê, não", () => {
    expect(codigos({ ...historia(), chamada_final: "Me chama no direct para a gente conversar." })).toContain("direct-solto");
    expect(codigos({ ...historia(), chamada_final: "Me chama no direct e me conta quanto falta no seu caixa." })).not.toContain("direct-solto");
  });

  it("condição, prazo e adjetivo de venda reprovam a chamada", () => {
    expect(codigos({ ...historia(), chamada_final: "Só hoje, condições especiais para organizar o seu caixa." })).toContain("chamada-folheto");
  });

  it("em nicho com conselho de classe a chamada não capta; sem conselho, a regra não vale", () => {
    const capta = { ...historia(), chamada_final: "Agende uma consulta e eu olho o seu contrato de aluguel." };
    expect(codigos(capta, { conselho: "OAB" })).toContain("chamada-que-capta");
    expect(codigos(capta)).not.toContain("chamada-que-capta");
    expect(codigos({ ...historia(), chamada_final: "Manda para quem vai assinar o contrato do caixa esta semana." }, { conselho: "OAB" })).not.toContain("chamada-que-capta");
  });

  it("M1: o roteiro julga cada frase como a fonte única (as frases da Prisma não captam)", () => {
    const frases = [
      "Salva para mostrar na sua próxima consulta.",
      "Manda para a amiga que tem avaliação amanhã.",
      "Antes de agendar a avaliação no INSS, separe os laudos.",
      "Agende sua consulta pelo link da bio.",
      "Me chama no direct que eu resolvo o seu caso.",
      "Aproveite a condição especial desta semana.",
      "Me chama no direct.",
      "Me chama no direct para a gente conversar.",
    ];
    for (const f of frases) {
      const cods = codigos({ ...historia(), chamada_final: f }, { conselho: "CFO" });
      expect([f, cods.includes("chamada-que-capta")]).toEqual([f, fraseQueCapta(f)]);
      expect([f, cods.includes("chamada-folheto")]).toEqual([f, fraseDeFolheto(f)]);
      expect([f, cods.includes("direct-solto")]).toEqual([f, fraseDirectSolta(f, [f])]);
    }
    expect(codigos({ ...historia(), chamada_final: frases[0] }, { conselho: "CFO" })).not.toContain("chamada-que-capta");
    expect(codigos({ ...historia(), chamada_final: frases[1] }, { conselho: "CFN" })).not.toContain("chamada-que-capta");
  });

  it("auditoria curta (B1, fonte da Forja): as 12 chamadas de captação da Prisma reprovam no vídeo; a orientação geral, não", () => {
    const captam = [
      "Me chama no direct para agendar sua consulta.",
      "Chama no WhatsApp para marcar sua avaliação.",
      "Clica no link da bio e agenda sua avaliação.",
      "Agenda sua consulta pelo link.",
      "Marca sua consulta pelo link da bio.",
      "Quer marcar uma consulta? Me chama no direct.",
      "Me manda seu caso no direct.",
      "Contrata a gente para cuidar disso.",
      "Agende sua consulta no meu consultório.",
      "Agende sua avaliação na nossa clínica.",
      "Fale comigo no direct.",
      "Peça seu orçamento no direct.",
    ];
    const naoCaptam = [
      "Fale com um advogado de confiança antes de assinar.",
      "Fale com um médico de confiança antes de mudar a dose.",
      "Agende uma consulta com um dentista de confiança.",
      "Antes de agendar a avaliação no INSS, separe os laudos.",
      "Salva para mostrar na sua próxima consulta.",
      "Manda para a amiga que tem avaliação amanhã.",
    ];
    const capta = (f: string) => codigos({ ...historia(), chamada_final: f }, { conselho: "OAB" }).includes("chamada-que-capta");
    expect(captam.filter((f) => !capta(f))).toEqual([]);
    expect(naoCaptam.filter(capta)).toEqual([]);
  });

  it("os três códigos antigos do roteiro saíram: um código por regra no portão", () => {
    expect(Object.keys(CLASSE_DO_CODIGO)).not.toEqual(expect.arrayContaining(["chamada-captacao"]));
    expect(Object.keys(CLASSE_DO_CODIGO).filter((c) => ["chamada-captacao", "chamada-de-folheto", "chamada-solta"].includes(c))).toEqual([]);
  });

  it("sem captação, a chamada do vídeo sai de envio, salvar ou entender como funciona, mesmo que o plano peça direct", () => {
    expect(chamadaDoRoteiro({ chamadas: [{ tipo: "direct", quantidade: 3 }, { tipo: "salvar", quantidade: 1 }] }, { semCaptacao: true })).toBe("salvar");
    expect(chamadaDoRoteiro({ chamadas: [{ tipo: "direct", quantidade: 3 }] }, { semCaptacao: true })).toBe("compartilhar");
    expect(chamadaDoRoteiro(null, { semCaptacao: true })).toBe("compartilhar");
    const [r] = comPlanoNosRoteiros<{ sem_captacao?: boolean; chamada?: TipoChamada }>([{ sem_captacao: true }], { chamadas: [{ tipo: "direct", quantidade: 2 }], livres: 0, modo: "recomendado" });
    expect(r.chamada).toBe("compartilhar");
    expect(CHAMADAS_SEM_CAPTACAO.every((t) => chamadaDoRoteiro({ chamadas: [{ tipo: t, quantidade: 1 }] }, { semCaptacao: true }) === t)).toBe(true);
  });

  it("M3: a pauta do vídeo lê o conselho do contexto, a mesma fonte do portão e do estrategista", () => {
    const base = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(base, 2);
    expect(pautaDosRoteiros({ ...base, conselho: "OAB" }, pauta, 1)[0].sem_captacao).toBe(true);
    expect(pautaDosRoteiros({ ...base, nicho: "advocacia", conselho: undefined }, pauta, 1)[0].sem_captacao).toBeUndefined();
  });

  it("auditoria curta: o pedido do vídeo diz o princípio da captação, não palavras soltas, e deixa orientar a procurar um profissional", () => {
    for (const t of [REGRAS_CHAMADA_ROTEIRO, INSTRUCAO_SEM_CAPTACAO]) {
      expect(t).not.toMatch(/consulta|orçamento|avaliação/);
      expect(t).toMatch(/contratar, agendar ou orçar com este profissional/);
      expect(t).toMatch(/levar ao direct o caso de quem assiste/);
      expect(t).toMatch(/procurar um profissional de confiança/);
    }
  });

  it("o pedido do roteiro em nicho com conselho diz para não captar e o que pode", () => {
    const ctx = { ...montarContexto(cora, pref, { redes: ["instagram"] }), conselho: "OAB" };
    const pauta = pautaDoLote(ctx, 2);
    const rs = comPlanoNosRoteiros(pautaDosRoteiros(ctx, pauta, 1), null);
    expect(rs[0].sem_captacao).toBe(true);
    const pedido = pedidoDoRoteiro(pauta, rs, 0);
    expect(pedido).toMatch(/conselho de classe/);
    expect(pedido).toMatch(/entender como funciona/);
  });
});

describe("história verdadeira: de qual item da memória veio o caso", () => {
  const memoria = [
    { id: "m1", texto: "Na padaria do meu pai faltavam 40 reais no caixa e levei dois dias para achar a taxa da maquininha." },
    { id: "m2", texto: "Uma cliente de Campinas trocou o fornecedor de farinha depois de três entregas atrasadas." },
  ];

  // Auditoria da Fase 2 (M4): a origem sai no fim da cadeia dos roteiros (os três caminhos: separado, junto e refeito);
  // no caminho separado, o código só confere memoria_usada contra os itens reservados ao vídeo.
  it("caminho separado: vale o id declarado que foi reservado ao vídeo; sem declaração, o item reservado que o texto conta", () => {
    expect(comMemoriaDoRoteiro({ gancho: "g", cenas: [], memoria_usada: ["m1", "inventado"] }, { memoria }).memoria_usada).toEqual(["m1"]);
    const h = historia();
    expect(comMemoriaDoRoteiro({ gancho: h.gancho, cenas: h.cenas, legenda: h.legenda }, { memoria }).memoria_usada).toEqual(["m1"]);
    expect(comMemoriaDoRoteiro({ gancho: h.gancho, cenas: h.cenas }, { memoria: [memoria[1]] }).memoria_usada).toEqual([]);
  });

  it("fim da cadeia: o trecho é o texto do item, do código; sem declaração, o item que o texto conta", () => {
    const declarado = comOrigemNoRoteiro({ ...historia(), memoria_usada: ["m2", "inventado"] }, memoria);
    expect(declarado.origem_caso).toEqual({ memoria_id: "m2", trecho: memoria[1].texto });
    expect(declarado.memoria_usada).toEqual(["m2"]);
    expect(comOrigemNoRoteiro(historia(), memoria).origem_caso?.memoria_id).toBe("m1");
  });

  it("a origem escrita pelo modelo nunca passa: nem na saída nem no fim da cadeia", () => {
    const lido = roteiroMotorSchema.parse({ gancho: "g", cenas: [{ fala: "a" }, { fala: "b" }], memoria_usada: ["m1"], origem_caso: { memoria_id: "m2", trecho: "inventado" } });
    expect(lido.memoria_usada).toEqual(["m1"]);
    expect((lido as { origem_caso?: unknown }).origem_caso).toBeUndefined();
    const r = comOrigemNoRoteiro({ ...historia(), arquetipo: "numero", cenas: [{ fala: "nada a ver" }], origem_caso: { memoria_id: "m2", trecho: "inventado" } }, memoria);
    expect(r.origem_caso).toBeUndefined();
  });

  it("história sem item da memória vai para revisão (pelo arquétipo ou pela virada marcada), também na conta sem memória", () => {
    const solta = { ...historia(), cenas: historia().cenas.map((c) => ({ ...c, fala: c.fala.replace(/padaria|caixa|reais|maquininha/g, "loja") })), gancho: "Um dia na loja", legenda: "" };
    expect(comOrigemNoRoteiro({ ...solta, precisa_revisao: [] }, [memoria[1]]).precisa_revisao).toContain(AVISO_CASO_SEM_ORIGEM);
    expect(comOrigemNoRoteiro({ ...solta, arquetipo: undefined }, [memoria[1]]).precisa_revisao).toContain(AVISO_CASO_SEM_ORIGEM);
    // Auditoria curta (M2): o founder novo, sem memória, recebe o "confira se aconteceu" como todos.
    expect(comOrigemNoRoteiro(solta, []).precisa_revisao).toContain(AVISO_CASO_SEM_ORIGEM);
    expect(comOrigemNoRoteiro(solta, null).precisa_revisao).toContain(AVISO_CASO_SEM_ORIGEM);
    const semVirada = { ...solta, arquetipo: "numero" as const, cenas: solta.cenas.map(({ papel: _p, ...c }) => (void _p, c)) };
    expect(comOrigemNoRoteiro(semVirada, [memoria[1]]).precisa_revisao ?? []).not.toContain(AVISO_CASO_SEM_ORIGEM);
    expect(AVISO_CASO_SEM_ORIGEM).not.toMatch(/memoria_usada|item|founder|id\b/i);
  });

  it("M2: a história que o founder contou no cadastro (antes de virar memória) tem origem e não ganha aviso", () => {
    const relatos = relatosDoCadastro({ historia: memoria[0].texto, problema_cliente: "O caixa não fecha no fim do mês" });
    expect(relatos.map((x) => x.id)).toEqual(["cadastro:problema_cliente", "cadastro:historia"]);
    const r = comOrigemNoRoteiro(historia(), [], relatos);
    expect(r.origem_caso).toEqual({ memoria_id: "cadastro:historia", trecho: memoria[0].texto });
    expect(r.precisa_revisao ?? []).not.toContain(AVISO_CASO_SEM_ORIGEM);
    // Com o item já na memória (o mesmo texto da resposta, como a extração deixa), a origem é o item: as duas fontes
    // numa lista só se anulavam (palavra que está em mais de um item não conta na busca pelo texto).
    expect(comOrigemNoRoteiro(historia(), memoria, relatos).origem_caso?.memoria_id).toBe("m1");
    expect(comOrigemNoRoteiro({ ...historia(), memoria_usada: ["cadastro:historia"] }, memoria, relatos).origem_caso?.memoria_id).toBe("m1");
    expect(relatosDoCadastro(null)).toEqual([]);
  });

  it("caminho dos roteiros juntos e refeitos: o pedido leva a faixa da história e manda listar memoria_usada", () => {
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 2);
    for (const pedido of [pedidoDoResto(pauta, "roteiros"), pedidoDeRoteirosNovos(pauta, 1, ["um assunto"])]) {
      expect(pedido).toMatch(new RegExp(`história[^\n]*${DURACAO_HISTORIA.min} a ${DURACAO_HISTORIA.max} segundos`));
      expect(pedido).toMatch(/memoria_usada/);
    }
    expect(pedidoDoResto(pauta, "roteiros", "curto")).not.toMatch(new RegExp(`${DURACAO_HISTORIA.min} a ${DURACAO_HISTORIA.max}`));
  });

  it("a seção 12 manda não captar quando o CONTEXTO traz o conselho da profissão (vale nos três caminhos)", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    const s12 = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 12. Roteiros de vídeo"), SISTEMA_MOTOR.indexOf("## Saída (JSON)"));
    expect(s12).toMatch(/"conselho" no CONTEXTO[^\n]*não capta/);
  });

  it("o pedido manda listar o item em memoria_usada (o campo existe no roteiro)", () => {
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 2);
    const rs = pautaDosRoteiros(ctx, pauta, 1).map((r) => ({ ...r, memoria: [{ id: "m9", texto: "um caso" }] }));
    const pedido = pedidoDoRoteiro(pauta, rs, 0);
    expect(pedido).toMatch(/liste em memoria_usada o id/);
    expect(pedido).not.toMatch(/se o campo existir/);
  });
});

describe("a voz falada sem tique de IA", () => {
  it("ponte retórica e frase de efeito de roteiro de IA viram tique da fala", () => {
    const r = { ...historia(), cenas: [...historia().cenas.slice(0, 2), { fala: "E sabe o que é pior? Foi aí que tudo mudou.", papel: "virada" as const }, ...historia().cenas.slice(3)] };
    const t = tiquesDoRoteiro(r);
    expect(t.length).toBeGreaterThan(0);
    expect(t[0].tiques.map((x) => x.aviso).join(" ")).toMatch(/fala de roteiro de IA/);
  });

  it("o roteiro local (sem IA) não usa bordão de criador", () => {
    const rs = roteirosLocais({
      analiseId: "a", posts: [], calendario: [], publico: "Donas de loja", redes: ["instagram"], max: 2,
      conhecimento: { problema_cliente: "O caixa não fecha no fim do mês", objecao_cliente: "Isso é caro?" } as never,
    });
    expect(rs.length).toBeGreaterThan(0);
    expect(rs.flatMap((r) => tiquesDoRoteiro(r)).flatMap((x) => x.tiques).filter((t) => /fala de roteiro de IA/.test(t.aviso))).toEqual([]);
  });

  it("fila de frases curtas com ponto numa fala vira tique; frase corrida não", () => {
    const fila = { ...historia(), cenas: [{ fala: "Dois dias. Nota por nota. Nada batia. Até que achei.", papel: "historia" as const }, ...historia().cenas.slice(1)] };
    expect(tiquesDoRoteiro(fila).some((x) => x.tiques.some((t) => /frases curtas em fila/.test(t.aviso)))).toBe(true);
    expect(tiquesDoRoteiro(historia())).toEqual([]);
  });
});

describe("as regras novas no prompt (princípio, nunca a frase do caso)", () => {
  it("a seção 12 pede ganchos ao longo, a causa logo depois da virada, o que fazer sem aula, a chamada que vende e os papéis das cenas", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    const s12 = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 12. Roteiros de vídeo"), SISTEMA_MOTOR.indexOf("## Saída (JSON)"));
    expect(s12).toMatch(/logo depois da virada/);
    expect(s12).toMatch(/promessa do que vem/);
    expect(s12).toMatch(/nunca rótulo de aula/);
    expect(s12).toMatch(/"papel"/);
    expect(s12).toMatch(/sem condição, prazo nem adjetivo de venda/);
    expect(s12).toMatch(/memoria_usada/);
    expect(s12).not.toMatch(/padaria|maquininha|Conciliaí|R\$ 312/i);
    const saida = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf('"roteiros": [{'));
    expect(saida).toMatch(/"cenas": \[\{"fala": "", "texto_tela": "", "como_gravar": "", "papel": /);
    expect(saida).toMatch(/"memoria_usada": \[\]/);
    // Auditoria da Fase 2 (Baixa): a lista no lugar do valor o modelo copia literal, e o papel some.
    expect(saida).toContain('"cenas": [{"fala": "", "texto_tela": "", "como_gravar": "", "papel": ""}]');
  });
});

// ---------- Consertos da auditoria da Fase 2 (docs/rodada-16/auditoria-fase2.md) ----------

describe("A1: a reescrita do portão do roteiro guarda o papel das cenas", () => {
  const semIa = async (rs: RoteiroVideo[]) => rs.map((r) => ({ post_id: r.id, status: "pulado" as const, problemas: [], ms: 0 }));
  /** O cenário da Prisma: o modelo só conserta a chamada e devolve as cenas no formato antigo, sem papel. */
  const llmQueSoConsertaAChamada = (cenas: (r: RoteiroVideo) => unknown[]): LLM => ({
    nome: "falso",
    gerar: async (_s, prompt) => {
      const r = JSON.parse(prompt.slice(prompt.indexOf("{"))) as RoteiroVideo;
      return JSON.stringify({ roteiros: [{ id: r.id, titulo: r.titulo, gancho: r.gancho, gancho_tela: r.gancho_tela, cenas: cenas(r), chamada_final: "Manda para quem fecha o caixa aí e ainda anota o valor da venda.", legenda: r.legenda }] });
    },
  });
  const capta = { ...historia(), chamada_final: "Me chama no direct para a gente conversar." };

  it("o modelo devolve as cenas sem papel: o papel volta da cena de mesmo lugar e a reescrita de um problema só entra", async () => {
    const llm = llmQueSoConsertaAChamada((r) => r.cenas.map(({ fala, tela, como_gravar }) => ({ fala, tela: tela ?? "", como_gravar: como_gravar ?? "" })));
    const out = await aplicarPortaoRoteiros([capta], llm, { conselho: "OAB" }, { checar: semIa, segundaVolta: false });
    expect(out.reescritosPeloModelo.has(capta.id)).toBe(true);
    expect(out.roteiros[0].chamada_final).toMatch(/^Manda para quem fecha o caixa/);
    expect(out.roteiros[0].cenas.map((c) => c.papel)).toEqual(["historia", "historia", "virada", "causa", "o_que_fazer"]);
    const cods = portaoRoteiro(out.roteiros[0], { conselho: "OAB" }).map((x) => x.codigo);
    expect(cods.filter((c) => c.startsWith("historia-") || c.startsWith("causa-"))).toEqual([]);
  });

  it("o papel que o modelo devolve vale; o papel fora da lista cai na reserva", async () => {
    const llm = llmQueSoConsertaAChamada((r) => r.cenas.map((c, i) => ({ fala: c.fala, papel: i === 0 ? "historia | virada | causa | o_que_fazer" : c.papel })));
    const out = await aplicarPortaoRoteiros([capta], llm, { conselho: "OAB" }, { checar: semIa, segundaVolta: false });
    expect(out.reescritosPeloModelo.has(capta.id)).toBe(true);
    expect(out.roteiros[0].cenas.map((c) => c.papel)).toEqual(["historia", "historia", "virada", "causa", "o_que_fazer"]);
  });

  it("a reescrita que junta duas cenas: o papel vem da cena antiga mais parecida, e a causa não se repete", () => {
    const antigas = historia().cenas;
    const novas = [
      { fala: `${antigas[0].fala} ${antigas[1].fala}` },
      { fala: antigas[2].fala },
      { fala: "A taxa sai antes do dinheiro cair, e o caderno conta um valor que nunca chega." },
      { fala: "Ninguém anota a taxa, então o caderno conta o valor cheio da venda." },
      { fala: antigas[4].fala },
    ];
    expect(comPapeisDasCenas(novas, antigas).map((c) => c.papel)).toEqual(["historia", "virada", "causa", undefined, "o_que_fazer"]);
  });

  it("o formato pedido à reescrita leva o papel, sem a lista literal no lugar do valor", () => {
    expect(SISTEMA_PORTAO_ROTEIRO).toMatch(/"papel":""/);
    expect(SISTEMA_PORTAO_ROTEIRO).toMatch(/mantenha o "papel" de cada cena/i);
  });

  it("o ajuste do founder também guarda o papel", () => {
    const r = historia();
    const novo = aplicarPatchRoteiro(r, { cenas: r.cenas.map((c) => ({ fala: c.fala.replace("40 reais", "quarenta reais"), tela: c.tela })) });
    expect(novo.cenas.map((c) => c.papel)).toEqual(r.cenas.map((c) => c.papel));
  });
});
