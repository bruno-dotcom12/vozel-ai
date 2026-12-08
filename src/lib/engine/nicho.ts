import { NICHOS, type BrandProfile, type Nicho } from "@/lib/types";
import type { Preferencias } from "@/lib/motor/contrato";
import { NICHOS_A_CHEGAR, type NichoAChegar } from "./nichos-a-chegar";

// Palpite de nicho sem IA, por palavras-chave no texto do site. A chamada de IA confirma ou corrige.
const PALAVRAS: Record<Nicho, string[]> = {
  "saas-b2b": [
    "saas", "software", "plataforma", "automação", "automacao", "workflow", "crm", "erp", "api", "integração",
    "gestão", "gestao", "dashboard", "b2b", "equipes", "times", "produtividade", "no-code", "agentes de ia",
    "processos", "empresas", "vendas", "atendimento", "sistema",
  ],
  fintech: [
    "conta digital", "conta pj", "cartão", "cartao", "pix", "banco", "crédito", "credito", "pagamento", "boleto",
    "investimento", "empréstimo", "emprestimo", "financeiro", "taxas", "maquininha", "cobrança", "cobranca",
    "rendimento", "fatura", "câmbio", "cambio",
  ],
  healthtech: [
    "saúde", "saude", "médico", "medico", "paciente", "consulta", "clínica", "clinica", "plano de saúde",
    "telemedicina", "exame", "bem-estar", "hospital", "cuidado", "receita", "enfermagem", "prontuário", "prontuario",
    "healthtech",
  ],
  edtech: [
    "curso", "aula", "aluno", "estudante", "ensino", "educação", "educacao", "enem", "vestibular", "faculdade",
    "pós", "certificado", "aprender", "aprendizado", "professor", "escola", "formação", "formacao", "bootcamp",
    "trilha", "mentoria", "inglês", "ingles", "idiomas", "ielts", "toefl", "english assessment",
  ],
  "ecommerce-dtc": [
    "loja", "frete", "comprar", "carrinho", "produto", "coleção", "colecao", "moda", "roupa", "skincare",
    "cosmético", "cosmetico", "pele", "entrega", "desconto", "cupom", "kit", "vegano", "sustentável", "look",
    "tamanho", "estoque", "adicionar ao carrinho",
  ],
  "marketing-agencias": [
    "agência", "agencia", "marketing digital", "tráfego pago", "trafego pago", "social media", "branding", "gestão de redes",
    "assessoria de marketing", "growth", "inbound", "lançamento", "lancamento", "infoproduto", "copywriting", "anúncios",
    "anuncios", "funil", "leads", "marca pessoal", "personal branding", "posicionamento digital", "autoridade no linkedin",
    "ghostwriter", "assessoria de comunicação", "assessoria de comunicacao",
  ],
  // Negócio local sem nicho próprio (estética, odontologia, academia, salão, restaurante, advocacia e contabilidade
  // ganharam o seu na Rodada 7).
  "servicos-locais": [
    "agende", "agendamento", "unidade", "bairro", "horário de funcionamento", "horario de funcionamento",
    "lavanderia", "chaveiro", "encanador", "eletricista", "assistência técnica",
    "assistencia tecnica", "atendimento presencial",
  ],
  "ia-dev": [
    "inteligência artificial", "inteligencia artificial", "ia generativa", "llm", "machine learning", "modelo de linguagem",
    "desenvolvedores", "devs", "developer", "sdk", "open source", "github", "deploy", "agente de ia", "agentes", "prompt",
    "gpu", "dev tools",
  ],
  // Rodada 7: profissionais liberais.
  advocacia: [
    "advocacia", "advogado", "advogada", "escritório de advocacia", "escritorio de advocacia", "direito", "jurídico", "juridico",
    "ação judicial", "acao judicial", "trabalhista", "previdenciário", "previdenciario", "inss", "aposentadoria", "divórcio",
    "divorcio", "inventário", "inventario", "oab", "indenização", "indenizacao", "direito de família", "direito de familia",
  ],
  contabilidade: [
    "contabilidade", "contador", "contadora", "contábil", "contabil", "imposto de renda", "impostos", "mei", "simples nacional",
    "abrir empresa", "abertura de empresa", "folha de pagamento", "nota fiscal", "tributário", "tributario", "escritório contábil",
    "escritorio contabil", "bpo financeiro", "declaração", "declaracao",
  ],
  arquitetura: [
    "arquitetura", "arquiteto", "arquiteta", "design de interiores", "interiores", "projeto de interiores", "reforma",
    "decoração", "decoracao", "marcenaria", "paisagismo", "projeto arquitetônico", "projeto arquitetonico", "ambientes", "obra",
  ],
  consultoria: [
    "consultoria", "consultor", "consultora", "consultoria empresarial", "diagnóstico empresarial", "diagnostico empresarial",
    "planejamento estratégico", "planejamento estrategico", "gestão empresarial", "gestao empresarial", "treinamento de equipes",
    "pmes", "pequenas empresas", "mentoria empresarial",
  ],
  // Saúde e bem-estar.
  odontologia: [
    "odontologia", "odontológica", "odontologica", "dentista", "dentário", "dentario", "dentes", "sorriso", "clareamento",
    "implante", "ortodontia", "aparelho ortodôntico", "facetas", "lentes de contato dental", "cirurgião-dentista", "canal",
  ],
  estetica: [
    "estética", "estetica", "clínica de estética", "clinica de estetica", "harmonização facial", "harmonizacao facial",
    "botox", "toxina botulínica", "preenchimento", "limpeza de pele", "depilação", "depilacao", "micropigmentação",
    "micropigmentacao", "sobrancelha", "drenagem", "esteticista", "bioestimulador", "procedimento estético",
  ],
  nutricao: [
    "nutricionista", "nutrição", "nutricao", "nutri", "dieta", "reeducação alimentar", "reeducacao alimentar", "plano alimentar",
    "emagrecimento", "suplementação", "suplementacao", "alimentação saudável", "alimentacao saudavel", "jejum",
  ],
  psicologia: [
    "psicólogo", "psicologo", "psicóloga", "psicologa", "psicologia", "psicoterapia", "terapia", "terapeuta", "ansiedade",
    "saúde mental", "saude mental", "autoconhecimento", "depressão", "depressao", "emocional", "sessão de terapia",
  ],
  fitness: [
    "academia", "treino", "treinos", "personal trainer", "musculação", "musculacao", "crossfit", "pilates", "funcional",
    "hipertrofia", "corrida", "exercício", "exercicio", "condicionamento", "aula experimental",
  ],
  // Varejo e consumo.
  moda: [
    "moda", "roupa", "roupas", "look", "coleção", "colecao", "vestido", "calça", "camiseta", "brechó", "brecho", "peças",
    "lingerie", "calçados", "calcados", "sapato", "bolsa", "acessórios", "acessorios", "moda feminina", "moda masculina",
  ],
  beleza: [
    "beleza", "maquiagem", "make", "skincare", "cosmético", "cosmetico", "cabelo", "salão", "salao", "cabeleireiro",
    "barbearia", "unhas", "manicure", "perfume", "batom", "shampoo", "sérum", "serum", "cuidados com a pele",
  ],
  alimentacao: [
    "restaurante", "cardápio", "cardapio", "delivery", "comida", "lanche", "hambúrguer", "hamburguer", "pizza", "doces",
    "confeitaria", "cafeteria", "padaria", "marmita", "bolo", "gastronomia", "chef", "cozinha", "ifood",
  ],
  pets: [
    "pet", "pets", "cachorro", "cachorros", "cão", "cães", "gato", "gatos", "veterinário", "veterinario", "veterinária",
    "ração", "racao", "petshop", "pet shop", "banho e tosa", "tutor", "tutores", "adestramento",
  ],
  // Rodada 8: os 14 nichos com lista completa (antes em NICHOS_A_CHEGAR).
  medicina: ["médica", "medica", "médico", "medico", "clínica médica", "clinica medica", "dermatologista", "pediatra", "cardiologista", "ginecologista", "oftalmologista", "ortopedista", "endocrinologista", "consultório", "consultorio"],
  fisioterapia: ["fisioterapia", "fisioterapeuta", "fisio", "reabilitação", "reabilitacao", "pilates clínico", "pilates clinico", "dor nas costas", "lesão", "lesao", "crefito", "quiropraxia", "osteopatia"],
  seguros: ["corretora de seguros", "corretor de seguros", "seguro de vida", "seguro auto", "seguro residencial", "seguro empresarial", "apólice", "apolice", "susep", "sinistro", "seguradora", "consórcio", "consorcio"],
  imobiliario: ["imobiliária", "imobiliaria", "corretor de imóveis", "corretor de imoveis", "corretora de imóveis", "imóvel", "imovel", "imóveis", "imoveis", "creci", "apartamento", "lançamento imobiliário", "lancamento imobiliario", "financiamento imobiliário", "aluguel", "locação", "locacao", "incorporadora"],
  fotografia: ["fotografia", "fotógrafo", "fotografo", "fotógrafa", "fotografa", "ensaio", "ensaio fotográfico", "ensaio fotografico", "newborn", "videomaker", "filmagem", "estúdio fotográfico", "estudio fotografico"],
  turismo: ["agência de viagens", "agencia de viagens", "agente de viagens", "pacote de viagem", "pacotes de viagem", "turismo", "passeio", "passeios", "cruzeiro", "intercâmbio", "intercambio", "passagens", "receptivo"],
  hotelaria: ["pousada", "hotel", "hostel", "hospedagem", "diária", "diaria", "check-in", "glamping", "chalé", "chale", "casa de temporada", "airbnb"],
  escolas: ["escola", "colégio", "colegio", "educação infantil", "educacao infantil", "ensino fundamental", "ensino médio", "ensino medio", "berçário", "bercario", "matrícula", "matricula", "pedagogia", "pedagógico", "pedagogico", "rematrícula", "rematricula"],
  automotivo: ["oficina mecânica", "oficina mecanica", "mecânico", "mecanico", "mecânica", "mecanica", "centro automotivo", "funilaria", "estética automotiva", "estetica automotiva", "autopeças", "autopecas", "troca de óleo", "troca de oleo", "seminovos"],
  artesanato: ["artesanato", "artesanal", "feito à mão", "feito a mao", "crochê", "croche", "cerâmica", "ceramica", "papelaria personalizada", "bordado", "macramê", "macrame", "velas aromáticas", "velas aromaticas", "amigurumi"],
  "maternidade-infantil": ["maternidade", "gestante", "gestação", "gestacao", "bebê", "enxoval", "amamentação", "amamentacao", "doula", "sono infantil", "moda infantil", "loja infantil", "brinquedos educativos", "puerpério", "puerperio"],
  agro: ["agronegócio", "agronegocio", "agro", "fazenda", "produtor rural", "pecuária", "pecuaria", "lavoura", "safra", "soja", "milho", "gado", "agrônomo", "agronomo", "insumos agrícolas", "insumos agricolas", "agricultura"],
  "ti-servicos": ["suporte de ti", "suporte técnico", "suporte tecnico", "infraestrutura de ti", "cibersegurança", "ciberseguranca", "segurança da informação", "seguranca da informacao", "backup", "outsourcing de ti", "software house", "fábrica de software", "fabrica de software", "help desk", "msp"],
  franquias: ["franquia", "franquias", "franqueado", "franqueados", "franqueadora", "franchising", "seja um franqueado", "taxa de franquia", "royalties", "abf", "microfranquia"],
  // Rodada 9: os 10 que faltavam (antes em NICHOS_A_CHEGAR).
  autoescola: ["autoescola", "auto escola", "cfc", "cnh", "habilitação", "habilitacao", "carteira de motorista", "aula de direção", "aula de direcao", "detran", "instrutor de trânsito", "instrutor de transito", "baliza"],
  construcao: ["construtora", "construção civil", "construcao civil", "engenharia civil", "engenheiro civil", "obra", "obras", "empreiteira", "alvenaria", "material de construção", "material de construcao", "drywall"],
  "energia-solar": ["energia solar", "fotovoltaica", "fotovoltaico", "placas solares", "painéis solares", "paineis solares", "inversor", "conta de luz", "geração distribuída", "geracao distribuida", "integradora solar", "kwp", "usina solar"],
  eventos: ["eventos", "casamento", "cerimonial", "cerimonialista", "assessoria de casamento", "buffet", "festa infantil", "decoração de festa", "decoracao de festa", "espaço para eventos", "espaco para eventos", "noivas", "debutante", "formatura"],
  farmacia: ["farmácia", "farmacia", "farmacêutico", "farmaceutico", "farmacêutica", "farmaceutica", "drogaria", "manipulação", "manipulacao", "medicamento", "medicamentos", "genérico", "generico", "crf"],
  "financas-pessoais": ["educação financeira", "educacao financeira", "planejamento financeiro", "planejador financeiro", "assessor de investimentos", "assessoria de investimentos", "finanças pessoais", "financas pessoais", "renda fixa", "tesouro direto", "aposentar", "cfp", "orçamento familiar", "orcamento familiar", "dívidas", "dividas"],
  industria: ["indústria", "industria", "industrial", "fábrica", "fabrica", "manufatura", "usinagem", "linha de produção", "linha de producao", "chão de fábrica", "chao de fabrica", "manutenção industrial", "manutencao industrial", "lean", "metalúrgica", "metalurgica"],
  logistica: ["logística", "logistica", "transportadora", "transporte de cargas", "caminhão", "caminhao", "armazenagem", "cross docking", "última milha", "ultima milha", "cadeia de suprimentos", "supply chain", "rastreamento de carga"],
  musica: ["música", "musica", "aula de violão", "aula de violao", "aula de canto", "escola de música", "escola de musica", "piano", "guitarra", "violão", "violao", "produtor musical", "estúdio de gravação", "estudio de gravacao"],
  "rh-carreira": ["recrutamento", "seleção", "selecao", "recursos humanos", "vagas de emprego", "headhunter", "currículo", "curriculo", "recolocação", "recolocacao", "transição de carreira", "transicao de carreira", "entrevista de emprego", "gestão de pessoas", "gestao de pessoas", "rh", "carreira"],
};

