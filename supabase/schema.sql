-- Nosso Filho 2.0.0. Execute uma única vez em um projeto Supabase novo.
-- Todos os dados são privados. Somente RPCs com autorização explícita são expostos.
begin;
create table public.nf_members (
  auth_uid uuid primary key references auth.users(id) on delete cascade,
  identity text not null unique check (length(identity) between 1 and 128),
  role text not null unique check (role in ('mother','father'))
);
create table public.nf_sync (
  singleton boolean primary key default true check (singleton),
  version bigint not null default 0 check (version between 0 and 9007199254740991),
  ready boolean not null default false
);
insert into public.nf_sync(singleton) values(true);
create function public.nf_key(n text) returns text language sql immutable strict set search_path='' as $$
  select translate(lower(n),'àáâãäåèéêëìíîïòóôõöùúûüýÿñç','aaaaaaeeeeiiiiooooouuuuyync')
$$;
create table public.nf_names (
  id text primary key check (length(id) between 1 and 128),
  name text not null check (length(name) between 1 and 100 and name !~ '[^A-Za-zÀ-ÖØ-öø-ÿ]'),
  name_key text not null unique check(name_key=public.nf_key(name)),
  meaning text not null default '' check(length(meaning)<=250),
  origin text not null default '' check(length(origin)<=100),
  notes text not null default '' check(length(notes)<=1000),
  status text not null check(status in ('pending','in_analysis','mother_approved','approved','rejected_mother','rejected_father')),
  created_by text not null, created_at bigint not null, updated_at bigint not null,
  revision text not null, history jsonb not null check(jsonb_typeof(history)='array' and jsonb_array_length(history)>0)
);
create table public.nf_review_operations (
  operation_id text primary key, name_id text not null references public.nf_names(id) on delete cascade
);
create table public.nf_changes (
  id text primary key, seq bigint not null unique check(seq>0),
  deleted boolean not null default false
);
create table public.nf_ingestion (
  singleton boolean primary key default true check(singleton),
  next_offset integer not null default 0 check(next_offset between 0 and 1000000),
  finished boolean not null default false,
  history jsonb not null default '[]' check(jsonb_typeof(history)='array')
);
insert into public.nf_ingestion(singleton) values(true);
alter table public.nf_members enable row level security;
alter table public.nf_sync enable row level security;
alter table public.nf_names enable row level security;
alter table public.nf_changes enable row level security;
alter table public.nf_review_operations enable row level security;
alter table public.nf_ingestion enable row level security;
revoke all on public.nf_members,public.nf_sync,public.nf_names,public.nf_changes,public.nf_review_operations,public.nf_ingestion from anon, authenticated, public;
-- A identidade histórica é vinculada, pelo administrador, ao UUID do Supabase Auth.
-- Nenhum perfil ou papel fornecido pelo cliente é confiável.
create function public.nf_profile() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('identity',m.identity,'role',m.role,'ready',s.ready)
  from public.nf_members m cross join public.nf_sync s where m.auth_uid=auth.uid()
$$;
create function public.nf_require() returns public.nf_members
language plpgsql stable security definer set search_path='' as $$
declare m public.nf_members;
begin
  select * into m from public.nf_members where auth_uid=auth.uid();
  if not found then raise exception 'Perfil não autorizado' using errcode='42501'; end if;
  if not (select ready from public.nf_sync where singleton) then
    raise exception 'Migração ainda não liberada' using errcode='55000';
  end if;
  return m;
end $$;
create function public.nf_now() returns bigint language sql volatile set search_path='' as $$
 select floor(extract(epoch from clock_timestamp())*1000)::bigint
$$;
create function public.nf_tick() returns bigint language sql volatile set search_path='' as $$
 update public.nf_sync set version=version+1 where singleton returning version
$$;
create function public.nf_mark(p_id text,p_seq bigint,p_deleted boolean) returns void
language sql volatile set search_path='' as $$
 insert into public.nf_changes(id,seq,deleted) values(p_id,p_seq,p_deleted)
 on conflict(id) do update set seq=excluded.seq,deleted=excluded.deleted
$$;
create function public.nf_record(n public.nf_names) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',n.id,'name',n.name,'nameKey',n.name_key,'meaning',n.meaning,'origin',n.origin,'notes',n.notes,
  'status',n.status,'createdBy',n.created_by,'createdAt',n.created_at,'updatedAt',n.updated_at,'revision',n.revision,'history',n.history)
