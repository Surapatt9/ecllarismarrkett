/* จุดเริ่มต้นของเว็บ: เปิดหน้าให้ตรงกับที่อยู่ ส่งคลิกไปหาคำสั่ง โหลดข้อมูล และเดินนาฬิกา */
import { $, $$, num, clockTxt, later } from './util.js';
import { S } from './state.js';
import { SRV, tr } from './i18n.js';
import { ACT, setTrErr, unlockSound, isOpen, closeLayer, hideToast } from './ui.js';
import { sb, setPainter, sched, loadMenu, loadSettings, loadPopular, refreshLast, restoreLast, isLive } from './data.js';
import { renderShop, pruneCart, restoreCart, syncCartLayer, bindShop, tickOrder } from './shop.js';
import { applyStatic, showWelcome, seenWelcome, paintWelcome, endTick } from './guide.js';
import { onRoute, parse, base } from './route.js';

/* หลังบ้านเป็นภาษาไทยเสมอ หน้าร้านตามภาษาที่ลูกค้าเลือก */
const word = k => tr(k, null, S.route === 'admin' ? 'th' : undefined);
setTrErr(k => (k.indexOf('srv:') === 0 ? (SRV[k.slice(4)] ? word(SRV[k.slice(4)]) : '') : word(k)));

/* ---------- วาดหน้าจอ ---------- */
let admin = null;
function renderNet() {
  const n = $('#net'), t = S.offline ? word('net.off') : S.slow ? word('notice.slow') : '';
  n.hidden = !t; if (n.textContent !== t) n.textContent = t;
}
setPainter(() => {
  renderNet();
  if (S.route === 'admin') { if (admin) admin.renderAdmin(); return; }
  pruneCart(); renderShop(); if (isOpen('welcome')) paintWelcome();
});

/* ---------- เปลี่ยนหน้า ---------- */
const ADMIN_ONLY = ['crop-layer', 'rc-layer', 'od-layer', 'menu-layer', 'dlg'];
function route() {
  let r = parse(); const was = S.route;
  if (r === 'order' && !S.last) { if (S.restored) history.replaceState(null, '', base()); r = 'home'; }
  if (r !== was) hideToast();
  S.route = r; document.documentElement.classList.toggle('is-admin', r === 'admin');
  $('#shop').hidden = r === 'admin'; $('#admin').hidden = r !== 'admin';
  if (r === 'admin') {
    ['tour', 'cart', 'welcome'].forEach(id => { if (isOpen(id)) closeLayer(id); });
    $('#cartbar').hidden = true; document.body.classList.remove('has-bar');
    if (admin) admin.show(); else openAdmin(); return;
  }
  if (was === 'admin') { ADMIN_ONLY.forEach(id => { if (isOpen(id)) closeLayer(id); }); applyStatic(); }
  if (!seenWelcome() && !isOpen('welcome')) showWelcome();
  if (S.got.menu) pruneCart(); renderShop(); syncCartLayer();
  if (r === 'order' && was !== 'order') { scrollTo(0, 0); setTimeout(() => { const h = $('#od-h'); if (h) h.focus({ preventScroll: true }); }, 60); }
  if (r === 'home' && was === 'order') scrollTo(0, 0);
}
onRoute(route);
async function openAdmin() {
  const box = $('#admin'); if (openAdmin.busy) return; openAdmin.busy = true;
  box.innerHTML = '<div class="ad-wait" role="status"><span class="spin"></span>กำลังเปิดหลังบ้าน…</div>';
  try { const m = await import('./admin.js'); admin = m; await m.start(); }
  catch (e) { if (!admin) box.innerHTML = '<div class="ad-wait"><p>เปิดหลังบ้านไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</p><button type="button" class="btn primary" data-act="admin-retry">ลองอีกครั้ง</button></div>'; else { S.slow = true; sched(); } }
  openAdmin.busy = false;
}
ACT['admin-retry'] = () => location.reload();

/* ---------- ทุกปุ่มมี data-act ---------- */
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return;
  if (b.tagName === 'A') { if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return; ev.preventDefault(); }
  const f = ACT[b.dataset.act]; if (f) f(b, ev);
});
/* เบราว์เซอร์ให้เล่นเสียงได้หลังผู้ใช้แตะจอครั้งแรกเท่านั้น */
['pointerdown', 'click'].forEach(t => document.addEventListener(t, () => { if (S.route === 'admin') unlockSound(); }));

/* ---------- นาฬิกา ---------- */
setInterval(() => {
  $$('.clock[data-since]').forEach(e => { e.textContent = clockTxt(Date.now() - num(e.dataset.since)); });
  if (S.route === 'order') tickOrder();
}, 1000);
setInterval(endTick, 250);
const net = () => { S.offline = navigator.onLine === false; sched(); };
addEventListener('online', () => { net(); if (sb) { loadMenu().catch(() => {}); loadSettings().catch(() => {}); refreshLast().catch(() => {}); } });
addEventListener('offline', net);

/* ---------- เริ่ม ---------- */
async function init() {
  applyStatic(); bindShop(); restoreCart(); S.offline = navigator.onLine === false; route();
  if (!sb) { S.dbState = 'none'; sched(); return; }
  S.dbState = 'ok';
  const slow = setTimeout(() => { if (!S.got.menu) { S.slow = true; sched(); } }, 10000);
  const back = restoreLast().then(() => { S.restored = true; if (parse() === 'order') route(); });
  const r = await Promise.allSettled([loadMenu(), loadSettings(), loadPopular(), back]);
  clearTimeout(slow); S.menuErr = r[0].status === 'rejected' && !S.got.menu; S.slow = !S.menuErr && r.slice(0, 2).some(x => x.status === 'rejected'); sched();
  /* เน็ตสะดุดตอนเปิดหน้า: ลองใหม่เองจนกว่าจะได้ ลูกค้าไม่ต้องรีเฟรช */
  const heal = () => Promise.all([loadMenu(), loadSettings()]).then(() => { S.menuErr = S.slow = false; sched(); }, () => setTimeout(heal, 8000));
  if (r.slice(0, 2).some(x => x.status === 'rejected')) setTimeout(heal, 5000);
  sb.channel('sando-public')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'menu' }, () => later('menu', () => loadMenu().catch(() => {})))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, () => later('set', () => loadSettings().catch(() => {}))).subscribe();
  setInterval(() => { if (!document.hidden && S.last && (isLive(S.last) || S.route === 'order')) refreshLast().catch(() => {}); }, 4000);
  setInterval(() => { if (!document.hidden) loadPopular().catch(() => {}); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshLast().catch(() => {}); if (!S.got.menu) loadMenu().catch(() => {}); } });
}
init();
