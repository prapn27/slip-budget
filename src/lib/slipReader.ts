import { OCR_PASSES, QR_ATTEMPTS, whiteOut, type Gray, type Psm } from './imageprep';
import { isCompleteSlip, mergeSlips, parseSlipText, scoreSlip, type ParsedSlip } from './slipParser';

export interface Point {
  x: number;
  y: number;
}
export interface QrLocation {
  topLeftCorner: Point;
  topRightCorner: Point;
  bottomLeftCorner: Point;
  bottomRightCorner: Point;
}
export interface QrHit {
  data: string;
  location: QrLocation;
}

/** ส่วนที่แยกไว้ให้ฉีดเข้ามา: ในแอพใช้ jsQR + Tesseract จริง ในเทสต์ใช้ของจำลอง */
export interface ReaderDeps {
  decodeQr(img: Gray): QrHit | null;
  recognize(img: Gray, psm: Psm): Promise<string>;
}

export interface ReadOutcome {
  parsed: ParsedSlip;
  /** ข้อความ OCR ของรอบที่ได้คะแนนสูงสุด (แสดงให้ผู้ใช้ดู/ใช้ดีบั๊ก) */
  rawText: string;
  qrRaw: string | null;
  passesRun: number;
  passNames: string[];
}

/** ลองอ่าน QR หลายวิธีตามลำดับ คืนผลแรกที่อ่านได้พร้อมตำแหน่งในพิกัดของรูปต้นฉบับ */
export function findQr(gray: Gray, decode: ReaderDeps['decodeQr']): { hit: QrHit; box: [number, number, number, number] } | null {
  for (const attempt of QR_ATTEMPTS) {
    const { img, scale } = attempt.prep(gray);
    const hit = decode(img);
    if (!hit) continue;
    const l = hit.location;
    const xs = [l.topLeftCorner.x, l.topRightCorner.x, l.bottomLeftCorner.x, l.bottomRightCorner.x].map((v) => v / scale);
    const ys = [l.topLeftCorner.y, l.topRightCorner.y, l.bottomLeftCorner.y, l.bottomRightCorner.y].map((v) => v / scale);
    const pad = (Math.max(...xs) - Math.min(...xs)) * 0.12;
    return { hit, box: [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad] };
  }
  return null;
}

/**
 * อ่านสลิปจากภาพสีเทา: หา QR → ระบายพื้นที่ QR เป็นสีขาว (กัน OCR อ่านลาย QR เป็นตัวอักษรขยะ)
 * → OCR หลายรอบตามลำดับ OCR_PASSES หยุดทันทีเมื่อได้ผลครบ (ยอด+วันที่+note ที่อ่านออก) → รวมผลรอบที่ดีที่สุด
 * หมายเหตุ: ฟังก์ชันนี้แก้ `gray` โดยตรง (ระบาย QR)
 */
export async function readFromGray(
  gray: Gray,
  deps: ReaderDeps,
  opts: { onPass?: (pass: number, total: number) => void; now?: Date } = {}
): Promise<ReadOutcome> {
  const qr = findQr(gray, deps.decodeQr);
  if (qr) whiteOut(gray, ...qr.box);

  const results: { parsed: ParsedSlip; text: string }[] = [];
  const names: string[] = [];
  for (let i = 0; i < OCR_PASSES.length; i++) {
    const pass = OCR_PASSES[i];
    opts.onPass?.(i + 1, OCR_PASSES.length);
    const text = await deps.recognize(pass.prep(gray), pass.psm);
    const parsed = parseSlipText(text, opts.now);
    results.push({ parsed, text });
    names.push(pass.name);
    if (isCompleteSlip(parsed)) break;
  }

  const best = results.reduce((a, b) => (scoreSlip(b.parsed) > scoreSlip(a.parsed) ? b : a));
  return {
    parsed: mergeSlips(results.map((r) => r.parsed)),
    rawText: best.text,
    qrRaw: qr?.hit.data ?? null,
    passesRun: results.length,
    passNames: names
  };
}
