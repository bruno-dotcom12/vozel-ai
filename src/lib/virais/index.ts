import type { Nicho, PadraoViral, ViralItem } from "@/lib/types";
import saasB2b from "../../../data/virais/saas-b2b/itens.json";
import fintech from "../../../data/virais/fintech/itens.json";
import healthtech from "../../../data/virais/healthtech/itens.json";
import edtech from "../../../data/virais/edtech/itens.json";
import ecommerce from "../../../data/virais/ecommerce-dtc/itens.json";
import marketingAgencias from "../../../data/virais/marketing-agencias/itens.json";
import servicosLocais from "../../../data/virais/servicos-locais/itens.json";
import iaDev from "../../../data/virais/ia-dev/itens.json";
import { viralItemSchema } from "./schema";
import { construirCatalogo } from "./catalogo";
import type { ReferenciaNicho } from "@/lib/radar/contrato";
import { store } from "@/lib/store";

/** Base versionada no repositório (espelho do Supabase). */
export const BASE_ARQUIVO: Record<Nicho, ViralItem[]> = {
  "saas-b2b": saasB2b as ViralItem[],
  fintech: fintech as ViralItem[],
  healthtech: healthtech as ViralItem[],
  edtech: edtech as ViralItem[],
  "ecommerce-dtc": ecommerce as ViralItem[],
  "marketing-agencias": marketingAgencias as ViralItem[],
  "servicos-locais": servicosLocais as ViralItem[],
  "ia-dev": iaDev as ViralItem[],
  // Rodada 7: sem base curada ainda; os padrões desses nichos vêm do radar (modelos e padrões comprovados).
  advocacia: [],
  contabilidade: [],
  arquitetura: [],
  consultoria: [],
  odontologia: [],
  estetica: [],
  nutricao: [],
  psicologia: [],
  fitness: [],
  moda: [],
  beleza: [],
  alimentacao: [],
  pets: [],
  // Rodada 8: idem, padrões pelo radar e pelos nichos próximos (catalogo.ts).
  medicina: [],
  fisioterapia: [],
  seguros: [],
  imobiliario: [],
  fotografia: [],
  turismo: [],
  hotelaria: [],
  escolas: [],
  automotivo: [],
  artesanato: [],
  "maternidade-infantil": [],
  agro: [],
  "ti-servicos": [],
  franquias: [],
  // Rodada 9.
  farmacia: [],
  "financas-pessoais": [],
  "rh-carreira": [],
  eventos: [],
  autoescola: [],
  musica: [],
  construcao: [],
  "energia-solar": [],
  industria: [],
  logistica: [],
};

export function itensDoArquivo(): ViralItem[] {
  return Object.values(BASE_ARQUIVO).flat();
}

/** Base completa: arquivo + o que o time cadastrou pelo /admin (Supabase ou local). Itens do banco sobrescrevem por id. */
export async function todosOsVirais(): Promise<ViralItem[]> {
  const mapa = new Map<string, ViralItem>();
  for (const it of itensDoArquivo()) mapa.set(it.id, it);
  try {
    for (const it of await store.listarVirais()) {
      if (viralItemSchema.safeParse(it).success) mapa.set(it.id, it);
    }
  } catch {
    /* sem banco: segue só com o arquivo */
  }
  return [...mapa.values()];
}

export async function catalogoAtual(): Promise<PadraoViral[]> {
  return construirCatalogo(await todosOsVirais());
}

/**
 * Catálogo vivo do nicho (Rodada 6): padrões da base curada e do radar, com exemplos, virais vivos e a força, do mais
 * forte para o mais fraco. Sem radar e sem números de clientes, é a mesma ordem de padroesDoNicho.
 */
export async function contextoViralDoNicho(
  nicho: Nicho,
  max = 10,
  op: import("@/lib/radar/catalogo-vivo").OpcoesCatalogoVivo = {},
): Promise<ReferenciaNicho[]> {
  const { catalogoVivoDoNicho } = await import("@/lib/radar/catalogo-vivo");
  return catalogoVivoDoNicho(nicho, max, op);
}
