-- Motion.Store · material ordering for Motion study centres (tracker P02).
-- Lives in the Readiness Tower's Supabase project; adds only ms_* objects, two storage buckets (ms-files private, ms-products public)
-- and their policies. Changes nothing that exists. Needs universe/sql/projects.sql (mu_* helpers) and the Tower's wh_add(). Safe to run again.
-- Undo: store_rollback.sql. Holds no centre data, prices, logins or bank details: those are only in the database.
-- The practice store (universe/store/?practice) runs this same file inside the browser, on sample data.

create table if not exists public.ms_settings (id int primary key default 1 check (id = 1), v jsonb not null);
create table if not exists public.ms_members (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null check (role in ('centre','finance','accounts','dispatch','warehouse','ops','leader','admin')),
  center_id uuid references public.centers(id), added_by text not null, added_at timestamptz not null default now(),
  check ((role = 'centre') = (center_id is not null)));
create unique index if not exists ms_members_u on public.ms_members(email, role, coalesce(center_id, '00000000-0000-0000-0000-000000000000'::uuid));
create table if not exists public.ms_warehouses (id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 60), active boolean not null default true);
create table if not exists public.ms_couriers (id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 60), active boolean not null default true);
create table if not exists public.ms_modes (id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 60),
  note text not null default '' check (length(note) <= 120), rate numeric(10,2) check (rate >= 0), active boolean not null default false, pos int not null default 0);
create table if not exists public.ms_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 90), cat text not null check (length(btrim(cat)) between 1 and 40), cohort text not null default '' check (length(cohort) <= 40),
  price numeric(10,2) check (price > 0), weight_g int check (weight_g > 0), barcode text unique check (length(barcode) between 3 and 40),
  low_at int not null default 20 check (low_at >= 0), max_qty int not null default 500 check (max_qty between 1 and 100000),
  photo text check (length(photo) <= 300), art text not null default 'box' check (length(art) <= 20), about text not null default '' check (length(about) <= 800),
  contents jsonb not null default '[]', words text not null default '' check (length(words) <= 200),
  state text not null default 'Draft' check (state in ('Draft','Live','Stock only','Hidden')), created_at timestamptz not null default now());
create table if not exists public.ms_stock (product_id uuid not null references public.ms_products(id), warehouse_id uuid not null references public.ms_warehouses(id), qty int not null default 0 check (qty >= 0), primary key (product_id, warehouse_id));
create table if not exists public.ms_moves (id bigint generated always as identity primary key, product_id uuid not null references public.ms_products(id), warehouse_id uuid not null references public.ms_warehouses(id),
  kind text not null check (kind in ('in','out','damaged','return','count')), qty int not null, note text check (length(note) <= 200), order_id uuid, who text not null, at timestamptz not null default now());
create index if not exists ms_moves_i on public.ms_moves(warehouse_id, at);
create table if not exists public.ms_addresses (id uuid primary key default gen_random_uuid(), center_id uuid not null references public.centers(id),
  label text not null check (length(btrim(label)) between 1 and 40), name text not null check (length(btrim(name)) between 1 and 80), phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  line text not null check (length(btrim(line)) between 5 and 300), city text not null check (length(btrim(city)) between 1 and 60), state text not null check (length(btrim(state)) between 1 and 60), pin text not null check (pin ~ '^[1-9][0-9]{5}$'),
  main boolean not null default false, active boolean not null default true, at timestamptz not null default now());
create table if not exists public.ms_cart (center_id uuid not null references public.centers(id), email text not null, product_id uuid not null references public.ms_products(id), qty int not null check (qty > 0), saved boolean not null default false, at timestamptz not null default now(), primary key (center_id, email, product_id));
create table if not exists public.ms_wish (center_id uuid not null references public.centers(id), email text not null, product_id uuid not null references public.ms_products(id), at timestamptz not null default now(), primary key (center_id, email, product_id));
create table if not exists public.ms_orders (
  id uuid primary key default gen_random_uuid(), no int generated always as identity (start with 1001) unique, center_id uuid not null references public.centers(id), by_email text not null,
  address jsonb not null, mode text not null, items numeric(12,2) not null, discount numeric(12,2) not null, courier numeric(12,2) not null, total numeric(12,2) not null check (total >= 0), weight_g int not null,
  state text not null check (state in ('Finance','Accounts','Dispatch','Shipped','Delivered','Received','Cancelled')),
  stage_due timestamptz, ship_due timestamptz not null, shipped_at timestamptz, delivered_at timestamptz, received_at timestamptz, why text, complaint_id uuid, rating int check (rating between 1 and 5), at timestamptz not null default now());
create index if not exists ms_orders_c on public.ms_orders(center_id, at desc);
create table if not exists public.ms_lines (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.ms_orders(id) on delete cascade, product_id uuid not null references public.ms_products(id), name text not null,
  price numeric(10,2) not null, full_price numeric(10,2) not null, qty int not null check (qty > 0), weight_g int not null, wait_why text, wait_date date);
create index if not exists ms_lines_o on public.ms_lines(order_id);
create table if not exists public.ms_ships (id uuid primary key default gen_random_uuid(), no int generated always as identity, order_id uuid not null references public.ms_orders(id) on delete cascade, warehouse_id uuid not null references public.ms_warehouses(id),
  courier text not null, docket text not null check (length(btrim(docket)) between 1 and 60), eta date not null, state text not null default 'Dispatched' check (state in ('Dispatched','In transit','Delivered','Not delivered')), who text not null, at timestamptz not null default now(), done_at timestamptz);
create table if not exists public.ms_ship_lines (ship_id uuid not null references public.ms_ships(id) on delete cascade, line_id uuid not null references public.ms_lines(id) on delete cascade, qty int not null check (qty > 0), primary key (ship_id, line_id));
create table if not exists public.ms_events (id bigint generated always as identity primary key, order_id uuid not null references public.ms_orders(id) on delete cascade, what text not null, who text not null, at timestamptz not null default now());
create index if not exists ms_events_o on public.ms_events(order_id);
-- the wallet is a list of entries that are only ever added to; the balance is their sum
create table if not exists public.ms_wallet (id bigint generated always as identity primary key, center_id uuid not null references public.centers(id), amount numeric(12,2) not null check (amount <> 0),
  kind text not null check (kind in ('Recharge','Order','Refund','Adjustment')), note text not null check (length(note) <= 200), order_id uuid, who text not null, at timestamptz not null default now());
create index if not exists ms_wallet_c on public.ms_wallet(center_id);
create table if not exists public.ms_credits (id uuid primary key default gen_random_uuid(), center_id uuid not null references public.centers(id), kind text not null check (kind in ('Recharge','Refund')), amount numeric(12,2) not null check (amount > 0 and amount <= 10000000),
  utr text check (length(utr) <= 60), paid_on date, proof text, order_id uuid, state text not null default 'Pending' check (state in ('Pending','Credited','Rejected')), why text check (length(why) <= 300), by_email text not null, at timestamptz not null default now(), decided_by text, decided_at timestamptz);
create unique index if not exists ms_credits_utr on public.ms_credits(upper(utr)) where kind = 'Recharge' and state <> 'Rejected';
create table if not exists public.ms_complaints (id uuid primary key default gen_random_uuid(), no int generated always as identity (start with 201), order_id uuid not null references public.ms_orders(id), center_id uuid not null references public.centers(id),
  kind text not null check (length(kind) <= 40), note text not null check (length(btrim(note)) between 5 and 800), items jsonb not null, video text, link text check (link is null or (link ~* '^https://' and length(link) <= 500)), check (video is not null or link is not null),
  state text not null default 'Open' check (state in ('Open','Replacement sent','Refund sent to Accounts','Closed')), reason text, by_email text not null, at timestamptz not null default now(), decided_by text, decided_at timestamptz);
create unique index if not exists ms_complaints_one on public.ms_complaints(order_id) where state = 'Open';
create table if not exists public.ms_requests (id uuid primary key default gen_random_uuid(), center_id uuid not null references public.centers(id), product_id uuid not null references public.ms_products(id), qty int not null check (qty between 1 and 100000),
  state text not null default 'Waiting' check (state in ('Waiting','Back in stock','Closed')), eta date, by_email text not null, at timestamptz not null default now());
create unique index if not exists ms_requests_one on public.ms_requests(center_id, product_id) where state = 'Waiting';
create table if not exists public.ms_issues (id bigint generated always as identity primary key, center_id uuid not null references public.centers(id), product_id uuid not null references public.ms_products(id), qty int not null check (qty <> 0), batch text not null default '' check (length(batch) <= 60), who text not null, at timestamptz not null default now());
create table if not exists public.ms_news (id bigint generated always as identity primary key, role text, center_id uuid, txt text not null, order_id uuid, at timestamptz not null default now());
create index if not exists ms_news_i on public.ms_news(at desc);
create table if not exists public.ms_seen (email text primary key, upto bigint not null);
create table if not exists public.ms_log (id bigint generated always as identity primary key, at timestamptz not null default now(), who text not null, what text not null);

