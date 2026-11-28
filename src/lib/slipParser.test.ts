import { describe, it, expect } from 'vitest';
import { parseSlipText, parseSlipQr, slipRefFromQr, cleanOcrText, isCompleteSlip, isPlausibleNote, mergeSlips, scoreSlip, type ParsedSlip } from './slipParser';
import { matchCategory, normalizeText, parseKeywords } from './categorize';
import type { Category } from './types';

const NOW = new Date(2026, 10, 22);

describe('parseSlipText', () => {
  it('อ่านสลิปแบบ K PLUS', () => {
    const text = `โอนเงินสำเร็จ
22 พ.ย. 69 14:35 น.
นาย ก ทดสอบ
ธ.กสิกรไทย
xxx-x-x1234-x
นาง ข ตัวอย่าง
ธ.ไทยพาณิชย์
เลขที่รายการ:
015326143512ABC1234
จำนวน:
1,250.00 บาท
ค่าธรรมเนียม:
0.00 บาท
บันทึกช่วยจำ: ค่าข้าว`;
    const r = parseSlipText(text, NOW);
    expect(r.amount).toBe(1250);
    expect(r.date).toBe('2026-11-22T14:35');
    expect(r.note).toBe('ค่าข้าว');
    expect(r.bank).toBe('กสิกรไทย');
  });

  it('อ่านสลิปที่ OCR แทรกช่องว่างและป้าย note อยู่คนละบรรทัด', () => {
    const text = `จ่ายบิลสำเร็จ
3 ม . ค . 2569 - 09:05
จํา นวน เงิน
89.50
บันทึก ช่วย จํา
กา แฟ`;
    const r = parseSlipText(text, NOW);
    expect(r.amount).toBe(89.5);
    expect(r.date).toBe('2026-01-03T09:05');
    expect(r.note).toBe('กาแฟ');
  });

  it('อ่านสลิปภาษาอังกฤษ', () => {
    const text = `Transfer successful
22 Nov 2026, 08:15
Amount 12,000.00 THB
Fee 0.00 THB
Memo: rent`;
    const r = parseSlipText(text, NOW);
    expect(r.amount).toBe(12000);
    expect(r.date).toBe('2026-11-22T08:15');
    expect(r.note).toBe('rent');
  });

  it('ไม่มี note ก็ไม่พัง', () => {
    const r = parseSlipText('จำนวนเงิน 500.00 บาท\n01/11/2569 10:00', NOW);
    expect(r.amount).toBe(500);
    expect(r.date).toBe('2026-11-01T10:00');
    expect(r.note).toBe('');
  });

  it('ไม่หยิบค่าธรรมเนียมหรือยอดคงเหลือเป็นยอดเงิน', () => {
    const r = parseSlipText('ยอดคงเหลือ 99,999.00\nค่าธรรมเนียม 10.00\n350.00 บาท', NOW);
    expect(r.amount).toBe(350);
  });
});

describe('parseSlipQr', () => {
  it('แยกรหัสธนาคารและเลขอ้างอิง', () => {
    const raw = '004100060000010103014022520261122ABCDEFGHIJKL5102TH9104ABCD';
    const qr = parseSlipQr(raw);
    expect(qr.bankCode).toBe('014');
    expect(qr.transRef).toBe('20261122ABCDEFGHIJKL');
    expect(slipRefFromQr(qr)).toBe('014:20261122ABCDEFGHIJKL');
  });
  it('QR รูปแบบอื่นใช้ข้อความดิบ', () => {
    const qr = parseSlipQr('hello');
    expect(slipRefFromQr(qr)).toBe('hello');
  });
});

const cat = (id: string, name: string, type: 'income' | 'expense', keywords: string[] = []): Category => ({
  id, name, type, keywords, groupId: 'g', icon: '', order: 0
});

