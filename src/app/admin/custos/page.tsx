import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { CustosAdmin } from "./CustosAdmin";

export const metadata: Metadata = { title: "Custos | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Custos de IA"
      subtitulo="Quanto cada chamada de IA custou, pelo livro de custos: por dia, por conta e por ação. A pauta aparece separada. Valores estimados pelos preços de cada modelo."
    >
      <CustosAdmin />
    </AdminShell>
  );
}
