-- Nosso Filho 2.6.7: indicadores agregados de favoritas da mãe.
-- Preserva todos os recados e não inventa datas para escolhas antigas.
begin;
alter table public.nf_love_favorites
  add column if not exists favorited_on date check (favorited_on >= message_date);

create or replace function public.nf_love_favorite_record(p_date date,p_favorite boolean,p_favorited_on date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  m public.nf_members;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  m:=public.nf_require();
  if m.role<>'mother' then raise exception 'Perfil não autorizado' using errcode='42501'; end if;
  if p_date is null or p_favorite is null or p_date < date '2026-12-19' or p_date > today
    or (p_favorited_on is not null and (p_favorited_on < p_date or p_favorited_on > today)) then
    raise exception 'Mensagem ainda não disponibilizada ou data inválida' using errcode='22023';
  end if;
  if p_favorite then
    insert into public.nf_love_favorites(auth_uid,message_date,favorited_on)
      values(m.auth_uid,p_date,p_favorited_on) on conflict do nothing;
  else
    delete from public.nf_love_favorites where auth_uid=m.auth_uid and message_date=p_date;
  end if;
  return public.nf_love_favorite_dates(m.auth_uid);
end $$;
revoke execute on function public.nf_love_favorite_record(date,boolean,date) from public,anon,authenticated;
grant execute on function public.nf_love_favorite_record(date,boolean,date) to authenticated;

-- Clientes antigos continuam funcionando. Não há como saber a data original de suas escolhas.
create or replace function public.nf_love_favorite_set(p_date date,p_favorite boolean) returns jsonb
language sql security definer set search_path='' as $$
  select public.nf_love_favorite_record(p_date,p_favorite,null::date)
$$;
revoke execute on function public.nf_love_favorite_set(date,boolean) from public,anon,authenticated;
grant execute on function public.nf_love_favorite_set(date,boolean) to authenticated;

-- Somente totais e dias da ação, nunca o texto ou as datas dos recados favoritos.
-- Função interna: somente o perfil autorizado recebe estes dados.
create or replace function public.nf_love_favorite_summary() returns jsonb
language sql stable security definer set search_path='' as $$
  with grouped as (
    select f.favorited_on,count(*)::integer as n
    from public.nf_love_favorites f
    join public.nf_members m on m.auth_uid=f.auth_uid
    where m.role='mother' and f.message_date <= (now() at time zone 'America/Sao_Paulo')::date
    group by f.favorited_on
  )
  select jsonb_build_object(
    'total',coalesce(sum(n),0),
    'undated',coalesce(sum(n) filter (where favorited_on is null),0),
    'days',coalesce(jsonb_agg(jsonb_build_object('day',favorited_on,'count',n) order by favorited_on)
      filter (where favorited_on is not null),'[]'::jsonb),
    'asOf',(extract(epoch from now())*1000)::bigint
  ) from grouped
$$;
revoke execute on function public.nf_love_favorite_summary() from public,anon,authenticated;

create or replace function public.nf_profile() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('identity',m.identity,'role',m.role,'ready',s.ready,
    'gestation',case when s.ready and g.singleton then jsonb_build_object(
      'startDate',g.start_date,'dueDate',g.due_date,'restrictionDate',g.restriction_date,'revision',g.revision
    ) else null end,
    'timers',case when s.ready then public.nf_timer_list() else '[]'::jsonb end)
    || case when s.ready and m.role='mother' then jsonb_build_object('loveFavorites',public.nf_love_favorite_dates(m.auth_uid)) else '{}'::jsonb end
    || case when s.ready and m.role in ('mother','father') then jsonb_build_object('loveSummary',public.nf_love_favorite_summary()) else '{}'::jsonb end
  from public.nf_members m cross join public.nf_sync s left join public.nf_gestation g on g.singleton
  where m.auth_uid=auth.uid()
$$;
revoke execute on function public.nf_profile() from public,anon,authenticated;
grant execute on function public.nf_profile() to authenticated;
commit;
