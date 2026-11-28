import { useMemo, useState } from 'react';
import { useData } from '../lib/store';
import { parseKeywords } from '../lib/categorize';
import { EMOJI_CHOICES, PALETTE, SUGGESTED_POTS } from '../lib/defaults';
import { dateLabel, money, parseAmount, toLocalDateTime } from '../lib/format';
import { displayName, useI18n } from '../lib/i18n';
import { groupByPot, monthlySeries, summarizeAll, summarizePot, withdrawLimit, type PotSummary } from '../lib/savings';
import type { Pot, PotEntry, PotEntryKind } from '../lib/types';
import { ValueLineChart } from '../components/charts';
import { Sheet } from '../components/ui';

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`;

/** กำไร/ขาดทุน เป็นตัวเลขพร้อมเปอร์เซ็นต์ (สีเขียว/ส้มตามทิศทาง) */
function Gain({ gain, pct }: { gain: number; pct: number | null }) {
  return (
    <span className={gain >= 0 ? 'income' : 'expense'}>
      {signed(gain)}
      {pct != null && ` (${pct >= 0 ? '+' : '−'}${Math.abs(pct * 100).toFixed(1)}%)`}
    </span>
  );
}

export default function Savings() {
  const { tt } = useI18n();
  const data = useData();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editPot, setEditPot] = useState<Partial<Pot> | null>(null);

  const today = toLocalDateTime(new Date()).slice(0, 10);
  const byPot = useMemo(() => groupByPot(data.potEntries), [data.potEntries]);
  const summaries = useMemo(() => data.pots.map((p) => summarizePot(p, byPot.get(p.id) ?? [], today)), [data.pots, byPot, today]);
  const total = summarizeAll(summaries);
  const series = useMemo(() => monthlySeries(data.pots.map((p) => byPot.get(p.id) ?? []), new Date()), [data.pots, byPot, today]);
  const open = openId ? summaries.find((s) => s.pot.id === openId) : undefined;

  return (
    <div className="page">
      <div className="small muted" style={{ marginTop: -4 }}>
        {tt('เงินออมแยกจากรายรับรายจ่าย — จดไว้ดูว่าตอนนี้มีเงินส่วนไหนอยู่เท่าไหร่ ไม่นับรวมในรายงานรายเดือน')}
      </div>

      {data.pots.length === 0 ? (
        <div className="card stack" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40 }}>🏦</div>
          <strong>{tt('ยังไม่มีกองเงินออม')}</strong>
          <div className="small muted">
            {tt('สร้าง "กอง" ตามที่ออมไว้ เช่น หุ้น สลาก เงินเก็บฉุกเฉิน แล้วจดฝาก/ถอนและมูลค่าปัจจุบัน')}
          </div>
          <button className="btn primary block" onClick={() => data.addSuggestedPots()}>
            {tt('เพิ่มกองแนะนำ ({names})', { names: SUGGESTED_POTS.map((p) => displayName(p.name)).join(' · ') })}
          </button>
          <button className="btn block" onClick={() => setEditPot({ icon: '💰', color: PALETTE[0], keywords: [], target: 0 })}>
            {tt('+ สร้างกองเอง')}
          </button>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="label muted small">{tt('เงินออมทั้งหมด')}</div>
            <div style={{ fontSize: 30, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{money(total.value)}</div>
            <div className="stats" style={{ marginTop: 10, gridTemplateColumns: '1fr 1fr' }}>
              <div className="stat">
                <div className="label">{tt('เงินต้น (ที่ใส่ไปจริง)')}</div>
                <div className="value">{money(total.principal)}</div>
              </div>
              <div className="stat">
                <div className="label">{tt('กำไร / ขาดทุน')}</div>
                <div className="value" style={{ fontSize: 15 }}>
                  <Gain gain={total.gain} pct={total.gainPct} />
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>{tt('มูลค่ารวมรายเดือน')}</h2>
            <ValueLineChart points={series} color="#0f766e" />
          </div>

          <div className="card">
            <div className="card-head">
              <h2>{tt('กองเงินออม')}</h2>
              <button className="btn sm" onClick={() => setEditPot({ icon: '💰', color: PALETTE[data.pots.length % PALETTE.length], keywords: [], target: 0 })}>
                {tt('+ เพิ่มกอง')}
              </button>
            </div>
            <div className="list">
              {summaries.map((s) => (
                <button key={s.pot.id} className="tx" onClick={() => setOpenId(s.pot.id)}>
                  <span className="emoji" style={{ background: `${s.pot.color}26` }}>{s.pot.icon}</span>
                  <span className="main">
                    <div className="title">{displayName(s.pot.name)}</div>
                    <div className="sub">
                      {s.entryCount === 0 ? (
                        tt('ยังไม่มีรายการ')
                      ) : (
                        <>
                          {tt('เงินต้น {amount}', { amount: money(s.principal) })} · <Gain gain={s.gain} pct={s.gainPct} />
                        </>
                      )}
                    </div>
                    {s.progress != null && (
                      <div className="progress" style={{ marginTop: 6 }} aria-label={tt('ความคืบหน้าสู่เป้าหมาย')}>
                        <div style={{ width: `${s.progress * 100}%`, background: s.pot.color }} />
                      </div>
                    )}
                  </span>
                  <span className="amt">{money(s.value)}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {open && (
        <PotDetail
          summary={open}
          entries={byPot.get(open.pot.id) ?? []}
          onClose={() => setOpenId(null)}
          onEditPot={() => setEditPot(open.pot)}
        />
      )}
      {editPot && (
        <PotForm
          pot={editPot}
          entryCount={editPot.id ? (byPot.get(editPot.id)?.length ?? 0) : 0}
          onClose={() => setEditPot(null)}
          onDeleted={() => {
            setEditPot(null);
            setOpenId(null);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- รายละเอียดกอง

const KIND_LABEL: Record<PotEntryKind, string> = { in: 'ฝาก', out: 'ถอน', value: 'อัปเดตมูลค่า' }; // i18n-key

function PotDetail({ summary: s, entries, onClose, onEditPot }: { summary: PotSummary; entries: PotEntry[]; onClose: () => void; onEditPot: () => void }) {
  const { tt } = useI18n();
  const [form, setForm] = useState<{ kind: PotEntryKind; entry?: PotEntry } | null>(null);
  const pot = s.pot;
  const series = useMemo(() => monthlySeries([entries], new Date()), [entries]);

  return (
    <Sheet title={`${pot.icon} ${displayName(pot.name)}`} onClose={onClose}>
      <div className="stack">
        <div>
          <div className="muted small">{tt('มูลค่าตอนนี้')}</div>
          <div style={{ fontSize: 28, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{money(s.value)}</div>
        </div>
        <div className="stats" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="stat">
            <div className="label">{tt('เงินต้น (ที่ใส่ไปจริง)')}</div>
            <div className="value">{money(s.principal)}</div>
          </div>
          <div className="stat">
            <div className="label">{tt('กำไร / ขาดทุน')}</div>
            <div className="value" style={{ fontSize: 15 }}>
              <Gain gain={s.gain} pct={s.gainPct} />
            </div>
          </div>
        </div>

        {s.progress != null && (
          <div>
            <div className="row small">
              <span>{tt('เป้าหมาย {amount}', { amount: money(pot.target ?? 0) })}</span>
              <span className="spacer" />
              <strong>{Math.round(s.progress * 100)}%</strong>
            </div>
            <div className="progress" style={{ marginTop: 4 }}>
              <div style={{ width: `${s.progress * 100}%`, background: pot.color }} />
            </div>
            {s.progress < 1 && <div className="small muted" style={{ marginTop: 4 }}>{tt('ขาดอีก {amount}', { amount: money(Math.max(0, (pot.target ?? 0) - s.value)) })}</div>}
          </div>
        )}

        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
          <button className="btn primary" onClick={() => setForm({ kind: 'in' })}>{tt('+ ฝาก')}</button>
          <button className="btn" onClick={() => setForm({ kind: 'out' })}>{tt('− ถอน')}</button>
          <button className="btn" onClick={() => setForm({ kind: 'value' })}>{tt('อัปเดตมูลค่า')}</button>
        </div>

        {entries.length > 0 && (
          <div>
            <h2 style={{ fontSize: 15, margin: '4px 0 6px' }}>{tt('มูลค่าย้อนหลัง')}</h2>
            <ValueLineChart points={series} color={pot.color} />
          </div>
        )}

        <div>
          <h2 style={{ fontSize: 15, margin: '4px 0 6px' }}>{tt('ประวัติ')}</h2>
          {entries.length === 0 ? (
            <div className="empty">{tt('ยังไม่มีรายการ — กด ฝาก หรือ อัปเดตมูลค่า เพื่อเริ่มจด')}</div>
          ) : (
            <div className="list">
              {entries.map((e) => (
                <button key={e.id} className="tx" onClick={() => setForm({ kind: e.kind, entry: e })}>
                  <span className="emoji">{e.kind === 'in' ? '⬇️' : e.kind === 'out' ? '⬆️' : '📊'}</span>
                  <span className="main">
                    <div className="title">
                      {tt(KIND_LABEL[e.kind])}
                      {e.note && <span className="muted small"> · {e.note}</span>}
                    </div>
                    <div className="sub">
                      {dateLabel(e.date)}
                      {e.source === 'slip' ? ` · ${tt('สลิป')}` : ''}
                    </div>
                  </span>
                  <span className={`amt ${e.kind === 'in' ? 'income' : e.kind === 'out' ? 'expense' : ''}`}>
                    {e.kind === 'in' ? '+' : e.kind === 'out' ? '−' : '= '}
                    {money(e.amount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button className="btn block" onClick={onEditPot}>{tt('แก้ไขกอง')}</button>
      </div>
      {form && <EntryForm pot={pot} entries={entries} entry={form.entry} initialKind={form.kind} onClose={() => setForm(null)} />}
    </Sheet>
  );
}

// ---------------------------------------------------------------- ฟอร์มฝาก/ถอน/อัปเดตมูลค่า

function EntryForm({ pot, entries, entry, initialKind, onClose }: { pot: Pot; entries: PotEntry[]; entry?: PotEntry; initialKind: PotEntryKind; onClose: () => void }) {
  const { tt } = useI18n();
  const data = useData();
  const [kind, setKind] = useState<PotEntryKind>(entry?.kind ?? initialKind);
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [date, setDate] = useState(entry?.date ?? toLocalDateTime(new Date()).slice(0, 10));
  const [note, setNote] = useState(entry?.note ?? '');

  const amt = parseAmount(amount);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);
  // ถอนได้ไม่เกินมูลค่าของกอง ณ วันนั้น (ไม่นับรายการที่กำลังแก้อยู่)
  const limit = kind === 'out' && dateOk ? withdrawLimit(entries.filter((e) => e.id !== entry?.id), date) : null;
  const tooMuch = limit != null && amt > limit + 0.005;
  const amountOk = amount.trim() !== '' && (kind === 'value' ? amt >= 0 : amt > 0);
  const valid = amountOk && dateOk && !tooMuch;

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!valid) return;
    const payload = {
      potId: pot.id,
      kind,
      amount: amt,
      date,
      note: note.trim(),
      source: entry?.source ?? ('manual' as const),
      slipRef: entry?.slipRef ?? null,
      bank: entry?.bank ?? null
    };
    if (entry) data.updatePotEntry(entry.id, payload);
    else data.addPotEntry(payload);
    onClose();
  };

  return (
    <Sheet title={entry ? tt('แก้ไขรายการเงินออม') : tt('เพิ่มรายการเงินออม')} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="seg" style={{ gridAutoColumns: '1fr' }}>
          {(['in', 'out', 'value'] as const).map((k) => (
            <button type="button" key={k} className={kind === k ? `on ${k === 'in' ? 'income' : k === 'out' ? 'expense' : ''}` : ''} onClick={() => setKind(k)}>
              {tt(KIND_LABEL[k])}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{kind === 'value' ? tt('มูลค่าตอนนี้ของกองนี้ (บาท)') : tt('จำนวนเงิน (บาท)')}</span>
          <input
            className="input amount"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            autoFocus={!entry}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
          />
        </label>
        {kind === 'value' && (
          <div className="small muted">
            {tt('ใส่มูลค่ารวมของทั้งกอง ณ วันที่เลือก (เช่น ราคาหุ้นหรือทองตอนนี้) ระบบจะคำนวณกำไร/ขาดทุนเทียบกับเงินต้นให้ และฝาก/ถอนหลังจากนั้นจะบวกลบต่อจากมูลค่านี้')}
          </div>
        )}
        {tooMuch && <div className="small danger-text">{tt('ยอดคงเหลือไม่พอ (มี {value} บาท)', { value: money(limit ?? 0) })}</div>}
        <div className="grid2">
          <label className="field">
            <span>{tt('วันที่')}</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>{tt('note / รายละเอียด')}</span>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <button className="btn primary block" disabled={!valid}>{tt('บันทึก')}</button>
        {entry && (
          <button
            type="button"
            className="btn danger block"
            onClick={() => {
              data.deletePotEntry(entry.id);
              onClose();
            }}
          >
            {tt('ลบรายการนี้')}
          </button>
        )}
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- ฟอร์มสร้าง/แก้ไขกอง

function PotForm({ pot, entryCount, onClose, onDeleted }: { pot: Partial<Pot>; entryCount: number; onClose: () => void; onDeleted: () => void }) {
  const { tt } = useI18n();
  const data = useData();
  const [name, setName] = useState(pot.name ?? '');
  const [icon, setIcon] = useState(pot.icon ?? '💰');
  const [color, setColor] = useState(pot.color ?? PALETTE[0]);
  const [keywords, setKeywords] = useState((pot.keywords ?? []).join(', '));
  const [target, setTarget] = useState(pot.target ? String(pot.target) : '');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    data.savePot({
      id: pot.id,
      name: name.trim(),
      icon: icon || '💰',
      color,
      keywords: parseKeywords(keywords),
      target: parseAmount(target) || 0,
      order: pot.order ?? 0
    });
    onClose();
  };

  const remove = () => {
    const msg =
      tt('ลบกอง "{name}"?', { name: pot.name ?? '' }) + (entryCount ? '\n' + tt('ความเคลื่อนไหว {n} รายการของกองนี้จะถูกลบด้วย (กดเลิกทำได้ทันทีหลังลบ)', { n: entryCount }) : '');
    if (pot.id && confirm(msg)) {
      data.deletePot(pot.id);
      onDeleted();
    }
  };

  return (
    <Sheet title={pot.id ? tt('แก้ไขกอง') : tt('เพิ่มกอง')} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>{tt('ชื่อกอง')}</span>
          <input className="input" value={name} autoFocus={!pot.id} placeholder={tt('เช่น ออมซื้อหุ้น, ทองคำ, ท่องเที่ยว')} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>{tt('เป้าหมาย (บาท) — เว้นว่าง = ไม่ตั้ง')}</span>
          <input className="input" inputMode="decimal" value={target} placeholder="0" onChange={(e) => setTarget(e.target.value)} />
        </label>
        <label className="field">
          <span>{tt('คำที่ใช้จับคู่กับ note บนสลิป (คั่นด้วย , )')}</span>
          <textarea className="input" rows={2} value={keywords} placeholder={tt('เช่น หุ้น, ออมหุ้น, กองทุน')} onChange={(e) => setKeywords(e.target.value)} />
          <span className="small muted">{tt('สลิปที่ note มีคำเหล่านี้จะถูกเสนอให้บันทึกเป็นเงินฝากของกองนี้ แทนที่จะเป็นรายจ่าย')}</span>
        </label>
        <div className="field">
          <span>{tt('ไอคอน')}</span>
          <div className="emoji-grid">
            {EMOJI_CHOICES.map((e) => (
              <button type="button" key={e} className={e === icon ? 'on' : ''} onClick={() => setIcon(e)}>{e}</button>
            ))}
          </div>
          <input className="input" value={icon} maxLength={4} onChange={(e) => setIcon(e.target.value)} aria-label={tt('ไอคอนกำหนดเอง')} style={{ width: 90 }} />
        </div>
        <div className="field">
          <span>{tt('สี')}</span>
          <div className="swatches">
            {PALETTE.map((c) => (
              <button type="button" key={c} className={c === color ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
            ))}
          </div>
        </div>
        <button className="btn primary block" disabled={!name.trim()}>{tt('บันทึก')}</button>
        {pot.id && (
          <button type="button" className="btn danger block" onClick={remove}>{tt('ลบกอง')}</button>
        )}
      </form>
    </Sheet>
  );
}
