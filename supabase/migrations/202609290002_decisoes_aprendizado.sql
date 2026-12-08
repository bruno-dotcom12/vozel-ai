-- Fase 3: decisões com motivo e aprendizado. Só aditiva.
-- decisoes_posts: aprovar, recusar (com os motivos dos chips) e editar (antes e depois), uma decisão vigente por post
-- (a última vale), com o post como foi gerado e o embedding do texto final para o few-shot dos aprovados.
-- regras_aprendidas: regras curtas que o Haiku tira das recusas e edições; com 3 evidências ou mais entram no motor.
-- lotes_gerados: cada lote gerado com conta e se foi do grupo de controle (sem regras, exemplos e memória). A decisão
-- copia o controle daqui: o navegador nunca diz se um lote foi de controle.
-- Mesmo padrão da 202609280002: o dono lê pelo RLS (auth.uid()); escrita e busca só por RPC security definer
-- executada pela service role no servidor, que revalida o dono. Service role sem insert/update/delete direto.
-- Os códigos de motivo são os de src/lib/aprendizado/motivos.ts: mudou lá, mude aqui.

create table public.lotes_gerados (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 80),
  controle boolean not null default false,
  regras integer not null default 0 check (regras >= 0),
  exemplos integer not null default 0 check (exemplos >= 0),
  criado_em timestamptz not null default now(),
  primary key (workspace_id, analise_id)
);
create index lotes_gerados_workspace_data on public.lotes_gerados (workspace_id, criado_em desc);

create table public.decisoes_posts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 80),
  post_id text not null check (pg_catalog.char_length(post_id) between 1 and 80),
  perfil text not null check (perfil in ('founder', 'empresa')),
  decisao text not null check (decisao in ('aprovado', 'recusado', 'editado')),
  -- A primeira decisão do post fica guardada: "aprovado de primeira" é primeira_decisao = 'aprovado'.
  primeira_decisao text not null check (primeira_decisao in ('aprovado', 'recusado', 'editado')),
  motivos text[] not null default '{}' check (
    motivos <@ array['nao-soa-como-eu', 'assunto-errado', 'fato-errado', 'visual', 'ja-falei-disso',
      'muito-formal', 'muito-informal', 'outro']::text[]
    and coalesce(pg_catalog.array_length(motivos, 1), 0) <= 8),
  motivo_livre text check (pg_catalog.char_length(motivo_livre) <= 300),
  post jsonb not null check (pg_catalog.jsonb_typeof(post) = 'object' and pg_catalog.octet_length(post::text) <= 40000),
  -- Antes e depois da edição. Aprovar depois de editar mantém a edição.
  edicao jsonb check (edicao is null or (pg_catalog.jsonb_typeof(edicao) = 'object' and pg_catalog.octet_length(edicao::text) <= 40000)),
  -- Para as métricas lerem sem baixar a edição.
  foi_editado boolean generated always as (edicao is not null) stored,
  embedding extensions.vector(1024),
  controle boolean not null default false,
  mudancas integer not null default 0 check (mudancas >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint decisoes_posts_um_por_post unique (workspace_id, analise_id, post_id)
);
create index decisoes_posts_workspace_data on public.decisoes_posts (workspace_id, atualizado_em desc);
create index decisoes_posts_workspace_decisao on public.decisoes_posts (workspace_id, decisao, perfil);
create index decisoes_posts_embedding on public.decisoes_posts using hnsw (embedding extensions.vector_cosine_ops);

create table public.regras_aprendidas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  perfil text not null check (perfil in ('founder', 'empresa')),
  regra text not null check (pg_catalog.char_length(pg_catalog.btrim(regra)) between 3 and 200),
  -- Dedupe: a mesma regra (sem diferença de caixa e espaços) é uma só por perfil; repetir soma evidência.
  regra_hash text generated always as (
    pg_catalog.md5(pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(regra), '\s+', ' ', 'g')))) stored,
  evidencias integer not null default 1 check (evidencias >= 0),
  peso real not null default 1 check (peso >= 0),
  ativa boolean not null default true,
  -- Decisões que deram evidência: a mesma decisão (post editado duas vezes) conta uma vez só.
  origem_ids uuid[] not null default '{}',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint regras_aprendidas_unica unique (workspace_id, perfil, regra_hash)
);
create index regras_aprendidas_workspace on public.regras_aprendidas (workspace_id, perfil, ativa);

alter table public.lotes_gerados enable row level security;
alter table public.decisoes_posts enable row level security;
alter table public.regras_aprendidas enable row level security;

