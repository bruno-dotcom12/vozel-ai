// Fonte da capa P2 (Montserrat 900), a mesma do render da capa. No módulo de fontes, como o guia do Next 16 pede:
// só é pedida onde a capa aparece, sem pesar nas outras páginas.
import { Montserrat } from "next/font/google";

export const montserratCapa = Montserrat({ weight: "900", subsets: ["latin"], display: "swap", variable: "--font-montserrat-capa" });
