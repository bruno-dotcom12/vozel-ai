// Contrato da Onda C (Rodada 11): comentário vira cliente. Combinado entre a Vitral (telas e material) e o Ocre (envio
// da DM e classificação de lead, depois da banca). Decisões do Bruno: quem comenta a palavra do post recebe por DM,
// sozinha, um texto aprovado uma vez pelo founder e o PDF do carrossel; DM com intenção de compra vira lead na aba
// Clientes da caixa.
//
// Lado da Vitral (pronto): tabela material_dm (migração 202610020130), rotas /api/conta/material/[postId] e a página
// pública /m/<token> que entrega o PDF. Para o envio, o Ocre usa as funções de src/lib/material/index.ts:
//   materialAprovado(scope, postId) -> MaterialAprovado | null   (null: sem material aprovado, nada sai)
//   urlDoMaterial(token, origemApp) -> string                     (síncrona e pura, de src/lib/material/token.ts)
// Lado do Ocre (depois da banca): tabela leads_cliente (com unique (workspace_id, conversa_id)), o envio pela mesma
// integração que a caixa usa para responder, e GET /api/conta/clientes -> RespostaClientes.
import type { Rede } from "@/lib/types";
import type { ContatoMaterial } from "@/lib/material/dm";

export type { ContatoMaterial, TipoContato } from "@/lib/material/dm";

export const LIMITES_MATERIAL = { palavra: 30, texto_dm: 600 } as const;

/** O material de um post como a tela lê e edita. */
export interface MaterialDM {
  analise_id: string;
  post_id: string;
  /** O que a pessoa comenta para receber (maiúsculas, sem espaço: CHECKLIST). */
  palavra: string;
  texto_dm: string;
  contato: ContatoMaterial;
  /** null: rascunho. Editar depois de aprovar volta para rascunho (nada sai sem nova aprovação). */
  aprovado_em: string | null;
  atualizado_em: string;
}

/** O que a tela recebe: o material (ou a sugestão do post), se já foi salvo e o link público quando aprovado. */
export interface EstadoMaterial extends Omit<MaterialDM, "atualizado_em"> {
  atualizado_em: string | null;
  salvo: boolean;
  url: string | null;
}

/** O que o envio precisa de um material aprovado. */
export interface MaterialAprovado {
  post_id: string;
  analise_id: string;
  palavra: string;
  texto_dm: string;
  /** Token do link público do PDF: vai na DM como urlDoMaterial(token, origemApp). */
  token: string;
  aprovado_em: string;
}

export type OrigemLead = "comentario" | "dm" | "whatsapp";
export type EstadoLead = "novo" | "respondido" | "arquivado";

/** Um lead da aba Clientes (tabela leads_cliente do Ocre). */
export interface LeadCliente {
  id: string;
  nome: string | null;
  /** @ da pessoa na rede. */
  perfil: string | null;
  rede: Rede;
  post_id: string | null;
  analise_id: string | null;
  /** Título do post de onde veio (para a tela mostrar sem buscar a pauta). */
  post_titulo: string | null;
  /** O que a pessoa pediu, nas palavras dela (até 300). */
  pedido: string;
  origem: OrigemLead;
  /** A palavra do material que ela comentou, quando veio de um. */
  palavra: string | null;
  /** Conversa da caixa (a mesma conversa nunca vira 2 leads). */
  conversa_id: string | null;
  mensagem_id: string | null;
  criado_em: string;
  estado: EstadoLead;
}

/** GET /api/conta/clientes */
export interface RespostaClientes {
  leads: LeadCliente[];
  /** Quantos posts diferentes trouxeram ao menos um lead (o número do placar). */
  posts_com_cliente: number;
}

export const ROTA_CLIENTES = "/api/conta/clientes";

/** A palavra no formato que vale: maiúsculas, letras e números, de 3 a 30. */
export function palavraValida(p: string): string | null {
  const t = p.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return t.length >= 3 && t.length <= LIMITES_MATERIAL.palavra ? t : null;
}
