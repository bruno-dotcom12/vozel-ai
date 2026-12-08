// Guard de bancada local. Nenhum segredo, querystring, body ou URL assinada vai ao log.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const originalFetch = globalThis.fetch;
const hostname = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname;
const tabelas = new Set(['virais', 'nicho_posts']);
function marker() {
  try { return JSON.parse(fs.readFileSync(process.env.R20_BENCH_MARKER, 'utf8')).chamada; }
  catch { return 'inicio'; }
}
function registrar(evento) {
  fs.appendFileSync(process.env.R20_BENCH_REDE, JSON.stringify(evento) + '\n');
}
globalThis.fetch = async function(input, init) {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const metodo = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const chamada = marker();
  let operacao = null;
  // Somente o projeto já configurado; não há chamada a Meta/modelo/site remoto.
  if (url.hostname === hostname && url.protocol === 'https:') {
    const tabela = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1];
    if (['GET', 'HEAD'].includes(metodo) && tabelas.has(tabela)) {
      operacao = `select:${tabela}` + (tabela === 'nicho_posts' ? `:limite=${url.searchParams.get('limit')}:video=${url.searchParams.has('nicho_analises.formato')}` : '');
    }
    // migration 0052: SQL STABLE, SELECT publicacao_metricas, sem funções de escrita.
    if (metodo === 'POST' && url.pathname === '/rest/v1/rpc/metricas_do_nicho') operacao = 'select-rpc:metricas_do_nicho';
    // Assina leitura de arquivos já existentes; não autoriza upload/sign, bucket ou objeto.
    if (metodo === 'POST' && url.pathname === '/storage/v1/object/sign/radar') operacao = 'assinar-leitura:radar';
  }
  // Next webpack pode ler recursos locais; a rota só chama banco externo.
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && ['GET', 'HEAD'].includes(metodo)) {
    return originalFetch.call(this, input, init);
  }
  if (!operacao) {
    registrar({ chamada, metodo, bloqueada: true, operacao: 'fora-da-lista', dominio: url.hostname, pilha: new Error().stack?.split('\n').slice(2, 7) });
    throw new Error('R20 bancada: operação de rede fora da lista de leitura');
  }
  const inicio = performance.now();
  try {
    const resposta = await originalFetch.call(this, input, init);
    // Hash da leitura detecta mudança do conjunto remoto sem persistir linhas/dados pessoais.
    let hash = null, linhas = null;
    if (!operacao.startsWith('assinar')) {
      const texto = await resposta.clone().text();
      hash = crypto.createHash('sha256').update(texto).digest('hex');
      try { const dados = JSON.parse(texto); linhas = Array.isArray(dados) ? dados.length : null; } catch {}
    }
    registrar({ chamada, metodo, operacao, status: resposta.status, ms: performance.now() - inicio, hash, linhas });
    return resposta;
  } catch {
    registrar({ chamada, metodo, operacao, erro: true, ms: performance.now() - inicio });
    throw new Error('R20 bancada: leitura permitida indisponível');
  }
};
