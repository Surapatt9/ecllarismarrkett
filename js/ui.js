/* ชิ้นส่วนหน้าจอที่ใช้ร่วมกัน: ข้อความแจ้ง, แผงเลื่อน/กล่องโต้ตอบ, กล่องยืนยัน, เสียง */
import { $, $$, esc, ico, LS, calm } from './util.js';
import { S } from './state.js';

/* ---------- ปุ่มทุกปุ่มใช้ data-act แล้วเรียกฟังก์ชันจากตารางนี้ ---------- */
export const ACT = {};
export const on = map => Object.assign(ACT, map);

/* ---------- ข้อความแจ้งผล ---------- */
let toastT = 0;
/** kind: ok | err | info · action: {label, run} */
export function toast(msg, kind = 'info', action) {
  const t = $('#toast');
  t.className = 'toast ' + kind;
  t.innerHTML = '<span class="toast-ic">' + ico(kind === 'ok' ? 'ok' : kind === 'err' ? 'warn' : 'info') + '</span><span class="toast-tx">' + esc(msg) + '</span>' +
    (action ? '<button type="button" class="toast-btn">' + esc(action.label) + '</button>' : '');
  t.hidden = false; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in');
  if (action) $('.toast-btn', t).addEventListener('click', () => { hideToast(); action.run(); });
  clearTimeout(toastT);
  toastT = setTimeout(hideToast, action ? 6000 : kind === 'err' ? 5000 : 3200);
}
export function hideToast() { clearTimeout(toastT); $('#toast').hidden = true; }

/* ---------- ชั้นซ้อน (ตะกร้า ฟอร์ม กล่องยืนยัน) ----------
   ย้ายโฟกัสเข้าไปข้างใน กัน Tab หลุดออก กด Esc ปิดได้ และคืนโฟกัสให้ปุ่มที่เปิด */
const stack = [];
const FOCUS = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const seen = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
export const isOpen = id => stack.some(l => l.id === id);
export const topLayer = () => stack[stack.length - 1] || null;
function syncInert() {
  const top = topLayer();
  $$('body > *').forEach(e => { if (e.tagName === 'SCRIPT' || e.id === 'toast' || e.id === 'live') return; const blocked = !!top && e !== top.el; if ('inert' in e) e.inert = blocked; });
  document.documentElement.classList.toggle('lock', !!top);
}
export function openLayer(id, o = {}) {
  if (isOpen(id)) return; hideToast();
  const el = $('#' + id), opener = o.opener || document.activeElement;
  clearTimeout(el._t); el.hidden = false;
  stack.push({ id, el, opener, onClose: o.onClose, lock: o.lock });
  el.style.zIndex = 100 + stack.length;
  syncInert(); void el.offsetWidth; el.classList.add('on');
  const f = typeof o.focus === 'string' ? $(o.focus, el) : o.focus || $('[data-focus]', el) || $(FOCUS, el);
  if (f) setTimeout(() => { if (isOpen(id)) f.focus({ preventScroll: true }); }, 30);
}
export function closeLayer(id) {
  const i = stack.findIndex(l => l.id === id); if (i < 0) return;
  const l = stack.splice(i, 1)[0];
  l.el.classList.remove('on'); syncInert();
  l.el._t = setTimeout(() => { l.el.hidden = true; }, calm() ? 0 : 200);
  if (l.opener && document.contains(l.opener) && seen(l.opener)) l.opener.focus({ preventScroll: true });
  if (l.onClose) l.onClose();
}
document.addEventListener('keydown', ev => {
  const l = topLayer(); if (!l) return;
  if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (!l.lock) dismiss(l.id); return; }
  if (ev.key !== 'Tab') return;
  const f = $$(FOCUS, l.el).filter(seen); if (!f.length) { ev.preventDefault(); return; }
  const a = document.activeElement, first = f[0], last = f[f.length - 1];
  if (ev.shiftKey && (a === first || !l.el.contains(a))) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && (a === last || !l.el.contains(a))) { ev.preventDefault(); first.focus(); }
}, true);
/** ปิดแบบที่ผู้ใช้สั่ง (Esc, กดพื้นหลัง, ปุ่มกากบาท) */
const DISMISS = {};
export const onDismiss = (id, fn) => { DISMISS[id] = fn; };
export function dismiss(id) { (DISMISS[id] || closeLayer)(id); }
on({ dismiss(b) { const l = b.closest('.layer'); if (l && !(topLayer() || {}).lock) dismiss(l.id); } });

/* ---------- กล่องยืนยัน ----------
   steps: [{title, html, ok, danger, input}] ถามทีละขั้น ต้องผ่านทุกขั้นถึงจะเรียก run()
   run(value) คืนข้อความผิดพลาดได้ กล่องจะเปิดค้างไว้และแสดงข้อความนั้น */
