/* การคำนวณเงินล้วน ๆ ไม่ยุ่งกับหน้าจอ
   กติกา: รายรับนับเฉพาะออเดอร์ที่ผู้ดูแลยืนยันรับเงินแล้วและไม่ถูกยกเลิก โดยนับในวันที่รับเงิน */
import { num, sum, pad, dayKey, parseDay, addDays, dayLabel, MON } from './util.js';

export const counted = o => o.paid && o.status !== 'cancelled';
export const payDay = o => dayKey(num(o.paidAt) || num(o.createdAt));

export function niceScale(max) {
  if (!(max > 0)) return { top: 400, ticks: [0, 100, 200, 300, 400] };
  const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p, top = Math.ceil(max / step - 1e-9) * step, ticks = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return { top, ticks };
}
/** ช่วงวันที่ของตัวกรอง: today | 7 | 30 | all | custom */
export function rangeOf(range, custom, orders, expenses, now) {
  const t = dayKey(now);
  if (range === 'today') return [t, t];
  if (range === '7') return [addDays(t, -6), t];
  if (range === '30') return [addDays(t, -29), t];
  if (range === 'custom') { const a = custom.from || t, b = custom.to || t; return a <= b ? [a, b] : [b, a]; }
  const ks = orders.filter(counted).map(payDay).concat(expenses.map(e => e.date).filter(Boolean)).sort();
  return [ks.length && ks[0] < t ? ks[0] : addDays(t, -6), t];
}
export function summarize(orders, expenses, start, end) {
  const inR = k => k >= start && k <= end;
  const P = orders.filter(counted).map(o => ({ o, k: payDay(o) })).filter(x => inR(x.k)), E = expenses.filter(e => e.date && inR(e.date));
  const income = sum(P, x => x.o.total), expense = sum(E, e => e.amount), net = Math.round((income - expense) * 100) / 100;
  const wait = orders.filter(o => o.status !== 'cancelled' && !o.paid && inR(dayKey(num(o.createdAt))));
  const items = {}, cats = {};
  for (const x of P) for (const it of x.o.items || []) { const k = it.name || 'ไม่ระบุ', r = items[k] || (items[k] = { name: k, qty: 0, amount: 0 }); r.qty += num(it.qty); r.amount = sum([r.amount, num(it.qty) * num(it.price)], v => v); }
  for (const e of E) { const k = e.cat || 'อื่น ๆ'; cats[k] = sum([cats[k] || 0, e.amount], v => v); }
  /* แท่งกราฟ: วันเดียว=รายชั่วโมง ไม่เกิน 31 วัน=รายวัน ไม่เกินครึ่งปี=รายสัปดาห์ นานกว่านั้น=รายเดือน */
  let chart;
  if (start === end) {
    const hr = x => new Date(num(x.o.paidAt) || num(x.o.createdAt)).getHours(), hs = P.map(hr), h0 = Math.min(9, ...hs), h1 = Math.max(18, ...hs), labels = [], tips = [], vals = [];
    for (let h = h0; h <= h1; h++) { labels.push(pad(h) + ':00'); tips.push(pad(h) + ':00–' + pad(h) + ':59 น.'); vals.push(sum(P.filter(x => hr(x) === h), x => x.o.total)); }
    chart = { unit: 'hour', title: 'รายรับรายชั่วโมง', labels, tips, series: [{ name: 'รายรับ', cls: 'b-inc', css: '--c-inc', values: vals }] };
  } else {
    const days = []; for (let k = start; k <= end; k = addDays(k, 1)) days.push(k);
    const groups = []; const unit = days.length <= 31 ? 'day' : days.length <= 183 ? 'week' : 'month';
    if (unit === 'month') { for (const k of days) { const m = k.slice(0, 7), g = groups[groups.length - 1]; if (g && g[0].slice(0, 7) === m) g.push(k); else groups.push([k]); } } else { const n = unit === 'day' ? 1 : 7; for (let i = 0; i < days.length; i += n) groups.push(days.slice(i, i + n)); }
    const inc = {}, exp = {}; for (const x of P) inc[x.k] = (inc[x.k] || 0) + Math.round(num(x.o.total) * 100); for (const e of E) exp[e.date] = (exp[e.date] || 0) + Math.round(num(e.amount) * 100);
    const tot = (g, m) => g.reduce((a, k) => a + (m[k] || 0), 0) / 100, mon = k => MON[parseDay(k).getMonth()] + ' ' + String(parseDay(k).getFullYear() + 543).slice(2);
    chart = {
      unit, title: { day: 'รายรับและรายจ่ายรายวัน', week: 'รายรับและรายจ่ายรายสัปดาห์', month: 'รายรับและรายจ่ายรายเดือน' }[unit],
      labels: groups.map(g => (unit === 'month' ? mon(g[0]) : dayLabel(g[0]))), tips: groups.map(g => (unit === 'month' ? mon(g[0]) : g.length === 1 ? dayLabel(g[0]) : dayLabel(g[0]) + ' – ' + dayLabel(g[g.length - 1]))),
      series: [{ name: 'รายรับ', cls: 'b-inc', css: '--c-inc', values: groups.map(g => tot(g, inc)) }, { name: 'รายจ่าย', cls: 'b-exp', css: '--c-exp', values: groups.map(g => tot(g, exp)) }]
    };
  }
  const prep = [], turn = []; let cancelled = 0;
  for (const o of orders) { const c = num(o.createdAt); if (!c || !inR(dayKey(c))) continue; if (o.status === 'cancelled') { cancelled++; continue; } if (o.startedAt && o.readyAt >= o.startedAt) prep.push(o.readyAt - o.startedAt); if (o.doneAt >= c && o.doneAt) turn.push(o.doneAt - c); }
  const avg = a => (a.length ? a.reduce((x, v) => x + v, 0) / a.length : 0), pay = k => sum(P.filter(x => (x.o.pay === 'qr') === (k === 'qr')), x => x.o.total);
  return {
    start, end, income, expense, net, paidCount: P.length, avg: P.length ? Math.round(income / P.length * 100) / 100 : 0,
    pending: { n: wait.length, total: sum(wait, o => o.total) }, prep: { n: prep.length, avg: avg(prep), min: prep.length ? Math.min(...prep) : 0 }, wait: { n: turn.length, avg: avg(turn) }, cancelled,
    byItem: Object.values(items).sort((a, b) => b.amount - a.amount), byCat: Object.keys(cats).map(k => ({ name: k, amount: cats[k] })).sort((a, b) => b.amount - a.amount),
    pay: { counter: pay('counter'), qr: pay('qr') }, chart, P, E
  };
}
/** ตัวเลขของวันเดียว ใช้ตอนปิดยอด */
export function dayFigures(k, orders, expenses) {
  const P = orders.filter(o => counted(o) && payDay(o) === k), open = orders.filter(o => o.status !== 'cancelled' && !o.paid && dayKey(num(o.createdAt)) === k);
  const income = sum(P, o => o.total), expense = sum(expenses.filter(e => e.date === k), e => e.amount);
  return { income, cnt: sum(P.filter(o => o.pay !== 'qr'), o => o.total), qr: sum(P.filter(o => o.pay === 'qr'), o => o.total), paidN: P.length, open: open.length, openAmt: sum(open, o => o.total), expense, net: Math.round((income - expense) * 100) / 100 };
}
/** กันสูตรแปลกปลอมใน Excel: ข้อความที่ขึ้นต้นด้วย = + - @ จะถูกใส่ ' นำหน้า */
export function csvCell(v) {
  if (typeof v !== 'number') { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; }
  v = String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}
