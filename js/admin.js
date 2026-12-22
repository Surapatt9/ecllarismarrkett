/* หลังบ้าน: โครงหน้า, เข้าสู่ระบบ, โหลดข้อมูล, ภาพรวม และจัดการออเดอร์
   ไฟล์นี้โหลดเฉพาะตอนเปิด #admin และข้อมูลทุกอย่างถูกคุมสิทธิ์ในฐานข้อมูล (RLS) อีกชั้น */
import { $, $$, esc, num, baht, bahtS, sum, q3, dayKey, parseDay, addDays, today, dayLabel, dayLong, hhmm, whenLabel, clock, mmss, ico, LS, later } from './util.js';
import { S, PAY, FADE_MS } from './state.js';
import { on, toast, guarded, busyBtn, errMsg, paint, openLayer, closeLayer, isOpen, confirmBox, soundOn, setSound, unlockSound, soundReady, chime } from './ui.js';
import { sb, ok, sched, mapOrder, tms, isLive, expLeft, canReceipt } from './data.js';
import { counted, payDay, summarize, rangeOf } from './calc.js';
import { durTxt, prepMs, receiptHtml, fullDT } from './receipt.js';
import { shopName, pic, itemName } from './shop.js';
import { renderMoney, bindMoney, loadPin, chart, ranks } from './books.js';
import { renderMenuAdmin, renderSettings, hidePinCard, bindSetup } from './setup.js';
import { bindCrop } from './crop.js';
import { ADMIN_HTML, ADMIN_LAYERS } from './adminview.js';

const TABS = { dash: 'ภาพรวม', orders: 'ออเดอร์', sum: 'รายรับรายจ่าย', menu: 'เมนู', set: 'ตั้งค่า' };
S.ord = { filter: 'active', mode: 'today', date: addDays(today(), -1), q: '', loading: false };
S.dashRange = '7'; S.cover = ''; S.seenFrom = ''; S.known = null; S.fade = {}; S.openId = null;

/* ================= โหลดข้อมูล ================= */
/** ดึงให้ครบทุกแถว ฐานข้อมูลส่งให้ครั้งละไม่เกิน 1,000 แถว */
export async function fetchAll(make) {
  const out = []; for (let i = 0; ; i += 1000) { const r = ok(await make().range(i, i + 999)); out.push(...r); if (r.length < 1000) return out; }
}
/** รวมแถวที่เพิ่งโหลดเข้ากับของเดิม แถวเดิมในช่วงเวลาที่โหลดใหม่แต่ไม่มีแล้วคือถูกลบ */
function merge(rows, covered = () => false) {
  const ids = new Set(rows.map(o => o.id));
  S.orders = S.orders.filter(o => !ids.has(o.id) && !covered(o)).concat(rows).sort((a, b) => b.createdAt - a.createdAt);
}
const between = async (a, b) => (await fetchAll(() => { const q = sb.from('orders').select('*').gte('created_at', new Date(a).toISOString()); return (b ? q.lt('created_at', new Date(b).toISOString()) : q).order('created_at', { ascending: false }); })).map(mapOrder);
/** รอบเต็ม: 1,000 ออเดอร์ล่าสุด ทุก 10 นาที · รอบย่อ: เฉพาะเมื่อวานกับวันนี้ ประหยัดเน็ตตอนเปิดหน้าทิ้งไว้ทั้งวัน */
let fullAt = 0;
export async function loadOrders(full) {
  if (!S.canAdmin) return;
  if (full || !S.gotOrders || Date.now() - fullAt > 600e3) {
    const rows = ok(await sb.from('orders').select('*').order('created_at', { ascending: false }).limit(1000)).map(mapOrder), all = rows.length < 1000, oldest = all ? 0 : rows[rows.length - 1].createdAt;
    merge(rows, o => o.createdAt >= oldest); S.cover = all ? '0000-00-00' : addDays(dayKey(oldest), 1); fullAt = Date.now(); announce(rows);
  } else { const a = parseDay(addDays(today(), -1)).getTime(), rows = await between(a); merge(rows, o => o.createdAt >= a); announce(rows); }
  S.gotOrders = true; S.slow = false; sched();
}
/** โหลดออเดอร์เก่าให้ครบก่อนคำนวณยอด ร้านที่มีเกิน 1,000 ออเดอร์จะได้ยอดไม่ขาด */
export async function ensureFrom(from) {
  if (!S.gotOrders || from >= S.cover) return true;
  if (S.busy.has('range') || Date.now() < (S.rangeRetry || 0)) return false;
  S.busy.add('range'); S.rangeBusy = !S.seenFrom || from < S.seenFrom; sched();
  try {
    const a = parseDay(from).getTime(), b = parseDay(S.cover).getTime(), iso = new Date(a).toISOString(), older = await between(a, b);
    merge(older, o => o.createdAt >= a && o.createdAt < b);
    /* สั่งก่อนช่วงนี้แต่จ่ายเงินในช่วงนี้ */
    merge((await fetchAll(() => sb.from('orders').select('*').gte('paid_at', iso).lt('created_at', iso).order('created_at', { ascending: false }))).map(mapOrder));
    S.cover = from; S.seenFrom = !S.seenFrom || from < S.seenFrom ? from : S.seenFrom;
  } catch (e) { S.rangeRetry = Date.now() + 30000; toast('โหลดออเดอร์เก่าไม่ครบ ยอดของช่วงนี้อาจยังไม่ครบ ระบบจะลองใหม่ให้', 'err'); } finally { S.busy.delete('range'); S.rangeBusy = false; sched(); }
  return true;
}
async function loadDay(k) {
  S.ord.loading = true; renderOrders();
  try { const a = parseDay(k).getTime(), b = parseDay(addDays(k, 1)).getTime(); merge(await between(a, b), o => o.createdAt >= a && o.createdAt < b); } catch (e) { toast('โหลดออเดอร์ย้อนหลังไม่สำเร็จ ลองเลือกวันอีกครั้ง', 'err'); }
  S.ord.loading = false; if (S.tab === 'orders') renderOrders();
}
const mapExp = r => ({ id: r.id, date: r.date, cat: r.cat, amount: num(r.amount), note: r.note || '', createdAt: tms(r.created_at), demo: !!r.demo });
export async function loadExpenses() { if (!S.canAdmin) return; S.expenses = (await fetchAll(() => sb.from('expenses').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }))).map(mapExp); S.gotExpenses = true; sched(); }
const mapClosing = r => ({ date: r.biz_date, income: num(r.income), cnt: num(r.income_counter), qr: num(r.income_qr), expense: num(r.expense), net: num(r.net), paidN: num(r.orders_paid), open: num(r.orders_open), cash: r.cash_counted == null ? null : num(r.cash_counted), note: r.note || '', by: r.closed_by_email || '', closedAt: tms(r.closed_at) });
export async function loadClosings() { if (!S.canAdmin) return; S.closings = ok(await sb.from('day_closings').select('*').order('biz_date', { ascending: false }).limit(60)).map(mapClosing); sched(); }
export async function reloadAll() { S.orders = []; S.seenFrom = ''; await Promise.all([loadOrders(true), loadExpenses(), loadClosings()]); }

