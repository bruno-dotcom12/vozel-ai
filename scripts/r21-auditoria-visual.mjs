// Anotações da inspeção visual do Codex; não alteram o conteúdo nem substituem Bruno.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
const base='data/qualidade/r21/automatico';
const marcas=['sax-coffee','atelie-ise','pilates-harmonia','b2f-comercial'];
const erros={
 'x9snMIb8-p1/3':'Foto interna do próprio Sax ilustra que a conversa se perde em um lugar inadequado. A seleção lexical não considera a polaridade negativa.',
 'kovDMCCz-p1/3':'Foto do próprio Harmonia com atendimento ilustra crítica a estúdio lotado/sem atenção. Não prova lotação nem descuido e associa a crítica à empresa.',
 'kovDMCCz-p2/4':'Foto de equipamento do estúdio ilustra sala de aula/mesa de estudo/ônibus. Cena visível não corresponde à cena narrada.'
};
const ambiguas={'kovDMCCz-p2/1':'Capa fala da cadeira de faculdade; a foto é do estúdio. Pode funcionar como contexto da solução, mas não ilustra a cena concreta.'};
const registros=[];
for(const marca of marcas){
 for(const f of readdirSync(`${base}/${marca}`).filter(f=>f.startsWith('fotos-render-'))){
  const id=f.slice(13,-5),fotos=JSON.parse(readFileSync(`${base}/${marca}/${f}`));
  for(const foto of fotos){
   const chave=`${id}/${foto.lamina}`;
   registros.push({marca,post:id,lamina:foto.lamina,origem:foto.origem_site,desenhado:foto.desenhado,inspecao:'PNG original inspecionado; fotografias reais das quatro empresas verificadas na seleção prévia',classificacao:!foto.origem_site?'sem_associacao_site':!foto.desenhado?foto.carregou?'carregada_mas_ignorada':'download_falhou':erros[chave]?'casamento_errado':ambiguas[chave]?'ambiguo':'compativel_com_assunto',motivo:erros[chave]??ambiguas[chave]??(marca==='pilates-harmonia'&&foto.origem_site?'Foto original selecionada é miniatura Wix borrada; baixa definição prejudica confirmar detalhes de cena.':null)});
  }
 }
}
const associadas=registros.filter(r=>r.origem),desenhadas=associadas.filter(r=>r.desenhado);
const saida={em:new Date().toISOString(),avaliador:'Codex; classificação diagnóstica, Bruno adjudica',definicao_sem_foto:'Foto principal por lâmina, sem contar logotipo/assinatura. Seletor versus download versus efetivamente desenhada contabilizados separadamente.',total_laminas:registros.length,associacoes_site:associadas.length,site_desenhadas:desenhadas.length,casamentos_errados:registros.filter(r=>r.classificacao==='casamento_errado').length,ambiguos:registros.filter(r=>r.classificacao==='ambiguo').length,casamentos_errados_denominador:desenhadas.length,sem_certificacao_por_falha_download:registros.filter(r=>r.classificacao==='download_falhou').length,achados_adicionais:[{marca:'sax-coffee',problema:'readBrand confundiu foto interna do café com logo; foto aparece miniaturizada na assinatura. Não contar como foto principal.'},{marca:'pilates-harmonia',problema:'9 fotos do site foram ampliadas de miniaturas Wix147px com blur; descritor visual não resolve qualidade da URL.'},{marca:'b2f-comercial',problema:'URLs Wix resolvidas no domínio da empresa em /quality_auto retornam erro; candidatas dadas como disponíveis evitam nova arte e desaparecem no render.'},{marca:'atelie-ise',problema:'Cenas fotográficas geradas de artesãos, canecas e lava-louças são ficção e ficam explicitamente identificadas na galeria; não comprovam equipe, produto ou uso real. PNGs de prova preservados, sem autorização editorial.'}],proposta_nao_implementada:{modelo:'claude-haiku-5-5 visão',escopo:'Descrever cada candidata uma vez por marca, com bytes/hash, objetos/produtos, cena, pessoas, texto, qualidade e incerteza. Seleção deve conferir assunto e polaridade; descritor não certifica origem, uso ou atributos de produto.',estimativa:'12 candidatas × até4784 tokens de entrada +1500 tokens de saída por marca = US$0,006491 a US$0,10/0,50 por1M; quatro marcas US$0,025964. Reserva proposta US$0,02 por marca (US$0,08 total), sem gasto nesta rodada.',fonte:'https://platform.claude.com/docs/en/build-with-claude/vision',preco:'https://platform.claude.com/docs/en/about-claude/pricing',antes:'Resolver URL Wix/capturar srcset original, rejeitar blur/placeholder, validar download antes de aceitar disponibilidade, distinguir crítica negativa de prova da própria empresa.',estado:'Aguardar aprovação de Bruno/Maestro antes de implementar; nenhuma chamada de descritor feita'},registros};
writeFileSync(`${base}/auditoria-visual.json`,JSON.stringify(saida,null,2)+'\n');
console.log(JSON.stringify({laminas:saida.total_laminas,associacoes:saida.associacoes_site,desenhadas:saida.site_desenhadas,erradas:saida.casamentos_errados,ambiguas:saida.ambiguos,downloads_falhos:saida.sem_certificacao_por_falha_download}));
