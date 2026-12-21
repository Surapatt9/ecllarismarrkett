-- =====================================================================
-- ซันโดะครีม POS — โครงสร้างฐานข้อมูล Supabase
-- วิธีใช้: เปิด Supabase Dashboard › SQL Editor › New query
--          วางไฟล์นี้ทั้งไฟล์ แล้วกด Run (รันซ้ำได้ ไม่ทำข้อมูลหาย)
--
-- หลักการแยกสิทธิ์
--   ลูกค้า (ไม่ต้องล็อกอิน, role anon)
--     - อ่านเมนูและการตั้งค่าร้านได้
--     - สั่งซื้อผ่านฟังก์ชัน place_order เท่านั้น (ราคาคิดจากฐานข้อมูล ไม่เชื่อราคาจากหน้าเว็บ)
--     - ดูออเดอร์ของตัวเองได้ด้วยรหัสลับ (token) ที่ได้ตอนสั่ง ผ่าน get_order
--     - แจ้งโอน / ขอ QR ใหม่ / เปลี่ยนไปจ่ายที่ร้าน ผ่าน customer_action
--     - อ่านตาราง orders และ expenses ตรง ๆ ไม่ได้ และกด "ชำระแล้ว" เองไม่ได้
--   ผู้ดูแล (ล็อกอินด้วยอีเมล และมีชื่ออยู่ในตาราง admins)
--     - อ่าน/แก้ได้ทุกตาราง อัปโหลดรูปเมนู
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- ผู้ดูแล ----------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

