// Contrato da biblioteca de mídias (Rodada 4, Frente B): o que a tela recebe, o que a análise da IA grava e o que o
// motor lê. Sem dependência de servidor: a tela e os testes importam daqui.
import { z } from "zod";

/** "gerada_ia": foto nova do founder criada por IA a partir das fotos dele (Rodada 5), só depois de ele aprovar. */
export const ORIGENS_MIDIA = ["upload", "site", "instagram", "gerada_ia"] as const;
export type OrigemMidia = (typeof ORIGENS_MIDIA)[number];
export const STATUS_MIDIA = ["pendente", "analisada", "erro"] as const;
export type StatusMidia = (typeof STATUS_MIDIA)[number];
/** Quem aparece. "founder" só com confirmação ("sou eu" numa foto) ou quando bate com uma foto confirmada. */
export const PESSOAS_MIDIA = ["founder", "equipe", "cliente", "publico", "nenhuma", "desconhecido"] as const;
export type PessoasMidia = (typeof PESSOAS_MIDIA)[number];
export const MARCACOES_MIDIA = ["founder", "equipe", "nao_usar"] as const;
export type MarcacaoMidia = (typeof MARCACOES_MIDIA)[number];
/** Do que a foto trata: o negócio (trabalho, produto, evento, cliente), um retrato da pessoa ou a vida pessoal (lazer, viagem). */
export const CENAS_MIDIA = ["negocio", "retrato", "pessoal"] as const;
export type CenaMidia = (typeof CENAS_MIDIA)[number];
export const SERVE_PARA = ["capa", "bastidor", "citacao", "prova_social", "evento", "produto", "equipe", "fundo"] as const;
export type ServePara = (typeof SERVE_PARA)[number];

/** Lado maior do JPEG guardado. */
export const LADO_MAXIMO = 2048;
/** Arquivo cru aceito no envio direto ao bucket (o multipart para em 4 MB por causa do corpo da Vercel). */
export const MAX_BYTES_CRU = 15 * 1024 * 1024;
/** Corpo do multipart: abaixo dos 4,5 MB da Vercel. */
export const MAX_BYTES_MULTIPART = 4 * 1024 * 1024;
export const MAX_ARQUIVOS_POR_ENVIO = 10;
/** Quantas mídias uma leitura da biblioteca devolve (GET /api/conta/midias?limite=). A tela usa o mesmo teto. */
export const MAX_LISTAR_MIDIAS = 200;
/** Qualidade mínima (1 a 5) para a mídia entrar numa capa. */
export const QUALIDADE_MINIMA = 3;
/** Link assinado da lista e do arquivo. */
export const SEGUNDOS_LINK_LISTA = 3600;
export const SEGUNDOS_LINK_ARQUIVO = 600;

const fracao = z.number().min(0).max(1);
export const caixaSchema = z.object({ x: fracao, y: fracao, w: fracao, h: fracao });
export const pontoSchema = z.object({ x: fracao, y: fracao });
export type Caixa = z.infer<typeof caixaSchema>;
export type Ponto = z.infer<typeof pontoSchema>;

/** Leitura da IA como fica guardada (coluna midias.analise). Coordenadas em fração da imagem guardada. */
/**
 * Expressão e ângulo do rosto principal (Rodada 10, banca 3 do Prisma): com referências só de sorriso aberto, o
 * gerador envelhecia a pessoa nas fotos sérias e de perfil. As fotos novas do founder pedem as que faltam.
 */
export const EXPRESSOES_ROSTO = ["sorriso", "neutra", "outra"] as const;
export type ExpressaoRosto = (typeof EXPRESSOES_ROSTO)[number];
export const ANGULOS_ROSTO = ["frente", "tres_quartos", "perfil"] as const;
export type AnguloRosto = (typeof ANGULOS_ROSTO)[number];

