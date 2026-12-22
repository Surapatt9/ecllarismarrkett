/* หลังบ้าน: จัดการเมนู เมนูแนะนำ และตั้งค่าร้าน */
import { $, $$, esc, num, baht, ico } from './util.js';
import { S, ARTS, DEF_NAME, DEF_TAG } from './state.js';
import { on, toast, guarded, busyBtn, paint, openLayer, closeLayer, confirmBox, soundOn, setSound, unlockSound, chime } from './ui.js';
import { sb, ok, sched, BUCKET, loadMenu, loadSettings, ppDigits, ppValid, promptPayPayload, qrSvg } from './data.js';
import { pic, artImg, hotItems } from './shop.js';
import { loadPin } from './books.js';
import { openCrop, recrop, hasSrc, clearSrc } from './crop.js';

/* ================= แปลภาษาอัตโนมัติ (MyMemory) ================= */
const TL = ['en', 'zh', 'ja'], TNAME = { en: 'English', zh: '中文', ja: '日本語' }, TCODE = { en: 'en', zh: 'zh-CN', ja: 'ja' }, cache = {}, THAI = /[\u0E00-\u0E7F]/;
const plain = t => { try { return new DOMParser().parseFromString(t, 'text/html').documentElement.textContent || t; } catch (e) { return t; } };
async function translate(text, l) {
  const key = l + '|' + text; if (cache[key]) return cache[key]; const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch('https://api.mymemory.translated.net/get?langpair=th|' + TCODE[l] + '&q=' + encodeURIComponent(text), { signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }), j = await r.json(), t = plain(String((j && j.responseData && j.responseData.translatedText) || '')).trim();
    if (!r.ok || num(j.responseStatus) !== 200 || !t || /MYMEMORY WARNING|QUERY LENGTH|INVALID LANGUAGE/i.test(t)) throw new Error('tr'); return (cache[key] = t);
  } finally { clearTimeout(tm); }
}
const fld = (p, l, k) => $('#' + p + '-' + l + '-' + k);
const trBox = (p, F) => TL.map(l => '<fieldset><legend>' + TNAME[l] + '</legend>' + F.map(f => '<div class="field"><label for="' + p + '-' + l + '-' + f[0] + '">' + f[1] + '</label><input id="' + p + '-' + l + '-' + f[0] + '" maxlength="' + f[2] + '" lang="' + l + '"></div>').join('') + '</fieldset>').join('');
function fillTr(p, src, keys) { TL.forEach(l => { const t = (src && src[l]) || {}; keys.forEach(k => { fld(p, l, k).value = t[k] || ''; }); }); }
function readTr(p, keys) { const o = {}; TL.forEach(l => { const t = {}; keys.forEach(k => { const v = fld(p, l, k).value.trim(); if (v) t[k] = v; }); if (Object.keys(t).length) o[l] = t; }); return o; }
/** ข้อความไทยเปลี่ยนแล้วแต่คำแปลยังเป็นของเดิม ให้ล้างเพื่อแปลใหม่ คำแปลที่ผู้ดูแลเพิ่งแก้เองจะไม่ถูกแตะ */
function dropStale(p, keys, was, now, old) { keys.forEach(k => { if ((was[k] || '') === (now[k] || '')) return; TL.forEach(l => { const e = fld(p, l, k), o = (old && old[l] && old[l][k]) || ''; if (e.value.trim() === o) e.value = ''; }); }); }
async function autoTr(p, keys, src) {
  const jobs = []; TL.forEach(l => keys.forEach(k => { const e = fld(p, l, k), v = String(src[k] || '').trim(); if (v && THAI.test(v) && !e.value.trim()) jobs.push(translate(v, l).then(t => { if (!e.value.trim()) e.value = t.slice(0, e.maxLength > 0 ? e.maxLength : 200); return 1; }, () => 0)); }));
  const r = await Promise.all(jobs), n = r.filter(Boolean).length; return { n, fail: r.length - n };
}

