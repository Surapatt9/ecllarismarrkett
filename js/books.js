/* หลังบ้าน: รายรับรายจ่าย กราฟ บันทึกรายจ่าย ปิดยอดประจำวัน และเคลียร์ยอด */
import { $, $$, esc, num, baht, bahtS, sum, pct, q3, dayKey, addDays, today, dayLabel, dayFull, ico, later } from './util.js';
import { S, PAY, CATS } from './state.js';
import { on, toast, guarded, busyBtn, paint, confirmBox } from './ui.js';
import { sb, ok, isLive } from './data.js';
import { niceScale, rangeOf, summarize, dayFigures, counted, csvCell } from './calc.js';
import { durTxt, fullDT } from './receipt.js';
import { saveFile } from './paper.js';
import { shopName } from './shop.js';
import { ensureFrom, equation, loadExpenses, loadClosings, reloadAll } from './admin.js';

const RANGES = [['today', 'วันนี้'], ['7', '7 วัน'], ['30', '30 วัน'], ['all', 'ทั้งหมด'], ['custom', 'เลือกวันเอง']];
S.money = { tab: 'over', range: '7', from: addDays(today(), -6), to: today(), table: false }; S.clKey = '';
export const rangeTxt = () => ({ today: 'วันนี้', 7: '7 วันล่าสุด', 30: '30 วันล่าสุด', all: 'ทั้งหมด', custom: 'เลือกวันเอง' })[S.money.range];
export const fileSlug = () => shopName().normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
function current() { const m = S.money, [a, b] = rangeOf(m.range, m, S.orders, S.expenses, Date.now()); return summarize(S.orders, S.expenses, a, b); }

