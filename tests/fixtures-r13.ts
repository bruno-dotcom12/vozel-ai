// Rodada 13: virais do radar com receita (análise versão 8), para os testes do motor de virais.
import type { ReceitaViral, FormatoAnalise, LayoutCapa } from "@/lib/radar/analise-contrato";
import type { ViralRadar } from "@/lib/radar/contrato";
import type { Nicho, TipoGancho } from "@/lib/types";

export const AGORA_R13 = Date.parse("2026-10-02T12:00:00Z");
const DIA = 86_400_000;

export function receita(op: { laminas?: number; layout?: LayoutCapa; palavras?: number; convite?: string } = {}): ReceitaViral {
  const n = op.laminas ?? 6;
  return {
    mecanismo: "Pergunta que o dono não sabe responder, e a conta que mostra o tamanho do buraco.",
    dor: { qual: "dinheiro que some sem o dono ver", como_aparece: "a conta do mês que não fecha" },
    capa: {
      layout: op.layout ?? "so-tipografia", posicao_texto: "centro", tamanho_texto: "enorme", caixa_alta: false, destaque: "cor", fundo: "escuro",
      elementos: ["seta"], palavras: op.palavras ?? 8,
    },
    laminas: Array.from({ length: n }, (_, i) => ({
      funcao: i === 0 ? "capa: a pergunta que incomoda" : i === n - 1 ? "fecha com o convite" : `lâmina ${i + 1}: um pedaço da conta`,
      texto: `Texto da lâmina ${i + 1} do viral.`,
      ponte: i === n - 1 ? "" : "termina com pergunta que a próxima responde",
    })),
    legenda: { abre_com: "continua a história da capa", tamanho: "media", puxa_para_legenda: true, convite: op.convite ?? "comenta CONTA que eu mando" },
  };
}

/** Um modelo do radar com receita. */
export function viral(id: string, op: {
  nicho?: Nicho; formato?: FormatoAnalise; tipo?: TipoGancho; multiplo?: number; dias?: number; receita?: ReceitaViral | null;
  fonte?: ViralRadar["fonte"]; salvar?: ViralRadar["gatilho_salvar"]; compartilhar?: ViralRadar["gatilho_compartilhar"]; layout?: LayoutCapa; laminas?: number;
  usuario?: string; modelo?: boolean;
} = {}): ViralRadar {
  const formato = op.formato ?? "carrossel";
  const tipo = op.tipo ?? "pergunta";
  return {
    id,
    fonte: op.fonte ?? "meta-business-discovery",
    nicho: op.nicho ?? "fintech",
    rede: "instagram",
    perfil: { usuario: op.usuario ?? `conta.${id}`, nome: null, seguidores: 20_000, origem: "curadoria", pais: "BR" },
    formato,
    tipo_gancho: tipo,
    padrao_id: `${formato}--${tipo}`,
    texto_gancho: "Você sabe quanto cada venda custa?",
    estrutura: ["Capa com a pergunta", "A conta", "O que fazer"],
    padrao_visual: { fundo: "sólido escuro", contraste: "alto", densidade_texto: "baixa", uso_rosto: false, estilo: "título enorme" },
    gatilho_salvar: op.salvar === undefined ? "nenhum" : op.salvar,
    gatilho_compartilhar: op.compartilhar === undefined ? "identidade" : op.compartilhar,
    emocao: "curiosidade",
    porque: "Faz o dono fazer a conta que ele evita.",
    serve_de_modelo: true,
    modelo: op.modelo ?? true,
    legenda_curta: "",
    link: `https://www.instagram.com/p/${id}/`,
    publicado_em: new Date(AGORA_R13 - (op.dias ?? 10) * DIA).toISOString(),
    lido_em: null,
    numeros: { curtidas: 900, comentarios: 40, visualizacoes: null, compartilhamentos: null },
    multiplo: op.multiplo ?? 7,
    viral: true,
    verificado: true,
    idioma: "pt",
    miniatura_caminho: `${op.nicho ?? "fintech"}/${id}.webp`,
    receita: op.receita === undefined ? receita({ layout: op.layout, laminas: op.laminas ?? (formato === "carrossel" ? 6 : 1) }) : op.receita,
  };
}
