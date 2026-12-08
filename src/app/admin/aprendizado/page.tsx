import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { AprendizadoAdmin } from "./AprendizadoAdmin";

export const metadata: Metadata = { title: "Aprendizado | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Aprendizado por conta"
      subtitulo="Quanto os founders aprovam de primeira, quanto editam e quantas vezes geram de novo até aprovar. O grupo de controle recebe lotes sem regras, exemplos e memória: se a personalização funciona, o normal aprova mais."
    >
      <AprendizadoAdmin />
    </AdminShell>
  );
}