export const analiseMidiaSchema = z.object({
  pessoas: z.enum(PESSOAS_MIDIA),
  quantas_pessoas: z.number().int().min(0).max(100),
  ambiente: z.string().max(80),
  marca_visivel: z.boolean(),
  clima: z.string().max(80),
  /** Uma frase, em português, do que a foto mostra. */
  descricao: z.string().min(1).max(300),
  /** Caixa do rosto principal, ou null sem rosto. */
  rosto: caixaSchema.nullable(),
  /** Onde o recorte centra: o centro do rosto ou do assunto. */
  foco: pontoSchema,
  serve_para: z.array(z.enum(SERVE_PARA)).max(6),
  qualidade: z.number().int().min(1).max(5),
  /** Texto legível na foto (crachá, placa, caneca), ou null. */
  texto_na_imagem: z.string().max(200).nullable(),
  /** Uma frase: um post que a foto sugere, sem inventar fato. */
  ideia_de_post: z.string().max(300),
  /**
   * Parte do original que é a foto (captura de tela sem a interface do celular), em fração do original. O arquivo
   * recortado fica à parte (caminhoDoRecorte); rosto e foco valem para ele. Ausente: a foto é o original inteiro.
   */
  recorte: caixaSchema.nullable().optional(),
  /** Ids das fotos "sou eu" que serviram de referência nesta análise: a mesma referência não paga reanálise. */
  referencias: z.array(z.string().max(40)).max(4).optional(),
  /** Do que a foto trata. Foto "pessoal" (lazer, viagem) só vai para post pessoal ou de bastidor. Ausente em leitura antiga. */
  cena: z.enum(CENAS_MIDIA).optional(),
  /** Marcas visíveis na foto, pelo nome lido (logo, caneca, uniforme, banner). */
  marcas: z.array(z.string().max(60)).max(4).optional(),
  /** Marca visível que não é a da conta (a tela mostra "aparece a marca X"); null quando não há. */
  marca_outra: z.string().max(60).nullable().optional(),
  /** A pessoa liberou a foto mesmo com a marca de outra empresa. */
  marca_liberada: z.boolean().optional(),
  /** A pessoa liberou a foto importada que não combina com o negócio ("Usar mesmo assim", Rodada 8.1). */
  negocio_liberado: z.boolean().optional(),
  /** Expressão do rosto principal (só com rosto visível). */
  expressao: z.enum(EXPRESSOES_ROSTO).optional(),
  /** Ângulo do rosto principal (só com rosto visível). */
  angulo: z.enum(ANGULOS_ROSTO).optional(),
  /** A leitura já pediu expressão e ângulo (Rodada 10): análise antiga sem isto é reanalisada se for "Sou eu". */
  leitura_rosto: z.literal(1).optional(),
  /**
   * Rodada 17 (decisão do Bruno, 07/10): só em foto do Instagram. A leitura achou o rosto parecido com o das fotos "Sou eu":
   * "pendente" é a pergunta "são você?" ainda sem resposta; "nao" é a resposta de que não é (não pergunta de novo). Nunca
   * vira "Sou eu" sozinha: no perfil há clientes, equipe e amigos. A foto só é do founder com a confirmação dele.
   */
  parece_founder: z.enum(["pendente", "nao"]).optional(),
});
export type AnaliseMidia = z.infer<typeof analiseMidiaSchema>;

