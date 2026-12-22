/* ตัวช่วยพื้นฐาน: DOM, ตัวเลข, วันที่, ที่เก็บข้อมูลในเบราว์เซอร์ */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** ทุกข้อความจากผู้ใช้หรือฐานข้อมูลต้องผ่าน esc() ก่อนใส่ลง HTML */
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ENT[c]);

export const num = v => (Number.isFinite(+v) ? +v : 0);
export const pad = (n, l = 2) => String(n).padStart(l, '0');
export const q3 = n => pad(num(n), 3);
/** จำนวนเต็มไม่ต้องมีทศนิยม ถ้ามีสตางค์แสดง 2 ตำแหน่งเสมอ */
export const baht = n => { const v = Math.round(num(n) * 100) / 100; return '฿' + v.toLocaleString('th-TH', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); };
/** จำนวนเงินที่ติดลบได้ */
export const bahtS = n => (num(n) < 0 ? '−' : '') + baht(Math.abs(num(n)));
/** บวกเงินทีละสตางค์ กันเศษทศนิยมเพี้ยน */
export const sum = (arr, f) => Math.round(arr.reduce((a, x) => a + Math.round(num(f(x)) * 100), 0)) / 100;
export const pct = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '-');

export const dayKey = ms => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
export const parseDay = k => { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
export const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d.getTime()); };
export const today = () => dayKey(Date.now());
export const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const WD = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const dayLabel = k => { const d = parseDay(k); return d.getDate() + ' ' + MON[d.getMonth()]; };
export const dayFull = k => { const d = parseDay(k); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + (d.getFullYear() + 543); };
export const dayLong = k => 'วัน' + WD[parseDay(k).getDay()] + 'ที่ ' + dayFull(k);
export const hhmm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
export const whenLabel = ms => {
  const k = dayKey(ms), t = today();
  return (k === t ? 'วันนี้' : k === addDays(t, -1) ? 'เมื่อวาน' : dayLabel(k)) + ' ' + hhmm(ms);
};
export const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
export const clockTxt = ms => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600);
  return (h ? h + ':' + pad(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ':' + pad(s % 60);
};
/** นาฬิกาเดินเอง อัปเดตทุกวินาทีจาก main.js */
export const clock = since => '<b class="clock" data-since="' + num(since) + '">' + clockTxt(Date.now() - num(since)) + '</b>';

const store = kind => ({
  get(k) { try { return window[kind].getItem(k); } catch (e) { return null; } },
  set(k, v) { try { window[kind].setItem(k, v); } catch (e) { /* โหมดส่วนตัว */ } },
  del(k) { try { window[kind].removeItem(k); } catch (e) { /* โหมดส่วนตัว */ } }
});
export const LS = store('localStorage');
export const SS = store('sessionStorage');

/** ไอคอนจากชุดเดียวกันทั้งเว็บ (ดู <symbol> ใน index.html) */
export const ico = (name, cls = '') => '<svg class="i ' + cls + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';

const timers = {};
export const later = (k, fn, ms = 300) => { clearTimeout(timers[k]); timers[k] = setTimeout(fn, ms); };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
