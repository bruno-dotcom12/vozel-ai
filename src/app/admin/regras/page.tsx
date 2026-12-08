import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { RegrasAdmin } from "./RegrasAdmin";

export const metadata: Metadata = { title: "Regras | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Regras do motor"
      subtitulo="Suas notas na página da amostra viram regras gerais para o motor. Aqui você decide: aprova, edita ou recusa. A regra aprovada passa por uma prova curta e só liga se não piorar os posts."
    >
      <RegrasAdmin />
    </AdminShell>
  );
}
