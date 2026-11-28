/**
 * เตรียมรูปสลิปก่อน OCR/อ่าน QR — ฟังก์ชันล้วน (ไม่แตะ DOM) ใช้ได้ทั้งในเบราว์เซอร์และเทสต์
 * ภาพเป็นระดับสีเทา 8 บิต (0 = ดำ, 255 = ขาว)
 */
export interface Gray {
  w: number;
  h: number;
  g: Uint8ClampedArray;
}

export function toGray(rgba: ArrayLike<number>, w: number, h: number): Gray {
  const g = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  return { w, h, g };
}

export function toRgba(img: Gray): Uint8ClampedArray {
  const d = new Uint8ClampedArray(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    const v = img.g[i];
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  return d;
}

/** ขยายช่วงสว่างให้เต็ม (ตัด 1% ล่างและบนทิ้ง กันจุดสว่าง/มืดโดด ๆ) */
export function stretchContrast(img: Gray): Gray {
  const hist = new Uint32Array(256);
  for (let i = 0; i < img.g.length; i++) hist[img.g[i]]++;
  const cut = img.g.length * 0.01;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && acc + hist[lo] < cut; lo++) acc += hist[lo];
  for (let acc = 0; hi > 0 && acc + hist[hi] < cut; hi--) acc += hist[hi];
  const span = Math.max(1, hi - lo);
  const g = new Uint8ClampedArray(img.g.length);
  for (let i = 0; i < g.length; i++) g[i] = ((img.g[i] - lo) / span) * 255;
  return { w: img.w, h: img.h, g };
}

/**
 * ขีดแบ่งขาว/ดำแบบปรับตามพื้นที่: พิกเซลเป็น "หมึก" (ดำ) เมื่อมืดกว่าค่าเฉลี่ยรอบตัว (หน้าต่าง win×win) เกิน c
 * ใช้ได้กับพื้นหลังไล่สี รูปประกอบ และลายน้ำ ที่ทำให้ขีดแบ่งแบบทั้งภาพ (global) ล้มเหลว
 * ใช้ integral image จึงเร็วไม่ขึ้นกับขนาดหน้าต่าง
 */
export function adaptiveThreshold(img: Gray, win: number, c: number): Gray {
  const { w, h, g } = img;
  const stride = w + 1;
  const integral = new Uint32Array(stride * (h + 1)); // ผลรวมสูงสุด 255·w·h ≈ 7×10⁸ ยังอยู่ในช่วง Uint32
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const r = win >> 1;
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const sum = integral[y1 * stride + x1] - integral[y0 * stride + x1] - integral[y1 * stride + x0] + integral[y0 * stride + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = g[y * w + x] < mean - c ? 0 : 255;
    }
  }
  return { w, h, g: out };
}

/** ย่อ/ขยายด้วย bilinear */
export function scaleGray(img: Gray, scale: number): Gray {
  const nw = Math.max(1, Math.round(img.w * scale));
  const nh = Math.max(1, Math.round(img.h * scale));
  const { w, h, g } = img;
  const out = new Uint8ClampedArray(nw * nh);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(h - 1.001, y / scale);
    const y0 = Math.max(0, Math.floor(sy));
    const fy = sy - y0;
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(w - 1.001, x / scale);
      const x0 = Math.max(0, Math.floor(sx));
      const fx = sx - x0;
      const y1 = Math.min(h - 1, y0 + 1);
      const x1 = Math.min(w - 1, x0 + 1);
      out[y * nw + x] =
        g[y0 * w + x0] * (1 - fx) * (1 - fy) + g[y0 * w + x1] * fx * (1 - fy) + g[y1 * w + x0] * (1 - fx) * fy + g[y1 * w + x1] * fx * fy;
    }
  }
  return { w: nw, h: nh, g: out };
}

/** ระบายสี่เหลี่ยมเป็นสีขาว (แก้ภาพเดิมโดยตรง) */
export function whiteOut(img: Gray, x0: number, y0: number, x1: number, y1: number): void {
  const ax = Math.max(0, Math.floor(x0));
  const bx = Math.min(img.w, Math.ceil(x1));
  const ay = Math.max(0, Math.floor(y0));
  const by = Math.min(img.h, Math.ceil(y1));
  for (let y = ay; y < by; y++) img.g.fill(255, y * img.w + ax, y * img.w + bx);
}

/** หน้าต่างต้องเป็นเลขคี่ขั้นต่ำ 3 */
export const odd = (n: number) => Math.max(3, Math.round(n) | 1);

export type Psm = 'auto' | 'block' | 'sparse';

export interface OcrPass {
  name: string;
  /** โหมดจัดหน้าของ Tesseract: auto = วิเคราะห์เอง · block = ข้อความก้อนเดียว · sparse = ข้อความกระจัดกระจาย */
  psm: Psm;
  prep(img: Gray): Gray;
}

/**
 * ลำดับวิธีอ่านสลิป — เริ่มจากวิธีที่ถูกสุด/เหมาะกับสลิปสะอาด แล้วค่อยลองวิธีที่ทนพื้นหลังรกขึ้น หยุดเมื่อได้ผลครบ
 * (จากการทดลองกับสลิปจริง: SCB อ่านได้ตั้งแต่รอบ 1 · MyMo ต้องรอบ 2 · K PLUS ที่พื้นหลังไล่สีมีรูปประกอบต้องรอบ 3)
 * เพิ่มวิธีใหม่ท้ายรายการได้เมื่อเจอสลิปแบบใหม่ที่อ่านไม่ได้
 */
export const OCR_PASSES: OcrPass[] = [
  { name: 'gray', psm: 'auto', prep: (g) => g },
  { name: 'adaptive-wide', psm: 'auto', prep: (g) => adaptiveThreshold(g, odd(g.w / 8), 10) },
  { name: 'adaptive-sparse', psm: 'sparse', prep: (g) => adaptiveThreshold(g, odd(g.w / 12), 8) },
  { name: 'adaptive-block', psm: 'block', prep: (g) => adaptiveThreshold(g, odd(g.w / 12), 8) },
  { name: 'gray-sparse', psm: 'sparse', prep: (g) => g }
];

export interface QrAttempt {
  name: string;
  /** scale = สัดส่วนของภาพที่ส่งให้ตัวอ่าน QR เทียบกับภาพต้นฉบับ (ใช้แปลงตำแหน่งกลับ) */
  prep(img: Gray): { img: Gray; scale: number };
}

/** วิธีอ่าน QR เรียงตามลำดับ — บางสลิป (เช่น SCB) อ่านไม่ออกจากรูปดิบขนาดเดิม แต่ได้เมื่อปรับคอนทราสต์หรือย่อ */
export const QR_ATTEMPTS: QrAttempt[] = [
  { name: 'raw', prep: (g) => ({ img: g, scale: 1 }) },
  { name: 'stretch', prep: (g) => ({ img: stretchContrast(g), scale: 1 }) },
  { name: 'x0.75', prep: (g) => ({ img: scaleGray(g, 0.75), scale: 0.75 }) },
  { name: 'x0.5', prep: (g) => ({ img: scaleGray(g, 0.5), scale: 0.5 }) },
  { name: 'adaptive', prep: (g) => ({ img: adaptiveThreshold(g, odd(g.w / 12), 8), scale: 1 }) }
];
