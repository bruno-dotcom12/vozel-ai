// Guarda das regras do nicho (Rodada 9, item 5): texto visível que bate num item de `proibido` do mapa do nicho
// (data/conhecimento/nichos.json) vai para precisa_revisao com o motivo em português simples. O texto não muda: quem
// reescreve é a founder (a regra do conselho pede julgamento, não troca de palavra). O motivo começa com "Regra do
// <conselho>", que src/lib/motor/revisao.ts marca como "bloqueia": a peça sai das prontas até ser revista.
//
// Nunca por palavra solta: cada padrão é uma combinação (valor com R$, "parcelamos", "antes e depois", "use o
// suplemento"), em texto sem acento, frase por frase. As guardas de saúde, da OAB, de seguros e de imóveis continuam
// sendo a autoridade sobre promessa de resultado; esta só soma o que é do conselho do nicho e elas não cobrem.
// Começa pelos 4 casos verificados (odontologia, nutrição, psicologia e medicina); cada regra aponta o item de
// `proibido` que ela cobre, e um teste confere que o item existe no mapa do nicho.
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "./contrato";
import { trocarNoPost, trocarNoRoteiro } from "./campos-visiveis";

export interface RegraDoNicho {
  /** Trecho do item de `proibido` do mapa do nicho que esta regra cobre (o teste confere que existe). */
  proibido: string;
  padroes: RegExp[];
  /** Motivo para a founder, começando com "Regra do <conselho>". */
  motivo: string;
}

const PRECO = /\br\$ ?\d|\ba partir de r\$|\b\d+ ?x (de r\$|sem juros|no cartao)\b|\bem ate \d+ ?(x|vezes)\b/;
const PARCELA = /\bparcel(a|as|o|amos|ado|ada|amento|e)\b|\bformas? de pagamento\b|\bcondic(ao|oes) (especial|especiais|de pagamento)\b|\b(aceitamos|aceita|aceito) (cartao|pix|boleto)\b/;
const SEM_CUSTO = /\b(consulta|avaliacao|limpeza|clareamento|primeira consulta|atendimento|sessao) (gratuit[oa]|gratis|sem custo|de graca)\b/;
const SORTEIO = /\b(sorteio|sorteamos|vamos sortear|concorra|concorrer a|brinde|ganhe (um|uma|o|a))\b/;
const ANTES_E_DEPOIS = /\bantes e depois\b|\bantes\/depois\b/;

