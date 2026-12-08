// Rodada 17 (Prisma, Frente A): a prova curta de uma regra aprovada, antes de ela ligar sozinha. A mesma pauta do banco
// fixo (data/qualidade/r17/banco-prova.json) é escrita pelo motor sem a regra e com ela; o juiz às cegas da R16
// (compararPosts: duas ordens, vitória só quando as duas concordam) lê cada par. "liga" quando a versão com a regra ganha
// ou empata em todos os pares (regra da banca cega); uma derrota reprova. Só texto, sem imagem. Erro, teto estourado ou
// estimativa alta nunca viram derrota da regra: viram "nao_provada", com o motivo, e nada é gravado.
// Regra SÓ do estrategista (decisão do Bruno, 07/10) se prova pela cadeia inteira (estrategista e escrita, ~US$ 0,30 por
// chamada), com 1 par e teto de ~US$ 0,70, e liga se não perder; as outras seguem na prova de escrita (2 pares, US$ 0,45).
// O motor (da Forja, prova-motor.ts) e o juiz entram por injeção; o gasto, pelos ganchos conferirTeto e aoGastar (o src
// não importa scripts/). Assinatura combinada com a Forja em 06/10.
import { z } from "zod";
import type { PostGerado } from "@/lib/types";
import { compararPosts, formatoDoPar, type ChamarPar } from "@/lib/qualidade/avaliador/pares";
import { formatoDaPeca } from "@/lib/qualidade/avaliador/subjetivo";
import { ROTEIRO } from "@/lib/qualidade/medidas";
import type { Prova, RegraMotor } from "./contrato";

// ---------- O banco de pautas da prova ----------

export const FORMATOS_DA_PROVA = ["carrossel", "imagem-unica", "roteiro"] as const;

export const pautaDaProvaSchema = z.object({
  /** Único no banco: "<amostra>-<nicho>[-sufixo]". */
  id: z.string().min(1),
  nicho: z.string().min(1),
  /** "carrossel", "imagem-unica" ou "roteiro"; o fio (print de tweets) é carrossel com `fio`. */
  formato: z.enum(FORMATOS_DA_PROVA),
  fio: z.boolean(),
  amostra: z.enum(["r15c", "r16"]),
  /** O id do post (ou do roteiro) na pauta da amostra. */
  post_id: z.string().min(1),
  /** A pauta onde ele está, relativa à raiz do repositório. */
  pauta_arquivo: z.string().optional(),
  /** O JSON do post ou do roteiro como a amostra o guardou (sem a avaliação e a cirurgia): o motor refaz o briefing dele. */
  post_original: z.unknown(),
});
export type PautaDaProva = z.infer<typeof pautaDaProvaSchema>;

export const bancoProvaSchema = z.object({ versao: z.literal("banco-prova-v1"), gerado_em: z.string(), pautas: z.array(pautaDaProvaSchema).min(1) });
export type BancoProva = z.infer<typeof bancoProvaSchema>;

// ---------- As portas (quem entra por injeção) ----------

/** O motor de verdade (Forja): escreve UM post a partir da pauta, só o texto, com exatamente a lista de regras dada. */
export type RodarMotorComRegras = (pauta: PautaDaProva, regras: readonly RegraMotor[]) => Promise<{ post: PostGerado | null; dolares: number; escolhidas?: string[] }>;

export interface DepsDaProva {
  motor: RodarMotorComRegras;
  /** A cadeia inteira (estrategista e escrita; Forja, prova-motor.ts): só para a regra que é só do estrategista. */
  cadeia?: RodarMotorComRegras;
  /** O que uma chamada da cadeia deve custar (sem ele, ESTIMATIVA_CADEIA). */
  custoEstimadoCadeia?: (pauta: PautaDaProva, regras: readonly RegraMotor[]) => number;
  /** Uma ordem do juiz; nos testes, um falso. Sem ele, o juiz de verdade (avaliador/pares.ts). */
  chamarJuiz?: ChamarPar;
  /** Quanto o motor deve custar para esta pauta com esta lista (a Forja sabe, pelas etapas); sem ele, ESTIMATIVA_MOTOR. */
  custoEstimado?: (pauta: PautaDaProva, regras: readonly RegraMotor[]) => number;
  /** Chamado antes de cada etapa paga com o que ela deve custar: lança se passar do teto do terminal ou da rodada. */
  conferirTeto?: (reserva: number) => void;
  /** Chamado depois de cada chamada paga: o script anota no livro da rodada ("prisma:prova:..."). */
  aoGastar?: (rotulo: string, dolares: number) => void;
  agora?: () => Date;
  /** Teto desta prova, em dólares (padrão 0,45). */
  teto_usd?: number;
}

