import { auditoriaFounderSchema } from "@/lib/auditoria-r22/contrato";
// Contrato entre o onboarding em camadas (interface) e o motor de posts (/api).
// Fonte: PROMPT_MOTOR_POSTS.md. Tudo aqui é opcional para o motor: ele funciona só com a leitura do site.
import type { Leitor } from "./leitor";
import type { TipoPauta } from "./rotacao";
import type { ItemRevisao } from "./revisao";
import type { PapelCena } from "./roteiro-regras";
import type { RegionalismoLido } from "./marca-voz";
import type { SemViral } from "@/lib/radar/sem-viral";
import type { AchadoRepeticao } from "@/lib/qualidade/repeticao-entre-posts";
import type { Arquetipo, EstiloVisual, OrigemNumero } from "@/lib/qualidade/avaliador/tipos";
import { z } from "zod";
import { contextoConfirmadoSchema, hexSchema } from "@/lib/contexto/contrato";
import { escolhasMockupsSchema } from "@/lib/mockups/contrato";
import { IDS_NICHO, type Analise, type Nicho, type PostGerado } from "@/lib/types";
import type { CapaReceita, FormatoAnalise, GatilhoCompartilhar, GatilhoSalvar } from "@/lib/radar/analise-contrato";
import type { DnaVisual, VideoLido, ViralApoio } from "@/lib/radar/dna-contrato";

import { FORMATOS_MOTOR, MAX_DESCRICAO_MATERIAL, MAX_OBSERVACAO_CHAMADAS, OBJETIVOS, OFERTAS_DIRECT, TIPOS_CHAMADA, type FormatoMotor, type Frequencia, type ObjetivoId, type OfertaDirect, type TipoChamada } from "./constantes";

export * from "./constantes";

const regua = z.coerce.number().min(0).max(1);
const respostaFounder = z.string().trim().max(600, "Cada resposta pode ter até 600 caracteres.").optional();

/**
 * "O que só você sabe": respostas curtas do founder, por texto ou áudio. Vira a primeira fonte de tema.
 * As três perguntas principais da tela são problema_cliente, objecao_cliente e diferencial. historia,
 * crenca_contraria e caso_com_numero ficam no bloco opcional "Para seus posts terem a sua cara".
 */
export const conhecimentoFounderSchema = z.object({
  /** O problema que a empresa resolve para o cliente, com as palavras do founder. */
  problema_cliente: respostaFounder,
  /** A dúvida ou objeção que mais aparece antes de alguém comprar. */
  objecao_cliente: respostaFounder,
  /** Por que o cliente escolhe a empresa e não outra opção. */
  diferencial: respostaFounder,
  /** No que o founder discorda do que todo mundo no mercado fala. */
  crenca_contraria: respostaFounder,
  /** Uma história real de um cliente ou do negócio. */
  historia: respostaFounder,
  /** Um resultado real, com número, que o founder já entregou. */
  caso_com_numero: respostaFounder,
});
export type ConhecimentoFounder = z.infer<typeof conhecimentoFounderSchema>;

/**
 * Rodada 19 (Onda 2b): uma fala real do founder, LIGADA AO CASO a que pertence. O que o founder ouviu de um cliente ou disse, literal, com quem falou em
 * termos genéricos ("uma cliente", "o gestor"). O nome de quem falou só vai ao modelo quando `pode_citar_nome` (padrão: não). A tela pede: o caso, a fala
 * e "posso citar este cliente pelo nome". O motor só usa com ALTERNANCIA=1 (src/lib/motor/falas.ts).
 */
export const falaRealSchema = z.object({
  /** Id estável da fala (a tela gera); sem ele, o motor usa f1, f2... pela ordem. */
  id: z.string().trim().min(1).max(40).optional(),
  /** A história a que a fala pertence, nas palavras do founder ("a cliente que ia trocar o aparelho que pingava"). */
  caso: z.string().trim().min(3, "Diga de que história é esta fala.").max(300),
  /** A fala literal, como foi dita (sem enfeitar). */
  fala: z.string().trim().min(5, "Escreva a fala como foi dita.").max(300),
  /** Quem falou, em termos genéricos ("uma cliente", "o gestor", "um paciente"). */
  quem: z.string().trim().min(2).max(80),
  /** O nome de quem falou: guardado para o founder; o motor só o vê com pode_citar_nome. */
  nome: z.string().trim().max(80).optional(),
  /** "Posso citar este cliente pelo nome": padrão não. */
  pode_citar_nome: z.boolean().default(false),
  /** O item da memória do founder a que a fala pertence (a tela preenche quando ele escolhe a história); a fala só vale na vaga que usa esse item. */
  memoria_id: z.string().trim().min(1).max(80).optional(),
  /** Onde o founder deu a fala: no onboarding ou ao aprovar um post. */
  origem: z.enum(["onboarding", "aprovacao"]).optional(),
});
export type FalaReal = z.infer<typeof falaRealSchema>;

/** De onde saiu o assunto do post. */
export const ORIGENS_TEMA = ["founder", "site", "noticia", "nicho"] as const;
export type OrigemTema = (typeof ORIGENS_TEMA)[number];
const arroba = z.string().trim().max(200).optional();

export const tomDeVozSchema = z.object({
  formal_descontraido: regua.default(0.5),
  tecnico_simples: regua.default(0.5),
  serio_humor: regua.default(0.3),
  cauteloso_provocador: regua.default(0.4),
});
export type TomDeVoz = z.infer<typeof tomDeVozSchema>;

/** Pilares de conteúdo de um perfil: os assuntos que ele sustenta. */
const pilaresSchema = z.array(z.string().trim().min(1).max(120)).max(8).default([]);
const linkPerfil = z.string().trim().url("O LinkedIn precisa ser um link completo, com https://.").max(500).optional();

/** Perfil de publicação do founder: quem assina os posts em primeira pessoa. */
export const perfilFounderSchema = z.object({
  nome: z.string().trim().max(120).optional(),
  instagram: arroba,
  linkedin_url: linkPerfil,
  x: arroba,
  tom: tomDeVozSchema.optional(),
  pilares: pilaresSchema,
});
export type PerfilFounder = z.infer<typeof perfilFounderSchema>;

