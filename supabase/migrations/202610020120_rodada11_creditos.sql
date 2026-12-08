-- Rodada 11 (Forja): créditos do piloto. Sem pagamento: cada conta tem um saldo único de créditos e cada ação de IA
-- custa X créditos (tabela de preços). O Bruno edita tudo no /admin/creditos: saldo, valor mensal de cada conta,
-- crédito extra com motivo e o preço de cada ação. Renova todo mês no dia do convite (o saldo volta para o valor
-- mensal: o que sobrou do mês não acumula). Só aditiva.
-- Mesmo padrão da 202610020110: o dono lê pelo RLS (auth.uid()); escrita só pelas RPCs security definer, executadas
-- pela service role no servidor, que revalidam o dono. O débito é atômico (trava a linha da conta): dois pedidos ao
-- mesmo tempo nunca deixam o saldo negativo, e a mesma referência nunca é cobrada duas vezes.
-- O portão acesso_liberado não muda: o crédito é outra camada. Os limites por dia (workspace_frequency) seguem como
-- fusível.

-- Valor mensal padrão das contas novas (uma linha só).
create table public.creditos_config (
  id boolean primary key default true check (id),
  mensal_padrao integer not null default 100 check (mensal_padrao between 0 and 100000),
  atualizado_em timestamptz not null default now(),
  atualizado_por text check (atualizado_por is null or pg_catalog.char_length(atualizado_por) between 1 and 60)
);
insert into public.creditos_config(id) values (true);

-- Preço de cada ação, em créditos. Valores iniciais a partir do custo médio no custos_ia (1 crédito ~ US$ 0,04).
create table public.creditos_precos (
  acao text primary key check (acao ~ '^[a-z][a-z_]{2,39}$'),
  nome text not null check (pg_catalog.char_length(nome) between 1 and 80),
  creditos integer not null check (creditos between 0 and 10000),
  atualizado_em timestamptz not null default now(),
  atualizado_por text check (atualizado_por is null or pg_catalog.char_length(atualizado_por) between 1 and 60)
);
insert into public.creditos_precos(acao, nome, creditos) values
  ('pauta_nova', 'Pauta nova', 10),
  ('capa_ia', 'Capa por IA', 2),
  ('foto_founder_ia', 'Foto sua por IA', 2),
  ('pesquisa_concorrentes', 'Pesquisa de concorrentes', 4),
  ('ajuste_post', 'Ajuste de post ou arte', 1),
  ('video', 'Edição de vídeo', 3),
  ('analise_site', 'Análise do site', 1);

-- Créditos mensais do convite (null: o padrão da tabela). Vale quando a conta ganha a linha de créditos.
alter table public.convites add column creditos_mensais integer
  check (creditos_mensais is null or creditos_mensais between 0 and 100000);

-- Saldo de cada conta. renova_em é a próxima renovação; ciclo_desde, o começo do mês de créditos atual.
create table public.creditos_contas (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  saldo integer not null check (saldo >= 0),
  mensal integer not null check (mensal between 0 and 100000),
  dia_renovacao smallint not null check (dia_renovacao between 1 and 31),
  renova_em timestamptz not null,
  ciclo_desde timestamptz not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Livro de lançamentos: cada mudança de saldo, com o saldo depois dela. creditos < 0 é saída.
create table public.creditos_lancamentos (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tipo text not null check (tipo in ('inicial', 'mensal', 'debito', 'estorno', 'extra', 'ajuste')),
  creditos integer not null check (creditos between -100000 and 100000),
  saldo_depois integer not null check (saldo_depois >= 0),
  acao text check (acao is null or acao ~ '^[a-z][a-z_]{2,39}$'),
  referencia text check (referencia is null or pg_catalog.char_length(referencia) between 1 and 120),
  motivo text check (motivo is null or pg_catalog.char_length(motivo) between 1 and 300),
  quem text check (quem is null or pg_catalog.char_length(quem) between 1 and 60),
  criado_em timestamptz not null default now(),
  check ((tipo in ('debito', 'estorno')) = (referencia is not null))
);
-- A mesma referência (a mesma ação) só é cobrada e estornada uma vez.
create unique index creditos_debito_unico on public.creditos_lancamentos (workspace_id, referencia) where tipo = 'debito';
create unique index creditos_estorno_unico on public.creditos_lancamentos (workspace_id, referencia) where tipo = 'estorno';
create index creditos_lancamentos_conta on public.creditos_lancamentos (workspace_id, criado_em desc);

alter table public.creditos_config enable row level security;
alter table public.creditos_precos enable row level security;
alter table public.creditos_contas enable row level security;
alter table public.creditos_lancamentos enable row level security;

revoke all on public.creditos_config, public.creditos_precos, public.creditos_contas, public.creditos_lancamentos
  from public, anon, authenticated, service_role;
grant select on public.creditos_config, public.creditos_precos, public.creditos_contas, public.creditos_lancamentos to service_role;
grant select on public.creditos_precos, public.creditos_contas, public.creditos_lancamentos to authenticated;

create policy creditos_precos_leitura on public.creditos_precos for select to authenticated using (true);
create policy creditos_contas_owner on public.creditos_contas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = creditos_contas.workspace_id and w.owner_user_id = (select auth.uid())));
create policy creditos_lancamentos_owner on public.creditos_lancamentos for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = creditos_lancamentos.workspace_id and w.owner_user_id = (select auth.uid())));