-- when each order entered each step (written by a trigger), and follow-ups on orders that are waiting
create table if not exists public.ms_steps (id bigint generated always as identity primary key, order_id uuid not null references public.ms_orders(id) on delete cascade, step text not null, at timestamptz not null default now());
create index if not exists ms_steps_o on public.ms_steps(order_id);
create table if not exists public.ms_follows (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.ms_orders(id) on delete cascade, step text not null,
  to_role text not null check (to_role in ('centre','finance','accounts','dispatch','ops')), note text not null check (length(btrim(note)) between 3 and 400), from_centre boolean not null default false, by_email text not null, at timestamptz not null default now(),
  reply text check (length(reply) <= 400), promise timestamptz, reply_by text, reply_at timestamptz);
create index if not exists ms_follows_o on public.ms_follows(order_id);
alter table public.ms_news add column if not exists email text;

insert into public.ms_settings(v) values ('{"open":false,"min_balance":10000,"auto_approve":false,"stage_hours":5,"ship_hours":72,"reply_days":3,"sale_pct":10,"sale_from":"2027-03-01","sale_to":"2027-07-31","pay_to":"","help":"","banner":""}') on conflict (id) do nothing;

-- ---------- who is asking ----------
create or replace function public.ms_admin() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (mu_can_add() or exists (select 1 from ms_members where email = mu_email() and role = 'admin')) $$;
create or replace function public.ms_is(r text) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (ms_admin() or exists (select 1 from ms_members where email = mu_email() and role = r)) $$;
create or replace function public.ms_staff() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (ms_admin() or exists (select 1 from ms_members where email = mu_email() and role <> 'centre')) $$;
create or replace function public.ms_mine(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and c is not null and (ms_admin() or exists (select 1 from ms_members where email = mu_email() and role = 'centre' and center_id = c)) $$;
create or replace function public.ms_need(ok boolean) returns void language plpgsql immutable set search_path = public as $$
begin if not coalesce(ok, false) then raise exception 'Your login cannot do this'; end if; end $$;
create or replace function public.ms_set(k text) returns jsonb language sql stable security definer set search_path = public as $$ select v->k from ms_settings $$;
create or replace function public.ms_today() returns date language sql stable set search_path = public as $$ select (now() at time zone 'Asia/Kolkata')::date $$;
create or replace function public.ms_say(t text) returns void language sql security definer set search_path = public as $$ insert into ms_log(who, what) values (mu_email(), t) $$;
create or replace function public.ms_tell(r text, c uuid, t text, o uuid) returns void language sql security definer set search_path = public as $$ insert into ms_news(role, center_id, txt, order_id) values (r, c, t, o) $$;
create or replace function public.ms_name(e text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select full_name from people where dataset = 'live' and active and lower(e) in (lower(coalesce(email,'')), lower(coalesce(login_email,''))) limit 1), e) $$;
create or replace function public.ms_step() returns trigger language plpgsql security definer set search_path = public as $$
begin if tg_op = 'INSERT' or new.state is distinct from old.state then insert into ms_steps(order_id, step) values (new.id, new.state); end if; return null; end $$;
drop trigger if exists ms_step_t on public.ms_orders;
create trigger ms_step_t after insert or update of state on public.ms_orders for each row execute function public.ms_step();
insert into public.ms_steps(order_id, step, at) select id, state, at from public.ms_orders o where not exists (select 1 from public.ms_steps s where s.order_id = o.id);
create or replace function public.ms_event(o uuid, t text) returns void language sql security definer set search_path = public as $$ insert into ms_events(order_id, what, who) values (o, t, mu_email()) $$;
create or replace function public.ms_rs(n numeric) returns text language sql immutable set search_path = public as $$ select case when n < 0 then '−' else '' end||'₹'||regexp_replace(to_char(abs(n), 'FM99,99,99,99,990.00'), '\.00$', '') $$;
create or replace function public.ms_cname(c uuid) returns text language sql stable security definer set search_path = public as $$ select name from centers where id = c $$;
create or replace function public.ms_balance(c uuid) returns numeric language sql stable security definer set search_path = public as $$ select coalesce(sum(amount), 0) from ms_wallet where center_id = c $$;
create or replace function public.ms_pct() returns numeric language sql stable security definer set search_path = public as $$
  select case when coalesce((v->>'sale_pct')::numeric, 0) > 0 and ms_today() between (v->>'sale_from')::date and (v->>'sale_to')::date then (v->>'sale_pct')::numeric else 0 end from ms_settings $$;
-- units of an order line that still have to leave a warehouse
create or replace function public.ms_left(l uuid) returns int language sql stable security definer set search_path = public as $$
  select (x.qty - coalesce((select sum(s.qty) from ms_ship_lines s join ms_ships h on h.id = s.ship_id where s.line_id = l and h.state <> 'Not delivered'), 0))::int from ms_lines x where x.id = l $$;
-- what the shop may still sell: stock in every active warehouse, less what open orders are waiting for
create or replace function public.ms_free(p uuid) returns int language sql stable security definer set search_path = public as $$
  select (coalesce((select sum(s.qty) from ms_stock s join ms_warehouses w on w.id = s.warehouse_id where s.product_id = p and w.active), 0)
   - coalesce((select sum(ms_left(l.id)) from ms_lines l join ms_orders o on o.id = l.order_id where l.product_id = p and o.state in ('Finance','Accounts','Dispatch')), 0))::int $$;
create or replace function public.ms_move(p uuid, w uuid, k text, q int, n text, o uuid) returns void language plpgsql security definer set search_path = public as $$
declare h int; begin
  insert into ms_stock values (p, w, 0) on conflict do nothing;
  select qty into h from ms_stock where product_id = p and warehouse_id = w for update;
  if h + q < 0 then raise exception 'Only % of % in %', h, (select name from ms_products where id = p), (select name from ms_warehouses where id = w); end if;
  update ms_stock set qty = h + q where product_id = p and warehouse_id = w;
  insert into ms_moves(product_id, warehouse_id, kind, qty, note, order_id, who) values (p, w, k, q, n, o, mu_email()); end $$;
-- sets the order's state from its parcels
create or replace function public.ms_recalc(o uuid) returns void language plpgsql security definer set search_path = public as $$
declare x ms_orders; lft int; road int; begin
  select * into x from ms_orders where id = o for update;
  select coalesce(sum(ms_left(id)), 0) into lft from ms_lines where order_id = o;
  select count(*) into road from ms_ships where order_id = o and state in ('Dispatched','In transit');
  if x.state in ('Received','Cancelled') then return; end if;
  if lft > 0 then update ms_orders set state = 'Dispatch', shipped_at = null, delivered_at = null where id = o;
  elsif road > 0 then update ms_orders set state = 'Shipped', shipped_at = coalesce(shipped_at, now()), delivered_at = null where id = o;
  else update ms_orders set state = 'Delivered', shipped_at = coalesce(shipped_at, now()), delivered_at = coalesce(delivered_at, now()) where id = o;
    if x.state <> 'Delivered' then perform ms_event(o, 'Delivered');
      perform ms_tell(null, x.center_id, 'Order MS-'||x.no||' is delivered. Confirm the receipt or report a problem within '||(ms_set('reply_days')#>>'{}')||' days.', o); end if; end if; end $$;

-- ---------- reading ----------
create or replace function public.ms_order_json(x ms_orders, staff boolean) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', x.id, 'no', x.no, 'centre', x.center_id, 'cname', ms_cname(x.center_id), 'by', x.by_email, 'address', x.address, 'mode', x.mode, 'items', x.items, 'discount', x.discount, 'courier', x.courier, 'total', x.total, 'weight', x.weight_g,
    'state', x.state, 'stage_due', x.stage_due, 'ship_due', x.ship_due, 'shipped_at', x.shipped_at, 'delivered_at', x.delivered_at, 'received_at', x.received_at, 'why', x.why, 'replacement', x.complaint_id is not null, 'rating', x.rating, 'at', x.at,
    'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'p', l.product_id, 'name', l.name, 'price', l.price, 'full', l.full_price, 'qty', l.qty, 'left', ms_left(l.id), 'why', l.wait_why, 'date', l.wait_date) order by l.name) from ms_lines l where l.order_id = x.id),
    'ships', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'no', s.no, 'w', s.warehouse_id, 'wname', w.name, 'courier', s.courier, 'docket', s.docket, 'eta', s.eta, 'state', s.state, 'at', s.at, 'done', s.done_at,
       'lines', (select jsonb_agg(jsonb_build_object('line', z.line_id, 'qty', z.qty)) from ms_ship_lines z where z.ship_id = s.id)) order by s.at) from ms_ships s join ms_warehouses w on w.id = s.warehouse_id where s.order_id = x.id), '[]'),
    'steps', (select jsonb_agg(jsonb_build_object('s', t.step, 'at', t.at) order by t.id) from ms_steps t where t.order_id = x.id),
    'asks', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'step', f.step, 'to', f.to_role, 'note', f.note, 'by', case when f.from_centre then ms_cname(x.center_id) when staff then ms_name(f.by_email) else 'Motion team' end, 'mine', f.by_email = mu_email(), 'centre', f.from_centre, 'at', f.at,
       'reply', f.reply, 'promise', f.promise, 'rby', case when f.reply is null then null when f.to_role = 'centre' then ms_cname(x.center_id) when staff then ms_name(f.reply_by) else 'Motion team' end, 'rat', f.reply_at) order by f.at) from ms_follows f where f.order_id = x.id and (staff or f.from_centre or f.to_role = 'centre')), '[]'),
    'events', (select jsonb_agg(jsonb_build_object('what', e.what, 'at', e.at, 'who', case when staff then e.who end) order by e.id) from ms_events e where e.order_id = x.id)) $$;

