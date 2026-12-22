/* รายงาน PDF รายรับรายจ่าย: วาดลงแคนวาสขนาด A4 แล้วห่อเป็น PDF เอง ไม่ต้องพึ่งไลบรารี */
import { num, baht, bahtS, pct, q3, parseDay } from './util.js';
import { S } from './state.js';
import { niceScale } from './calc.js';
import { fullDate, fullDT, durTxt, prepMs } from './receipt.js';
import { canvasBlob, fontsReady, painter, newCanvas, saveFile, INK as C } from './paper.js';
import { shopName } from './shop.js';
import { rangeTxt, fileSlug } from './books.js';

async function build(sm) {
  await fontsReady();
  const W = 620, H = 877, M = 36, SC = 2, pages = [], BOT = H - M - 16, TW = W - 2 * M;
  const d0 = parseDay(sm.start).getTime(), d1 = parseDay(sm.end).getTime(), period = (sm.start === sm.end ? fullDate(d1) : fullDate(d0) + ' – ' + fullDate(d1)) + ' (' + rangeTxt() + ')';
  let P, y = 0;
  function page() {
    const c = newCanvas(W, H, SC); pages.push(c); P = painter(c.getContext('2d'));
    if (pages.length > 1) { P.t(shopName() + '  รายงานรายรับรายจ่าย  ' + period, M, M - 8, { s: 8.5, c: C.ink2, max: TW }); P.l(M, M - 2, W - M, M - 2); y = M + 8; }
  }
  const ensure = h => { if (y + h > BOT) { page(); return true; } return false; };
  function heading(t, sub, need) { ensure(need || 60); y += 16; P.t(t, M, y + 12, { s: 13.5, w: 600, d: 1 }); if (sub) P.t(sub, W - M, y + 12, { s: 9, c: C.ink2, a: 'right' }); y += 22; }
  function table(cols, rows, opt = {}) {
    const rh = 19, xs = []; let a = M; for (const c of cols) { xs.push(a); a += c.w * TW; }
    const cx = (c, i) => (c.a === 'r' ? xs[i] + c.w * TW - 6 : xs[i] + 6), al = c => (c.a === 'r' ? 'right' : 'left');
    const head = () => { P.r(M, y, TW, rh, C.soft, 4); cols.forEach((c, i) => P.t(c.h, cx(c, i), y + 13, { s: 9, w: 600, c: C.ink2, a: al(c), max: c.w * TW - 10 })); y += rh; };
    ensure(rh * 2); head();
    if (!rows.length) { P.t(opt.empty || 'ไม่มีรายการในช่วงนี้', M + 6, y + 13, { s: 9.5, c: C.ink2 }); y += rh; return; }
    rows.forEach((r, ri) => {
      const tot = opt.total && ri === rows.length - 1; if (ensure(rh)) head(); if (tot) P.l(M, y, W - M, y, C.ink2);
      cols.forEach((c, i) => P.t(r[i], cx(c, i), y + 13, { s: 9.5, w: tot ? 600 : 400, a: al(c), max: c.w * TW - 10, c: r.neg === i ? C.bad : C.ink })); y += rh; if (!tot) P.l(M, y, W - M, y);
    });
  }
  /* หน้าแรก */
  page(); P.r(0, 0, W, 106, C.pine);
  P.t(shopName(), M, 42, { s: 21, w: 700, d: 1, c: '#FFFDF6', max: TW }); P.t('รายงานรายรับรายจ่าย', M, 64, { s: 12.5, c: '#DCE5D3' });
  P.t('ช่วงข้อมูล ' + period, M, 88, { s: 10, c: '#FFFDF6', max: TW - 150 }); P.t('ออกรายงาน ' + fullDT(Date.now()), W - M, 88, { s: 9, c: '#DCE5D3', a: 'right' }); y = 122;
  const demoN = S.orders.filter(o => o.demo).length + S.expenses.filter(e => e.demo).length;
  if (demoN) { P.r(M, y, TW, 26, C.warnbg, 6); P.t('รายงานนี้รวมข้อมูลตัวอย่าง ' + demoN + ' รายการ ล้างข้อมูลตัวอย่างในหลังบ้านก่อนใช้ตัวเลขจริง', M + 10, y + 17, { s: 9.5, c: C.warn, max: TW - 20 }); y += 36; }
  /* ตัวเลขหลัก: รายรับ − รายจ่าย = กำไรสุทธิ */
  const neg = sm.net < 0, third = TW / 3;
  P.r(M, y, TW, 62, C.soft, 10);
  [['รายรับ (รับเงินแล้ว)', baht(sm.income), C.ink], ['รายจ่าย', baht(sm.expense), C.ink], [neg ? 'ขาดทุนสุทธิ' : 'กำไรสุทธิ', bahtS(sm.net), neg ? C.bad : C.pine]].forEach((k, i) => { const x = M + third * i + 16; P.t(k[0], x, y + 21, { s: 9.5, c: C.ink2 }); P.t(k[1], x, y + 47, { s: 20, w: 700, d: 1, c: k[2], max: third - 34 }); if (i) P.t(i === 1 ? '−' : '=', M + third * i - 5, y + 45, { s: 16, w: 600, c: C.ink2 }); });
  y += 70;
  [['ออเดอร์ที่รับเงิน', sm.paidCount + ' ออเดอร์', sm.paidCount ? 'เฉลี่ย ' + baht(sm.avg) + ' ต่อออเดอร์' : ''], ['รอรับเงิน', baht(sm.pending.total), sm.pending.n + ' ออเดอร์ ยังไม่นับเป็นรายรับ'], ['เวลาทำเฉลี่ย', sm.prep.n ? durTxt(sm.prep.avg) : '–', sm.prep.n ? 'จาก ' + sm.prep.n + ' ออเดอร์' : 'ยังไม่มีข้อมูลเวลา'], ['ยกเลิก', sm.cancelled + ' ออเดอร์', '']]
    .forEach((k, i) => { const w = TW / 4, x = M + w * i + (i ? 12 : 0); if (i) P.l(M + w * i, y + 6, M + w * i, y + 46); P.t(k[0], x, y + 15, { s: 8.5, c: C.ink2, max: w - 16 }); P.t(k[1], x, y + 32, { s: 13, w: 600, max: w - 16 }); if (k[2]) P.t(k[2], x, y + 46, { s: 7.5, c: C.ink2, max: w - 14 }); });
  y += 54;
  /* กราฟ */
  const ch = sm.chart, ns = ch.series.length, two = ns === 2, col = [C.inc, C.exp]; heading(ch.title, '', 230);
  {
    const L = M + 40, R = W - M, T = y + 4, B = y + 150, pw = R - L, ph = B - T, n = ch.labels.length, sc = niceScale(Math.max(0, ...ch.series.map(s => Math.max(0, ...s.values)))), yv = v => B - (v / sc.top) * ph, slot = pw / n, bw = Math.max(2, Math.min(16, (slot - 4) / ns - 1)), gw = ns * bw + (ns - 1) * 2;
    for (const t of sc.ticks) { P.l(L, yv(t), R, yv(t), '#ECE7DA'); P.t(t.toLocaleString('th-TH'), L - 6, yv(t) + 3, { s: 8, c: C.ink2, a: 'right' }); } P.l(L, B, R, B, '#B9B39F');
    const step = Math.max(1, Math.ceil(n * 36 / pw));
    for (let i = 0; i < n; i++) { const x0 = L + slot * i + (slot - gw) / 2; ch.series.forEach((s, j) => { const v = s.values[i]; if (v > 0) { const h = Math.max(1.5, B - yv(v)); P.r(x0 + j * (bw + 2), B - h, bw, h, col[j], [Math.min(3, bw / 2), Math.min(3, bw / 2), 0, 0]); } }); if (i % step === 0) P.t(ch.labels[i], L + slot * i + slot / 2, B + 12, { s: 7.5, c: C.ink2, a: 'center' }); }
    y = B + 22; let lx = M; ch.series.forEach((s, j) => { P.r(lx, y, 9, 9, col[j], 2); P.t(s.name, lx + 13, y + 8, { s: 9, c: C.ink2 }); lx += 72; }); y += 14;
  }
  const rows = ch.labels.map((_, i) => { const inc = ch.series[0].values[i], r = [ch.tips[i], baht(inc)]; if (two) { const d = inc - ch.series[1].values[i]; r.push(baht(ch.series[1].values[i]), bahtS(d)); if (d < 0) r.neg = 3; } return r; });
  if (two) { const tr = ['รวมทั้งช่วง', baht(sm.income), baht(sm.expense), bahtS(sm.net)]; if (neg) tr.neg = 3; rows.push(tr); } else rows.push(['รวมทั้งวัน', baht(sm.income)]);
  heading({ hour: 'รายละเอียดรายชั่วโมง', day: 'รายละเอียดรายวัน', week: 'รายละเอียดรายสัปดาห์', month: 'รายละเอียดรายเดือน' }[ch.unit]);
  table(two ? [{ h: 'ช่วง', w: .4 }, { h: 'รายรับ', w: .2, a: 'r' }, { h: 'รายจ่าย', w: .2, a: 'r' }, { h: 'ส่วนต่าง', w: .2, a: 'r' }] : [{ h: 'ช่วงเวลา', w: .6 }, { h: 'รายรับ', w: .4, a: 'r' }], rows, { total: true });
  /* เมนู วิธีชำระ รายจ่าย */
  const iq = sm.byItem.reduce((a, r) => a + r.qty, 0); heading('ยอดขายตามเมนู');
  table([{ h: 'เมนู', w: .46 }, { h: 'จำนวน', w: .16, a: 'r' }, { h: 'ยอดขาย', w: .2, a: 'r' }, { h: 'สัดส่วน', w: .18, a: 'r' }], sm.byItem.map(r => [r.name, r.qty + ' ชิ้น', baht(r.amount), pct(r.amount, sm.income)]).concat(sm.byItem.length ? [['รวม', iq + ' ชิ้น', baht(sm.income), '100%']] : []), { total: sm.byItem.length > 0, empty: 'ยังไม่มียอดขายในช่วงนี้' });
  const pc = { counter: 0, qr: 0 }; sm.P.forEach(x => { pc[x.o.pay === 'qr' ? 'qr' : 'counter']++; }); heading('วิธีชำระเงิน');
  table([{ h: 'วิธีชำระ', w: .4 }, { h: 'ออเดอร์', w: .2, a: 'r' }, { h: 'ยอดเงิน', w: .22, a: 'r' }, { h: 'สัดส่วน', w: .18, a: 'r' }], [['ชำระที่ร้าน', pc.counter, baht(sm.pay.counter), pct(sm.pay.counter, sm.income)], ['สแกน QR', pc.qr, baht(sm.pay.qr), pct(sm.pay.qr, sm.income)], ['รวม', pc.counter + pc.qr, baht(sm.income), sm.income ? '100%' : '-']], { total: true });
  heading('รายจ่ายตามหมวด');
  table([{ h: 'หมวด', w: .5 }, { h: 'ยอดเงิน', w: .25, a: 'r' }, { h: 'สัดส่วน', w: .25, a: 'r' }], sm.byCat.map(r => [r.name, baht(r.amount), pct(r.amount, sm.expense)]).concat(sm.byCat.length ? [['รวม', baht(sm.expense), '100%']] : []), { total: sm.byCat.length > 0, empty: 'ไม่มีรายจ่ายในช่วงนี้' });
  const ex = sm.E.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : num(a.createdAt) - num(b.createdAt))); heading('รายการรายจ่าย', ex.length + ' รายการ');
  table([{ h: 'วันที่', w: .2 }, { h: 'หมวด', w: .24 }, { h: 'รายละเอียด', w: .36 }, { h: 'จำนวนเงิน', w: .2, a: 'r' }], ex.map(e => [fullDate(parseDay(e.date).getTime()), e.cat || 'อื่น ๆ', e.note || '-', baht(e.amount)]), { empty: 'ไม่มีรายจ่ายในช่วงนี้' });
  const at = x => num(x.o.paidAt) || num(x.o.createdAt), ol = sm.P.slice().sort((a, b) => at(a) - at(b)); heading('ออเดอร์ที่รับเงินแล้ว', ol.length + ' ออเดอร์');
  table([{ h: 'คิว', w: .08 }, { h: 'สั่งเมื่อ', w: .19 }, { h: 'ลูกค้า', w: .14 }, { h: 'รายการ', w: .29 }, { h: 'ชำระ', w: .09 }, { h: 'เวลาทำ', w: .1, a: 'r' }, { h: 'ยอด', w: .11, a: 'r' }], ol.map(({ o }) => { const pm = prepMs(o); return [q3(o.no), fullDT(o.createdAt), o.name || '-', o.items.map(i => i.name + ' ×' + i.qty).join(', '), o.pay === 'qr' ? 'QR' : 'ที่ร้าน', pm ? Math.max(1, Math.round(pm / 60000)) + ' นาที' : '-', baht(o.total)]; }), { empty: 'ยังไม่มีออเดอร์ที่รับเงินในช่วงนี้' });
  pages.forEach((c, i) => { const p = painter(c.getContext('2d')); p.l(M, H - 30, W - M, H - 30); p.t('หน้า ' + (i + 1) + ' จาก ' + pages.length, W - M, H - 18, { s: 8.5, c: C.ink2, a: 'right' }); p.t(shopName(), M, H - 18, { s: 8.5, c: C.ink2 }); });
  return pages;
}
/** PDF อย่างย่อ: หนึ่งหน้าต่อหนึ่งภาพ JPEG */
async function toPdf(cs) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = b => { if (typeof b === 'string') b = enc.encode(b); parts.push(b); len += b.length; }, obj = (n, fn) => { offs[n] = len; push(n + ' 0 obj\n'); fn(); push('\nendobj\n'); };
  const pw = 595.28, ph = 841.89, jp = []; for (const c of cs) jp.push(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', .9)).arrayBuffer()));
  push('%PDF-1.4\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>')); obj(2, () => push('<< /Type /Pages /Kids [' + cs.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + cs.length + ' >>'));
  cs.forEach((c, i) => {
    const p = 3 + 3 * i, cmd = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
    obj(p, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + (p + 2) + ' 0 R >> >> /Contents ' + (p + 1) + ' 0 R >>'));
    obj(p + 1, () => { push('<< /Length ' + cmd.length + ' >>\nstream\n'); push(cmd); push('\nendstream'); });
    obj(p + 2, () => { push('<< /Type /XObject /Subtype /Image /Width ' + c.width + ' /Height ' + c.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jp[i].length + ' >>\nstream\n'); push(jp[i]); push('\nendstream'); });
  });
  const total = 3 + 3 * cs.length, xref = len; let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n'; for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  push(x); push('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'); return new Blob(parts, { type: 'application/pdf' });
}
export async function saveReport(sm) { saveFile(fileSlug() + '-report-' + sm.start + '_' + sm.end + '.pdf', await toPdf(await build(sm))); }
