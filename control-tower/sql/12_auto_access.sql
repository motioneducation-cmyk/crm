-- 12 · Automatic access: anyone whose email is an active person in the Stakeholder Directory (synced from the Master Sheet)
-- gets access as soon as they confirm their email (link sent by Supabase). No manual approval.
create or replace function ct_team_email(p_email text) returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from people where dataset='live' and active and removed_at is null and lower(email)=lower(btrim(coalesce(p_email,''))))
      or coalesce(ct_setting('sysadmin_emails') ? lower(btrim(coalesce(p_email,''))), false)
$$;

-- login page: may this email sign in? (only answers yes/no)
create or replace function ct_login_check(p_email text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('allowed', ct_team_email(p_email))
$$;

create or replace function ct_register(p_full_name text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare em text := ct_login(); is_admin boolean; ok boolean; u app_users; nm text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  is_admin := ct_setting('sysadmin_emails') ? em;
  ok := is_admin or ct_team_email(em);
  select full_name into nm from people where dataset='live' and lower(email)=em limit 1;
  insert into app_users(auth_uid, email, full_name, approved, is_sysadmin, approved_at, approved_by)
  values (auth.uid(), em, coalesce(nm, nullif(p_full_name,''), em), ok, is_admin, case when ok then now() end,
          case when is_admin then 'auto: system admin list' when ok then 'auto: Stakeholder Directory' end)
  on conflict (auth_uid) do update set full_name = coalesce(app_users.full_name, excluded.full_name)
  returning * into u;
  return to_jsonb(u);
end $$;

-- keep logins in step with the directory on every visit
create or replace function ct_access_refresh() returns void language plpgsql security definer set search_path=public as $$
declare u app_users;
begin
  select * into u from app_users where auth_uid=auth.uid();
  if u.auth_uid is null or u.is_sysadmin then return; end if;
  if not u.approved and ct_team_email(u.email) then
    update app_users set approved=true, approved_at=now(), approved_by='auto: Stakeholder Directory' where auth_uid=u.auth_uid;
  elsif u.approved and u.approved_by like 'auto: Stakeholder%' and not ct_team_email(u.email) then
    update app_users set approved=false, approved_by='auto: removed from Stakeholder Directory' where auth_uid=u.auth_uid;
  end if;
end $$;

-- approve waiting sign-ups as soon as their email is added to the directory
create or replace function ct_people_auto_approve() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.dataset='live' and new.active and new.removed_at is null and new.email is not null then
    update app_users set approved=true, approved_at=now(), approved_by='auto: Stakeholder Directory'
      where not approved and lower(email)=lower(new.email);
  end if;
  return new;
end $$;
drop trigger if exists people_auto_approve on people;
create trigger people_auto_approve after insert or update of email, active, removed_at on people for each row execute function ct_people_auto_approve();

-- ct_me: refresh access first, and tell the login screen whether the email is in the directory
do $$
declare d text;
begin
  select pg_get_functiondef('ct_me(text)'::regprocedure) into d;
  if position('perform ct_access_refresh();' in d) = 0 then
    d := replace(d, E'begin\n  select * into u from app_users where auth_uid=auth.uid();', E'begin\n  perform ct_access_refresh();\n  select * into u from app_users where auth_uid=auth.uid();');
    d := replace(d, $q$return jsonb_build_object('registered',true,'approved',false,'email',u.email);$q$,
                    $q$return jsonb_build_object('registered',true,'approved',false,'email',u.email,'in_directory',ct_team_email(u.email));$q$);
    execute d;
  end if;
end $$;

-- approve anyone already waiting
update app_users u set approved=true, approved_at=now(), approved_by='auto: Stakeholder Directory' where not approved and ct_team_email(u.email);

revoke execute on function ct_team_email(text), ct_access_refresh(), ct_people_auto_approve() from public, anon;
grant execute on function ct_access_refresh() to authenticated;
grant execute on function ct_login_check(text) to anon, authenticated;
