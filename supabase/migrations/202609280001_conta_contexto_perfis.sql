-- Conta: contexto do onboarding e perfis de publicação por workspace. Só aditiva.
-- Mesmo padrão das migrações 202609260001..0004: o dono lê pelo RLS (auth.uid()); escrita só por
-- RPC security definer executada pela service role no servidor, que revalida o dono.

create table public.workspace_contexto (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  dados jsonb not null,
  versao integer not null default 1 check (versao > 0),
  atualizado_em timestamptz not null default now(),
  constraint workspace_contexto_dados_objeto check (
    pg_catalog.jsonb_typeof(dados) = 'object' and pg_catalog.octet_length(dados::text) <= 256000)
);

create table public.perfis_publicacao (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tipo text not null check (tipo in ('founder', 'empresa')),
  nome text check (pg_catalog.char_length(nome) <= 300),
  instagram text check (pg_catalog.char_length(instagram) <= 200),
  linkedin_url text check (pg_catalog.char_length(linkedin_url) <= 500),
  x text check (pg_catalog.char_length(x) <= 200),
  tom jsonb check (tom is null or pg_catalog.jsonb_typeof(tom) = 'object'),
  pilares text[] not null default '{}' check (pg_catalog.cardinality(pilares) <= 8),
  marca jsonb check (marca is null or pg_catalog.jsonb_typeof(marca) = 'object'),
  foto_padrao_path text check (pg_catalog.char_length(foto_padrao_path) <= 500),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (workspace_id, tipo),
  -- Marca (cores, fontes) é só da empresa; foto padrão e X são só do founder.
  constraint perfis_marca_so_empresa check (tipo = 'empresa' or marca is null),
  constraint perfis_foto_so_founder check (tipo = 'founder' or foto_padrao_path is null),
  constraint perfis_x_so_founder check (tipo = 'founder' or x is null)
);

alter table public.workspace_contexto enable row level security;
alter table public.perfis_publicacao enable row level security;

-- Sessões autenticadas leem só as próprias linhas. Mutação fica confinada às RPCs de service role,
-- então escrita direta não pula a checagem de versão nem a de dono.
revoke all on public.workspace_contexto, public.perfis_publicacao from public, anon, authenticated;
grant select on public.workspace_contexto, public.perfis_publicacao to authenticated;
grant select on public.workspace_contexto, public.perfis_publicacao to service_role;
revoke insert, update, delete on public.workspace_contexto, public.perfis_publicacao from service_role;

create policy contexto_owner on public.workspace_contexto for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = workspace_contexto.workspace_id and w.owner_user_id = (select auth.uid())));
create policy perfis_owner on public.perfis_publicacao for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = perfis_publicacao.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava o contexto inteiro com controle otimista: versão esperada 0 cria; N atualiza só se a atual for N.
create function public.salvar_workspace_contexto(p_actor_user_id uuid, p_workspace_id uuid,
  p_versao_esperada integer, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare nova_versao integer; quando timestamptz;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.octet_length(p_dados::text) > 256000
    or p_versao_esperada is null or p_versao_esperada < 0
  then raise exception 'invalid context body' using errcode = '22023'; end if;
  if p_versao_esperada = 0 then
    insert into public.workspace_contexto(workspace_id, dados, versao) values (p_workspace_id, p_dados, 1)
      on conflict (workspace_id) do nothing
      returning versao, atualizado_em into nova_versao, quando;
  else
    update public.workspace_contexto
      set dados = p_dados, versao = versao + 1, atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and versao = p_versao_esperada
      returning versao, atualizado_em into nova_versao, quando;
  end if;
  if nova_versao is null then return pg_catalog.jsonb_build_object('status', 'conflict'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'versao', nova_versao, 'atualizado_em', quando);
end $$;
revoke all on function public.salvar_workspace_contexto(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.salvar_workspace_contexto(uuid, uuid, integer, jsonb) to service_role;

-- Cria ou substitui o perfil do tipo (founder ou empresa). Campo ausente em p_perfil vira nulo.
create function public.salvar_perfil_publicacao(p_actor_user_id uuid, p_workspace_id uuid,
  p_tipo text, p_perfil jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.perfis_publicacao%rowtype; v_pilares text[];
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_tipo is null or p_tipo not in ('founder', 'empresa')
    or p_perfil is null or pg_catalog.jsonb_typeof(p_perfil) <> 'object'
    or pg_catalog.octet_length(p_perfil::text) > 20000
    or (p_perfil ? 'pilares' and pg_catalog.jsonb_typeof(p_perfil->'pilares') <> 'array')
  then raise exception 'invalid profile body' using errcode = '22023'; end if;
  v_pilares := array(select pg_catalog.jsonb_array_elements_text(coalesce(p_perfil->'pilares', '[]'::jsonb)));
  insert into public.perfis_publicacao(workspace_id, tipo, nome, instagram, linkedin_url, x, tom, pilares, marca, foto_padrao_path)
    values (p_workspace_id, p_tipo, p_perfil->>'nome', p_perfil->>'instagram', p_perfil->>'linkedin_url',
      p_perfil->>'x', p_perfil->'tom', v_pilares, p_perfil->'marca', p_perfil->>'foto_padrao_path')
    on conflict (workspace_id, tipo) do update set
      nome = excluded.nome, instagram = excluded.instagram, linkedin_url = excluded.linkedin_url, x = excluded.x,
      tom = excluded.tom, pilares = excluded.pilares, marca = excluded.marca,
      foto_padrao_path = excluded.foto_padrao_path, atualizado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'perfil', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.salvar_perfil_publicacao(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.salvar_perfil_publicacao(uuid, uuid, text, jsonb) to service_role;
