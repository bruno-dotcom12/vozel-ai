-- Rodada 8 (conta e acesso): só convidados até o pagamento. O Bruno aprova os e-mails em /admin/convites; sem convite
-- ativo, nada de conta nova e nada de /app. Só aditiva.
-- Uma linha por e-mail (sempre minúsculo). Revogar não apaga: marca revogado_em, e convidar de novo reativa a linha.
-- Ninguém do lado do cliente lê nem grava: só a service role, pelas funções abaixo (o /admin e o portão do servidor).
-- Depois do pagamento, acesso_liberado passa a olhar a assinatura ativa; a tabela de convites pode ficar como histórico.

create table public.convites (
  email text primary key check (
    email = pg_catalog.lower(pg_catalog.btrim(email))
    and pg_catalog.char_length(email) between 3 and 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  convidado_por text not null check (pg_catalog.char_length(convidado_por) between 1 and 60),
  convidado_em timestamptz not null default now(),
  revogado_em timestamptz,
  revogado_por text check (revogado_por is null or pg_catalog.char_length(revogado_por) between 1 and 60),
  check ((revogado_em is null) = (revogado_por is null))
);

create index convites_ativos on public.convites (convidado_em desc) where revogado_em is null;

alter table public.convites enable row level security;
revoke all on public.convites from public, anon, authenticated, service_role;
grant select on public.convites to service_role;

-- Convida uma lista de e-mails (até 200 por vez). E-mail revogado volta a valer. Devolve quantos ficaram ativos agora
-- (novos ou reativados); quem já estava ativo não conta nem muda.
create function public.convidar_emails(p_emails text[], p_quem text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_email text; v_total integer := 0; v_linhas integer;
begin
  if p_emails is null or pg_catalog.cardinality(p_emails) not between 1 and 200
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
  then raise exception 'invalid invite input' using errcode = '22023'; end if;
  foreach v_email in array p_emails loop
    v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(v_email, '')));
    if pg_catalog.char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    then raise exception 'invalid invite email' using errcode = '22023'; end if;
    insert into public.convites(email, convidado_por) values (v_email, pg_catalog.btrim(p_quem))
      on conflict (email) do update set convidado_por = excluded.convidado_por, convidado_em = pg_catalog.now(),
        revogado_em = null, revogado_por = null
      where public.convites.revogado_em is not null;
    get diagnostics v_linhas = row_count;
    v_total := v_total + v_linhas;
  end loop;
  return v_total;
end $$;
revoke all on function public.convidar_emails(text[], text) from public, anon, authenticated;
grant execute on function public.convidar_emails(text[], text) to service_role;

-- Revoga o convite ativo de um e-mail. true quando havia um ativo.
create function public.revogar_convite(p_email text, p_quem text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_linhas integer;
begin
  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_email, ''))) not between 3 and 254
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
  then raise exception 'invalid invite input' using errcode = '22023'; end if;
  update public.convites set revogado_em = pg_catalog.now(), revogado_por = pg_catalog.btrim(p_quem)
    where email = pg_catalog.lower(pg_catalog.btrim(p_email)) and revogado_em is null;
  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end $$;
revoke all on function public.revogar_convite(text, text) from public, anon, authenticated;
grant execute on function public.revogar_convite(text, text) to service_role;

-- Lista para o /admin: os convites (ativos e revogados), mais novos primeiro, com a marca de quem já tem conta.
create function public.listar_convites() returns table (email text, convidado_por text, convidado_em timestamptz,
  revogado_em timestamptz, tem_conta boolean)
language sql stable security definer set search_path = '' as $$
  select c.email, c.convidado_por, c.convidado_em, c.revogado_em,
    exists (select 1 from auth.users u where pg_catalog.lower(u.email) = c.email) as tem_conta
  from public.convites c
  order by c.revogado_em is not null, c.convidado_em desc
  limit 2000;
$$;
revoke all on function public.listar_convites() from public, anon, authenticated;
grant execute on function public.listar_convites() to service_role;

-- O e-mail tem convite ativo? Usada pelo cadastro antes do signUp.
create function public.convite_ativo(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.convites c
    where c.email = pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, ''))) and c.revogado_em is null
  );
$$;
revoke all on function public.convite_ativo(text) from public, anon, authenticated;
grant execute on function public.convite_ativo(text) to service_role;

-- Portão do app (src/lib/auth/acesso.ts): conta com e-mail verificado e convite ativo para esse e-mail.
-- Depois do pagamento, esta é a função que passa a conferir a assinatura ativa do workspace.
create function public.acesso_liberado(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    join public.convites c on c.email = pg_catalog.lower(u.email) and c.revogado_em is null
    where u.id = p_user_id and u.email_confirmed_at is not null and u.deleted_at is null
  );
$$;
revoke all on function public.acesso_liberado(uuid) from public, anon, authenticated;
grant execute on function public.acesso_liberado(uuid) to service_role;

-- Contas que já existem no Auth sem convite ativo (as de antes do portão e as de convite revogado), para o botão
-- "Convidar" do /admin. Contas novas sem convite não chegam aqui: o cadastro recusa e o Google apaga na volta.
create function public.contas_sem_convite() returns table (user_id uuid, email text, criado_em timestamptz,
  ultimo_acesso timestamptz, confirmado boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, pg_catalog.lower(u.email), u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null
  from auth.users u
  where u.email is not null and u.deleted_at is null
    and not exists (select 1 from public.convites c where c.email = pg_catalog.lower(u.email) and c.revogado_em is null)
  order by u.created_at desc
  limit 1000;
$$;
revoke all on function public.contas_sem_convite() from public, anon, authenticated;
grant execute on function public.contas_sem_convite() to service_role;
