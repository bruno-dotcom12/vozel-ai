// Contrato do vídeo por envio e da entrevista em conversa (Rodada 7): o que a tela recebe, o que a edição automática
// grava e o que o render obedece. Sem dependência de servidor: as telas, a edição e os testes importam daqui.
// Fluxo: POST /api/conta/videos/envio (links assinados do R2) -> PUT das partes direto no R2 -> POST
// /api/conta/videos/{id}/pronto -> transcrição + edição automática -> GET/PUT /api/conta/videos/{id}/edicao ->
// POST /api/conta/videos/{id}/render -> MP4 (link assinado) -> publicar Reels pela Zernio (checagens da Rodada 5).
import { z } from "zod";
import { IDS_DE_RECEITA_DE_LEGENDA } from "./legenda-catalogo-ids";

// ---------------------------------------------------------------------------------------------------------------
// Envio

/**
 * enviando: partes indo para o R2. transcrevendo: áudio extraído e em transcrição. editando: edição automática rodando.
 * pronto: edição automática pronta para o founder revisar. renderizando / renderizado: MP4 final. erro: ver `erro`.
 */
export const ESTADOS_VIDEO = ["enviando", "transcrevendo", "editando", "pronto", "renderizando", "renderizado", "erro"] as const;
export type EstadoVideo = (typeof ESTADOS_VIDEO)[number];

/** Até 500 MB por vídeo, direto do navegador para o R2 (não passa pela Vercel). */
export const MAX_BYTES_VIDEO = 500 * 1024 * 1024;
/** Até 10 min de vídeo enviado. */
export const MAX_DURACAO_ENVIO_S = 600;
/** Clipes do negócio (loja, produto, rotina): até 8, curtos e leves, usados como imagem de apoio no vídeo. */
export const MAX_CLIPES = 8;
export const MAX_DURACAO_CLIPE_S = 60;
export const MAX_BYTES_CLIPE = 200 * 1024 * 1024;
/** Formatos do celular: mp4 e mov (inclusive HEVC dentro deles), m4v, webm e 3gp. */
export const TIPOS_VIDEO = ["video/mp4", "video/quicktime", "video/x-m4v", "video/webm", "video/3gpp"] as const;
export type TipoVideo = (typeof TIPOS_VIDEO)[number];
export const EXTENSOES_VIDEO = ["mp4", "mov", "m4v", "webm", "3gp"] as const;
/** Tamanho de cada parte do envio (a última pode ser menor). 500 MB = 50 partes. */
export const TAMANHO_PARTE = 10 * 1024 * 1024;
/** Validade dos links assinados de envio (cada parte) e de leitura (prévia, MP4). */
export const SEGUNDOS_LINK_ENVIO = 3600;
export const SEGUNDOS_LINK_LEITURA = 3600;

/** Vídeo como a tela recebe (GET /api/conta/videos e /api/conta/videos/{id}). */
export interface VideoEnvio {
  id: string;
  conta_id: string;
  /** Chave do original no R2: videos/<conta>/<id>/original.<ext>. */
  r2_key: string;
  /** Nome do arquivo como veio do celular. */
  nome: string;
  bytes: number;
  /** Lidos pelo navegador antes do envio (null quando o navegador não conseguiu ler, ex.: HEVC no Chrome). */
  duracao_s: number | null;
  largura: number | null;
  altura: number | null;
  estado: EstadoVideo;
  /** Mensagem curta para a tela quando estado = "erro". */
  erro?: string | null;
  /** Roteiro que o founder gravou (quando veio de um roteiro): a edição usa o gancho_tela e as cenas dele. */
  roteiro_id?: string | null;
  /** Post da pauta a que o vídeo pertence. */
  post_id?: string | null;
  /**
   * A edicao.versao que o MP4 atual renderizou (null sem MP4). O MP4 vale para publicar quando estado = "renderizado"
   * e mp4_versao = edicao.versao; durante um render novo, o mp4_url pode ser o anterior.
   */
  mp4_versao?: number | null;
  /** "clipe": vídeo curto do negócio que só apoia outros vídeos (R22): nunca é editado, renderizado nem listado na galeria. */
  finalidade?: "clipe";
  criado_em: string;
  atualizado_em: string;
}

