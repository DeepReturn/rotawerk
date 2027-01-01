import { LIMITS, messagesFor, type AbsenceKind, type Person, type Roster } from 'rotawerk';
import { useState } from 'react';
import { addAbsence, cutAbsence, removePerson } from './edit';
import { Field } from './Field';
import { useI18n } from './i18n';
import { useDates } from './RosterPage';
import { newId, update } from './store';

export function TeamPage({ roster }: { roster: Roster }) {
  const { t, language } = useI18n();
  const m = messagesFor(language);
  const date = useDates();
  const [picked, setPicked] = useState<string>();
  const [absence, setAbsence] = useState<{ from: string; to: string; kind: AbsenceKind }>({ from: '', to: '', kind: 'vacation' });
  const p = roster.people.find((x) => x.id === picked) ?? roster.people[0];
  const set = (change: Partial<Person>, tag = '') => update((r) => ({ ...r, people: r.people.map((x) => (x.id === p!.id ? { ...x, ...change } : x)) }), tag && `${p!.id}|${tag}`);
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  const canWork = p?.shifts?.length ? p.shifts : roster.shifts.map((s) => s.id);
  const add = () => {
    const id = newId('person');
    update((r) => ({ ...r, people: [...r.people, { id, name: t.newPerson, percent: 100, weeklyMax: 50 }] }));
    setPicked(id);
  };
  return (
    <div className="narrow-page two">
      <div className="box">
        <button className="primary" disabled={roster.people.length >= LIMITS.people} onClick={add}>{t.addPerson}</button>
        <ul className="list">{roster.people.map((x) => <li key={x.id}><button aria-current={x.id === p?.id || undefined} onClick={() => setPicked(x.id)}>{x.name || '–'}<small>{x.percent}%</small></button></li>)}</ul>
      </div>
      {p && (
        <div className="box" key={p.id}>
          <div className="fields">
            <label>{t.name}<input value={p.name} aria-invalid={!p.name.trim()} onChange={(e) => set({ name: e.target.value }, 'name')} /></label>
            <label>{t.percent}<Field className="small" type="number" step="any" min={0} max={100} value={p.percent} onValue={(v) => set({ percent: +v }, 'percent')} /></label>
            <label>{t.weeklyMax}<select value={p.weeklyMax} onChange={(e) => set({ weeklyMax: +e.target.value as 45 | 50 })}><option value={50}>{t.max50}</option><option value={45}>{t.max45}</option></select></label>
            <label>{t.birth}<Field type="date" value={p.birthDate ?? ''} onValue={(v) => set({ birthDate: v || undefined }, 'birth')} /></label>
          </div>
          <p className="muted">{t.birthHint}</p>
          {p.birthDate && <label className="check"><input type="checkbox" checked={!!p.youthException} onChange={(e) => set({ youthException: e.target.checked })} />{t.youth}</label>}
          <h3>{t.canWork}</h3>
          <div className="chips">{roster.shifts.map((s) => {
            const on = canWork.includes(s.id);
            return <label key={s.id}><input type="checkbox" checked={on} disabled={on && canWork.length === 1} onChange={() => set({ shifts: toggle(canWork, s.id) })} />{s.name}</label>;
          })}</div>
          <h3>{t.neverOn}</h3>
          <div className="chips">{m.weekdays.map((w, i) => <label key={w}><input type="checkbox" checked={!!p.weekdaysOff?.includes(i)} onChange={() => set({ weekdaysOff: toggle(p.weekdaysOff ?? [], i) })} />{w}</label>)}</div>
          <h3>{t.absences}</h3>
          <ul className="found">{roster.absences.filter((a) => a.person === p.id).sort((a, b) => a.from.localeCompare(b.from)).map((a) => (
            <li key={a.from} className="row"><span className="grow">{m.absence[a.kind]}, {date(a.from)} – {date(a.to)} {a.to.slice(0, 4)}</span><button style={{ width: 'auto' }} onClick={() => update((r) => cutAbsence(r, p.id, a.from, a.to))}>{t.remove}</button></li>
          ))}</ul>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); if (absence.to < absence.from) return; update((r) => addAbsence(r, p.id, absence.from, absence.to, absence.kind)); setAbsence({ ...absence, from: '', to: '' }); }}>
            <label>{t.kind}<select value={absence.kind} onChange={(e) => setAbsence({ ...absence, kind: e.target.value as AbsenceKind })}>{(['vacation', 'sick', 'other'] as const).map((k) => <option key={k} value={k}>{m.absence[k]}</option>)}</select></label>
            <label>{t.from}<input type="date" required min="2000-01-01" max="2200-12-31" value={absence.from} onChange={(e) => setAbsence({ ...absence, from: e.target.value, to: absence.to < e.target.value ? e.target.value : absence.to })} /></label>
            <label>{t.to}<input type="date" required min={absence.from || '2000-01-01'} max="2200-12-31" value={absence.to} onChange={(e) => setAbsence({ ...absence, to: e.target.value })} /></label>
            <button>{t.add}</button>
          </form>
          <div><button onClick={() => update((r) => removePerson(r, p.id))}>{t.removePerson}</button></div>
        </div>
      )}
    </div>
  );
}
