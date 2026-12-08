// Rodada 13: paletas e letra de título por nicho para a marca sem site e sem print do Instagram. Antes, todas caíam na
// mesma paleta laranja da casa com Inter ("todos estão com a mesma paleta", nota do Bruno nas peças da r10). Cada nicho
// tem 2 ou 3 paletas boas para o setor; a marca fica com uma delas, escolhida pelo nome (estável: o mesmo nome dá
// sempre a mesma). O contraste de cada uma é conferido em tests/r13-paletas-nicho.test.ts.
// Puro (sem Node), para rodar no navegador (onboarding) e no servidor.
import { mix } from "@/lib/color";
import type { Nicho } from "@/lib/types";

export interface PaletaBase {
  primaria: string;
  secundaria: string;
  destaque: string;
  fundo: string;
  texto: string;
}

type Familia =
  | "tech"
  | "financas"
  | "saude"
  | "bem-estar"
  | "beleza"
  | "fitness"
  | "comida"
  | "pets"
  | "juridico"
  | "casa"
  | "criativo"
  | "educacao"
  | "varejo"
  | "industria"
  | "servicos"
  | "viagem";

/** [primária, secundária] de cada paleta; fundo e texto saem da família (papel claro, tinta quase preta). */
const PARES: Record<Familia, [string, string][]> = {
  tech: [["#2448e8", "#16e0bd"], ["#5b3df5", "#f5c542"], ["#0f172a", "#38bdf8"]],
  financas: [["#0b3c49", "#f2a541"], ["#14532d", "#a3e635"], ["#1e3a8a", "#f59e0b"]],
  saude: [["#0f766e", "#fdba74"], ["#1d4ed8", "#99f6e4"], ["#0e7490", "#f9a8d4"]],
  "bem-estar": [["#9a4a2b", "#f5d0a9"], ["#4d6b1f", "#fde68a"], ["#5b4b8a", "#f9c5d1"]],
  beleza: [["#9d174d", "#fbcfe8"], ["#1c1917", "#e8c39e"], ["#a2541c", "#fde2c8"]],
  fitness: [["#e11d48", "#111111"], ["#3f6212", "#d9f99d"], ["#c2410c", "#1c1917"]],
  comida: [["#b91c1c", "#fcd34d"], ["#7c2d12", "#fdba74"], ["#166534", "#fde68a"]],
  pets: [["#c2410c", "#1e3a8a"], ["#0f766e", "#fbbf24"], ["#6d28d9", "#fde047"]],
  juridico: [["#1f2937", "#b08d57"], ["#7f1d1d", "#d6b37a"], ["#1e3a5f", "#c9a227"]],
  casa: [["#3f3f46", "#d97706"], ["#1c4532", "#e7c9a9"], ["#7c3a1d", "#e9d5b7"]],
  criativo: [["#ff4a1c", "#16130f"], ["#7c3aed", "#fde047"], ["#db2777", "#111111"]],
  educacao: [["#2563eb", "#facc15"], ["#6d28d9", "#34d399"], ["#c2410c", "#1e40af"]],
  varejo: [["#dc2626", "#111827"], ["#0f172a", "#22d3ee"], ["#b45309", "#111111"]],
  industria: [["#166534", "#facc15"], ["#1e40af", "#f97316"], ["#78350f", "#fbbf24"]],
  servicos: [["#0b5c8a", "#f2a900"], ["#0f766e", "#fb923c"], ["#9a3412", "#fde68a"]],
  viagem: [["#0369a1", "#fdba74"], ["#047857", "#fde68a"], ["#c2410c", "#fef3c7"]],
};

/** Letra do título por família: embutidas no repositório, a arte desenha sem internet. */
const LETRA: Record<Familia, string> = {
  tech: "Space Grotesk",
  financas: "Plus Jakarta Sans",
  saude: "Plus Jakarta Sans",
  "bem-estar": "Fraunces",
  beleza: "DM Serif Display",
  fitness: "Bricolage Grotesque",
  comida: "Fraunces",
  pets: "Bricolage Grotesque",
  juridico: "DM Serif Display",
  casa: "DM Serif Display",
  criativo: "Bricolage Grotesque",
  educacao: "Plus Jakarta Sans",
  varejo: "Bricolage Grotesque",
  industria: "Space Grotesk",
  servicos: "Plus Jakarta Sans",
  viagem: "Fraunces",
};

const FAMILIA: Record<Nicho, Familia> = {
  "saas-b2b": "tech",
  "ia-dev": "tech",
  "ti-servicos": "tech",
  fintech: "financas",
  "financas-pessoais": "financas",
  contabilidade: "financas",
  seguros: "financas",
  healthtech: "saude",
  medicina: "saude",
  odontologia: "saude",
  fisioterapia: "saude",
  farmacia: "saude",
  psicologia: "bem-estar",
  nutricao: "bem-estar",
  "maternidade-infantil": "bem-estar",
  estetica: "beleza",
  beleza: "beleza",
  moda: "beleza",
  fitness: "fitness",
  alimentacao: "comida",
  pets: "pets",
  advocacia: "juridico",
  consultoria: "juridico",
  "rh-carreira": "juridico",
  arquitetura: "casa",
  imobiliario: "casa",
  construcao: "casa",
  "energia-solar": "industria",
  "marketing-agencias": "criativo",
  fotografia: "criativo",
  eventos: "criativo",
  musica: "criativo",
  artesanato: "criativo",
  edtech: "educacao",
  escolas: "educacao",
  autoescola: "educacao",
  "ecommerce-dtc": "varejo",
  franquias: "varejo",
  automotivo: "varejo",
  agro: "industria",
  industria: "industria",
  logistica: "industria",
  "servicos-locais": "servicos",
  turismo: "viagem",
  hotelaria: "viagem",
};

const FUNDO = "#f7f6f2";
const TEXTO = "#16130f";

/** Hash estável (djb2) do nome, sem acento e sem caixa. */
function hash(s: string): number {
  const t = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  return h;
}

const paleta = ([primaria, secundaria]: [string, string]): PaletaBase => ({ primaria, secundaria, destaque: mix(primaria, "#ffffff", 0.86), fundo: FUNDO, texto: TEXTO });

/** As paletas do nicho; sem nicho, todas (a escolha pelo nome ainda varia). */
export function PALETAS_DO_NICHO(nicho: Nicho | undefined): PaletaBase[] {
  const pares = nicho ? PARES[FAMILIA[nicho]] : Object.values(PARES).flat();
  return pares.map(paleta);
}

/** A paleta da marca: uma das do nicho, pelo nome. */
export function paletaDoNicho(nicho: Nicho | undefined, nome: string): PaletaBase {
  const lista = PALETAS_DO_NICHO(nicho);
  return lista[hash(nome) % lista.length];
}

/** A família visual do nicho (tech, financas, saude, bem-estar, beleza...), ou null sem nicho conhecido. */
export function familiaVisualDoNicho(nicho: string | null | undefined): string | null {
  return nicho && nicho in FAMILIA ? FAMILIA[nicho as Nicho] : null;
}

/** Letra do título do nicho; sem nicho, Inter (a arte troca pela display do tom de voz). */
export function familiaDoNicho(nicho: Nicho | undefined): string {
  return nicho ? LETRA[FAMILIA[nicho]] : "Inter";
}
