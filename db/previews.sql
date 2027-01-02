-- A private, encrypted preview for each scene. No user photos are stored here.
create table if not exists studio.scene_previews(
 scene_id integer primary key check(scene_id between 0 and 35),
 sealed text not null check(length(sealed) between 100 and 180000)
);
alter table studio.scene_previews enable row level security;
revoke all on studio.scene_previews from public,anon,authenticated,service_role;
create or replace function public.studio22_preview(proof text, scene_number integer) returns text
language sql security definer stable set search_path='' as $$
  select p.sealed from studio.scene_previews p
  where p.scene_id=$2 and length($1)=43 and exists(
    select 1 from studio.roles r where r.proof_hash=encode(extensions.digest($1,'sha256'),'hex')
  );
$$;
revoke all on function public.studio22_preview(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.studio22_preview(text,integer) to anon;
notify pgrst, 'reload schema';
