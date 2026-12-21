-- Nosso Filho 2.6.5: favoritas privadas da mãe, sem modificar nomes ou avaliações.
begin;
create table if not exists public.nf_love_favorites (
  auth_uid uuid not null references public.nf_members(auth_uid) on delete cascade,
  message_date date not null check (message_date >= date '2026-12-19'),
  primary key(auth_uid,message_date)
);
alter table public.nf_love_favorites enable row level security;
revoke all on public.nf_love_favorites from public,anon,authenticated;

create or replace function public.nf_love_favorite_dates(p_uid uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(message_date order by message_date),'[]'::jsonb)
  from public.nf_love_favorites
  where auth_uid=p_uid and message_date <= (now() at time zone 'America/Sao_Paulo')::date
$$;
revoke execute on function public.nf_love_favorite_dates(uuid) from public,anon,authenticated;

create or replace function public.nf_love_favorite_set(p_date date,p_favorite boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.nf_members;
begin
  m:=public.nf_require();
  if m.role<>'mother' then raise exception 'Perfil não autorizado' using errcode='42501'; end if;
  if p_date is null or p_favorite is null or p_date < date '2026-12-19'
    or p_date > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Mensagem ainda não disponibilizada ou data inválida' using errcode='22023';
  end if;
  if p_favorite then
    insert into public.nf_love_favorites(auth_uid,message_date) values(m.auth_uid,p_date) on conflict do nothing;
  else
    delete from public.nf_love_favorites where auth_uid=m.auth_uid and message_date=p_date;
  end if;
  return public.nf_love_favorite_dates(m.auth_uid);
end $$;
revoke execute on function public.nf_love_favorite_set(date,boolean) from public,anon,authenticated;
grant execute on function public.nf_love_favorite_set(date,boolean) to authenticated;

-- Aproveita a verificação de perfil existente; nenhuma sondagem adicional.
create or replace function public.nf_profile() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('identity',m.identity,'role',m.role,'ready',s.ready,
    'gestation',case when s.ready and g.singleton then jsonb_build_object(
      'startDate',g.start_date,'dueDate',g.due_date,'restrictionDate',g.restriction_date,'revision',g.revision
    ) else null end,
    'timers',case when s.ready then public.nf_timer_list() else '[]'::jsonb end)
    || case when s.ready and m.role='mother' then jsonb_build_object('loveFavorites',public.nf_love_favorite_dates(m.auth_uid)) else '{}'::jsonb end
  from public.nf_members m cross join public.nf_sync s left join public.nf_gestation g on g.singleton
  where m.auth_uid=auth.uid()
$$;
revoke execute on function public.nf_profile() from public,anon,authenticated;
grant execute on function public.nf_profile() to authenticated;
commit;
