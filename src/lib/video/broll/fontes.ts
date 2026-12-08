// Rodada 18 (Lente), Frente D: do plano às fontes. Cada B-roll do plano vira uma imagem num link do R2 que o VPS lê (ele só lê do R2): a foto da biblioteca do founder é copiada
// para lá; a cena de IA (objeto, lugar ou mãos, nunca pessoa) é gerada na hora, até o máximo do pedido. A fonte que falha sai do plano. Injeção de dependências: a leitura da
// biblioteca, o gerador, o R2 e os links vêm de quem chama (o site, ou o script de teste).
import type { InsercaoBroll, TarefaBroll } from "../tarefa-midia";
import { pedidoDeCenaSeguro, type Insercao } from "./plano";

/** De onde veio cada B-roll (registro por clipe: o que o founder mandou, o vídeo de banco com a licença, a cena gerada ou o cartão). */
export interface OrigemDaFonte {
  fonte: "founder" | "banco" | "ia";
  detalhe: string;
}

export interface DependenciasDeFontes {
  /** A foto da biblioteca (já lida do storage) e o foco do recorte na análise, ou null se sumiu. */
  lerFoto: (midiaId: string) => Promise<{ bytes: Buffer; foco?: { x: number; y: number } } | null>;
  /**
   * Rodada 22: foto OU vídeo (do founder ou de banco), com a origem e a licença para o registro. Quando existe, vale no lugar de `lerFoto`.
   * O vídeo sobe como .mp4 e vira fonte `video`.
   */
  lerMidia?: (midiaId: string) => Promise<{ bytes: Buffer; tipo: "imagem" | "video"; foco?: { x: number; y: number }; origem?: OrigemDaFonte } | null>;
  /** A cena de IA a partir do pedido já com a guarda (JPEG vertical), ou lança se o gerador recusou ou falhou. */
  gerarCena: (pedido: string) => Promise<Buffer>;
  enviar: (chave: string, bytes: Buffer, tipo: string) => Promise<void>;
  /** Link de leitura assinado (R2) da chave. */
  link: (chave: string) => string;
  /** Pasta no R2 (sem barra no fim), por exemplo "videos/<conta>/<video>/broll". */
  pasta: string;
}

export type MotivoDaFonte = "pedido_com_pessoa" | "acima_do_maximo_de_ia" | "foto_indisponivel" | "cena_falhou" | "envio_falhou" | "tempo_esgotado";

/** Rodada 22 (banca 3 do Bruno: não demorar para entregar): o teto de tempo da etapa de imagens inteira; o que não chegou a tempo sai do plano. */
export const IA_TETO_MS = 30_000;
/** Quantas fontes (cenas de IA e clipes) se buscam ao mesmo tempo. */
export const FONTES_PARALELO = 4;

interface Pronta {
  bytes: Buffer;
  foco?: { x: number; y: number };
  tipoMidia: "imagem" | "video";
  origem: OrigemDaFonte;
}

