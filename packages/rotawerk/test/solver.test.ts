import { describe, expect, it } from 'vitest';
import { candidates, checkRoster, demoRoster, shortages, solve, type Roster, businesses, type Business } from '../src/index.js';
import { roster, shift, shifts } from './helpers.js';

const plan = (r: Roster, steps = 150_000, more = {}) => { const x = solve(r, { steps, seed: 1, ...more }); return { x, next: { ...r, assignments: x.assignments } }; };

describe('planner', () => {
  it('fills the example without breaking a rule', () => {
    const r = demoRoster();
    expect(shortages(r)).toEqual([]);
    const { x, next } = plan(r);
    const k = checkRoster(next);
    expect([x.open, k.errors, k.open]).toEqual([0, 0, []]);
    for (const s of k.summaries) expect(s.minutes).toBeLessThanOrEqual(s.targetMinutes + r.settings.maxOverHours * 60);
  }, 60_000);
  it('gives the same plan for the same seed', () => expect(plan(demoRoster(), 5000).x).toEqual(plan(demoRoster(), 5000).x));
  it('leaves a place open instead of breaking a rule', () => {
    const r = roster('.......');
    r.shifts = [{ ...shift('D', '08:00', '17:00'), need: [1, 1, 1, 1, 1, 1, 1] }, { ...shift('L', '14:00', '23:00'), need: [1, 0, 0, 0, 0, 0, 0] }];
    const { x, next } = plan(r, 5000);
    expect(x.open).toBeGreaterThan(0);
    expect(checkRoster(next).errors).toBe(0);
  });
  it('keeps locked shifts and other periods', () => {
    const r = demoRoster();
    const locked = { person: 'beat', date: '2027-02-03', shift: 'night', locked: true };
    const before = { person: 'anna', date: '2027-01-31', shift: 'early' };
    r.assignments = [locked, before, { person: 'elif', date: '2027-02-01', shift: 'early' }];
    const { x } = plan(r, 3000);
    expect(x.assignments).toContainEqual(locked);
    expect(x.assignments).toContainEqual(before);
  });
  it('only fills open places when asked to keep the plan', () => {
    const { next } = plan(demoRoster());
    const sick: Roster = { ...next, absences: [...next.absences, { person: 'beat', from: '2027-02-08', to: '2027-02-12', kind: 'sick' }], assignments: next.assignments.filter((a) => !(a.person === 'beat' && a.date >= '2027-02-08' && a.date <= '2027-02-12')) };
    const { x } = plan(sick, 20_000, { keep: true });
    for (const a of sick.assignments) expect(x.assignments).toContainEqual(a);
    expect(x.open).toBeLessThanOrEqual(checkRoster(sick).open.length);
    expect(checkRoster({ ...sick, assignments: x.assignments }).errors).toBe(0);
  }, 60_000);
  it('leaves shifts open that need a permit or a longer break', () => {
    const r = roster('.......');
    r.settings = { ...r.settings, nightPermit: false, sundayPermit: false };
    r.shifts = [{ ...shift('D', '08:00', '17:00'), need: [1, 0, 0, 0, 0, 0, 1] }, { ...shift('N', '23:00', '07:00', 30), need: [0, 0, 1, 0, 0, 0, 0] }, { ...shift('B', '08:00', '17:00', 0), need: [0, 0, 0, 0, 1, 0, 0] }];
    const { x, next } = plan(r, 5000);
    expect(x.assignments).toEqual([{ person: 'p', date: '2027-02-01', shift: 'D' }]);
    expect(checkRoster(next).findings.filter((f) => f.level === 'error').map((f) => f.rule).sort()).toEqual(['night-permit', 'shift-break', 'sunday-permit']);
    expect(candidates(r, '2027-02-07', 'D')[0]).toMatchObject({ fit: 'no' });
  });
  it('keeps shifts that no number asks for', () => {
    const r = roster('DD.....');
    expect(plan(r, 1000).x.assignments).toEqual(r.assignments);
  });
  it('never adds an error or makes one worse, whatever it starts from', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 4294967296) * n); };
    const kinds = Object.keys(businesses) as Business[];
    const worse = new Set(['rest', 'rest-twice', 'rest-average', 'youth-rest', 'sunday-rest', 'span-average', 'seven-days-rest', 'night-long-rest', 'sunday-weekly-rest']);
    for (let round = 0; round < 250; round++) {
      const r = roster('....... .......');
      r.shifts = shifts.map((s) => ({ ...s, need: s.need.map(() => (rnd(4) ? 0 : 1)) }));
      r.settings = { ...r.settings, maxOverHours: rnd(20), sundayPermit: rnd(4) > 0, nightPermit: rnd(4) > 0, business: kinds[rnd(kinds.length)]!, everySecondSunday: rnd(2) > 0, sundayStart: ['23:00', '21:00', '01:00'][rnd(3)]! };
      r.people = [0, 1, 2].map((i) => ({ id: `p${i}`, name: `P${i}`, percent: [100, 60, 80][i]!, weeklyMax: rnd(2) ? 50 as const : 45 as const, ...(i === 2 && { birthDate: '2009-08-15' }) }));
      for (const p of r.people) for (let d = -14; d < 28; d++) if (rnd(d < 0 || d >= 14 ? 2 : 4) === 0) r.assignments.push({ person: p.id, date: new Date(Date.UTC(2027, 1, 1 + d)).toISOString().slice(0, 10), shift: shifts[rnd(shifts.length)]!.id, locked: true });
      const errors = (x: Roster) => new Map(checkRoster(x).findings.filter((f) => f.level === 'error' && f.person).map((f) => [`${f.person} ${f.rule} ${f.date}`, worse.has(f.rule) ? -f.a! : f.a ?? 0]));
      const before = errors(r);
      const { x, next } = plan(r, 1500);
      for (const [k, bad] of errors(next)) expect(before.get(k) ?? -Infinity, `round ${round}: ${k}`).toBeGreaterThanOrEqual(bad);
      for (const a of r.assignments) expect(x.assignments).toContainEqual(a);
      const then = checkRoster(r).summaries;
      checkRoster(next).summaries.forEach((s, i) => expect(s.minutes).toBeLessThanOrEqual(Math.max(then[i]!.minutes, s.targetMinutes + r.settings.maxOverHours * 60)));
    }
  }, 60_000);
  it('handles empty rosters', () => expect(solve(roster('')).assignments).toEqual([]));
});