/** POST /api/conta/videos/envio. */
export const envioPedidoSchema = z.object({
  nome: z.string().trim().min(1).max(200),
  bytes: z.number().int().positive().max(MAX_BYTES_VIDEO, "O vídeo pode ter até 500 MB."),
  tipo: z.enum(TIPOS_VIDEO, { error: "Envie um vídeo em mp4 ou mov." }),
  duracao_s: z.number().positive().max(MAX_DURACAO_ENVIO_S, "O vídeo pode ter até 10 minutos.").nullable().optional(),
  largura: z.number().int().positive().max(8192).nullable().optional(),
  altura: z.number().int().positive().max(8192).nullable().optional(),
  roteiro_id: z.string().trim().max(80).nullable().optional(),
  post_id: z.string().trim().max(80).nullable().optional(),
  /** "clipe": vídeo curto do negócio que apoia o vídeo principal (R22). Ausente: o vídeo principal. */
  finalidade: z.enum(["clipe"]).optional(),
});
export type EnvioPedido = z.infer<typeof envioPedidoSchema>;

/**
 * Envio em partes (multipart do R2): o navegador faz PUT do pedaço `bytes[(numero-1)*tamanho_parte, numero*tamanho_parte)`
 * em cada `url`, sem cabeçalho extra. Não precisa ler o ETag: o servidor lista as partes no /pronto.
 */
export interface EnvioPartes {
  upload_id: string;
  tamanho_parte: number;
  total_partes: number;
  /** Só as partes que faltam enviar. */
  partes: { numero: number; url: string }[];
  /** Partes que o R2 já recebeu (no retomar). */
  enviadas: number[];
  /** ISO: depois disso, peça links novos em GET /api/conta/videos/{id}/envio. */
  expira_em: string;
}

/** Resposta de POST /api/conta/videos/envio. */
export interface EnvioResposta {
  video: VideoEnvio;
  envio: EnvioPartes;
}
// Retomar: GET /api/conta/videos/{id}/envio -> EnvioPartes (links novos só das partes que faltam).
// Cancelar: DELETE /api/conta/videos/{id} (aborta o envio no R2 e apaga o registro).

/** POST /api/conta/videos/{id}/pronto (corpo vazio) -> { video } com estado "transcrevendo". A tela acompanha pelo GET. */
export interface ProntoResposta {
  video: VideoEnvio;
}

// ---------------------------------------------------------------------------------------------------------------
// Transcrição com tempo por palavra

export const PROVEDORES_TRANSCRICAO_VIDEO = ["whisper-1", "scribe"] as const;
export type ProvedorTranscricaoVideo = (typeof PROVEDORES_TRANSCRICAO_VIDEO)[number];

export const palavraSchema = z.object({
  texto: z.string(),
  ini_ms: z.number().int().min(0),
  fim_ms: z.number().int().min(0),
  /** 0 a 1, quando o provedor informa. */
  confianca: z.number().min(0).max(1).optional(),
});
export type Palavra = z.infer<typeof palavraSchema>;

export const transcricaoSchema = z.object({
  provedor: z.enum(PROVEDORES_TRANSCRICAO_VIDEO),
  /** "pt", "en"... */
  idioma: z.string().max(10),
  /** Em ordem. O `indice` das correções da legenda é a posição aqui. */
  palavras: z.array(palavraSchema),
  texto: z.string(),
});
export type Transcricao = z.infer<typeof transcricaoSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Edição (o que a tela mostra e o render obedece)

/** destaque: palavra falada na cor da marca (padrão). frase: frase limpa. caixa: fundo atrás. salta: karaokê com
 * escala. discreta: pequena no rodapé da área segura. */
export const ESTILOS_LEGENDA = ["destaque", "frase", "caixa", "salta", "discreta"] as const;
export type EstiloLegenda = (typeof ESTILOS_LEGENDA)[number];
export const ESTILO_LEGENDA_PADRAO: EstiloLegenda = "destaque";