drop policy if exists "admins read own row" on public.admins;
create policy "admins read own row" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- ---------- ตั้งค่าร้าน (มีแถวเดียว id = 1) ----------
create table if not exists public.settings (
  id         int primary key default 1 check (id = 1),
  name       text not null default 'ซันโดะครีม',
  tagline    text not null default 'แซนด์วิชครีมญี่ปุ่น',
  promptpay  text not null default '' check (promptpay ~ '^([0-9]{10}|[0-9]{13})?$'),
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;
alter table public.settings enable row level security;
drop policy if exists "settings public read" on public.settings;
create policy "settings public read" on public.settings for select to anon, authenticated using (true);
drop policy if exists "settings admin write" on public.settings;
create policy "settings admin write" on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- เมนู ----------
create table if not exists public.menu (
  id         uuid primary key default gen_random_uuid(),
  line       text not null default '',
  name       text not null check (char_length(name) between 1 and 40),
  descr      text not null default '',
  price      numeric(10,2) not null check (price >= 0),
  art        text not null default 'plain' check (art in ('strawberry','grape','oreo','plain')),
  img_path   text,                    -- path ใน bucket menu-images
  available  boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.menu enable row level security;
drop policy if exists "menu public read" on public.menu;
create policy "menu public read" on public.menu for select to anon, authenticated using (true);
drop policy if exists "menu admin insert" on public.menu;
create policy "menu admin insert" on public.menu for insert to authenticated with check (public.is_admin());
drop policy if exists "menu admin update" on public.menu;
create policy "menu admin update" on public.menu for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "menu admin delete" on public.menu;
create policy "menu admin delete" on public.menu for delete to authenticated using (public.is_admin());

-- ---------- ออเดอร์ ----------
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  token         uuid not null default gen_random_uuid(),   -- รหัสลับของลูกค้า ใช้ดูออเดอร์ตัวเอง
  no            int  not null,                               -- เลขคิว นับใหม่ทุกวัน
  biz_date      date not null default (now() at time zone 'Asia/Bangkok')::date,
  customer_name text not null check (char_length(customer_name) between 1 and 30),
  items         jsonb not null,                              -- [{id,name,line,price,qty}]
  total         numeric(10,2) not null check (total >= 0),
  pay           text not null check (pay in ('counter','qr')),
  paid          boolean not null default false,
  paid_at       timestamptz,
  pay_claimed   boolean not null default false,
  claimed_at    timestamptz,
  expires_at    timestamptz,                                 -- หมดเวลา QR (10 นาที)
  status        text not null default 'new' check (status in ('new','making','ready','done','cancelled')),
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  ready_at      timestamptz,
  done_at       timestamptz,
  cancelled_at  timestamptz,
  demo          boolean not null default false,
  unique (biz_date, no)
);
create index if not exists orders_created_idx on public.orders (created_at desc);
alter table public.orders enable row level security;
-- ลูกค้าไม่มีนโยบายใด ๆ บนตารางนี้ = อ่าน/เขียนตรงไม่ได้ ต้องผ่านฟังก์ชันด้านล่าง
drop policy if exists "orders admin all" on public.orders;
create policy "orders admin all" on public.orders for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- บันทึกเวลาแต่ละขั้นให้อัตโนมัติเมื่อสถานะเปลี่ยน
create or replace function public.orders_stamp()
returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'making'    then new.started_at   := coalesce(new.started_at, now()); end if;
    if new.status = 'ready'     then new.ready_at     := coalesce(new.ready_at, now());
                                     new.started_at   := coalesce(new.started_at, new.ready_at); end if;
    if new.status = 'done'      then new.done_at      := coalesce(new.done_at, now()); end if;
    if new.status = 'cancelled' then new.cancelled_at := coalesce(new.cancelled_at, now()); end if;
  end if;
  if new.paid and not old.paid then new.paid_at := coalesce(new.paid_at, now()); end if;
  if not new.paid then new.paid_at := null; end if;
  return new;
end $$;
drop trigger if exists orders_stamp on public.orders;
create trigger orders_stamp before update on public.orders for each row execute function public.orders_stamp();

-- ---------- รายจ่าย ----------
create table if not exists public.expenses (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  cat        text not null,
  amount     numeric(10,2) not null check (amount > 0),
  note       text not null default '',
  created_at timestamptz not null default now(),
  demo       boolean not null default false
);
create index if not exists expenses_date_idx on public.expenses (date desc);
alter table public.expenses enable row level security;
drop policy if exists "expenses admin all" on public.expenses;
create policy "expenses admin all" on public.expenses for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =====================================================================
-- ฟังก์ชันสำหรับลูกค้า
-- =====================================================================

-- หน้าตาออเดอร์ที่ส่งกลับให้ลูกค้า (ไม่มี token ของคนอื่น)
create or replace function public.order_json(o public.orders)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'id', o.id, 'no', o.no, 'customer_name', o.customer_name, 'items', o.items, 'total', o.total,
    'pay', o.pay, 'paid', o.paid, 'paid_at', o.paid_at, 'pay_claimed', o.pay_claimed, 'claimed_at', o.claimed_at,
    'expires_at', o.expires_at, 'status', o.status, 'created_at', o.created_at, 'started_at', o.started_at,
    'ready_at', o.ready_at, 'done_at', o.done_at, 'cancelled_at', o.cancelled_at);
$$;