/* ================= รายการเมนู ================= */
export function renderMenuAdmin() {
  renderHot(); const on_ = S.menu.filter(m => m.available).length; $('#ma-n').textContent = S.got.menu ? S.menu.length + ' เมนู เปิดขาย ' + on_ : '';
  const box = $('#menu-admin'); if (!S.got.menu) { paint(box, '<li class="ma sk"></li>'.repeat(3)); return; }
  paint(box, S.menu.length ? S.menu.map(m => {
    const id = esc(m.id), n = esc(m.name);
    return '<li class="ma' + (m.available ? '' : ' off') + '"><span class="ma-i">' + pic(m, '96px') + '</span><div class="ma-t"><b>' + n + '</b><small>' + (m.desc ? esc(m.desc) : 'ยังไม่มีคำอธิบาย') + '</small><span class="price">' + baht(m.price) + '</span></div>' +
      '<div class="ma-c"><label class="sw"><input type="checkbox" role="switch" data-act="menu-toggle" data-id="' + id + '"' + (m.available ? ' checked' : '') + ' aria-label="เปิดขาย ' + n + '"><i></i><span>' + (m.available ? 'พร้อมขาย' : 'หมด') + '</span></label>' +
      '<div class="ma-b"><button type="button" class="btn sm" data-act="menu-edit" data-id="' + id + '">' + ico('edit') + 'แก้ไข</button><button type="button" class="icon-btn quiet" data-act="menu-del" data-id="' + id + '" aria-label="ลบ ' + n + '">' + ico('trash') + '</button></div></div></li>';
  }).join('') : '<li class="empty"><p>ยังไม่มีเมนู</p><button type="button" class="btn primary" data-act="menu-new">' + ico('plus') + 'เพิ่มเมนูแรก</button></li>');
}
/* ---------- ลำดับเมนูแนะนำ ---------- */
const order = () => (S.settings.hotOrder || []).filter(id => S.menu.some(m => m.id === id));
function renderHot() {
  const man = S.settings.hotMode === 'manual', l = order().map(id => S.menu.find(m => m.id === id)), b = (i, a, ic, t, dis) => '<button type="button" class="icon-btn quiet" data-act="' + a + '" data-k="' + i + '" aria-label="' + t + '"' + (dis ? ' disabled' : '') + '>' + ico(ic) + '</button>';
  $$('[data-act=hot-mode]').forEach(e => e.setAttribute('aria-pressed', String((e.dataset.k === 'manual') === man)));
  if (!man) { const a = hotItems(); paint($('#hot-ed'), '<p class="hint">เรียงตามยอดขาย 30 วันล่าสุด เมนูที่ยังไม่มียอดขายจะขึ้นเป็น “เมนูแนะนำ”</p><ol class="hot-l">' + a.map(x => '<li><b class="n">' + (x.rank || '–') + '</b><span class="ln-i">' + pic(x.m, '48px') + '</span><span class="hot-n">' + esc(x.m.name) + '<small>' + (x.sold ? 'ขายแล้ว ' + x.sold + ' ชิ้น' : 'ยังไม่มียอดขาย') + '</small></span></li>').join('') + '</ol>'); return; }
  const rest = S.menu.filter(m => !l.includes(m));
  paint($('#hot-ed'), '<p class="hint">อันดับ 1 จะขึ้นเป็นภาพใหญ่หน้าร้าน เลือกได้ไม่เกิน 5 เมนู</p>' + (l.length ? '<ol class="hot-l">' + l.map((m, i) => '<li><b class="n">' + (i + 1) + '</b><span class="ln-i">' + pic(m, '48px') + '</span><span class="hot-n">' + esc(m.name) + (m.available ? '' : '<small>หมด ลูกค้าไม่เห็น</small>') + '</span><span class="hot-b">' + b(i, 'hot-up', 'up', 'เลื่อน ' + esc(m.name) + ' ขึ้น', !i) + b(i, 'hot-down', 'dn', 'เลื่อน ' + esc(m.name) + ' ลง', i === l.length - 1) + b(i, 'hot-del', 'x', 'เอา ' + esc(m.name) + ' ออก') + '</span></li>').join('') + '</ol>' : '<p class="empty sm">ยังไม่ได้เลือกเมนู ตอนนี้หน้าร้านเรียงตามยอดขายให้</p>') +
    (l.length < 5 && rest.length ? '<div class="hot-add"><label class="sr" for="hot-pick">เมนูที่จะเพิ่ม</label><select id="hot-pick">' + rest.map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('') + '</select><button type="button" class="btn" data-act="hot-add">' + ico('plus') + 'เพิ่ม</button></div>' : ''));
}
const saveHot = (mode, o) => guarded('hot', async () => { ok(await sb.from('settings').update({ hot_mode: mode, hot_order: o, updated_at: new Date().toISOString() }).eq('id', 1)); S.settings.hotMode = mode; S.settings.hotOrder = o; renderHot(); toast('บันทึกเมนูแนะนำแล้ว', 'ok'); });
const move = (b, d) => { const o = order(), i = num(b.dataset.k), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; saveHot('manual', o); };

