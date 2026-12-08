import { z } from "zod";

/** Corte provisório por critério; depende da calibração humana antes de ativar. */
export const NOTA_MINIMA_MODELO_DURAVEL = 8;
const criterioSchema = z.object({
  nota: z.number().int().min(0).max(10),
  motivo: z.string().trim().min(12).max(240),
  confianca: z.enum(["confirmada", "incerta"]),
});

/** Evidências declaradas pela análise visual, não métricas de salvamento da Meta. */
const qualidadeModeloV2Schema = z.object({
  versao: z.literal(2),
  visual: z.object({
    legivel: z.boolean(), hierarquia_clara: z.boolean(), composicao_cuidada: z.boolean(),
    evidencia: z.string().trim().min(12).max(300),
  }),
  durabilidade: z.object({
    depende_de_evento: z.boolean(),
    motivo_atencao: z.enum(["utilidade_do_nicho", "evento_passageiro", "misto", "incerto"]),
    evidencia: z.string().trim().min(12).max(300),
  }),
  criterios: z.object({
    texto: criterioSchema.extend({ humano: z.boolean(), claro: z.boolean(), sem_jargao: z.boolean(), sem_ambiguidade: z.boolean(), sem_fragmentacao: z.boolean() }),
    gancho: criterioSchema.extend({ tensao_ou_misterio_emocional: z.boolean(), imagem_concreta: z.boolean(), entrega_promessa: z.boolean(), apenas_narra_fato: z.boolean() }),
    capricho: criterioSchema.extend({
      acima_da_media_do_nicho: z.boolean(),
      referencias_comparativas: z.array(z.object({ referencia: z.string().trim().min(1).max(100), evidencia: z.string().trim().min(12).max(180) })).max(5),
    }),
    transferencia: criterioSchema.extend({ mecanismo: z.string().trim().min(12).max(240), funciona_em_outro_nicho: z.boolean(), sem_copiar_assunto_frase_ou_fato: z.boolean() }),
  }),
  utilidade: z.object({
    tema_do_nicho: z.boolean(),
    entrega: z.string().trim().min(12).max(300),
    motivo_salvar: z.string().trim().min(12).max(300).nullable(),
    motivo_compartilhar: z.string().trim().min(12).max(300).nullable(),
  }),
});
/** Leitura preserva o contrato v1 persistido, inclusive com a chave OFF. O portão ON exige v2. */
const qualidadeModeloV1Schema = qualidadeModeloV2Schema.omit({ criterios: true }).extend({ versao: z.literal(1) });
export const qualidadeModeloSchema = z.union([qualidadeModeloV2Schema, qualidadeModeloV1Schema]);
export const modelosDuraveisLigado = () => process.env.RADAR_MODELOS_DURAVEIS === "1";

