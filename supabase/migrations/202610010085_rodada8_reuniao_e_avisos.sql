-- Rodada 8 (Ocre): a reunião de sexta por e-mail e os avisos ao founder (primeira hora, comentário no LinkedIn e
-- lembrete dos perfis-alvo). Só aditiva. Mesmo padrão da pauta de domingo (202609300041): o dono lê pelo RLS; escrita
-- só por RPC security definer executada pela service role no servidor (cron com CRON_SECRET, webhook assinado da
-- Zernio ou descadastro com o token HMAC do e-mail, conferidos na rota antes).
--
-- avisos_founder: o que a conta quer receber por e-mail (sem linha: tudo ligado). Cada aviso tem o seu descadastro.
-- reunioes_sexta: uma por conta e semana, a trava do cron e o conteúdo (a tela mostra a última).
-- avisos_enviados: um por (tipo, chave), a trava que deixa os avisos idempotentes (a Zernio repete eventos).

create table public.avisos_founder (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  reuniao boolean not null default true,
  primeira_hora boolean not null default true,
  linkedin_comentarios boolean not null default true,
  perfis_alvo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table public.reunioes_sexta (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- Segunda-feira da semana que a reunião conta (Brasília).
  semana date not null,
  status text not null check (status in ('montando', 'enviado', 'falhou', 'sem_email')),
  tentativas integer not null default 1 check (tentativas between 1 and 2),
  conteudo jsonb check (conteudo is null or (pg_catalog.jsonb_typeof(conteudo) = 'object' and pg_catalog.octet_length(conteudo::text) <= 12000)),
  email_id text check (pg_catalog.char_length(email_id) <= 100),
  erro text check (pg_catalog.char_length(erro) <= 300),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (workspace_id, semana)
);

create table public.avisos_enviados (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tipo text not null check (tipo in ('primeira_hora', 'linkedin_comentarios', 'perfis_alvo')),
  -- primeira_hora: a publicação; linkedin_comentarios: a publicação e a hora; perfis_alvo: o dia.
  chave text not null check (pg_catalog.char_length(chave) between 1 and 120),
  dados jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(dados) = 'object' and pg_catalog.octet_length(dados::text) <= 2000),
  email_id text check (pg_catalog.char_length(email_id) <= 100),
  erro text check (pg_catalog.char_length(erro) <= 300),
  criado_em timestamptz not null default now(),
  unique (workspace_id, tipo, chave)
);
create index avisos_enviados_recentes on public.avisos_enviados (workspace_id, criado_em desc);

alter table public.avisos_founder enable row level security;
alter table public.reunioes_sexta enable row level security;
alter table public.avisos_enviados enable row level security;
revoke all on public.avisos_founder, public.reunioes_sexta, public.avisos_enviados from public, anon, authenticated;
grant select on public.avisos_founder, public.reunioes_sexta, public.avisos_enviados to authenticated;
grant select on public.avisos_founder, public.reunioes_sexta, public.avisos_enviados to service_role;
revoke insert, update, delete on public.avisos_founder, public.reunioes_sexta, public.avisos_enviados from service_role;

create policy avisos_founder_owner on public.avisos_founder for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = avisos_founder.workspace_id and w.owner_user_id = (select auth.uid())));
create policy reunioes_sexta_owner on public.reunioes_sexta for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = reunioes_sexta.workspace_id and w.owner_user_id = (select auth.uid())));
create policy avisos_enviados_owner on public.avisos_enviados for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = avisos_enviados.workspace_id and w.owner_user_id = (select auth.uid())));

