/**
 * แปลงข้อความที่ได้จาก OCR ของสลิปโอนเงิน → ยอดเงิน วันเวลา note ธนาคาร
 * ออกแบบให้ใช้ได้กับสลิปทุกธนาคารแบบกว้าง ๆ และค่อยเพิ่มกฎเฉพาะธนาคารทีหลัง
 */

export interface ParsedSlip {
  amount: number | null;
  /** YYYY-MM-DDTHH:mm */
  date: string | null;
  note: string;
  /** true = ไม่มีป้ายกำกับ "บันทึกช่วยจำ/หมายเหตุ" บนสลิป แอพเดา note จากข้อความท้ายสลิป (ควรให้ผู้ใช้ตรวจ) */
  noteGuessed: boolean;
  /** เจอป้ายกำกับช่อง note บนสลิป (แม้ค่าจะว่างหรืออ่านไม่ออก) */
  noteLabelSeen: boolean;
  bank: string | null;
}

export interface SlipQr {
  raw: string;
  bankCode: string | null;
  transRef: string | null;
}

export const BANK_CODES: Record<string, string> = {
  '002': 'กรุงเทพ',
  '004': 'กสิกรไทย',
  '006': 'กรุงไทย',
  '011': 'ทีทีบี',
  '014': 'ไทยพาณิชย์',
  '022': 'ซีไอเอ็มบี',
  '024': 'ยูโอบี',
  '025': 'กรุงศรี',
  '030': 'ออมสิน',
  '033': 'ธอส.',
  '034': 'ธ.ก.ส.',
  '067': 'ทิสโก้',
  '069': 'เกียรตินาคินภัทร',
  '073': 'แลนด์ แอนด์ เฮ้าส์'
};

const BANK_PATTERNS: [RegExp, string][] = [
  [/k\+|kplus|kbank|กสิกร/i, 'กสิกรไทย'],
  [/scb|ไทยพาณิชย์|ไทยพาณิชย/i, 'ไทยพาณิชย์'],
  [/krungthai|กรุงไทย|ktb|เป๋าตัง/i, 'กรุงไทย'],
  [/bangkokbank|bualuang|บัวหลวง|ธนาคารกรุงเทพ/i, 'กรุงเทพ'],
  [/krungsri|กรุงศรี|kma/i, 'กรุงศรี'],
  [/ttb|ทหารไทยธนชาต|ทีทีบี/i, 'ทีทีบี'],
  [/mymo|ออมสิน|gsb/i, 'ออมสิน'],
  [/uob/i, 'ยูโอบี'],
  [/cimb/i, 'ซีไอเอ็มบี'],
  [/kkp|เกียรตินาคิน/i, 'เกียรตินาคินภัทร'],
  [/lhbank|แลนด์แอนด์เฮ้าส์/i, 'แลนด์ แอนด์ เฮ้าส์'],
  [/baac|ธ\.?ก\.?ส/i, 'ธ.ก.ส.'],
  [/governmentsavingsbank/i, 'ออมสิน'],
  [/kasikorn/i, 'กสิกรไทย'],
  [/siamcommercial/i, 'ไทยพาณิชย์'],
  [/bangkokbank/i, 'กรุงเทพ']
];

/** ชื่อธนาคารทั้งหมดที่ตัวอ่านสลิปอาจคืนค่า (ใช้ตรวจว่ามีชื่อภาษาอังกฤษครบ) */
export const BANK_NAMES: string[] = [...new Set([...Object.values(BANK_CODES), ...BANK_PATTERNS.map(([, n]) => n)])];

const MONTHS: Record<string, number> = {};
[
  ['มค', 'มกราคม', 'jan', 'january'],
  ['กพ', 'กุมภาพันธ์', 'feb', 'february'],
  ['มีค', 'มีนาคม', 'mar', 'march'],
  ['เมย', 'เมษายน', 'apr', 'april'],
  ['พค', 'พฤษภาคม', 'may'],
  ['มิย', 'มิถุนายน', 'jun', 'june'],
  ['กค', 'กรกฎาคม', 'jul', 'july'],
  ['สค', 'สิงหาคม', 'aug', 'august'],
  ['กย', 'กันยายน', 'sep', 'sept', 'september'],
  ['ตค', 'ตุลาคม', 'oct', 'october'],
  ['พย', 'พฤศจิกายน', 'nov', 'november'],
  ['ธค', 'ธันวาคม', 'dec', 'december']
].forEach((names, i) => names.forEach((n) => (MONTHS[n] = i + 1)));

