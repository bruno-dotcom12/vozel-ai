// Contratos compartilhados entre motor (/api), base de virais e interface.
import type { IdentidadeVisual } from "@/lib/render/identidade";
import type { ExtrasAnalise, ExtrasPost } from "@/lib/motor/contrato";

/** Os nichos da biblioteca de virais. A ordem aparece nas telas. */
export const IDS_NICHO = [
  "saas-b2b", "fintech", "healthtech", "edtech", "ecommerce-dtc", "marketing-agencias", "servicos-locais", "ia-dev",
  // Rodada 7: profissionais liberais; saúde e bem-estar; varejo e consumo.
  "advocacia", "contabilidade", "arquitetura", "consultoria",
  "odontologia", "estetica", "nutricao", "psicologia", "fitness",
  "moda", "beleza", "alimentacao", "pets",
  // Rodada 8: os 14 com lista completa (docs/pesquisa/nichos-novos-rodada-8.md); os 10 incompletos seguem em
  // NICHOS_A_CHEGAR até a lista fechar.
  "medicina", "fisioterapia", "seguros", "imobiliario", "fotografia",
  "turismo", "hotelaria", "escolas", "automotivo", "artesanato", "maternidade-infantil",
  "agro", "ti-servicos", "franquias",
  // Rodada 9 (decisão do Bruno): os 10 que faltavam, com a lista do radar ainda curta (menos de 30 perfis).
  "farmacia", "financas-pessoais", "rh-carreira", "eventos", "autoescola", "musica",
  "construcao", "energia-solar", "industria", "logistica",
] as const;

export type Nicho = (typeof IDS_NICHO)[number];

/** Grupo do nicho nas telas (os de tecnologia e negócio digital não têm grupo). */
export type GrupoNicho = "profissionais-liberais" | "saude-bem-estar" | "varejo-consumo" | "servicos-experiencias" | "industria-b2b";

export const NICHOS: { id: Nicho; nome: string; grupo?: GrupoNicho }[] = [
  { id: "saas-b2b", nome: "SaaS B2B" },
  { id: "fintech", nome: "Fintech" },
  { id: "healthtech", nome: "Healthtech" },
  { id: "edtech", nome: "Edtech" },
  { id: "ecommerce-dtc", nome: "E-commerce / DTC" },
  { id: "marketing-agencias", nome: "Marketing e agências" },
  { id: "servicos-locais", nome: "Serviços e negócio local" },
  { id: "ia-dev", nome: "IA e tech para devs" },
  { id: "advocacia", nome: "Advocacia", grupo: "profissionais-liberais" },
  { id: "contabilidade", nome: "Contabilidade", grupo: "profissionais-liberais" },
  { id: "arquitetura", nome: "Arquitetura e design de interiores", grupo: "profissionais-liberais" },
  { id: "consultoria", nome: "Consultoria", grupo: "profissionais-liberais" },
  { id: "odontologia", nome: "Odontologia", grupo: "saude-bem-estar" },
  { id: "estetica", nome: "Estética", grupo: "saude-bem-estar" },
  { id: "nutricao", nome: "Nutrição", grupo: "saude-bem-estar" },
  { id: "psicologia", nome: "Psicologia", grupo: "saude-bem-estar" },
  { id: "fitness", nome: "Fitness e treino", grupo: "saude-bem-estar" },
  { id: "moda", nome: "Moda", grupo: "varejo-consumo" },
  { id: "beleza", nome: "Beleza e cosméticos", grupo: "varejo-consumo" },
  { id: "alimentacao", nome: "Alimentação", grupo: "varejo-consumo" },
  { id: "pets", nome: "Pets", grupo: "varejo-consumo" },
  { id: "medicina", nome: "Medicina e clínicas médicas", grupo: "saude-bem-estar" },
  { id: "fisioterapia", nome: "Fisioterapia", grupo: "saude-bem-estar" },
  { id: "seguros", nome: "Seguros", grupo: "profissionais-liberais" },
  { id: "imobiliario", nome: "Imobiliário", grupo: "profissionais-liberais" },
  { id: "fotografia", nome: "Fotografia e vídeo", grupo: "profissionais-liberais" },
  { id: "turismo", nome: "Turismo e viagens", grupo: "servicos-experiencias" },
  { id: "hotelaria", nome: "Hotelaria e hospedagem", grupo: "servicos-experiencias" },
  { id: "escolas", nome: "Escolas e educação básica", grupo: "servicos-experiencias" },
  { id: "automotivo", nome: "Automotivo", grupo: "varejo-consumo" },
  { id: "artesanato", nome: "Artesanato e feito à mão", grupo: "varejo-consumo" },
  { id: "maternidade-infantil", nome: "Maternidade e infantil", grupo: "varejo-consumo" },
  { id: "agro", nome: "Agro", grupo: "industria-b2b" },
  { id: "ti-servicos", nome: "TI e serviços de tecnologia", grupo: "industria-b2b" },
  { id: "franquias", nome: "Franquias", grupo: "industria-b2b" },
  { id: "farmacia", nome: "Farmácia", grupo: "saude-bem-estar" },
  { id: "financas-pessoais", nome: "Finanças pessoais e investimentos", grupo: "profissionais-liberais" },
  { id: "rh-carreira", nome: "RH e carreira", grupo: "profissionais-liberais" },
  { id: "eventos", nome: "Eventos e casamentos", grupo: "servicos-experiencias" },
  { id: "autoescola", nome: "Autoescola", grupo: "servicos-experiencias" },
  { id: "musica", nome: "Música", grupo: "servicos-experiencias" },
  { id: "construcao", nome: "Construção e engenharia", grupo: "industria-b2b" },
  { id: "energia-solar", nome: "Energia solar", grupo: "industria-b2b" },
  { id: "industria", nome: "Indústria", grupo: "industria-b2b" },
  { id: "logistica", nome: "Logística e transporte", grupo: "industria-b2b" },
];

