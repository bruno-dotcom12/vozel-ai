import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { RadarAdmin } from "./RadarAdmin";

export const metadata: Metadata = { title: "Radar do nicho | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Radar do nicho"
      subtitulo="Perfis de referência lidos todo dia pela API oficial da Meta. Aprove os perfis que os founders sugeriram, acompanhe as coletas, o custo da análise e os virais da semana."
    >
      <RadarAdmin />
    </AdminShell>
  );
}
