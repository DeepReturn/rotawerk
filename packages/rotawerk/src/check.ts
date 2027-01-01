import { compile, OFF, type Compiled } from './compile.js';
import { toDay, toIso, weekday } from './dates.js';
import type { Roster } from './model.js';
import { badness, checkLine, checkShift, ruleSources, touchesHoly, type Level, type RuleId } from './rules.js';

export interface Finding {
  rule: RuleId;
  level: Level;
  /** Article, or null for rules about the plan itself. */
  source: string | null;
  date?: string;
  person?: string;
  shift?: string;
  a?: number;
  b?: number;
}
export interface OpenShift { date: string; shift: string; missing: number }
export interface PersonSummary {
  person: string;
  minutes: number;
  targetMinutes: number;
  shifts: number;
  nights: number;
  /** Sundays and public holidays worked. */
  sundays: number;
  absentDays: number;
}
export interface Report {
  findings: Finding[];
  open: OpenShift[];
  summaries: PersonSummary[];
  errors: number;
  warnings: number;
}

export const summarize = (c: Compiled, p: number): PersonSummary => {
  const out: PersonSummary = { person: c.people[p]!.person.id, minutes: 0, targetMinutes: c.people[p]!.targetMinutes, shifts: 0, nights: 0, sundays: 0, absentDays: 0 };
  const line = c.lines[p]!;
  for (let d = c.first; d < c.last; d++) {
    if (c.people[p]!.absent[d]) out.absentDays++;
    if (line[d] === OFF) continue;
    const s = c.shifts[line[d]!]!;
    out.minutes += s.work;
    out.shifts++;
    if (s.night) out.nights++;
    if (c.holy[d]) out.sundays++;
  }
  return out;
};

/** People who can't reach the free Sundays of a calendar year any more, counted over everything in the file. */
const sundaysPerYear = (c: Compiled): { person: string; date: string; a: number; b: number }[] => {
  const needed = c.special.freeSundays;
  if (!needed || c.roster.settings.everySecondSunday) return [];
  const lastDay = c.base + c.last - 1;
  const firstYear = toIso(c.base + c.first).slice(0, 4);
  const out: { person: string; date: string; a: number; b: number }[] = [];
  for (const year of new Set([firstYear, toIso(lastDay).slice(0, 4)])) {
    const from = toDay(`${year}-01-01`);
    const to = toDay(`${year}-12-31`);
    const firstSunday = from + ((6 - weekday(from) + 7) % 7);
    const sundays = Math.floor((to - firstSunday) / 7) + 1;
    const worked = new Map<string, Set<number>>();
    for (const a of c.roster.assignments) {
      const s = c.shifts[c.shiftIndex.get(a.shift)!]!;
      const day = toDay(a.date);
      for (let d = day - 1; d <= day + 1; d++) {
        if (d < from || d > to || weekday(d) !== 6) continue;
        const begin = (d - day) * 1440 + c.sundayFrom;
        if (s.start < begin + 1440 && s.end > begin) (worked.get(a.person) ?? worked.set(a.person, new Set()).get(a.person)!).add(d);
      }
    }
    for (const [person, days] of worked) if (sundays - days.size < needed) out.push({ person, date: toIso(Math.min(lastDay, to)), a: sundays - days.size, b: needed });
  }
  return out;
};

/** Everything that is wrong, risky or missing in the current period. */
export const checkRoster = (roster: Roster): Report => {
  const c = compile(roster);
  const findings: Finding[] = [];
  const add = (rule: RuleId, level: Level, rest: Partial<Finding>) => findings.push({ rule, level, source: ruleSources[rule], ...rest });
  const date = (d: number) => toIso(c.base + d);

  const count = new Int16Array(c.need.length);
  let sunday: number | undefined;
  c.lines.forEach((line) => {
    for (let d = c.first; d < c.last; d++) {
      if (line[d] === OFF) continue;
      count[d * c.shifts.length + line[d]!]!++;
    }
  });
  // Needed shifts count too, because the planner leaves them open if they aren't allowed.
  const used = c.shifts.map(() => false);
  for (let k = c.first * c.shifts.length; k < c.last * c.shifts.length; k++) {
    if (!count[k] && !c.need[k]) continue;
    const s = k % c.shifts.length;
    const d = Math.floor(k / c.shifts.length);
    used[s] = true;
    if (sunday === undefined && touchesHoly(c, s, d)) sunday = d;
  }
  c.shifts.forEach((s, i) => {
    if (used[i] || roster.shifts[i]!.need.some(Boolean)) checkShift(c, s, (rule, level, a, b) => add(rule, level, { shift: s.id, a, b }));
  });
  if (sunday !== undefined && !c.sundayPermit) add('sunday-permit', 'error', { date: date(sunday) });
  c.people.forEach((p, i) => {
    const line = c.lines[i]!;
    checkLine(c, i, line, (rule, level, d, a, b) => add(rule, level, { date: date(d), person: p.person.id, ...(line[d] !== OFF && { shift: c.shifts[line[d]!]!.id }), a, b }));
  });
  for (const x of sundaysPerYear(c)) add('sundays-year', 'warn', x);
  const open: OpenShift[] = [];
  for (let d = c.first; d < c.last; d++) {
    c.shifts.forEach((s, i) => {
      const k = d * c.shifts.length + i;
      const missing = c.need[k]! - count[k]!;
      if (missing > 0) { open.push({ date: date(d), shift: s.id, missing }); add('understaffed', 'warn', { date: date(d), shift: s.id, a: count[k]!, b: c.need[k]! }); }
      if (missing < 0) add('overstaffed', 'info', { date: date(d), shift: s.id, a: count[k]!, b: c.need[k]! });
    });
  }
  const rank = { error: 0, warn: 1, info: 2 };
  findings.sort((x, y) => rank[x.level] - rank[y.level] || (x.date ?? '').localeCompare(y.date ?? ''));
  return { findings, open, summaries: c.people.map((_, i) => summarize(c, i)), errors: findings.filter((f) => f.level === 'error').length, warnings: findings.filter((f) => f.level === 'warn').length };
};

