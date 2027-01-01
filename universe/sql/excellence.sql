-- Motion Excellence · Rewards & Recognition.
-- Lives in the Readiness Tower's Supabase project; adds only mx_* objects, one private storage bucket (mx-photos)
-- and two storage policies. Changes nothing that exists. Needs universe/sql/projects.sql (mu_* helpers). Safe to run again.
-- Undo: excellence_rollback.sql. Holds no names, emails or entries: those are only in the database.

create table if not exists public.mx_members (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null check (role in ('host','judge','centre')),
  center_id uuid references public.centers(id),
  added_by text not null, added_at timestamptz not null default now(),
  check ((role = 'centre') = (center_id is not null)));
create unique index if not exists mx_members_u on public.mx_members(email, role, coalesce(center_id, '00000000-0000-0000-0000-000000000000'::uuid));
create table if not exists public.mx_sizes (center_id uuid primary key references public.centers(id), size text not null check (size in ('Large','Medium','Small')));
create table if not exists public.mx_challenges (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60), sub text not null default '' check (length(sub) <= 120),
  from_d date not null, to_d date not null, check (to_d >= from_d),
  need jsonb not null default '[]', crit jsonb not null, prize int[] not null check (cardinality(prize) = 3),
  prize_ok boolean not null default false,                 -- prize money is shown to centres only after a host confirms it
  judges int not null default 3 check (judges between 1 and 5),
  centres uuid[],                                          -- null = every centre
  state text not null default 'Draft' check (state in ('Draft','Announced','Declared')),
  closed_at timestamptz, declared_at timestamptz, created_by text not null, created_at timestamptz not null default now());
create table if not exists public.mx_entries (
  id uuid primary key default gen_random_uuid(),
  no int generated always as identity,
  challenge_id uuid not null references public.mx_challenges(id), center_id uuid not null references public.centers(id),
  note text not null check (length(btrim(note)) between 1 and 600), video text check (video is null or (video ~* '^https://' and length(video) <= 500)),
  photos text[] not null, state text not null default 'Submitted' check (state in ('Submitted','Checked','Sent back')),
  why text check (length(why) <= 400), by_email text not null, sent_at timestamptz not null default now(), unique (challenge_id, center_id));
create table if not exists public.mx_marks (
  entry_id uuid not null references public.mx_entries(id) on delete cascade, judge text not null, marks int[] not null,
  at timestamptz not null default now(), primary key (entry_id, judge));
create table if not exists public.mx_rewards (
  id uuid primary key default gen_random_uuid(), entry_id uuid not null unique references public.mx_entries(id),
  size text not null, pos int not null, state text not null default 'Approval pending' check (state in ('Approval pending','Ready to pay','Paid')),
  at timestamptz not null default now());
create table if not exists public.mx_nominations (
  id uuid primary key default gen_random_uuid(), who text not null check (length(btrim(who)) between 1 and 80), place text not null check (length(btrim(place)) between 1 and 80),
  cat text not null check (length(cat) <= 40), why text not null check (length(btrim(why)) between 1 and 500), by_email text not null,
  state text not null default 'Pending' check (state in ('Pending','Approved','Not approved')), at timestamptz not null default now());
create table if not exists public.mx_log (id bigint generated always as identity primary key, at timestamptz not null default now(), who text not null, what text not null);

create or replace function public.mx_say(t text) returns void language sql security definer set search_path = public as $$
  insert into mx_log(who, what) values (mu_email(), t) $$;
-- a signed-in person who may use Motion Universe
create or replace function public.mx_ok() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and mu_can_sign_in(mu_email()) $$;
create or replace function public.mx_host() returns boolean language sql stable security definer set search_path = public as $$
  select mx_ok() and (mu_can_add() or exists (select 1 from mx_members where email = mu_email() and role = 'host')) $$;
