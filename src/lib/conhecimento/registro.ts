// Registro profissional pedido uma vez (Rodada 9, decisão do Bruno): CRO, CRM, CRN, CRP, CREFITO, OAB e os outros que o
// mapa do nicho exige em anúncio viram um campo da conta (preferências: registro_profissional). O motor não muda o que
// escreve; depois da escrita, o código troca o [PREENCHER] que pede o registro pelo número salvo, nas peças novas e na
// leitura das antigas. Com o campo vazio, a peça ganha o item "precisa de você" que pede o registro uma vez. Puro e sem
// a base de conhecimento: a tela usa (Sobre você e onboarding).

export interface RegistroDoNicho {
  /** Sigla do conselho ("CRO"), ou null quando depende da profissão (estética). */
  sigla: string | null;
  /** Como a tela pergunta: "Número do CRO". */
  rotulo: string;
  /** Exemplo do formato, para o campo. */
  exemplo: string;
}

const REGISTROS: Record<string, RegistroDoNicho> = {
  odontologia: { sigla: "CRO", rotulo: "Número do CRO", exemplo: "CRO-SC 12345" },
  medicina: { sigla: "CRM", rotulo: "Número do CRM", exemplo: "CRM-SP 123456" },
  nutricao: { sigla: "CRN", rotulo: "Número do CRN", exemplo: "CRN-3 12345" },
  psicologia: { sigla: "CRP", rotulo: "Número do CRP", exemplo: "CRP 06/123456" },
  fisioterapia: { sigla: "CREFITO", rotulo: "Número do CREFITO", exemplo: "CREFITO-3 123456-F" },
  fitness: { sigla: "CREF", rotulo: "Número do CREF", exemplo: "CREF 012345-G/SP" },
  advocacia: { sigla: "OAB", rotulo: "Número da OAB", exemplo: "OAB/SC 12.345" },
  imobiliario: { sigla: "CRECI", rotulo: "Número do CRECI", exemplo: "CRECI 12345-F" },
  arquitetura: { sigla: "CAU", rotulo: "Número do CAU", exemplo: "CAU A123456-7" },
  contabilidade: { sigla: "CRC", rotulo: "Número do CRC", exemplo: "CRC-SC 012345/O" },
  seguros: { sigla: "SUSEP", rotulo: "Registro na SUSEP", exemplo: "SUSEP 12.345678.9" },
  farmacia: { sigla: "CRF", rotulo: "Número do CRF", exemplo: "CRF-SP 12345" },
  estetica: { sigla: null, rotulo: "Registro no seu conselho (CRM, CRO, CRBM...)", exemplo: "CRBM 12345" },
};

/** O registro que o nicho pede em anúncio, ou null quando o nicho não pede. */
export function registroDoNicho(nicho: string | null | undefined): RegistroDoNicho | null {
  return nicho ? (REGISTROS[nicho] ?? null) : null;
}

const SIGLAS = "CRO|CRM|CRN|CRP|CREFITO|CREF|OAB|CRECI|CAU|CRC|SUSEP|CRF|CRBM|CRBio|COREN";
/** O [PREENCHER] que pede registro: sigla de conselho, "registro", "inscrição" ou "conselho" dentro do colchete. */
const PREENCHER_REGISTRO = new RegExp(`\\[PREENCHER[^\\]]*?(?:\\b(?:${SIGLAS})\\b|registro|inscri[cç][aã]o|conselho)[^\\]]*\\]`, "gi");

/** O texto pede o registro (tem um [PREENCHER] de registro)? */
export const pedeRegistro = (t: string) => new RegExp(PREENCHER_REGISTRO.source, "i").test(t);

/** O texto sem os [PREENCHER] de registro (para achar os outros, que pedem um dado). */
export const semPreencherDeRegistro = (t: string) => t.replace(new RegExp(PREENCHER_REGISTRO.source, "gi"), "");

/**
 * Troca o [PREENCHER] de registro pelo número salvo. Se a frase já trazia a sigla antes do marcador ("CRO:
 * [PREENCHER: número]") e o número salvo começa por ela, a sigla não fica repetida.
 */
export function preencherRegistro(texto: string, registro: string | null | undefined): string {
  const r = registro?.trim();
  if (!r || !texto.includes("[")) return texto;
  return texto
    .replace(PREENCHER_REGISTRO, r)
    .replace(new RegExp(`\\b(${SIGLAS})\\s*:?\\s+(?=\\1\\b)`, "gi"), "");
}

/** O item "precisa de você" quando a peça pede o registro e a conta ainda não tem. Bloqueia (tem "Preencha"). */
/** O começo fixo do item de registro: a tela reconhece o item por ele (ehItemDeRegistro), mesmo se o resto mudar. */
export const PREFIXO_ITEM_REGISTRO = "Falta o seu registro profissional";

export function itemDeRegistro(nicho: string | null | undefined): string {
  const sigla = registroDoNicho(nicho)?.sigla;
  return `${PREFIXO_ITEM_REGISTRO} (${sigla ?? "número no seu conselho"}). Preencha uma vez em Sobre você e ele entra sozinho nesta e nas próximas peças.`;
}

/** É o item que pede o registro? (a tela põe "Preencher agora" nele) */
export const ehItemDeRegistro = (texto: string) => texto.startsWith(PREFIXO_ITEM_REGISTRO);

/** O que a troca precisa de uma peça: os textos que vão ao ar e a revisão. */
interface PecaComTexto {
  precisa_revisao?: string[];
}

/**
 * A peça com o registro: troca o [PREENCHER] de registro em todo texto (pela função `trocar`, que percorre os campos
 * visíveis), ou, sem registro salvo e com o marcador, acrescenta o item que pede o registro uma vez.
 */
export function comRegistro<P extends PecaComTexto>(p: P, registro: string | null | undefined, nicho: string | null | undefined, trocar: (p: P, f: (t: string) => string) => P, textos: (p: P) => string[]): P {
  if (!textos(p).some(pedeRegistro)) return p;
  if (registro?.trim()) return trocar(p, (t) => preencherRegistro(t, registro));
  const item = itemDeRegistro(nicho);
  return (p.precisa_revisao ?? []).includes(item) ? p : { ...p, precisa_revisao: [item, ...(p.precisa_revisao ?? [])] };
}
