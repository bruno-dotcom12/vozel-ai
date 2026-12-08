// Fotos novas do founder criadas por IA, no navegador: consentimento, pedir variações, acompanhar, aprovar e recusar.
// Rotas (Lente): /api/conta/rosto (GET estado, POST consentimento, DELETE revogar), /api/conta/rosto/gerar e
// /api/conta/rosto/geradas/[id] (PATCH decisão, DELETE). Contrato em src/lib/rosto/estilos.ts.
// Modo de exemplo: fora de produção, com ?rosto=exemplo na URL, as telas rodam com dados de exemplo (imagens
// ilustradas em public/exemplos/rosto) sem chamar o servidor. Serve para ver as telas antes das rotas existirem.
import { ESTILOS_ROSTO, VARIACOES_POR_BASE, VERSAO_CONSENTIMENTO, type EstadoRosto, type Gerada } from "@/lib/rosto/estilos";
import { creditoDoErro } from "./creditos";
import type { Midia } from "./midias";
import { ErroConta, pedirConta } from "./conta";

export function modoExemploRosto(): boolean {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("rosto") === "exemplo";
}

export interface ClienteRosto {
  estado(): Promise<EstadoRosto>;
  consentir(): Promise<EstadoRosto["consentimento"]>;
  revogar(): Promise<{ apagadas: number }>;
  gerar(pedido: { estilos: string[]; base_midia_id?: string }): Promise<Gerada[]>;
  decidir(id: string, decisao: "aprovada" | "recusada"): Promise<Gerada>;
  apagar(id: string): Promise<void>;
}

