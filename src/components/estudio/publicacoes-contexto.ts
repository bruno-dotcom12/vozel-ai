"use client";

import { createContext } from "react";
import type { EstadoRedes, Publicacao } from "@/lib/client/publicar";

/** Publicar pelo app no painel: redes conectadas e publicações da pauta. `ativo` só com a conta. */
export interface Publicacoes {
  ativo: boolean;
  analiseId: string;
  redes: EstadoRedes | null;
  lista: Publicacao[];
  /** Relê as publicações (depois de publicar, agendar, cancelar). */
  recarregar: () => void;
  /** Troca (ou acrescenta) uma publicação na lista, sem esperar a releitura. */
  trocar: (p: Publicacao) => void;
  /** Leva a Sobre você, Suas redes (só quando a aba existe). */
  irParaRedes?: () => void;
  /** A marca da pauta: a conta conectada de outra marca ganha um aviso. */
  marca?: { nome: string; dominio?: string };
}

export const PublicacoesContexto = createContext<Publicacoes>({ ativo: false, analiseId: "", redes: null, lista: [], recarregar: () => {}, trocar: () => {} });