/** Identidade visual da empresa para a arte (só no perfil da empresa). */
export const marcaPerfilSchema = z.object({
  cores: z.array(hexSchema).max(8).default([]),
  fontes: z.array(z.string().trim().min(1).max(200)).max(4).default([]),
});

/** Perfil de publicação da empresa: a voz da marca. */
export const perfilEmpresaSchema = z.object({
  nome: z.string().trim().max(300).optional(),
  instagram: arroba,
  linkedin_url: linkPerfil,
  tom: tomDeVozSchema.optional(),
  pilares: pilaresSchema,
  marca: marcaPerfilSchema.optional(),
});
export type PerfilEmpresa = z.infer<typeof perfilEmpresaSchema>;

/** Perfis salvos na conta. Opcional: sem conta, o motor segue só com `founder` e o resto das preferências. */
export const perfisSchema = z.object({
  founder: perfilFounderSchema.optional(),
  empresa: perfilEmpresaSchema.optional(),
});
export type Perfis = z.infer<typeof perfisSchema>;

/** O que a interface manda em POST /api/analyze no campo `preferencias` (telas 1, 2 e 3). */
const textoPesquisa = (max: number) => z.string().trim().max(max).default("");

/** Um tema que está rendendo no nicho, com a fonte achada na busca. */
export const itemEmAltaSchema = z.object({
  tema: z.string().trim().max(200),
  gancho: textoPesquisa(200),
  por_que: textoPesquisa(300),
  quem: textoPesquisa(100),
  url: z.string().trim().url().max(500).optional(),
});

/** Um post que está rendendo agora no nicho do cliente, achado na busca ao vivo. */
export const viralAoVivoSchema = z.object({
  gancho: z.string().trim().min(1).max(240),
  formato: textoPesquisa(40),
  rede: textoPesquisa(20),
  por_que: textoPesquisa(300),
  quem: textoPesquisa(100),
  url: z.string().trim().url().max(500).optional(),
});

/**
 * Pesquisa de mercado feita na web enquanto o founder responde as perguntas (POST /api/concorrentes).
 * Volta para o motor dentro das preferências: o que cada concorrente publica e o que está em alta no nicho.
 */
/** Rodada 19 (pesquisa a cada lote): os tipos de fato. "post_da_conta" vem do Instagram que o cron coletou, nunca da busca. */
export const TIPOS_DE_FATO = ["noticia", "premio", "numero", "nicho", "post_da_conta"] as const;
export type TipoDeFato = (typeof TIPOS_DE_FATO)[number];

/** Um fato real e público, sempre com o link e a data: a pesquisa só guarda o que a busca de fato devolveu. */
export const fatoPesquisadoSchema = z.object({
  titulo: z.string().trim().min(1).max(200),
  resumo: z.string().trim().min(1).max(400),
  url: z.string().trim().url().max(500),
  /** AAAA-MM-DD da publicação; vazio só no post da própria conta (o cron não guarda a data no acervo). */
  data: z.string().trim().max(10).default(""),
  tipo: z.enum(TIPOS_DE_FATO),
  sobre: z.enum(["empresa", "founder", "nicho"]).default("empresa"),
});
export type FatoPesquisado = z.infer<typeof fatoPesquisadoSchema>;

/** A pesquisa de uma conta: guardada por conta, vale 7 dias (ok), 2 (vazia) ou 1 hora (falhou). */
export const pesquisaDaContaSchema = z.object({
  feita_em: z.string().trim().max(40),
  status: z.enum(["ok", "vazia", "falhou"]),
  fatos: z.array(fatoPesquisadoSchema).max(14).default([]),
  buscas: z.number().int().min(0).max(20).default(0),
  custo_usd: z.number().min(0).max(5).default(0),
});
export type PesquisaDaConta = z.infer<typeof pesquisaDaContaSchema>;

export const pesquisaMercadoSchema = z.object({
  /** O mercado em uma frase, como a pesquisa entendeu. */
  mercado: textoPesquisa(300),
  /** Nicho da base curada que mais se aproxima. Vale mais que o palpite por palavra-chave. */
  nicho: z.enum(IDS_NICHO).optional(),
  concorrentes: z
    .array(z.object({ nome: z.string().trim().max(80), url: z.string().trim().url().max(500), o_que_publica: textoPesquisa(400) }))
    .max(6)
    .default([]),
  /** Temas e ganchos que estão rendendo com concorrentes e mídias do nicho, cada um com a fonte achada na busca. */
  em_alta: z.array(itemEmAltaSchema).max(8).default([]),
  /** Rodada 10: o que portais e imprensa escrevem sobre o setor. Contexto do mercado, nunca tema nem referência de post. */
  imprensa: z.array(itemEmAltaSchema).max(6).optional(),
  /** Posts de alto engajamento do nicho nos últimos 12 meses, da quarta busca. */
  virais_ao_vivo: z.array(viralAoVivoSchema).max(6).default([]),
});
export type PesquisaMercado = z.infer<typeof pesquisaMercadoSchema>;

/**
 * Rodada 14: "Quem aparece nas imagens" (escolha do founder na conta). "automatico" (padrão): no perfil do founder, ele
 * aparece pela foto real da biblioteca onde o viral mostra o criador; no perfil da empresa, pessoa genérica de IA. "eu":
 * o founder em toda lâmina com gente (sem foto dele, a lâmina sai sem rosto). "pessoas": pessoas genéricas de IA, nunca o
 * founder. "objetos": só objetos e lugares. Em qualquer escolha: nunca o rosto de outra pessoa real e nunca IA como prova.
 */
export const QUEM_APARECE = ["automatico", "eu", "pessoas", "objetos"] as const;
export type QuemAparece = (typeof QUEM_APARECE)[number];

/**
 * Rodada 15: o plano de chamadas da pauta (docs/rodada-15/plano-de-chamadas.md). "recomendado": o founder aceitou o
 * recomendado; "escolhido": ajustou. A soma das quantidades pode ser menor que a pauta (o resto o motor decide).
 * observacao: instrução livre do founder sobre como o público responde (vale acima das boas práticas, abaixo das regras
 * de fatos e das proibições). Ausente: o recomendado.
 */