/**
 * Desempate: o nicho específico ganha do amplo (uma clínica odontológica também fala de "clínica" e "agende", um
 * e-commerce de skincare também fala de "pele"). Quanto maior, mais amplo; os outros valem 0.
 */
const AMPLITUDE: Partial<Record<Nicho, number>> = { "saas-b2b": 3, "servicos-locais": 2, "ecommerce-dtc": 1, healthtech: 1 };

export function textoDaMarca(b: BrandProfile): string {
  // Sem site, as legendas do Instagram são o texto que a marca escreveu sobre o que faz e para quem.
  const legendas = b.instagram?.posts.map((p) => p.legenda) ?? [];
  return [b.title, b.description, b.og.title, b.og.description, ...b.headings.h1, ...b.headings.h2, ...b.paragrafos, ...legendas]
    .filter(Boolean)
    .join(" \n ");
}

/** Quantas palavras diferentes da lista aparecem no texto (já em minúsculas). */
function distintas(texto: string, palavras: readonly string[]): number {
  return palavras.filter((p) => new RegExp(`(?<![\\p{L}\\p{N}])${p}s?(?![\\p{L}\\p{N}])`, "u").test(texto)).length;
}

/**
 * Os 14 nichos da Rodada 8 pedem pelo menos 2 palavras diferentes da lista: uma palavra só, mesmo repetida (o nome
 * "Ateliê" sai no título e no og, e virava 2 pontos), não decide o nicho. Regressão da suíte de 01/10: "Ateliê,
 * arranjos florais sob encomenda" virava artesanato.
 */
