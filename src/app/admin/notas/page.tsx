import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { NotasAdmin } from "./NotasAdmin";

export const metadata: Metadata = { title: "Notas | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Notas nos posts"
      subtitulo="Um post por vez, do jeito que o founder veria. Suas notas ensinam o juiz automático a avaliar como você: a meta é 80% aprovados sem editar."
    >
      <NotasAdmin />
    </AdminShell>
  );
}
