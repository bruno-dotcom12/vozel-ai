/** Apenas conserto + reconferência dos B existentes; não repete escrita/onboarding/estrategista. */
import { existsSync, readFileSync, writeFileSync, openSync, closeSync, unlinkSync } from "node:fs";
import path from "node:path";
import type { Analise, PostGerado } from "@/lib/types";
import { PASTA_BANCA, TETO_BANCA, ambienteBanca, carregarAmbienteBanca, sha } from "./r20-banca-09-10";
import { Orcamento, gravar, ler } from "./r20-amostra-orcamento";
async function main() {
 if (!process.argv.includes("--gerar") || !process.argv.includes("--liberado")) throw Error("Conserto pago exige --gerar --liberado");
 const marca="recallo",dir=path.join(PASTA_BANCA,"coordenacao",marca),trava=path.join(PASTA_BANCA,".execucao.lock");
 const fd=openSync(trava,"wx",0o600);writeFileSync(fd,String(process.pid));closeSync(fd);
 const livro=new Orcamento(PASTA_BANCA,0,TETO_BANCA);
 try {
  carregarAmbienteBanca();Object.assign(process.env,ambienteBanca("B"));livro.instalar(true);
  const {provedorConfigurado}=await import("@/lib/llm");
  const {consertarFidelidadeDoPost,conferirFidelidadeFinal}=await import("@/lib/qualidade/fidelidade-final-servidor");
  const {REGRA_NATUREZA,REGRA_CONSELHO_FIEL}=await import("@/lib/brand/natureza-fonte");
  const {SISTEMA_FIDELIDADE}=await import("@/lib/qualidade/fidelidade-juiz");
  const politica=sha(SISTEMA_FIDELIDADE+REGRA_NATUREZA+REGRA_CONSELHO_FIEL);
  const {motivoDoBloqueioFiel}=await import("@/lib/qualidade/fidelidade-bloqueante");
  const llm=provedorConfigurado("posts");if(!llm)throw Error("Escritor ausente");
  const original=ler<{analise:Analise}>(path.join(dir,"A.json")).analise;
  const braco=ler<{analise:Analise}>(path.join(dir,"B.json"));
  const fontes=ler<NonNullable<Analise["fontes_fidelidade"]>>(path.join(dir,"fontes.json"));
  const auditoria=ler<{post_id:string;motivo_portao:string;classificacao:string}[]>(path.join(dir,"auditoria-achados.json"));
  if(!existsSync(path.join(dir,"B-tentativa-1.json"))) gravar(path.join(dir,"B-tentativa-1.json"),braco);
  const posts:PostGerado[]=[];
  for(const post of braco.analise.posts){
   const arquivo=path.join(dir,`${post.id}-conserto-2.json`);
   if(existsSync(arquivo)){const salvo=ler<{post:PostGerado;politica_sha256?:string}>(arquivo);if(salvo.politica_sha256===politica){posts.push(salvo.post);continue;}
    const arquivoAnterior=arquivo.replace(".json","-politica-anterior.json");if(!existsSync(arquivoAnterior))writeFileSync(arquivoAnterior,readFileSync(arquivo));
   }
   const r={verificacao:"concluida" as const,portao:(post.avaliacao?.portao??[]).filter(x=>x.regra==="fidelidade" && !auditoria.some(a=>a.post_id===post.id && a.motivo_portao===x.motivo && a.classificacao==="falso_positivo")).map(x=>({...x,regra:"fidelidade" as const})),achados:[],critica:"Achados reais da conferência anterior, após auditoria local; avaliação do Bruno pendente.",dolares:0};
   const fontePost=original.posts.find(x=>x.id===post.id)!;
   const preservarFotos=(p:PostGerado)=>{
    if(p.slides.length!==fontePost.slides.length)throw Error("Conserto mudou quantidade de fotos/lâminas congeladas");
    return {...p,slides:p.slides.map((s,i)=>{const{cena:_c,...sem}=s;void _c;return{...sem,...(fontePost.slides[i].cena?{cena:fontePost.slides[i].cena}:{})};})};
   };
   const escritorArquivo=path.join(dir,`${post.id}-conserto-texto-2.json`);
   let candidato=existsSync(escritorArquivo)?ler<PostGerado>(escritorArquivo):null;
   if(!candidato){
    candidato=await livro.etapa(marca,`conserto-2:${post.id}`,()=>consertarFidelidadeDoPost(post,r,fontes.textos,llm,{prazoMs:240_000,sinal:AbortSignal.timeout(240_000),acabar:preservarFotos}));
    if(!candidato)throw Error("Conserto recusado; manter saída bloqueada e reserva");
    gravar(escritorArquivo,candidato);
   }
   const final=await livro.etapa(marca,`reconferencia-2:${post.id}`,()=>conferirFidelidadeFinal({...braco.analise,posts:[candidato!]},{fontes,llm,consertar:false,prazoMs:240_000}));
   const tratado=final.posts[0];
   gravar(arquivo,{post:tratado,politica_sha256:politica,achados_anteriores_reais:r.portao,estado:tratado.fidelidade_publicacao?.estado,motivo:motivoDoBloqueioFiel(tratado),conserto_usd:livro.custo(marca,`conserto-2:${post.id}`),reconferencia_usd:livro.custo(marca,`reconferencia-2:${post.id}`)});posts.push(tratado);
   console.log(`${post.id}: ${tratado.fidelidade_publicacao?.estado}; ${tratado.fidelidade_publicacao?.motivos.length??0} motivo(s); ledger US$ ${livro.total().toFixed(4)}`);
  }
  gravar(path.join(dir,"B.json"),{...braco,analise:{...braco.analise,posts},custo_novo_usd:livro.custo(marca),tentativa:2,observacao:"Escrita B única preservada na tentativa 1; apenas conserto/reconferência na tentativa 2. Achados de tutorial auditados separadamente."});
 }finally{await livro.aguardar();livro.restaurar();unlinkSync(trava);console.log(`Total comprometido US$ ${livro.total().toFixed(4)}`);}
}
main().catch(e=>{console.error(e instanceof Error?e.message:"erro");process.exitCode=1;});