export const INSTRUCAO_MODELOS_DURAVEIS = `
Filtro adicional de modelos duráveis: o múltiplo de curtidas/comentários/visualizações NÃO prova salvamentos, compartilhamentos nem causalidade. Não afirme que observou essas métricas: não estão disponíveis. Classifique o motivo provável usando evidência do conteúdo.
Em receita.qualidade_modelo devolva {"versao":2,"visual":{"legivel":boolean,"hierarquia_clara":boolean,"composicao_cuidada":boolean,"evidencia":"o que viu nas imagens"},"durabilidade":{"depende_de_evento":boolean,"motivo_atencao":"utilidade_do_nicho|evento_passageiro|misto|incerto","evidencia":"por que funciona ou deixa de funcionar sem o evento"},"utilidade":{"tema_do_nicho":boolean,"entrega":"o que o leitor pode aplicar ou consultar","motivo_salvar":"uso concreto depois, ou null","motivo_compartilhar":"a quem ajuda e por quê, ou null"}}.
Visual: texto legível no celular, hierarquia clara entre título e conteúdo, margens/espaços/composição cuidados. Beleza sem utilidade ou números altos não bastam. Se não viu imagens suficientes para julgar, não confirme os critérios visuais.
Durabilidade: pergunte se a atenção e a utilidade continuam sem a ocasião que tornou o assunto popular. Notícia, eleição, acidente, escândalo, resultado de evento ou urgência datada que carregam o alcance não servem de modelo. Uma menção a evento dentro de orientação reutilizável NÃO é motivo automático de rejeição: julgue a dependência. Misto ou incerto não é aprovado.
Utilidade: exigir benefício concreto ligado ao nicho e motivo provável para guardar ou enviar, como instrução aplicável, passo a passo, checklist, comparação ou referência de consulta. Um pedido vazio de "salve" não é prova de utilidade. Não exigir um único formato, foto ou estilo. Não invente entrega que não está nas imagens/legenda.
Em qualidade_modelo acrescente criterios com quatro objetos obrigatórios: texto, gancho, capricho, transferencia. Cada um exige nota inteira de 0 a 10, motivo concreto de 12 a 240 caracteres e confianca "confirmada" ou "incerta". O corte provisório é ${NOTA_MINIMA_MODELO_DURAVEL} em CADA critério, não a média. Nota alta sem evidência ou confiança incerta não aprova. A confiança descreve evidência disponível, não sua preferência estética.
texto acrescenta humano, claro, sem_jargao, sem_ambiguidade, sem_fragmentacao (booleanos): linguagem natural, compreensível de primeira leitura, sem jargão de ramo, anúncio disfarçado, ambiguidades ou sequência de frases picotadas. Justifique com o texto observado; não transcreva o post inteiro.
gancho acrescenta tensao_ou_misterio_emocional, imagem_concreta, entrega_promessa e apenas_narra_fato (booleanos). Exija tensão ou mistério emocional compreensível, uma imagem mental concreta do cotidiano e a entrega da promessa no conteúdo completo. Narrar um fato ou anunciar um dado, mesmo verdadeiro, não basta. Não confunda exagero/clickbait com força: sem entrega, recuse. Sem acesso à entrega, confiança incerta.
capricho acrescenta acima_da_media_do_nicho (booleano) e referencias_comparativas (array de até 5 objetos {referencia:"identificador real recebido",evidencia:"diferença concreta de execução",12 a 180 caracteres}). Compare texto E visual com pelo menos 2 referências distintas do mesmo nicho fornecidas no contexto; não invente referências, identificação ou média. Se nenhuma comparação real foi recebida, array vazio, confiança incerta: composição cuidada sozinha não demonstra superioridade. Alcance, tamanho do perfil, sorte ou evento não substituem execução.
transferencia acrescenta mecanismo (12 a 240 caracteres), funciona_em_outro_nicho e sem_copiar_assunto_frase_ou_fato (booleanos). Descreva o mecanismo abstrato do gancho e da forma que pode funcionar em outro nicho, sem copiar o assunto, a frase ou o fato. Universalidade literal ou promessa de viralização garantida não são evidências.
Mantenha motivos breves e não inclua propriedades extras nem transcrições extensas: a receita inteira tem limite de 12.000 bytes. Não aumente nota para ultrapassar o corte.
serve_de_modelo só pode ser true se os quatro critérios tiverem nota mínima ${NOTA_MINIMA_MODELO_DURAVEL}, confiança confirmada e evidências coerentes, além de todos os critérios visuais serem true, não depender de evento, motivo_atencao ser utilidade_do_nicho e haver utilidade concreta com motivo para guardar/enviar. Sem evidência, false.`;

