import { describe, expect, it } from 'vitest';
import { chooseTarget, matchPot } from './categorize';
import { groupByPot, lastDayOfMonth, monthlySeries, sortEntries, stateAt, summarizeAll, summarizePot, withdrawLimit } from './savings';
import type { Category, Pot, PotEntry } from './types';

let n = 0;
const e = (potId: string, kind: PotEntry['kind'], amount: number, date: string, over: Partial<PotEntry> = {}): PotEntry => ({
  id: `e${String(++n).padStart(6, '0')}`, potId, kind, amount, date, note: '', source: 'manual', slipRef: null, bank: null, createdAt: n, ...over
});
const pot = (id: string, over: Partial<Pot> = {}): Pot => ({ id, name: id, icon: '📈', color: '#000', keywords: [], target: 0, order: 1, ...over });

describe('stateAt — ยอดและเงินต้น', () => {
  it('ฝาก/ถอน: มูลค่า = เงินต้น = ฝาก − ถอน', () => {
    const list = sortEntries([e('p', 'in', 5000, '2026-01-10'), e('p', 'in', 3000, '2026-02-10'), e('p', 'out', 1000, '2026-03-01')]);
    expect(stateAt(list, '2026-03-31')).toEqual({ value: 7000, principal: 7000 });
    expect(stateAt(list, '2026-02-28')).toEqual({ value: 8000, principal: 8000 });
  });

  it('วันที่ตรงกับรายการนับรวม (inclusive) และก่อนรายการแรก = 0', () => {
    const list = sortEntries([e('p', 'in', 100, '2026-05-05')]);
    expect(stateAt(list, '2026-05-04')).toEqual({ value: 0, principal: 0 });
    expect(stateAt(list, '2026-05-05')).toEqual({ value: 100, principal: 0 + 100 });
  });

  it('อัปเดตมูลค่า: ตั้งมูลค่าใหม่โดยเงินต้นไม่เปลี่ยน แล้วฝาก/ถอนหลังจากนั้นปรับต่อจากมูลค่านั้น', () => {
    const list = sortEntries([
      e('p', 'in', 10000, '2026-01-01'),
      e('p', 'value', 12500, '2026-02-01'), // ราคาขึ้น
      e('p', 'in', 2000, '2026-03-01'), // ฝากเพิ่มหลังอัปเดตมูลค่า
      e('p', 'out', 500, '2026-03-15')
    ]);
    expect(stateAt(list, '2026-01-31')).toEqual({ value: 10000, principal: 10000 });
    expect(stateAt(list, '2026-02-01')).toEqual({ value: 12500, principal: 10000 });
    expect(stateAt(list, '2026-03-31')).toEqual({ value: 14000, principal: 11500 }); // 12500 + 2000 − 500
  });

  it('มูลค่าลดลงได้ (ขาดทุน) และมูลค่า 0 ได้', () => {
    const list = sortEntries([e('p', 'in', 1000, '2026-01-01'), e('p', 'value', 0, '2026-02-01')]);
    expect(stateAt(list, '2026-02-01')).toEqual({ value: 0, principal: 1000 });
  });

  it('วันเดียวกันเรียงตามเวลาที่บันทึก (createdAt): อัปเดตมูลค่าก่อนฝากกับหลังฝากให้ผลต่างกัน', () => {
    const a = sortEntries([e('p', 'value', 500, '2026-04-01', { createdAt: 1 }), e('p', 'in', 100, '2026-04-01', { createdAt: 2 })]);
    const b = sortEntries([e('p', 'in', 100, '2026-04-01', { createdAt: 1 }), e('p', 'value', 500, '2026-04-01', { createdAt: 2 })]);
    expect(stateAt(a, '2026-04-01').value).toBe(600);
    expect(stateAt(b, '2026-04-01').value).toBe(500);
  });

  it('ปัดทศนิยม 2 ตำแหน่ง (กัน 0.1+0.2)', () => {
    const list = sortEntries([e('p', 'in', 0.1, '2026-01-01'), e('p', 'in', 0.2, '2026-01-02')]);
    expect(stateAt(list, '2026-01-31').value).toBe(0.3);
  });
});

