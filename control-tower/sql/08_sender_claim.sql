-- Used by the send-outbox Edge Function (service role only). Claims queued live messages without double-sending.
create or replace function ct_outbox_claim(p_limit int) returns setof outbox language sql security definer set search_path=public as $$
  update outbox set status='sending', attempts=attempts
  where id in (select id from outbox where status='queued' and dataset='live' and channel in ('email','whatsapp')
               order by created_at for update skip locked limit p_limit)
  returning *;
$$;
revoke execute on function ct_outbox_claim(int) from public, anon, authenticated;
