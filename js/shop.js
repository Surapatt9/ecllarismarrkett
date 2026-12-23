/* หน้าร้านสำหรับลูกค้า: เมนูแนะนำ, เมนูทั้งหมด, ตะกร้า, สถานะออเดอร์ */
import { $, $$, esc, num, baht, sum, q3, hhmm, clock, mmss, ico, SS, calm } from './util.js';
import { S, DEF_NAME, DEF_TAG, QR_TTL, END_MS, MAX_QTY } from './state.js';
import { LANG, tr } from './i18n.js';
import { ACT, on, toast, errMsg, guarded, paint, openLayer, closeLayer, isOpen, onDismiss, confirmBox } from './ui.js';
import { sb, sched, loadMenu, loadPopular, sendOrder, customerAction, forgetLast, isLive, expLeft, canReceipt, qrOpen, qrSvg, promptPayPayload } from './data.js';
import { receiptHtml, saveReceipt } from './receipt.js';
import { go, back } from './route.js';

/* ---------- ชื่อตามภาษา ---------- */
const THAI = /[\u0E00-\u0E7F]/;
const trf = (o, f, base) => { const t = o && o.i18n && o.i18n[LANG]; return LANG !== 'th' && t && typeof t[f] === 'string' && t[f].trim() ? t[f] : base; };
export const mName = m => trf(m, 'name', m.name);
export const mDesc = m => trf(m, 'desc', m.desc);
export const itemName = i => { const m = S.menu.find(x => x.id === i.id); return m ? mName(m) : i.name; };
/** ชื่อแบรนด์ที่ไม่ใช่ภาษาไทยใช้เหมือนกันทุกภาษา ไม่ต้องแปล */
export function shopName() { const n = S.settings.name || DEF_NAME; return THAI.test(n) ? trf(S.settings, 'name', n) : n; }
export function shopTag() { return trf(S.settings, 'tag', S.settings.tagline || DEF_TAG); }

/* ---------- ภาพสินค้า: รูปจริงของร้านก่อน ถ้าไม่มีใช้ภาพประกอบ ---------- */
export const artSrc = (k, w) => 'img/' + k + '-' + w + '.webp';
export function artImg(kind, sizes = '320px', eager = false) {
  return '<img class="il" src="' + artSrc(kind, 480) + '" srcset="' + artSrc(kind, 480) + ' 480w, ' + artSrc(kind, 960) + ' 960w" sizes="' + sizes + '" width="480" height="360" alt="" decoding="async"' + (eager ? ' fetchpriority="high"' : ' loading="lazy"') + '>';
}
export function pic(m, sizes, eager) {
  return m.imgUrl ? '<img class="ph" src="' + esc(m.imgUrl) + '" width="480" height="360" alt="" decoding="async" data-art="' + esc(m.art || 'plain') + '"' + (eager ? '' : ' loading="lazy"') + '>' : artImg(m.art || 'plain', sizes, eager);
}
document.addEventListener('error', ev => { const t = ev.target; if (t && t.tagName === 'IMG' && t.dataset.art) t.outerHTML = artImg(t.dataset.art); }, true);

/* ---------- เมนูยอดนิยม: ตามยอดขาย 30 วัน หรือตามลำดับที่ผู้ดูแลกำหนด ---------- */
export function hotItems() {
  const sold = S.popular || {}, pack = m => ({ m, sold: sold[m.id] || 0 });
  if (S.settings.hotMode === 'manual') {
    const l = (S.settings.hotOrder || []).map(id => S.menu.find(m => m.id === id)).filter(m => m && m.available).map(pack).slice(0, 5);
    if (l.length) return l.map((x, i) => Object.assign(x, { rank: i + 1 }));
  }
  const all = S.menu.filter(m => m.available).map(pack);
  const top = all.filter(x => x.sold > 0).sort((a, b) => b.sold - a.sold || a.m.sort - b.m.sort).map((x, i) => Object.assign(x, { rank: i + 1 }));
  return top.concat(all.filter(x => !x.sold)).slice(0, 5);
}
const seal = x => (x.rank === 1 ? tr('feat.best') : x.rank ? tr('rank.n', { n: x.rank }) : tr('feat.rec'));

