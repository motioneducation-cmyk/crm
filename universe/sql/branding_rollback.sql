-- Removes the Branding Repository's database objects. Designs, requests and download counts are lost; files in Drive and tickets in Ticketing 360 stay.
drop policy if exists bl_ref_in on storage.objects;
do $$ declare f record; t text; begin
  for f in select p.oid::regprocedure s from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'bl\_%' loop execute format('drop function if exists %s cascade', f.s); end loop;
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'bl\_%' loop execute format('drop table if exists public.%I cascade', t); end loop; end $$;
-- The bucket bl-refs must be emptied and deleted from the Storage page.
