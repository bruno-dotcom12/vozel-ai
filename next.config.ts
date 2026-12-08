import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fontes embutidas e dados lidos com fs precisam ir junto para as funções na Vercel.
  outputFileTracingIncludes: {
    "/api/render/[postId]": ["./assets/fonts/**"],
    "/api/admin/virais": ["./data/virais/**"],
    "/api/admin/radar": ["./data/radar/**"],
    // Rodada 15: a análise da conta e dos concorrentes salva no repo (contas de teste e fictícias), lida por fs quando
    // a tabela acervo_instagram não está ligada (src/lib/acervo/no-motor.ts).
    "/api/analyze": ["./data/acervo/contas/**", "./data/acervo/concorrentes/**"],
  },
  // Criação pausada (src/lib/criacao.ts): a página inicial leva para a lista de espera. Redirect temporário: volta ao
  // normal com NEXT_PUBLIC_CRIACAO_ABERTA=1. A porta do /app saiu daqui e foi para o proxy (src/proxy.ts), que deixa
  // entrar quem tem convite e segue deixando passar a demo dos jurados (?banca=).
  async redirects() {
    if (process.env.NEXT_PUBLIC_CRIACAO_ABERTA === "1") return [];
    return [{ source: "/", destination: "/lista-de-espera", permanent: false }];
  },
};

export default nextConfig;
