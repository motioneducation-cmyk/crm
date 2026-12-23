-- 22 · Super Admin can give anyone a temporary password (no email needed). The person must choose their own at first sign-in.
create or replace function public.ct_admin_set_password(p_email text, p_password text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare em text := lower(btrim(p_email)); uid uuid;
begin
  if not exists (select 1 from app_users where auth_uid = auth.uid() and is_sysadmin) then
    raise exception 'DENIED: Only the Super Admin can set passwords.'; end if;
  if coalesce(length(p_password),0) < 8 then raise exception 'Use at least 8 characters.'; end if;
  if not exists (select 1 from people where dataset='live' and id=em and active) then
    raise exception 'This email is not an active person in the Stakeholder Directory.'; end if;
  select id into uid from auth.users where lower(email)=em;
  if uid is null then raise exception 'No portal account for this email yet. Ask Claude/Ravindra to create it.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    raw_user_meta_data = coalesce(raw_user_meta_data,'{}'::jsonb) || '{"pw_set":false,"pw_temp":true}'::jsonb,
    updated_at = now()
  where id = uid;
  perform ct_audit('live','set_temp_password','person', em, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $f$;
revoke all on function public.ct_admin_set_password(text,text) from public, anon;
grant execute on function public.ct_admin_set_password(text,text) to authenticated;
