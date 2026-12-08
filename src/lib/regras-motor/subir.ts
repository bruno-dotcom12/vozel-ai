// Subir as regras ligadas do armazém local para o banco (Rodada 17; Forja, antes do deploy). As regras que o Bruno aprova e a
// prova curta liga nascem no arquivo local (data/regras-motor/regras.json, o armazém de desenvolvimento); em produção o motor lê
// o banco. Este módulo é o núcleo de scripts/r17-subir-regras.ts: planeja (seco por padrão) e aplica pelas duas funções da
// migração 202610070220, criar_regra_motor (que só cria em 'proposta') e mudar_regra_motor (que leva a 'ligada' com a prova, o
// comentário do Bruno e as datas), e confere o que ficou. Só lê o arquivo; nunca sobrescreve o que o banco já tem.
import type { RegraMotor } from "./contrato";
import type { Armazem } from "./repositorio";

/** Os limites das colunas jsonb em bytes (a migração: octet_length do texto do jsonb). */
const LIMITES_JSONB = { pergunta: 4000, alcance: 4000, origem: 60000, proposta: 20000, sob_medida: 8000, validacao: 20000, prova: 30000 } as const;

/** O texto que o Postgres faz de um jsonb (": " e ", " com espaço), para medir o que a coluna mediria. */
function textoComoJsonb(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(textoComoJsonb).join(", ")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${textoComoJsonb(x)}`).join(", ")}}`;
  return JSON.stringify(v ?? null);
}
const bytes = (v: unknown) => Buffer.byteLength(textoComoJsonb(v), "utf8");
const caracteres = (t: string) => [...t].length;

/** Por que o banco recusaria esta regra (coluna e limite), ou null. */
function motivoDeRecusa(r: RegraMotor): string | null {
  for (const [coluna, limite] of Object.entries(LIMITES_JSONB)) {
    const valor = r[coluna as keyof typeof LIMITES_JSONB];
    if (valor == null) continue;
    if (bytes(valor) > limite) return `a coluna ${coluna} passa de ${limite} bytes (${bytes(valor)}): o banco recusaria`;
  }
  if (caracteres(r.principio) < 20 || caracteres(r.principio) > 400) return "o princípio precisa ter de 20 a 400 caracteres: o banco recusaria";
  if (r.comentario_bruno && caracteres(r.comentario_bruno) > 2000) return "o comentário do Bruno passa de 2000 caracteres: o banco recusaria";
  return null;
}

export type AcaoDaSubida =
  /** Não está no banco: cria em 'proposta' e liga. */
  | { acao: "criar"; regra: RegraMotor }
  /** Está no banco em 'proposta' (uma rodada anterior criou e não ligou): só liga. */
  | { acao: "completar"; regra: RegraMotor }
  /** Já está no banco em outro estado: não mexe. */
  | { acao: "pular"; regra: RegraMotor; motivo: string }
  /** O banco recusaria: não envia. */
  | { acao: "barrar"; regra: RegraMotor; motivo: string };

export interface PlanoDaSubida {
  acoes: AcaoDaSubida[];
  ligadasNoArquivo: number;
  consultouOBanco: boolean;
}

/**
 * O que a subida faria. Das regras do arquivo, só as ligadas. `banco` null: sem as chaves do banco, o plano sai sem consultar
 * (tudo 'criar'); não dá para gravar assim.
 */
export async function planejarSubida(local: Armazem, banco: Armazem | null): Promise<PlanoDaSubida> {
  const ligadas = (await local.listar()).filter((r) => r.estado === "ligada").sort((a, b) => a.criada_em.localeCompare(b.criada_em));
  const acoes: AcaoDaSubida[] = [];
  for (const regra of ligadas) {
    const noBanco = banco ? await banco.obter(regra.id) : null;
    if (noBanco) {
      acoes.push(noBanco.estado === "proposta" ? { acao: "completar", regra } : { acao: "pular", regra, motivo: `já está no banco (${noBanco.estado}); não mexo` });
      continue;
    }
    const recusa = motivoDeRecusa(regra);
    acoes.push(recusa ? { acao: "barrar", regra, motivo: recusa } : { acao: "criar", regra });
  }
  return { acoes, ligadasNoArquivo: ligadas.length, consultouOBanco: !!banco };
}

export const COMANDO_DA_SUBIDA = "npx tsx --env-file=.env.local scripts/r17-subir-regras.ts --aplicar";