/** Mídia como a tela recebe (GET/POST/PATCH /api/conta/midias). */
export interface Midia {
  id: string;
  origem: OrigemMidia;
  /** Link assinado curto (1 h). No editor, use src "midia:<id>" e /api/conta/midias/<id>/arquivo. */
  url: string | null;
  largura: number;
  altura: number;
  status: StatusMidia;
  erro: string | null;
  analise: AnaliseMidia | null;
  marcacao: MarcacaoMidia | null;
  /** Quem aparece, já com a marcação da pessoa valendo (para os selos da tela: "Você", "Equipe"...). */
  pessoas: PessoasMidia | null;
  usada_em: number;
  criado_em: string;
  /** Só com ?para=: quanto a mídia combina com o texto (0 a 1). */
  combina?: number;
  /** Só no envio: a foto já estava na biblioteca (mesmo arquivo, ou a mesma foto em outro tamanho ou formato). */
  repetida?: true;
  /**
   * Foto importada (site ou Instagram) que não combina com o negócio, pelo mesmo critério da capa: o motor não usa, e a
   * tela mostra no fim, em "Não combinam com o seu negócio", com "Usar mesmo assim" (Rodada 8.1).
   */
  fora_do_negocio?: true;
  /**
   * R17: foto do Instagram que parece ser do founder e ainda não foi confirmada. A tela pergunta "são você?" (PATCH
   * /api/conta/midias/<id> com { sou_eu: boolean }). Some quando ele responde.
   */
  pergunta_founder?: true;
}

/** Linha do banco sem o que a tela não vê (caminho, sha256, embedding). */
export interface MidiaGuardada extends Omit<Midia, "url" | "combina" | "pessoas" | "repetida" | "fora_do_negocio" | "pergunta_founder"> {
  caminho: string;
  url_origem: string | null;
  ultimo_uso: string | null;
  /** dHash do original (null em mídia anterior à coluna, até ser preenchido). */
  dhash?: string | null;
}

/** O recorte fica ao lado do original: midias/<ws>/<id>.jpg → midias/<ws>/<id>.recorte.jpg. */
export const caminhoDoRecorte = (caminho: string) => caminho.replace(/\.jpg$/, ".recorte.jpg");

/** Arquivo que a tela e o desenho usam: o recorte, quando a análise recortou; senão o original. */
export function caminhoVisivel(m: Pick<MidiaGuardada, "caminho" | "analise">): string {
  return m.analise?.recorte ? caminhoDoRecorte(m.caminho) : m.caminho;
}

/** Quem aparece, com a correção da pessoa valendo mais que a leitura da IA. */
export function pessoasDaMidia(m: Pick<MidiaGuardada, "analise" | "marcacao" | "origem">): PessoasMidia | null {
  if (m.marcacao === "founder" || m.marcacao === "equipe") return m.marcacao;
  // Criada com IA a partir das fotos "Sou eu": é o founder por construção.
  if (m.origem === "gerada_ia") return "founder";
  // Foto do site ou do Instagram só é do founder com a marcação da pessoa (vale também para leitura antiga).
  if (m.analise?.pessoas === "founder" && m.origem !== "upload") return "desconhecido";
  return m.analise?.pessoas ?? null;
}

/** Pode ir para um post (editor, painel Fotos): analisada, sem "não usar" e com qualidade suficiente. */
export function midiaUsavel(m: Pick<MidiaGuardada, "status" | "analise" | "marcacao">): boolean {
  return m.status === "analisada" && !!m.analise && m.marcacao !== "nao_usar" && m.analise.qualidade >= QUALIDADE_MINIMA;
}

/** O motor pode pôr sozinho na capa: usável e sem marca de outra empresa (a não ser que a pessoa tenha liberado). */
export function midiaParaCapaAutomatica(m: Pick<MidiaGuardada, "status" | "analise" | "marcacao">): boolean {
  return midiaUsavel(m) && (!m.analise!.marca_outra || m.analise!.marca_liberada === true);
}

