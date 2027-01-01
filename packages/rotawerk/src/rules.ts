import { OFF, workIn, type Compiled, type CShift } from './compile.js';
import { weekday } from './dates.js';

export type Level = 'error' | 'warn' | 'info';

/** Where each rule comes from. Rules without an article are about the plan, not about the law. */
export const ruleSources = {
  'shift-break': 'ArG Art. 15',
  'shift-span': 'ArG Art. 10',
  'night-length': 'ArG Art. 17a',
  'night-permit': 'ArG Art. 16, 17',
  'sunday-permit': 'ArG Art. 18, 19',
  rest: 'ArG Art. 15a',
  'rest-twice': 'ArG Art. 15a',
  'rest-average': 'ArG Art. 15a',
  'rest-short': 'ArG Art. 15a',
  'week-hours': 'ArG Art. 9',
  'days-in-row': 'ArGV 1 Art. 21',
  'sunday-rest': 'ArGV 1 Art. 21',
  'sunday-second': 'ArG Art. 20',
  'sunday-replacement': 'ArG Art. 20, ArGV 1 Art. 21',
  'sunday-replacement-open': 'ArG Art. 20, ArGV 1 Art. 21',
  'sunday-time-off': 'ArG Art. 20, ArGV 1 Art. 21',
  'half-day': 'ArG Art. 21, ArGV 1 Art. 20',
  'youth-age': 'ArG Art. 30',
  'youth-rest': 'ArGV 5 Art. 16',
  'youth-hours': 'ArG Art. 31',
  'youth-span': 'ArG Art. 31',
  'youth-evening': 'ArG Art. 31',
  'youth-sunday': 'ArG Art. 31',
  'two-rest-days': 'L-GAV Art. 16',
  'span-average': 'ArGV 2 Art. 5',
  'seven-days-rest': 'ArGV 2 Art. 7',
  'night-long': 'ArGV 2 Art. 10',
  'night-long-rest': 'ArGV 2 Art. 10',
  'sunday-weekly-rest': 'ArGV 2 Art. 12',
  'sundays-year': 'ArGV 2 Art. 12',
  'holiday-replacement-year': 'ArGV 2 Art. 13',
  overlap: null,
  understaffed: null,
  overstaffed: null,
  absent: null,
  'shift-not-allowed': null,
  'weekday-off': null,
} as const;
export type RuleId = keyof typeof ruleSources;

/**
 * day is a day index inside the period, a and b are the numbers the message needs. at is the day the
 * problem really belongs to, which can lie outside the period and keeps two problems on one day apart.
 */
export type Emit = (rule: RuleId, level: Level, day: number, a: number | undefined, b: number | undefined, at: number) => void;

const lessIsWorse = new Set<RuleId>(['rest', 'rest-twice', 'rest-average', 'rest-short', 'youth-rest', 'sunday-rest', 'span-average', 'seven-days-rest', 'night-long-rest', 'sunday-weekly-rest', 'sundays-year']);
/** Compares two findings of the same rule on the same day. A higher number is worse. */
export const badness = (rule: RuleId, a = 0): number => (lessIsWorse.has(rule) ? -a : a);

const REST = 660;
const REST_MIN = 480;
const WEEKLY_REST = 35 * 60;
/** ArGV 2: 83 hours after seven days, and 36 hours of weekly rest after 11 of daily rest. */
const SEVEN_DAYS_REST = 83 * 60;
const LONG_WEEKLY_REST = 47 * 60;
const SHORT_REST = 540;
const LONG_REST = 720;

