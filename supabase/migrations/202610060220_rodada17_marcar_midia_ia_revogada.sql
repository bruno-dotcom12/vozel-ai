-- Rodada 17 (Lente, Frente C: o rosto do founder nos posts). ESCRITA, NÃO APLICADA: o Maestro aplica. Só troca o corpo de
-- uma função, sem tabela nem coluna nova.
--
-- marcar_midia (a definição mais recente é a de 202609300010_rodada4_midias.sql): a foto criada com IA (origem
-- 'gerada_ia') que o aceite revogado deixou em 'nao_usar' (202609300022_rodada5_rosto_revogar.sql) podia ser remarcada
-- como "Sou eu" (ou ter a marcação limpa) e voltava ao pool de rostos dos posts. Sem o aceite valendo (nenhuma linha em
-- rosto_consentimentos, ou revogada), a foto criada com IA só pode ficar em 'nao_usar'. O servidor também confere isto
-- (src/lib/midias/index.ts, marcar); a função é a segunda trava, para quem chamar a RPC direto.

create or replace function public.marcar_midia(p_actor_user_id uuid, p_workspace_id uuid, p_midia_id uuid, p_marcacao text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.midias%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_midia_id is null or (p_marcacao is not null and p_marcacao not in ('founder', 'equipe', 'nao_usar'))
  then raise exception 'invalid media mark' using errcode = '22023'; end if;
  -- Rodada 17: foto criada com IA sem o aceite valendo só fica em 'nao_usar'.
  if p_marcacao is distinct from 'nao_usar'
    and exists (select 1 from public.midias where id = p_midia_id and workspace_id = p_workspace_id and origem = 'gerada_ia')
    and not exists (select 1 from public.rosto_consentimentos where workspace_id = p_workspace_id and revogado_em is null)
  then return pg_catalog.jsonb_build_object('status', 'sem_consentimento'); end if;
  update public.midias set marcacao = p_marcacao, atualizado_em = pg_catalog.now()
    where id = p_midia_id and workspace_id = p_workspace_id
    returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'midia', pg_catalog.to_jsonb(linha) - 'embedding');
end $$;
revoke all on function public.marcar_midia(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.marcar_midia(uuid, uuid, uuid, text) to service_role;