let ask = null;
export function confirmBox(steps, run) {
  if (!Array.isArray(steps)) steps = [steps];
  ask = { steps, i: 0, run, busy: false, err: '' };
  paintAsk();
  openLayer('dlg', { focus: '[data-act=ask-no]', onClose: () => { ask = null; } });
}
function paintAsk() {
  const s = ask.steps[ask.i], last = ask.i === ask.steps.length - 1;
  const keep = ask.val || '';
  $('#dlg-box').innerHTML = '<h2 id="dlg-t">' + esc(s.title) + '</h2><div class="dlg-b" id="dlg-d">' + (s.html || '') + '</div>' +
    (s.input ? '<div class="field"><label for="dlg-in">' + esc(s.input.label) + '</label><input id="dlg-in" type="password" autocomplete="' + (s.input.auto || 'off') + '"' + (s.input.mode ? ' inputmode="' + s.input.mode + '"' : '') + ' value="' + esc(keep) + '"' + (ask.err ? ' aria-invalid="true" aria-describedby="dlg-e"' : '') + '></div>' : '') +
    '<p class="err" id="dlg-e" role="alert"' + (ask.err ? '' : ' hidden') + '>' + esc(ask.err) + '</p>' +
    '<div class="dlg-f"><button type="button" class="btn" data-act="ask-no"' + (ask.busy ? ' disabled' : '') + '>' + esc(s.no || 'ยกเลิก') + '</button>' +
    '<button type="button" class="btn ' + (s.danger ? 'danger-fill' : 'primary') + '" data-act="ask-yes"' + (ask.busy ? ' disabled aria-busy="true"' : '') + '>' + (ask.busy ? '<span class="spin"></span>' : '') + esc(ask.busy ? s.doing || 'กำลังทำรายการ…' : s.ok || (last ? 'ยืนยัน' : 'ถัดไป')) + '</button></div>';
}
on({
  'ask-no'() { if (ask && !ask.busy) closeLayer('dlg'); },
  async 'ask-yes'() {
    if (!ask || ask.busy) return;
    const s = ask.steps[ask.i], inp = $('#dlg-in');
    if (inp) { ask.val = inp.value; if (!ask.val) { ask.err = s.input.empty || 'ใส่ข้อมูลก่อน'; paintAsk(); $('#dlg-in').focus(); return; } }
    ask.err = '';
    if (ask.i < ask.steps.length - 1) { ask.i++; paintAsk(); const f = $('#dlg-in') || $('[data-act=ask-no]'); f.focus(); return; }
    const me = ask; me.busy = true; paintAsk();
    let r; try { r = await me.run(me.val); } catch (e) { r = errMsg(e); }
    if (ask !== me) return;
    me.busy = false;
    if (typeof r === 'string') { me.err = r; paintAsk(); const f = $('#dlg-in') || $('[data-act=ask-no]'); f.focus(); if (f.select) f.select(); return; }
    closeLayer('dlg');
  }
});
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'dlg-in') { ev.preventDefault(); ACT['ask-yes'](); } });
onDismiss('dlg', () => ACT['ask-no']());

/* ---------- ทำงานทีละครั้ง กันกดซ้ำ ---------- */
let trErr = k => k;                             // main.js ใส่ตัวแปลข้อความให้
export const setTrErr = f => { trErr = f; };
export function errMsg(e) {
  const c = e && e.code, m = (e && e.message) || '';
  if (c === 'P0001' && m) return trErr('srv:' + m) || m;
  if (c === '42501' || c === 'PGRST301' || (e && e.statusCode === '403')) return trErr('e.perm');
  if (/payload too large|exceeded the maximum/i.test(m)) return 'รูปใหญ่เกินไป ลองใช้รูปที่เล็กลง';
  if (/mime type|not supported/i.test(m)) return 'ไฟล์ชนิดนี้อัปโหลดไม่ได้ ใช้ JPG, PNG หรือ WebP';
  return trErr(navigator.onLine === false ? 'net.off' : 'e.net');
}
export async function guarded(key, fn) {
  if (S.busy.has(key)) return false;
  S.busy.add(key);
  try { await fn(); return true; } catch (e) { toast(errMsg(e), 'err'); return false; } finally { S.busy.delete(key); }
}
/** ปุ่มบันทึก: ระหว่างทำงานจะกดซ้ำไม่ได้และขึ้นตัวหมุน */
export async function busyBtn(b, label, fn) {
  if (!b || b.disabled) return;
  const html = b.innerHTML; b.disabled = true; b.setAttribute('aria-busy', 'true');
  const set = t => { b.innerHTML = '<span class="spin"></span>' + esc(t); }; set(label);
  try { return await fn(set); } finally { b.disabled = false; b.removeAttribute('aria-busy'); b.innerHTML = html; }
}

/* ---------- วาดใหม่โดยไม่ทำโฟกัสหาย ---------- */
export function paint(el, html) {
  if (el._html === html) return false;
  const a = document.activeElement, inside = a && a !== el && el.contains(a), d = inside ? a.dataset : null;
  const x = el.scrollLeft;
  el.innerHTML = html; el._html = html; el.scrollLeft = x;
  if (d && d.act) {
    const same = act => $$('[data-act="' + act + '"]', el).find(e => (e.dataset.id || '') === (d.id || '') && (e.dataset.k || '') === (d.k || '') && !e.disabled);
    const n = same(d.act) || (d.act === 'dec' || d.act === 'inc' ? same('inc') : null);
    if (n) n.focus({ preventScroll: true });
  }
  return true;
}

/* ---------- เสียงแจ้งเตือน (สร้างเสียงเอง ไม่ต้องโหลดไฟล์) ---------- */
let actx = null;
export const soundOn = () => LS.get('ks_snd') !== '0';
export const setSound = v => LS.set('ks_snd', v ? '1' : '0');
export function unlockSound() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { /* เบราว์เซอร์ไม่มีเสียง */ }
}
export const soundReady = () => !!actx && actx.state === 'running';
export function chime(notes = [[880, 0], [1174.7, .16]]) {
  if (!soundReady()) return false;
  const t0 = actx.currentTime + .02;
  for (const [f, dt] of notes) {
    for (const [mul, vol] of [[1, .22], [2.01, .06]]) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0, t0 + dt); g.gain.linearRampToValueAtTime(vol, t0 + dt + .012); g.gain.exponentialRampToValueAtTime(.0008, t0 + dt + .9);
      o.connect(g).connect(actx.destination); o.start(t0 + dt); o.stop(t0 + dt + .95);
    }
  }
  return true;
}
