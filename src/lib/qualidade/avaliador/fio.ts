// Rodada 16 (pedido-texto-claro.md; guia-escrita-humana.md, P1): o resumo cego do avaliador e o fio da pauta. O
// avaliador lê só as lâminas (ou as falas), sem a legenda e sem a pauta, e devolve quem, o que aconteceu e por quê numa
// frase, com cada causa que as lâminas dão. O motor compara esse resumo com o fio que o estrategista escreveu: se não
// bate, as lâminas contam outra história; se há duas causas, o post não decidiu um caminho. Puro, sem IA.

/** O resumo que o avaliador escreve lendo só as lâminas. */
export interface ResumoCego {
  /** Uma frase: quem, o que aconteceu e por quê. */
  frase: string;
  /** A pessoa ou o grupo de quem o post fala. */
  quem: string;
  /** Cada motivo diferente que as lâminas dão para o que aconteceu (vazio: nenhum). */
  causas: string[];
}

const limpa = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

/** O resumo da resposta do modelo; sem ele (ou sem frase), undefined. */
export function lerResumo(json: unknown): ResumoCego | undefined {
  const r = (json as { resumo?: { frase?: unknown; quem?: unknown; causas?: unknown } })?.resumo;
  const frase = limpa(r?.frase);
  if (!r || !frase) return undefined;
  const causas = Array.isArray(r.causas) ? r.causas.map(limpa).filter(Boolean) : [];
  return { frase, quem: limpa(r.quem), causas };
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Palavras de 4 letras ou mais que não dizem do que a frase trata. */
const VAZIAS = new Set([
  "para", "pela", "pelo", "pelas", "pelos", "como", "mais", "menos", "quando", "porque", "isso", "isto", "esse", "essa", "este", "esta", "aquele", "aquela",
  "dele", "dela", "deles", "delas", "nele", "nela", "eles", "elas", "voce", "voces", "minha", "meus", "minhas", "seus", "suas", "nosso", "nossa",
  "sobre", "entre", "depois", "antes", "ainda", "muito", "muita", "muitos", "muitas", "todo", "toda", "todos", "todas", "cada", "outro", "outra",
  "tinha", "estava", "eram", "foram", "sendo", "fica", "ficou", "passou", "passa", "fazer", "faz", "fez", "coisa", "pessoa", "gente", "sempre",
  "nunca", "aqui", "assim", "tambem", "apenas", "hoje", "agora", "quem", "qual", "onde", "nada", "tudo", "mesmo", "mesma", "desde", "entao",
  "porem", "contudo", "sera", "seria", "teve", "tido", "pode", "deve", "vira", "virou", "acha", "achou", "nao", "diz", "disse",
]);

/** Os radicais (as 4 primeiras letras) das palavras que dizem do que o texto trata. */
function radicais(t: string): Set<string> {
  const out = new Set<string>();
  for (const w of semAcento(t).match(/\p{L}{4,}/gu) ?? []) if (!VAZIAS.has(w)) out.add(w.slice(0, 4));
  return out;
}

/** Quanto do fio precisa aparecer no resumo para dizer que as lâminas contam a mesma história. */
export const COBERTURA_MINIMA = 0.4;

/**
 * O resumo cego bate com o fio da pauta quando ao menos COBERTURA_MINIMA dos radicais do fio aparecem nele (frase, quem
 * e causas). `faltam` são as palavras do fio que as lâminas não contaram, para a reescrita.
 */
export function fioBate(resumo: ResumoCego | string, fio: string): { bate: boolean; cobertura: number; faltam: string[] } {
  const r = typeof resumo === "string" ? resumo : [resumo.frase, resumo.quem, ...resumo.causas].join(" ");
  const doResumo = radicais(r);
  const palavras = [...new Set((semAcento(fio).match(/\p{L}{4,}/gu) ?? []).filter((w) => !VAZIAS.has(w)))];
  const doFio = new Set(palavras.map((w) => w.slice(0, 4)));
  if (!doFio.size) return { bate: true, cobertura: 1, faltam: [] };
  const presentes = [...doFio].filter((x) => doResumo.has(x)).length;
  const cobertura = Math.round((presentes / doFio.size) * 100) / 100;
  return { bate: cobertura >= COBERTURA_MINIMA, cobertura, faltam: palavras.filter((w) => !doResumo.has(w.slice(0, 4))) };
}

/** Duas causas são a mesma quando metade ou mais dos radicais da menor estão na outra. */
function mesmaCausa(a: string, b: string): boolean {
  const ra = radicais(a), rb = radicais(b);
  const menor = ra.size <= rb.size ? ra : rb, maior = menor === ra ? rb : ra;
  if (!menor.size) return true;
  return [...menor].filter((x) => maior.has(x)).length / menor.size >= 0.5;
}

/** As lâminas dão mais de uma causa diferente para o que aconteceu (o post não decidiu um caminho). */
export function causasDemais(r: ResumoCego): boolean {
  const distintas: string[] = [];
  for (const c of r.causas) if (!distintas.some((d) => mesmaCausa(d, c))) distintas.push(c);
  return distintas.length > 1;
}

/**
 * O portão do fio (Rodada 16, combinado com a Forja): o estrategista grava no post `fio_da_historia` (quem, o que
 * aconteceu e por quê); o avaliador compara com o resumo cego. As lâminas que contam outra história, ou que dão mais de
 * uma causa, abrem "texto_confuso" com o motivo para a reescrita. Sem fio ou sem resumo, nada.
 */
export function portaoDoFio(post: { fio_da_historia?: unknown }, resumo: ResumoCego | undefined): { regra: "texto_confuso"; motivo: string } | null {
  const fio = limpa(post.fio_da_historia);
  if (!fio || !resumo) return null;
  const motivos: string[] = [];
  const f = fioBate(resumo, fio);
  if (!f.bate) motivos.push(`As lâminas não contam o fio da pauta («${fio}»); lidas sozinhas, dizem: «${resumo.frase}». Faltou: ${f.faltam.slice(0, 6).join(", ")}.`);
  if (causasDemais(resumo)) motivos.push(`As lâminas dão mais de uma causa (${resumo.causas.map((c) => `«${c}»`).join(" e ")}): fique com a do fio e tire a outra.`);
  return motivos.length ? { regra: "texto_confuso", motivo: motivos.join(" ") } : null;
}
