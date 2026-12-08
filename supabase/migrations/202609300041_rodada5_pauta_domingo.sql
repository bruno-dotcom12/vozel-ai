-- Rodada 5, parte 2: a pauta de domingo por e-mail. Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo
-- RLS; escrita só por RPC security definer executada pela service role no servidor.
-- email_semanal: a opção do founder (ligada por padrão; sem linha, vale ligada às 9h) e o descadastro.
-- envios_semanais: um por conta e semana, a trava do cron: uma pauta por semana, a falha repete no máximo uma vez, e
-- o custo estimado da geração fica registrado.
-- As funções do cron e do descadastro não têm dono na chamada: o cron só roda com CRON_SECRET e o descadastro só com
-- o token assinado (HMAC) do e-mail, conferidos na rota antes.

create table public.email_semanal (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  ligado boolean not null default true,
  -- Hora de Brasília em que o e-mail sai no domingo.
  hora integer not null default 9 check (hora between 0 and 23),
  descadastrado_em timestamptz,
  atualizado_em timestamptz not null default now()
);

create table public.envios_semanais (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- Segunda-feira da semana da pauta (Brasília).
  semana date not null,
  status text not null check (status in ('gerando', 'enviado', 'falhou')),
  tentativas integer not null default 1 check (tentativas between 1 and 2),
  analise_id text check (pg_catalog.char_length(analise_id) <= 80),
  email_id text check (pg_catalog.char_length(email_id) <= 100),
  erro text check (pg_catalog.char_length(erro) <= 300),
  custo_usd numeric(10, 4) check (custo_usd >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (workspace_id, semana)
);

alter table public.email_semanal enable row level security;
alter table public.envios_semanais enable row level security;
revoke all on public.email_semanal, public.envios_semanais from public, anon, authenticated;
grant select on public.email_semanal, public.envios_semanais to authenticated;
grant select on public.email_semanal, public.envios_semanais to service_role;
revoke insert, update, delete on public.email_semanal, public.envios_semanais from service_role;

create policy email_semanal_owner on public.email_semanal for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = email_semanal.workspace_id and w.owner_user_id = (select auth.uid())));
create policy envios_semanais_owner on public.envios_semanais for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = envios_semanais.workspace_id and w.owner_user_id = (select auth.uid())));

-- O founder liga, desliga ou muda a hora. Ligar de novo tira o descadastro. Devolve a linha, ou null sem dono.
create function public.salvar_email_semanal(p_actor_user_id uuid, p_workspace_id uuid, p_ligado boolean, p_hora integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.email_semanal%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_hora is not null and p_hora not between 0 and 23 then raise exception 'invalid hour' using errcode = '22023'; end if;
  insert into public.email_semanal as e(workspace_id, ligado, hora)
    values (p_workspace_id, coalesce(p_ligado, true), coalesce(p_hora, 9))
    on conflict (workspace_id) do update set
      ligado = coalesce(p_ligado, e.ligado),
      hora = coalesce(p_hora, e.hora),
      descadastrado_em = case when coalesce(p_ligado, e.ligado) then null else e.descadastrado_em end,
      atualizado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.salvar_email_semanal(uuid, uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.salvar_email_semanal(uuid, uuid, boolean, integer) to service_role;

-- Descadastro em um clique (token do e-mail conferido na rota): desliga e marca a data. Devolve se o workspace existe.
create function public.descadastrar_email_semanal(p_workspace_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.workspaces where id = p_workspace_id) then return false; end if;
  insert into public.email_semanal as e(workspace_id, ligado, descadastrado_em)
    values (p_workspace_id, false, pg_catalog.now())
    on conflict (workspace_id) do update set ligado = false, descadastrado_em = coalesce(e.descadastrado_em, pg_catalog.now()),
      atualizado_em = pg_catalog.now();
  return true;
end $$;
revoke all on function public.descadastrar_email_semanal(uuid) from public, anon, authenticated;
grant execute on function public.descadastrar_email_semanal(uuid) to service_role;

-- Trava do cron: reserva a semana da conta. true quando pode gerar agora: a primeira vez da semana, ou uma segunda e
-- última tentativa depois de uma falha. false quando já foi, está gerando ou já falhou duas vezes.
create function public.reservar_envio_semanal(p_workspace_id uuid, p_semana date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_linha public.envios_semanais%rowtype;
begin
  if p_workspace_id is null or p_semana is null then raise exception 'invalid week' using errcode = '22023'; end if;
  insert into public.envios_semanais(workspace_id, semana, status) values (p_workspace_id, p_semana, 'gerando')
    on conflict (workspace_id, semana) do nothing;
  if found then return true; end if;
  select * into v_linha from public.envios_semanais where workspace_id = p_workspace_id and semana = p_semana for update;
  -- Geração que ficou pendurada há mais de 30 minutos (função caiu) conta como falha.
  if v_linha.status = 'gerando' and v_linha.atualizado_em < pg_catalog.now() - interval '30 minutes' then v_linha.status := 'falhou'; end if;
  if v_linha.status = 'falhou' and v_linha.tentativas < 2 then
    update public.envios_semanais set status = 'gerando', tentativas = tentativas + 1, erro = null, atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and semana = p_semana;
    return true;
  end if;
  return false;
end $$;
revoke all on function public.reservar_envio_semanal(uuid, date) from public, anon, authenticated;
grant execute on function public.reservar_envio_semanal(uuid, date) to service_role;

-- Fecha o envio da semana: enviado (com a pauta, o id do e-mail e o custo) ou falhou (com o motivo curto).
create function public.concluir_envio_semanal(p_workspace_id uuid, p_semana date, p_status text, p_analise_id text,
  p_email_id text, p_erro text, p_custo_usd numeric) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  if coalesce(p_status, '') not in ('enviado', 'falhou') or pg_catalog.char_length(coalesce(p_analise_id, '')) > 80
    or pg_catalog.char_length(coalesce(p_email_id, '')) > 100 or (p_custo_usd is not null and p_custo_usd < 0)
  then raise exception 'invalid result' using errcode = '22023'; end if;
  update public.envios_semanais set status = p_status, analise_id = coalesce(p_analise_id, analise_id),
      email_id = coalesce(p_email_id, email_id), erro = pg_catalog.left(p_erro, 300),
      custo_usd = coalesce(custo_usd, 0) + coalesce(p_custo_usd, 0), atualizado_em = pg_catalog.now()
    where workspace_id = p_workspace_id and semana = p_semana
    returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function public.concluir_envio_semanal(uuid, date, text, text, text, text, numeric) from public, anon, authenticated;
grant execute on function public.concluir_envio_semanal(uuid, date, text, text, text, text, numeric) to service_role;