/* ================= กราฟแท่ง: ชี้หรือใช้ลูกศรอ่านทีละช่วง มีตารางให้ดูแทนได้ ================= */
export function chart(host, spec, H = 240) {
  const W = host.clientWidth; if (!W) return;
  const key = W + '|' + H + '|' + JSON.stringify(spec); if (host._key === key && host.firstChild && host.firstChild.nodeName === 'svg') return; host._key = key; host._html = null; host.classList.add('chart');
  const L = 46, R = 4, T = 10, B = 26, pw = W - L - R, ph = H - T - B, n = spec.labels.length, ns = spec.series.length, sc = niceScale(Math.max(0, ...spec.series.map(s => Math.max(0, ...s.values)))), y = v => T + ph - v / sc.top * ph, slot = pw / n;
  const bw = Math.max(2, Math.min(26, (slot - 6) / ns - (ns > 1 ? 2 : 0))), gw = ns * bw + (ns - 1) * 2, tf = v => (sc.top >= 10000 ? (v / 1000).toLocaleString('th-TH') + 'K' : v.toLocaleString('th-TH'));
  let g = '<rect class="band" x="0" y="' + T + '" width="' + slot + '" height="' + ph + '" rx="6" opacity="0"/>';
  for (const t of sc.ticks) g += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text x="' + (L - 8) + '" y="' + y(t) + '" text-anchor="end" dy=".34em">' + tf(t) + '</text>';
  const step = Math.max(1, Math.ceil(n * 46 / pw));
  for (let i = 0; i < n; i++) {
    const x0 = L + slot * i + (slot - gw) / 2;
    spec.series.forEach((s, j) => { const v = s.values[i]; if (!(v > 0)) return; const x = x0 + j * (bw + 2), h = Math.max(2, y(0) - y(v)), yy = y(0) - h, r = Math.min(4, bw / 2, h); g += '<path class="' + s.cls + '" d="M' + x + ' ' + (yy + h) + 'V' + (yy + r) + 'Q' + x + ' ' + yy + ' ' + (x + r) + ' ' + yy + 'H' + (x + bw - r) + 'Q' + (x + bw) + ' ' + yy + ' ' + (x + bw) + ' ' + (yy + r) + 'V' + (yy + h) + 'Z"/>'; });
    if (i % step === 0) g += '<text x="' + (L + slot * i + slot / 2) + '" y="' + (H - 7) + '" text-anchor="middle">' + esc(spec.labels[i]) + '</text>';
  }
  g += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
  host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" tabindex="0" aria-label="' + esc(spec.title + ' ' + spec.series.map(s => s.name + 'รวม ' + baht(sum(s.values, v => v))).join(' ') + ' ใช้ลูกศรซ้ายขวาอ่านทีละช่วง') + '">' + g + '</svg><div class="tip" role="status"></div>';
  const svg = host.firstChild, tip = host.lastChild, band = $('.band', svg); let cur = -1;
  const hide = () => { tip.style.display = 'none'; band.setAttribute('opacity', '0'); cur = -1; };
  const showAt = i => {
    cur = i; band.setAttribute('x', L + slot * i); band.setAttribute('opacity', '1');
    tip.innerHTML = '<b>' + esc(spec.tips[i]) + '</b>' + spec.series.map(s => '<span><i style="background:var(' + s.css + ')"></i>' + s.name + '<em>' + baht(s.values[i]) + '</em></span>').join('') + (ns === 2 ? '<span class="d">ส่วนต่าง<em>' + bahtS(spec.series[0].values[i] - spec.series[1].values[i]) + '</em></span>' : '');
    tip.style.display = 'grid'; const tw = tip.offsetWidth, cx = L + slot * i + slot / 2; tip.style.left = Math.max(0, Math.min(W - tw, cx - tw / 2)) + 'px';
  };
  const at = ev => { const r = svg.getBoundingClientRect(), i = Math.floor(((ev.clientX - r.left) * (W / r.width) - L) / slot); if (i < 0 || i >= n) hide(); else if (i !== cur) showAt(i); };
  svg.addEventListener('pointermove', at); svg.addEventListener('pointerdown', at); svg.addEventListener('pointerleave', hide); svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', ev => { if (ev.key === 'ArrowRight') { ev.preventDefault(); showAt(Math.min(n - 1, cur + 1)); } else if (ev.key === 'ArrowLeft') { ev.preventDefault(); showAt(Math.max(0, cur < 0 ? n - 1 : cur - 1)); } else if (ev.key === 'Escape') hide(); });
}
function tableHtml(c) {
  const two = c.series.length === 2, tot = c.series.map(s => sum(s.values, v => v));
  return '<div class="tw" tabindex="0" role="region" aria-label="' + esc(c.title) + '"><table class="tbl"><thead><tr><th>ช่วง</th>' + c.series.map(s => '<th>' + s.name + '</th>').join('') + (two ? '<th>ส่วนต่าง</th>' : '') + '</tr></thead><tbody>' +
    c.labels.map((_, i) => '<tr><td>' + esc(c.tips[i]) + '</td>' + c.series.map(s => '<td>' + baht(s.values[i]) + '</td>').join('') + (two ? '<td>' + bahtS(c.series[0].values[i] - c.series[1].values[i]) + '</td>' : '') + '</tr>').join('') +
    '</tbody><tfoot><tr><td>รวม</td>' + tot.map(v => '<td>' + baht(v) + '</td>').join('') + (two ? '<td>' + bahtS(tot[0] - tot[1]) + '</td>' : '') + '</tr></tfoot></table></div>';
}
export function ranks(rows, css, sub, none) {
  if (!rows.length) return '<p class="empty sm">' + none + '</p>';
  const max = Math.max(...rows.map(r => r.amount)) || 1;
  return '<ul class="ranks">' + rows.slice(0, 8).map(r => '<li><span class="rk-n">' + esc(r.name) + (sub ? '<small>' + esc(sub(r)) + '</small>' : '') + '</span><b>' + baht(r.amount) + '</b><span class="rk-b"><i style="width:' + Math.max(2, r.amount / max * 100).toFixed(1) + '%;background:var(' + css + ')"></i></span></li>').join('') + '</ul>';
}

