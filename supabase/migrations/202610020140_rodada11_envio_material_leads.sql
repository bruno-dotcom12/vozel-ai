-- Rodada 11 (Forja, Onda C): comentário vira cliente, o backend do envio. Quem comenta a palavra do material aprovado
-- (material_dm, migração 202610020130) no post publicado recebe a DM pela Zernio (resposta privada ao comentário) com o
-- texto aprovado e o link /m/<token>. Uma DM por pessoa por post; nunca para a própria conta; fila com espaço entre os
-- envios de cada conta (limite da Meta e da Zernio); falha tenta de novo e, no fim, vira "precisa de você" na caixa.
-- DM ou comentário com intenção de compra (classe possivel_cliente) vira lead da aba Clientes, um por conversa.
-- Só aditiva. Mesmo padrão da 202610020110: o dono lê pelo RLS (auth.uid()); escrita só por RPC security definer,
-- executada pela service role no servidor (o webhook e o cron rodam como o dono), que revalida o dono.

-- ---------- Envios do material ----------

create table public.material_envios (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conta_id text not null check (pg_catalog.char_length(conta_id) between 1 and 100),
  mensagem_id uuid references public.caixa_mensagens(id) on delete set null,
  publicacao_id uuid references public.publicacoes(id) on delete set null,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 100),
  post_id text not null check (pg_catalog.char_length(post_id) between 1 and 100),
  palavra text not null check (palavra ~ '^[A-Z0-9]{3,30}$'),
  -- O comentário que pediu (a resposta privada é a ele) e o post na Zernio ou na rede.
  comentario_id_externo text not null check (pg_catalog.char_length(comentario_id_externo) between 1 and 200),
  post_ref text not null check (pg_catalog.char_length(post_ref) between 1 and 200),
  -- Quem pediu: o id na rede, ou o @ quando o id não veio. Uma DM por pessoa por post.
  autor_chave text not null check (pg_catalog.char_length(autor_chave) between 1 and 220),
  autor_id_externo text check (pg_catalog.char_length(autor_id_externo) <= 200),
  autor_usuario text check (pg_catalog.char_length(autor_usuario) <= 200),
  autor_nome text check (pg_catalog.char_length(autor_nome) <= 200),
  estado text not null default 'agendado' check (estado in ('agendado', 'enviando', 'enviado', 'falhou')),
  tentativas smallint not null default 0 check (tentativas between 0 and 10),
  enviar_em timestamptz not null default now(),
  enviado_em timestamptz,
  id_externo text check (pg_catalog.char_length(id_externo) <= 200),
  motivo text check (pg_catalog.char_length(motivo) <= 300),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint material_envio_um_por_pessoa unique (workspace_id, post_id, autor_chave)
);

create index material_envios_fila on public.material_envios (estado, enviar_em) where estado in ('agendado', 'enviando');
create index material_envios_conta on public.material_envios (conta_id, enviar_em);
create index material_envios_autor on public.material_envios (workspace_id, autor_id_externo) where autor_id_externo is not null;
create index material_envios_mensagem on public.material_envios (mensagem_id) where mensagem_id is not null;

alter table public.material_envios enable row level security;
revoke all on public.material_envios from public, anon, authenticated, service_role;
grant select on public.material_envios to authenticated, service_role;

create policy material_envios_owner on public.material_envios for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = material_envios.workspace_id and w.owner_user_id = (select auth.uid())));

