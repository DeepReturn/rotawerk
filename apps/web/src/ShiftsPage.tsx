import { LIMITS, explain, messagesFor, toHours, toMinutes, type Report, type Roster, type ShiftType } from 'rotawerk';
import { removeShift } from './edit';
import { Field } from './Field';
import { put, useI18n } from './i18n';
import { newId, update } from './store';

const colors = ['#b86a00', '#2f6fb3', '#5b4a9c', '#4f7a5a', '#b3462f', '#1f7a8c', '#8a5a7a', '#6b6b2f'];
const spanOf = (s: Pick<ShiftType, 'start' | 'end'>) => (toMinutes(s.end) - toMinutes(s.start) + 1440) % 1440 || 1440;

export function ShiftsPage({ roster, report }: { roster: Roster; report: Report }) {
  const { t, language } = useI18n();
  const m = messagesFor(language);
  const set = (id: string, change: Partial<ShiftType>, tag = '') => update((r) => ({
    ...r,
    shifts: r.shifts.map((s) => (s.id === id ? { ...s, ...change } : s)),
  }), tag && `${id}|${tag}`);
  const add = () => update((r) => {
    const used = new Set(r.shifts.map((s) => s.code));
    const code = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !used.has(c)) ?? String(r.shifts.length + 1);
    // These businesses are usually open at the weekend.
    const seven = (r.settings.business ?? 'other') !== 'other';
    return { ...r, shifts: [...r.shifts, { id: newId('shift'), code, name: t.newShift, start: '08:00', end: '17:00', breakMinutes: 60, need: seven ? [1, 1, 1, 1, 1, 1, 1] : [1, 1, 1, 1, 1, 0, 0], color: colors[r.shifts.length % colors.length]! }] };
  });
  return (
    <div className="narrow-page">
      <div className="row"><button className="primary" disabled={roster.shifts.length >= LIMITS.shifts} onClick={add}>{t.addShift}</button><span className="muted">{t.holidayNeed}</span></div>
      {roster.shifts.map((s) => {
        const problems = report.findings.filter((f) => f.shift === s.id && !f.date);
        return (
          <section className="box" key={s.id} aria-label={s.name}>
            <div className="fields">
              <label>{t.code}<Field className="tiny" maxLength={5} value={s.code} aria-invalid={roster.shifts.some((x) => x !== s && x.code.toLowerCase() === s.code.toLowerCase())} onValue={(v) => set(s.id, { code: v.trim() }, 'code')} /></label>
              <label>{t.name}<input value={s.name} onChange={(e) => set(s.id, { name: e.target.value }, 'name')} /></label>
              <label>{t.start}<Field type="time" value={s.start} onValue={(v) => set(s.id, { start: v }, 'start')} /></label>
              <label>{t.end}<Field type="time" value={s.end} onValue={(v) => set(s.id, { end: v }, 'end')} /></label>
              <label>{t.pause}<Field className="small" type="number" min={0} max={720} value={s.breakMinutes} onValue={(v) => set(s.id, { breakMinutes: +v }, 'break')} /></label>
              <label>{t.color}<input type="color" value={s.color ?? '#5d6b73'} onChange={(e) => set(s.id, { color: e.target.value }, 'color')} /></label>
              <span className="chip">{put(t.work, { h: toHours(Math.max(0, spanOf(s) - s.breakMinutes)) })}</span>
            </div>
            <div><h3>{t.need}</h3><div className="fields">{m.weekdays.map((w, i) => (
              <label key={w}>{w}<Field className="tiny" type="number" min={0} max={999} aria-label={`${s.name}, ${w}`} value={s.need[i]!} onValue={(v) => set(s.id, { need: s.need.map((n, d) => (d === i ? +v : n)) }, `need${i}`)} /></label>
            ))}</div></div>
            {problems.map((f) => <p key={f.rule} className="notice bad">{explain(f, language)}{f.source && ` (${f.source})`}</p>)}
            <div><button onClick={() => update((r) => removeShift(r, s.id))}>{t.removeShift}</button></div>
          </section>
        );
      })}
    </div>
  );
}
