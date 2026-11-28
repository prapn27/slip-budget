import { describe, expect, it } from 'vitest';
import {
  adaptiveThreshold, odd, OCR_PASSES, QR_ATTEMPTS, scaleGray, stretchContrast, toGray, toRgba, whiteOut, type Gray
} from './imageprep';

const img = (w: number, h: number, fn: (x: number, y: number) => number): Gray => {
  const g = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = fn(x, y);
  return { w, h, g };
};
const at = (i: Gray, x: number, y: number) => i.g[y * i.w + x];

describe('toGray / toRgba', () => {
  it('ถ่วงน้ำหนักสีตามความสว่างที่ตามองเห็น', () => {
    const rgba = [255, 255, 255, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255];
    expect(Array.from(toGray(rgba, 4, 1).g)).toEqual([255, 76, 150, 29]);
  });
  it('แปลงกลับเป็น RGBA ทึบ (alpha = 255)', () => {
    const rgba = toRgba(img(2, 1, (x) => (x ? 200 : 10)));
    expect(Array.from(rgba)).toEqual([10, 10, 10, 255, 200, 200, 200, 255]);
  });
});

describe('stretchContrast', () => {
  it('ขยายช่วงสว่างให้เต็ม 0–255', () => {
    const out = stretchContrast(img(100, 10, (x) => 100 + Math.floor(x))); // 100..199
    const v = Array.from(out.g);
    expect(Math.min(...v)).toBe(0);
    expect(Math.max(...v)).toBe(255);
  });
  it('ภาพสีเดียวไม่ทำให้เกิด NaN/ค่าเพี้ยน', () => {
    const out = stretchContrast(img(10, 10, () => 128));
    expect(Array.from(out.g).every((x) => Number.isFinite(x) && x >= 0 && x <= 255)).toBe(true);
  });
});

describe('adaptiveThreshold — พื้นหลังไล่สี/ลายน้ำ', () => {
  // พื้นหลังไล่จาก 120 (ซ้าย) ไป 220 (ขวา) มีตัวหนังสือสีเข้มกว่าพื้นรอบตัว 60
  const W = 200;
  const H = 60;
  const bg = (x: number) => 120 + (x / (W - 1)) * 100;
  const isInk = (x: number, y: number) => y >= 25 && y < 35 && ((x >= 20 && x < 24) || (x >= 150 && x < 154));
  const gradient = img(W, H, (x, y) => (isInk(x, y) ? bg(x) - 60 : bg(x)));

  it('ตัวหนังสือเป็นดำ พื้นหลังเป็นขาว ทั้งฝั่งมืดและฝั่งสว่างของพื้นหลัง', () => {
    const out = adaptiveThreshold(gradient, 41, 10);
    expect(at(out, 21, 30)).toBe(0); // ตัวหนังสือบนพื้นมืด
    expect(at(out, 151, 30)).toBe(0); // ตัวหนังสือบนพื้นสว่าง
    expect(at(out, 5, 5)).toBe(255); // พื้นมืด (ต่ำกว่า 160) ต้องไม่กลายเป็นดำ
    expect(at(out, 100, 5)).toBe(255);
    expect(at(out, 190, 50)).toBe(255);
  });

  it('เทียบกับขีดแบ่งแบบทั้งภาพที่ 160: พื้นฝั่งมืดกลายเป็นดำหมด (เหตุผลที่ต้องใช้แบบปรับตามพื้นที่)', () => {
    expect(at(gradient, 5, 5)).toBeLessThan(160);
    expect(at(adaptiveThreshold(gradient, 41, 10), 5, 5)).toBe(255);
  });

  it('ลายน้ำจาง ๆ (ต่างจากพื้นน้อยกว่าค่าชดเชย) หายไป', () => {
    const watermark = img(80, 80, (x, y) => (x >= 30 && x < 50 && y >= 30 && y < 50 ? 240 : 250));
    const out = adaptiveThreshold(watermark, 41, 12);
    expect(Array.from(out.g).every((v) => v === 255)).toBe(true);
  });

  it('ผลเป็นขาว/ดำล้วน ขนาดเท่าเดิม และภาพขาวล้วนยังขาว', () => {
    const out = adaptiveThreshold(gradient, 31, 8);
    expect(out.w).toBe(W);
    expect(out.h).toBe(H);
    expect(Array.from(out.g).every((v) => v === 0 || v === 255)).toBe(true);
    expect(Array.from(adaptiveThreshold(img(20, 20, () => 255), 9, 8).g).every((v) => v === 255)).toBe(true);
  });
});

describe('scaleGray / whiteOut / odd', () => {
  it('ย่อ/ขยายได้ขนาดตามสัดส่วน และสีเดียวยังเป็นสีเดิม', () => {
    const flat = img(40, 20, () => 77);
    const half = scaleGray(flat, 0.5);
    expect([half.w, half.h]).toEqual([20, 10]);
    expect(Array.from(half.g).every((v) => v === 77)).toBe(true);
    const dbl = scaleGray(flat, 2);
    expect([dbl.w, dbl.h]).toEqual([80, 40]);
  });
  it('whiteOut ระบายเฉพาะในกรอบและไม่ทะลุขอบภาพ', () => {
    const a = img(10, 10, () => 0);
    whiteOut(a, 2, 3, 5, 6);
    expect(at(a, 2, 3)).toBe(255);
    expect(at(a, 4, 5)).toBe(255);
    expect(at(a, 5, 5)).toBe(0);
    expect(at(a, 1, 3)).toBe(0);
    whiteOut(a, -5, -5, 100, 100);
    expect(Array.from(a.g).every((v) => v === 255)).toBe(true);
  });
  it('odd: คี่เสมอและไม่ต่ำกว่า 3', () => {
    for (const n of [0, 1, 2, 10, 90, 117.4]) {
      const v = odd(n);
      expect(v % 2).toBe(1);
      expect(v).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('รายการวิธีอ่าน', () => {
  const sample = img(240, 160, (x, y) => ((x + y) % 7 === 0 ? 30 : 200));

  it('รอบแรกเป็นภาพเดิมไม่แตะ (ถูกและเร็วสุด สำหรับสลิปสะอาด) ชื่อไม่ซ้ำ', () => {
    expect(OCR_PASSES[0].prep(sample)).toBe(sample);
    expect(new Set(OCR_PASSES.map((p) => p.name)).size).toBe(OCR_PASSES.length);
  });
  it('ทุกวิธีคืนภาพขนาดเท่าเดิม และวิธีแบบ adaptive ให้ขาว/ดำล้วน', () => {
    for (const p of OCR_PASSES) {
      const out = p.prep(sample);
      expect([out.w, out.h]).toEqual([sample.w, sample.h]);
      if (p.name.startsWith('adaptive')) expect(Array.from(out.g).every((v) => v === 0 || v === 255)).toBe(true);
    }
  });
  it('วิธีอ่าน QR: ภาพที่ได้ขนาดตรงกับสัดส่วน scale ที่แจ้ง และลองภาพดิบก่อน', () => {
    expect(QR_ATTEMPTS[0].name).toBe('raw');
    for (const a of QR_ATTEMPTS) {
      const { img: out, scale } = a.prep(sample);
      expect(scale).toBeGreaterThan(0);
      expect(scale).toBeLessThanOrEqual(1);
      expect(out.w).toBe(Math.round(sample.w * scale));
    }
  });
});
