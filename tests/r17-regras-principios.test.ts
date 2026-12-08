import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { DEMOS } from "@/lib/engine/demo";
import { montarContexto } from "@/lib/motor/contexto";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { MOTOR_DO_FORMATO } from "@/lib/motor/mapa";
import { gerarLoteParalelo, pautaDoLote, pautaDosRoteiros, pedidoDeRoteirosNovos, pedidoDoPost, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import { pedidoDoEstrategista } from "@/lib/motor/estrategista";
import {
  CABECALHO_DOS_PRINCIPIOS,
  FORMATOS_DO_ALCANCE,
  formatoDaRegra,
  linhasDosPrincipiosDaPeca,
  secaoDosPrincipiosDoLote,
} from "@/lib/regras-motor/principios";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
const pauta = pautaDoLote(ctx, 2);
const roteiros = pautaDosRoteiros(ctx, pauta, 1);

const P1 = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P2 = "Cada lâmina continua a anterior, com o sujeito retomado, como quem conta a um amigo.";
const P3 = "A legenda repete só a chamada final e conta o resto com palavras novas, sem copiar as lâminas.";
const P4 = "A fala do vídeo entra no assunto na primeira frase e não promete o que não vai mostrar.";
const P5 = "A escolha do assunto parte de um fato vivido pelo founder, não de uma ideia geral do nicho.";

function ligada(principio: string, etapas: Etapa[], formatos: string[] = [], extra: Partial<RegraMotor> = {}): RegraMotor {
  return novaRegra({
    estado: "ligada",
    principio,
    alcance: { etapas, formatos },
    proposta: propostaExemplo({ principio, alcance: { etapas, formatos } }),
    decidida_em: "2026-10-07T10:00:00.000Z",
    ligada_em: "2026-10-07T11:00:00.000Z",
    ...extra,
  });
}

describe("o bloco de princípios aprovados (puro)", () => {
  it("sem regra, não traz nada", () => {
    expect(linhasDosPrincipiosDaPeca(undefined, "post", "carrossel")).toEqual([]);
    expect(linhasDosPrincipiosDaPeca([], "post", "carrossel")).toEqual([]);
    expect(secaoDosPrincipiosDoLote([], ["carrossel"])).toEqual([]);
  });

  it("só as ligadas entram", () => {
    const outras = (["proposta", "recusada", "aprovada", "reprovada_na_prova", "desligada"] as const).map((estado) => novaRegra({ estado, principio: `${P1} (${estado})`, decidida_em: estado === "proposta" ? null : "2026-10-07T10:00:00.000Z" }));
    const linhas = linhasDosPrincipiosDaPeca([...outras, ligada(P2, ["escritor"])], "post", "carrossel");
    expect(linhas.join("\n")).toContain(P2);
    expect(linhas.join("\n")).not.toContain(P1);
  });

  it("só a etapa e o formato certos", () => {
    const regras = [ligada(P1, ["escritor"], ["carrossel"]), ligada(P2, ["escritor"], ["roteiro"]), ligada(P3, ["legenda"]), ligada(P4, ["roteiro"]), ligada(P5, ["estrategista"])];
    const post = linhasDosPrincipiosDaPeca(regras, "post", "carrossel").join("\n");
    expect(post).toContain(P1);
    expect(post).toContain(P3);
    for (const fora of [P2, P4, P5]) expect(post).not.toContain(fora);
    const imagem = linhasDosPrincipiosDaPeca(regras, "post", "imagem-unica").join("\n");
    expect(imagem).not.toContain(P1);
    expect(imagem).toContain(P3);
    const roteiro = linhasDosPrincipiosDaPeca(regras, "roteiro", "roteiro").join("\n");
    expect(roteiro).toContain(P4);
    for (const fora of [P1, P2, P3, P5]) expect(roteiro).not.toContain(fora);
  });

  it("diz onde vale quando a regra é só das lâminas ou só da legenda", () => {
    const texto = linhasDosPrincipiosDaPeca([ligada(P1, ["escritor"]), ligada(P3, ["legenda"]), ligada(P2, ["escritor", "legenda"])], "post", "carrossel").join("\n");
    expect(texto).toContain(`(nas lâminas) ${P1}`);
    expect(texto).toContain(`(na legenda) ${P3}`);
    expect(texto).toContain(`. ${P2}`);
    expect(texto).not.toContain(`) ${P2}`);
  });

  it("leva só o princípio: nunca o porquê, a origem, a pergunta nem o comentário do Bruno", () => {
    const regra = ligada(P1, ["escritor"], [], {
      pergunta: { texto: "Pergunta nova do avaliador que não vai ao prompt?", criterio: "historia", ruim_se_sim: false },
      comentario_bruno: "COMENTARIO-SECRETO-DO-BRUNO",
      origem: [{ nota_id: "n", post_id: "p", frase: "FRASE-DA-NOTA-QUE-NAO-VAI", amostra: "a", nicho: "pets", termos: ["TERMO-DO-CASO"] }],
      proposta: propostaExemplo({ por_que: "POR-QUE-SO-PARA-O-BRUNO", principio: P1, alcance: { etapas: ["escritor"], formatos: [] } }),
    });
    const texto = linhasDosPrincipiosDaPeca([regra], "post", "carrossel").join("\n");
    expect(texto).toContain(P1);
    for (const secreto of ["POR-QUE-SO-PARA-O-BRUNO", "COMENTARIO-SECRETO-DO-BRUNO", "FRASE-DA-NOTA-QUE-NAO-VAI", "TERMO-DO-CASO", "Pergunta nova do avaliador"]) expect(texto).not.toContain(secreto);
  });

  it("usa o princípio vigente (o que o Bruno editou), não o da proposta", () => {
    const regra = ligada(P2, ["escritor"], [], { proposta: propostaExemplo({ principio: P1 }) });
    const texto = linhasDosPrincipiosDaPeca([regra], "post", "carrossel").join("\n");
    expect(texto).toContain(P2);
    expect(texto).not.toContain(P1);
  });

  it("a ordem é a da ligação (a mais antiga primeiro), sem repetir a regra que serve a duas etapas", () => {
    const nova = ligada(P2, ["escritor", "legenda"], [], { ligada_em: "2026-10-09T10:00:00.000Z" });
    const velha = ligada(P1, ["escritor"], [], { ligada_em: "2026-10-07T10:00:00.000Z" });
    const texto = linhasDosPrincipiosDaPeca([nova, velha], "post", "carrossel").join("\n");
    expect(texto.indexOf(P1)).toBeLessThan(texto.indexOf(P2));
    expect(texto.split(P2)).toHaveLength(2);
  });

  it("a seção do estrategista leva as regras da etapa que servem a algum formato do lote", () => {
    const regras = [ligada(P5, ["estrategista"]), ligada(P1, ["escritor"]), ligada(P2, ["estrategista"], ["roteiro"]), ligada(P3, ["estrategista"], ["citacao"])];
    const sem = secaoDosPrincipiosDoLote(regras, ["carrossel", "imagem-unica"]).join("\n");
    expect(sem).toContain(P5);
    for (const fora of [P1, P2, P3]) expect(sem).not.toContain(fora);
    const com = secaoDosPrincipiosDoLote(regras, ["carrossel", "roteiro"]).join("\n");
    expect(com).toContain(P2);
  });

  it("traduz o formato da peça do motor para o nome que a regra usa", () => {
    expect(formatoDaRegra("estatico")).toBe("imagem-unica");
    expect(formatoDaRegra("print_de_tweet")).toBe("print-tweet");
    expect(formatoDaRegra("fio")).toBe("carrossel");
    expect(formatoDaRegra("roteiro")).toBe("roteiro");
    // todo formato do app tem nome de regra, e o alcance aceita todos eles mais o roteiro
    for (const f of Object.keys(MOTOR_DO_FORMATO)) expect(FORMATOS_DO_ALCANCE).toContain(f);
    expect(FORMATOS_DO_ALCANCE).toContain("roteiro");
  });
});

describe("o bloco nos pedidos do motor", () => {
  const regraPost = ligada(P1, ["escritor"]);
  const regraRoteiro = ligada(P4, ["roteiro"]);

  it("sem regra o pedido do post é o de hoje, byte a byte", () => {
    const hoje = pedidoDoPost(pauta, 0);
    expect(pedidoDoPost(pauta, 0, {})).toBe(hoje);
    expect(pedidoDoPost(pauta, 0, { regras: [] })).toBe(hoje);
    expect(pedidoDoPost(pauta, 0, { regras: [ligada(P4, ["roteiro"]), ligada(P5, ["estrategista"]), novaRegra()] })).toBe(hoje);
    expect(hoje).not.toContain(CABECALHO_DOS_PRINCIPIOS);
  });

  it("com regra, o pedido do post leva o princípio uma vez e o resto não muda", () => {
    const hoje = pedidoDoPost(pauta, 0);
    const com = pedidoDoPost(pauta, 0, { regras: [regraPost, regraRoteiro] });
    expect(com.split(P1)).toHaveLength(2);
    expect(com).not.toContain(P4);
    expect(com).toContain(CABECALHO_DOS_PRINCIPIOS);
    const bloco = linhasDosPrincipiosDaPeca([regraPost], "post", formatoDaRegra(pauta[0].fio ? "fio" : pauta[0].formato_preferido));
    expect(com.replace(`${bloco.join("\n")}\n`, "")).toBe(hoje);
  });

  it("o princípio entra antes do fecho do pedido (o JSON de saída continua por último)", () => {
    const linhas = pedidoDoPost(pauta, 0, { regras: [regraPost] }).split("\n");
    expect(linhas[linhas.length - 1]).toMatch(/^Devolva só este JSON/);
    expect(linhas.findIndex((l) => l.includes(P1))).toBeLessThan(linhas.length - 1);
  });

  it("o pedido do roteiro leva só as regras do roteiro; sem elas é o de hoje", () => {
    const hoje = pedidoDoRoteiro(pauta, roteiros, 0);
    expect(pedidoDoRoteiro(pauta, roteiros, 0, null, { regras: [regraPost] })).toBe(hoje);
    const com = pedidoDoRoteiro(pauta, roteiros, 0, null, { regras: [regraPost, regraRoteiro] });
    expect(com).toContain(P4);
    expect(com).not.toContain(P1);
    const bloco = linhasDosPrincipiosDaPeca([regraRoteiro], "roteiro", "roteiro");
    expect(com.replace(`${bloco.join("\n")}\n`, "")).toBe(hoje);
  });

  it("o roteiro refeito também leva as regras do roteiro", () => {
    const hoje = pedidoDeRoteirosNovos(pauta, 1, ["algo"]);
    expect(pedidoDeRoteirosNovos(pauta, 1, ["algo"], null, [], { usadas: [], livres: [] }, { regras: [regraPost] })).toBe(hoje);
    expect(pedidoDeRoteirosNovos(pauta, 1, ["algo"], null, [], { usadas: [], livres: [] }, { regras: [regraRoteiro] })).toContain(P4);
  });

  it("o pedido do estrategista leva a seção só com as regras da etapa; sem elas é o de hoje", () => {
    const entrada = { ctx, pauta, candidatos: [], servem: [], concorrentes: [] };
    const hoje = pedidoDoEstrategista(entrada);
    expect(pedidoDoEstrategista({ ...entrada, regras: [regraPost, regraRoteiro] })).toBe(hoje);
    const regraEstrategia = ligada(P5, ["estrategista"]);
    const com = pedidoDoEstrategista({ ...entrada, regras: [regraEstrategia, regraPost] });
    expect(com).toContain(P5);
    expect(com).not.toContain(P1);
    expect(com.indexOf(P5)).toBeLessThan(com.indexOf("# Vagas do lote"));
    const secao = secaoDosPrincipiosDoLote([regraEstrategia], pauta.map((p) => formatoDaRegra(p.fio ? "fio" : p.formato_preferido)));
    expect(com.replace(`${secao.join("\n")}\n`, "")).toBe(hoje);
  });
});

describe("o lote em paralelo com regras", () => {
  function llmQueAnota() {
    const pedidos: string[] = [];
    const post = { post_id: "x", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Venda por indicação", slides_ou_arte: [{ titulo: "Venda", texto: "Indicação." }], legenda: "Legenda." };
    const llm = {
      nome: "falso",
      gerar: async () => "",
      gerarComPrefixo: async (_s: string, _p: string, pedido: string) => {
        pedidos.push(pedido);
        return pedido.includes("escreva só o post")
          ? JSON.stringify({ posts: [post], avisos: [] })
          : pedido.includes("escreva só o roteiro")
            ? JSON.stringify({ roteiros: [{ titulo: "V", gancho: "G.", cenas: [{ fala: "a" }, { fala: "b" }] }] })
            : JSON.stringify({});
      },
    } as unknown as LLM;
    return { llm, pedidos };
  }
  const umPost = pauta.slice(0, 1);

  it("cada chamada leva as regras da sua etapa: o post as do escritor, o vídeo as do roteiro, o resto nenhuma", async () => {
    const { llm, pedidos } = llmQueAnota();
    await gerarLoteParalelo(llm, { sistema: "s", prefixo: "p", pauta: umPost, roteiros: roteiros.slice(0, 1), regras: [ligada(P1, ["escritor"]), ligada(P4, ["roteiro"]), ligada(P5, ["estrategista"])] });
    const doPost = pedidos.filter((p) => p.includes("escreva só o post"));
    const doVideo = pedidos.filter((p) => p.includes("escreva só o roteiro"));
    const doResto = pedidos.filter((p) => !p.includes("escreva só o post") && !p.includes("escreva só o roteiro"));
    expect(doPost).toHaveLength(1);
    expect(doVideo).toHaveLength(1);
    expect(doPost[0]).toContain(P1);
    expect(doPost[0]).not.toContain(P4);
    expect(doVideo[0]).toContain(P4);
    expect(doVideo[0]).not.toContain(P1);
    expect(doResto.every((p) => !p.includes(CABECALHO_DOS_PRINCIPIOS))).toBe(true);
  });

  it("sem regras, nenhum pedido ao modelo traz o bloco (o motor é o de hoje)", async () => {
    const { llm, pedidos } = llmQueAnota();
    await gerarLoteParalelo(llm, { sistema: "s", prefixo: "p", pauta: umPost, roteiros: roteiros.slice(0, 1) });
    expect(pedidos.length).toBeGreaterThan(1);
    expect(pedidos.every((p) => !p.includes(CABECALHO_DOS_PRINCIPIOS))).toBe(true);
  });
});
