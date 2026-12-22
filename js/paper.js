/* เครื่องมือวาดเอกสารลงแคนวาส (ใบเสร็จ, รายงาน PDF) และบันทึกไฟล์ */
export const canvasBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));
const SANS = '"Plex Thai","Noto Sans Thai","Noto Sans SC","Noto Sans JP","PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif';
const font = (w, s, d) => w + ' ' + s + 'px ' + (d ? 'Kodchasan,' : '') + SANS;
export const INK = { ink: '#1B2A20', ink2: '#54645A', line: '#DED8C8', soft: '#EDF1E6', pine: '#2F5540', inc: '#276F43', exp: '#C97F1A', bad: '#A93A2C', warn: '#6B4A00', warnbg: '#FBEFC9', cream: '#F5ECD8', bg: '#FBF8F1' };
export async function fontsReady() {
  try { await Promise.all(['400', '500', '600'].map(w => document.fonts.load(w + ' 16px "Plex Thai"', 'กขค฿0A')).concat(['600', '700'].map(w => document.fonts.load(w + ' 16px Kodchasan', 'กขคA')))); } catch (e) { /* ใช้ฟอนต์สำรอง */ }
}
function fit(ctx, s, max) {
  s = String(s); if (!(max > 0) || ctx.measureText(s).width <= max) return s;
  const a = Array.from(s); while (a.length > 1 && ctx.measureText(a.join('') + '…').width > max) a.pop(); return a.join('') + '…';
}
export function painter(ctx) {
  return {
    ctx,
    t(s, x, y, o = {}) { ctx.font = font(o.w || 400, o.s || 11, o.d); ctx.fillStyle = o.c || INK.ink; ctx.textAlign = o.a || 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(o.max ? fit(ctx, s, o.max) : String(s), x, y); },
    l(x1, y1, x2, y2, c, dash) { ctx.save(); ctx.strokeStyle = c || INK.line; ctx.lineWidth = 1; if (dash) ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore(); },
    r(x, y, w, h, c, rad) { ctx.fillStyle = c; ctx.beginPath(); if (rad && ctx.roundRect) ctx.roundRect(x, y, w, h, rad); else ctx.rect(x, y, w, h); ctx.fill(); }
  };
}
export function newCanvas(w, h, sc) {
  const c = document.createElement('canvas'); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
  const ctx = c.getContext('2d'); ctx.scale(sc, sc); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h); return c;
}
export function saveFile(name, data) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(name) ? 'text/csv;charset=utf-8' : 'application/octet-stream' });
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
