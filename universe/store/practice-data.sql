-- Sample data for the practice store. Runs after store.sql, inside the visitor's own browser only.
create or replace function be(e text) returns void language sql as $$ select set_config('app.jwt', case when e = '' then '' else jsonb_build_object('email', e, 'sub', md5(e)::uuid)::text end, false) $$;
insert into centers(dataset, name, city) values ('live','Centre 014, Jaipur','Jaipur'),('live','Centre 031, Jaipur','Jaipur'),('live','Centre 027, Jaipur','Jaipur'),('live','Centre 052, Indore','Indore'),('live','Centre 061, Udaipur','Udaipur'),('live','Centre 009, Kota','Kota'),('live','Centre 044, Bhopal','Bhopal'),('live','Centre 072, Nagpur','Nagpur');
insert into ms_members(email, role, center_id, added_by) select 'centre@practice', 'centre', id, 'sample' from centers where name = 'Centre 014, Jaipur';
insert into ms_members(email, role, center_id, added_by) select 'c' || row_number() over () || '@practice', 'centre', id, 'sample' from centers where name <> 'Centre 014, Jaipur';
insert into ms_members(email, role, added_by) select r || '@practice', r, 'sample' from unnest(array['finance','accounts','dispatch','warehouse','ops','leader']) r;
insert into ms_couriers(name) values ('Courier A'), ('Courier B');
update ms_modes set rate = 18, active = true where name = 'Surface'; update ms_modes set rate = 45, active = true where name = 'Express air';
update ms_products set price = case when name like '%Set 1%' then 2100 else 1450 end, weight_g = case when name like '%Set 1%' then 4800 else 3600 end, state = 'Live', words = 'bag books',
  contents = case when name like '%Set 1%' then '["Bag × 1","Subject modules × 4 each","Notebook × 3","Pen × 2","Pencil × 2"]'::jsonb else '["Subject modules × 4 each","Practice book × 1","Notebook × 2"]'::jsonb end where cat = 'Admission Kits';
insert into ms_products(name, cat, cohort, price, weight_g, art, state, about, contents, words) values
 ('Physics Module Set · 11 JEE','Books & Modules','11 JEE',640,1400,'book','Live','Theory and practice modules for Physics.','["Modules × 4"]','kitab book'),
 ('Chemistry Module Set · 11 NEET','Books & Modules','11 NEET',620,1350,'book','Live','Theory and practice modules for Chemistry.','["Modules × 4"]','kitab book'),
 ('Maths Module Set · 12 JEE','Books & Modules','12 JEE',660,1500,'book','Live','Theory and practice modules for Maths.','["Modules × 4"]','kitab book'),
 ('Biology Module Set · 12 NEET','Books & Modules','12 NEET',650,1450,'book','Live','Theory and practice modules for Biology.','["Modules × 4"]','kitab book'),
 ('Foundation Book Set · Class 9','Books & Modules','Class 9',520,1200,'book','Live','Science and Maths foundation books.','["Books × 3"]','kitab book'),
 ('DPP Booklet Pack of 10','Books & Modules','',380,900,'paper','Live','Daily practice problem booklets.','["Booklets × 10"]','dpp practice'),
 ('Student T-shirt · Medium','Uniform','',290,220,'shirt','Live','Cotton T-shirt for students.','[]','uniform dress tshirt'),
 ('Student T-shirt · Large','Uniform','',290,240,'shirt','Live','Cotton T-shirt for students.','[]','uniform dress tshirt'),
 ('Student Bag','Uniform','',560,700,'bag','Live','Two-pocket student bag.','[]','bag basta'),
 ('ID Card and Lanyard Pack of 25','Uniform','',450,600,'card','Live','Blank ID cards with lanyards.','["ID cards × 25","Lanyards × 25"]','icard id'),
 ('Notebook Pack of 6','Stationery','',240,1100,'note','Live','Ruled notebooks, 160 pages.','["Notebooks × 6"]','copy register'),
 ('Pen Box of 50','Stationery','',250,450,'pen','Live','Blue ball pens.','["Pens × 50"]','pen'),
 ('Whiteboard Marker Box of 10','Stationery','',320,300,'pen','Live','Black and blue markers.','["Markers × 10"]','marker'),
 ('Admission Form Pad of 50','Forms','',180,800,'form','Live','Numbered admission forms.','["Forms × 50"]','form admission'),
 ('Fee Receipt Book','Forms','',90,350,'form','Live','Receipts in duplicate.','["Leaves × 100"]','receipt'),
 ('Reception Standee','Branding','',1150,3200,'stand','Live','Roll-up standee, 6 ft.','[]','banner standee'),
 ('Brochure Pack of 100','Branding','',700,2500,'paper','Live','Course brochures.','["Brochures × 100"]','pamphlet flyer');
