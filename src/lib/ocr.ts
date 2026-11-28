import { createWorker, PSM, type Worker, type LoggerMessage } from 'tesseract.js';
import jsQR from 'jsqr';
import { toGray, toRgba, type Gray, type Psm } from './imageprep';
import { BANK_CODES, parseSlipQr, slipRefFromQr, type ParsedSlip } from './slipParser';
import { readFromGray } from './slipReader';

let workerPromise: Promise<Worker> | null = null;
let progressListener: ((m: LoggerMessage) => void) | null = null;

/** โหลด OCR (ภาษาไทย + อังกฤษ) ครั้งเดียว — หลังโหลดแล้วไฟล์ถูกแคชไว้ใช้ตอนออฟไลน์ */
export function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    const base = new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href;
    workerPromise = createWorker(['tha', 'eng'], 1, {
      workerPath: base + 'worker.min.js',
      corePath: base,
      langPath: base + 'lang',
      logger: (m) => progressListener?.(m)
    }).catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

export function onOcrProgress(fn: ((m: LoggerMessage) => void) | null) {
  progressListener = fn;
}

export interface SlipResult extends ParsedSlip {
  slipRef: string | null;
  rawText: string;
}

const MAX_WIDTH = 1400;

/** รูป → ภาพสีเทา (ย่อให้กว้างไม่เกิน 1400px เพื่อความเร็ว) */
async function decodeToGray(file: Blob): Promise<Gray> {
  const bmp = await createImageBitmap(file);
  const scale = bmp.width > MAX_WIDTH ? MAX_WIDTH / bmp.width : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = toGray(data.data, canvas.width, canvas.height);
  canvas.width = canvas.height = 0; // คืนหน่วยความจำ
  return gray;
}

const PSM_OF: Record<Psm, PSM> = { auto: PSM.AUTO, block: PSM.SINGLE_BLOCK, sparse: PSM.SPARSE_TEXT };

async function recognize(img: Gray, psm: Psm): Promise<string> {
  const worker = await getOcrWorker();
  await worker.setParameters({ tessedit_pageseg_mode: PSM_OF[psm] });
  const canvas = document.createElement('canvas');
  canvas.width = img.w;
  canvas.height = img.h;
  canvas.getContext('2d')!.putImageData(new ImageData(toRgba(img) as Uint8ClampedArray<ArrayBuffer>, img.w, img.h), 0, 0);
  try {
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/**
 * อ่านสลิป 1 รูป: QR (กันซ้ำ+ระบุธนาคาร) + OCR ข้อความ → ยอด วันที่ note ธนาคาร
 * ถ้ารอบแรกอ่านไม่ครบ จะลองวิธีเตรียมรูปอื่นต่อ (onPass บอกรอบที่กำลังทำ) · รูปไม่ถูกเก็บหรืออัปโหลด
 */
export async function readSlip(file: Blob, onPass?: (pass: number, total: number) => void): Promise<SlipResult> {
  const gray = await decodeToGray(file);
  const out = await readFromGray(
    gray,
    {
      decodeQr: (img) => jsQR(toRgba(img) as Uint8ClampedArray<ArrayBuffer>, img.w, img.h, { inversionAttempts: 'attemptBoth' }),
      recognize
    },
    { onPass }
  );
  const parsed = { ...out.parsed };
  let slipRef: string | null = null;
  if (out.qrRaw) {
    const qr = parseSlipQr(out.qrRaw);
    slipRef = slipRefFromQr(qr);
    if (qr.bankCode && BANK_CODES[qr.bankCode]) parsed.bank = BANK_CODES[qr.bankCode];
  }
  return { ...parsed, slipRef, rawText: out.rawText };
}