-- Reserva o envio de um comentário com a palavra. Status: ok (com o envio e quando sai), repetido (essa pessoa já pediu
-- neste post), proprio (o comentário é da própria conta), sem_conta (conta não conectada no workspace) ou missing.
-- p_espaco_s: segundos entre dois envios da mesma conta (o servidor tira dos limites por minuto e por hora); com a
-- fila cheia, o envio fica agendado para depois do último, e o cron manda.
create function public.reservar_envio_material(p_actor_user_id uuid, p_workspace_id uuid, p_envio jsonb, p_espaco_s integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  linha public.material_envios%rowtype; v_conta text; v_usuario text; v_chave text; v_ultimo timestamptz;
  v_quando timestamptz := pg_catalog.now();
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_envio is null or pg_catalog.jsonb_typeof(p_envio) <> 'object' or pg_catalog.octet_length(p_envio::text) > 4000
    or p_espaco_s is null or p_espaco_s not between 0 and 3600
    or coalesce(p_envio->>'palavra', '') !~ '^[A-Z0-9]{3,30}$'
  then raise exception 'invalid material send' using errcode = '22023'; end if;
  v_conta := p_envio->>'conta_id';
  select r.usuario into v_usuario from public.redes_conectadas r
    where r.workspace_id = p_workspace_id and r.conta_id = v_conta and r.rede = 'instagram';
  if not found then return pg_catalog.jsonb_build_object('status', 'sem_conta'); end if;
  -- Nunca para a própria conta (o webhook já tira isOwnAccount; aqui confere o @).
  if nullif(p_envio->>'autor_usuario', '') is not null and v_usuario is not null
    and pg_catalog.lower(pg_catalog.ltrim(p_envio->>'autor_usuario', '@')) = pg_catalog.lower(pg_catalog.ltrim(v_usuario, '@'))
  then return pg_catalog.jsonb_build_object('status', 'proprio'); end if;
  v_chave := coalesce(nullif(p_envio->>'autor_id_externo', ''), 'u:' || pg_catalog.lower(pg_catalog.ltrim(nullif(p_envio->>'autor_usuario', ''), '@')));
  if v_chave is null then raise exception 'invalid material send author' using errcode = '22023'; end if;
  -- Uma conta por vez: o horário de saída de cada envio segue o anterior, sem corrida entre dois webhooks.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('material_envio:' || v_conta));
  select max(e.enviar_em) into v_ultimo from public.material_envios e
    where e.conta_id = v_conta and e.estado <> 'falhou' and e.enviar_em > pg_catalog.now() - interval '1 hour';
  if v_ultimo is not null then v_quando := greatest(v_quando, v_ultimo + pg_catalog.make_interval(secs => p_espaco_s)); end if;
  insert into public.material_envios(workspace_id, conta_id, mensagem_id, publicacao_id, analise_id, post_id, palavra,
    comentario_id_externo, post_ref, autor_chave, autor_id_externo, autor_usuario, autor_nome, enviar_em)
  values (p_workspace_id, v_conta,
    (select m.id from public.caixa_mensagens m where m.id = nullif(p_envio->>'mensagem_id', '')::uuid and m.workspace_id = p_workspace_id),
    (select p.id from public.publicacoes p where p.id = nullif(p_envio->>'publicacao_id', '')::uuid and p.workspace_id = p_workspace_id),
    p_envio->>'analise_id', p_envio->>'post_id', p_envio->>'palavra', p_envio->>'comentario_id_externo', p_envio->>'post_ref',
    v_chave, nullif(pg_catalog.left(p_envio->>'autor_id_externo', 200), ''),
    nullif(pg_catalog.left(pg_catalog.lower(pg_catalog.ltrim(p_envio->>'autor_usuario', '@')), 200), ''),
    nullif(pg_catalog.left(p_envio->>'autor_nome', 200), ''), v_quando)
  on conflict on constraint material_envio_um_por_pessoa do nothing
  returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'repetido'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'envio', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.reservar_envio_material(uuid, uuid, jsonb, integer) from public, anon, authenticated;
grant execute on function public.reservar_envio_material(uuid, uuid, jsonb, integer) to service_role;

