/* ที่อยู่ของแต่ละหน้า: (ว่าง)=หน้าร้าน #cart=ตะกร้า #order=สถานะออเดอร์ #admin/...=หลังบ้าน
   ใช้ประวัติของเบราว์เซอร์ ปุ่มย้อนกลับบนมือถือจึงปิดตะกร้าได้โดยไม่หลุดออกจากเว็บ */
let handler = () => {}, depth = 0;
export const onRoute = f => { handler = f; };
export const base = () => location.pathname + location.search;
export function parse() {
  const h = location.hash;
  if (h === '#admin' || h.indexOf('#admin/') === 0) return 'admin';
  return h === '#cart' ? 'cart' : h === '#order' ? 'order' : 'home';
}
export function go(r, replace) {
  const url = r ? '#' + r : base();
  if (location.hash !== (r ? '#' + r : '')) { if (replace) history.replaceState(history.state, '', url); else history.pushState({ n: ++depth }, '', url); }
  handler();
}
export function back() {
  if (depth > 0 && history.state && history.state.n) { depth--; history.back(); } else { history.replaceState(null, '', base()); handler(); }
}
addEventListener('popstate', () => handler());
addEventListener('hashchange', () => handler());