describe('summarizePot / summarizeAll', () => {
  it('กำไร กำไรเป็น % ความคืบหน้าสู่เป้า และวันที่ล่าสุด', () => {
    const p = pot('p', { target: 20000 });
    const s = summarizePot(p, [e('p', 'in', 10000, '2026-01-01'), e('p', 'value', 12500, '2026-02-01')], '2026-03-01');
    expect(s).toMatchObject({ value: 12500, principal: 10000, gain: 2500, entryCount: 2, lastDate: '2026-02-01' });
    expect(s.gainPct).toBeCloseTo(0.25, 5);
    expect(s.progress).toBeCloseTo(0.625, 5);
  });

  it('ไม่ตั้งเป้า → progress เป็น null · เกินเป้า → ตัดที่ 1 · เงินต้น ≤ 0 → ไม่มี %', () => {
    expect(summarizePot(pot('p'), [e('p', 'in', 100, '2026-01-01')], '2026-01-02').progress).toBeNull();
    expect(summarizePot(pot('p', { target: 50 }), [e('p', 'in', 100, '2026-01-01')], '2026-01-02').progress).toBe(1);
    const empty = summarizePot(pot('p'), [], '2026-01-02');
    expect(empty).toMatchObject({ value: 0, principal: 0, gain: 0, gainPct: null, entryCount: 0, lastDate: null });
  });

  it('ยอดรวมทุกกอง', () => {
    const a = summarizePot(pot('a'), [e('a', 'in', 1000, '2026-01-01'), e('a', 'value', 1500, '2026-01-02')], '2026-01-03');
    const b = summarizePot(pot('b'), [e('b', 'in', 2000, '2026-01-01')], '2026-01-03');
    const t = summarizeAll([a, b]);
    expect(t).toMatchObject({ value: 3500, principal: 3000, gain: 500 });
    expect(t.gainPct).toBeCloseTo(500 / 3000, 5);
    expect(summarizeAll([])).toEqual({ value: 0, principal: 0, gain: 0, gainPct: null });
  });

  it('groupByPot แยกตามกอง', () => {
    const g = groupByPot([e('a', 'in', 1, '2026-01-01'), e('b', 'in', 1, '2026-01-01'), e('a', 'out', 1, '2026-01-02')]);
    expect(g.get('a')).toHaveLength(2);
    expect(g.get('b')).toHaveLength(1);
  });
});

describe('monthlySeries — ข้อมูลกราฟรายเดือน', () => {
  const today = new Date(2026, 10, 28); // 28 พ.ย. 2026

  it('จุดละเดือน เริ่มจากเดือนที่มีรายการแรก ถึงเดือนปัจจุบัน ค่า ณ สิ้นเดือน', () => {
    const list = [e('p', 'in', 1000, '2026-09-15'), e('p', 'in', 500, '2026-10-20'), e('p', 'out', 300, '2026-11-10')];
    expect(monthlySeries([list], today)).toEqual([
      { month: '2026-09', value: 1000, principal: 1000 },
      { month: '2026-10', value: 1500, principal: 1500 },
      { month: '2026-11', value: 1200, principal: 1200 }
    ]);
  });

  it('เดือนปัจจุบันนับถึงวันนี้เท่านั้น (รายการวันที่ในอนาคตไม่นับ)', () => {
    const list = [e('p', 'in', 100, '2026-11-20'), e('p', 'in', 999, '2026-11-30')];
    const s = monthlySeries([list], today);
    expect(s[s.length - 1]).toEqual({ month: '2026-11', value: 100, principal: 100 });
  });

  it('ไม่เกิน maxMonths และมีอย่างน้อย 2 จุดเสมอ (แม้เริ่มเดือนนี้หรือไม่มีข้อมูล)', () => {
    const old = [e('p', 'in', 100, '2020-01-01')];
    expect(monthlySeries([old], today, 12)).toHaveLength(12);
    expect(monthlySeries([old], today, 12)[0].month).toBe('2025-12');
    const thisMonth = monthlySeries([[e('p', 'in', 100, '2026-11-02')]], today);
    expect(thisMonth).toHaveLength(2);
    expect(thisMonth[0]).toEqual({ month: '2026-10', value: 0, principal: 0 });
    expect(monthlySeries([], today)).toHaveLength(2);
  });

  it('รวมหลายกองโดยแต่ละกองคำนวณแยกกัน: อัปเดตมูลค่าของกองหนึ่งไม่กระทบอีกกอง', () => {
    const a = [e('a', 'in', 1000, '2026-10-01'), e('a', 'value', 1400, '2026-11-01')];
    const b = [e('b', 'in', 2000, '2026-10-01')];
    expect(monthlySeries([a, b], today)).toEqual([
      { month: '2026-10', value: 3000, principal: 3000 },
      { month: '2026-11', value: 3400, principal: 3000 }
    ]);
  });

  it('lastDayOfMonth รวมปีอธิกสุรทิน', () => {
    expect(lastDayOfMonth('2026-02')).toBe('2026-02-28');
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31');
  });
});

