import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { CreditosAdmin } from "./CreditosAdmin";

export const metadata: Metadata = { title: "Créditos | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Créditos"
      subtitulo="Cada conta tem um saldo por mês e cada ação de IA custa créditos. Quem está abaixo de 20% aparece primeiro."
    >
      <CreditosAdmin />
    </AdminShell>
  );
}
