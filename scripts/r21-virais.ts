/** B local: carrosséis Gemini low x Haiku low cegos; Reels Gemini low. Nada no produto/banco. */
import { existsSync, readFileSync, writeFileSync, mkdirSync, openSync, closeSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { createHash, randomInt } from 'node:crypto';
import sharp from 'sharp';
import { dolaresDeTexto } from '../src/lib/llm/custo';
import { qualidadeModeloSchema, INSTRUCAO_MODELOS_DURAVEIS } from '../src/lib/radar/modelos-duraveis';
import { enviarVideoGemini, apagarVideoGemini } from '../src/lib/llm/gemini-video';
import { gravar, ler } from './r21-validacao-orcamento';
const BASE=path.resolve('data/qualidade/r21/virais-integral');
const coord=path.join(BASE,'coordenacao'); const pub=path.join(BASE,'participante');
const sha=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex');
const modelo={gemini:'gemini-3.8-flash',haiku:'claude-haiku-5-5'} as const;
type Braco=keyof typeof modelo;
interface Item {id:string;nicho:string;formato:'carrossel'|'reels';legenda:string;midia:{arquivo:string;sha256:string;bytes:number}[];probe?:{format:{duration:string}};permalink:string}
interface Input {id:string;formato:string;sistema:string;pedido:string;midia:{arquivo:string;sha256:string;mime:string}[];hash:string}
interface Chamada {id:string;viral:string;braco:Braco;endpoint:string;reserva_usd:number;usd?:number;usage?:unknown;estado:'reservada'|'medida'|'incerta';ms?:number;http?:number}
const TETO=4,FREIO=3.9;
const sistema='Você analisa conteúdo integral de um viral público. Não é um aprovador de publicação. Use só a mídia e a legenda recebidas; diga incerto quando faltar evidência. Não copie longas transcrições. Responda JSON válido sem cercas.';
const instrucao=`Analise ALÉM DA CAPA, na ordem recebida, sem usar popularidade como prova de qualidade. Saída JSON com:
 gancho:{tipo,mecanismo,texto_observado_breve,promessa,entrega,confianca};
 arco:{resumo,laminas:[{n,funcao,conteudo_breve,ponte_para_proxima,fecho,confianca}],coerencia}; em carrossel inclua TODAS as lâminas, uma entrada por imagem. Em Reels laminas=[], use reels.
 legenda:{abertura,tamanho_caracteres,tamanho:"curta|media|longa",relacao_com_midia,cta,confianca}; use o texto recebido integral.
 design:{fonte_aparente,fonte_exata_confirmada:false,cores_observadas,composicao,hierarquia,legibilidade,consistencia_ao_longo,confianca}; sem adivinhar nome exato de fonte.
 reels:{gancho_falado_0a3,gancho_tela_0a3,cortes:[{inicio_s,fim_s,acontece,funcao,tipo_corte}],legendas_tela,audio:{fala,musica,efeitos,confianca},duracao_s,cobertura_integral,limites_observacao} ou null em carrossel. Assista ao vídeo completo com áudio. Descreva mudanças ao longo de todo o vídeo, além dos 3 segundos iniciais. Se não ouvir/ler, declare isso. A amostragem do modelo não comprova cada frame.
 qualidade_modelo: contrato v2 abaixo (top-level), notas de 0 a 10 SEM escolher nota para passar corte. Motivos concisos com evidências de mídia/legenda.
 limitações: array de evidência ausente/ambiguidade.
${INSTRUCAO_MODELOS_DURAVEIS.replaceAll('receita.qualidade_modelo','qualidade_modelo')}
Não recebeu comparadores neste pedido: capricho.acima_da_media_do_nicho não está confirmado; confianca incerta e referencias_comparativas=[]. A nota de composição pode ser julgada, superioridade do nicho não. Isso impede decisão automática; Bruno julga os critérios e corte 7 vs 8. Nada de inventar comparadores.`;
function env(){for(const l of readFileSync('/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local','utf8').split('\n')){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^["']|["']$/g,'');}process.env.CUSTOS_IA_DESLIGADO='1';}
function livro(){return existsSync(path.join(coord,'gasto.json'))?ler<{teto_usd:number;freio_usd:number;chamadas:Chamada[]}>(path.join(coord,'gasto.json')):{teto_usd:TETO,freio_usd:FREIO,chamadas:[]};}
function total(){return livro().chamadas.reduce((s,c)=>s+(c.usd??c.reserva_usd),0);}
function update(id:string,patch:Partial<Chamada>){const l=livro();Object.assign(l.chamadas.find(c=>c.id===id)!,patch);gravar(path.join(coord,'gasto.json'),l);}
async function preparar(itens:Item[]){
 mkdirSync(coord,{recursive:true});mkdirSync(pub,{recursive:true});
 for(const p of itens){
  const arq=path.join(coord,'inputs',p.id+'.json');if(existsSync(arq))continue;
  const midia:Input['midia']=[];
  for(const [i,m] of p.midia.entries()){
   const src=path.join(BASE,m.arquivo);if(sha(readFileSync(src))!==m.sha256)throw Error('Mídia congelada mudou');
   if(p.formato==='carrossel'){
    const file=`inputs/${p.id}/l${i+1}.jpg`;mkdirSync(path.join(coord,'inputs',p.id),{recursive:true});
    await sharp(src).rotate().resize({width:1536,height:1536,fit:'inside',withoutEnlargement:true}).jpeg({quality:92}).toFile(path.join(coord,file));
    midia.push({arquivo:file,sha256:sha(readFileSync(path.join(coord,file))),mime:'image/jpeg'});
   }else midia.push({arquivo:path.relative(coord,src),sha256:m.sha256,mime:'video/mp4'});
  }
  const pedido=instrucao+`\nALVO ${p.id}; nicho: ${p.nicho}; formato: ${p.formato}; total de lâminas: ${p.formato==='carrossel'?midia.length:0}; duração vídeo: ${p.probe?.format.duration??'não se aplica'}\nLEGENDA INTEGRAL:\n${p.legenda||'(sem legenda)'}`;
  const input={id:p.id,formato:p.formato,sistema,pedido,midia,hash:sha(JSON.stringify({sistema,pedido,midia}))};gravar(arq,input);
 }
 const arquivo=path.join(coord,'gabarito.json');
 if(!existsSync(arquivo))gravar(arquivo,{criado_em:new Date().toISOString(),restrito_ao_coordenador:true,itens:itens.map((p,i)=>({id:p.id,codigo:`V${String(i+1).padStart(2,'0')}`,ordem:p.formato==='carrossel'?(randomInt(2)?['gemini','haiku']:['haiku','gemini']):['gemini']}))});
 if(!existsSync(path.join(coord,'gasto.json')))gravar(path.join(coord,'gasto.json'),livro());
 gravar(path.join(coord,'plano.json'),{modelos:modelo,gemini_thinkingLevel:'low',haiku_effort:'low',teto_usd:TETO,freio_usd:FREIO,chamadas_previstas:itens.reduce((s,p)=>s+(p.formato==='carrossel'?2:1),0),comparabilidade:'Mesmos bytes de todas as imagens, mesmo sistema/pedido; formatos de transporte próprios das APIs. Imagens normalizadas JPEG até 1536px, originais completos preservados.',comparadores:'Não fornecidos; capricho acima da média fica incerto em ambos. Corte somente para discussão humana.',precos:'Tabela do produto, conferida em docs oficiais 11/10; Gemini 0,75/3,75 e Haiku 0,10/0,50 até100k, 0,50/2,50 acima.',prompts_sha256:itens.map(p=>({id:p.id,hash:ler<Input>(path.join(coord,'inputs',p.id+'.json')).hash}))});
}
async function analisar(p:Item,b:Braco){
 const saida=path.join(coord,'resultados',`${p.id}-${b}.json`);if(existsSync(saida))return;
 const input=ler<Input>(path.join(coord,'inputs',p.id+'.json'));let arquivoVideo:string|undefined;
 const arquivos=input.midia.map(m=>{const bytes=readFileSync(path.resolve(coord,m.arquivo));if(sha(bytes)!==m.sha256)throw Error('Anexo mudou');return{...m,bytes};});
 const tokenTexto=Buffer.byteLength(input.sistema+input.pedido);
 const tokenImagem=arquivos.filter(m=>m.mime==='image/jpeg').length*10_000;
 const tokenVideo=p.formato==='reels'?Math.ceil(Number(p.probe?.format.duration??0)*500):0;
 const reserva=dolaresDeTexto(modelo[b],{entrada:tokenTexto+tokenImagem+tokenVideo,saida:8000}).dolares*1.15+0.02;
 if(total()+reserva>FREIO)throw Error(`Freio B: US$${total().toFixed(4)} + reserva ${reserva.toFixed(4)} > ${FREIO}`);
 const id=`${p.id}-${b}`;const l=livro();if(l.chamadas.some(c=>c.id===id))throw Error('Chamada anterior sem saída concluída: auditar reserva/resposta antes de repetir');l.chamadas.push({id,viral:p.id,braco:b,endpoint:'generate',reserva_usd:reserva,estado:'reservada'});gravar(path.join(coord,'gasto.json'),l);
 const t=Date.now();
 try{
  let endpoint:string,body:unknown,headers:Record<string,string>;
  if(b==='haiku'){
   if(p.formato!=='carrossel')throw Error('Haiku não recebe vídeo');
   endpoint='https://api.anthropic.com/v1/messages';headers={'content-type':'application/json','x-api-key':process.env.ANTHROPIC_API_KEY!,'anthropic-version':'2023-06-01'};
   body={model:modelo.haiku,max_tokens:8000,system:input.sistema,output_config:{effort:'low'},messages:[{role:'user',content:[{type:'text',text:input.pedido},...arquivos.map(m=>({type:'image',source:{type:'base64',media_type:m.mime,data:m.bytes.toString('base64')}}))]}]};
  }else{
   let parts:unknown[];
   if(p.formato==='reels'){
    const f=await enviarVideoGemini(arquivos[0].bytes,'video/mp4',p.id,{chave:process.env.GEMINI_API_KEY!,fetch:fetchSeguro});arquivoVideo=f.name;
    // URI da File API não é persistida; mídia congelada é o MP4 original local.
    parts=[{text:input.pedido},{fileData:{mimeType:'video/mp4',fileUri:f.uri},videoMetadata:{fps:1}}];
   }else parts=[{text:input.pedido},...arquivos.map(m=>({inlineData:{mimeType:m.mime,data:m.bytes.toString('base64')}}))];
   endpoint=`https://generativelanguage.googleapis.com/v1beta/models/${modelo.gemini}:generateContent`;headers={'content-type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY!};
   body={systemInstruction:{parts:[{text:input.sistema}]},contents:[{role:'user',parts}],generationConfig:{temperature:0,maxOutputTokens:8000,responseMimeType:'application/json',thinkingConfig:{thinkingLevel:'low'}}};
  }
  gravar(path.join(coord,'pedidos',id+'.json'),{input_sha256:input.hash,request_sha256:sha(JSON.stringify(body)),modelo:modelo[b],max_output:8000});
  const r=await fetchSeguro(endpoint,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(300000)});
  const text=await r.text();gravar(path.join(coord,'respostas',id+'.json'),{status:r.status,corpo:text});
  if(!r.ok){update(id,{estado:'incerta',http:r.status,ms:Date.now()-t});throw Error(`${b} HTTP ${r.status}; reserva preservada`);}
  const data=JSON.parse(text);const usage=b==='haiku'?data.usage:data.usageMetadata;
  if(!usage){update(id,{estado:'incerta'});throw Error('Sem usage; reserva incerta');}
  const usd=b==='haiku'?dolaresDeTexto(modelo[b],{entrada:usage.input_tokens??0,saida:usage.output_tokens??0,cacheLeitura:usage.cache_read_input_tokens??0,cacheEscrita:usage.cache_creation_input_tokens??0}).dolares:dolaresDeTexto(modelo[b],{entrada:usage.promptTokenCount??0,saida:(usage.candidatesTokenCount??0)+(usage.thoughtsTokenCount??0)}).dolares;
  update(id,{estado:'medida',usd,usage,ms:Date.now()-t,http:r.status});
  const bruto=b==='haiku'?data.content.filter((c:any)=>c.type==='text').map((c:any)=>c.text).join(''):data.candidates?.[0]?.content?.parts?.filter((x:any)=>!x.thought).map((x:any)=>x.text??'').join('')??'';
  let resultado:any,erro:string|null=null;try{resultado=JSON.parse(bruto.replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{erro='JSON inválido';}
  const validacao=qualidadeModeloSchema.safeParse(resultado?.qualidade_modelo);
  if(!validacao.success)erro=(erro?erro+'; ':'')+'qualidade_modelo v2 fora do contrato';
  if(resultado?.qualidade_modelo?.versao!==2)erro=(erro?erro+'; ':'')+'não é v2';
  if(p.formato==='carrossel'&&resultado?.arco?.laminas?.length!==p.midia.length)erro=(erro?erro+'; ':'')+'arco não cobre todas as lâminas';
  gravar(saida,{input_sha256:input.hash,modelo:modelo[b],bruto,resultado,erro_contrato:erro,custo_usd:usd,usage,ms:Date.now()-t});
  console.log(`${p.id}/${b}: US$${usd.toFixed(6)}; total B US$${total().toFixed(4)}; ${erro??'JSON v2 e cobertura válidos'}`);
  if(usd>reserva)throw Error('Uso superou reserva; pare para auditar');
 }catch(e){const c=livro().chamadas.find(c=>c.id===id)!;if(c.estado==='reservada')update(id,{estado:'incerta',ms:Date.now()-t});throw e;}
 finally{if(arquivoVideo)await apagarVideoGemini(arquivoVideo,{chave:process.env.GEMINI_API_KEY!,fetch:fetchSeguro});}
}
const fetchSeguro:typeof fetch=async(input,init)=>{
 const req=new Request(input,init);const u=new URL(req.url);
 if(!['api.anthropic.com','generativelanguage.googleapis.com'].includes(u.hostname))throw Error('Rede fora da IA bloqueada em B');
 // File API usa POST/GET/DELETE só na mídia transitória desta análise. Nunca banco/R2/Meta.
 const res=await fetch(req);const l=livro();l.chamadas.push({id:`transporte-${l.chamadas.length}`,viral:'transporte',braco:u.hostname==='api.anthropic.com'?'haiku':'gemini',endpoint:req.method+' '+u.pathname,reserva_usd:0,usd:0,estado:'medida',http:res.status});gravar(path.join(coord,'gasto.json'),l);return res;
};
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function pagina(itens:Item[]){
 const g=ler<{itens:{id:string;codigo:string;ordem:Braco[]}[]}>(path.join(coord,'gabarito.json'));
 const criterios=['gancho','arco','legenda','design','texto','capricho','transferencia'];
 const body=g.itens.map(c=>{const p=itens.find(p=>p.id===c.id)!;
  const midia=p.midia.map((m,i)=>p.formato==='reels'?`<video controls preload="metadata" src="../${esc(m.arquivo)}"></video>`:`<a href="../${esc(m.arquivo)}"><img loading="lazy" src="../${esc(m.arquivo)}" alt="${c.codigo} lâmina ${i+1}"></a>`).join('');
  const lados=c.ordem.map((b,i)=>{const file=path.join(coord,'resultados',`${p.id}-${b}.json`);const r=existsSync(file)?ler<any>(file):null;
   if(r)gravar(path.join(pub,`${c.codigo}-${i+1}.json`),{resultado:r.resultado??null,texto_bruto_se_json_invalido:r.resultado?null:r.bruto,erro_contrato:r.erro_contrato});
   return `<article><h3>Leitura ${i+1}</h3><p>${r?(r.erro_contrato?'Falha de contrato: '+esc(r.erro_contrato):'Resposta recebida, julgamento pendente'):'Ainda não executada'}</p>${r?`<a href="${c.codigo}-${i+1}.json">JSON desta leitura</a><pre>${esc(r.resultado?JSON.stringify(r.resultado,null,2):r.bruto)}</pre>`:''}${criterios.map(k=>`<label>${esc(k)} <select data-key="${c.codigo}/${i+1}/${k}"><option value="">Julgar</option><option>concordo</option><option>discordo</option><option>incerto</option></select><input data-nota="${c.codigo}/${i+1}/${k}" placeholder="Nota humana 0–10" type="number" min="0" max="10"></label>`).join('')}</article>`;
  }).join('');return `<section><h2>${c.codigo} · ${esc(p.nicho)} · ${p.formato}</h2><div class="midia">${midia}</div><details><summary>Legenda integral</summary><pre>${esc(p.legenda)}</pre></details><div class="lados">${lados}</div><label>Qual lê melhor? <select data-escolha="${c.codigo}"><option value="">Escolher</option><option>1</option>${p.formato==='carrossel'?'<option>2</option><option>empate</option>':''}<option>nenhuma</option></select></label><textarea data-motivo="${c.codigo}" placeholder="Motivo e evidência"></textarea></section>`;
 }).join('');
 writeFileSync(path.join(pub,'index.html'),`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leitura integral · banca cega</title><style>body{font:16px system-ui;max-width:1400px;margin:24px auto;padding:20px}.midia{display:flex;overflow:auto;gap:12px}.midia img{width:220px}.midia video{width:360px;max-height:640px}.lados{display:grid;grid-template-columns:1fr 1fr;gap:24px}pre{white-space:pre-wrap;max-height:720px;overflow:auto;font:14px system-ui}section{border-top:1px solid #aaa;margin:40px 0;padding:20px 0}label{display:block;margin:12px 0}textarea{width:95%;height:80px}input{width:120px}select,button{font:inherit;padding:6px}@media(max-width:800px){.lados{grid-template-columns:1fr}}</style><h1>Leitura integral dos virais</h1><p>20 carrosséis: duas leituras com mesmos inputs e ordem sorteada por item. 20 Reels: uma leitura. Modelos e custos ficam no gabarito do coordenador para preservar o cegamento. Fotos e vídeos completos do acervo. Nada escrito no banco.</p><p>Capricho acima da média permanece incerto: esta rodada ainda não fornece dois comparadores do nicho por pedido. Não usar notas como aprovação automática.</p><label>Corte a discutir <select id="corte"><option value="">Decidir após julgar</option><option>7</option><option>8</option><option>nenhum</option></select></label>${body}<button id="baixar">Baixar minhas avaliações</button><script>const key='r21-banca-integral';document.querySelectorAll('select,input,textarea').forEach(e=>{const id=e.dataset.key||e.dataset.nota&&'nota/'+e.dataset.nota||e.dataset.escolha&&'escolha/'+e.dataset.escolha||e.dataset.motivo&&'motivo/'+e.dataset.motivo||e.id;const saved=JSON.parse(localStorage.getItem(key)||'{}');e.value=saved[id]||'';e.onchange=()=>{const v=JSON.parse(localStorage.getItem(key)||'{}');v[id]=e.value;localStorage.setItem(key,JSON.stringify(v))}});document.querySelector('#baixar').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({em:new Date().toISOString(),respostas:JSON.parse(localStorage.getItem(key)||'{}')},null,2)],{type:'application/json'}));a.download='avaliacoes-integral.json';a.click();URL.revokeObjectURL(a.href)};</script></html>`);
}
async function main(){
 const m=ler<{itens:Item[]}>(path.join(BASE,'manifest.json'));if(m.itens.length<20)throw Error(`Pare: ${m.itens.length} virais integrais`);
 await preparar(m.itens);pagina(m.itens);
 if(!process.argv.includes('--gerar')){console.log('B preparada: 60 chamadas previstas, IA US$0');return;}
 if(!process.argv.includes('--liberado')||!existsSync('data/qualidade/r21/automatico/conclusao-a.json'))throw Error('B exige liberação e término documentado de A');
 env();if(!process.env.ANTHROPIC_API_KEY||!process.env.GEMINI_API_KEY)throw Error('Chaves ausentes');
 const trava=path.join(coord,'.execucao.lock');const fd=openSync(trava,'wx');writeFileSync(fd,String(process.pid));closeSync(fd);
 try{for(const p of m.itens)for(const b of (p.formato==='carrossel'?['gemini','haiku']:['gemini']) as Braco[]){await analisar(p,b);pagina(m.itens);}}
 finally{pagina(m.itens);unlinkSync(trava);console.log(`B: US$${total().toFixed(6)} comprometido, teto ${TETO}; ${pub}/index.html`);}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'erro');process.exitCode=1;});