-- Próxima renovação depois de p_depois, no dia p_dia de cada mês (horário de Brasília). Mês sem o dia (31 em
-- fevereiro) renova no último dia do mês.
create function public.creditos_proxima_renovacao(p_dia smallint, p_depois timestamptz) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_mes date := pg_catalog.date_trunc('month', p_depois at time zone 'America/Sao_Paulo')::date;
  v_ultimo integer; v_data date; v_quando timestamptz;
begin
  if p_dia is null or p_dia not between 1 and 31 or p_depois is null then raise exception 'invalid renewal input' using errcode = '22023'; end if;
  for i in 1..3 loop
    v_ultimo := extract(day from (v_mes + interval '1 month' - interval '1 day'))::integer;
    v_data := v_mes + (least(p_dia::integer, v_ultimo) - 1);
    v_quando := v_data::timestamp at time zone 'America/Sao_Paulo';
    if v_quando > p_depois then return v_quando; end if;
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  raise exception 'renewal not found';
end $$;
revoke all on function public.creditos_proxima_renovacao(smallint, timestamptz) from public, anon, authenticated;
grant execute on function public.creditos_proxima_renovacao(smallint, timestamptz) to service_role;

-- Interna: a linha de créditos da conta, travada para escrita. Conta sem linha (as que já existem) ganha agora o
-- valor mensal do convite (ou o padrão), com o dia do convite como dia de renovação (sem convite, o dia em que a
-- conta foi criada). Passou da data de renovação: o saldo volta para o valor mensal. Só as RPCs abaixo chamam.
create function public.creditos_preparar(p_workspace_id uuid) returns public.creditos_contas
language plpgsql security definer set search_path = '' as $$
declare
  v public.creditos_contas%rowtype; v_agora timestamptz := pg_catalog.now();
  v_mensal integer; v_base timestamptz; v_criada timestamptz; v_dia smallint; v_linhas integer;
begin
  select * into v from public.creditos_contas where workspace_id = p_workspace_id for update;
  if not found then
    select c.creditos_mensais, c.convidado_em, w.created_at into v_mensal, v_base, v_criada
      from public.workspaces w
      join auth.users u on u.id = w.owner_user_id
      left join public.convites c on c.email = pg_catalog.lower(u.email)
      where w.id = p_workspace_id;
    if v_criada is null then raise exception 'workspace unavailable' using errcode = '28000'; end if;
    if v_mensal is null then select mensal_padrao into v_mensal from public.creditos_config where id; end if;
    v_dia := extract(day from coalesce(v_base, v_criada) at time zone 'America/Sao_Paulo')::smallint;
    insert into public.creditos_contas(workspace_id, saldo, mensal, dia_renovacao, renova_em, ciclo_desde)
      values (p_workspace_id, coalesce(v_mensal, 0), coalesce(v_mensal, 0), v_dia,
        public.creditos_proxima_renovacao(v_dia, v_agora), v_agora)
      on conflict (workspace_id) do nothing;
    get diagnostics v_linhas = row_count;
    select * into v from public.creditos_contas where workspace_id = p_workspace_id for update;
    if v_linhas > 0 then
      insert into public.creditos_lancamentos(workspace_id, tipo, creditos, saldo_depois, motivo)
        values (p_workspace_id, 'inicial', v.saldo, v.saldo, 'Créditos do primeiro mês');
    end if;
  end if;
  if v.renova_em <= v_agora then
    insert into public.creditos_lancamentos(workspace_id, tipo, creditos, saldo_depois, motivo)
      values (p_workspace_id, 'mensal', v.mensal - v.saldo, v.mensal, 'Renovação do mês');
    update public.creditos_contas set saldo = mensal, ciclo_desde = v_agora,
      renova_em = public.creditos_proxima_renovacao(dia_renovacao, v_agora), atualizado_em = v_agora
      where workspace_id = p_workspace_id
      returning * into v;
  end if;
  return v;
