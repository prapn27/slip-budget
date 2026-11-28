-- เงินออม/สินทรัพย์: แยกจากรายรับรายจ่าย (ไม่แตะตารางเดิม)
-- pots = "กอง" เช่น ออมซื้อหุ้น · pot_entries = ฝาก (in) / ถอน (out) / อัปเดตมูลค่า (value)
-- คอลัมน์มาตรฐาน (rev, client_updated_at, server_updated_at, deleted) ความหมายเหมือนตารางอื่น ดู 0001_init.sql

CREATE TABLE pots (
  id TEXT NOT NULL, user_id TEXT NOT NULL,
  name TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL, keywords TEXT NOT NULL DEFAULT '[]',
  target REAL NOT NULL DEFAULT 0, ord INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL, client_updated_at INTEGER NOT NULL, server_updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE pot_entries (
  id TEXT NOT NULL, user_id TEXT NOT NULL,
  pot_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','out','value')),
  amount REAL NOT NULL CHECK (amount >= 0 AND (kind = 'value' OR amount > 0)),
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('manual','slip')),
  slip_ref TEXT, bank TEXT,
  created_at INTEGER NOT NULL,
  rev INTEGER NOT NULL, client_updated_at INTEGER NOT NULL, server_updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX ix_pots_rev        ON pots (user_id, rev);
CREATE INDEX ix_pot_entries_rev ON pot_entries (user_id, rev);
CREATE INDEX ix_pots_del        ON pots (deleted, server_updated_at) WHERE deleted = 1;
CREATE INDEX ix_pot_entries_del ON pot_entries (deleted, server_updated_at) WHERE deleted = 1;

-- กันสลิปเดียวกันถูกบันทึกเป็นเงินออมซ้ำข้ามเครื่อง
CREATE UNIQUE INDEX ux_pot_entry_slip ON pot_entries (user_id, slip_ref) WHERE slip_ref IS NOT NULL AND deleted = 0;
