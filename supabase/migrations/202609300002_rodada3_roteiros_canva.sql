-- Rodada 3. Mesmo padrão das anteriores: o dono lê pelo RLS; escrita só por RPC security definer executada pela
-- service role no servidor, que revalida o dono.
-- 1. Decisões sobre roteiros de vídeo na mesma tabela (coluna tipo). Métricas e exemplos aprovados contam só posts.
-- 2. Canva: conexão OAuth de cada workspace (tokens cifrados no servidor, nunca lidos pela sessão) e o pedido de
--    abrir no Canva que espera o login (PKCE), apagado quando o retorno o consome ou depois de 15 minutos.

-- ---------- 1. Decisões de roteiro ----------

alter table public.decisoes_posts add column tipo text not null default 'post' check (tipo in ('post', 'roteiro'));

-- Mesma função da 202609300001, gravando o tipo (post ou roteiro) na primeira decisão.
create or replace function public.salvar_decisao_post(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb, p_embedding text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_motivos text[]; v_controle boolean; v_anterior text; linha public.decisoes_posts%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.char_length(coalesce(p_dados->>'analise_id', '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_dados->>'post_id', '')) not between 1 and 80
    or coalesce(p_dados->>'perfil', '') not in ('founder', 'empresa')
    or coalesce(p_dados->>'decisao', '') not in ('aprovado', 'recusado', 'editado')
    or coalesce(p_dados->>'tipo', 'post') not in ('post', 'roteiro')
    or coalesce(pg_catalog.jsonb_typeof(p_dados->'motivos'), 'null') not in ('array', 'null')
    or pg_catalog.char_length(coalesce(p_dados->>'motivo_livre', '')) > 300
    or coalesce(pg_catalog.jsonb_typeof(p_dados->'post'), 'null') <> 'object'
    or pg_catalog.octet_length((p_dados->'post')::text) > 40000
    or coalesce(pg_catalog.jsonb_typeof(p_dados->'edicao'), 'null') not in ('object', 'null')
    or pg_catalog.octet_length(coalesce(p_dados->'edicao', 'null'::jsonb)::text) > 40000
    or (p_embedding is not null and pg_catalog.char_length(p_embedding) > 40000)
  then raise exception 'invalid decision' using errcode = '22023'; end if;
  v_motivos := array(select pg_catalog.jsonb_array_elements_text(coalesce(p_dados->'motivos', '[]'::jsonb)));
  select l.controle into v_controle from public.lotes_gerados l
    where l.workspace_id = p_workspace_id and l.analise_id = p_dados->>'analise_id';
  select d.decisao into v_anterior from public.decisoes_posts d
    where d.workspace_id = p_workspace_id and d.analise_id = p_dados->>'analise_id' and d.post_id = p_dados->>'post_id'
    for update;
  insert into public.decisoes_posts as d(workspace_id, tipo, analise_id, post_id, perfil, decisao, primeira_decisao, motivos,
      motivo_livre, post, edicao, embedding, controle)
    values (p_workspace_id, coalesce(p_dados->>'tipo', 'post'), p_dados->>'analise_id', p_dados->>'post_id', p_dados->>'perfil', p_dados->>'decisao',
      p_dados->>'decisao', v_motivos, nullif(pg_catalog.btrim(coalesce(p_dados->>'motivo_livre', '')), ''), p_dados->'post',
      case when pg_catalog.jsonb_typeof(p_dados->'edicao') = 'object' then p_dados->'edicao' else null end,
      case when p_embedding is null then null else p_embedding::extensions.vector(1024) end,
      coalesce(v_controle, false))
    on conflict (workspace_id, analise_id, post_id) do update set
      perfil = excluded.perfil,
      decisao = excluded.decisao,
      motivos = excluded.motivos,
      motivo_livre = excluded.motivo_livre,
      post = excluded.post,
      edicao = coalesce(excluded.edicao, d.edicao),
      embedding = coalesce(excluded.embedding, d.embedding),
      mudancas = d.mudancas + case when d.decisao <> excluded.decisao then 1 else 0 end,
      atualizado_em = pg_catalog.now()
    returning * into linha;
  -- Deixou de ser recusa: a evidência que esta decisão deu some das regras.
  if v_anterior = 'recusado' and linha.decisao <> 'recusado' then
    update public.regras_aprendidas set
      evidencias = pg_catalog.greatest(evidencias - 1, 0),
      peso = pg_catalog.greatest(peso - 1, 0),
      origem_ids = pg_catalog.array_remove(origem_ids, linha.id),
      atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and linha.id = any(origem_ids);
    delete from public.regras_aprendidas where workspace_id = p_workspace_id and evidencias = 0;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', linha.id, 'controle', linha.controle,
    'primeira_decisao', linha.primeira_decisao);
end $$;
revoke all on function public.salvar_decisao_post(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.salvar_decisao_post(uuid, uuid, jsonb, text) to service_role;

-- Mesma função da 202609290002, só com posts: roteiro não é exemplo de post.
create or replace function public.buscar_aprovados(p_actor_user_id uuid, p_workspace_id uuid, p_embedding text,
  p_perfil text, p_limite integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_q extensions.vector(1024); v_limite integer; v_total integer; resultado jsonb;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if (p_perfil is not null and p_perfil not in ('founder', 'empresa'))
    or (p_embedding is not null and pg_catalog.char_length(p_embedding) > 40000)
  then raise exception 'invalid approved search' using errcode = '22023'; end if;
  v_q := case when p_embedding is null then null else p_embedding::extensions.vector(1024) end;
  v_limite := least(greatest(coalesce(p_limite, 5), 1), 10);
  select pg_catalog.count(*) into v_total from public.decisoes_posts d
    where d.workspace_id = p_workspace_id and d.tipo = 'post' and d.decisao = 'aprovado' and (p_perfil is null or d.perfil = p_perfil);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) - 'ordem' order by r.ordem), '[]'::jsonb) into resultado
  from (
    select s.id, s.perfil, s.post, s.edicao, s.similaridade,
      pg_catalog.row_number() over (order by s.similaridade desc nulls last, s.atualizado_em desc) as ordem
    from (
      select d.id, d.perfil, d.post, d.edicao, d.atualizado_em,
        case when v_q is null or d.embedding is null then null
          else 1 - (d.embedding operator(extensions.<=>) v_q) end as similaridade
      from public.decisoes_posts d
      where d.workspace_id = p_workspace_id and d.tipo = 'post' and d.decisao = 'aprovado' and (p_perfil is null or d.perfil = p_perfil)
    ) s
    order by ordem
    limit v_limite
  ) r;
  return pg_catalog.jsonb_build_object('status', 'ok', 'total', v_total, 'itens', resultado);
end $$;
revoke all on function public.buscar_aprovados(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.buscar_aprovados(uuid, uuid, text, text, integer) to service_role;

-- ---------- 2. Canva ----------

create table public.canva_conexoes (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  -- Cifrados no servidor (AES-256-GCM); o banco nunca vê o token em claro.
  access_token text not null check (pg_catalog.char_length(access_token) between 1 and 12000),
  refresh_token text not null check (pg_catalog.char_length(refresh_token) between 1 and 12000),
  expira_em timestamptz not null,
  escopos text not null default '' check (pg_catalog.char_length(escopos) <= 500),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.canva_pedidos (
  estado text primary key check (estado ~ '^[A-Za-z0-9_-]{32,64}$'),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- code_verifier do PKCE, cifrado no servidor.
  verificador text not null check (pg_catalog.char_length(verificador) between 1 and 1000),
  pedido jsonb not null check (pg_catalog.jsonb_typeof(pedido) = 'object' and pg_catalog.octet_length(pedido::text) <= 60000),
  criado_em timestamptz not null default now()
);
create index canva_pedidos_criado on public.canva_pedidos (criado_em);

alter table public.canva_conexoes enable row level security;
alter table public.canva_pedidos enable row level security;
-- Tokens e verificadores: nem o dono lê pela sessão. Só a service role, no servidor.
revoke all on public.canva_conexoes, public.canva_pedidos from public, anon, authenticated;
grant select on public.canva_conexoes to service_role;
revoke insert, update, delete on public.canva_conexoes, public.canva_pedidos from service_role;

-- Grava (ou troca) a conexão do workspace. p_dados: {access_token, refresh_token, expira_em, escopos}.
create function public.salvar_canva_conexao(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.char_length(coalesce(p_dados->>'access_token', '')) not between 1 and 12000
    or pg_catalog.char_length(coalesce(p_dados->>'refresh_token', '')) not between 1 and 12000
    or (p_dados->>'expira_em') is null
    or pg_catalog.char_length(coalesce(p_dados->>'escopos', '')) > 500
  then raise exception 'invalid canva connection' using errcode = '22023'; end if;
  insert into public.canva_conexoes(workspace_id, access_token, refresh_token, expira_em, escopos)
    values (p_workspace_id, p_dados->>'access_token', p_dados->>'refresh_token', (p_dados->>'expira_em')::timestamptz,
      coalesce(p_dados->>'escopos', ''))
    on conflict (workspace_id) do update set
      access_token = excluded.access_token, refresh_token = excluded.refresh_token, expira_em = excluded.expira_em,
      escopos = excluded.escopos, atualizado_em = pg_catalog.now();
  return true;
end $$;
revoke all on function public.salvar_canva_conexao(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.salvar_canva_conexao(uuid, uuid, jsonb) to service_role;

-- Desconecta o workspace do Canva (o founder pediu, ou o refresh token não vale mais).
create function public.apagar_canva_conexao(p_actor_user_id uuid, p_workspace_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  delete from public.canva_conexoes where workspace_id = p_workspace_id returning workspace_id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.apagar_canva_conexao(uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_canva_conexao(uuid, uuid) to service_role;

-- Guarda o pedido que espera o login no Canva. Aproveita para apagar os vencidos (mais de 15 minutos).
create function public.criar_canva_pedido(p_actor_user_id uuid, p_workspace_id uuid, p_estado text, p_verificador text,
  p_pedido jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  if coalesce(p_estado, '') !~ '^[A-Za-z0-9_-]{32,64}$'
    or pg_catalog.char_length(coalesce(p_verificador, '')) not between 1 and 1000
    or p_pedido is null or pg_catalog.jsonb_typeof(p_pedido) <> 'object' or pg_catalog.octet_length(p_pedido::text) > 60000
  then raise exception 'invalid canva request' using errcode = '22023'; end if;
  delete from public.canva_pedidos where criado_em < pg_catalog.now() - interval '15 minutes';
  insert into public.canva_pedidos(estado, workspace_id, user_id, verificador, pedido)
    values (p_estado, p_workspace_id, p_actor_user_id, p_verificador, p_pedido);
  return true;
end $$;
revoke all on function public.criar_canva_pedido(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.criar_canva_pedido(uuid, uuid, text, text, jsonb) to service_role;

-- O retorno do OAuth consome o pedido pelo state (uma vez só, até 15 minutos). Sem sessão: o state é o segredo,
-- e o dono vem do próprio pedido.
create function public.consumir_canva_pedido(p_estado text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.canva_pedidos%rowtype;
begin
  if coalesce(p_estado, '') !~ '^[A-Za-z0-9_-]{32,64}$' then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  delete from public.canva_pedidos where estado = p_estado and criado_em >= pg_catalog.now() - interval '15 minutes'
    returning * into linha;
  if linha.estado is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'workspace_id', linha.workspace_id, 'user_id', linha.user_id,
    'verificador', linha.verificador, 'pedido', linha.pedido);
end $$;
revoke all on function public.consumir_canva_pedido(text) from public, anon, authenticated;
grant execute on function public.consumir_canva_pedido(text) to service_role;
