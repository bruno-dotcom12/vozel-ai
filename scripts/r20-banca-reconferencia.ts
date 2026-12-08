/** Reconfere os B congelados após mudar o contrato visual; não reescreve texto. */
import {openSync,closeSync,writeFileSync,unlinkSync,existsSync} from "node:fs";
import path from "node:path";
import type {Analise} from "@/lib/types";
import {PASTA_BANCA,TETO_BANCA,ambienteBanca,carregarAmbienteBanca,sha} from "./r20-banca-09-10";
import {Orcamento,ler,gravar} from "./r20-amostra-orcamento";
async function main(){
if(!process.argv.includes("--gerar")||!process.argv.includes("--liberado"))throw Error("Reconferência paga exige --gerar --liberado");
const trava=path.join(PASTA_BANCA,".execucao.lock"),fd=openSync(trava,"wx",0o600);writeFileSync(fd,String(process.pid));closeSync(fd);
const livro=new Orcamento(PASTA_BANCA,0,TETO_BANCA);
try{
carregarAmbienteBanca();Object.assign(process.env,ambienteBanca("B"));livro.instalar(true);
const {provedorConfigurado}=await import("@/lib/llm");
const {conferirFidelidadeFinal}=await import("@/lib/qualidade/fidelidade-final-servidor");
const {hashDoPostFiel,hashDasFontesFieis}=await import("@/lib/qualidade/fidelidade-bloqueante");
const llm=provedorConfigurado("posts");if(!llm)throw Error("Provedor ausente");
for(const marca of ["recallo","tecer-papel"]){
const dir=path.join(PASTA_BANCA,"coordenacao",marca),arquivo=path.join(dir,"B.json");
const b=ler<{analise:Analise;custo_novo_usd:number}>(arquivo),fontes=ler<NonNullable<Analise["fontes_fidelidade"]>>(path.join(dir,"fontes.json"));
const backup=path.join(dir,"B-antes-contrato-visual.json");if(!existsSync(backup))gravar(backup,b);
for(let i=0;i<b.analise.posts.length;i++){
const p=b.analise.posts[i],chave=sha(hashDoPostFiel(p)+hashDasFontesFieis(fontes.textos)),cache=path.join(dir,p.id+"-conferencia-visual-"+chave.slice(0,12)+".json");
let resultado:Analise;
if(existsSync(cache))resultado=ler<Analise>(cache);
else{resultado=await livro.etapa(marca,"conferencia-visual:"+p.id,()=>conferirFidelidadeFinal({...b.analise,posts:[{...p,fidelidade_publicacao:undefined}]},{fontes,llm,consertar:false,prazoMs:240_000}));gravar(cache,resultado);}
b.analise.posts[i]=resultado.posts[0];
console.log(marca+"/"+p.id+": "+resultado.posts[0].fidelidade_publicacao?.estado+"; "+resultado.posts[0].fidelidade_publicacao?.motivos.length+" motivo(s)");
}
gravaB();function gravaB(){gravar(arquivo,{...b,custo_novo_usd:livro.custo(marca)});}
}
}finally{await livro.aguardar();livro.restaurar();unlinkSync(trava);console.log("Comprometido US$ "+livro.total().toFixed(6));}
}
main().catch(e=>{console.error(e instanceof Error?e.message:"erro");process.exitCode=1;});
