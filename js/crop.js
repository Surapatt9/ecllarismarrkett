/* ครอปรูปเมนูก่อนอัปโหลด: ลาก ซูมสองนิ้ว ล้อเมาส์ หรือใช้คีย์บอร์ด */
import { $, $$ } from './util.js';
import { on, toast, openLayer, closeLayer, isOpen } from './ui.js';
import { canvasBlob } from './paper.js';

const C = { src: null, rot: 0, z: 1, cx: 0, cy: 0, asp: '4:3', ptrs: new Map(), pinch: null, done: null }, ASP = { '4:3': 4 / 3, '1:1': 1, free: 0 };
export const hasSrc = () => !!C.src;
export const clearSrc = () => { C.src = null; };
async function load(url) {
  const img = await new Promise((res, rej) => { const i = new Image(); if (!/^blob:/.test(url)) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}
const dim = () => { const w = C.src.width, h = C.src.height; return C.rot % 2 ? [h, w] : [w, h]; };
const center = () => { const d = dim(); C.cx = d[0] / 2; C.cy = d[1] / 2; };
const ratio = () => { const a = ASP[C.asp]; if (a) return a; const d = dim(); return d[0] / d[1]; };
function view(W, H) { const d = dim(), s = Math.max(W / d[0], H / d[1]) * C.z, hw = W / (2 * s), hh = H / (2 * s); C.cx = Math.min(Math.max(C.cx, hw), d[0] - hw); C.cy = Math.min(Math.max(C.cy, hh), d[1] - hh); return s; }
function paintTo(x, W, H, s) { const w = C.src.width, h = C.src.height, d = dim(); x.save(); x.translate(W / 2, H / 2); x.scale(s, s); x.translate(-C.cx, -C.cy); x.translate(d[0] / 2, d[1] / 2); x.rotate(C.rot * Math.PI / 2); x.drawImage(C.src, -w / 2, -h / 2); x.restore(); }
function layout() { const a = ratio(), st = $('#cr-stage'); st.style.aspectRatio = String(a); st.style.width = 'min(100%, ' + (50 * a).toFixed(2) + 'vh)'; $$('[data-act=cr-asp]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === C.asp))); }
function draw() {
  if (!C.src || !isOpen('crop-layer')) return; const st = $('#cr-stage'), cv = $('#cr-canvas'), W = st.clientWidth, H = st.clientHeight; if (!W || !H) return;
  const r = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
  const x = cv.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.fillStyle = '#EDF1E6'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high'; paintTo(x, W, H, view(W, H));
}
function zoom(z) { C.z = Math.min(4, Math.max(1, z)); $('#cr-zoom').value = C.z; draw(); }
function reset() { C.z = 1; center(); layout(); $('#cr-zoom').value = 1; requestAnimationFrame(draw); }
function show() { openLayer('crop-layer', { focus: '#cr-stage' }); $('#cr-zoom').value = C.z; layout(); requestAnimationFrame(draw); }
/** เปิดครอป เมื่อเสร็จจะเรียก done(blob) */
export async function openCrop(url, revoke, done) {
  try { C.src = await load(url); } catch (e) { toast('เปิดรูปนี้ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP', 'err'); return; } finally { if (revoke) URL.revokeObjectURL(url); }
  Object.assign(C, { rot: 0, z: 1, asp: '4:3', done }); center(); show();
}
export function recrop(done) { C.done = done; show(); }
async function finish() {
  const st = $('#cr-stage'), a = ratio(), W = a >= 1 ? 1200 : Math.round(1200 * a), H = Math.round(W / a), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; paintTo(x, W, H, view(st.clientWidth, st.clientHeight) * (W / st.clientWidth));
  let b = await canvasBlob(c, 'image/webp', .86); if (!b || b.type !== 'image/webp') b = await canvasBlob(c, 'image/jpeg', .88);
  if (!b) { toast('ครอปรูปไม่สำเร็จ ลองอีกครั้ง', 'err'); return; } closeLayer('crop-layer'); C.done(b);
}
on({ 'cr-asp'(b) { C.asp = b.dataset.k; reset(); }, 'cr-rot'() { C.rot = (C.rot + 1) % 4; reset(); }, 'cr-ok'() { finish(); } });
export function bindCrop() {
  const st = $('#cr-stage'), P = C.ptrs, dist = () => { const p = Array.from(P.values()); return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1; };
  st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) C.pinch = { d: dist(), z: C.z }; });
  st.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o || !C.src) return; const n = { x: e.clientX, y: e.clientY }; P.set(e.pointerId, n); if (P.size >= 2 && C.pinch) { zoom(C.pinch.z * dist() / C.pinch.d); return; } const s = view(st.clientWidth, st.clientHeight); C.cx -= (n.x - o.x) / s; C.cy -= (n.y - o.y) / s; draw(); });
  const up = e => { P.delete(e.pointerId); if (P.size < 2) C.pinch = null; }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  st.addEventListener('wheel', e => { if (!C.src) return; e.preventDefault(); zoom(C.z * Math.exp(-e.deltaY * .0015)); }, { passive: false });
  st.addEventListener('keydown', e => { if (!C.src) return; const s = 12 / view(st.clientWidth, st.clientHeight), k = e.key; if (k === 'ArrowLeft') C.cx -= s; else if (k === 'ArrowRight') C.cx += s; else if (k === 'ArrowUp') C.cy -= s; else if (k === 'ArrowDown') C.cy += s; else if (k === '+' || k === '=') zoom(C.z * 1.1); else if (k === '-') zoom(C.z / 1.1); else return; e.preventDefault(); draw(); });
  $('#cr-zoom').addEventListener('input', e => zoom(+e.target.value)); addEventListener('resize', draw);
}
