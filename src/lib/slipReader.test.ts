import { describe, expect, it, vi } from 'vitest';
import type { Gray, Psm } from './imageprep';
import { OCR_PASSES } from './imageprep';
import { findQr, readFromGray, type QrHit, type ReaderDeps } from './slipReader';

const NOW = new Date(2026, 10, 28, 12, 0);
const blank = (w = 200, h = 300, v = 0): Gray => ({ w, h, g: new Uint8ClampedArray(w * h).fill(v) });
const loc = (x0: number, y0: number, x1: number, y1: number) => ({
  topLeftCorner: { x: x0, y: y0 }, topRightCorner: { x: x1, y: y0 }, bottomLeftCorner: { x: x0, y: y1 }, bottomRightCorner: { x: x1, y: y1 }
});

// ข้อความ OCR ที่ครบ / ที่ขาดบางส่วน
const FULL = 'จำนวนเงิน 1.00 บาท\n28 พ.ย. 2569 10:33\nบันทึกช่วยจำ: กิน';
const AMOUNT_ONLY = 'ขยะ\nจำนวนเงิน 1.00 บาท\nอะไรสักอย่าง';
const DATE_ONLY = 'xx\n28 พ.ย. 2569 10:33\nบันทึกช่วยจำ: กิน';
const NOTHING = 'ขยะ ๆ ๆ';

function deps(texts: string[], qr: QrHit | null = null) {
  const calls: { psm: Psm; img: Gray }[] = [];
  const d: ReaderDeps = {
    decodeQr: () => qr,
    recognize: vi.fn(async (img: Gray, psm: Psm) => {
      calls.push({ psm, img });
      return texts[Math.min(calls.length - 1, texts.length - 1)];
    })
  };
  return { d, calls };
}

describe('readFromGray — ลองหลายรอบ หยุดเมื่อครบ', () => {
  it('อ่านครบตั้งแต่รอบแรก → หยุดทันที (สลิปสะอาดไม่เสียเวลา)', async () => {
    const { d, calls } = deps([FULL]);
    const out = await readFromGray(blank(), d, { now: NOW });
    expect(out.passesRun).toBe(1);
    expect(out.passNames).toEqual(['gray']);
    expect(calls).toHaveLength(1);
    expect(out.parsed).toMatchObject({ amount: 1, date: '2026-11-28T10:33', note: 'กิน' });
    expect(out.rawText).toBe(FULL);
  });

  it('รอบแรกอ่านไม่ครบ → ลองรอบถัดไปด้วยวิธีและโหมดจัดหน้าที่ต่างออกไปจนครบ', async () => {
    const { d, calls } = deps([NOTHING, AMOUNT_ONLY, FULL]);
    const out = await readFromGray(blank(), d, { now: NOW });
    expect(out.passesRun).toBe(3);
    expect(out.passNames).toEqual(OCR_PASSES.slice(0, 3).map((p) => p.name));
    expect(calls.map((c) => c.psm)).toEqual(OCR_PASSES.slice(0, 3).map((p) => p.psm));
    expect(out.parsed).toMatchObject({ amount: 1, date: '2026-11-28T10:33', note: 'กิน' });
    expect(out.rawText).toBe(FULL);
  });

  it('เจอป้าย note แต่ค่าอ่านไม่ออก (ขยะ) → ยังไม่ถือว่าครบ ลองรอบต่อไป', async () => {
    const garbledNote = 'จำนวนเงิน 1.00 บาท\n28 พ.ย. 2569 10:33\nบันทึกช่วยจำ: — ';
    const { d } = deps([garbledNote, FULL]);
    const out = await readFromGray(blank(), d, { now: NOW });
    expect(out.passesRun).toBe(2);
    expect(out.parsed.note).toBe('กิน');
  });

  it('สลิปที่ไม่มีป้าย note เลย แต่มียอดและวันที่ → ถือว่าครบ ไม่วนลองซ้ำเปล่า ๆ', async () => {
    const { d } = deps(['จำนวนเงิน 5.00 บาท\n28 พ.ย. 2569 10:33']);
    expect((await readFromGray(blank(), d, { now: NOW })).passesRun).toBe(1);
  });

  it('ไม่มีรอบไหนครบ → ลองครบทุกวิธี แล้วรวมผล: เติมช่องที่ว่างจากรอบอื่น', async () => {
    const { d } = deps([NOTHING, AMOUNT_ONLY, DATE_ONLY, NOTHING, NOTHING]);
    const out = await readFromGray(blank(), d, { now: NOW });
    expect(out.passesRun).toBe(OCR_PASSES.length);
    expect(out.parsed).toMatchObject({ date: '2026-11-28T10:33', note: 'กิน' });
    // รอบที่ได้คะแนนสูงสุด (DATE_ONLY: วันที่ + note) เป็นหลัก แล้วเติมยอดจากรอบที่เห็นยอด
    expect(out.parsed.amount).toBe(1);
  });

  it('ไม่ได้อะไรเลยสักรอบ → คืนค่าว่างโดยไม่ error', async () => {
    const { d } = deps([NOTHING]);
    const out = await readFromGray(blank(), d, { now: NOW });
    expect(out.parsed).toMatchObject({ amount: null, date: null, note: '' });
    expect(out.passesRun).toBe(OCR_PASSES.length);
  });

  it('เรียก onPass ทุกรอบพร้อมเลขรอบและจำนวนรอบทั้งหมด', async () => {
    const { d } = deps([NOTHING, FULL]);
    const seen: [number, number][] = [];
    await readFromGray(blank(), d, { now: NOW, onPass: (i, n) => seen.push([i, n]) });
    expect(seen).toEqual([[1, OCR_PASSES.length], [2, OCR_PASSES.length]]);
  });

  it('ถ้า OCR ล้มเหลว (เช่นโหลดโมเดลไม่ได้) ส่ง error ต่อให้ผู้เรียกจัดการ', async () => {
    const d: ReaderDeps = { decodeQr: () => null, recognize: async () => { throw new Error('no model'); } };
    await expect(readFromGray(blank(), d, { now: NOW })).rejects.toThrow('no model');
  });
});