type Entrada = { tipo_conteudo?: unknown; receita?: unknown; padrao_visual?: { contraste?: unknown } | null; gatilho_salvar?: unknown; gatilho_compartilhar?: unknown };
export function motivoModeloNaoDuravel(a: Entrada): string | null {
  if (!modelosDuraveisLigado()) return null;
  if (a.tipo_conteudo === "noticia") return "Notícia passageira não serve de modelo durável";
  const receita = a.receita as { qualidade_modelo?: unknown; comparacao_modelo?: unknown } | null | undefined;
  const leitura = qualidadeModeloSchema.safeParse(receita?.qualidade_modelo);
  if (!leitura.success) return "Sem evidências de qualidade e utilidade durável";
  const q = leitura.data;
  if (q.versao !== 2) return "Sem critérios exigentes de qualidade versão 2; revisão necessária";
  if (q.durabilidade.depende_de_evento || q.durabilidade.motivo_atencao !== "utilidade_do_nicho") return "Atenção depende de evento passageiro ou não está demonstrada";
  if (!q.visual.legivel || !q.visual.hierarquia_clara || !q.visual.composicao_cuidada || a.padrao_visual?.contraste === "baixo") return "Arte sem legibilidade, hierarquia ou composição confirmadas";
  const salvar = typeof a.gatilho_salvar === "string" && a.gatilho_salvar !== "nenhum" && !!q.utilidade.motivo_salvar;
  const compartilhar = typeof a.gatilho_compartilhar === "string" && a.gatilho_compartilhar !== "nenhum" && !!q.utilidade.motivo_compartilhar;
  if (!q.utilidade.tema_do_nicho || (!salvar && !compartilhar)) return "Sem utilidade do nicho para guardar ou compartilhar";
  for (const [nome, criterio] of Object.entries(q.criterios)) {
    if (criterio.confianca !== "confirmada") return `Critério ${nome} incerto: ${criterio.motivo}`.slice(0, 160);
    if (criterio.nota < NOTA_MINIMA_MODELO_DURAVEL) return `Critério ${nome} abaixo do corte (${criterio.nota}/${NOTA_MINIMA_MODELO_DURAVEL}): ${criterio.motivo}`.slice(0, 160);
  }
  const { texto, gancho, capricho, transferencia } = q.criterios;
  if (!texto.humano || !texto.claro || !texto.sem_jargao || !texto.sem_ambiguidade || !texto.sem_fragmentacao) return `Texto sem clareza humana confirmada: ${texto.motivo}`.slice(0, 160);
  if (!gancho.tensao_ou_misterio_emocional || !gancho.imagem_concreta || !gancho.entrega_promessa || gancho.apenas_narra_fato) return `Gancho sem força e entrega confirmadas: ${gancho.motivo}`.slice(0, 160);
  // IDs de comparação são sobrepostos pelo servidor na análise, nunca certificados pelo LLM.
  const comparacao = receita?.comparacao_modelo as { versao?: unknown; ids?: unknown; alvo_id?: unknown } | null | undefined;
  const idsValidos = Array.isArray(comparacao?.ids) && comparacao.ids.every((id) => typeof id === "string" && id.trim().length > 0);
  const fornecidas = new Set<string>(idsValidos ? (comparacao!.ids as string[]).map((id) => id.trim()) : []);
  const referencias = new Set(capricho.referencias_comparativas.map((r) => r.referencia.trim()));
  if (comparacao?.versao !== 1 || typeof comparacao.alvo_id !== "string" || !comparacao.alvo_id.trim() || fornecidas.size < 3 || fornecidas.has(comparacao.alvo_id.trim())) return "Comparação do nicho sem referências fornecidas pelo servidor";
  if ([...referencias].some((id) => !fornecidas.has(id) || id === comparacao.alvo_id)) return "Comparação cita referência não fornecida ou o próprio post";
  if (!capricho.acima_da_media_do_nicho || referencias.size < 2) return `Capricho acima da média do nicho sem comparação confirmada: ${capricho.motivo}`.slice(0, 160);
  if (!transferencia.funciona_em_outro_nicho || !transferencia.sem_copiar_assunto_frase_ou_fato) return `Mecanismo sem transferência confirmada: ${transferencia.motivo}`.slice(0, 160);
  return null;
}

export function aplicarFiltroModelosDuraveis<T extends Entrada & { serve_de_modelo: boolean; motivo_nao_modelo: string | null }>(a: T): T {
  const motivo = motivoModeloNaoDuravel(a);
  return motivo ? { ...a, serve_de_modelo: false, motivo_nao_modelo: motivo } : a;
}
