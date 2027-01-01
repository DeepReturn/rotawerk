import { absenceOn, candidates, explain, explainShortage, mondayOf, messagesFor, periodDays, shortages, toDay, toHours, toIso, weekday, type AbsenceKind, type Candidate, type Finding, type Person, type PersonSummary, type Report, type Roster, type ShiftType } from 'rotawerk';
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addAbsence, cutAbsence, setNeed, setShift, setWishOff } from './edit';
import { Field } from './Field';
import { put, useI18n } from './i18n';
import { update } from './store';

interface Slot { shift: string; date: string }
/** queue holds all shifts one absence has left open. */
type Selected = { person: string; date: string } | (Slot & { queue?: Slot[] }) | undefined;
const color = (c = '#5d6b73') => ({ '--c': c }) as React.CSSProperties;

export function useDates() {
  const { language } = useI18n();
  return (iso: string, long = false) => new Date(iso).toLocaleDateString(language === 'de' ? 'de-CH' : language === 'fr' ? 'fr-CH' : language === 'it' ? 'it-CH' : 'en-GB', { timeZone: 'UTC', day: 'numeric', month: long ? 'long' : language === 'en' ? 'short' : 'numeric', ...(long && { weekday: 'long' }) });
}

export function RosterPage({ roster, report }: { roster: Roster; report: Report }) {
  const { t, language } = useI18n();
  const m = messagesFor(language);
  const date = useDates();
  const [picked, setSelected] = useState<Selected>();
  const table = useRef<HTMLTableElement>(null);
  const panel = useRef<HTMLElement>(null);
  const toPanel = useRef(false);
  const typed = useRef({ text: '', at: 0 });
  const days = useMemo(() => periodDays(roster), [roster.start, roster.weeks]);
  const holidays = useMemo(() => new Set(roster.holidays), [roster.holidays]);
  const shiftById = useMemo(() => new Map(roster.shifts.map((s) => [s.id, s])), [roster.shifts]);
  const count = useMemo(() => {
    const n = new Map<string, number>();
    for (const a of roster.assignments) n.set(`${a.shift}|${a.date}`, (n.get(`${a.shift}|${a.date}`) ?? 0) + 1);
    return n;
  }, [roster.assignments]);
  const needed = useMemo(() => new Map(roster.needs.map((n) => [`${n.shift}|${n.date}`, n.count])), [roster.needs]);
  const need = (shift: string, d: string) => needed.get(`${shift}|${d}`) ?? shiftById.get(shift)!.need[holidays.has(d) ? 6 : weekday(toDay(d))]!;
  const rows = useMemo(() => {
    const index = new Map(days.map((d, i) => [d, i]));
    const people = new Map(roster.people.map((p) => [p.id, days.map((): DayInfo => ({}))]));
    for (const a of roster.assignments) { const i = index.get(a.date); if (i !== undefined) { const c = people.get(a.person)![i]!; c.shift = a.shift; if (a.locked) c.locked = true; } }
    for (const w of roster.wishes) { const i = index.get(w.date); if (i !== undefined) people.get(w.person)![i]!.wish = w.shift ?? ''; }
    for (const a of roster.absences) days.forEach((d, i) => { if (a.from <= d && a.to >= d) people.get(a.person)![i]!.away = a.kind; });
    for (const f of report.findings) {
      const i = f.date === undefined ? undefined : index.get(f.date);
      if (!f.person || i === undefined || f.level === 'info') continue;
      const c = people.get(f.person)![i]!;
      if (c.level !== 'error') c.level = f.level;
      c.why = [...(c.why ?? []), explain(f, language)];
    }
    return people;
  }, [roster, report, days, language]);

  // Undo, a shorter period or a removed person can take away what is selected.
  const selected = picked && days.includes(picked.date) && ('person' in picked ? rows.has(picked.person) : shiftById.has(picked.shift)) ? picked : undefined;
  const ids = [...roster.people.map((p) => p.id), ...roster.shifts.map((s) => s.id)];
  const activeRow = selected ? ('person' in selected ? selected.person : selected.shift) : ids[0];
  const activeDay = selected?.date ?? days[0]!;

  const focusCell = (row: string, d: string) => table.current?.querySelector<HTMLElement>(`[data-cell="${CSS.escape(`${row}|${d}`)}"]`)?.focus();
  const select = (row: string, d: string) => setSelected(shiftById.has(row) ? { shift: row, date: d } : { person: row, date: d });
  const close = () => {
    const back = selected;
    setSelected(undefined);
    if (back) focusCell('person' in back ? back.person : back.shift, back.date);
  };
  useEffect(() => {
    if (!toPanel.current) return;
    toPanel.current = false;
    panel.current?.focus();
  });
  const onKey = (e: KeyboardEvent) => {
    const at = (e.target as HTMLElement).dataset.cell;
    if (!at || e.ctrlKey || e.metaKey || e.altKey) return;
    const cut = at.lastIndexOf('|');
    const [row, d] = [at.slice(0, cut), at.slice(cut + 1)];
    const go = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (go) {
      e.preventDefault();
      const nextRow = ids[ids.indexOf(row) + go[0]!];
      const nextDay = days[days.indexOf(d) + go[1]!];
      if (nextRow !== undefined && nextDay) { select(nextRow, nextDay); focusCell(nextRow, nextDay); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      toPanel.current = true;
      setSelected(shiftById.has(row) ? { shift: row, date: d } : { person: row, date: d });
    } else if (shiftById.has(row)) return;
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      update((r) => setShift(r, row, d, undefined));
    } else if (e.key.length === 1) {
      // Codes can have several characters, so keys typed in quick succession belong together.
      const now = Date.now();
      const key = e.key.toLowerCase();
      const codes = roster.shifts.map((s) => s.code.toLowerCase());
      const joined = now - typed.current.at < 1200 ? typed.current.text + key : key;
      const text = codes.some((c) => c.startsWith(joined)) ? joined : key;
      typed.current = { text, at: now };
      const s = roster.shifts[codes.indexOf(text)];
      if (s) { e.preventDefault(); update((r) => setShift(r, row, d, s.id)); }
    }
  };
  const dayClass = useMemo(() => days.map((d) => `${weekday(toDay(d)) === 0 ? 'monday' : ''} ${weekday(toDay(d)) === 6 || holidays.has(d) ? 'sunday' : ''}`), [days, holidays]);
  const dayNames = useMemo(() => days.map((d) => date(d, true)), [days, language]);

  if (!roster.people.length || !roster.shifts.length) return <div className="narrow-page"><p className="empty">{t.noPeople}</p></div>;
  return (
    <div className="planner">
      <div className="sheet">
        <table className="roster" ref={table} onKeyDown={onKey} onClick={(e) => {
          const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset.cell;
          if (!at) return;
          typed.current.at = 0;
          select(at.slice(0, at.lastIndexOf('|')), at.slice(at.lastIndexOf('|') + 1));
        }}>
          <thead>
            <tr>
              <th className="who">{roster.name}</th>
              {days.map((d, i) => <th key={d} className={dayClass[i]}><small>{m.weekdays[weekday(toDay(d))]}</small>{date(d)}</th>)}
              <th>{t.hours}</th><th>{t.nights}</th><th>{t.sundays}</th>
            </tr>
          </thead>
          <tbody>
            {roster.people.map((p, i) => (
              <PersonRow key={p.id} person={p} info={rows.get(p.id)!} summary={report.summaries[i]!} shifts={shiftById} {...{ days, dayNames, dayClass, language }}
                stop={activeRow === p.id ? activeDay : undefined} selected={!!selected && activeRow === p.id} />
            ))}
            {roster.shifts.map((s) => (
              <tr key={s.id}>
                <th className="who" scope="row"><span className="code" style={color(s.color)}>{s.code}</span> {s.name}</th>
                {days.map((d, i) => {
                  const have = count.get(`${s.id}|${d}`) ?? 0;
                  const want = need(s.id, d);
                  return (
                    <td key={d} className={dayClass[i]}>
                      <button className={`need ${have < want ? 'short' : have > want ? 'extra' : ''}`} data-cell={`${s.id}|${d}`} tabIndex={activeRow === s.id && activeDay === d ? 0 : -1} aria-label={`${s.name}, ${dayNames[i]}: ${have} / ${want}`}>{have || want ? `${have}/${want}` : ''}</button>
                    </td>
                  );
                })}
                <td colSpan={3} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className="detail" aria-label={t.findings} ref={panel} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && close()}>
        {!selected ? <Findings roster={roster} report={report} onPick={(f) => { const row = f.person ?? f.shift!; select(row, f.date!); focusCell(row, f.date!); }} />
          : 'person' in selected ? <DayPanel key={`${selected.person}|${selected.date}`} roster={roster} report={report} {...selected} onClose={close} onCover={(queue) => { toPanel.current = true; setSelected(queue[0] && { ...queue[0], queue }); }} />
            : <ShiftPanel roster={roster} {...selected} need={need(selected.shift, selected.date)} onClose={close} onPick={(slot) => setSelected({ ...slot, queue: selected.queue })} open={(x) => (count.get(`${x.shift}|${x.date}`) ?? 0) < need(x.shift, x.date)} />}
      </aside>
    </div>
  );
}

interface DayInfo { shift?: string; locked?: boolean; away?: AbsenceKind; /** A shift, or an empty text for a day off. */ wish?: string; level?: 'error' | 'warn'; why?: string[] }
interface RowProps { person: Person; info: DayInfo[]; summary: PersonSummary; shifts: Map<string, ShiftType>; days: string[]; dayNames: string[]; dayClass: string[]; language: string; stop: string | undefined; selected: boolean }

/** Big teams have thousands of cells, so a row is only drawn again if something in it changed. */
const PersonRow = memo(function PersonRow({ person: p, info, summary: s, shifts, days, dayNames, dayClass, language, stop, selected }: RowProps) {
  const { t } = useI18n();
  const m = messagesFor(language);
  const over = s.minutes - s.targetMinutes;
  return (
    <tr>
      <th className="who" scope="row">{p.name} <small>{p.percent}%</small></th>
      {days.map((d, i) => {
        const c = info[i]!;
        const shift = c.shift === undefined ? undefined : shifts.get(c.shift);
        const wished = c.wish ? shifts.get(c.wish) : undefined;
        const state = [shift?.name ?? (c.away ? m.absence[c.away] : t.noShift), ...(c.locked ? [t.locked] : []), ...(c.wish === undefined ? [] : [wished ? put(t.wishShift, { s: wished.name }) : t.wish]), ...(c.why ?? [])];
        return (
          <td key={d} className={dayClass[i]}>
            <button className={`cell ${c.level ?? ''} ${c.away ? 'away' : ''} ${c.locked ? 'locked' : ''}`} data-cell={`${p.id}|${d}`} tabIndex={stop === d ? 0 : -1} style={color(shift?.color)}
              aria-label={`${p.name}, ${dayNames[i]}: ${state.join('. ')}`} title={c.why?.join('\n')} aria-pressed={selected && stop === d}>
              {shift ? <i>{shift.code}</i> : c.away ? m.absenceShort[c.away] : c.wish !== undefined ? <span className="wish">{wished ? `${wished.code}?` : '♡'}</span> : null}
            </button>
          </td>
        );
      })}
      <td className="sum">{toHours(s.minutes)} <small>{over >= 0 ? '+' : ''}{toHours(over)}</small></td><td className="sum">{s.nights}</td><td className="sum">{s.sundays}</td>
    </tr>
  );
}, (a, b) => (Object.keys(b) as (keyof RowProps)[]).every((k) => a[k] === b[k] || ((k === 'info' || k === 'summary') && JSON.stringify(a[k]) === JSON.stringify(b[k]))));

function FindingList({ roster, list, onPick }: { roster: Roster; list: Finding[]; onPick?: (f: Finding) => void }) {
  const { language } = useI18n();
  const date = useDates();
  const name = (f: Finding) => [f.date && date(f.date), f.person ? roster.people.find((p) => p.id === f.person)?.name : roster.shifts.find((s) => s.id === f.shift)?.name].filter(Boolean).join(', ');
  return (
    <ul className="found">
      {list.slice(0, 80).map((f, i) => {
        const body = <><small>{name(f)}{f.source && ` · ${f.source}`}</small>{explain(f, language)}</>;
        return <li key={i}>{onPick && f.date ? <button className={f.level} onClick={() => onPick(f)}>{body}</button> : <div className={f.level}>{body}</div>}</li>;
      })}
      {list.length > 80 && <li className="muted">+{list.length - 80}</li>}
    </ul>
  );
}

function Findings({ roster, report, onPick }: { roster: Roster; report: Report; onPick: (f: Finding) => void }) {
  const { t, language } = useI18n();
  const date = useDates();
  const lacks = useMemo(() => shortages(roster), [roster]);
  const main = report.findings.filter((f) => f.level !== 'info');
  // One line per open place is too much before anything is planned.
  const planned = report.summaries.some((s) => s.shifts);
  const shown = planned ? main : main.filter((f) => f.rule !== 'understaffed');
  const infos = report.findings.filter((f) => f.level === 'info');
  return (
    <>
      <h2>{t.findings}</h2>
      {lacks.length > 0 && <div className="notice bad"><b>{t.why}</b><ul>{lacks.slice(0, 5).map((s, i) => <li key={i}>{s.date && `${date(s.date)}: `}{explainShortage(s, language)}</li>)}</ul></div>}
      {shown.length ? <FindingList roster={roster} list={shown} onPick={onPick} /> : planned && <p className="notice good">{t.nothing}</p>}
      {infos.length > 0 && <details><summary>{t.infos} ({infos.length})</summary><FindingList roster={roster} list={infos} onPick={onPick} /></details>}
      <p className="muted">{t.keys} {t.enter}</p>
    </>
  );
}

const reasons = (roster: Roster, c: Candidate, language: string, t: ReturnType<typeof useI18n>['t'], day: string, date: (d: string) => string): string[] => [
  ...c.findings.map((f) => `${f.date !== day && f.date ? `${date(f.date)}: ` : ''}${explain(f, language)}`),
  ...(c.overHours ? [t.overHours] : []), ...(c.wantsOff ? [t.hasWish] : []),
  ...(c.current ? [put(t.now, { s: roster.shifts.find((s) => s.id === c.current)?.name })] : []),
];

function DayPanel({ roster, report, person, date: day, onClose, onCover }: { roster: Roster; report: Report; person: string; date: string; onClose: () => void; onCover: (queue: Slot[]) => void }) {
  const { t, language } = useI18n();
  const m = messagesFor(language);
  const date = useDates();
  const who = roster.people.find((p) => p.id === person);
  const now = roster.assignments.find((a) => a.person === person && a.date === day);
  const away = absenceOn(roster, person, day);
  const [kind, setKind] = useState<AbsenceKind>('sick');
  const [until, setUntil] = useState(day);
  const options = useMemo(() => roster.shifts.map((s) => ({ s, c: candidates(roster, day, s.id).find((x) => x.person === person) })), [roster, day, person]);
  const here = report.findings.filter((f) => f.person === person && f.date === day);
  if (!who) return null;
  return (
    <>
      <div className="row"><h2 className="grow">{who.name}</h2><button className="quiet" onClick={onClose}>{t.close}</button></div>
      <p className="muted">{date(day, true)}</p>
      {here.length > 0 && <FindingList roster={roster} list={here} />}
      {away ? (
        <div className="row"><span className="chip warn">{m.absence[away.kind]}</span><button onClick={() => update((r) => cutAbsence(r, person, day, day))}>{t.removeAbsence}</button>{now && <button onClick={() => update((r) => setShift(r, person, day, undefined))}>{t.clearShift}</button>}</div>
      ) : (
        <div className="picks">
          <button className="pick" aria-pressed={!now} onClick={() => update((r) => setShift(r, person, day, undefined))}><span className="mark" />{t.noShift}</button>
          {options.map(({ s, c }) => {
            const on = now?.shift === s.id;
            const why = c && !on ? reasons(roster, { ...c, current: undefined }, language, t, day, date) : [];
            return (
              <button key={s.id} className={`pick ${on ? '' : c?.fit === 'maybe' && !why.length ? 'yes' : c?.fit ?? ''}`} aria-pressed={on} onClick={() => update((r) => setShift(r, person, day, s.id))}>
                <span className="code" style={color(s.color)}>{s.code}</span><span>{s.name}</span><span className="hours">{s.start}–{s.end}</span>
                {why.length > 0 && <small>{why.join('. ')}</small>}
              </button>
            );
          })}
        </div>
      )}
      {now && <label className="check"><input type="checkbox" checked={!!now.locked} onChange={(e) => update((r) => setShift(r, person, day, now.shift, e.target.checked))} />{t.lock}</label>}
      {!now && !away && <label className="check"><input type="checkbox" checked={roster.wishes.some((w) => w.person === person && w.date === day && !w.shift)} onChange={(e) => update((r) => setWishOff(r, person, day, e.target.checked))} />{t.wantsOff}</label>}
      {!away && (
        <>
          <h3>{t.absent}</h3>
          <form className="row" onSubmit={(e) => {
            e.preventDefault();
            if (until < day) return;
            const end = periodDays(roster).at(-1)!;
            const open = roster.assignments.filter((a) => a.person === person && a.date >= day && a.date <= until && a.date <= end).map(({ shift, date: d }) => ({ shift, date: d })).sort((a, b) => a.date.localeCompare(b.date));
            update((r) => addAbsence(r, person, day, until, kind));
            if (open.length) onCover(open);
          }}>
            <select aria-label={t.kind} value={kind} onChange={(e) => setKind(e.target.value as AbsenceKind)}>{(['sick', 'vacation', 'other'] as const).map((k) => <option key={k} value={k}>{m.absence[k]}</option>)}</select>
            <span>{t.until}</span><input type="date" required aria-label={t.until} min={day} max="2200-12-31" value={until} onChange={(e) => setUntil(e.target.value)} /><button>{t.save}</button>
          </form>
        </>
      )}
    </>
  );
}

function ShiftPanel({ roster, shift, date: day, need, queue, open, onPick, onClose }: { roster: Roster; shift: string; date: string; need: number; queue?: Slot[]; open: (slot: Slot) => boolean; onPick: (slot: Slot) => void; onClose: () => void }) {
  const { t, language } = useI18n();
  const date = useDates();
  const s = roster.shifts.find((x) => x.id === shift);
  const list = useMemo(() => candidates(roster, day, shift), [roster, day, shift]);
  if (!s) return null;
  const here = roster.assignments.filter((a) => a.date === day && a.shift === shift);
  return (
    <>
      <div className="row"><span className="code" style={color(s.color)}>{s.code}</span><h2 className="grow">{s.name}</h2><button className="quiet" onClick={onClose}>{t.close}</button></div>
      <p className="muted">{date(day, true)}, {s.start}–{s.end}</p>
      {queue && queue.length > 1 && (
        <><h3>{t.cleared}</h3><div className="chips">{queue.map((x) => <button key={x.date} aria-pressed={x.date === day} className={x.date === day ? 'on' : ''} onClick={() => onPick(x)}>{open(x) ? '○' : '✓'} {date(x.date)}, {roster.shifts.find((y) => y.id === x.shift)?.name}</button>)}</div></>
      )}
      <label>{t.neededHere}<Field className="small" type="number" min={0} max={999} value={need} onValue={(v) => update((r) => setNeed(r, day, shift, +v), `need|${shift}|${day}`)} /></label>
      <div className="chips">{here.map((a) => <button key={a.person} title={t.remove} aria-label={`${t.remove}: ${roster.people.find((p) => p.id === a.person)?.name}`} onClick={() => update((r) => setShift(r, a.person, day, undefined))}>{roster.people.find((p) => p.id === a.person)?.name} ×</button>)}</div>
      <h3>{t.whoCan}</h3>
      <div className="picks" data-testid="candidates">
        {list.filter((c) => c.current !== shift).map((c) => {
          const why = reasons(roster, c, language, t, day, date);
          return (
            <button key={c.person} className={`pick ${c.fit}`} onClick={() => update((r) => setShift(r, c.person, day, shift))}>
              <span className={`mark ${c.fit}`} /><b>{roster.people.find((p) => p.id === c.person)!.name}</b><span className="hours">{c.overMinutes > 0 ? '+' : ''}{toHours(c.overMinutes)} h</span>
              <small>{why.join('. ') || t.allPossible}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}

export const movePeriod = (r: Roster, by: number): Roster => ({ ...r, start: toIso(toDay(r.start) + by * r.weeks * 7) });
export const thisMonday = (): string => toIso(mondayOf(Math.floor(Date.now() / 864e5)));
