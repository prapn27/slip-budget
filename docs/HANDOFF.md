# HANDOFF — สลิปบัญชี (slip-budget)

เอกสารส่งต่องานสำหรับ session/คนถัดไป สรุปทุกอย่างที่ตกลงกัน ทำไปแล้ว ตัดสินใจเพราะอะไร และกับดักที่เจอ
เขียนเมื่อ 2026-11-23 · ถ้าอ่านแล้วขัดกับโค้ด **เชื่อโค้ดก่อน** แล้วแก้เอกสารนี้ตาม

> ⚠️ repo นี้เป็น **Public** — ห้าม commit ความลับ (token, `.env.local`, `.dev.vars`), ข้อมูลสลิปจริง (ชื่อ เลขบัญชี เลขรายการ), หรือ note/ยอดเงินส่วนตัว ข้อความ OCR ที่ใช้ทำเทสต์ต้องปรับเป็นข้อมูลสมมติก่อนเสมอ

---

## 0. สรุปสั้น ๆ

| | |
|---|---|
| **คืออะไร** | เว็บแอพ (PWA) บันทึกรายรับรายจ่าย ผู้ใช้คนเดียวใช้หลายเครื่อง ซิงก์ข้อมูล และใช้ตอนไม่มีเน็ตได้ |
| **จุดเด่น** | นำเข้าจาก **รูปสลิปโอนเงิน** ของแอพธนาคาร (OCR ในเครื่อง รูปไม่ถูกอัปโหลด/เก็บ) โดยใช้ **note บนสลิป** จับคู่หมวด |
| **ภาษา UI** | ไทย (ต้นฉบับ) และ English สลับได้ · เงินบาทอย่างเดียว |
| **แอพที่ใช้งานอยู่** | https://slip-budget.merlinmeow.workers.dev (Cloudflare Worker + D1) |
| **โค้ด** | https://github.com/prapn27/slip-budget · branch `main` (push เข้า `main` = deploy อัตโนมัติ) |
| **Stack** | React 19 + TypeScript + Vite · Dexie (IndexedDB) · Cloudflare Workers (Hono) + D1 · Firebase Auth (เฉพาะล็อกอิน) · Tesseract.js + jsQR · Chart.js |
| **เทสต์** | 184 เทสต์ผ่าน (`npm test`) + e2e แบบ ad-hoc ผ่าน (ดูหัวข้อ 11) |

---

## 1. ความต้องการ (ตกลงกับเจ้าของงานแล้ว)

เจ้าของงานคุยเป็นภาษาไทย ต้องการคุยรายละเอียดก่อนลงมือ ประวัติการตัดสินใจ:

1. แอพรายรับรายจ่าย กรอกเองได้ และ **นำเข้าจากสลิปโอนเงินของแอพธนาคาร** (เป็นรูปที่แอพธนาคารบันทึกลงเครื่อง ไม่ใช่รูปถ่ายหน้าจอ) ใช้ **ข้อความ note บนสลิป** ในการจัดหมวด
2. ผู้ใช้จัดการหมวดหมู่เอง: **กลุ่ม → หมวด**, keyword จับคู่ note → หมวด, งบประมาณต่อหมวด (มี "หลังบ้าน" ในแอพ)
3. ครอบคลุมสลิปทุกธนาคาร (เจ้าของงานจะหาตัวอย่างมาให้ — **ตอนนี้มีสลิปจริง 4 ใบ: MAKE by KBank, K PLUS (ภาษาอังกฤษ), MyMo by GSB, SCB Easy**)
4. ฟีเจอร์รอบแรก: สรุปรายเดือน+กราฟ, งบประมาณ, หลายบัญชี/กระเป๋า, export CSV, โหมดมืดตามเครื่อง
5. ตอนแรกเป็น offline 100% → **เปลี่ยนเป็นออนไลน์** เพราะต้องการใช้หลายเครื่องพร้อมกัน แต่ **ยังต้องใช้ตอนไม่มีเน็ตได้** (บันทึกลงเครื่องก่อน ซิงก์ทีหลัง)
6. ผู้ใช้ = คนเดียวหลายเครื่อง (ไม่ใช่หลายคนแชร์สมุด) · รูปสลิป **ทิ้งหลังอ่านเสร็จ ไม่เก็บ ไม่อัปโหลด**
7. ฐานข้อมูล: เดิมใช้ Firestore แต่ **กังวลโควตาฟรี** จึงย้ายไป **Cloudflare D1 + Workers** (ตัวเลือก 3 ในการเปรียบเทียบ) และ **คงระบบล็อกอินเดิม (Firebase Auth)** ไว้ ("ทาง A")
8. เพิ่มภายหลัง: สลับภาษาไทย/English, ลบหลายรายการ (เลือกทีละรายการ/ทั้งวัน/ทั้งหมด), ปุ่มเลิกทำหลังลบ, ป็อปอัพเลือกเดือน/ปี (กรอกปีเองได้)

---

## 2. สถานะปัจจุบัน

