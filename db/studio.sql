-- Run as the project database owner. Seed studio.roles separately with proof
-- hashes only. Replacing a hash revokes a credential without losing job history.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists studio;
revoke all on schema studio from public, anon, authenticated, service_role;

create table if not exists studio.roles (
  proof_hash text primary key check (proof_hash ~ '^[0-9a-f]{64}$'),
  role text unique not null check (role in ('owner','guest'))
);

create table if not exists studio.budget (
  singleton boolean primary key default true check (singleton),
  cap integer not null default 200 check (cap between 0 and 2000),
  paused boolean not null default false,
  revision bigint not null default 0
);
-- Widen the owner control for existing installations. Preserve the configured
-- limit, pause status and every charge until the owner changes it.
alter table studio.budget drop constraint if exists budget_cap_check;
alter table studio.budget add constraint budget_cap_check check (cap between 0 and 2000);
insert into studio.budget (singleton) values (true) on conflict do nothing;

-- Retain the ID and cost on deletion to prevent duplicate billing or an
-- accidental refund. Only the encrypted output is kept, never source photos.
create table if not exists studio.jobs (
  id uuid primary key,
  principal text not null references studio.roles (role),
  scene integer not null,
  minute integer not null check (minute between 0 and 1439),
  created timestamptz not null default clock_timestamp(),
  state text not null check (state in ('pending','done','unknown','failed','reviewed','removed')),
  cost integer not null check (cost >= 0),
  receipt_hash text check (receipt_hash ~ '^[0-9a-f]{64}$'),
  ciphertext text check (octet_length(ciphertext) between 4 and 6000000),
  reason text check (char_length(reason) <= 300),
  check ((state = 'done') = (ciphertext is not null)),
  check ((state in ('pending','unknown')) = (receipt_hash is not null)),
  check (state not in ('pending','unknown','reviewed') or cost = 40),
  check (state <> 'failed' or cost = 0)
);
-- CREATE TABLE IF NOT EXISTS leaves an older scene limit in place. Keep every
-- historical scene ID legal, even after the picker stops offering that scene.
alter table studio.jobs drop constraint if exists jobs_scene_check;
alter table studio.jobs add constraint jobs_scene_check check (scene between 0 and 69);
-- Removal already retains the billing row. Remember success separately so that
-- removing a failed or reviewed request can never earn an unlock.
alter table studio.jobs add column if not exists removed_success boolean not null default false;
create unique index if not exists one_open_job_per_principal
  on studio.jobs (principal) where state in ('pending','unknown');

alter table studio.roles enable row level security;
alter table studio.budget enable row level security;
alter table studio.jobs enable row level security;
revoke all on all tables in schema studio from public, anon, authenticated, service_role;

create or replace function public.studio22_health() returns boolean
language sql stable security definer set search_path = ''
as $health$
  select exists (select 1 from studio.budget where singleton);
$health$;

