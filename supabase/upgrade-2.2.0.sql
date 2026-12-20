-- Nosso Filho 2.2.0 - cronômetros compartilhados. Aplicar após schema.sql.
-- Seguro para uma base existente: não modifica nomes, avaliações, perfis ou cursor.
begin;
create table if not exists public.nf_timers (
  id uuid primary key,
  title text not null check (length(btrim(title)) between 1 and 100),
  target_at timestamptz not null check (target_at >= '2000-01-01'::timestamptz and target_at < '2101-01-01'::timestamptz),
  notes text not null default '' check (length(notes)<=500),
  completed boolean not null default false,
  revision integer not null default 1 check (revision>0),
  created_by text not null
);
alter table public.nf_timers enable row level security;
revoke all on public.nf_timers from public,anon,authenticated;

create or replace function public.nf_timer_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform public.nf_require();
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'title',t.title,'targetAt',t.target_at,'notes',t.notes,
    'completed',t.completed,'revision',t.revision
  ) order by t.completed,t.target_at,t.id),'[]'::jsonb)
  into result from public.nf_timers t;
  return result;
end $$;

create or replace function public.nf_timer_save(
  p_id uuid, p_title text, p_target_at timestamptz, p_notes text,
  p_completed boolean, p_revision integer
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.nf_members;
begin
  m:=public.nf_require();
  if p_id is null or p_title is null or p_target_at is null or p_notes is null or p_completed is null
     or length(btrim(p_title)) not between 1 and 100 or length(p_notes)>500
     or p_target_at < '2000-01-01'::timestamptz or p_target_at >= '2101-01-01'::timestamptz
  then raise exception 'Confira os dados do cronômetro' using errcode='22023'; end if;
  if p_revision is null then
    -- Limita a coleção sem disputar o cursor de nomes. Serializa novos cadastros.
    perform pg_catalog.pg_advisory_xact_lock(84202801);
    if (select count(*) from public.nf_timers)>=100 then
      raise exception 'Limite de 100 cronômetros atingido' using errcode='22023';
    end if;
    insert into public.nf_timers(id,title,target_at,notes,completed,created_by)
      values(p_id,btrim(p_title),p_target_at,btrim(p_notes),p_completed,m.identity);
  else
    update public.nf_timers set title=btrim(p_title),target_at=p_target_at,
      notes=btrim(p_notes),completed=p_completed,revision=revision+1
    where id=p_id and revision=p_revision;
    if not found then raise exception 'O cronômetro foi alterado. Atualize a lista.' using errcode='40001'; end if;
  end if;
  return public.nf_timer_list();
end $$;

create or replace function public.nf_timer_delete(p_id uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform public.nf_require();
  delete from public.nf_timers where id=p_id and revision=p_revision;
  if not found then raise exception 'O cronômetro foi alterado. Atualize a lista.' using errcode='40001'; end if;
  return public.nf_timer_list();
end $$;
revoke execute on function public.nf_timer_list(),public.nf_timer_save(uuid,text,timestamptz,text,boolean,integer),public.nf_timer_delete(uuid,integer) from public,anon,authenticated;
grant execute on function public.nf_timer_list(),public.nf_timer_save(uuid,text,timestamptz,text,boolean,integer),public.nf_timer_delete(uuid,integer) to authenticated;
-- Configuração compartilhada da gestação. O INSERT não sobrescreve ajustes já feitos.
create table if not exists public.nf_gestation (
  singleton boolean primary key default true check(singleton),
  start_date date not null,
  due_date date not null,
  restriction_date date not null,
  revision integer not null default 1 check(revision>0),
  check(start_date >= '2000-01-01' and due_date < '2101-01-01'
     and due_date > start_date and restriction_date between start_date and due_date)
);
-- Inicialize as datas de forma privada, no SQL Editor, pelo script personalizado
-- entregue separadamente. Não versione dados familiares em repositórios públicos.
alter table public.nf_gestation enable row level security;
revoke all on public.nf_gestation from public,anon,authenticated;

create or replace function public.nf_gestation_get() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform public.nf_require();
  select jsonb_build_object('startDate',g.start_date,'dueDate',g.due_date,
    'restrictionDate',g.restriction_date,'revision',g.revision)
  into result from public.nf_gestation g where singleton;
  return result;
end $$;

create or replace function public.nf_gestation_save(p_start date,p_due date,p_restriction date,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform public.nf_require();
  if p_start is null or p_due is null or p_restriction is null
    or p_start<'2000-01-01' or p_due>='2101-01-01'
    or p_due<=p_start or p_restriction not between p_start and p_due
  then raise exception 'Confira a ordem das datas da gestação' using errcode='22023'; end if;
  update public.nf_gestation set start_date=p_start,due_date=p_due,restriction_date=p_restriction,revision=revision+1
  where singleton and revision=p_revision;
  if not found then raise exception 'As datas foram alteradas. Atualize a lista.' using errcode='40001'; end if;
  return public.nf_gestation_get();
end $$;

-- Aproveita a consulta de perfil que já existe, sem nova chamada na tela de nomes.
create or replace function public.nf_profile() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('identity',m.identity,'role',m.role,'ready',s.ready,
    'gestation',case when s.ready and g.singleton then jsonb_build_object(
      'startDate',g.start_date,'dueDate',g.due_date,'restrictionDate',g.restriction_date,'revision',g.revision
    ) else null end)
  from public.nf_members m cross join public.nf_sync s left join public.nf_gestation g on g.singleton
  where m.auth_uid=auth.uid()
$$;
revoke execute on function public.nf_gestation_get(),public.nf_gestation_save(date,date,date,integer),public.nf_profile() from public,anon,authenticated;
grant execute on function public.nf_gestation_get(),public.nf_gestation_save(date,date,date,integer),public.nf_profile() to authenticated;
commit;