/** Nichos de saúde: a guarda de promessa de saúde vale para todos eles, e a capa segue o cuidado de saúde. */
export const NICHOS_SAUDE: readonly Nicho[] = ["healthtech", "odontologia", "estetica", "nutricao", "psicologia", "fitness", "medicina", "fisioterapia", "farmacia"];

/** Nichos com criança no público (ECA): a imagem gerada nunca desenha rosto de criança. */
export const NICHOS_COM_CRIANCA: readonly Nicho[] = ["escolas", "maternidade-infantil"];

/** Nome do grupo nas telas. */
export const NOMES_GRUPO_NICHO: Record<GrupoNicho, string> = {
  "profissionais-liberais": "Profissionais liberais",
  "saude-bem-estar": "Saúde e bem-estar",
  "varejo-consumo": "Varejo e consumo",
  "servicos-experiencias": "Serviços e experiências",
  "industria-b2b": "Indústria e negócios B2B",
};

export type Rede = "instagram" | "linkedin" | "x" | "facebook";

export type Formato =
  | "carrossel"
  | "imagem-unica"
  | "print-tweet"
  | "citacao"
  | "lista"
  | "antes-depois"
  | "dado-impacto"
  | "bastidor-founder";

export type TipoGancho =
  | "numero"
  | "contraintuitivo"
  | "pergunta"
  | "historia-pessoal"
  | "erro-comum"
  | "promessa"
  | "polemica"
  | "prova-social"
  | "curiosidade";

export type StatusVerificacao = "verificado" | "a verificar";

/** Métrica sem dado verificado fica null. Nunca inventar número. */
export interface MetricasViral {
  curtidas: number | null;
  comentarios: number | null;
  compartilhamentos: number | null;
  visualizacoes: number | null;
  observacao: string; // ex.: "a preencher pelo time"
}

export interface ViralItem {
  id: string;
  nicho: Nicho;
  rede: Rede;
  formato: Formato;
  tipo_gancho: TipoGancho;
  texto_gancho: string;
  estrutura: string[]; // slide a slide (ou blocos, se imagem única)
  padrao_visual: {
    fundo: string;
    contraste: "alto" | "medio" | "baixo";
    densidade_texto: "baixa" | "media" | "alta";
    uso_rosto: boolean;
  };
  por_que_funciona: string;
  autor_ou_marca: string | null;
  link_fonte: string | null;
  metricas: MetricasViral;
  status: StatusVerificacao;
  notas_curadoria?: string;
}

export interface PadraoViral {
  id: string;
  nome: string;
  formato: Formato;
  tipo_gancho: TipoGancho;
  descricao: string;
  modelo_gancho: string; // ex.: "[Número] coisas que ninguém te conta sobre [tema]"
  nichos: Nicho[];
  frequencia: number; // quantos itens da base seguem o padrão
  exemplos: string[]; // ids de ViralItem
  template_sugerido: TemplateId;
}

// ---------- Leitor de marca ----------

export interface BrandInput {
  url: string;
  instagram?: string;
  linkedin?: string;
  x?: string;
  facebook?: string;
}

export interface BrandColor {
  hex: string;
  fonte: "css" | "theme-color" | "og-image" | "logo" | "instagram-print" | "fallback";
  peso: number;
}

export type NivelConfianca = "alta" | "media" | "baixa";

export interface ConfiancaMarca {
  cor: NivelConfianca;
  fonte: NivelConfianca;
  logo: NivelConfianca;
}

export interface TrechoNaturezaFonte {
  url: string;
  natureza: "exemplo" | "ilustrativo" | "ficticio" | "simulacao";
  rotulo: string;
  trecho: string;
  escopo: string;
}

