-- Histórias mais completas na memória: item do tipo historia ou cliente guarda começo, virada e fim (até 700
-- caracteres); os demais tipos continuam até 400. O trecho literal (texto_original) vai até 1500. Só aditiva:
-- os limites só crescem, então todo item já gravado continua válido e nada é reescrito.
-- Os checks da 202609280002 eram inline e receberam os nomes automáticos memoria_itens_texto_check e
-- memoria_itens_texto_original_check. O drop sem "if exists" é de propósito: com outro nome, a migração para
-- inteira em vez de deixar o teto antigo valendo. Valores iguais aos de src/lib/memoria/contrato.ts.

alter table public.memoria_itens drop constraint memoria_itens_texto_check;
alter table public.memoria_itens add constraint memoria_itens_texto_check check (
  pg_catalog.char_length(pg_catalog.btrim(texto))
    between 1 and (case when tipo in ('historia', 'cliente') then 700 else 400 end)) not valid;
alter table public.memoria_itens validate constraint memoria_itens_texto_check;

alter table public.memoria_itens drop constraint memoria_itens_texto_original_check;
alter table public.memoria_itens add constraint memoria_itens_texto_original_check check (
  pg_catalog.char_length(texto_original) <= 1500) not valid;
alter table public.memoria_itens validate constraint memoria_itens_texto_original_check;

-- Mesma assinatura e mesmo corpo da 202609280002; mudam só os tetos do texto (700 para historia e cliente,
-- 400 nos demais), do texto_original (1500) e do corpo do lote (itens maiores).
create or replace function public.inserir_memoria_itens(p_actor_user_id uuid, p_workspace_id uuid,
  p_fonte text, p_fonte_id text, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_id uuid; v_ids uuid[] := '{}'; v_emb extensions.vector(1024); v_total integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_fonte is null or p_fonte not in ('onboarding', 'fala', 'material', 'whatsapp_audio', 'whatsapp_texto', 'entrevista', 'site', 'manual')
    or (p_fonte_id is not null and pg_catalog.char_length(p_fonte_id) not between 1 and 200)
    or p_itens is null or pg_catalog.jsonb_typeof(p_itens) <> 'array'
    or pg_catalog.jsonb_array_length(p_itens) > 30
    or pg_catalog.octet_length(p_itens::text) > 1000000
  then raise exception 'invalid memory body' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_itens) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or coalesce(v_item->>'perfil', '') not in ('founder', 'empresa')
      or coalesce(v_item->>'tipo', '') not in ('historia', 'opiniao', 'prova', 'cliente', 'objecao', 'frase', 'bastidor', 'dado')
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(v_item->>'texto', '')))
        not between 1 and (case when v_item->>'tipo' in ('historia', 'cliente') then 700 else 400 end)
      or pg_catalog.char_length(coalesce(v_item->>'texto_original', '')) > 1500
      or coalesce(pg_catalog.jsonb_typeof(v_item->'embedding'), 'null') not in ('array', 'null')
    then raise exception 'invalid memory item' using errcode = '22023'; end if;
    v_emb := case when pg_catalog.jsonb_typeof(v_item->'embedding') = 'array'
      then (v_item->>'embedding')::extensions.vector(1024) else null end;
    v_id := null;
    insert into public.memoria_itens(workspace_id, perfil, tipo, texto, texto_original, fonte, fonte_id, embedding)
      values (p_workspace_id, v_item->>'perfil', v_item->>'tipo', pg_catalog.btrim(v_item->>'texto'),
        nullif(v_item->>'texto_original', ''), p_fonte, p_fonte_id, v_emb)
      on conflict (workspace_id, texto_hash) do nothing
      returning id into v_id;
    if v_id is not null then v_ids := v_ids || v_id; end if;
  end loop;
  v_total := coalesce(pg_catalog.array_length(v_ids, 1), 0);
  if p_fonte_id is not null then
    insert into public.memoria_fontes(workspace_id, fonte_id, fonte, itens) values (p_workspace_id, p_fonte_id, p_fonte, v_total)
      on conflict (workspace_id, fonte_id) do update
        set itens = public.memoria_fontes.itens + excluded.itens, processado_em = pg_catalog.now();
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'inseridos', v_total, 'ids', pg_catalog.to_jsonb(v_ids));
end $$;
revoke all on function public.inserir_memoria_itens(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.inserir_memoria_itens(uuid, uuid, text, text, jsonb) to service_role;

-- Mesma assinatura e mesmo corpo da 202609280002. Texto até 700 (o maior teto); com o tipo junto, o texto tem
-- de caber no teto do tipo. Sem o tipo, quem confere contra o tipo atual do item é o check da tabela, e a
-- violação sai como edição inválida (22023), igual às outras.
create or replace function public.editar_memoria_item(p_actor_user_id uuid, p_workspace_id uuid, p_item_id uuid,
  p_campos jsonb, p_embedding text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.memoria_itens%rowtype; v_texto boolean;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_item_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k where k not in ('texto', 'tipo', 'ativo'))
    or (p_campos ? 'texto' and pg_catalog.char_length(pg_catalog.btrim(coalesce(p_campos->>'texto', ''))) not between 1 and 700)
    or (p_campos ? 'texto' and p_campos ? 'tipo'
      and pg_catalog.char_length(pg_catalog.btrim(coalesce(p_campos->>'texto', '')))
        > (case when p_campos->>'tipo' in ('historia', 'cliente') then 700 else 400 end))
    or (p_campos ? 'tipo' and coalesce(p_campos->>'tipo', '') not in ('historia', 'opiniao', 'prova', 'cliente', 'objecao', 'frase', 'bastidor', 'dado'))
    or (p_campos ? 'ativo' and pg_catalog.jsonb_typeof(p_campos->'ativo') <> 'boolean')
    or (p_embedding is not null and pg_catalog.char_length(p_embedding) > 40000)
  then raise exception 'invalid memory edit' using errcode = '22023'; end if;
  v_texto := p_campos ? 'texto';
  begin
    update public.memoria_itens set
      texto = case when v_texto then pg_catalog.btrim(p_campos->>'texto') else texto end,
      embedding = case when v_texto then p_embedding::extensions.vector(1024) else embedding end,
      tipo = coalesce(p_campos->>'tipo', tipo),
      ativo = case when p_campos ? 'ativo' then (p_campos->>'ativo')::boolean else ativo end,
      atualizado_em = pg_catalog.now()
      where id = p_item_id and workspace_id = p_workspace_id
      returning * into linha;
  exception
    when unique_violation then
      return pg_catalog.jsonb_build_object('status', 'duplicado');
    when check_violation then
      raise exception 'invalid memory edit' using errcode = '22023';
  end;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'item', pg_catalog.to_jsonb(linha) - 'embedding' - 'texto_hash');
end $$;
revoke all on function public.editar_memoria_item(uuid, uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.editar_memoria_item(uuid, uuid, uuid, jsonb, text) to service_role;