export const planoChamadasSchema = z.object({
  modo: z.enum(["recomendado", "escolhido"]).default("recomendado"),
  chamadas: z
    .array(z.object({ tipo: z.enum(TIPOS_CHAMADA.map((t) => t.id) as [TipoChamada, ...TipoChamada[]]), quantidade: z.coerce.number().int().min(0).max(12) }))
    .max(TIPOS_CHAMADA.length)
    .default([]),
  observacao: z.string().trim().max(MAX_OBSERVACAO_CHAMADAS, `A observação pode ter até ${MAX_OBSERVACAO_CHAMADAS} caracteres.`).optional(),
  /**
   * Volta final (decisão do Bruno): o que o founder pode mandar no direct. "material" com a descrição do que ele manda
   * (o motor só usa material_dm com ela); "produto": o direct apresenta o produto; "nada" ou ausente: sem material_dm.
   */
  oferta_direct: z
    .object({
      tipo: z.enum(OFERTAS_DIRECT.map((o) => o.id) as [OfertaDirect, ...OfertaDirect[]]),
      descricao: z.string().trim().max(MAX_DESCRICAO_MATERIAL, `A descrição pode ter até ${MAX_DESCRICAO_MATERIAL} caracteres.`).optional(),
    })
    .optional(),
});
export type PlanoChamadas = z.infer<typeof planoChamadasSchema>;

export const preferenciasSchema = z.object({
  /** R22: destinos e limites declarados, opcionais; regras confirmadas não entram por esta entrada. */
  auditoria_founder: auditoriaFounderSchema.optional(),
  contexto_empresa: contextoConfirmadoSchema.optional(),
  perfil_alvo: z.enum(["founder", "empresa", "ambos"]).default("empresa"),
  /** Quem o founder/empresa quer atingir, em texto livre (vem pré-preenchido pela inferência e é editável). */
  publico_alvo: z.string().trim().max(300).optional(),
  founder: z
    .object({
      nome: z.string().trim().max(120).optional(),
      instagram: arroba,
      linkedin: arroba,
      x: arroba,
      /** Texto do "Fale 1 minuto" (transcrito no navegador) ou digitado. */
      transcricao_audio: z.string().trim().max(6000).optional(),
    })
    .default({}),
  objetivos: z.array(z.enum(OBJETIVOS.map((o) => o.id) as [ObjetivoId, ...ObjetivoId[]])).max(2).default([]),
  tom_de_voz: tomDeVozSchema.optional(),
  formatos_permitidos: z.array(z.enum(FORMATOS_MOTOR.map((f) => f.id) as [FormatoMotor, ...FormatoMotor[]])).default([]),
  frequencia_escolhida: z.enum(["leve", "constante", "intenso"]).optional(),
  /**
   * Duração dos vídeos (Rodada 8, escolha do founder): "padrao" 45 a 60 s (o padrão, sem escolha), "curto" 30 a 45 s.
   * Vai no pedido dos roteiros; o aviso de vídeo acima de 3 min é da tela de envio.
   */
  duracao_video: z.enum(["padrao", "curto"]).optional(),
  /** Rodada 14: quem aparece nas imagens dos posts (QUEM_APARECE). Ausente: automático. */
  quem_aparece: z.enum(QUEM_APARECE).optional(),
  /**
   * Rodada 9, as duas perguntas do onboarding que escolhem o estágio (docs/pesquisa/frequencia-ideal.md, 5.3): quanto
   * tempo por semana o founder tem e se grava vídeo falando para a câmera. "nao" faz a pauta sair sem roteiros de vídeo
   * (carrossel no lugar do Reel). Ver estagioSugerido em constantes.ts.
   */
  tempo_semana: z.enum(["ate_30", "ate_1h", "mais_1h"]).optional(),
  grava_video: z.enum(["sim", "nao"]).optional(),
  /**
   * Rodada 9: o registro no conselho que o nicho exige em anúncio (CRO, CRM, OAB...; registroDoNicho em
   * src/lib/conhecimento/registro.ts), pedido uma vez. O código troca por ele o [PREENCHER] de registro nas peças.
   */
  registro_profissional: z.string().trim().max(60).optional(),
  /**
   * Rodada 9: a última troca de frequência que o founder fez (o servidor grava ao salvar o contexto). O ajuste de 4
   * semanas da reunião de sexta usa para "uma mudança por vez" e para ver saturação depois de subir.
   */
  troca_frequencia: z.object({
    de: z.enum(["leve", "constante", "intenso"]),
    para: z.enum(["leve", "constante", "intenso"]),
    em: z.string().max(40),
  }).optional(),
  proibicoes: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
  inspiracoes: z
    .array(z.object({ url: z.string().trim().url().max(500), tipo: z.enum(["post", "perfil", "video"]).default("post") }))
    .max(3)
    .default([]),
  conhecimento_founder: conhecimentoFounderSchema.optional(),
  /** Rodada 19 (Onda 2b): as falas reais do founder, cada uma ligada ao caso dela (falaRealSchema). Só o motor com ALTERNANCIA=1 as usa. */
  falas_reais: z.array(falaRealSchema).max(30, "No máximo 30 falas.").optional(),
  /**
   * Rodada 17: uma das histórias que ficaram fora de posts anteriores ("Fazer um post sobre isso"). Vale só para esta
   * pauta: a primeira vaga de post a conta. Nunca é gravada na conta (contextoContaSchema a descarta).
   */
  historia_pedida: z.string().trim().max(300, "A história pedida pode ter até 300 caracteres.").optional(),
  /** Objetivo escrito pelo founder, além (ou no lugar) dos botões de objetivo. */
  objetivo_livre: z.string().trim().max(200, "O objetivo pode ter até 200 caracteres.").optional(),
  /** Para onde mandar quem gostar do post (agendamento, WhatsApp, cadastro). Posts de gerar_clientes terminam com esse link e UTM. */
  link_destino: z.string().trim().max(500).url("O link de destino precisa ser um endereço completo, com https://.").optional(),
  /** Concorrentes ou perfis que o founder acompanha (até 3 links). Só o motor usa, para achar ganchos e brechas; não aparece no resultado. */
  concorrentes: z.array(z.string().trim().url("Cada concorrente precisa ser um link completo.").max(500)).max(3).default([]),
  /** Perfis do Instagram que o founder admira (até 5, sem @, minúsculos). Entram no radar do nicho como sugeridos. */
  perfis_admirados: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9._]{1,30}$/, "Use só o @ do Instagram.")).max(5).optional(),
  /** Texto extraído do brand book (PDF lido no navegador) ou colado. */
  brand_book_texto: z.string().trim().max(20000).optional(),
  noticias: z
    .array(z.object({ titulo: z.string().trim().max(300), resumo: z.string().trim().max(1000).default(""), url: z.string().trim().url(), data: z.string().trim().max(40) }))
    .max(10)
    .default([]),
  pesquisa_mercado: pesquisaMercadoSchema.optional(),
  /**
   * Rodada 19: os fatos que a pesquisa a cada lote achou para esta conta (PESQUISA_LOTE=1). Só em memória, posto pela
   * engine; nunca salvo no contexto da conta (cache em tabela própria). Vai a ctx.noticias e às fontes da fidelidade.
   */
  pesquisa_lote: pesquisaDaContaSchema.optional(),
  /** Perfis de publicação (founder e empresa) vindos da conta. */
  perfis: perfisSchema.optional(),
  /**
   * Escolhas dos mockups do fim do onboarding ("gostei" / "não quero"): o motor prefere os tipos marcados e evita os
   * recusados, na primeira pauta e nas seguintes (src/lib/mockups/escolhas.ts). Ausente: a pessoa pulou.
   */
  mockups: escolhasMockupsSchema.optional(),
  /** Rodada 15: como o público responde a cada post desta pauta (plano de chamadas). Ausente: o recomendado. */
  plano_chamadas: planoChamadasSchema.optional(),
});
export type Preferencias = z.infer<typeof preferenciasSchema>;

