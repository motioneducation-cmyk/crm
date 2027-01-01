-- Removes Motion Quarterly Audit from the database, including every audit, checklist and score. Run only on purpose.
-- Photos: empty and delete the qa-photos bucket from the Supabase Storage page.
drop policy if exists qa_photo_in on storage.objects; drop policy if exists qa_photo_out on storage.objects;
do $$ declare f record; begin for f in select p.oid::regprocedure s from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'qa\_%' loop execute format('drop function if exists %s cascade', f.s); end loop; end $$;
drop table if exists public.qa_log, public.qa_members, public.qa_docs cascade; drop sequence if exists public.qa_rev;