-- everything one login may see, in one call. p_centre: the centre being shopped for.
create or replace function public.ms_home(p_centre uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me text := mu_email(); adm boolean := ms_admin(); st boolean := ms_staff(); c uuid; roles jsonb; mine jsonb; pct numeric := ms_pct(); cfg jsonb; seen bigint; money boolean; begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select v into cfg from ms_settings;
  select coalesce(jsonb_agg(distinct role), '[]') into roles from ms_members where email = me and role <> 'centre';
  if adm and not roles ? 'admin' then roles := roles || '["admin"]'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', center_id, 'name', ms_cname(center_id)) order by ms_cname(center_id)), '[]') into mine from ms_members where email = me and role = 'centre';
  if jsonb_array_length(roles) = 0 and jsonb_array_length(mine) = 0 then return jsonb_build_object('me', jsonb_build_object('email', me, 'roles', roles, 'centres', mine), 'set', jsonb_build_object('help', cfg->'help')); end if;
  c := case when ms_mine(p_centre) then p_centre else (mine->0->>'id')::uuid end;
  money := ms_is('finance') or ms_is('accounts') or ms_is('leader') or ms_is('ops');
  select upto into seen from ms_seen where email = me;
  return jsonb_build_object('now', now(), 'today', ms_today(), 'me', jsonb_build_object('email', me, 'roles', roles, 'centres', mine), 'centre', case when c is not null then jsonb_build_object('id', c, 'name', ms_cname(c)) end,
   'set', case when st then cfg else cfg - 'auto_approve' end, 'pct', pct,
   'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'cat', p.cat, 'cohort', p.cohort, 'full', p.price, 'price', round(p.price * (1 - pct / 100)), 'weight', p.weight_g, 'barcode', case when st then p.barcode end, 'low_at', p.low_at, 'max', p.max_qty,
       'photo', p.photo, 'art', p.art, 'about', p.about, 'contents', p.contents, 'words', p.words, 'state', p.state, 'free', ms_free(p.id),
       'sold', coalesce((select sum(l.qty) from ms_lines l join ms_orders o on o.id = l.order_id where l.product_id = p.id and o.state <> 'Cancelled' and o.at > now() - interval '90 days'), 0),
       'stock', case when st then (select coalesce(jsonb_object_agg(s.warehouse_id, s.qty), '{}') from ms_stock s where s.product_id = p.id) end,
       'owed', case when st then (select coalesce(sum(ms_left(l.id)), 0) from ms_lines l join ms_orders o on o.id = l.order_id where l.product_id = p.id and o.state in ('Finance','Accounts','Dispatch')) end,
       'asked', case when st then (select coalesce(sum(q.qty), 0) from ms_requests q where q.product_id = p.id and q.state = 'Waiting') end) order by p.cat, p.cohort, p.name) from ms_products p where st or p.state = 'Live'), '[]'),
   'modes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'note', note, 'rate', rate, 'active', active) order by pos, name) from ms_modes where st or (active and rate is not null)), '[]'),
   'warehouses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active) order by name) from ms_warehouses), '[]'),
   'couriers', case when st then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active) order by name) from ms_couriers), '[]') end,
   'cart', coalesce((select jsonb_agg(jsonb_build_object('p', product_id, 'qty', qty, 'saved', saved) order by at) from ms_cart where center_id = c and email = me), '[]'),
   'wish', coalesce((select jsonb_agg(product_id order by at desc) from ms_wish where center_id = c and email = me), '[]'),
   'addresses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'name', name, 'phone', phone, 'line', line, 'city', city, 'state', state, 'pin', pin, 'main', main) order by main desc, at) from ms_addresses where center_id = c and active), '[]'),
   'balance', case when c is not null then ms_balance(c) end,
   'wallet', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', id, 'amount', amount, 'kind', kind, 'note', note, 'order', order_id, 'at', at) x from ms_wallet where center_id = c order by id desc limit 200) q), '[]'),
   'credits', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', id, 'centre', center_id, 'cname', ms_cname(center_id), 'kind', kind, 'amount', amount, 'utr', utr, 'paid_on', paid_on, 'proof', proof, 'state', state, 'why', why, 'by', by_email, 'at', at, 'order', order_id, 'decided', decided_at, 'decided_by', case when st then decided_by end) x
       from ms_credits where center_id = c or ms_is('accounts') or ms_is('finance') order by (state = 'Pending') desc, at desc limit 200) q), '[]'),
   'orders', coalesce((select jsonb_agg(ms_order_json(q, st) order by q.at desc) from (select * from ms_orders where st or center_id = c order by (state not in ('Received','Cancelled')) desc, at desc limit 300) q), '[]'),
   'complaints', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', k.id, 'no', k.no, 'order', k.order_id, 'ono', o.no, 'centre', k.center_id, 'cname', ms_cname(k.center_id), 'kind', k.kind, 'note', k.note, 'items', k.items, 'video', k.video, 'link', k.link, 'state', k.state, 'reason', k.reason, 'by', case when st then k.by_email end, 'at', k.at, 'decided', k.decided_at) x
       from ms_complaints k join ms_orders o on o.id = k.order_id where k.center_id = c or st order by (k.state = 'Open') desc, k.at desc limit 200) q), '[]'),
   'requests', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', id, 'centre', center_id, 'cname', ms_cname(center_id), 'p', product_id, 'qty', qty, 'state', state, 'eta', eta, 'at', at) x from ms_requests where center_id = c or st order by (state = 'Waiting') desc, at desc limit 300) q), '[]'),
   -- what a centre has received and handed out
   'shelf', coalesce((select jsonb_agg(jsonb_build_object('centre', s.c, 'p', s.p, 'got', s.got, 'used', s.used, 'last', s.last)) from (
       select g.c, g.p, sum(g.got)::int got, sum(g.used)::int used, max(g.at) last from (
         select o.center_id c, l.product_id p, z.qty got, 0 used, h.done_at at from ms_ship_lines z join ms_ships h on h.id = z.ship_id join ms_lines l on l.id = z.line_id join ms_orders o on o.id = h.order_id where h.state = 'Delivered' and (st or o.center_id = c)
         union all select i.center_id, i.product_id, 0, i.qty, i.at from ms_issues i where st or i.center_id = c) g group by g.c, g.p) s), '[]'),
   'news', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', n.id, 'txt', n.txt, 'order', n.order_id, 'at', n.at, 'new', n.id > coalesce(seen, 0)) x from ms_news n
       where (n.center_id is not null and n.role is null and n.center_id = c) or (n.role is not null and (ms_is(n.role))) or n.email = me order by n.id desc limit 60) q), '[]'),
   'centres', case when st then coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'city', z.city, 'bal', case when money then ms_balance(z.id) end, 'logins', (select count(*) from ms_members m where m.center_id = z.id)) order by z.name) from centers z where z.dataset = 'live' and z.active and z.removed_at is null and not z.upcoming), '[]') end,
   'team', case when st then (select jsonb_object_agg(role, l) from (select role, jsonb_agg(jsonb_build_object('name', ms_name(email), 'email', email) order by email) l from ms_members where role in ('finance','accounts','dispatch','ops') group by role) q) end,
   'members', case when adm then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'role', role, 'centre', center_id, 'cname', ms_cname(center_id)) order by role, email) from ms_members), '[]') end,
   'log', case when adm then coalesce((select jsonb_agg(x) from (select jsonb_build_object('at', at, 'who', who, 'what', what) x from ms_log order by id desc limit 80) q), '[]') end,
   'stats', case when st then (select jsonb_build_object(
       'month', (select count(*) from ms_orders where state <> 'Cancelled' and complaint_id is null and at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
       'value', case when money then (select coalesce(sum(total), 0) from ms_orders where state <> 'Cancelled' and at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') end,
       'judged', (select count(*) from ms_orders where state <> 'Cancelled' and at > now() - interval '30 days' and (shipped_at is not null or ship_due < now())),
       'ontime', (select count(*) from ms_orders where state <> 'Cancelled' and at > now() - interval '30 days' and shipped_at <= ship_due),
       'held', case when money then (select coalesce(sum(amount), 0) from ms_wallet) end,
       'months', (select jsonb_agg(jsonb_build_object('m', to_char(m, 'Mon'), 'n', (select count(*) from ms_orders o where o.state <> 'Cancelled' and date_trunc('month', o.at at time zone 'Asia/Kolkata') = m), 'v', case when money then (select coalesce(sum(total), 0) from ms_orders o where o.state <> 'Cancelled' and date_trunc('month', o.at at time zone 'Asia/Kolkata') = m) end) order by m)
          from generate_series(date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '5 months', date_trunc('month', now() at time zone 'Asia/Kolkata'), interval '1 month') m))) end); end $$;

-- one day's tally of one warehouse: opening, in, out, damaged, closing
create or replace function public.ms_tally(p_w uuid, p_day date) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform ms_need(ms_is('warehouse') or ms_is('dispatch') or ms_is('ops') or ms_is('leader'));
  return coalesce((select jsonb_agg(jsonb_build_object('p', t.p, 'open', t.op, 'in', t.i, 'out', t.o, 'damaged', t.d, 'fix', t.f, 'close', t.op + t.i + t.o + t.d + t.f) order by t.n) from (
    select m.product_id p, x.name n, coalesce(sum(m.qty) filter (where m.d_on < p_day), 0) op, coalesce(sum(m.qty) filter (where m.d_on = p_day and m.kind in ('in','return')), 0) i, coalesce(sum(m.qty) filter (where m.d_on = p_day and m.kind = 'out'), 0) o,
      coalesce(sum(m.qty) filter (where m.d_on = p_day and m.kind = 'damaged'), 0) d, coalesce(sum(m.qty) filter (where m.d_on = p_day and m.kind = 'count'), 0) f
    from (select *, (at at time zone 'Asia/Kolkata')::date as d_on from ms_moves where warehouse_id = p_w) m join ms_products x on x.id = m.product_id where m.d_on <= p_day group by 1, 2) t), '[]'); end $$;

-- ---------- centre ----------
create or replace function public.ms_cart_set(p_centre uuid, p_product uuid, p_qty int, p_saved boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare p ms_products; begin perform ms_need(ms_mine(p_centre));
  if coalesce(p_qty, 0) <= 0 then delete from ms_cart where center_id = p_centre and email = mu_email() and product_id = p_product; return; end if;
  select * into p from ms_products where id = p_product;
  if p.id is null or p.state <> 'Live' then raise exception 'This item is not on sale'; end if;
  if p_qty > p.max_qty then raise exception 'You can order up to % of this item at a time', p.max_qty; end if;
  insert into ms_cart values (p_centre, mu_email(), p_product, p_qty, p_saved) on conflict (center_id, email, product_id) do update set qty = excluded.qty, saved = excluded.saved; end $$;
create or replace function public.ms_wish_set(p_centre uuid, p_product uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin perform ms_need(ms_mine(p_centre)); delete from ms_wish where center_id = p_centre and email = mu_email() and product_id = p_product;
  if p_on then insert into ms_wish values (p_centre, mu_email(), p_product); end if; end $$;
create or replace function public.ms_address_save(p_centre uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid := p_id; f boolean; begin perform ms_need(ms_mine(p_centre));
  if coalesce(p->>'phone','') !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number'; end if;
  if coalesce(p->>'pin','') !~ '^[1-9][0-9]{5}$' then raise exception 'Enter a 6-digit PIN code'; end if;
  if length(btrim(coalesce(p->>'line',''))) < 5 then raise exception 'Enter the full address'; end if;
  f := coalesce((p->>'main')::boolean, false) or not exists (select 1 from ms_addresses where center_id = p_centre and active and id is distinct from p_id);
  if f then update ms_addresses set main = false where center_id = p_centre; end if;
  if i is null then
    if (select count(*) from ms_addresses where center_id = p_centre and active) >= 20 then raise exception 'You can save up to 20 addresses'; end if;
    insert into ms_addresses(center_id, label, name, phone, line, city, state, pin, main) values (p_centre, btrim(p->>'label'), btrim(p->>'name'), p->>'phone', btrim(p->>'line'), btrim(p->>'city'), btrim(p->>'state'), p->>'pin', f) returning id into i;
  else update ms_addresses set label = btrim(p->>'label'), name = btrim(p->>'name'), phone = p->>'phone', line = btrim(p->>'line'), city = btrim(p->>'city'), state = btrim(p->>'state'), pin = p->>'pin', main = f where id = i and center_id = p_centre and active;
    if not found then raise exception 'Address not found'; end if; end if;
  return i; end $$;
create or replace function public.ms_address_remove(p_centre uuid, p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin perform ms_need(ms_mine(p_centre)); update ms_addresses set active = false, main = false where id = p_id and center_id = p_centre; end $$;

-- p_items: [{"p": product, "qty": n}]. p_total is what the screen showed; a changed price stops the order.
create or replace function public.ms_place(p_centre uuid, p_address uuid, p_mode uuid, p_items jsonb, p_total numeric) returns int language plpgsql security definer set search_path = public as $$
declare a ms_addresses; m ms_modes; k record; pct numeric; oid uuid; num int; it numeric := 0; fl numeric := 0; w bigint := 0; cr numeric; tot numeric; auto boolean := (ms_set('auto_approve'))::boolean; fr int; begin
  perform ms_need(ms_mine(p_centre));
  if not (ms_set('open'))::boolean then raise exception 'The store is not open for orders yet'; end if;
  perform pg_advisory_xact_lock(740001);  -- one order at a time, so the last unit and the last rupee are never used twice
  pct := ms_pct();
  select * into a from ms_addresses where id = p_address and center_id = p_centre and active; if a.id is null then raise exception 'Choose a delivery address'; end if;
  select * into m from ms_modes where id = p_mode and active and rate is not null; if m.id is null then raise exception 'Choose a delivery mode'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 60 then raise exception 'Your cart is empty'; end if;
  insert into ms_orders(center_id, by_email, address, mode, items, discount, courier, total, weight_g, state, stage_due, ship_due)
  values (p_centre, mu_email(), jsonb_build_object('label', a.label, 'name', a.name, 'phone', a.phone, 'line', a.line, 'city', a.city, 'state', a.state, 'pin', a.pin), m.name, 0, 0, 0, 0, 0, case when auto then 'Dispatch' else 'Finance' end,
    case when not auto then wh_add(now(), (ms_set('stage_hours'))::numeric * 60) end, now() + make_interval(hours => (ms_set('ship_hours'))::int)) returning id, no into oid, num;
  for k in select p.*, sum((x->>'qty')::int)::int q from jsonb_array_elements(p_items) x left join ms_products p on p.id = (x->>'p')::uuid group by p.id loop
    if k.id is null or k.state <> 'Live' or k.price is null then raise exception 'An item in your cart is no longer on sale'; end if;
    if k.q is null or k.q < 1 or k.q > k.max_qty then raise exception 'Check the quantity of %', k.name; end if;
    fr := ms_free(k.id); if fr < k.q then raise exception 'Only % left of %. Change the quantity or request more.', greatest(fr, 0), k.name; end if;
    insert into ms_lines(order_id, product_id, name, price, full_price, qty, weight_g) values (oid, k.id, k.name, round(k.price * (1 - pct / 100)), k.price, k.q, coalesce(k.weight_g, 0));
    it := it + k.q * round(k.price * (1 - pct / 100)); fl := fl + k.q * k.price; w := w + k.q * coalesce(k.weight_g, 0);
    delete from ms_cart where center_id = p_centre and email = mu_email() and product_id = k.id;
  end loop;
  cr := round(m.rate * w / 1000.0); tot := it + cr;
  if p_total is distinct from tot then raise exception 'A price has changed. Please check your cart again.'; end if;
  if ms_balance(p_centre) < tot then raise exception 'Your wallet is short by %. Recharge it to place this order.', ms_rs(tot - ms_balance(p_centre)); end if;
  update ms_orders set items = it, discount = fl - it, courier = cr, total = tot, weight_g = w where id = oid;
  insert into ms_wallet(center_id, amount, kind, note, order_id, who) values (p_centre, -tot, 'Order', 'Order MS-'||num, oid, mu_email());
  perform ms_event(oid, 'Order placed');
  perform ms_tell(null, p_centre, 'Order MS-'||num||' is placed.', oid);
  perform ms_tell(case when auto then 'dispatch' else 'finance' end, null, 'New order MS-'||num||' from '||ms_cname(p_centre), oid);
  if not auto then perform ms_tell('dispatch', null, 'New order MS-'||num||' received from '||ms_cname(p_centre)||'. It reaches you after approval.', oid); end if;
  return num; end $$;

create or replace function public.ms_undo_order(x ms_orders, p_why text) returns void language plpgsql security definer set search_path = public as $$
begin update ms_orders set state = 'Cancelled', why = btrim(p_why), stage_due = null where id = x.id;
  if x.total > 0 then insert into ms_wallet(center_id, amount, kind, note, order_id, who) values (x.center_id, x.total, 'Refund', 'Refund for cancelled order MS-'||x.no, x.id, mu_email()); end if;
  perform ms_event(x.id, 'Cancelled: '||btrim(p_why)||case when x.total > 0 then '. Money returned to the wallet.' else '' end); end $$;
create or replace function public.ms_cancel(p_order uuid, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare x ms_orders; begin select * into x from ms_orders where id = p_order for update; perform ms_need(ms_mine(x.center_id));
  if x.state not in ('Finance','Accounts','Dispatch') or x.complaint_id is not null or exists (select 1 from ms_ships where order_id = p_order) then raise exception 'This order can no longer be cancelled'; end if;
  if length(btrim(coalesce(p_why,''))) = 0 then raise exception 'Choose a reason'; end if;
  perform ms_undo_order(x, p_why); perform ms_tell('dispatch', null, 'Order MS-'||x.no||' was cancelled by the centre', x.id); end $$;
create or replace function public.ms_receive(p_order uuid, p_rating int default null) returns void language plpgsql security definer set search_path = public as $$
declare x ms_orders; begin select * into x from ms_orders where id = p_order for update; perform ms_need(ms_mine(x.center_id));
  if x.state not in ('Delivered','Shipped') then raise exception 'This order is not delivered yet'; end if;
  if exists (select 1 from ms_complaints where order_id = p_order and state = 'Open') then raise exception 'A complaint is open on this order'; end if;
  update ms_ships set state = 'Delivered', done_at = now() where order_id = p_order and state in ('Dispatched','In transit');
  update ms_orders set state = 'Received', received_at = now(), delivered_at = coalesce(delivered_at, now()), rating = coalesce(p_rating, rating) where id = p_order;
  perform ms_event(p_order, 'Receipt confirmed by the centre'); end $$;
create or replace function public.ms_rate(p_order uuid, p_rating int) returns void language plpgsql security definer set search_path = public as $$
declare c uuid; begin select center_id into c from ms_orders where id = p_order; perform ms_need(ms_mine(c)); update ms_orders set rating = p_rating where id = p_order and state in ('Delivered','Received'); end $$;
create or replace function public.ms_complain(p_order uuid, p_kind text, p_note text, p_items jsonb, p_video text, p_link text) returns int language plpgsql security definer set search_path = public, storage as $$
declare x ms_orders; n int; begin select * into x from ms_orders where id = p_order for update; perform ms_need(ms_mine(x.center_id));
  if x.state <> 'Delivered' then raise exception 'Problems can be reported after delivery and before you confirm the receipt'; end if;
  if x.delivered_at + make_interval(days => (ms_set('reply_days'))::int) < now() then raise exception 'The % days to report a problem are over. Please contact Operations.', ms_set('reply_days')#>>'{}'; end if;
  if p_video is null and nullif(btrim(coalesce(p_link,'')),'') is null then raise exception 'Add the unboxing video'; end if;
  if p_video is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'ms-files' and o.name = p_video and o.owner_id = auth.uid()::text) then raise exception 'The video did not upload. Please add it again.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or exists (select 1 from jsonb_array_elements(p_items) i left join ms_lines l on l.id = (i->>'line')::uuid and l.order_id = p_order where l.id is null or coalesce((i->>'qty')::int, 0) not between 1 and l.qty)
    or (select count(*) <> count(distinct i->>'line') from jsonb_array_elements(p_items) i) then raise exception 'Choose the items with a problem and how many'; end if;
  insert into ms_complaints(order_id, center_id, kind, note, items, video, link, by_email) values (p_order, x.center_id, p_kind, btrim(p_note), p_items, p_video, nullif(btrim(coalesce(p_link,'')),''), mu_email()) returning no into n;
  perform ms_event(p_order, 'Problem reported, T-'||n||': '||p_kind); perform ms_tell('ops', null, 'Complaint T-'||n||' from '||ms_cname(x.center_id)||' on MS-'||x.no||': '||p_kind, p_order);
  return n; end $$;
create or replace function public.ms_recharge(p_centre uuid, p_amount numeric, p_utr text, p_paid date, p_proof text) returns void language plpgsql security definer set search_path = public, storage as $$
begin perform ms_need(ms_mine(p_centre));
  if coalesce(p_amount, 0) < 1 then raise exception 'Enter the amount you paid'; end if;
  if length(regexp_replace(coalesce(p_utr,''), '[^A-Za-z0-9]', '', 'g')) < 6 then raise exception 'Enter the UTR or transaction number'; end if;
  if p_paid is null or p_paid > ms_today() then raise exception 'Check the payment date'; end if;
  if exists (select 1 from ms_credits where kind = 'Recharge' and state <> 'Rejected' and upper(utr) = upper(regexp_replace(p_utr, '[^A-Za-z0-9]', '', 'g'))) then raise exception 'This UTR has already been used for a recharge'; end if;
  if p_proof is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'ms-files' and o.name = p_proof and o.owner_id = auth.uid()::text) then raise exception 'The payment photo did not upload. Please add it again.'; end if;
  insert into ms_credits(center_id, kind, amount, utr, paid_on, proof, by_email) values (p_centre, 'Recharge', p_amount, upper(regexp_replace(p_utr, '[^A-Za-z0-9]', '', 'g')), p_paid, p_proof, mu_email());
  perform ms_tell('accounts', null, 'Recharge of '||ms_rs(p_amount)||' from '||ms_cname(p_centre)||' to check', null); end $$;
create or replace function public.ms_request(p_centre uuid, p_product uuid, p_qty int) returns void language plpgsql security definer set search_path = public as $$
begin perform ms_need(ms_mine(p_centre)); if coalesce(p_qty, 0) < 1 then raise exception 'Enter how many you need'; end if;
  insert into ms_requests(center_id, product_id, qty, by_email) select p_centre, id, p_qty, mu_email() from ms_products where id = p_product and state = 'Live' on conflict (center_id, product_id) where state = 'Waiting' do update set qty = excluded.qty, at = now();
  perform ms_tell('warehouse', null, ms_cname(p_centre)||' requested '||p_qty||' × '||(select name from ms_products where id = p_product), null); end $$;
create or replace function public.ms_issue(p_centre uuid, p_product uuid, p_qty int, p_batch text) returns void language plpgsql security definer set search_path = public as $$
declare h int; begin perform ms_need(ms_mine(p_centre)); perform pg_advisory_xact_lock(740002);
  select coalesce((select sum(z.qty) from ms_ship_lines z join ms_ships s on s.id = z.ship_id join ms_lines l on l.id = z.line_id join ms_orders o on o.id = s.order_id where s.state = 'Delivered' and o.center_id = p_centre and l.product_id = p_product), 0)
    - coalesce((select sum(qty) from ms_issues where center_id = p_centre and product_id = p_product), 0) into h;
  if coalesce(p_qty, 0) < 1 or p_qty > h then raise exception 'You have % of this item left', h; end if;
  insert into ms_issues(center_id, product_id, qty, batch, who) values (p_centre, p_product, p_qty, btrim(coalesce(p_batch,'')), mu_email()); end $$;
create or replace function public.ms_read_news() returns void language sql security definer set search_path = public as $$
  insert into ms_seen select mu_email(), coalesce(max(id), 0) from ms_news where auth.uid() is not null on conflict (email) do update set upto = excluded.upto $$;

-- ---------- Finance and Accounts ----------
create or replace function public.ms_approve(p_order uuid, p_from text) returns void language plpgsql security definer set search_path = public as $$
declare x ms_orders; begin select * into x from ms_orders where id = p_order for update;
  if x.id is null or x.state <> p_from or p_from not in ('Finance','Accounts') then raise exception 'This order has already moved on. Refresh the page.'; end if;
  perform ms_need(ms_is(lower(p_from)));
  if p_from = 'Finance' then update ms_orders set state = 'Accounts', stage_due = wh_add(now(), (ms_set('stage_hours'))::numeric * 60) where id = p_order; perform ms_event(p_order, 'Approved by Finance'); perform ms_tell('accounts', null, 'Order MS-'||x.no||' is waiting for Accounts', p_order);
  else update ms_orders set state = 'Dispatch', stage_due = null where id = p_order; perform ms_event(p_order, 'Approved by Accounts'); perform ms_tell('dispatch', null, 'Order MS-'||x.no||' is ready to pack for '||ms_cname(x.center_id), p_order); end if; end $$;
create or replace function public.ms_reject(p_order uuid, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare x ms_orders; begin select * into x from ms_orders where id = p_order for update;
  perform ms_need((x.state = 'Finance' and ms_is('finance')) or (x.state = 'Accounts' and ms_is('accounts')) or (x.state = 'Dispatch' and ms_is('ops')));
  if length(btrim(coalesce(p_why,''))) < 3 then raise exception 'Write the reason. The centre will see it.'; end if;
  if x.complaint_id is not null then raise exception 'A replacement cannot be cancelled'; end if;
  if exists (select 1 from ms_ships where order_id = p_order) then raise exception 'Part of this order has already left the warehouse'; end if;
  perform ms_undo_order(x, p_why); perform ms_tell(null, x.center_id, 'Order MS-'||x.no||' was not approved: '||btrim(p_why)||'. The money is back in your wallet.', p_order); end $$;
create or replace function public.ms_credit_decide(p_id uuid, p_ok boolean, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare x ms_credits; begin perform ms_need(ms_is('accounts')); select * into x from ms_credits where id = p_id for update;
  if x.id is null or x.state <> 'Pending' then raise exception 'This one is already decided. Refresh the page.'; end if;
  if not p_ok and length(btrim(coalesce(p_why,''))) < 3 then raise exception 'Write the reason. The centre will see it.'; end if;
  update ms_credits set state = case when p_ok then 'Credited' else 'Rejected' end, why = case when p_ok then why else btrim(p_why) end, decided_by = mu_email(), decided_at = now() where id = p_id;
  if p_ok then insert into ms_wallet(center_id, amount, kind, note, order_id, who) values (x.center_id, x.amount, x.kind, case when x.kind = 'Recharge' then 'Recharge, UTR '||x.utr else 'Refund for order MS-'||(select no from ms_orders where id = x.order_id) end, x.order_id, mu_email()); end if;
  perform ms_tell(null, x.center_id, x.kind||' of '||ms_rs(x.amount)||case when p_ok then ' is in your wallet.' else ' was not accepted: '||btrim(p_why) end, x.order_id);
  perform ms_say(x.kind||' of '||ms_rs(x.amount)||' for '||ms_cname(x.center_id)||case when p_ok then ': credited' else ': rejected' end); end $$;
create or replace function public.ms_wallet_adjust(p_centre uuid, p_amount numeric, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin perform ms_need(ms_is('accounts')); if length(btrim(coalesce(p_note,''))) < 3 then raise exception 'Write the reason'; end if;
  if coalesce(p_amount, 0) = 0 or abs(p_amount) > 10000000 then raise exception 'Check the amount'; end if;
  insert into ms_wallet(center_id, amount, kind, note, who) select id, p_amount, 'Adjustment', btrim(p_note), mu_email() from centers where id = p_centre;
  if not found then raise exception 'Choose a centre'; end if;
  perform ms_tell(null, p_centre, 'Your wallet was changed by '||ms_rs(p_amount)||': '||btrim(p_note), null); perform ms_say('Wallet of '||ms_cname(p_centre)||' changed by '||ms_rs(p_amount)||': '||btrim(p_note)); end $$;

-- ---------- Dispatch and Warehouse ----------
-- p_parcels: [{"w": warehouse, "courier": "", "docket": "", "eta": "", "lines": [{"line": id, "qty": n}]}]; p_wait: [{"line": id, "why": "", "date": ""}]
create or replace function public.ms_ship(p_order uuid, p_parcels jsonb, p_wait jsonb) returns void language plpgsql security definer set search_path = public as $$
declare x ms_orders; b jsonb; l jsonb; ln ms_lines; s uuid; n int := 0; begin perform ms_need(ms_is('dispatch')); perform pg_advisory_xact_lock(740001);
  select * into x from ms_orders where id = p_order for update; if x.id is null or x.state <> 'Dispatch' then raise exception 'This order is not waiting for dispatch. Refresh the page.'; end if;
  for b in select * from jsonb_array_elements(coalesce(p_parcels, '[]')) loop
    if jsonb_array_length(coalesce(b->'lines','[]')) = 0 then continue; end if;
    if length(btrim(coalesce(b->>'courier',''))) = 0 or length(btrim(coalesce(b->>'docket',''))) = 0 then raise exception 'Every parcel needs a courier and a docket number'; end if;
    if nullif(b->>'eta','') is null or (b->>'eta')::date < ms_today() then raise exception 'Every parcel needs an expected delivery date'; end if;
    insert into ms_ships(order_id, warehouse_id, courier, docket, eta, who) values (p_order, (b->>'w')::uuid, btrim(b->>'courier'), btrim(b->>'docket'), (b->>'eta')::date, mu_email()) returning id into s; n := n + 1;
    for l in select * from jsonb_array_elements(b->'lines') loop
      select * into ln from ms_lines where id = (l->>'line')::uuid and order_id = p_order;
      if ln.id is null or coalesce((l->>'qty')::int, 0) < 1 or (l->>'qty')::int > ms_left(ln.id) then raise exception 'Check the quantity of %', coalesce(ln.name, 'an item'); end if;
      insert into ms_ship_lines values (s, ln.id, (l->>'qty')::int);
      perform ms_move(ln.product_id, (b->>'w')::uuid, 'out', -(l->>'qty')::int, 'Order MS-'||x.no, p_order); end loop;
    perform ms_event(p_order, 'Parcel sent from '||(select name from ms_warehouses where id = (b->>'w')::uuid)||' with '||btrim(b->>'courier')||', docket '||btrim(b->>'docket'));
  end loop;
  for l in select * from jsonb_array_elements(coalesce(p_wait, '[]')) loop
    update ms_lines set wait_why = nullif(btrim(coalesce(l->>'why','')),''), wait_date = nullif(l->>'date','')::date where id = (l->>'line')::uuid and order_id = p_order; end loop;
  if n = 0 and jsonb_array_length(coalesce(p_wait,'[]')) = 0 then raise exception 'Nothing to send'; end if;
  update ms_lines set wait_why = null, wait_date = null where order_id = p_order and ms_left(id) = 0;
  perform ms_recalc(p_order);
  if n > 0 then perform ms_tell(null, x.center_id, 'Order MS-'||x.no||case when (select state from ms_orders where id = p_order) = 'Dispatch' then ' is partly on the way. The rest follows.' else ' is on the way.' end, p_order);
  else perform ms_event(p_order, 'Waiting for stock'); perform ms_tell(null, x.center_id, 'Order MS-'||x.no||' is waiting for stock. See the new date in the order.', p_order); end if; end $$;
create or replace function public.ms_ship_state(p_ship uuid, p_state text) returns void language plpgsql security definer set search_path = public as $$
declare s ms_ships; x ms_orders; l record; begin perform ms_need(ms_is('dispatch')); select * into x from ms_orders where id = (select order_id from ms_ships where id = p_ship) for update; select * into s from ms_ships where id = p_ship for update;
  if s.id is null or s.state not in ('Dispatched','In transit') or p_state not in ('In transit','Delivered','Not delivered') or p_state = s.state then raise exception 'This parcel has already moved on. Refresh the page.'; end if;
  update ms_ships set state = p_state, done_at = case when p_state <> 'In transit' then now() end where id = p_ship;
  if p_state = 'Not delivered' then for l in select z.qty, n.product_id from ms_ship_lines z join ms_lines n on n.id = z.line_id where z.ship_id = p_ship loop perform ms_move(l.product_id, s.warehouse_id, 'return', l.qty, 'Came back, docket '||s.docket, x.id); end loop; end if;
  perform ms_event(x.id, 'Parcel '||s.docket||': '||lower(p_state)); perform ms_recalc(x.id); end $$;
create or replace function public.ms_stock_move(p_product uuid, p_w uuid, p_kind text, p_qty int, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare h int; r record; begin perform ms_need(ms_is('warehouse')); perform pg_advisory_xact_lock(740001);
  if p_kind not in ('in','out','damaged','count') or p_qty is null or p_qty < 0 or p_qty > 1000000 or (p_qty = 0 and p_kind <> 'count') then raise exception 'Check the quantity'; end if;
  if p_kind in ('out','damaged') and length(btrim(coalesce(p_note,''))) < 3 then raise exception 'Write the reason'; end if;
  if p_kind = 'count' then select coalesce((select qty from ms_stock where product_id = p_product and warehouse_id = p_w), 0) into h; if h = p_qty then return; end if; perform ms_move(p_product, p_w, 'count', p_qty - h, coalesce(nullif(btrim(p_note),''), 'Stock counted'), null);
  else perform ms_move(p_product, p_w, p_kind, case when p_kind = 'in' then p_qty else -p_qty end, nullif(btrim(p_note),''), null); end if;
  if ms_free(p_product) > 0 then for r in update ms_requests set state = 'Back in stock' where product_id = p_product and state = 'Waiting' and qty <= ms_free(p_product) returning center_id, qty loop
    perform ms_tell(null, r.center_id, (select name from ms_products where id = p_product)||' is back in stock. You asked for '||r.qty||'.', null); end loop; end if; end $$;
create or replace function public.ms_request_eta(p_product uuid, p_eta date) returns void language plpgsql security definer set search_path = public as $$
declare r record; begin perform ms_need(ms_is('warehouse') or ms_is('ops')); if p_eta is null or p_eta < ms_today() then raise exception 'Choose a coming date'; end if;
  for r in update ms_requests set eta = p_eta where product_id = p_product and state = 'Waiting' returning center_id loop perform ms_tell(null, r.center_id, (select name from ms_products where id = p_product)||' is expected by '||to_char(p_eta, 'DD Mon')||'.', null); end loop; end $$;

-- ---------- Operations ----------
-- p_how: replace (a free order goes to Dispatch), refund (the amount waits for Accounts) or close
create or replace function public.ms_complaint_decide(p_id uuid, p_how text, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare k ms_complaints; x ms_orders; oid uuid; num int; amt numeric; begin perform ms_need(ms_is('ops')); select * into k from ms_complaints where id = p_id for update; select * into x from ms_orders where id = k.order_id for update;
  if k.id is null or k.state <> 'Open' then raise exception 'This complaint is already decided. Refresh the page.'; end if;
  if length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'Write the reason. The centre will see it.'; end if;
  if p_how = 'replace' then
    insert into ms_orders(center_id, by_email, address, mode, items, discount, courier, total, weight_g, state, ship_due, complaint_id) values (x.center_id, mu_email(), x.address, x.mode, 0, 0, 0, 0, 0, 'Dispatch', now() + make_interval(hours => (ms_set('ship_hours'))::int), k.id) returning id, no into oid, num;
    insert into ms_lines(order_id, product_id, name, price, full_price, qty, weight_g) select oid, l.product_id, l.name, 0, 0, (i->>'qty')::int, l.weight_g from jsonb_array_elements(k.items) i join ms_lines l on l.id = (i->>'line')::uuid;
    update ms_orders set weight_g = (select coalesce(sum(qty * weight_g), 0) from ms_lines where order_id = oid) where id = oid;
    perform ms_event(oid, 'Free replacement for MS-'||x.no||', complaint T-'||k.no); perform ms_tell('dispatch', null, 'Replacement MS-'||num||' to pack for '||ms_cname(x.center_id), oid);
  elsif p_how = 'refund' then select sum((i->>'qty')::int * l.price) into amt from jsonb_array_elements(k.items) i join ms_lines l on l.id = (i->>'line')::uuid;
    if coalesce(amt, 0) <= 0 then raise exception 'There is nothing to refund on this order'; end if;
    insert into ms_credits(center_id, kind, amount, order_id, why, by_email) values (x.center_id, 'Refund', amt, x.id, 'Complaint T-'||k.no||': '||btrim(p_reason), mu_email()); perform ms_tell('accounts', null, 'Refund of '||ms_rs(amt)||' for '||ms_cname(x.center_id)||' to credit', x.id);
  elsif p_how <> 'close' then raise exception 'Choose what to do'; end if;
  update ms_complaints set state = case p_how when 'replace' then 'Replacement sent' when 'refund' then 'Refund sent to Accounts' else 'Closed' end, reason = btrim(p_reason), decided_by = mu_email(), decided_at = now() where id = p_id;
  update ms_orders set state = 'Received', received_at = now() where id = x.id;
  perform ms_event(x.id, 'Complaint T-'||k.no||case p_how when 'replace' then ' accepted: free replacement MS-'||num when 'refund' then ' accepted: refund' else ' closed' end);
  perform ms_tell(null, x.center_id, 'Complaint T-'||k.no||case p_how when 'replace' then ' accepted. Replacement MS-'||num||' is being packed.' when 'refund' then ' accepted. The refund is with Accounts.' else ' closed: '||btrim(p_reason) end, coalesce(oid, x.id)); end $$;

-- ---------- follow-ups ----------
-- asks whoever has each order now. Staff may ask about any open order; a centre about its own.
create or replace function public.ms_follow(p_orders uuid[], p_note text) returns int language plpgsql security definer set search_path = public as $$
declare x ms_orders; n int := 0; t text; st boolean := ms_staff(); mine boolean; r record; cc uuid; ids uuid[] := '{}'; begin
  if length(btrim(coalesce(p_note,''))) < 3 then raise exception 'Write what you need'; end if;
  if coalesce(cardinality(p_orders), 0) not between 1 and 100 then raise exception 'Choose 1 to 100 orders'; end if;
  for x in select * from ms_orders where id = any(p_orders) order by no for update loop
    mine := not st; cc := x.center_id; perform ms_need(st or ms_mine(cc));
    t := case x.state when 'Finance' then 'finance' when 'Accounts' then 'accounts' when 'Dispatch' then 'dispatch' when 'Shipped' then 'dispatch'
      when 'Delivered' then case when exists (select 1 from ms_complaints where order_id = x.id and state = 'Open') then 'ops' when mine then null else 'centre' end end;
    if t is null then continue; end if;
    if mine and exists (select 1 from ms_follows where order_id = x.id and step = x.state and from_centre and at > now() - interval '12 hours') then raise exception 'You already asked about this order today. The team can see it.'; end if;
    if exists (select 1 from ms_follows where order_id = x.id and step = x.state and by_email = mu_email() and at > now() - interval '5 minutes') then continue; end if;
    insert into ms_follows(order_id, step, to_role, note, from_centre, by_email) values (x.id, x.state, t, btrim(p_note), mine, mu_email()); n := n + 1; ids := ids || x.id;
    if t = 'centre' then perform ms_tell(null, x.center_id, 'Motion asks about order MS-'||x.no||': '||btrim(p_note), x.id); end if; end loop;
  if n = 0 then raise exception 'These orders were asked about a few minutes ago, or are already closed'; end if;
  -- one message for each team, however many orders
  for r in select f.to_role, string_agg('MS-'||o.no, ', ' order by o.no) l, count(*) c, min(o.id::text)::uuid one from ms_follows f join ms_orders o on o.id = f.order_id where f.order_id = any(ids) and f.by_email = mu_email() and f.at = now() and f.to_role <> 'centre' group by f.to_role loop
    perform ms_tell(r.to_role, null, case when mine then ms_cname(cc) else ms_name(mu_email()) end||' asks about '||left(r.l, 300)||': '||btrim(p_note), case when r.c = 1 then r.one end); end loop;
  return n; end $$;
create or replace function public.ms_follow_reply(p_id uuid, p_reply text, p_promise timestamptz) returns void language plpgsql security definer set search_path = public as $$
declare f ms_follows; x ms_orders; m text; g record; begin select * into f from ms_follows where id = p_id for update; select * into x from ms_orders where id = f.order_id;
  perform ms_need(f.id is not null and case when f.to_role = 'centre' then ms_mine(x.center_id) else ms_is(f.to_role) end);
  if length(btrim(coalesce(p_reply,''))) < 2 then raise exception 'Write a reply'; end if;
  if p_promise is not null and p_promise < now() then raise exception 'Choose a coming time'; end if;
  m := 'Reply on order MS-'||x.no||': '||btrim(p_reply)||case when p_promise is not null then ' (by '||to_char(p_promise at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am')||')' else '' end;
  -- one reply answers everyone who asked this team about this order at this step
  for g in with u as (update ms_follows set reply = btrim(p_reply), promise = p_promise, reply_by = mu_email(), reply_at = now() where id = p_id or (order_id = f.order_id and step = f.step and to_role = f.to_role and reply is null) returning from_centre, by_email)
      select distinct from_centre, case when from_centre then null else by_email end em from u loop
    if g.from_centre then perform ms_tell(null, x.center_id, m, x.id); else insert into ms_news(email, txt, order_id) values (g.em, m, x.id); end if; end loop; end $$;

-- ---------- Admin ----------
create or replace function public.ms_product_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid := p_id; pr numeric := nullif(p->>'price','')::numeric; wt int := nullif(p->>'weight','')::int; begin perform ms_need(ms_admin());
  if p->>'state' = 'Live' and (pr is null or wt is null) then raise exception 'An item needs a price and a weight before it goes on sale'; end if;
  if nullif(btrim(p->>'barcode'),'') is not null and exists (select 1 from ms_products where barcode = btrim(p->>'barcode') and id is distinct from p_id) then raise exception 'Another item has this barcode'; end if;
  if i is null then insert into ms_products(name, cat) values (btrim(p->>'name'), btrim(p->>'cat')) returning id into i; end if;
  update ms_products set name = btrim(p->>'name'), cat = btrim(p->>'cat'), cohort = btrim(coalesce(p->>'cohort','')), price = pr, weight_g = wt, barcode = nullif(btrim(p->>'barcode'),''), low_at = coalesce(nullif(p->>'low_at','')::int, 20), max_qty = coalesce(nullif(p->>'max','')::int, 500),
    photo = nullif(p->>'photo',''), art = coalesce(nullif(p->>'art',''), 'box'), about = btrim(coalesce(p->>'about','')), contents = coalesce(p->'contents', '[]'), words = btrim(coalesce(p->>'words','')), state = p->>'state' where id = i;
  if not found then raise exception 'Item not found'; end if;
  perform ms_say('Saved item '||btrim(p->>'name')||', price '||coalesce(ms_rs(pr), 'not set')||', '||(p->>'state')); return i; end $$;
create or replace function public.ms_settings_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare n jsonb; begin perform ms_need(ms_admin()); select v || p into n from ms_settings for update;
  if exists (select 1 from jsonb_object_keys(p) k where not (select v ? k from ms_settings)) then raise exception 'Unknown setting'; end if;
  if (n->>'stage_hours')::numeric not between 1 and 100 or (n->>'ship_hours')::int not between 1 and 720 or (n->>'reply_days')::int not between 1 and 60 or (n->>'min_balance')::numeric < 0 or (n->>'sale_pct')::numeric not between 0 and 90 or (n->>'sale_to')::date < (n->>'sale_from')::date then raise exception 'Check the values'; end if;
  if (n->>'open')::boolean and not (select (v->>'open')::boolean from ms_settings) then
    if not exists (select 1 from ms_products where state = 'Live') then raise exception 'Put at least one item on sale first'; end if;
    if not exists (select 1 from ms_modes where active and rate is not null) then raise exception 'Set at least one delivery mode first'; end if; end if;
  update ms_settings set v = n where id = 1; perform ms_say('Changed settings: '||left(p::text, 300)); end $$;
create or replace function public.ms_list_save(p_kind text, p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin perform ms_need(ms_admin()); if length(btrim(coalesce(p->>'name',''))) = 0 then raise exception 'Enter a name'; end if;
  if p_kind = 'warehouse' then if p_id is null then insert into ms_warehouses(name) values (btrim(p->>'name')); else update ms_warehouses set name = btrim(p->>'name'), active = (p->>'active')::boolean where id = p_id; end if;
  elsif p_kind = 'courier' then if p_id is null then insert into ms_couriers(name) values (btrim(p->>'name')); else update ms_couriers set name = btrim(p->>'name'), active = (p->>'active')::boolean where id = p_id; end if;
  elsif p_kind = 'mode' then
    if (p->>'active')::boolean and nullif(p->>'rate','') is null then raise exception 'Enter the rate per kg first. Use 0 for pickup.'; end if;
    if p_id is null then insert into ms_modes(name, note, rate, active, pos) values (btrim(p->>'name'), btrim(coalesce(p->>'note','')), nullif(p->>'rate','')::numeric, (p->>'active')::boolean, 9);
    else update ms_modes set name = btrim(p->>'name'), note = btrim(coalesce(p->>'note','')), rate = nullif(p->>'rate','')::numeric, active = (p->>'active')::boolean where id = p_id; end if;
  else raise exception 'Unknown list'; end if; perform ms_say('Saved '||p_kind||' '||btrim(p->>'name')); end $$;
create or replace function public.ms_member_add(p_email text, p_role text, p_centre uuid) returns void language plpgsql security definer set search_path = public as $$
declare m text := lower(btrim(p_email)); begin perform ms_need(ms_admin());
  if p_role = 'admin' and not mu_can_add() then raise exception 'Only a Super Admin can add another admin'; end if;
  if not mu_can_sign_in(m) then raise exception 'This email cannot sign in. Use a Motion email address.'; end if;
  if p_role = 'centre' and p_centre is null then raise exception 'Choose the centre'; end if;
  insert into ms_members(email, role, center_id, added_by) values (m, p_role, case when p_role = 'centre' then p_centre end, mu_email()) on conflict do nothing; perform ms_say('Gave '||m||' the login '||p_role||coalesce(' for '||ms_cname(case when p_role = 'centre' then p_centre end), '')); end $$;
-- centre logins from Connect 360: its official centre emails, matched on the centre's name. Adds only; never removes.
create or replace function public.ms_centres_from_connect() returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; miss text[] := '{}'; bad text[] := '{}'; k int; begin perform ms_need(ms_admin());
  if to_regclass('public.cc_centres') is null then raise exception 'Connect 360 is not available here'; end if;
  for r in execute $q$ select c.name, z.id, lower(btrim(e)) em from cc_centres c cross join lateral unnest(c.emails) e
      left join lateral (select min(x.id::text)::uuid id from centers x where x.dataset = 'live' and x.active and x.removed_at is null and not x.upcoming
        and regexp_replace(lower(x.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(c.name), '[^a-z0-9]', '', 'g') having count(*) = 1) z on true
      where c.active and btrim(coalesce(e, '')) <> '' $q$ loop
    if r.id is null then if not r.name = any(miss) then miss := miss || r.name; end if; continue; end if;
    if r.em !~ '^[^@[:space:]]+@[^@[:space:]]+$' or not mu_can_sign_in(r.em) then bad := bad || r.em; continue; end if;
    insert into ms_members(email, role, center_id, added_by) values (r.em, 'centre', r.id, mu_email()) on conflict do nothing; get diagnostics k = row_count; n := n + k; end loop;
  perform ms_say('Brought '||n||' centre logins from Connect 360'); return jsonb_build_object('added', n, 'missing', to_jsonb(miss), 'bad', to_jsonb(bad)); end $$;
create or replace function public.ms_member_remove(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare m ms_members; begin perform ms_need(ms_admin()); select * into m from ms_members where id = p_id; if m.role = 'admin' and not mu_can_add() then raise exception 'Only a Super Admin can remove an admin'; end if;
  delete from ms_members where id = p_id; if m.id is not null then perform ms_say('Removed '||m.email||' as '||m.role); end if; end $$;

-- ---------- files: unboxing videos and payment photos (private), product photos (public) ----------
create or replace function public.ms_can_upload() returns boolean language sql stable security definer set search_path = public as $$ select auth.uid() is not null and exists (select 1 from ms_members where email = mu_email()) or ms_admin() $$;
create or replace function public.ms_file(p_name text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ms_complaints where video = p_name and (ms_is('ops') or ms_mine(center_id))) or exists (select 1 from ms_credits where proof = p_name and (ms_is('accounts') or ms_is('finance') or ms_mine(center_id))) $$;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values
  ('ms-files','ms-files',false,52428800,array['video/mp4','video/webm','video/quicktime','image/jpeg']), ('ms-products','ms-products',true,1048576,array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists ms_file_in on storage.objects;  create policy ms_file_in on storage.objects for insert to authenticated with check (bucket_id = 'ms-files' and name ~ '^[0-9a-f-]{36}\.(mp4|webm|mov|jpg)$' and public.ms_can_upload());
drop policy if exists ms_file_out on storage.objects; create policy ms_file_out on storage.objects for select to authenticated using (bucket_id = 'ms-files' and (owner_id = auth.uid()::text or public.ms_file(name)));
drop policy if exists ms_product_in on storage.objects; create policy ms_product_in on storage.objects for insert to authenticated with check (bucket_id = 'ms-products' and name ~ '^[0-9a-f-]{36}\.jpg$' and public.ms_admin());

-- ---------- first set-up: names from the Action Plan. No prices, weights, rates or stock: an admin adds the real ones. ----------
do $$ begin
  if not exists (select 1 from ms_warehouses) then insert into ms_warehouses(name) values ('Warehouse 1'), ('Warehouse 2'); end if;
  if not exists (select 1 from ms_modes) then insert into ms_modes(name, note, rate, active, pos) values ('Surface', '5 to 7 days', null, false, 1), ('Express air', '2 to 3 days', null, false, 2), ('Pickup', 'Collect from the warehouse', 0, true, 3); end if;
  if not exists (select 1 from ms_products) then
    insert into ms_products(name, cat, cohort, art, about, contents)
    select 'Admission Kit Set '||s||' · '||k, 'Admission Kits', k, case s when 1 then 'kit' else 'kit2' end, case s when 1 then 'First set for a new admission.' else 'Second set, sent after Set 1.' end, '[]'
    from unnest(array['Class 8','Class 9','Class 10','11 JEE','11 NEET','12 JEE','12 NEET']) k, generate_series(1, 2) s;
    insert into ms_products(name, cat, art, state) values ('Pen','Stationery','pen','Stock only'), ('Pencil','Stationery','pen','Stock only'), ('A4 sheets (ream)','Stationery','paper','Stock only');
  end if; end $$;

-- no direct table access for anyone; everything goes through the functions above
do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'ms\_%' loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, public, authenticated', t); end loop;
  for f in select p.oid::regprocedure s, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'ms\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nm in ('ms_home','ms_tally','ms_cart_set','ms_wish_set','ms_address_save','ms_address_remove','ms_place','ms_cancel','ms_receive','ms_rate','ms_complain','ms_recharge','ms_request','ms_issue','ms_read_news','ms_approve','ms_reject','ms_credit_decide','ms_wallet_adjust',
      'ms_ship','ms_ship_state','ms_stock_move','ms_request_eta','ms_complaint_decide','ms_follow','ms_follow_reply','ms_product_save','ms_settings_save','ms_list_save','ms_member_add','ms_member_remove','ms_centres_from_connect','ms_can_upload','ms_file','ms_admin') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop; end $$;
