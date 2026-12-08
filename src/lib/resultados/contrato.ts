// Contrato de Resultados (Rodada 6): os sinais de negócio ("Chegou algo por causa de um post?") e o que a aba
// Resultados recebe de GET /api/conta/resultados. Sem dependência de servidor: as telas podem importar.
import { z } from "zod";
import type { Formato, Rede } from "@/lib/types";
import type { RespostaVirais } from "@/lib/radar/contrato";

// ---------- Sinais de negócio ----------

export const TIPOS_SINAL = ["mensagem", "lead", "convite", "cliente", "imprensa", "outro"] as const;
export type TipoSinal = (typeof TIPOS_SINAL)[number];

/** Como cada tipo aparece para o founder: o botão (curto) e a frase da linha do tempo. */
export const ROTULO_SINAL: Record<TipoSinal, { nome: string; dica: string; frase: string }> = {
  lead: { nome: "Lead", dica: "Alguém interessado em comprar", frase: "Chegou um lead" },
  cliente: { nome: "Cliente", dica: "Fechou negócio", frase: "Fechou um cliente" },
  convite: { nome: "Convite", dica: "Evento, podcast, parceria", frase: "Chegou um convite" },
  imprensa: { nome: "Imprensa", dica: "Jornalista ou veículo", frase: "A imprensa procurou" },
  mensagem: { nome: "Mensagem", dica: "Uma DM ou e-mail que valeu", frase: "Chegou uma mensagem" },
  outro: { nome: "Outra coisa", dica: "Conta com as suas palavras", frase: "Chegou algo" },
};

/** Ordem dos botões: do que mais pesa para o que menos pesa. */
export const ORDEM_SINAL: readonly TipoSinal[] = ["lead", "cliente", "convite", "imprensa", "mensagem", "outro"];

/** Peso de cada sinal no aprendizado: lead e cliente valem mais que convite e imprensa, que valem mais que mensagem. */
export const PESO_SINAL: Record<TipoSinal, number> = { lead: 3, cliente: 3, convite: 2, imprensa: 2, mensagem: 1, outro: 0.5 };

export const MAX_TEXTO_SINAL = 280;

export interface SinalNegocio {
  id: string;
  tipo: TipoSinal;
  texto: string | null;
  analise_id: string | null;
  post_id: string | null;
  publicacao_id: string | null;
  criado_em: string;
}

const idPost = z.string().trim().min(1).max(80);

/** Corpo de POST /api/conta/sinais. Post é analise_id e post_id juntos, ou nenhum. */
export const novoSinalSchema = z
  .object({
    tipo: z.enum(TIPOS_SINAL),
    /** Vazio vira null na gravação. */
    texto: z.string().trim().max(MAX_TEXTO_SINAL).optional(),
    analise_id: idPost.optional(),
    post_id: idPost.optional(),
    publicacao_id: z.uuid().optional(),
  })
  .strict()
  .refine((d) => !d.analise_id === !d.post_id, { message: "Post incompleto." });
export type NovoSinal = z.infer<typeof novoSinalSchema>;
/** O que a tela manda em POST /api/conta/sinais. */
export type NovoSinalEntrada = z.input<typeof novoSinalSchema>;

// ---------- Perfis que o founder admira ----------

export const MAX_ADMIRADOS = 5;
const USUARIO_INSTAGRAM = /^[a-z0-9._]{1,30}$/;

/**
 * Lê um @ digitado ou colado ("@Fulano", "instagram.com/fulano/", "https://www.instagram.com/fulano?igsh=...") e
 * devolve o usuário em minúsculas, ou null se não parece um perfil do Instagram.
 */
export function usuarioInstagram(entrada: string): string | null {
  let t = entrada.trim();
  if (!t) return null;
  const link = t.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#\s]+)/i);
  if (link) t = link[1];
  else if (/[/\s]/.test(t.replace(/^@/, ""))) return null;
  t = t.replace(/^@/, "").toLowerCase();
  if (["p", "reel", "reels", "stories", "explore"].includes(t)) return null;
  return USUARIO_INSTAGRAM.test(t) && !t.startsWith(".") && !t.endsWith(".") ? t : null;
}

// ---------- Resultados ----------

/** Números de um post publicado. null: a rede não dá, ou o founder não informou. */
export interface NumerosPost {
  alcance: number | null;
  visualizacoes: number | null;
  curtidas: number | null;
  comentarios: number | null;
  salvamentos: number | null;
  compartilhamentos: number | null;
  seguidores_ganhos: number | null;
  cliques_site: number | null;
}

/** Um post publicado do founder, com o que ele rendeu. */
export interface PostResultado {
  analise_id: string;
  post_id: string;
  /** O gancho (título) do post. */
  gancho: string;
  formato: Formato | null;
  /** formato--tipo_gancho; null em post antigo. */
  padrao_id: string | null;
  rede: Rede | null;
  publicado_em: string | null;
  link: string | null;
  /** Imagem que a rede guardou do post (da Zernio, não expira). */
  miniatura: string | null;
  /** A capa desenhada pela rota de arte (modelo, cor e foto do founder). null: a tela desenha o gancho. */
  capa?: string | null;
  /** zernio: lido automaticamente; manual: o founder informou em "Já postei"; sem_numeros: publicado, ainda sem leitura. */
  fonte: "zernio" | "manual" | "sem_numeros";
  /** Janela da leitura automática mais recente. */
  janela: "24h" | "72h" | "7d" | null;
  numeros: NumerosPost;
  /** (salvamentos + compartilhamentos) / alcance. null sem alcance ou sem nenhum dos dois. */
  taxa_guardar: number | null;
  /** Sinais de negócio ligados a este post. */
  sinais: number;
}

/** O que da personalização muda a capa e o título do post na lista. */
export interface Personalizacao {
  cor?: string | null;
  template?: string | null;
  foto?: string | null;
  edicao?: { gancho?: string } | null;
}

/**
 * A capa do post como o founder deixou (modelo, cor e foto), desenhada pela rota de arte a partir da pauta salva.
 * O texto editado não vai na URL: a capa mostra o texto original, e a linha mostra o editado.
 */
export function capaDoPost(postId: string, template: string, p?: Personalizacao): string {
  const q = new URLSearchParams({ tamanho: "feed" });
  if (p?.template && p.template !== template) q.set("template", p.template);
  if (p?.cor) q.set("cor", p.cor);
  if (p?.foto) q.set("foto", p.foto);
  return `/api/render/${encodeURIComponent(postId)}?${q}`;
}

/** Resposta de GET /api/conta/resultados. */
export interface RespostaResultados {
  /** Ordenados pelo que mais importa: sinais de negócio, depois salvamentos e compartilhamentos por alcance. */
  posts: PostResultado[];
  /** Frases em português simples, com o número que as sustenta. Vazio sem dados bastantes. */
  o_que_funcionou: string[];
  /** Por que ainda não há frase (poucos posts medidos). null quando há. */
  falta_para_aprender: string | null;
  sinais: SinalNegocio[];
  /** O que está salvando no nicho agora (radar). null sem nicho conhecido. */
  nicho: (RespostaVirais & { nicho: string; nome: string }) | null;
}
