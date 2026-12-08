// O que a tela da caixa recebe (contrato combinado com o Vitral): sem ids da Zernio nem da rede.
import type { RedeConectada } from "@/lib/publicacao";
import { linkSeguro } from "@/lib/publicacao/regras";
import { AVISO_DM_SEM_DESFAZER } from "./guardas";
import type { LinhaCaixa, RespostaCaixa } from "./index";

export function respostaParaTela(r: RespostaCaixa, tipo: LinhaCaixa["tipo"]) {
  return {
    id: r.id, texto: r.texto, estado: r.estado, origem: r.origem, enviar_em: r.enviar_em, enviada_em: r.enviada_em, motivo: r.motivo,
    // Agendada (automática na espera): cancela. Enviada: só comentário (DM do Instagram não se apaga pela API).
    pode_desfazer: r.estado === "agendada" || (r.estado === "enviada" && tipo === "comentario"),
  };
}

export function mensagemParaTela(l: LinhaCaixa & { resposta?: RespostaCaixa | null }, contas: RedeConectada[]) {
  const c = contas.find((x) => x.conta_id === l.conta_id && x.rede === l.rede);
  return {
    id: l.id, rede: l.rede, tipo: l.tipo, texto: l.texto,
    autor: { nome: l.autor_nome, usuario: l.autor_usuario },
    recebida_em: l.recebida_em, estado: l.estado, classe: l.classe, confianca: l.confianca, rascunho: l.rascunho, modo: l.modo, avisos: l.avisos,
    // estado "precisa_de_voce": a pergunta curta da Lente para o founder (a memória não responde).
    pergunta_founder: l.pergunta_founder,
    post: l.tipo === "comentario" ? { link: linkSeguro(l.post_link), legenda: l.post_legenda, publicacao_id: l.publicacao_id } : null,
    conta: c ? { id: c.id, papel: c.papel, usuario: c.usuario } : null,
    resposta: l.resposta ? respostaParaTela(l.resposta, l.tipo) : null,
    // A linha curta antes do toque em "Responder" (DM não tem desfazer depois de aprovada).
    aviso_envio: l.tipo === "dm" ? AVISO_DM_SEM_DESFAZER : null,
  };
}