/** สระบน/ล่างและวรรณยุกต์ — OCR ชอบแทรกมาผิดที่ เช่น "พ.ย." → "พ.ุย." */
const THAI_MARKS = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;
const stripMarks = (s: string) => s.replace(THAI_MARKS, '');
const MONTHS_LOOSE: Record<string, number> = {};
{
  const ambiguous = new Set<string>();
  for (const [name, m] of Object.entries(MONTHS)) {
    const k = stripMarks(name);
    if (MONTHS_LOOSE[k] !== undefined && MONTHS_LOOSE[k] !== m) ambiguous.add(k);
    MONTHS_LOOSE[k] = m;
  }
  ambiguous.forEach((k) => delete MONTHS_LOOSE[k]); // เช่น "มค" (ม.ค.) กับ "มีค" (มี.ค.) ตัดสระแล้วซ้ำกัน
}
function lookupMonth(raw: string): number | undefined {
  const key = raw.toLowerCase().replace(/[\s.]/g, '');
  return MONTHS[key] ?? MONTHS_LOOSE[stripMarks(key)];
}

const NOTE_LABELS = ['บันทึกช่วยจำ', 'บันทึกช่วยจํา', 'บันทึก', 'หมายเหตุ', 'ข้อความ', 'memo', 'note', 'remark'];
const STOP_LABELS = [
  'ค่าธรรมเนียม', 'เลขที่รายการ', 'รหัสอ้างอิง', 'เลขที่อ้างอิง', 'จำนวน', 'วันที่', 'สแกน', 'ตรวจสอบ',
  'fee', 'ref', 'transaction', 'amount', 'scan', 'verify'
];
const AMOUNT_LABELS = ['จำนวนเงิน', 'จำนวน', 'ยอดเงิน', 'ยอดโอน', 'amount', 'total'];
const AMOUNT_EXCLUDE = ['ค่าธรรมเนียม', 'คงเหลือ', 'fee', 'balance', 'available'];

/** รวม ํา→ำ และลบช่องว่างที่ OCR ชอบแทรกระหว่างตัวอักษรไทย */
export function cleanOcrText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/ํา/g, 'ำ')
    .replace(/[​-‍﻿]/g, '')
    .replace(/([฀-๿])[ \t]+(?=[฀-๿])/g, '$1')
    .replace(/[ \t]+/g, ' ');
}

const compact = (s: string) => s.toLowerCase().replace(/\s+/g, '');

