// R22: de onde veio a cor da marca. declarada: o founder ou um brand book disse (a cor principal bate com uma cor declarada
// num material). estimada: tirada do site ou de uma logo, sem ninguém ter dito que é essa. confirmada: o founder respondeu
// "Sim" ou escolheu a cor. O motor usa a cor nos três casos; só a estimada é provisória (relatório e vídeo avisam).
import type { Material } from "./contrato";

export type OrigemCor = "declarada" | "estimada" | "confirmada";

export function origemDaCor({
  paleta,
  materiais,
  escolhida = false,
  confirmou = false,
}: {
  paleta: { primaria: string };
  materiais: Pick<Material, "cores">[];
  /** O founder trocou a cor à mão. */
  escolhida?: boolean;
  /** O founder respondeu "Sim, é essa". */
  confirmou?: boolean;
}): OrigemCor {
  if (escolhida || confirmou) return "confirmada";
  const principal = paleta.primaria.toLowerCase();
  const declarada = materiais.some((m) => m.cores.some((c) => c.origem === "declarada" && c.hex.toLowerCase() === principal));
  return declarada ? "declarada" : "estimada";
}

/** A cor da marca ainda é palpite: o motor usa, mas o relatório e o vídeo sabem que é provisória. */
export const corEhProvisoria = (marca: { origem_cor?: OrigemCor }): boolean => marca.origem_cor === "estimada";
