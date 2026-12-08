// Material por DM no servidor (Rodada 11, Onda C). Sem aprovação nada sai: o rascunho guarda palavra, texto e contato;
// aprovar gera o PDF do carrossel (sem IA), guarda no R2 e o link público é o nosso /m/<token> (o link assinado do R2
// dura no máximo 7 dias; o token não vence e a página devolve um link assinado curto a cada clique). Editar o
// material aprovado volta para rascunho. O envio do Ocre lê materialAprovado(scope, postId).
import { createHash } from "node:crypto";
import type { Scope } from "@/lib/assinatura/contrato";
import { LIMITES_MATERIAL, palavraValida, type EstadoMaterial, type MaterialAprovado, type MaterialDM } from "@/lib/caixa/contrato-onda-c";

export type { EstadoMaterial };
import type { BrandProfile, PostGerado } from "@/lib/types";
import { WorkspaceError, validScope } from "@/lib/workspace/drafts";
import { linkDoContato, palavraSugerida, textoDmPadrao, type ContatoMaterial } from "./dm";
import { palavraDaChamada } from "@/lib/motor/chamada-material";
import { lerTokenMaterial, tokenMaterial, urlDoMaterial } from "./token";

/** Validade do link assinado que a página /m/ devolve a cada clique. */
const SEGUNDOS_LINK = 600;

/** Linha da tabela material_dm. */
export interface LinhaMaterial extends MaterialDM {
  pdf_chave: string | null;
}

export interface MaterialRepository {
  ler(scope: Scope, analiseId: string, postId: string): Promise<LinhaMaterial | null>;
  salvar(scope: Scope, analiseId: string, postId: string, material: Record<string, unknown>, aprovar: boolean): Promise<LinhaMaterial>;
}

export interface DependenciasMaterial {
  r2: () => { gravar(chave: string, corpo: Uint8Array, tipo: string): Promise<void>; linkLeitura(chave: string, segundos: number): string } | null;
  /** Segredo do HMAC do link público (env MATERIAL_SEGREDO). Sem ele, nada é aprovado. */
  segredo: () => string | null;
  gerarPdf: (p: { post: PostGerado; brand: BrandProfile; contato: ContatoMaterial; tom: string }) => Promise<Uint8Array>;
  buscarPost: (postId: string) => Promise<{ post: PostGerado; brand: BrandProfile; tom: string } | null>;
  origemApp: () => string;
}

export interface EntradaMaterial {
  palavra: string;
  texto_dm: string;
  contato: ContatoMaterial;
}

export const analiseDoPost = (postId: string) => postId.replace(/-p\d+$/, "");

export function createMaterialService(repo: MaterialRepository, deps: DependenciasMaterial) {
  function validar(e: EntradaMaterial, postId: string): EntradaMaterial {
    const palavra = palavraValida(e.palavra ?? "");
    if (!palavra) throw new WorkspaceError(400, "palavra_invalida", "A palavra tem de 3 a 30 letras ou números, sem espaço.");
    const texto = (e.texto_dm ?? "").trim();
    if (!texto || texto.length > LIMITES_MATERIAL.texto_dm) throw new WorkspaceError(400, "texto_invalido", "O texto da DM tem até 600 letras.");
    try {
      linkDoContato(e.contato, { id: postId, gancho: "", slides: [] });
    } catch {
      throw new WorkspaceError(400, "contato_invalido", "Confira o contato: WhatsApp com DDD, ou um link de agenda ou de site.");
    }
    return { palavra, texto_dm: texto, contato: { tipo: e.contato.tipo, valor: e.contato.valor.trim() } };
  }

  const tokenDe = (linha: LinhaMaterial | null) => {
    const segredo = deps.segredo();
    return linha?.aprovado_em && linha.pdf_chave && segredo ? tokenMaterial(linha.pdf_chave, segredo) : null;
  };

  function paraTela(linha: LinhaMaterial): EstadoMaterial {
    const token = tokenDe(linha);
    return {
      analise_id: linha.analise_id, post_id: linha.post_id, palavra: linha.palavra, texto_dm: linha.texto_dm, contato: linha.contato,
      aprovado_em: linha.aprovado_em, atualizado_em: linha.atualizado_em, salvo: true, url: token ? urlDoMaterial(token, deps.origemApp()) : null,
    };
  }

  return {
    async estado(scope: Scope, postId: string): Promise<EstadoMaterial> {
      validScope(scope);
      const linha = await repo.ler(scope, analiseDoPost(postId), postId);
      if (linha) return paraTela(linha);
      const achado = await deps.buscarPost(postId);
      return {
        analise_id: analiseDoPost(postId), post_id: postId,
        // A palavra que o motor já pôs na chamada da legenda (motor/chamada-material.ts); sem ela, a do material.
        palavra: achado ? (palavraDaChamada(achado.post.legendas?.instagram ?? "") ?? palavraSugerida(achado.post)) : "MATERIAL",
        texto_dm: achado ? textoDmPadrao(achado.post) : "Oi! Que bom que você comentou. Aqui está o material do post.",
        contato: { tipo: "whatsapp", valor: "" }, aprovado_em: null, atualizado_em: null, salvo: false, url: null,
      };
    },

    /** Rascunho: grava sem aprovar (e tira a aprovação, se havia). */
    async salvar(scope: Scope, postId: string, entrada: EntradaMaterial): Promise<EstadoMaterial> {
      validScope(scope);
      const e = validar(entrada, postId);
      return paraTela(await repo.salvar(scope, analiseDoPost(postId), postId, { ...e }, false));
    },

    /** Aprova: gera o PDF, guarda no R2 e grava a aprovação com a chave do arquivo. */
    async aprovar(scope: Scope, postId: string, entrada: EntradaMaterial): Promise<EstadoMaterial> {
      validScope(scope);
      const r2 = deps.r2();
      if (!r2 || !deps.segredo()) throw new WorkspaceError(503, "material_indisponivel", "O envio de material não está ligado agora.");
      const e = validar(entrada, postId);
      const achado = await deps.buscarPost(postId);
      if (!achado) throw new WorkspaceError(404, "not_found", "Não achei este post.");
      const pdf = await deps.gerarPdf({ post: achado.post, brand: achado.brand, contato: e.contato, tom: achado.tom });
      const hash = createHash("sha256").update(pdf).digest("hex").slice(0, 8);
      const chave = `materiais/${scope.workspaceId}/${postId.replace(/[^\w-]/g, "")}-${hash}.pdf`;
      await r2.gravar(chave, pdf, "application/pdf");
      return paraTela(await repo.salvar(scope, analiseDoPost(postId), postId, { ...e, pdf_chave: chave }, true));
    },

    /** Para o envio (Ocre): o material aprovado do post, ou null. */
    async materialAprovado(scope: Scope, postId: string): Promise<MaterialAprovado | null> {
      validScope(scope);
      const linha = await repo.ler(scope, analiseDoPost(postId), postId);
      const token = tokenDe(linha);
      return linha && token
        ? { post_id: linha.post_id, analise_id: linha.analise_id, palavra: linha.palavra, texto_dm: linha.texto_dm, token, aprovado_em: linha.aprovado_em! }
        : null;
    },

    /** A página pública /m/<token>: o link assinado curto do PDF, ou null. */
    abrir(token: string): string | null {
      const segredo = deps.segredo();
      const r2 = deps.r2();
      const chave = segredo ? lerTokenMaterial(token, segredo) : null;
      return chave && r2 ? r2.linkLeitura(chave, SEGUNDOS_LINK) : null;
    },
  };
}