/* ---------- ปุ่มเพิ่ม/ลดจำนวน ---------- */
function stepper(m, q) {
  const id = esc(m.id), n = esc(mName(m));
  return '<div class="step" role="group" aria-label="' + tr('a.qty', { n }) + '"><button type="button" data-act="dec" data-id="' + id + '" aria-label="' + tr('a.dec', { n }) + '">' + ico('minus') + '</button><output>' + q + '</output><button type="button" data-act="inc" data-id="' + id + '" aria-label="' + tr('a.inc', { n }) + '"' + (q >= MAX_QTY ? ' disabled' : '') + '>' + ico('plus') + '</button></div>';
}
function ctl(m, hero) {
  const q = S.cart[m.id] || 0, n = esc(mName(m));
  if (!m.available) return '<button type="button" class="btn sm" disabled>' + tr('menu.soldout') + '</button>';
  if (q) return stepper(m, q);
  return '<button type="button" class="btn primary ' + (hero ? 'lg' : 'sm') + '" data-act="inc" data-id="' + esc(m.id) + '" aria-label="' + (hero ? tr('add.cart') + ' ' + n : tr('a.add', { n })) + '">' + ico('plus') + (hero ? tr('add.cart') : tr('add')) + '</button>';
}
function paintCtls() { $$('#home [data-ctl]').forEach(e => { const m = S.menu.find(x => x.id === e.dataset.ctl); if (m) paint(e, ctl(m, e.dataset.kind === 'hero')); }); }

