import type { Metadata } from "next";
import { CascaConta } from "@/components/onboarding/CascaConta";
import { NovaSenha } from "@/components/onboarding/NovaSenha";

export const metadata: Metadata = { title: "vozel.ai | Senha nova", robots: { index: false, follow: false } };

/** Chegada do link de "Esqueci a senha" (o /auth/confirmar já trocou o link por sessão). */
export default function PaginaNovaSenha() {
  return (
    <CascaConta>
      <NovaSenha />
    </CascaConta>
  );
}
