/* โครง HTML ของหลังบ้าน แยกออกมาเพื่อให้หน้าของลูกค้าไม่ต้องโหลดส่วนนี้เลย */
import { ico } from './util.js';

const x = '<button type="button" class="icon-btn" data-act="dismiss" aria-label="ปิด"';
const field = (id, label, input, extra = '') => '<div class="field"><label for="' + id + '">' + label + '</label>' + input + extra + '</div>';
const tab = (k, ic, t, short, extra = '') => '<a href="#admin/' + k + '" data-tab="' + k + '">' + ico(ic) + '<span class="tl">' + t + '</span><span class="ts" aria-hidden="true">' + short + '</span>' + extra + '</a>';
const legend = '<i style="background:var(--c-inc)"></i>รายรับ<i style="background:var(--c-exp)"></i>รายจ่าย';

export const ADMIN_HTML =
`<div class="ad-wait" id="ad-wait" role="status"><span class="spin"></span>กำลังตรวจสิทธิ์…</div>

<main class="login" id="ad-login" hidden>
  <div class="login-c">
    <svg class="login-m" aria-hidden="true"><use href="#g-logo"/></svg>
    <h1>หลังบ้าน <span data-shop-name></span></h1>
    <form id="login-form" autocomplete="on" novalidate>
      ${field('l-email', 'อีเมล', '<input id="l-email" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false">')}
      <div class="field"><label for="l-pass">รหัสผ่าน</label><div class="pw"><input id="l-pass" name="password" type="password" autocomplete="current-password"><button type="button" class="icon-btn quiet" data-act="pw-eye" aria-label="แสดงรหัสผ่าน">${ico('eye')}</button></div></div>
      <p class="err" id="l-err" role="alert" hidden></p>
      <button type="submit" class="btn primary lg wide" id="l-btn">เข้าสู่ระบบ</button>
    </form>
    <div id="not-admin" hidden><p class="note warn"><b>บัญชีนี้ยังไม่ได้เป็นผู้ดูแล</b> ให้เจ้าของร้านเพิ่มบัญชีนี้ในตาราง admins ของ Supabase แล้วเปิดหน้านี้ใหม่</p><button type="button" class="btn wide" data-act="logout">ออกจากระบบ</button></div>
  </div>
</main>

<div class="ad" id="ad-app" hidden>
  <aside class="side">
    <div class="side-b"><svg aria-hidden="true"><use href="#g-logo"/></svg><b data-shop-name></b></div>
    <nav aria-label="เมนูหลังบ้าน">
      ${tab('dash', 'dash', 'ภาพรวม', 'ภาพรวม')}
      ${tab('orders', 'orders', 'ออเดอร์', 'ออเดอร์', '<b class="n" id="n-orders" hidden></b>')}
      ${tab('sum', 'money', 'รายรับรายจ่าย', 'การเงิน')}
      ${tab('menu', 'sando', 'เมนู', 'เมนู')}
      ${tab('set', 'gear', 'ตั้งค่า', 'ตั้งค่า')}
    </nav>
    <div class="side-f"><a href="./" target="_blank" rel="noopener">${ico('shop')}<span class="tl">เปิดหน้าร้าน</span></a><button type="button" data-act="logout">${ico('out')}<span class="tl">ออกจากระบบ</span></button></div>
  </aside>
  <main class="ad-main">
    <header class="ad-h"><div><h1 id="ad-title"></h1><p id="ad-date"></p></div><a class="btn sm shop-l" href="./" target="_blank" rel="noopener">${ico('shop')}<span>หน้าร้าน</span></a><button type="button" class="btn sm snd" id="snd" data-act="snd" title="เสียงเตือนออเดอร์ใหม่"></button></header>

    <section class="pn" id="p-dash" aria-label="ภาพรวม" hidden>
      <div class="dash">
        <section class="card d-sales" aria-labelledby="ds-h">
          <div class="d-sales-t"><h2 id="ds-h">ยอดขายวันนี้</h2><p class="fig" id="d-sales">฿0</p><p class="hint" id="d-cmp"></p><dl class="mini-kv" id="d-pay"></dl></div>
          <div class="d-hours"><h3>รายรับรายชั่วโมง</h3><div id="d-hours"></div></div>
        </section>
        <section class="card d-flow" aria-labelledby="df-h"><h2 id="df-h">ออเดอร์วันนี้ <span class="n" id="d-n">0</span></h2><ul id="d-flow"></ul></section>
        <section class="card d-money" aria-labelledby="dm-h">
          <div class="card-h"><h2 id="dm-h">รายรับรายจ่าย</h2><div class="chips" id="d-range" role="group" aria-label="ช่วงเวลา"></div></div>
          <dl class="eq" id="d-eq"></dl>
          <div class="ch-h"><h3 id="d-ch-t"></h3><span class="lgd">${legend}</span></div><div id="d-chart"></div>
        </section>
        <section class="card d-best" aria-labelledby="db-h"><h2 id="db-h">เมนูขายดี</h2><div id="d-items"></div><dl class="mini-kv" id="d-more"></dl></section>
        <section class="card d-last" aria-labelledby="dl-h"><div class="card-h"><h2 id="dl-h">ออเดอร์ล่าสุด</h2><a class="link" href="#admin/orders">ดูทั้งหมด</a></div><ul id="d-last"></ul></section>
      </div>
    </section>

    <section class="pn" id="p-orders" aria-label="ออเดอร์" hidden>
      <div class="obar">
        <div class="seg" role="group" aria-label="ช่วงเวลา"><button type="button" id="om-today" data-act="ord-mode" data-k="today" aria-pressed="true">วันนี้</button><button type="button" id="om-past" data-act="ord-mode" data-k="past" aria-pressed="false">ย้อนหลัง</button></div>
        <input type="date" id="h-date" aria-label="วันที่ของออเดอร์ย้อนหลัง" hidden>
        <div class="srch">${ico('search')}<input type="search" id="ord-q" aria-label="ค้นหาออเดอร์" placeholder="ค้นหาเลขคิว ชื่อ หรือเมนู" autocomplete="off" enterkeyhint="search"></div>
        <button type="button" class="btn clr" id="clr-open" data-act="clr-open"></button>
      </div>
      <div class="chips scroll" id="ord-chips" role="group" aria-label="กรองตามสถานะ"></div>
      <p class="ord-info" id="ord-info" role="status" hidden></p>
      <div id="ord-list"></div>
    </section>

    <section class="pn" id="p-sum" aria-label="รายรับรายจ่าย" hidden>
      <div class="subtabs" role="tablist" aria-label="ส่วนของรายรับรายจ่าย"><button type="button" role="tab" id="mt-over" aria-controls="mn-over" data-act="money-tab" data-k="over">สรุป</button><button type="button" role="tab" id="mt-exp" aria-controls="mn-exp" data-act="money-tab" data-k="exp">รายจ่าย</button><button type="button" role="tab" id="mt-close" aria-controls="mn-close" data-act="money-tab" data-k="close">ปิดยอดและเคลียร์ยอด</button></div>
      <p class="note warn" id="demo-note" hidden>ยอดนี้รวมข้อมูลตัวอย่าง <b id="demo-n"></b> รายการ <button type="button" class="link" data-act="demo-clear">ล้างข้อมูลตัวอย่าง</button></p>
      <div class="flt" id="mn-filter">
        <div class="chips scroll" id="mn-range" role="group" aria-label="ช่วงเวลา"></div>
        <div class="flt-c" id="mn-custom" hidden><label for="r-from">ตั้งแต่</label><input type="date" id="r-from"><label for="r-to">ถึง</label><input type="date" id="r-to"></div>
        <p class="flt-p" id="mn-period" role="status"></p>
        <div class="flt-d" id="mn-dl"><button type="button" class="btn sm" data-act="pdf">${ico('dl')}รายงาน PDF</button><button type="button" class="btn sm" data-act="export">${ico('dl')}ไฟล์ CSV</button></div>
      </div>
      <div id="mn-over" role="tabpanel" aria-labelledby="mt-over">
        <section class="card m-eq" aria-label="รายรับหักรายจ่าย"><dl class="eq lg" id="mn-eq"></dl></section>
        <section class="card" aria-labelledby="ch-title"><div class="card-h"><h2 id="ch-title"></h2><span class="lgd" id="ch-legend">${legend}</span><button type="button" class="btn sm" id="btn-table" data-act="toggle-table"></button></div><div id="ch-main"></div></section>
        <dl class="kpi" id="mn-kpi"></dl>
        <div class="cols3"><section class="card" aria-labelledby="mi-h"><h2 id="mi-h">เมนูขายดี</h2><div id="ch-items"></div></section><section class="card" aria-labelledby="mp-h"><h2 id="mp-h">วิธีชำระเงิน</h2><div id="ch-pay"></div></section><section class="card" aria-labelledby="mc-h"><h2 id="mc-h">รายจ่ายตามหมวด</h2><div id="ch-cats"></div></section></div>
      </div>
      <div id="mn-exp" role="tabpanel" aria-labelledby="mt-exp" hidden>
        <div class="two">
          <section class="card" aria-labelledby="ex-h"><h2 id="ex-h">บันทึกรายจ่าย</h2>
            <form id="exp-form" autocomplete="off" novalidate>
              ${field('e-amt', 'จำนวนเงิน (บาท)', '<input id="e-amt" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0">')}
              <div class="row2">${field('e-date', 'วันที่', '<input id="e-date" type="date">')}${field('e-cat', 'หมวด', '<select id="e-cat"></select>')}</div>
              ${field('e-note', 'รายละเอียด <small>(ไม่บังคับ)</small>', '<input id="e-note" maxlength="60" placeholder="เช่น ซื้อสตรอว์เบอร์รีที่ตลาด">')}
              <p class="err" id="e-err" role="alert" hidden></p>
              <button type="submit" class="btn primary wide" id="e-save">บันทึกรายจ่าย</button>
            </form>
          </section>
          <section class="card" aria-labelledby="el-h"><div class="card-h"><h2 id="el-h">รายการรายจ่าย</h2><b class="ex-tot" id="exp-total"></b></div><ul class="exl" id="exp-list"></ul></section>
        </div>
      </div>
      <div id="mn-close" role="tabpanel" aria-labelledby="mt-close" hidden>
        <div class="two">
          <section class="card" aria-labelledby="cl-h"><div class="card-h"><h2 id="cl-h">ปิดยอดประจำวัน</h2><span id="cl-badge"></span></div>
            <div class="row2">${field('c-date', 'วันที่ปิดยอด', '<input id="c-date" type="date">')}${field('c-cash', 'เงินสดที่นับได้ <small>(ไม่บังคับ)</small>', '<input id="c-cash" type="number" inputmode="decimal" min="0" step="0.01" placeholder="บาท">')}</div>
            <dl class="kv" id="cl-stats"></dl><div id="cl-msg"></div>
            ${field('c-note', 'หมายเหตุ <small>(ไม่บังคับ)</small>', '<input id="c-note" maxlength="200" placeholder="เช่น ทอนเงินผิด 5 บาท">')}
            <div class="btns"><button type="button" class="btn primary" id="cl-btn" data-act="close-day">ปิดยอด</button><button type="button" class="btn danger" id="cl-undo" data-act="close-undo" hidden>เคลียร์ยอด</button></div>
          </section>
          <section class="card" aria-labelledby="ch-h"><h2 id="ch-h">ประวัติปิดยอด</h2><div id="cl-list"></div></section>
        </div>
        <section class="card wipe" aria-labelledby="wp-h"><div><h2 id="wp-h">เคลียร์ยอดทั้งหมด 30 วัน</h2><p>ลบออเดอร์ รายจ่าย และยอดที่ปิดไว้ของ 30 วันล่าสุด เมนูและการตั้งค่าร้านยังอยู่ ใช้ตอนเริ่มขายจริงหรือล้างข้อมูลทดลอง</p></div><button type="button" class="btn danger" data-act="wipe-start">${ico('trash')}เคลียร์ยอดทั้งหมด 30 วัน</button></section>
      </div>
    </section>

    <section class="pn" id="p-menu" aria-label="เมนู" hidden>
      <div class="mn-2">
        <div><div class="pn-h"><p id="ma-n" role="status"></p><button type="button" class="btn primary" data-act="menu-new">${ico('plus')}เพิ่มเมนู</button></div><ul class="ma-l" id="menu-admin"></ul></div>
        <section class="card hot" aria-labelledby="hot-h"><h2 id="hot-h">เมนูแนะนำหน้าร้าน</h2><div class="seg wide" role="group" aria-label="วิธีเรียงลำดับ"><button type="button" data-act="hot-mode" data-k="auto">ตามยอดขาย</button><button type="button" data-act="hot-mode" data-k="manual">จัดเอง</button></div><div id="hot-ed"></div></section>
      </div>
    </section>

    <section class="pn" id="p-set" aria-label="ตั้งค่า" hidden>
      <div class="set">
        <form id="set-form" autocomplete="off" novalidate>
          <section class="card" aria-labelledby="se-1"><h2 id="se-1">ข้อมูลร้าน</h2>
            ${field('s-name', 'ชื่อร้าน', '<input id="s-name" maxlength="30">')}
            ${field('s-tag', 'คำอธิบายใต้ชื่อร้าน', '<input id="s-tag" maxlength="40" placeholder="แซนด์วิชครีมญี่ปุ่น">')}
            <details class="trs" id="s-tr"><summary>${ico('lang')}<span>คำแปลภาษาอื่น <small>แปลให้อัตโนมัติตอนบันทึก</small></span>${ico('down')}</summary><div class="trs-b" id="s-trs"></div></details>
          </section>
          <section class="card" aria-labelledby="se-2"><div class="card-h"><h2 id="se-2">รับเงินด้วย QR พร้อมเพย์</h2><span id="pay-state"></span></div>
            <div class="pp"><div>${field('s-pp', 'เลขพร้อมเพย์', '<input id="s-pp" inputmode="numeric" maxlength="17" placeholder="เบอร์มือถือ 10 หลัก หรือเลข 13 หลัก">', '<p class="hint">เลขนี้อยู่ใน QR ที่ลูกค้าเห็น ใช้เบอร์มือถือหรือเลขผู้เสียภาษีของร้านจะปลอดภัยกว่าเลขบัตรประชาชน เว้นว่างไว้เพื่อปิดการรับเงินด้วย QR</p>')}</div><div class="pay-qr" id="pay-qr"></div></div>
          </section>
          <div class="set-f"><p class="err" id="s-err" role="alert" hidden></p><button type="submit" class="btn primary lg" id="s-save">บันทึกการตั้งค่า</button></div>
        </form>
        <section class="card" id="pin-card" aria-labelledby="se-5" hidden><h2 id="se-5">รหัสเคลียร์ยอด</h2><p class="hint">ต้องใส่รหัสนี้ทุกครั้งที่เคลียร์ยอดทั้งหมด 30 วัน กันการกดผิด <b id="pin-st"></b></p>
          <form id="pin-form" autocomplete="off" novalidate>
            <div class="row2">${field('pin-new', 'รหัสใหม่ (4–20 ตัว)', '<input id="pin-new" type="password" inputmode="numeric" maxlength="20" autocomplete="new-password">')}${field('pin-new2', 'ใส่รหัสใหม่อีกครั้ง', '<input id="pin-new2" type="password" inputmode="numeric" maxlength="20" autocomplete="new-password">')}</div>
            ${field('pin-acct', 'รหัสผ่านบัญชีผู้ดูแล', '<input id="pin-acct" type="password" autocomplete="current-password">', '<p class="hint">ยืนยันว่าเป็นคุณ ก่อนเปลี่ยนรหัส</p>')}
            <p class="err" id="pin-err" role="alert" hidden></p>
            <div class="btns"><button type="submit" class="btn primary" id="pin-save">บันทึกรหัส</button><button type="button" class="btn danger" id="pin-del" data-act="pin-del" hidden>ยกเลิกรหัส</button></div>
          </form>
        </section>
        <section class="card row" aria-labelledby="se-3"><div><h2 id="se-3">เสียงเตือนออเดอร์ใหม่</h2><p class="hint">ดังเฉพาะตอนเปิดหลังบ้านค้างไว้ในเครื่องนี้</p></div><button type="button" class="btn sm" data-act="snd-test">ลองฟัง</button><label class="sw"><input type="checkbox" role="switch" id="s-snd" aria-labelledby="se-3"><i></i></label></section>
        <section class="card row" aria-labelledby="se-4"><div><h2 id="se-4">บัญชีผู้ดูแล</h2><p class="hint" id="acct-email"></p></div><button type="button" class="btn sm" data-act="logout">${ico('out')}ออกจากระบบ</button></section>
      </div>
    </section>
  </main>
</div>`;