/* ================= แจ้งเตือนออเดอร์ใหม่ ================= */
function announce(rows) {
  const now = new Map(rows.map(o => [o.id, o.payClaimed && !o.paid]));
  if (S.known) {
    const fresh = rows.filter(o => !S.known.has(o.id) && o.status === 'new' && Date.now() - o.createdAt < 15 * 60e3), claim = rows.filter(o => now.get(o.id) && S.known.has(o.id) && !S.known.get(o.id));
    const say = (o, t) => toast(t + ' คิว ' + q3(o.no) + (o.name ? ' ' + o.name : '') + ' ' + baht(o.total), 'ok', { label: 'เปิดดู', run: () => openOrder(o.id) });
    if (fresh.length) { if (soundOn()) chime(); if (fresh.length === 1) say(fresh[0], 'ออเดอร์ใหม่'); else toast('มีออเดอร์ใหม่ ' + fresh.length + ' ออเดอร์', 'ok', { label: 'เปิดดู', run: () => { location.hash = '#admin/orders'; } }); }
    else if (claim.length) { if (soundOn()) chime([[659.3, 0], [880, .14]]); say(claim[0], 'ลูกค้าแจ้งโอนแล้ว'); }
  }
  S.known = new Map([...(S.known || []), ...now]);
}
function paintSound() {
  const b = $('#snd'), o = soundOn(), r = soundReady(); b.setAttribute('aria-pressed', String(o));
  paint(b, ico(o ? 'bell' : 'belloff') + '<span>' + (o ? (r ? 'เสียงเปิด' : 'แตะเปิดเสียง') : 'เสียงปิด') + '</span>');
}