describe('matchCategory', () => {
  const cats = [
    cat('food', 'อาหาร', 'expense', ['ข้าว', 'ค่าข้าว', 'กาแฟ']),
    cat('coffee', 'คาเฟ่', 'expense', ['กาแฟสด']),
    cat('salary', 'เงินเดือน', 'income', ['salary']),
    cat('travel', 'เดินทาง', 'expense', ['BTS', 'grab'])
  ];
  it('ตรงชื่อหมวด', () => expect(matchCategory('อาหาร', cats)?.category.id).toBe('food'));
  it('keyword ที่ยาวกว่าชนะ', () => expect(matchCategory('กาแฟสดเย็น', cats)?.category.id).toBe('coffee'));
  it('ไม่สนตัวพิมพ์และช่องว่าง', () => expect(matchCategory('Grab ไปทำงาน', cats)?.category.id).toBe('travel'));
  it('ไม่ตรงอะไรเลย', () => expect(matchCategory('ซื้อของ', cats)).toBeNull());
  it('ค่าว่าง', () => expect(matchCategory('', cats)).toBeNull());
});

describe('helpers', () => {
  it('normalizeText รวม ํา', () => expect(normalizeText('จํา นวน')).toBe('จำนวน'));
  it('cleanOcrText ลบช่องว่างในคำไทย', () => expect(cleanOcrText('กา แฟ 50')).toBe('กาแฟ 50'));
  it('parseKeywords ตัดซ้ำ', () => expect(parseKeywords('ข้าว, กาแฟ\nข้าว ,')).toEqual(['ข้าว', 'กาแฟ']));
});

// ข้อความ OCR จริงของสลิป MAKE by KBank (ช่อง note เป็นกล่องเปล่าไม่มีป้ายกำกับ) ปรับชื่อ/เลขรายการเป็นข้อมูลสมมติ
const MAKE_SLIP = `—-—   ๐   (=
โอนเงินสําเร็จ                      make
23 พ.ุย. 2569 11:15                                       ศกด
 นาย ก ทดสอบ
0๐๐5๓00001-%
 นาง ข ตัวอย่าง ils
XXX-X-X0000-x
จํานวน
1.00 vn
ค่าธรรมเนียม
0.00 บาท                                       สแกนเพอตรวจสอบ
เลขที่รายการ: 012345678abcdefghiJK
test`;
const withTail = (tail: string) => MAKE_SLIP.replace(/\ntest$/, tail);

describe('สลิปที่ช่อง note ไม่มีป้ายกำกับ (MAKE by KBank)', () => {
  it('เดา note จากข้อความท้ายสลิป และอ่านวันที่ที่ OCR แทรกสระผิดที่ได้', () => {
    const r = parseSlipText(MAKE_SLIP, new Date(2026, 10, 23));
    expect(r.note).toBe('test');
    expect(r.noteGuessed).toBe(true);
    expect(r.amount).toBe(1);
    expect(r.date).toBe('2026-11-23T11:15');
  });

  it('ตัดสัญลักษณ์ขยะที่เกิดจากไอคอนกระดาษบินข้างกล่อง note', () => {
    for (const tail of ['\ntest ©', '\ntest >', '\n= test |', '\ntest\nุ', '\ntest\n>>']) {
      const r = parseSlipText(withTail(tail), new Date(2026, 10, 23));
      expect(r.note, JSON.stringify(tail)).toBe('test');
    }
  });

  it('note ภาษาไทยและคำอังกฤษยาว ๆ ไม่ถูกเข้าใจผิดว่าเป็นเลขรายการ', () => {
    expect(parseSlipText(withTail('\nค่าข้าว')).note).toBe('ค่าข้าว');
    expect(parseSlipText(withTail('\nrestaurant')).note).toBe('restaurant');
  });

  it('เลขที่รายการที่ขึ้นบรรทัดใหม่ไม่ถูกหยิบเป็น note', () => {
    const t = MAKE_SLIP.replace('เลขที่รายการ: 012345678abcdefghiJK', 'เลขที่รายการ:\n012345678abcdefghiJK');
    expect(parseSlipText(t).note).toBe('test');
    expect(parseSlipText(t.replace(/\ntest$/, '')).note).toBe('');
  });

  it('สลิปที่ไม่ได้พิมพ์ note → ว่าง ไม่เดามั่ว', () => {
    const r = parseSlipText(withTail(''));
    expect(r.note).toBe('');
    expect(r.noteGuessed).toBe(false);
  });

  it('ข้อความท้ายสลิปที่เป็นของระบบ (สแกนตรวจสอบ/ขอบคุณ) ไม่ใช่ note', () => {
    expect(parseSlipText(withTail('\nสแกนเพื่อตรวจสอบ\nขอบคุณที่ใช้บริการ')).note).toBe('');
  });

  it('มีป้ายกำกับแต่ค่าว่าง → ไม่เดา', () => {
    const r = parseSlipText('จำนวน\n50.00 บาท\n01/11/2569 10:00\nบันทึกช่วยจำ:\n');
    expect(r.note).toBe('');
    expect(r.noteGuessed).toBe(false);
  });

  it('มีป้ายกำกับ → ใช้ค่าจากป้าย ไม่ใช่การเดา', () => {
    const r = parseSlipText('จำนวน 50.00 บาท\nบันทึกช่วยจำ: ค่าข้าว\n01/11/2569 10:00\nเลขที่รายการ: 012345678abcdefghiJK\nข้อความอื่น');
    expect(r.note).toBe('ค่าข้าว');
    expect(r.noteGuessed).toBe(false);
  });
});