describe('QR', () => {
  it('คืนข้อมูล QR และระบายพื้นที่ QR เป็นสีขาวก่อน OCR (กันอ่านลาย QR เป็นตัวอักษรขยะ)', async () => {
    const hit: QrHit = { data: '0041', location: loc(100, 200, 160, 260) };
    const { d, calls } = deps([FULL], hit);
    const out = await readFromGray(blank(200, 300, 0), d, { now: NOW });
    expect(out.qrRaw).toBe('0041');
    const g = calls[0].img;
    expect(g.g[230 * g.w + 130]).toBe(255); // กลาง QR ถูกระบายขาว
    expect(g.g[10 * g.w + 10]).toBe(0); // นอก QR ไม่ถูกแตะ
    expect(g.g[200 * g.w + 100]).toBe(255); // ขอบ QR ก็ถูกระบาย (เผื่อขอบ 12%)
    expect(g.g[200 * g.w + 95]).toBe(255); // ส่วนที่เผื่อขอบ
  });

  it('ไม่พบ QR → qrRaw เป็น null และ OCR ยังทำงานตามปกติ', async () => {
    const { d } = deps([FULL]);
    const out = await readFromGray(blank(), d, { now: NOW });
    expect(out.qrRaw).toBeNull();
    expect(out.parsed.amount).toBe(1);
  });

  it('อ่านรูปดิบไม่ได้แต่ได้เมื่อย่อภาพ (เหมือน SCB จริง) → ตำแหน่งถูกแปลงกลับเป็นพิกัดรูปต้นฉบับ', () => {
    const W = 400;
    const H = 600;
    const decode = vi.fn((img: Gray): QrHit | null =>
      // สำเร็จเฉพาะภาพที่ย่อเหลือ 75% (กว้าง 300): QR อยู่ที่ 150..210 ในภาพที่ย่อ = 200..280 ในต้นฉบับ
      img.w === 300 ? { data: 'ok', location: loc(150, 300, 210, 360) } : null
    );
    const r = findQr(blank(W, H), decode)!;
    expect(r.hit.data).toBe('ok');
    const [x0, y0, x1, y1] = r.box;
    const pad = ((210 - 150) / 0.75) * 0.12;
    expect(x0).toBeCloseTo(200 - pad, 5);
    expect(x1).toBeCloseTo(280 + pad, 5);
    expect(y0).toBeCloseTo(400 - pad, 5);
    expect(y1).toBeCloseTo(480 + pad, 5);
    expect(decode.mock.calls.length).toBeGreaterThanOrEqual(3); // ลองดิบ → ปรับคอนทราสต์ → ย่อ 0.75
  });

  it('ลองทุกวิธีแล้วไม่เจอ → null', () => {
    expect(findQr(blank(), () => null)).toBeNull();
  });
});
