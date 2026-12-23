/* หน้าต้อนรับ, ปุ่มเปลี่ยนภาษา, บทสอนทีละขั้น และการจบรอบของลูกค้าแต่ละคน */
import { $, $$, ico, LS, SS, sleep, calm } from './util.js';
import { S, END_MS } from './state.js';
import { LANG, LANGS, tr, useLang } from './i18n.js';
import { on, openLayer, closeLayer, isOpen, onDismiss, topLayer } from './ui.js';
import { canReceipt, forgetLast, sched } from './data.js';
import { shopName, shopTag, renderOrder, endLeft } from './shop.js';
import { go } from './route.js';

/* ---------- ธงและภาษา ---------- */
const star = (cx, cy, r, rot) => { const p = []; for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5, k = i % 2 ? r * .382 : r; p.push((cx + k * Math.sin(a)).toFixed(2) + ',' + (cy - k * Math.cos(a)).toFixed(2)); } return p.join(' '); };
function flag(c) {
  const h = '<svg class="flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">';
  if (c === 'th') return h + '<rect width="30" height="20" fill="#A51931"/><rect y="3.33" width="30" height="13.34" fill="#F4F5F8"/><rect y="6.67" width="30" height="6.66" fill="#2D2A4A"/></svg>';
  if (c === 'en') return h + '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#C8102E" stroke-width="3.4"/></svg>';
  if (c === 'zh') return h + '<rect width="30" height="20" fill="#DE2910"/><polygon fill="#FFDE00" points="' + star(5, 5, 3, 0) + '"/>' + [[10, 2], [12, 4], [12, 7], [10, 9]].map(q => '<polygon fill="#FFDE00" points="' + star(q[0], q[1], 1, Math.atan2(q[0] - 5, -(q[1] - 5))) + '"/>').join('') + '</svg>';
  return h + '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#BC002D"/></svg>';
}
export function applyStatic() {
  document.documentElement.lang = LANG;
  $$('[data-i]').forEach(e => { e.textContent = tr(e.dataset.i); });
  $$('[data-i-ph]').forEach(e => { e.placeholder = tr(e.dataset.iPh); });
  $$('[data-i-al]').forEach(e => { e.setAttribute('aria-label', tr(e.dataset.iAl)); });
  $('#lang-btn').innerHTML = flag(LANG) + ico('down'); $('#lang-btn').setAttribute('aria-label', tr('h.lang'));
  $('#lang-menu').innerHTML = LANGS.map(l => '<button type="button" role="menuitemradio" data-act="lang" data-k="' + l[0] + '" aria-checked="' + (l[0] === LANG) + '" lang="' + l[0] + '">' + flag(l[0]) + '<span>' + l[1] + '</span>' + (l[0] === LANG ? ico('check') : '') + '</button>').join('');
  $('#w-flags').innerHTML = LANGS.map(l => '<button type="button" class="w-flag" data-act="lang" data-k="' + l[0] + '" aria-pressed="' + (l[0] === LANG) + '" lang="' + l[0] + '">' + flag(l[0]) + '<span>' + l[1] + '</span></button>').join('');
}
function langMenu(open) {
  const m = $('#lang-menu'), b = $('#lang-btn'); if (m.hidden === !open) return;
  m.hidden = !open; b.setAttribute('aria-expanded', String(open));
  if (open) { const c = $('[aria-checked=true]', m); if (c) c.focus(); }
}
document.addEventListener('click', ev => { if (!ev.target.closest('.lang')) langMenu(false); });
document.addEventListener('keydown', ev => {
  const m = $('#lang-menu'); if (m.hidden) return;
  if (ev.key === 'Escape') { langMenu(false); $('#lang-btn').focus(); }
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); const l = $$('button', m), i = l.indexOf(document.activeElement); l[(i + (ev.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
});

/* ---------- หน้าต้อนรับ ---------- */
export function paintWelcome() { $('#w-name').textContent = shopName(); $('#w-tag').textContent = shopTag(); }
export function showWelcome() { paintWelcome(); openLayer('welcome', { focus: '.wl', lock: true }); }
export const seenWelcome = () => SS.get('ks_w') === '1';

/* ---------- บทสอน ---------- */
const vis = sel => { const e = $(sel); if (!e || e.closest('[hidden]')) return null; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' ? e : null; };
const STEPS = [() => vis('#best .stage') || vis('#menu-grid'), () => vis('#best .ctl .btn') || vis('#best .ctl') || vis('#menu-grid .ctl'), () => vis('#cart-btn'), () => null, () => null];
const STEP_ICO = ['star', 'plusc', 'bag', 'qr', 'rcpt'];
let ti = 0;
export async function startTour() {
  langMenu(false); if (S.route !== 'home') go('');
  for (let i = 0; i < 15 && !S.got.menu; i++) await sleep(200);
  ti = 0; openLayer('tour', { focus: '#tour-next', onClose: () => { $('#tour-hole').hidden = true; LS.set('ks_tour', '1'); scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); } }); paintTour();
}
function paintTour() {
  const n = STEPS.length, el = STEPS[ti]();
  $('#tour-step').textContent = tr('tour.step', { i: ti + 1, n }); $('#tour-ic').innerHTML = ico(STEP_ICO[ti]);
  $('#tour-dots').innerHTML = STEPS.map((_, j) => '<i' + (j === ti ? ' class="on"' : '') + '></i>').join('');
  $('#tour-t').textContent = tr('tour.' + (ti + 1) + '.t'); $('#tour-p').textContent = tr('tour.' + (ti + 1) + '.p');
  $('#tour-prev').hidden = ti === 0; $('#tour-next').textContent = tr(ti === n - 1 ? 'tour.done' : 'tour.next');
  const hole = $('#tour-hole'), card = $('#tour-card'), L = $('#tour'); L.classList.toggle('dim', !el); card.className = 'tour-card'; hole.hidden = !el;
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  requestAnimationFrame(() => {
    const r = el.getBoundingClientRect(), p = 8, x = Math.max(4, r.left - p), y = Math.max(4, r.top - p);
    Object.assign(hole.style, { left: x + 'px', top: y + 'px', width: Math.min(innerWidth - x - 4, r.width + p * 2) + 'px', height: Math.min(innerHeight - y - 4, r.height + p * 2) + 'px' });
    card.classList.add(r.top + r.height / 2 < innerHeight / 2 ? 'low' : 'high');
  });
}
function tourGo(d) { if (d > 0 && ti === STEPS.length - 1) { closeLayer('tour'); return; } ti = Math.max(0, Math.min(STEPS.length - 1, ti + d)); paintTour(); }
addEventListener('resize', () => { if (isOpen('tour')) paintTour(); });
document.addEventListener('keydown', ev => { if (!isOpen('tour')) return; if (ev.key === 'ArrowRight') tourGo(1); else if (ev.key === 'ArrowLeft') tourGo(-1); });

/* ---------- จบรอบ: ได้ใบเสร็จแล้วนับถอยหลัง 10 วินาที กลับหน้าต้อนรับให้ลูกค้าคนต่อไป ---------- */
function endSession() {
  forgetLast(); S.endStay = null; S.cart = {}; SS.del('ks_cart'); SS.del('ks_w');
  LS.del('ks_tour'); /* ลูกค้าคนต่อไปต้องได้ดูบทสอนด้วย */
  $('#f-name').value = ''; $('#f-note').value = ''; S.featId = null;
  go('', true); scrollTo(0, 0); showWelcome();
}
export function endTick() {
  const o = S.last;
  if (!o || !canReceipt(o) || S.route !== 'order' || S.endStay === o.id || topLayer()) { if (S.endAt) { S.endAt = null; if (S.route === 'order' && o) renderOrder(); } return; }
  if (!S.endAt) { S.endAt = Date.now() + END_MS; renderOrder(); return; }
  if (Date.now() >= S.endAt) { endSession(); return; }
  const e = $('#end-sec'); if (e) e.textContent = endLeft();
}

on({
  'lang-open'() { langMenu($('#lang-menu').hidden); },
  lang(b) { if (!useLang(b.dataset.k)) return; const w = b.closest('#w-flags'), k = b.dataset.k; applyStatic(); langMenu(false); paintWelcome(); sched(); if (w) $('[data-k=' + k + ']', w).focus(); else $('#lang-btn').focus(); },
  'w-start'() { closeLayer('welcome'); SS.set('ks_w', '1'); scrollTo(0, 0); if (LS.get('ks_tour') !== '1') setTimeout(startTour, 240); },
  tour() { startTour(); }, 'tour-next'() { tourGo(1); }, 'tour-prev'() { tourGo(-1); }, 'tour-skip'() { closeLayer('tour'); }
});
onDismiss('welcome', () => {});