export async function fontesDoBroll(
  insercoes: readonly Insercao[],
  d: DependenciasDeFontes,
  op: { maxIA: number; marca?: { cor: string; fonte: string }; tetoMs?: number; paralelo?: number },
): Promise<{ broll: TarefaBroll; ia_geradas: number; descartadas: { palavra_indice: number; motivo: MotivoDaFonte }[]; origens: (OrigemDaFonte & { palavra_indice: number })[]; stats: { ms: number; estourou: boolean } }> {
  const t0 = Date.now();
  const descartadas: { palavra_indice: number; motivo: MotivoDaFonte }[] = [];
  const sai = (i: Insercao, motivo: MotivoDaFonte) => void descartadas.push({ palavra_indice: i.palavra_indice, motivo });
  // 1) O que cada inserção precisa, na ordem do plano (o máximo de IA vale por essa ordem).
  const trabalhos: { k: number; i: Insercao; fazer: () => Promise<Pronta | null>; motivo: MotivoDaFonte; ia: boolean }[] = [];
  let iaPlanejadas = 0;
  for (const [k, i] of insercoes.entries()) {
    if (i.fonte.tipo === "biblioteca") {
      const id = i.fonte.midia_id;
      trabalhos.push({
        k, i, ia: false, motivo: "foto_indisponivel",
        fazer: async () => {
          const f = d.lerMidia ? await d.lerMidia(id).catch(() => null) : await d.lerFoto(id).catch(() => null);
          if (!f) return null;
          const m = f as { tipo?: "imagem" | "video"; origem?: OrigemDaFonte };
          return { bytes: f.bytes, foco: f.foco, tipoMidia: m.tipo ?? "imagem", origem: m.origem ?? { fonte: "founder", detalhe: "foto da biblioteca" } };
        },
      });
    } else {
      const pedido = pedidoDeCenaSeguro(i.fonte.pedido);
      if (!pedido) {
        sai(i, "pedido_com_pessoa");
        continue;
      }
      if (iaPlanejadas >= op.maxIA) {
        sai(i, "acima_do_maximo_de_ia");
        continue;
      }
      iaPlanejadas++;
      trabalhos.push({
        k, i, ia: true, motivo: "cena_falhou",
        fazer: async () => ({ bytes: await d.gerarCena(pedido), tipoMidia: "imagem", origem: { fonte: "ia", detalhe: "cena gerada, sem rosto" } }),
      });
    }
  }
  // 2) Tudo ao mesmo tempo (até `paralelo`), dentro do teto da etapa.
  const prontas = new Map<number, Pronta | null>();
  let encerrou = false;
  let proximo = 0;
  let acordar = () => {};
  const prazo = new Promise<void>((ok) => { acordar = ok; });
  const timer = setTimeout(() => { encerrou = true; acordar(); }, op.tetoMs ?? IA_TETO_MS);
  const trabalhador = async () => {
    while (!encerrou && proximo < trabalhos.length) {
      const t = trabalhos[proximo++];
      try {
        const r = await t.fazer();
        if (!encerrou) prontas.set(t.k, r);
      } catch {
        if (!encerrou) prontas.set(t.k, null);
      }
    }
  };
  await Promise.race([Promise.all(Array.from({ length: Math.min(op.paralelo ?? FONTES_PARALELO, Math.max(trabalhos.length, 1)) }, trabalhador)), prazo]);
  clearTimeout(timer);
  const estourou = encerrou;
  encerrou = true;
  // 3) Envia na ordem do plano o que chegou; o que não chegou sai com o motivo.
  const out: InsercaoBroll[] = [];
  const origens: (OrigemDaFonte & { palavra_indice: number })[] = [];
  let ia = 0;
  for (const t of trabalhos) {
    if (!prontas.has(t.k)) {
      sai(t.i, "tempo_esgotado");
      continue;
    }
    const f = prontas.get(t.k);
    if (!f) {
      sai(t.i, t.motivo);
      continue;
    }
    const chave = `${d.pasta}/b${t.k}.${f.tipoMidia === "video" ? "mp4" : "jpg"}`;
    try {
      await d.enviar(chave, f.bytes, f.tipoMidia === "video" ? "video/mp4" : "image/jpeg");
    } catch {
      sai(t.i, "envio_falhou");
      continue;
    }
    if (t.ia) ia++;
    out.push({
      ini_ms: t.i.ini_ms, fim_ms: t.i.fim_ms, cobertura: t.i.cobertura, movimento: f.tipoMidia === "video" ? "nenhum" : t.i.movimento,
      fonte: f.tipoMidia === "video" ? { tipo: "video", url: d.link(chave), ini_ms: 0 } : { tipo: "imagem", url: d.link(chave), ...(f.foco ? { foco: f.foco } : {}) },
    });
    origens.push({ ...f.origem, palavra_indice: t.i.palavra_indice });
  }
  return { broll: { insercoes: out, ...(op.marca ? { marca: op.marca } : {}) }, ia_geradas: ia, descartadas, origens, stats: { ms: Date.now() - t0, estourou } };
}
