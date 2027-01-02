-- Three web-sized, public illustrations for the code screen only.
-- The guest and owner galleries and the private reel remain separate.
create table if not exists studio.public_covers (
 frame integer primary key check(frame between 0 and 2),
 webp text not null check(length(webp) between 1000 and 450000)
);
alter table studio.public_covers enable row level security;
revoke all on studio.public_covers from public,anon,authenticated,service_role;
create or replace function public.studio22_cover(frame_number integer) returns text
language sql security definer stable set search_path='' as $$
  select c.webp from studio.public_covers c where c.frame=$1 and $1 between 0 and 2;
$$;
revoke all on function public.studio22_cover(integer) from public,anon,authenticated,service_role;
grant execute on function public.studio22_cover(integer) to anon;
notify pgrst, 'reload schema';
