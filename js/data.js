/* ชั้นข้อมูล: ต่อ Supabase, แปลงแถวในฐานข้อมูลเป็นข้อมูลที่หน้าเว็บใช้, คำสั่งของลูกค้า
   ลูกค้าอ่านเขียนออเดอร์ได้ผ่านฟังก์ชันในฐานข้อมูลเท่านั้น (place_order, get_order, customer_action)
   และเปลี่ยนสถานะ "ชำระแล้ว" เองไม่ได้ ต้องให้ผู้ดูแลยืนยัน */
import { num, LS } from './util.js';
import { S, QR_TTL } from './state.js';

const CFG = window.SANDO_CONFIG || {};
export const sb = S.sb = (window.supabase && CFG.url && CFG.anonKey && !/YOUR-PROJECT|ใส่/.test(CFG.url + CFG.anonKey)) ? window.supabase.createClient(CFG.url, CFG.anonKey) : null;
export const BUCKET = 'menu-images';

/** หน้าจอที่ต้องวาดใหม่เมื่อข้อมูลเปลี่ยน (main.js เป็นคนกำหนด) */
let paintAll = () => {};
export const setPainter = f => { paintAll = f; };
let raf = 0;
export function sched() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; paintAll(); }); }

export const tms = v => (v ? Date.parse(v) : 0);
export function ok(res) { if (res.error) throw res.error; return res.data; }
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function imgUrlOf(path) { return path && sb ? sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : ''; }
export function mapMenu(r) {
  return { id: r.id, i18n: obj(r.i18n), line: r.line || '', name: r.name, desc: r.descr || '', price: num(r.price), art: r.art || 'plain', img: r.img_path || '', imgUrl: imgUrlOf(r.img_path), available: r.available !== false, sort: num(r.sort) };
}
export function mapOrder(r) {
  return {
    id: r.id, no: num(r.no), round: num(r.round) || 1, clearedAt: tms(r.cleared_at), name: r.customer_name || '', remark: (r.remark || '').trim(),
    items: (r.items || []).map(i => ({ id: i.id, name: i.name, line: i.line || '', price: num(i.price), qty: num(i.qty) })),
    total: num(r.total), pay: r.pay, paid: !!r.paid, paidAt: tms(r.paid_at), payClaimed: !!r.pay_claimed, claimedAt: tms(r.claimed_at), expiresAt: tms(r.expires_at),
    status: r.status, createdAt: tms(r.created_at), startedAt: tms(r.started_at), readyAt: tms(r.ready_at), doneAt: tms(r.done_at), cancelledAt: tms(r.cancelled_at), demo: !!r.demo
  };
}

/* ---------- ข้อมูลที่ทุกคนอ่านได้ ---------- */
export async function loadMenu() {
  S.menu = ok(await sb.from('menu').select('*').order('sort').order('created_at')).map(mapMenu);
  S.got.menu = true; sched();
}
export async function loadSettings() {
  const d = ok(await sb.from('settings').select('*').eq('id', 1).maybeSingle());
  S.settings = d ? { hotMode: d.hot_mode === 'manual' ? 'manual' : 'auto', hotOrder: Array.isArray(d.hot_order) ? d.hot_order : [], name: d.name, tagline: d.tagline, promptpay: d.promptpay || '', i18n: obj(d.i18n) } : {};
  S.got.settings = true; sched();
}
export async function loadPopular() {
  const r = await sb.rpc('popular_menu', { p_days: 30 }); S.got.popular = true; if (r.error) { sched(); return; }
  const m = {}; (r.data || []).forEach(x => { m[x.menu_id] = num(x.sold); }); S.popular = m; sched();
}

/* ---------- ออเดอร์ของลูกค้าเครื่องนี้ ---------- */
export const LIVE = ['new', 'making', 'ready'];
export const isLive = o => LIVE.indexOf(o.status) >= 0;
export const expAt = o => num(o.expiresAt) || (num(o.createdAt) + QR_TTL);
/* นาฬิกาเครื่องลูกค้าอาจไม่ตรง จึงเทียบกับเวลาของฐานข้อมูลตอนสั่ง ไม่อย่างนั้น QR อาจขึ้นว่าหมดเวลาทันที */
let skew = num(LS.get('ks_skew'));
function syncClock(serverMs) { const d = serverMs - Date.now(); skew = Math.abs(d) > 15000 ? d : 0; if (skew) LS.set('ks_skew', String(skew)); else LS.del('ks_skew'); }
export const expLeft = o => expAt(o) - (Date.now() + skew);
/** ใบเสร็จออกได้เมื่อร้านยืนยันว่าได้รับเงินแล้วเท่านั้น */
export const canReceipt = o => !!o && !!o.paid && o.status !== 'cancelled';

