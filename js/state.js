/* สถานะกลางของหน้าเว็บ และค่าคงที่ที่ใช้ร่วมกัน */
import { today } from './util.js';

export const DEF_NAME = 'NOO TAM CRAEM';
export const DEF_TAG = 'แซนด์วิชครีมญี่ปุ่น';
export const QR_TTL = 10 * 60 * 1000;          // QR ใช้ได้ 10 นาที
export const END_MS = 10000;                   // ได้ใบเสร็จแล้วกลับหน้าต้อนรับใน 10 วินาที
export const FADE_MS = 5000;                   // การ์ดที่ส่งมอบแล้วค้างไว้ 5 วินาที
export const MAX_QTY = 20;

export const PAY = { counter: 'ชำระที่ร้าน', qr: 'สแกน QR' };
export const CATS = ['วัตถุดิบ', 'บรรจุภัณฑ์', 'ค่าแรง', 'ค่าเช่าและสาธารณูปโภค', 'การตลาด', 'อื่น ๆ'];
export const ARTS = { strawberry: 'สตรอว์เบอร์รี', chocolate: 'ช็อกโกแลต', oreo: 'คุกกี้ครีม', orange: 'ส้ม', mixed: 'รวมมิตร', grape: 'องุ่น', plain: 'ครีมล้วน' };

export const S = {
  sb: null, dbState: 'pending', slow: false, offline: false,
  route: 'home',                               // home | cart | order | admin
  menu: [], settings: {}, popular: {},
  got: { menu: false, settings: false, popular: false },
  /* ลูกค้า */
  cart: {}, last: null, placing: false, featId: null, endAt: null, endStay: null, unpaidSeen: null, readySeen: null, claimSeen: null,
  /* ผู้ดูแล */
  session: null, canAdmin: null, tab: 'dash', orders: [], expenses: [], closings: [],
  gotOrders: false, gotExpenses: false, busy: new Set(), cdate: today()
};