export interface OpcoesDaProva {
  /** Para no primeiro par perdido (padrão): perder um já reprova, e o resto custaria à toa. */
  parar_na_derrota?: boolean;
  /**
   * Rodada 19, Onda 2 (regras como repertório): a regra não vale para todo post, então a prova mede o lote. Vai pela cadeia (o
   * estrategista escolhe) e só o par em que ele escolheu a regra conta, com ela contra sem ela; a pauta em que ela não foi
   * escolhida não vira vitória nem derrota (e o lado sem a regra nem roda). Nenhuma pauta com a regra escolhida: não provada.
   */
  repertorio?: boolean;
}

/** Quantas pautas a prova pelo lote examina, no máximo, até achar uma em que a regra foi escolhida. */
export const MAX_PAUTAS_NO_REPERTORIO = 4;

export type ResultadoDaProva = { status: "provada"; prova: Prova } | { status: "nao_provada"; motivo: string };

export const TETO_PROVA_USD = 0.45;
/** Teto da prova pela cadeia inteira (regra só do estrategista), em dólares: ~US$ 0,30 por chamada, duas chamadas e um par de juiz. */
export const TETO_PROVA_CADEIA_USD = 0.7;
/** Uma chamada da cadeia quando ninguém diz: o estrategista (Opus) e a escrita. */
export const ESTIMATIVA_CADEIA = 0.3;
/** Quanto custa o juiz em um par (duas ordens), com folga: ~US$ 0,042 na R15C. */
export const RESERVA_JUIZ_PAR = 0.045;
/** O motor numa pauta quando ninguém diz: uma escrita do Sonnet 5.5, sem ciclo nem imagem. */
export const ESTIMATIVA_MOTOR = 0.07;
const PARES = 2;

// ---------- A escolha das pautas ----------

/** Número fixo por texto: a mesma regra recebe sempre as mesmas pautas. */
function mistura(t: string): number {
  let h = 2166136261;
  for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** A regra é só do estrategista: a escrita sozinha não a mede, só a cadeia inteira. */
export const soDoEstrategista = (r: RegraMotor): boolean => r.alcance.etapas.length > 0 && r.alcance.etapas.every((e) => e === "estrategista");

/** A regra mexe na arte ou na imagem: a prova só de texto não a mede. */
export const exigeImagem = (r: RegraMotor): boolean => r.alcance.etapas.includes("arte") || r.alcance.etapas.includes("imagem");

/**
 * Duas pautas do alcance da regra (os formatos dela; vazio, todos), sempre as mesmas para a mesma regra. A segunda
 * prefere outro formato e outro nicho que a primeira: a regra é geral, não deve ser provada num caso só.
 */
export function escolherPautas(regra: RegraMotor, banco: readonly PautaDaProva[], n = PARES): PautaDaProva[] {
  const ordem = elegiveis(regra, banco);
  const escolhidas: PautaDaProva[] = [];
  while (ordem.length && escolhidas.length < n) {
    const melhor = maisDistinta(ordem, escolhidas);
    escolhidas.push(melhor);
    ordem.splice(ordem.indexOf(melhor), 1);
  }
  return escolhidas;
}

/** As pautas do alcance da regra (os formatos dela; vazio, todos), em ordem fixa para a mesma regra. */
function elegiveis(regra: RegraMotor, banco: readonly PautaDaProva[]): PautaDaProva[] {
  const formatos = regra.alcance.formatos;
  // Regra do estrategista é geral e a cadeia custa caro: de preferência num carrossel, o formato dominante.
  const preferido = (p: PautaDaProva) => (soDoEstrategista(regra) && !(p.formato === "carrossel" && !p.fio) ? 1 : 0);
  // Rodada 18: a cadeia cobre o roteiro de vídeo (rodarCadeiaComRegras, da Forja): a pauta de roteiro entra também para a regra do
  // estrategista, de preferência só quando a regra pede roteiro (o carrossel segue sendo o formato dominante).
  return banco.filter((p) => !formatos.length || formatos.includes(p.formato)).sort((a, b) => preferido(a) - preferido(b) || mistura(`${regra.id}:${a.id}`) - mistura(`${regra.id}:${b.id}`));
}

/** A candidata que mais difere das já escolhidas (outro formato pesa 2, outro nicho 1); sem escolhidas, a primeira. */
function maisDistinta(candidatas: readonly PautaDaProva[], escolhidas: readonly PautaDaProva[]): PautaDaProva {
  const distinta = (p: PautaDaProva) => escolhidas.reduce((s, e) => s + (e.formato !== p.formato ? 2 : 0) + (e.nicho !== p.nicho ? 1 : 0), 0);
  return candidatas.reduce((m, p) => (distinta(p) > distinta(m) ? p : m), candidatas[0]);
}

/** O motor recusou a pauta antes de gastar porque nenhuma regra da lista entra no pedido dela (ProvaSemEfeito, da Forja). */
const semEfeito = (e: unknown): e is Error => e instanceof Error && (e.constructor.name === "ProvaSemEfeito" || /não mediria nada/.test(e.message));

// ---------- O que o juiz lê ----------

/** O texto da peça para o juiz, igual ao da R16 (scripts/r16-juiz.ts): lâminas ou falas e a legenda, nada mais. */
export function textoParaJuiz(p: PostGerado): string {
  const legenda = (p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {})[0] ?? "").trim();
  const roteiro = p.padrao_inspirador === ROTEIRO;
  return [
    roteiro ? "Falas do vídeo:" : "Lâminas:",
    ...p.slides.map((s, i) => `${i + 1}. ${[s.titulo, s.texto].filter(Boolean).join(" / ").replace(/\n+/g, " / ")}`),
    ...(legenda ? [`Legenda: ${legenda.length > 700 ? `${legenda.slice(0, 700)}...` : legenda}`] : []),
  ].join("\n");
}

