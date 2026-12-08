// Somente GET SELECT e GET de objetos já existentes. Nenhuma IA, Meta, RPC ou escrita remota.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const destino = resolve('data/qualidade/r20/calibracao-modelos-duraveis');
const envFile = process.env.R20_ENV_FILE || '/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local';
const env = {};
for (const linha of readFileSync(envFile, 'utf8').split('\n')) {
  const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const origin = env.NEXT_PUBLIC_SUPABASE_URL;
const chave = env.SUPABASE_SERVICE_ROLE_KEY;
if (!origin || !chave) throw new Error('Credenciais ausentes; nenhum segredo é registrado.');
const seed = 'r20-duraveis-calibracao-2026-10-10';
const hash = (s) => createHash('sha256').update(s).digest('hex');
const consultas = [];
const headers = { apikey: chave, Authorization: `Bearer ${chave}` };
const aCols = 'status,formato,texto_gancho,serve_de_modelo,versao,por_que,motivo_nao_modelo,depende_de,tipo_conteudo,gatilho_salvar,gatilho_compartilhar,estrutura,receita,dna_visual,midia,miniatura,custo_usd';
const cols = `id,nicho,usuario,media_type,media_product_type,legenda,permalink,publicado_em,curtidas,comentarios,visualizacoes,multiplo,viral,seguidores_na_leitura,nicho_analises(${aCols})`;
async function selecionar(filtros, max = 10000) {
  const rows = [];
  for (let offset = 0; offset < max; offset += 500) {
    const query = new URLSearchParams({ select: cols, fonte: 'eq.meta-business-discovery', order: 'id.asc', limit: '500', offset: String(offset), ...filtros });
    const r = await fetch(`${origin}/rest/v1/nicho_posts?${query}`, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`SELECT nicho_posts HTTP ${r.status}`);
    const page = await r.json();
    consultas.push({ tabela: 'nicho_posts', query: query.toString(), linhas: page.length, sha256: hash(JSON.stringify(page)), consultado_em: new Date().toISOString() });
    rows.push(...page);
    if (page.length < 500) return rows;
  }
  throw new Error('Teto de SELECT atingido; aumentar conscientemente, sem truncamento silencioso.');
}
const analise = (p) => Array.isArray(p.nicho_analises) ? p.nicho_analises[0] : p.nicho_analises;
const formato = (p) => analise(p)?.formato || (p.media_type === 'CAROUSEL_ALBUM' ? 'carrossel' : p.media_type === 'VIDEO' ? 'video' : 'imagem-unica');
const virais = await selecionar({ viral: 'eq.true' });
const medianos = await selecionar({ viral: 'eq.false', multiplo: 'gte.0.7', and: '(multiplo.lte.1.3)' });
const elegiveis = virais.filter(p => analise(p)?.status === 'ok' && analise(p)?.versao >= 7 && typeof analise(p)?.serve_de_modelo === 'boolean');
const embaralhar = (rows, prefix = '') => [...rows].sort((a,b) => hash(seed + prefix + a.id).localeCompare(hash(seed + prefix + b.id)));
// Rodízio por nicho/formato/perfil: diversidade determinística, sem escolher casos pelo resultado do filtro novo.
function escolher(rows, n) {
  const buckets = new Map();
  for (const p of embaralhar(rows)) {
    const k = `${p.nicho}/${formato(p)}/${p.usuario}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(p);
  }
  const grupos = [...buckets.values()]; const out = [];
  while (out.length < n && grupos.some(g => g.length)) for (const g of grupos) { if (g.length && out.length < n) out.push(g.shift()); }
  return out;
}
const aceitos = escolher(elegiveis.filter(p => analise(p).serve_de_modelo), 20);
const recusados = escolher(elegiveis.filter(p => !analise(p).serve_de_modelo), 20);
const escolhidos = embaralhar([...aceitos, ...recusados], 'ordem-revisao');
console.log(JSON.stringify({ etapa:'SELECT concluído', virais:virais.length, medianos:medianos.length, elegiveis:elegiveis.length, aceitos_antigos:aceitos.length, recusados_antigos:recusados.length }));
mkdirSync(`${destino}/midia`, { recursive: true });
mkdirSync(`${destino}/coordenacao`, { recursive: true });
const downloads = new Map(); const falhasMidia = []; let bytes = 0;
async function objeto(path) {
  if (!path || typeof path !== 'string' || !/^[a-z0-9-]+\/[A-Za-z0-9_./-]+\.(webp|png|jpg|jpeg)$/.test(path) || path.includes('..')) return null;
  if (downloads.has(path)) return downloads.get(path);
  const nome = `midia/${hash(path).slice(0,20)}.${path.split('.').pop()}`;
  const r = await fetch(`${origin}/storage/v1/object/authenticated/radar/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!r.ok) { falhasMidia.push({ caminho: path, status: r.status }); downloads.set(path, null); return null; }
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > 524288 || !/^image\//.test(r.headers.get('content-type') || '')) { falhasMidia.push({ caminho: path, motivo: 'fora do limite/tipo' }); downloads.set(path, null); return null; }
  bytes += b.length; writeFileSync(`${destino}/${nome}`, b); downloads.set(path, nome); return nome;
}
async function item(p, principal = false) {
  const a = analise(p); const pendencias = [];
  const miniatura = await objeto(a?.miniatura);
  if (!miniatura) pendencias.push('Miniatura guardada indisponível; nenhuma chamada à Meta.');
  const guardadas = (a?.midia?.laminas || []).slice(0,20);
  // Candidatos: capa guardada + miniatura; todas as outras lâminas ficam referenciadas para reanálise futura.
  const laminas = [];
  if (principal && guardadas[0]) { const local = await objeto(guardadas[0]); if (local) laminas.push(local); }
  if (!a?.formato) pendencias.push('Formato inferido por media_type; comparabilidade não confirmada por análise.');
  if (!guardadas.length) pendencias.push('Mídia integral não guardada; reanálise visual integral pendente.');
  return { id: p.id, nicho: p.nicho, perfil_publico: p.usuario, formato: formato(p), formato_confirmado: !!a?.formato,
    gancho: a?.texto_gancho || null, legenda: p.legenda || '', miniatura, laminas,
    midia_guardada_caminhos: guardadas, publicado_em: p.publicado_em, permalink: p.permalink,
    metricas: { curtidas: p.curtidas, comentarios: p.comentarios, visualizacoes: p.visualizacoes, multiplo: p.multiplo, seguidores_na_leitura: p.seguidores_na_leitura, viral: p.viral, salvamentos: null },
    receita: a?.receita || null, dna_visual: a?.dna_visual || null,
    analise_anterior: a ? { status: a.status, versao: a.versao, por_que: a.por_que, gatilho_salvar: a.gatilho_salvar, gatilho_compartilhar: a.gatilho_compartilhar, custo_usd_acumulado: a.custo_usd } : null,
    criterios: null, pendencias };
}
const itens = [], rotulos = [];
for (let i=0; i<escolhidos.length; i++) {
  const p = escolhidos[i]; const base = await item(p,true); const t = Date.parse(p.publicado_em);
  const comparavel = q => q.id !== p.id && q.usuario !== p.usuario && q.nicho === p.nicho && formato(q) === formato(p) && Number.isFinite(t) && Math.abs(Date.parse(q.publicado_em)-t) <= 45*86400000;
  const refsV = escolher(virais.filter(comparavel),2), refsM = escolher(medianos.filter(comparavel),2);
  base.review_id = `R${String(i+1).padStart(2,'0')}`;
  base.comparadores = [];
  for (const q of [...refsV,...refsM]) base.comparadores.push({ ...(await item(q)), papel: q.viral ? 'viral' : 'mediano' });
  if (refsV.length<2 || refsM.length<2) base.pendencias.push(`Baseline incompleto: ${refsV.length}/2 virais e ${refsM.length}/2 medianos comparáveis em ±45 dias, perfis diferentes.`);
  itens.push(base); rotulos.push({ id:p.id, review_id:base.review_id, serve_de_modelo_anterior:analise(p).serve_de_modelo, motivo_nao_modelo:analise(p).motivo_nao_modelo, depende_de:analise(p).depende_de });
}
const manifest = { versao:1, consultado_em:new Date().toISOString(), metodo:'GET Data API SELECT + GET objetos existentes em Storage; nenhuma IA/Meta/RPC/escrita remota', seed,
  contagens: { virais_lidos:virais.length, medianos_lidos:medianos.length, elegiveis_analise_ok_v7:elegiveis.length, aceitos_antigos:aceitos.length, recusados_antigos:recusados.length, itens:itens.length, comparadores:itens.reduce((n,p)=>n+p.comparadores.length,0), baselines_completos:itens.filter(p=>p.comparadores.length===4).length, baselines_visuais_completos:itens.filter(p=>p.comparadores.length===4&&p.comparadores.every(q=>q.miniatura)).length, candidatos_com_miniatura:itens.filter(p=>p.miniatura).length, candidatos_com_midia_integral_referenciada:itens.filter(p=>p.midia_guardada_caminhos.length).length, comparadores_medianos_com_miniatura:itens.flatMap(p=>p.comparadores).filter(q=>q.papel==='mediano'&&q.miniatura).length, objetos_locais:[...downloads.values()].filter(Boolean).length, bytes_baixados:bytes },
  novos_criterios:'Não reanalisados: notas e motivos novos pendentes. Rótulos antigos não equivalem a aprovação pelo novo filtro.', custo_ia_usd:0, itens };
writeFileSync(`${destino}/manifest.json`,JSON.stringify(manifest,null,2)+'\n');
writeFileSync(`${destino}/coordenacao/rotulos-antigos.json`,JSON.stringify({ finalidade:'Estratificação antiga, não decisão do filtro novo nem gabarito humano.',rotulos },null,2)+'\n');
writeFileSync(`${destino}/proveniencia.json`,JSON.stringify({ consultado_em:manifest.consultado_em, seed, consultas, manifest_sha256:hash(readFileSync(`${destino}/manifest.json`)), falhas_midia:falhasMidia, restricoes:'Credenciais só em memória; sem URLs assinadas; mídias de perfis públicos no acervo.', custo_ia_usd:0 },null,2)+'\n');
console.log(JSON.stringify(manifest.contagens));
