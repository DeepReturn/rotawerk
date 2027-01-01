import { describe, expect, it } from 'vitest';
import { checkRoster, type Roster } from '../src/index.js';
import { find, roster, rules, shift } from './helpers.js';

const one = (s: ReturnType<typeof shift>, settings: Partial<Roster['settings']> = {}) => {
  const r = roster('');
  return { ...r, weeks: 1, shifts: [{ ...s, need: [1, 0, 0, 0, 0, 0, 0] }], settings: { ...r.settings, ...settings } };
};

describe('a normal week', () => {
  it('has no findings', () => expect(rules(roster('DDDDD.. DDDDD..'))).toEqual([]));
});

describe('breaks, ArG Art. 15', () => {
  it.each([
    ['5:30 of work', shift('S', '08:00', '13:30', 0), false],
    ['5:31 of work', shift('S', '08:00', '13:31', 0), true],
    ['7:00 with 15 min', shift('S', '08:00', '15:15', 15), false],
    ['7:01 with 15 min', shift('S', '08:00', '15:16', 15), true],
    ['9:00 with 30 min', shift('S', '08:00', '17:30', 30), false],
    ['9:01 with 30 min', shift('S', '08:00', '17:31', 30), true],
    ['10:00 with 60 min', shift('S', '08:00', '19:00', 60), false],
  ])('%s', (_, s, broken) => expect(find(one(s), 'shift-break').length).toBe(broken ? 1 : 0));
});

describe('length of the working day', () => {
  it('allows 14 hours with breaks', () => expect(rules(one(shift('S', '08:00', '22:00', 300)))).not.toContain('shift-span'));
  it('reports more', () => expect(rules(one(shift('S', '08:00', '22:01', 300)))).toContain('shift-span'));
});

describe('night work, ArG Art. 16 to 17a', () => {
  it('needs a permit outside 6 to 23', () => {
    expect(rules(one(shift('S', '14:00', '23:00'), { nightPermit: false }))).not.toContain('night-permit');
    expect(rules(one(shift('S', '14:00', '23:15'), { nightPermit: false }))).toContain('night-permit');
    expect(rules(one(shift('S', '05:30', '14:00'), { nightPermit: false }))).toContain('night-permit');
  });
  it('follows a shifted start of the day', () => {
    expect(rules(one(shift('S', '05:30', '14:00'), { nightPermit: false, dayStart: '05:00' }))).not.toContain('night-permit');
    expect(rules(one(shift('S', '14:00', '22:30'), { nightPermit: false, dayStart: '05:00' }))).toContain('night-permit');
  });
  it('allows 9 hours within 10', () => {
    expect(rules(one(shift('S', '21:00', '07:00', 60)))).not.toContain('night-length');
    expect(rules(one(shift('S', '21:00', '07:00', 30)))).toContain('night-length');
    expect(rules(one(shift('S', '21:00', '07:30', 120)))).toContain('night-length');
  });
});

describe('daily rest, ArG Art. 15a', () => {
  it('accepts 11 hours', () => expect(rules({ ...roster('EX'), shifts: [shift('E', '10:00', '20:00'), shift('X', '07:00', '12:00')] })).toEqual([]));
  it('allows one shorter rest of 8 hours a week with a warning', () => {
    // M ends at 21:30, E starts at 06:00: 8:30 hours
    const f = find(roster('MED.... DDDDD..'), 'rest-short');
    expect(f).toMatchObject([{ level: 'warn', date: '2027-02-02', a: 510 }]);
    expect(checkRoster(roster('MED.... DDDDD..')).errors).toBe(0);
  });
  it('reports less than 8 hours', () => expect(find(roster('LE'), 'rest')).toMatchObject([{ date: '2027-02-02', a: 420 }]));
  it('reports the second short rest in a week, but not in the next week', () => {
    expect(find(roster('MEME...'), 'rest-twice')).toHaveLength(1);
    expect(find(roster('ME..... ME.....'), 'rest-twice')).toHaveLength(0);
  });
  it('reports a short rest that is not balanced out over two weeks', () => expect(find(roster('ME'), 'rest-average')).toHaveLength(1));
  it('reports overlapping shifts', () => expect(rules(roster('NE'))).toContain('overlap'));
  it('sees the shift before the period', () => {
    const r = roster('E');
    r.assignments.push({ person: 'p', date: '2027-01-31', shift: 'L' });
    expect(find(r, 'rest')).toMatchObject([{ date: '2027-02-01' }]);
  });
  it('sees the shift after the period', () => {
    const r = roster('......L');
    r.assignments.push({ person: 'p', date: '2027-02-08', shift: 'E' });
    expect(find(r, 'rest')).toMatchObject([{ date: '2027-02-07' }]);
  });
});

