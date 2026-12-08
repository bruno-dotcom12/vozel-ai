-- Rodada 6: a primeira leitura de um perfil também pede só 12 posts (media.limit(30) pesava ~5% do total_time do app
-- por consulta). Para acompanhar o peso real, cada coleta guarda o total_time médio que cada consulta somou. Só
-- aditiva: uma coluna nova e o registro da coleta refeito com a mesma assinatura.

alter table public.radar_coletas
  add column if not exists cota_tempo_por_consulta numeric check (cota_tempo_por_consulta >= 0);

create or replace function public.radar_registrar_coleta(p_id uuid, p_dados jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object' then raise exception 'invalid run' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.radar_coletas(fonte) values (p_dados->>'fonte') returning id into v_id;
    return v_id;
  end if;
  update public.radar_coletas set
    terminado_em = pg_catalog.now(),
    nichos = coalesce(array(select pg_catalog.jsonb_array_elements_text(p_dados->'nichos')), nichos),
    perfis_lidos = coalesce((p_dados->>'perfis_lidos')::integer, perfis_lidos),
    chamadas = coalesce((p_dados->>'chamadas')::integer, chamadas),
    posts_novos = coalesce((p_dados->>'posts_novos')::integer, posts_novos),
    virais_novos = coalesce((p_dados->>'virais_novos')::integer, virais_novos),
    falhas = coalesce((p_dados->>'falhas')::integer, falhas),
    analisados = coalesce((p_dados->>'analisados')::integer, analisados),
    custo_usd = coalesce((p_dados->>'custo_usd')::numeric, custo_usd),
    erro = nullif(pg_catalog.left(coalesce(p_dados->>'erro', ''), 500), ''),
    detalhes = coalesce((p_dados->>'detalhes')::integer, detalhes),
    cota_call_count = coalesce((p_dados->'cota'->>'call_count')::numeric, cota_call_count),
    cota_total_cputime = coalesce((p_dados->'cota'->>'total_cputime')::numeric, cota_total_cputime),
    cota_total_time = coalesce((p_dados->'cota'->>'total_time')::numeric, cota_total_time),
    cota_tempo_por_consulta = coalesce((p_dados->>'tempo_por_consulta')::numeric, cota_tempo_por_consulta)
    where id = p_id returning id into v_id;
  return v_id;
end $$;
revoke all on function public.radar_registrar_coleta(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.radar_registrar_coleta(uuid, jsonb) to service_role;
