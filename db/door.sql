-- Keep the password verifier and sealed token out of source control.
-- Only the 32-byte proof, never the password or decryption key, crosses this RPC.
create table if not exists studio.door (
 slot boolean primary key default true check(slot),
 verifier text not null check(verifier ~ '^[0-9a-f]{64}$'),
 envelope text not null check(length(envelope)=96),
 attempts integer not null default 0,
 window_start timestamptz not null default clock_timestamp()
);
alter table studio.door enable row level security;
revoke all on studio.door from public,anon,authenticated,service_role;
create or replace function public.studio22_open(candidate text) returns jsonb
language plpgsql security definer volatile set search_path = ''
as $door$
declare
  entry studio.door%rowtype;
begin
  if candidate is null or candidate !~ '^[0-9a-f]{64}$' then return '{"code":401}'::jsonb; end if;
  select * into entry from studio.door where slot for update;
  if not found then return '{"code":503}'::jsonb; end if;
  if entry.window_start < clock_timestamp() - interval '60 seconds' then
    update studio.door set window_start=clock_timestamp(),attempts=0 where slot;
    entry.attempts:=0;
  end if;
  if entry.attempts>=12 then return '{"code":429}'::jsonb; end if;
  if entry.verifier = encode(extensions.digest(candidate,'sha256'),'hex') then
    return jsonb_build_object('envelope',entry.envelope);
  end if;
  update studio.door set attempts=attempts+1 where slot;
  return '{"code":401}'::jsonb;
end;
$door$;
revoke all on function public.studio22_open(text) from public,anon,authenticated,service_role;
grant execute on function public.studio22_open(text) to anon;
notify pgrst, 'reload schema';