describe('weekly hours, ArG Art. 9', () => {
  it('uses 50 or 45 hours', () => {
    const r = roster('XXXXX..'); // 5 x 9:30 = 47:30
    expect(rules(r)).not.toContain('week-hours');
    expect(find({ ...r, people: [{ ...r.people[0]!, weeklyMax: 45 }] }, 'week-hours')).toMatchObject([{ a: 2850, b: 2700 }]);
  });
  it('splits a night shift at midnight between Sunday and Monday', () => {
    // Six nights from Sunday to Friday: one hour belongs to the week before, without the break
    const r = { ...roster('......N NNNNN..'), people: [{ id: 'p', name: 'Pat', percent: 100, weeklyMax: 45 as const }] };
    expect(find(r, 'week-hours')).toHaveLength(0);
    const long = { ...r, shifts: [shift('N', '21:00', '07:00', 30)] }; // 7 h from Sunday night, 5 x 9:30
    expect(find(long, 'week-hours')).toMatchObject([{ date: '2027-02-08', a: 390 + 5 * 570 }]);
  });
});

describe('days in a row, ArGV 1 Art. 21', () => {
  it('allows six', () => expect(rules(roster('.DDDDDD .......'))).not.toContain('days-in-row'));
  it('reports seven', () => expect(find(roster('.DDDDDD D......'), 'days-in-row')).toMatchObject([{ a: 7, date: '2027-02-08' }]));
  it('counts days from the period before', () => {
    const r = roster('DD.....');
    for (const d of [27, 28, 29, 30, 31]) r.assignments.push({ person: 'p', date: `2027-01-${d}`, shift: 'D' });
    expect(find(r, 'days-in-row')).toMatchObject([{ a: 7 }]);
  });
});

describe('Sundays, ArG Art. 20', () => {
  it('wants 35 hours around a free Sunday', () => {
    // Saturday until 23:00 and Monday 08:00 is 33 hours
    expect(find(roster('.....L. D......'), 'sunday-rest')).toMatchObject([{ date: '2027-02-07', a: 1980 }]);
    expect(rules(roster('.....D. D......'))).not.toContain('sunday-rest');
  });
  it('wants one free Sunday in two weeks, unless switched off', () => {
    const r = roster('.....DD ..DD..D');
    expect(find(r, 'sunday-second')).toMatchObject([{ date: '2027-02-14' }]);
    expect(rules({ ...r, settings: { ...r.settings, everySecondSunday: false } })).not.toContain('sunday-second');
  });
  it('counts a Saturday night shift as Sunday work', () => expect(find(roster('.....N. .....N.'), 'sunday-second')).toHaveLength(1));
  it('does not count a shift that starts on Sunday at 23:00', () => expect(rules(roster('......N .......'))).not.toContain('sunday-replacement-open'));
  it('accepts a free weekday in the week before or after', () => expect(rules(roster('....... DD.DDDD DDDDD.. .......'))).not.toContain('sunday-replacement'));
  it('reports a missing replacement day', () => expect(find(roster('....... DDDDDDD DDDDDD. .......'), 'sunday-replacement')).toMatchObject([{ level: 'error', date: '2027-02-14' }]));
  it('does not use one free day for two Sundays', () => {
    const r = roster('....... DDDDDDD DD.DDDD DDDDDD. .......');
    expect(find(r, 'sunday-replacement')).toMatchObject([{ date: '2027-02-21' }]);
  });
  it('gives time off for up to five hours', () => expect(find(roster('......A'), 'sunday-time-off')).toMatchObject([{ level: 'info', a: 240 }]));
  it('treats a public holiday as a Sunday', () => {
    const r = roster('..D....');
    expect(rules(r)).toEqual([]);
    expect(rules({ ...r, holidays: ['2027-02-03'], settings: { ...r.settings, sundayPermit: false } })).toContain('sunday-permit');
  });
});