$$;
create function public.nf_delta(p_after bigint default 0,p_limit integer default 250) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; last_seq bigint; total integer;
begin
  perform public.nf_require();
  if p_after is null or p_after<0 or p_limit is null or p_limit<1 or p_limit>500 then raise exception 'Cursor inválido'; end if;
  if p_after>(select version from public.nf_sync where singleton) then raise exception 'Cursor fora da base; reconcilie a lista'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'seq',c.seq,'record',case when c.deleted then null else public.nf_record(n) end) order by c.seq),'[]'),coalesce(max(c.seq),p_after),count(*)
   into result,last_seq,total
  from (select * from public.nf_changes where seq>p_after order by seq limit p_limit) c
  left join public.nf_names n on n.id=c.id;
  return jsonb_build_object('changes',result,'cursor',last_seq,'more',total=p_limit);
end $$;
create function public.nf_next_status(p_role text,p_from text,p_action text) returns text
language plpgsql immutable set search_path='' as $$
begin
  if p_action='edited' and p_from='pending' then return p_from; end if;
  if p_action='reopen' and p_from<>'pending' and (p_from<>'in_analysis' or p_role='mother') then return 'pending'; end if;
  if p_role='mother' and p_action='defer' and p_from='pending' then return 'in_analysis'; end if;
  if p_role='mother' and p_from in ('pending','in_analysis') then
    if p_action='approve' then return 'mother_approved'; elsif p_action='reject' then return 'rejected_mother'; end if;
  elsif p_role='father' and p_from='mother_approved' then
    if p_action='approve' then return 'approved'; elsif p_action='reject' then return 'rejected_father'; end if;
  end if;
  return null;
