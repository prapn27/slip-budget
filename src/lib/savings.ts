import { monthKey } from './format';
import type { Pot, PotEntry } from './types';

/**
 * คำนวณเงินออม/สินทรัพย์จากความเคลื่อนไหว (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล)
 *
 * - ฝาก (in)   → เงินต้นและมูลค่าเพิ่มขึ้น
 * - ถอน (out)  → เงินต้นและมูลค่าลดลง
 * - อัปเดตมูลค่า (value) → ตั้งมูลค่า ณ วันนั้นเป็นค่าที่ระบุ (เงินต้นไม่เปลี่ยน) ฝาก/ถอนหลังจากนั้นปรับมูลค่าต่อจากค่านี้
 * ยอดปัจจุบัน (value) ของกองที่ไม่เคยอัปเดตมูลค่า จึงเท่ากับเงินต้น (ฝาก − ถอน)
 * กำไร/ขาดทุน = มูลค่า − เงินต้น
 */
export interface PotState {
  value: number;
  principal: number;
}

/** เรียงตามวันที่ → เวลาที่บันทึก (createdAt) → id ให้ลำดับในวันเดียวกันคงที่ */
export function sortEntries(entries: PotEntry[]): PotEntry[] {
  return [...entries].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id)
  );
}

/** สถานะของกอง ณ สิ้นวัน `date` (YYYY-MM-DD, รวมวันนั้น) — `sorted` ต้องผ่าน sortEntries แล้ว */
export function stateAt(sorted: PotEntry[], date: string): PotState {
  let value = 0;
  let principal = 0;
  for (const e of sorted) {
    if (e.date > date) break;
    if (e.kind === 'in') {
      principal += e.amount;
      value += e.amount;
    } else if (e.kind === 'out') {
      principal -= e.amount;
      value -= e.amount;
    } else {
      value = e.amount;
    }
  }
  return { value: round2(value), principal: round2(principal) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface PotSummary {
  pot: Pot;
  value: number;
  principal: number;
  gain: number;
  /** กำไร/ขาดทุนเป็นสัดส่วนของเงินต้น (null ถ้าเงินต้น ≤ 0) */
  gainPct: number | null;
  /** ความคืบหน้าสู่เป้า 0..1 (ตัดที่ 1) หรือ null ถ้าไม่ได้ตั้งเป้า */
  progress: number | null;
  entryCount: number;
  lastDate: string | null;
}

export function summarizePot(pot: Pot, entries: PotEntry[], today: string): PotSummary {
  const sorted = sortEntries(entries);
  const { value, principal } = stateAt(sorted, today);
  const gain = round2(value - principal);
  const target = pot.target ?? 0;
  return {
    pot,
    value,
    principal,
    gain,
    gainPct: principal > 0 ? gain / principal : null,
    progress: target > 0 ? Math.max(0, Math.min(1, value / target)) : null,
    entryCount: sorted.length,
    lastDate: sorted.length ? sorted[sorted.length - 1].date : null
  };
}

export function groupByPot(entries: PotEntry[]): Map<string, PotEntry[]> {
  const m = new Map<string, PotEntry[]>();
  for (const e of entries) {
    const list = m.get(e.potId);
    if (list) list.push(e);
    else m.set(e.potId, [e]);
  }
  return m;
}

export interface TotalSummary {
  value: number;
  principal: number;
  gain: number;
  gainPct: number | null;
}

/** ยอดรวมทุกกอง (ฝั่งกองที่ถูกลบไปแล้วไม่นับ เพราะรับเฉพาะกองที่ส่งเข้ามา) */
export function summarizeAll(summaries: PotSummary[]): TotalSummary {
  const value = round2(summaries.reduce((s, x) => s + x.value, 0));
  const principal = round2(summaries.reduce((s, x) => s + x.principal, 0));
  const gain = round2(value - principal);
  return { value, principal, gain, gainPct: principal > 0 ? gain / principal : null };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** วันสุดท้ายของเดือน (YYYY-MM-DD) */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(new Date(y, m, 0).getDate())}`;
}

export interface SeriesPoint {
  /** YYYY-MM */
  month: string;
  value: number;
  principal: number;
}

/**
 * ค่า ณ สิ้นเดือนย้อนหลัง (เดือนล่าสุด = เดือนปัจจุบัน นับถึงวันนี้) รวมหลายกอง (แต่ละกองคำนวณแยกแล้วบวก)
 * จำนวนเดือนที่แสดง = นับจากเดือนที่มีรายการแรกถึงเดือนปัจจุบัน จำกัดไม่เกิน maxMonths และมีอย่างน้อย 2 จุด
 */
export function monthlySeries(entryLists: PotEntry[][], today: Date, maxMonths = 12): SeriesPoint[] {
  const sortedLists = entryLists.map(sortEntries);
  const first = sortedLists.map((l) => l[0]?.date).filter(Boolean).sort()[0];
  const nowKey = monthKey(today);
  const todayStr = `${nowKey}-${pad(today.getDate())}`;
  let n = 2;
  if (first) {
    const [fy, fm] = first.slice(0, 7).split('-').map(Number);
    const [ny, nm] = nowKey.split('-').map(Number);
    n = Math.max(2, Math.min(maxMonths, (ny - fy) * 12 + (nm - fm) + 1));
  }
  const out: SeriesPoint[] = [];
  const [ny, nm] = nowKey.split('-').map(Number);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(ny, nm - 1 - i, 1);
    const month = monthKey(d);
    const end = i === 0 ? todayStr : lastDayOfMonth(month);
    let value = 0;
    let principal = 0;
    for (const list of sortedLists) {
      const s = stateAt(list, end);
      value += s.value;
      principal += s.principal;
    }
    out.push({ month, value: round2(value), principal: round2(principal) });
  }
  return out;
}

/** ยอดที่ถอนได้ ณ วันที่ระบุ (มูลค่าของกองในวันนั้น) ใช้กันถอนเกินที่มี */
export function withdrawLimit(entries: PotEntry[], date: string): number {
  return stateAt(sortEntries(entries), date).value;
}