describe('วันที่ที่ OCR อ่านชื่อเดือนเพี้ยน', () => {
  const NOW = new Date(2026, 10, 23);
  const d = (s: string) => parseSlipText(`${s} 09:30\nจำนวน 10.00 บาท`, NOW).date;

  it('สระ/วรรณยุกต์แทรกผิดที่', () => {
    expect(d('23 พ.ุย. 2569')).toBe('2026-11-23T09:30');
    expect(d('5 ม.ิ.ย. 2569')).toBe('2026-06-05T09:30');
    expect(d('1 ต.ั.ค. 2569')).toBe('2026-10-01T09:30');
  });

  it('ชื่อเดือนที่ถูกต้องยังอ่านได้เหมือนเดิม รวมคู่ที่ตัดสระแล้วซ้ำกัน (ม.ค. กับ มี.ค.)', () => {
    expect(d('3 ม.ค. 2569')).toBe('2026-01-03T09:30');
    expect(d('3 มี.ค. 2569')).toBe('2026-03-03T09:30');
    expect(d('22 พฤศจิกายน 2569')).toBe('2026-11-22T09:30');
  });

  it('เดือนที่คลุมเครือหลังตัดสระ → ไม่เดา (คืน null ให้ผู้ใช้กรอกเอง)', () => {
    expect(d('3 ม.ุค. 2569')).toBeNull();
  });
});

describe('QR ของสลิป KBank จริง', () => {
  it('โครงสร้าง TLV: รหัสธนาคาร 004 และเลขอ้างอิง 20 ตัว', () => {
    const sub = '0006000001' + '0103004' + '0220' + 'ABCDEFGHIJ0123456789';
    const raw = '0041' + sub + '5102TH' + '9104ABCD';
    expect(raw).toHaveLength(59);
    const qr = parseSlipQr(raw);
    expect(qr.bankCode).toBe('004');
    expect(qr.transRef).toBe('ABCDEFGHIJ0123456789');
    expect(slipRefFromQr(qr)).toBe('004:ABCDEFGHIJ0123456789');
  });
});


// ---------- สลิปจริง 3 แบบ (ข้อความ OCR จริง ปรับชื่อ/เลขบัญชี/เลขรายการเป็นข้อมูลสมมติ) ----------
const NOW28 = new Date(2026, 10, 28, 12, 0);

// K PLUS ภาษาอังกฤษ: พื้นหลังไล่สีมีรูปแมว ต้องอ่านด้วยรูปที่ผ่านการปรับคอนทราสต์ · ป้าย "Memo:" ค่าอยู่บรรทัดเดียวกัน · เวลา AM/PM
const KPLUS = `ก๑ Transfer Completed       I<+
28 Nov 26 10:22 AM
 MS. SAMPLE NAME    |
KBank
$7  XXX-X-X1111-%           y. pe |
Sample Receiver &%
m7  GSB  :
|     XXX-X-X2222-XxX         |      "a  |
33 Amount                 38 i!   1  |
LL          8,000.00 sang
"Fee:
 ๐      0.00 Bah
Transaction ID:
012345678901ABC00001 Y verity stip
Memo: Saving`;