export function setLast(row, token) { S.last = Object.assign(mapOrder(row), { token }); }
export function forgetLast() { S.last = null; S.endAt = null; LS.del('ks_last'); }
export async function refreshLast() {
  if (!S.last || !S.last.token) return;
  const id = S.last.id, token = S.last.token, r = await sb.rpc('get_order', { p_id: id, p_token: token });
  if (r.error || !r.data || !S.last || S.last.id !== id) return;
  setLast(r.data, token); sched();
}
export async function restoreLast() {
  try {
    const v = JSON.parse(LS.get('ks_last') || 'null'); if (!v || !v.id || !v.token) return;
    const r = await sb.rpc('get_order', { p_id: v.id, p_token: v.token });
    if (r.data && LIVE.indexOf(r.data.status) >= 0 && Date.now() - tms(r.data.created_at) < 6 * 3600e3 && !S.last) { setLast(r.data, v.token); sched(); }
    else if (!r.error && !S.last) LS.del('ks_last');
  } catch (e) { /* ข้อมูลเก่าอ่านไม่ได้ ข้ามไป */ }
}
/** ราคาและยอดรวมคำนวณในฐานข้อมูลจากราคาเมนูจริง หน้าเว็บส่งไปแค่รหัสเมนูกับจำนวน */
export async function sendOrder({ name, pay, items, note }) {
  const d = ok(await sb.rpc('place_order', { p_name: name, p_pay: pay, p_items: items, p_note: note }));
  syncClock(tms(d.created_at)); setLast(d, d.token); LS.set('ks_last', JSON.stringify({ id: d.id, token: d.token }));
  return S.last;
}
export async function customerAction(a) {
  const id = S.last.id, token = S.last.token, d = ok(await sb.rpc('customer_action', { p_id: id, p_token: token, p_action: a }));
  if (a === 'renew') syncClock(tms(d.expires_at) - QR_TTL);
  if (S.last && S.last.id === id) { setLast(d, token); sched(); }
}

/* ---------- พร้อมเพย์ ---------- */
export const ppDigits = v => String(v || '').replace(/\D/g, '');
export const ppValid = v => { const d = ppDigits(v); return (d.length === 10 && d[0] === '0') || d.length === 13; };
export const qrOpen = () => ppValid(S.settings.promptpay);
function crc16(s) { let c = 0xFFFF; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) { c = (c & 0x8000) ? ((c << 1) ^ 0x1021) : (c << 1); c &= 0xFFFF; } } return c.toString(16).toUpperCase().padStart(4, '0'); }
const tlv = (t, v) => t + String(v.length).padStart(2, '0') + v;
export function promptPayPayload(id, amount) {
  id = ppDigits(id); let sub, target;
  if (id.length === 10 && id[0] === '0') { sub = '01'; target = '0066' + id.slice(1); }
  else if (id.length === 13) { sub = '02'; target = id; }
  else return null;
  const amt = num(amount) > 0 ? num(amount).toFixed(2) : '';
  const p = tlv('00', '01') + tlv('01', amt ? '12' : '11') + tlv('29', tlv('00', 'A000000677010111') + tlv(sub, target)) + tlv('53', '764') + (amt ? tlv('54', amt) : '') + tlv('58', 'TH') + '6304';
  return p + crc16(p);
}
export function qrSvg(text, label) {
  if (typeof window.qrcode !== 'function' || !text) return '';
  try {
    const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), m = 4; let d = '';
    for (let r = 0; r < n; r++) { let c = 0; while (c < n) { if (qr.isDark(r, c)) { const s = c; while (c < n && qr.isDark(r, c)) c++; d += 'M' + (s + m) + ' ' + (r + m) + 'h' + (c - s) + 'v1h-' + (c - s) + 'z'; } else c++; } }
    const z = n + 2 * m;
    return '<svg viewBox="0 0 ' + z + ' ' + z + '" shape-rendering="crispEdges" role="img" aria-label="' + label + '"><rect width="' + z + '" height="' + z + '" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>';
  } catch (e) { return ''; }
}
