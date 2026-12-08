-- Rodada 5, Frente B5: fotos novas do founder criadas por IA a partir das fotos dele (docs/rodada-5-rosto-do-founder.md).
-- Só aditiva, no padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security definer executada pela
-- service role no servidor, que revalida o dono. Service role sem insert/update/delete direto.
--  - rosto_consentimentos: o consentimento explícito do founder, com a versão do texto aceito e a data; revogável.
--  - rosto_geradas: cada foto pedida (gerando → pendente → aprovada/recusada, ou erro), com estilo, referências usadas,
--    prompt, provedor, modelo, qualidade e custo. O arquivo fica no bucket privado "founders", em
--    midias/<workspace>/<id>.jpg; só quando o founder APROVA a foto vira mídia da biblioteca (origem "gerada_ia",
--    mesmo id), e só então pode entrar num post.
--  - rosto_vagas: contador global por minuto das chamadas ao provedor de imagem (a conta OpenAI aceita 5 pedidos por
--    minuto com imagem de entrada): as gerações entram em fila em vez de disparar em paralelo às cegas.

-- A biblioteca passa a aceitar a origem "gerada_ia" (a lista só cresce).
alter table public.midias drop constraint if exists midias_origem_check;
alter table public.midias add constraint midias_origem_check check (origem in ('upload', 'site', 'instagram', 'gerada_ia'));

create table public.rosto_consentimentos (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  versao text not null check (pg_catalog.char_length(versao) between 1 and 40),
  dado_em timestamptz not null default now(),
  -- null: vale. Preenchido: revogado (gerar para; dar de novo apaga a revogação e guarda a nova versão e data).
  revogado_em timestamptz
);