const clienteServidor: ClienteRosto = {
  estado: async () => {
    const r = await pedirConta<Partial<EstadoRosto>>("/api/conta/rosto");
    // Resposta sem o formato do contrato (servidor antigo): trata como rota que ainda não existe.
    if (!r || typeof r.consentimento !== "object" || r.consentimento === null) throw new ErroConta(404, "sem_rota", "Isso ainda não está disponível aqui.");
    return {
      consentimento: { dado: !!r.consentimento.dado, em: r.consentimento.em ?? null, versao: r.consentimento.versao ?? null },
      preparo: r.preparo ?? null,
      referencias: Number(r.referencias) || 0,
      // Rodada 10: os estilos que as fotos de referência liberam e a linha do que mandar (servidor antigo: sem eles).
      ...(Array.isArray(r.estilos_liberados) ? { estilos_liberados: r.estilos_liberados.filter((x): x is string => typeof x === "string") } : {}),
      // Rodada 18: o aviso de idade de cada estilo que pede foto séria ou de perfil que ainda não há (texto pronto do servidor).
      ...(r.avisos_de_estilo && typeof r.avisos_de_estilo === "object" ? { avisos_de_estilo: Object.fromEntries(Object.entries(r.avisos_de_estilo).filter((par): par is [string, string] => typeof par[1] === "string" && !!par[1].trim())) } : {}),
      ...(typeof r.falta_para_liberar === "string" && r.falta_para_liberar.trim() ? { falta_para_liberar: r.falta_para_liberar.trim() } : {}),
      limites: { por_hora: Number(r.limites?.por_hora) || 0, por_mes: Number(r.limites?.por_mes) || 0, usados_mes: Number(r.limites?.usados_mes) || 0 },
      geradas: Array.isArray(r.geradas) ? r.geradas : [],
    };
  },
  consentir: async () => (await pedirConta<{ consentimento: EstadoRosto["consentimento"] }>("/api/conta/rosto", { method: "POST", body: JSON.stringify({ versao: VERSAO_CONSENTIMENTO }) })).consentimento,
  revogar: async () => {
    const r = await pedirConta<{ apagadas?: number }>("/api/conta/rosto", { method: "DELETE" });
    return { apagadas: Number(r.apagadas) || 0 };
  },
  gerar: async (pedido) => (await pedirConta<{ geradas?: Gerada[] }>("/api/conta/rosto/gerar", { method: "POST", body: JSON.stringify(pedido) })).geradas ?? [],
  decidir: async (id, decisao) => (await pedirConta<{ gerada: Gerada }>(`/api/conta/rosto/geradas/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ decisao }) })).gerada,
  apagar: async (id) => {
    await pedirConta(`/api/conta/rosto/geradas/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};

// ---------- Dados de exemplo ----------

/** Imagem ilustrada de exemplo de um estilo (sem rosto de ninguém). */
// Só os estilos da Rodada 5 têm ilustração; os novos usam a do retrato.
const COM_ILUSTRACAO = ["retrato-sorrindo", "meio-corpo-escritorio", "perfil-janela", "bracos-cruzados-rua", "cafe-notebook", "fundo-liso-serio", "caminhando-rua", "mesa-trabalho"];
export const imagemDeExemplo = (estilo: string) => `/exemplos/rosto/${COM_ILUSTRACAO.includes(estilo) ? estilo : "retrato-sorrindo"}.svg`;
/** A "foto original" do exemplo, para a comparação lado a lado. */
const ORIGINAL_DE_EXEMPLO = "/exemplos/rosto/fundo-liso-serio.svg";

/** Quanto a geração de exemplo leva, para a tela mostrar o "criando". */
export const ESPERA_EXEMPLO_MS = 3500;

function criarExemplo(): ClienteRosto {
  const agora = () => new Date().toISOString();
  let n = 0;
  const gerada = (estilo: string, estado: Gerada["estado"], base: string | null = null): Gerada => ({
    id: `exemplo-${++n}`,
    url: imagemDeExemplo(estilo),
    referencia_url: ORIGINAL_DE_EXEMPLO,
    estilo,
    estado,
    erro: null,
    base_midia_id: base,
    largura: 1024,
    altura: 1280,
    criado_em: agora(),
  });
  const estado: EstadoRosto = {
    consentimento: { dado: false, em: null, versao: null },
    preparo: null,
    referencias: 3,
    limites: { por_hora: 8, por_mes: 40, usados_mes: 2 },
    geradas: [gerada("retrato-sorrindo", "aprovada"), gerada("meio-corpo-escritorio", "pendente")],
  };
  const copia = (): EstadoRosto => JSON.parse(JSON.stringify(estado));
  return {
    estado: async () => copia(),
    consentir: async () => {
      estado.consentimento = { dado: true, em: agora(), versao: VERSAO_CONSENTIMENTO };
      return { ...estado.consentimento };
    },
    revogar: async () => {
      const antes = estado.geradas.length;
      estado.geradas = estado.geradas.filter((g) => g.estado === "aprovada");
      estado.consentimento = { dado: false, em: null, versao: null };
      return { apagadas: antes - estado.geradas.length };
    },
    gerar: async ({ estilos, base_midia_id }) => {
      if (!estado.consentimento.dado) throw new ErroConta(403, "sem_consentimento", "Autorize antes de criar fotos com IA.");
      const pedidos = estilos.length ? estilos : Array.from({ length: VARIACOES_POR_BASE }, (_, i) => ESTILOS_ROSTO[i % ESTILOS_ROSTO.length].id);
      const novas = pedidos.map((e) => gerada(e, "gerando", base_midia_id ?? null));
      estado.geradas = [...novas, ...estado.geradas];
      estado.limites.usados_mes += novas.length;
      setTimeout(() => {
        for (const g of estado.geradas) if (novas.some((x) => x.id === g.id)) g.estado = "pendente";
      }, ESPERA_EXEMPLO_MS);
      return novas.map((g) => ({ ...g }));
    },
    decidir: async (id, decisao) => {
      const g = estado.geradas.find((x) => x.id === id);
      if (!g) throw new ErroConta(404, "nao_encontrada", "Essa foto não existe mais.");
      g.estado = decisao;
      return { ...g };
    },
    apagar: async (id) => {
      estado.geradas = estado.geradas.filter((x) => x.id !== id);
    },
  };
}

let exemplo: ClienteRosto | null = null;

/** O cliente certo: o de exemplo (fora de produção, com ?rosto=exemplo) ou o do servidor. */
export function clienteRosto(): ClienteRosto {
  if (modoExemploRosto()) return (exemplo ??= criarExemplo());
  return clienteServidor;
}

/** Uma criada aprovada como mídia da biblioteca (o modo de exemplo põe no painel Fotos do editor). */
export function midiaDaGerada(g: Gerada): Midia {
  return {
    id: g.id,
    origem: "gerada_ia",
    url: g.url,
    largura: g.largura,
    altura: g.altura,
    status: "analisada",
    erro: null,
    analise: null,
    marcacao: null,
    pessoas: "founder",
    usada_em: 0,
    criado_em: g.criado_em,
  };
}

/** Para os testes: começa o exemplo do zero. */
export function reiniciarExemploRosto() {
  exemplo = null;
}

/** Erro do rosto para a tela, sem jargão. */
export function mensagemDoRosto(e: unknown): string {
  // Créditos do piloto (Rodada 11): sem crédito, a frase com o contato.
  const credito = creditoDoErro(e);
  if (credito) return credito;
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para ver suas fotos.";
  if (e.status === 403) return "Autorize antes de criar fotos com IA.";
  if (e.status === 404) return "Isso ainda não está disponível aqui.";
  if (e.status === 409) return "Marque ao menos uma foto sua como Sou eu para servir de referência.";
  if (e.status === 429) return "Você chegou ao limite de fotos criadas por agora. Tente de novo mais tarde.";
  return "Não deu certo agora. Tente de novo em instantes.";
}
