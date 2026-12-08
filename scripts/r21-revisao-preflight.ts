// Só GET seguro; nenhum descritor/IA. Congela os bytes disponíveis e os downloads rejeitados.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fetchLimited } from "@/lib/brand/fetch";
import { urlFotoDoSite } from "@/lib/brand/fotos-site";
import { verificarFoto } from "@/lib/brand/descritor-visual";
process.env.DECISOES_BRUNO_R20 = "1"; process.env.DECISOES_BRUNO_R21 = "1";
const raiz = path.resolve("data/qualidade/r21/automatico-revisao4");
const selecao = JSON.parse(readFileSync(path.join(raiz,"selecao-antes-geracao.json"),"utf8"));
const dir = path.join(raiz,"fotos-congeladas"); mkdirSync(dir, { recursive:true });
const arquivo = path.join(dir,"manifest.json");
const manifest: Record<string,{ arquivo?:string; sha256?:string; contentType?:string; erro?:string }> = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo,"utf8")) : {};
const buscar: typeof fetchLimited = async (url, opts) => {
 if (manifest[url]) { const r = manifest[url]; if (r.erro) throw Error(r.erro); const body = readFileSync(path.join(dir,r.arquivo!)); return { body, finalUrl:url, contentType:r.contentType! }; }
 try { const r = await fetchLimited(url,opts); const hash = createHash("sha256").update(r.body).digest("hex"); writeFileSync(path.join(dir,hash+".bin"),r.body); manifest[url] = { arquivo:hash+".bin",sha256:hash,contentType:r.contentType }; writeFileSync(arquivo,JSON.stringify(manifest,null,2)); return r; }
 catch(e) { manifest[url] = { erro:(e as Error).message }; writeFileSync(arquivo,JSON.stringify(manifest,null,2)); throw e; }
};
async function main() {
for (const empresa of selecao.empresas) {
 const arq = path.join(raiz,empresa.marca,"estado.json"); const e = JSON.parse(readFileSync(arq,"utf8"));
 e.brand.fotos_site = (await Promise.all(e.brand.fotos_site.map(async (f:any) => (await verificarFoto(f,buscar)).foto)));
 if (e.brand.logo) { const url = urlFotoDoSite(e.brand.logo,e.brand.url); if(url) try { await buscar(url,{ timeoutMs:5000,maxBytes:4_000_000 }); } catch {} }
 writeFileSync(arq,JSON.stringify(e,null,2)); writeFileSync(path.join(raiz,empresa.marca,"preflight-fotos.json"),JSON.stringify(e.brand.fotos_site,null,2));
 console.log(`${empresa.marca}: ${e.brand.fotos_site.filter((f:any)=>f.verificacao.disponivel).length}/12 downloads legíveis e com resolução de fundo`);
}

}
main().catch(e => { console.error(e.message); process.exitCode=1; });