// MyMo by GSB: ป้าย "Note" อยู่บรรทัดเดียว ค่าอยู่บรรทัดถัดไป · ยอดอยู่บรรทัดถัดจาก "Amount" · วันที่ตัวพิมพ์ใหญ่ · ไม่มีคำว่าบาท
const MYMO = `PromptPay Transfer Successful

Amount

1.00

0.00 Fee
REF: 123456789012I000001A1234
28 NOV 2026 10:33

From
นางสาว ตัวอย่าง ทดสอบ
Government Savings Bank
0203xxxx0000

To

MS. SAMPLE RECEIVER
PromptPay

XXx-xxx-0000

Note
กิน i
-- 4> ” เโ๊ไ0ส07
QR Code

Scan this QR Code to check the
transactional information

๓`;

// SCB Easy: OCR อ่าน "บันทึกช่วยจำ" เป็น "ปันทึกช่วยจํา" (บ→ป) และมีขยะหลัง note + ข้อความท้ายสลิป
const SCB = `-- i iis
@ โอนเงินสําเร็จ
28 พ.ย. 2569 - 10:33
รหัสอ้างอิง: 202611280AbCdEfGhIjKlMnO

จาก                           @ 0.ส.ตัวอย่าง ท.

XXX-XXX000-0
ไปยัง                        @ u.a. ตัวอย่าง ทดสอบ

%-0000
จํานวนเงิน                             1.00
ปันทึกช่วยจํา
กิน
ชรต
5 —       -   - ad      [=]; ไว [=]
ผู้รับเงินสามารถสแกนคิวอาร์โค้ดน์เพือ         :    ท
-                 of

ตรวจสอบสถานะการโอนเงิน             =       .`;

describe('สลิปจริง: K PLUS (อังกฤษ, Memo)', () => {
  it('อ่านยอด วันเวลา (AM) note ธนาคาร', () => {
    const r = parseSlipText(KPLUS, NOW28);
    expect(r).toMatchObject({ amount: 8000, date: '2026-11-28T10:22', note: 'Saving', noteGuessed: false, noteLabelSeen: true, bank: 'กสิกรไทย' });
  });

  it('เวลา AM/PM: PM บวก 12, 12 AM = 00, 12 PM = 12', () => {
    const t = (hhmm: string) => parseSlipText(`28 Nov 26 ${hhmm}\nAmount: 5.00 Baht`, NOW28).date;
    expect(t('03:45 PM')).toBe('2026-11-28T15:45');
    expect(t('12:05 AM')).toBe('2026-11-28T00:05');
    expect(t('12:30 PM')).toBe('2026-11-28T12:30');
    expect(t('11:59 pm')).toBe('2026-11-28T23:59');
    expect(t('09:10')).toBe('2026-11-28T09:10'); // ไม่มี AM/PM = 24 ชั่วโมงตามเดิม
  });
});

describe('สลิปจริง: MyMo by GSB (ป้าย Note แยกบรรทัด)', () => {
  it('อ่านยอดที่อยู่ใต้คำว่า Amount, วันที่ตัวพิมพ์ใหญ่, note ที่อยู่บรรทัดถัดจาก Note', () => {
    const r = parseSlipText(MYMO, NOW28);
    expect(r).toMatchObject({ amount: 1, date: '2026-11-28T10:33', note: 'กิน', noteGuessed: false, noteLabelSeen: true, bank: 'ออมสิน' });
  });

  it('ถ้ายอดตัวใหญ่ถูกข้ามไป จะไม่หยิบ 0.00 (ค่าธรรมเนียม) มาเป็นยอด', () => {
    const r = parseSlipText(MYMO.replace('\n1.00\n', '\n'), NOW28);
    expect(r.amount).toBeNull();
  });
});

