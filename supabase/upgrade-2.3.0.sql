-- Nosso Filho 2.3.0. Aplicar após a migração 2.2.0.
-- Preserva os dados existentes; novos campos são aditivos.
begin;
alter table public.nf_timers add column if not exists repeat_daily boolean not null default false;
alter table public.nf_timers add column if not exists last_confirmed_at timestamptz;

create or replace function public.nf_timer_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform public.nf_require();
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'title',t.title,'targetAt',t.target_at,'notes',t.notes,
    'completed',t.completed,'revision',t.revision,'repeatDaily',t.repeat_daily,
    'lastConfirmedAt',t.last_confirmed_at
  ) order by t.completed,t.target_at,t.id),'[]'::jsonb)
  into result from public.nf_timers t;
  return result;
end $$;

create or replace function public.nf_timer_save_v2(
  p_id uuid,p_title text,p_target_at timestamptz,p_notes text,
  p_completed boolean,p_revision integer,p_repeat_daily boolean
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.nf_members;
begin
  m:=public.nf_require();
  if p_id is null or p_title is null or p_target_at is null or p_notes is null or p_completed is null or p_repeat_daily is null
     or length(btrim(p_title)) not between 1 and 100 or length(p_notes)>500
     or p_target_at < '2000-01-01'::timestamptz or p_target_at >= '2101-01-01'::timestamptz
  then raise exception 'Confira os dados do cronômetro' using errcode='22023'; end if;
  if p_revision is null then
    perform pg_catalog.pg_advisory_xact_lock(84202801);
    if (select count(*) from public.nf_timers)>=100 then
      raise exception 'Limite de 100 cronômetros atingido' using errcode='22023';
    end if;
    insert into public.nf_timers(id,title,target_at,notes,completed,created_by,repeat_daily)
      values(p_id,btrim(p_title),p_target_at,btrim(p_notes),p_completed,m.identity,p_repeat_daily);
  else
    update public.nf_timers set title=btrim(p_title),target_at=p_target_at,
      notes=btrim(p_notes),completed=p_completed,repeat_daily=p_repeat_daily,revision=revision+1
    where id=p_id and revision=p_revision;
    if not found then raise exception 'O cronômetro foi alterado. Atualize a lista.' using errcode='40001'; end if;
  end if;
  return public.nf_timer_list();
end $$;

-- Clientes antigos continuam editando eventos únicos, mas não podem interromper uma série por engano.
create or replace function public.nf_timer_save(
  p_id uuid,p_title text,p_target_at timestamptz,p_notes text,p_completed boolean,p_revision integer
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform public.nf_require();
  if exists(select 1 from public.nf_timers where id=p_id and repeat_daily) then
    raise exception 'Atualize o aplicativo para gerenciar cronômetros recorrentes' using errcode='22023';
  end if;
  return public.nf_timer_save_v2(p_id,p_title,p_target_at,p_notes,p_completed,p_revision,false);
end $$;

-- O servidor confirma uma vez por revisão; calcula a próxima ocorrência no calendário de Brasília.
create or replace function public.nf_timer_confirm(p_id uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  t public.nf_timers;
  confirmed_at timestamptz;
  next_local timestamp;
  local_now timestamp;
  local_target timestamp;
  next_target timestamptz;
begin
  perform public.nf_require();
  select * into t from public.nf_timers where id=p_id and revision=p_revision for update;
  if not found then raise exception 'O cronômetro foi alterado. Atualize a lista.' using errcode='40001'; end if;
  if t.completed then raise exception 'O cronômetro já foi concluído ou pausado.' using errcode='22023'; end if;
  confirmed_at:=clock_timestamp();
  if t.repeat_daily then
    if t.target_at>confirmed_at then raise exception 'A ocorrência ainda não venceu.' using errcode='22023'; end if;
    local_now:=confirmed_at at time zone 'America/Sao_Paulo';
    local_target:=t.target_at at time zone 'America/Sao_Paulo';
    next_local:=local_target + greatest(1,local_now::date-local_target::date)*interval '1 day';
    if (next_local at time zone 'America/Sao_Paulo')<=confirmed_at then next_local:=next_local+interval '1 day'; end if;
    next_target:=next_local at time zone 'America/Sao_Paulo';
    if next_target >= '2101-01-01'::timestamptz then raise exception 'Edite a data para continuar a série.' using errcode='22023'; end if;
    update public.nf_timers set target_at=next_target,last_confirmed_at=confirmed_at,revision=revision+1 where id=p_id;
  else
    update public.nf_timers set completed=true,last_confirmed_at=confirmed_at,revision=revision+1 where id=p_id;
  end if;
  return public.nf_timer_list();
end $$;

-- Reutiliza a consulta de perfil já periódica, inclusive para o indicador no cabeçalho.
create or replace function public.nf_profile() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('identity',m.identity,'role',m.role,'ready',s.ready,
    'gestation',case when s.ready and g.singleton then jsonb_build_object(
      'startDate',g.start_date,'dueDate',g.due_date,'restrictionDate',g.restriction_date,'revision',g.revision
    ) else null end,
    'timers',case when s.ready then public.nf_timer_list() else '[]'::jsonb end)
  from public.nf_members m cross join public.nf_sync s left join public.nf_gestation g on g.singleton
  where m.auth_uid=auth.uid()
$$;
revoke execute on function public.nf_timer_list(),public.nf_timer_save(uuid,text,timestamptz,text,boolean,integer),public.nf_timer_save_v2(uuid,text,timestamptz,text,boolean,integer,boolean),public.nf_timer_confirm(uuid,integer),public.nf_profile() from public,anon,authenticated;
grant execute on function public.nf_timer_list(),public.nf_timer_save(uuid,text,timestamptz,text,boolean,integer),public.nf_timer_save_v2(uuid,text,timestamptz,text,boolean,integer,boolean),public.nf_timer_confirm(uuid,integer),public.nf_profile() to authenticated;
commit;
