// Consolidação gratuita: preserva respostas e cegamento; não decide corte nem modelo vencedor.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base='data/qualidade/r21/virais-integral';
const ler=f=>JSON.parse(readFileSync(`${base}/${f}`,'utf8'));
const sha=f=>createHash('sha256').update(readFileSync(`${base}/${f}`)).digest('hex');
const m=ler('manifest.json'),l=ler('coordenacao/gasto.json'),g=ler('coordenacao/gabarito.json');
const criterios=['texto','gancho','capricho','transferencia'];
const itens=m.itens.map(p=>{
 const ordem=g.itens.find(x=>x.id===p.id);
 const bracos=(p.formato==='carrossel'?['gemini','haiku']:['gemini']).map(b=>{
  const file=`coordenacao/resultados/${p.id}-${b}.json`,c=l.chamadas.find(c=>c.id===`${p.id}-${b}`);
  if(!existsSync(`${base}/${file}`))return {braco:b,concluido:false,custo_usd:c?.usd??null,reserva_usd:c?.reserva_usd??null};
  const r=ler(file),v=r.resultado;
  const observacoes=[];
  if(!v?.gancho||!v?.legenda||!v?.design)observacoes.push('Critério solicitado ausente');
  if(p.formato==='reels'){
   const duracao=Number(p.probe?.format?.duration),cortes=v?.reels?.cortes??[];
   const ultimo=Math.max(0,...cortes.map(c=>Number(c.fim_s)||0));
   if(ultimo<duracao-2)observacoes.push(`Último trecho descrito termina em ${ultimo}s; arquivo tem ${duracao}s. Conferir cobertura humana.`);
   if(v?.reels?.gancho_falado_0a3===undefined||v?.reels?.gancho_tela_0a3===undefined||!v?.reels?.audio)observacoes.push('Gancho inicial/áudio ausente');
  }
  const cap=v?.qualidade_modelo?.criterios?.capricho;
  if(cap&&(cap.confianca!=='incerta'||cap.referencias_comparativas?.length))observacoes.push('Declarou comparação confirmada sem comparadores fornecidos');
  return {braco:b,modelo:r.modelo,concluido:true,input_sha256:r.input_sha256,resposta_sha256:sha(file),custo_usd:r.custo_usd,usage:r.usage,erro_contrato:r.erro_contrato,observacoes,resultado:v};
 });
 return {id:p.id,codigo:ordem.codigo,nicho:p.nicho,formato:p.formato,permalink:p.permalink,midia:p.midia,bracos,mesmos_inputs:p.formato==='carrossel'&&bracos.every(b=>b.concluido)&&new Set(bracos.map(b=>b.input_sha256)).size===1};
});
const completas=itens.flatMap(p=>p.bracos.filter(b=>b.concluido).map(b=>({...b,formato:p.formato})));
const resumo={em:new Date().toISOString(),virais:itens.length,carrosseis:itens.filter(p=>p.formato==='carrossel').length,reels:itens.filter(p=>p.formato==='reels').length,chamadas_previstas:60,chamadas_concluidas:completas.length,contratos_validos:completas.filter(b=>!b.erro_contrato).length,pares_inputs_identicos:itens.filter(p=>p.mesmos_inputs).length,custo:{medido_usd:l.chamadas.reduce((s,c)=>s+(c.usd??0),0),incerto_usd:l.chamadas.filter(c=>c.usd===undefined).reduce((s,c)=>s+c.reserva_usd,0),comprometido_usd:l.chamadas.reduce((s,c)=>s+(c.usd??c.reserva_usd),0),teto_usd:4,freio_usd:3.9},por_braco:['gemini','haiku'].map(braco=>({braco,n:completas.filter(b=>b.braco===braco).length,custo_usd:completas.filter(b=>b.braco===braco).reduce((s,b)=>s+b.custo_usd,0),notas:criterios.map(k=>{const ns=completas.filter(b=>b.braco===braco).map(b=>b.resultado?.qualidade_modelo?.criterios?.[k]?.nota).filter(Number.isFinite);return {criterio:k,n:ns.length,media:ns.reduce((s,n)=>s+n,0)/ns.length,notas_ge7:ns.filter(n=>n>=7).length,notas_ge8:ns.filter(n=>n>=8).length};})})),observacoes:itens.flatMap(p=>p.bracos.flatMap(b=>(b.observacoes??[]).map(o=>({id:p.id,braco:b.braco,observacao:o})))),hashes:{manifest:sha('manifest.json'),ledger:sha('coordenacao/gasto.json'),gabarito:sha('coordenacao/gabarito.json')},julgamento_humano:'pendente; nenhum vencedor ou corte decidido; capricho relativo sem comparadores não está validado',itens};
writeFileSync(`${base}/coordenacao/entrega.json`,JSON.stringify(resumo,null,2)+'\n');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
writeFileSync(`${base}/coordenacao/custos.html`,`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Custos e gabarito · coordenador</title><style>body{font:16px system-ui;max-width:1100px;margin:30px auto}td,th{padding:8px;text-align:left;border-bottom:1px solid #ddd}pre{white-space:pre-wrap}</style><h1>Coordenador: custos por viral e braço</h1><p>Não apresentar esta página ao Bruno antes de preencher a banca cega. <a href="../participante/index.html">Banca cega</a> · <a href="entrega.json">JSON completo</a> · <a href="gabarito.json">Gabarito separado</a></p><pre>${esc(JSON.stringify({concluidas:resumo.chamadas_concluidas,validas:resumo.contratos_validos,custo:resumo.custo,por_braco:resumo.por_braco,observacoes:resumo.observacoes},null,2))}</pre><table><tr><th>Viral</th><th>Formato</th><th>Braço</th><th>Posição sorteada</th><th>Uso medido US$</th><th>Contrato</th></tr>${itens.flatMap(p=>p.bracos.map(b=>`<tr><td>${p.codigo} / ${esc(p.id)}</td><td>${p.formato}</td><td>${b.braco}</td><td>${g.itens.find(x=>x.id===p.id).ordem.indexOf(b.braco)+1}</td><td>${b.custo_usd?.toFixed(6)??'pendente'}</td><td>${esc(b.erro_contrato??(b.concluido?'válido':'não concluído'))}</td></tr>`)).join('')}</table></html>`);
console.log(JSON.stringify({virais:resumo.virais,chamadas:resumo.chamadas_concluidas,contratos_validos:resumo.contratos_validos,pares_inputs_identicos:resumo.pares_inputs_identicos,custo:resumo.custo,observacoes:resumo.observacoes.length}));
