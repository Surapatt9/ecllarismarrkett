-- =====================================================================
-- ข้อมูลเริ่มต้น: เมนู 3 รส และการตั้งค่าร้าน
-- รันหลัง schema.sql (SQL Editor › New query › วาง › Run)
-- รันซ้ำได้: ถ้ามีเมนูชื่อเดียวกันอยู่แล้วจะไม่เพิ่มซ้ำ
-- =====================================================================
insert into public.menu (line, name, descr, price, art, sort)
select v.line, v.name, v.descr, v.price, v.art, v.sort
from (values
  ('แซนด์วิชครีมญี่ปุ่น', 'รสสตรอว์เบอร์รี', 'ขนมปังนมนุ่ม ครีมวิปหวานน้อย สตรอว์เบอร์รีหั่นครึ่ง', 55::numeric, 'strawberry', 1),
  ('แซนด์วิชครีมญี่ปุ่น', 'รสองุ่น',         'องุ่นลูกโตหั่นครึ่ง สอดไส้ครีมนมเย็น ๆ',              55::numeric, 'grape',      2),
  ('แซนด์วิชครีมญี่ปุ่น', 'รสโอรีโอ',        'ครีมวิปผสมคุกกี้ช็อกโกแลตบด กรุบ ๆ',                 49::numeric, 'oreo',       3)
) as v(line, name, descr, price, art, sort)
where not exists (select 1 from public.menu m where m.name = v.name);

-- ชื่อร้านและเลขพร้อมเพย์ (แก้ภายหลังได้ที่ หลังบ้าน › ตั้งค่า)
update public.settings
set name = 'ซันโดะครีม', tagline = 'แซนด์วิชครีมญี่ปุ่น', promptpay = '0630799644', updated_at = now()
where id = 1;

-- =====================================================================
-- ตั้งผู้ดูแลคนแรก
-- 1) Dashboard › Authentication › Users › Add user › ใส่อีเมลและรหัสผ่าน (ติ๊ก Auto Confirm)
-- 2) แก้อีเมลด้านล่างให้ตรง แล้วรันบรรทัดนี้
-- =====================================================================
-- insert into public.admins (user_id) select id from auth.users where email = 'you@example.com' on conflict do nothing;