/* ================= เข้าสู่ระบบและสิทธิ์ ================= */
let ch = null;
function subscribe() {
  if (ch) return;
  ch = sb.channel('sando-admin')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => later('ord', () => loadOrders().catch(() => {})))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, () => later('exp', () => loadExpenses().catch(() => {}))).subscribe();
}
function unsubscribe() { if (ch) { sb.removeChannel(ch); ch = null; } }
async function refreshRole() {
  const s = await sb.auth.getSession(); S.session = (s.data && s.data.session) || null;
  if (S.session) { const r = await sb.rpc('is_admin'); S.canAdmin = r.error ? null : !!r.data; if (r.error) { S.slow = true; sched(); setTimeout(refreshRole, 5000); return; } } else S.canAdmin = false;
  if (S.canAdmin) { loadPin().catch(() => {}); try { await reloadAll(); S.slow = false; } catch (e) { S.slow = true; } subscribe(); }
  else { S.orders = []; S.expenses = []; S.closings = []; S.known = null; S.gotOrders = S.gotExpenses = false; unsubscribe(); }
  sched();
}
async function login(ev) {
  ev.preventDefault(); const e = $('#l-err'), em = $('#l-email').value.trim(), pw = $('#l-pass').value; e.hidden = true;
  if (!em || !pw) { e.textContent = 'ใส่อีเมลและรหัสผ่านให้ครบ'; e.hidden = false; $(em ? '#l-pass' : '#l-email').focus(); return; }
  unlockSound();
  await busyBtn($('#l-btn'), 'กำลังเข้าสู่ระบบ…', async () => {
    let r; try { r = await sb.auth.signInWithPassword({ email: em, password: pw }); } catch (x) { r = { error: x }; }
    if (r.error) { e.textContent = /invalid/i.test(r.error.message || '') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง' : errMsg(r.error); e.hidden = false; $('#l-pass').select(); return; }
    $('#l-pass').value = ''; await refreshRole();
  });
}

/* ================= โครงหน้าหลังบ้าน ================= */
export function tabFromHash() { const t = location.hash.split('/')[1]; return TABS[t] ? t : null; }
export function show() {
  const t = tabFromHash() || (TABS[LS.get('ks_tab')] ? LS.get('ks_tab') : 'dash');
  if (t !== S.tab || !S.shown) { S.tab = t; S.shown = true; LS.set('ks_tab', t); if (t !== 'set') hidePinCard(); scrollTo(0, 0); }
  renderAdmin();
}
export function renderAdmin() {
  const inOk = !!S.canAdmin; $('#ad-wait').hidden = S.canAdmin !== null || S.dbState === 'none';
  $('#ad-login').hidden = S.canAdmin !== false && S.dbState !== 'none'; $('#ad-app').hidden = !inOk;
  $('#login-form').hidden = !!S.session; $('#not-admin').hidden = !S.session;
  $$('[data-shop-name]').forEach(e => { e.textContent = shopName(); });
  const act = S.orders.filter(o => !o.clearedAt && isLive(o)), todo = S.orders.filter(o => !o.clearedAt && o.status === 'new').length;
  document.title = (inOk && todo ? '(' + todo + ') ' : '') + (inOk ? TABS[S.tab] : 'เข้าสู่ระบบ') + ' · ' + shopName();
  if (!inOk) return;
  $$('.side [data-tab]').forEach(a => { if (a.dataset.tab === S.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('#n-orders').textContent = act.length; $('#n-orders').hidden = !act.length;
  $('#ad-title').textContent = TABS[S.tab]; $('#ad-date').textContent = dayLong(today()); paintSound();
  Object.keys(TABS).forEach(k => { $('#p-' + k).hidden = k !== S.tab; });
  ({ dash: renderDash, orders: renderOrders, sum: renderMoney, menu: renderMenuAdmin, set: renderSettings })[S.tab]();
  if (isOpen('od-layer')) renderDetail();
}

/* ================= ภาพรวม ================= */
function renderDash() {
  const t = today(), y = addDays(t, -1), O = S.orders, live = O.filter(o => !o.clearedAt);
  const T = summarize(O, S.expenses, t, t), ySales = sum(O.filter(o => counted(o) && payDay(o) === y), o => o.total), mine = O.filter(o => dayKey(o.createdAt) === t);
  const diff = Math.round((T.income - ySales) * 100) / 100, wait = live.filter(o => isLive(o) && !o.paid), waitT = sum(wait, o => o.total);
  $('#d-sales').textContent = S.gotOrders ? baht(T.income) : '–';
  $('#d-cmp').textContent = !S.gotOrders ? 'กำลังโหลดยอดขาย…' : !ySales && !T.income ? 'วันนี้ยังไม่มียอดขาย' : !ySales ? 'เมื่อวานไม่มียอดขาย' : diff === 0 ? 'เท่ากับเมื่อวาน' : (diff > 0 ? 'มากกว่า' : 'น้อยกว่า') + 'เมื่อวาน ' + baht(Math.abs(diff)) + ' (เมื่อวาน ' + baht(ySales) + ')';
  paint($('#d-pay'), '<div><dt>ชำระที่ร้าน</dt><dd>' + baht(T.pay.counter) + '</dd></div><div><dt>สแกน QR</dt><dd>' + baht(T.pay.qr) + '</dd></div><div><dt>รอรับเงิน</dt><dd>' + baht(waitT) + '<small>' + wait.length + ' ออเดอร์</small></dd></div>');
  if (!S.gotOrders) paint($('#d-hours'), '<div class="sk sk-chart"></div>'); else if (T.income) chart($('#d-hours'), T.chart, 168); else paint($('#d-hours'), '<p class="empty sm">รับเงินออเดอร์แรกของวันแล้ว กราฟรายชั่วโมงจะขึ้นที่นี่</p>');
  const n = f => live.filter(f).length, done = mine.filter(o => o.status === 'done').length, can = mine.filter(o => o.status === 'cancelled').length;
  $('#d-n').textContent = mine.length;
  paint($('#d-flow'), [['new', 'wait', 'ออเดอร์รอดำเนินการ', n(o => o.status === 'new'), 'coin'], ['making', 'making', 'กำลังทำ', n(o => o.status === 'making'), 'chef'], ['ready', 'go', 'ทำเสร็จ รอลูกค้ารับ', n(o => o.status === 'ready'), 'ring'], ['done', 'done', 'เสร็จสิ้นวันนี้', done, 'hand'], ['cancelled', 'x', 'ยกเลิกวันนี้', can, 'no']]
    .map(r => '<li><button type="button" class="flow-b t-' + r[1] + '" data-act="dash-go" data-k="' + r[0] + '"><span class="ic">' + ico(r[4]) + '</span><span class="flow-t">' + r[2] + '</span><b>' + r[3] + '</b>' + ico('right', 'sm') + '</button></li>').join(''));
  /* เงินสะสม */
  const [a, b] = rangeOf(S.dashRange, {}, O, S.expenses, Date.now()); if (S.dashRange === 'all') ensureFrom('2000-01-01'); else ensureFrom(a);
  const R = summarize(O, S.expenses, a, b);
  paint($('#d-range'), [['7', '7 วัน'], ['30', '30 วัน'], ['all', 'ทั้งหมด']].map(r => '<button type="button" class="chip" data-act="dash-range" data-k="' + r[0] + '" aria-pressed="' + (S.dashRange === r[0]) + '">' + r[1] + '</button>').join(''));
  paint($('#d-eq'), equation(S.gotOrders && S.gotExpenses && !S.rangeBusy ? R : null)); $('#d-ch-t').textContent = R.chart.title;
  if (!S.gotOrders || S.rangeBusy) paint($('#d-chart'), '<div class="sk sk-chart"></div>'); else if (R.income || R.expense) chart($('#d-chart'), R.chart, 220); else paint($('#d-chart'), '<p class="empty">ยังไม่มีรายรับหรือรายจ่ายในช่วงนี้</p>');
  paint($('#d-items'), ranks(R.byItem.slice(0, 5), '--c-inc', r => r.qty + ' ชิ้น', 'ยังไม่มียอดขายในช่วงนี้'));
  paint($('#d-more'), '<div><dt>ออเดอร์ที่รับเงิน</dt><dd>' + R.paidCount + '</dd></div><div><dt>เฉลี่ยต่อออเดอร์</dt><dd>' + (R.paidCount ? baht(R.avg) : '–') + '</dd></div><div><dt>เวลาทำเฉลี่ย</dt><dd>' + (R.prep.n ? durTxt(R.prep.avg) : '–') + '</dd></div>');
  const last = O.slice().sort((p, q) => q.createdAt - p.createdAt).slice(0, 6);
  paint($('#d-last'), last.length ? last.map(o => { const p = PH[phaseOf(o)]; return '<li><button type="button" class="mini-o" data-act="o-open" data-id="' + esc(o.id) + '"><b class="mini-q">' + q3(o.no) + '</b><span class="mini-n">' + esc(o.name || '-') + '<small>' + whenLabel(o.createdAt) + '</small></span><span class="mini-i">' + o.items.map(i => esc(i.name) + ' × ' + i.qty).join(', ') + '</span><span class="pill t-' + p.tone + '">' + ico(p.ic) + p.s + '</span><b>' + baht(o.total) + '</b></button></li>'; }).join('') : '<li class="empty sm">' + (S.gotOrders ? 'ยังไม่มีออเดอร์ ออเดอร์จากหน้าร้านจะขึ้นที่นี่ทันที' : 'กำลังโหลด…') + '</li>');
}
/** รายรับ − รายจ่าย = กำไรสุทธิ อ่านเป็นประโยคเดียวเหมือนสมุดบัญชี */
export function equation(R) {
  if (!R) return ['รายรับรวม', 'รายจ่ายรวม', 'กำไรสุทธิ'].map((t, i) => '<div class="eq-i' + (i ? ' op' : '') + '" data-op="' + (i > 1 ? '=' : '−') + '"><dt>' + t + '</dt><dd>–</dd></div>').join('');
  return '<div class="eq-i"><dt>รายรับรวม</dt><dd>' + baht(R.income) + '</dd></div><div class="eq-i op" data-op="−"><dt>รายจ่ายรวม</dt><dd>' + baht(R.expense) + '</dd></div><div class="eq-i op res' + (R.net < 0 ? ' neg' : '') + '" data-op="="><dt>' + (R.net < 0 ? 'ขาดทุนสุทธิ' : 'กำไรสุทธิ') + '</dt><dd>' + bahtS(R.net) + '</dd></div>';
}

/* ================= ออเดอร์ ================= */
/* สีตามที่ร้านกำหนด: รอชำระ=เหลือง ชำระแล้ว=เขียว กำลังทำ=น้ำเงิน ทำสำเร็จ=เขียว */
export const PH = {
  wait: { t: 'รอชำระเงิน', s: 'รอชำระ', ic: 'coin', tone: 'wait' }, go: { t: 'ชำระแล้ว พร้อมทำ', s: 'พร้อมทำ', ic: 'ok', tone: 'go' }, making: { t: 'กำลังทำ', s: 'กำลังทำ', ic: 'chef', tone: 'making' },
  ready: { t: 'ทำสำเร็จแล้ว', s: 'รอรับ', ic: 'ring', tone: 'go' }, done: { t: 'ถึงมือลูกค้าแล้ว', s: 'เสร็จสิ้น', ic: 'hand', tone: 'done' }, x: { t: 'ยกเลิกแล้ว', s: 'ยกเลิก', ic: 'no', tone: 'x' }
};
export function phaseOf(o) { return o.status === 'cancelled' ? 'x' : o.status === 'done' ? 'done' : !o.paid ? 'wait' : o.status === 'ready' ? 'ready' : o.status === 'making' ? 'making' : 'go'; }
const claimed = o => !o.paid && o.payClaimed && o.status !== 'cancelled';
const fading = o => o.status === 'done' && num(S.fade[o.id]) > Date.now();
function phaseSub(o, ph) {
  if (ph === 'wait') return claimed(o) ? 'ลูกค้าแจ้งโอนแล้ว ตรวจยอดก่อนกดยืนยัน' : o.status === 'making' ? 'กำลังทำอยู่ แต่ยังไม่ได้รับเงิน' : o.status === 'ready' ? 'ทำเสร็จแล้ว รอรับเงินและส่งมอบ' : 'รับเงินก่อน ค่อยเริ่มทำ';
  return { go: 'ลงมือทำได้เลย', making: 'กดเมื่อทำเสร็จ', ready: 'เรียกคิว ' + q3(o.no) + ' มารับของ', done: fading(o) ? 'ส่งมอบแล้ว กำลังเก็บออกจากคิว' : 'ส่งมอบแล้ว', x: 'ไม่ต้องทำ' }[ph];
}
function timing(o) {
  if (o.status === 'new') return 'รอ ' + clock(o.createdAt);
  if (o.status === 'making' && o.startedAt) return 'ทำมา ' + clock(o.startedAt);
  if (o.status === 'ready' && o.readyAt) return 'รอรับ ' + clock(o.readyAt);
  const p = prepMs(o); return o.status === 'done' && p ? 'ทำ ' + durTxt(p) : '';
}
function mainBtn(o, ph) {
  const b = (cls, act, ic, t) => '<button type="button" class="btn big ' + cls + '" data-act="' + act + '" data-id="' + esc(o.id) + '">' + ico(ic) + t + '</button>';
  if (ph === 'wait') return b('b-wait', 'o-paid', 'coin', claimed(o) ? 'ยืนยันว่าเงินเข้าแล้ว' : 'ได้รับเงินแล้ว');
  if (ph === 'go') return b('b-go', 'o-next', 'play', 'เริ่มทำ');
  if (ph === 'making') return b('b-making', 'o-next', 'box', 'ทำสำเร็จแล้ว');
  if (ph === 'ready') return b('b-hand', 'o-next', 'hand', 'ลูกค้ารับของแล้ว');
  return '';
}
function orderCard(o, dated) {
  const id = esc(o.id), ph = phaseOf(o), P = PH[ph], fd = fading(o), w = timing(o);
  let extra = '';
  if (isLive(o) && !o.paid && o.pay === 'qr' && !claimed(o)) extra = expLeft(o) > 0 ? '<span class="pill t-making">QR เหลือ ' + mmss(expLeft(o)) + '</span>' : '<span class="pill t-x">QR หมดเวลา</span>';
  const side = claimed(o) ? '<button type="button" class="btn sm" data-act="o-noclaim" data-id="' + id + '">เงินยังไม่เข้า</button>' : ph === 'wait' ? (o.status === 'new' ? '<button type="button" class="btn sm" data-act="o-next" data-id="' + id + '">ทำก่อน จ่ายทีหลัง</button>' : '<button type="button" class="btn sm" data-act="' + (o.status === 'ready' ? 'o-payhand' : 'o-next') + '" data-id="' + id + '">' + (o.status === 'making' ? 'ทำสำเร็จแล้ว' : 'รับเงินและส่งมอบ') + '</button>') : '';
  return '<article class="oc t-' + P.tone + (claimed(o) ? ' claim' : '') + '" data-oid="' + id + '"><header class="oc-h"><span class="ic">' + ico(P.ic) + '</span><div class="oc-st"><b>' + P.t + '</b><small>' + phaseSub(o, ph) + '</small></div><span class="oc-q">' + q3(o.no) + '</span></header>' +
    '<div class="oc-b"><p class="oc-who"><b>' + esc(o.name || '-') + '</b>' + (o.round > 1 ? '<span class="pill">รอบ ' + o.round + '</span>' : '') + (o.demo ? '<span class="pill">ตัวอย่าง</span>' : '') + '<span class="oc-time">' + (dated || !w ? whenLabel(o.createdAt) : w) + '</span></p>' +
    '<ul class="oc-items">' + o.items.map(i => { const m = S.menu.find(x => x.id === i.id); return '<li><b>' + i.qty + '</b><span class="it">' + (m ? pic(m, '40px') : '') + '</span><span>' + esc(i.name) + '</span></li>'; }).join('') + '</ul>' +
    (o.remark ? '<p class="oc-note">' + ico('note') + '<span>' + esc(o.remark) + '</span></p>' : '') +
    '<p class="oc-pay"><b>' + baht(o.total) + '</b><span>' + (PAY[o.pay] || PAY.counter) + '</span>' + extra + '</p>' +
    (fd ? '<div class="oc-fade"><span role="timer">เก็บออกจากคิวใน 5 วินาที</span><button type="button" class="btn sm" data-act="o-back" data-id="' + id + '">' + ico('undo') + 'เลิกทำ</button><i style="animation-delay:-' + Math.max(0, FADE_MS - (S.fade[o.id] - Date.now())) + 'ms"></i></div>' : mainBtn(o, ph)) +
    (fd ? '' : '<div class="oc-more">' + side + '<button type="button" class="btn sm txt" data-act="o-open" data-id="' + id + '">รายละเอียด</button></div>') + '</div></article>';
}
function baseOrders() {
  const t = today();
  return S.ord.mode === 'past' ? S.orders.filter(o => dayKey(o.createdAt) === S.ord.date) : S.orders.filter(o => !o.clearedAt && (isLive(o) || dayKey(o.createdAt) === t));
}
const clearable = () => S.orders.filter(o => !o.clearedAt && !isLive(o) && !fading(o));
const hit = (o, q) => (q3(o.no) + ' ' + o.no + ' ' + o.name + ' ' + o.remark + ' ' + o.items.map(i => i.name + ' ' + itemName(i)).join(' ')).toLowerCase().indexOf(q) >= 0;
export function renderOrders() {
  const st = S.ord, past = st.mode === 'past', q = st.q.trim().toLowerCase().replace(/^#/, ''), base = baseOrders(), act = base.filter(isLive);
  $('#om-today').setAttribute('aria-pressed', String(!past)); $('#om-past').setAttribute('aria-pressed', String(past)); $('#h-date').hidden = !past; $('#h-date').max = today(); if ($('#h-date').value !== st.date) $('#h-date').value = st.date;
  const co = $('#clr-open'), nc = clearable().length; co.hidden = past || !!q; co.disabled = !nc; paint(co, ico('box') + '<span>' + (nc ? 'เคลียร์ออเดอร์<span class="xs">ที่เสร็จ</span> (' + nc + ')' : 'ไม่มีออเดอร์ให้เคลียร์') + '</span>');
  const c = k => base.filter(o => o.status === k).length, list0 = [['active', 'ต้องทำ', act.length, ''], ['new', 'รอรับออเดอร์', c('new'), 'wait'], ['making', 'กำลังทำ', c('making'), 'making'], ['ready', 'รอลูกค้ารับ', c('ready'), 'go'], ['done', 'เสร็จสิ้น', c('done'), 'done'], ['cancelled', 'ยกเลิก', c('cancelled'), 'x'], ['all', 'ทั้งหมด', base.length, '']];
  let f = st.filter; $('#ord-chips').hidden = !!q;
  paint($('#ord-chips'), list0.map(r => '<button type="button" class="chip' + (r[3] ? ' dot t-' + r[3] : '') + '" data-act="ord-filter" data-k="' + r[0] + '" aria-pressed="' + (f === r[0]) + '">' + r[1] + '<span class="n">' + r[2] + '</span></button>').join(''));
  const paid = base.filter(counted), info = $('#ord-info');
  info.textContent = q ? '' : past ? (st.loading ? 'กำลังโหลด…' : dayLabel(st.date) + ' มี ' + base.length + ' ออเดอร์ รับเงินแล้ว ' + paid.length + ' ออเดอร์ รวม ' + baht(sum(paid, o => o.total))) : ''; info.hidden = !info.textContent;
  const box = $('#ord-list'); let html, board = false;
  if (!S.gotOrders) html = '<div class="oc sk sk-order"></div>'.repeat(3);
  else if (q) {
    const r = S.orders.filter(o => hit(o, q)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
    html = '<p class="ord-info wide" role="status">พบ ' + r.length + ' ออเดอร์ที่ตรงกับ “' + esc(st.q.trim()) + '” จากทุกวันที่โหลดไว้</p>' + (r.length ? r.map(o => orderCard(o, true)).join('') : '<div class="empty wide"><p>ไม่พบออเดอร์นี้ ลองค้นด้วยเลขคิว ชื่อลูกค้า หรือชื่อเมนู</p><button type="button" class="btn" data-act="ord-clearq">ล้างคำค้นหา</button></div>');
  } else if (f === 'active' && !past) {
    /* กระดานงาน: คนทำแซนวิชดูคอลัมน์ "พร้อมทำ" แล้วลงมือได้เลย */
    const by = { go: [], making: [], ready: [], wait: [] };
    S.orders.filter(o => !o.clearedAt && (isLive(o) || fading(o))).sort((a, b) => (claimed(b) ? 1 : 0) - (claimed(a) ? 1 : 0) || a.createdAt - b.createdAt).forEach(o => { const p = phaseOf(o); (by[p] || by.ready).push(o); });
    const G = [['go', 'พร้อมทำ', 'ชำระแล้ว ลงมือได้เลย'], ['making', 'กำลังทำ', 'กดปุ่มเมื่อทำสำเร็จ'], ['ready', 'รอลูกค้ารับ', 'เรียกคิวให้มารับของ'], ['wait', 'รอรับเงิน', 'รับเงินก่อนเริ่มทำ']], any = G.some(g => by[g[0]].length); board = any;
    html = any ? G.map(g => '<section class="col t-' + PH[g[0]].tone + (by[g[0]].length ? '' : ' none') + '" aria-label="' + g[1] + '"><h2><span class="ic">' + ico(PH[g[0]].ic) + '</span>' + g[1] + '<b class="n">' + by[g[0]].length + '</b><small>' + g[2] + '</small></h2><div class="col-l">' + (by[g[0]].map(o => orderCard(o)).join('') || '<p class="col-0">ไม่มีออเดอร์</p>') + '</div></section>').join('') : '<div class="empty wide"><p>ยังไม่มีออเดอร์ที่ต้องทำ ออเดอร์จากหน้าร้านจะขึ้นที่นี่ทันที' + (soundOn() ? ' พร้อมเสียงเตือน' : '') + '</p></div>';
  } else {
    const r = (f === 'active' ? act : f === 'all' ? base : base.filter(o => o.status === f)).slice().sort((a, b) => (isLive(a) && isLive(b) ? a.createdAt - b.createdAt : b.createdAt - a.createdAt)).slice(0, 200);
    html = r.length ? r.map(o => orderCard(o, past)).join('') : '<div class="empty wide"><p>' + (st.loading ? 'กำลังโหลดออเดอร์…' : past ? 'วันนี้ไม่มีออเดอร์ในหมวดนี้' : 'ไม่มีออเดอร์ในหมวดนี้') + '</p></div>';
  }
  box.className = board ? 'board' : 'ord-grid'; paint(box, html);
}

/* ---------- รายละเอียดออเดอร์ ---------- */
export function openOrder(id) { S.openId = id; if (!S.orders.some(o => o.id === id)) return; renderDetail(true); openLayer('od-layer', { focus: '#od-close', onClose: () => { S.openId = null; } }); }
function renderDetail(first) {
  const o = S.orders.find(x => x.id === S.openId); if (!o) { if (isOpen('od-layer')) closeLayer('od-layer'); return; }
  const id = esc(o.id), ph = phaseOf(o), P = PH[ph], row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  $('#od-title').textContent = 'ออเดอร์คิว ' + q3(o.no) + (o.round > 1 ? ' รอบ ' + o.round : '');
  const steps = [['สั่งเมื่อ', o.createdAt, 'orders'], ['รับเงิน', o.paidAt, 'coin'], ['เริ่มทำ', o.startedAt, 'chef'], ['ทำสำเร็จ', o.readyAt, 'ring'], o.status === 'cancelled' ? ['ยกเลิก', o.cancelledAt, 'no'] : ['ส่งมอบ', o.doneAt, 'hand']];
  const prev = { making: 'รอทำ', ready: 'กำลังทำ', done: 'รอลูกค้ารับ' }[o.status], pm = prepMs(o);
  const html = '<div class="dt-st t-' + P.tone + '"><span class="ic">' + ico(P.ic) + '</span><div><b>' + P.t + '</b><small>' + phaseSub(o, ph) + '</small></div></div>' +
    '<ol class="tline">' + steps.map(s => '<li class="' + (s[1] ? 'on' : '') + '"><span class="ic">' + ico(s[1] ? (s[2] === 'no' ? 'no' : 'check') : s[2]) + '</span><span>' + s[0] + '</span><b>' + (s[1] ? hhmm(s[1]) : '–') + '</b></li>').join('') + '</ol>' +
    '<h3>รายการ</h3><ul class="od-items">' + o.items.map(i => { const m = S.menu.find(x => x.id === i.id); return '<li><span class="ln-i">' + (m ? pic(m, '56px') : '') + '</span><span class="od-in">' + esc(i.name) + '<small>' + baht(i.price) + ' × ' + i.qty + '</small></span><b>' + baht(i.price * i.qty) + '</b></li>'; }).join('') + '</ul>' +
    (o.remark ? '<p class="oc-note">' + ico('note') + '<span>' + esc(o.remark) + '</span></p>' : '') +
    '<dl class="kv">' + '<div class="tot"><dt>ยอดรวม</dt><dd>' + baht(o.total) + '</dd></div>' + row('ลูกค้า', esc(o.name || '-')) + row('วิธีชำระเงิน', PAY[o.pay] || PAY.counter) +
    row('สถานะการชำระ', o.paid ? '<span class="ps ok">รับเงินแล้ว ' + fullDT(o.paidAt) + '</span>' : claimed(o) ? '<span class="ps no">ลูกค้าแจ้งโอนเมื่อ ' + hhmm(o.claimedAt) + ' รอตรวจยอด</span>' : '<span class="ps no">ยังไม่ได้รับเงิน</span>') + (pm ? row('เวลาทำ', durTxt(pm)) : '') + '</dl>' +
    '<div class="dt-act">' + mainBtn(o, ph) + '<div class="dt-more">' +
    (claimed(o) ? '<button type="button" class="btn" data-act="o-noclaim" data-id="' + id + '">เงินยังไม่เข้า</button>' : '') + (o.status === 'new' && !o.paid ? '<button type="button" class="btn" data-act="o-next" data-id="' + id + '">ทำก่อน จ่ายทีหลัง</button>' : '') +
    (prev ? '<button type="button" class="btn" data-act="o-back" data-id="' + id + '">' + ico('undo') + 'ย้อนเป็น “' + prev + '”</button>' : '') + (canReceipt(o) ? '<button type="button" class="btn" data-act="rc-open" data-id="' + id + '">' + ico('rcpt') + 'ใบเสร็จ</button>' : '') +
    (o.paid && o.status !== 'cancelled' ? '<button type="button" class="btn" data-act="o-unpaid" data-id="' + id + '">' + ico('undo') + 'ยังไม่ได้รับเงิน</button>' : '') + (o.status === 'cancelled' ? '<button type="button" class="btn" data-act="o-revive" data-id="' + id + '">' + ico('undo') + 'กู้คืนออเดอร์</button>' : '') +
    (isLive(o) ? '<button type="button" class="btn danger" data-act="o-cancel" data-id="' + id + '">' + ico('no') + 'ยกเลิกออเดอร์</button>' : '') + '</div></div>';
  if (first) $('#od-body')._html = null; paint($('#od-body'), html);
}
/** บันทึกเฉพาะช่องที่เปลี่ยน เวลาเริ่ม/เสร็จ/ส่งมอบ ฐานข้อมูลลงให้เอง */
async function patch(id, row, msg, action) {
  const done = await guarded('o:' + id, async () => { ok(await sb.from('orders').update(row).eq('id', id)); merge(ok(await sb.from('orders').select('*').eq('id', id)).map(mapOrder)); sched(); later('ord', () => loadOrders().catch(() => {}), 900); });
  if (done && msg) toast(msg, 'ok', action); return done;
}
const find = b => S.orders.find(o => o.id === b.dataset.id);
const NEXT = { new: 'making', making: 'ready', ready: 'done' }, PREV = { making: ['new', 'started_at'], ready: ['making', 'ready_at'], done: ['ready', 'done_at'] };
function press(b, on_) { b.disabled = on_; if (on_) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); }
async function advance(b, o, row) {
  const to = row.status; press(b, true);
  if (to === 'done') { const until = Date.now() + FADE_MS; S.fade[o.id] = until; setTimeout(() => { if (S.fade[o.id] === until) { delete S.fade[o.id]; if (S.route === 'admin') sched(); } }, FADE_MS + 60); }
  const r = await patch(o.id, row); if (!r && to === 'done') delete S.fade[o.id]; press(b, false);
}
on({
  logout() { confirmBox({ title: 'ออกจากระบบ?', html: '<p>ครั้งหน้าต้องใส่อีเมลและรหัสผ่านใหม่</p>', ok: 'ออกจากระบบ' }, async () => { await sb.auth.signOut(); await refreshRole(); toast('ออกจากระบบแล้ว', 'ok'); }); },
  snd() { const need = soundOn() && !soundReady(); unlockSound(); if (!need) setSound(!soundOn()); sched(); setTimeout(() => { if (soundOn()) chime(); paintSound(); }, 60); },
  'pw-eye'(b) { const i = $('#l-pass'), s = i.type === 'password'; i.type = s ? 'text' : 'password'; b.innerHTML = ico(s ? 'eyeoff' : 'eye'); b.setAttribute('aria-label', s ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'); },
  'dash-range'(b) { S.dashRange = b.dataset.k; renderDash(); },
  'dash-go'(b) { S.ord.mode = 'today'; S.ord.q = ''; $('#ord-q').value = ''; S.ord.filter = b.dataset.k; location.hash = '#admin/orders'; },
  'ord-filter'(b) { S.ord.filter = b.dataset.k; renderOrders(); },
  'ord-mode'(b) { S.ord.mode = b.dataset.k; S.ord.filter = b.dataset.k === 'past' ? 'all' : 'active'; if (b.dataset.k === 'past') loadDay(S.ord.date); else renderOrders(); },
  'ord-clearq'() { S.ord.q = ''; $('#ord-q').value = ''; renderOrders(); $('#ord-q').focus(); },
  'o-open'(b) { openOrder(b.dataset.id); },
  'o-paid'(b) { const o = find(b); if (o) { press(b, true); patch(o.id, { paid: true }, 'รับเงินคิว ' + q3(o.no) + ' แล้ว ' + baht(o.total)).then(() => press(b, false)); } },
  'o-noclaim'(b) { const o = find(b); if (o) { press(b, true); patch(o.id, { pay_claimed: false }, 'แจ้งคิว ' + q3(o.no) + ' แล้วว่ายอดยังไม่เข้า').then(() => press(b, false)); } },
  'o-next'(b) { const o = find(b); if (o && NEXT[o.status]) advance(b, o, { status: NEXT[o.status] }); },
  'o-payhand'(b) { const o = find(b); if (o) advance(b, o, { status: 'done', paid: true }); },
  'o-back'(b) { const o = find(b), p = o && PREV[o.status]; if (!p) return; delete S.fade[o.id]; press(b, true); patch(o.id, { status: p[0], [p[1]]: null }, 'ย้อนสถานะคิว ' + q3(o.no) + ' แล้ว').then(() => press(b, false)); },
  'o-unpaid'(b) { const o = find(b); if (o) confirmBox({ title: 'เปลี่ยนเป็นยังไม่ได้รับเงิน?', html: '<p>ยอด <b>' + baht(o.total) + '</b> ของคิว ' + q3(o.no) + ' จะถูกหักออกจากรายรับ และใบเสร็จของลูกค้าจะหายไป</p>', ok: 'เปลี่ยนเป็นยังไม่รับเงิน', danger: true }, async () => { await patch(o.id, { paid: false, pay_claimed: false }, 'แก้เป็นยังไม่ได้รับเงินแล้ว'); }); },
  'o-cancel'(b) { const o = find(b); if (o) confirmBox({ title: 'ยกเลิกออเดอร์คิว ' + q3(o.no) + '?', html: '<p>' + esc(o.name || 'ลูกค้า') + ' ' + o.items.map(i => esc(i.name) + ' × ' + i.qty).join(', ') + ' รวม <b>' + baht(o.total) + '</b></p>' + (o.paid ? '<p class="note warn">ออเดอร์นี้รับเงินแล้ว ต้องคืนเงินลูกค้า ' + baht(o.total) + ' และยอดจะถูกหักออกจากรายรับ</p>' : ''), ok: 'ยกเลิกออเดอร์', no: 'ไม่ยกเลิก', danger: true }, async () => { await patch(o.id, { status: 'cancelled' }, 'ยกเลิกคิว ' + q3(o.no) + ' แล้ว'); }); },
  'o-revive'(b) { const o = find(b); if (o) confirmBox({ title: 'กู้คืนออเดอร์คิว ' + q3(o.no) + '?', html: '<p>ออเดอร์จะกลับไปรอทำใหม่อีกครั้ง</p>', ok: 'กู้คืนออเดอร์' }, async () => { await patch(o.id, { status: 'new', cancelled_at: null, started_at: null, ready_at: null, cleared_at: null }, 'กู้คืนคิว ' + q3(o.no) + ' แล้ว'); }); },
  'rc-open'(b) { const o = find(b); if (!canReceipt(o)) return; $('#rc-body').innerHTML = receiptHtml(o); $('#rc-save').dataset.id = o.id; openLayer('rc-layer', { focus: '#rc-close' }); },
  'clr-open'() {
    const c = clearable(), done = c.filter(o => o.status === 'done'), un = done.filter(o => !o.paid).length, act = S.orders.filter(o => !o.clearedAt && isLive(o)).length, li = x => '<li>' + x + '</li>';
    confirmBox({
      title: 'เคลียร์ออเดอร์ที่เสร็จแล้ว?', ok: 'เคลียร์ออเดอร์', doing: 'กำลังเคลียร์…', danger: true,
      html: '<ul class="dots">' + li('เก็บ <b>' + c.length + '</b> ออเดอร์ (เสร็จสิ้น ' + done.length + ' ยกเลิก ' + (c.length - done.length) + ') รับเงินแล้วรวม <b>' + baht(sum(c.filter(counted), o => o.total)) + '</b>') + li('ออเดอร์ไม่ถูกลบ ยังดูได้ที่ “ย้อนหลัง” และยอดรายรับไม่เปลี่ยน') + li('ถ้าวันนี้ยังไม่ได้ปิดยอด ระบบจะปิดยอดให้') + li('ลูกค้าคนถัดไปเริ่มที่คิว 001') + '</ul>' +
        (act ? '<p class="note warn">ยังมี ' + act + ' ออเดอร์ที่ทำไม่เสร็จ รายการนั้นจะไม่ถูกเคลียร์</p>' : '') + (un ? '<p class="note warn">มี ' + un + ' ออเดอร์ที่ส่งมอบแล้วแต่ยังไม่ได้กดรับเงิน ถ้าได้เงินแล้วให้กดรับเงินก่อน ไม่อย่างนั้นยอดจะไม่นับเป็นรายรับ</p>' : '')
    }, async () => { const r = ok(await sb.rpc('clear_orders')); await Promise.all([loadOrders(true), loadClosings()]); toast('เคลียร์แล้ว ' + num(r && r.cleared) + ' ออเดอร์ เริ่มรอบใหม่ได้เลย', 'ok'); });
  }
});

/* ================= เริ่มทำงาน ================= */
export async function start() {
  $('#admin').innerHTML = ADMIN_HTML; $('#dlg').insertAdjacentHTML('beforebegin', ADMIN_LAYERS);
  bindMoney(); bindSetup(); bindCrop(); show();
  $('#login-form').addEventListener('submit', login);
  $('#ord-q').addEventListener('input', () => { S.ord.q = $('#ord-q').value; later('q', () => renderOrders(), 120); });
  $('#h-date').addEventListener('change', () => { const v = $('#h-date').value; if (v && v <= today()) { S.ord.date = v; loadDay(v); } });
  let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.route === 'admin') { $$('.chart').forEach(c => { c._key = ''; }); sched(); } }, 140); });
  if (!sb) return;
  sb.auth.onAuthStateChange(ev => { if ((ev === 'SIGNED_OUT' && S.canAdmin) || (ev === 'SIGNED_IN' && S.canAdmin === false && !$('#l-btn').disabled)) setTimeout(refreshRole, 0); });
  setInterval(() => { if (!document.hidden && S.canAdmin && S.route === 'admin') loadOrders().catch(() => {}); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.canAdmin && S.route === 'admin') loadOrders().catch(() => {}); });
  let n = 0; setInterval(() => { if (S.route === 'admin' && S.canAdmin && ++n % 15 === 0 && S.tab === 'orders') renderOrders(); }, 1000);
  await refreshRole();
}
