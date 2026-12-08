-- Rodada 5, parte 1: publicar pela Zernio (LinkedIn pessoal e Instagram profissional da empresa).
-- Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security definer executada
-- pela service role no servidor, que revalida o dono. Nenhum token de rede fica aqui: só o id do perfil da Zernio do
-- workspace e o id de cada conta conectada (a Zernio guarda o OAuth).
-- A única função sem dono é a do webhook da Zernio (atualizar_publicacao_zernio): a rota confere a assinatura HMAC
-- antes, e ela só atualiza o estado de uma publicação que já existe, pelo id do post na Zernio.

-- Perfil da Zernio de cada workspace (um "cliente" na Zernio, dono das contas conectadas).
create table public.zernio_perfis (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  perfil_id text not null check (pg_catalog.char_length(perfil_id) between 1 and 100),
  criado_em timestamptz not null default now()
);

-- Conta de rede conectada: uma por rede no workspace (conectar de novo troca).
create table public.redes_conectadas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  rede text not null check (rede in ('linkedin', 'instagram')),
  conta_id text not null check (pg_catalog.char_length(conta_id) between 1 and 100),
  nome text check (pg_catalog.char_length(nome) <= 200),
  usuario text check (pg_catalog.char_length(usuario) <= 200),
  foto text check (pg_catalog.char_length(foto) <= 2000),
  conectado_em timestamptz not null default now(),
  constraint redes_conectadas_uma_por_rede unique (workspace_id, rede)
);

-- Publicação de um post numa rede: agendada, publicando, publicada (com o link), falhou (com o motivo) ou cancelada.
create table public.publicacoes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 80),
  post_id text not null check (pg_catalog.char_length(post_id) between 1 and 80),
  rede text not null check (rede in ('linkedin', 'instagram')),
  conta_id text not null check (pg_catalog.char_length(conta_id) between 1 and 100),
  zernio_post_id text check (pg_catalog.char_length(zernio_post_id) <= 100),
  estado text not null check (estado in ('agendado', 'publicando', 'publicado', 'falhou', 'cancelado')),
  agendado_para timestamptz,
  publicado_em timestamptz,
  link text check (pg_catalog.char_length(link) <= 2000),
  motivo text check (pg_catalog.char_length(motivo) <= 500),
  -- Hash do texto publicado: "texto já publicado na mesma conta" sem guardar o texto de novo.
  texto_hash text not null check (pg_catalog.char_length(texto_hash) between 8 and 128),
  tentativas integer not null default 0 check (tentativas >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index publicacoes_analise on public.publicacoes (workspace_id, analise_id);
create index publicacoes_conta_texto on public.publicacoes (workspace_id, conta_id, texto_hash);
create unique index publicacoes_zernio on public.publicacoes (zernio_post_id) where zernio_post_id is not null;
-- Um post tem no máximo uma publicação ativa (agendada, publicando ou publicada) por rede.
create unique index publicacoes_uma_ativa on public.publicacoes (workspace_id, analise_id, post_id, rede)
  where estado in ('agendado', 'publicando', 'publicado');

alter table public.zernio_perfis enable row level security;
alter table public.redes_conectadas enable row level security;
alter table public.publicacoes enable row level security;
revoke all on public.zernio_perfis, public.redes_conectadas, public.publicacoes from public, anon, authenticated;
grant select on public.zernio_perfis, public.redes_conectadas, public.publicacoes to authenticated;
grant select on public.zernio_perfis, public.redes_conectadas, public.publicacoes to service_role;
revoke insert, update, delete on public.zernio_perfis, public.redes_conectadas, public.publicacoes from service_role;

create policy zernio_perfis_owner on public.zernio_perfis for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = zernio_perfis.workspace_id and w.owner_user_id = (select auth.uid())));
create policy redes_conectadas_owner on public.redes_conectadas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = redes_conectadas.workspace_id and w.owner_user_id = (select auth.uid())));
create policy publicacoes_owner on public.publicacoes for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = publicacoes.workspace_id and w.owner_user_id = (select auth.uid())));

