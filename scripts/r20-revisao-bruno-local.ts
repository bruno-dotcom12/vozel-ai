/** Revisão editorial local solicitada pelo Bruno. Sem geração externa, rede ou banco. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import { Arte, totalDeImagens } from "@/lib/render/templates";
import { templateDaSequencia } from "@/lib/render/lista-carrossel";
import { temaDaMarca, TAMANHOS, tamanhoPadrao } from "@/lib/render/tema";
import { medirLuz } from "@/lib/render/fotos-arte";
import { fontesBanca, escaparBanca } from "./r20-banca-render";
import { arquivoLocalCongelado } from "./r20-banca-visual-offline";
import type { Analise, PostGerado } from "@/lib/types";
const base="data/qualidade/r20/banca-09-10", dest=`${base}/revisao-bruno-2`;
const ler=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const originalFetch=globalThis.fetch;
const env=Object.fromEntries(["DECISOES_BRUNO_R20","PRIMARIA_NA_ARTE"].map(k=>[k,process.env[k]]));
const entradas=[
 {nome:"Recallo · fecho", origem:`${base}/coordenacao/recallo/B.json`, index:0, imagens:"data/qualidade/r20/amostra/recallo", modo:"fecho"},
 {nome:"Recallo · abertura sem rótulo", origem:`${base}/coordenacao/recallo/B.json`, index:1, imagens:"data/qualidade/r20/amostra/recallo", modo:"cotidiano"},
 {nome:"@tecer.papel · capa e passos", origem:`${base}/coordenacao/tecer-papel/B.json`, index:0, imagens:"data/qualidade/r20/amostra/tecer-papel", modo:"carrossel"},
 {nome:"Mocotó · tensão explícita", origem:`${base}/mocoto-radar/analise.json`, index:0, imagens:`${base}/mocoto-radar`, modo:"clareza"},
];
async function main(){
 globalThis.fetch=async()=>{throw Error("Revisão local: rede proibida");};
 mkdirSync(dest,{recursive:true});process.env.DECISOES_BRUNO_R20="1";process.env.PRIMARIA_NA_ARTE="1";
 const blocos:string[]=[], registros:unknown[]=[];
 try{for(const e of entradas){
  const a=ler(e.origem).analise as Analise, post=structuredClone(a.posts[e.index]);
  const antes=sha(JSON.stringify(post));let alterou=false;
  if(e.modo==="cotidiano"){
   post.gancho="Quem percebe quando o aluno passa dias sem praticar?";
   post.slides[0]={...post.slides[0],titulo:post.gancho,texto:"Se a rotina mudou, combine outro horário para praticar e acompanhe o aluno entre uma aula e outra."};
   post.destaque="dias sem praticar";alterou=true;
   for(const rede of Object.keys(post.legendas) as (keyof PostGerado["legendas"])[])post.legendas[rede]=`${post.gancho}\n\n${post.slides[0].texto}`;
   post.chamada_final="Combine a prática entre as aulas com o aluno.";
  }
  if(e.modo==="carrossel"){
   const velho=post.gancho;post.gancho="De R$ 49 bilhões em papelaria, quanto disso leva o seu nome?";post.slides[0].titulo=post.gancho;post.destaque="quanto disso leva o seu nome";alterou=true;
   for(const rede of Object.keys(post.legendas) as (keyof PostGerado["legendas"])[])post.legendas[rede]=post.legendas[rede].replace(velho,post.gancho);
  }
  if(e.modo==="clareza"){
   post.gancho="Restaurante premiado precisa custar caro?";post.slides[0].titulo=post.gancho;post.slides[0].texto=post.gancho;alterou=true;
   for(const rede of Object.keys(post.legendas) as (keyof PostGerado["legendas"])[])post.legendas[rede]=`${post.gancho}\n\nO prêmio do Mocotó reconhece comida boa e bom custo-benefício. Confira o cardápio no link da bio.`;
   post.chamada_final="Confira o cardápio no link da bio.";
  }
  const t=templateDaSequencia(post.template,post);if(t!==post.template){post.template=t;alterou=true;}
  if(alterou){delete post.avaliacao;post.precisa_revisao=[...(post.precisa_revisao??[]),"Revisão editorial local ainda não conferida; avaliar antes de publicar."];delete post.fidelidade_publicacao;}
  const imagens=ler(`${e.imagens}/imagens-${post.id}.json`), mapa={...imagens.fotos_laminas,...(imagens.capa?.url?{"0":imagens.capa.url}:{})};
  const fotos:Record<string,string>={};const assets:unknown[]=[];
  for(const [i,url]of Object.entries(mapa)){const p=arquivoLocalCongelado(url),bytes=readFileSync(p);fotos[`lamina:${i}`]=`data:image/jpeg;base64,${bytes.toString("base64")}`;assets.push({lamina:Number(i),arquivo:p,sha256:sha(bytes)});}
  const {w,h}=TAMANHOS[tamanhoPadrao(post.rede_principal,post.template==="capa-gancho",post.viral_origem?.dna?.quadro)];
  const foto=fotos["lamina:0"]??null,luz=await medirLuz(fotos,{w,h},foto),fonts=fontesBanca(post,a);
  const total=totalDeImagens(post.template,post), slides=e.modo==="fecho"?[total-1]:Array.from({length:total},(_,i)=>i), arquivos:string[]=[];
  for(const slide of slides){const rel=`${post.id}-s${slide+1}.png`;const png=Buffer.from(await new ImageResponse(createElement(Arte,{post,template:post.template,slide,brand:a.brand,tema:temaDaMarca(a.brand),w,h,logo:null,foto:slide===0?foto:null,fotos,luz}),{width:w,height:h,fonts}).arrayBuffer());writeFileSync(`${dest}/${rel}`,png);arquivos.push(rel);}
  writeFileSync(`${dest}/${post.id}.json`,JSON.stringify({particao:"TREINO",estado:"previa_editorial_nao_conferida",ia_usd:0,origem:e.origem,post},null,2)+"\n");
  registros.push({nome:e.nome,post:post.id,modo:e.modo,origem:e.origem,origem_sha256:sha(readFileSync(e.origem)),post_antes_sha256:antes,post_depois_sha256:sha(JSON.stringify(post)),texto_alterado:alterou,template:post.template,arquivos,fotos:assets,sem_foto:slides.filter(i=>!fotos[`lamina:${i}`]),fidelidade:"Não reavaliada: prévia para revisão humana"});
  const notas=e.modo==="carrossel"?"Gancho editado conforme Bruno. Passos preservados em lâminas distintas; só há foto congelada para a capa, novas fotos não foram geradas.":e.modo==="cotidiano"?"Conselho/situação genérica, sem personagem, número ou ocorrência atribuídos. Caso ilustrativo do site não foi apresentado como real.":e.modo==="clareza"?"Pergunta com tensão explícita sobre preço; não depende de uma lista não explicada. Ainda precisa da avaliação do Bruno.":"Texto original preservado; ajuste de fonte e grifo no nome real da marca.";
  blocos.push(`<section><h2>${escaparBanca(e.nome)}</h2><p>${notas}</p>${arquivos.map((src,i)=>`<figure><img src="${src}" alt="${escaparBanca(e.nome)} · lâmina ${slides[i]+1}"><figcaption>Lâmina ${slides[i]+1}</figcaption></figure>`).join("")}</section>`);
 }
 writeFileSync(`${dest}/manifesto.json`,JSON.stringify({particao:"TREINO",ia_usd:0,rede:false,estado:"previa_editorial_nao_conferida",limites:["Revisão editorial local, não nova prova do motor gerativo.","Nenhum juiz pago; não herda aprovação de fidelidade dos originais.","Fotos e fontes congeladas; faltam fotos específicas das etapas @.","Dado 49 bilhões segue edição do Bruno sobre dado da amostra; fonte não reconferida nesta etapa."],registros},null,2)+"\n");
 writeFileSync(`${dest}/index.html`,`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisão Bruno · 2</title><style>body{font:16px system-ui;background:#f4f4f0;color:#222;margin:24px auto;max-width:960px;padding:0 16px}section{margin:48px 0}figure{margin:24px 0}img{width:100%;max-width:600px;height:auto}p{line-height:1.5}</style><h1>Revisão editorial · TREINO</h1><p>Prévia local com fontes e fotos congeladas. Novas frases são edições locais para sua avaliação, não geração validada do motor. IA US$ 0; sem publicação. Originais preservados.</p>${blocos.join("")}</html>`);
 console.log(`Revisão local: ${registros.length} peças, ${registros.reduce<number>((s,r)=>s+(r as {arquivos:string[]}).arquivos.length,0)} PNGs; IA US$0.`);
 }finally{globalThis.fetch=originalFetch;for(const [k,v]of Object.entries(env)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