-- สั่งซื้อ: p_items = [{"id":"<menu uuid>","qty":2}, ...]
create or replace function public.place_order(p_name text, p_pay text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_items jsonb := '[]'::jsonb;
  v_total numeric(10,2) := 0;
  v_date  date := (now() at time zone 'Asia/Bangkok')::date;
  v_no    int;
  r       record;
  o       public.orders;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 30 then raise exception 'กรุณาใส่ชื่อผู้สั่ง (1–30 ตัวอักษร)'; end if;
  if p_pay not in ('counter','qr') then raise exception 'วิธีชำระเงินไม่ถูกต้อง'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'ตะกร้าว่างหรือมีรายการมากเกินไป';
  end if;
  for r in
    select m.id, m.name, m.line, m.price, sum(x.qty)::int as qty
    from jsonb_to_recordset(p_items) as x(id uuid, qty int)
    join public.menu m on m.id = x.id and m.available
    group by m.id, m.name, m.line, m.price, m.sort
    order by m.sort
  loop
    if r.qty < 1 or r.qty > 50 then raise exception 'จำนวนสินค้าไม่ถูกต้อง'; end if;
    v_items := v_items || jsonb_build_object('id', r.id, 'name', r.name, 'line', r.line, 'price', r.price, 'qty', r.qty);
    v_total := v_total + r.price * r.qty;
  end loop;
  if jsonb_array_length(v_items) = 0 then raise exception 'เมนูที่เลือกหมดแล้วหรือไม่มีอยู่'; end if;

  perform pg_advisory_xact_lock(hashtext('orders_no_' || v_date));
  select coalesce(max(no), 0) + 1 into v_no from public.orders where biz_date = v_date;

  insert into public.orders (no, biz_date, customer_name, items, total, pay, expires_at)
  values (v_no, v_date, v_name, v_items, v_total, p_pay, case when p_pay = 'qr' then now() + interval '10 minutes' end)
  returning * into o;
  return public.order_json(o) || jsonb_build_object('token', o.token);
end $$;

-- ดูออเดอร์ของตัวเอง
create or replace function public.get_order(p_id uuid, p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.order_json(o) from public.orders o where o.id = p_id and o.token = p_token;
$$;

-- การกระทำของลูกค้า: claim (แจ้งโอนแล้ว), unclaim, renew (ขอ QR ใหม่), to_counter (เปลี่ยนไปจ่ายที่ร้าน)
create or replace function public.customer_action(p_id uuid, p_token uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_id and token = p_token for update;
  if not found then raise exception 'ไม่พบออเดอร์'; end if;
  if o.paid or o.status = 'cancelled' then return public.order_json(o); end if;
  if p_action = 'claim' then
    update public.orders set pay_claimed = true, claimed_at = now() where id = p_id returning * into o;
  elsif p_action = 'unclaim' then
    update public.orders set pay_claimed = false where id = p_id returning * into o;
  elsif p_action = 'renew' and o.pay = 'qr' then
    update public.orders set pay_claimed = false, expires_at = now() + interval '10 minutes' where id = p_id returning * into o;
  elsif p_action = 'to_counter' then
    update public.orders set pay = 'counter', pay_claimed = false, expires_at = null where id = p_id returning * into o;
  else
    raise exception 'คำสั่งไม่ถูกต้อง';
  end if;
  return public.order_json(o);
end $$;

-- ยอดขายต่อเมนูในช่วง N วัน (สำหรับ "เมนูยอดฮิต" ไม่เปิดเผยชื่อลูกค้า)
create or replace function public.popular_menu(p_days int default 30)
returns table (menu_id uuid, sold bigint) language sql stable security definer set search_path = public as $$
  select (it->>'id')::uuid, sum((it->>'qty')::int)
  from public.orders o, jsonb_array_elements(o.items) it
  where o.status <> 'cancelled' and o.created_at >= now() - make_interval(days => least(greatest(p_days, 1), 365))
  group by 1;
$$;

revoke all on function public.place_order(text, text, jsonb)       from public;
revoke all on function public.get_order(uuid, uuid)                 from public;
revoke all on function public.customer_action(uuid, uuid, text)     from public;
revoke all on function public.popular_menu(int)                     from public;
grant execute on function public.place_order(text, text, jsonb)     to anon, authenticated;
grant execute on function public.get_order(uuid, uuid)              to anon, authenticated;
grant execute on function public.customer_action(uuid, uuid, text)  to anon, authenticated;
grant execute on function public.popular_menu(int)                  to anon, authenticated;
grant execute on function public.is_admin()                         to anon, authenticated;

-- =====================================================================
-- รูปเมนู (Storage bucket แบบอ่านได้สาธารณะ แต่อัปโหลดได้เฉพาะผู้ดูแล)
-- =====================================================================
insert into storage.buckets (id, name, public) values ('menu-images', 'menu-images', true)
on conflict (id) do update set public = true;

drop policy if exists "menu images admin insert" on storage.objects;
create policy "menu images admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-images' and public.is_admin());
drop policy if exists "menu images admin update" on storage.objects;
create policy "menu images admin update" on storage.objects for update to authenticated
  using (bucket_id = 'menu-images' and public.is_admin());
drop policy if exists "menu images admin delete" on storage.objects;
create policy "menu images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'menu-images' and public.is_admin());

-- =====================================================================
-- Realtime: ให้หลังบ้านเห็นออเดอร์ใหม่ทันที (สิทธิ์อ่านยังตามกฎด้านบน)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['orders','menu','settings','expenses'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- =====================================================================
-- เสริมความปลอดภัย (รันซ้ำได้)
-- =====================================================================
revoke all on public.admins, public.orders, public.expenses from anon;
revoke all on public.menu, public.settings from anon;
grant select on public.menu, public.settings to anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

alter function public.orders_stamp() set search_path = public;
alter function public.order_json(public.orders) set search_path = public;
revoke execute on function public.orders_stamp() from public, anon, authenticated;
revoke execute on function public.order_json(public.orders) from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg','image/png','image/webp']
 where id = 'menu-images';

-- =====================================================================
-- ปิดยอดประจำวัน (บันทึกสรุปยอดของวัน ไม่ลบหรือแก้ออเดอร์) รันซ้ำได้
-- =====================================================================
create table if not exists public.day_closings (
  biz_date       date primary key,
  income         numeric(12,2) not null default 0,
  income_counter numeric(12,2) not null default 0,
  income_qr      numeric(12,2) not null default 0,
  expense        numeric(12,2) not null default 0,
  net            numeric(12,2) not null default 0,
  orders_paid    int not null default 0,
  orders_open    int not null default 0,
  cash_counted   numeric(12,2),
  note           text check (note is null or char_length(note) <= 200),
  closed_by      uuid,
  closed_by_email text,
  closed_at      timestamptz not null default now()
);
alter table public.day_closings enable row level security;
drop policy if exists "closings admin all" on public.day_closings;
create policy "closings admin all" on public.day_closings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.day_closings from anon;
revoke truncate, references, trigger on public.day_closings from authenticated;

create or replace function public.close_day(p_date date, p_cash numeric default null, p_note text default null)
returns public.day_closings
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_inc numeric(12,2); v_cnt numeric(12,2); v_qr numeric(12,2); v_exp numeric(12,2);
  v_paid int; v_open int; r public.day_closings;
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์ปิดยอด'; end if;
  if p_date is null or p_date > v_today then raise exception 'ปิดยอดล่วงหน้าไม่ได้'; end if;
  if p_cash is not null and (p_cash < 0 or p_cash > 100000000) then raise exception 'ยอดเงินสดไม่ถูกต้อง'; end if;

  select coalesce(sum(total),0), coalesce(sum(total) filter (where pay <> 'qr'),0),
         coalesce(sum(total) filter (where pay = 'qr'),0), count(*)
    into v_inc, v_cnt, v_qr, v_paid
    from public.orders
   where paid and status <> 'cancelled'
     and (coalesce(paid_at, created_at) at time zone 'Asia/Bangkok')::date = p_date;

  select coalesce(sum(amount),0) into v_exp from public.expenses where date = p_date;

  select count(*) into v_open from public.orders
   where not paid and status <> 'cancelled'
     and (created_at at time zone 'Asia/Bangkok')::date = p_date;

  insert into public.day_closings as d
    (biz_date, income, income_counter, income_qr, expense, net, orders_paid, orders_open,
     cash_counted, note, closed_by, closed_by_email, closed_at)
  values (p_date, v_inc, v_cnt, v_qr, v_exp, v_inc - v_exp, v_paid, v_open,
     p_cash, nullif(btrim(coalesce(p_note,'')),''), auth.uid(), auth.jwt() ->> 'email', now())
  on conflict (biz_date) do update set
     income = excluded.income, income_counter = excluded.income_counter, income_qr = excluded.income_qr,
     expense = excluded.expense, net = excluded.net, orders_paid = excluded.orders_paid,
     orders_open = excluded.orders_open, cash_counted = excluded.cash_counted, note = excluded.note,
     closed_by = excluded.closed_by, closed_by_email = excluded.closed_by_email, closed_at = excluded.closed_at
  returning * into r;
  return r;
end $$;
revoke execute on function public.close_day(date, numeric, text) from public, anon;
grant execute on function public.close_day(date, numeric, text) to authenticated;

-- ---------- คำแปลเมนู/ชื่อร้าน (en, zh, ja) ----------
-- รูปแบบ: {"en":{"name":"..","line":"..","desc":".."}, "zh":{...}, "ja":{...}}  (settings ใช้ name, tag)
alter table public.menu add column if not exists i18n jsonb not null default '{}'::jsonb;
alter table public.settings add column if not exists i18n jsonb not null default '{}'::jsonb;
alter table public.menu drop constraint if exists menu_i18n_chk;
alter table public.menu add constraint menu_i18n_chk check (jsonb_typeof(i18n)='object' and pg_column_size(i18n) < 4000);
alter table public.settings drop constraint if exists settings_i18n_chk;
alter table public.settings add constraint settings_i18n_chk check (jsonb_typeof(i18n)='object' and pg_column_size(i18n) < 2000);

-- ---------- เคลียร์ออเดอร์ / เริ่มวันใหม่ ----------
alter table public.orders add column if not exists cleared_at timestamptz;
alter table public.orders add column if not exists round int not null default 1;
alter table public.orders drop constraint if exists orders_biz_date_no_key;
alter table public.orders drop constraint if exists orders_biz_date_round_no_key;
alter table public.orders add constraint orders_biz_date_round_no_key unique (biz_date, round, no);

create or replace function public.order_json(o public.orders)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'no', o.no, 'round', o.round, 'customer_name', o.customer_name, 'items', o.items, 'total', o.total,
    'pay', o.pay, 'paid', o.paid, 'paid_at', o.paid_at, 'pay_claimed', o.pay_claimed, 'claimed_at', o.claimed_at,
    'expires_at', o.expires_at, 'status', o.status, 'created_at', o.created_at, 'started_at', o.started_at,
    'ready_at', o.ready_at, 'done_at', o.done_at, 'cancelled_at', o.cancelled_at);
$$;
revoke execute on function public.order_json(public.orders) from public, anon, authenticated;

create or replace function public.place_order(p_name text, p_pay text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_items jsonb := '[]'::jsonb;
  v_total numeric(10,2) := 0;
  v_date  date := (now() at time zone 'Asia/Bangkok')::date;
  v_no    int;
  v_round int;
  r       record;
  o       public.orders;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 30 then raise exception 'กรุณาใส่ชื่อผู้สั่ง (1–30 ตัวอักษร)'; end if;
  if p_pay not in ('counter','qr') then raise exception 'วิธีชำระเงินไม่ถูกต้อง'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'ตะกร้าว่างหรือมีรายการมากเกินไป';
  end if;
  for r in
    select m.id, m.name, m.line, m.price, sum(x.qty)::int as qty
    from jsonb_to_recordset(p_items) as x(id uuid, qty int)
    join public.menu m on m.id = x.id and m.available
    group by m.id, m.name, m.line, m.price, m.sort
    order by m.sort
  loop
    if r.qty < 1 or r.qty > 50 then raise exception 'จำนวนสินค้าไม่ถูกต้อง'; end if;
    v_items := v_items || jsonb_build_object('id', r.id, 'name', r.name, 'line', r.line, 'price', r.price, 'qty', r.qty);
    v_total := v_total + r.price * r.qty;
  end loop;
  if jsonb_array_length(v_items) = 0 then raise exception 'เมนูที่เลือกหมดแล้วหรือไม่มีอยู่'; end if;

  perform pg_advisory_xact_lock(hashtext('orders_no_' || v_date));
  -- รอบของวัน: ถ้ารอบล่าสุดถูกเคลียร์แล้ว ออเดอร์ใหม่เริ่มรอบใหม่ (คิวกลับมาเริ่ม 1)
  select coalesce(max(round), 1) into v_round from public.orders where biz_date = v_date;
  if exists (select 1 from public.orders where biz_date = v_date and round = v_round and cleared_at is not null) then
    v_round := v_round + 1;
  end if;
  select coalesce(max(no), 0) + 1 into v_no from public.orders where biz_date = v_date and round = v_round;

  insert into public.orders (no, round, biz_date, customer_name, items, total, pay, expires_at)
  values (v_no, v_round, v_date, v_name, v_items, v_total, p_pay, case when p_pay = 'qr' then now() + interval '10 minutes' end)
  returning * into o;
  return public.order_json(o) || jsonb_build_object('token', o.token);
end $$;

-- เคลียร์ออเดอร์ที่เสร็จสิ้น/ยกเลิก ออกจากหน้าวันนี้ (ไม่ลบข้อมูล ยังดูย้อนหลังได้) ออเดอร์ที่ยังไม่เสร็จจะค้างไว้
create or replace function public.clear_orders()
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_cleared int; v_active int;
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์เคลียร์ออเดอร์'; end if;
  select count(*) into v_active from public.orders where cleared_at is null and status in ('new','making','ready');
  if not exists (select 1 from public.day_closings where biz_date = v_today) then
    perform public.close_day(v_today, null, 'ปิดยอดอัตโนมัติตอนเคลียร์ออเดอร์');
  end if;
  update public.orders set cleared_at = now() where cleared_at is null and status in ('done','cancelled');
  get diagnostics v_cleared = row_count;
  return jsonb_build_object('cleared', v_cleared, 'active', v_active);
end $$;
revoke execute on function public.clear_orders() from public, anon;
grant execute on function public.clear_orders() to authenticated;

-- ---------- เมนูยอดฮิตที่หน้าหลัก (ผู้ดูแลเลือกและเรียงลำดับ) ----------
alter table public.settings add column if not exists hot_mode text not null default 'auto';
alter table public.settings add column if not exists hot_order uuid[] not null default '{}';
alter table public.settings drop constraint if exists settings_hot_mode_chk;
alter table public.settings add constraint settings_hot_mode_chk check (hot_mode in ('auto','manual'));
alter table public.settings drop constraint if exists settings_hot_order_chk;
alter table public.settings add constraint settings_hot_order_chk check (cardinality(hot_order) <= 5);

-- ---------- หมายเหตุจากลูกค้า (ไม่บังคับ) ----------
alter table public.orders add column if not exists remark text not null default '';
alter table public.orders drop constraint if exists orders_remark_len;
alter table public.orders add constraint orders_remark_len check (char_length(remark) <= 200);
create or replace function public.order_json(o public.orders)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'no', o.no, 'round', o.round, 'customer_name', o.customer_name, 'remark', o.remark, 'items', o.items, 'total', o.total,
    'pay', o.pay, 'paid', o.paid, 'paid_at', o.paid_at, 'pay_claimed', o.pay_claimed, 'claimed_at', o.claimed_at,
    'expires_at', o.expires_at, 'status', o.status, 'created_at', o.created_at, 'started_at', o.started_at,
    'ready_at', o.ready_at, 'done_at', o.done_at, 'cancelled_at', o.cancelled_at);
$$;
revoke execute on function public.order_json(public.orders) from public, anon, authenticated;
drop function if exists public.place_order(text, text, jsonb);
create or replace function public.place_order(p_name text, p_pay text, p_items jsonb, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_note  text := btrim(coalesce(p_note, ''));
  v_items jsonb := '[]'::jsonb;
  v_total numeric(10,2) := 0;
  v_date  date := (now() at time zone 'Asia/Bangkok')::date;
  v_no    int;
  v_round int;
  r       record;
  o       public.orders;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 30 then raise exception 'กรุณาใส่ชื่อผู้สั่ง (1–30 ตัวอักษร)'; end if;
  if char_length(v_note) > 200 then raise exception 'หมายเหตุยาวเกินไป (ไม่เกิน 200 ตัวอักษร)'; end if;
  if p_pay not in ('counter','qr') then raise exception 'วิธีชำระเงินไม่ถูกต้อง'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'ตะกร้าว่างหรือมีรายการมากเกินไป';
  end if;
  for r in
    select m.id, m.name, m.line, m.price, sum(x.qty)::int as qty
    from jsonb_to_recordset(p_items) as x(id uuid, qty int)
    join public.menu m on m.id = x.id and m.available
    group by m.id, m.name, m.line, m.price, m.sort
    order by m.sort
  loop
    if r.qty < 1 or r.qty > 50 then raise exception 'จำนวนสินค้าไม่ถูกต้อง'; end if;
    v_items := v_items || jsonb_build_object('id', r.id, 'name', r.name, 'line', r.line, 'price', r.price, 'qty', r.qty);
    v_total := v_total + r.price * r.qty;
  end loop;
  if jsonb_array_length(v_items) = 0 then raise exception 'เมนูที่เลือกหมดแล้วหรือไม่มีอยู่'; end if;

  perform pg_advisory_xact_lock(hashtext('orders_no_' || v_date));
  -- รอบของวัน: ถ้ารอบล่าสุดถูกเคลียร์แล้ว ออเดอร์ใหม่เริ่มรอบใหม่ (คิวกลับมาเริ่ม 1)
  select coalesce(max(round), 1) into v_round from public.orders where biz_date = v_date;
  if exists (select 1 from public.orders where biz_date = v_date and round = v_round and cleared_at is not null) then
    v_round := v_round + 1;
  end if;
  select coalesce(max(no), 0) + 1 into v_no from public.orders where biz_date = v_date and round = v_round;

  insert into public.orders (no, round, biz_date, customer_name, remark, items, total, pay, expires_at)
  values (v_no, v_round, v_date, v_name, v_note, v_items, v_total, p_pay, case when p_pay = 'qr' then now() + interval '10 minutes' end)
  returning * into o;
  return public.order_json(o) || jsonb_build_object('token', o.token);
end $$;
revoke all on function public.place_order(text, text, jsonb, text) from public;
grant execute on function public.place_order(text, text, jsonb, text) to anon, authenticated;

-- ---------- เคลียร์ยอดทั้งหมดย้อนหลัง 30 วัน (ต้องใส่รหัสผ่านใหม่ภายใน 5 นาที) ----------
create or replace function public.wipe_recent(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 30);
  v_from date := (now() at time zone 'Asia/Bangkok')::date - (v_days - 1);
  v_pw bigint;
  n_o int; n_e int; n_c int;
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์เคลียร์ยอด'; end if;
  select max((a->>'timestamp')::bigint) into v_pw
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a where a->>'method' = 'password';
  if v_pw is null or v_pw < extract(epoch from now())::bigint - 300 then
    raise exception 'กรุณาใส่รหัสผ่านอีกครั้งก่อนเคลียร์ยอด';
  end if;
  delete from public.orders where biz_date >= v_from; get diagnostics n_o = row_count;
  delete from public.expenses where date >= v_from; get diagnostics n_e = row_count;
  delete from public.day_closings where biz_date >= v_from; get diagnostics n_c = row_count;
  return jsonb_build_object('from', v_from, 'orders', n_o, 'expenses', n_e, 'closings', n_c);
end $$;
revoke all on function public.wipe_recent(int) from public, anon;
grant execute on function public.wipe_recent(int) to authenticated;
-- ---------- รหัสเคลียร์ยอด (เก็บเป็น bcrypt ในตารางที่อ่านไม่ได้จากหน้าเว็บ) ----------
create table if not exists public.app_secrets (
  id            int primary key default 1 check (id = 1),
  wipe_pin_hash text,
  wipe_fails    int not null default 0,
  wipe_lock     timestamptz,
  updated_at    timestamptz not null default now()
);
insert into public.app_secrets (id) values (1) on conflict do nothing;
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from public, anon, authenticated;

create or replace function public.fresh_password(p_secs int default 300)
returns boolean language sql stable set search_path = public as $$
  select coalesce((select max((a->>'timestamp')::bigint) from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a
                   where a->>'method' = 'password'), 0) >= extract(epoch from now())::bigint - p_secs;
$$;
revoke all on function public.fresh_password(int) from public, anon;
grant execute on function public.fresh_password(int) to authenticated;

create or replace function public.wipe_pin_status()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์'; end if;
  return exists (select 1 from public.app_secrets where id = 1 and wipe_pin_hash is not null);
end $$;
revoke all on function public.wipe_pin_status() from public, anon;
grant execute on function public.wipe_pin_status() to authenticated;

create or replace function public.set_wipe_pin(p_pin text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v text := btrim(coalesce(p_pin, ''));
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์'; end if;
  if not public.fresh_password(300) then raise exception 'กรุณาใส่รหัสผ่านบัญชีอีกครั้ง'; end if;
  if v <> '' and (char_length(v) < 4 or char_length(v) > 20) then raise exception 'รหัสเคลียร์ยอดต้องยาว 4–20 ตัว'; end if;
  update public.app_secrets set wipe_pin_hash = case when v = '' then null else crypt(v, gen_salt('bf', 10)) end,
    wipe_fails = 0, wipe_lock = null, updated_at = now() where id = 1;
  return v <> '';
end $$;
revoke all on function public.set_wipe_pin(text) from public, anon;
grant execute on function public.set_wipe_pin(text) to authenticated;

drop function if exists public.wipe_recent(int);
create or replace function public.wipe_recent(p_days int default 30, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 30);
  v_from date := (now() at time zone 'Asia/Bangkok')::date - (v_days - 1);
  s public.app_secrets;
  n_o int; n_e int; n_c int;
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์เคลียร์ยอด'; end if;
  select * into s from public.app_secrets where id = 1 for update;
  if s.wipe_pin_hash is not null then
    if s.wipe_lock is not null and s.wipe_lock > now() then
      return jsonb_build_object('ok', false, 'error', 'ใส่รหัสผิดหลายครั้ง ล็อกไว้ถึง ' || to_char(s.wipe_lock at time zone 'Asia/Bangkok', 'HH24:MI') || ' น.');
    end if;
    if p_pin is null or crypt(btrim(p_pin), s.wipe_pin_hash) <> s.wipe_pin_hash then
      update public.app_secrets set
        wipe_lock = case when wipe_fails + 1 >= 5 then now() + interval '10 minutes' end,
        wipe_fails = case when wipe_fails + 1 >= 5 then 0 else wipe_fails + 1 end where id = 1;
      return jsonb_build_object('ok', false, 'error', 'รหัสเคลียร์ยอดไม่ถูกต้อง');
    end if;
    update public.app_secrets set wipe_fails = 0, wipe_lock = null where id = 1;
  elsif not public.fresh_password(300) then
    raise exception 'กรุณาใส่รหัสผ่านอีกครั้งก่อนเคลียร์ยอด';
  end if;
  delete from public.orders where biz_date >= v_from; get diagnostics n_o = row_count;
  delete from public.expenses where date >= v_from; get diagnostics n_e = row_count;
  delete from public.day_closings where biz_date >= v_from; get diagnostics n_c = row_count;
  return jsonb_build_object('ok', true, 'from', v_from, 'orders', n_o, 'expenses', n_e, 'closings', n_c);
end $$;
revoke all on function public.wipe_recent(int, text) from public, anon;
grant execute on function public.wipe_recent(int, text) to authenticated;

-- ---------- ภาพประกอบเมนูเพิ่ม: ช็อกโกแลต ส้ม รวมมิตร ----------
alter table public.menu drop constraint if exists menu_art_check;
alter table public.menu add constraint menu_art_check check (art in ('strawberry','grape','oreo','chocolate','orange','mixed','plain'));
