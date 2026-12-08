// Rodada 19 (Forja, Onda 1): sem ALTERNANCIA=1, a pauta e o pedido do estrategista ficam idênticos byte a byte aos de antes.
// O gabarito (tests/golden-r19-alternancia.json) guarda o hash do que o código da R18 produzia nestes cenários; foi gerado
// com GERAR_GOLDEN=1 antes de qualquer mudança em paralelo.ts e estrategista.ts. Se um destes testes quebrar, a chave deixou de
// isolar a mudança.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { blocoDaEstrategia, blocoDoFio, pautaDoLote, pautaDosRoteiros, pedidoDoPost, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import { portao } from "@/lib/qualidade/portao";
import { candidatosDoEstrategista, pedidoDoEstrategista, sistemaDoEstrategista, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { blocoDaForma, FORMAS_APROVADAS } from "@/lib/motor/formas";
import { termoSemExplicacao } from "@/lib/qualidade/portao-claro";
import { ocorrenciasDaPeca } from "@/lib/qualidade/marcas-ia";
import type { PostGerado } from "@/lib/types";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { ViraisDoLote } from "@/lib/radar/origem";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { viral } from "./fixtures-r13";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [
    { id: id(1), perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(2), perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(3), perfil: "founder", tipo: "dado", texto: "A taxa de cancelamento caiu de 14% para 9%.", fonte: "manual", usado_em_posts: 0, similaridade: null },
  ] as MemoriaMotor["itens"],
  estilo: {},
};
export const ctx = montarContexto(cora, pref, { memoria });
export const virais: ViraisDoLote = {
  nicho: "fintech",
  posts: [
    viral("car", { multiplo: 12, layout: "so-tipografia" }),
    viral("car2", { multiplo: 9, layout: "foto-cheia", tipo: "contraintuitivo" }),
    viral("pr", { formato: "print-tweet", multiplo: 8, layout: "print", laminas: 1 }),
  ].map((v) => ({ viral: v as never, emprestado: false })),
  videos: [],
};
const historico = { tipos_recentes: ["caso", "tutorial"], arquetipos_recentes: ["historia", "numero"], virais_recentes: ["car"], assuntos_esgotados: ["caixa"], formulas_bloqueadas: ["quase-fechei"] };

// Rodada 19, Onda 2: as regras ligadas do motor. Sem a chave, entram em todo post como sempre entraram.
function ligada(principio: string, etapas: Etapa[], formatos: string[], quando: string): RegraMotor {
  return novaRegra({ estado: "ligada", principio, alcance: { etapas, formatos }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos } }), decidida_em: quando, ligada_em: quando });
}
export const REGRAS: RegraMotor[] = [
  ligada("Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.", ["estrategista", "escritor"], [], "2026-10-07T10:00:00.000Z"),
  ligada("Cada lâmina continua a anterior, com o sujeito retomado, como quem conta a um amigo.", ["escritor", "legenda"], ["carrossel"], "2026-10-07T11:00:00.000Z"),
  ligada("A fala do vídeo entra no assunto na primeira frase e não promete o que não vai mostrar.", ["roteiro"], [], "2026-10-07T12:00:00.000Z"),
  ligada("A legenda repete só a chamada final e conta o resto com palavras novas, sem copiar as lâminas.", ["legenda"], [], "2026-10-07T13:00:00.000Z"),
];

const sha = (x: unknown) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");

function pedido(pauta: ReturnType<typeof pautaDoLote>, regras?: RegraMotor[]): string {
  const { candidatos, servem } = candidatosDoEstrategista(ctx, pauta, virais, {}, { tipos: ["founder_pessoal"] });
  const e: EntradaEstrategista = { ctx, pauta, candidatos, servem, concorrentes: [], conta: "@marca (a conta da empresa)\nVoz: direta", ...(regras ? { regras } : {}) };
  return pedidoDoEstrategista(e);
}

// A Prisma (R19, item 7) passou a registrar em cada vaga sem viral o motivo (`sem_viral`), sempre, sem chave. O gabarito da alternância
// compara a pauta sem esse registro: o resto da pauta tem de ser o da R18.
const semRegistroDaPrisma = <T extends { sem_viral?: unknown }>(pauta: T[]) => pauta.map(({ sem_viral: _s, ...resto }) => (void _s, resto));

// Rodada 19, Onda 5 (NOTAS_R19): os textos e os portões que as notas do Bruno mudaram, sem a chave, para o gabarito.
const vagaDaDor = () =>
  ({
    objetivo: "x", leitor: "y", sente: "z", teste_do_leitor: "", assunto: "a", fatos: [], memoria_usada: [],
    viral: { tipo: "nenhum", id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 },
    formato: "carrossel", ganchos: [], gancho: "g", por_que_gancho: "", fora: [], pensa_da_marca: "", venda: "",
    dor: { pensa: "Vou perder tudo e ninguém vai me avisar.", perde: "a entrada guardada" },
    termos: [{ termo: "balancete", explicacao: "o resumo do mês que mostra se as contas batem" }],
    personagens: [{ quem: "Vânia", papel: "dona de uma escola" }],
  }) as Parameters<typeof blocoDaEstrategia>[0];
const lg = (t: string) => ({ instagram: t, linkedin: t, x: t, facebook: t });
const postDoPortao = (slides: string[], legenda = "Legenda.", formato = "carrossel") =>
  ({ id: "g", rede_principal: "instagram", formato, template: "capa-gancho", gancho: slides[0], hashtags: [], legendas: lg(legenda), termos: [{ termo: "balancete", explicacao: "o resumo do mês que mostra se as contas batem" }], slides: slides.map((texto) => ({ titulo: "", texto })) }) as unknown as PostGerado;