const NICHOS_DOIS_SINAIS = new Set<Nicho>([
  "medicina", "fisioterapia", "seguros", "imobiliario", "fotografia", "turismo", "hotelaria", "escolas", "automotivo", "artesanato",
  "maternidade-infantil", "agro", "ti-servicos", "franquias",
  // Rodada 9.
  "farmacia", "financas-pessoais", "rh-carreira", "eventos", "autoescola", "musica", "construcao", "energia-solar", "industria", "logistica",
]);

/** Pontos de um texto (já em minúsculas) numa lista de palavras: palavra inteira (com plural s), até 4 vezes cada. */
function pontos(texto: string, palavras: readonly string[]): number {
  return palavras.reduce((acc, p) => {
    // Whole words (with plural s), never `api` inside an unrelated word.
    const n = [...texto.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${p}s?(?![\\p{L}\\p{N}])`, "gu"))].length;
    return acc + Math.min(n, 4) * (p.includes(" ") ? 2 : 1);
  }, 0);
}

/**
 * Sem nenhuma pista (nenhuma palavra de nenhum nicho), o padrão é o negócio local, não SaaS: a maioria de quem chega
 * sem pista é pequena empresa de um nicho que ainda não temos, e a pauta de SaaS (time, plataforma, churn) erra feio
 * para uma padaria ou uma integradora solar. A IA de entendimento confirma ou corrige depois.
 */
export const NICHO_SEM_PISTA: Nicho = "servicos-locais";

export function palpiteNicho(b: BrandProfile): { nicho: Nicho; pontuacao: Record<Nicho, number>; nicho_a_chegar?: NichoAChegar } {
  const texto = textoDaMarca(b).toLowerCase();
  const pontuacao = {} as Record<Nicho, number>;
  for (const [nicho, palavras] of Object.entries(PALAVRAS) as [Nicho, string[]][]) {
    const fonte = nicho === "healthtech" ? texto.replace(/exames? de ingl[êe]s/g, "avaliação de idioma") : texto;
    pontuacao[nicho] = NICHOS_DOIS_SINAIS.has(nicho) && distintas(fonte, palavras) < 2 ? 0 : pontos(fonte, palavras);
  }
  // Sem site, o founder escolheu o nicho: vale mais que o palpite pelo texto (uma ou duas frases).
  const informado = NICHOS.find((n) => n.id === b.nicho_informado)?.id;
  if (informado) return { nicho: informado, pontuacao };
  // Empate: o nicho específico ganha do amplo (saas-b2b é o mais genérico: ex., plataforma de e-commerce).
  const ordem = (Object.entries(pontuacao) as [Nicho, number][]).sort(
    (a, b) => b[1] - a[1] || (AMPLITUDE[a[0]] ?? 0) - (AMPLITUDE[b[0]] ?? 0),
  );
  let nicho = ordem[0];
  // "Agende", "bairro" e "horário de funcionamento" dizem que o negócio é local, não qual é: com um nicho específico
  // perto (metade dos pontos ou mais), fica o específico (clínica de estética de bairro é estética).
  const especifico = ordem.find(([n]) => AMPLITUDE[n] === undefined);
  if (nicho[0] === "servicos-locais" && especifico && especifico[1] > 0 && especifico[1] * 2 >= nicho[1]) nicho = especifico;
  // Nicho que ainda não temos (Rodada 8): quando as palavras dele pontuam mais que o melhor nicho atual (ou empatam e
  // o mais próximo é esse mesmo), a pauta usa o nicho atual mais próximo e o palpite diz qual seria o certo (para a
  // curadoria saber a demanda). Empate com outro nicho atual fica com o atual: dentista que diz "consultório" é odontologia.
  const aChegar = (Object.entries(NICHOS_A_CHEGAR) as [NichoAChegar, (typeof NICHOS_A_CHEGAR)[NichoAChegar]][])
    .map(([id, n]) => [id, pontos(texto, n.palavras)] as const)
    .sort((a, b) => b[1] - a[1])[0];
  if (aChegar && aChegar[1] >= 2 && (aChegar[1] > nicho[1] || NICHOS_A_CHEGAR[aChegar[0]].proximo === nicho[0])) {
    return { nicho: NICHOS_A_CHEGAR[aChegar[0]].proximo, pontuacao, nicho_a_chegar: aChegar[0] };
  }
  return { nicho: nicho[1] > 0 ? nicho[0] : NICHO_SEM_PISTA, pontuacao };
}

/**
 * Rodada 10 (Forja C1): o nicho de onde vêm referências, virais e padrões de vídeo. Nicho confirmado "outro" usa o
 * vizinho (só quando o público é o mesmo); sem vizinho, null: nenhuma referência de outro nicho (o caso Apple pegou
 * e-commerce emprestado). Sem nicho confirmado, a pesquisa na web e, por último, o palpite por palavra-chave.
 */
export function nichoDasReferencias(b: BrandProfile, pref: Preferencias | null | undefined): Nicho | null {
  const n = nichoDaPauta(b, pref);
  return n === "outro" ? null : n;
}

/**
 * Rodada 10 (Forja C1): o nicho que o motor usa. Confirmado pelo founder vale; confirmado "outro" vira o vizinho (só
 * quando o público é o mesmo) ou "outro", nunca a pesquisa nem o palpite por palavra-chave. Sem nada confirmado, a
 * pesquisa na web e, por último, o palpite.
 */
/**
 * Rodada 10 (decisão do Maestro): o rótulo de nicho da análise. Empresa "outro" sem vizinho sai com `sem_nicho`: o campo
 * `nicho` só existe porque o tipo da análise exige um nicho da lista, e nenhuma tela nem referência deve usá-lo.
 */
export function rotuloDoNicho(b: BrandProfile, pref: Preferencias | null | undefined): { nicho: Nicho; sem_nicho?: true } {
  const n = nichoDaPauta(b, pref);
  return n === "outro" ? { nicho: palpiteNicho(b).nicho, sem_nicho: true } : { nicho: n };
}

export function nichoDaPauta(b: BrandProfile, pref: Preferencias | null | undefined): Nicho | "outro" {
  const e = pref?.contexto_empresa?.entendimento;
  if (e?.nicho === "outro") return e.nicho_vizinho ?? "outro";
  if (e?.nicho) return e.nicho;
  return pref?.pesquisa_mercado?.nicho ?? palpiteNicho(b).nicho;
}