/* ================= หน้าสรุป ================= */
export function renderMoney() {
  const m = S.money; ['over', 'exp', 'close'].forEach(k => { $('#mn-' + k).hidden = m.tab !== k; $('#mt-' + k).setAttribute('aria-selected', String(m.tab === k)); $('#mt-' + k).tabIndex = m.tab === k ? 0 : -1; });
  $('#mn-filter').hidden = m.tab === 'close'; $('#mn-dl').hidden = m.tab !== 'over';
  const demo = S.orders.filter(o => o.demo).length + S.expenses.filter(e => e.demo).length; $('#demo-note').hidden = !demo; $('#demo-n').textContent = demo;
  if (m.tab === 'close') { renderClosing(); return; }
  const [a, b] = rangeOf(m.range, m, S.orders, S.expenses, Date.now()); ensureFrom(m.range === 'all' ? '2000-01-01' : a);
  const R = summarize(S.orders, S.expenses, a, b), chips = RANGES.map(r => '<button type="button" class="chip" data-act="range" data-k="' + r[0] + '" aria-pressed="' + (m.range === r[0]) + '">' + (r[0] === 'custom' ? ico('cal') : '') + r[1] + '</button>').join('');
  paint($('#mn-range'), chips); const cu = $('#mn-custom'); cu.hidden = m.range !== 'custom'; $('#r-to').max = $('#r-from').max = today(); if ($('#r-from').value !== m.from) $('#r-from').value = m.from; if ($('#r-to').value !== m.to) $('#r-to').value = m.to;
  $('#mn-period').textContent = (a === b ? dayFull(a) : dayFull(a) + ' – ' + dayFull(b)) + (S.rangeBusy ? ' กำลังโหลดออเดอร์เก่า…' : '');
  if (m.tab === 'exp') { renderExpenses(R); return; }
  paint($('#mn-eq'), equation(S.gotOrders && S.gotExpenses && !S.rangeBusy ? R : null));
  const k = (t, v, s) => '<div><dt>' + t + '</dt><dd>' + v + (s ? '<small>' + s + '</small>' : '') + '</dd></div>';
  paint($('#mn-kpi'), k('จำนวนออเดอร์', R.paidCount + ' ออเดอร์', 'ที่รับเงินแล้ว') + k('ยอดเฉลี่ยต่อออเดอร์', R.paidCount ? baht(R.avg) : '–') + k('รอรับเงิน', baht(R.pending.total), R.pending.n + ' ออเดอร์ ยังไม่นับเป็นรายรับ') + k('เวลาทำเฉลี่ย', R.prep.n ? durTxt(R.prep.avg) : '–', R.prep.n ? 'จาก ' + R.prep.n + ' ออเดอร์' : 'ยังไม่มีข้อมูล') + k('ยกเลิก', R.cancelled + ' ออเดอร์'));
  $('#ch-title').textContent = R.chart.title; $('#ch-legend').hidden = R.chart.series.length < 2; paint($('#btn-table'), ico(m.table ? 'chart' : 'table') + (m.table ? 'ดูเป็นกราฟ' : 'ดูเป็นตาราง'));
  const h = $('#ch-main'), none = !R.income && !R.expense;
  if (!S.gotOrders || S.rangeBusy) paint(h, '<div class="sk sk-chart"></div>'); else if (none) paint(h, '<p class="empty">ช่วงนี้ยังไม่มีรายรับหรือรายจ่าย</p>'); else if (m.table) paint(h, tableHtml(R.chart)); else chart(h, R.chart, 260);
  if (none || m.table || !S.gotOrders) { h.classList.remove('chart'); h._key = ''; }
  paint($('#ch-items'), ranks(R.byItem, '--c-inc', r => r.qty + ' ชิ้น', 'ยังไม่มียอดขายในช่วงนี้')); paint($('#ch-cats'), ranks(R.byCat, '--c-exp', null, 'ยังไม่มีรายจ่ายในช่วงนี้'));
  const tot = R.pay.counter + R.pay.qr, seg = [['counter', 'ชำระที่ร้าน', '--c-cnt'], ['qr', 'สแกน QR', '--c-qr']];
  paint($('#ch-pay'), !tot ? '<p class="empty sm">ยังไม่มีรายรับในช่วงนี้</p>' : '<div class="split" role="img" aria-label="' + seg.map(s => s[1] + ' ' + pct(R.pay[s[0]], tot)).join(', ') + '">' + seg.filter(s => R.pay[s[0]] > 0).map(s => '<i style="flex:' + (R.pay[s[0]] / tot * 100).toFixed(2) + ';background:var(' + s[2] + ')"></i>').join('') + '</div><ul class="split-l">' + seg.map(s => '<li><i style="background:var(' + s[2] + ')"></i>' + s[1] + '<span>' + pct(R.pay[s[0]], tot) + '</span><b>' + baht(R.pay[s[0]]) + '</b></li>').join('') + '</ul>');
}
function exportCsv() {
  const R = current(), rows = [['วันที่', 'ประเภท', 'รายละเอียด', 'หมวดหรือวิธีชำระ', 'จำนวนเงิน']], all = [];
  R.P.forEach(x => all.push([x.k, 'รายรับ', 'คิว ' + q3(x.o.no) + ' ' + (x.o.name ? x.o.name + ' ' : '') + x.o.items.map(i => i.name + ' x' + i.qty).join(', '), PAY[x.o.pay] || PAY.counter, x.o.total]));
  R.E.forEach(e => all.push([e.date, 'รายจ่าย', e.note, e.cat || 'อื่น ๆ', -e.amount]));
  if (!all.length) { toast('ช่วงนี้ยังไม่มีรายการให้ส่งออก', 'info'); return; }
  all.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); rows.push(...all);
  saveFile(fileSlug() + '-' + R.start + '_' + R.end + '.csv', '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')); toast('บันทึกไฟล์ CSV แล้ว', 'ok');
}