### ✅ ทำแล้วและใช้งานได้ (ทดสอบในเครื่อง + deploy จริงแล้ว)
- กรอกเอง + จับคู่หมวดจาก note อัตโนมัติ · แก้ไข/ลบรายการ
- นำเข้าสลิปหลายรูป: อ่านยอด/วันเวลา/note/ธนาคาร, หน้าตรวจทานก่อนบันทึก, กันสลิปซ้ำด้วย QR (ข้ามเครื่องด้วย)
- หลังบ้านหมวดหมู่: กลุ่ม/หมวด/ไอคอน/สี/keyword/งบ/จัดลำดับ/ช่องทดสอบกฎ/จัดหมวดย้อนหลัง/เตือน keyword ซ้ำ
- รายงาน (6 เดือน, ตามกลุ่ม/หมวด), งบประมาณ, หลายบัญชี, export CSV
- ซิงก์หลายเครื่อง + ออฟไลน์ (local-first) · ล็อกอิน Google/อีเมล
- ไทย/English · ลบหลายรายการ · เลิกทำ · ป็อปอัพเลือกเดือน/ปี · กดค้างที่รายการเพื่อเข้าโหมดเลือก
- Deploy อัตโนมัติด้วย GitHub Actions → Cloudflare

### ⚠️ ยังไม่เคยทดสอบกับของจริง
- **สลิปจริงธนาคารอื่น** — ตัวอ่านทดสอบกับสลิปจริงแค่ 4 ใบ (KBank 2 แบบ, GSB, SCB) กรุงไทย กรุงเทพ กรุงศรี ttb ฯลฯ ยังไม่เคยเห็น (ดูหัวข้อ 6)
- **เปิดแอพตอนไม่มีเน็ตบน build จริง** (service worker) — ตอน dev ไม่มี SW จึงทดสอบไม่ได้
- แก้รายการเดียวกันจากสองเครื่องตอนออฟไลน์ผ่านหน้าจอ (กฎ last-write-wins ทดสอบที่ฝั่ง Worker แล้ว แต่ไม่ได้ลองผ่าน UI)
- การใช้งานบน iPhone/Safari จริง (PWA, IndexedDB persist)

### ❌ ยังไม่ได้ทำ / ข้อจำกัดที่รู้
- **เลิกทำใช้ได้เฉพาะ "ลบรายการ"** — ลบหมวด/กลุ่ม/บัญชี, นำเข้าสลิป, "จัดหมวดใหม่ตามกฎ" ยังไม่มี undo
- ไม่มีปุ่ม "ลบข้อมูลทั้งหมด/ลบบัญชี" ในแอพ
- ซิงก์ไม่ใช่ real-time (ดึงทุก 60 วินาที / ตอนกลับมาที่แอพ / ตอนออนไลน์) — ถ้าต้องการทันที ใช้ Durable Objects + WebSocket
- ไม่มี backup/import JSON, ไม่มี import CSV
- PWA manifest (ชื่อแอพตอนติดตั้ง) เป็นไทยตายตัว
- ภาษาเป็นค่าต่อเครื่อง (localStorage) ไม่ซิงก์ข้ามเครื่อง
- หมวด/กลุ่ม/บัญชีตั้งต้นแปลเป็นอังกฤษ **เฉพาะตอนแสดงผล** ชื่อที่ผู้ใช้ตั้งเองไม่ถูกแปล

---

## 3. สถาปัตยกรรม

```
มือถือ/คอม (PWA)                                         Cloudflare (Worker ตัวเดียวทำทั้งสองหน้าที่)
┌───────────────────────────────┐                  ┌───────────────────────────────────┐
│ React UI ── useData()         │                  │ Static Assets: ไฟล์แอพ (dist/)      │
│     │  (Dexie live query)     │  POST /api/sync  │ Worker (Hono) /api/*                │
│ IndexedDB `slipbudget-<uid>`  │ ───────────────▶ │  ├ ตรวจ Firebase ID token (RS256)   │
│  ├ ข้อมูลทั้งหมด               │  Bearer <token>  │  ├ /api/sync  /api/bootstrap /api/me│
│  └ outbox (ที่ยังไม่ได้ส่ง)     │ ◀─────────────── │  └ cron: ลบ tombstone > 90 วัน       │
└───────────────────────────────┘                  │ D1 (SQLite) ฐานข้อมูล `slip-budget`  │
  ล็อกอิน: Firebase Authentication (เฉพาะส่วนนี้)     └───────────────────────────────────┘
```

**หลักการ: local-first** — UI อ่าน/เขียน IndexedDB เสมอ ทุกการเขียน (แถว + outbox) อยู่ใน Dexie transaction เดียว sync engine ส่งขึ้น server เบื้องหลัง ข้อมูลไม่ผ่าน Firestore แล้ว (ลบออกหมด)

### โมดูลสำคัญ

| ไฟล์ | หน้าที่ |
|---|---|
| `src/lib/store.tsx` | `useData()` — state จาก live query, ฟังก์ชันเพิ่ม/แก้/ลบ (`writeOps` เขียนแถว+outbox), ตัวควบคุมซิงก์ (debounce 1.5s, poll 60s, backoff 5/15/60/120/300s), toast/undo, signOut |
| `src/lib/sync.ts` | sync engine: ส่ง outbox ≤30 ต่อรอบ → apply response ใน Dexie transaction เดียว |
| `src/lib/localdb.ts` | Dexie schema, `pickData`, `nextTs()` (เวลาเพิ่มขึ้นเสมอ), `newId()` |
| `src/lib/api.ts`, `firebase.ts` | fetch + แนบ token (401 → refresh token ลองซ้ำ 1 ครั้ง) · Firebase เหลือเฉพาะ Auth |
| `src/lib/slipParser.ts` | แปลงข้อความ OCR → ยอด/วันเวลา/note/ธนาคาร + แยก QR (TLV) |
| `src/lib/ocr.ts` | ย่อรูป, อ่าน QR, ระบายพื้นที่ QR เป็นสีขาว, grayscale, Tesseract (ไทย+อังกฤษ) |
| `src/lib/categorize.ts` | กฎจับคู่ note → หมวด |
| `src/lib/i18n.tsx`, `en.ts`, `seedNames.ts` | ระบบแปลภาษา (ดูหัวข้อ 7) |
| `src/lib/format.ts`, `stats.ts`, `csv.ts` | รูปแบบวันที่/เงินตามภาษา, สถิติ, export |
| `shared/schema.ts` | **สัญญา `/api/sync`** (zod) ใช้ร่วมกันทั้งแอพและ Worker · `shared/defaults.ts` หมวดตั้งต้น |
| `worker/` | `index.ts` (Hono), `auth.ts`, `sync.ts`, `bootstrap.ts`, `purge.ts`, `tables.ts` (map ฟิลด์ camelCase↔snake_case) |
| `migrations/0001_init.sql` | schema ของ D1 |
| `migrations/0002_savings.sql` | ตาราง `pots`, `pot_entries` (เงินออม) — CI รัน `d1 migrations apply --remote` ก่อน deploy Worker ให้เอง |
| `src/pages/*`, `src/components/*` | หน้าจอ (Dashboard, Transactions, Import, Reports, Settings, CategoriesAdmin, Accounts, Login) |