/** กล่องซ้อนของหลังบ้าน ต้องเป็นลูกของ body โดยตรง ระบบโฟกัสจึงล็อกหน้าข้างหลังได้ */
export const ADMIN_LAYERS =
`<div class="layer drawer" id="od-layer" hidden><div class="scrim" data-act="dismiss"></div><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="od-title"><header class="sh-h"><h2 id="od-title"></h2>${x} id="od-close">${ico('x')}</button></header><div class="sh-b" id="od-body"></div></section></div>

<div class="layer drawer wide" id="menu-layer" hidden><div class="scrim" data-act="dismiss"></div>
  <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="mf-title"><form id="menu-form" autocomplete="off" novalidate>
    <header class="sh-h"><h2 id="mf-title"></h2>${x} id="mf-close">${ico('x')}</button></header>
    <div class="sh-b">
      <div class="mf-img"><div class="mf-prev" id="mf-prev"></div><div class="btns"><button type="button" class="btn sm" data-act="mf-pick">${ico('img')}<span id="mf-pick-t">อัปโหลดรูปจริง</span></button><button type="button" class="btn sm" id="mf-crop" data-act="mf-crop" hidden>${ico('crop')}ครอปรูป</button><button type="button" class="btn sm danger" id="mf-noimg" data-act="mf-noimg" hidden>เอารูปออก</button></div><input type="file" class="sr" id="mf-file" accept="image/jpeg,image/png,image/webp" tabindex="-1" aria-hidden="true"></div>
      <fieldset class="arts" id="mf-arts"><legend>ภาพประกอบ <small>ใช้ตอนยังไม่มีรูปจริง</small></legend><div id="mf-arts-l"></div></fieldset>
      <div class="row2 r21">${field('mf-name', 'ชื่อเมนู', '<input id="mf-name" maxlength="40" placeholder="เช่น แซนวิซไส้สตรอว์เบอร์รี">')}${field('mf-price', 'ราคา (บาท)', '<input id="mf-price" type="number" inputmode="decimal" min="0" step="any" placeholder="0">')}</div>
      ${field('mf-desc', 'คำอธิบาย <small>(ไม่บังคับ)</small>', '<textarea id="mf-desc" rows="2" maxlength="90"></textarea>')}
      ${field('mf-line', 'ประเภท <small>(ไม่บังคับ)</small>', '<input id="mf-line" maxlength="40" placeholder="เช่น แซนด์วิชครีมญี่ปุ่น">')}
      <details class="trs" id="mf-tr"><summary>${ico('lang')}<span>คำแปลภาษาอื่น <small>แปลให้อัตโนมัติตอนบันทึก</small></span>${ico('down')}</summary><div class="trs-a"><button type="button" class="btn sm" data-act="mf-autotr">${ico('lang')}แปลช่องที่ว่างตอนนี้</button></div><div class="trs-b" id="mf-trs"></div></details>
    </div>
    <footer class="sh-f"><p class="err" id="mf-err" role="alert" hidden></p><div class="btns end"><button type="button" class="btn danger" id="mf-del" data-act="mf-del" hidden>ลบเมนู</button><button type="button" class="btn" data-act="dismiss">ยกเลิก</button><button type="submit" class="btn primary" id="mf-save">บันทึก</button></div></footer>
  </form></section></div>

<div class="layer dlg" id="crop-layer" hidden><div class="scrim"></div><section class="box crop" role="dialog" aria-modal="true" aria-labelledby="cr-h"><h2 id="cr-h">ครอปรูปเมนู</h2>
  <div class="seg wide" role="group" aria-label="สัดส่วนรูป"><button type="button" data-act="cr-asp" data-k="4:3">4:3 แนะนำ</button><button type="button" data-act="cr-asp" data-k="1:1">จัตุรัส</button><button type="button" data-act="cr-asp" data-k="free">ทั้งรูป</button></div>
  <div class="cr-stage" id="cr-stage" tabindex="0" role="application" aria-label="กรอบครอปรูป ลากหรือใช้ลูกศรเพื่อเลื่อน กดบวกลบเพื่อซูม"><canvas id="cr-canvas"></canvas></div>
  <div class="cr-t"><label for="cr-zoom">ซูม</label><input type="range" id="cr-zoom" min="1" max="4" step="0.01" value="1"><button type="button" class="btn sm" data-act="cr-rot">${ico('redo')}หมุน</button></div>
  <div class="dlg-f"><button type="button" class="btn" data-act="dismiss">ยกเลิก</button><button type="button" class="btn primary" data-act="cr-ok">ใช้รูปนี้</button></div></section></div>

<div class="layer dlg" id="rc-layer" hidden><div class="scrim" data-act="dismiss"></div><section class="box rcb" role="dialog" aria-modal="true" aria-label="ใบเสร็จ"><div id="rc-body"></div><div class="dlg-f"><button type="button" class="btn" id="rc-close" data-act="dismiss">ปิด</button><button type="button" class="btn primary" id="rc-save" data-act="rc-save">${ico('dl')}บันทึกเป็นรูป</button></div></section></div>`;
