import { z } from "zod";
import { comEstorno, conferirSaldo, debitarCreditos, extrasSemCreditos, SemCreditos, type Debito } from "@/lib/creditos";
import { readBrand } from "@/lib/brand";
import { ehSemSite } from "@/lib/brand/sem-site";
import { analisar, LIMITE_POSTS } from "@/lib/engine";
import { adminOk, erro, json, lerJson, options } from "@/lib/http";
import { inicioDaPesquisa, respostaAoVivo } from "@/lib/http-ao-vivo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { BrandProfile } from "@/lib/types";
import { aplicarContextoMarca } from "@/lib/contexto/revisao";
import { MSG_CRIACAO_FECHADA } from "@/lib/criacao";
import { criacaoLiberada } from "@/lib/auth/acesso-sessao";
import { demoPorDominio } from "@/lib/engine/demo";
import { contaLigada } from "@/lib/auth/conta";
import { requireConta } from "@/lib/auth/scope";
import { reserveProviderFrequency } from "@/lib/workspace/frequency";
import { importarDaMarcaEmSegundoPlano } from "@/lib/midias";
import { ehAMarcaDaConta, ligacoesDaConta, marcaDeclarada, preferenciasDeVisitante, registroNaConta } from "@/lib/engine/conta";
import { ErroDaPauta } from "@/lib/engine/erros";
import { carregarContexto } from "@/lib/workspace/contexto";
import { freioAntecipadas } from "@/lib/engine/antecipada";
import { marcarCusto } from "@/lib/llm/medidor";

export const maxDuration = 300;

const handle = z.string().max(200).optional();
const Entrada = z
  .object({
    // Resultado de /api/brand. Se vier só a url, o motor lê a marca sozinho.
    brand: z.record(z.string(), z.unknown()).optional(),
    url: z.string().min(3).max(300).optional(),
    instagram: handle,
    linkedin: handle,
    x: handle,
    facebook: handle,
    quantidade: z.coerce.number().int().min(1).max(LIMITE_POSTS).default(6),
    email: z.string().email().max(200).optional(),
    forcarNovo: z.boolean().optional(),
    // "Gerar pauta nova" com conta: mesma marca e mesmas preferências, mas uma pauta nova (sem o cache). Sem sessão, ignorado.
    nova: z.boolean().optional(),
    stream: z.boolean().optional(),
    // Pauta antecipada (onboarding, antes do clique): não conta no uso nem entra na conta até POST /api/analyze/confirmar.
    antecipada: z.boolean().optional(),
    // Onboarding em camadas (src/lib/motor/contrato.ts). Validado à parte para a mensagem de erro ser clara.
    preferencias: z.unknown().optional(),
  })
  .refine((d) => d.brand || d.url, { message: "Envie brand (de /api/brand) ou url." });

// O perfil de marca pode vir de outra interface (ex.: a recriada na Adapta). Confere o mínimo que o motor usa.
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const BrandMinimo = z.object({
  url: z.string().url(),
  dominio: z.string().min(3),
  nome: z.string().min(1).max(120),
  headings: z.object({ h1: z.array(z.string()), h2: z.array(z.string()) }),
  paragrafos: z.array(z.string()),
  handles: z.record(z.string(), z.string().optional()),
  paleta: z.object({ primaria: hex, secundaria: hex, destaque: hex, fundo: hex, texto: hex }),
  fontes: z.object({ titulo: z.string(), corpo: z.string() }),
  avisos: z.array(z.string()),
});

export const OPTIONS = options;

