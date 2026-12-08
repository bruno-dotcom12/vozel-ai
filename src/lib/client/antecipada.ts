// Primeira pauta antecipada (otimização 2): nos Exemplos do onboarding, a pauta começa a ser escrita antes do clique em
// "Gerar minha pauta". Aqui fica o que não depende da tela: a assinatura do pedido (o que, se mudar, faz a pauta
// antecipada não servir mais) e a regra de quando começar e quando desistir.

/** Espera depois da última mudança (marcar um exemplo) antes de começar: marcar de novo em seguida não gasta nada. */
export const ESPERA_ANTECIPAR_MS = 8000;
/** Descartes por onboarding: depois disso, a pauta só começa no clique. */
export const MAX_DESCARTES = 2;

/** JSON com as chaves em ordem, para o mesmo pedido dar sempre o mesmo texto. */
function estavel(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estavel).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${estavel(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/**
 * O que define a pauta: o site (ou a marca sem site), os @, a quantidade, a paleta e as preferências inteiras. Duas
 * pautas com a mesma assinatura são a mesma pauta; o clique só reaproveita a antecipada quando as assinaturas batem.
 */
export function assinaturaDoPedido(p: {
  dominio: string;
  quantidade: number;
  handles?: Partial<Record<"instagram" | "linkedin" | "x" | "facebook", string | undefined>>;
  paleta?: string[];
  preferencias: unknown;
}): string {
  const handles = Object.fromEntries(Object.entries(p.handles ?? {}).filter(([, v]) => !!v?.trim()));
  return estavel({ dominio: p.dominio.toLowerCase(), quantidade: p.quantidade, handles, paleta: p.paleta ?? [], preferencias: p.preferencias });
}

/**
 * A regra de quando antecipar, sem relógio nem tela (a tela chama e decide o que fazer):
 * - mudou (ou ficou pronto): sem pauta antecipada rodando, agenda a nova para daqui
 *   a ESPERA_ANTECIPAR_MS, se ainda não bateu o teto de descartes;
 * - saiu dos Exemplos: descarta o que estiver rodando.
 */
export function criarPoliticaAntecipada() {
  let rodando: string | null = null;
  let descartes = 0;
  return {
    /** A assinatura da pauta antecipada em andamento (ou pronta), ou null. */
    atual: () => rodando,
    descartes: () => descartes,
    /** Pode começar uma nova? (o teto de descartes não foi batido) */
    podeAntecipar: () => descartes < MAX_DESCARTES,
    /**
     * O pedido na tela mudou. Devolve o que fazer: com uma pauta rodando, nada (ela fica, e o clique a usa); sem ela,
     * aborta) e se deve agendar a nova.
     */
    mudou(assinatura: string | null): { descartar: boolean; agendar: boolean } {
      // Auditoria final (B1): a pauta que já começou fica, mesmo com o pedido mudado nos Exemplos (marcar um exemplo
      // perto do fim jogava fora uma pauta quase pronta e pagava outra inteira). O clique usa a que está em andamento.
      if (rodando !== null) return { descartar: false, agendar: false };
      return { descartar: false, agendar: !!assinatura && descartes < MAX_DESCARTES };
    },
    /** Começou a pauta antecipada com esta assinatura. */
    comecou(assinatura: string) {
      rodando = assinatura;
    },
    /** Saiu dos Exemplos (voltou a uma etapa, trocou de site): descarta o que estiver rodando. */
    saiu(): boolean {
      if (rodando === null) return false;
      rodando = null;
      descartes++;
      return true;
    },
    /** O clique usou a pauta antecipada (ou a pauta terminou e foi confirmada): não há mais o que descartar. */
    usada() {
      rodando = null;
    },
  };
}
export type PoliticaAntecipada = ReturnType<typeof criarPoliticaAntecipada>;

/**
 * O que a tela de ajustes faz a cada mudança (auditoria final, B1). `assinatura`: a do pedido quando ele está pronto
 * para antecipar (null: ainda não, ou algo passageiro, como uma fala sendo guardada). Fora dos Exemplos, descarta;
 * pedido não pronto, nada (a pauta que já começou fica); pronto, a regra da política.
 */
export function decidirAntecipada(p: PoliticaAntecipada, e: { naExemplos: boolean; assinatura: string | null }): { descartar: boolean; agendar: boolean } {
  if (!e.naExemplos) return { descartar: p.saiu(), agendar: false };
  if (!e.assinatura) return { descartar: false, agendar: false };
  return p.mudou(e.assinatura);
}

/**
 * A assinatura a partir do que a tela de ajustes entrega ao gerar (dados do formulário com as redes por cima e as
 * preferências). A tela de ajustes (para antecipar) e o AppMvp (no clique) chamam esta mesma função.
 */
export function assinaturaDaGeracao(
  d: { url: string; quantidade: number; instagram?: string; linkedin?: string; x?: string; facebook?: string; paletaInstagram?: string[] },
  preferencias: unknown,
): string {
  const dominio = d.url.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  return assinaturaDoPedido({
    dominio,
    quantidade: d.quantidade,
    handles: { instagram: d.instagram, linkedin: d.linkedin, x: d.x, facebook: d.facebook },
    paleta: d.paletaInstagram,
    preferencias,
  });
}

/**
 * Liga a antecipação. Depende do servidor: `antecipada: true` no POST /api/analyze (não conta no uso nem registra a
 * pauta na conta; no máximo 3 por ip e domínio em 15 min, a 4ª dá 429 e o clique gera do jeito de sempre) e
 * POST /api/analyze/confirmar no clique.
 */
export const ANTECIPADA_LIGADA = true;
