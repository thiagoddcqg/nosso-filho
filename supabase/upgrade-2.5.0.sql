-- Nosso Filho 2.5.0: o pai pode rejeitar nomes em análise.
-- Executar após 2.4.0. Reexecutável, sem alteração de registros.
begin;

create or replace function public.nf_next_status(p_role text,p_from text,p_action text) returns text
language plpgsql immutable set search_path='' as $$
begin
  if p_action='edited' and (p_from='pending' or (p_role='mother' and p_from='in_analysis')) then return p_from; end if;
  if p_action='reopen' and p_from<>'pending' and (p_from<>'in_analysis' or p_role='mother') then return 'pending'; end if;
  if p_role='mother' and p_action='defer' and p_from='pending' then return 'in_analysis'; end if;
  if p_role='mother' and p_from in ('pending','in_analysis') then
    if p_action='approve' then return 'mother_approved'; elsif p_action='reject' then return 'rejected_mother'; end if;
  elsif p_role='father' and p_from='mother_approved' then
    if p_action='approve' then return 'approved'; elsif p_action='reject' then return 'rejected_father'; end if;
  end if;
  if p_role='father' and p_from='in_analysis' and p_action='reject' then return 'rejected_father'; end if;
  return null;
end $$;

revoke execute on function public.nf_next_status(text,text,text) from public,anon,authenticated;
commit;
