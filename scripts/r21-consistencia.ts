// Mesmo post, fontes, sistema/prefixo/pedido 3x; sem conserto, edição, Meta ou banco.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Orcamento, gravar, ler } from './r21-validacao-orcamento';
import { SISTEMA_FIDELIDADE, pedidoDoJuiz, lerVeredito } from '../src/lib/qualidade/fidelidade-juiz';
import { pontosParaConferir } from '../src/lib/qualidade/fidelidade';
import type { PostGerado } from '../src/lib/types';
const base=path.resolve('data/qualidade/r21/automatico');
const dir=path.join(base,'consistencia');
const origem='data/qualidade/r20/banca-09-10/coordenacao/tecer-papel';
const sha=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex');
for(const l of readFileSync('/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local','utf8').split('\n')){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^["']|["']$/g,'');}
for(const k of Object.keys(process.env))if(k.includes('SUPABASE'))delete process.env[k];
Object.assign(process.env,{CUSTOS_IA_DESLIGADO:'1',LLM_PROVIDER:'claude',ANTHROPIC_MODEL_POSTS:'claude-sonnet-5-5',ANTHROPIC_EFFORT_POSTS:'low',DECISOES_BRUNO_R20:'1',FONTE_NATUREZA:'1',FIDELIDADE_BLOQUEANTE:'1',PRIMARIA_NA_ARTE:'1'});
async function main(){
 const original=JSON.parse(readFileSync(`${origem}/B.json`,'utf8'));
 const post=original.analise.posts.find((p:PostGerado)=>p.id==='sVlr0C_i-p2') as PostGerado;if(!post)throw Error('Post congelado ausente');
 const fontes=JSON.parse(readFileSync(`${origem}/fontes.json`,'utf8'));
 const pontos=pontosParaConferir(post,fontes.textos,[fontes.conta.marca]);
 const {prefixo,pedido}=pedidoDoJuiz(post,fontes.textos,pontos,fontes.conta);
 const entrada={post,fontes,sistema:SISTEMA_FIDELIDADE,prefixo,pedido,modelo:'claude-sonnet-5-5',esforco:'low',hashes:{post:sha(JSON.stringify(post)),fontes:sha(JSON.stringify(fontes)),sistema:sha(SISTEMA_FIDELIDADE),prefixo:sha(prefixo),pedido:sha(pedido)},gabarito_humano:'pendente; não calcular falsos positivos/negativos sem classificação do Bruno'};
 const arq=path.join(dir,'entrada.json');if(existsSync(arq)&&JSON.stringify(ler(arq))!==JSON.stringify(entrada))throw Error('Entrada congelada mudou');gravar(arq,entrada);
 if(!process.argv.includes('--gerar')){console.log('Consistência preparada; IA US$0');return;}
 if(!process.argv.includes('--liberado')||ler<{estado:string}>(path.join(base,'aprovacao.json')).estado!=='aprovado')throw Error('Gasto sem liberação');
 const livro=new Orcamento(base,0,9.5);livro.instalar(true);
 try{
  const {provedorConfigurado}=await import('../src/lib/llm');const llm=provedorConfigurado('posts');if(!llm?.gerarComPrefixo)throw Error('Juiz não configurado');
  for(let i=1;i<=3;i++){
   const arquivo=path.join(dir,`repeticao-${i}.json`);if(existsSync(arquivo))continue;
   const t=Date.now();const etapa=`consistencia:p2:${i}`;
   const bruto=await livro.etapa('consistencia',etapa,()=>llm.gerarComPrefixo!(entrada.sistema,entrada.prefixo,entrada.pedido,{rotulo:'fidelidade'}));
   const veredito=lerVeredito(bruto,post,fontes.textos);
   gravar(arquivo,{repeticao:i,pedido_hash:entrada.hashes.pedido,sistema_hash:entrada.hashes.sistema,prefixo_hash:entrada.hashes.prefixo,bruto,veredito,ms:Date.now()-t,custo_ledger_usd:livro.custo('consistencia',etapa),estado:veredito?veredito.achados.length?'bloqueado':'sem_achados':'falha_contrato'});
   console.log(`Juiz ${i}/3: US$ ${livro.custo('consistencia',etapa).toFixed(6)}`);
  }
  const respostas=[1,2,3].map(i=>ler<{estado:string;veredito:any}>(path.join(dir,`repeticao-${i}.json`)));
  gravar(path.join(dir,'comparacao.json'),{estados:respostas.map(r=>r.estado),mesmo_estado:new Set(respostas.map(r=>r.estado)).size===1,achados:respostas.map(r=>r.veredito?.achados??null),custo_usd:livro.custo('consistencia'),gabarito_humano:'pendente',decisao:'Não liberar por maioria; consistência não prova correção'});
 }finally{await livro.aguardar();livro.restaurar();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'erro');process.exitCode=1;});