describe('ขยะท้าย note จากไอคอนข้างช่อง note', () => {
  const t = (note: string) => parseSlipText(`จำนวนเงิน 1.00\n28 พ.ย. 2569 10:33\nNote\n${note}`, NOW28).note;

  it('ตัดตัวอักษรเดี่ยวคล้ายขีดและสัญลักษณ์ที่ท้ายออก (ที่เจอจริง: "กิน i" ในสลิป MyMo)', () => {
    expect(t('กิน i')).toBe('กิน');
    expect(t('กิน |')).toBe('กิน');
    expect(t('test ©')).toBe('test');
    expect(t('test > —')).toBe('test');
    expect(parseSlipText('Memo: Saving ©', NOW28).note).toBe('Saving');
  });

  it('ไม่ตัดเครื่องหมายที่เป็นส่วนของข้อความจริง', () => {
    expect(t('(ส่วนตัว)')).toBe('(ส่วนตัว)');
    expect(t('7-11')).toBe('7-11');
    expect(t('ค่าข้าว 50')).toBe('ค่าข้าว 50');
    expect(t('ซื้อของ item')).toBe('ซื้อของ item'); // คำที่ลงท้ายด้วย i แต่ไม่ใช่ตัวเดี่ยว
    expect(t('Plan B')).toBe('Plan B');
  });
});

describe('สลิปจริง: SCB Easy (ป้ายถูกอ่านเพี้ยน)', () => {
  it('จับ "ปันทึกช่วยจำ" เป็นป้าย note ได้ และไม่หยิบขยะท้ายสลิปมาปน', () => {
    const r = parseSlipText(SCB, NOW28);
    expect(r).toMatchObject({ amount: 1, date: '2026-11-28T10:33', note: 'กิน', noteGuessed: false, noteLabelSeen: true });
  });

  it('ป้ายเพี้ยนอื่น ๆ ที่เห็นบ่อย ยังจับได้ แต่คำสั้น ๆ ที่ไม่ใช่ป้ายไม่ถูกจับ', () => {
    for (const label of ['ปันทึกช่วยจำ', 'บันทึกช่วยจา', 'บนทึกช่วยจำ', 'บันทึก ช่วย จำ', 'บันทึกช่วยจํา']) {
      expect(parseSlipText(`จำนวนเงิน 1.00\n28 พ.ย. 2569 10:33\n${label}\nกิน`, NOW28).note, label).toBe('กิน');
    }
    // "ข้อความ" ต้องตรง ไม่ใช่ทุกคำที่คล้าย
    expect(parseSlipText('จำนวนเงิน 1.00\n28 พ.ย. 2569 10:33\nข้อมูล\nกิน', NOW28).noteLabelSeen).toBe(false);
  });
});

describe('วันที่ที่เป็นไปไม่ได้', () => {
  it('ปีที่ OCR อ่านผิดจนได้วันที่ในอนาคตไกล → อ่านไม่ได้ (null) แทนที่จะได้ปี 2126', () => {
    expect(parseSlipText('28 พ.ย. 2669 - 10:33\nจำนวนเงิน 1.00', NOW28).date).toBeNull();
    expect(parseSlipText('28 พ.ย. 2569 - 10:33\nจำนวนเงิน 1.00', NOW28).date).toBe('2026-11-28T10:33');
  });

  it('ยอมให้เลยเวลาปัจจุบันได้ไม่เกิน 3 วัน (นาฬิกาเครื่องคลาด) แต่เกินแล้วไม่รับ', () => {
    expect(parseSlipText('30 พ.ย. 2569 08:00\nจำนวนเงิน 1.00', NOW28).date).toBe('2026-11-30T08:00');
    expect(parseSlipText('5 ธ.ค. 2569 08:00\nจำนวนเงิน 1.00', NOW28).date).toBeNull();
  });
});