/* ---------- เมนูแนะนำ ---------- */
function renderFeat() {
  const sec = $('#best');
  if (!S.got.menu && (S.menuErr || S.dbState === 'none')) { sec.hidden = true; return; }
  if (!S.got.menu) { sec.hidden = false; paint($('#feat'), '<div class="feat-tx"><div class="sk sk-h"></div><div class="sk sk-t"></div><div class="sk sk-b"></div></div><div class="stage"><svg class="stage-toast" aria-hidden="true"><use href="#g-toast"/></svg></div>'); return; }
  const list = hotItems();
  sec.hidden = !list.length; if (!list.length) return;
  let i = list.findIndex(x => x.m.id === S.featId); if (i < 0) i = 0;
  const x = list[i], m = x.m, d = mDesc(m);
  const changed = paint($('#feat'),
    '<div class="feat-tx"><h2 class="feat-n">' + esc(mName(m)) + '</h2>' + (d ? '<p class="feat-d">' + esc(d) + '</p>' : '') +
    '<div class="feat-buy"><span class="price">' + baht(m.price) + '</span><div class="ctl" data-ctl="' + esc(m.id) + '" data-kind="hero"></div></div></div>' +
    '<div class="stage' + (m.imgUrl ? ' has-ph' : '') + '"><svg class="stage-toast" aria-hidden="true"><use href="#g-toast"/></svg><svg class="stage-jp" aria-hidden="true"><use href="#g-jp"/></svg><div class="stage-img" data-img="' + esc(m.id) + '">' + pic(m, '(min-width:960px) 560px, 92vw', true) + '</div><span class="seal' + (x.rank ? '' : ' rec') + '">' + seal(x) + '</span></div>' +
    (list.length > 1 ? '<div class="rail" role="group" aria-label="' + tr('feat.rail') + '">' + list.map((y, j) => '<button type="button" class="rail-b" data-act="feat" data-id="' + esc(y.m.id) + '" aria-pressed="' + (j === i) + '" aria-label="' + tr('feat.show', { n: esc(mName(y.m)) }) + '"><span class="rail-i">' + pic(y.m, '80px') + '</span><span class="rail-n">' + esc(mName(y.m)) + '</span></button>').join('') + '</div>' : ''));
  if (changed && S.featSwap && !calm()) {
    const im = $('.stage-img'), tx = $('.feat-tx');
    im.animate([{ opacity: 0, transform: 'translateX(28px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
    tx.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  }
  S.featSwap = false;
}

/* ---------- เมนูทั้งหมด ---------- */
function card(m, ranks) {
  const n = esc(mName(m)), d = mDesc(m), r = ranks[m.id];
  return '<li class="pd' + (m.available ? '' : ' off') + '"><div class="pd-img" data-img="' + esc(m.id) + '">' + pic(m, '(min-width:960px) 360px, (min-width:600px) 46vw, 140px') + (r ? '<span class="pd-tag">' + (r === 1 ? tr('feat.best') : tr('rank.n', { n: r })) + '</span>' : '') + '</div>' +
    '<div class="pd-b"><h3 class="pd-n">' + n + '</h3>' + (d ? '<p class="pd-d">' + esc(d) + '</p>' : '') +
    '<p class="pd-s ' + (m.available ? 'on' : 'no') + '">' + tr(m.available ? 'menu.on' : 'menu.soldout') + '</p>' +
    '<div class="pd-f"><span class="price">' + baht(m.price) + '</span><div class="ctl" data-ctl="' + esc(m.id) + '"></div></div></div></li>';
}
function renderMenu() {
  const g = $('#menu-grid'), c = $('#menu-count');
  if (S.dbState === 'none') { paint(g, '<li class="empty">ยังไม่ได้ตั้งค่า Supabase ใส่ url และ anonKey ในไฟล์ config.js</li>'); return; }
  if (!S.got.menu) {
    c.textContent = '';
    paint(g, S.menuErr ? '<li class="empty"><p>' + tr('menu.err') + '</p><button type="button" class="btn" data-act="menu-retry">' + ico('redo') + tr('retry') + '</button></li>'
      : '<li class="pd sk-card" role="status" aria-label="' + tr('menu.loading') + '"><div class="pd-img sk"></div><div class="pd-b"><div class="sk sk-t"></div><div class="sk sk-t s"></div><div class="sk sk-b"></div></div></li>'.repeat(3));
    return;
  }
  c.textContent = S.menu.length ? tr('menu.count', { n: S.menu.length }) : '';
  const ranks = {}; hotItems().forEach(x => { if (x.rank && x.rank <= 3) ranks[x.m.id] = x.rank; });
  paint(g, S.menu.length ? S.menu.map(m => card(m, ranks)).join('') : '<li class="empty">' + tr('menu.none') + '</li>');
}

/* ---------- ตะกร้า ---------- */
export function cartLines() {
  return Object.keys(S.cart).map(id => ({ m: S.menu.find(x => x.id === id), qty: S.cart[id] })).filter(l => l.m && l.m.available && l.qty > 0);
}
const saveCart = () => (Object.keys(S.cart).length ? SS.set('ks_cart', JSON.stringify(S.cart)) : SS.del('ks_cart'));
export function restoreCart() {
  try { const c = JSON.parse(SS.get('ks_cart') || '{}'); for (const k in c) if (c[k] > 0) S.cart[k] = Math.min(MAX_QTY, Math.floor(num(c[k]))); } catch (e) { /* ข้อมูลเก่าอ่านไม่ได้ */ }
}
/** เมนูที่เพิ่งหมดระหว่างเลือก ต้องบอกลูกค้า ไม่ใช่หายไปเงียบ ๆ */
export function pruneCart() {
  if (!S.got.menu) return;
  for (const id of Object.keys(S.cart)) { const m = S.menu.find(x => x.id === id); if (m && m.available) continue; delete S.cart[id]; saveCart(); if (m) toast(tr('gone', { n: mName(m) }), 'err'); }
}
const payNow = () => { const r = $('input[name=pay]:checked'); return r ? r.value : 'counter'; };
const totals = lines => ({ n: lines.reduce((a, l) => a + l.qty, 0), t: sum(lines, l => l.qty * l.m.price) });

function setQty(id, q, from) {
  const m = S.menu.find(x => x.id === id); if (!m || (!m.available && q > 0)) return;
  const old = S.cart[id] || 0; q = Math.max(0, Math.min(MAX_QTY, q));
  if (q) S.cart[id] = q; else delete S.cart[id];
  saveCart(); renderShop();
  const { n, t } = totals(cartLines()); $('#live').textContent = tr('live.cart', { n, t: baht(t) });
  /* จอเล็กมีแถบตะกร้าด้านล่างบอกจำนวนและยอดอยู่แล้ว ไม่ต้องขึ้นข้อความซ้ำ */
  if (q > old && from !== 'cart') { flyToCart(id); if (!old && !barShown()) toast(tr('added', { n: mName(m) }), 'ok', { label: tr('cart.view'), run: () => go('cart') }); }
}
const barShown = () => !$('#cartbar').hidden && $('#cartbar').getClientRects().length > 0;
/** ภาพแซนวิชลอยเข้าตะกร้า บอกว่าเพิ่มสำเร็จแล้ว */
function flyToCart(id) {
  const cart = barShown() ? $('.bar-n') || $('#cartbar') : $('#cart-btn');
  const src = $$('[data-img="' + CSS.escape(id) + '"] img').find(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  const bump = () => { const e = $('#cart-btn'); e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); };
  if (!src || calm() || !src.animate) { bump(); return; }
  const a = src.getBoundingClientRect(), b = cart.getBoundingClientRect(), c = src.cloneNode(); c.removeAttribute('loading'); c.className = 'fly';
  Object.assign(c.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' }); document.body.append(c);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2), k = Math.max(.08, 34 / a.width);
  c.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + dx * .45 + 'px,' + (dy * .45 - 40) + 'px) scale(' + (1 + k) / 2.4 + ')', opacity: 1, offset: .5 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')', opacity: .25 }], { duration: 520, easing: 'cubic-bezier(.45,.05,.35,1)' }).onfinish = () => { c.remove(); bump(); };
}

function lineHtml(l) {
  const n = esc(mName(l.m)), id = esc(l.m.id);
  return '<li class="ln"><span class="ln-i">' + pic(l.m, '72px') + '</span><div class="ln-t"><b>' + n + '</b><small>' + tr('line.each', { p: baht(l.m.price) }) + '</small></div><b class="ln-p">' + baht(l.qty * l.m.price) + '</b>' +
    '<div class="ln-c">' + stepper(l.m, l.qty) + '<button type="button" class="icon-btn quiet" data-act="line-rm" data-id="' + id + '" aria-label="' + tr('line.rm', { n }) + '">' + ico('trash') + '</button></div></li>';
}
export function renderCart() {
  const lines = cartLines(), { n, t } = totals(lines), has = lines.length > 0;
  /* ปุ่มตะกร้าบนหัวเว็บ + แถบล่างบนจอเล็ก */
  $('#cart-al').textContent = tr('cart.aria', { n });
  $('#cart-n').textContent = n; $('#cart-n').hidden = !n; $('#cart-t').textContent = n ? baht(t) : tr('cart.title');
  const bar = $('#cartbar'), o = S.last, live = o && isLive(o);
  bar.hidden = S.route === 'order' || !(has || live);
  if (!bar.hidden) paint(bar, has
    ? '<button type="button" class="bar-b" data-act="cart-open"><span class="bar-n">' + n + '</span><span class="bar-t">' + tr('cart.view') + '</span><b>' + baht(t) + '</b></button>'
    : '<button type="button" class="bar-b st" data-act="order-open"><span class="bar-t">' + tr('q.short', { q: q3(o.no) }) + '</span><b>' + tagText(o) + '</b>' + ico('right') + '</button>');
  document.body.classList.toggle('has-bar', !bar.hidden);
  /* ในตะกร้า */
  $('#cart-full').hidden = !has; $('#cart-foot').hidden = !has; $('#cart-empty').hidden = has || (!S.got.menu && Object.keys(S.cart).length > 0);
  $('#cart-sub').textContent = has ? tr('cart.n', { n }) : '';
  paint($('#cart-lines'), lines.map(lineHtml).join(''));
  $('#cart-total').textContent = baht(t);
  const qr = $('input[name=pay][value=qr]'), open = qrOpen();
  qr.disabled = S.got.settings && !open; if (qr.disabled && qr.checked) $('input[name=pay][value=counter]').checked = true;
  $('#pay-qr-d').textContent = qr.disabled ? tr('pay.qr.off') : tr('pay.qr.d');
  const b = $('#btn-order');
  b.disabled = S.placing || !S.got.menu; if (S.placing) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
  paint(b, S.placing ? '<span class="spin"></span>' + tr('order.sending') : '<span>' + tr('order.btn') + '</span><b>' + baht(t) + '</b>');
  $('#order-hint').textContent = tr(payNow() === 'qr' ? 'order.after.qr' : 'order.after.counter', { t: baht(t) });
}
function nameErr(show) {
  const i = $('#f-name'), e = $('#name-err'); e.hidden = !show; $('#name-why').hidden = show;
  if (show) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
  i.setAttribute('aria-describedby', show ? 'name-err' : 'name-why');
}
async function placeOrder() {
  if (S.placing || !sb) return;
  const lines = cartLines(); if (!lines.length) return;
  const f = $('#f-name'), name = f.value.trim();
  if (!name) { nameErr(true); f.focus(); f.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); return; }
  const want = totals(lines).t;
  S.placing = true; renderCart();
  try {
    const o = await sendOrder({ name: name.slice(0, 30), pay: payNow(), items: lines.map(l => ({ id: l.m.id, qty: l.qty })), note: $('#f-note').value.trim().slice(0, 200) });
    S.cart = {}; saveCart(); f.value = ''; $('#f-note').value = ''; S.placing = false; S.endStay = null;
    go('order', true);
    if (Math.abs(o.total - want) > .004) toast(tr('total.changed', { t: baht(o.total) }), 'info');
    loadPopular().catch(() => {});
  } catch (e) { toast(errMsg(e), 'err'); loadMenu().catch(() => {}); }
  S.placing = false; renderShop();
}

