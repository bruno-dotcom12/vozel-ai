// Rodada 15B (B): os arquétipos (Rodada 15C: cena do grupo, história, número, erro comum, confronto) em rotação por
// marca, sem repetir o mesmo arquétipo duas vezes seguidas (nem com o último post da marca). História só com caso real
// reservado ao post; número só com número real nas fontes; sem nenhum dos dois, cena do grupo, erro comum ou confronto
// (o motor não inventa caso; a cena do grupo é o que todo o grupo vive, sem caso de ninguém).
//
// Ligação com rotacao.ts: o tipo de pauta (caso, tutorial, opinião, bastidor, prova) diz O QUE o post entrega (o
// material e a promessa); o arquétipo diz COMO ele abre e conta (a forma do gancho e da narrativa). São rotações
// separadas, as duas a partir do histórico da marca: um tutorial pode abrir como erro comum ou como confronto, um caso
// como história ou como número. Com o estrategista ligado o tipo de pauta sai e o arquétipo fica: é ele que garante a
// variação de formato que o Bruno pediu.
import { ARQUETIPOS, ARQUETIPOS_COM_DADO, type Arquetipo } from "@/lib/qualidade/avaliador/tipos";

/** O que cada arquétipo pede, no pedido do estrategista e do escritor (princípio, nunca a frase de um caso). */
export const DESCRICAO_ARQUETIPO: Record<Arquetipo, string> = {
  cena_do_grupo: "cena do grupo: um grupo do público da marca (o cargo, a fase, a situação) se reconhece numa cena que todos ali já viveram, em poucas falas ou situações, com ou sem humor de nicho; o personagem, se entrar, serve à cena; sempre ligada ao que a marca vende, e quem lê manda para o colega do mesmo grupo",
  historia: "história: uma pessoa com nome, numa cena específica, com um problema, a virada e a prova num slide; a lição sai da história, não de um sermão",
  numero: "número: abre com um dado real das fontes que surpreende quem lê, com o que ele mede, e explica o porquê nas lâminas seguintes",
  erro_comum: "erro comum: mostra algo que o leitor faz hoje sem perceber que perde com isso, por que acontece e o que fazer no lugar",
  confronto: "confronto: contraria uma crença comum do nicho com um argumento que o leitor consegue conferir, sem atacar ninguém",
};

/** O que a vaga tem de real para sustentar o arquétipo. */
export interface DadosDaVaga {
  /** Caso real (história, cliente, bastidor) reservado ao post. */
  caso: boolean;
  /** Número real nas fontes (do item reservado ao post ou das fontes da marca). */
  numero: boolean;
}

/** Número que sustenta um caso ou um dado: duas casas ou mais, R$, porcentagem ou número com unidade. */
const NUMERO_REAL = /\d{2,}|R\$\s*\d|\d\s*%|\d+\s*(mil|reais|anos|meses|dias|horas|clientes|vezes|quilos|kg|semanas)\b/i;
const TIPOS_DE_CASO = new Set(["historia", "cliente", "bastidor", "prova"]);

/** Os dados da vaga pelos itens da memória reservados a ela e pelo número das fontes da marca. */
export function dadosDaVaga(itens: { tipo?: string; texto: string }[], numeroNasFontes: boolean): DadosDaVaga {
  return {
    caso: itens.some((it) => TIPOS_DE_CASO.has(String(it.tipo))),
    numero: numeroNasFontes || itens.some((it) => NUMERO_REAL.test(it.texto)),
  };
}

/** Os arquétipos que a vaga sustenta, na ordem da rotação. */
export function arquetiposPermitidos(d: DadosDaVaga): Arquetipo[] {
  return ARQUETIPOS.filter((a) => !ARQUETIPOS_COM_DADO.includes(a) || (a === "historia" ? d.caso : d.numero));
}

/** Um número estável a partir do texto (a semente da rotação). */
function pontoDaSemente(t: string): number {
  let h = 0;
  for (const c of t) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return h % ARQUETIPOS.length;
}

/** Os arquétipos válidos do histórico da conta (o mais novo primeiro). */
export function arquetiposRecentes(lista: readonly (string | null | undefined)[]): Arquetipo[] {
  return lista.filter((a): a is Arquetipo => (ARQUETIPOS as readonly string[]).includes(String(a)));
}

/**
 * O arquétipo de cada post do lote, em ordem: o preferido (do estrategista ou do ciclo) quando a vaga sustenta e não
 * repete o anterior; senão o próximo da rotação depois do anterior, pulando o que a vaga não sustenta. O anterior do
 * primeiro post é o último arquétipo da marca (`recentes[0]`).
 */
export function arquetiposDoLote(dados: DadosDaVaga[], recentes: readonly string[] = [], preferidos: (Arquetipo | undefined)[] = [], semente?: string): Arquetipo[] {
  let anterior: Arquetipo | undefined = arquetiposRecentes(recentes.slice(0, 1))[0];
  // Conserto (b) do Maestro: conta sem histórico começava sempre pelo primeiro da rotação (cena do grupo em toda vaga
  // gerada sozinha); com a semente da marca, o começo varia entre marcas e fica o mesmo para a mesma marca.
  if (!anterior && semente) anterior = ARQUETIPOS[(pontoDaSemente(semente) + ARQUETIPOS.length - 1) % ARQUETIPOS.length];
  return dados.map((d, i) => {
    const pode = arquetiposPermitidos(d).filter((a) => a !== anterior);
    const pref = preferidos[i];
    let escolhido: Arquetipo;
    if (pref && pode.includes(pref)) escolhido = pref;
    else {
      const k = anterior ? ARQUETIPOS.indexOf(anterior) + 1 : 0;
      escolhido = Array.from({ length: ARQUETIPOS.length }, (_, p) => ARQUETIPOS[(k + p) % ARQUETIPOS.length]).find((a) => pode.includes(a)) ?? pode[0];
    }
    anterior = escolhido;
    return escolhido;
  });
}

/**
 * Auditoria da Fase 2: o arquétipo para recontar um post quando o portão de variação abre. O próximo da rotação depois do
 * atual que a vaga sustenta (os dados dela) e que não repete os vizinhos do lote nem o último da marca (`evitar`); sem
 * nenhum, undefined (a variação fica no aviso).
 */
export function arquetipoDeTroca(atual: Arquetipo | undefined, dados: DadosDaVaga, evitar: readonly (string | null | undefined)[]): Arquetipo | undefined {
  const pode = arquetiposPermitidos(dados).filter((a) => a !== atual && !evitar.includes(a));
  const k = atual ? ARQUETIPOS.indexOf(atual) + 1 : 0;
  return Array.from({ length: ARQUETIPOS.length }, (_, p) => ARQUETIPOS[(k + p) % ARQUETIPOS.length]).find((a) => pode.includes(a));
}
