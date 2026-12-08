// Rodada 15 (auditoria, item 7): o acervo guarda texto de terceiros (legendas reais) e leva trechos dele ao prompt da
// escrita. Telefone, e-mail e @ de outra conta saem mascarados: no corpus, nas fichas, nas análises de conta e no trecho
// que vai ao prompt (o redator nunca vê, e então nunca copia). O @ da própria conta que publicou fica (é a autoria).
// Erra para o lado de mascarar: um número de 8 dígitos seguidos também vira [telefone].

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
/** Link de WhatsApp leva o número dentro. */
const LINK_WHATSAPP = /\b(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com\/send)\S*/gi;
/** Telefone brasileiro: (DDD) 9XXXX-XXXX, +55, com ou sem separador; e 0800. */
const TELEFONE = /(?:\+?55[\s.-]?)?(?:\(?\b\d{2}\)?[\s.-]?)?\b9?\d{4}[\s.-]?\d{4}\b|\b0800[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const ARROBA = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9._]{2,30})/g;

/** `proprio`: o @ (ou os @) que podem ficar: a conta que publicou o texto. */
export function mascararDados(texto: string, proprio?: string | readonly string[] | null): string {
  const donos = new Set((typeof proprio === "string" ? [proprio] : proprio ?? []).map((u) => u.replace(/^@/, "").toLowerCase()));
  return texto
    .replace(EMAIL, "[e-mail]")
    .replace(LINK_WHATSAPP, "[link do WhatsApp]")
    .replace(TELEFONE, (m) => (m.replace(/\D/g, "").length >= 8 ? "[telefone]" : m))
    .replace(ARROBA, (m, antes: string, u: string) => {
      const limpo = u.replace(/\.+$/, "");
      return donos.has(limpo.toLowerCase()) ? m : `${antes}@[perfil]${u.slice(limpo.length)}`;
    });
}

/** Tem dado de contato ou @ de terceiro? (para a conferência do acervo inteiro) */
export const temDadoDeTerceiro = (texto: string, proprio?: string | readonly string[] | null) => mascararDados(texto, proprio) !== texto;

/** Campos que são identificação, não texto de terceiro (ficam como estão). */
const MANTER = new Set(["id", "usuario", "conta", "url", "permalink", "fonte", "fonte_do_arroba", "arquivo", "modelo", "chave", "nicho", "lido_em", "gerado_em", "publicado_em", "data", "contas"]);

/** Mascara todo texto de um JSON do acervo, menos os campos de identificação. */
export function mascararJson<T>(v: T, proprio: string | readonly string[] | null, chave?: string): T {
  if (chave && MANTER.has(chave)) return v;
  if (typeof v === "string") return mascararDados(v, proprio) as T;
  if (Array.isArray(v)) return v.map((x) => mascararJson(x, proprio)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mascararJson(x, proprio, k)])) as T;
  return v;
}
