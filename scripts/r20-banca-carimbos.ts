/** Verificação offline dos carimbos e número físico de artes da banca congelada. */
import {readFileSync,existsSync,writeFileSync} from "node:fs";
import {motivoDoBloqueioFiel,hashDoPostFiel} from "../src/lib/qualidade/fidelidade-bloqueante";
import {totalDeImagens} from "../src/lib/render/templates";
process.env.FIDELIDADE_BLOQUEANTE="1";
const registros: unknown[]=[];
for(const marca of ["mocoto","mocoto-radar","recallo","tecer-papel"]){
const dir="data/qualidade/r20/banca-09-10/";
const arq=marca.startsWith("mocoto")?dir+marca+"/estado.json":dir+"coordenacao/"+marca+"/B.json";
if(!existsSync(arq))continue;
const e=JSON.parse(readFileSync(arq,"utf8"));
for(const p of e.analise?.posts??[]){registros.push({marca,id:p.id,estado:p.fidelidade_publicacao?.estado,hashValido:p.fidelidade_publicacao?.texto_hash===hashDoPostFiel(p),bloqueio:motivoDoBloqueioFiel(p),artes:totalDeImagens(p.template,p),render:e.render?.[p.id]?.length});}
}

writeFileSync("data/qualidade/r20/banca-09-10/coordenacao/carimbos.json",JSON.stringify(registros,null,2)+"\n");
console.log(JSON.stringify(registros,null,2));
