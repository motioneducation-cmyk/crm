-- Removes the NV Sir Helpdesk's database objects. Every case, message and rating is lost. Nothing else is touched.
do $$ declare f record; t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'hd\_%' loop execute format('drop table if exists public.%I cascade', t); end loop;
  for f in select p.oid::regprocedure s from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hd\_%' loop execute format('drop function if exists %s cascade', f.s); end loop; end $$;