function editDistance(a: string, b: string): number {
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/**
 * ป้ายกำกับที่ขึ้นต้นบรรทัด (เทียบแบบตัดช่องว่าง) — ยอมให้ OCR อ่านเพี้ยนเล็กน้อย เช่น "บันทึกช่วยจำ" → "ปันทึกช่วยจำ"
 * ป้ายสั้น (≤ 5 ตัว เช่น note/memo) ต้องตรงเป๊ะ เพื่อไม่ให้คำอื่นหลุดเข้ามา · คืนจำนวนตัวอักษร (แบบตัดช่องว่าง) ที่ป้ายยาว 0 = ไม่ตรง
 */
function labelPrefixLen(c: string, label: string): number {
  if (c.startsWith(label)) return label.length;
  const tol = label.length >= 10 ? 2 : label.length >= 6 ? 1 : 0;
  if (!tol) return 0;
  for (const len of [label.length, label.length - 1, label.length + 1]) {
    if (len > 0 && c.length >= len && editDistance(c.slice(0, len), label) <= tol) return len;
  }
  return 0;
}

const AMOUNT_RE = /(\d{1,3}(?:,\d{3})+|\d+)\s?[.,]\s?(\d{2})(?!\d)/g;

function amountsIn(line: string): number[] {
  const out: number[] = [];
  // ตัดเวลา (เช่น 14:35) ออกก่อน กันโดนอ่านเป็นยอดเงิน
  const l = line.replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ');
  for (const m of l.matchAll(AMOUNT_RE)) {
    const n = Number(m[1].replace(/,/g, '') + '.' + m[2]);
    if (Number.isFinite(n) && n > 0 && n < 100_000_000) out.push(n);
  }
  return out;
}

export function extractAmount(lines: string[]): number | null {
  const isExcluded = (l: string) => AMOUNT_EXCLUDE.some((k) => compact(l).includes(k));
  // 1) บรรทัดที่มีคำว่า "จำนวนเงิน" หรือบรรทัดถัดไป
  for (let i = 0; i < lines.length; i++) {
    const c = compact(lines[i]);
    if (AMOUNT_LABELS.some((k) => c.includes(k)) && !isExcluded(lines[i])) {
      for (let j = i; j < Math.min(lines.length, i + 3); j++) {
        if (j > i && isExcluded(lines[j])) break;
        const a = amountsIn(lines[j]);
        if (a.length) return a[0];
      }
    }
  }
  // 2) ตัวเลขที่ตามด้วย "บาท" หรือ THB
  for (const l of lines) {
    if (isExcluded(l)) continue;
    if (/บาท|thb|฿/i.test(l)) {
      const a = amountsIn(l);
      if (a.length) return a[0];
    }
  }
  // 3) ตัวเลขทศนิยม 2 ตำแหน่งที่มากที่สุด
  let best: number | null = null;
  for (const l of lines) {
    if (isExcluded(l)) continue;
    for (const a of amountsIn(l)) if (best === null || a > best) best = a;
  }
  return best;
}

function resolveYear(raw: string, now: Date): number | null {
  let y = Number(raw);
  if (!Number.isFinite(y)) return null;
  const cur = now.getFullYear();
  if (raw.length <= 2) {
    const be = 2500 + y - 543;
    if (be >= cur - 5 && be <= cur + 1) return be;
    return 2000 + y;
  }
  if (y > 2400) y -= 543;
  return y;
}

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getMonth() === m - 1;
}

/** ยอมให้วันที่เลยเวลาปัจจุบันได้เล็กน้อย (นาฬิกาเครื่องคลาดเคลื่อน/เขตเวลา) */
const FUTURE_TOLERANCE_MS = 3 * 24 * 60 * 60 * 1000;

export function extractDate(lines: string[], now = new Date()): string | null {
  const text = lines.join('\n');
  let ymd: [number, number, number] | null = null;
  let lineIdx = -1;

  // ชื่อเดือนไทย: ย่อ (พ.ย.) เต็ม (พฤศจิกายน) หรือที่ OCR แทรกจุด/ช่องว่าง/สระเพี้ยน (ม.ิ.ย.) — จำกัดความยาวกันกวาดข้อความอื่นมา
  const named = /(\d{1,2})\s*([ก-๙][ก-๙.\s]{0,11}?|[a-z]{3,9}\.?)\s*,?\s*(\d{4}|\d{2})(?!\d)/i;
  const numeric = /(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})(?!\d)/;

  for (let i = 0; i < lines.length && !ymd; i++) {
    const m = lines[i].match(named);
    if (m) {
      const month = lookupMonth(m[2]);
      const year = resolveYear(m[3], now);
      const day = Number(m[1]);
      if (month && year && validDate(year, month, day)) {
        ymd = [year, month, day];
        lineIdx = i;
        break;
      }
    }
    const n = lines[i].match(numeric);
    if (n) {
      const year = resolveYear(n[3], now);
      const month = Number(n[2]);
      const day = Number(n[1]);
      if (year && validDate(year, month, day)) {
        ymd = [year, month, day];
        lineIdx = i;
      }
    }
  }
  if (!ymd) return null;

  const timeRe = /(\d{1,2})\s?:\s?(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?/;
  const timeRe2 = /(\d{1,2})\.(\d{2})\s*น/;
  const near = [lines[lineIdx], lines[lineIdx + 1] ?? '', lines[lineIdx - 1] ?? '', text];
  let hh = 0;
  let mm = 0;
  for (const l of near) {
    const t = l.match(timeRe) || l.match(timeRe2);
    if (t && Number(t[1]) < 24 && Number(t[2]) < 60) {
      hh = Number(t[1]);
      mm = Number(t[2]);
      const meridiem = (t[3] ?? '').toLowerCase(); // สลิปภาษาอังกฤษ (K PLUS): 10:22 AM / 03:45 PM
      if (meridiem.startsWith('p') && hh < 12) hh += 12;
      else if (meridiem.startsWith('a') && hh === 12) hh = 0;
      break;
    }
  }
  // สลิปคือรายการที่เกิดขึ้นแล้ว: วันที่ในอนาคตเกินสมควร (เช่นปี 2569 ถูกอ่านเป็น 2669 → ค.ศ. 2126) ถือว่าอ่านผิด
  const when = new Date(ymd[0], ymd[1] - 1, ymd[2], hh, mm).getTime();
  if (ymd[0] < 2000 || when > now.getTime() + FUTURE_TOLERANCE_MS) return null;
  return `${ymd[0]}-${pad(ymd[1])}-${pad(ymd[2])}T${pad(hh)}:${pad(mm)}`;
}