---

## 4. โมเดลข้อมูล

**D1** (`migrations/0001_init.sql`): `users(id, rev, purged_rev, seeded, created_at)` + `accounts`, `category_groups`, `categories`, `transactions` ทุกตารางมี `user_id`, `rev`, `client_updated_at`, `server_updated_at`, `deleted` (soft delete) และ PK `(user_id, id)` · `id` เป็น UUID ที่ client สร้าง (สร้างตอนออฟไลน์ได้)
- `ux_tx_slip`: unique index บางส่วน `(user_id, slip_ref) WHERE slip_ref IS NOT NULL AND deleted=0` กันสลิปซ้ำข้ามเครื่อง
- ทุก query ต้องใช้ index (D1 คิดค่า "rows read" ตามแถวที่สแกน) — มีเทสต์ตรวจ `EXPLAIN QUERY PLAN`

**Dexie** (`slipbudget-<uid>`): `accounts, groups, categories, transactions, outbox(++seq), meta` · `meta` เก็บ `rev` (cursor), `reloading`, `bootstrapped`

**ฟิลด์ฝั่ง client** อยู่ที่ `src/lib/types.ts` (`Transaction`: type, amount, date `YYYY-MM-DDTHH:mm`, categoryId, accountId, note, source `manual|slip`, slipRef, bank, createdAt, updatedAt) — `order` ในแอพ = `ord` ใน D1

---

### เงินออม (savings) — เพิ่มทีหลัง
- ตาราง sync เพิ่มอีก 2: `pots` (name, icon, color, keywords, target, order) และ `potEntries` (potId, kind `in|out|value`, amount, date `YYYY-MM-DD`, note, source, slipRef, bank) — รวม 6 ตารางใน `TABLE_NAMES` (`shared/schema.ts`)
- ยอดกอง = ผลรวม ฝาก−ถอน แต่รายการ `value` (อัปเดตมูลค่า) ตั้งมูลค่าใหม่ แล้วฝาก/ถอนหลังจากนั้นบวกลบต่อ · เงินต้น = ฝาก−ถอน (`src/lib/savings.ts`)
- สลิปซ้ำตรวจข้าม `transactions` และ `pot_entries` (`SLIP_TABLES` ใน `worker/tables.ts`); หน้า Import ตรวจ slipRef ทั้งสองที่
- `chooseTarget` (`src/lib/categorize.ts`): note ตรง keyword กอง → เสนอเป็นเงินออม ถ้าคะแนนมากกว่าหรือเท่าหมวด
- งบ query ต่อ request worst-case ≈ 47 (ลิมิตฟรี 50) — มีเทสต์ใน `worker/sync.test.ts`
- UI: `src/pages/Savings.tsx`, การ์ดใน Dashboard, `ValueLineChart` ใน `components/charts.tsx`, `Sheet` ซ้อนกันได้
- ยังไม่ได้ทำ: จัดลำดับกองด้วยมือ, export CSV เงินออม, undo ของนำเข้าสลิป

## 5. โปรโตคอล sync (สรุป — ฉบับเต็มดู `docs/PLAN-cloudflare-d1.md` หัวข้อ 4, 12, 13 และ `shared/schema.ts`)