/** O gancho escrito na tela fica nos 3 primeiros segundos. */
export const MAX_GANCHO_MS = 3000;
export const DURACAO_ALVO_PADRAO_S = { min: 30, max: 45 } as const;
export const DURACAO_ALVO_LIMITES_S = { min: 15, max: 90 } as const;

const ms = z.number().int().min(0);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor em #RRGGBB.");

// ---------- Estilo de edição (Rodada 14B: as "skills" do editor, nos 5 eixos) ----------

/** Os estilos prontos (estilos-edicao.ts): cada um fixa os 5 eixos; o viral de origem escolhe, o nicho é a reserva. */
export const IDS_ESTILO_EDICAO = ["conversa-rapida", "mentor-firme", "calmo-editorial", "bastidor", "impacto"] as const;
export type IdEstiloEdicao = (typeof IDS_ESTILO_EDICAO)[number];
/** Ritmo: quanto de pausa fica entre as falas (o respiro antes da virada e do número fica maior). */
export const NIVEIS_RITMO = ["calmo", "normal", "rapido"] as const;
export type NivelRitmo = (typeof NIVEIS_RITMO)[number];
/** Movimento: o zoom de ênfase (punch-in) nas frases fortes e o reenquadre quando a imagem fica parada demais. */
export const NIVEIS_MOVIMENTO = ["nenhum", "suave", "forte"] as const;
export type NivelMovimento = (typeof NIVEIS_MOVIMENTO)[number];
export const TAMANHOS_LEGENDA = ["menor", "normal", "maior"] as const;
export type TamanhoLegenda = (typeof TAMANHOS_LEGENDA)[number];
/** Fundo do gancho na tela: caixa (claro, escuro ou na cor da marca), só contorno ou só sombra. */
export const FUNDOS_GANCHO = ["caixa", "contorno", "sombra"] as const;
export const TONS_CAIXA_GANCHO = ["claro", "escuro", "marca"] as const;
/** Grifo da palavra que importa no gancho: na cor da marca, marca-texto (caixa só atrás dela) ou nenhum. */
export const GRIFOS_GANCHO = ["cor", "marca-texto", "nenhum"] as const;

export const estiloEdicaoSchema = z.object({
  id: z.enum(IDS_ESTILO_EDICAO),
  /** viral: lido do Reels que originou o roteiro; nicho: reserva; padrao: sem nenhum dos dois; founder: ele pediu. */
  origem: z.enum(["viral", "nicho", "padrao", "founder"]),
  /** Uma frase para a tela ("Segue o ritmo do Reels de origem: fala para a câmera, 3 cortes a cada 10 s"). */
  por_que: z.string().trim().max(200),
  ritmo: z.enum(NIVEIS_RITMO),
  movimento: z.enum(NIVEIS_MOVIMENTO),
  legenda_tamanho: z.enum(TAMANHOS_LEGENDA),
  /** Tempo máximo de uma página da legenda (claude-shorts: 600 a 1.500 ms). */
  legenda_janela_ms: z.number().int().min(600).max(2000),
  /** Número e palavra forte da legenda ficam maiores (e na cor da marca quando o estilo não destaca a falada). */
  palavra_chave: z.boolean(),
  /** O gancho escrito na tela com a letra e o grifo do viral, traduzidos para a marca. */
  gancho: z.object({
    fonte: z.string().trim().min(1).max(80),
    posicao: z.enum(["topo", "centro"]),
    fundo: z.enum(FUNDOS_GANCHO),
    tom: z.enum(TONS_CAIXA_GANCHO),
    caixa_alta: z.boolean(),
    grifo: z.enum(GRIFOS_GANCHO),
  }),
  /** O Reels que deu o estilo (para a tela e para medir). */
  viral: z.object({ id: z.string().trim().max(80), cena: z.string().trim().max(40), cortes_por_10s: z.number().min(0).max(30) }).nullable().optional(),
});
export type EstiloEdicaoDaEdicao = z.infer<typeof estiloEdicaoSchema>;