interface LabeledNote {
  found: boolean;
  value: string;
}

/**
 * ตัด "ขยะท้าย note" ที่เกิดจากไอคอนข้างช่อง note ถูกอ่านเป็นตัวอักษร: โทเค็นท้ายที่เป็นสัญลักษณ์ล้วน
 * หรือตัวอักษรเดี่ยวที่หน้าตาคล้ายเส้น/ขีด (i I l L j J) เช่น "กิน i" → "กิน", "test ©" → "test"
 * ตัดเฉพาะโทเค็นที่คั่นด้วยช่องว่าง จึงไม่ทำลายเครื่องหมายที่เป็นส่วนของข้อความ เช่น "(ส่วนตัว)" หรือ "7-11"
 */
function cleanNoteTail(v: string): string {
  let out = v.trim();
  for (;;) {
    const next = out.replace(/(?<=[\p{L}\p{N}])(?:\s+(?:[^\p{L}\p{N}\s]{1,3}|[iIlLjJ]))+$/u, '');
    if (next === out) return out;
    out = next.trim();
  }
}

/** note ที่มีป้ายกำกับ เช่น "บันทึกช่วยจำ: ค่าข้าว" (found = เจอป้าย แม้ค่าว่างก็ไม่ต้องเดา) */
function extractLabeledNote(lines: string[]): LabeledNote {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const c = compact(line);
    let matched = 0;
    for (const k of NOTE_LABELS) {
      matched = labelPrefixLen(c, k);
      if (matched) break;
    }
    if (!matched) continue;
    // ตัดป้ายกำกับออก (ป้ายอาจมีช่องว่างแทรกจาก OCR)
    let seen = 0;
    let cut = 0;
    for (let k = 0; k < line.length && seen < matched; k++) {
      if (!/\s/.test(line[k])) seen++;
      cut = k + 1;
    }
    const rest = cleanNoteTail(line.slice(cut).replace(/^[\s:：\-–]+/, ''));
    if (rest) return { found: true, value: rest };
    const next = cleanNoteTail((lines[i + 1] || '').trim());
    if (next && !STOP_LABELS.some((s) => compact(next).startsWith(s))) return { found: true, value: next };
    return { found: true, value: '' };
  }
  return { found: false, value: '' };
}

export function extractNote(lines: string[]): string {
  return extractLabeledNote(lines).value;
}