`POST /api/sync` `{ since, reload?, mutations[≤30] }` → `{ rev, applied[index], rejected[{index,id,table,reason}], full, more, changes }`
- **cursor `rev`**: ทุกการเขียนเพิ่ม `users.rev` ทุกแถวที่เปลี่ยนใน request ได้ rev เดียวกัน · client ขอ "แถวที่ rev > since"
- เขียน + เพิ่ม rev + อ่าน อยู่ใน **`db.batch()` เดียว** (กันสองเครื่องซิงก์พร้อมกันแล้วข้ามแถว)
- **Last-write-wins** ตาม `clientUpdatedAt` (`>=`) · mutation ที่แพ้ถือว่า "รับแล้ว" และ server ส่งแถวปัจจุบันกลับใน `changes` (แม้ rev ≤ since)
- **ลบ = soft delete (tombstone)** · cron วันละครั้งลบ tombstone > 90 วัน (ตาม `server_updated_at`) แล้วจด `purged_rev` — เครื่องที่ตามไม่ทัน (`since < purged_rev` หรือ `since > rev`) ได้ `full: true` ต้องล้างข้อมูลในเครื่อง (ยกเว้นแถวที่ยังมีของค้างส่ง) แล้วโหลดใหม่
- **`reload: true`**: ส่งตอนโหลดใหม่ต่อจากหน้าก่อน ไม่งั้นข้อมูลเกิน 1 หน้า (`PAGE_SIZE=2000`) จะได้ `full` วนไม่จบ (บั๊กที่เจอและแก้แล้ว)
- **`MAX_MUTATIONS = 30`** เพราะ Workers แผนฟรีใช้ query ได้ ~50 ต่อ invocation (ตัวเลขจากความจำ — ตรวจกับหน้าราคาล่าสุด) มีเทสต์นับ query กรณีแย่สุด
- **สลิปซ้ำ**: server ปฏิเสธ `duplicate_slip` → client ลบรายการนั้นในเครื่อง + ขึ้นแถบแจ้งเตือน
- **Client ต้อง**: ไม่ทับแถวที่ยังมี mutation ค้างใน outbox · ลบ mutation ออกจาก outbox ตาม `applied`/`rejected` (index) · วนส่งจน outbox ว่าง · เก็บ `rev` ใน transaction เดียวกับข้อมูล
- **เลิกทำ** = เขียนแถวเดิมกลับด้วยเวลาแก้ที่ใหม่กว่า → server ทำให้กลับมาจาก tombstone (`deleted=0`) และเครื่องอื่นเห็น

---

## 6. ตัวอ่านสลิป

**ลำดับ** (`src/lib/ocr.ts` → `slipReader.ts` → `imageprep.ts`/`slipParser.ts`): รูป → ย่อกว้าง ≤1400px → ภาพสีเทา → **หา QR หลายวิธี** (รูปดิบ → ปรับคอนทราสต์ → ย่อ 0.75x → ย่อ 0.5x → ขีดแบ่งตามพื้นที่) → ระบายพื้นที่ QR เป็นสีขาว (กัน OCR อ่านลาย QR เป็นตัวอักษรขยะ) → **OCR หลายรอบตามลำดับ `OCR_PASSES`** หยุดทันทีที่ครบ → รวมผล
- **ทำไมต้องหลายรอบ** (ทดลองกับสลิปจริงแล้ว): ไม่มีสูตรเตรียมรูปสูตรเดียวที่ดีกับทุกสลิป — **K PLUS** พื้นหลังไล่สีมีรูปแมว: ภาพขาวดำธรรมดาอ่านไม่ออกเลย ต้องใช้ขีดแบ่งขาว/ดำ **ตามพื้นที่ (adaptive threshold)** · **MyMo** ลายน้ำ: ต้อง adaptive หน้าต่างกว้าง · **SCB** สะอาด: ภาพธรรมดาพอ
- **`OCR_PASSES`** (`imageprep.ts`): `gray` (psm auto) → `adaptive-wide` (หน้าต่าง w/8, C=10) → `adaptive-sparse` (w/12, C=8, psm sparse) → `adaptive-block` (psm block) → `gray-sparse` · เพิ่มวิธีใหม่ท้ายรายการเมื่อเจอสลิปแบบใหม่ที่อ่านไม่ได้
- **เมื่อไรถือว่าครบ** (`isCompleteSlip`): มียอด + วันที่ และ ถ้าเจอป้าย note ค่าต้องอ่านออก (สลิปที่ไม่มี note ไม่ต้องรอ) · ถ้าไม่มีรอบไหนครบ → ใช้รอบคะแนนสูงสุด (`scoreSlip`) แล้ว **เติมเฉพาะช่องที่ว่าง** จากรอบอื่น (`mergeSlips`) ไม่เขียนทับค่าที่มี
- ผลจริง: SCB 1 รอบ · MyMo 2 รอบ · K PLUS 3 รอบ (~2–4 วินาทีบนเดสก์ท็อป; บนมือถือจะช้ากว่า)
- ไฟล์ OCR (worker, wasm core, โมเดลภาษา ~8 MB) **เก็บไว้กับแอพ** ไม่พึ่ง CDN: `scripts/copy-ocr-assets.mjs` คัดลอกจาก `node_modules` ไป `public/ocr/` (gitignored) ตอน `postinstall/predev/prebuild` · ไม่ precache แต่แคชตอนใช้ครั้งแรก (workbox `ocr-assets`) · ปุ่มใน ตั้งค่า ให้ดาวน์โหลดไว้ล่วงหน้า
- **QR สลิปไทย** (TLV): tag `00` ซ้อน `00`=`000001`, `01`=รหัสธนาคาร 3 หลัก (เช่น `004` กสิกร, `014` ไทยพาณิชย์, `030` ออมสิน), `02`=เลขอ้างอิง → `slipRef = "<รหัสธนาคาร>:<เลขอ้างอิง>"` ใช้กันซ้ำ+ระบุธนาคาร (ยืนยันกับ QR จริงของ KBank/GSB/SCB แล้ว) · **รหัสใน QR ชนะชื่อธนาคารที่เดาจากข้อความ**
- **ยอด**: หาจากบรรทัดที่มี "จำนวน/ยอด/Amount…" (ค่าอยู่บรรทัดเดียวกันหรือบรรทัดถัดไป) ตัดค่าธรรมเนียม/ยอดคงเหลือ
- **วันที่**: ไทย (พ.ศ.) / อังกฤษ (`28 Nov 26`, `28 NOV 2026`) / ตัวเลข `dd/mm/yyyy` · เวลา 24 ชม. และ **AM/PM** · ชื่อเดือนทนต่อ **สระ/วรรณยุกต์ที่ OCR แทรกผิด** (`พ.ุย.` → พ.ย.) และรองรับชื่อเดือนเต็ม · **วันที่ในอนาคตเกิน 3 วัน = อ่านไม่ได้ (null)** กันปีที่ OCR อ่านผิด (เคยได้ 2126)
- **note**: (ก) มีป้าย "บันทึกช่วยจำ/หมายเหตุ/ข้อความ/memo/note" → ใช้ค่านั้น (ค่าอยู่บรรทัดเดียวกันหรือถัดไป) · **ป้ายยอมให้ OCR อ่านเพี้ยนเล็กน้อย** (`ปันทึกช่วยจำ` → บันทึกช่วยจำ) โดยป้ายสั้น ≤5 ตัวต้องตรงเป๊ะ · ตัด "ขยะท้าย note" จากไอคอนข้างช่อง (`กิน i` → `กิน`) แต่ไม่ตัดวงเล็บ/ตัวเลขที่เป็นข้อความจริง (ข) **ไม่มีป้าย** (เช่น MAKE by KBank) → เดาจากข้อความ **หลังบรรทัดที่รู้จักบรรทัดสุดท้าย** (ยอด/ค่าธรรมเนียม/เลขรายการ/วันที่) ข้ามบรรทัดสัญลักษณ์ ตัดที่ข้อความท้ายสลิป ไม่เกิน 2 บรรทัด → `noteGuessed=true` และ UI ขึ้นป้ายส้ม "เดาจากตำแหน่ง — ตรวจสอบ"
- **วิธีปรับเมื่อได้สลิปธนาคารใหม่**: (1) ส่งสลิปให้ session (ปิดชื่อ/เลขไม่จำเป็นต่อการอ่าน แต่ **ห้าม commit รูป/ข้อความดิบ**) (2) รัน OCR+parser กับรูปนั้นนอกแอพ — `readFromGray` รับ `decodeQr`/`recognize` ที่ฉีดเข้ามา จึงใช้ Tesseract ใน Node + `pngjs` + `jsqr` ได้ (ถอดรหัสรูปด้วย PIL ถ้าเป็น .webp) เคยทำสำเร็จ แต่สคริปต์อยู่นอก repo (3) ถ้ายอด/วันที่/note ผิด ดูข้อความดิบแต่ละรอบ แล้วแก้ parser หรือเพิ่มวิธีใน `OCR_PASSES` (4) เขียนเทสต์ใน `src/lib/slipParser.test.ts` ด้วยข้อความ OCR **ที่แทนชื่อ เลขบัญชี เลขรายการเป็นข้อมูลสมมติ**
- เทสต์ตัวอ่านหลายรอบ (`slipReader.test.ts`) ใช้ตัวอ่านจำลอง ส่วน `imageprep.test.ts` ทดสอบ adaptive threshold ด้วยภาพสังเคราะห์พื้นหลังไล่สี — ไม่ต้องมีรูปสลิปจริงใน repo

