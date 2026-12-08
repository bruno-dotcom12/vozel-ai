// Preparado para execução explícita pelo coordenador, após P0 e banca. Não roda com o comando sem --executar.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
const args = process.argv.slice(2);
const opt = (nome, padrao) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : padrao; };
const root = path.resolve(opt('--repo', process.cwd()));
const out = path.resolve(opt('--saida', 'data/qualidade/r20/latencia-real'));
const port = Number(opt('--porta', '3000'));
const plano = {
  antes: 'fd0781fa^', depois: 'fd0781fa', aquecimento_por_braco: 2, chamadas_quentes_por_braco: 5,
  workload: 'Recallo brand e preferências congeladas na amostra R20, quantidade padrão',
  rede: 'SELECT Supabase + metricas_do_nicho SELECT via POST + assinatura de leitura de miniaturas; sem Meta/modelos/escrita',
  isolamento: 'dois worktrees descartáveis, um next dev --webpack por vez, mesmos env e dependências',
};
if (!args.includes('--executar')) {
  console.log(JSON.stringify({ preparado: true, executado: false, plano }, null, 2));
  process.exit(0);
}
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Porta inválida');
const server = net.createServer();
await new Promise((resolve, reject) => server.once('error', () => reject(new Error('Porta ocupada; não iniciar outro next dev'))).listen(port, '127.0.0.1', resolve));
await new Promise(resolve => server.close(resolve));
const require = createRequire(path.join(root, 'package.json'));
// Ambiente carregado só em memória; não é copiado para arquivo/worktree/relatório.
require('@next/env').loadEnvConfig(root, true, { info() {}, error() {} });
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Banco real não configurado; medição não pode ser substituída por fallback');
const base = path.join(root, 'data/qualidade/r20/amostra/recallo');
const brand = JSON.parse(fs.readFileSync(path.join(base, 'brand.json'), 'utf8'));
const preferencias = JSON.parse(fs.readFileSync(path.join(base, 'preferencias.json'), 'utf8'));
const body = JSON.stringify({ brand, preferencias });
const hash = texto => crypto.createHash('sha256').update(texto).digest('hex');
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const antes = git('rev-parse', plano.antes), depois = git('rev-parse', plano.depois);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'r20-mockups-bench-'));
fs.mkdirSync(out, { recursive: true });
const marker = path.join(temp, 'chamada.json');
const guard = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'r20-mockups-bench-guard.cjs');
const redes = path.join(out, 'leituras.jsonl');
if (fs.existsSync(redes)) throw new Error('Destino já contém medição; use saída nova, sem sobrescrever');
fs.writeFileSync(redes, '');
let ativo = null;
const worktrees = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function canonico(v) {
  if (Array.isArray(v)) return v.map(canonico);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonico(v[k])]));
  if (typeof v === 'string' && v.includes('/storage/v1/object/sign/')) { const u = new URL(v); u.search = ''; return u.href; }
  return v;
}
async function chamada(braco, n, aquecer) {
  const id = `${braco}-${aquecer ? 'aquecer' : 'quente'}-${n}`;
  fs.writeFileSync(marker, JSON.stringify({ chamada: id }));
  const inicio = performance.now();
  const resposta = await fetch(`http://localhost:${port}/api/mockups`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(120000) });
  const texto = await resposta.text(), ms = performance.now() - inicio;
  if (resposta.status !== 200) throw new Error(`Resposta não válida em ${id}: HTTP ${resposta.status}`);
  const dados = JSON.parse(texto);
  if (!Array.isArray(dados.mockups) || !dados.mockups.length) throw new Error(`Sem mockups em ${id}`);
  const eventos = fs.readFileSync(redes, 'utf8').trim().split('\n').filter(Boolean).map(s => JSON.parse(s)).filter(e => e.chamada === id);
  if (eventos.some(e => e.bloqueada || e.erro || e.status >= 400)) throw new Error(`Leitura falhou ou foi bloqueada em ${id}; não reportar fallback como ganho`);
  if (!eventos.some(e => e.operacao?.startsWith('select:nicho_posts'))) throw new Error(`Sem leitura real do radar em ${id}`);
  return { id, braco, aquecimento: aquecer, ms, status: resposta.status, bytes: Buffer.byteLength(texto), mockups: dados.mockups.length, hash_resposta_canonica: hash(JSON.stringify(canonico(dados))), leituras: eventos.length, provas: dados.mockups.reduce((a, m) => { const o = m.prova?.origem ?? 'sem'; a[o] = (a[o] ?? 0) + 1; return a; }, {}) };
}
async function parar() {
  if (!ativo) return;
  const p = ativo; ativo = null;
  try { process.kill(-p.pid, 'SIGTERM'); } catch {}
  for (let i = 0; i < 30 && p.exitCode === null; i++) await sleep(100);
  if (p.exitCode === null) { try { process.kill(-p.pid, 'SIGKILL'); } catch {} }
}
const resultados = [];
try {
  for (const [braco, ref] of [['antes', antes], ['depois', depois]]) {
    const dir = path.join(temp, braco);
    git('worktree', 'add', '--detach', dir, ref); worktrees.push(dir);
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
    const env = { ...process.env, MOLDES_VAZIOS: '0', FONTE_NATUREZA: '0', FIDELIDADE_BLOQUEANTE: '0', PRIMARIA_NA_ARTE: '0', NEXT_TELEMETRY_DISABLED: '1', R20_BENCH_MARKER: marker, R20_BENCH_REDE: redes, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require ${guard}`.trim() };
    // A partida do segundo servidor não pertence à última chamada do primeiro.
    fs.writeFileSync(marker, JSON.stringify({ chamada: `inicio-${braco}` }));
    // stderr/stdout do servidor não são persistidos: podem conter URLs/erros de provedor.
    ativo = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'dev', '--webpack', '--port', String(port), '--hostname', 'localhost'], { cwd: dir, env, stdio: 'ignore', detached: true });
    let pronto = false;
    for (let i = 0; i < 120; i++) {
      if (ativo.exitCode !== null) throw new Error('Servidor encerrou antes de ficar pronto');
      try { const r = await fetch(`http://localhost:${port}/api/mockups`, { method: 'OPTIONS', signal: AbortSignal.timeout(2000) }); pronto = r.status < 500; if (pronto) break; } catch {}
      await sleep(500);
    }
    if (!pronto) throw new Error('Servidor não ficou pronto');
    for (let n = 1; n <= 2; n++) resultados.push(await chamada(braco, n, true));
    for (let n = 1; n <= 5; n++) resultados.push(await chamada(braco, n, false));
    await parar();
    const tardios = fs.readFileSync(redes, 'utf8').trim().split('\n').filter(Boolean).map(s => JSON.parse(s)).filter(e => e.chamada?.startsWith(`${braco}-`));
    if (tardios.some(e => e.bloqueada || e.erro || e.status >= 400)) throw new Error(`Leitura tardia falhou em ${braco}; medição invalidada`);
    fs.writeFileSync(path.join(out, `${braco}.json`), JSON.stringify({ commit: ref, chamadas: resultados.filter(r => r.braco === braco) }, null, 2));
  }
  const resumo = {};
  for (const braco of ['antes', 'depois']) {
    const tempos = resultados.filter(r => r.braco === braco && !r.aquecimento).map(r => r.ms).sort((a, b) => a - b);
    resumo[braco] = { n: tempos.length, mediana_ms: tempos[2], media_ms: tempos.reduce((a,b)=>a+b,0)/tempos.length, minimo_ms: tempos[0], maximo_ms: tempos[4] };
  }
  const hashes = [...new Set(resultados.filter(r => !r.aquecimento).map(r => r.hash_resposta_canonica))];
  fs.writeFileSync(path.join(out, 'resultado.json'), JSON.stringify({ plano, commits: { antes, depois }, ia_usd: 0, hash_entrada: hash(body), equivalencia_payload: hashes.length === 1, hashes_resposta: hashes, ganho_mediana_pct: 100 * (1 - resumo.depois.mediana_ms / resumo.antes.mediana_ms), resumo, chamadas: resultados }, null, 2));
  console.log(JSON.stringify({ concluido: true, equivalencia_payload: hashes.length === 1, resumo, saida: out }));
} catch (e) {
  fs.writeFileSync(path.join(out, 'incompleto.json'), JSON.stringify({ erro: e instanceof Error ? e.message : 'Erro', chamadas: resultados, commits: { antes, depois }, ia_usd: 0 }, null, 2));
  throw e;
} finally {
  await parar();
  for (const dir of worktrees) { try { git('worktree', 'remove', '--force', dir); } catch {} }
  fs.rmSync(temp, { recursive: true, force: true });
}
