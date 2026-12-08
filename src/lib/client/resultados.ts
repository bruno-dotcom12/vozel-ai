// Resultados e "Chegou algo" no navegador, com a conta: GET /api/conta/resultados e /api/conta/sinais. Sem conta
// (demo, exemplo), a tela monta os resultados com o que está neste navegador e o radar vem de buscarParecidos.
// Um só cache para a aba Resultados e o botão "Chegou algo": registrar um sinal atualiza os dois.
import type { NovoSinalEntrada, RespostaResultados, SinalNegocio } from "@/lib/resultados/contrato";
import { ErroConta, pedirConta } from "./conta";

/** A mensagem para o founder: a do servidor quando fala com ele (limite, dado inválido); falha nossa vira um pedido de calma. */
export function mensagemDeResultados(e: unknown, acao: string): string {
  if (e instanceof ErroConta && e.status > 0 && e.status < 500) return e.message;
  if (e instanceof ErroConta && e.status === 0) return e.message;
  return `Não deu para ${acao} agora. Tente de novo em instantes.`;
}

/** `analiseId`: a pauta aberta na tela (o nicho do radar é o dela). */
export async function carregarResultados(analiseId?: string): Promise<RespostaResultados> {
  return pedirConta<RespostaResultados>(`/api/conta/resultados${analiseId ? `?analise_id=${encodeURIComponent(analiseId)}` : ""}`);
}

export async function registrarSinal(s: NovoSinalEntrada): Promise<SinalNegocio> {
  return (await pedirConta<{ sinal: SinalNegocio }>("/api/conta/sinais", { method: "POST", body: JSON.stringify(s) })).sinal;
}

export async function apagarSinal(id: string): Promise<void> {
  await pedirConta<{ ok: true }>(`/api/conta/sinais/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Como está no radar cada perfil que o founder admira (Sobre você). */
export type EstadoAdmirado = "acompanhando" | "a_conferir" | "nao_encontrado";
export async function carregarEstadosAdmirados(): Promise<{ usuario: string; estado: EstadoAdmirado }[]> {
  return (await pedirConta<{ estados: { usuario: string; estado: EstadoAdmirado }[] }>("/api/conta/admirados")).estados;
}

// ---------- Cache compartilhado ----------

type Estado = { fase: "ocioso" | "carregando" | "pronto" | "erro"; dados: RespostaResultados | null; erro: string };
let estado: Estado = { fase: "ocioso", dados: null, erro: "" };
const ouvintes = new Set<() => void>();
let pedido: Promise<void> | null = null;
/** A pauta aberta da última leitura: o "Chegou algo" relê com ela. */
let analiseAberta: string | undefined;

function mudar(novo: Estado) {
  estado = novo;
  for (const o of ouvintes) o();
}

export const estadoResultados = () => estado;
export function assinarResultados(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

/** Lê de novo do servidor (a aba abriu, ou um sinal entrou). Pedidos juntos viram um só. */
export function recarregarResultados(analiseId?: string): Promise<void> {
  if (analiseId && analiseId !== analiseAberta) {
    // Outra pauta aberta: a leitura anterior (de outro nicho) não vale mais.
    analiseAberta = analiseId;
    pedido = null;
    mudar({ fase: "ocioso", dados: null, erro: "" });
  }
  if (pedido) return pedido;
  const este: Promise<void> = (async () => {
    mudar({ ...estado, fase: estado.dados ? "pronto" : "carregando", erro: "" });
    const alvo = analiseAberta;
    try {
      const dados = await carregarResultados(alvo);
      // Trocou de pauta enquanto lia: esta leitura é de outro nicho e fica de fora.
      if (alvo === analiseAberta) mudar({ fase: "pronto", dados, erro: "" });
    } catch (e) {
      if (alvo === analiseAberta) mudar({ ...estado, fase: estado.dados ? "pronto" : "erro", erro: mensagemDeResultados(e, "juntar os seus resultados") });
    }
  })().finally(() => {
    if (pedido === este) pedido = null;
  });
  pedido = este;
  return este;
}

/** Sinal novo entra na tela na hora (e no post que ele cita), antes de o servidor responder de novo. */
export function juntarSinal(s: SinalNegocio) {
  if (!estado.dados) return;
  const d = estado.dados;
  mudar({
    ...estado,
    dados: {
      ...d,
      sinais: [s, ...d.sinais.filter((x) => x.id !== s.id)],
      posts: d.posts.map((p) => (p.analise_id === s.analise_id && p.post_id === s.post_id ? { ...p, sinais: p.sinais + 1 } : p)),
    },
  });
}

export function tirarSinal(id: string) {
  if (!estado.dados) return;
  const d = estado.dados;
  const s = d.sinais.find((x) => x.id === id);
  mudar({
    ...estado,
    dados: {
      ...d,
      sinais: d.sinais.filter((x) => x.id !== id),
      posts: s ? d.posts.map((p) => (p.analise_id === s.analise_id && p.post_id === s.post_id ? { ...p, sinais: Math.max(0, p.sinais - 1) } : p)) : d.posts,
    },
  });
}