/** Checks one person's days. The planner and the report share this function, so they can't disagree. */
export const checkLine = (c: Compiled, personIndex: number, line: Int16Array, out: Emit): void => {
  const p = c.people[personIndex]!;
  const { shifts, holy, days, first, last, knownFrom, knownTo, special, sundayFrom } = c;
  const minor = p.person.birthDate !== undefined;
  const inPeriod = (d: number) => d >= first && d < last;
  // from and to are the days that take part. A problem that reaches across the border of the
  // period belongs to both sides and is shown on the nearest day.
  const emit = (rule: RuleId, level: Level, d: number, a?: number, b?: number, from = d, to = d, at = d): void => {
    if (from < last && to >= first) out(rule, level, Math.min(Math.max(d, first), last - 1), a, b, at);
  };
  const startOf = (d: number) => d * 1440 + shifts[line[d]!]!.start;
  const endOf = (d: number) => d * 1440 + shifts[line[d]!]!.end;

  const worked: number[] = [];
  for (let d = 0; d < days; d++) if (line[d] !== OFF) worked.push(d);
  if (!worked.length) return;

  // Single days
  for (const d of worked) {
    if (!inPeriod(d)) continue;
    const s = shifts[line[d]!]!;
    if (p.absent[d]) emit('absent', 'error', d);
    if (!p.mayWork[line[d]!]) emit('shift-not-allowed', 'warn', d);
    if (p.weekdaysOff[weekday(c.base + d)]) emit('weekday-off', 'warn', d);
    if (!minor) continue;
    const age = p.age(d);
    if (age >= 18) continue;
    if (age < 15) emit('youth-age', 'error', d, age);
    if (s.work > 540) emit('youth-hours', 'error', d, s.work);
    if (s.span > 720) emit('youth-span', 'error', d, s.span);
    const latest = age < 16 ? 1200 : 1320;
    if (!p.person.youthException && (s.end > latest || s.start < 360)) emit('youth-evening', 'error', d, 360, latest);
  }

  /** Average daily rest before the shifts of some days. Days that are free from 0 to 24 h are not counted as daily rest. */
  const averageRest = (from: number, to: number): number => {
    let sum = 0;
    let n = 0;
    for (let j = 1; j < worked.length; j++) {
      const d = worked[j]!;
      if (d < from || d >= to) continue;
      const end = endOf(worked[j - 1]!);
      const start = startOf(d);
      sum += start - end - 1440 * Math.max(0, Math.floor(start / 1440) - Math.ceil(end / 1440));
      n++;
    }
    return n ? sum / n : Infinity;
  };
  /** The better one of two averages: the week with the week before, or with the week after. */
  const twoWeekRest = (monday: number): number => Math.max(averageRest(monday, monday + 14), averageRest(monday - 7, monday + 7));
  const adult = (d: number) => !minor || p.age(d) >= 18;
  const mondayOf = (d: number) => d - weekday(c.base + d);
  // Rest from 9 hours is enough in some businesses if the average over two weeks is 12.
  // Next to a day of more than 14 hours, 8 are enough if the average of the week is 12.
  const longDay = (d: number) => special.longSpan && !shifts[line[d]!]!.night && shifts[line[d]!]!.span > 840;
  const balanced = (gap: number, a: number, b: number) => (special.shortRest && gap >= SHORT_REST && twoWeekRest(mondayOf(b)) >= LONG_REST)
    || (gap >= REST_MIN && (longDay(a) || longDay(b)) && averageRest(mondayOf(b), mondayOf(b) + 7) >= LONG_REST);

  // Daily rest
  for (let i = 1; i < worked.length; i++) {
    const a = worked[i - 1]!;
    const b = worked[i]!;
    const gap = startOf(b) - endOf(a);
    // A rest that reaches past the period is reported on its last shift.
    const on = b >= last ? a : b;
    if (gap < 0) { emit('overlap', 'error', on, -gap, undefined, a, b, b); continue; }
    if (minor && p.age(b) < 18) {
      if (gap < 720) emit('youth-rest', 'error', on, gap, undefined, a, b, b);
      continue;
    }
    if (special.longNight && isLongNight(shifts[line[a]!]!) && gap < LONG_REST) { emit('night-long-rest', 'error', on, gap, undefined, a, b, b); continue; }
    if (gap >= REST || balanced(gap, a, b)) continue;
    if (gap < REST_MIN) { emit('rest', 'error', on, gap, undefined, a, b, b); continue; }
    const monday = mondayOf(b);
    let earlier = false;
    for (let j = i - 1; j > 0 && worked[j]! >= monday; j--) {
      const g = startOf(worked[j]!) - endOf(worked[j - 1]!);
      if (g < REST && !balanced(g, worked[j - 1]!, worked[j]!)) { earlier = true; break; }
    }
    if (earlier) { emit('rest-twice', 'error', on, gap, undefined, monday - 1, special.shortRest ? monday + 13 : b, b); continue; }
    const best = twoWeekRest(monday);
    if (best < REST) emit('rest-average', 'error', on, gap, Math.floor(best), monday - 8, monday + 13, b);
    else emit('rest-short', 'warn', on, gap, undefined, a, b, b);
  }

  // Days in a row
  const sevenDays: [number, number][] = [];
  let run = 0;
  for (let i = 0; i < worked.length; i++) {
    run = i && worked[i - 1] === worked[i]! - 1 ? run + 1 : 1;
    if (run > 6 && worked[i + 1] !== worked[i]! + 1) {
      const to = worked[i]!;
      const from = to - run + 1;
      let fits = special.sevenDays && run === 7;
      for (let d = from; d <= to && fits; d++) {
        const s = shifts[line[d]!]!;
        // The 9 hours are for day and evening work. Long nights have their own rule.
        fits = adult(d) && (s.work <= 540 || (special.longNight && s.night && s.span <= 720));
      }
      if (!fits) { emit('days-in-row', 'error', to, run, undefined, from, to); continue; }
      const free = i + 1 < worked.length ? startOf(worked[i + 1]!) - endOf(to) : Infinity;
      if (free < SEVEN_DAYS_REST) emit('seven-days-rest', 'error', to, free, undefined, from, worked[i + 1]!);
      else sevenDays.push([from, to]);
    }
  }

  // Weeks
  const minutesIn = (monday: number): number => {
    let minutes = 0;
    for (let d = Math.max(0, monday - 1); d < Math.min(days, monday + 7); d++) if (line[d] !== OFF) minutes += workIn(shifts[line[d]!]!, d, monday * 1440, (monday + 7) * 1440);
    return minutes;
  };
  for (let monday = 0; monday < days; monday += 7) {
    // Seven days in a row touch one or two weeks. Their hours count on average, and the 83 free hours include the half-day.
    const inRun = sevenDays.some(([from, to]) => from < monday + 7 && to >= monday);
    // The week after the period still gets the hours of a last night shift, and the week before can depend on this one.
    if (monday + (inRun ? 14 : 7) <= first || monday > last) continue;
    const spill = monday > 0 && line[monday - 1] !== OFF && endOf(monday - 1) > monday * 1440;
    const minutes = minutesIn(monday);
    let count = 0;
    let long = false;
    for (let d = monday; d < monday + 7; d++) {
      if (line[d] === OFF) continue;
      count++;
      if (longDay(d)) long = true;
    }
    if (long) {
      const rest = averageRest(monday, monday + 7);
      if (rest < LONG_REST) emit('span-average', 'error', monday, Math.floor(rest), undefined, monday - 7, monday + 6);
    }
    const limit = p.person.weeklyMax * 60;
    const evened = inRun && minutes + Math.min(monday >= 7 ? minutesIn(monday - 7) : Infinity, monday + 14 <= days ? minutesIn(monday + 7) : Infinity) <= 2 * limit;
    if (minutes > limit && !evened) emit('week-hours', 'error', monday, minutes, limit, inRun ? monday - 8 : spill ? monday - 1 : monday, inRun ? monday + 13 : monday + 6);
    if (c.roster.settings.twoRestDays && count > 5) emit('two-rest-days', 'warn', monday, count);
    if (count > 5 && !inRun) {
      let free = false;
      for (let d = monday; d < monday + 6 && !free; d++) {
        // A whole free day in such a week is the replacement for Sunday and doesn't count as the half-day.
        if (line[d] === OFF) continue;
        const busy = (from: number, to: number) => [d - 1, d].some((e) => e >= 0 && line[e] !== OFF && startOf(e) < d * 1440 + to && endOf(e) > d * 1440 + from);
        free = special.shortHalfDay && adult(d) ? !busy(360, 720) || !busy(870, 1230) : !busy(360, 840) || !busy(720, 1200);
      }
      if (!free) emit('half-day', 'warn', monday, count);
    }
  }

  // Sundays and public holidays, normally from 23:00 to 23:00
  const holyFrom = (d: number) => d * 1440 + sundayFrom;
  const sundayWork = (d: number): number => {
    let minutes = 0;
    for (let e = Math.max(0, d - 1); e <= Math.min(days - 1, d + 1); e++) if (line[e] !== OFF) minutes += workIn(shifts[line[e]!]!, e, holyFrom(d), holyFrom(d + 1));
    return minutes;
  };
  /** Length of the free time around a moment, or 0 if the person is at work then. */
  let restFrom = 0;
  let restTo = 0;
  const restAround = (from: number, to: number): number => {
    restFrom = 0;
    restTo = days;
    let before = -Infinity;
    let after = Infinity;
    for (const d of worked) {
      const s = startOf(d);
      const e = endOf(d);
      if (s < to && e > from) return 0;
      if (e <= from && e > before) { before = e; restFrom = d; }
      if (s >= to && s < after) { after = s; restTo = d; }
    }
    return after - before;
  };
  /** Longest free time that begins on one of some days, or is already running on the first. */
  const longestRest = (from: number, to: number): number => {
    let free = from * 1440;
    let best = 0;
    for (const d of worked) {
      if (endOf(d) <= free) continue;
      best = Math.max(best, startOf(d) - free);
      free = endOf(d);
      if (free >= to * 1440) break;
    }
    return free < to * 1440 && endOf(worked[worked.length - 1]!) <= free ? Infinity : best;
  };
  const toReplace: number[] = [];
  let lastSunday = -99;
  for (let d = 0; d < days; d++) {
    if (!holy[d] || d < knownFrom || d >= knownTo) continue;
    const minutes = sundayWork(d);
    const isSunday = weekday(c.base + d) === 6;
    if (!minutes) {
      const rest = restAround(holyFrom(d), holyFrom(d + 1));
      if (isSunday && rest < WEEKLY_REST) emit('sunday-rest', 'error', d, rest, undefined, restFrom, restTo);
      continue;
    }
    if (minor && p.age(d) < 18 && !p.person.youthException) emit('youth-sunday', 'error', d, undefined, undefined, d - 1, d);
    if (isSunday) {
      // The special rules for free Sundays are for adults.
      const everySecond = c.roster.settings.everySecondSunday || (special.freeSundays !== undefined && !adult(d));
      if (everySecond && lastSunday === d - 7) emit('sunday-second', 'error', d, undefined, undefined, d - 8, d);
      lastSunday = d;
      if (special.weeklyRest && adult(d) && !c.roster.settings.everySecondSunday) {
        const rest = longestRest(mondayOf(d), mondayOf(d) + 14);
        if (rest < LONG_WEEKLY_REST) emit('sunday-weekly-rest', 'error', d, rest, undefined, d - 7, d + 9);
      }
    }
    if (minutes <= 300) { emit('sunday-time-off', 'info', d, minutes, undefined, d - 1, d); continue; }
    toReplace.push(d);
  }
  // Holidays that have time until the end of the year come last, so that they don't take the day a Sunday needs.
  const later = (d: number) => special.holidaysPerYear && adult(d) && weekday(c.base + d) !== 6;
  const used = new Set<number>();
  for (const d of [...toReplace.filter((x) => !later(x)), ...toReplace.filter(later)]) {
    let found = false;
    for (let e = Math.max(d - 7, knownFrom); e <= Math.min(d + 7, knownTo - 1) && !found; e++) {
      if (holy[e] || used.has(e) || restAround(e * 1440 + 360, e * 1440 + 1200) < WEEKLY_REST) continue;
      used.add(e);
      found = true;
    }
    if (found) continue;
    if (later(d)) { emit('holiday-replacement-year', 'info', d, undefined, undefined, d - 1, d); continue; }
    if (d - 7 < knownFrom || d + 7 >= knownTo) emit('sunday-replacement-open', 'info', d, undefined, undefined, d - 6, d + 6);
    else emit('sunday-replacement', 'error', d, undefined, undefined, d - 6, d + 6);
  }
};