end $$;
revoke all on function public.creditos_preparar(uuid) from public, anon, authenticated, service_role;

-- Créditos usados no mês atual (débitos menos estornos desde ciclo_desde).
create function public.creditos_consumo_do_ciclo(p_workspace_id uuid, p_desde timestamptz) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(-pg_catalog.sum(l.creditos), 0)::integer from public.creditos_lancamentos l
  where l.workspace_id = p_workspace_id and l.criado_em >= p_desde and l.tipo in ('debito', 'estorno');
$$;
revoke all on function public.creditos_consumo_do_ciclo(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Débito antes da ação. Preço lido da tabela (o servidor só diz a ação). Devolve status ok (cobrado, ou a mesma
-- referência já cobrada: repetido), sem_credito (nada muda) ou missing (a conta não é do dono).
create function public.creditos_debitar(p_actor_user_id uuid, p_workspace_id uuid, p_acao text, p_referencia text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.creditos_contas%rowtype; v_custo integer; v_ja integer;
begin
  if p_actor_user_id is null or p_workspace_id is null or coalesce(p_acao, '') !~ '^[a-z][a-z_]{2,39}$'
    or pg_catalog.char_length(coalesce(p_referencia, '')) not between 1 and 120
  then raise exception 'invalid credit input' using errcode = '22023'; end if;
  if not exists (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  select creditos into v_custo from public.creditos_precos where acao = p_acao;
  if not found then raise exception 'unknown credit action' using errcode = '22023'; end if;
  v := public.creditos_preparar(p_workspace_id);
  select -creditos into v_ja from public.creditos_lancamentos
    where workspace_id = p_workspace_id and referencia = p_referencia and tipo = 'debito';
  if found then
    return pg_catalog.jsonb_build_object('status', 'ok', 'repetido', true, 'custo', v_ja, 'saldo', v.saldo);
  end if;
  if v_custo = 0 then
    return pg_catalog.jsonb_build_object('status', 'ok', 'custo', 0, 'saldo', v.saldo);
  end if;
  if v.saldo < v_custo then
    return pg_catalog.jsonb_build_object('status', 'sem_credito', 'custo', v_custo, 'saldo', v.saldo);
  end if;
  update public.creditos_contas set saldo = saldo - v_custo, atualizado_em = pg_catalog.now()
    where workspace_id = p_workspace_id returning * into v;
  insert into public.creditos_lancamentos(workspace_id, tipo, creditos, saldo_depois, acao, referencia)
    values (p_workspace_id, 'debito', -v_custo, v.saldo, p_acao, p_referencia);
  return pg_catalog.jsonb_build_object('status', 'ok', 'custo', v_custo, 'saldo', v.saldo);
end $$;
revoke all on function public.creditos_debitar(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.creditos_debitar(uuid, uuid, text, text) to service_role;

-- Estorno da ação que falhou: devolve o débito daquela referência, uma vez só, se ainda for o mesmo mês de créditos
-- (depois da renovação o saldo já voltou para o mensal). true quando devolveu.
create function public.creditos_estornar(p_actor_user_id uuid, p_workspace_id uuid, p_referencia text, p_motivo text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare v public.creditos_contas%rowtype; d public.creditos_lancamentos%rowtype;
begin
  if p_actor_user_id is null or p_workspace_id is null or pg_catalog.char_length(coalesce(p_referencia, '')) not between 1 and 120
  then raise exception 'invalid credit input' using errcode = '22023'; end if;
  if not exists (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  v := public.creditos_preparar(p_workspace_id);
  select * into d from public.creditos_lancamentos
    where workspace_id = p_workspace_id and referencia = p_referencia and tipo = 'debito';
  if not found or d.criado_em < v.ciclo_desde then return false; end if;
  if exists (select 1 from public.creditos_lancamentos
    where workspace_id = p_workspace_id and referencia = p_referencia and tipo = 'estorno') then return false; end if;
  update public.creditos_contas set saldo = saldo - d.creditos, atualizado_em = pg_catalog.now()
    where workspace_id = p_workspace_id returning * into v;
  insert into public.creditos_lancamentos(workspace_id, tipo, creditos, saldo_depois, acao, referencia, motivo)
    values (p_workspace_id, 'estorno', -d.creditos, v.saldo, d.acao, p_referencia,
      nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_motivo, '')), 300), ''));
  return true;
end $$;
revoke all on function public.creditos_estornar(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.creditos_estornar(uuid, uuid, text, text) to service_role;

-- Saldo para o founder (o servidor confere a sessão e chama): saldo, mensal, próxima renovação e uso do mês.
create function public.creditos_ler(p_actor_user_id uuid, p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.creditos_contas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  v := public.creditos_preparar(p_workspace_id);
  return pg_catalog.jsonb_build_object('status', 'ok', 'saldo', v.saldo, 'mensal', v.mensal, 'renova_em', v.renova_em,
    'ciclo_desde', v.ciclo_desde, 'consumo', public.creditos_consumo_do_ciclo(p_workspace_id, v.ciclo_desde));
end $$;
revoke all on function public.creditos_ler(uuid, uuid) from public, anon, authenticated;
grant execute on function public.creditos_ler(uuid, uuid) to service_role;

-- ---------- /admin/creditos (só a service role, atrás da senha do admin) ----------

-- Todas as contas com saldo, mensal, uso do mês e o e-mail do dono. Conta sem linha ganha a linha aqui.
create function public.creditos_admin_contas() returns table (workspace_id uuid, email text, saldo integer,
  mensal integer, consumo integer, renova_em timestamptz, ciclo_desde timestamptz, criado_em timestamptz)
language plpgsql security definer set search_path = '' as $$
declare w_id uuid;
begin
  for w_id in select w.id from public.workspaces w order by w.created_at desc limit 2000 loop
    perform public.creditos_preparar(w_id);
  end loop;
  return query
    select c.workspace_id, pg_catalog.lower(u.email)::text, c.saldo, c.mensal,
      public.creditos_consumo_do_ciclo(c.workspace_id, c.ciclo_desde), c.renova_em, c.ciclo_desde, w.created_at
    from public.creditos_contas c
    join public.workspaces w on w.id = c.workspace_id
    left join auth.users u on u.id = w.owner_user_id
    order by w.created_at desc;
end $$;
revoke all on function public.creditos_admin_contas() from public, anon, authenticated;
grant execute on function public.creditos_admin_contas() to service_role;

-- Ajuste do Bruno: novo saldo e/ou novo valor mensal (null mantém), com motivo no livro.
create function public.creditos_admin_ajustar(p_workspace_id uuid, p_saldo integer, p_mensal integer, p_motivo text,
  p_quem text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.creditos_contas%rowtype; v_antes integer;
begin
  if p_workspace_id is null or (p_saldo is null and p_mensal is null)
    or (p_saldo is not null and p_saldo not between 0 and 100000) or (p_mensal is not null and p_mensal not between 0 and 100000)
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
  then raise exception 'invalid credit adjust' using errcode = '22023'; end if;
  v := public.creditos_preparar(p_workspace_id);
  v_antes := v.saldo;
  update public.creditos_contas set saldo = coalesce(p_saldo, saldo), mensal = coalesce(p_mensal, mensal),
    atualizado_em = pg_catalog.now() where workspace_id = p_workspace_id returning * into v;
  insert into public.creditos_lancamentos(workspace_id, tipo, creditos, saldo_depois, motivo, quem)
    values (p_workspace_id, 'ajuste', v.saldo - v_antes, v.saldo,
      coalesce(nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_motivo, '')), 300), ''),
        case when p_mensal is not null then 'Valor mensal: ' || p_mensal else 'Ajuste de saldo' end),
      pg_catalog.btrim(p_quem));
  return pg_catalog.jsonb_build_object('saldo', v.saldo, 'mensal', v.mensal);
end $$;
revoke all on function public.creditos_admin_ajustar(uuid, integer, integer, text, text) from public, anon, authenticated;
grant execute on function public.creditos_admin_ajustar(uuid, integer, integer, text, text) to service_role;

-- Crédito extra a qualquer hora, com motivo. Soma no saldo; vale até a próxima renovação.
create function public.creditos_admin_extra(p_workspace_id uuid, p_creditos integer, p_motivo text, p_quem text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v public.creditos_contas%rowtype;
begin
  if p_workspace_id is null or p_creditos is null or p_creditos not between 1 and 100000
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_motivo, ''))) not between 1 and 300
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
  then raise exception 'invalid credit extra' using errcode = '22023'; end if;
  v := public.creditos_preparar(p_workspace_id);
  if v.saldo + p_creditos > 100000 then raise exception 'credit balance too high' using errcode = '22023'; end if;
  update public.creditos_contas set saldo = saldo + p_creditos, atualizado_em = pg_catalog.now()
    where workspace_id = p_workspace_id returning * into v;
  insert into public.creditos_lancamentos(workspace_id, tipo, creditos, saldo_depois, motivo, quem)
    values (p_workspace_id, 'extra', p_creditos, v.saldo, pg_catalog.btrim(p_motivo), pg_catalog.btrim(p_quem));
  return v.saldo;
