import type { Category, Pot, TxType } from './types';

/** ทำให้ข้อความเทียบกันได้: ตัวพิมพ์เล็ก ตัดช่องว่าง/เครื่องหมาย และรวม ํา → ำ */
export function normalizeText(s: string): string {
  return s
    .normalize('NFC')
    .replace(/ํา/g, 'ำ')
    .toLowerCase()
    .replace(/[\s​-‍﻿.,:;!?'"`~\-_/\\()[\]{}#*+=|<>]/g, '');
}

export interface CategoryMatch {
  category: Category;
  term: string;
}

export interface KeywordMatch<T> {
  item: T;
  /** คำ (ชื่อหรือ keyword) ที่ตรง */
  term: string;
  score: number;
}

/**
 * หารายการ (หมวด/กองเงินออม) ที่ตรงกับ note มากที่สุด
 * - เทียบกับชื่อและ keyword ทุกตัว (ไม่สนตัวพิมพ์/ช่องว่าง)
 * - ตรงทั้งคำ (exact) ชนะ "มีคำนี้อยู่" (contains)
 * - ถ้าตรงหลายอัน เลือกคำที่ยาวที่สุด (เจาะจงที่สุด)
 * - `bonus` ใช้ตัดสินเมื่อคะแนนเท่ากัน (เช่น ให้หมวดประเภทที่ต้องการชนะ)
 */
export function matchByKeywords<T extends { name: string; keywords?: string[] }>(
  note: string,
  items: T[],
  bonus?: (item: T) => number
): KeywordMatch<T> | null {
  const n = normalizeText(note);
  if (!n) return null;
  let best: KeywordMatch<T> | null = null;
  for (const item of items) {
    for (const raw of [item.name, ...(item.keywords || [])]) {
      const t = normalizeText(raw);
      if (!t) continue;
      let score = -1;
      if (n === t) score = 10000 + t.length;
      else if (n.includes(t)) score = t.length * 10;
      if (score < 0) continue;
      score += bonus?.(item) ?? 0;
      if (!best || score > best.score) best = { item, term: raw, score };
    }
  }
  return best;
}

/** หมวดที่ตรงกับ note มากที่สุด · ถ้าระบุ preferType จะให้หมวดประเภทนั้นชนะเมื่อคะแนนเท่ากัน */
export function matchCategory(note: string, categories: Category[], preferType?: TxType): CategoryMatch | null {
  const m = matchByKeywords(note, categories, (c) => (preferType && c.type === preferType ? 1 : 0));
  return m ? { category: m.item, term: m.term } : null;
}

/** กองเงินออมที่ตรงกับ note มากที่สุด */
export function matchPot(note: string, pots: Pot[]): { pot: Pot; term: string } | null {
  const m = matchByKeywords(note, pots);
  return m ? { pot: m.item, term: m.term } : null;
}

export type Target =
  | { kind: 'category'; category: Category; term: string }
  | { kind: 'pot'; pot: Pot; term: string };

/**
 * note บนสลิปควรเป็น "รายการรายรับรายจ่าย" (หมวด) หรือ "เงินออม" (กอง)
 * เทียบความเฉพาะเจาะจงของคำที่ตรง: กองชนะเมื่อคำที่ตรงยาวเท่ากันหรือยาวกว่าของหมวด
 * (เช่น "ออมหุ้น" เข้ากองหุ้น ไม่ใช่หมวดอาหารที่บังเอิญมีคำว่า "ออม" · แต่ "ค่าข้าว" ที่ยาวกว่าชนะ keyword สั้น ๆ ของกอง)
 */
export function chooseTarget(note: string, categories: Category[], pots: Pot[], preferType?: TxType): Target | null {
  const p = matchByKeywords(note, pots);
  const cBase = matchByKeywords(note, categories);
  if (p && (!cBase || p.score >= cBase.score)) return { kind: 'pot', pot: p.item, term: p.term };
  const c = matchCategory(note, categories, preferType);
  return c ? { kind: 'category', category: c.category, term: c.term } : null;
}

/** แยก keyword จากช่องกรอก (คั่นด้วย , หรือขึ้นบรรทัดใหม่) */
export function parseKeywords(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(/[,\n]/)) {
    const k = part.trim();
    const key = normalizeText(k);
    if (k && !seen.has(key)) {
      seen.add(key);
      out.push(k);
    }
  }
  return out;
}