describe('การเดา note ที่ไม่มีป้ายกำกับ — ไม่หยิบขยะ', () => {
  const NOLABEL = (tail: string) => `28 พ.ย. 2569 10:33\nจำนวน 1.00 บาท\nเลขที่รายการ: 012345678abcdefghiJK${tail}`;

  it('หยุดที่ข้อความท้ายสลิปหลังได้ note แล้ว และข้ามบรรทัดสัญลักษณ์ล้วน', () => {
    expect(parseSlipText(NOLABEL('\n5 — - - [=];\ntest\nผู้รับเงินสามารถสแกนคิวอาร์โค้ด\nขยะอื่น'), NOW28).note).toBe('test');
  });

  it('เอาไม่เกิน 2 บรรทัด', () => {
    expect(parseSlipText(NOLABEL('\nบรรทัดหนึ่ง\nบรรทัดสอง\nบรรทัดสาม'), NOW28).note).toBe('บรรทัดหนึ่ง บรรทัดสอง');
  });
});

describe('คะแนน/รวมผลหลายรอบอ่าน', () => {
  const base: ParsedSlip = { amount: null, date: null, note: '', noteGuessed: false, noteLabelSeen: false, bank: null };

  it('isPlausibleNote: ต้องมีตัวอักษรหรือตัวเลข ไม่ใช่สัญลักษณ์ล้วน', () => {
    expect(isPlausibleNote('กิน')).toBe(true);
    expect(isPlausibleNote('test 1')).toBe(true);
    for (const bad of ['', '—', '> —', '๋', '  ']) expect(isPlausibleNote(bad), bad).toBe(false);
  });

  it('isCompleteSlip: ต้องมียอด+วันที่ · เจอป้าย note แล้วค่าต้องอ่านออก · ไม่เจอป้ายไม่ต้องรอ note', () => {
    const ok = { ...base, amount: 1, date: '2026-11-28T10:33' };
    expect(isCompleteSlip(ok)).toBe(true);
    expect(isCompleteSlip({ ...ok, amount: null })).toBe(false);
    expect(isCompleteSlip({ ...ok, date: null })).toBe(false);
    expect(isCompleteSlip({ ...ok, noteLabelSeen: true, note: '—' })).toBe(false);
    expect(isCompleteSlip({ ...ok, noteLabelSeen: true, note: 'กิน' })).toBe(true);
  });

  it('scoreSlip: note ที่ได้จากป้ายมีค่ามากกว่าที่เดา', () => {
    const a = { ...base, amount: 1, date: 'x', note: 'กิน', noteLabelSeen: true };
    expect(scoreSlip(a)).toBeGreaterThan(scoreSlip({ ...a, noteGuessed: true, noteLabelSeen: false }));
    expect(scoreSlip({ ...a, bank: 'กสิกรไทย' })).toBeGreaterThan(scoreSlip(a));
  });

  it('mergeSlips: ใช้รอบที่คะแนนสูงสุดเป็นหลัก เติมเฉพาะช่องที่ว่างจากรอบอื่น ไม่เขียนทับ', () => {
    const best = { ...base, amount: 1, date: '2026-11-28T10:33', note: '—', noteLabelSeen: true };
    const other = { ...base, amount: 999, date: '2020-01-01T00:00', note: 'กิน', noteLabelSeen: true, bank: 'ออมสิน' };
    const m = mergeSlips([other, { ...best, amount: 1 }].map((x, i) => (i === 0 ? { ...x, date: null, amount: null } : x)));
    expect(m.amount).toBe(1);
    expect(m.date).toBe('2026-11-28T10:33');
    expect(m.note).toBe('กิน'); // note ของรอบหลักอ่านไม่ออก → ใช้ของรอบอื่น
    expect(m.bank).toBe('ออมสิน');
    expect(() => mergeSlips([])).toThrow();
    // ไม่เขียนทับค่าที่มีแล้ว (รอบหลักคะแนนสูงกว่า แม้อีกรอบมียอด/วันที่คนละค่า)
    const keep = mergeSlips([{ ...base, amount: 999, date: '2020-01-01T00:00' }, { ...best, note: 'ok' }]);
    expect(keep.amount).toBe(1);
    expect(keep.date).toBe('2026-11-28T10:33');
    expect(keep.note).toBe('ok');
  });
});
