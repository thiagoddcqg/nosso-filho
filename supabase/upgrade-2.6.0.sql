-- Nosso Filho 2.6.0: enriquecimento pelos dois perfis e ranking compartilhado.
-- Executar após 2.5.0; reexecutável. Preserva nomes, avaliações e cronômetros.
begin;

create or replace function public.nf_next_status(p_role text,p_from text,p_action text) returns text
language plpgsql immutable set search_path='' as $$
begin
  if p_action='edited' and p_role in ('mother','father') and p_from in ('pending','in_analysis') then return p_from; end if;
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

-- Um único ranking do casal; versão independente do cursor dos nomes.
create table if not exists public.nf_couple_ranking (
  singleton boolean primary key default true check(singleton),
  revision bigint not null default 0 check(revision between 0 and 9007199254740991),
  order_ids text[] not null default '{}',
  candidate_token text,
  proposed_role text check(proposed_role in ('mother','father')),
  proposed_at bigint,
  approved_role text check(approved_role in ('mother','father')),
  approved_at bigint,
  check((proposed_role is null)=(proposed_at is null)),
  check((approved_role is null)=(approved_at is null)),
  check(approved_role is null or (proposed_role is not null and approved_role<>proposed_role))
);
insert into public.nf_couple_ranking(singleton) values(true) on conflict(singleton) do nothing;
alter table public.nf_couple_ranking enable row level security;
revoke all on public.nf_couple_ranking from public,anon,authenticated;

-- A assinatura inclui a revisão do nome: sair e voltar à lista exige nova confirmação.
-- Nenhum dado de avaliação pessoal é exposto além do nome já aprovado pelo casal.
create or replace function public.nf_ranking_candidates() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'candidates',coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name_key,id),'[]'::jsonb),
    'candidateToken',md5(coalesce(jsonb_agg(jsonb_build_array(id,revision) order by id),'[]'::jsonb)::text))
  from public.nf_names where status='approved'
$$;

create or replace function public.nf_ranking_get() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r public.nf_couple_ranking; c jsonb;
begin
  perform public.nf_require();
  select * into strict r from public.nf_couple_ranking where singleton;
  c:=public.nf_ranking_candidates();
  return c||jsonb_build_object('revision',r.revision,'order',to_jsonb(r.order_ids),
    'proposedBy',r.proposed_role,'proposedAt',r.proposed_at,
    'approvedBy',r.approved_role,'approvedAt',r.approved_at,
    'stale',r.proposed_role is not null and r.candidate_token is distinct from (c->>'candidateToken'));
end $$;

create or replace function public.nf_ranking_propose(p_order jsonb,p_expected_revision bigint,p_candidate_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.nf_members; r public.nf_couple_ranking; c jsonb; ids text[]; eligible text[];
begin
  m:=public.nf_require();
  -- Mesma trava usada nas mutações de nomes; evita aprovar uma lista que mudou em paralelo.
  perform 1 from public.nf_sync where singleton for update;
  select * into strict r from public.nf_couple_ranking where singleton for update;
  c:=public.nf_ranking_candidates();
  if r.revision is distinct from p_expected_revision or (c->>'candidateToken') is distinct from p_candidate_token then
    raise exception 'O ranking ou os nomes aprovados mudaram. Atualize a lista e revise a ordem.';
  end if;
  if jsonb_typeof(p_order) is distinct from 'array' then raise exception 'Ranking inválido'; end if;
  if exists(select 1 from jsonb_array_elements(p_order) as item(value) where jsonb_typeof(value)<>'string') then
    raise exception 'Ranking inválido';
  end if;
  select array_agg(value order by ordinality) into ids from jsonb_array_elements_text(p_order) with ordinality as item(value,ordinality);
  select array_agg(value->>'id') into eligible from jsonb_array_elements(c->'candidates') as item(value);
  if coalesce(cardinality(eligible),0)=0 or cardinality(ids) is distinct from cardinality(eligible)
     or not (ids @> eligible and ids <@ eligible) then
    raise exception 'Inclua cada nome aprovado pelo casal exatamente uma vez.';
  end if;
  update public.nf_couple_ranking set order_ids=ids,candidate_token=p_candidate_token,
    proposed_role=m.role,proposed_at=public.nf_now(),approved_role=null,approved_at=null,revision=r.revision+1
    where singleton;
  return public.nf_ranking_get();
end $$;

create or replace function public.nf_ranking_approve(p_expected_revision bigint,p_candidate_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.nf_members; r public.nf_couple_ranking; c jsonb;
begin
  m:=public.nf_require();
  perform 1 from public.nf_sync where singleton for update;
  select * into strict r from public.nf_couple_ranking where singleton for update;
  c:=public.nf_ranking_candidates();
  if r.revision is distinct from p_expected_revision or (c->>'candidateToken') is distinct from p_candidate_token
    or r.candidate_token is distinct from p_candidate_token then
    raise exception 'O ranking ou os nomes aprovados mudaram. Atualize e envie uma nova proposta.';
  end if;
  if r.proposed_role is null or r.approved_role is not null then raise exception 'Não há uma proposta pendente.'; end if;
  if r.proposed_role=m.role then raise exception 'Somente o outro perfil pode aprovar esta proposta.' using errcode='42501'; end if;
  update public.nf_couple_ranking set approved_role=m.role,approved_at=public.nf_now(),revision=r.revision+1 where singleton;
  return public.nf_ranking_get();
end $$;

revoke execute on function public.nf_next_status(text,text,text),public.nf_ranking_candidates(),public.nf_ranking_get(),public.nf_ranking_propose(jsonb,bigint,text),public.nf_ranking_approve(bigint,text) from public,anon,authenticated;
grant execute on function public.nf_ranking_get(),public.nf_ranking_propose(jsonb,bigint,text),public.nf_ranking_approve(bigint,text) to authenticated;
commit;