/* ================= รายจ่าย ================= */
function renderExpenses(R) {
  $('#exp-total').textContent = baht(R.expense); const l = R.E.slice().sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : b.createdAt - a.createdAt)).slice(0, 200);
  paint($('#exp-list'), l.length ? l.map(e => '<li><span class="ex-d">' + dayLabel(e.date) + '</span><span class="ex-t">' + esc(e.cat || 'อื่น ๆ') + (e.demo ? ' <span class="pill">ตัวอย่าง</span>' : '') + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + '</span><b>' + baht(e.amount) + '</b><button type="button" class="icon-btn quiet" data-act="exp-del" data-id="' + esc(e.id) + '" aria-label="ลบรายจ่าย ' + esc((e.note || e.cat) + ' ' + baht(e.amount)) + '">' + ico('trash') + '</button></li>').join('') : '<li class="empty sm">' + (S.gotExpenses ? 'ช่วงนี้ยังไม่มีรายจ่าย บันทึกรายการแรกได้จากฟอร์มด้านบน' : 'กำลังโหลด…') + '</li>');
}
async function saveExpense(ev) {
  ev.preventDefault(); const a = $('#e-amt'), d = $('#e-date'), amount = Math.round(num(a.value) * 100) / 100, er = $('#e-err');
  const bad = !d.value ? [d, 'เลือกวันที่ก่อน'] : !(amount > 0) ? [a, 'ใส่จำนวนเงินที่มากกว่า 0'] : null; er.hidden = !bad; a.removeAttribute('aria-invalid'); d.removeAttribute('aria-invalid');
  if (bad) { er.textContent = bad[1]; bad[0].setAttribute('aria-invalid', 'true'); bad[0].focus(); return; }
  await busyBtn($('#e-save'), 'กำลังบันทึก…', () => guarded('exp', async () => {
    ok(await sb.from('expenses').insert({ date: d.value, cat: $('#e-cat').value, amount, note: $('#e-note').value.trim().slice(0, 60) })); a.value = ''; $('#e-note').value = '';
    await loadExpenses(); toast('บันทึกรายจ่าย ' + baht(amount) + ' แล้ว', 'ok'); a.focus();
  }));
}

