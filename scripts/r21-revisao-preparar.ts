// Sem IA e sem rede. Reextrai inventário exclusivamente do HTML congelado da primeira leitura.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { extrairFotosDoSite, reunirFotosDoSite } from "@/lib/brand/fotos-site";
import type { BrandProfile } from "@/lib/types";
process.env.DECISOES_BRUNO_R20 = "1"; process.env.DECISOES_BRUNO_R21 = "1";
const anterior = path.resolve("data/qualidade/r21/automatico"), novo = path.resolve("data/qualidade/r21/automatico-revisao4");
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
mkdirSync(novo, { recursive: true });
for (const f of ["aprovacao.json", "selecao-antes-geracao.json"]) copyFileSync(path.join(anterior,f), path.join(novo,f));
const ledger = readFileSync(path.join(anterior,"gasto.json"));
if (!existsSync(path.join(novo,"ledger-inicial.json"))) writeFileSync(path.join(novo,"ledger-inicial.json"), ledger);
const selecao = JSON.parse(readFileSync(path.join(anterior,"selecao-antes-geracao.json"),"utf8"));
const registros: unknown[] = [];
for (const empresa of selecao.empresas) {
 const dir = path.join(novo, empresa.marca); mkdirSync(dir, { recursive: true });
 if (existsSync(path.join(dir,"estado.json")) && (!process.argv.includes("--refazer-preflight") || JSON.parse(readFileSync(path.join(dir,"estado.json"),"utf8")).analise)) throw Error(`Estado existente: ${empresa.marca}; não sobrescrever geração`);
 const bytes = readFileSync(path.join(anterior,empresa.marca,"estado.json"));
 const antigo = JSON.parse(bytes.toString()); const brand: BrandProfile = antigo.brand;
 const paginas: { url: string; sha256: string; arquivo: string }[] = [];
 const fotos = [];
 for (const f of readdirSync(path.join(anterior,"leituras")).filter(f => f.endsWith(".json"))) {
  const r = JSON.parse(readFileSync(path.join(anterior,"leituras",f),"utf8"));
  if (r.status !== 200 || !/html/i.test(r.tipo) || new URL(r.url).hostname.replace(/^www\./,"") !== new URL(empresa.site).hostname.replace(/^www\./,"")) continue;
  const b = readFileSync(path.join(anterior,"leituras",r.arquivo)); if (hash(b) !== r.sha256) throw Error("Hash da leitura congelada divergiu");
  fotos.push(extrairFotosDoSite(b.toString(), r.url)); paginas.push({ url:r.url, sha256:r.sha256, arquivo:r.arquivo });
 }
 if (!paginas.length) throw Error(`Sem HTML congelado ${empresa.marca}`);
 const atual = { ...brand, fotos_site: reunirFotosDoSite(...fotos) };
 const estado = { marca: empresa.marca, origem: antigo.origem, posts_pedidos: 2, ambiente: antigo.ambiente, brand: atual, preferencias: antigo.preferencias, sugestoes: antigo.sugestoes };
 writeFileSync(path.join(dir,"estado.json"), JSON.stringify(estado,null,2));
 for (const f of ["entrada.json", "preferencias.json", "interpretacao.json", "pesquisa.json"]) if (existsSync(path.join(anterior,empresa.marca,f))) copyFileSync(path.join(anterior,empresa.marca,f), path.join(dir,f));
 writeFileSync(path.join(dir,"brand.json"),JSON.stringify(atual,null,2));
 const congelado = { particao:"TREINO", origem_estado_sha256:hash(bytes), leitura:"Reutilização exata do texto e onboarding; inventário reextraído dos mesmos bytes HTML", paginas, brand_original_sha256:hash(readFileSync(path.join(anterior,empresa.marca,"brand.json"))), preferencias_sha256:hash(readFileSync(path.join(dir,"preferencias.json"))), estado_inicial_sha256:hash(Buffer.from(JSON.stringify(estado,null,2))), fotos_reextraidas:atual.fotos_site };
 writeFileSync(path.join(dir,"inputs-congelados.json"), JSON.stringify(congelado,null,2)); registros.push({ marca:empresa.marca, paginas:paginas.length, fotos:atual.fotos_site.length });
}
writeFileSync(path.join(novo,"preparacao.json"),JSON.stringify({ registros, ledger_inicial_sha256:hash(ledger), gasto_inicial_comprometido:5.04104245, freio:9.5, chamadas_pagas:0, rede:false },null,2));
console.log(JSON.stringify(registros));
