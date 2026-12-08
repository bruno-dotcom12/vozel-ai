// Pós-validação gratuita. Nunca corrige nem repete respostas pagas.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {qualidadeModeloSchema} from '../src/lib/radar/modelos-duraveis';
const base='data/qualidade/r21/virais-integral/coordenacao';
const manifest=JSON.parse(readFileSync('data/qualidade/r21/virais-integral/manifest.json','utf8'));
const itens=readdirSync(`${base}/resultados`).filter(f=>f.endsWith('.json')).map(arquivo=>{
 const bytes=readFileSync(`${base}/resultados/${arquivo}`),r=JSON.parse(bytes.toString());
 const validacao=qualidadeModeloSchema.safeParse(r.resultado?.qualidade_modelo);
 const transporte=JSON.parse(JSON.parse(readFileSync(`${base}/respostas/${arquivo}`,'utf8')).corpo);
 const alvo=manifest.itens.find((p:any)=>arquivo.startsWith(p.id+'-'));
 const arco=r.resultado?.arco?.laminas??[];
 const numeracao_completa=alvo.formato==='carrossel'?arco.length===alvo.midia.length&&arco.every((l:any,i:number)=>l.n===i+1):null;
 const problemas=validacao.success?[]:validacao.error.issues.flatMap(i=>i.code==='invalid_union'?i.errors[0]:[i]);
 return{arquivo,sha256:createHash('sha256').update(bytes).digest('hex'),valido:validacao.success&&r.resultado?.qualidade_modelo?.versao===2,problemas,modelo_retornado:transporte.model??transporte.modelVersion,termino:transporte.stop_reason??transporte.candidates?.[0]?.finishReason,numeracao_completa};
});
writeFileSync(`${base}/contratos.json`,JSON.stringify({em:new Date().toISOString(),itens,metodo:'Schema original do produto; respostas preservadas, nenhuma tentativa de reparo'},null,2)+'\n');
console.log(`${itens.length} respostas auditadas; ${itens.filter(i=>i.valido).length} v2 válidas`);
