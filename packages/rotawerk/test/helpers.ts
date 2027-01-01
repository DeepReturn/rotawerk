import { checkRoster, emptyRoster, type Person, type Roster, type RuleId, type ShiftType } from '../src/index.js';

export const shift = (code: string, start: string, end: string, breakMinutes = 60): ShiftType => ({ id: code, code, name: code, start, end, breakMinutes, need: [0, 0, 0, 0, 0, 0, 0] });
export const shifts = [
  shift('D', '08:00', '17:00'), shift('E', '06:00', '14:00', 30), shift('L', '14:00', '23:00'), shift('M', '13:00', '21:30', 30), shift('N', '23:00', '07:00', 30),
  shift('X', '08:00', '18:30', 60), shift('A', '08:00', '12:00', 0), shift('T', '07:00', '19:00', 120),
];
/** One person, weeks written as "DDDDD.. DDDDD..", starting Monday 2027-02-01. */
export const roster = (weeks: string, person: Partial<Person> = {}, change: Partial<Roster> = {}): Roster => {
  const cells = weeks.replaceAll(' ', '');
  const r = emptyRoster('Test', '2027-02-01', Math.ceil(cells.length / 7));
  r.settings = { ...r.settings, nightPermit: true, sundayPermit: true };
  r.shifts = shifts;
  r.people = [{ id: 'p', name: 'Pat', percent: 100, weeklyMax: 50, ...person }];
  r.assignments = [...cells].flatMap((c, i) => (c === '.' ? [] : [{ person: 'p', date: new Date(Date.UTC(2027, 1, 1 + i)).toISOString().slice(0, 10), shift: c }]));
  return { ...r, ...change };
};
export const rules = (r: Roster): RuleId[] => checkRoster(r).findings.map((f) => f.rule).filter((x) => x !== 'overstaffed');
export const find = (r: Roster, rule: RuleId) => checkRoster(r).findings.filter((f) => f.rule === rule);
