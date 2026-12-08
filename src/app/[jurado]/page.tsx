import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Estudio } from "@/components/estudio/Estudio";
import { Cabecalho, Chamada, ComoFunciona, Dor, Exemplo, Perguntas, Planos, Rodape, Topo, Video } from "@/components/landing/Secoes";
import { juradosProntos, vitrineDoJurado } from "@/lib/banca/preparo";

// Página de cada jurado (/noz, /tahiana...): a mesma página inicial, com o site dele já no campo.
// Só existem as rotas dos jurados com demo montada (scripts/banca/montar-demo.ts); o resto dá 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return juradosProntos().map((j) => ({ jurado: j.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[jurado]">): Promise<Metadata> {
  const { jurado } = await params;
  const v = vitrineDoJurado(jurado);
  return {
    title: v ? `vozel.ai | Preparado para a ${v.nome}` : "vozel.ai",
    robots: { index: false, follow: false },
  };
}

export default async function PaginaJurado({ params }: PageProps<"/[jurado]">) {
  const { jurado } = await params;
  const banca = vitrineDoJurado(jurado);
  if (!banca) notFound();
  return (
    <>
      <Topo />
      <main className="flex-1">
        <Estudio cabecalho={<Cabecalho />} exemplos={[]} banca={banca} />
        <Dor />
        <Video />
        <ComoFunciona />
        <Exemplo />
        <Planos />
        <Perguntas />
        <Chamada />
      </main>
      <Rodape />
    </>
  );
}