create or replace function public.mx_judge() returns boolean language sql stable security definer set search_path = public as $$
  select mx_ok() and not mx_host() and exists (select 1 from mx_members where email = mu_email() and role = 'judge') $$;
create or replace function public.mx_mine(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select mx_ok() and exists (select 1 from mx_members where email = mu_email() and role = 'centre' and center_id = c) $$;
create or replace function public.mx_need_host() returns void language plpgsql stable security definer set search_path = public as $$
begin if not mx_host() then raise exception 'Only an organiser can do this'; end if; end $$;
-- a judge never sees a centre they belong to or look after
create or replace function public.mx_conflict(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select mx_mine(c) or exists (select 1 from center_sessions s join people p on p.dataset = s.dataset and p.id in (s.ops_poc_id, s.csm_id)
    where s.center_id = c and mu_email() in (lower(coalesce(p.email,'')), lower(coalesce(p.login_email,'')))) $$;
create or replace function public.mx_live(c mx_challenges) returns boolean language sql stable set search_path = public as $$
  select c.state = 'Announced' and c.closed_at is null and (now() at time zone 'Asia/Kolkata')::date between c.from_d and c.to_d $$;
create or replace function public.mx_status(c mx_challenges) returns text language sql stable set search_path = public as $$
  select case when c.state <> 'Announced' then c.state when mx_live(c) then 'Live'
    when c.closed_at is null and (now() at time zone 'Asia/Kolkata')::date < c.from_d then 'Upcoming' else 'Judging' end $$;
create or replace function public.mx_sum(a int[]) returns int language sql immutable set search_path = public as $$ select coalesce(sum(x),0)::int from unnest(a) x $$;
create or replace function public.mx_centre(c uuid) returns text language sql stable security definer set search_path = public as $$ select name from centers where id = c $$;

-- everything one person may see, in one call
create or replace function public.mx_home() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h boolean := mx_host(); j boolean := mx_judge(); me text := mu_email(); begin
  if not mx_ok() then raise exception 'This account cannot use Motion Excellence'; end if;
  return jsonb_build_object('me', jsonb_build_object('email', me, 'host', h, 'judge', j, 'centres', coalesce((select jsonb_agg(jsonb_build_object('id', center_id, 'name', mx_centre(center_id))) from mx_members where email = me and role = 'centre'), '[]')),
   'challenges', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'sub', c.sub, 'from', c.from_d, 'to', c.to_d, 'need', c.need, 'crit', c.crit,
       'prize', case when h or c.prize_ok then to_jsonb(c.prize) end, 'prize_ok', c.prize_ok, 'judges', c.judges, 'status', mx_status(c),
       'centres', case when h then to_jsonb(c.centres) end, 'some', c.centres is not null,
       'can', coalesce((select jsonb_agg(m.center_id) from mx_members m where m.email = me and m.role = 'centre' and (c.centres is null or m.center_id = any(c.centres))), '[]'),
       'winners', case when c.state = 'Declared' then (select jsonb_agg(jsonb_build_object('name', mx_centre(e.center_id), 'size', r.size, 'pos', r.pos) order by array_position(array['Large','Medium','Small'], r.size), r.pos) from mx_rewards r join mx_entries e on e.id = r.entry_id where e.challenge_id = c.id) end)
       order by c.from_d, c.created_at) from mx_challenges c where h or c.state <> 'Draft'), '[]'),
   'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'no', e.no, 'ch', e.challenge_id, 'centre', e.center_id, 'cname', mx_centre(e.center_id), 'size', s.size, 'note', e.note, 'video', e.video, 'photos', e.photos, 'state', e.state, 'why', e.why, 'sent', e.sent_at,
       'judged', case when h then (select count(*) from mx_marks m where m.entry_id = e.id) end,
       'avg', case when h or c.state = 'Declared' then (select round(avg(mx_sum(m.marks)), 1) from mx_marks m where m.entry_id = e.id) end) order by e.sent_at)
       from mx_entries e join mx_challenges c on c.id = e.challenge_id left join mx_sizes s on s.center_id = e.center_id where h or mx_mine(e.center_id)), '[]'),
   'judging', case when j then coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'no', e.no, 'ch', e.challenge_id, 'note', e.note, 'video', e.video, 'photos', e.photos, 'mine', (select to_jsonb(m.marks) from mx_marks m where m.entry_id = e.id and m.judge = me)) order by e.no)
       from mx_entries e join mx_challenges c on c.id = e.challenge_id where c.state = 'Announced' and e.state = 'Checked' and not mx_conflict(e.center_id)), '[]') end,
   'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'centre', e.center_id, 'cname', mx_centre(e.center_id), 'ch', c.name, 'size', r.size, 'pos', r.pos, 'amt', case when c.prize_ok then c.prize[r.pos] end, 'state', r.state, 'at', r.at) order by r.at desc, r.size, r.pos)
       from mx_rewards r join mx_entries e on e.id = r.entry_id join mx_challenges c on c.id = e.challenge_id where h or mx_mine(e.center_id)), '[]'),
   'noms', coalesce((select jsonb_agg(x order by x->>'at' desc) from (select jsonb_build_object('id', id, 'who', who, 'place', place, 'cat', cat, 'why', why, 'state', state, 'at', at, 'mine', by_email = me, 'by', case when h then by_email end) x
       from mx_nominations where h or state = 'Approved' or by_email = me order by at desc limit 200) q), '[]'),
   'members', case when h then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'role', role, 'cname', mx_centre(center_id)) order by role, email) from mx_members), '[]') end,
   'all', case when h then coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'city', c.city, 'size', s.size) order by c.name) from centers c left join mx_sizes s on s.center_id = c.id where c.dataset = 'live' and c.active and c.removed_at is null and not c.upcoming), '[]') end,
   'log', case when h then coalesce((select jsonb_agg(x) from (select jsonb_build_object('at', at, 'who', who, 'what', what) x from mx_log order by id desc limit 60) q), '[]') end); end $$;

