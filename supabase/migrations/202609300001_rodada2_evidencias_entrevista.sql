-- Rodada 2. Mesmo padrão das anteriores: o dono lê pelo RLS; escrita só por RPC security definer executada pela
-- service role no servidor, que revalida o dono.
-- 1. Decisão que deixa de ser "recusado" tira a evidência que ela deu às regras (o founder recusou e depois aprovou
--    para poder editar, e a evidência continuava contando). Regra que fica sem evidência nenhuma é apagada.
--    E a evidência que a IA tira depois da resposta só entra se a decisão ainda ensina (recusa ou edição).
-- 2. Entrevista sempre viva: mais 3 perguntas na entrevista da semana, até 3 pedidos por dia. O teto de perguntas
--    passa de 5 para 30 (afrouxar um check não mexe em linha nenhuma).

-- ---------- 1. Evidências ----------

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

-- Mesma função da 202609290002, com uma condição a mais: evidência de uma decisão (p_origem_id) só conta enquanto
-- ela ensina (recusa, ou post editado). Se o founder já mudou para aprovado sem edição, a regra não ganha nada.
create or replace function public.salvar_regra_aprendida(p_actor_user_id uuid, p_workspace_id uuid, p_perfil text,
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
  if p_origem_id is not null and not exists (select 1 from public.decisoes_posts d
      where d.id = p_origem_id and d.workspace_id = p_workspace_id and (d.decisao = 'recusado' or d.foi_editado))
  then return pg_catalog.jsonb_build_object('status', 'ignorada'); end if;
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

-- ---------- 2. Entrevista sempre viva ----------

alter table public.conta_entrevistas drop constraint conta_entrevistas_perguntas_lista;
alter table public.conta_entrevistas add constraint conta_entrevistas_perguntas_lista check (
  pg_catalog.jsonb_typeof(perguntas) = 'array'
  and pg_catalog.jsonb_array_length(perguntas) between 1 and 30
  and pg_catalog.octet_length(perguntas::text) <= 24000);
-- Pedidos de mais perguntas no dia (horário de Brasília, calculado no servidor).
alter table public.conta_entrevistas add column mais_dia date;
alter table public.conta_entrevistas add column mais_no_dia integer not null default 0 check (mais_no_dia >= 0);

-- Acrescenta perguntas à entrevista do dono e reabre. status "limite" quando o dia já teve p_limite_dia pedidos ou a
-- entrevista passaria de 30 perguntas; "missing" quando não é dele.
create function public.acrescentar_perguntas_entrevista(p_actor_user_id uuid, p_workspace_id uuid, p_entrevista_id uuid,
  p_dia date, p_perguntas jsonb, p_limite_dia integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_entrevistas%rowtype; v_item jsonb; v_ids text[];
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_entrevista_id is null or p_dia is null or p_limite_dia is null or p_limite_dia not between 1 and 20
    or p_perguntas is null or pg_catalog.jsonb_typeof(p_perguntas) <> 'array'
    or pg_catalog.jsonb_array_length(p_perguntas) not between 1 and 5
    or pg_catalog.octet_length(p_perguntas::text) > 8000
  then raise exception 'invalid interview extension' using errcode = '22023'; end if;
  select * into linha from public.conta_entrevistas where id = p_entrevista_id and workspace_id = p_workspace_id for update;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if (linha.mais_dia = p_dia and linha.mais_no_dia >= p_limite_dia)
    or pg_catalog.jsonb_array_length(linha.perguntas) + pg_catalog.jsonb_array_length(p_perguntas) > 30
  then return pg_catalog.jsonb_build_object('status', 'limite'); end if;
  v_ids := array(select q->>'id' from pg_catalog.jsonb_array_elements(linha.perguntas) q);
  for v_item in select value from pg_catalog.jsonb_array_elements(p_perguntas) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or exists (select 1 from pg_catalog.jsonb_object_keys(v_item) k where k not in ('id', 'texto', 'motivo'))
      or coalesce(v_item->>'id', '') !~ '^[a-z0-9-]{1,40}$'
      or (v_item->>'id') = any(v_ids)
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(v_item->>'texto', ''))) not between 1 and 500
      or pg_catalog.char_length(coalesce(v_item->>'motivo', '')) > 300
    then raise exception 'invalid interview question' using errcode = '22023'; end if;
    v_ids := v_ids || (v_item->>'id');
  end loop;
  update public.conta_entrevistas set
    perguntas = linha.perguntas || p_perguntas,
    status = 'aberta',
    mais_no_dia = case when linha.mais_dia = p_dia then linha.mais_no_dia + 1 else 1 end,
    mais_dia = p_dia,
    atualizado_em = pg_catalog.now()
    where id = linha.id
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'entrevista', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.acrescentar_perguntas_entrevista(uuid, uuid, uuid, date, jsonb, integer) from public, anon, authenticated;
grant execute on function public.acrescentar_perguntas_entrevista(uuid, uuid, uuid, date, jsonb, integer) to service_role;
