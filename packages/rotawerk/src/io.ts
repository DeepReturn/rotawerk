import { checkRoster } from './check.js';
import { mondayOf, toDay, toHours, toIso, toMinutes, weekday } from './dates.js';
import { explain, messagesFor } from './locales/index.js';
import { periodDays, type Absence, type Assignment, type Person, type Roster, type ShiftType, LIMITS } from './model.js';

export const parseTable = (text: string): string[][] => {
  const source = text.replace(/^\uFEFF/, '');
  // A title may stand above the table, so the widest of the first lines decides.
  const top = source.split(/\r?\n/, 12);
  const separator = ['\t', ';', ','].map((s) => [s, Math.max(...top.map((l) => l.split(s).length))] as const).sort((x, y) => y[1] - x[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === separator) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some(Boolean));
};

/** "2027-02-01", "1.2.2027", "1.2.27", "Mo 01.02." (the year comes from the roster). */
const readDate = (text: string, near: number): number => {
  const iso = /(\d{4}-\d{2}-\d{2})/.exec(text);
  if (iso) return toDay(iso[1]!);
  const m = /(?:^|\D)(\d{1,2})\.\s?(\d{1,2})(?:\.(?:\s?(\d{4}|\d{2})(?!\d))?|(?!\d))/.exec(text);
  if (!m) return NaN;
  const make = (year: number) => toDay(`${year}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`);
  if (m[3]) return make(m[3].length === 2 ? 2000 + +m[3] : +m[3]);
  // Without a year, take the one closest to the period.
  const year = +toIso(near).slice(0, 4);
  return [year - 1, year, year + 1].map(make).filter((d) => !Number.isNaN(d)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0] ?? NaN;
};

const absenceWords = new Map<string, Absence['kind']>(Object.entries({ ferien: 'vacation', vacation: 'vacation', holiday: 'vacation', urlaub: 'vacation', krank: 'sick', sick: 'sick', unfall: 'sick', abwesend: 'other', absent: 'other', vacances: 'vacation', malade: 'sick', maladie: 'sick', accident: 'sick', vacanze: 'vacation', malattia: 'sick', malato: 'sick', malata: 'sick', infortunio: 'sick', assente: 'other' } as const));
const freeWords = new Set(['', '-', '–', '.', '/', 'x', 'frei', 'off', 'free', 'ruhetag', 'congé', 'libero', 'congedo']);
const palette = ['#b86a00', '#2f6fb3', '#5b4a9c', '#4f7a5a', '#b3462f', '#1f7a8c', '#8a5a7a', '#6b6b2f'];

/** A free letter. X is left out, because many tables use it for a day off. */
const newCode = (shifts: ShiftType[]): string => {
  const used = new Set(shifts.map((s) => s.code.toUpperCase()));
  return [...'ABCDEFGHIJKLMNOPQRSTUVWYZ'].find((c) => !used.has(c)) ?? `S${shifts.length + 1}`;
};

const newId = (name: string, taken: Set<string>): string => {
  const stem = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
  let id = stem;
  for (let i = 2; taken.has(id); i++) id = `${stem}-${i}`;
  taken.add(id);
  return id;
};

export interface ImportResult { roster: Roster; people: number; shifts: number; assignments: number; /** Cells that could not be read. */ unknown: string[]; newShifts: ShiftType[] }

/**
 * Reads a roster as it stands in a spreadsheet: dates across the top, one row per person, and shift
 * codes or times such as "07:00-16:00" in the cells. Times may carry a break in minutes: "07:00-16:00/45".
 */
