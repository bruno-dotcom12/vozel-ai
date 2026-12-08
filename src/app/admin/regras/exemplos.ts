// Rodada 17 (Vitral): regras de exemplo no formato do contrato (regraMotorSchema) e um servidor de mentira com as mesmas
// transições da API da Forja, para ver e usar a tela antes da rota existir. Só abre fora de produção, com
// /admin/regras?exemplo=1: nada daqui é salvo. Os testes da tela também partem destes exemplos.
import { LIMITE_FRASE_NOTA, LIMITE_PERGUNTA, LIMITE_PRINCIPIO } from "@/lib/regras-motor/contrato";
import { lerRegra, type AdminFetch, type PedidoDecisao, type RegraDaTela } from "@/lib/client/regras-motor";

const AMOSTRA = "data/qualidade/r17/amostra";
const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const SOB_MEDIDA_OK = { passou: true, achados: [] };

export const EXEMPLOS: RegraDaTela[] = [
  {
    id: id(1),
    estado: "proposta",
    principio: "Todo número do post diz o que mede, na mesma lâmina em que aparece, para quem nunca ouviu falar da marca entender de primeira.",
    pergunta: { texto: "Todo número do post diz o que ele mede na própria lâmina em que aparece?", criterio: "historia", ruim_se_sim: false },
    alcance: { etapas: ["escritor", "legenda"], formatos: ["carrossel"] },
    origem: [
      { nota_id: "r17-r17-aaa1", post_id: "r17-aaa1", frase: "O 40% apareceu e eu não sei 40% do quê.", amostra: AMOSTRA, nicho: "fintech", formato: "carrossel", balde: "editaria" },
      { nota_id: "r17-r17-aaa1", post_id: "r17-aaa1", frase: "Aqui o número aparece solto.", amostra: AMOSTRA, nicho: "fintech", formato: "carrossel", balde: "editaria", lamina: 3 },
    ],
    proposta: {
      principio: "Todo número do post diz o que mede, na mesma lâmina em que aparece, para quem nunca ouviu falar da marca entender de primeira.",
      por_que: "A nota reclama de um número sem referência; vale para qualquer post com número.",
      alcance: { etapas: ["escritor", "legenda"], formatos: ["carrossel"] },
      pergunta: { texto: "Todo número do post diz o que ele mede na própria lâmina em que aparece?", criterio: "historia", ruim_se_sim: false },
      portao_em_codigo: null,
      ja_coberto_por: [],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: {
      duplicata_de: null,
      conflitos: [],
      pergunta_no_gabarito: { acertos: 7, total: 9 },
      quebra_aprovados: [],
      falso_positivo_acervo: { reprovados: 2, total: 40 },
      parecer: "seguir",
      motivo: "A pergunta separou o seu lado em 7 de 9 posts já avaliados e não reprova nenhum que você aprovou.",
      custo_usd: 0.04,
      extra: {},
    },
    prova: null,
    comentario_bruno: null,
    criada_em: "2026-10-07T00:40:00.000Z",
    decidida_em: null,
    ligada_em: null,
  },
  {
    id: id(2),
    estado: "proposta",
    principio: "Dizer quem age pelo papel que a pessoa tem na história antes da primeira ação, sem abrir a frase com 'eu' enquanto o texto não disse quem conta.",
    pergunta: { texto: "Toda pessoa que age aparece pelo papel antes ou junto da primeira ação?", criterio: "historia", ruim_se_sim: false },
    alcance: { etapas: ["escritor", "roteiro"], formatos: [] },
    origem: [{ nota_id: "r17-r17-bbb2", post_id: "r17-bbb2", frase: "Não ficou claro quem pediu.", amostra: AMOSTRA, nicho: "imobiliario", formato: "roteiro", balde: "jogaria" }],
    proposta: {
      principio: "Dizer quem age pelo papel que a pessoa tem na história antes da primeira ação, sem abrir a frase com 'eu' enquanto o texto não disse quem conta.",
      por_que: "A nota reclama de não saber quem fez o quê.",
      alcance: { etapas: ["escritor", "roteiro"], formatos: [] },
      pergunta: { texto: "Toda pessoa que age aparece pelo papel antes ou junto da primeira ação?", criterio: "historia", ruim_se_sim: false },
      portao_em_codigo: null,
      ja_coberto_por: ["K5"],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: {
      duplicata_de: "K5",
      conflitos: [],
      pergunta_no_gabarito: { acertos: 6, total: 9 },
      quebra_aprovados: ["r16-0f72c3c041", "r16-1c931b59e6"],
      falso_positivo_acervo: null,
      parecer: "segurar",
      motivo: "Diz quase o mesmo que uma regra que o motor já tem, e a pergunta reprovaria 2 posts que você aprovou.",
      custo_usd: 0.03,
      extra: {},
    },
    prova: null,
    comentario_bruno: null,
    criada_em: "2026-10-07T00:41:00.000Z",
    decidida_em: null,
    ligada_em: null,
  },
  {
    id: id(3),
    estado: "aprovada",
    principio: "A chamada final convida para o que a marca vende, e não pede só comentário ou curtida.",
    pergunta: null,
    alcance: { etapas: ["legenda", "escritor"], formatos: [] },
    origem: [{ nota_id: "r17-r17-ccc3", post_id: "r17-ccc3", frase: "A chamada não leva a lugar nenhum.", amostra: AMOSTRA, nicho: "fitness", formato: "carrossel", balde: "editaria" }],
    proposta: {
      principio: "A chamada final convida para o que a marca vende, e não pede só comentário ou curtida.",
      por_que: "A nota reclama de chamada que não leva à venda.",
      alcance: { etapas: ["legenda", "escritor"], formatos: [] },
      pergunta: null,
      portao_em_codigo: null,
      ja_coberto_por: [],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: null,
    prova: null,
    comentario_bruno: null,
    criada_em: "2026-10-06T22:10:00.000Z",
    decidida_em: "2026-10-07T00:50:00.000Z",
    ligada_em: null,
  },
  {
    id: id(4),
    estado: "ligada",
    principio: "Em história de cliente, mostrar o que a pessoa fazia antes e o que mudou, com um fato que se vê na cena, e não só o sentimento.",
    pergunta: { texto: "A história mostra o antes e o depois com um fato que se vê na cena?", criterio: "historia", ruim_se_sim: false },
    alcance: { etapas: ["estrategista", "escritor"], formatos: ["carrossel", "imagem-unica"] },
    origem: [
      { nota_id: "r17-r17-ddd4", post_id: "r17-ddd4", frase: "Gostei: dá para ver o que mudou na vida dela.", amostra: AMOSTRA, nicho: "alimentacao", formato: "carrossel", balde: "postaria" },
      { nota_id: "r17-r17-ddd4", post_id: "r17-ddd4", frase: "Esta lâmina mostra a cena.", amostra: AMOSTRA, nicho: "alimentacao", formato: "carrossel", balde: "postaria", lamina: 4 },
    ],
    proposta: {
      principio: "Em história de cliente, mostrar o que a pessoa fazia antes e o que mudou, com um fato que se vê na cena.",
      por_que: "Elogio que ensina o que manter.",
      alcance: { etapas: ["estrategista", "escritor"], formatos: ["carrossel", "imagem-unica"] },
      pergunta: { texto: "A história mostra o antes e o depois com um fato que se vê na cena?", criterio: "historia", ruim_se_sim: false },
      portao_em_codigo: null,
      ja_coberto_por: [],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: {
      duplicata_de: null,
      conflitos: [],
      pergunta_no_gabarito: { acertos: 8, total: 9 },
      quebra_aprovados: [],
      falso_positivo_acervo: { reprovados: 0, total: 40 },
      parecer: "seguir",
      motivo: "A pergunta acertou o seu lado em 8 de 9 posts e não reprova texto de gente de verdade.",
      custo_usd: 0.04,
      extra: {},
    },
    prova: {
      pares: [
        { pauta: "Pauta de cliente que voltou a treinar", formato: "carrossel", vencedor: "com", certeza: "alta", porque: "Com a regra, o texto mostra a cena antes e depois e fica mais fácil de entender." },
        { pauta: "Pauta de cliente que mudou de rotina", formato: "carrossel", vencedor: "empate", certeza: "media", porque: "Os dois textos contam o mesmo fato com a mesma clareza." },
      ],
      resultado: "liga",
      custo_usd: 0.38,
      em: "2026-10-07T01:20:00.000Z",
    },
    comentario_bruno: "Boa. Pode ligar.",
    criada_em: "2026-10-06T21:30:00.000Z",
    decidida_em: "2026-10-07T00:55:00.000Z",
    ligada_em: "2026-10-07T01:20:00.000Z",
  },
  {
    id: id(5),
    estado: "reprovada_na_prova",
    principio: "Cada lâmina termina com uma pergunta ao leitor para manter a atenção até a próxima.",
    pergunta: null,
    alcance: { etapas: ["escritor"], formatos: ["carrossel"] },
    origem: [{ nota_id: "r17-r17-eee5", post_id: "r17-eee5", frase: "Gostei de como prende até o fim.", amostra: AMOSTRA, nicho: "pets", formato: "carrossel", balde: "postaria" }],
    proposta: {
      principio: "Cada lâmina termina com uma pergunta ao leitor para manter a atenção até a próxima.",
      por_que: "Elogio ao ritmo do post.",
      alcance: { etapas: ["escritor"], formatos: ["carrossel"] },
      pergunta: null,
      portao_em_codigo: null,
      ja_coberto_por: [],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: null,
    prova: {
      pares: [
        { pauta: "Pauta de rotina de creche", formato: "carrossel", vencedor: "sem", certeza: "alta", porque: "Com a regra, todas as lâminas viraram pergunta e o texto ficou cansativo." },
        { pauta: "Pauta de primeira consulta", formato: "carrossel", vencedor: "com", certeza: "baixa", porque: "A versão com a regra prendeu um pouco mais." },
      ],
      resultado: "reprova",
      custo_usd: 0.36,
      em: "2026-10-07T01:10:00.000Z",
    },
    comentario_bruno: null,
    criada_em: "2026-10-06T21:35:00.000Z",
    decidida_em: "2026-10-07T00:52:00.000Z",
    ligada_em: null,
  },
  {
    id: id(6),
    estado: "recusada",
    principio: "O gancho deve citar um lugar da cidade onde o público mora, para o leitor se sentir em casa.",
    pergunta: null,
    alcance: { etapas: ["escritor"], formatos: [] },
    origem: [{ nota_id: "r17-r17-fff6", post_id: "r17-fff6", frase: "Amei o gancho dessa cidade.", amostra: AMOSTRA, nicho: "imobiliario", formato: "carrossel", balde: "postaria" }],
    proposta: {
      principio: "O gancho deve citar um lugar da cidade onde o público mora, para o leitor se sentir em casa.",
      por_que: "Elogio ao gancho local.",
      alcance: { etapas: ["escritor"], formatos: [] },
      pergunta: null,
      portao_em_codigo: null,
      ja_coberto_por: [],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: null,
    prova: null,
    comentario_bruno: "Isso é gosto deste post só. Não serve para todo nicho.",
    criada_em: "2026-10-06T21:40:00.000Z",
    decidida_em: "2026-10-07T00:45:00.000Z",
    ligada_em: null,
  },
  {
    id: id(7),
    estado: "desligada",
    principio: "O texto do post não passa de 90 palavras, contando título e corpo de todas as lâminas.",
    pergunta: null,
    alcance: { etapas: ["escritor"], formatos: ["carrossel"] },
    origem: [{ nota_id: "r17-r17-ggg7", post_id: "r17-ggg7", frase: "Ficou longo demais.", amostra: AMOSTRA, nicho: "advocacia", formato: "carrossel", balde: "editaria" }],
    proposta: {
      principio: "O texto do post não passa de 90 palavras, contando título e corpo de todas as lâminas.",
      por_que: "A nota reclama do tamanho.",
      alcance: { etapas: ["escritor"], formatos: ["carrossel"] },
      pergunta: null,
      portao_em_codigo: null,
      ja_coberto_por: [],
    },
    sob_medida: SOB_MEDIDA_OK,
    validacao: null,
    prova: null,
    comentario_bruno: "Cortava história boa. Desliguei.",
    criada_em: "2026-10-06T20:00:00.000Z",
    decidida_em: "2026-10-07T01:30:00.000Z",
    ligada_em: "2026-10-06T23:00:00.000Z",
  },
];

// ---------- O servidor de mentira ----------

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

/** As transições e os limites da API da Forja. Devolve a regra nova ou o erro, como a rota devolveria. */
export function decidirNoExemplo(regra: RegraDaTela, p: PedidoDecisao, agora: string): { regra: RegraDaTela } | { status: number; erro: string; regra?: RegraDaTela } {
  const de: Record<PedidoDecisao["acao"], RegraDaTela["estado"][]> = {
    aprovar: ["proposta"],
    editar_e_aprovar: ["proposta"],
    recusar: ["proposta", "aprovada"],
    desligar: ["ligada"],
  };
  if (!de[p.acao]?.includes(regra.estado)) return { status: 409, erro: `Esta regra já está em "${regra.estado}" e não aceita essa ação.`, regra };
  if ((p.comentario?.length ?? 0) > LIMITE_FRASE_NOTA) return { status: 400, erro: `O recado passa de ${LIMITE_FRASE_NOTA} caracteres.` };
  let principio = regra.principio;
  let pergunta = regra.pergunta;
  if (p.acao === "editar_e_aprovar") {
    if (p.principio !== undefined) {
      if (p.principio.length < 20 || p.principio.length > LIMITE_PRINCIPIO) return { status: 400, erro: `A regra precisa ter de 20 a ${LIMITE_PRINCIPIO} caracteres.` };
      principio = p.principio;
    }
    if (p.pergunta !== undefined) {
      if (p.pergunta && (p.pergunta.texto.length < 10 || p.pergunta.texto.length > LIMITE_PERGUNTA)) return { status: 400, erro: `A pergunta precisa ter de 10 a ${LIMITE_PERGUNTA} caracteres.` };
      pergunta = p.pergunta;
    }
  }
  const estado = p.acao === "recusar" ? "recusada" : p.acao === "desligar" ? "desligada" : "aprovada";
  return { regra: { ...regra, estado, principio, pergunta, comentario_bruno: p.comentario ?? regra.comentario_bruno, decidida_em: agora } };
}

/** Faz o papel de adminFetch contra /api/admin/regras, guardando as regras na memória da página. */
export function servidorDeExemplo(regras: readonly RegraDaTela[] = EXEMPLOS): AdminFetch {
  let atuais = [...regras];
  return async (_url, init) => {
    if (!init?.method || init.method === "GET") return resposta({ regras: atuais, armazenamento: "banco", aviso: "" });
    const pedido = JSON.parse(String(init.body)) as PedidoDecisao;
    const regra = atuais.find((r) => r.id === pedido.id);
    if (!regra) return resposta({ erro: "Não achei esta regra." }, 404);
    const feito = decidirNoExemplo(regra, pedido, new Date().toISOString());
    if ("erro" in feito) return resposta({ erro: feito.erro, regra: feito.regra }, feito.status);
    atuais = atuais.map((r) => (r.id === regra.id ? feito.regra : r));
    return resposta({ regra: lerRegra(feito.regra) });
  };
}