-- Guarda o perfil da Zernio do workspace. Se outro pedido já guardou, devolve o que ficou (o criado a mais sobra na
-- Zernio sem uso). null quando o workspace não é do usuário.
create function public.salvar_zernio_perfil(p_actor_user_id uuid, p_workspace_id uuid, p_perfil_id text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_perfil text;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if pg_catalog.char_length(coalesce(p_perfil_id, '')) not between 1 and 100 then raise exception 'invalid profile' using errcode = '22023'; end if;
  insert into public.zernio_perfis(workspace_id, perfil_id) values (p_workspace_id, p_perfil_id) on conflict (workspace_id) do nothing;
  select perfil_id into v_perfil from public.zernio_perfis where workspace_id = p_workspace_id;
  return v_perfil;
end $$;
revoke all on function public.salvar_zernio_perfil(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.salvar_zernio_perfil(uuid, uuid, text) to service_role;

-- Guarda a conta conectada da rede (troca a anterior da mesma rede). Devolve a linha, ou null sem dono.
create function public.salvar_rede_conectada(p_actor_user_id uuid, p_workspace_id uuid, p_rede text, p_conta_id text,
  p_nome text, p_usuario text, p_foto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.redes_conectadas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if coalesce(p_rede, '') not in ('linkedin', 'instagram') or pg_catalog.char_length(coalesce(p_conta_id, '')) not between 1 and 100
    or pg_catalog.char_length(coalesce(p_nome, '')) > 200 or pg_catalog.char_length(coalesce(p_usuario, '')) > 200
    or pg_catalog.char_length(coalesce(p_foto, '')) > 2000
  then raise exception 'invalid account' using errcode = '22023'; end if;
  insert into public.redes_conectadas as r(workspace_id, rede, conta_id, nome, usuario, foto)
    values (p_workspace_id, p_rede, p_conta_id, nullif(p_nome, ''), nullif(p_usuario, ''), nullif(p_foto, ''))
    on conflict (workspace_id, rede) do update set conta_id = excluded.conta_id, nome = excluded.nome,
      usuario = excluded.usuario, foto = excluded.foto, conectado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.salvar_rede_conectada(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.salvar_rede_conectada(uuid, uuid, text, text, text, text, text) to service_role;

-- Tira a conta conectada. Devolve o id da conta na Zernio (para desconectar lá), ou null.
create function public.apagar_rede_conectada(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_conta text;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  delete from public.redes_conectadas where id = p_id and workspace_id = p_workspace_id returning conta_id into v_conta;
  return v_conta;
end $$;
revoke all on function public.apagar_rede_conectada(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_rede_conectada(uuid, uuid, uuid) to service_role;

-- Cria a publicação antes de chamar a Zernio. status: 'ok' (com a linha), 'conflito' (já há uma ativa para o post
-- nessa rede) ou 'missing' (sem dono).
create function public.criar_publicacao(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.publicacoes%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.char_length(coalesce(p_dados->>'analise_id', '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_dados->>'post_id', '')) not between 1 and 80
    or coalesce(p_dados->>'rede', '') not in ('linkedin', 'instagram')
    or pg_catalog.char_length(coalesce(p_dados->>'conta_id', '')) not between 1 and 100
    or coalesce(p_dados->>'estado', '') not in ('agendado', 'publicando')
    or pg_catalog.char_length(coalesce(p_dados->>'texto_hash', '')) not between 8 and 128
  then raise exception 'invalid publication' using errcode = '22023'; end if;
  begin
    insert into public.publicacoes(workspace_id, analise_id, post_id, rede, conta_id, estado, agendado_para, texto_hash)
      values (p_workspace_id, p_dados->>'analise_id', p_dados->>'post_id', p_dados->>'rede', p_dados->>'conta_id',
        p_dados->>'estado', (p_dados->>'agendado_para')::timestamptz, p_dados->>'texto_hash')
      returning * into linha;
  exception when unique_violation then
    return pg_catalog.jsonb_build_object('status', 'conflito');
  end;
  return pg_catalog.jsonb_build_object('status', 'ok', 'publicacao', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.criar_publicacao(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_publicacao(uuid, uuid, jsonb) to service_role;

-- Atualiza a publicação do dono: estado, id na Zernio, link, motivo, datas, tentativas. Só os campos que vierem.
create function public.atualizar_publicacao(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.publicacoes%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or (p_campos ? 'estado' and coalesce(p_campos->>'estado', '') not in ('agendado', 'publicando', 'publicado', 'falhou', 'cancelado'))
    or pg_catalog.char_length(coalesce(p_campos->>'link', '')) > 2000 or pg_catalog.char_length(coalesce(p_campos->>'motivo', '')) > 500
    or pg_catalog.char_length(coalesce(p_campos->>'zernio_post_id', '')) > 100
  then raise exception 'invalid publication' using errcode = '22023'; end if;
  update public.publicacoes set
    estado = coalesce(p_campos->>'estado', estado),
    zernio_post_id = coalesce(p_campos->>'zernio_post_id', zernio_post_id),
    link = case when p_campos ? 'link' then p_campos->>'link' else link end,
    motivo = case when p_campos ? 'motivo' then p_campos->>'motivo' else motivo end,
    agendado_para = case when p_campos ? 'agendado_para' then (p_campos->>'agendado_para')::timestamptz else agendado_para end,
    publicado_em = case when p_campos ? 'publicado_em' then (p_campos->>'publicado_em')::timestamptz else publicado_em end,
    tentativas = tentativas + case when (p_campos->>'tentativa')::boolean then 1 else 0 end,
    atualizado_em = pg_catalog.now()
    where id = p_id and workspace_id = p_workspace_id
    returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.atualizar_publicacao(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.atualizar_publicacao(uuid, uuid, uuid, jsonb) to service_role;

-- Webhook da Zernio (assinatura conferida na rota): atualiza o estado da publicação pelo id do post na Zernio e pela
-- conta. Não cria nada e não mexe em publicação cancelada. Devolve se achou.
create function public.atualizar_publicacao_zernio(p_zernio_post_id text, p_conta_id text, p_campos jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if pg_catalog.char_length(coalesce(p_zernio_post_id, '')) not between 1 and 100 or p_campos is null
    or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or coalesce(p_campos->>'estado', '') not in ('agendado', 'publicando', 'publicado', 'falhou', 'cancelado')
    or pg_catalog.char_length(coalesce(p_campos->>'link', '')) > 2000 or pg_catalog.char_length(coalesce(p_campos->>'motivo', '')) > 500
  then raise exception 'invalid event' using errcode = '22023'; end if;
  update public.publicacoes set
    estado = p_campos->>'estado',
    link = coalesce(p_campos->>'link', link),
    motivo = case when p_campos ? 'motivo' then p_campos->>'motivo' else motivo end,
    publicado_em = coalesce((p_campos->>'publicado_em')::timestamptz, publicado_em),
    atualizado_em = pg_catalog.now()
    where zernio_post_id = p_zernio_post_id and (p_conta_id is null or conta_id = p_conta_id) and estado <> 'cancelado'
    returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.atualizar_publicacao_zernio(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.atualizar_publicacao_zernio(text, text, jsonb) to service_role;