end $$;
revoke all on function public.creditos_admin_extra(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.creditos_admin_extra(uuid, integer, text, text) to service_role;

-- Preço de uma ação (só as que existem na tabela).
create function public.creditos_admin_preco(p_acao text, p_creditos integer, p_quem text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_linhas integer;
begin
  if p_creditos is null or p_creditos not between 0 and 10000
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
  then raise exception 'invalid credit price' using errcode = '22023'; end if;
  update public.creditos_precos set creditos = p_creditos, atualizado_em = pg_catalog.now(), atualizado_por = pg_catalog.btrim(p_quem)
    where acao = p_acao;
  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end $$;
revoke all on function public.creditos_admin_preco(text, integer, text) from public, anon, authenticated;
grant execute on function public.creditos_admin_preco(text, integer, text) to service_role;

-- Valor mensal padrão das contas novas.
create function public.creditos_admin_padrao(p_mensal integer, p_quem text) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if p_mensal is null or p_mensal not between 0 and 100000
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
  then raise exception 'invalid credit default' using errcode = '22023'; end if;
  update public.creditos_config set mensal_padrao = p_mensal, atualizado_em = pg_catalog.now(), atualizado_por = pg_catalog.btrim(p_quem)
    where id;
  return p_mensal;
end $$;
revoke all on function public.creditos_admin_padrao(integer, text) from public, anon, authenticated;
grant execute on function public.creditos_admin_padrao(integer, text) to service_role;

-- Créditos mensais dos convites (null volta ao padrão). Vale para quem ainda não tem a linha de créditos; quem já
-- tem muda o mensal no /admin/creditos.
create function public.creditos_definir_convites(p_emails text[], p_mensal integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_linhas integer;
begin
  if p_emails is null or pg_catalog.cardinality(p_emails) not between 1 and 200
    or (p_mensal is not null and p_mensal not between 0 and 100000)
  then raise exception 'invalid invite credits' using errcode = '22023'; end if;
  update public.convites set creditos_mensais = p_mensal
    where email = any (select pg_catalog.lower(pg_catalog.btrim(e)) from pg_catalog.unnest(p_emails) e);
  get diagnostics v_linhas = row_count;
  return v_linhas;
end $$;
revoke all on function public.creditos_definir_convites(text[], integer) from public, anon, authenticated;
grant execute on function public.creditos_definir_convites(text[], integer) to service_role;
