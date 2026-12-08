import { createContext } from "react";
import type { CenaDoZip } from "@/lib/client/artes";

/**
 * Cenas dos posts da análise, para o cartão desenhar a arte da cena (e não do modelo) e o ZIP baixar as lâminas.
 * Com conta: versão e quantas lâminas (o PNG vem da rota da conta). Sem conta: a cena guardada neste navegador.
 */
export interface Cenas {
  cenas: Record<string, CenaDoZip>;
  /** O editor salvou (ou a cena foi apagada, com null). */
  guardar: (postId: string, info: CenaDoZip | null) => void;
  /** Conta ligada: o editor salva na conta. */
  conta: boolean;
}

export const CenasContexto = createContext<Cenas>({ cenas: {}, guardar: () => {}, conta: false });
