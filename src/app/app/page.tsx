import type { Metadata } from "next";
import { AppMvp } from "@/components/app/AppMvp";
import { dadosDaBusca, diretoDaBusca } from "@/lib/client/parametros";
import { preparoDoJurado } from "@/lib/banca/preparo";
import { DEMOS } from "@/lib/engine/demo";
import { itensDoArquivo } from "@/lib/virais";
import { contaNaTela } from "@/lib/client/conta";

export const metadata: Metadata = {
  title: "vozel.ai | Comece pelo seu site",
  description: "Cole o site ou conte sobre a sua empresa. Três perguntas e a sua semana de posts e vídeos sai pronta.",
};

/** Posts da base por nicho, para a geração dizer o número do nicho da pessoa (não o da base inteira). */
function viraisPorNicho(): Record<string, number> {
  const contagem: Record<string, number> = {};
  for (const v of itensDoArquivo()) contagem[v.nicho] = (contagem[v.nicho] ?? 0) + 1;
  return contagem;
}

const mesmoDominio = (url: string, dominio: string) =>
  url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase() === dominio;

export default async function PaginaApp({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const busca = await searchParams;
  const dados = dadosDaBusca(busca);
  // Demo de jurado só vale para o site dele: trocar o endereço volta ao fluxo normal.
  const preparo = preparoDoJurado(dados?.banca);
  const banca = preparo && dados && !dados.semSite && mesmoDominio(dados.url, preparo.dominio) ? preparo : null;
  // Conta só fora do modo demo (DEMO_MODE, sem IA): lá a tela segue como sempre, só com o localStorage.
  const demo = ["1", "true"].includes(process.env.DEMO_MODE?.trim().toLowerCase() ?? "");
  const conta = contaNaTela() && !demo;
  return (
    <AppMvp
      dados={dados}
      direto={diretoDaBusca(busca)}
      totalVirais={itensDoArquivo().length}
      viraisPorNicho={viraisPorNicho()}
      exemplos={DEMOS.map((d) => ({ nome: d.brand.nome, dominio: d.brand.dominio }))}
      banca={banca}
      conta={conta}
      pauta={typeof busca.pauta === "string" && busca.pauta.trim() ? busca.pauta.trim().slice(0, 80) : null}
    />
  );
}