create or replace function public.mx_save_challenge(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare c mx_challenges; i uuid; k jsonb; t int := 0; cs uuid[]; pz int[]; begin
  perform mx_need_host();
  if p_id is not null then select * into c from mx_challenges where id = p_id for update; if c.id is null then raise exception 'Challenge not found'; end if;
    if c.state = 'Declared' then raise exception 'Winners are declared, so this challenge cannot change'; end if; end if;
  if jsonb_typeof(p->'crit') is distinct from 'array' or jsonb_array_length(p->'crit') not between 1 and 10 then raise exception 'Add 1 to 10 marking points'; end if;
  for k in select * from jsonb_array_elements(p->'crit') loop
    if length(btrim(coalesce(k->>0,''))) = 0 or coalesce((k->>1)::int, 0) < 1 then raise exception 'Every marking point needs a name and marks'; end if; t := t + (k->>1)::int; end loop;
  if t <> 100 then raise exception 'The marks must add to 100'; end if;
  if c.id is not null and c.crit <> p->'crit' and exists (select 1 from mx_marks m join mx_entries e on e.id = m.entry_id where e.challenge_id = c.id) then raise exception 'Judges have started marking, so the marking cannot change now'; end if;
  select array_agg(x::int order by o) into pz from jsonb_array_elements_text(p->'prize') with ordinality z(x, o);
  if cardinality(pz) is distinct from 3 or exists (select 1 from unnest(pz) x where x < 0 or x > 10000000) then raise exception 'Check the three prizes'; end if;
  if c.prize_ok and pz <> c.prize then raise exception 'Prizes are confirmed, so the amounts cannot change'; end if;
  if jsonb_typeof(p->'centres') = 'array' and jsonb_array_length(p->'centres') > 0 then select array_agg(distinct x::uuid) into cs from jsonb_array_elements_text(p->'centres') x; end if;
  if c.id is null then
    insert into mx_challenges(name, sub, from_d, to_d, need, crit, prize, judges, centres, created_by)
    values (btrim(p->>'name'), btrim(p->>'sub'), (p->>'from')::date, (p->>'to')::date, p->'need', p->'crit', pz, (p->>'judges')::int, cs, mu_email()) returning id into i;
    perform mx_say('Created challenge '||btrim(p->>'name'));
  else i := c.id;
    update mx_challenges set name = btrim(p->>'name'), sub = btrim(p->>'sub'), from_d = (p->>'from')::date, to_d = (p->>'to')::date, need = p->'need', crit = p->'crit', prize = pz, judges = (p->>'judges')::int, centres = cs where id = i;
    perform mx_say('Changed challenge '||btrim(p->>'name')); end if;
  return i; end $$;
-- announce, withdraw (only while there are no entries), confirm prizes, close entries early
create or replace function public.mx_act(p_id uuid, p_what text) returns void language plpgsql security definer set search_path = public as $$
declare c mx_challenges; begin perform mx_need_host(); select * into c from mx_challenges where id = p_id for update;
  if c.id is null then raise exception 'Challenge not found'; end if;
  if p_what = 'announce' and c.state = 'Draft' then
    if c.to_d < (now() at time zone 'Asia/Kolkata')::date then raise exception 'The closing date has passed. Change the dates first.'; end if;
    update mx_challenges set state = 'Announced' where id = p_id;
  elsif p_what = 'withdraw' and c.state = 'Announced' then
    if exists (select 1 from mx_entries where challenge_id = p_id) then raise exception 'Centres have sent entries, so this cannot be withdrawn'; end if;
    update mx_challenges set state = 'Draft', closed_at = null where id = p_id;
  elsif p_what = 'prize' and not c.prize_ok then update mx_challenges set prize_ok = true where id = p_id;
  elsif p_what = 'close' and mx_live(c) then update mx_challenges set closed_at = now() where id = p_id;
  else raise exception 'This step is not possible now'; end if;
  perform mx_say(case p_what when 'announce' then 'Announced ' when 'withdraw' then 'Withdrew ' when 'prize' then 'Confirmed prizes for ' else 'Closed entries for ' end||c.name); end $$;

create or replace function public.mx_submit(p_ch uuid, p_centre uuid, p_note text, p_video text, p_photos text[]) returns void language plpgsql security definer set search_path = public, storage as $$
declare c mx_challenges; e mx_entries; x text; begin
  if not (mx_host() or mx_mine(p_centre)) then raise exception 'You cannot send entries for this centre'; end if;
  select * into c from mx_challenges where id = p_ch for share; select * into e from mx_entries where challenge_id = p_ch and center_id = p_centre for update;
  if c.id is null or c.state <> 'Announced' then raise exception 'This challenge is not open'; end if;
  if c.centres is not null and not p_centre = any(c.centres) then raise exception 'This centre is not part of this challenge'; end if;
  -- an entry that was sent back may be fixed for two days after closing
  if not mx_live(c) and not (e.state is not distinct from 'Sent back' and c.closed_at is null and (now() at time zone 'Asia/Kolkata')::date between c.from_d and c.to_d + 2) then raise exception 'Entries are closed for this challenge'; end if;
  if e.state = 'Checked' then raise exception 'This entry is already with the judges'; end if;
  if coalesce(cardinality(p_photos), 0) not between 1 and 6 then raise exception 'Add 1 to 6 photos'; end if;
  foreach x in array p_photos loop
    if not (x = any(coalesce(e.photos, '{}')) or exists (select 1 from storage.objects o where o.bucket_id = 'mx-photos' and o.name = x and o.owner_id = auth.uid()::text
        and not exists (select 1 from mx_entries z where x = any(z.photos)))) then raise exception 'A photo did not upload. Please add it again.'; end if; end loop;
  insert into mx_entries(challenge_id, center_id, note, video, photos, by_email) values (p_ch, p_centre, btrim(p_note), nullif(btrim(p_video),''), p_photos, mu_email())
  on conflict (challenge_id, center_id) do update set note = excluded.note, video = excluded.video, photos = excluded.photos, by_email = excluded.by_email, state = 'Submitted', why = null, sent_at = now();
  perform mx_say('Sent entry: '||mx_centre(p_centre)||', '||c.name); end $$;
create or replace function public.mx_check(p_entry uuid, p_ok boolean, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare e mx_entries; begin perform mx_need_host(); select * into e from mx_entries where id = p_entry for update;
  if e.id is null or e.state <> 'Submitted' then raise exception 'This entry is not waiting to be checked'; end if;
  if not p_ok and length(btrim(coalesce(p_why,''))) = 0 then raise exception 'Say what should be fixed'; end if;
  update mx_entries set state = case when p_ok then 'Checked' else 'Sent back' end, why = case when p_ok then null else btrim(p_why) end where id = p_entry;
  perform mx_say(case when p_ok then 'Passed to judges: ' else 'Sent back: ' end||mx_centre(e.center_id)); end $$;
create or replace function public.mx_mark(p_entry uuid, p_marks int[]) returns void language plpgsql security definer set search_path = public as $$
declare e mx_entries; c mx_challenges; i int; begin
  if not mx_judge() then raise exception 'Only a judge can give marks'; end if;
  select * into e from mx_entries where id = p_entry; select * into c from mx_challenges where id = e.challenge_id for share;
  if e.id is null or e.state <> 'Checked' or c.state <> 'Announced' or mx_conflict(e.center_id) then raise exception 'This entry cannot be marked'; end if;
  if cardinality(p_marks) is distinct from jsonb_array_length(c.crit) then raise exception 'Give marks for every point'; end if;
  for i in 1..cardinality(p_marks) loop if p_marks[i] is null or p_marks[i] < 0 or p_marks[i] > (c.crit->(i-1)->>1)::int then raise exception 'A mark is out of range'; end if; end loop;
  insert into mx_marks(entry_id, judge, marks) values (p_entry, mu_email(), p_marks) on conflict (entry_id, judge) do update set marks = excluded.marks, at = now();
  perform mx_say('Gave marks to entry '||e.no); end $$;
create or replace function public.mx_declare(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare c mx_challenges; n int; begin perform mx_need_host(); select * into c from mx_challenges where id = p_id for update;
  if c.id is null or mx_status(c) <> 'Judging' then raise exception 'Close the entries first'; end if;
  if exists (select 1 from mx_entries where challenge_id = p_id and state = 'Submitted') then raise exception 'Some entries are still waiting to be checked'; end if;
  if not exists (select 1 from mx_entries where challenge_id = p_id and state = 'Checked') then raise exception 'There are no checked entries'; end if;
  select count(*) into n from mx_entries e where e.challenge_id = p_id and e.state = 'Checked' and (select count(*) from mx_marks m where m.entry_id = e.id) < c.judges;
  if n > 0 then raise exception '% marks from % judges', n || case when n = 1 then ' entry still needs' else ' entries still need' end, c.judges; end if;
  if exists (select 1 from mx_entries e left join mx_sizes s using (center_id) where e.challenge_id = p_id and e.state = 'Checked' and s.size is null) then raise exception 'Set the size group of every centre that took part'; end if;
  create temp table mx_r on commit drop as select e.id, s.size, a.v, rank() over (partition by s.size order by a.v desc) pos, count(*) over (partition by s.size, a.v) same
    from mx_entries e join mx_sizes s using (center_id) cross join lateral (select avg(mx_sum(m.marks)) v from mx_marks m where m.entry_id = e.id) a where e.challenge_id = p_id and e.state = 'Checked';
  if exists (select 1 from mx_r where pos <= 3 and same > 1) then raise exception 'There is a tie for a prize. Ask a judge to review the marks.'; end if;
  insert into mx_rewards(entry_id, size, pos) select id, size, pos from mx_r where pos <= 3;
  drop table mx_r;
  update mx_challenges set state = 'Declared', declared_at = now() where id = p_id; perform mx_say('Declared winners of '||c.name); end $$;
create or replace function public.mx_reward_next(p_id uuid, p_from text) returns void language plpgsql security definer set search_path = public as $$
declare r mx_rewards; ok boolean; begin perform mx_need_host(); select * into r from mx_rewards where id = p_id for update;
  select c.prize_ok into ok from mx_entries e join mx_challenges c on c.id = e.challenge_id where e.id = r.entry_id;
  if not coalesce(ok, false) then raise exception 'Confirm the prizes of this challenge first'; end if;
  if r.state <> p_from or r.state = 'Paid' then raise exception 'This reward has already moved on. Refresh the page.'; end if;
  update mx_rewards set state = case r.state when 'Approval pending' then 'Ready to pay' else 'Paid' end where id = p_id;
  perform mx_say('Reward moved on from "'||r.state||'": '||(select mx_centre(center_id) from mx_entries where id = r.entry_id)); end $$;

create or replace function public.mx_nominate(p_who text, p_place text, p_cat text, p_why text) returns void language plpgsql security definer set search_path = public as $$
begin if not mx_ok() then raise exception 'Please sign in'; end if;
  if (select count(*) from mx_nominations where by_email = mu_email() and at > now() - interval '1 day') >= 5 then raise exception 'You can send 5 nominations a day'; end if;
  insert into mx_nominations(who, place, cat, why, by_email) values (btrim(p_who), btrim(p_place), p_cat, btrim(p_why), mu_email()); end $$;
create or replace function public.mx_nom_decide(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
declare n mx_nominations; begin perform mx_need_host(); select * into n from mx_nominations where id = p_id for update;
  if n.id is null or n.state <> 'Pending' then raise exception 'This nomination is already decided'; end if;
  update mx_nominations set state = case when p_ok then 'Approved' else 'Not approved' end where id = p_id; perform mx_say('Nomination of '||n.who||': '||case when p_ok then 'approved' else 'not approved' end); end $$;

create or replace function public.mx_member_add(p_email text, p_role text, p_centre uuid) returns void language plpgsql security definer set search_path = public as $$
declare m text := lower(btrim(p_email)); begin perform mx_need_host();
  if not mu_can_sign_in(m) then raise exception 'This email cannot sign in to Motion Universe. Use a Motion email, or send the entry for the centre yourself.'; end if;
  if p_role = 'judge' and (exists (select 1 from mx_members where email = m and role = 'host') or exists (select 1 from app_users where lower(email) = m and is_sysadmin)) then raise exception 'An organiser cannot be a judge, because organisers see the centre names'; end if;
  if p_role = 'host' and exists (select 1 from mx_members where email = m and role = 'judge') then raise exception 'This person is a judge. Remove that role first.'; end if;
  insert into mx_members(email, role, center_id, added_by) values (m, p_role, case when p_role = 'centre' then p_centre end, mu_email()) on conflict do nothing;
  perform mx_say('Gave '||m||' the role '||p_role); end $$;
create or replace function public.mx_member_remove(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare m mx_members; begin perform mx_need_host(); delete from mx_members where id = p_id returning * into m; if m.id is not null then perform mx_say('Removed '||m.email||' as '||m.role); end if; end $$;
create or replace function public.mx_size_set(p_centre uuid, p_size text) returns void language plpgsql security definer set search_path = public as $$
begin perform mx_need_host();
  if exists (select 1 from mx_entries e join mx_marks k on k.entry_id = e.id join mx_challenges c on c.id = e.challenge_id where e.center_id = p_centre and c.state = 'Announced')
     and exists (select 1 from mx_sizes where center_id = p_centre) then raise exception 'This centre is being judged now, so its group cannot change'; end if;
  insert into mx_sizes values (p_centre, p_size) on conflict (center_id) do update set size = excluded.size; perform mx_say('Group of '||mx_centre(p_centre)||': '||p_size); end $$;

-- photos: random names only, so a judge cannot tell the centre from a file name
create or replace function public.mx_can_upload() returns boolean language sql stable security definer set search_path = public as $$
  select mx_host() or (mx_ok() and exists (select 1 from mx_members where email = mu_email() and role = 'centre')) $$;
create or replace function public.mx_photo(p_name text) returns boolean language sql stable security definer set search_path = public as $$
  select mx_host() or exists (select 1 from mx_entries e join mx_challenges c on c.id = e.challenge_id where p_name = any(e.photos)
    and (mx_mine(e.center_id) or (mx_judge() and e.state = 'Checked' and c.state = 'Announced' and not mx_conflict(e.center_id)))) $$;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('mx-photos','mx-photos',false,2097152,array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists mx_photo_in on storage.objects;  create policy mx_photo_in on storage.objects for insert to authenticated with check (bucket_id = 'mx-photos' and name ~ '^[0-9a-f-]{36}\.jpg$' and public.mx_can_upload());
drop policy if exists mx_photo_out on storage.objects; create policy mx_photo_out on storage.objects for select to authenticated using (bucket_id = 'mx-photos' and (owner_id = auth.uid()::text or public.mx_photo(name)));

-- the five proposed challenges, as drafts only organisers can see
insert into public.mx_challenges(name, sub, from_d, to_d, need, crit, prize, created_by)
select v.n, v.s, v.a::date, v.b::date, v.need::jsonb, v.crit::jsonb, array[25000,15000,10000], 'setup' from (values
 ('स्वच्छ Centre','Cleanest centre','2027-03-08','2027-04-05','["Classrooms, before and after","Washrooms and drinking water","Reception and entrance"]','[["Cleanliness",40],["Upkeep system",30],["Before and after change",20],["Team participation",10]]'),
 ('सुसज्जित Centre','Best equipped centre','2027-05-15','2027-06-15','["Classroom furniture","Boards, projector and sound","Library or reading area","Power backup"]','[["Meets Motion standards",50],["Working condition",30],["Student comfort",20]]'),
 ('सुंदर Centre','Best branded centre','2027-07-05','2027-08-15','["Outside signage","Reception branding","Classroom branding"]','[["Follows brand rules",50],["Condition and finish",30],["First impression",20]]'),
 ('सुरक्षित और हरित Centre','Safest and greenest centre','2027-08-25','2027-09-25','["Fire extinguishers and exits","CCTV and first aid","Plants, power and water saving"]','[["Safety readiness",60],["Green practices",30],["Staff awareness",10]]'),
 ('छात्र-साथी Centre','Student care centre','2027-10-01','2027-10-25','["Counselling schedule","Doubt support plan","Parent meeting record, no student names"]','[["Counselling support",40],["Doubt support",30],["Parent connect",30]]')
) v(n,s,a,b,need,crit) where not exists (select 1 from public.mx_challenges);

-- no direct table access for anyone; everything goes through the functions above
do $$ declare t text; f record; begin
  foreach t in array array['mx_members','mx_sizes','mx_challenges','mx_entries','mx_marks','mx_rewards','mx_nominations','mx_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public, authenticated', t); end loop;
  for f in select p.oid::regprocedure s, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'mx\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nm in ('mx_home','mx_save_challenge','mx_act','mx_submit','mx_check','mx_mark','mx_declare','mx_reward_next','mx_nominate','mx_nom_decide','mx_member_add','mx_member_remove','mx_size_set','mx_can_upload','mx_photo')
      then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop; end $$;