/** The period is the part marked with [ ]; the weeks around it are planned too. */
const part = (weeks: string): Roster => {
  const before = weeks.indexOf('[') < 0 ? 0 : weeks.slice(0, weeks.indexOf('[')).replaceAll(' ', '').length;
  const inside = weeks.slice(weeks.indexOf('[') + 1, weeks.indexOf(']')).replaceAll(' ', '').length;
  const r = roster(weeks.replace(/[[\]]/g, ''));
  return { ...r, start: new Date(Date.UTC(2027, 1, 1 + before)).toISOString().slice(0, 10), weeks: inside / 7 };
};
describe('problems across the border of the period', () => {
  it('shows too little rest around the Sunday before', () => expect(find(part('DDDD.L. [D......]'), 'sunday-rest')).toMatchObject([{ date: '2027-02-08', a: 1980 }]));
  it('shows a missing replacement day for the Sunday before', () => expect(find(part('DDDDD.. DDL.EDD [DL.EDD.]'), 'sunday-replacement')).toHaveLength(1));
  it('shows a long run on both sides', () => {
    expect(find(part('[.DDDDDD] DDDDDD.'), 'days-in-row')).toMatchObject([{ a: 12, date: '2027-02-07' }]);
    expect(find(part('.DDDDDD [DDDDDD.]'), 'days-in-row')).toMatchObject([{ a: 12, date: '2027-02-13' }]);
  });
  it('shows the second Sunday in the week after', () => expect(find(part('[DDDD..D] DD.DD.D'), 'sunday-second')).toHaveLength(1));
  it('keeps the note about a replacement day if something is planned much later', () => {
    const r = part('DDDD... [DDL.EDD]');
    expect(find(r, 'sunday-replacement-open')).toHaveLength(1);
    r.assignments.push({ person: 'p', date: '2027-09-01', shift: 'D' });
    expect(find(r, 'sunday-replacement-open')).toHaveLength(1);
  });
});

describe('half-day, ArG Art. 21', () => {
  it('does not count the replacement day for a worked Sunday', () => expect(find(roster('DD.DDDD'), 'half-day')).toHaveLength(1));
  it('warns about six full days', () => expect(find(roster('DDDDDD.'), 'half-day')).toHaveLength(1));
  it('accepts a free afternoon', () => expect(find(roster('DDDDDA.'), 'half-day')).toHaveLength(0));
  it('accepts a free morning', () => expect(find(roster('DDDDDL.'), 'half-day')).toHaveLength(0));
});

describe('people under 18', () => {
  const young = { birthDate: '2009-08-15' }; // 17
  it('need 12 hours of rest', () => {
    const r = { ...roster('MD', young), shifts: [shift('M', '12:00', '20:30', 30), shift('D', '08:00', '17:00')] };
    expect(find(r, 'youth-rest')).toMatchObject([{ a: 690 }]);
    expect(rules({ ...r, people: [{ ...r.people[0]!, birthDate: '2009-02-02' }] })).toEqual([]);
  });
  it('work until 22:00, or 20:00 before 16', () => {
    expect(rules(roster('M', young))).not.toContain('youth-evening');
    expect(rules(roster('L', young))).toContain('youth-evening');
    expect(rules(roster('M', { birthDate: '2011-08-15' }))).toContain('youth-evening');
  });
  it('work 9 hours within 12', () => {
    expect(rules(roster('X', young))).toContain('youth-hours');
    expect(rules({ ...roster('T', young), shifts: [shift('T', '07:00', '19:15', 200)] })).toContain('youth-span');
  });
  it('have Sundays off without an exception', () => {
    expect(rules(roster('......D', young))).toContain('youth-sunday');
    expect(rules(roster('......D', { ...young, youthException: true }))).not.toContain('youth-sunday');
  });
  it('are 15 or older', () => expect(rules(roster('D', { birthDate: '2012-08-15' }))).toContain('youth-age'));
});

describe('planning rules', () => {
  it('reports absences, wrong shifts and fixed days off', () => {
    const r = roster('DDD', { shifts: ['E'], weekdaysOff: [1] });
    r.absences = [{ person: 'p', from: '2027-02-03', to: '2027-02-05', kind: 'sick' }];
    expect(find(r, 'shift-not-allowed')).toHaveLength(3);
    expect(find(r, 'weekday-off')).toMatchObject([{ date: '2027-02-02' }]);
    expect(find(r, 'absent')).toMatchObject([{ date: '2027-02-03', level: 'error' }]);
  });
  it('warns about a sixth day with the L-GAV', () => {
    const r = roster('DDDDDA.');
    expect(rules(r)).toEqual([]);
    expect(rules({ ...r, settings: { ...r.settings, twoRestDays: true } })).toEqual(['two-rest-days']);
  });
  it('counts open and extra places', () => {
    const r = roster('D');
    r.shifts = r.shifts.map((s) => (s.id === 'E' ? { ...s, need: [2, 0, 0, 0, 0, 0, 0] } : s));
    r.needs = [{ date: '2027-02-02', shift: 'E', count: 1 }];
    expect(checkRoster(r).open).toEqual([{ date: '2027-02-01', shift: 'E', missing: 2 }, { date: '2027-02-02', shift: 'E', missing: 1 }]);
    expect(find(r, 'overstaffed')).toHaveLength(1);
  });
});