with n as (select id, row_number() over (order by cat, name) i from ms_products) update ms_products p set barcode = '8901' || lpad(n.i::text, 6, '0') from n where n.id = p.id;
select be('admin@practice'); select ms_settings_save('{"pay_to":"Account name: Sample Motion Account\nBank: Sample Bank, Kota\n(Sample only. Do not send money.)","help":"Sample support desk, 11 am to 6 pm","banner":""}');
select ms_settings_save('{"open":true}');
select be('warehouse@practice');
do $$ declare p record; w1 uuid; w2 uuid; i int := 0; a int; b int; begin select id into w1 from ms_warehouses where name = 'Warehouse 1'; select id into w2 from ms_warehouses where name = 'Warehouse 2';
  for p in select * from ms_products order by cat, name loop i := i + 1; a := 90 + (i * 37) % 160; b := 40 + (i * 53) % 90;
    if p.name in ('Admission Kit Set 2 · 12 NEET','Reception Standee') then continue; end if;
    if p.name = 'Admission Kit Set 1 · 11 NEET' then a := 52; b := 0; end if; if p.state = 'Stock only' then a := 4000; end if;
    perform ms_stock_move(p.id, w1, 'in', a, 'Opening stock'); if b > 0 then perform ms_stock_move(p.id, w2, 'in', b, 'Opening stock'); end if; end loop;
  update ms_moves set at = now() - interval '40 days'; end $$;
do $$ declare m record; a uuid; i int := 0; begin for m in select * from ms_members where role = 'centre' order by email desc loop i := i + 1; perform be(m.email);
  perform ms_address_save(m.center_id, null, jsonb_build_object('label','Main campus','name','Centre Manager','phone','98' || lpad((i * 1234567 % 100000000)::text, 8, '0'),'line',(10 + i) || ', Sample Road, near City Park','city',(select city from centers where id = m.center_id),'state',case (select city from centers where id = m.center_id) when 'Indore' then 'Madhya Pradesh' when 'Bhopal' then 'Madhya Pradesh' when 'Nagpur' then 'Maharashtra' else 'Rajasthan' end,'pin',(302000 + i)::text,'main',true));
  perform be('accounts@practice'); perform ms_wallet_adjust(m.center_id, (array[90000,82000,140000,76000,96000,120000,64000,100000])[1 + i % 8], 'Opening balance'); end loop;
  update ms_wallet set at = now() - interval '40 days'; end $$;
-- helper: one order by one centre, moved as far as asked, then placed in the past
create or replace function practice_order(em text, its jsonb, days numeric, upto text, md text default 'Surface') returns uuid language plpgsql as $$
declare c uuid; a uuid; m uuid; items jsonb; tot numeric; wt numeric; n int; o uuid; w uuid; pc numeric := ms_pct(); d interval := make_interval(hours => (days * 24)::int); begin
  select center_id into c from ms_members where email = em and role = 'centre'; select id into a from ms_addresses where center_id = c limit 1; select id into m from ms_modes where name = md; select id into w from ms_warehouses where name = 'Warehouse 1';
  select jsonb_agg(jsonb_build_object('p', p.id, 'qty', x.value::int)), sum(x.value::int * round(p.price * (1 - pc / 100))), sum(x.value::int * p.weight_g) into items, tot, wt from jsonb_each_text(its) x join ms_products p on p.name = x.key;
  tot := tot + (select round(rate * wt / 1000) from ms_modes where id = m);
  perform be(em); n := ms_place(c, a, m, items, tot); select id into o from ms_orders where no = n;
  if upto <> 'Finance' then perform be('finance@practice'); perform ms_approve(o, 'Finance'); end if;
  if upto not in ('Finance','Accounts') then perform be('accounts@practice'); perform ms_approve(o, 'Accounts'); end if;
  if upto in ('Shipped','Delivered','Received') then perform be('dispatch@practice');
    perform ms_ship(o, jsonb_build_array(jsonb_build_object('w', w, 'courier', 'Courier A', 'docket', 'D-' || n, 'eta', ms_today() + 3, 'lines', (select jsonb_agg(jsonb_build_object('line', id, 'qty', qty)) from ms_lines where order_id = o))), '[]');
    if upto <> 'Shipped' then perform ms_ship_state(id, 'Delivered') from ms_ships where order_id = o; end if; end if;
  if upto = 'Received' then perform be(em); perform ms_receive(o, 4 + n % 2); end if;
  update ms_orders set at = at - d, stage_due = wh_add(now() - d, 300), ship_due = ship_due - d, shipped_at = shipped_at - d + interval '30 hours', delivered_at = delivered_at - d + interval '4 days', received_at = received_at - d + interval '5 days' where id = o;
  update ms_orders set delivered_at = case when delivered_at is not null then least(delivered_at, now() - interval '20 hours') end, received_at = case when received_at is not null then least(received_at, now() - interval '9 hours') end, shipped_at = case when shipped_at is not null then least(shipped_at, now() - interval '22 hours') end where id = o;
  update ms_events e set at = least(now() - interval '1 minute' * (20 - k.r), now() - d + interval '7 hours' * (k.r - 1)) from (select id, row_number() over (order by id) r from ms_events where order_id = o) k where k.id = e.id;
  update ms_steps e set at = least(now() - interval '1 minute' * (20 - k.r), case e.step when 'Delivered' then (select delivered_at from ms_orders where id = o) when 'Received' then (select received_at from ms_orders where id = o) when 'Shipped' then now() - d + interval '30 hours' else now() - d + interval '7 hours' * (k.r - 1) end) from (select id, row_number() over (order by id) r from ms_steps where order_id = o) k where k.id = e.id;
  update ms_orders set stage_due = wh_add((select at from ms_steps where order_id = o and step = upto order by id desc limit 1), 300) where id = o and state in ('Finance','Accounts');
  update ms_ships set at = now() - d + interval '30 hours', done_at = case when done_at is not null then least(now() - interval '20 hours', done_at - d + interval '4 days') end where order_id = o; update ms_wallet set at = at - d where order_id = o; update ms_moves set at = now() - d + interval '30 hours' where order_id = o; update ms_news set at = at - d where order_id = o;
  return o; end $$;
