import { businesses, type Business } from './business.js';
import { toDay, toIso, toMinutes, weekday } from './dates.js';

export const FORMAT = 'rotawerk/1';
/** Far more than one team needs. Longer lists would freeze the page. */
export const LIMITS = { shifts: 200, people: 300, holidays: 1_000, needs: 20_000, absences: 20_000, wishes: 20_000, assignments: 300_000 };

export interface ShiftType {
  id: string;
  /** Short code shown in the grid, for example "F". */
  code: string;
  name: string;
  /** "07:00". A shift that ends at or before its start runs into the next day. */
  start: string;
  end: string;
  /** Unpaid break in minutes. The break is taken to be in the middle of the shift. */
  breakMinutes: number;
  /** People needed from Monday to Sunday. Public holidays use the number for Sunday. */
  need: number[];
  color?: string;
}

export interface Person {
  id: string;
  name: string;
  /** Workload in percent of a full-time job. */
  percent: number;
  /** Shifts this person can work. Empty or missing means all. */
  shifts?: string[];
  /** Weekdays this person never works, 0 is Monday. */
  weekdaysOff?: number[];
  /** Needed for the stricter rules for people under 18. */
  birthDate?: string;
  /** Weekly maximum by law. 45 for offices, industry and large shops, otherwise 50 (ArG Art. 9). */
  weeklyMax: 45 | 50;
  /** Under 18 and covered by an exception for night and Sunday work, for example in a listed apprenticeship. */
  youthException?: boolean;
}

export type AbsenceKind = 'vacation' | 'sick' | 'other';
export interface Absence { person: string; from: string; to: string; kind: AbsenceKind }
/** Without a shift the person asks for the day off. */
export interface Wish { person: string; date: string; shift?: string }
export interface Assignment { person: string; date: string; shift: string; locked?: boolean }

export interface Settings {
  /** Hours per week of a full-time job. */
  fullTimeHours: number;
  /** Planning stays within this many hours over a person's contract hours for the period. */
  maxOverHours: number;
  /** Start of day work, "05:00" to "07:00" (ArG Art. 10). Day and evening work end 17 hours later. */
  dayStart: string;
  nightPermit: boolean;
  sundayPermit: boolean;
  /** One free Sunday in every two weeks. Turn off only if an exception applies to the business. */
  everySecondSunday: boolean;
  /** Two rest days per week, as in the collective agreement for hotels and restaurants (L-GAV). */
  twoRestDays: boolean;
  /** Type of business for the special rules of ordinance 2. Missing means none of them apply. */
  business?: Business;
  /** When Sundays and holidays begin, "20:00" to "02:00". Missing means 23:00. Only some businesses may move it. */
  sundayStart?: string;
}

export interface Roster {
  format: typeof FORMAT;
  name: string;
  /** Monday of the first week of the current period. */
  start: string;
  weeks: number;
  settings: Settings;
  shifts: ShiftType[];
  people: Person[];
  /** Public holidays that count as Sundays. */
  holidays: string[];
  /** Different numbers for single days. */
  needs: { date: string; shift: string; count: number }[];
  absences: Absence[];
  wishes: Wish[];
  /** Also holds earlier periods, because rest times reach across the border. */
  assignments: Assignment[];
}

export const defaultSettings: Settings = {
  fullTimeHours: 42, maxOverHours: 8, dayStart: '06:00', nightPermit: false, sundayPermit: false, everySecondSunday: true, twoRestDays: false,
};

