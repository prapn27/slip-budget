export type TxType = 'income' | 'expense';

export interface Account {
  id: string;
  name: string;
  initialBalance: number;
  color: string;
  order: number;
}

export interface CategoryGroup {
  id: string;
  name: string;
  type: TxType;
  color: string;
  order: number;
}

export interface Category {
  id: string;
  name: string;
  groupId: string;
  type: TxType;
  icon: string;
  /** คำที่ใช้จับคู่กับ note บนสลิป */
  keywords: string[];
  /** งบประมาณต่อเดือน (บาท) — 0 หรือไม่มี = ไม่ตั้งงบ */
  budget?: number;
  order: number;
}

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  /** รูปแบบ YYYY-MM-DDTHH:mm (เวลาท้องถิ่น) เพื่อเรียง/กรองด้วย string ได้ */
  date: string;
  categoryId: string | null;
  accountId: string | null;
  note: string;
  source: 'manual' | 'slip';
  /** ข้อความใน QR บนสลิป ใช้กันนำเข้าซ้ำ */
  slipRef?: string | null;
  bank?: string | null;
  createdAt?: number;
  updatedAt?: number;
}

export type NewTransaction = Omit<Transaction, 'id'>;

/** กองเงินออม/สินทรัพย์ (แยกจากรายรับรายจ่าย) เช่น ออมซื้อหุ้น ซื้อสลาก เงินเก็บฉุกเฉิน */
export interface Pot {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** คำที่ใช้จับคู่กับ note บนสลิป */
  keywords: string[];
  /** เป้าหมาย (บาท) — 0 หรือไม่มี = ไม่ตั้ง */
  target?: number;
  order: number;
}

/** in = ฝาก · out = ถอน · value = อัปเดตมูลค่าปัจจุบัน (เช่นราคาหุ้น/ทอง) */
export type PotEntryKind = 'in' | 'out' | 'value';

export interface PotEntry {
  id: string;
  potId: string;
  kind: PotEntryKind;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  note: string;
  source: 'manual' | 'slip';
  slipRef?: string | null;
  bank?: string | null;
  createdAt?: number;
  updatedAt?: number;
}

export type NewPotEntry = Omit<PotEntry, 'id'>;