const resumo = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** O plano em texto para o terminal: regra por regra, o que faria, e o comando para gravar. */
export function textoDoPlano(plano: PlanoDaSubida, aplicar: boolean): string {
  if (!plano.acoes.length) return "Nenhuma regra ligada no arquivo local: nada a subir.";
  const linhas = [
    `Regras ligadas no arquivo local: ${plano.ligadasNoArquivo}.`,
    plano.consultouOBanco ? "Banco consultado (só leitura)." : "Não consultei o banco (sem as chaves no ambiente): o plano supõe que nenhuma está lá.",
  ];
  for (const a of plano.acoes) {
    linhas.push(`- ${a.regra.id}: "${resumo(a.regra.principio)}"`);
    if (a.acao === "criar") linhas.push(`    ${aplicar ? "cria" : "criaria"} no banco em 'proposta' (id, princípio, pergunta, alcance, origem, proposta, sob_medida, validação, criada_em) e ${aplicar ? "liga" : "ligaria"} (estado ligada, prova ${a.regra.prova?.resultado ?? "sem prova"}, comentário do Bruno, decidida_em, ligada_em)`);
    else if (a.acao === "completar") linhas.push(`    já está no banco em 'proposta' (uma rodada anterior parou no meio): ${aplicar ? "liga" : "ligaria"} sem criar de novo`);
    else if (a.acao === "pular") linhas.push(`    ${aplicar ? "pula" : "pularia"}: ${a.motivo}`);
    else linhas.push(`    BARRADA: ${a.motivo}`);
  }
  if (!aplicar) linhas.push("", "Seco: nada foi gravado.", `Para gravar: ${COMANDO_DA_SUBIDA}`);
  return linhas.join("\n");
}

export interface ResultadoDaSubida {
  id: string;
  acao: AcaoDaSubida["acao"];
  ok: boolean;
  mensagem: string;
  /** Os campos em que o banco ficou diferente do arquivo, depois de gravar. */
  divergencias?: string[];
}

/** Os campos que a subida garante iguais entre o arquivo e o banco. */
const CAMPOS_CONFERIDOS = ["id", "estado", "principio", "pergunta", "alcance", "origem", "proposta", "sob_medida", "validacao", "prova", "comentario_bruno", "criada_em", "decidida_em", "ligada_em"] as const;

function iguais(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => iguais(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in b && iguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return false;
}

const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : "erro");

/**
 * Grava o plano. Para cada regra: 'criar' cria em 'proposta' e liga; 'completar' só liga; 'pular' e 'barrar' não gravam. Depois
 * de ligar, lê a regra do banco e confere cada campo com o do arquivo. Nunca lança por uma regra: o resultado traz o motivo
 * (uma falha de migração ausente já aparece no plano, que lê o banco antes).
 */
export async function aplicarSubida(banco: Armazem, plano: PlanoDaSubida): Promise<ResultadoDaSubida[]> {
  const resultados: ResultadoDaSubida[] = [];
  for (const a of plano.acoes) {
    const base = { id: a.regra.id, acao: a.acao };
    if (a.acao === "pular") {
      resultados.push({ ...base, ok: true, mensagem: a.motivo });
      continue;
    }
    if (a.acao === "barrar") {
      resultados.push({ ...base, ok: false, mensagem: `não enviada: ${a.motivo}` });
      continue;
    }
    const regra = a.regra;
    try {
      if (a.acao === "criar") await banco.criar(regra);
    } catch (e) {
      resultados.push({ ...base, ok: false, mensagem: `a criação falhou, nada ficou no banco: ${mensagemDe(e)}` });
      continue;
    }
    try {
      const r = await banco.mudar(regra.id, ["proposta"], {
        estado: "ligada",
        prova: regra.prova,
        comentario_bruno: regra.comentario_bruno,
        decidida_em: regra.decidida_em,
        ligada_em: regra.ligada_em,
      });
      if (r.status !== "ok") throw new Error(r.status === "nao_achou" ? "a regra não foi achada" : `o estado no banco mudou para ${r.regra.estado}`);
    } catch (e) {
      resultados.push({ ...base, ok: false, mensagem: `a regra ficou no banco em 'proposta' (${mensagemDe(e)}); rode de novo: o script completa a ligação sem criar outra` });
      continue;
    }
    const guardada = await banco.obter(regra.id).catch(() => null);
    const divergencias = guardada ? CAMPOS_CONFERIDOS.filter((c) => !iguais(regra[c], guardada[c])) : ["(a regra não foi achada ao conferir)"];
    resultados.push(divergencias.length
      ? { ...base, ok: false, mensagem: `gravada, mas o banco ficou diferente do arquivo em: ${divergencias.join(", ")}`, divergencias: [...divergencias] }
      : { ...base, ok: true, mensagem: a.acao === "criar" ? "criada e ligada; conferi todos os campos com o arquivo" : "ligada; conferi todos os campos com o arquivo" });
  }
  return resultados;
}