/** As regras por nicho. Os 4 da primeira leva são os verificados no prompt da Rodada 9. */
export const REGRAS_DO_NICHO: Record<string, RegraDoNicho[]> = {
  odontologia: [
    {
      proibido: "anunciar preço, 'a partir de R$', parcelamento",
      padroes: [PRECO, PARCELA, SEM_CUSTO],
      motivo: "Regra do CFO: dentista não pode anunciar preço, parcelamento, forma de pagamento nem serviço sem custo. Tire o valor e as condições e fale do cuidado.",
    },
    {
      proibido: "oferecer serviço como brinde, prêmio ou sorteio",
      padroes: [SORTEIO],
      motivo: "Regra do CFO: serviço odontológico não pode virar brinde, prêmio nem sorteio.",
    },
    {
      proibido: "superlativos como 'melhor dentista' ou 'número 1'",
      padroes: [/\b(o|a|sou o|sou a) melhor (dentista|clinica|consultorio|ortodontista|implantodontista|odontologia)\b|\b(dentista|clinica) numero (1|um)\b|\bnumero (1|um) em\b/],
      motivo: "Regra do CFO: nada de superlativo como 'melhor dentista' ou 'número 1'. Fale do que você faz, sem se comparar.",
    },
    {
      proibido: "perfil de clínica publicar antes e depois",
      padroes: [ANTES_E_DEPOIS],
      motivo: "Regra do CFO: antes e depois só no perfil do próprio dentista e com termo de consentimento escrito do paciente. Confira antes de publicar.",
    },
  ],
  nutricao: [
    {
      proibido: "divulgar antes e depois, composição corporal, exames, gráficos de evolução",
      padroes: [
        ANTES_E_DEPOIS,
        /\b(foto|fotos|imagem|imagens) d[aoe]s? (antes|resultado|resultados|evolucao)\b/,
        /\b(composicao corporal|bioimpedancia|grafico de evolucao|exames?) d[aoe] (paciente|cliente|uma paciente|um paciente)\b/,
        /\b(minha|uma|a) (paciente|cliente) (perdeu|eliminou|secou|baixou) \d/,
      ],
      motivo: "Regra do CFN (Resolução 856/2026): nutricionista não pode mostrar antes e depois, composição corporal, exame nem evolução de paciente, nem com autorização. Conte o cuidado sem mostrar resultado.",
    },
    {
      proibido: "promoção e sorteio como propaganda",
      padroes: [SORTEIO, /\b(cupom|codigo de desconto)\b/],
      motivo: "Regra do CFN: promoção e sorteio não podem ser propaganda do atendimento.",
    },
    {
      proibido: "associar a imagem profissional a publicidade de alimento ou suplemento",
      padroes: [/\b(use|tome|compre|experimente|recomendo|indico|eu uso) (o|a|esse|este|essa|esta|meu|minha|nosso|nossa) (suplemento|whey|colageno|termogenico|shake|barrinha|cha detox|produto)\b/, /\blink (na bio|abaixo|nos stories) (para|pra) comprar\b/],
      motivo: "Regra do CFN: nutricionista não faz propaganda de alimento nem de suplemento, a não ser com o vínculo declarado no post.",
    },
    {
      proibido: "repostar agradecimento de paciente",
      padroes: [/\b(depoimento|agradecimento|mensagem) d[aoe] (paciente|uma paciente|um paciente)\b|\bolha o que (a|o|minha|meu) (paciente|cliente) (me )?(mandou|escreveu)\b/],
      motivo: "Regra do CFN: agradecimento de paciente postado como propaganda não pode. Tire o depoimento.",
    },
  ],
  psicologia: [
    {
      proibido: "publicar ou repostar depoimento de paciente",
      padroes: [
        /\bdepoimentos? (de|do|da|dos|das) (meus |minhas |um |uma |uma das |um dos )?(paciente|pacientes|cliente|clientes)\b|\bdepoimentos? que (recebi|recebo)\b/,
        /\b(minha|uma|a|um|o|meu) (paciente|cliente) (me )?(disse|contou|escreveu|mandou|falou|agradeceu)\b/,
        /\bo que (meus|minhas|os|as) (pacientes|clientes) (dizem|falam|contam)\b|\bfeedback d[eo]s? (pacientes|clientes)\b/,
      ],
      motivo: "Regra do CFP (Nota Técnica 1/2022): psicólogo não publica depoimento de paciente, nem com consentimento, nem conta caso de atendimento. Fale do tema sem o paciente.",
    },
    {
      proibido: "usar preço como forma de propaganda",
      padroes: [/\b(preco|valor) (social|acessivel|promocional|especial|reduzido)\b|\b(com|ganhe|tem|de) desconto\b|\b\d+ ?% de desconto\b|\bdesconto (de|para|na|no|especial)\b/, PRECO],
      motivo: "Regra do CFP: preço não pode ser propaganda ('preço social', 'desconto', 'valor acessível'). Tire o valor do post.",
    },
    {
      proibido: "cupom promocional e sorteio",
      padroes: [SORTEIO, /\b(cupom|codigo de desconto)\b/],
      motivo: "Regra do CFP: nada de cupom nem sorteio.",
    },
  ],
  medicina: [
    {
      proibido: "ser garoto-propaganda de medicamento, suplemento, alimento ou cosmético",
      padroes: [
        /\b(use|tome|compre|experimente|recomendo|indico|eu uso|eu tomo) (o|a|esse|este|essa|esta|meu|minha|nosso|nossa) (suplemento|remedio|medicamento|vitamina|polivitaminico|creme|serum|hidratante|protetor|colageno|whey|cha|produto)\b/,
        /\b(cupom|codigo de desconto)\b|\blink (na bio|abaixo|nos stories) (para|pra) comprar\b|\b(marca|empresa|laboratorio) parceir[oa]\b|\bparceria com (a|o) (marca|empresa|laboratorio)\b/,
      ],
      motivo: "Regra do CFM: médico não pode ser garoto-propaganda de remédio, suplemento, alimento ou cosmético. Fale do cuidado sem indicar marca nem produto.",
    },
    {
      proibido: "sensacionalismo e autopromoção, inclusive 'o melhor', 'referência número 1'",
      padroes: [/\b(o|a|sou o|sou a) melhor (medico|medica|clinica|cardiologista|dermatologista|ginecologista|pediatra|ortopedista|endocrinologista)\b|\breferencia numero (1|um)\b|\b(medico|medica|clinica) numero (1|um)\b/],
      motivo: "Regra do CFM: nada de autopromoção como 'o melhor' ou 'referência número 1'.",
    },
    {
      proibido: "sorteio, prêmio e venda casada",
      padroes: [SORTEIO],
      motivo: "Regra do CFM: sorteio, prêmio e venda casada não podem.",
    },
  ],
};