/** Resposta de POST /api/inferir: o que a tela 2 mostra já preenchido, inferido do site sem IA. */
export interface SugestoesOnboarding {
  nicho: string;
  /** Público-alvo inferido do site, em uma frase editável. */
  publico_alvo: string;
  objetivos: ObjetivoId[];
  tom_de_voz: TomDeVoz;
  /** Frase de exemplo escrita no tom inferido (a interface também pode gerar a própria ao mexer nas réguas). */
  exemplo_tom: string;
  formatos: FormatoMotor[];
  frequencia: Frequencia;
  porque_frequencia: string;
}

/** Objetivo endereçado: todo post existe para fazer um público específico se reconhecer e agir. */
export interface Enderecamento {
  /** Id de OBJETIVOS que este post serve. */
  objetivo: ObjetivoId;
  /** Recorte concreto do público-alvo (ex.: "gestor comercial de PME que perde lead no WhatsApp"). */
  publico: string;
  /** A dor, desejo ou situação que faz esse público pensar "isso sou eu". */
  gatilho_identificacao: string;
  /** O que o post quer que essa pessoa faça depois de ler. */
  acao_esperada: string;
}

/** Estilo da imagem da capa. O mesmo que a direção de arte usa (src/lib/imagem/direcao.ts). */
export type EstiloCapa = "fotografia" | "ilustracao-3d" | "ilustracao-flat";

/** Uma origem real do post, para o "Veio de:" do cartão (src/lib/origens). */
export interface VeioDe {
  /** R20: "viral", o viral do radar de que o post nasceu (viral_origem), sem o @ do perfil. */
  tipo: "entrevista" | "fala" | "cadastro" | "documento" | "whatsapp" | "escrito" | "site" | "foto" | "noticia" | "nicho" | "viral";
  /** Curto, para a tela: "entrevista de 28/09", "sua fala de 27/09", "seu site", "foto sua". */
  rotulo: string;
  /** AAAA-MM-DD (horário de Brasília), quando a origem tem data. */
  data?: string;
  /** Onde a tela leva: o item da memória ("memoria-<id>") ou a foto ("midia-<id>") em "Sobre você". */
  item?: { aba: "memoria" | "fotos"; ancora: string };
}

/** Campos extras que o motor novo adiciona a cada post (todos opcionais para não quebrar demo e cache antigos). */
/** Rodada 10: quantas fotos e se um número, para quê ("o antes e depois desta semana") e a frase pronta. */
export interface PedidoKit {
  fotos: number;
  numero: boolean;
  para: string;
  texto: string;
}

/**
 * Rodada 14 ("quem fala assina"): quem assina a peça na arte. No print de tweet e em toda peça em primeira pessoa do
 * founder, é a PESSOA (nome e @ dela; foto da conta quando houver, como "midia:<id>"), nunca a marca. `selo`: o selo de
 * verificado (só se a conta da pessoa tiver; o motor não sabe e deixa false).
 */
export interface AutorPeca {
  nome: string;
  /** O @ real da pessoa ("@rodrigo.cobra"); "" sem @ real (a arte não desenha a linha do @; nunca montado do nome). */
  arroba: string;
  foto?: string;
  selo?: boolean;
}

/** Rodada 16 (texto claro): um termo do post e o que ele é, em palavras de quem lê. */
export interface TermoDoPost {
  termo: string;
  explicacao: string;
}

/**
 * Rodada 16 (consertos da v2, narração pelo papel): quem age na história, com o papel em palavras de quem lê ("a dona de
 * uma escola de inglês", "o labrador de uma cliente"). `quem` é o nome, quando há; sem nome, o próprio papel.
 */
export interface PersonagemDoPost {
  quem: string;
  papel: string;
}

/** Rodada 16 (texto claro): a dor por dentro (o que a pessoa pensa, como ela diria) e o que ela perde. */
export interface DorDoPost {
  pensa: string;
  perde: string;
}

