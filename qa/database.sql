-- Run as the database owner on a newly provisioned project, before paid edits.
-- No network calls. Dummy credentials and jobs are visible only in this transaction.
begin;
set local plpgsql.check_asserts = on;
set local lock_timeout = '3s';
lock table studio.budget, studio.roles, studio.jobs in share row exclusive mode;
do $preflight$
begin
  if exists (select from studio.jobs) then
    raise exception 'Use an empty test database. No existing jobs may be touched.';
  end if;
  assert (select count(*) = 3 from pg_catalog.pg_class c
          join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'studio' and c.relname in ('roles','jobs','budget') and c.relrowsecurity);
  assert not has_schema_privilege('anon','studio','usage');
  assert not has_schema_privilege('authenticated','studio','usage');
  assert not has_table_privilege('anon','studio.jobs','select');
  assert not has_table_privilege('authenticated','studio.roles','select');
  assert not has_function_privilege('authenticated','public.studio22(text,text,jsonb)','execute');
  assert has_function_privilege('anon','public.studio22(text,text,jsonb)','execute');
  assert has_function_privilege('anon','public.studio22_health()','execute');
end;
$preflight$;

insert into studio.roles(proof_hash,role) values
  (encode(extensions.digest('test-owner','sha256'),'hex'),'owner'),
  (encode(extensions.digest('test-guest','sha256'),'hex'),'guest')
on conflict (role) do update set proof_hash = excluded.proof_hash;

set local role anon;
do $suite$
declare
  own constant text := 'test-owner';
  guest constant text := 'test-guest';
  a constant text := '01000000-0000-4000-8000-000000000001';
  b constant text := '01000000-0000-4000-8000-000000000002';
  c constant text := '01000000-0000-4000-8000-000000000003';
  token constant text := repeat('A',43);
  request constant jsonb := jsonb_build_object('id',a,'minute',1342,'scene',69,'receipt',token);
  next_request constant jsonb := request || jsonb_build_object('id',b,'minute',0,'scene',0);
  done constant jsonb := request || '{"state":"done","cost":7,"data":"AQIDBA=="}'::jsonb;
  ok constant jsonb := '{"ok":true}';
  result jsonb;
begin
  assert public.studio22_health() is true;
  assert public.studio22('invalid','status','{}')->>'code' = '401';
  assert public.studio22(null,'reserve',request)->>'code' = '401';
  assert public.studio22(guest,'drop','{}')->>'code' = '400';
  assert public.studio22(guest,'status',null)->>'code' = '400';
  assert public.studio22(own,'status','{}') =
    '{"admin":true,"paused":false,"price":40,"available":200,"limit":200,"jobs":[],"holds":[],"completedFriends":[]}'::jsonb;
  assert public.studio22(guest,'status','{"admin":true}') =
    '{"admin":false,"paused":false,"price":40,"available":200,"limit":200,"jobs":[],"completedFriends":[]}'::jsonb;
  assert public.studio22(guest,'reserve',request || '{"scene":59,"completedFriends":[53]}')->>'code' = '409';
  assert public.studio22(guest,'status','{}')->>'available' = '200';
  assert public.studio22(guest,'controls','{"limit":0,"paused":true,"admin":true}')->>'code' = '403';
  assert public.studio22(own,'controls','{"limit":2001,"paused":false}')->>'code' = '400';
  assert public.studio22(own,'controls','{"limit":2000,"paused":false}') = ok;
  assert public.studio22(guest,'status','{}')->>'available' = '2000';
  assert public.studio22(own,'controls','{"limit":-1,"paused":false}')->>'code' = '400';
  assert public.studio22(own,'controls','{"limit":40,"paused":"false"}')->>'code' = '400';
  assert public.studio22(own,'controls','{"limit":40,"paused":true}') = ok;
  assert public.studio22(guest,'reserve',request)->>'code' = '409';
  assert public.studio22(own,'controls','{"limit":40,"paused":false}') = ok;

  assert public.studio22(guest,'reserve',request - 'receipt')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"receipt":"abc"}')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"id":"abc"}')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"scene":70}')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"scene":-1}')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"minute":1440}')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"minute":3.2}')->>'code' = '400';
  assert public.studio22(guest,'reserve',request || '{"principal":"owner","cost":0}') = ok;
  assert public.studio22(guest,'reserve',request)->>'code' = '409';
  assert public.studio22(own,'reserve',request)->>'code' = '409';
  assert public.studio22(guest,'reserve',next_request)->>'code' = '409';
  assert public.studio22(own,'reserve',next_request)->>'code' = '402';
  result := public.studio22(guest,'status','{}');
  assert (result->'jobs'->0) @> '{"scene":69,"minute":1342,"cost":40,"state":"pending"}'::jsonb;
  assert (result->'jobs'->0->>'created')::bigint > 1000000000000;
  assert not (result->'jobs'->0 ?| array['receipt','receipt_hash','proof_hash','principal','ciphertext','data']);
  assert result->>'available' = '0';
  assert public.studio22(own,'status','{}')->'jobs' = '[]'::jsonb;
  assert public.studio22(guest,'remove',request)->>'code' = '404';
  assert public.studio22(own,'finish',done)->>'code' = '409';
  assert public.studio22(guest,'finish',done || jsonb_build_object('receipt',repeat('B',43)))->>'code' = '409';
  assert public.studio22(guest,'finish',done || '{"data":"!bad"}')->>'code' = '400';
  assert public.studio22(guest,'finish',done || '{"cost":-1}')->>'code' = '400';
  assert public.studio22(guest,'finish',done || '{"cost":0}')->>'code' = '400';
  assert public.studio22(guest,'finish',done) = ok;
  assert public.studio22(guest,'finish',done)->>'code' = '409';
  assert public.studio22(own,'retrieve',request)->>'code' = '404';
  assert public.studio22(own,'remove',request)->>'code' = '404';
  assert public.studio22(guest,'retrieve',request) = jsonb_build_object('id',a,'data','AQIDBA==');
  assert public.studio22(guest,'status','{}')::text not like '%AQIDBA%';
  assert public.studio22(guest,'remove',request) = ok;
  assert public.studio22(guest,'remove',request) = ok;
  assert public.studio22(guest,'retrieve',request)->>'code' = '404';
  assert public.studio22(guest,'reserve',request)->>'code' = '409';
  assert public.studio22(guest,'status','{}')->'jobs' = '[]'::jsonb;
  assert public.studio22(own,'status','{}')->>'available' = '33';

  assert public.studio22(own,'controls','{"limit":200,"paused":false}') = ok;
  assert public.studio22(own,'reserve',next_request) = ok;
  assert public.studio22(guest,'reserve',request || jsonb_build_object('id',c)) = ok;
  assert public.studio22(own,'status','{}')->>'available' = '113';
  assert public.studio22(own,'finish',next_request || '{"state":"failed","cost":40,"reason":"Denied."}') = ok;
  assert public.studio22(guest,'status','{}')->>'available' = '153';
  assert public.studio22(own,'resolve',jsonb_build_object('id',c))->>'code' = '409';
