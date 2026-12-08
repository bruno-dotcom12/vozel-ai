-- Correção: GREATEST é uma construção do SQL, não uma função, então "pg_catalog.greatest(...)" não existe e dá erro
-- ao rodar ("function pg_catalog.greatest(integer, integer) does not exist"). Isso quebrava apagar_decisao_post
-- (202609300030) e o trecho de salvar_decisao_post (202609300001/0002) que tira a evidência das regras quando uma
-- recusa vira aprovação ou edição: recusar e depois aprovar o mesmo post falhava ao gravar. Só aditiva: as duas
-- funções de novo, com "greatest" sem esquema. Em salvar_decisao_post, também só somem as regras que a decisão
-- alimentou e zeraram (antes, qualquer regra da conta com evidência zero), a mesma correção da 202609300030.

create or replace function public.salvar_decisao_post(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb, p_embedding text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_motivos text[]; v_controle boolean; v_anterior text; v_zeradas uuid[]; linha public.decisoes_posts%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.char_length(coalesce(p_dados->>'analise_id', '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_dados->>'post_id', '')) not between 1 and 80
    or coalesce(p_dados->>'perfil', '') not in ('founder', 'empresa')
    or coalesce(p_dados->>'decisao', '') not in ('aprovado', 'recusado', 'editado')
    or coalesce(p_dados->>'tipo', 'post') not in ('post', 'roteiro')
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
  insert into public.decisoes_posts as d(workspace_id, tipo, analise_id, post_id, perfil, decisao, primeira_decisao, motivos,
      motivo_livre, post, edicao, embedding, controle)
    values (p_workspace_id, coalesce(p_dados->>'tipo', 'post'), p_dados->>'analise_id', p_dados->>'post_id', p_dados->>'perfil', p_dados->>'decisao',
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
    with afetadas as (
      update public.regras_aprendidas set
        evidencias = greatest(evidencias - 1, 0),
        peso = greatest(peso - 1, 0),
        origem_ids = pg_catalog.array_remove(origem_ids, linha.id),
        atualizado_em = pg_catalog.now()
        where workspace_id = p_workspace_id and linha.id = any(origem_ids)
        returning id, evidencias
    ) select coalesce(pg_catalog.array_agg(id) filter (where evidencias = 0), '{}') into v_zeradas from afetadas;
    delete from public.regras_aprendidas where workspace_id = p_workspace_id and id = any(v_zeradas);
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', linha.id, 'controle', linha.controle,
    'primeira_decisao', linha.primeira_decisao);
end $$;
revoke all on function public.salvar_decisao_post(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.salvar_decisao_post(uuid, uuid, jsonb, text) to service_role;

create or replace function public.apagar_decisao_post(p_actor_user_id uuid, p_workspace_id uuid, p_tipo text, p_analise_id text,
  p_post_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_zeradas uuid[];
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  if coalesce(p_tipo, '') not in ('post', 'roteiro')
    or pg_catalog.char_length(coalesce(p_analise_id, '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_post_id, '')) not between 1 and 80
  then raise exception 'invalid decision' using errcode = '22023'; end if;
  delete from public.decisoes_posts
    where workspace_id = p_workspace_id and tipo = p_tipo and analise_id = p_analise_id and post_id = p_post_id
    returning id into v_id;
  if v_id is null then return false; end if;
  -- Só as regras que esta decisão alimentou perdem a evidência; das que ficarem sem nenhuma, só essas somem.
  -- Dois comandos: num só, o delete não veria a linha atualizada pelo update do mesmo comando.
  with afetadas as (
    update public.regras_aprendidas set
      evidencias = greatest(evidencias - 1, 0),
      peso = greatest(peso - 1, 0),
      origem_ids = pg_catalog.array_remove(origem_ids, v_id),
      atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and v_id = any(origem_ids)
      returning id, evidencias
  ) select coalesce(pg_catalog.array_agg(id) filter (where evidencias = 0), '{}') into v_zeradas from afetadas;
  delete from public.regras_aprendidas where workspace_id = p_workspace_id and id = any(v_zeradas);
  return true;
end $$;
revoke all on function public.apagar_decisao_post(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.apagar_decisao_post(uuid, uuid, text, text, text) to service_role;