end $$;
create function public.nf_import(p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.nf_members; r jsonb; v_id text; v_name text; v_key text; v_meaning text; v_origin text; v_notes text;
 v_time bigint; v_seq bigint; v_created integer:=0; v_duplicates integer:=0;
begin
  m:=public.nf_require();
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>100 then raise exception 'Lote inválido'; end if;
  -- Serializa todas as escritas antes de atribuir os cursores (ordem de commit).
  perform 1 from public.nf_sync where singleton for update;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_name:=btrim(r->>'name'); v_meaning:=btrim(coalesce(r->>'meaning','')); v_origin:=btrim(coalesce(r->>'origin','')); v_notes:=btrim(coalesce(r->>'notes',''));
    if v_name is null or length(v_name) not between 1 and 100 or v_name~'[^A-Za-zÀ-ÖØ-öø-ÿ]' or length(v_meaning)>250 or length(v_origin)>100 or length(v_notes)>1000 then raise exception 'Nome ou campos inválidos'; end if;
    v_key:=public.nf_key(v_name);
    if exists(select 1 from public.nf_names where name_key=v_key) then v_duplicates:=v_duplicates+1; continue; end if;
    v_id:=gen_random_uuid()::text; v_time:=public.nf_now(); v_seq:=public.nf_tick();
    insert into public.nf_names values(v_id,v_name,v_key,v_meaning,v_origin,v_notes,'pending',m.identity,v_time,v_time,'s:'||v_seq,
      jsonb_build_array(jsonb_build_object('action','created','role',m.role,'uid',m.identity,'from','new','to','pending','at',v_time,
      'fieldsAdded',jsonb_build_object('meaning',v_meaning<>'','origin',v_origin<>'','notes',v_notes<>''))));
    perform public.nf_mark(v_id,v_seq,false); v_created:=v_created+1;
  end loop;
  return jsonb_build_object('created',v_created,'duplicates',v_duplicates);
end $$;
create function public.nf_mutate(p_id text,p_revision text,p_from text,p_action text,p_fields jsonb default null,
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
  v_time:=greatest(public.nf_now(),n.updated_at); v_seq:=public.nf_tick();
  ev:=jsonb_build_object('uid',m.identity,'role',m.role,'action',p_action,'from',n.status,'to',target,'at',v_time);
  if p_operation_id is not null then ev:=ev||jsonb_build_object('operationId',p_operation_id,'performedAt',p_performed_at); end if;
  if p_action='edited' then
    v_name:=btrim(p_fields->>'name'); v_meaning:=btrim(coalesce(p_fields->>'meaning','')); v_origin:=btrim(coalesce(p_fields->>'origin','')); v_notes:=btrim(coalesce(p_fields->>'notes',''));
    ev:=ev||jsonb_build_object('fieldsAdded',jsonb_build_object('meaning',n.meaning='' and v_meaning<>'','origin',n.origin='' and v_origin<>'','notes',n.notes='' and v_notes<>''));
    update public.nf_names set name=v_name,name_key=public.nf_key(v_name),meaning=v_meaning,origin=v_origin,notes=v_notes where id=p_id;
  end if;
  update public.nf_names set status=target,revision='s:'||v_seq,updated_at=v_time,history=n.history||jsonb_build_array(ev) where id=p_id;
  if p_operation_id is not null then insert into public.nf_review_operations values(p_operation_id,p_id); end if;
  perform public.nf_mark(p_id,v_seq,false);
  return jsonb_build_object('state','committed');
end $$;
create function public.nf_delete(p_id text,p_revision text,p_from text) returns jsonb language plpgsql security definer set search_path='' as $$
declare n public.nf_names; v_seq bigint;
begin
  perform public.nf_require(); perform 1 from public.nf_sync where singleton for update;
  select * into n from public.nf_names where id=p_id;
  if not found then return jsonb_build_object('state','committed'); end if;
  if n.revision is distinct from p_revision or n.status is distinct from p_from or n.status not in ('pending','rejected_mother','rejected_father') then
    return jsonb_build_object('state','conflict','reason','O nome mudou em outro dispositivo ou não pode ser excluído.');
  end if;
  v_seq:=public.nf_tick(); delete from public.nf_names where id=p_id;
  perform public.nf_mark(p_id,v_seq,true); return jsonb_build_object('state','committed');
end $$;
create function public.nf_ingestion_get() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare i public.nf_ingestion;
begin
 perform public.nf_require(); select * into i from public.nf_ingestion where singleton;
 return jsonb_build_object('nextOffset',i.next_offset,'finished',i.finished,'history',i.history);
end $$;
create function public.nf_ingestion_complete(p_batch jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare m public.nf_members; i public.nf_ingestion; a integer; b integer; r integer; c integer; d integer; x integer; f boolean;
begin
 m:=public.nf_require(); select * into i from public.nf_ingestion where singleton for update;
 a:=(p_batch->>'start')::integer; b:=(p_batch->>'end')::integer; r:=(p_batch->>'received')::integer; c:=(p_batch->>'created')::integer; d:=(p_batch->>'duplicates')::integer; x:=(p_batch->>'invalid')::integer; f:=(p_batch->>'finished')::boolean;
 if a is null or b is null or r is null or c is null or d is null or x is null or f is null or a<0 or b>1000000 or r<0 or r>100 or b-a<>r or c<0 or d<0 or x<0 or c+d+x<>r or (not f and r<>100) then raise exception 'Lote incompleto ou inválido'; end if;
 if i.finished or i.next_offset>a then return false; end if;
 if i.next_offset<>a then raise exception 'O controle de ingestão mudou'; end if;
 update public.nf_ingestion set next_offset=b,finished=f,history=i.history||jsonb_build_array(jsonb_build_object('start',a,'end',b,'received',r,'created',c,'duplicates',d,'invalid',x,'finished',f,'uid',m.identity,'role',m.role,'at',public.nf_now())) where singleton;
 return true;
end $$;
-- Privilégios explícitos; funções auxiliares não podem ser invocadas via API.
revoke execute on function public.nf_key(text),public.nf_profile(),public.nf_require(),public.nf_now(),public.nf_tick(),public.nf_mark(text,bigint,boolean),public.nf_record(public.nf_names),public.nf_delta(bigint,integer),public.nf_next_status(text,text,text),public.nf_import(jsonb),public.nf_mutate(text,text,text,text,jsonb,text,bigint,text),public.nf_delete(text,text,text),public.nf_ingestion_get(),public.nf_ingestion_complete(jsonb) from public,anon,authenticated;
grant execute on function public.nf_profile(),public.nf_delta(bigint,integer),public.nf_import(jsonb),public.nf_mutate(text,text,text,text,jsonb,text,bigint,text),public.nf_delete(text,text,text),public.nf_ingestion_get(),public.nf_ingestion_complete(jsonb) to authenticated;
commit;
