// A aba Clientes no navegador (Rodada 11, Onda C): GET /api/conta/clientes, a rota do Ocre (contrato-onda-c.ts).
// Enquanto a rota não existe no servidor (404), a lista vem vazia: a tela mostra o que vai aparecer ali.
import { ROTA_CLIENTES, type RespostaClientes } from "@/lib/caixa/contrato-onda-c";
import { ErroConta, pedirConta } from "./conta";

export async function lerClientes(): Promise<RespostaClientes> {
  try {
    const r = await pedirConta<RespostaClientes>(ROTA_CLIENTES);
    return { leads: Array.isArray(r.leads) ? r.leads : [], posts_com_cliente: Number.isFinite(r.posts_com_cliente) ? r.posts_com_cliente : 0 };
  } catch (e) {
    if (e instanceof ErroConta && e.status === 404) return { leads: [], posts_com_cliente: 0 };
    throw e;
  }
}

/** Frase do placar e da aba: "1 post trouxe cliente", "3 posts trouxeram cliente". */
export const frasePostsComCliente = (n: number) => (n === 1 ? "1 post trouxe cliente" : `${n} posts trouxeram cliente`);