export const trechoSchema = z
  .object({ ini_ms: ms, fim_ms: ms })
  .refine((t) => t.fim_ms > t.ini_ms, "O trecho precisa terminar depois de começar.");
export type Trecho = z.infer<typeof trechoSchema>;

export const edicaoVideoSchema = z
  .object({
    /** Sobe a cada gravação; o PUT com versão antiga recebe 409 (outra aba ou a edição automática mexeu). */
    versao: z.number().int().min(1),
    /** O que fica, em ordem, no tempo do original. Cortes = o que ficou de fora. */
    trechos: z.array(trechoSchema).min(1).max(400),
    /** Texto do gancho escrito na tela, sempre a partir do 0 do vídeo final, até 3 s. */
    gancho_tela: z.object({
      texto: z.string().trim().max(90),
      /** Banca 13: a parte do gancho grifada na cor de acento (1 a 3 palavras seguidas, copiadas do texto); sem ela, o grifo automático de sempre. */
      grifo: z.string().trim().max(40).optional(),
      ini_ms: z.literal(0),
      fim_ms: z.number().int().min(500).max(MAX_GANCHO_MS),
      /**
       * Quando o gancho foi reescrito pela IA a partir da fala (sem roteiro): o padrão de gancho dos Reels do nicho que
       * ela seguiu, com a prova (o Reels do radar e os números dele, vindos do banco) e o porquê, como o por_que_este
       * dos posts. Ausente no gancho do roteiro ou na primeira ideia dita.
       */
      padrao: z
        .object({
          nome: z.string().trim().min(1).max(80),
          prova: z.object({
            usuario: z.string().trim().max(60),
            multiplo: z.number().min(0).nullable(),
            visualizacoes: z.number().int().min(0).nullable(),
            permalink: z.string().trim().max(500).nullable(),
          }),
          por_que: z.string().trim().min(1).max(220),
        })
        .optional(),
      /**
       * Sem roteiro e sem trecho da fala que se sustente sozinho (critério em gancho-ia.ts), o texto fica "" e a tela
       * pede "Escreva o gancho" com estas sugestões de padrão do nicho: `modelo` com lacunas entre colchetes ("O erro
       * que [quem] mais comete com [assunto]"), `exemplo` de um Reels do radar, `prova` como a do `padrao`. Até 3.
       * Ficam na edição (voltam no GET e no PUT). Gancho com lacuna "[..]" nunca vai para a tela nem para o render.
       */
      sugestoes: z
        .array(
          z.object({
            nome: z.string().trim().min(1).max(80),
            modelo: z.string().trim().min(1).max(120),
            exemplo: z.string().trim().max(200).optional(),
            prova: z
              .object({
                usuario: z.string().trim().max(60),
                multiplo: z.number().min(0).nullable(),
                visualizacoes: z.number().int().min(0).nullable(),
                permalink: z.string().trim().max(500).nullable(),
              })
              .optional(),
          }),
        )
        .max(3)
        .optional(),
    }),
    legenda: z.object({
      estilo: z.enum(ESTILOS_LEGENDA),
      cor_destaque: hex,
      /** Família da fonte da marca (a mesma do render dos posts). */
      fonte: z.string().trim().min(1).max(80),
      palavras_por_bloco: z.number().int().min(2).max(4),
      /** Banca 12 (Reel DeK988mxoYq): hierarquia de escala; palavras (índice na transcrição) que aparecem sozinhas, 2 a 5 vezes maiores, no instante em que são ditas. */
      impactos: z.array(z.object({ indice: z.number().int().min(0), escala: z.number().min(2).max(5) })).max(12).optional(),
      /** Banca 12: preferência de posição da receita da legenda ("peito" = logo abaixo do queixo; "terco_inferior" = a base de sempre); o rosto continua mandando. */
      posicao: z.enum(["peito", "terco_inferior"]).optional(),
      /** Banca 12: a receita do catálogo de legendas dos virais (legenda-catalogo.ts): fonte, tamanho, caixa e o mecanismo do grifo palavra a palavra. Sem ela, o estilo de sempre. */
      receita: z.enum(IDS_DE_RECEITA_DE_LEGENDA).optional(),
      /** Banca 13: o tamanho da legenda da receita em % do padrão (100 = o da receita; 70 a 160): o founder escolhe na edição e o vídeo muda sozinho. */
      tamanho_pct: z.number().min(70).max(160).optional(),
      /** Banca 14: a receita que o motor recomendou para a fala (a tela marca "Recomendada"); a escolhida do founder fica em `receita`. */
      receita_recomendada: z.enum(IDS_DE_RECEITA_DE_LEGENDA).optional(),
      receita_motivo: z.string().trim().max(200).optional(),
      /** Banca 12: palavras (índice na transcrição) que a receita "acende e itálico serifado" escreve em serifa itálica. */
      conceitos: z.array(z.number().int().min(0)).max(40).optional(),
      /** Palavra corrigida pelo founder: `indice` na transcrição.palavras, `texto` novo ("" apaga a palavra da legenda). */
      correcoes: z.array(z.object({ indice: z.number().int().min(0), texto: z.string().trim().max(40) })).max(2000),
    }),
    /** Banca 14: a música do vídeo. `ativa` (padrão ligada) e a faixa do banco licenciado (musica-faixas.json); `faixa: null` = a recomendada pelo tom. Mudar aqui gera o MP4 de novo, como qualquer edição. */
    musica: z.object({ ativa: z.boolean(), faixa: z.string().trim().min(1).max(40).nullable() }).optional(),
    /** Banca 14: o som de teclado do vídeo (camada à parte da música); `false` = sem tique, ausente = ligado. */
    tique_teclado: z.boolean().optional(),
    duracao_alvo_s: z.number().int().min(DURACAO_ALVO_LIMITES_S.min).max(DURACAO_ALVO_LIMITES_S.max),
    /** Quadro da capa (tempo no original) e o texto escrito nela. */
    capa: z.object({
      quadro_ms: ms,
      texto: z.string().trim().max(90),
      /**
       * Onde está o rosto no quadro da capa (% da altura do quadro sem o recorte), medido pelo servidor (Lente,
       * capa-rosto.ts) para o título não cobrir os olhos. Vale só para o quadro de `quadro_ms`; outro quadro: posição
       * padrão até medir de novo.
       */
      rosto: z.object({ quadro_ms: ms, topo_cabeca: z.number().min(0).max(100), olhos: z.number().min(0).max(100), queixo: z.number().min(0).max(100) }).optional(),
    }),
    /** Aparar começo e fim, no tempo do original: vale por cima dos trechos. */
    aparar: z.object({ inicio_ms: ms, fim_ms: ms }),
    /**
     * Rodada 14B: o estilo de edição (ritmo, legenda, movimento, composição do gancho) escolhido pelo viral de origem
     * ou pelo nicho. Ausente em edição antiga: vale o visual de antes (gancho em caixa branca, sem zoom).
     */
    estilo_edicao: estiloEdicaoSchema.optional(),
  })
  .refine((e) => e.aparar.fim_ms > e.aparar.inicio_ms, { message: "O fim precisa vir depois do começo.", path: ["aparar"] });