export interface ExtrasPost {
  /** DECISOES_BRUNO_R20: imagens candidatas do site por lâmina e prova da seleção, sem certificar realidade. */
  fotos_laminas?: Record<string, string>;
  fotos_site_origens?: Record<string, import("@/lib/imagem/fotos-do-site").OrigemFotoSitePost>;
  /** R20: conferência final no servidor. Nunca é aceita da edição enviada pelo cliente. */
  fidelidade_publicacao?: import("@/lib/qualidade/fidelidade-bloqueante").EstadoFidelidadePublicacao;
  trilho?: "founder" | "empresa";
  /**
   * Rodada 15: carrossel de prints (fio). formato "carrossel", template "print-x", 2 a 10 lâminas, cada uma um tweet
   * de `autor` (slides[i].texto; titulo vazio; slides[i].cena opcional). Contrato: docs/rodada-15/contrato-fio.md.
   */
  fio?: true;
  /**
   * Rodada 15: o assunto que o estrategista do lote decidiu para o post (campo interno; o portão não cobra item para
   * salvar de um post cuja estratégia não salva por lista).
   */
  estrategia_assunto?: string;
  /** Rodada 15 (plano de chamadas): o tipo de chamada combinado para o post (o portão confere; a Onda C depende dele). */
  chamada_tipo?: TipoChamada;
  /** Volta final: o material que o founder descreveu para mandar no direct (só no post com material_dm). */
  material_descricao?: string;
  /** Rodada 14: quem assina a arte (a pessoa, no trilho do founder); ausente: a marca. */
  autor?: AutorPeca;
  /**
   * Rodada 14: o molde do gancho do viral principal com as lacunas ("{o que deu errado} custou {valor} ao {quem}"),
   * escrito pelo modelo antes de preencher com os fatos da empresa. Campo interno: o portão e o juiz conferem a
   * construção; o founder não vê.
   */
  molde_gancho?: string;
  /** Rodada 10: quem lê o post (motor/leitor.ts), decidido na pauta antes de escrever. */
  leitor?: Leitor;
  /** Rodada 10: o tipo do post na rotação de pauta da marca (motor/rotacao.ts). */
  tipo_pauta?: TipoPauta;
  /** Rodada 15B: o arquétipo do post (história, número, erro comum, confronto), em rotação por marca. */
  arquetipo?: Arquetipo;
  /** Rodada 15C, Fase 3: a forma aprovada pelo Bruno que o post segue (id de data/referencias-bruno/formas-aprovadas.json); a arte lê o mesmo id. */
  forma?: string;
  /** Rodada 19 (ALTERNANCIA=1): de onde veio a ideia do post (vivencia, post_que_rendeu, noticia, crenca_contraria, viral_radar) e o item dela (id do post do perfil, link da notícia). O próximo lote lê para alternar. */
  fonte_ideia?: string;
  fonte_ref?: string;
  /** Rodada 19, Onda 2 (repertório): ids das regras do motor que o estrategista escolheu para este post. O ciclo, as reescritas e o avaliador só levam estas (mais as "sempre"). Ausente: todas. */
  regras_usadas?: string[];
  /** Rodada 19, Onda 2b (falas reais): os ids das falas reais do founder que o post pôde citar (cada uma ligada ao caso dele). */
  falas_usadas?: string[];
  /** Rodada 15B: de onde veio cada número do post (auditoria; número sem origem zera no avaliador). */
  origem_numeros?: OrigemNumero[];
  /** Rodada 15B: o estilo único da imagem no post. */
  estilo_visual?: EstiloVisual;
  /** Rodada 15B: a nota do avaliador de 100 pontos (a última volta do ciclo) e o aviso quando ficou abaixo de 80. */
  avaliacao?: { nota: number; criterios: Record<string, number>; descontos: { criterio: string; pontos: number; motivo: string }[]; zerado: boolean; portao?: { regra: string; motivo: string }[]; voltas: number; aviso?: string };
  /** Rodada 10: o assunto central do post em 2 a 4 palavras ("acidez do solo"), para não repetir mais de 2 vezes em 15. */
  assunto?: string;
  /**
   * Rodada 10: o pedido do kit de prova para a tela (Vitral, B2). `texto` é igual a um item de precisa_revisao
   * (sugestão), e a tela põe o botão de mandar fotos nele.
   */
  pedido_kit?: PedidoKit;
  objetivo?: string;
  /** Quem deve se reconhecer neste post e por quê. Obrigatório em todo post gerado (IA, local ou demo normalizado). */
  enderecamento?: Enderecamento;
  formato_motor?: FormatoMotor;
  /** De onde veio o assunto. Ausente em demo e cache antigos: a interface trata como "site". */
  origem_tema?: OrigemTema;
  padrao_referencia?: { nome: string; fonte_url: string };
  chamada_final?: string;
  precisa_revisao?: string[];
  /** Rodada 8.1: os itens de precisa_revisao com o nível; só "bloqueia" tira a peça das prontas (src/lib/motor/revisao.ts). */
  revisao?: ItemRevisao[];
  /**
   * Rodada 9: id do princípio do cânone que o post seguiu (data/conhecimento/canone.json), entre os do pedido; null
   * quando não seguiu nenhum ou com CONHECIMENTO_ENABLED vazio. Peça antiga não tem o campo.
   */
  principio_aplicado?: string | null;
  /** Padrão viral que o post adaptou e de onde ele veio (busca ao vivo ou biblioteca curada). */
  padrao_viral?: { nome: string; origem: "ao_vivo" | "biblioteca" };
  /** Trecho do título da capa que a arte marca com a cor da marca. */
  destaque?: string;
  /** Direção de arte da imagem da capa, escrita pelo Claude junto com o post (em inglês). */
  direcao_capa?: { cena: string; estilo: EstiloCapa };
  /** Ids dos itens da memória do founder que o post usou (só com conta). */
  memoria_usada?: string[];
  /**
   * Rodada 16 (história verdadeira): de qual item da memória do founder veio o caso contado, com o trecho do item
   * (cortado pelo código, motor/origem-caso.ts). Só a página da amostra mostra nesta rodada; a tela do app não.
   */
  origem_caso?: { memoria_id: string; trecho: string };
  /**
   * Rodada 16 (conserto cirúrgico, motor/cirurgia.ts): as lâminas que a cirurgia reescreveu, os gatilhos, se trocou, a
   * nota antes e depois e o custo. Campo interno (auditoria e página da amostra).
   */
  cirurgia?: { laminas: number[]; legenda: boolean; gatilhos: string[]; trocou: boolean; nota_antes: number; nota_depois: number | null; abertos?: string[]; motivos_abertos?: string[]; dolares: number };
  /**
   * Rodada 16 (texto claro): o fio da história que o estrategista escolheu, numa frase (quem, o que aconteceu, por quê).
   * O avaliador compara com o resumo cego pelas lâminas. (O nome `fio` já é o fio de prints.)
   */
  fio_da_historia?: string;
  /** Rodada 16 (texto claro): os termos que alguém de fora pode não conhecer, com a explicação em palavras de gente. */
  termos?: TermoDoPost[];
  /** Rodada 16 (texto claro): a dor por dentro, como a pessoa diria (o que pensa), e o que ela perde. */
  dor?: DorDoPost;
  /** Rodada 16 (consertos da v2): quem age na história, cada um com o papel (o portão personagem-sem-papel confere). */
  personagens?: PersonagemDoPost[];
  /**
   * Rodada 16 (consertos da v2, uma história de cada vez): a segunda causa ou o segundo assunto que as fontes ofereciam
   * e ficou fora deste post; candidata a outro post (a pauta seguinte recebe pelo histórico da marca).
   */
  outra_historia?: string;
  /** Quando o post reconta uma história de uma das últimas pautas: o ângulo novo, nas palavras do modelo. */
  angulo_novo?: string;
  /**
   * Foto real da biblioteca de mídias da conta escolhida para a capa (só com conta). A tela desenha a capa com
   * "midia:<id>" no lugar da imagem por IA; o recorte segue o rosto lido pela análise.
   */
  midia_id?: string;
  /**
   * Rodada 17 (Frente C, docs/rodada-17/desenho-rosto-no-post.md): a foto do founder da biblioteca para a CAPA do carrossel,
   * decidida pelo engine na hora de gerar o lote (rosto/no-post.ts: real antes da IA aprovada, sem repetir no lote, no
   * máximo 2 de cada 3 capas no Automático). `null`: a pessoa tirou o rosto deste post (capa e chamada final). A rota de
   * imagem só confere (a foto é da conta, as travas passam) e aplica. Ausente: a regra nova não liga neste post.
   */
  rosto_midia_id?: string | null;
  /** R17: a foto cheia da chamada final (última lâmina), sempre diferente da da capa do mesmo post. */
  rosto_fecho_midia_id?: string;
  /**
   * R17: por que o rosto não entrou num post em que o founder conta: "sem_foto" (a conta não tem foto dele que sirva) ou
   * "foto_pequena" (as que tem são pequenas demais para a capa cheia). A tela mostra um aviso por lote pedindo a foto, e a
   * capa sai com a cena sem rosto, nunca com pessoa inventada.
   */
  pedido_rosto?: "sem_foto" | "foto_pequena";
  /** Post do founder sem rosto por falta de foto, e a conta autorizou fotos com IA: a tela pode oferecer criar uma (custa). */
  oferecer_foto_ia?: true;
  /** De onde veio o post, de verdade (entrevista, fala, site, foto...): o "Veio de:" do cartão. */
  veio_de?: VeioDe[];
  /**
   * Arte pronta em public/ (ex.: "/banca/noz/noz-1.png"). Enquanto o post não for personalizado (texto, cor,
   * template ou foto), ela aparece e é baixada no lugar do desenho de /api/render. Só é preenchida quando o PNG existe.
   */
  imagem?: string;
  /**
   * Carrossel pronto em public/ (demo dos jurados): as lâminas em ordem; a primeira é a capa (a mesma de `imagem`).
   * Vale nas mesmas condições de `imagem`: enquanto o post não for personalizado.
   */
  imagens?: string[];
  /**
   * "Por que este post", para o founder. frase: do motor (até 140 caracteres, sem porcentagem). prova: montada pelo
   * servidor com os números do radar ou da base (nunca escrita pela IA); sem dado, fica de fora.
   */
  por_que_este?: {
    frase: string;
    prova?: string;
    /** A limitação da prova numa nota curta à parte (ex.: ainda não é padrão comprovado no nicho). */
    nota_prova?: string;
  };
  /** Por que alguém salvaria este post (a tela mostra o rótulo; "nenhum" não aparece). */
  gatilho_salvar?: GatilhoSalvar;
  /** Por que alguém mandaria este post para outra pessoa. */
  gatilho_compartilhar?: GatilhoCompartilhar;
  /** Ids dos virais (radar ou curadoria) que o motor usou de referência, até 6: "Ver virais parecidos" começa por eles. */
  virais_ref?: string[];
  /**
   * Rodada 13 ("cada post nasce de um viral real"): o viral do radar de que este post nasceu. O motor seguiu o
   * mecanismo, o esqueleto (lâminas e pontes) e a capa dele, com os fatos e as palavras do founder. A arte escolhe o
   * molde por `capa`; o "Por que este post" mostra a miniatura e o número, nunca o @. Peça antiga não tem.
   */
  viral_origem?: ViralOrigem;
  /**
   * Rodada 19 (item 7): por que o post saiu SEM viral de origem, a etapa em que o pool de virais zerou para a vaga dele
   * (leitura do radar, análise, nicho e vizinhos, referência, linguagem, material, lote, casamento, estrategista ou
   * formato) com o caminho e os números, em português claro para o painel e para a prova. Só quando não há `viral_origem`.
   */
  sem_viral?: SemViral;
  /**
   * Rodada 19 (item 6): com a chave REPETICAO=1, o que este post repete de posts anteriores da marca ou do mesmo lote
   * (estrutura, jeito de abrir, frase, fecho, nome), do mais grave ao menos grave, com o post antigo. Só aviso: nada é
   * reescrito nem descartado. Ver qualidade/repeticao-entre-posts.ts.
   */
  repeticao?: AchadoRepeticao[];
  /**
   * Revisão da R13: a pauta marcou este post como o único do lote que pode terminar a legenda em lista numerada. O
   * conserto e a marcação da lista repetida mantêm a lista dele (não a do primeiro post).
   */
  pode_lista?: true;
}