/* ================= ฟอร์มเมนู ================= */
const MF = ['name', 'desc', 'line']; let edit = null, im = { mode: 'keep' };
const dropImg = () => { if (im.url) URL.revokeObjectURL(im.url); };
function openForm(m) {
  edit = m || null; dropImg(); im = { mode: 'keep' }; clearSrc();
  $('#mf-title').textContent = m ? 'แก้ไข ' + m.name : 'เพิ่มเมนูใหม่'; $('#mf-name').value = m ? m.name : ''; $('#mf-desc').value = m ? m.desc : ''; $('#mf-price').value = m ? m.price : ''; $('#mf-line').value = m ? m.line : ''; fillTr('mf', m && m.i18n, MF);
  const art = m && ARTS[m.art] ? m.art : 'plain'; $$('input[name=mf-art]').forEach(r => { r.checked = r.value === art; }); $('#mf-tr').open = false; $('#mf-err').hidden = true; $$('#menu-form [aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  $('#mf-del').hidden = !m; paintImg(); openLayer('menu-layer', { focus: m ? '#mf-close' : '#mf-name', onClose: () => { dropImg(); im = { mode: 'keep' }; edit = null; clearSrc(); } });
}
const artNow = () => { const r = $('input[name=mf-art]:checked'); return r ? r.value : 'plain'; };
function paintImg() {
  const has = im.mode === 'new' || (im.mode === 'keep' && edit && edit.imgUrl), p = $('#mf-prev'); p.classList.toggle('has-ph', !!has);
  if (im.mode === 'new') { const i = document.createElement('img'); i.alt = ''; i.src = im.url; i.className = 'ph'; p.replaceChildren(i); } else p.innerHTML = has ? pic(edit, '320px', true) : artImg(artNow(), '320px', true);
  $('#mf-pick-t').textContent = has ? 'เปลี่ยนรูป' : 'อัปโหลดรูปจริง'; $('#mf-crop').hidden = $('#mf-noimg').hidden = !has; $('#mf-arts').hidden = !!has;
}
const gotBlob = b => { dropImg(); im = { mode: 'new', blob: b, url: URL.createObjectURL(b) }; paintImg(); };
async function saveMenu(ev) {
  ev.preventDefault(); const n = $('#mf-name'), p = $('#mf-price'), er = $('#mf-err'), name = n.value.trim(), price = Math.round(num(p.value) * 100) / 100; [n, p].forEach(e => e.removeAttribute('aria-invalid'));
  const bad = !name ? [n, 'ใส่ชื่อเมนูก่อน'] : p.value.trim() === '' || !(price >= 0) ? [p, 'ใส่ราคาเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'] : null; er.hidden = !bad; if (bad) { er.textContent = bad[1]; bad[0].setAttribute('aria-invalid', 'true'); bad[0].focus(); return; }
  const cur = edit, id = cur ? cur.id : crypto.randomUUID ? crypto.randomUUID() : null, src = { name, desc: $('#mf-desc').value.trim(), line: $('#mf-line').value.trim() }; let warn = 0;
  await busyBtn($('#mf-save'), 'กำลังแปลภาษา…', set => guarded('menu', async () => {
    if (cur) dropStale('mf', MF, { name: cur.name, desc: cur.desc, line: cur.line }, src, cur.i18n); warn = (await autoTr('mf', MF, src)).fail;
    const row = { name, descr: src.desc, line: src.line, price, art: artNow(), i18n: readTr('mf', MF), available: cur ? cur.available : true, sort: cur ? cur.sort : S.menu.reduce((a, m) => Math.max(a, m.sort), 0) + 1 }, old = cur ? cur.img : ''; let img = old;
    if (im.mode === 'new') { set('กำลังอัปโหลดรูป…'); const path = 'menu/' + (id || 'x') + '-' + Date.now().toString(36) + (im.blob.type === 'image/webp' ? '.webp' : '.jpg'); ok(await sb.storage.from(BUCKET).upload(path, im.blob, { contentType: im.blob.type || 'image/jpeg', upsert: false })); img = path; } else if (im.mode === 'remove') img = '';
    set('กำลังบันทึก…'); row.img_path = img || null; if (cur) ok(await sb.from('menu').update(row).eq('id', cur.id)); else { if (id) row.id = id; ok(await sb.from('menu').insert(row)); }
    if (old && old !== img) sb.storage.from(BUCKET).remove([old]).catch(() => {}); await loadMenu(); closeLayer('menu-layer'); toast(warn ? 'บันทึก “' + name + '” แล้ว แต่แปลบางภาษาไม่สำเร็จ บันทึกอีกครั้งเพื่อลองแปลใหม่' : 'บันทึก “' + name + '” แล้ว', warn ? 'info' : 'ok');
  }));
}
const askDel = m => confirmBox({ title: 'ลบเมนู “' + m.name + '”?', html: '<p>ลูกค้าจะไม่เห็นเมนูนี้อีก ยอดขายและออเดอร์เก่ายังอยู่</p><p class="hint">ถ้าแค่ของหมดชั่วคราว ให้ปิดสวิตช์ “พร้อมขาย” แทน</p>', ok: 'ลบเมนู', no: 'เก็บไว้', danger: true }, async () => { ok(await sb.from('menu').delete().eq('id', m.id)); if (m.img) sb.storage.from(BUCKET).remove([m.img]).catch(() => {}); await loadMenu(); closeLayer('menu-layer'); toast('ลบ “' + m.name + '” แล้ว', 'ok'); });
const byId = b => S.menu.find(m => m.id === b.dataset.id);

/* ================= ตั้งค่าร้าน ================= */
const dirty = {}; let taps = [];
export function hidePinCard() { const c = $('#pin-card'); if (c) c.hidden = true; }
export function renderSettings() {
  const s = S.settings, put = (id, v) => { const e = $(id); if (!dirty[id] && document.activeElement !== e) e.value = v || ''; }; put('#s-name', s.name); put('#s-tag', s.tagline); put('#s-pp', s.promptpay); if (!dirty.tr) fillTr('s', s.i18n, ['name', 'tag']);
  $('#acct-email').textContent = (S.session && S.session.user && S.session.user.email) || ''; $('#s-snd').checked = soundOn(); paintPay(); paintPin();
}
function paintPay() {
  const v = $('#s-pp').value, d = ppDigits(v), good = ppValid(v), changed = d !== ppDigits(S.settings.promptpay), bad = d && !good;
  paint($('#pay-state'), good ? '<span class="pill t-go">' + ico('ok') + (changed ? 'จะเปิดรับหลังบันทึก' : 'เปิดรับอยู่') + '</span>' : '<span class="pill t-x">' + ico('no') + (bad ? 'เลขยังไม่ครบ' : 'ปิดอยู่ ใส่เลขเพื่อเปิด') + '</span>');
  paint($('#pay-qr'), good ? qrSvg(promptPayPayload(v, 1), 'QR ทดสอบ 1 บาท') + '<p class="hint">QR ทดสอบยอด 1 บาท สแกนด้วยแอปธนาคารแล้วตรวจว่าชื่อบัญชีเป็นของร้าน ไม่ต้องโอนจริง</p>' : '<p class="empty sm">' + ico('qr') + ' ใส่เลขพร้อมเพย์แล้ว QR ทดสอบจะขึ้นที่นี่</p>');
}
function paintPin() { $('#pin-st').textContent = S.hasPin == null ? '' : S.hasPin ? 'ตั้งรหัสไว้แล้ว' : 'ยังไม่ได้ตั้ง ตอนนี้ใช้รหัสผ่านบัญชีแทน'; $('#pin-del').hidden = !S.hasPin; $('#pin-save').textContent = S.hasPin ? 'เปลี่ยนรหัส' : 'บันทึกรหัส'; }
/* กดบันทึกการตั้งค่า 5 ครั้งติดกัน จะเปิดกล่องตั้งรหัสเคลียร์ยอดที่ซ่อนไว้ */
function countTap() { const t = Date.now(); taps = taps.filter(x => t - x < 6000).concat(t); if (taps.length < 5) return; taps = []; const c = $('#pin-card'); c.hidden = false; c.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('#pin-new').focus({ preventScroll: true }), 350); }
async function saveSettings(ev) {
  ev.preventDefault(); countTap(); const n = $('#s-name'), pp = ppDigits($('#s-pp').value), er = $('#s-err'), name = n.value.trim(), tag = $('#s-tag').value.trim(); [n, $('#s-pp')].forEach(e => e.removeAttribute('aria-invalid'));
  const bad = !name ? [n, 'ใส่ชื่อร้านก่อน'] : pp && !ppValid(pp) ? [$('#s-pp'), 'เลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลักที่ขึ้นต้นด้วย 0 หรือเลข 13 หลัก'] : null; er.hidden = !bad; if (bad) { er.textContent = bad[1]; bad[0].setAttribute('aria-invalid', 'true'); bad[0].focus(); return; }
  if (S.busy.has('settings')) return;
  await busyBtn($('#s-save'), 'กำลังบันทึก…', () => guarded('settings', async () => {
    const K = ['name', 'tag'], old = S.settings, src = { name, tag: tag || DEF_TAG }; dropStale('s', K, { name: old.name || DEF_NAME, tag: old.tagline || DEF_TAG }, src, old.i18n);
    if (!THAI.test(name)) TL.forEach(l => { fld('s', l, 'name').value = ''; }); await autoTr('s', K, src);
    ok(await sb.from('settings').update({ name, tagline: src.tag, i18n: readTr('s', K), promptpay: pp, updated_at: new Date().toISOString() }).eq('id', 1)); Object.keys(dirty).forEach(k => delete dirty[k]); await loadSettings(); toast('บันทึกการตั้งค่าแล้ว', 'ok');
  }));
}
async function savePin(del) {
  const e = $('#pin-err'), show = (m, f) => { e.textContent = m; e.hidden = !m; if (f) $(f).focus(); }, a = del ? '' : $('#pin-new').value.trim(), b = $('#pin-new2').value.trim(), pw = $('#pin-acct').value, em = S.session && S.session.user && S.session.user.email;
  if (!del && (a.length < 4 || a.length > 20)) return show('รหัสต้องยาว 4–20 ตัว', '#pin-new'); if (!del && a !== b) return show('รหัสสองช่องไม่ตรงกัน', '#pin-new2'); if (!pw) return show('ใส่รหัสผ่านบัญชีผู้ดูแลก่อน', '#pin-acct'); show('');
  await busyBtn($(del ? '#pin-del' : '#pin-save'), 'กำลังบันทึก…', () => guarded('pin', async () => { const r = await sb.auth.signInWithPassword({ email: em, password: pw }); if (r.error) { show('รหัสผ่านบัญชีไม่ถูกต้อง', '#pin-acct'); return; } const s = await sb.rpc('set_wipe_pin', { p_pin: a }); if (s.error) { show(s.error.message || 'บันทึกไม่สำเร็จ'); return; } S.hasPin = !!s.data; ['#pin-new', '#pin-new2', '#pin-acct'].forEach(x => { $(x).value = ''; }); toast(del ? 'ยกเลิกรหัสเคลียร์ยอดแล้ว' : 'บันทึกรหัสเคลียร์ยอดแล้ว', 'ok'); })); paintPin();
}