/** A night shift beyond 9 hours within 10. Some businesses may have it within 12 hours. */
const isLongNight = (s: CShift): boolean => s.night && (s.work > 540 || s.span > 600);

/** Checks that concern a shift itself and not a person. */
export const checkShift = (c: Compiled, s: CShift, emit: (rule: RuleId, level: Level, a?: number, b?: number) => void): void => {
  const needed = s.work > 540 ? 60 : s.work > 420 ? 30 : s.work > 330 ? 15 : 0;
  const pause = s.span - s.work;
  if (pause < needed) emit('shift-break', 'error', pause, needed);
  const span = c.special.longSpan && !s.night ? 1020 : 840;
  if (s.span > span) emit('shift-span', 'error', s.span, span);
  if (!s.night) return;
  if (isLongNight(s)) {
    if (c.special.longNight && s.span <= 720) emit('night-long', 'warn', s.work, s.span);
    else emit('night-length', 'error', s.work, s.span);
  }
  if (!c.nightPermit) emit('night-permit', 'error');
};

/** True if a shift on this day index touches a Sunday or public holiday. */
export const touchesHoly = (c: Compiled, shift: number, day: number): boolean => {
  const s = c.shifts[shift]!;
  for (let d = Math.max(0, day - 1); d <= Math.min(c.days - 1, day + 1); d++) {
    const from = (d - day) * 1440 + c.sundayFrom;
    if (c.holy[d] && s.start < from + 1440 && s.end > from) return true;
  }
  return false;
};
