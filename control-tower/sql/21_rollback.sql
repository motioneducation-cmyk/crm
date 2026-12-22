-- Undo 21_set1_raise_na.sql: old function bodies, stage names/order, remove Set 1 steps, old name.
do $r$ declare b record; begin
  for b in select def from ct_fn_backup21 loop execute b.def; end loop;
end $r$;
drop function if exists public.ct_raise_finance(text,uuid,boolean,text);
delete from task_events where task_id in (select id from tasks where stage='SET1');
delete from tasks where stage='SET1';
delete from stages where code='SET1';
update stages set name='Kits Settlement' where code='KITS';
update stages set name='Set Settlement', ord=6 where code='SETS';
update stages set ord=7 where code='ORDER';
update people set full_name = coalesce((select v#>>'{}' from ct_misc_backup21 where k='rajneesh_name'), full_name) where id='kumar.rajneesh@motion.ac.in';
-- the raised_fin / raised_at / raised_by columns are left in place (harmless)
