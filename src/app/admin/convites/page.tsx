import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { ConvitesAdmin } from "./ConvitesAdmin";

export const metadata: Metadata = { title: "Convites | vozel.ai", robots: { index: false } };

export default function Page() {
  return (
    <AdminShell
      titulo="Convites"
      subtitulo="Até o pagamento, só quem está aqui cria conta e usa o app. Cole os e-mails para convidar; quem já tem conta sem convite aparece embaixo."
    >
      <ConvitesAdmin />
    </AdminShell>
  );
}
