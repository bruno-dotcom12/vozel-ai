// Ficha da marca no navegador (Rodada 10): ler e editar a ficha da Forja (brand/ficha.ts) que mora no contexto da conta,
// em contexto_empresa.entendimento.ficha. Grava pelo PUT /api/conta/contexto que já existe, mudando só a ficha sobre os
// dados mais novos (se outra tela gravou antes, relê e grava de novo). A edição marca editada_pelo_founder: refazer o
// onboarding junta a ficha nova com a dele (juntarFichas, da Forja) em vez de apagar.
import { HOST_SEM_SITE } from "@/lib/brand/sem-site";
import { juntarFichas, type FichaMarca } from "@/lib/brand/ficha";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";
import { fontesDaVoz, lerRegionalismo, type RegionalismoLido } from "@/lib/motor/marca-voz";
import { carregarContextoConta, ErroConta, gravarContextoConta, type ContextoDaConta } from "./conta";
import { listarPautas } from "./pautas-conta";

/** O que o founder edita na tela. `fala_regional` ausente deixa como está; o interruptor só grava depois que ele marca. */
export type EdicaoFichaMarca = Pick<FichaMarca, "posicionamento" | "tom" | "nunca_faria" | "cita_concorrente" | "fala_regional">;

/**
 * O jeito regional de falar que o sistema acha no contexto confirmado da marca (o tom da ficha e os fatos de tom e regra
 * dos materiais), sem a marcação do founder: é o que a tela mostra para ele confirmar ou corrigir. A leitura das legendas
 * da conta é do motor, na hora de gerar a pauta (precisa do Instagram), então fica de fora daqui.
 */
export function regionalismoDoContexto(ce: ContextoConfirmado | null | undefined): RegionalismoLido | null {
  if (!ce) return null;
  return lerRegionalismo({ descricoes: fontesDaVoz({ contexto_empresa: ce, perfil_alvo: "empresa" }, {}).descricoes });
}

/**
 * O jeito que o motor leu nas legendas da própria conta ao gerar a pauta mais recente (a Forja grava em
 * regionalismo_lido, no resumo da pauta). Só vale a origem "conta": "contexto" já é lido aqui, e "founder" é a marcação
 * dele. Sem pauta, sem a rota ou sem leitura, null.
 */
export async function regionalismoDasLegendas(): Promise<RegionalismoLido | null> {
  try {
    const lido = (await listarPautas({ limite: 1 }))?.[0]?.regionalismo_lido;
    if (!lido || lido.origem !== "conta" || !lido.jeito) return null;
    return { jeito: lido.jeito, marcas: Array.isArray(lido.marcas) ? lido.marcas : [], origem: "conta" };
  } catch {
    return null;
  }
}

/**
 * A ficha da conta, se há empresa confirmada (sem ela, não há onde guardar a ficha), se a empresa tem site e o jeito que o
 * sistema leu (primeiro o contexto da marca e depois as legendas, a ordem do motor). Com a marcação do founder na ficha,
 * a leitura não é pedida: ela vale mais.
 */
export async function lerFichaMarca(): Promise<{ ficha: FichaMarca | null; temEmpresa: boolean; semSite: boolean; detectado: RegionalismoLido | null }> {
  const c = await carregarContextoConta();
  const ce = c.dados?.contexto_empresa;
  const ficha = ce?.entendimento.ficha ?? null;
  const detectado = ficha?.fala_regional ? null : (regionalismoDoContexto(ce) ?? (ce ? await regionalismoDasLegendas() : null));
  return { ficha, temEmpresa: !!ce, semSite: !!ce?.empresa.includes(HOST_SEM_SITE), detectado };
}

/**
 * Item da lista "nunca faria" que fala de citar concorrente: quem decide isso é o interruptor "Posso citar concorrentes
 * pelo nome"; o item na lista contradizia o interruptor ligado (auditoria da noite, A7).
 */
export const falaDeCitarConcorrente = (item: string) => /concorr/i.test(item) && /(cit|nome|mencion|compar)/i.test(item);

/** A ficha com a edição por cima: texto vazio e lista vazia saem (o schema não aceita vazio); marca a edição. */
export function aplicarEdicao(atual: FichaMarca | null | undefined, e: EdicaoFichaMarca): FichaMarca {
  const f: FichaMarca = { ...(atual ?? {}), editada_pelo_founder: true, cita_concorrente: e.cita_concorrente === true };
  const posicionamento = e.posicionamento?.trim();
  const tom = e.tom?.trim();
  const nunca = (e.nunca_faria ?? []).map((x) => x.trim()).filter((x) => x && !falaDeCitarConcorrente(x)).slice(0, 6);
  if (posicionamento) f.posicionamento = posicionamento.slice(0, 300);
  else delete f.posicionamento;
  if (tom) f.tom = tom.slice(0, 200);
  else delete f.tom;
  if (nunca.length) f.nunca_faria = nunca.map((x) => x.slice(0, 160));
  else delete f.nunca_faria;
  // Fala regional: só muda quando a edição traz a marcação (o founder nunca tocou: segue sem marcar e o motor lê da conta).
  if (e.fala_regional) {
    const jeito = e.fala_regional.usa ? e.fala_regional.jeito?.replace(/\s+/g, " ").trim().slice(0, 60) : undefined;
    f.fala_regional = jeito ? { usa: true, jeito } : { usa: e.fala_regional.usa };
  }
  return f;
}

/** Grava a edição da ficha sobre o contexto mais novo da conta. */
export async function salvarFichaMarca(e: EdicaoFichaMarca): Promise<FichaMarca> {
  const gravar = async (c: ContextoDaConta) => {
    const ce = c.dados?.contexto_empresa;
    if (!c.dados || !ce) throw new ErroConta(409, "sem_empresa", "Confirme a sua empresa antes de editar a ficha da marca.");
    const ficha = aplicarEdicao(ce.entendimento.ficha, e);
    await gravarContextoConta(c.versao, { ...c.dados, contexto_empresa: { ...ce, entendimento: { ...ce.entendimento, ficha } } });
    return ficha;
  };
  try {
    return await gravar(await carregarContextoConta());
  } catch (erro) {
    if (!(erro instanceof ErroConta && erro.status === 409 && erro.codigo !== "sem_empresa")) throw erro;
    return gravar(await carregarContextoConta());
  }
}

/**
 * Onboarding refeito: o contexto novo (entendimento novo da IA) leva a ficha que o founder editou na conta, quando é a
 * mesma empresa. Sem edição dele, vale a ficha nova.
 */
export function comFichaDoFounder(novo: ContextoConfirmado, salvo: ContextoConfirmado | null | undefined): ContextoConfirmado {
  const mesma = !!salvo && salvo.empresa.trim().toLowerCase().replace(/^www\./, "") === novo.empresa.trim().toLowerCase().replace(/^www\./, "");
  const deEditada = salvo?.entendimento.ficha?.editada_pelo_founder;
  if (!mesma || !deEditada) return novo;
  const ficha = juntarFichas(novo.entendimento.ficha, salvo!.entendimento.ficha);
  return { ...novo, entendimento: { ...novo.entendimento, ...(ficha ? { ficha } : {}) } };
}