export async function POST(req: Request) {
  const body = Entrada.safeParse(await lerJson(req));
  if (!body.success) {
    return erro("Entrada inválida. Envie { brand } ou { url }, e opcionalmente { quantidade, email }.", 400, {
      detalhes: body.error.issues.map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`),
    });
  }
  const d = body.data;
  let preferencias;
  if (d.preferencias !== undefined && d.preferencias !== null) {
    const p = preferenciasSchema.safeParse(d.preferencias);
    if (!p.success) {
      return erro("As preferências vieram em um formato que o motor não entende. Confira os campos abaixo e tente de novo.", 400, {
        detalhes: p.error.issues.map((i) => `preferencias.${i.path.join(".") || "(raiz)"}: ${i.message}`),
      });
    }
    preferencias = p.data;
  }
  // Criação pausada: só o exemplo pronto passa, porque não chama IA, ou quem tem acesso liberado (convite).
  const liberada = await criacaoLiberada();
  if (!liberada) {
    const alvo = d.url ?? (typeof d.brand?.url === "string" ? d.brand.url : "");
    const dominio = alvo.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
    if (!demoPorDominio(dominio) || preferencias?.contexto_empresa) return erro(MSG_CRIACAO_FECHADA, 503);
  }
  let brand: BrandProfile;
  try {
    const recebido = d.brand ? BrandMinimo.safeParse(d.brand) : null;
    if (recebido?.success) brand = { ...(d.brand as unknown as BrandProfile), ...recebido.data } as BrandProfile;
    else {
      const url = d.url ?? (typeof d.brand?.url === "string" ? d.brand.url : "");
      if (!url) return erro("O objeto brand veio incompleto. Envie o resultado de /api/brand ou só a url.", 400);
      // Marca sem site não tem página para ler: o perfil precisa vir inteiro do onboarding.
      if (ehSemSite(url)) return erro("Os dados da empresa sem site vieram incompletos. Volte e preencha nome e descrição de novo.", 400);
      brand = await readBrand({ url, instagram: d.instagram, linkedin: d.linkedin, x: d.x, facebook: d.facebook });
    }
  } catch (e) {
    return erro("Não entendi esse endereço. Tente algo como suaempresa.com.br.", 422, { motivo: (e as Error).message });
  }
  // @ digitados agora têm prioridade sobre os do perfil lido antes.
  brand = { ...brand, handles: { ...brand.handles } };
  for (const k of ["instagram", "linkedin", "x", "facebook"] as const) {
    if (d[k]) brand.handles[k] = "@" + d[k]!.replace(/^@/, "").trim();
  }

  // O motor decide a demo pelo domínio da marca: confere de novo aqui, para um brand montado à mão não passar.
  if (!liberada && !demoPorDominio(brand.dominio)) return erro(MSG_CRIACAO_FECHADA, 503);

  // Com conta ligada e sessão, a memória do founder e o que ele ensinou nas decisões entram no motor.
  // Sem sessão, o fluxo é o de sempre.
  const sessao = contaLigada() ? await requireConta().catch(() => null) : null;
  // A memória, o estilo e as regras da conta só valem para a marca declarada da conta. Outro site roda como visitante,
  // sem memória e sem os fatos da marca da conta nas preferências.
  const salvas = sessao ? await carregarContexto(sessao).then((c) => c.dados).catch(() => null) : null;
  const conta = sessao && preferencias && ehAMarcaDaConta(brand.dominio, marcaDeclarada(salvas, preferencias)) ? sessao : null;
  if (sessao && !conta && preferencias) preferencias = preferenciasDeVisitante(preferencias);
  // Rodada 20 (auditoria 08/10): com sessão, quem paga é a conta, em créditos, em qualquer site (sem limite por dia nem
  // por acesso). Outro site que não a marca da conta continua como visitante no motor, mas a pauta entra na conta.
  const pagante = sessao;
  // Livro de custos: a pauta vai na conta; sem conta (análise avulsa do site), com o e-mail e o site.
  marcarCusto({ workspaceId: pagante?.workspaceId ?? null, email: d.email ?? null, url: brand.dominio, rota: "analyze" });
  // Pauta nova com conta paga uma chamada de IA: o freio de rajada segura laço e robô na mesma hora.
  const nova = !!(d.nova && pagante);
  if (nova) {
    try { await reserveProviderFrequency(pagante!); }
    catch { return erro("Você pediu muitas pautas novas em pouco tempo. Tente de novo daqui a pouco.", 429, { codigo: "rajada" }); }
  }
  // Créditos do piloto (Rodada 11): pauta da conta debita antes de rodar e é estornada se falhar ou não usar a IA
  // (cache, motor local). A antecipada só debita quando o founder confirma (/api/analyze/confirmar).
  let debito: Debito | null = null;
  if (pagante) {
    // A antecipada confere o saldo sem debitar: sem crédito, nem começa (a tela não mostraria a falta na confirmação).
    // A1 (auditoria da noite): a pauta do onboarding é a primeira pauta (o onboarding inteiro, um custo só);
    // "Gerar pauta nova" (nova) é a pauta nova.
    const acao = d.nova ? "pauta_nova" : "primeira_pauta";
    try { if (d.antecipada) await conferirSaldo(pagante, acao); else debito = await debitarCreditos(pagante, acao); }
    catch (e) {
      if (e instanceof SemCreditos) return erro(e.message, 402, extrasSemCreditos(e));
      throw e;
    }
  }
  const semIa = (a: { origem: string }) => a.origem !== "ia";
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  // Antecipada: no máximo 3 por ip e domínio a cada 15 min (o onboarding descarta até 2); passou disso, a tela gera no
  // clique, do jeito de sempre.
  if (d.antecipada && !freioAntecipadas(`${ip}|${brand.dominio}`)) {
    return erro("Muitas pautas começadas agora. Clique em gerar para criar a sua.", 429, { codigo: "antecipadas_demais" });
  }
  try { brand = aplicarContextoMarca(brand, preferencias?.contexto_empresa); }
  catch { return erro("O contexto não corresponde a esta empresa. Revise antes de gerar.", 400); }
  const opcoes = {
    quantidade: d.quantidade,
    email: d.email ?? null,
    identificadores: [`ip:${ip}`, ...(d.email ? [d.email.toLowerCase()] : [])],
    ...(pagante ? { comCreditos: true } : {}),
    // Ignorar o cache custa uma chamada de IA: só o time pode pedir.
    forcarNovo: (d.forcarNovo && adminOk(req)) || nova,
    // Os @ do founder vão só no contexto do motor, não nos handles da marca.
    preferencias,
    ...(d.antecipada ? { antecipada: true } : {}),
    ...(conta ? ligacoesDaConta(conta) : pagante ? { registrarNaConta: registroNaConta(pagante) } : {}),
  };
  // Conta: as fotos do site e do Instagram da marca entram na biblioteca depois da resposta, para os próximos lotes.
  if (conta) importarDaMarcaEmSegundoPlano(conta, brand);
  // Tela ao vivo: cada post sai assim que fica pronto. Sem `stream`, a resposta é a mesma de sempre (SPEC.md, Adapta).
  if (d.stream) {
    return respostaAoVivo(inicioDaPesquisa(preferencias?.pesquisa_mercado), (emitir) =>
      comEstorno(pagante, debito, () => analisar(brand, { ...opcoes, aoVivo: emitir, sinal: req.signal }), { estornarSe: semIa }),
    );
  }
  let analise;
  try {
    analise = await comEstorno(pagante, debito, () => analisar(brand, opcoes), { estornarSe: semIa });
  } catch (e) {
    if (e instanceof ErroDaPauta) return erro(e.message, e.status, { codigo: e.codigo });
    console.error("[analyze]", (e as Error).message);
    return erro("O motor tropeçou nesta análise. Tente de novo ou use um dos exemplos.", 500);
  }
  return json(analise);
}
