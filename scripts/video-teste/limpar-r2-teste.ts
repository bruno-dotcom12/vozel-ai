// Apaga do R2 o que os scripts de teste deixaram em videos/teste/ e teste/ (nunca toca em videos/<workspace real>/).
import { credenciaisR2, createR2, urlPreAssinada } from "../../src/lib/video/r2";

async function main() {
  const cred = credenciaisR2();
  if (!cred) throw new Error("Faltam R2_* no ambiente.");
  const r2 = createR2(cred);
  const host = `${cred.accountId}.r2.cloudflarestorage.com`;
  let total = 0;
  for (const prefixo of ["videos/teste/", "teste/"]) {
    const url = urlPreAssinada({ metodo: "GET", host, caminho: `/${cred.bucket}`, query: { "list-type": "2", prefix: prefixo }, segundos: 60,
      accessKeyId: cred.accessKeyId, secretAccessKey: cred.secretAccessKey, agora: new Date() });
    const xml = await (await fetch(url)).text();
    const chaves = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
    for (const k of chaves) { await r2.apagar(k); total++; }
  }
  console.log(`Apagados ${total} arquivos de teste.`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
