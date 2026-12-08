// Prepara B: apenas SELECT GET e cópia local; não chama IA, Meta ou escritas remotas.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
const repo='/Users/brunoarantes/Hackton-Ai/social.Ai-1';
const destino='data/qualidade/r21/virais-integral';
mkdirSync(destino,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const env={};for(const l of readFileSync(`${repo}/.env.local`,'utf8').split('\n')){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2].replace(/^["']|["']$/g,'');}
const origem=env.NEXT_PUBLIC_SUPABASE_URL; const chave=env.SUPABASE_SERVICE_ROLE_KEY;if(!origem||!chave)throw Error('Credencial de leitura ausente');
const indiceBytes=readFileSync(`${repo}/.radar-midia/indice.json`);const indice=JSON.parse(indiceBytes);
const consultas=[],linhas=[];
for(let i=0;i<indice.length;i+=50){
 const ids=indice.slice(i,i+50).map(p=>p.id);if(ids.some(id=>!/^\d+$/.test(id)))throw Error('ID inválido');
 const q=new URLSearchParams({select:'id,nicho,usuario,media_type,media_product_type,legenda,permalink,publicado_em,curtidas,comentarios,visualizacoes,multiplo,viral,filhos_urls,nicho_analises(status,formato,versao,serve_de_modelo,receita,dna_visual,video_lido,midia)',id:`in.(${ids.join(',')})`,viral:'eq.true',limit:'100'});
 const r=await fetch(`${origem}/rest/v1/nicho_posts?${q}`,{method:'GET',headers:{apikey:chave,Authorization:`Bearer ${chave}`},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error(`SELECT HTTP ${r.status}`);const page=await r.json();consultas.push({ids,linhas:page.length,sha256:sha(JSON.stringify(page)),em:new Date().toISOString()});linhas.push(...page);
}
const porId=new Map(linhas.map(p=>[p.id,p])); const elegiveis=[],recusados=[];
let ffprobe;for(const p of ['/opt/homebrew/bin/ffprobe','/usr/local/bin/ffprobe','/usr/bin/ffprobe'])if(existsSync(p))ffprobe=p;
for(const item of indice){
 const p=porId.get(item.id);if(!p)continue;
 const imagens=item.arquivos.filter(f=>/\/l\d+\.(jpg|png|webp)$/.test(f)).sort((a,b)=>Number(a.match(/l(\d+)\./)[1])-Number(b.match(/l(\d+)\./)[1]));
 const video=item.arquivos.find(f=>f.endsWith('/video.mp4')); const nFilhos=p.filhos_urls?.length||0;const motivo=[];
 const seguro=f=>{const a=path.resolve(repo,f);if(!a.startsWith(`${repo}/.radar-midia/`))throw Error('Arquivo fora do acervo');return a;};
 if(item.falhas?.length)motivo.push('falha de coleta registrada');
 if(p.media_type==='CAROUSEL_ALBUM'){
  if(nFilhos<=3)motivo.push('até 3 filhos: possível truncamento histórico; excluído conservadoramente');
  if(imagens.length!==nFilhos)motivo.push(`lâminas locais ${imagens.length} != filhos SELECT ${nFilhos}`);
  if(imagens.some((f,i)=>Number(f.match(/l(\d+)\./)[1])!==i+1))motivo.push('numeração incompleta');
 }else if(p.media_type==='VIDEO'&&p.media_product_type==='REELS'){
  if(!video)motivo.push('sem MP4 completo local');
 }else motivo.push('fora dos formatos carrossel/Reels');
 const arquivos=p.media_type==='CAROUSEL_ALBUM'?imagens:video?[video]:[];
 if(arquivos.some(f=>!existsSync(seguro(f))))motivo.push('arquivo local ausente');
 let probe=null;
 if(!motivo.length){
  try{
   if(p.media_type==='CAROUSEL_ALBUM')for(const f of imagens){const m=await sharp(seguro(f)).metadata();if(!m.width||!m.height)throw Error('imagem inválida');}
   else if(ffprobe){probe=JSON.parse(execFileSync(ffprobe,['-v','error','-show_entries','format=duration,size:stream=codec_type,codec_name,width,height,duration','-of','json',seguro(video)],{encoding:'utf8'}));if(!probe.streams?.some(s=>s.codec_type==='video')||Number(probe.format?.duration)<=0)throw Error('MP4 sem vídeo/duração');}
   else motivo.push('ffprobe ausente: integralidade do MP4 não confirmada');
  }catch{motivo.push('falha ao decodificar mídia local');}
 }
 const {filhos_urls:_f,...post}=p;
 const registro={...post,formato:p.media_type==='CAROUSEL_ALBUM'?'carrossel':'reels',filhos_count:nFilhos,arquivos,probe,indice_sem_falhas:!item.falhas?.length};
 if(motivo.length)recusados.push({id:p.id,formato:registro.formato,motivos:motivo});else elegiveis.push(registro);
}
const seed='r21-integral-2026-10-11';
function escolher(rows,n){const buckets=new Map();for(const p of [...rows].sort((a,b)=>sha(seed+a.id).localeCompare(sha(seed+b.id)))){if(!buckets.has(p.nicho))buckets.set(p.nicho,[]);buckets.get(p.nicho).push(p);}const out=[];while(out.length<n&&[...buckets.values()].some(a=>a.length))for(const b of buckets.values())if(b.length&&out.length<n)out.push(b.shift());return out;}
let selecionados=[...escolher(elegiveis.filter(p=>p.formato==='carrossel'),20),...escolher(elegiveis.filter(p=>p.formato==='reels'),20)];
if(selecionados.length<40)selecionados.push(...escolher(elegiveis.filter(p=>!selecionados.some(s=>s.id===p.id)),40-selecionados.length));
const parar=elegiveis.length<20;
if(!parar)for(const p of selecionados){
 p.midia=[];for(const f of p.arquivos){const origemArquivo=path.resolve(repo,f);const arquivo=`midia/${p.id}/${path.basename(f)}`;mkdirSync(path.join(destino,'midia',p.id),{recursive:true});copyFileSync(origemArquivo,path.join(destino,arquivo));const bytes=readFileSync(origemArquivo);p.midia.push({arquivo,origem:f,sha256:sha(bytes),bytes:bytes.length});}delete p.arquivos;
}
const manifest={em:new Date().toISOString(),seed,metodo:'GET SELECT nicho_posts viral=true + acervo .radar-midia existente; sem miniatura substituindo mídia integral, sem Meta, sem IA, sem escrita remota',custo_ia_usd:0,estado:parar?'pare: menos de 20 elegíveis':'amostra preparada; geração B espera término da tarefa A',contagens:{indice:indice.length,virais_select:linhas.length,elegiveis:elegiveis.length,carrosseis:elegiveis.filter(p=>p.formato==='carrossel').length,reels:elegiveis.filter(p=>p.formato==='reels').length,selecionados:parar?0:selecionados.length,selecionados_carrossel:parar?0:selecionados.filter(p=>p.formato==='carrossel').length,selecionados_reels:parar?0:selecionados.filter(p=>p.formato==='reels').length},restricoes:['Integralidade em relação a filhos_urls congelados, sem consultar Meta; não prova número original se registro histórico já truncado. Até 3 filhos excluídos.','MP4 local com stream/duração confirmado por ffprobe; não comprova byte a byte contra upload original.','Fotos/legendas de perfis públicos do acervo, sem gabarito humano.'],itens:parar?[]:selecionados,recusados};
writeFileSync(`${destino}/manifest.json`,JSON.stringify(manifest,null,2)+'\n');writeFileSync(`${destino}/proveniencia.json`,JSON.stringify({consultas,indice_sha256:sha(indiceBytes),manifest_sha256:sha(readFileSync(`${destino}/manifest.json`)),ffprobe,custo_ia_usd:0},null,2)+'\n');
console.log(JSON.stringify({estado:manifest.estado,...manifest.contagens,custo_ia_usd:0,pasta:destino}));