/** O viral de origem de um post (Rodada 13). */
export interface ViralOrigem {
  /** Id do post em nicho_posts. */
  id: string;
  /** Nicho do viral; difere do nicho da conta quando veio emprestado de um vizinho. */
  nicho: Nicho;
  /** Veio de outro nicho, escolhido pela semelhança com a empresa (o nicho dela ainda não tem modelo que sirva). */
  emprestado: boolean;
  /** Rodada 19: veio só pela forma (a estrutura, o ritmo e o gancho; o assunto não): o nicho tem poucos modelos próprios. */
  so_forma?: true;
  formato: FormatoAnalise;
  /** O desenho da capa do viral: a arte escolhe o molde por ele. */
  capa: CapaReceita;
  /** "7x o normal do perfil"; null sem múltiplo. */
  numero: string | null;
  /** Caminho da miniatura no bucket do radar (a tela troca por URL assinada); null sem miniatura. */
  miniatura: string | null;
  publicado_em: string | null;
  /**
   * Rodada 13 (casamento empresa x viral): por que este viral casa com a empresa e com o assunto do post, numa frase
   * para o founder (até 160 caracteres, sem jargão). Ausente quando a escolha foi a determinística.
   */
  motivo?: string;
  /**
   * Rodada 14: o DNA visual do viral (estrutura de cada lâmina, moldura, papéis de cor, estilo da letra). A arte segue
   * a estrutura dele com a identidade da marca; ausente em peça antiga ou viral ainda sem DNA (aí vale `capa`).
   */
  dna?: DnaVisual;
  /** Rodada 14: a leitura do vídeo do Reels de origem (transcrição, 3 primeiros segundos, ritmo, viradas). */
  video?: VideoLido;
  /** Rodada 14: 2 ou 3 virais do mesmo nicho que confirmam o padrão do principal. */
  apoio?: ViralApoio[];
}

