/* ใบเสร็จ: แสดงบนหน้าจอและบันทึกเป็นรูป ออกได้เฉพาะออเดอร์ที่ร้านยืนยันรับเงินแล้ว */
import { $$, esc, baht, q3, dayKey, MON, hhmm } from './util.js';
import { S } from './state.js';
import { LANG, tr } from './i18n.js';
import { toast, guarded, busyBtn } from './ui.js';
import { canReceipt } from './data.js';
import { shopName, itemName } from './shop.js';
import { canvasBlob, fontsReady, painter, newCanvas, saveFile, INK } from './paper.js';

/* หลังบ้านใช้ภาษาไทยเสมอ */
const lang = () => (S.route === 'admin' ? 'th' : LANG);
const t = (k, v) => tr(k, v, lang());
const EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fullDate(ms) {
  const d = new Date(ms), y = d.getFullYear(), m = d.getMonth(), n = d.getDate(), l = lang();
  return l === 'th' ? n + ' ' + MON[m] + ' ' + (y + 543) : l === 'en' ? n + ' ' + EN[m] + ' ' + y : y + '年' + (m + 1) + '月' + n + '日';
}
export const fullDT = ms => fullDate(ms) + ' ' + hhmm(ms);
export function durTxt(ms) {
  if (ms < 60000) return t('d.s', { n: Math.max(0, Math.round(ms / 1000)) });
  const m = Math.round(ms / 60000); return m < 60 ? t('d.m', { n: m }) : t('d.hm', { h: Math.floor(m / 60), m: m % 60 });
}
export const prepMs = o => (o.startedAt && o.readyAt && o.readyAt >= o.startedAt ? o.readyAt - o.startedAt : 0);
export const receiptNo = o => dayKey(o.createdAt).replace(/-/g, '').slice(2) + (o.round > 1 ? '-R' + o.round : '') + '-' + q3(o.no);

function meta(o) {
  const a = [[t('rc.no'), receiptNo(o)], [t('rc.q'), q3(o.no)], [t('rc.cust'), o.name || '-']];
  if (o.remark) a.push([t('note.label'), o.remark]); a.push([t('rc.at'), fullDT(o.createdAt)]);
  const b = [[t('rc.by'), t(o.pay === 'qr' ? 'pay.qr' : 'pay.counter')], [t('rc.status'), t('ps.paid') + (o.paidAt ? ' ' + hhmm(o.paidAt) : '')]], pm = prepMs(o);
  if (pm) b.push([t('rc.prep'), durTxt(pm)]); if (o.doneAt) b.push([t('rc.pick'), fullDT(o.doneAt)]);
  return [a, b];
}
export function receiptHtml(o) {
  const [a, b] = meta(o), kv = r => '<dl class="rc-kv">' + r.map(x => '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>').join('') + '</dl>';
  return '<section class="rc" aria-label="' + t('rc.title') + '"><header><svg class="rc-logo" aria-hidden="true"><use href="#g-logo"/></svg><b>' + esc(shopName()) + '</b><small>' + t('rc.head.paid') + '</small></header>' + kv(a) +
    '<ul class="rc-items">' + o.items.map(i => '<li><span>' + esc(itemName(i)) + '<small>' + i.qty + ' × ' + baht(i.price) + '</small></span><b>' + baht(i.qty * i.price) + '</b></li>').join('') + '</ul>' +
    '<p class="rc-total"><span>' + t('total') + '</span><b>' + baht(o.total) + '</b></p>' + kv(b) + '<p class="rc-stamp">' + t('rc.paid') + '</p><p class="rc-foot">' + t('rc.thanks') + '</p></section>';
}
async function receiptPng(o) {
  await fontsReady();
  const W = 380, [a, b] = meta(o), H = 34 + 46 + 34 + 22 + 14 + a.length * 21 + 14 + o.items.length * 40 + 14 + 40 + 14 + b.length * 21 + 66 + 62;
  const c = newCanvas(W, H, 3), P = painter(c.getContext('2d')); let y = 30;
  const dash = () => { y += 7; P.l(24, y, W - 24, y, '#B9C3AE', [4, 3]); y += 7; };
  { const x = P.ctx, l = $$('#g-logo path'); x.save(); x.translate(W / 2 - 21, y - 4); x.scale(.42, .42); l.forEach(e => { const d = new Path2D(e.getAttribute('d')); if (e.getAttribute('fill') === 'none') { x.strokeStyle = '#fff'; x.lineWidth = 6.6; x.lineCap = 'round'; x.stroke(d); } else { x.fillStyle = INK.pine; x.fill(d); } }); x.restore(); y += 42; }
  P.t(shopName(), W / 2, y + 24, { s: 21, w: 700, d: 1, c: INK.pine, a: 'center', max: W - 48 }); y += 34;
  P.t(t('rc.head.paid'), W / 2, y + 14, { s: 11.5, c: INK.ink2, a: 'center' }); y += 22;
  const kv = r => { P.t(r[0], 24, y + 15, { s: 11, c: INK.ink2 }); P.t(r[1], W - 24, y + 15, { s: 11, w: 600, a: 'right', max: W - 140 }); y += 21; };
  dash(); a.forEach(kv); dash();
  o.items.forEach(i => { P.t(itemName(i), 24, y + 16, { s: 12.5, w: 600, max: W - 140 }); P.t(baht(i.qty * i.price), W - 24, y + 16, { s: 12.5, w: 600, a: 'right' }); P.t(i.qty + ' × ' + baht(i.price), 24, y + 32, { s: 10.5, c: INK.ink2 }); y += 40; });
  dash(); P.t(t('total'), 24, y + 27, { s: 14, w: 600 }); P.t(baht(o.total), W - 24, y + 29, { s: 23, w: 700, d: 1, a: 'right' }); y += 40;
  dash(); b.forEach(kv);
  const x = P.ctx; x.save(); x.translate(W / 2, y + 36); x.rotate(-.06); x.strokeStyle = INK.pine; x.lineWidth = 2; x.beginPath(); if (x.roundRect) x.roundRect(-62, -18, 124, 36, 18); else x.rect(-62, -18, 124, 36); x.stroke(); P.t(t('rc.paid'), 0, 6, { s: 16, w: 700, d: 1, c: INK.pine, a: 'center' }); x.restore(); y += 66;
  P.t(t('rc.thanks'), W / 2, y + 16, { s: 11.5, c: INK.ink2, a: 'center' }); P.t(t('rc.issued', { t: fullDT(Date.now()) }), W / 2, y + 34, { s: 9.5, c: INK.ink2, a: 'center' });
  return canvasBlob(c, 'image/png');
}
export function saveReceipt(o, b) {
  if (!canReceipt(o)) return;
  return busyBtn(b, t('rc.save'), () => guarded('rc', async () => { saveFile('receipt-' + receiptNo(o) + '.png', await receiptPng(o)); toast(t('toast.saved'), 'ok'); }));
}
