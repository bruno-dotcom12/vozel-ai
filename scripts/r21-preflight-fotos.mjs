// Apenas GET de fotos públicas; sem credenciais, IA ou escrita remota.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
const base='data/qualidade/r21/automatico';
const empresas=[
 {marca:'sax-coffee',nome:'Sax Coffee',site:'https://saxcoffee.com.br/',nicho:'cafeteria e alimentação',porque:'Negócio gastronômico local com cardápio e fotos próprias; founder/PME com conteúdo de visita, pratos e experiência.',indices:[9,10,11]},
 {marca:'atelie-ise',nome:'Ateliê Ise',site:'https://www.atelieise.com.br/',nicho:'e-commerce de cerâmica artesanal',porque:'Ateliê com catálogo de produtos físicos, preços e compra online; PME que precisa explicar uso, escolha e cuidados das peças.',indices:[0,1,2]},
 {marca:'pilates-harmonia',nome:'Estúdio Pilates Harmonia',site:'https://www.estudiopilatesharmonia.com.br/',nicho:'serviço local de Pilates',porque:'Estúdio de bairro com aulas e fotografias de prática; serviço local voltado a captação e esclarecimento de dúvidas.',indices:[0,3,11]},
 {marca:'b2f-comercial',nome:'B2F Comercial',site:'https://www.b2fcomercial.com.br/',nicho:'B2B de embalagens e suprimentos',porque:'Distribuidora brasileira com embalagens para restaurantes/delivery e atendimento empresarial; PME que vende para outras PMEs.',indices:[2,5,6]},
];
for(const e of empresas){
 const b=JSON.parse(readFileSync(`${base}/${e.marca}/brand.json`)); e.fotos=[];
 for(const i of e.indices){
  const f=b.fotos_site[i];let url=f.url;
  // Somente para conferir a foto encontrada no HTML Wix: não corrige nem altera o inventário do motor.
  if(e.marca==='pilates-harmonia') url=f.url.split('/v1/')[0];
  if(e.marca==='b2f-comercial'){
   const filename=new URL(url).pathname.split('/').at(-1); url=`https://static.wixstatic.com/media/${filename}`;
   const arquivos=(await import('node:fs')).readdirSync(`${base}/leituras`).filter(x=>x.endsWith('.bin'));
   if(!arquivos.some(x=>readFileSync(`${base}/leituras/${x}`).includes(Buffer.from(filename))))throw Error('Arquivo Wix sem evidência no HTML');
  }
  const r=await fetch(url,{method:'GET',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(`Foto ${e.marca}/${i} HTTP ${r.status}`);
  const bytes=Buffer.from(await r.arrayBuffer());const sha=createHash('sha256').update(bytes).digest('hex');const arquivo=`${e.marca}/preflight/foto-${i}.bin`;
  mkdirSync(`${base}/${e.marca}/preflight`,{recursive:true});writeFileSync(`${base}/${arquivo}`,bytes);
  const previa=`${e.marca}/preflight/foto-${i}.jpg`;await sharp(bytes).rotate().resize({width:480}).jpeg().toFile(`${base}/${previa}`);
  e.fotos.push({indice:i,alt:f.alt,pagina:f.pagina,url,url_inventario:f.url,arquivo,previa,sha256:sha});
 }
 delete e.indices;
}
const manifest={em:new Date().toISOString(),base_commit:'55f48b31',estado:'aguarda aprovação de Bruno/Maestro; nenhuma chamada paga',custo_ia_usd:0,empresas,exclusoes:['Recallo','Mocotó','Tecer & Papel','14 sites Marca2'],descartada:{marca:'Aura Muv',motivo:'readBrand vivo não encontrou fotos; não atende condição do corpus'},limite:'Porte PME inferido pelo posicionamento público; faturamento/equipe não verificados. Fotos candidatas do site, sem comprovar licença, cliente ou resultado.'};
writeFileSync(`${base}/selecao-antes-geracao.json`,JSON.stringify(manifest,null,2)+'\n');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
writeFileSync(`${base}/selecao.html`,`<!doctype html><meta charset="utf-8"><title>Empresas candidatas · aprovação pendente</title><style>body{font:16px system-ui;max-width:1100px;margin:30px auto;padding:20px}.fotos{display:flex;gap:20px}figure{margin:0;max-width:30%}img{width:100%}section{margin:40px 0}</style><h1>Seleção antes de gerar</h1><p>Aguardando aprovação. IA US$0. Fotos do site preservadas; nenhuma arte/texto gerado.</p>${empresas.map(e=>`<section><h2>${esc(e.nome)}</h2><a href="${esc(e.site)}">${esc(e.site)}</a><p>${esc(e.nicho)} · ${esc(e.porque)}</p><div class="fotos">${e.fotos.map(f=>`<figure><a href="${esc(f.url)}"><img src="${esc(f.previa)}"></a><figcaption>${esc(f.alt||'Foto sem alt')} · <a href="${esc(f.pagina)}">origem</a></figcaption></figure>`).join('')}</div></section>`).join('')}`);
console.log(JSON.stringify({pagina:`${base}/selecao.html`,empresas:empresas.map(e=>({nome:e.nome,fotos:e.fotos.length})),custo_ia_usd:0}));