export const importGrid = (base: Roster, text: string, language = 'en'): ImportResult => {
  const say = messagesFor(language).files;
  const rows = parseTable(text);
  const near = toDay(base.start);
  const headAt = rows.findIndex((r) => r.filter((x) => !Number.isNaN(readDate(x, near))).length >= 2);
  if (headAt < 0) throw new Error(say.noDates);
  const dates = rows[headAt]!.map((x) => readDate(x, near));
  const firstDate = dates.findIndex((d) => !Number.isNaN(d));
  const valid = dates.filter((d) => !Number.isNaN(d));
  if (new Set(valid).size !== valid.length) throw new Error(say.dateTwice);
  const start = mondayOf(Math.min(...valid));
  const weeks = Math.ceil((Math.max(...valid) - start + 1) / 7);
  if (weeks > 26) throw new Error(say.tooLong);

  const shifts = [...base.shifts];
  const people = [...base.people];
  const shiftIds = new Set(shifts.map((s) => s.id));
  const personIds = new Set(people.map((p) => p.id));
  const newShifts: ShiftType[] = [];
  const unknown: string[] = [];
  const read: Assignment[] = [];
  const absences: Absence[] = [];
  const seen = new Set<string>();

  const shiftFor = (cell: string): ShiftType | undefined => {
    const known = shifts.find((s) => s.code === cell) ?? shifts.find((s) => s.code.toLowerCase() === cell.toLowerCase()) ?? shifts.find((s) => s.name.toLowerCase() === cell.toLowerCase());
    if (known) return known;
    const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*\/\s*(\d{1,3}))?$/.exec(cell);
    if (!m) return undefined;
    const time = (h: string, min = '00') => `${String(+h % 24).padStart(2, '0')}:${min}`;
    const from = time(m[1]!, m[2]);
    const to = time(m[3]!, m[4]);
    const breakMinutes = +(m[5] ?? 0);
    const sameTimes = shifts.filter((s) => s.start === from && s.end === to);
    if (+m[1]! > 24 || +m[3]! > 24 || Number.isNaN(toMinutes(from)) || Number.isNaN(toMinutes(to))) return undefined;
    if (breakMinutes >= ((toMinutes(to) - toMinutes(from) + 1440) % 1440 || 1440)) return undefined;
    const name = `${from}-${to}${breakMinutes ? `/${breakMinutes}` : ''}`;
    // Without a break in the cell, a shift set up before with these times is the one that is meant.
    const same = sameTimes.find((s) => s.breakMinutes === breakMinutes) ?? (m[5] === undefined ? sameTimes.find((s) => !newShifts.includes(s)) : undefined);
    if (same) return same;
    if (shifts.length >= LIMITS.shifts) throw new Error(say.tooMany);
    const s: ShiftType = { id: newId(name, shiftIds), code: newCode(shifts), name, start: from, end: to, breakMinutes, need: [0, 0, 0, 0, 0, 0, 0], color: palette[shifts.length % palette.length]! };
    shifts.push(s);
    newShifts.push(s);
    return s;
  };

  let count = 0;
  for (const row of rows.slice(headAt + 1)) {
    const name = row.slice(0, firstDate).find(Boolean);
    if (!name) continue;
    let person: Person | undefined = people.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!person) {
      if (people.length >= LIMITS.people) throw new Error(say.tooMany);
      person = { id: newId(name, personIds), name, percent: 100, weeklyMax: 50 };
      people.push(person);
    }
    if (seen.has(person.id)) { unknown.push(`${name}: ${say.personTwice}`); continue; }
    seen.add(person.id);
    count++;
    dates.forEach((d, i) => {
      const cell = row[i] ?? '';
      if (Number.isNaN(d)) return;
      const shift = cell ? shiftFor(cell) : undefined;
      if (shift) { read.push({ person: person.id, date: toIso(d), shift: shift.id }); return; }
      const word = cell.toLowerCase();
      if (freeWords.has(word)) return;
      const kind = absenceWords.get(word);
      if (kind) absences.push({ person: person.id, from: toIso(d), to: toIso(d), kind });
      else unknown.push(`${name}, ${toIso(d)}: ${cell}`);
    });
  }
  if (!count) throw new Error(say.noRows);
  const covered = new Set(valid.map(toIso));
  const merged: Absence[] = [];
  for (const a of absences) {
    const l = merged.at(-1);
    if (l && l.person === a.person && l.kind === a.kind && toDay(l.to) + 1 === toDay(a.from)) l.to = a.to;
    else merged.push({ ...a });
  }
  const isNew = (a: Absence) => !base.absences.some((b) => b.person === a.person && b.from <= a.from && b.to >= a.to);
  const roster: Roster = {
    ...base, start: toIso(start), weeks, shifts, people, absences: [...base.absences, ...merged.filter(isNew)],
    assignments: [...base.assignments.filter((a) => !(seen.has(a.person) && covered.has(a.date))), ...read],
  };
  return { roster, people: count, shifts: newShifts.length, assignments: read.length, unknown, newShifts };
};

