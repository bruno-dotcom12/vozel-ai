import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
async function main() {
  const marca = process.argv[2];
  if (!marca || !/^[a-z0-9-]+$/.test(marca)) throw Error('Informe slug seguro da marca');
  const base = path.resolve('data/qualidade/r20/banca-09-10');
  const fonte = path.join(base, marca);
  const pref = JSON.parse(readFileSync(path.join(fonte, 'preferencias.json'), 'utf8'));
  const brand = JSON.parse(readFileSync(path.join(fonte, 'brand.json'), 'utf8'));
  for (const linha of readFileSync(path.resolve('../social.Ai-1/.env.local'), 'utf8').split('\n')) {
    const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  process.env.CUSTOS_IA_DESLIGADO = '1';
  process.env.ALTERNANCIA = '1';
  Object.assign(process.env, { NODE_ENV: 'production' });
  const origin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  const realFetch = globalThis.fetch;
  const requests: {method:string; pathname:string; query:string; status:number}[] = [];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== origin || !['GET','HEAD'].includes(request.method) || url.pathname.includes('/rpc/')) throw Error('Rede fora de SELECT bloqueada');
    const result = await realFetch(request);
    requests.push({method:request.method, pathname:url.pathname, query:url.search, status:result.status});
    return result;
  };
  const { buscarVirais } = await import('../src/lib/radar/consultas');
  const { viraisParaOLote, perfilDaMarca } = await import('../src/lib/radar/origem');
  const nicho = pref.contexto_empresa?.entendimento?.nicho;
  if (!nicho) throw Error('Nicho automático não salvo');
  const agora = Date.now();
  const consultas: {filtro:unknown; do_radar:number; quantidade:number}[] = [];
  const snapshots: {filtro:unknown; virais:unknown[]}[] = [];
  const lote = await viraisParaOLote(nicho, {
    agora,
    perfil:perfilDaMarca(brand, pref),
    embeddador:null,
    buscar:async filtro => {
      const r = await buscarVirais(filtro, { agora, enxuto:true });
      consultas.push({filtro, do_radar:r.do_radar, quantidade:r.virais.length});
      snapshots.push({filtro, virais:r.virais});
      return r.virais;
    }
  });
  const dir = path.join(base, 'coordenacao', `${marca}-radar`);
  mkdirSync(dir, {recursive:true});
  const serialized = JSON.stringify({nicho, consultas:snapshots, lote}, null, 2)+'\n';
  writeFileSync(path.join(dir, 'snapshot.json'), serialized);
  const meta = {coletado_em:new Date().toISOString(), metodo:'Funções do produto buscarVirais + viraisParaOLote, fetch restrito a GET/HEAD Supabase sem RPC', origem_nicho:'preferencias.contexto_empresa.entendimento.nicho automático previamente salvo', nicho, consultas, funil:lote.funil, posts:lote.posts.length, videos:lote.videos.length, posts_do_nicho:lote.posts.filter(x=>!x.emprestado).length, posts_emprestados:lote.posts.filter(x=>x.emprestado).length, posts_com_dna:lote.posts.filter(x=>x.dna).length, embeddings:'Desligados nesta leitura de custo zero; reserva léxica do produto e empréstimo por forma ALTERNANCIA=1', ia_usd:0, escrita_banco:0, requests, snapshot_sha256:createHash('sha256').update(serialized).digest('hex')};
  writeFileSync(path.join(dir, 'proveniencia.json'), JSON.stringify(meta, null, 2)+'\n');
  console.log(JSON.stringify({nicho, consultas, funil:lote.funil, posts:meta.posts, videos:meta.videos, posts_do_nicho:meta.posts_do_nicho, posts_emprestados:meta.posts_emprestados, posts_com_dna:meta.posts_com_dna, requests:requests.map(r=>({method:r.method,pathname:r.pathname,status:r.status})), pasta:path.relative(process.cwd(),dir)}));
}
main().catch(e=>{console.error(e instanceof Error ? e.message.slice(0,150) : 'Falha'); process.exitCode=1;});
