-- Undo 23: Program Creation not for SIP again; still-open SIP Program Creation steps go back to N/A.
update stages set applies_sip = false where code='PROG';
update tasks t set status='na', owner_id=b.owner_id, activated_at=null, due_at=null, version=t.version+1, updated_at=now()
  from ct_sip_prog_backup b where b.id=t.id and b.status='na' and t.status='active';
