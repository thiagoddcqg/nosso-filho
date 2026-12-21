-- Nosso Filho 2.6.3: edição de significado, origem e observações em nomes aprovados.
-- Executar após 2.6.0. Reexecutável; não altera os registros nem confirma propostas.
begin;

-- Mesma trava das avaliações e das propostas: serializa a mudança de regra.
lock table public.nf_sync in access exclusive mode;

-- A coluna é opcional. O valor nulo mantém EXATAMENTE a assinatura anterior,
-- preservando tanto rankings válidos como rankings já desatualizados.
-- Somente uma edição complementar de nome aprovado fixa a revisão anterior
-- nesta coluna; ao reabrir/aprovar novamente, a assinatura volta a mudar.
alter table public.nf_names add column if not exists ranking_revision text;

create or replace function public.nf_next_status(p_role text,p_from text,p_action text) returns text
language plpgsql immutable set search_path='' as $$
begin
  if p_action='edited' and p_role in ('mother','father') and p_from in ('pending','in_analysis','approved') then return p_from; end if;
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

create or replace function public.nf_mutate(p_id text,p_revision text,p_from text,p_action text,p_fields jsonb default null,
 p_operation_id text default null,p_performed_at bigint default null,p_to text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.nf_members; n public.nf_names; ev jsonb; prev jsonb; target text; v_seq bigint; v_time bigint;
 v_name text; v_meaning text; v_origin text; v_notes text;
begin
  m:=public.nf_require();
  perform 1 from public.nf_sync where singleton for update;
  select * into n from public.nf_names where id=p_id;
  if not found then return jsonb_build_object('state','conflict','reason','O nome foi excluído em outro dispositivo.'); end if;
  if p_operation_id is not null then
    if p_operation_id !~ '^[0-9a-fA-F-]{36}$' or p_action not in ('approve','reject','defer','reopen') or p_performed_at is null or p_performed_at<0 or p_performed_at>public.nf_now()+600000 or p_to is null then raise exception 'Operação offline inválida'; end if;
    if exists(select 1 from public.nf_review_operations where operation_id=p_operation_id and name_id<>p_id) then return jsonb_build_object('state','conflict','reason','Identificador de operação já utilizado.'); end if;
    select value into prev from jsonb_array_elements(n.history) where value->>'operationId'=p_operation_id limit 1;
    if found then
      if prev->>'uid'=m.identity and prev->>'role'=m.role and prev->>'action'=p_action and prev->>'from'=p_from and prev->>'to'=p_to then return jsonb_build_object('state','committed'); end if;
      return jsonb_build_object('state','conflict','reason','Identificador de operação já utilizado.');
    end if;
  end if;
  if n.revision is distinct from p_revision or n.status is distinct from p_from then
    return jsonb_build_object('state','conflict','reason','O nome mudou em outro dispositivo. Confira a situação atual.');
  end if;
  target:=public.nf_next_status(m.role,n.status,p_action);
  if target is null or (p_operation_id is not null and target is distinct from p_to) then
    return jsonb_build_object('state','conflict','reason','Esta ação não é permitida nesta etapa.');
  end if;
  if p_action='edited' and n.status in ('in_analysis','approved') and (p_fields->>'name') is distinct from n.name then
    return jsonb_build_object('state','conflict','reason','Nesta etapa, edite apenas significado, origem e observações.');
  end if;
  v_time:=greatest(public.nf_now(),n.updated_at); v_seq:=public.nf_tick();
  ev:=jsonb_build_object('uid',m.identity,'role',m.role,'action',p_action,'from',n.status,'to',target,'at',v_time);
  if p_operation_id is not null then ev:=ev||jsonb_build_object('operationId',p_operation_id,'performedAt',p_performed_at); end if;
  if p_action='edited' then
    v_name:=btrim(p_fields->>'name'); v_meaning:=btrim(coalesce(p_fields->>'meaning','')); v_origin:=btrim(coalesce(p_fields->>'origin','')); v_notes:=btrim(coalesce(p_fields->>'notes',''));
    ev:=ev||jsonb_build_object('fieldsAdded',jsonb_build_object('meaning',n.meaning='' and v_meaning<>'','origin',n.origin='' and v_origin<>'','notes',n.notes='' and v_notes<>''));
    if n.status in ('in_analysis','approved') then
      update public.nf_names set meaning=v_meaning,origin=v_origin,notes=v_notes where id=p_id;
    else
      update public.nf_names set name=v_name,name_key=public.nf_key(v_name),meaning=v_meaning,origin=v_origin,notes=v_notes where id=p_id;
    end if;
  end if;
  -- A revisão geral muda para sincronizar os dados. A revisão do ranking só é
  -- preservada em uma edição complementar de nome que já está aprovado.
  update public.nf_names set status=target,revision='s:'||v_seq,updated_at=v_time,history=n.history||jsonb_build_array(ev),
    ranking_revision=case when p_action='edited' and n.status='approved' then coalesce(n.ranking_revision,n.revision) else null end
    where id=p_id;
  if p_operation_id is not null then insert into public.nf_review_operations values(p_operation_id,p_id); end if;
  perform public.nf_mark(p_id,v_seq,false);
  return jsonb_build_object('state','committed');
end $$;

create or replace function public.nf_ranking_candidates() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'candidates',coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name_key,id),'[]'::jsonb),
    'candidateToken',md5(coalesce(jsonb_agg(jsonb_build_array(id,coalesce(ranking_revision,revision)) order by id),'[]'::jsonb)::text))
  from public.nf_names where status='approved'
$$;

revoke execute on function public.nf_next_status(text,text,text),public.nf_mutate(text,text,text,text,jsonb,text,bigint,text),public.nf_ranking_candidates() from public,anon,authenticated;
grant execute on function public.nf_mutate(text,text,text,text,jsonb,text,bigint,text) to authenticated;
commit;
