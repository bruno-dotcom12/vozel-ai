// Rodada 10 (A4): repetição por marca. As 7 fórmulas que saíram clonadas entre marcas no estoque antigo (no máximo 1
// vez por marca em 15 posts e nunca em 2 marcas na mesma semana) e o assunto de cada post (o mesmo no máximo 2 vezes
// em 15; Terra Firme saiu 6 vezes com solo ácido). Puro: o servidor conta, e só os ids vão ao motor.

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export interface Formula {
  id: string;
  /** Como o motor e o founder leem a fórmula. */
  nome: string;
  /** No texto sem acento e em minúsculas. */
  re: RegExp;
}

export const FORMULAS: Formula[] = [
  { id: "e-caro", nome: '"[X] é caro?"', re: /(?:^|[^\p{L}])e (?:mais |muito )?car[oa]\?/u },
  { id: "sabe-quem", nome: '"Sabe quem...?"', re: /(?:^|[^\p{L}])sabe quem(?=[^\p{L}]|$)/u },
  { id: "quase-fechei", nome: '"quase fechei"', re: /(?:^|[^\p{L}])quase fech(?:ei|amos|ou|ar)(?=[^\p{L}]|$)/u },
  { id: "cliente-chorou", nome: '"cliente chorou"', re: /(?:^|[^\p{L}])(?:cliente|paciente|alun[oa]|senhora|senhor|mae|pai|noiv[oa]|dona|ela|ele)(?=[^\p{L}])[^.!?\n]{0,40}chor(?:ou|ava|ando|ar)(?=[^\p{L}]|$)/u },
  { id: "prefiro-perder-cliente", nome: '"prefiro perder cliente"', re: /(?:^|[^\p{L}])prefiro perder (?:o |um |uma |a )?(?:client|venda)/u },
  { id: "ritual-equipe", nome: "ritual da equipe", re: /(?:^|[^\p{L}])ritual(?=[^\p{L}]|$)/u },
  { id: "pandemia-2020", nome: "pandemia de 2020", re: /(?:^|[^\p{L}])pandemia(?=[^\p{L}]|$)/u },
];

const PORID = new Map(FORMULAS.map((f) => [f.id, f]));
export const nomeDaFormula = (id: string) => PORID.get(id)?.nome ?? id;

/** As fórmulas que o texto usa (ids, na ordem de FORMULAS). */
export function formulasDoTexto(texto: string): string[] {
  const t = semAcento(texto);
  return FORMULAS.filter((f) => f.re.test(t)).map((f) => f.id);
}

const VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "em", "no", "na", "nos", "nas", "para", "pra", "com", "sem", "por", "um", "uma", "que"]);

/** Radicais de 4 letras das palavras do assunto, sem as vazias ("acidez do solo" e "solo ácido" dão "acid solo"). */
export function chaveDoAssunto(assunto: string): string {
  return [...new Set(semAcento(assunto).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !VAZIAS.has(w)).map((w) => w.slice(0, 4)))].sort().join(" ");
}

/** Mesmo assunto: mesma chave ou 60% dos radicais em comum. */
export function mesmoAssunto(a: string, b: string): boolean {
  const x = chaveDoAssunto(a);
  const y = chaveDoAssunto(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const ax = new Set(x.split(" "));
  const by = y.split(" ");
  const comuns = by.filter((w) => ax.has(w)).length;
  return comuns / new Set([...ax, ...by]).size >= 0.6;
}

/** Assuntos que já saíram `limite` vezes ou mais nos recentes (o primeiro texto de cada grupo). */
export function assuntosEsgotados(recentes: string[], limite = 2): string[] {
  const grupos: { assunto: string; n: number }[] = [];
  for (const a of recentes.filter((x) => x.trim())) {
    const g = grupos.find((x) => mesmoAssunto(x.assunto, a));
    if (g) g.n++;
    else grupos.push({ assunto: a.trim(), n: 1 });
  }
  return grupos.filter((g) => g.n >= limite).map((g) => g.assunto);
}

// ---------- Registro local da semana ----------
// Segunda volta da R10: a trava entre marcas lê o histórico do servidor (formulasDaSemana); lotes gerados no mesmo
// processo (sem conta, ou em série antes de a análise ser salva) não aparecem lá. O registro local soma as fórmulas
// dos lotes que terminaram neste processo, por 7 dias. Só ids de fórmula e o domínio; nenhum texto.

const SEMANA_MS = 7 * 86_400_000;
const registro: { dominio: string; formulas: string[]; em: number }[] = [];

/** Guarda as fórmulas de um lote que terminou (o domínio da marca e os textos dos posts). */
export function registrarFormulasDoLote(dominio: string, textos: string[], agora = new Date()): void {
  const formulas = [...new Set(textos.flatMap(formulasDoTexto))];
  if (!formulas.length || !dominio) return;
  registro.push({ dominio: dominio.toLowerCase(), formulas, em: agora.getTime() });
  while (registro.length > 500) registro.shift();
}

/** As fórmulas que outras marcas usaram neste processo nos últimos 7 dias. */
export function formulasLocaisDaSemana(dominio: string, agora = new Date()): string[] {
  const minha = dominio.toLowerCase();
  return [...new Set(registro.filter((r) => r.dominio !== minha && agora.getTime() - r.em < SEMANA_MS).flatMap((r) => r.formulas))];
}

/** Só para os testes. */
export function limparRegistroLocal(): void {
  registro.length = 0;
}