**กฎจับคู่หมวด** (`categorize.ts`): normalize = ตัวพิมพ์เล็ก + ตัดช่องว่าง/เครื่องหมาย + รวม `ํา→ำ` · เทียบทั้งชื่อหมวดและ keyword · ตรงทั้งคำชนะ "มีคำนี้อยู่" · ถ้าตรงหลายอัน เลือกคำยาวที่สุด · **ไม่แก้คำสะกดผิด/ไม่ fuzzy** · ไม่ขึ้นกับภาษาของ UI

---

## 7. ระบบแปลภาษา (i18n) — กติกาที่ต้องรักษา

- **ใช้ข้อความไทยเป็นคีย์**: ใน component `const { tt } = useI18n(); tt('บันทึก')` · นอก component (alert/csv/sync) ใช้ `tr('...')` จาก `src/lib/i18n.tsx`
- ตัวแปร: `tt('ลบ {n} รายการ', { n })` · พหูพจน์อังกฤษ: ในตาราง `'1 transaction||{n} transactions'` (ส่วนแรกใช้เมื่อ `n === 1`)
- **เพิ่มข้อความใหม่ = เพิ่มคำแปลใน `src/lib/en.ts` ด้วยมือ** (เป็น object ธรรมดา คีย์ = ข้อความไทยตรงตัว) ข้อความที่ไม่มีคำแปลจะแสดงเป็นไทย
- **เทสต์บังคับ** (`src/lib/i18n.test.ts`): ทุก `tt()/tr()` ต้องมีคำแปล · ไม่มีคำแปลที่ไม่ได้ใช้ · ตัวแปร `{x}` ตรงกับต้นฉบับ · คำแปลไม่มีไทยเหลือ · **ไม่มีข้อความไทยนอก `tt()/tr()`** ในไฟล์ UI (ยกเว้นบรรทัดที่มีคอมเมนต์ `// i18n-key` สำหรับค่าคงที่ระดับโมดูลที่ห่อด้วย `tt()` ตอนใช้ เช่น `TITLES`, `NAV`, `ERRORS` หรือ `// i18n-skip` สำหรับข้อมูลที่ตั้งใจเป็นไทย เช่น เทียบกับชื่อบัญชีตั้งต้น, ปุ่มชื่อภาษา "ไทย")
- ชื่อหมวด/กลุ่ม/บัญชี/ธนาคารตั้งต้น → `displayName(name)` ใช้ตาราง `seedNames.ts` (แปลตอนแสดงผลอย่างเดียว) · **ห้ามเอาผลของ `tt()/displayName()` ไปเทียบหรือเก็บเป็นข้อมูล**
- รูปแบบวันที่/เงินใน `format.ts` ตามภาษา: ไทย = พ.ศ. + เดือนไทย · English = ค.ศ. · ตัวช่วยปี `parseYearInput` (≥2400 = พ.ศ.)
- ภาษาเริ่มต้น = ไทย เก็บใน `localStorage['lang']` · `I18nProvider` ตั้ง `<html lang>` และ `document.title`
- อย่าเก็บข้อความที่แปลแล้วไว้ใน `useMemo` โดยไม่ใส่ `lang` ใน deps