/* ---------- หน้าสถานะออเดอร์ ---------- */
const TAGS = { new: 'tag.new', making: 'tag.making', ready: 'tag.ready', done: 'tag.done', cancelled: 'tag.x' };
export function tagText(o) { return o.status === 'cancelled' ? tr('tag.x') : !o.paid ? tr(o.payClaimed ? 'tag.claimed' : 'tag.pay') : tr(TAGS[o.status] || 'tag.new'); }
const toneOf = o => (o.status === 'cancelled' ? 'x' : !o.paid ? 'wait' : o.status === 'making' ? 'making' : 'go');
const toneIco = o => (o.status === 'cancelled' ? 'no' : !o.paid ? (o.payClaimed ? 'wait' : 'coin') : { new: 'ok', making: 'chef', ready: 'ring', done: 'hand' }[o.status] || 'ok');

function payPanel(o) {
  if (o.pay !== 'qr') return '';
  if (o.payClaimed) return '<div class="od-act"><button type="button" class="btn txt" data-act="unclaim">' + tr('verify.back') + '</button></div>';
  const alt = '<button type="button" class="btn txt" data-act="to-counter">' + tr('to.counter') + '</button>', left = expLeft(o);
  if (left <= 0) return '<div class="od-act"><button type="button" class="btn primary lg" data-act="qr-renew">' + ico('redo') + tr('qr.renew') + '</button><button type="button" class="btn lg" data-act="claim">' + tr('qr.claim2') + '</button>' + alt + '</div>';
  const svg = qrSvg(promptPayPayload(S.settings.promptpay, o.total), tr('qr.alt'));
  return '<div class="qr"><div class="qr-box">' + (svg || '<p class="err">' + tr('qr.fail') + '</p>') + '</div><div class="qr-r"><p class="qr-amt">' + baht(o.total) + '</p>' +
    '<div class="qr-time"><span>' + tr('qr.within') + '</span><b id="qr-count">' + mmss(left) + '</b><span class="qr-bar" aria-hidden="true"><i id="qr-bar"></i></span></div>' +
    '<button type="button" class="btn primary lg" data-act="claim">' + ico('check') + tr('qr.claim') + '</button>' + alt + '</div></div>';
}
function headline(o) {
  const a = baht(o.total), q = '<b>' + q3(o.no) + '</b>';
  if (o.status === 'cancelled') return [tr('o.h.x'), tr('o.p.x')];
  if (!o.paid) {
    if (o.pay !== 'qr') return [tr('o.h.counter', { a }), tr('o.p.counter', { q })];
    if (o.payClaimed) return [tr('o.h.claimed', { a }), tr('o.p.claimed', { t: hhmm(o.claimedAt || Date.now()) })];
    return expLeft(o) <= 0 ? [tr('exp.t'), tr('exp.p')] : [tr('o.h.qr', { a }), tr('o.p.qr')];
  }
  return {
    making: [tr('o.h.making'), o.startedAt ? tr('o.p.making', { a: hhmm(o.startedAt), c: clock(o.startedAt) }) : ''],
    ready: [tr('o.h.ready'), tr('o.p.ready', { q })],
    done: [tr('o.h.done'), o.doneAt ? tr('o.p.done', { t: hhmm(o.doneAt) }) : '']
  }[o.status] || [tr('o.h.new'), tr('o.p.new', { c: clock(o.createdAt) })];
}
function stepsHtml(o) {
  if (o.status === 'cancelled') return '';
  const s = o.status, st = [o.paid ? 'on' : 'now', s === 'ready' || s === 'done' ? 'on' : s === 'making' || (s === 'new' && o.paid) ? 'now' : '', s === 'done' ? 'on' : s === 'ready' ? 'now' : '', s === 'done' ? 'on' : ''];
  return '<ol class="steps" aria-label="' + tr('steps.aria') + '">' + ['coin', 'chef', 'ring', 'hand'].map((ic, i) => '<li class="' + st[i] + '"' + (st[i] === 'now' ? ' aria-current="step"' : '') + '><span class="st-i">' + ico(st[i] === 'on' ? 'check' : ic) + '</span><span>' + tr('steps.' + (i + 1)) + '</span></li>').join('') + '</ol>';
}
export const endLeft = () => Math.max(0, Math.ceil(((S.endAt || 0) - Date.now()) / 1000));
export function renderOrder() {
  const o = S.last, box = $('#order'); if (!o) return;
  const [h, p] = headline(o), rc = canReceipt(o), qrOpenNow = !o.paid && o.pay === 'qr' && !o.payClaimed && o.status !== 'cancelled' && expLeft(o) > 0;
  const sumBox = '<section class="od-sum" aria-labelledby="od-sum-h"><h2 id="od-sum-h">' + tr('o.sum') + '</h2><ul class="od-items">' +
    o.items.map(i => { const m = S.menu.find(x => x.id === i.id); return '<li><span class="ln-i">' + (m ? pic(m, '56px') : artImg('plain', '56px')) + '</span><span class="od-in">' + esc(itemName(i)) + '<small>' + baht(i.price) + ' × ' + i.qty + '</small></span><b>' + baht(i.price * i.qty) + '</b></li>'; }).join('') + '</ul>' +
    (o.remark ? '<p class="od-note"><b>' + tr('note.label') + '</b> ' + esc(o.remark) + '</p>' : '') +
    '<dl class="kv"><div class="tot"><dt>' + tr('total') + '</dt><dd>' + baht(o.total) + '</dd></div><div><dt>' + tr('o.pay') + '</dt><dd>' + tr(o.pay === 'qr' ? 'pay.qr' : 'pay.counter') + '</dd></div><div><dt>' + tr('o.paystat') + '</dt><dd class="ps ' + (o.paid ? 'ok' : 'no') + '">' + tr(o.paid ? 'ps.paid' : o.payClaimed ? 'ps.claimed' : 'ps.unpaid') + '</dd></div></dl></section>';
  paint(box, '<div class="wrap od"><section class="od-main t-' + toneOf(o) + (qrOpenNow ? ' with-qr' : '') + '" aria-labelledby="od-h">' +
    (rc && S.endAt ? '<div class="od-end" role="timer"><span>' + tr('end.note', { n: '<b id="end-sec">' + END_MS / 1000 + '</b>' }) + '</span><button type="button" class="btn sm" data-act="end-stay">' + tr('end.stay') + '</button></div>' : '') +
    '<div class="od-q"><span>' + tr('tk.queue') + '</span><b>' + q3(o.no) + '</b>' + (o.name ? '<span class="od-name">' + tr('tk.name', { n: esc(o.name) }) + '</span>' : '') + '</div>' +
    '<div class="od-now" role="status"><span class="tag">' + ico(toneIco(o)) + tagText(o) + '</span><h1 id="od-h" tabindex="-1">' + h + '</h1>' + (p ? '<p>' + p + '</p>' : '') + '</div>' +
    (o.paid || o.status === 'cancelled' ? '' : payPanel(o)) + stepsHtml(o) + '</section>' +
    '<div class="od-side">' + (rc ? receiptHtml(o) + '<button type="button" class="btn lg" data-act="rc-save" data-id="' + esc(o.id) + '">' + ico('dl') + tr('rc.save') + '</button>' : sumBox + (o.status === 'cancelled' ? '' : '<p class="hint">' + tr('rc.wait') + '</p>')) +
    '<div class="od-foot"><button type="button" class="btn" data-act="home">' + ico('left') + tr('o.back') + '</button><button type="button" class="btn" data-act="new-order">' + ico('plus') + tr('new.order') + '</button></div></div></div>');
  tickOrder(); const es = $('#end-sec'); if (es) es.textContent = endLeft();
}
/** นับถอยหลัง QR ทุกวินาทีโดยไม่ต้องวาดทั้งหน้าใหม่ */
export function tickOrder() {
  const c = $('#qr-count'), o = S.last; if (!c || !o) return;
  const left = expLeft(o); if (left <= 0) { sched(); return; }
  c.textContent = mmss(left); $('#qr-bar').style.transform = 'scaleX(' + Math.min(1, left / QR_TTL).toFixed(4) + ')';
  c.closest('.qr-time').classList.toggle('low', left < 60000);
}
function renderHeader() {
  $$('[data-shop-name]').forEach(e => { e.textContent = shopName(); }); $$('[data-shop-tag]').forEach(e => { e.textContent = shopTag(); });
  if (S.route !== 'admin') document.title = shopName() + ' · ' + (S.route === 'order' && S.last ? tr('q.short', { q: q3(S.last.no) }) + ' ' + tagText(S.last) : shopTag());
  const o = S.last, mo = $('#my-order'), show = o && isLive(o) && S.route !== 'order'; mo.hidden = !show;
  if (show) { mo.className = 'hd-order t-' + toneOf(o); paint(mo, ico(toneIco(o)) + '<span>' + tr('q.short', { q: q3(o.no) }) + '</span><b>' + tagText(o) + '</b>'); }
  if (S.route === 'order') $$('.hd-nav [aria-current]').forEach(e => e.removeAttribute('aria-current'));
  $('#foot-illus').hidden = !(S.menu.length && S.menu.some(m => !m.imgUrl));
}
/** บอกลูกค้าเมื่อร้านรับเงินแล้วหรือทำเสร็จ แม้กำลังดูหน้าเมนูอยู่ */
function announce() {
  const o = S.last; if (!o || isOpen('welcome')) return;
  const see = S.route === 'order' ? undefined : { label: tr('o.mine'), run: () => go('order') };
  if (!o.paid) S.unpaidSeen = o.id; else if (S.unpaidSeen === o.id) { S.unpaidSeen = null; toast(tr('paid.toast'), 'ok', see); }
  if (o.payClaimed && !o.paid) S.claimSeen = o.id; else if (S.claimSeen === o.id) { S.claimSeen = null; if (!o.paid && isLive(o)) toast(tr('claim.no'), 'err', see); }
  if (o.paid && o.status === 'ready' && S.readySeen !== o.id) { S.readySeen = o.id; toast(tr('ready.toast'), 'ok', see); if (navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch (e) { /* ไม่รองรับ */ } }
}
export function renderShop() {
  renderHeader(); announce();
  $('#home').hidden = S.route === 'order'; $('#order').hidden = S.route !== 'order';
  if (S.route === 'order') renderOrder(); else { renderFeat(); renderMenu(); paintCtls(); }
  renderCart();
}

/* ---------- คำสั่งจากปุ่ม ---------- */
const custAct = a => { if (S.last) guarded('c:' + a, () => customerAction(a)); };
function jump(id) { const e = $('#' + id); if (!e) return; const y = e.getBoundingClientRect().top + scrollY - $('#hd').offsetHeight - 8; scrollTo({ top: Math.max(0, y), behavior: calm() ? 'auto' : 'smooth' }); }
on({
  inc(b) { const inCart = !!b.closest('#cart'); setQty(b.dataset.id, (S.cart[b.dataset.id] || 0) + 1, inCart ? 'cart' : ''); },
  dec(b) { setQty(b.dataset.id, (S.cart[b.dataset.id] || 0) - 1, 'cart'); },
  'line-rm'(b) {
    const id = b.dataset.id, q = S.cart[id], m = S.menu.find(x => x.id === id); setQty(id, 0, 'cart');
    if (m && q) toast(tr('removed', { n: mName(m) }), 'info', { label: tr('undo'), run: () => setQty(id, q, 'cart') });
  },
  feat(b) { if (S.featId === b.dataset.id) return; S.featId = b.dataset.id; S.featSwap = true; renderFeat(); paintCtls(); },
  'menu-retry'() { S.menuErr = false; sched(); loadMenu().catch(() => { S.menuErr = true; sched(); }); },
  'cart-open'() { go('cart'); },
  'cart-browse'() { back(); setTimeout(() => jump('menu'), 60); },
  home() { go(''); },
  'order-open'() { go('order'); },
  jump(b) { const k = b.dataset.k; if (S.route !== 'home') { go(''); setTimeout(() => jump(k), 60); } else jump(k); },
  'new-order'() {
    const o = S.last, run = () => { forgetLast(); S.endStay = null; go('', true); setTimeout(() => ACT.tour(), 320); };
    if (o && isLive(o)) confirmBox({ title: tr('o.new.t'), html: '<p>' + tr('o.new.p', { q: '<b>' + q3(o.no) + '</b>' }) + '</p>', ok: tr('o.new.ok'), no: tr('cancel') }, run); else run();
  },
  claim() { custAct('claim'); }, unclaim() { S.claimSeen = null; custAct('unclaim'); }, 'qr-renew'() { custAct('renew'); }, 'to-counter'() { custAct('to_counter'); },
  'end-stay'() { S.endAt = null; S.endStay = S.last && S.last.id; renderOrder(); },
  'rc-save'(b) { if (S.endAt) S.endAt = Date.now() + 15000; const o = S.route === 'admin' ? S.orders.find(x => x.id === b.dataset.id) : S.last; saveReceipt(o, b); }
});
onDismiss('cart', () => back());
/** route.js เรียกเมื่อที่อยู่หน้าเปลี่ยนเป็น/จาก #cart */
export function syncCartLayer() {
  if (S.route === 'cart' && !isOpen('cart')) openLayer('cart', { opener: $('#cart-btn'), focus: '#cart-close' });
  else if (S.route !== 'cart' && isOpen('cart')) closeLayer('cart');
}
export function bindShop() {
  $('#pay').addEventListener('change', renderCart);
  $('#f-name').addEventListener('input', () => { if (!$('#name-err').hidden) nameErr(false); });
  $('#cart-form').addEventListener('submit', ev => { ev.preventDefault(); placeOrder(); });
  const nt = $('#f-note'), fit = () => { nt.style.height = 'auto'; nt.style.height = Math.min(120, nt.scrollHeight + 2) + 'px'; }; nt.addEventListener('input', fit);
  /* หัวเว็บย่อเมื่อเลื่อนลง และบอกว่าอยู่ส่วนไหนของหน้า */
  const hd = $('#hd'); let tk = 0;
  addEventListener('scroll', () => { if (tk) return; tk = requestAnimationFrame(() => { tk = 0; hd.classList.toggle('mini', scrollY > 24); if (S.route === 'home') { const m = $('#menu').getBoundingClientRect().top < innerHeight * .45; $$('.hd-nav [data-k]').forEach(a => { if ((a.dataset.k === 'menu') === m) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); } }); }, { passive: true });
}
