export { DEFAULT_GROUPS, DEFAULT_ACCOUNTS } from '../../shared/defaults';

export const PALETTE = [
  '#e07a2f', '#2f80e0', '#7a5af0', '#d6457a', '#1f9e6e', '#c9a227',
  '#0f766e', '#b5502e', '#5469d4', '#8a8f98', '#0f9d58', '#a34fb8'
];

export const EMOJI_CHOICES = [
  '🍚', '🍜', '☕', '🍪', '🍺', '⛽', '🚆', '🚕', '🚗', '✈️', '🏠', '💡', '📶', '🧴', '👕', '📦',
  '🛒', '💊', '🏋️', '🎬', '🎮', '📚', '🎓', '🐶', '👶', '🙏', '🎁', '💼', '💰', '💵', '🏦', '📈',
  '🔧', '💄', '✂️', '🧾', '💳', '🛡️', '🌱', '❤️'
];

/** กองเงินออมแนะนำ — ผู้ใช้กดเพิ่มทีเดียวได้จากหน้า เงินออม (ผู้ใช้ตั้งกองเองได้ไม่จำกัด) */
export const SUGGESTED_POTS: { name: string; icon: string; color: string; keywords: string[] }[] = [
  { name: 'ออมซื้อหุ้น', icon: '📈', color: '#2f80e0', keywords: ['หุ้น', 'ออมหุ้น', 'กองทุน', 'dca'] },
  { name: 'ซื้อสลาก', icon: '🎟️', color: '#d6457a', keywords: ['สลาก', 'สลากออมสิน'] },
  { name: 'เงินเก็บฉุกเฉิน', icon: '🛟', color: '#1f9e6e', keywords: ['ฉุกเฉิน', 'เงินเก็บ'] }
];