select practice_order('centre@practice','{"Admission Kit Set 1 · 11 JEE":5,"Pen Box of 50":4}',32,'Received');
select practice_order('c1@practice','{"Admission Kit Set 1 · 11 JEE":12}',26,'Received');
select practice_order('c2@practice','{"Notebook Pack of 6":20,"Brochure Pack of 100":6}',22,'Received');
select practice_order('c3@practice','{"Student T-shirt · Medium":40,"Student T-shirt · Large":30}',17,'Received','Express air');
select practice_order('centre@practice','{"Student T-shirt · Medium":25,"Student Bag":6}',12,'Received');
select practice_order('c4@practice','{"Admission Kit Set 2 · 12 JEE":9}',9,'Received');
select practice_order('c5@practice','{"Physics Module Set · 11 JEE":14}',6,'Shipped');
select practice_order('centre@practice','{"Admission Kit Set 1 · Class 10":3,"Admission Form Pad of 50":2}',5,'Delivered');
select practice_order('c6@practice','{"Admission Kit Set 1 · 12 NEET":8}',5,'Delivered');
select practice_order('centre@practice','{"Foundation Book Set · Class 9":10}',3,'Shipped');
select practice_order('c2@practice','{"Admission Kit Set 1 · 11 NEET":6,"Fee Receipt Book":10}',3.2,'Dispatch');
select practice_order('c4@practice','{"Chemistry Module Set · 11 NEET":12}',1.5,'Dispatch');
select practice_order('centre@practice','{"Whiteboard Marker Box of 10":6,"Notebook Pack of 6":8}',1.2,'Accounts');
select practice_order('c7@practice','{"Maths Module Set · 12 JEE":10}',1,'Accounts');
select practice_order('c1@practice','{"Student Bag":12,"ID Card and Lanyard Pack of 25":4}',1.4,'Finance');
select practice_order('c3@practice','{"Biology Module Set · 12 NEET":8}',0.1,'Finance');
do $$ declare o ms_orders; c uuid; begin
  select x.* into o from ms_orders x join centers z on z.id = x.center_id where x.state = 'Delivered' and z.name <> 'Centre 014, Jaipur' limit 1;
  perform be((select email from ms_members where center_id = o.center_id limit 1)); perform ms_complain(o.id, 'Damaged', 'Two of the kits arrived with torn covers and wet pages.', (select jsonb_agg(jsonb_build_object('line', id, 'qty', 2)) from ms_lines where order_id = o.id), null, 'https://example.com/sample-unboxing-video');
  select center_id into c from ms_members where email = 'centre@practice'; perform be('centre@practice');
  perform ms_recharge(c, 15000, 'SAMPLE778201', ms_today(), null); perform ms_request(c, (select id from ms_products where name = 'Reception Standee'), 2); perform ms_issue(c, (select id from ms_products where name = 'Admission Kit Set 1 · 11 JEE'), 3, '11 JEE Batch A');
  perform be('c2@practice'); perform ms_recharge((select center_id from ms_members where email = 'c2@practice'), 25000, 'SAMPLE778155', ms_today() - 1, null);
  perform ms_request((select center_id from ms_members where email = 'c2@practice'), (select id from ms_products where name = 'Admission Kit Set 2 · 12 NEET'), 20);
  perform be('accounts@practice'); perform ms_wallet_adjust((select center_id from ms_members where email = 'c7@practice'), -60000 + 2000, 'Sample: older dues settled'); end $$;
do $$ declare o uuid; f uuid; begin
  select id into o from ms_orders where state = 'Accounts' order by no limit 1; perform be('ops@practice'); perform ms_follow(array[o], 'The centre needs this before Monday. Please approve today.');
  select id into f from ms_follows limit 1; perform be('accounts@practice'); perform ms_follow_reply(f, 'Checking the wallet entry, will approve today', now() + interval '5 hours');
  perform be('ops@practice'); perform ms_follow(array_agg(id), 'This order is past 72 hours. When will it leave?') from ms_orders where state = 'Dispatch' and ship_due < now();
  update ms_follows set at = at - interval '3 hours', reply_at = reply_at - interval '2 hours'; update ms_news set at = at - interval '2 hours' where txt like '%asks about%' or txt like 'Reply on%'; end $$;
delete from ms_log; select be('');