const REF_LABELS = [
  'เลขที่รายการ', 'รหัสอ้างอิง', 'เลขที่อ้างอิง', 'หมายเลขอ้างอิง', 'รหัสรายการ',
  'transactionid', 'transactionno', 'transactionref', 'refno', 'reference'
];
// หมายเหตุ: คำว่า สแกน/ตรวจสอบ ไม่นับเป็น "ช่องข้อมูล" เพราะเป็นข้อความท้ายสลิป (FOOTER_JUNK) — ถ้านับ จุดเริ่มเดา note จะเลื่อนไปอยู่หลังท้ายสลิป
const KNOWN_FIELD_WORDS = ['ค่าธรรมเนียม', 'จำนวน', 'ยอดเงิน', 'วันที่', 'fee', 'amount', 'date'];
const FOOTER_JUNK = ['สแกน', 'ตรวจสอบ', 'ขอบคุณ', 'แชร์', 'บันทึกรูป', 'scan', 'verify', 'thankyou', 'saveslip', 'share'];
const KEEP = /[\p{L}\p{N}\p{M}]/u;
const EDGE_JUNK = /^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu;

/** เลขอ้างอิงรายการ: ตัวอักษรกับตัวเลขติดกันยาว ๆ และมีตัวเลขอย่างน้อยหนึ่งตัว (กันคำอังกฤษยาว ๆ ที่เป็น note) */
const looksLikeRef = (line: string) => /^(?=.*\d)[A-Za-z0-9]{10,}$/.test(line.replace(/[\s:]/g, ''));

function isKnownField(line: string): boolean {
  const c = compact(line);
  if (REF_LABELS.some((k) => c.includes(k)) || KNOWN_FIELD_WORDS.some((k) => c.includes(k))) return true;
  if (looksLikeRef(line) || amountsIn(line).length > 0) return true;
  return extractDate([line]) !== null;
}

/**
 * สลิปบางแบบ (เช่น MAKE by KBank) มีช่อง note เป็นกล่องเปล่า ๆ ไม่มีป้ายกำกับ มักอยู่ท้ายสลิปหลังเลขที่รายการ
 * จึงเดาว่า note คือข้อความที่อยู่ "หลังบรรทัดที่รู้จักบรรทัดสุดท้าย" (ยอด ค่าธรรมเนียม เลขที่รายการ วันที่ ฯลฯ)
 * ผลที่ได้ต้องให้ผู้ใช้ตรวจเสมอ (UI ขึ้นป้าย "เดาจากตำแหน่ง")
 */
function guessNote(lines: string[]): string {
  let last = -1;
  lines.forEach((l, i) => {
    if (isKnownField(l)) last = i;
  });
  if (last < 0) return '';
  const parts: string[] = [];
  for (const raw of lines.slice(last + 1)) {
    const line = raw.replace(EDGE_JUNK, '').trim(); // ตัดสัญลักษณ์ขยะที่ขอบ เช่นไอคอนกระดาษบินที่ถูกอ่านเป็นตัวอักษร
    const letters = line.replace(/[\p{M}\s]/gu, '');
    if (!letters || !KEEP.test(letters)) continue;
    // บรรทัดที่เต็มไปด้วยสัญลักษณ์ (ลาย/ไอคอนที่ถูกอ่านเป็นตัวอักษร) ไม่ใช่ note — วัดจากบรรทัดดิบ ก่อนตัดขอบ
    // ไม่งั้น "5 — - - [=];" จะเหลือแค่ "5" แล้วหลุดเข้ามาเป็น note
    const rawChars = raw.replace(/[\p{M}\s]/gu, '');
    if ((rawChars.match(/[\p{L}\p{N}]/gu) ?? []).length / Math.max(1, rawChars.length) < 0.6) continue;
    const c = compact(line);
    if (NOTE_LABELS.some((k) => labelPrefixLen(c, k))) continue; // ป้ายของช่อง note เอง ไม่ใช่ค่า
    if (FOOTER_JUNK.some((k) => c.includes(k))) {
      if (parts.length) break; // ข้อความท้ายสลิปมาแล้ว ที่เหลือหลังจากนี้ไม่ใช่ note
      continue;
    }
    parts.push(line);
    if (parts.length >= 2) break;
  }
  return parts.join(' ').slice(0, 200);
}

export function detectBank(text: string): string | null {
  const c = compact(text);
  for (const [re, name] of BANK_PATTERNS) if (re.test(c)) return name;
  return null;
}