on({
  'menu-new'() { openForm(null); }, 'menu-edit'(b) { const m = byId(b); if (m) openForm(m); }, 'menu-del'(b) { const m = byId(b); if (m) askDel(m); }, 'mf-del'() { if (edit) askDel(edit); },
  async 'menu-toggle'(b) { const m = byId(b); if (!m) return; const on_ = !m.available; await guarded('t:' + m.id, async () => { ok(await sb.from('menu').update({ available: on_ }).eq('id', m.id)); await loadMenu(); toast(on_ ? 'เปิดขาย “' + m.name + '” แล้ว' : '“' + m.name + '” ขึ้นว่าหมดแล้ว', 'ok'); }); $('#menu-admin')._html = ''; renderMenuAdmin(); },
  'hot-mode'(b) { if (b.dataset.k === 'auto') { saveHot('auto', order()); return; } let o = order(); if (!o.length) o = hotItems().filter(x => x.rank).map(x => x.m.id); saveHot('manual', o); },
  'hot-up'(b) { move(b, -1); }, 'hot-down'(b) { move(b, 1); }, 'hot-del'(b) { const o = order(); o.splice(num(b.dataset.k), 1); saveHot('manual', o); }, 'hot-add'() { const o = order(), v = $('#hot-pick').value; if (v && o.length < 5 && !o.includes(v)) saveHot('manual', o.concat(v)); },
  'mf-pick'() { $('#mf-file').click(); }, 'mf-crop'() { if (im.mode === 'new' && hasSrc()) recrop(gotBlob); else if (edit && edit.imgUrl) openCrop(edit.imgUrl, false, gotBlob); }, 'mf-noimg'() { dropImg(); im = { mode: 'remove' }; paintImg(); },
  'mf-autotr'(b) { busyBtn(b, 'กำลังแปล…', async () => { const r = await autoTr('mf', MF, { name: $('#mf-name').value, desc: $('#mf-desc').value, line: $('#mf-line').value }); toast(r.fail ? 'แปลไม่สำเร็จ ' + r.fail + ' ช่อง ลองใหม่อีกครั้ง' : r.n ? 'แปลแล้ว ' + r.n + ' ช่อง ตรวจดูก่อนบันทึก' : 'ไม่มีช่องว่างให้แปล', r.fail ? 'err' : 'ok'); }); },
  'pin-del'() { savePin(true); }, 'snd-test'() { unlockSound(); setTimeout(() => { if (!chime()) toast('เบราว์เซอร์นี้เปิดเสียงไม่ได้', 'err'); }, 80); }
});
export function bindSetup() {
  $('#mf-trs').innerHTML = trBox('mf', [['name', 'ชื่อเมนู', 40], ['desc', 'คำอธิบาย', 90], ['line', 'ประเภท', 40]]); $('#s-trs').innerHTML = trBox('s', [['name', 'ชื่อร้าน', 30], ['tag', 'คำใต้ชื่อร้าน', 40]]);
  $('#mf-arts-l').innerHTML = Object.keys(ARTS).map(k => '<label class="art"><input type="radio" name="mf-art" value="' + k + '"><span>' + artImg(k, '84px') + '<b>' + ARTS[k] + '</b></span></label>').join('');
  $('#mf-arts-l').addEventListener('change', paintImg); $('#menu-form').addEventListener('submit', saveMenu); $('#mf-file').addEventListener('change', ev => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (f) openCrop(URL.createObjectURL(f), true, gotBlob); });
  $('#set-form').addEventListener('submit', saveSettings); $('#pin-form').addEventListener('submit', ev => { ev.preventDefault(); savePin(false); });
  ['#s-name', '#s-tag', '#s-pp'].forEach(id => $(id).addEventListener('input', () => { dirty[id] = true; if (id === '#s-pp') paintPay(); })); $('#s-trs').addEventListener('input', () => { dirty.tr = true; });
  $('#s-snd').addEventListener('change', ev => { setSound(ev.target.checked); sched(); if (ev.target.checked) { unlockSound(); setTimeout(chime, 60); } }); loadPin().then(paintPin).catch(() => {});
}