revoke all on public.lotes_gerados, public.decisoes_posts, public.regras_aprendidas from public, anon, authenticated;
grant select on public.lotes_gerados, public.decisoes_posts, public.regras_aprendidas to authenticated;
grant select on public.lotes_gerados, public.decisoes_posts, public.regras_aprendidas to service_role;
revoke insert, update, delete on public.lotes_gerados, public.decisoes_posts, public.regras_aprendidas from service_role;

create policy lotes_gerados_owner on public.lotes_gerados for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = lotes_gerados.workspace_id and w.owner_user_id = (select auth.uid())));
create policy decisoes_posts_owner on public.decisoes_posts for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = decisoes_posts.workspace_id and w.owner_user_id = (select auth.uid())));
create policy regras_aprendidas_owner on public.regras_aprendidas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = regras_aprendidas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Registra um lote gerado com conta. O mesmo lote (cache) não muda de grupo: a primeira gravação vale.
create function public.registrar_lote(p_actor_user_id uuid, p_workspace_id uuid, p_analise_id text,
  p_controle boolean, p_regras integer, p_exemplos integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_analise_id is null or pg_catalog.char_length(p_analise_id) not between 1 and 80
    or p_controle is null or coalesce(p_regras, -1) < 0 or coalesce(p_exemplos, -1) < 0
  then raise exception 'invalid batch' using errcode = '22023'; end if;
  insert into public.lotes_gerados(workspace_id, analise_id, controle, regras, exemplos)
    values (p_workspace_id, p_analise_id, p_controle, p_regras, p_exemplos)
    on conflict (workspace_id, analise_id) do nothing;
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;
revoke all on function public.registrar_lote(uuid, uuid, text, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.registrar_lote(uuid, uuid, text, boolean, integer, integer) to service_role;

-- Grava a decisão vigente do post (a última vale). p_dados: {analise_id, post_id, perfil, decisao, motivos,
-- motivo_livre, post, edicao}. p_embedding: texto '[...]' do post final, ou nulo. Aprovar depois de editar mantém
-- a edição; o embedding só é trocado quando vem um novo. O controle vem do lote, nunca do navegador.
create function public.salvar_decisao_post(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb, p_embedding text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_motivos text[]; v_controle boolean; linha public.decisoes_posts%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.char_length(coalesce(p_dados->>'analise_id', '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_dados->>'post_id', '')) not between 1 and 80
    or coalesce(p_dados->>'perfil', '') not in ('founder', 'empresa')
    or coalesce(p_dados->>'decisao', '') not in ('aprovado', 'recusado', 'editado')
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
  insert into public.decisoes_posts as d(workspace_id, analise_id, post_id, perfil, decisao, primeira_decisao, motivos,
      motivo_livre, post, edicao, embedding, controle)
    values (p_workspace_id, p_dados->>'analise_id', p_dados->>'post_id', p_dados->>'perfil', p_dados->>'decisao',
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
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', linha.id, 'controle', linha.controle,
    'primeira_decisao', linha.primeira_decisao);
end $$;
revoke all on function public.salvar_decisao_post(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.salvar_decisao_post(uuid, uuid, jsonb, text) to service_role;

-- Nova regra ou evidência a mais para uma que já existe. Com p_regra_id, reforça essa regra (do dono); sem ele,
-- grava p_regra no perfil (texto repetido reforça a que já existe). A mesma decisão (p_origem_id) conta uma vez.
-- Regra apagada pelo founder volta a aparecer só se a IA a propuser de novo; regra desativada continua desativada.
create function public.salvar_regra_aprendida(p_actor_user_id uuid, p_workspace_id uuid, p_perfil text,
  p_regra text, p_regra_id uuid, p_origem_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.regras_aprendidas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if (p_regra_id is null and (p_perfil is null or p_perfil not in ('founder', 'empresa')
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_regra, ''))) not between 3 and 200))
  then raise exception 'invalid rule' using errcode = '22023'; end if;
  if p_regra_id is not null then
    update public.regras_aprendidas set
      evidencias = evidencias + 1, peso = peso + 1, atualizado_em = pg_catalog.now(),
      origem_ids = case when p_origem_id is null then origem_ids else origem_ids || p_origem_id end
      where id = p_regra_id and workspace_id = p_workspace_id
        and (p_origem_id is null or not (p_origem_id = any(origem_ids)))
      returning * into linha;
    if linha.id is null then
      select * into linha from public.regras_aprendidas where id = p_regra_id and workspace_id = p_workspace_id;
      if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
    end if;
  else
    insert into public.regras_aprendidas as r(workspace_id, perfil, regra, origem_ids)
      values (p_workspace_id, p_perfil, pg_catalog.btrim(p_regra),
        case when p_origem_id is null then '{}'::uuid[] else array[p_origem_id] end)
      on conflict (workspace_id, perfil, regra_hash) do update set
        evidencias = r.evidencias + case when p_origem_id is not null and p_origem_id = any(r.origem_ids) then 0 else 1 end,
        peso = r.peso + case when p_origem_id is not null and p_origem_id = any(r.origem_ids) then 0 else 1 end,
        origem_ids = case when p_origem_id is null or p_origem_id = any(r.origem_ids) then r.origem_ids
          else r.origem_ids || p_origem_id end,
        atualizado_em = pg_catalog.now()
      returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'regra', pg_catalog.to_jsonb(linha) - 'regra_hash' - 'origem_ids');
end $$;
revoke all on function public.salvar_regra_aprendida(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.salvar_regra_aprendida(uuid, uuid, text, text, uuid, uuid) to service_role;

-- O founder liga ou desliga uma regra.
create function public.editar_regra_aprendida(p_actor_user_id uuid, p_workspace_id uuid, p_regra_id uuid, p_ativa boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.regras_aprendidas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_regra_id is null or p_ativa is null then raise exception 'invalid rule edit' using errcode = '22023'; end if;
  update public.regras_aprendidas set ativa = p_ativa, atualizado_em = pg_catalog.now()
    where id = p_regra_id and workspace_id = p_workspace_id
    returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'regra', pg_catalog.to_jsonb(linha) - 'regra_hash' - 'origem_ids');
end $$;
revoke all on function public.editar_regra_aprendida(uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.editar_regra_aprendida(uuid, uuid, uuid, boolean) to service_role;

-- Apaga de vez uma regra do dono. Devolve se apagou.
create function public.apagar_regra_aprendida(p_actor_user_id uuid, p_workspace_id uuid, p_regra_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  delete from public.regras_aprendidas where id = p_regra_id and workspace_id = p_workspace_id returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.apagar_regra_aprendida(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_regra_aprendida(uuid, uuid, uuid) to service_role;

-- Aprovados mais parecidos com a consulta (texto '[...]'), para o few-shot. Sem consulta, os mais recentes.
-- Devolve também quantos aprovados o workspace tem no perfil: o motor só usa exemplos a partir de 5.
create function public.buscar_aprovados(p_actor_user_id uuid, p_workspace_id uuid, p_embedding text,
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
    where d.workspace_id = p_workspace_id and d.decisao = 'aprovado' and (p_perfil is null or d.perfil = p_perfil);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) - 'ordem' order by r.ordem), '[]'::jsonb) into resultado
  from (
    select s.id, s.perfil, s.post, s.edicao, s.similaridade,
      pg_catalog.row_number() over (order by s.similaridade desc nulls last, s.atualizado_em desc) as ordem
    from (
      select d.id, d.perfil, d.post, d.edicao, d.atualizado_em,
        case when v_q is null or d.embedding is null then null
          else 1 - (d.embedding operator(extensions.<=>) v_q) end as similaridade
      from public.decisoes_posts d
      where d.workspace_id = p_workspace_id and d.decisao = 'aprovado' and (p_perfil is null or d.perfil = p_perfil)
    ) s
    order by ordem
    limit v_limite
  ) r;
  return pg_catalog.jsonb_build_object('status', 'ok', 'total', v_total, 'itens', resultado);
end $$;
revoke all on function public.buscar_aprovados(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.buscar_aprovados(uuid, uuid, text, text, integer) to service_role;

-- Embedding do post final de uma decisão, gravado depois da resposta (o provedor pode demorar ou limitar a taxa).
-- Só grava enquanto a decisão continua aprovada ou editada: se o founder mudou de ideia no meio, não mexe.
create function public.gravar_embedding_decisao(p_actor_user_id uuid, p_workspace_id uuid, p_decisao_id uuid,
  p_embedding text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  if p_decisao_id is null or p_embedding is null or pg_catalog.char_length(p_embedding) > 40000
  then raise exception 'invalid decision embedding' using errcode = '22023'; end if;
  update public.decisoes_posts set embedding = p_embedding::extensions.vector(1024)
    where id = p_decisao_id and workspace_id = p_workspace_id and decisao in ('aprovado', 'editado')
    returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.gravar_embedding_decisao(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.gravar_embedding_decisao(uuid, uuid, uuid, text) to service_role;
