import type { Metadata } from "next";
import { CascaConta } from "@/components/onboarding/CascaConta";
import { EntrarConta } from "@/components/onboarding/EntrarConta";

export const metadata: Metadata = {
  title: "vozel.ai | Entrar",
  description: "Entre na sua conta do vozel.ai com e-mail e senha ou com o Google.",
  robots: { index: false, follow: false },
};

/** Tela de entrar fora do /app: com a criação fechada, é por aqui que convidados chegam ("Já tenho acesso: entrar"). */
export default function PaginaEntrar() {
  return (
    <CascaConta>
      <EntrarConta />
    </CascaConta>
  );
}