export type EdicaoVideo = z.infer<typeof edicaoVideoSchema>;

/** GET /api/conta/videos/{id}/edicao e resposta do PUT. `aviso`: ex. "O vídeo ficou com 58 s; o alvo é 30 a 45 s." */
export interface EdicaoResposta {
  edicao: EdicaoVideo;
  transcricao: Transcricao;
  /** Duração do vídeo final com os trechos e o aparar valendo. */
  duracao_final_s: number;
  aviso?: string | null;
}

/** Trechos com o aparar aplicado (o que o render e a prévia tocam), em ordem. */
export function trechosFinais(e: Pick<EdicaoVideo, "trechos" | "aparar">): Trecho[] {
  const { inicio_ms, fim_ms } = e.aparar;
  return e.trechos
    .map((t) => ({ ini_ms: Math.max(t.ini_ms, inicio_ms), fim_ms: Math.min(t.fim_ms, fim_ms) }))
    .filter((t) => t.fim_ms > t.ini_ms);
}

/** Duração do vídeo final, em ms. */
export function duracaoFinalMs(e: Pick<EdicaoVideo, "trechos" | "aparar">): number {
  return trechosFinais(e).reduce((s, t) => s + (t.fim_ms - t.ini_ms), 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Render

/** Saída do render: 1080x1920 H.264 + AAC, áudio a -14 LUFS, legenda fora da área dos botões do Reels. */
export const RENDER = {
  largura: 1080,
  altura: 1920,
  video: "h264",
  audio: "aac",
  lufs: -14,
  /** Área segura do Reels, em px do quadro 1080x1920: nada de legenda ou gancho fora dela. */
  area_segura: { topo: 220, base: 420, esquerda: 60, direita: 140 },
  /** Até 90 s de vídeo final. */
  max_duracao_s: DURACAO_ALVO_LIMITES_S.max,
} as const;

/**
 * POST /api/conta/videos/{id}/render -> { video } (estado "renderizando"); pronto: GET traz `mp4_url` e `capa_url`.
 * Mudar a edição depois do render volta o vídeo para "pronto" (o MP4 antigo não vale mais). Etapa parada há mais de
 * 6 min aparece como "erro" e pode ser pedida de novo. Baixar: GET /api/conta/videos/{id}/baixar (302 para o MP4).
 */
export interface RenderResposta {
  video: VideoEnvio;
}

/** GET /api/conta/videos/{id}. */
/** POST /api/conta/videos/{id}/render: corpo opcional. `sem_trilha`: o founder prefere pôr a música no Instagram ou no TikTok (fica guardado até ele dizer o contrário). */
export const renderPedidoSchema = z.object({ sem_trilha: z.boolean().optional() }).strict();
export type RenderPedido = z.infer<typeof renderPedidoSchema>;

export interface VideoDetalhe {
  video: VideoEnvio;
  /** Link assinado (1 h) do original, para a prévia. */
  original_url: string | null;
  /** Link assinado (1 h) do MP4 final, quando renderizado (para tocar; baixar é GET /api/conta/videos/{id}/baixar). */
  mp4_url: string | null;
  /** Link assinado (1 h) da capa do Reels (JPEG 1080x1920), quando renderizado. */
  capa_url?: string | null;
  /**
   * Quadros candidatos à capa (360 px, links de 1 h), nos trechos que ficaram, para "trocar capa": `ms` vai em
   * edicao.capa.quadro_ms. O servidor já escolheu um com o rosto de frente; vazio em vídeo antigo.
   */
  quadros_capa?: { ms: number; url: string }[];
  /**
   * Música (R22): `entrada` é o clima e a energia do vídeo (do estilo de edição e do ritmo) para casar as músicas dos apps;
   * `sem_trilha` é a escolha "Prefiro pôr a música no Instagram ou no TikTok" (o MP4 sai sem a nossa trilha).
   */
  musica?: { entrada: { clima?: string; energia?: "baixa" | "media" | "alta" }; sem_trilha: boolean };
  /** Presentes a partir do estado "pronto". */
  edicao: EdicaoVideo | null;
  transcricao: Transcricao | null;
  /**
   * Legenda primeiro (decisão do Bruno, 01/10): a edição sai com a legenda e o gancho automático; o gancho pela IA e a
   * capa escolhida pela IA entram depois. Enquanto pendentes, a tela mostra "Preparando o gancho…". O MP4 automático
   * espera os dois.
   */
  gancho_pendente?: boolean;
  capa_pendente?: boolean;
  /**
   * O gancho que a IA sugeriu quando o founder já tinha salvo a edição (aí o servidor não escreve por cima): a tela
   * aplica se ele não mexeu no gancho. null quando o servidor aplicou sozinho ou a IA não mudou nada.
   */
  gancho_ia?: {
    texto: string;
    padrao?: EdicaoVideo["gancho_tela"]["padrao"];
    sugestoes?: EdicaoVideo["gancho_tela"]["sugestoes"];
    capa_texto?: string;
  } | null;
  /**
   * Rodada 14B: amostra de 10 s (POST /api/conta/videos/{id}/amostra): `url` (link de 1 h)
   * quando pronta e da versão atual da edição; `pendente` enquanto o servidor trabalha; `atual` false quando a edição
   * mudou depois da amostra. null sem amostra pedida.
   */
  amostra?: { url: string | null; pendente: boolean; atual: boolean; erro: string | null } | null;
}

// ---------------------------------------------------------------------------------------------------------------
// Publicar como Reels (mesmas checagens e aprovação da Rodada 5)
// GET /api/conta/videos/{id}/publicar -> Checagem (src/lib/client/publicar). POST /api/conta/videos/{id}/publicar
// { legenda, quando?, revisado? } -> { publicacao: Publicacao }. Só com estado "renderizado". A legenda começa pela
// do roteiro (roteiro.legenda) e o founder pode mudar na tela.

export const publicarVideoSchema = z
  .object({
    legenda: z.string().trim().min(1).max(2200, "A legenda do Instagram vai até 2.200 caracteres."),
    quando: z.iso.datetime({ offset: true }).nullable().optional(),
    revisado: z.boolean().optional(),
  })
  .strict();
export type PublicarVideoPedido = z.infer<typeof publicarVideoSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Entrevista em conversa (POST /api/conta/entrevista/conversa)

export const TIPOS_PROXIMA = ["puxar_historia", "pedir_numero", "opiniao_contraria", "mudar_tema", "encerrar"] as const;
export type TipoProxima = (typeof TIPOS_PROXIMA)[number];
/** Até 2 aprofundamentos por tema (o 2º é sempre número ou opinião); depois vai para a próxima pergunta da semana. */
export const MAX_APROFUNDAMENTOS_POR_TEMA = 2;

/**
 * A conversa vive dentro da entrevista da semana (`entrevista_id`). A 1ª pergunta vem da entrevista (GET
 * /api/conta/entrevista) ou do e-mail de domingo; a tela manda a pergunta que mostrou e a resposta. Áudio: sobe antes
 * por /api/conta/gravacoes com fonte=entrevista e alimentar_memoria=false (sem pergunta_id); esta rota espera a
 * transcrição e faz a extração para a memória uma vez só. 404/501: a tela cai na entrevista antiga.
 */
export const conversaPedidoSchema = z
  .object({
    entrevista_id: z.uuid(),
    pergunta: z
      .object({
        texto: z.string().trim().min(1).max(1000),
        tipo: z.enum([...TIPOS_PROXIMA, "entrevista"]).optional(),
        id: z.string().trim().max(80).optional(),
      })
      .strict(),
    resposta: z.union([
      z.object({ texto: z.string().trim().min(1).max(6000) }).strict(),
      z.object({ gravacao_id: z.uuid() }).strict(),
      z.object({ pular: z.literal(true) }).strict(),
    ]),
  })
  .strict();
export type ConversaPedido = z.infer<typeof conversaPedidoSchema>;

export interface MaterialConversa {
  /** Frases curtas do que já dá post ("Cliente que desistiu na véspera e voltou"). */
  historias: string[];
  numeros: string[];
  opinioes: string[];
}

export interface ConversaResposta {
  proxima: {
    tipo: TipoProxima;
    /** Só escrita (sem voz da IA). Vazia quando tipo = "encerrar" traz só o fechamento. */
    pergunta: string;
    /** Tema atual, curto ("Primeiro cliente"). */
    tema?: string;
  };
  /** "O que já tenho para os seus posts": 0 a 100 (só sobe). */
  medidor: number;
  /** Acumulado da conversa inteira: frases curtas, uma por item. */
  material: MaterialConversa;
  /** Texto da resposta (útil quando veio de áudio, para a tela mostrar o que entendeu). */
  resposta_transcrita?: string;
}
