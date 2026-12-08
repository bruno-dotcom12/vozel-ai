-- Rodada 8 (A1): o perfil pessoal do founder entra como conta de autoridade, ao lado da conta da empresa. Uma conta por
-- rede e por papel no workspace (Instagram da empresa + Instagram Creator pessoal; LinkedIn pessoal + página), e o
-- founder escolhe, por peça, para qual conta ela vai. Também a situação da conta (o webhook account.disconnected da
-- Zernio marca "reconectar"). Só aditiva para os dados; aplicada pelo Maestro.
-- 1) redes_conectadas.papel ('empresa' | 'pessoal'). As linhas que já existem ganham o papel que tinham na Rodada 5:
--    LinkedIn pessoal e Instagram da empresa.
-- 2) A unicidade passa de (workspace, rede) para (workspace, rede, papel), e a mesma conta da Zernio não entra duas
--    vezes no workspace.
-- 3) redes_conectadas.situacao ('ativa' | 'reconectar'), com o motivo e a hora.
-- 4) salvar_conta_de_rede (com o papel) e salvar_rede_conectada reescrita por cima dela, com a mesma assinatura (o
--    código de antes continua funcionando até o deploy). marcar_situacao_da_rede para o webhook (sem dono, como
--    atualizar_publicacao_zernio: a rota confere a assinatura HMAC antes).
-- 5) Uma publicação ativa por post, rede e CONTA (antes: por post e rede), para a mesma peça poder ir ao Instagram da
--    empresa e ao pessoal. Na mesma conta, segue no máximo uma.

alter table public.redes_conectadas add column papel text not null default 'empresa' check (papel in ('empresa', 'pessoal'));
update public.redes_conectadas set papel = 'pessoal' where rede = 'linkedin';

alter table public.redes_conectadas add column situacao text not null default 'ativa' check (situacao in ('ativa', 'reconectar'));
alter table public.redes_conectadas add column situacao_motivo text check (pg_catalog.char_length(situacao_motivo) <= 300);
alter table public.redes_conectadas add column situacao_em timestamptz;

alter table public.redes_conectadas add constraint redes_conectadas_uma_por_papel unique (workspace_id, rede, papel);
alter table public.redes_conectadas drop constraint redes_conectadas_uma_por_rede;
create unique index redes_conectadas_conta_unica on public.redes_conectadas (workspace_id, conta_id);
-- O webhook acha a conta pelo id da Zernio.
create index redes_conectadas_conta on public.redes_conectadas (conta_id);

create unique index publicacoes_uma_ativa_por_conta on public.publicacoes (workspace_id, analise_id, post_id, rede, conta_id)
  where estado in ('agendado', 'publicando', 'publicado');
drop index public.publicacoes_uma_ativa;

-- Guarda a conta conectada da rede no papel pedido (troca a anterior do mesmo papel; a mesma conta em outro papel sai
-- de lá). Volta à situação 'ativa'. Devolve a linha, ou null sem dono.
create function public.salvar_conta_de_rede(p_actor_user_id uuid, p_workspace_id uuid, p_rede text, p_papel text,
  p_conta_id text, p_nome text, p_usuario text, p_foto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.redes_conectadas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if coalesce(p_rede, '') not in ('linkedin', 'instagram') or coalesce(p_papel, '') not in ('empresa', 'pessoal')
    or pg_catalog.char_length(coalesce(p_conta_id, '')) not between 1 and 100
    or pg_catalog.char_length(coalesce(p_nome, '')) > 200 or pg_catalog.char_length(coalesce(p_usuario, '')) > 200
    or pg_catalog.char_length(coalesce(p_foto, '')) > 2000
  then raise exception 'invalid account' using errcode = '22023'; end if;
  delete from public.redes_conectadas
    where workspace_id = p_workspace_id and conta_id = p_conta_id and (rede <> p_rede or papel <> p_papel);
  insert into public.redes_conectadas as r(workspace_id, rede, papel, conta_id, nome, usuario, foto)
    values (p_workspace_id, p_rede, p_papel, p_conta_id, nullif(p_nome, ''), nullif(p_usuario, ''), nullif(p_foto, ''))
    on conflict (workspace_id, rede, papel) do update set conta_id = excluded.conta_id, nome = excluded.nome,
      usuario = excluded.usuario, foto = excluded.foto, conectado_em = pg_catalog.now(),
      situacao = 'ativa', situacao_motivo = null, situacao_em = null
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.salvar_conta_de_rede(uuid, uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.salvar_conta_de_rede(uuid, uuid, text, text, text, text, text, text) to service_role;

-- A de antes (Rodada 5), com a mesma assinatura: o papel de sempre de cada rede.
create or replace function public.salvar_rede_conectada(p_actor_user_id uuid, p_workspace_id uuid, p_rede text, p_conta_id text,
  p_nome text, p_usuario text, p_foto text) returns jsonb
language sql security definer set search_path = '' as $$
  select public.salvar_conta_de_rede(p_actor_user_id, p_workspace_id, p_rede,
    case when p_rede = 'linkedin' then 'pessoal' else 'empresa' end, p_conta_id, p_nome, p_usuario, p_foto)
$$;
revoke all on function public.salvar_rede_conectada(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.salvar_rede_conectada(uuid, uuid, text, text, text, text, text) to service_role;

-- Webhook da Zernio (account.disconnected / account.connected): marca a situação de todas as linhas com essa conta.
-- Devolve quantas mudou.
create function public.marcar_situacao_da_rede(p_conta_id text, p_situacao text, p_motivo text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if pg_catalog.char_length(coalesce(p_conta_id, '')) not between 1 and 100 or coalesce(p_situacao, '') not in ('ativa', 'reconectar')
  then raise exception 'invalid event' using errcode = '22023'; end if;
  update public.redes_conectadas set situacao = p_situacao,
    situacao_motivo = case when p_situacao = 'ativa' then null else pg_catalog.left(p_motivo, 300) end,
    situacao_em = pg_catalog.now()
    where conta_id = p_conta_id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.marcar_situacao_da_rede(text, text, text) from public, anon, authenticated;
grant execute on function public.marcar_situacao_da_rede(text, text, text) to service_role;
