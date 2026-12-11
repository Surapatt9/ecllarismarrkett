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