---

## 8. ล็อกอินและความปลอดภัย

- **Firebase Authentication เท่านั้น** (Google + Email/Password) — โปรเจกต์ `slip-budget` · Worker ตรวจ ID token ด้วย `jose` (RS256 กับ JWKS ของ Google, `issuer`/`audience` = `https://securetoken.google.com/<FIREBASE_PROJECT_ID>`) แล้วใช้ `sub` เป็น `user_id` — ข้อมูลแยกตามผู้ใช้ทุก query
- **`ENV=dev`** (ใน `.dev.vars` เท่านั้น **ห้ามตั้งบน production**) ทำให้ Worker ยอมรับ token ไม่มีลายเซ็นจาก Auth Emulator — มีเทสต์ว่าโหมดปกติปฏิเสธ
- ค่า `VITE_FIREBASE_*` ไม่ใช่ความลับ (ฝังในไฟล์เว็บ) ความปลอดภัยอยู่ที่ Worker
- ต้องเพิ่มโดเมนแอพใน Firebase Console → Authentication → Settings → **Authorized domains** (ทำแล้วสำหรับ `slip-budget.merlinmeow.workers.dev`) ไม่งั้นล็อกอิน Google ถูกบล็อก
- ออกจากระบบ: ซิงก์ก่อน ถ้ายังมีของค้างส่งจะถามยืนยัน แล้วลบ IndexedDB ของผู้ใช้นั้นทิ้ง
- รูปสลิปไม่ถูกอัปโหลด/เก็บ (ใช้ object URL ชั่วคราวตอนตรวจทาน)

---

## 9. คำสั่งที่ใช้บ่อย

```bash
npm install                      # npm 10 อาจ error "edgesOut" → ใช้ npx -y npm@11 install (ดูหัวข้อ 10)
cp .dev.vars.example .dev.vars   # ENV=dev + FIREBASE_PROJECT_ID=demo-slip-budget (gitignored)
npm run db:migrate:local         # สร้างตารางใน D1 จำลอง

# รันครบชุดในเครื่อง (3 terminal) แล้วเปิด http://127.0.0.1:5173
npm run emulators                # Firebase Auth Emulator :9099 (ไม่ต้องใช้ Java)
npm run dev:worker               # wrangler dev (Worker + D1 จำลอง) :8787
npm run dev:emu                  # Vite --mode emulator :5173 (proxy /api → :8787, ใช้ .env.emulator)

npm test                         # client (node + fake-indexeddb) + worker (workerd + D1) = 184 เทสต์
npm run typecheck                # tsc -b && tsc -p worker/tsconfig.json
npm run build
```

### Deploy (`.github/workflows/deploy.yml`)
ทริกเกอร์: **push เข้า `main`** หรือ Actions → Run workflow · หัวข้อรัน = `Deploy <branch> (<event>)`
ขั้นตอน: `npm ci` → `npm test` → `npm run build` (ใส่ `VITE_FIREBASE_*`) → ตรวจ secrets/variables ครบ → **หา/สร้าง D1 `slip-budget` ผ่าน Cloudflare REST API (region hint `apac`) แล้ว `sed` แทน uuid ตัวแทน `0000…` ใน `wrangler.jsonc`** → `wrangler d1 migrations apply --remote` → `wrangler deploy` → smoke test (`/` = 200, `/api/me` ไม่มี token = 401)
- **อย่า commit `database_id` จริงลง `wrangler.jsonc`** ปล่อยค่าตัวแทนไว้ ให้ CI แทนที่
- ที่อยู่แอพสำหรับ smoke test อยู่ที่ `APP_URL` บนสุดของ workflow = `https://<worker>.<subdomain ของบัญชี>.workers.dev`
- **ไม่ต้องการ deploy ตอน push** (เช่นแก้เอกสาร): ใส่ `[skip ci]` ในข้อความ commit หรือ push ไป branch อื่น
- ตั้งค่าที่ GitHub → Settings → Secrets and variables → Actions:

| ประเภท | ชื่อ | ค่า |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | token สิทธิ์ Workers Scripts Edit + D1 Edit (แม่แบบ "Edit Cloudflare Workers" + เพิ่ม D1 Edit; ในหน้าใหม่ต้องเลือก Account resource เป็นบัญชีตัวเอง) |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | Account ID |
| Variable | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | จาก Firebase → Project settings → Your apps |

- หน้า **ตั้งค่า** ในแอพแสดงรหัส commit ของ build (`__APP_BUILD__` ← `GITHUB_SHA`) ไว้เช็กว่าเครื่องได้เวอร์ชันล่าสุด (service worker อัปเดตเองตอนเปิดครั้งถัดไป)

---

## 10. กับดัก / ข้อควรระวัง (เจอมาแล้ว)