create or replace function public.studio22(proof text, op text, args jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $rpc$
declare
  actor text;
  target uuid;
  receipt_digest text;
  cfg studio.budget%rowtype;
  spent bigint;
  response jsonb;
  records jsonb;
  picture text;
  outcome text;
  debit integer;
  problem text;
  -- Keep in sync with friendsScenes in lib/scenes.ts (checked by catalog tests).
  friends constant integer[] := array[53,59,60,62,61,64,63,52,49,30];
  completed_friends integer[];
  episode integer;
  ok constant jsonb := '{"ok":true}'::jsonb;
  invalid constant jsonb := '{"error":"Invalid studio request.","code":400}'::jsonb;
  missing constant jsonb := '{"error":"Portrait unavailable.","code":404}'::jsonb;
begin
  if octet_length(proof) between 1 and 256 then
    select r.role into actor from studio.roles r
    where r.proof_hash = encode(extensions.digest(proof, 'sha256'), 'hex');
  end if;
  if actor is null then
    return '{"error":"Please sign in again.","code":401}'::jsonb;
  end if;
  if op is null or op not in ('status','reserve','finish','retrieve','remove','controls','resolve')
     or jsonb_typeof(args) is distinct from 'object' then
    return invalid;
  end if;
  if op in ('controls','resolve') and actor <> 'owner' then
    return '{"error":"Owner access required.","code":403}'::jsonb;
  end if;
  if op not in ('status','controls') then
    if coalesce(args->>'id','') !~ '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' then
      return invalid;
    end if;
    target := (args->>'id')::uuid;
  end if;
  if op in ('reserve','finish') then
    if jsonb_typeof(args->'receipt') is distinct from 'string'
       or (args->>'receipt') !~ '^[A-Za-z0-9_-]{43}$' then return invalid; end if;
    receipt_digest := encode(extensions.digest(args->>'receipt','sha256'),'hex');
  end if;

  if op = 'retrieve' then
    select j.ciphertext into picture from studio.jobs j
      where j.id = target and j.principal = actor and j.state = 'done';
    if not found then return missing; end if;
    return jsonb_build_object('id',target,'data',picture);
  end if;

  -- Serialize changes to the shared allowance. Charges have just one source
  -- of truth, jobs.cost. Bump the locked revision on changes to charges so
  -- isolation levels above READ COMMITTED also reject a stale reservation.
  select b.* into cfg from studio.budget b where b.singleton for update;
  if not found then return '{"error":"Budget unavailable.","code":503}'::jsonb; end if;
  update studio.jobs set state = 'unknown', reason = 'Waiting for owner review.'
    where state = 'pending' and created <= clock_timestamp() - interval '5 minutes';

  if op in ('status','reserve') then
    select coalesce(sum(j.cost),0) into spent from studio.jobs j;
    -- Existing successes count, including scenes made before the series was
    -- introduced. Never mix guest progress with the owner's test portraits.
    completed_friends := array(
      select f.scene from unnest(friends) with ordinality as f(scene, number)
      where exists (
        select 1 from studio.jobs j where j.principal = actor and j.scene = f.scene
          and (j.state = 'done' or (j.state = 'removed' and j.removed_success))
      ) order by f.number
    );
  end if;

  if op = 'status' then
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',j.id,'scene',j.scene,'minute',j.minute,'state',j.state,'cost',j.cost,
      'created',floor(extract(epoch from j.created)*1000)::bigint,'reason',j.reason
    )) order by j.created desc,j.id), '[]'::jsonb)
      into records from studio.jobs j where j.principal = actor and j.state <> 'removed';
    response := jsonb_build_object('admin',actor = 'owner','paused',cfg.paused,
      'limit',cfg.cap,'price',40,'available',greatest(0,cfg.cap-spent),'jobs',records,
      'completedFriends',completed_friends);
    if actor = 'owner' then
      select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'cost',j.cost,
        'created',floor(extract(epoch from j.created)*1000)::bigint
      ) order by j.created desc,j.id), '[]'::jsonb)
        into records from studio.jobs j where j.state = 'unknown';
      response := response || jsonb_build_object('holds',records);
    end if;
    return response;
  end if;

  if op = 'reserve' then
    if jsonb_typeof(args->'minute') is distinct from 'number' or (args->>'minute') !~ '^[0-9]{1,4}$'
       or jsonb_typeof(args->'scene') is distinct from 'number' or (args->>'scene') !~ '^[0-9]{1,2}$'
       then return invalid; end if;
    if (args->>'minute')::integer > 1439 or (args->>'scene')::integer > 69 then return invalid; end if;
    if exists (select 1 from studio.jobs j where j.id = target) then
      return '{"error":"Request already recorded. Check Saved.","code":409}'::jsonb;
    end if;
    if exists (select 1 from studio.jobs j where j.principal = actor and j.state in ('pending','unknown')) then
      return '{"error":"Check your existing request in Saved.","code":409}'::jsonb;
    end if;
    episode := array_position(friends,(args->>'scene')::integer);
    if episode > 1 and not (friends[1:episode-1] <@ completed_friends) then
      return '{"error":"Finish the next Friends scene first. Open Scenes and choose Friends to continue.","code":409}'::jsonb;
    end if;
    if cfg.paused then return '{"error":"Paid requests are paused.","code":409}'::jsonb; end if;
    if spent + 40 > cfg.cap then return '{"error":"Test budget exhausted.","code":402}'::jsonb; end if;
    insert into studio.jobs (id,principal,scene,minute,state,cost,receipt_hash)
      values (target,actor,(args->>'scene')::integer,(args->>'minute')::integer,'pending',40,receipt_digest)
      on conflict do nothing;
    if not found then return '{"error":"Request already recorded. Check Saved.","code":409}'::jsonb; end if;
    update studio.budget set revision = revision + 1 where singleton;
    return ok;
  end if;

  if op = 'finish' then
    outcome := args->>'state';
    if outcome is null or outcome not in ('done','failed','unknown') then return invalid; end if;
    if not exists (select 1 from studio.jobs j where j.id = target and j.principal = actor
       and j.receipt_hash = receipt_digest and j.state in ('pending','unknown')) then
      return '{"error":"Request cannot be finalized.","code":409}'::jsonb;
    end if;
    if outcome = 'done' then
      if jsonb_typeof(args->'cost') is distinct from 'number' or (args->>'cost') !~ '^[1-9][0-9]{0,8}$'
         or jsonb_typeof(args->'data') is distinct from 'string' then return invalid; end if;
      debit := (args->>'cost')::integer;
      picture := args->>'data';
      if octet_length(picture) not between 4 and 6000000 or octet_length(picture) % 4 <> 0
        then return invalid; end if;
      if rtrim(picture,'=') ~ '[^A-Za-z0-9+/]' or length(picture) - length(rtrim(picture,'=')) > 2
        then return invalid; end if;
    else
      -- Definite failure releases the hold, uncertainty keeps the full amount.
      debit := case when outcome = 'failed' then 0 else 40 end;
      problem := nullif(left(args->>'reason',300),'');
    end if;
    update studio.jobs set state = outcome, cost = debit, ciphertext = picture, reason = problem,
      receipt_hash = case when outcome = 'unknown' then receipt_digest else null end
      where id = target and principal = actor and receipt_hash = receipt_digest and state in ('pending','unknown');
    if not found then return '{"error":"Request cannot be finalized.","code":409}'::jsonb; end if;
    update studio.budget set revision = revision + 1 where singleton;
    return ok;
  end if;

  if op = 'remove' then
    update studio.jobs set state = 'removed', ciphertext = null, reason = null,
      removed_success = removed_success or state = 'done'
      where id = target and principal = actor and state in ('done','failed','reviewed','removed');
    if not found then return missing; end if;
    return ok;
  end if;

  if op = 'controls' then
    if jsonb_typeof(args->'paused') is distinct from 'boolean' or jsonb_typeof(args->'limit') is distinct from 'number'
       or (args->>'limit') !~ '^[0-9]{1,4}$' then return invalid; end if;
    if (args->>'limit')::integer > 2000 then return invalid; end if;
    update studio.budget set cap = (args->>'limit')::integer, paused = (args->>'paused')::boolean where singleton;
    return ok;
  end if;

  if op = 'resolve' then
    update studio.jobs set state = 'reviewed', reason = 'Reviewed by owner. Original hold retained.', receipt_hash = null
      where id = target and state = 'unknown';
    if not found then return '{"error":"No outstanding hold for review.","code":409}'::jsonb; end if;
    return ok;
  end if;
  return invalid;
end;
$rpc$;

revoke all on function public.studio22(text,text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.studio22_health() from public, anon, authenticated, service_role;
grant execute on function public.studio22(text,text,jsonb) to anon;
grant execute on function public.studio22_health() to anon;
notify pgrst, 'reload schema';
commit;
