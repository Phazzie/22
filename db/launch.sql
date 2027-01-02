create table if not exists studio.launch_art (
 slug text primary key,
 sealed text not null check(length(sealed) between 1000 and 800000)
);
alter table studio.launch_art drop constraint if exists launch_art_slug_check;
alter table studio.launch_art add constraint launch_art_slug_check check (slug in ('checkpoint','star','coffee','juice','hawks','s30','s34','s35','s69','t69'));
alter table studio.launch_art enable row level security;
revoke all on studio.launch_art from public,anon,authenticated,service_role;
create or replace function public.studio22_art(proof text, slug text) returns text
language sql security definer stable set search_path='' as $$
  select a.sealed from studio.launch_art a
  where a.slug=$2 and length($1)=43 and exists(
    select 1 from studio.roles r where r.proof_hash=encode(extensions.digest($1,'sha256'),'hex')
  );
$$;
revoke all on function public.studio22_art(text,text) from public,anon,authenticated,service_role;
grant execute on function public.studio22_art(text,text) to anon;
create or replace function public.studio22_launch_ready() returns boolean
language sql security definer stable set search_path='' as $$
  select count(*)=10 and bool_and(case slug
    when 's30' then encode(extensions.digest(decode(sealed,'base64'),'sha256'),'hex')='01c293f13c5f14a23d3f4fe916928ae78a974de227dba3220ec97001afb72af7'
    when 's34' then encode(extensions.digest(decode(sealed,'base64'),'sha256'),'hex')='af38d80551c93d37dac4806375c7253d038b3270378a8560f5163935cdee4d04'
    when 's35' then encode(extensions.digest(decode(sealed,'base64'),'sha256'),'hex')='72bb0eebc0002f918f010ad8c681cedf386870de67e1a95ac0d37733a09ad20b'
    when 's69' then encode(extensions.digest(decode(sealed,'base64'),'sha256'),'hex')='6d6e6e6b36a322c8a814c14aa4713d0064e7697bed4e15b9e9173fb6c858f437'
    when 't69' then encode(extensions.digest(decode(sealed,'base64'),'sha256'),'hex')='a5733e66c3591c1844766bdf0bedfeaca6b9cf60946498ce28b8a384a52cdced'
    else true end) from studio.launch_art;
$$;
revoke all on function public.studio22_launch_ready() from public,anon,authenticated,service_role;
grant execute on function public.studio22_launch_ready() to anon;
notify pgrst, 'reload schema';