describe('withdrawLimit', () => {
  it('ยอดที่ถอนได้ = มูลค่าของกอง ณ วันนั้น', () => {
    const list = [e('p', 'in', 1000, '2026-01-01'), e('p', 'value', 1300, '2026-02-01')];
    expect(withdrawLimit(list, '2026-01-15')).toBe(1000);
    expect(withdrawLimit(list, '2026-02-15')).toBe(1300);
  });
});

describe('จับคู่ note กับกองเงินออม', () => {
  const pots = [pot('stock', { name: 'ออมซื้อหุ้น', keywords: ['หุ้น', 'dca'] }), pot('lotto', { name: 'ซื้อสลาก', keywords: ['สลาก'] }), pot('emg', { name: 'เงินเก็บฉุกเฉิน', keywords: ['ฉุกเฉิน'] })];
  const cat = (id: string, name: string, keywords: string[]): Category => ({ id, name, keywords, groupId: 'g', type: 'expense', icon: '', order: 0 });
  const cats = [cat('food', 'อาหาร', ['ข้าว', 'ค่าข้าว', 'ออม']), cat('coffee', 'กาแฟ', ['กาแฟ'])];

  it('matchPot: ตรงชื่อหรือ keyword ไม่สนตัวพิมพ์/ช่องว่าง', () => {
    expect(matchPot('ซื้อ หุ้น PTT', pots)?.pot.id).toBe('stock');
    expect(matchPot('DCA กองทุน', pots)?.pot.id).toBe('stock');
    expect(matchPot('ซื้อสลาก 2 ใบ', pots)?.pot.id).toBe('lotto');
    expect(matchPot('เก็บฉุกเฉิน', pots)?.pot.id).toBe('emg');
    expect(matchPot('ค่าข้าว', pots)).toBeNull();
    expect(matchPot('', pots)).toBeNull();
  });

  it('chooseTarget: note เกี่ยวกับเงินออมเข้ากอง · ค่าใช้จ่ายทั่วไปเข้าหมวด · ไม่ตรงอะไร = null', () => {
    expect(chooseTarget('ออมหุ้น', cats, pots)).toMatchObject({ kind: 'pot', pot: { id: 'stock' }, term: 'หุ้น' });
    expect(chooseTarget('ค่าข้าว', cats, pots)).toMatchObject({ kind: 'category', category: { id: 'food' } });
    expect(chooseTarget('ซื้อของ', cats, pots)).toBeNull();
  });

  it('คำที่เจาะจงกว่า (ยาวกว่า) ชนะ ไม่ว่าอยู่ฝั่งหมวดหรือกอง · คะแนนเท่ากันกองชนะ', () => {
    // "ออม" ของหมวดอาหารสั้นกว่า "หุ้น"? ยาว 3 ตัว (ออม) vs 3 ตัว (หุ้น) → เท่ากัน → กองชนะ
    expect(chooseTarget('ออมหุ้น', cats, pots)?.kind).toBe('pot');
    // keyword ของกองสั้นกว่าของหมวด → หมวดชนะ
    const p2 = [pot('x', { name: 'กองx', keywords: ['กา'] })];
    expect(chooseTarget('ซื้อกาแฟ', cats, p2)).toMatchObject({ kind: 'category', category: { id: 'coffee' } });
  });

  it('ไม่มีกองเลย → ทำงานเหมือนจับคู่หมวดเดิม', () => {
    expect(chooseTarget('ค่าข้าว', cats, [])).toMatchObject({ kind: 'category' });
  });
});