export function parseSlipText(text: string, now = new Date()): ParsedSlip {
  const cleaned = cleanOcrText(text);
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const labeled = extractLabeledNote(lines);
  const note = labeled.found ? labeled.value : guessNote(lines);
  return {
    amount: extractAmount(lines),
    date: extractDate(lines, now),
    note,
    noteGuessed: !labeled.found && note !== '',
    noteLabelSeen: labeled.found,
    bank: detectBank(cleaned)
  };
}

/** note ที่ดูเป็นข้อความจริง (มีตัวอักษร/ตัวเลขอย่างน้อยหนึ่งตัว ไม่ใช่แค่สัญลักษณ์ขยะจาก OCR) */
export function isPlausibleNote(note: string): boolean {
  return /[\p{L}\p{N}]/u.test(note.replace(/\p{M}/gu, ''));
}

/** คะแนนความครบถ้วนของผลอ่านหนึ่งรอบ — ใช้เลือกรอบที่ดีที่สุด */
export function scoreSlip(p: ParsedSlip): number {
  return (
    (p.amount != null ? 2 : 0) +
    (p.date != null ? 2 : 0) +
    (isPlausibleNote(p.note) ? (p.noteGuessed ? 0.5 : 1) : 0) +
    (p.bank ? 0.5 : 0)
  );
}

/** ครบพอที่จะหยุดลองวิธีอื่น: มียอดและวันที่ และถ้าเจอป้าย note ค่าต้องอ่านออก (สลิปที่ไม่มี note ไม่ต้องรอ note) */
export function isCompleteSlip(p: ParsedSlip): boolean {
  return p.amount != null && p.date != null && (!p.noteLabelSeen || isPlausibleNote(p.note));
}

/** รวมผลหลายรอบ: ใช้รอบที่คะแนนสูงสุดเป็นหลัก แล้วเติมเฉพาะช่องที่ว่างจากรอบอื่น (ไม่เขียนทับค่าที่มีแล้ว) */
export function mergeSlips(list: ParsedSlip[]): ParsedSlip {
  if (!list.length) throw new Error('mergeSlips: no results');
  const sorted = [...list].sort((a, b) => scoreSlip(b) - scoreSlip(a));
  const out = { ...sorted[0] };
  for (const o of sorted.slice(1)) {
    if (out.amount == null && o.amount != null) out.amount = o.amount;
    if (out.date == null && o.date != null) out.date = o.date;
    if (!out.bank && o.bank) out.bank = o.bank;
    if (!isPlausibleNote(out.note) && isPlausibleNote(o.note)) {
      out.note = o.note;
      out.noteGuessed = o.noteGuessed;
      out.noteLabelSeen = out.noteLabelSeen || o.noteLabelSeen;
    }
  }
  return out;
}

/** อ่าน QR มาตรฐานสลิปโอนเงินไทย (TLV): tag 00 → {00: API id, 01: รหัสธนาคาร, 02: เลขอ้างอิง} */
export function parseSlipQr(raw: string): SlipQr {
  const result: SlipQr = { raw, bankCode: null, transRef: null };
  const tlv = (s: string) => {
    const out: Record<string, string> = {};
    let i = 0;
    while (i + 4 <= s.length) {
      const tag = s.slice(i, i + 2);
      const len = Number(s.slice(i + 2, i + 4));
      if (!/^\d{2}$/.test(tag) || !Number.isFinite(len)) break;
      out[tag] = s.slice(i + 4, i + 4 + len);
      i += 4 + len;
    }
    return out;
  };
  try {
    const top = tlv(raw);
    if (top['00']) {
      const sub = tlv(top['00']);
      if (sub['01'] && /^\d{3}$/.test(sub['01'])) result.bankCode = sub['01'];
      if (sub['02']) result.transRef = sub['02'];
    }
  } catch {
    /* ไม่ใช่รูปแบบมาตรฐาน — ใช้ raw อย่างเดียว */
  }
  return result;
}

export function slipRefFromQr(qr: SlipQr): string {
  return qr.transRef ? `${qr.bankCode ?? 'x'}:${qr.transRef}` : qr.raw;
}
