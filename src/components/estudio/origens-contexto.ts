"use client";

import { createContext } from "react";
import type { VeioDe } from "@/lib/client/origens";

/** Origem dos posts que vieram sem `veio_de` e como levar ao item em Sobre você (só com a aba). */
export interface Origens {
  origens: Record<string, VeioDe[]>;
  irPara?: (ancora: string) => void;
}

export const OrigensContexto = createContext<Origens>({ origens: {} });
