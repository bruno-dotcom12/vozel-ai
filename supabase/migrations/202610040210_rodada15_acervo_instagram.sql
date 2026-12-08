-- Rodada 15 (Forja, item 6 do pedido): a análise da própria conta (F1b) e dos concorrentes no Instagram (F1c) para o
-- motor. ESCRITA, NÃO APLICADA: o Bruno aplica quando aprovar. Só aditiva.
--
-- Uma linha por perfil público do Instagram (o @, sem "@", minúsculo): a empresa, o founder ou um concorrente. É dado
-- público lido pela leitura pública (src/lib/brand/instagram.ts; nunca a Graph API), analisado fora do caminho da pauta
-- (scripts/r15-acervo.ts --conta e --concorrentes; um job futuro pode fazer o mesmo depois do onboarding). O motor só
-- lê (src/lib/acervo/no-motor.ts, lerAcervoDaConta, com ACERVO_INSTAGRAM_BANCO=1).
-- - analise: a conta lida como um analista lê (perfil-da-conta.ts, analiseContaSchema): voz, posts acima e abaixo da
--   média DA PRÓPRIA conta, assuntos já cobertos, jeito do feed.
-- - concorrentes: na linha da conta que tem concorrentes, o resumo (o que funciona, o que não, a lacuna) e a análise
--   de cada concorrente (ConcorrentesAnalisados). null nas linhas dos concorrentes.
-- Dado de perfil público, igual para todas as contas que o citam: RLS ligado e sem política (como o radar); o servidor
-- lê pela service role e escreve só pela RPC security definer abaixo.

create table public.acervo_instagram (
  usuario text primary key check (usuario ~ '^[a-z0-9._]{1,30}$'),
  papel text not null check (papel in ('empresa', 'founder', 'concorrente')),
  analise jsonb check (
    analise is null or (pg_catalog.jsonb_typeof(analise) = 'object' and pg_catalog.octet_length(analise::text) <= 60000)),
  concorrentes jsonb check (
    concorrentes is null or (pg_catalog.jsonb_typeof(concorrentes) = 'object' and pg_catalog.octet_length(concorrentes::text) <= 120000)),
  modelo text check (pg_catalog.char_length(modelo) <= 100),
  custo_usd numeric(10, 5) not null default 0 check (custo_usd >= 0),
  lido_em timestamptz not null default now()
);

-- O que está velho volta para a fila de releitura (o feed muda; 30 dias é o ponto de partida).
create index acervo_instagram_lido on public.acervo_instagram (lido_em);

alter table public.acervo_instagram enable row level security;
revoke all on public.acervo_instagram from public, anon, authenticated;
grant select on public.acervo_instagram to service_role;
revoke insert, update, delete on public.acervo_instagram from service_role;

-- Grava (ou troca) a análise de um perfil. Chave ausente: a coluna fica como está; custo_usd soma.
create function public.gravar_acervo_instagram(p_usuario text, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.acervo_instagram%rowtype;
begin
  if p_usuario is null or p_usuario !~ '^[a-z0-9._]{1,30}$' or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k where k not in ('papel', 'analise', 'concorrentes', 'modelo', 'custo_usd'))
    or coalesce(p_campos->>'papel', '') not in ('empresa', 'founder', 'concorrente')
    or (p_campos ? 'analise' and pg_catalog.jsonb_typeof(p_campos->'analise') not in ('object', 'null'))
    or (p_campos ? 'concorrentes' and pg_catalog.jsonb_typeof(p_campos->'concorrentes') not in ('object', 'null'))
    or (p_campos ? 'custo_usd' and pg_catalog.jsonb_typeof(p_campos->'custo_usd') <> 'number')
  then raise exception 'invalid instagram profile analysis' using errcode = '22023'; end if;
  insert into public.acervo_instagram as a (usuario, papel, analise, concorrentes, modelo, custo_usd)
    values (p_usuario, p_campos->>'papel', nullif(p_campos->'analise', 'null'::jsonb), nullif(p_campos->'concorrentes', 'null'::jsonb),
      nullif(p_campos->>'modelo', ''), greatest(0, coalesce((p_campos->>'custo_usd')::numeric, 0)))
  on conflict (usuario) do update set
    papel = excluded.papel,
    analise = case when p_campos ? 'analise' then excluded.analise else a.analise end,
    concorrentes = case when p_campos ? 'concorrentes' then excluded.concorrentes else a.concorrentes end,
    modelo = coalesce(excluded.modelo, a.modelo),
    custo_usd = a.custo_usd + excluded.custo_usd,
    lido_em = pg_catalog.now()
  returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'usuario', linha.usuario, 'lido_em', linha.lido_em);
end $$;
revoke all on function public.gravar_acervo_instagram(text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_acervo_instagram(text, jsonb) to service_role;