const RANGO = { baixa: 0, media: 1, alta: 2 } as const;

// ---------- A prova ----------

export async function provarRegra(regra: RegraMotor, banco: readonly PautaDaProva[], deps: DepsDaProva, op: OpcoesDaProva = {}): Promise<ResultadoDaProva> {
  const naoProvada = (motivo: string): ResultadoDaProva => ({ status: "nao_provada", motivo });
  const cadeia = soDoEstrategista(regra) || !!op.repertorio;
  const teto = deps.teto_usd ?? (cadeia ? TETO_PROVA_CADEIA_USD : TETO_PROVA_USD);
  const id8 = regra.id.slice(0, 8);
  const pararNaDerrota = op.parar_na_derrota ?? true;
  /** Pares da prova: 2 na escrita; 1 na cadeia (cada chamada custa ~US$ 0,30). */
  const pares_n = cadeia ? 1 : PARES;
  const motor = cadeia ? deps.cadeia : deps.motor;
  const lado = cadeia ? "cadeia" : "motor";

  if (exigeImagem(regra)) return naoProvada("Esta regra mexe na arte ou na imagem, e a prova curta só compara texto. Avise o Maestro: a prova com imagem custa mais e não é feita sem o aviso.");
  if (cadeia && !motor) return naoProvada("Esta regra é só do estrategista e se prova pela cadeia inteira, mas faltou o motor da cadeia (rodarCadeiaComRegras, da Forja) nas dependências da prova.");
  const candidatas = elegiveis(regra, banco);
  if (candidatas.length < pares_n) return naoProvada(`O banco de prova tem ${candidatas.length} de ${pares_n} pautas necessárias no alcance desta regra.`);

  // A regra ainda está "aprovada": o motor só lê as ligadas, então ela vai como ligada só dentro da prova.
  const comRegra: RegraMotor[] = [{ ...regra, estado: "ligada" }];
  const estimar = cadeia ? (deps.custoEstimadoCadeia ?? (() => ESTIMATIVA_CADEIA)) : (deps.custoEstimado ?? (() => ESTIMATIVA_MOTOR));
  const custoDoMotor = (p: PautaDaProva, lista: readonly RegraMotor[]) => estimar(p, lista);
  const plano = escolherPautas(regra, banco, pares_n);
  const estimativa = plano.reduce((s, p) => s + custoDoMotor(p, []) + custoDoMotor(p, comRegra) + RESERVA_JUIZ_PAR, 0);
  if (estimativa > teto) return naoProvada(`A estimativa da prova (US$ ${estimativa.toFixed(2)}) passa do teto dela (US$ ${teto.toFixed(2)}).`);

  // Na prova de escrita a parte do estrategista não roda; na da cadeia o estrategista escolhe o assunto de novo em cada lado.
  const aviso = cadeia
    ? "(prova pela cadeia inteira, 1 par: o estrategista escolhe o assunto de novo em cada lado, então os dois posts podem contar histórias diferentes) "
    : regra.alcance.etapas.includes("estrategista")
      ? "(só a parte de escrita foi provada; a do estrategista não roda aqui) "
      : "";
  let custo = 0;
  const pares: Prova["pares"] = [];
  const gastar = (rotulo: string, dolares: number) => {
    custo += dolares;
    deps.aoGastar?.(rotulo, dolares);
  };
  const reservar = (reserva: number) => {
    if (custo + reserva > teto) throw new Error(`O custo da prova passaria do teto dela (US$ ${teto.toFixed(2)}): gastei US$ ${custo.toFixed(2)} e a próxima etapa pede US$ ${reserva.toFixed(2)}; parei sem concluir.`);
    deps.conferirTeto?.(reserva);
  };

  const feitas: PautaDaProva[] = [];
  let semEfeitoMotivo: string | null = null;
  const naoEscolhida: string[] = [];
  try {
    while (pares.length < pares_n && candidatas.length && (!op.repertorio || pares.length + naoEscolhida.length < MAX_PAUTAS_NO_REPERTORIO)) {
      const pauta = maisDistinta(candidatas, feitas);
      candidatas.splice(candidatas.indexOf(pauta), 1);
      const k = pares.length;
      // No repertório o lado sem a regra só roda se a regra for escolhida: reserva o lado com a regra primeiro e o sem depois.
      reservar(op.repertorio ? custoDoMotor(pauta, comRegra) : custoDoMotor(pauta, []) + custoDoMotor(pauta, comRegra));
      // Uma de cada vez, a com a regra primeiro: se o motor recusa a pauta (ProvaSemEfeito) é antes de gastar, e o lado sem nem
      // é escrito; e o cache do sistema, que a primeira chamada da hora escreve, a segunda já lê.
      let com: Awaited<ReturnType<RodarMotorComRegras>>;
      try {
        com = await motor!(pauta, comRegra);
      } catch (erro) {
        if (!semEfeito(erro)) throw erro;
        semEfeitoMotivo = erro.message;
        continue;
      }
      gastar(`prova:${id8}:${lado}-com:${pauta.id}`, com.dolares);
      // Repertório: o estrategista não escolheu a regra para esta vaga, então não há efeito a medir; o lado sem a regra nem roda.
      if (op.repertorio && (!com.post || !(com.escolhidas ?? []).includes(regra.id))) {
        naoEscolhida.push(pauta.id);
        continue;
      }
      if (!com.post) throw new Error(`O motor não devolveu o post com a regra para a pauta ${pauta.id}.`);
      if (op.repertorio) reservar(custoDoMotor(pauta, []));
      const sem = await motor!(pauta, []);
      gastar(`prova:${id8}:${lado}-sem:${pauta.id}`, sem.dolares);

      reservar(RESERVA_JUIZ_PAR);
      // Na escrita os dois lados partem da mesma pauta e têm o mesmo formato; na cadeia o estrategista pode mudar o formato.
      const peca = (versao: "sem" | "com", post: PostGerado) => ({ id: `${pauta.id}:${versao}`, formato: formatoDoPar(cadeia ? formatoDaPeca(post) : pauta.formato), texto: textoParaJuiz(post), nicho: pauta.nicho });
      // a = sem a regra, b = com ela.
      if (!sem.post) throw new Error(`O motor não devolveu o post sem a regra para a pauta ${pauta.id}.`);
      const r = await compararPosts(peca("sem", sem.post), peca("com", com.post), { rotacao: k, chamar: deps.chamarJuiz, vaga: cadeia });
      gastar(`prova:${id8}:juiz:${pauta.id}`, r.dolares);

      const vencedor = r.vencedor === "b" ? "com" : r.vencedor === "a" ? "sem" : "empate";
      const certeza = vencedor === "empate" ? "baixa" : r.ordens.map((o) => o.certeza).reduce((m, c) => (RANGO[c] < RANGO[m] ? c : m));
      const porque = `${aviso}${r.ordens.map((o) => `Na ordem em que o post ${o.primeiro.endsWith(":com") ? "com" : "sem"} a regra veio primeiro: ${o.motivo || "sem motivo dado"}`).join(" ")}`;
      pares.push({ pauta: pauta.id, formato: pauta.fio ? `${pauta.formato} (fio)` : pauta.formato, vencedor, certeza, porque: porque.length > 800 ? `${porque.slice(0, 799).trimEnd()}…` : porque });
      feitas.push(pauta);
      if (vencedor === "sem" && pararNaDerrota) break;
    }
  } catch (erro) {
    return naoProvada(erro instanceof Error ? erro.message : "erro desconhecido na prova");
  }

  const reprovou = pares.some((p) => p.vencedor === "sem");
  if (!pares.length && naoEscolhida.length) return naoProvada(`O estrategista não escolheu esta regra em nenhuma das ${naoEscolhida.length} pautas provadas (${naoEscolhida.join(", ")}): ela é repertório e não entrou em nenhum lote, então não há o que medir.`);
  if (!reprovou && pares.length < pares_n) return naoProvada(semEfeitoMotivo ?? "A prova não terminou os pares que pede.");
  return { status: "provada", prova: { pares, resultado: reprovou ? "reprova" : "liga", custo_usd: +custo.toFixed(5), em: (deps.agora?.() ?? new Date()).toISOString() } };
}