/** Candidato de mídia encontrado no próprio site; presença no site não verifica conteúdo nem licença. */
export interface FotoSiteMarca {
  url: string;
  pagina: string;
  alt: string;
  legenda: string;
  contexto: string;
  tipo: "produto" | "prato" | "servico" | "ambiente" | "outro";
  origem: "img" | "json-ld" | "background";
  natureza: "nao_rotulada" | "ilustrativa";
  evidencia: string;
  largura?: number;
  altura?: number;
  verificacao?: { disponivel: boolean; sha256?: string; motivo: string };
  descricao_visual?: { descricao: string; classe: "foto" | "logo" | "ilustracao" | "placeholder"; borrada: boolean; sobreposto?: boolean; sha256: string; modelo: string };
}

/** Tipo da conta numa rede, como o founder responde no onboarding. */
export type TipoConta = "pessoal" | "criador" | "empresa";

export interface BrandProfile {
  /** DECISOES_BRUNO_R20: candidatos rastreáveis do site, nunca prova automática de foto real. */
  fotos_site?: FotoSiteMarca[];
  /** FONTE_NATUREZA: rótulo literal e escopo DOM, sem inferir fatos. */
  natureza_fontes?: TrechoNaturezaFonte[];
  url: string;
  dominio: string;
  nome: string;
  title: string | null;
  description: string | null;
  og: { title: string | null; description: string | null; image: string | null };
  favicon: string | null;
  appleTouchIcon: string | null;
  logo: string | null;
  themeColor: string | null;
  headings: { h1: string[]; h2: string[] };
  paragrafos: string[];
  /** Números com rótulo e depoimentos lidos do site. Opcional: perfis antigos e marcas sem site não têm. */
  provas?: string[];
  redesEncontradas: Partial<Record<Rede | "youtube" | "tiktok", string>>;
  handles: Omit<BrandInput, "url">;
  paleta: {
    primaria: string;
    secundaria: string;
    destaque: string;
    fundo: string;
    texto: string;
    todas: BrandColor[];
  };
  fontes: {
    titulo: string;
    corpo: string;
    encontradas: string[];
    sugeridas: boolean;
    /** Rodada 20: o nome real da fonte no site, quando a família usada é a suportada mais próxima ("futura-lt-w01" → Outfit). */
    original?: { titulo?: string; corpo?: string };
    /** A família do título é a mais parecida, não a mesma do site. */
    aproximada?: boolean;
  };
  avisos: string[];
  lidoEm: string;
  /** Rodada 20: quanto a leitura confia em cada campo. Baixa: a tela pede para o founder confirmar. Perfis antigos não têm. */
  confianca?: ConfiancaMarca;
  /** Sem site: nicho escolhido pelo founder, que vale mais que o palpite pelo texto. */
  nicho_informado?: Nicho;
  /** Rodada 15B: a identidade visual da marca (paleta, fonte de título, assinatura), gerada e gravada na pauta. */
  identidade?: IdentidadeVisual;
  /**
   * R21 (decisão do Bruno, 11/10): mostrar o perfil (nome e @) no topo das lâminas. Padrão false (sem). A pergunta com prévia é
   * do onboarding (Vitral); aqui só o contrato e o render. Ausente = false.
   */
  mostrar_arroba?: boolean;
  /** Perfil montado com o que o founder contou, sem ler site nenhum. */
  sem_site?: boolean;
  /** R22: tipo da conta do founder em cada rede (para sugerir só músicas que a conta pode usar). Ausente: não respondeu. */
  tipo_conta?: { instagram?: TipoConta; tiktok?: TipoConta };
  /** R22: de onde veio a cor da marca. "estimada" é provisória (relatório e vídeo avisam); ausente: perfil antigo. */
  origem_cor?: "declarada" | "estimada" | "confirmada";
  /** Marca lida do Instagram (quem não tem site): bio, números e os posts recentes com legenda. */
  instagram?: PerfilInstagram;
  /** Rodada 10: páginas internas do mesmo site (sobre, produtos, serviços), lidas junto da home para o entendimento. */
  paginas?: PaginaInterna[];
}

/** Uma página interna do site: título e o texto principal (títulos e parágrafos), já cortado. */
export interface PaginaInterna {
  fotos_site?: FotoSiteMarca[];
  natureza_fontes?: TrechoNaturezaFonte[];
  url: string;
  titulo: string | null;
  texto: string;
}

/** Post público lido do Instagram: a legenda é a voz real da conta; curtidas e comentários, o que ressoou. */
export interface PostInstagram {
  url: string;
  legenda: string;
  curtidas: number | null;
  comentarios: number | null;
  /** AAAA-MM-DD */
  data: string | null;
  formato: "imagem" | "carrossel" | "video";
  imagem: string | null;
}

export interface PerfilInstagram {
  usuario: string;
  nome: string;
  bio: string;
  seguidores: number | null;
  total_posts: number | null;
  foto: string | null;
  posts: PostInstagram[];
}