export interface Candidate {
  person: string;
  /** yes: no new problem. maybe: allowed with a warning or over contract hours. no: breaks a rule. */
  fit: 'yes' | 'maybe' | 'no';
  /** Problems the shift would add. */
  findings: Finding[];
  /** Hours after taking the shift, compared with the contract. */
  overMinutes: number;
  overHours: boolean;
  /** The shift the person has on that day now. */
  current?: string;
  wished: boolean;
  wantsOff: boolean;
}

/** Who could take a shift, best first. For open shifts and for sick calls. */
export const candidates = (roster: Roster, date: string, shift: string): Candidate[] => {
  const c = compile(roster);
  const day = c.first + Math.round((Date.parse(date) - Date.parse(roster.start)) / 864e5);
  const target = c.shiftIndex.get(shift);
  if (target === undefined || !(day >= c.first && day < c.last)) return [];
  const forShift: Finding[] = [];
  const addShift = (rule: RuleId, level: Level, a?: number, b?: number) => forShift.push({ rule, level, source: ruleSources[rule], shift, a, b });
  checkShift(c, c.shifts[target]!, addShift);
  if (!c.sundayPermit && touchesHoly(c, target, day)) addShift('sunday-permit', 'error');
  const out = c.people.map((p, i): Candidate & { score: number } => {
    const line = c.lines[i]!;
    const collect = (l: Int16Array) => {
      const list: Finding[] = [];
      checkLine(c, i, l, (rule, level, d, a, b) => list.push({ rule, level, source: ruleSources[rule], date: toIso(c.base + d), person: p.person.id, a, b }));
      return list;
    };
    const key = (f: Finding) => `${f.rule}|${f.date}`;
    const before = new Map(collect(line).map((f) => [key(f), badness(f.rule, f.a)]));
    const after = Int16Array.from(line);
    after[day] = target;
    const findings = [...forShift, ...collect(after).filter((f) => f.level !== 'info' && !(before.get(key(f))! >= badness(f.rule, f.a)))];
    const old = line[day]! === OFF ? 0 : c.shifts[line[day]!]!.work;
    const overMinutes = summarize(c, i).minutes - old + c.shifts[target]!.work - p.targetMinutes;
    const overHours = overMinutes > roster.settings.maxOverHours * 60;
    const wishes = roster.wishes.filter((w) => w.person === p.person.id && w.date === date);
    const wantsOff = wishes.some((w) => !w.shift);
    const wished = wishes.some((w) => w.shift === shift);
    const current = line[day]! === OFF ? undefined : c.shifts[line[day]!]!.id;
    const blocked = findings.some((f) => f.level === 'error' || f.rule === 'shift-not-allowed' || f.rule === 'weekday-off');
    const fit = blocked || current === shift ? 'no' : findings.length || overHours || wantsOff || current ? 'maybe' : 'yes';
    const score = (fit === 'yes' ? 0 : fit === 'maybe' ? 1e6 : 2e6) + (current ? 1e5 : 0) + overMinutes / Math.max(0.1, p.person.percent / 100) - (wished ? 2000 : 0);
    return { person: p.person.id, fit, findings, overMinutes, overHours, ...(current && { current }), wished, wantsOff, score };
  });
  return out.sort((x, y) => x.score - y.score).map(({ score: _, ...rest }) => rest);
};

/** Reasons why no plan can fill everything. Each is certain; an empty list promises nothing. */
export interface Shortage { kind: 'hours' | 'day' | 'sunday'; date?: string; needed: number; possible: number }
export const shortages = (roster: Roster): Shortage[] => {
  const c = compile(roster);
  const out: Shortage[] = [];
  const S = c.shifts.length;
  let needed = 0;
  for (let d = c.first; d < c.last; d++) {
    let people = 0;
    c.shifts.forEach((s, i) => { people += c.need[d * S + i]!; needed += c.need[d * S + i]! * s.work; });
    const possible = c.people.filter((p) => !p.absent[d] && !p.weekdaysOff[weekday(c.base + d)]).length;
    if (people > possible) out.push({ kind: 'day', date: toIso(c.base + d), needed: people, possible });
    else if (weekday(c.base + d) === 6 && roster.settings.everySecondSunday && d + 7 < c.last) {
      // With every second Sunday free, two neighbouring Sundays share the whole team.
      // A shift that starts on Sunday at 23:00 is not Sunday work.
      const onSunday = (e: number) => c.shifts.reduce((n, _, i) => n + (touchesHoly(c, i, e) ? c.need[e * S + i]! : 0), 0);
      const now = onSunday(d);
      const next = onSunday(d + 7);
      const team = c.people.filter((p) => !p.weekdaysOff[6] && !(p.absent[d] && p.absent[d + 7])).length;
      if (now + next > team) out.push({ kind: 'sunday', date: toIso(c.base + d), needed: now + next, possible: team });
    }
  }
  const possible = c.people.reduce((n, p) => n + Math.max(0, p.targetMinutes) + roster.settings.maxOverHours * 60, 0);
  if (needed > possible) out.unshift({ kind: 'hours', needed, possible });
  return out;
};