describe('who can take a shift', () => {
  const r = roster('L......', {}, {});
  r.people = [...r.people, { id: 'q', name: 'Quin', percent: 100, weeklyMax: 50 }, { id: 'z', name: 'Zoe', percent: 100, weeklyMax: 50, shifts: ['L'] }];
  const list = candidates(r, '2027-02-02', 'E');
  it('puts free people first and says why others can not', () => {
    expect(list.map((c) => [c.person, c.fit])).toEqual([['q', 'yes'], ['z', 'no'], ['p', 'no']]);
    expect(list[2]!.findings.map((f) => f.rule)).toEqual(['rest']);
  });
  it('notices that a broken rule gets worse', () => {
    const x = { ...roster('XXXXX..', { weeklyMax: 45 }), weeks: 1 };
    x.settings = { ...x.settings, maxOverHours: 50 };
    expect(candidates(x, '2027-02-06', 'A')[0]).toMatchObject({ fit: 'no', findings: [{ rule: 'week-hours', a: 3090 }] });
  });
  it('asks the person with a wish for the day off later', () => {
    const c = candidates({ ...r, wishes: [{ person: 'q', date: '2027-02-02' }] }, '2027-02-02', 'E')[0]!;
    expect(c).toMatchObject({ person: 'q', fit: 'maybe', wantsOff: true });
  });
});

describe('shortages', () => {
  it('names the day, the Sundays and the hours', () => {
    const r = roster('....... .......');
    r.shifts = [{ ...shift('D', '08:00', '17:00'), need: [2, 1, 1, 1, 1, 1, 1] }];
    expect(shortages(r).map((s) => s.kind)).toEqual(['hours', 'day', 'sunday', 'day']);
  });
  it('does not count a shift from Sunday at 23:00 as Sunday work', () => {
    const r = roster('....... .......');
    r.shifts = [{ ...shift('N', '23:00', '07:00', 30), need: [0, 0, 0, 0, 0, 0, 1] }];
    expect(shortages(r)).toEqual([]);
  });
});