/**
 * Rodada 16 (decisão do Bruno, 06/10): os nichos com conselho de classe que veda a captação na publicidade. Neles, a
 * chamada final não capta (nada de contratar, agendar ou levar o caso ao direct): vira envio para alguém nomeado,
 * salvar para usar ou entender como funciona. A advocacia (OAB) e os de saúde que o motor já trata pelo conselho
 * (REGRAS_DO_NICHO).
 */
export const CONSELHO_DO_NICHO: Record<string, string> = { advocacia: "OAB", odontologia: "CFO", nutricao: "CFN", psicologia: "CFP", medicina: "CFM" };

/** O conselho do nicho (ou null). `juridico`: a marca é de advocacia pelo texto, mesmo sem o nicho confirmado. */
export function conselhoDoNicho(nicho: string | null | undefined, juridico = false): string | null {
  return (nicho ? CONSELHO_DO_NICHO[nicho] : undefined) ?? (juridico ? "OAB" : null);
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const frases = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((f) => f.trim()).filter(Boolean);

/** Os motivos das regras do nicho que algum dos textos fere (sem repetir). Nicho sem regras: lista vazia. */
export function motivosDoNicho(nicho: string | null | undefined, textos: string[]): string[] {
  const regras = nicho ? REGRAS_DO_NICHO[nicho] : undefined;
  if (!regras?.length) return [];
  const fs = textos.flatMap(frases).map(semAcento);
  return regras.filter((r) => fs.some((f) => r.padroes.some((re) => re.test(f)))).map((r) => r.motivo);
}

function marcar<T extends { precisa_revisao?: string[] }>(item: T, motivos: string[]): T {
  return motivos.length ? { ...item, precisa_revisao: [...new Set([...(item.precisa_revisao ?? []), ...motivos])] } : item;
}

/**
 * Posts e roteiros com os motivos das regras do nicho em precisa_revisao. O texto fica igual. Devolve também quantas
 * peças foram marcadas, para o log.
 */
export function aplicarGuardaDoNicho<P extends PostGerado & { precisa_revisao?: string[] }>(
  posts: P[],
  roteiros: RoteiroVideo[] | undefined,
  nicho: string | null | undefined,
): { posts: P[]; roteiros: RoteiroVideo[] | undefined; marcados: number } {
  if (!nicho || !REGRAS_DO_NICHO[nicho]) return { posts, roteiros, marcados: 0 };
  let marcados = 0;
  const textosDe = <T,>(item: T, trocar: (x: T, f: (s: string) => string) => T) => {
    const t: string[] = [];
    trocar(item, (s) => (t.push(s), s));
    return t;
  };
  const novosPosts = posts.map((p) => {
    const m = motivosDoNicho(nicho, textosDe(p, trocarNoPost));
    if (m.length) marcados++;
    return marcar(p, m);
  });
  const novosRoteiros = roteiros?.map((r) => {
    const m = motivosDoNicho(nicho, textosDe(r, trocarNoRoteiro));
    if (m.length) marcados++;
    return marcar(r, m);
  });
  return { posts: novosPosts, roteiros: novosRoteiros, marcados };
}