/** Minúsculas, sem acento nem pontuação: para comparar nome de marca. */
export const nomeNormal = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Nome da conta sem protocolo, www e domínio ("https://metodo-claro.com.br" → "metodoclaro"), normalizado. */
export function nomeBase(t: string): string {
  return nomeNormal(t.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").replace(/(\.(com|net|org|io|ai|app|co|med|adv))?(\.[a-z]{2})?$/, ""));
}

/**
 * Primeira marca visível que não é da conta. A conta é reconhecida pelo nome da empresa (ou do perfil), com ou sem
 * espaço e acento, inteiro ou contido ("entre NOZ" é da NOZ). Sem nome da conta, null: não dá para comparar.
 */
export function marcaDeOutraEmpresa(marcas: string[], nomesDaConta: string[]): string | null {
  const conta = [...new Set(nomesDaConta.flatMap((n) => [nomeNormal(n), nomeBase(n)]))].filter((n) => n.length >= 3);
  if (!conta.length) return null;
  for (const marca of marcas) {
    const n = nomeNormal(marca);
    if (n.length < 2) continue;
    if (!conta.some((c) => n.includes(c) || (n.length >= 3 && c.includes(n)))) return marca.trim().slice(0, 60);
  }
  return null;
}

/** O que o CONTEXTO do motor recebe de cada mídia (`midias_founder`). */
export interface MidiaMotor {
  id: string;
  pessoas: PessoasMidia;
  /** Foto do founder criada com IA (aprovada por ele): nunca em post de prova nem de bastidor. */
  gerada_ia?: true;
  /** "pessoal" (lazer, viagem) só em post pessoal ou de bastidor. */
  cena?: CenaMidia;
  descricao: string;
  ideia_de_post: string;
  serve_para: ServePara[];
}

/**
 * Posição do recorte (object-position, 0 a 1) que mantém o rosto inteiro, com folga em cima para o cabelo, dentro de
 * uma caixa de aspecto `caixa.w / caixa.h` com a imagem em "cover". Sem rosto, centra no foco. Quando o rosto não
 * cabe inteiro (caixa muito mais larga que a foto), prioriza o topo da cabeça e os olhos.
 */
export function focoDoRecorte(img: { w: number; h: number }, analise: Pick<AnaliseMidia, "rosto" | "foco"> | null, caixa: { w: number; h: number }): Ponto {
  const padrao = analise?.foco ?? { x: 0.5, y: 0.5 };
  if (!(img.w > 0 && img.h > 0 && caixa.w > 0 && caixa.h > 0)) return padrao;
  // Escala do "cover" e o tamanho da janela visível, em fração da imagem.
  const escala = Math.max(caixa.w / img.w, caixa.h / img.h);
  const janelaW = Math.min(1, caixa.w / escala / img.w);
  const janelaH = Math.min(1, caixa.h / escala / img.h);
  const r = analise?.rosto;
  // Com rosto (a caixa já vai do topo do cabelo ao queixo): a área a proteger ganha 20% da altura dele de folga em
  // cima e 15% embaixo e dos lados.
  const alvo = r
    ? {
        x0: Math.max(0, r.x - r.w * 0.15), x1: Math.min(1, r.x + r.w * 1.15),
        y0: Math.max(0, r.y - r.h * 0.2), y1: Math.min(1, r.y + r.h * 1.15),
      }
    : null;
  const eixo = (janela: number, centro: number, a0: number | null, a1: number | null) => {
    const folga = 1 - janela;
    if (folga <= 1e-6) return 0.5;
    // Começo da janela centrada no foco, empurrado para conter o alvo; se o alvo não cabe, fica o começo dele.
    let inicio = centro - janela / 2;
    if (a0 !== null && a1 !== null) {
      if (a1 - a0 <= janela) inicio = Math.min(Math.max(inicio, a1 - janela), a0);
      else inicio = a0;
    }
    inicio = Math.min(Math.max(inicio, 0), folga);
    return inicio / folga;
  };
  const centro = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : padrao;
  return {
    x: arred(eixo(janelaW, centro.x, alvo?.x0 ?? null, alvo?.x1 ?? null)),
    y: arred(eixo(janelaH, centro.y, alvo?.y0 ?? null, alvo?.y1 ?? null)),
  };
}

const arred = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;

/** "midia:<uuid>" → uuid; qualquer outra coisa → null. */
export function idDoSrcMidia(src: string | null | undefined): string | null {
  const m = /^midia:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(src ?? "");
  return m ? m[1] : null;
}