-- Toma o envio para mandar (uma vez só: agendado e vencido vira "enviando", com mais uma tentativa). null: não é hora,
-- já saiu ou outro processo pegou.
create function public.tomar_envio_material(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.material_envios%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  update public.material_envios set estado = 'enviando', tentativas = tentativas + 1, atualizado_em = pg_catalog.now()
    where id = p_id and workspace_id = p_workspace_id and estado = 'agendado' and enviar_em <= pg_catalog.now()
      and tentativas < 10
    returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.tomar_envio_material(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.tomar_envio_material(uuid, uuid, uuid) to service_role;

-- Resultado de um envio que estava "enviando": enviado (com o id na rede), agendado de novo (nova tentativa em
-- p_proxima) ou falhou (com o motivo em português).
create function public.marcar_envio_material(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_estado text,
  p_id_externo text, p_motivo text, p_proxima timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.material_envios%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_estado not in ('enviado', 'agendado', 'falhou') or (p_estado = 'agendado' and p_proxima is null)
  then raise exception 'invalid material send state' using errcode = '22023'; end if;
  update public.material_envios set estado = p_estado, atualizado_em = pg_catalog.now(),
    id_externo = case when p_estado = 'enviado' then nullif(pg_catalog.left(p_id_externo, 200), '') else id_externo end,
    enviado_em = case when p_estado = 'enviado' then pg_catalog.now() else enviado_em end,
    enviar_em = case when p_estado = 'agendado' then p_proxima else enviar_em end,
    motivo = case when p_estado = 'enviado' then null else nullif(pg_catalog.left(p_motivo, 300), '') end
    where id = p_id and workspace_id = p_workspace_id and estado = 'enviando'
    returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.marcar_envio_material(uuid, uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.marcar_envio_material(uuid, uuid, uuid, text, text, text, timestamptz) to service_role;

-- Cron (sem sessão): envios agendados que venceram e os presos em "enviando" desde antes de p_presos_antes, com o dono.
create function public.material_envios_devidos(p_presos_antes timestamptz, p_limite integer) returns table (id uuid,
  workspace_id uuid, user_id uuid, preso boolean)
language sql stable security definer set search_path = '' as $$
  select e.id, e.workspace_id, w.owner_user_id, e.estado = 'enviando'
  from public.material_envios e join public.workspaces w on w.id = e.workspace_id
  where (e.estado = 'agendado' and e.enviar_em <= pg_catalog.now())
     or (e.estado = 'enviando' and e.atualizado_em < p_presos_antes)
  order by e.enviar_em
  limit least(greatest(coalesce(p_limite, 40), 1), 200);
$$;
revoke all on function public.material_envios_devidos(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.material_envios_devidos(timestamptz, integer) to service_role;

-- Preso em "enviando" (a função caiu no meio): falhou, porque a rede pode ter recebido (uma resposta privada por
-- comentário: mandar de novo daria erro ou DM dobrada).
create function public.fechar_envio_material_preso(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_antes timestamptz, p_motivo text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.material_envios%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  update public.material_envios set estado = 'falhou', motivo = nullif(pg_catalog.left(p_motivo, 300), ''), atualizado_em = pg_catalog.now()
    where id = p_id and workspace_id = p_workspace_id and estado = 'enviando' and atualizado_em < p_antes
    returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.fechar_envio_material_preso(uuid, uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.fechar_envio_material_preso(uuid, uuid, uuid, timestamptz, text) to service_role;

-- O material não saiu: a mensagem da caixa vai para "precisa de você" com o motivo nos avisos (sem repetir o aviso).
-- Não mexe em mensagem respondida ou ignorada pelo founder. true quando marcou.
create function public.caixa_material_nao_saiu(p_actor_user_id uuid, p_workspace_id uuid, p_mensagem_id uuid, p_aviso text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_linhas integer; v_aviso text := pg_catalog.left(pg_catalog.btrim(coalesce(p_aviso, '')), 300);
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  if v_aviso = '' then raise exception 'invalid notice' using errcode = '22023'; end if;
  update public.caixa_mensagens set estado = 'precisa_de_voce',
    avisos = case when avisos @> pg_catalog.jsonb_build_array(v_aviso) then avisos else avisos || pg_catalog.jsonb_build_array(v_aviso) end
    where id = p_mensagem_id and workspace_id = p_workspace_id and estado in ('nova', 'classificada', 'precisa_de_voce');
  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end $$;
revoke all on function public.caixa_material_nao_saiu(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.caixa_material_nao_saiu(uuid, uuid, uuid, text) to service_role;

-- ---------- Leads da aba Clientes ----------

create table public.leads_cliente (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- Uma conversa (dm) ou uma pessoa num post (comentário) vira um lead só.
  chave text not null check (pg_catalog.char_length(chave) between 1 and 300),
  nome text check (pg_catalog.char_length(nome) <= 200),
  perfil text check (pg_catalog.char_length(perfil) <= 200),
  rede text not null check (rede in ('instagram', 'linkedin', 'x', 'facebook')),
  post_id text check (pg_catalog.char_length(post_id) <= 100),
  analise_id text check (pg_catalog.char_length(analise_id) <= 100),
  post_titulo text check (pg_catalog.char_length(post_titulo) <= 300),
  pedido text not null check (pg_catalog.char_length(pedido) between 1 and 300),
  origem text not null check (origem in ('comentario', 'dm', 'whatsapp')),
  palavra text check (palavra is null or palavra ~ '^[A-Z0-9]{3,30}$'),
  conversa_id text check (pg_catalog.char_length(conversa_id) <= 200),
  mensagem_id uuid references public.caixa_mensagens(id) on delete set null,
  estado text not null default 'novo' check (estado in ('novo', 'respondido', 'arquivado')),
  criado_em timestamptz not null default now(),
  constraint leads_cliente_um_por_conversa unique (workspace_id, chave)
);

create index leads_cliente_recentes on public.leads_cliente (workspace_id, criado_em desc);

alter table public.leads_cliente enable row level security;
revoke all on public.leads_cliente from public, anon, authenticated, service_role;
grant select on public.leads_cliente to authenticated, service_role;

create policy leads_cliente_owner on public.leads_cliente for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = leads_cliente.workspace_id and w.owner_user_id = (select auth.uid())));

-- Registra um lead (a mesma conversa nunca vira dois). Sem post no pedido, procura o material que essa pessoa pediu
-- (pelo id na rede ou pelo @): é de lá que ela veio. Devolve {status: novo | existe, lead} ou {status: missing}.
create function public.registrar_lead(p_actor_user_id uuid, p_workspace_id uuid, p_lead jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.leads_cliente%rowtype; e public.material_envios%rowtype; v_post text; v_analise text; v_palavra text;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_lead is null or pg_catalog.jsonb_typeof(p_lead) <> 'object' or pg_catalog.octet_length(p_lead::text) > 4000
    or pg_catalog.char_length(coalesce(p_lead->>'chave', '')) not between 1 and 300
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_lead->>'pedido', ''))) = 0
  then raise exception 'invalid lead' using errcode = '22023'; end if;
  v_post := nullif(p_lead->>'post_id', ''); v_analise := nullif(p_lead->>'analise_id', ''); v_palavra := nullif(p_lead->>'palavra', '');
  if v_post is null then
    select * into e from public.material_envios m
      where m.workspace_id = p_workspace_id
        and ((nullif(p_lead->>'autor_id_externo', '') is not null and m.autor_id_externo = p_lead->>'autor_id_externo')
          or (nullif(p_lead->>'perfil', '') is not null and m.autor_usuario = pg_catalog.lower(pg_catalog.ltrim(p_lead->>'perfil', '@'))))
      order by m.criado_em desc limit 1;
    if found then v_post := e.post_id; v_analise := e.analise_id; v_palavra := coalesce(v_palavra, e.palavra); end if;
  end if;
  insert into public.leads_cliente(workspace_id, chave, nome, perfil, rede, post_id, analise_id, post_titulo, pedido, origem,
    palavra, conversa_id, mensagem_id)
  values (p_workspace_id, p_lead->>'chave', nullif(pg_catalog.left(p_lead->>'nome', 200), ''),
    nullif(pg_catalog.left(pg_catalog.ltrim(p_lead->>'perfil', '@'), 200), ''), coalesce(nullif(p_lead->>'rede', ''), 'instagram'),
    v_post, v_analise, nullif(pg_catalog.left(p_lead->>'post_titulo', 300), ''),
    pg_catalog.left(pg_catalog.btrim(p_lead->>'pedido'), 300), coalesce(nullif(p_lead->>'origem', ''), 'dm'),
    case when v_palavra ~ '^[A-Z0-9]{3,30}$' then v_palavra end, nullif(pg_catalog.left(p_lead->>'conversa_id', 200), ''),
    (select m.id from public.caixa_mensagens m where m.id = nullif(p_lead->>'mensagem_id', '')::uuid and m.workspace_id = p_workspace_id))
  on conflict on constraint leads_cliente_um_por_conversa do nothing
  returning * into linha;
  if linha.id is null then
    select * into linha from public.leads_cliente where workspace_id = p_workspace_id and chave = p_lead->>'chave';
    return pg_catalog.jsonb_build_object('status', 'existe', 'lead', pg_catalog.to_jsonb(linha));
  end if;
  return pg_catalog.jsonb_build_object('status', 'novo', 'lead', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.registrar_lead(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.registrar_lead(uuid, uuid, jsonb) to service_role;