create table public.rosto_geradas (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  estilo text not null check (pg_catalog.char_length(estilo) between 1 and 60),
  base_midia_id uuid,
  -- Mídias que serviram de referência (fotos "Sou eu"); a revogação limpa.
  referencias uuid[] not null default '{}',
  prompt text not null check (pg_catalog.char_length(prompt) between 1 and 4000),
  provedor text not null check (pg_catalog.char_length(provedor) between 1 and 40),
  modelo text not null check (pg_catalog.char_length(modelo) between 1 and 60),
  qualidade text not null check (pg_catalog.char_length(qualidade) between 1 and 20),
  estado text not null default 'gerando' check (estado in ('gerando', 'pendente', 'aprovada', 'recusada', 'erro')),
  erro text check (pg_catalog.char_length(erro) <= 200),
  custo_usd numeric(10, 4) check (custo_usd is null or custo_usd >= 0),
  segundos numeric(6, 1),
  caminho text check (caminho is null or pg_catalog.char_length(caminho) <= 300),
  largura integer check (largura is null or largura between 1 and 10000),
  altura integer check (altura is null or altura between 1 and 10000),
  bytes integer check (bytes is null or bytes between 1 and 16777216),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  dhash text check (dhash is null or dhash ~ '^[0-9a-f]{16}$'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint rosto_geradas_caminho_do_workspace check (
    caminho is null or caminho = 'midias/' || workspace_id::text || '/' || id::text || '.jpg')
);

create index rosto_geradas_workspace on public.rosto_geradas (workspace_id, criado_em desc);

create table public.rosto_vagas (
  minuto timestamptz primary key,
  usadas integer not null check (usadas >= 0)
);

alter table public.rosto_consentimentos enable row level security;
alter table public.rosto_geradas enable row level security;
alter table public.rosto_vagas enable row level security;

revoke all on public.rosto_consentimentos, public.rosto_geradas, public.rosto_vagas from public, anon, authenticated;
grant select on public.rosto_consentimentos, public.rosto_geradas to authenticated;
grant select on public.rosto_consentimentos, public.rosto_geradas to service_role;
revoke insert, update, delete on public.rosto_consentimentos, public.rosto_geradas from service_role;
revoke all on public.rosto_vagas from service_role;

create policy rosto_consentimentos_owner on public.rosto_consentimentos for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = rosto_consentimentos.workspace_id and w.owner_user_id = (select auth.uid())));
create policy rosto_geradas_owner on public.rosto_geradas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = rosto_geradas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Dá (ou renova) o consentimento com a versão do texto aceito.
create function public.dar_consentimento_rosto(p_actor_user_id uuid, p_workspace_id uuid, p_versao text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.rosto_consentimentos%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_versao is null or pg_catalog.char_length(p_versao) not between 1 and 40
  then raise exception 'invalid consent version' using errcode = '22023'; end if;
  insert into public.rosto_consentimentos(workspace_id, versao, dado_em, revogado_em)
    values (p_workspace_id, p_versao, pg_catalog.now(), null)
    on conflict (workspace_id) do update set versao = excluded.versao, dado_em = excluded.dado_em, revogado_em = null
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'consentimento', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.dar_consentimento_rosto(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.dar_consentimento_rosto(uuid, uuid, text) to service_role;

-- Revoga: para de gerar, apaga as fotos criadas que não foram aprovadas (devolve os caminhos para o servidor apagar
-- os arquivos) e limpa as referências guardadas nas que ficam. As aprovadas já são mídias da pessoa e ficam.
create function public.revogar_consentimento_rosto(p_actor_user_id uuid, p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caminhos text[]; v_n integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  update public.rosto_consentimentos set revogado_em = pg_catalog.now()
    where workspace_id = p_workspace_id and revogado_em is null;
  with apagadas as (
    delete from public.rosto_geradas where workspace_id = p_workspace_id and estado <> 'aprovada' returning caminho
  ) select coalesce(pg_catalog.array_agg(caminho) filter (where caminho is not null), '{}'), pg_catalog.count(*)::integer
    into v_caminhos, v_n from apagadas;
  update public.rosto_geradas set referencias = '{}', atualizado_em = pg_catalog.now() where workspace_id = p_workspace_id;
  return pg_catalog.jsonb_build_object('status', 'ok', 'caminhos', pg_catalog.to_jsonb(v_caminhos),
    'apagadas', v_n);
end $$;
revoke all on function public.revogar_consentimento_rosto(uuid, uuid) from public, anon, authenticated;
grant execute on function public.revogar_consentimento_rosto(uuid, uuid) to service_role;

-- Registra os pedidos ("gerando"). Recusa sem consentimento válido e acima dos limites da conta (por hora e no mês,
-- contando o que não deu erro). p_itens: [{id, estilo, base_midia_id, referencias, prompt, provedor, modelo, qualidade}].
create function public.criar_rosto_geradas(p_actor_user_id uuid, p_workspace_id uuid, p_itens jsonb,
  p_limite_hora integer, p_limite_mes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_hora integer; v_mes integer; v_n integer; v_ids uuid[] := '{}';
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_itens is null or pg_catalog.jsonb_typeof(p_itens) <> 'array'
    or pg_catalog.jsonb_array_length(p_itens) not between 1 and 8
    or p_limite_hora is null or p_limite_hora not between 1 and 100
    or p_limite_mes is null or p_limite_mes not between 1 and 1000
  then raise exception 'invalid generation body' using errcode = '22023'; end if;
  -- Um pedido por vez por conta: dois cliques ao mesmo tempo não furam o limite.
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if not exists (select 1 from public.rosto_consentimentos where workspace_id = p_workspace_id and revogado_em is null)
  then return pg_catalog.jsonb_build_object('status', 'sem_consentimento'); end if;
  v_n := pg_catalog.jsonb_array_length(p_itens);
  select pg_catalog.count(*) into v_hora from public.rosto_geradas
    where workspace_id = p_workspace_id and estado <> 'erro' and criado_em > pg_catalog.now() - interval '1 hour';
  select pg_catalog.count(*) into v_mes from public.rosto_geradas
    where workspace_id = p_workspace_id and estado <> 'erro'
      and criado_em >= pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  if v_hora + v_n > p_limite_hora then return pg_catalog.jsonb_build_object('status', 'limite_hora', 'usados', v_hora); end if;
  if v_mes + v_n > p_limite_mes then return pg_catalog.jsonb_build_object('status', 'limite_mes', 'usados', v_mes); end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_itens) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or coalesce(v_item->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or pg_catalog.jsonb_typeof(v_item->'referencias') <> 'array'
      or pg_catalog.jsonb_array_length(v_item->'referencias') not between 1 and 4
    then raise exception 'invalid generation item' using errcode = '22023'; end if;
    -- Referência só foto enviada pela pessoa e marcada "Sou eu" (ou reconhecida com confiança alta), da própria conta.
    if exists (select 1 from pg_catalog.jsonb_array_elements_text(v_item->'referencias') r
      where not exists (select 1 from public.midias m where m.id = r::uuid and m.workspace_id = p_workspace_id
        and m.origem = 'upload' and coalesce(m.marcacao, '') <> 'nao_usar'
        and (m.marcacao = 'founder' or m.analise->>'pessoas' = 'founder')))
    then return pg_catalog.jsonb_build_object('status', 'referencia_invalida'); end if;
    if nullif(v_item->>'base_midia_id', '') is not null and not exists (select 1 from public.midias m
      where m.id = (v_item->>'base_midia_id')::uuid and m.workspace_id = p_workspace_id)
    then return pg_catalog.jsonb_build_object('status', 'referencia_invalida'); end if;
    insert into public.rosto_geradas(id, workspace_id, estilo, base_midia_id, referencias, prompt, provedor, modelo, qualidade)
      values ((v_item->>'id')::uuid, p_workspace_id, v_item->>'estilo', nullif(v_item->>'base_midia_id', '')::uuid,
        array(select pg_catalog.jsonb_array_elements_text(v_item->'referencias')::uuid),
        v_item->>'prompt', v_item->>'provedor', v_item->>'modelo', v_item->>'qualidade');
    v_ids := v_ids || (v_item->>'id')::uuid;
  end loop;
  return pg_catalog.jsonb_build_object('status', 'ok', 'geradas',
    (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g) order by g.criado_em) from public.rosto_geradas g where g.id = any(v_ids)));
end $$;
revoke all on function public.criar_rosto_geradas(uuid, uuid, jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.criar_rosto_geradas(uuid, uuid, jsonb, integer, integer) to service_role;

-- Resultado da geração: "pendente" com o arquivo (e o custo), ou "erro". Só sai de "gerando".
create function public.concluir_rosto_gerada(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.rosto_geradas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('estado', 'erro', 'custo_usd', 'segundos', 'caminho', 'largura', 'altura', 'bytes', 'sha256', 'dhash'))
    or coalesce(p_campos->>'estado', '') not in ('pendente', 'erro')
    or (p_campos->>'estado' = 'pendente' and (p_campos->>'caminho' is null or pg_catalog.jsonb_typeof(p_campos->'largura') <> 'number'))
  then raise exception 'invalid generation result' using errcode = '22023'; end if;
  update public.rosto_geradas set
    estado = p_campos->>'estado',
    erro = case when p_campos->>'estado' = 'erro' then coalesce(nullif(p_campos->>'erro', ''), 'falhou') else null end,
    custo_usd = coalesce((p_campos->>'custo_usd')::numeric, custo_usd),
    segundos = coalesce((p_campos->>'segundos')::numeric, segundos),
    caminho = coalesce(p_campos->>'caminho', caminho),
    largura = coalesce((p_campos->>'largura')::integer, largura),
    altura = coalesce((p_campos->>'altura')::integer, altura),
    bytes = coalesce((p_campos->>'bytes')::integer, bytes),
    sha256 = coalesce(p_campos->>'sha256', sha256),
    dhash = coalesce(p_campos->>'dhash', dhash),
    atualizado_em = pg_catalog.now()
    where id = p_id and workspace_id = p_workspace_id and estado = 'gerando'
    returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'gerada', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.concluir_rosto_gerada(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.concluir_rosto_gerada(uuid, uuid, uuid, jsonb) to service_role;

-- O founder decide. Aprovar uma "pendente" cria a mídia da biblioteca (mesmo id, origem "gerada_ia", "pendente" para a
-- análise); recusar marca "recusada" (o servidor apaga o arquivo). Aprovada pode voltar a recusada (sai da biblioteca).
create function public.decidir_rosto_gerada(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_decisao text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.rosto_geradas%rowtype; v_midia boolean := false;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_id is null or p_decisao is null or p_decisao not in ('aprovada', 'recusada')
  then raise exception 'invalid decision' using errcode = '22023'; end if;
  select * into linha from public.rosto_geradas where id = p_id and workspace_id = p_workspace_id for update;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if linha.estado not in ('pendente', 'aprovada', 'recusada') then return pg_catalog.jsonb_build_object('status', 'estado_invalido'); end if;
  if p_decisao = 'aprovada' then
    if linha.estado = 'recusada' or linha.caminho is null then return pg_catalog.jsonb_build_object('status', 'estado_invalido'); end if;
    insert into public.midias(id, workspace_id, origem, caminho, largura, altura, bytes, sha256, dhash)
      values (linha.id, p_workspace_id, 'gerada_ia', linha.caminho, linha.largura, linha.altura, linha.bytes, linha.sha256, linha.dhash)
      on conflict do nothing;
    v_midia := found;
  else
    delete from public.midias where id = linha.id and workspace_id = p_workspace_id and origem = 'gerada_ia';
  end if;
  update public.rosto_geradas set estado = p_decisao, atualizado_em = pg_catalog.now() where id = linha.id returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'gerada', pg_catalog.to_jsonb(linha), 'midia_criada', v_midia);
end $$;
revoke all on function public.decidir_rosto_gerada(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.decidir_rosto_gerada(uuid, uuid, uuid, text) to service_role;

-- Apaga uma foto criada (e a mídia, se já era aprovada). Devolve o caminho para o servidor apagar o arquivo.
create function public.apagar_rosto_gerada(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caminho text; v_achou boolean;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  delete from public.midias where id = p_id and workspace_id = p_workspace_id and origem = 'gerada_ia';
  delete from public.rosto_geradas where id = p_id and workspace_id = p_workspace_id returning caminho into v_caminho;
  v_achou := found;
  if not v_achou then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'caminho', v_caminho);
end $$;
revoke all on function public.apagar_rosto_gerada(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_rosto_gerada(uuid, uuid, uuid) to service_role;

-- Vaga global na janela do minuto corrente para uma chamada ao provedor de imagem. false: o minuto encheu (a fila
-- espera o próximo). Sem dono: o limite é da conta do provedor, para todas as contas do app.
create function public.reservar_vaga_imagem(p_limite integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_minuto timestamptz; v_usadas integer;
begin
  if p_limite is null or p_limite not between 1 and 100 then raise exception 'invalid slot limit' using errcode = '22023'; end if;
  v_minuto := pg_catalog.date_trunc('minute', pg_catalog.now());
  insert into public.rosto_vagas(minuto, usadas) values (v_minuto, 1)
    on conflict (minuto) do update set usadas = public.rosto_vagas.usadas + 1 where public.rosto_vagas.usadas < p_limite
    returning usadas into v_usadas;
  delete from public.rosto_vagas where minuto < v_minuto - interval '1 hour';
  return v_usadas is not null;
end $$;
revoke all on function public.reservar_vaga_imagem(integer) from public, anon, authenticated;
grant execute on function public.reservar_vaga_imagem(integer) to service_role;