end;
$suite$;

reset role;
do $age$
begin
  assert (select ciphertext is null and receipt_hash is null and cost = 7 from studio.jobs where state = 'removed');
  assert (select receipt_hash = encode(extensions.digest(repeat('A',43),'sha256'),'hex')
          from studio.jobs where state = 'pending');
  update studio.jobs set created = clock_timestamp() - interval '6 minutes' where state = 'pending';
end;
$age$;

set local role anon;
do $recovery$
declare
  own constant text := 'test-owner';
  guest constant text := 'test-guest';
  c constant text := '01000000-0000-4000-8000-000000000003';
  d constant text := '01000000-0000-4000-8000-000000000004';
  e constant text := '01000000-0000-4000-8000-000000000005';
  late constant jsonb := jsonb_build_object('id',c,'receipt',repeat('A',43),'state','done','cost',12,'data','AQIDBA==');
  request constant jsonb := jsonb_build_object('id',d,'receipt',repeat('C',42)||'A','scene',1,'minute',1439);
  ok constant jsonb := '{"ok":true}';
  result jsonb;
begin
  result := public.studio22(guest,'status','{}');
  assert result->'jobs'->0->>'state' = 'unknown';
  assert not (result ? 'holds');
  assert public.studio22(guest,'reserve',request)->>'code' = '409';
  result := public.studio22(own,'status','{}');
  assert jsonb_array_length(result->'holds') = 1;
  assert ((result->'holds'->0) - 'created') = jsonb_build_object('id',c,'cost',40);
  assert public.studio22(guest,'finish',late) = ok;
  assert public.studio22(guest,'retrieve',late)->>'data' = 'AQIDBA==';
  assert public.studio22(own,'status','{}')->>'available' = '181';
  assert public.studio22(guest,'reserve',request) = ok;
  assert public.studio22(guest,'finish',request || '{"state":"unknown","cost":0}') = ok;
  assert public.studio22(guest,'remove',request)->>'code' = '404';
  assert public.studio22(guest,'resolve',request)->>'code' = '403';
  assert public.studio22(own,'resolve',request) = ok;
  assert public.studio22(own,'resolve',request)->>'code' = '409';
  assert public.studio22(guest,'finish',request || '{"state":"failed"}')->>'code' = '409';
  assert public.studio22(own,'status','{}')->'holds' = '[]'::jsonb;
  assert public.studio22(guest,'status','{}')->>'available' = '141';
  assert public.studio22(guest,'reserve',request || jsonb_build_object('id',e)) = ok;
  assert public.studio22(guest,'finish',request || jsonb_build_object('id',e,'state','done','cost',47,'data','AQID')) = ok;
  assert public.studio22(own,'status','{}')->>'available' = '94';
  assert public.studio22(own,'controls','{"limit":0,"paused":false}') = ok;
  assert public.studio22(guest,'status','{}')->>'available' = '0';
end;
$recovery$;
reset role;
rollback;
