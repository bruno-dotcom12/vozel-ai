// Fábrica de regras de exemplo para os testes da Frente A da R17 (contrato, repositório, motor e API). Não é teste.
import type { Proposta, RegraMotor } from "@/lib/regras-motor/contrato";

export const PRINCIPIO_EXEMPLO = "Quem lê precisa entender, na primeira lâmina, quem fez o quê, sem depender da legenda para saber o que aconteceu.";

export function propostaExemplo(parcial: Partial<Proposta> = {}): Proposta {
  return {
    principio: PRINCIPIO_EXEMPLO,
    por_que: "A nota diz que a história ficou confusa e que não deu para saber quem fez o quê.",
    alcance: { etapas: ["escritor"], formatos: [] },
    pergunta: null,
    portao_em_codigo: null,
    ja_coberto_por: [],
    ...parcial,
  };
}

let contador = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++contador).padStart(12, "0")}`;

export function novaRegra(parcial: Partial<RegraMotor> = {}): RegraMotor {
  const proposta = parcial.proposta ?? propostaExemplo();
  return {
    id: uuid(),
    estado: "proposta",
    principio: proposta.principio,
    pergunta: proposta.pergunta,
    alcance: proposta.alcance,
    origem: [{ nota_id: "amostra-teste-1", post_id: "r17-aaaaaaaaaa", frase: "a história ficou confusa", amostra: "data/qualidade/r17/amostra" }],
    proposta,
    sob_medida: { passou: true, achados: [] },
    validacao: null,
    prova: null,
    comentario_bruno: null,
    criada_em: "2026-10-07T10:00:00.000Z",
    decidida_em: null,
    ligada_em: null,
    ...parcial,
  };
}

export const provaQueLiga = {
  pares: [
    { pauta: "pauta-1", formato: "carrossel", vencedor: "com" as const, porque: "A versão com a regra se entende de primeira." },
    { pauta: "pauta-2", formato: "carrossel", vencedor: "empate" as const, porque: "As duas leituras são equivalentes." },
  ],
  resultado: "liga" as const,
  custo_usd: 0.3,
  em: "2026-10-07T12:00:00.000Z",
};

export const provaQueReprova = {
  pares: [{ pauta: "pauta-1", formato: "carrossel", vencedor: "sem" as const, porque: "A versão sem a regra ficou mais natural." }],
  resultado: "reprova" as const,
  custo_usd: 0.2,
  em: "2026-10-07T12:00:00.000Z",
};