/* ================= ปิดยอดประจำวัน ================= */
function renderClosing() {
  const k = S.cdate, f = dayFigures(k, S.orders, S.expenses), c = S.closings.find(x => x.date === k), d = $('#c-date'); ensureFrom(k); d.max = today(); if (d.value !== k) d.value = k;
  const key = k + '|' + (c ? c.closedAt : '-'); if (S.clKey !== key) { S.clKey = key; $('#c-cash').value = c && c.cash != null ? c.cash : ''; $('#c-note').value = c ? c.note : ''; }
  const b = c || f, r = (t, v, cls) => '<div' + (cls ? ' class="' + cls + '"' : '') + '><dt>' + t + '</dt><dd>' + v + '</dd></div>';
  paint($('#cl-stats'), r('ชำระที่ร้าน', baht(b.cnt)) + r('สแกน QR', baht(b.qr)) + r('รายรับรวม', baht(b.income), 'tot') + r('รายจ่าย', '−' + baht(b.expense)) + r('กำไรสุทธิ', bahtS(b.net), 'tot') + r('ออเดอร์ที่รับเงิน', b.paidN + ' ออเดอร์'));
  const msg = [], cv = $('#c-cash').value.trim();
  if (!c && f.open) msg.push('<p class="note warn">มี ' + f.open + ' ออเดอร์ (' + baht(f.openAmt) + ') ที่ยังไม่ได้รับเงิน ยอดนี้ไม่รวมในรายรับ ตรวจก่อนปิดยอด</p>');
  if (c && (Math.abs(f.income - c.income) > .004 || Math.abs(f.expense - c.expense) > .004 || f.paidN !== c.paidN)) msg.push('<p class="note warn">หลังปิดยอดมีรายการเปลี่ยน ตอนนี้รายรับ ' + baht(f.income) + ' รายจ่าย ' + baht(f.expense) + ' กด “ปิดยอดใหม่” เพื่ออัปเดต</p>');
  if (cv !== '') { const df = Math.round((num(cv) - b.cnt) * 100) / 100; msg.push('<p class="note' + (df ? ' warn' : ' good') + '">เงินสดที่นับได้ ' + baht(num(cv)) + ' เทียบกับที่ควรมี ' + baht(b.cnt) + ' <b>' + (!df ? 'ตรงกัน' : df > 0 ? 'เกิน ' + baht(df) : 'ขาด ' + baht(-df)) + '</b> (ยังไม่หักรายจ่ายที่หยิบจากลิ้นชัก)</p>'); }
  if (c) msg.push('<p class="hint">ปิดยอดเมื่อ ' + esc(fullDT(c.closedAt)) + (c.by ? ' โดย ' + esc(c.by) : '') + '</p>'); paint($('#cl-msg'), msg.join(''));
  paint($('#cl-badge'), c ? '<span class="pill t-go">' + ico('ok') + 'ปิดยอดแล้ว</span>' : '<span class="pill t-wait">' + ico('wait') + 'ยังไม่ปิดยอด</span>');
  $('#cl-btn').textContent = c ? 'ปิดยอดใหม่' : 'ปิดยอด ' + dayLabel(k); $('#cl-undo').hidden = !c;
  paint($('#cl-list'), S.closings.length ? '<div class="tw" tabindex="0" role="region" aria-label="ประวัติปิดยอด"><table class="tbl"><thead><tr><th>วันที่</th><th>รายรับ</th><th>รายจ่าย</th><th>สุทธิ</th><th>เงินสด</th></tr></thead><tbody>' + S.closings.slice(0, 14).map(x => { const z = x.cash == null ? null : Math.round((x.cash - x.cnt) * 100) / 100; return '<tr><td><button type="button" class="link" data-act="cl-pick" data-k="' + esc(x.date) + '">' + dayLabel(x.date) + '</button></td><td>' + baht(x.income) + '</td><td>' + baht(x.expense) + '</td><td>' + bahtS(x.net) + '</td><td>' + (z == null ? '–' : !z ? 'ตรง' : (z > 0 ? 'เกิน ' : 'ขาด ') + baht(Math.abs(z))) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="empty sm">ยังไม่เคยปิดยอด</p>');
}
const dots = a => '<ul class="dots">' + a.map(x => '<li>' + x + '</li>').join('') + '</ul>', last = '<p class="note warn"><b>นี่คือการยืนยันครั้งสุดท้าย</b> ตรวจอีกรอบก่อนกด</p>';
function askClose() {
  const k = S.cdate, f = dayFigures(k, S.orders, S.expenses), c = S.closings.find(x => x.date === k), cv = $('#c-cash').value.trim(), note = $('#c-note').value.trim() || null;
  if (cv !== '' && !(num(cv) >= 0)) { toast('จำนวนเงินสดต้องไม่ติดลบ', 'err'); $('#c-cash').focus(); return; }
  const w = dots(['วันที่ <b>' + dayLabel(k) + '</b> รายรับ <b>' + baht(f.income) + '</b> รายจ่าย <b>' + baht(f.expense) + '</b> สุทธิ <b>' + bahtS(f.net) + '</b>', 'บันทึกเป็นสถิติของวันนั้น ถ้ามีรายการเปลี่ยนภายหลังต้องปิดยอดใหม่'].concat(f.open ? ['<b>ยังมี ' + f.open + ' ออเดอร์ที่ไม่ได้รับเงิน</b> (' + baht(f.openAmt) + ') จะไม่นับเป็นรายรับ'] : [], c ? ['วันนี้เคยปิดยอดแล้ว ตัวเลขเดิมจะถูกแทนที่'] : []));
  confirmBox([{ title: 'ปิดยอดวันที่ ' + dayLabel(k) + '?', html: w }, { title: 'ยืนยันปิดยอดอีกครั้ง', html: last + w, ok: 'ปิดยอดเลย', doing: 'กำลังปิดยอด…', danger: true }], async () => { ok(await sb.rpc('close_day', { p_date: k, p_cash: cv === '' ? null : num(cv), p_note: note })); await loadClosings(); toast('ปิดยอดวันที่ ' + dayLabel(k) + ' แล้ว', 'ok'); });
}
function askUndo() {
  const k = S.cdate, w = dots(['ยอดที่ปิดไว้ของวันที่ <b>' + dayLabel(k) + '</b> จะถูกลบ รวมเงินสดที่นับและหมายเหตุ', 'ออเดอร์และรายจ่ายไม่ถูกลบ ปิดยอดใหม่ได้ทุกเมื่อ']);
  confirmBox([{ title: 'เคลียร์ยอดวันที่ ' + dayLabel(k) + '?', html: w }, { title: 'ยืนยันเคลียร์ยอดอีกครั้ง', html: last + w, ok: 'เคลียร์ยอดเลย', doing: 'กำลังเคลียร์…', danger: true }], async () => { ok(await sb.from('day_closings').delete().eq('biz_date', k)); await loadClosings(); toast('เคลียร์ยอดวันที่ ' + dayLabel(k) + ' แล้ว', 'ok'); });
}

/* ================= เคลียร์ยอด 30 วัน (ยืนยันสองครั้ง + รหัส) ================= */
export async function loadPin() { if (!S.canAdmin) return; const r = await sb.rpc('wipe_pin_status'); if (!r.error) S.hasPin = !!r.data; }
async function askWipe(b) {
  b.disabled = true; await loadPin().catch(() => {}); await ensureFrom(addDays(today(), -29)); b.disabled = false;
  const from = addDays(today(), -29), os = S.orders.filter(o => dayKey(o.createdAt) >= from), es = S.expenses.filter(e => e.date >= from), live = os.filter(o => !o.clearedAt && isLive(o)).length;
  const w = dots(['ออเดอร์ <b>' + os.length + '</b> รายการ รายรับ ' + baht(sum(os.filter(counted), o => o.total)), 'รายจ่าย <b>' + es.length + '</b> รายการ ' + baht(sum(es, e => e.amount)), 'ยอดที่ปิดไว้ <b>' + S.closings.filter(c => c.date >= from).length + '</b> วัน', 'ตั้งแต่ <b>' + dayFull(from) + '</b> ถึงวันนี้'].concat(live ? ['<b>มี ' + live + ' ออเดอร์ที่ยังทำไม่เสร็จ</b> จะถูกลบด้วย'] : []));
  const no = '<p class="note bad"><b>ลบแล้วกู้คืนไม่ได้</b> ถ้าต้องการเก็บตัวเลข ให้ดาวน์โหลดรายงานก่อน</p>', em = S.session && S.session.user && S.session.user.email;
  confirmBox([{ title: 'เคลียร์ยอดทั้งหมด 30 วัน?', html: w + no }, { title: 'ใส่รหัสเพื่อเคลียร์ยอด', html: no, input: S.hasPin ? { label: 'รหัสเคลียร์ยอด', mode: 'numeric', empty: 'ใส่รหัสเคลียร์ยอดก่อน' } : { label: 'รหัสผ่านบัญชีผู้ดูแล', auto: 'current-password', empty: 'ใส่รหัสผ่านก่อน' }, ok: 'เคลียร์ยอดทั้งหมด', doing: 'กำลังเคลียร์…', danger: true }], async pw => {
    if (!S.hasPin) { const a = await sb.auth.signInWithPassword({ email: em, password: pw }); if (a.error) return 'รหัสผ่านไม่ถูกต้อง ลองใหม่อีกครั้ง'; }
    const r = await sb.rpc('wipe_recent', { p_days: 30, p_pin: S.hasPin ? pw : null }); if (r.error) return r.error.message || 'เคลียร์ยอดไม่สำเร็จ'; if (!r.data || r.data.ok === false) return (r.data && r.data.error) || 'เคลียร์ยอดไม่สำเร็จ';
    await reloadAll().catch(() => {}); toast('เคลียร์แล้ว ' + num(r.data.orders) + ' ออเดอร์ ' + num(r.data.expenses) + ' รายจ่าย ' + num(r.data.closings) + ' วันที่ปิดยอด', 'ok');
  });
}

on({
  'money-tab'(b) { S.money.tab = b.dataset.k; renderMoney(); },
  range(b) { S.money.range = b.dataset.k; renderMoney(); if (b.dataset.k === 'custom') $('#r-from').focus(); },
  'toggle-table'() { S.money.table = !S.money.table; $('#ch-main')._html = null; renderMoney(); },
  export() { exportCsv(); },
  pdf(b) { busyBtn(b, 'กำลังสร้าง PDF…', () => guarded('pdf', async () => { const m = await import('./report.js'); await m.saveReport(current()); toast('บันทึกรายงาน PDF แล้ว', 'ok'); })); },
  'exp-del'(b) { const e = S.expenses.find(x => x.id === b.dataset.id); if (e) confirmBox({ title: 'ลบรายจ่ายนี้?', html: '<p>' + esc(e.cat) + (e.note ? ' ' + esc(e.note) : '') + ' <b>' + baht(e.amount) + '</b> วันที่ ' + dayLabel(e.date) + '</p>', ok: 'ลบรายจ่าย', danger: true }, async () => { ok(await sb.from('expenses').delete().eq('id', e.id)); await loadExpenses(); toast('ลบรายจ่ายแล้ว', 'ok'); }); },
  'close-day'() { askClose(); }, 'close-undo'() { askUndo(); }, 'cl-pick'(b) { S.cdate = b.dataset.k; renderClosing(); $('#c-date').focus(); }, 'wipe-start'(b) { askWipe(b); },
  'demo-clear'() { confirmBox({ title: 'ล้างข้อมูลตัวอย่าง?', html: '<p>ลบเฉพาะออเดอร์และรายจ่ายที่เป็นตัวอย่าง ข้อมูลจริงไม่ถูกลบ</p>', ok: 'ล้างข้อมูลตัวอย่าง', danger: true }, async () => { ok(await sb.from('orders').delete().eq('demo', true)); ok(await sb.from('expenses').delete().eq('demo', true)); await reloadAll(); toast('ล้างข้อมูลตัวอย่างแล้ว', 'ok'); }); }
});
export function bindMoney() {
  $('#e-cat').innerHTML = CATS.map(c => '<option>' + esc(c) + '</option>').join(''); $('#e-date').value = today(); $('#e-date').max = today();
  $('#exp-form').addEventListener('submit', saveExpense); $('#c-cash').addEventListener('input', () => later('cash', renderClosing, 150));
  $('#c-date').addEventListener('change', () => { const v = $('#c-date').value; S.cdate = v && v <= today() ? v : today(); renderClosing(); });
  for (const k of ['from', 'to']) $('#r-' + k).addEventListener('change', () => { const v = $('#r-' + k).value; if (!v) return; S.money[k] = v > today() ? today() : v; renderMoney(); });
  $('.subtabs').addEventListener('keydown', ev => { if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return; const l = $$('.subtabs [role=tab]'), i = l.indexOf(document.activeElement), n = l[(i + (ev.key === 'ArrowRight' ? 1 : -1) + l.length) % l.length]; n.focus(); n.click(); });
}