const LAMINAS_DE_PONTO = ["Ela abriu a loja cedo.", "Os clientes chegaram na hora.", "O caixa da manhã dobrou.", "Ela contou os números.", "Ficou feliz com o resultado.", "Agora abre sempre cedo."];

// Onda 5: o fio (carrossel de prints) e o teto do tweet. Um tweet de 25 palavras passa hoje (teto 25) e passará a ser longo com a chave (teto 24).
const tweetDe = (n: number) => `${Array.from({ length: n - 1 }, (_, i) => ["conferi", "a", "planilha", "do", "mês", "com", "o", "extrato", "do", "banco"][i % 10]).join(" ")} hoje.`;
const fio = (n: number) =>
  ({ id: "f1", rede_principal: "instagram", formato: "print-tweet", template: "print-x", fio: true, gancho: "Sexta à noite eu ainda conferia o extrato", hashtags: [], legendas: lg("Legenda."), slides: [{ titulo: "", texto: "Sexta à noite eu ainda conferia o extrato" }, { titulo: "", texto: tweetDe(n) }, { titulo: "", texto: "Me chama no direct que eu mostro." }] }) as unknown as PostGerado;

const cenarios = () => {
  const p1 = pautaDoLote(ctx, 3, null, {}, virais);
  const p2 = pautaDoLote(ctx, 5, null, historico, virais);
  const p3 = pautaDoLote(ctx, 4, null, historico, null);
  return {
    pauta_sem_historico: sha(semRegistroDaPrisma(p1)),
    pauta_com_historico: sha(semRegistroDaPrisma(p2)),
    pauta_sem_virais: sha(semRegistroDaPrisma(p3)),
    pedido_sem_historico: sha(pedido(p1)),
    pedido_com_historico: sha(pedido(p2)),
    sistema: sha(SISTEMA_ESTRATEGISTA),
    // Onda 2: com regras ligadas e sem a chave, cada peça leva todas as que servem a ela, como antes do repertório.
    pedido_do_estrategista_com_regras: sha(pedido(p2, REGRAS)),
    pedido_do_post_com_regras: sha(p2.map((_, i) => pedidoDoPost(p2, i, { regras: REGRAS }))),
    pedido_do_roteiro_com_regras: sha(pedidoDoRoteiro(p1, pautaDosRoteiros(ctx, p1, 1), 0, null, { regras: REGRAS })),
    // Onda 5: o sistema da chamada (sem e com o complemento da alternância), o bloco da estratégia no pedido do post e do vídeo, as formas e os portões.
    sistema_da_chamada: sha(sistemaDoEstrategista({ ctx, pauta: p1, candidatos: [], servem: [], concorrentes: [] } as unknown as EntradaEstrategista)),
    sistema_da_chamada_com_alternancia: sha(sistemaDoEstrategista({ ctx, pauta: p1, candidatos: [], servem: [], concorrentes: [], alternancia: { material: {}, posts: [] } } as unknown as EntradaEstrategista)),
    bloco_da_estrategia_do_post: sha(blocoDaEstrategia(vagaDaDor(), "post")),
    bloco_da_estrategia_do_roteiro: sha(blocoDaEstrategia(vagaDaDor(), "roteiro")),
    blocos_das_formas: sha(FORMAS_APROVADAS.map((f) => blocoDaForma(f))),
    portao_do_termo: sha([
      termoSemExplicacao(postDoPortao(["Dois dias atrás o balancete não fechava, ou seja, o resumo do mês que mostra se as contas batem", "A analista conferiu cada venda.", "Era a taxa de cartão."])),
      termoSemExplicacao(postDoPortao(["Dois dias atrás o balancete não fechava", "Balancete é o resumo do mês que mostra se as contas batem.", "Era a taxa de cartão."])),
      termoSemExplicacao(postDoPortao(["O balancete, ou seja, o resumo do mês que mostra se as contas batem, não fechava"], "Legenda.", "imagem-unica")),
      termoSemExplicacao(postDoPortao(["O fechamento do mês não batia por R$ 312"], "O balancete é o resumo do mês que mostra se as contas batem.", "imagem-unica")),
    ]),
    bloco_do_fio: sha([blocoDoFio("founder"), blocoDoFio("empresa")]),
    portao_do_fio: sha([portao(fio(24), {}), portao(fio(25), {}), portao(fio(26), {})]),
    marcas_de_ritmo: sha(ocorrenciasDaPeca({ gancho: "Capa", laminas: [{ texto: "Capa" }, ...LAMINAS_DE_PONTO.map((texto) => ({ texto }))], legenda: LAMINAS_DE_PONTO.join(" ") })),
  };
};

const arquivo = path.join(import.meta.dirname, "golden-r19-alternancia.json");

describe("sem ALTERNANCIA=1, o motor é o de antes", () => {
  it("a pauta, o pedido do estrategista e o sistema têm o mesmo hash do gabarito da R18", () => {
    if (process.env.GERAR_GOLDEN === "1") writeFileSync(arquivo, `${JSON.stringify(cenarios(), null, 1)}\n`);
    expect(existsSync(arquivo)).toBe(true);
    expect(cenarios()).toEqual(JSON.parse(readFileSync(arquivo, "utf8")));
  });
});