**เครื่องมือ/สภาพแวดล้อม**
- **npm 10 ติดตั้งแพ็กเกจใหม่ไม่ผ่าน** (บั๊ก arborist `Cannot read properties of null (reading 'edgesOut')`) → ใช้ `npx -y npm@11 install <pkg>` ส่วน `npm ci` ด้วย npm 10 จาก lockfile ใช้ได้ (CI ผ่าน) · npm 11 ไม่รัน install script ของ dependency แต่ทุกอย่างทำงานได้
- `@cloudflare/vitest-pool-workers` ถูกยกเลิก → ใช้ **`@cloudflare/vitest-plugin`** (ต้อง vitest ≥ 4.1) · `workers-types` v5 ไม่มีโฟลเดอร์ตามวันที่ ใช้ `"@cloudflare/workers-types"` ตรง ๆ ใน `worker/tsconfig.json`
- ในเครื่อง/คอนเทนเนอร์ที่ `localhost` ชี้ IPv6 ใช้ **`127.0.0.1`** (Auth Emulator, Vite, wrangler)
- container ของ Claude Code บล็อก CDN (`cdn.jsdelivr.net`, tessdata) และ `*.workers.dev` — เรียกแอพจริงจากตรงนั้นไม่ได้
- เครื่องมือ GitHub MCP `get_file_contents` พังกับไฟล์ว่าง (ตอบผิดรูปแบบ) · แก้ **การตั้งค่า repo** (default branch, secrets, workflow disable) ด้วยเครื่องมือไม่ได้ — ให้เจ้าของงานทำในหน้าเว็บ
- **การสร้าง branch ชื่อ `main` นับเป็น push** → workflow ที่ผูกกับ `main` รันทันที (เคยเกิดใน repo เก่า)

**โค้ด**
- `wrangler dev` ต้องมี `.dev.vars` ไม่งั้นตรวจ token ไม่ผ่านเพราะไม่ได้ตั้ง `ENV=dev`
- dev ไม่มี service worker → ทดสอบ "รีโหลดตอนออฟไลน์" ต้องใช้ `npm run build && wrangler dev`/`preview` หรือ production
- iOS: ต้อง "เพิ่มไปยังหน้าจอโฮม" ไม่งั้น Safari อาจลบ IndexedDB หลังไม่ใช้ ~7 วัน (ข้อมูลที่ยังไม่ซิงก์หาย) — แอพขอ `navigator.storage.persist()` ไว้แล้ว
- ล็อกอินครั้งแรกบนเครื่องใหม่ต้องออนไลน์ (ดึงข้อมูล + bootstrap) — มีข้อความอธิบาย
- `bootstrap` สร้างหมวดตั้งต้นฝั่ง server ใน batch เดียวเงื่อนไข `seeded=0` (สองเครื่องล็อกอินพร้อมกันได้หมวดชุดเดียว มีเทสต์)
- ชื่อบัญชีตั้งต้น `'เงินสด'` ถูกใช้เทียบในหน้านำเข้า (เลือกบัญชีเริ่มต้นไม่ใช่เงินสด) — ถ้าผู้ใช้เปลี่ยนชื่อ ค่าเริ่มต้นจะเป็นบัญชีแรก
- Chart.js: แกน y ต้อง `precision: 0` ไม่งั้นยอดน้อย ๆ แสดงขีดซ้ำ
- ขณะทำงานเคยมี **อีกโปรเซสแก้ไฟล์ใน working tree พร้อมกัน** (เพิ่มฟีเจอร์ undo/เมนูเลือกเดือนให้เอง) — ถ้าเปิดหลาย session บน repo เดียวกัน ให้ `git fetch`/ตรวจ `git status` ก่อนแก้และก่อน push

---

## 11. การทดสอบ

- **Unit/integration ใน repo** (`npm test`): `slipParser.test.ts` (ตัวอ่านสลิป วันที่ note QR กฎจับคู่ — ข้อความ OCR สมมติ + ที่ปรับจากสลิปจริง 4 ใบ), `imageprep.test.ts`, `slipReader.test.ts` (ตรรกะหลายรอบ/QR ด้วยตัวอ่านจำลอง), `sync.test.ts` ฝั่งแอพ (sync engine กับ `fake-indexeddb`), `i18n.test.ts`, `worker/sync.test.ts` (ใน workerd + D1: auth, bootstrap, sync, LWW, soft delete, สลิปซ้ำ รวมการแข่งกันจริง, แยกผู้ใช้, validation, purge/full reload, pagination, query plan, จำนวน query)
- เคย "แกล้งทำผิด" (mutation test) เพื่อยืนยันว่าเทสต์สำคัญล้มจริง: กฎ LWW, กฎกันสลิปซ้ำ, ไม่ทับแถวที่ค้างส่ง, i18n ครบ
- **e2e ad-hoc (ไม่ได้เก็บใน repo)**: Playwright ขับเบราว์เซอร์ 2 context เป็น 2 เครื่อง ต่อกับ Auth Emulator + `wrangler dev` (+ D1 จำลอง) + `vite --mode emulator` สลับ `setOffline` จำลองออฟไลน์ ใช้สลิปจำลองที่สร้างด้วย Playwright + `qrcode` (HTML ฟอนต์ Loma, QR รูปแบบ TLV) ครอบคลุม: สมัคร/หมวดตั้งต้น, กรอกเอง, นำเข้าสลิป+กันซ้ำ, ออฟไลน์แล้วซิงก์, สลิปเดียวกันสองเครื่องตอนออฟไลน์ (เหลือรายการเดียว+แจ้งเตือน), แก้หมวดข้ามเครื่อง, ออกจากระบบแล้วลบข้อมูลในเครื่อง, สลับภาษา+สแกนหาไทยหลุด, เลือก/ลบหลายรายการ, undo (รวมซิงก์ไปอีกเครื่อง), ป็อปอัพเดือน/ปี
- ถ้าจะทำต่อ แนะนำย้าย e2e เข้า repo (เช่น `e2e/`) พร้อมสคริปต์สร้างสลิปจำลอง

