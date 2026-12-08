// Rodada 16, consertos da auditoria curta (docs/rodada-16/auditoria2-fase2.md, seção Forja: B1, B2, M1). Os cenários da
// Prisma, dos dois lados: o que tem de pegar e o que tem de passar.
import { describe, expect, it } from "vitest";
import { fraseQueCapta } from "@/lib/motor/chamada-regras";
import { guardaJuridica } from "@/lib/aprendizado/tiques";
import { chamadaQueCapta } from "@/lib/qualidade/portao-r16";
import { fraseDeCaso } from "@/lib/motor/origem-caso";
import type { PostGerado } from "@/lib/types";

const post = (textos: string[]): PostGerado =>
  ({
    id: "t", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Capa",
    slides: [{ titulo: "Capa", texto: "" }, ...textos.map((t) => ({ titulo: "", texto: t }))],
    legendas: { instagram: "" } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "",
  }) as PostGerado;

describe("B1: a captação clara capta no post, no roteiro e na OAB", () => {
  const CAPTAM = [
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
    // As que já captavam continuam.
    "Agende sua consulta pelo link da bio.",
    "Me chama no direct que eu resolvo o seu caso.",
    "Fale com um dos nossos advogados hoje.",
  ];
  const INFORMAM = [
    "Fale com um advogado de confiança antes de assinar.",
    "Fale com um médico de confiança antes de mudar a dose.",
    "Agende uma consulta com um dentista de confiança.",
    "Antes de agendar a avaliação no INSS, separe os laudos.",
    "Salva para mostrar na sua próxima consulta.",
    "Manda para a amiga que tem avaliação amanhã.",
    "Manda para o sócio que vai assinar.",
  ];
  it("as 12 chamadas da Prisma e as de antes captam (a frase inteira, como o portão e a guarda leem)", () => {
    for (const f of CAPTAM) {
      const frases = f.split(/(?<=[.!?])\s+/);
      expect(frases.some(fraseQueCapta), f).toBe(true);
      expect(guardaJuridica(f).mexeu, `OAB: ${f}`).toBe(true);
      expect(chamadaQueCapta(post([f]), { conselho: "CFO" }).length, `portão: ${f}`).toBe(1);
    }
  });
  it("a orientação geral (procure um profissional de confiança) e o salvar e o mandar não captam", () => {
    for (const f of INFORMAM) {
      expect(fraseQueCapta(f), f).toBe(false);
      expect(chamadaQueCapta(post([f]), { conselho: "CFM" }), f).toEqual([]);
    }
  });
});

describe("B2: a OAB barra o pagamento, o resultado e o título do escritório, e deixa a informação", () => {
  const BARRADAS = [
    "Parcelamos em até 10x no cartão.",
    "Aceitamos todas as formas de pagamento.",
    "Conseguimos reverter a demissão por justa causa.",
    "Dr. Paulo é especialista em direito previdenciário.",
    "Ganhamos a causa da dona de padaria.",
    "Conseguimos a indenização para a cliente em três meses.",
    "Renegociamos o contrato do cliente antes da renovação.",
    "Fomos para Lisboa de primeira classe.",
    "Passei as férias num resort cinco estrelas.",
  ];
  const PASSAM = [
    "Consegui explicar para ela como funciona o INSS.",
    "Ganhei a confiança da família quando abri o escritório.",
    "Passei as férias estudando para a OAB.",
    "Fale com um advogado de confiança antes de assinar.",
    "Consegui entender a causa do atraso.",
    "O pagamento da dívida pode ser parcelado em até 12 vezes.",
    "A loja não pode recusar a forma de pagamento que você escolheu.",
    "O influenciador e especialista em aviação explicou o caso.",
  ];
  it("o que a OAB veda fica barrado", () => {
    for (const t of BARRADAS) expect(guardaJuridica(t).mexeu, t).toBe(true);
  });
  it("o que a OAB permite passa", () => {
    for (const t of PASSAM) expect(guardaJuridica(t).mexeu, t).toBe(false);
  });
});

describe("M1: caso é o personagem com resultado ou fato datado, e o relato de quem atende; a frase comum não é", () => {
  it("contam como caso", () => {
    for (const t of [
      "Uma aluna perdeu 8 kg em dois meses.",
      "Teve um aluno que desistiu na terceira aula.",
      "Atendi uma família que tinha perdido tudo.",
      "Uma cliente me contou que desistiu na terceira semana.",
      "Ontem uma aluna voltou aqui chorando.",
      "A Joana me contou que chorou no carro.",
    ]) expect(fraseDeCaso(post([t])), t).not.toBeNull();
  });
  it("não contam", () => {
    for (const t of [
      "Ninguém me contou isso quando abri a loja.",
      "O banco me ligou às sete da manhã.",
      "Ontem atendi uma ligação do fornecedor.",
      "O verão chegou aqui com tudo.",
      "A cliente chegou e pediu desconto de novo.",
      "Depois de três meses a conta chegou.",
      "Teve uma vez que eu esqueci a senha.",
      "Um estudo mostrou que 70% desistem no primeiro mês.",
      "Uma vez gastei R$ 300 num curso que não usei.",
      "Eu recebi essa semana um feedback formal do meu chefe.",
    ]) expect(fraseDeCaso(post([t])), t).toBeNull();
  });
});