/** Text that starts like a formula gets a leading apostrophe, so spreadsheets don't run it. */
const csvCell = (text: string): string => {
  const safe = /^[=+\-@\t\r]/.test(text) && text !== '-' ? `'${text}` : text;
  return /[",;\t\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
const cellOf = (r: Roster) => {
  const code = new Map(r.shifts.map((s) => [s.id, s.code]));
  const map = new Map(r.assignments.map((a) => [`${a.person}|${a.date}`, code.get(a.shift)!]));
  return (person: string, date: string) => map.get(`${person}|${date}`);
};
export const absenceOn = (r: Roster, person: string, date: string): Absence | undefined => r.absences.find((a) => a.person === person && a.from <= date && a.to >= date);

export const exportCsv = (r: Roster, language = 'de'): string => {
  const m = messagesFor(language);
  const days = periodDays(r);
  const cell = cellOf(r);
  const { summaries } = checkRoster(r);
  const rows = [
    [m.page.person, ...days, m.page.hours, m.page.contract],
    ...r.people.map((p, i) => [p.name, ...days.map((d) => { const a = absenceOn(r, p.id, d); return cell(p.id, d) ?? (a ? m.absence[a.kind] : ''); }), toHours(summaries[i]!.minutes), toHours(summaries[i]!.targetMinutes)]),
  ];
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
};

const fold = (line: string): string => {
  // RFC 5545 allows 75 bytes per line, and a character has up to four.
  let out = '';
  let bytes = 0;
  for (const ch of line) {
    const size = ch.codePointAt(0)! < 128 ? 1 : 4;
    if (bytes + size > 74) { out += '\r\n '; bytes = 0; }
    out += ch;
    bytes += size;
  }
  return out;
};
/** Keeps the ids of two rosters apart. */
const stampId = (text: string): string => [...text].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7).toString(36);
/** A calendar with one person's shifts in the period. Times are local, as on the wall clock. */
export const exportIcs = (r: Roster, person: string, now = new Date()): string => {
  const esc = (t: string) => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n?|\n/g, '\\n');
  const days = new Set(periodDays(r));
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rotawerk//Rotawerk//EN', 'CALSCALE:GREGORIAN'];
  for (const a of r.assignments.filter((x) => x.person === person && days.has(x.date)).sort((x, y) => x.date.localeCompare(y.date))) {
    const s = r.shifts.find((x) => x.id === a.shift)!;
    const at = (iso: string, time: string) => `${iso.replaceAll('-', '')}T${time.padStart(5, '0').replace(':', '')}00`;
    const endDate = toMinutes(s.end) <= toMinutes(s.start) ? toIso(toDay(a.date) + 1) : a.date;
    lines.push('BEGIN:VEVENT', `UID:${a.date}-${r.people.findIndex((p) => p.id === person)}-${stampId(r.name)}@rotawerk`, `DTSTAMP:${stamp}`, `DTSTART:${at(a.date, s.start)}`, `DTEND:${at(endDate, s.end)}`, `SUMMARY:${esc(`${s.name} (${r.name})`)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
};

const html = (t: string): string => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A page to print or hang up, four weeks per sheet. */
export const exportHtml = (r: Roster, language = 'de'): string => {
  const m = messagesFor(language);
  const days = periodDays(r);
  const cell = cellOf(r);
  const report = checkRoster(r);
  const color = new Map(r.shifts.map((s) => [s.code, s.color ?? '#5d6b73']));
  const holidays = new Set(r.holidays);
  const sheets: string[] = [];
  for (let from = 0; from < days.length; from += 28) {
    const part = days.slice(from, from + 28);
    const head = part.map((d) => `<th class="${weekday(toDay(d)) === 6 || holidays.has(d) ? 'sun' : weekday(toDay(d)) === 0 ? 'mon' : ''}">${m.weekdays[weekday(toDay(d))]}<br>${+d.slice(8)}.${+d.slice(5, 7)}.</th>`).join('');
    const body = r.people.map((p, i) => {
      const s = report.summaries[i]!;
      const cells = part.map((d) => {
        const code = cell(p.id, d);
        const away = absenceOn(r, p.id, d);
        const c = weekday(toDay(d)) === 0 ? ' class="mon"' : '';
        return code ? `<td${c}><b style="background:${html(color.get(code)!)}">${html(code)}</b></td>` : `<td${c}>${away ? `<small>${html(m.absenceShort[away.kind])}</small>` : ''}</td>`;
      }).join('');
      return `<tr><th>${html(p.name)}</th>${cells}<td class="sum">${toHours(s.minutes)}</td><td class="sum">${toHours(s.targetMinutes)}</td></tr>`;
    }).join('');
    sheets.push(`<table><thead><tr><th>${m.page.person}</th>${head}<th>${m.page.hours}</th><th>${m.page.contract}</th></tr></thead><tbody>${body}</tbody></table>`);
  }
  const legend = r.shifts.map((s) => `<li><b style="background:${html(s.color ?? '#5d6b73')}">${html(s.code)}</b> ${html(s.name)}, ${s.start}–${s.end}, ${s.breakMinutes} min ${m.page.break}</li>`).join('');
  return `<!doctype html><html lang="${language === 'de' ? 'de-CH' : language === 'fr' ? 'fr-CH' : language === 'it' ? 'it-CH' : 'en'}"><meta charset="utf-8"><title>${html(r.name)}</title><style>
@page{size:A4 landscape;margin:10mm}body{font:12px system-ui,sans-serif;color:#14242a;margin:16px}h1{font-size:18px;margin:0 0 10px}table{border-collapse:collapse;width:100%;margin-bottom:14px;break-inside:avoid}
th,td{border:1px solid #ccd6da;padding:2px;text-align:center;font-weight:400}tbody th{text-align:left;padding:2px 6px;white-space:nowrap}.sun{background:#f6e3e0}.mon{border-left:2px solid #6b7f88}.sum{white-space:nowrap}
b{display:inline-block;min-width:1.5em;padding:1px 3px;border-radius:3px;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:4px 18px}small{color:#586a72}</style>
<h1>${html(r.name)}, ${days[0]!.split('-').reverse().join('.')} – ${days.at(-1)!.split('-').reverse().join('.')}</h1>${sheets.join('')}<ul>${legend}</ul></html>`;
};

/** The findings as plain text, one per line. */
export const reportText = (r: Roster, language = 'en'): string => {
  const person = new Map(r.people.map((p) => [p.id, p.name]));
  const shift = new Map(r.shifts.map((s) => [s.id, s.name]));
  return checkRoster(r).findings.map((f) => [f.level.padEnd(5), f.date ?? '', f.person ? person.get(f.person) : f.shift ? shift.get(f.shift) : '', explain(f, language) + (f.source ? ` (${f.source})` : '')].filter(Boolean).join('  ')).join('\n');
};