---

## 12. Repo และ Git

- **repo ปัจจุบัน**: `prapn27/slip-budget` (Public) branch `main` — ประวัติเริ่มจาก commit แรกของโปรเจกต์ครบทุก commit
- **repo เก่า** `prapn27/Prapakorn2704`: ย้ายโค้ดมาแล้ว **ล้างไฟล์ทั้งหมดและลบ workflow/secrets แล้ว** ประวัติยังอยู่ ไม่ใช้งานแล้ว **อย่า push อะไรไปที่นั่น**
- commit message เขียนภาษาอังกฤษ อธิบาย "ทำไม" · UI เป็นไทยเป็นหลัก
- push เข้า `main` ทุกครั้ง = deploy อัตโนมัติ (ดูหัวข้อ 9 เรื่อง `[skip ci]`)
- `docs/PLAN-cloudflare-d1.md` คือแผนย้าย Firebase → Cloudflare ฉบับเดิม + บันทึกผล Phase 1–4 ในหัวข้อ 12–13 (ส่วนต้นเป็นประวัติ — สถานะปัจจุบันอยู่ในเอกสารนี้)

---

## 13. Backlog (เรียงตามที่น่าทำก่อน)

1. **สลิปจริงจากธนาคารอื่น** — มีแล้ว: KBank (K PLUS, MAKE), GSB (MyMo), SCB (SCB Easy) · ยังขาด: กรุงไทย NEXT, กรุงเทพ Bualuang, กรุงศรี KMA, ttb touch, และแบบอื่นของธนาคารเดิม (จ่ายบิล, QR พร้อมเพย์, เติมเงิน) — ดูวิธีปรับในหัวข้อ 6 · อาจพิจารณาเพิ่มคำสำคัญ (`กิน`, `saving`) ในหมวดตั้งต้น (`shared/defaults.ts`) แต่กระทบเฉพาะผู้ใช้ใหม่ ผู้ใช้เดิมตั้ง keyword เองได้ในหน้าหมวดหมู่
2. ทดสอบบนเครื่องจริง: iPhone (ติดตั้ง PWA, ออฟไลน์เปิดแอพ), Android, ซิงก์ 2 เครื่องจริง
3. ขยาย **undo** ไปยังลบหมวด/กลุ่ม/บัญชี, นำเข้าสลิป, จัดหมวดใหม่ตามกฎ (แนวทาง: snapshot แถวก่อนเขียนแล้วเขียนกลับด้วยเวลาที่ใหม่กว่า)
4. ปุ่ม **ลบข้อมูลทั้งหมด/ลบบัญชี** (ต้องมี endpoint ลบฝั่ง server + ลบผู้ใช้ Firebase)
5. Backup/restore เป็น JSON จาก IndexedDB, import CSV
6. ซิงก์ real-time ด้วย Durable Objects + WebSocket (แจ้ง "มีข้อมูลใหม่" แล้วให้ client เรียก `/api/sync`)
7. ย้าย e2e เข้า repo + รันใน CI (Playwright ต้องติดตั้งเบราว์เซอร์)
8. ปรับปรุง OCR: preprocessing (threshold/ขยายภาพ) ถ้าอ่านผิดบ่อย, ตัวเลือกให้ผู้ใช้ครอบตัดช่องที่อ่านผิด
9. UX: งบประมาณแยกรายเดือน, รายการประจำ, แสดงจุดบอกเดือนที่มีข้อมูลในป็อปอัพเลือกเดือน, manifest สองภาษา
10. ตรวจโควตาฟรีของ Cloudflare/Firebase จากหน้าราคาล่าสุด (ตัวเลขในเอกสารเป็นค่าประมาณจากความจำ)

---

## 14. วิธีทำงานกับเจ้าของงาน (สไตล์ที่ใช้ได้ผล)

- สื่อสาร **ภาษาไทย** กระชับ ใช้ตาราง/หัวข้อ · ตอนเริ่มโปรเจกต์เจ้าของงานให้ "คุยรายละเอียดก่อนค่อยลงมือ" — ถามสั้น ๆ เฉพาะจุดที่เปลี่ยนทิศทางงานจริง
- **ขอยืนยันก่อนทำสิ่งที่ย้อนกลับยาก/มีผลภายนอก** (ลบ, force-push, deploy ที่เปลี่ยนพฤติกรรม) — เจ้าของงานตอบชัดเจนและเร็ว
- เจ้าของงานทำขั้นตอนในหน้าเว็บ (GitHub/Cloudflare/Firebase console) เองโดยส่งภาพหน้าจอมาถาม — อธิบายเป็นขั้น ๆ ระบุชื่อเมนูตามภาพที่เห็น
- **ห้ามขอความลับในแชต** (token ฯลฯ) ให้ใส่เป็น GitHub Secrets · ข้อมูลส่วนตัวของเจ้าของงานห้ามเขียนลง repo (เป็น Public)
- รายงานผลตามจริง: บอกสิ่งที่ **ยังไม่ได้ทดสอบ** และข้อจำกัดเสมอ (ผลทดสอบกับสลิปจำลองไม่เท่ากับสลิปจริง)