/**
 * Roteiro de vídeo curto para o founder gravar (Reels, TikTok, Shorts, vídeo do LinkedIn).
 * O resultado mostra só o que gravar e quando; a análise de virais e concorrência fica dentro do motor.
 */
export interface RoteiroVideo {
  id: string;
  /** Uma linha: do que o vídeo fala. */
  titulo: string;
  /** Rede onde publicar o vídeo. */
  rede: "instagram" | "linkedin" | "tiktok" | "youtube";
  /** Duração alvo, em segundos (15 a 90). */
  duracao_seg: number;
  /** O que falar nos primeiros 3 segundos, olhando para a câmera. */
  gancho: string;
  /**
   * Texto escrito na tela nos 3 primeiros segundos do vídeo, até 42 caracteres (decisão do Bruno depois da banca 2). A
   * edição do vídeo usa este quando o founder falou as palavras dele (src/lib/video/gancho.ts).
   */
  gancho_tela?: string;
  /**
   * Cenas em ordem, depois do gancho (o gancho não se repete aqui): o que falar; `tela`, só o texto que aparece escrito
   * no vídeo; `como_gravar`, só a instrução para o founder (o que mostrar, enquadramento). Pautas de antes da Rodada 8
   * podem ter a direção dentro de `tela` e o gancho como primeira cena (a tela trata as duas coisas).
   */
  cenas: {
    fala: string;
    tela?: string;
    como_gravar?: string;
    /** Rodada 16: o papel da cena na história (o caso, a dor por dentro, a virada, a causa, o que fazer); o portão confere a ordem. */
    papel?: PapelCena;
  }[];
  /** Última fala: o que a pessoa deve fazer depois de assistir. */
  chamada_final: string;
  /** Legenda para publicar junto. */
  legenda: string;
  /** Dica curta de gravação (lugar, enquadramento, o que ter à mão). */
  dica_gravacao?: string;
  origem_tema?: OrigemTema;
  enderecamento?: Enderecamento;
  padrao_referencia?: { nome: string; fonte_url: string };
  /** Quando gravar e publicar. `fonte` segue a mesma regra do calendário ("hipótese do nicho" sem dado real). */
  agenda?: { data: string; dia_semana: string; horario: string; fonte?: string };
  precisa_revisao?: string[];
  /** Rodada 8.1: os itens de precisa_revisao com o nível (src/lib/motor/revisao.ts). */
  revisao?: ItemRevisao[];
  /** Rodada 9: id do princípio do cânone que o roteiro seguiu, ou null (ver o do post). */
  principio_aplicado?: string | null;
  /** Prova do padrão de vídeo que o roteiro seguiu, com número real, montada pelo servidor (radar do nicho). */
  prova?: string;
  /** Rodada 13: o Reels do radar de que este roteiro nasceu (mecanismo e momentos dele, fatos do founder). */
  viral_origem?: ViralOrigem;
  /** Rodada 15, volta 2: o assunto que o estrategista do lote decidiu (campo interno; o gancho falado é protegido). */
  estrategia_assunto?: string;
  /** Rodada 10: o assunto central do vídeo em 2 a 4 palavras, para não repetir mais de 2 vezes em 15. */
  assunto?: string;
  /** Rodada 15B (Lente): o arquétipo do vídeo (história, número, erro comum, confronto), na rotação da marca. */
  arquetipo?: Arquetipo;
  /** Rodada 15B (Lente): o tipo da chamada final, do plano de chamadas da pauta (o portão confere). */
  chamada_tipo?: TipoChamada;
  /** Rodada 16: os itens da memória do founder que o roteiro usou (ids, como no post). */
  memoria_usada?: string[];
  /** Rodada 19, Onda 2 (repertório): ids das regras do motor que o estrategista escolheu para este roteiro (ausente: todas). */
  regras_usadas?: string[];
  /** Rodada 16: de qual item da memória veio o caso contado (o trecho é o texto do item, cortado pelo código). */
  origem_caso?: { memoria_id: string; trecho: string } | null;
}

/** Por que os posts publicados funcionaram ou não, a partir dos números que o founder informou. */
export interface Aprendizados {
  /** O que ficou acima da mediana do founder, com a métrica e o tamanho da amostra. */
  funcionou: string[];
  /** O que ficou abaixo da mediana do founder. */
  nao_funcionou: string[];
  /** O que muda neste lote por causa disso. */
  ajuste: string;
}

export interface BenchmarkConcorrente {
  url: string;
  nome: string;
  /** Formatos que aparecem no que foi lido (carrossel, vídeo curto, bastidor...). */
  formatos: string[];
  /** Tipos de gancho ou ângulos que eles usam. */
  angulos: string[];
  /** Uma frase: o que dá para aproveitar ou onde está a brecha. */
  oportunidade: string;
}