// ---------- Motor de análise ----------

export type TemplateId =
  | "capa-gancho"
  | "lista"
  | "citacao"
  | "dado-impacto"
  | "print-x"
  | "bastidor"
  | "antes-depois"
  | "checklist";

/** Ícone do slide de passo (contrato visual da Rodada 10). */
export type IconeSlide = "alerta" | "check" | "dinheiro" | "relogio" | "pergunta" | "seta" | "casa" | "pessoa" | "documento" | "grafico";

/**
 * Elemento visual do slide (Rodada 10): o motor diz o que o slide mostra além do texto e o render escolhe o molde.
 * Sem ele, o render deduz pelo texto (posts antigos também).
 */
export type VisualSlide =
  | { tipo: "numero"; destaque: string; legenda?: string }
  | { tipo: "checklist"; itens: string[] }
  | { tipo: "passo"; numero: number; icone?: IconeSlide }
  | { tipo: "comparacao"; antes: string; depois: string }
  | { tipo: "grifo"; trecho: string }
  | { tipo: "foto"; midia_id: string; grifo?: string };

export interface SlidePost {
  titulo: string;
  texto: string;
  visual?: VisualSlide;
  /**
   * Rodada 15C (auditoria da Fase 2): lâmina que continua a anterior, criada pelo divisor (motor/divisor.ts) quando o
   * corpo passa de 12 palavras. Herda o título e a cena da lâmina de origem (a mesma imagem); o avaliador não desconta
   * imagem dela e a arte pode desenhá-la como continuação.
   */
  continua?: true;
  /**
   * Rodada 15, carrossel de prints (fio): o tweet desta lâmina leva uma imagem anexada; a cena dela em inglês (objeto,
   * lugar, mãos, gente sem rosto; nunca prova). Contrato: docs/rodada-15/contrato-fio.md.
   */
  cena?: string;
  /**
   * Rodada 16 (H11, história até o fim): o papel da lâmina na história. "causa" é a lâmina do porquê, logo depois da
   * virada (uma só por post): a única que pode passar da régua de 10 a 15 palavras, até MAX_PALAVRAS_CAUSA
   * (qualidade/medidas.ts); o divisor da Vitral e o portão da Forja leem daqui.
   */
  papel?: "causa";
}

/** Campos de ExtrasPost são opcionais: demo e cache antigos continuam válidos. */
export interface PostGerado extends ExtrasPost {
  id: string;
  rede_principal: Rede;
  formato: Formato;
  template: TemplateId;
  gancho: string;
  slides: SlidePost[];
  legendas: Record<Rede, string>;
  hashtags: string[];
  padrao_inspirador: string; // id de PadraoViral
  por_que: string;
  /**
   * A checagem do lote reescreveu o post a partir de outra história depois que ele já tinha saído, checado, na tela
   * ao vivo: a capa pintada lá pode não casar mais com o assunto (a tela pede outra).
   */
  refazer_capa?: true;
  /** R21: o texto (por hash) já passou pelas regras gerais de marca; não se julga duas vezes. */
  marca_r21?: { texto_hash: string };
  /** R21 (um post, uma história): lâminas de outro tema ou oferta que saíram do post; viram pauta de outro post. */
  sobras_de_pauta?: string[];
  /** R21 (repertório visual do lote): o look deste post (formato, tratamento da foto, destaque, fonte de apoio); a identidade da marca não muda. */
  estilo_lote?: import("@/lib/render/repertorio-r21").EstiloDoLote;
}

export interface EstrategiaRede {
  rede: Rede;
  frequencia_semanal: number;
  foco: string;
}

export interface CalendarioItem {
  data: string; // YYYY-MM-DD
  dia_semana: string;
  horario: string; // HH:mm
  rede: Rede;
  post_id: string;
  /** Motor novo: de onde veio o horário ("sua audiência", "hipótese do nicho" ou "teste"). */
  fonte?: string;
}

/** Campos de ExtrasAnalise são opcionais: demo e cache antigos continuam válidos. */
export interface Analise extends ExtrasAnalise {
  id: string;
  url: string;
  nicho: Nicho;
  resumo_negocio: string;
  publico: string;
  tom_de_voz: string;
  posicionamento: string;
  pilares: { nome: string; descricao: string }[];
  diagnostico: { titulo: string; texto: string }[];
  estrategia: EstrategiaRede[];
  posts: PostGerado[];
  calendario: CalendarioItem[];
  brand: BrandProfile;
  /** ia: escrita pelo LLM agora. cache: análise repetida da mesma URL. demo: exemplo pré-processado. local: motor de regras sem IA. */
  origem: "ia" | "demo" | "cache" | "local";
  provedor: string | null;
  avisos: string[];
  criadoEm: string;
}
