import { businesses, type BusinessRules } from './business.js';
import { ageOn, mondayOf, toDay, toMinutes, weekday } from './dates.js';
import type { Person, Roster } from './model.js';

/** Days before and after the period that rest and Sunday rules can reach into. */
export const MARGIN = 14;
export const OFF = -1;

export interface CShift { id: string; start: number; end: number; span: number; work: number; breakStart: number; breakEnd: number; night: boolean }
export interface CPerson {
  person: Person;
  targetMinutes: number;
  /** Per day index. */
  absent: Uint8Array;
  age: (day: number) => number;
  mayWork: Uint8Array;
  weekdaysOff: Uint8Array;
}
export interface Compiled {
  roster: Roster;
  /** Day number of index 0. */
  base: number;
  days: number;
  /** The period is [first, last) in day indexes. */
  first: number;
  last: number;
  /** Everything in [knownFrom, knownTo) counts as planned. Outside it nobody knows yet. */
  knownFrom: number;
  knownTo: number;
  shifts: CShift[];
  shiftIndex: Map<string, number>;
  people: CPerson[];
  personIndex: Map<string, number>;
  /** What ordinance 2 allows this business. */
  special: BusinessRules;
  nightPermit: boolean;
  sundayPermit: boolean;
  /** When a Sunday or holiday begins, in minutes from its midnight. Normally -60, the evening before at 23:00. */
  sundayFrom: number;
  /** 1 for Sundays and public holidays. */
  holy: Uint8Array;
  /** need[day * shifts.length + shift], only inside the period. */
  need: Int16Array;
  /** The shift of each person on each day, or OFF. */
  lines: Int16Array[];
  locked: Uint8Array[];
}

const overlap = (a: number, b: number, c: number, d: number): number => Math.max(0, Math.min(b, d) - Math.max(a, c));

/** Working minutes of a shift on a day index that fall into [from, to), without the break. */
export const workIn = (s: CShift, day: number, from: number, to: number): number => {
  const o = day * 1440;
  return overlap(o + s.start, o + s.end, from, to) - overlap(o + s.breakStart, o + s.breakEnd, from, to);
};

export const compile = (r: Roster): Compiled => {
  const base = toDay(r.start) - MARGIN;
  const days = r.weeks * 7 + 2 * MARGIN;
  const first = MARGIN;
  const last = first + r.weeks * 7;
  const dayStart = toMinutes(r.settings.dayStart);
  const shifts = r.shifts.map((s): CShift => {
    const start = toMinutes(s.start);
    let end = toMinutes(s.end);
    if (end <= start) end += 1440;
    const pause = Math.min(s.breakMinutes, end - start);
    const mid = start + Math.floor((end - start - pause) / 2);
    const night = start < dayStart || end > dayStart + 1020;
    return { id: s.id, start, end, span: end - start, work: end - start - pause, breakStart: mid, breakEnd: mid + pause, night };
  });
  const shiftIndex = new Map(r.shifts.map((s, i) => [s.id, i]));
  const personIndex = new Map(r.people.map((p, i) => [p.id, i]));
  const holidays = new Set(r.holidays.map((d) => toDay(d) - base));
  const holy = Uint8Array.from({ length: days }, (_, d) => (weekday(base + d) === 6 || holidays.has(d) ? 1 : 0));

  const need = new Int16Array(days * shifts.length);
  for (let d = first; d < last; d++) r.shifts.forEach((s, i) => { need[d * shifts.length + i] = s.need[holidays.has(d) ? 6 : weekday(base + d)]!; });
  for (const n of r.needs) {
    const d = toDay(n.date) - base;
    if (d >= first && d < last) need[d * shifts.length + shiftIndex.get(n.shift)!] = n.count;
  }

  const special: BusinessRules = businesses[r.settings.business ?? 'other'];
  const begin = special.movableSunday && r.settings.sundayStart ? toMinutes(r.settings.sundayStart) : 1380;
  const sundayFrom = begin > 720 ? begin - 1440 : begin;

  const lines = r.people.map(() => new Int16Array(days).fill(OFF));
  const locked = r.people.map(() => new Uint8Array(days));
  let knownFrom = first;
  let knownTo = last;
  for (const a of r.assignments) {
    const d = toDay(a.date) - base;
    if (d < 0 || d >= days) continue;
    // A roster is written in whole weeks, so a week with one entry counts as planned.
    const monday = mondayOf(base + d) - base;
    knownFrom = Math.min(knownFrom, monday);
    knownTo = Math.max(knownTo, monday + 7);
    const p = personIndex.get(a.person)!;
    lines[p]![d] = shiftIndex.get(a.shift)!;
    if (a.locked) locked[p]![d] = 1;
  }

  const people = r.people.map((person): CPerson => {
    const absent = new Uint8Array(days);
    for (const a of r.absences) {
      if (a.person !== person.id) continue;
      for (let d = Math.max(0, toDay(a.from) - base); d <= Math.min(days - 1, toDay(a.to) - base); d++) absent[d] = 1;
    }
    const perWeek = (person.percent / 100) * r.settings.fullTimeHours * 60;
    let targetMinutes = perWeek * r.weeks;
    for (let d = first; d < last; d++) if (absent[d] && weekday(base + d) < 5) targetMinutes -= perWeek / 5;
    const mayWork = Uint8Array.from(r.shifts, (s) => (!person.shifts?.length || person.shifts.includes(s.id) ? 1 : 0));
    const weekdaysOff = Uint8Array.from({ length: 7 }, (_, w) => (person.weekdaysOff?.includes(w) ? 1 : 0));
    return { person, targetMinutes, absent, mayWork, weekdaysOff, age: (d) => (person.birthDate ? ageOn(person.birthDate, base + d) : 99) };
  });
  return { roster: r, base, days, first, last, knownFrom, knownTo, special, nightPermit: r.settings.nightPermit || special.freeNights, sundayPermit: r.settings.sundayPermit || special.freeSundayWork, sundayFrom, shifts, shiftIndex, people, personIndex, holy, need, lines, locked };
};