-- O founder liga ou desliga cada aviso (null mantém). Devolve a linha, ou null sem dono.
create function public.salvar_avisos_founder(p_actor_user_id uuid, p_workspace_id uuid, p_reuniao boolean,
  p_primeira_hora boolean, p_linkedin_comentarios boolean, p_perfis_alvo boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.avisos_founder%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  insert into public.avisos_founder as a(workspace_id, reuniao, primeira_hora, linkedin_comentarios, perfis_alvo)
    values (p_workspace_id, coalesce(p_reuniao, true), coalesce(p_primeira_hora, true), coalesce(p_linkedin_comentarios, true), coalesce(p_perfis_alvo, true))
    on conflict (workspace_id) do update set
      reuniao = coalesce(p_reuniao, a.reuniao),
      primeira_hora = coalesce(p_primeira_hora, a.primeira_hora),
      linkedin_comentarios = coalesce(p_linkedin_comentarios, a.linkedin_comentarios),
      perfis_alvo = coalesce(p_perfis_alvo, a.perfis_alvo),
      atualizado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.salvar_avisos_founder(uuid, uuid, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.salvar_avisos_founder(uuid, uuid, boolean, boolean, boolean, boolean) to service_role;

-- Descadastro em um clique de um aviso (token do e-mail conferido na rota). Devolve se o workspace existe.
create function public.descadastrar_aviso_founder(p_workspace_id uuid, p_tipo text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_tipo, '') not in ('reuniao', 'primeira_hora', 'linkedin_comentarios', 'perfis_alvo')
  then raise exception 'invalid notice' using errcode = '22023'; end if;
  if not exists (select 1 from public.workspaces where id = p_workspace_id) then return false; end if;
  insert into public.avisos_founder as a(workspace_id, reuniao, primeira_hora, linkedin_comentarios, perfis_alvo)
    values (p_workspace_id, p_tipo <> 'reuniao', p_tipo <> 'primeira_hora', p_tipo <> 'linkedin_comentarios', p_tipo <> 'perfis_alvo')
    on conflict (workspace_id) do update set
      reuniao = a.reuniao and p_tipo <> 'reuniao',
      primeira_hora = a.primeira_hora and p_tipo <> 'primeira_hora',
      linkedin_comentarios = a.linkedin_comentarios and p_tipo <> 'linkedin_comentarios',
      perfis_alvo = a.perfis_alvo and p_tipo <> 'perfis_alvo',
      atualizado_em = pg_catalog.now();
  return true;
end $$;
revoke all on function public.descadastrar_aviso_founder(uuid, text) from public, anon, authenticated;
grant execute on function public.descadastrar_aviso_founder(uuid, text) to service_role;

-- Trava do cron da reunião: true quando pode montar agora (a primeira vez da semana, ou uma segunda e última tentativa
-- depois de uma falha ou de uma montagem pendurada há mais de 30 minutos).
create function public.reservar_reuniao_sexta(p_workspace_id uuid, p_semana date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_linha public.reunioes_sexta%rowtype;
begin
  if p_workspace_id is null or p_semana is null then raise exception 'invalid week' using errcode = '22023'; end if;
  insert into public.reunioes_sexta(workspace_id, semana, status) values (p_workspace_id, p_semana, 'montando')
    on conflict (workspace_id, semana) do nothing;
  if found then return true; end if;
  select * into v_linha from public.reunioes_sexta where workspace_id = p_workspace_id and semana = p_semana for update;
  if v_linha.status = 'montando' and v_linha.atualizado_em < pg_catalog.now() - interval '30 minutes' then v_linha.status := 'falhou'; end if;
  if v_linha.status = 'falhou' and v_linha.tentativas < 2 then
    update public.reunioes_sexta set status = 'montando', tentativas = tentativas + 1, erro = null, atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and semana = p_semana;
    return true;
  end if;
  return false;
end $$;
revoke all on function public.reservar_reuniao_sexta(uuid, date) from public, anon, authenticated;
grant execute on function public.reservar_reuniao_sexta(uuid, date) to service_role;

-- Fecha a reunião da semana: o conteúdo (a tela mostra), o status e o id do e-mail ou o motivo da falha.
create function public.concluir_reuniao_sexta(p_workspace_id uuid, p_semana date, p_status text, p_conteudo jsonb,
  p_email_id text, p_erro text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  if coalesce(p_status, '') not in ('enviado', 'falhou', 'sem_email') or pg_catalog.char_length(coalesce(p_email_id, '')) > 100
  then raise exception 'invalid result' using errcode = '22023'; end if;
  update public.reunioes_sexta set status = p_status, conteudo = coalesce(p_conteudo, conteudo),
      email_id = coalesce(p_email_id, email_id), erro = pg_catalog.left(p_erro, 300), atualizado_em = pg_catalog.now()
    where workspace_id = p_workspace_id and semana = p_semana
    returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function public.concluir_reuniao_sexta(uuid, date, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.concluir_reuniao_sexta(uuid, date, text, jsonb, text, text) to service_role;

-- Reserva um aviso: true só na primeira vez de (conta, tipo, chave). É a trava que deixa o webhook e o cron
-- idempotentes; o e-mail só sai depois de true.
create function public.reservar_aviso(p_workspace_id uuid, p_tipo text, p_chave text, p_dados jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_workspace_id is null or coalesce(p_tipo, '') not in ('primeira_hora', 'linkedin_comentarios', 'perfis_alvo')
    or pg_catalog.char_length(coalesce(p_chave, '')) not between 1 and 120
  then raise exception 'invalid notice' using errcode = '22023'; end if;
  insert into public.avisos_enviados(workspace_id, tipo, chave, dados)
    values (p_workspace_id, p_tipo, p_chave, coalesce(p_dados, '{}'::jsonb))
    on conflict (workspace_id, tipo, chave) do nothing;
  return found;
end $$;
revoke all on function public.reservar_aviso(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.reservar_aviso(uuid, text, text, jsonb) to service_role;

-- Fecha o aviso: o id do e-mail ou o motivo da falha.
create function public.concluir_aviso(p_workspace_id uuid, p_tipo text, p_chave text, p_email_id text, p_erro text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  update public.avisos_enviados set email_id = pg_catalog.left(p_email_id, 100), erro = pg_catalog.left(p_erro, 300)
    where workspace_id = p_workspace_id and tipo = p_tipo and chave = p_chave
    returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function public.concluir_aviso(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.concluir_aviso(uuid, text, text, text, text) to service_role;