export const emptyRoster = (name: string, start: string, weeks = 4): Roster => ({
  format: FORMAT, name, start, weeks, settings: { ...defaultSettings }, shifts: [], people: [], holidays: [], needs: [], absences: [], wishes: [], assignments: [],
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every reason why the value is not a usable roster file. Empty means it is fine. */
export const validateRoster = (value: unknown): string[] => {
  const out: string[] = [];
  if (!isObject(value)) return ['The file does not contain a roster.'];
  if (value.format !== FORMAT) return [`format must be "${FORMAT}".`];
  const text = (v: unknown, where: string) => { if (typeof v !== 'string' || !v.trim()) out.push(`${where} must be text.`); };
  const date = (v: unknown, where: string) => { if (typeof v !== 'string' || Number.isNaN(toDay(v))) out.push(`${where} must be a date such as 2027-02-01.`); };
  const number = (v: unknown, where: string, min: number, max: number, whole = false) => {
    if (typeof v !== 'number' || !(v >= min && v <= max) || (whole && !Number.isInteger(v))) out.push(`${where} must be a ${whole ? 'whole ' : ''}number from ${min} to ${max}.`);
  };
  const list = (key: string): Record<string, unknown>[] => {
    const v = value[key];
    if (!Array.isArray(v)) { out.push(`${key} must be a list.`); return []; }
    return v.filter((x, i) => isObject(x) || (out.push(`${key}[${i}] must be an object.`), false));
  };
  for (const [key, max] of Object.entries(LIMITS)) {
    const v = value[key];
    if (Array.isArray(v) && v.length > max) out.push(`${key} has ${v.length} entries, at most ${max} are possible.`);
  }
  if (out.length) return out;
  text(value.name, 'name');
  date(value.start, 'start');
  if (typeof value.start === 'string' && !Number.isNaN(toDay(value.start)) && weekday(toDay(value.start)) !== 0) out.push('start must be a Monday.');
  number(value.weeks, 'weeks', 1, 26, true);
  const s = value.settings;
  if (!isObject(s)) out.push('settings is missing.');
  else {
    number(s.fullTimeHours, 'settings.fullTimeHours', 1, 50);
    number(s.maxOverHours, 'settings.maxOverHours', 0, 500);
    const t = typeof s.dayStart === 'string' ? toMinutes(s.dayStart) : NaN;
    if (!(t >= 300 && t <= 420)) out.push('settings.dayStart must be from 05:00 to 07:00.');
    for (const k of ['nightPermit', 'sundayPermit', 'everySecondSunday', 'twoRestDays']) if (typeof s[k] !== 'boolean') out.push(`settings.${k} must be true or false.`);
    if (s.business !== undefined && !(typeof s.business === 'string' && Object.hasOwn(businesses, s.business))) out.push(`settings.business must be one of ${Object.keys(businesses).join(', ')}.`);
    if (s.sundayStart !== undefined) {
      const at = typeof s.sundayStart === 'string' ? toMinutes(s.sundayStart) : NaN;
      if (!(at >= 1200 || at <= 120)) out.push('settings.sundayStart must be from 20:00 to 02:00.');
    }
  }
  const ids = (key: 'shifts' | 'people') => {
    const seen = new Set<unknown>();
    list(key).forEach((x, i) => {
      text(x.id, `${key}[${i}].id`);
      if (typeof x.name !== 'string') out.push(`${key}[${i}].name must be text.`);
      if (seen.has(x.id)) out.push(`${key}[${i}].id "${String(x.id)}" is used twice.`);
      seen.add(x.id);
    });
    return seen;
  };
  const shifts = ids('shifts');
  const people = ids('people');
  list('shifts').forEach((x, i) => {
    const w = `shifts[${i}]`;
    text(x.code, `${w}.code`);
    for (const k of ['start', 'end'] as const) if (typeof x[k] !== 'string' || Number.isNaN(toMinutes(x[k]))) out.push(`${w}.${k} must be a time such as 07:00.`);
    number(x.breakMinutes, `${w}.breakMinutes`, 0, 720, true);
    if (!Array.isArray(x.need) || x.need.length !== 7) out.push(`${w}.need must have seven numbers.`);
    else x.need.forEach((n, d) => number(n, `${w}.need[${d}]`, 0, 999, true));
    if (x.color !== undefined && (typeof x.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(x.color))) out.push(`${w}.color must look like #1f7a8c.`);
  });
  list('people').forEach((x, i) => {
    const w = `people[${i}]`;
    number(x.percent, `${w}.percent`, 0, 100);
    if (x.weeklyMax !== 45 && x.weeklyMax !== 50) out.push(`${w}.weeklyMax must be 45 or 50.`);
    if (x.birthDate !== undefined) date(x.birthDate, `${w}.birthDate`);
    if (x.youthException !== undefined && typeof x.youthException !== 'boolean') out.push(`${w}.youthException must be true or false.`);
    if (x.shifts !== undefined && !(Array.isArray(x.shifts) && x.shifts.every((id) => shifts.has(id)))) out.push(`${w}.shifts names a shift that does not exist.`);
    if (x.weekdaysOff !== undefined && !(Array.isArray(x.weekdaysOff) && x.weekdaysOff.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) out.push(`${w}.weekdaysOff must be numbers from 0 to 6.`);
  });
  if (!Array.isArray(value.holidays)) out.push('holidays must be a list.');
  else value.holidays.forEach((d, i) => date(d, `holidays[${i}]`));
  const refs = (key: string, needsShift: boolean) => list(key).forEach((x, i) => {
    if (key !== 'needs' && !people.has(x.person)) out.push(`${key}[${i}].person "${String(x.person)}" does not exist.`);
    if ((needsShift || x.shift !== undefined) && !shifts.has(x.shift)) out.push(`${key}[${i}].shift "${String(x.shift)}" does not exist.`);
    if (key === 'absences') {
      date(x.from, `${key}[${i}].from`); date(x.to, `${key}[${i}].to`);
      if (typeof x.from === 'string' && typeof x.to === 'string' && x.to < x.from) out.push(`${key}[${i}] ends before it starts.`);
      if (!['vacation', 'sick', 'other'].includes(String(x.kind))) out.push(`${key}[${i}].kind must be vacation, sick or other.`);
    } else date(x.date, `${key}[${i}].date`);
    if (key === 'needs') number(x.count, `${key}[${i}].count`, 0, 999, true);
  });
  refs('needs', true); refs('absences', false); refs('wishes', false); refs('assignments', true);
  const cells = new Set<string>();
  list('assignments').forEach((x, i) => {
    const key = `${String(x.person)}|${String(x.date)}`;
    if (cells.has(key)) out.push(`assignments[${i}]: only one shift per person and day is possible.`);
    cells.add(key);
    if (x.locked !== undefined && typeof x.locked !== 'boolean') out.push(`assignments[${i}].locked must be true or false.`);
  });
  return out;
};

export const parseRoster = (json: string): Roster => {
  let value: unknown;
  try { value = JSON.parse(json); } catch { throw new Error('The file is not valid JSON.'); }
  const problems = validateRoster(value);
  if (problems.length) throw new Error(problems.slice(0, 8).join('\n'));
  return value as Roster;
};

export const periodDays = (r: Roster): string[] => {
  const first = toDay(r.start);
  return Array.from({ length: r.weeks * 7 }, (_, i) => toIso(first + i));
};
