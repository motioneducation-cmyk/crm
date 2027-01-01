-- Removes Motion Excellence from the database, including every entry, mark and nomination. Run only on purpose.
-- Photos: empty and delete the mx-photos bucket from the Supabase Storage page.
drop policy if exists mx_photo_in on storage.objects; drop policy if exists mx_photo_out on storage.objects;
do $$ declare f record; begin for f in select p.oid::regprocedure s from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'mx\_%' loop execute format('drop function if exists %s cascade', f.s); end loop; end $$;
drop table if exists public.mx_log, public.mx_nominations, public.mx_rewards, public.mx_marks, public.mx_entries, public.mx_challenges, public.mx_sizes, public.mx_members cascade;