/** Resposta de POST /api/concorrentes: sugestões para a tela de ajustes e, quando houve busca na web, a pesquisa. */
export interface RespostaConcorrentes {
  sugestoes: SugestaoConcorrente[];
  pesquisa?: PesquisaMercado;
}

/** Uma sugestão de concorrente. */
export interface SugestaoConcorrente {
  nome: string;
  url: string;
  /** Por que parece concorrente ou referência. */
  motivo: string;
  /** "ia": sugerido pela IA a partir do site e do segmento. "base_nicho": perfil de referência da base curada. */
  fonte: "ia" | "base_nicho";
  /** Quanto a IA tem certeza de que é concorrente (mesmo público e mesma oferta). Ausente na base curada. */
  confianca?: "alta" | "media";
  /** A tela pode já deixar marcado: só concorrente com mesmo público, mesma oferta e confiança alta. */
  pre_marcar?: boolean;
}

/** O jeito regional lido (RegionalismoLido, marca-voz.ts) como vem gravado na análise; valor estragado não passa. */
export const regionalismoLidoSchema = z.object({
  jeito: z.string().min(1).max(80),
  marcas: z.array(z.string().max(40)).max(40),
  origem: z.enum(["founder", "contexto", "conta"]),
});

/** Campos extras que o motor novo adiciona à análise. */
export interface ExtrasAnalise {
  /** Snapshot das fontes usadas na conferência, somente com FIDELIDADE_BLOQUEANTE=1. */
  fontes_fidelidade?: { textos: string[]; conta: import("@/lib/qualidade/fidelidade-juiz").ContaDoJuiz };
  /**
   * Rodada 10: a empresa é "outro" e não tem nicho vizinho. O campo `nicho` da análise só existe porque o tipo exige um
   * nicho da lista: nenhuma tela mostra, nenhuma referência ou virais parecidos se busca por ele.
   */
  sem_nicho?: true;
  /**
   * Pauta antecipada (onboarding) que ainda não foi confirmada pelo clique: o que o registro do lote precisa na
   * confirmação (POST /api/analyze/confirmar). Sai na confirmação.
   */
  antecipada?: { regras: number; exemplos: number };
  contexto_inferido?: { nicho: string; publico: string; tom_resumo: string; objetivos: string[]; confianca: "alta" | "media" | "baixa" };
  por_rede?: { rede: string; papel: string }[];
  comentario_frequencia?: string;
  o_que_aprendi?: string;
  perfil_alvo?: Preferencias["perfil_alvo"];
  /** Roteiros de vídeo para gravar. Ausente em demo e cache antigos. */
  roteiros?: RoteiroVideo[];
  /** A análise foi montada sem site, só com o que o founder contou. */
  sem_site?: boolean;
  /** Ausente quando nenhum post publicado tem alcance informado. */
  aprendizados?: Aprendizados;
  /**
   * O que os concorrentes informados fazem, lido da página pública deles na mesma chamada de IA.
   * Sem número de desempenho: as redes não liberam esses dados. A aba de resultados marca isso.
   */
  benchmark_concorrentes?: BenchmarkConcorrente[];
  /**
   * Rodada 17: o jeito regional de falar que o motor leu para esta pauta (lerRegionalismo, marca-voz.ts): a marcação do
   * founder, o contexto da marca ou as legendas do Instagram, nessa ordem. A tela "Sobre você" mostra o que veio das
   * legendas (origem "conta") para o founder confirmar ou corrigir. Ausente: o motor não leu regionalismo.
   */
  regionalismo_lido?: RegionalismoLido;
}

export const CHAVES_CONHECIMENTO = ["problema_cliente", "objecao_cliente", "diferencial", "crenca_contraria", "historia", "caso_com_numero"] as const;

/** Só as respostas preenchidas; null quando o founder pulou as três. */
export function conhecimentoPreenchido(c?: ConhecimentoFounder | null): ConhecimentoFounder | null {
  if (!c) return null;
  const out: ConhecimentoFounder = {};
  for (const k of CHAVES_CONHECIMENTO) {
    const v = c[k]?.trim();
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Eventos da geração ao vivo (POST /api/analyze com `stream: true`), um por linha de NDJSON.
 * `previa` diz se o post veio da escrita ao vivo da IA (true) ou saiu pronto no fim (demo, cache, motor local).
 */
/** Partes da análise que ainda mudam depois de "posts_prontos" (vêm da chamada do resto). */
export type FaltandoAoVivo = "calendario" | "roteiros" | "estrategia" | "benchmark";

export type EventoAoVivo =
  | { tipo: "inicio"; concorrentes: string[]; em_alta: string[]; virais_ao_vivo: number; preenchimento?: string }
  | { tipo: "escrevendo"; indice: number; gancho: string | null }
  /**
   * Post pronto. No motor em paralelo ele sai já checado (checado: true: tiques, português, números, saúde, títulos),
   * com o mesmo id da pauta final; a checagem do lote ainda pode mexer em 1 ou 2 posts, e a análise do posts_prontos
   * manda. previa: true pede a capa na tela ao vivo.
   */
  | { tipo: "post"; indice: number; post: PostGerado; previa: boolean; checado?: boolean }
  /**
   * Motor em paralelo: o post acabou de ser escrito e vai para a checagem. Só para a tela começar a pintar a capa
   * (direcao_capa, formato, template); o texto dele ainda não é o final e não deve aparecer. Mesmo id do post final.
   */
  | { tipo: "capa"; indice: number; post: PostGerado }
  /**
   * Motor em paralelo: todos os posts prontos e checados, antes do resto. A análise já é usável, com o mesmo id e
   * os mesmos posts (ids e textos) da final; calendário e roteiros provisórios. O "final" vem depois, completo.
   */
  | { tipo: "posts_prontos"; analise: Analise; faltando: FaltandoAoVivo[] }
  | { tipo: "final"; analise: Analise }
  | { tipo: "erro"; mensagem: string; codigo?: string };

/** O que o motor emite enquanto escreve. */
export type EventoDoMotor = Extract<EventoAoVivo, { tipo: "escrevendo" | "post" | "capa" | "posts_prontos" }>;
