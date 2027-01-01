import { describe, expect, it } from 'vitest';
import { businesses, candidates, checkRoster, parseRoster, shortages, solve, type Business, type Person, type Roster } from '../src/index.js';
import { find, roster, rules, shift } from './helpers.js';

const at = (business: Business, weeks: string, settings: Partial<Roster['settings']> = {}, person: Partial<Person> = {}): Roster => {
  const r = roster(weeks, person);
  return { ...r, settings: { ...r.settings, nightPermit: false, sundayPermit: false, everySecondSunday: !businesses[business].freeSundays, business, ...settings } };
};
const withShift = (r: Roster, s: ReturnType<typeof shift>): Roster => ({ ...r, shifts: [...r.shifts.filter((x) => x.id !== s.id), s] });

describe('permits, ArGV 2 Art. 4', () => {
  it.each(['hospital', 'home', 'spitex', 'hospitality'] as const)('%s needs none', (b) => {
    const r = at(b, '......N');
    expect(rules(r)).not.toContain('night-permit');
    expect(rules(r)).not.toContain('sunday-permit');
  });
  it('shops need one for nights, but not for Sundays', () => {
    for (const b of ['bakeryShop', 'kiosk', 'flowers'] as const) {
      const found = rules(at(b, '....N.D'));
      expect(found, b).toContain('night-permit');
      expect(found, b).not.toContain('sunday-permit');
    }
    for (const b of ['bakery', 'motorwayShop'] as const) expect(rules(at(b, '....N.D')), b).not.toContain('night-permit');
  });
  it('other businesses do', () => expect(rules(at('other', '....N.D'))).toEqual(expect.arrayContaining(['night-permit', 'sunday-permit'])));
  it('lets the planner and the list of substitutes use those shifts', () => {
    const r = withShift(at('spitex', '.......'), { ...shift('N', '22:00', '07:00'), need: [1, 0, 0, 0, 0, 0, 0] });
    expect(solve(r, { steps: 2000 }).open).toBe(0);
    expect(candidates(r, '2027-02-01', 'N')[0]!.fit).toBe('yes');
    expect(solve({ ...r, settings: { ...r.settings, business: 'other' } }, { steps: 2000 }).open).toBe(1);
  });
});

describe('seven days in a row, ArGV 2 Art. 7', () => {
  it('is fine with 83 free hours after it, and the long week counts on average', () => {
    const r = at('home', 'DDDDDDD ...DD..');
    expect(checkRoster(r).errors).toBe(0);
    expect(rules(r)).not.toContain('half-day');
    expect(rules(at('spitex', 'DDDDDDD ...DD..'))).toEqual(expect.arrayContaining(['days-in-row', 'week-hours']));
  });
  // D ends at 17:00 on Sunday. 83 hours later it is Thursday 04:00.
  it('reports less than 83 hours', () => {
    expect(find(at('hospitality', 'DDDDDDD ..DDD..'), 'seven-days-rest')).toMatchObject([{ date: '2027-02-07', a: 63 * 60, source: 'ArGV 2 Art. 7' }]);
    const edge = (start: string) => withShift(at('home', 'DDDDDDD ...A...'), shift('A', start, '12:00', 60));
    expect(find(edge('04:00'), 'seven-days-rest')).toHaveLength(0);
    expect(find(edge('03:59'), 'seven-days-rest')).toHaveLength(1);
  });
  it('allows at most 9 hours per day, 7 days, and adults only', () => {
    expect(rules(at('home', 'DDDXDDD .......'))).toContain('days-in-row');
    expect(rules(at('home', 'DDDDDDD D...D..'))).toContain('days-in-row');
    expect(rules(at('home', 'DDDDDDD .......', {}, { birthDate: '2010-01-01' }))).toContain('days-in-row');
  });
  it('allows longer nights in the run where they have their own rule', () => {
    const r = (b: Business) => withShift(at(b, 'SSSSSSS .......'), shift('S', '20:00', '08:00', 120));
    expect(rules(r('home'))).not.toContain('days-in-row');
    expect(rules(r('hospitality'))).toContain('days-in-row');
  });
  it('still wants the weekly maximum on average over two weeks', () => {
    const nine = withShift(at('home', 'SSSSSSS ...SSS. .......'), shift('S', '08:00', '18:00', 60)); // 63 + 27 hours
    expect(rules(nine)).not.toContain('week-hours');
    expect(rules({ ...nine, people: [{ ...nine.people[0]!, weeklyMax: 45 }] })).not.toContain('week-hours');
    const more = withShift(at('home', 'SSSS... SSSSSSS ...SSSS', {}, { weeklyMax: 45 }), shift('S', '08:00', '18:00', 60)); // 36, 63 and 36 hours
    expect(find(more, 'week-hours')).toMatchObject([{ date: '2027-02-08' }]);
  });
  it('works across two weeks', () => expect(checkRoster(at('home', '...DDDD DDD...D .......')).errors).toBe(0));
});

describe('daily rest of 9 hours, ArGV 2 Art. 9', () => {
  const s = [shift('M', '13:00', '21:30', 30), shift('E', '06:30', '14:00', 30), shift('D', '08:00', '16:00')];
  const two = (b: Business, weeks: string, person: Partial<Person> = {}) => ({ ...at(b, weeks, {}, person), shifts: s });
  it('is fine more than once a week if the average is 12 hours', () => {
    expect(rules(two('home', 'MEME... DDDDD..'))).toEqual([]);
    expect(rules(two('hospitality', 'MEME... DDDDD..'))).toContain('rest-twice');
  });
  it('is not fine if the average is lower', () => expect(rules(withShift(two('home', 'PPP....'), shift('P', '06:30', '21:30', 360)))).toEqual(expect.arrayContaining(['rest-average', 'rest-twice'])));
  it('leaves the one rest of 8 hours', () => {
    const r = withShift(two('hospital', 'MSME... DDDDD..'), shift('S', '06:00', '11:00', 0)); // 8:30 and 9:00
    expect(rules(r)).toEqual(['rest-short']);
  });
  it('is not for people under 18', () => expect(rules(two('home', 'ME..... DDDDD..', { birthDate: '2010-01-01' }))).toContain('youth-rest'));
});

describe('long days and nights, ArGV 2 Art. 5 and 10', () => {
  const only = (b: Business, s: ReturnType<typeof shift>, weeks = 'S......') => withShift(at(b, weeks), s);
  it('allows a span of 17 hours in hospitals', () => {
    expect(rules(only('hospital', shift('S', '06:00', '23:00', 480)))).not.toContain('shift-span');
    expect(rules(only('home', shift('S', '06:00', '23:00', 480)))).toContain('shift-span');
    expect(rules(only('hospital', shift('S', '06:00', '23:15', 495)))).toContain('shift-span');
  });
  it('wants 12 hours of rest on average in such a week', () => {
    const s = shift('S', '07:00', '22:00', 420);
    expect(find(only('hospital', s, 'SS.....'), 'span-average')).toMatchObject([{ a: 540 }]);
    expect(find(only('hospital', s, 'S.M....'), 'span-average')).toHaveLength(0);
  });
  it('allows nights within 12 hours with a warning and 12 hours of rest', () => {
    const n = shift('S', '20:00', '08:00', 120);
    for (const b of ['hospital', 'home'] as const) expect(find(only(b, n), 'night-long')).toMatchObject([{ level: 'warn', a: 600, b: 720 }]);
    expect(rules(only('hospitality', n))).toContain('night-length');
    expect(rules(only('home', shift('S', '20:00', '08:15', 120)))).toContain('night-length');
    expect(rules(only('home', n, 'SS.....'))).not.toContain('night-long-rest');
    expect(find(only('home', n, 'SM.....'), 'night-long-rest')).toMatchObject([{ a: 300 }]);
  });
});

describe('free Sundays, ArGV 2 Art. 12', () => {
  it('allows Sundays in a row with 47 free hours in the week or the next', () => {
    expect(checkRoster(at('home', '..DDDDD ..DDDDD .......')).errors).toBe(0);
    expect(rules(at('home', '..DDDDD ..DDDDD .......', { everySecondSunday: true }))).toContain('sunday-second');
  });
  it('reports a week without them', () => {
    // The longest rest in both weeks is one free day.
    const f = find(at('home', 'DDD.DDD DD.DDD. DDD.DDD'), 'sunday-weekly-rest');
    expect(f).toMatchObject([{ date: '2027-02-07', a: 39 * 60 }]);
    expect(find(at('hospitality', 'DDD.DDD DD.DDD. DDD.DDD'), 'sunday-weekly-rest')).toHaveLength(0);
  });
  it('counts the free Sundays of the calendar year', () => {
    const r = at('home', '.......');
    const sundays = (n: number) => Array.from({ length: n }, (_, i) => ({ person: 'p', date: new Date(Date.UTC(2027, 0, 3 + 7 * i)).toISOString().slice(0, 10), shift: 'D' }));
    // 2027 has 52 Sundays.
    expect(find({ ...r, assignments: sundays(40) }, 'sundays-year')).toHaveLength(0);
    expect(find({ ...r, assignments: sundays(41) }, 'sundays-year')).toMatchObject([{ a: 11, b: 12, level: 'warn' }]);
    expect(find({ ...r, assignments: sundays(41), settings: { ...r.settings, business: 'hospitality' } }, 'sundays-year')).toHaveLength(0);
  });
  it('has different numbers for kiosks and flower shops', () => {
    const r = at('kiosk', '.......');
    const sundays = (n: number) => Array.from({ length: n }, (_, i) => ({ person: 'p', date: new Date(Date.UTC(2027, 0, 3 + 7 * i)).toISOString().slice(0, 10), shift: 'D' }));
    expect(find({ ...r, assignments: sundays(26) }, 'sundays-year')).toHaveLength(0);
    expect(find({ ...r, assignments: sundays(27) }, 'sundays-year')).toMatchObject([{ a: 25, b: 26 }]);
    expect(rules(at('flowers', '..DDDDD ..DDDDD .......'))).toContain('sunday-second');
    expect(rules(at('bakery', '..DDDDD ..DDDDD .......'))).not.toContain('sunday-second');
  });
  it('does not call every Sunday a shortage', () => {
    const r = withShift(at('hospitality', '....... .......'), { ...shift('D', '08:00', '17:00'), need: [0, 0, 0, 0, 0, 0, 1] });
    expect(shortages(r)).toEqual([]);
  });
});

describe('restaurants, ArGV 2 Art. 11, 13 and 14', () => {
  it('may move the Sunday', () => {
    const late = (sundayStart?: string, b: Business = 'hospitality') => rules(withShift(at(b, '.....S.', sundayStart ? { sundayStart } : {}), shift('S', '17:00', '01:00')));
    expect(late()).toContain('sunday-time-off');
    expect(late('01:00')).toEqual([]);
    expect(late('01:00', 'bakery')).toEqual([]);
    expect(late('01:00', 'bakeryShop')).toContain('sunday-time-off');
    expect(late('01:00', 'home')).toContain('sunday-time-off');
  });
  it('counts work after midnight on Monday when the Sunday starts later', () => {
    const r = (weeks: string) => withShift(at('hospitality', weeks, { sundayStart: '02:00' }), shift('S', '00:30', '08:30'));
    expect(find(r('....... S......'), 'sunday-time-off')).toMatchObject([{ date: '2027-02-07', a: 90 }]);
  });
  it('gives replacement days for holidays within the year', () => {
    const r = { ...at('hospitality', '....... DD.DD.D .......'), holidays: ['2027-02-10'] };
    const busy = { ...r, assignments: [...'DDDDDD. DDDDDD. DDDDDD.'.replaceAll(' ', '')].flatMap((c, i) => (c === '.' ? [] : [{ person: 'p', date: new Date(Date.UTC(2027, 1, 1 + i)).toISOString().slice(0, 10), shift: c }])) };
    expect(find(busy, 'holiday-replacement-year')).toMatchObject([{ level: 'info', date: '2027-02-10' }]);
    expect(rules({ ...busy, settings: { ...busy.settings, business: 'home' } })).toContain('sunday-replacement');
  });
  it('accepts a free half-day from 14:30', () => {
    const r = (b: Business) => rules(withShift(at(b, 'SSSSSS.'), shift('S', '08:00', '14:30', 60)));
    expect(r('hospitality')).not.toContain('half-day');
    expect(r('home')).toContain('half-day');
  });
});

describe('problems across the border of the period', () => {
  /** The same entries, with the period moved by some weeks. */
  const moved = (r: Roster, from: number, weeks: number): Roster => ({ ...r, start: new Date(Date.UTC(2027, 1, 1 + 7 * from)).toISOString().slice(0, 10), weeks });
  it('shows hours that the next week no longer evens out', () => {
    const r = withShift(at('home', 'SSSSS.. SSSSSSS ...SSSS', {}, { weeklyMax: 45 }), shift('S', '08:00', '18:00', 60));
    for (const x of [moved(r, 0, 2), moved(r, 2, 1)]) expect(find(x, 'week-hours')).toHaveLength(1);
  });
  it('shows a Sunday whose long rest is gone', () => {
    const r = at('home', 'DDD.DDD DD.DDD. DD.....');
    for (const x of [moved(r, 0, 2), moved(r, 2, 1)]) expect(find(x, 'sunday-weekly-rest')).toHaveLength(1);
  });
  it('shows a short rest that the next week no longer evens out', () => {
    const r = { ...at('home', '....... ME..... PPP....'), shifts: [shift('M', '13:00', '21:30', 30), shift('E', '06:30', '14:00', 30), shift('P', '06:30', '21:30', 360)] };
    for (const x of [moved(r, 1, 1), moved(r, 2, 1)]) expect(find(x, 'rest-average').length).toBeGreaterThan(0);
  });
});

describe('cases from a review', () => {
  it('gives a free day to the Sunday before the holiday', () => {
    const r = { ...at('hospitality', 'EEA.E.A .EEE.ED AAA.EAA'), holidays: ['2027-02-10'] };
    const x = { ...r, shifts: [shift('E', '07:00', '16:00'), shift('A', '14:00', '23:00'), shift('D', '08:00', '17:00')] };
    expect(rules(x)).not.toContain('sunday-replacement');
    expect(rules(x)).toContain('holiday-replacement-year');
  });
  it('keeps the normal Sundays and holidays for people under 18', () => {
    const young = { birthDate: '2010-01-01', youthException: true };
    expect(find(at('home', '..DDDDD ..DDDDD ..DDDDD', {}, young), 'sunday-second')).toHaveLength(2);
    expect(rules({ ...at('hospitality', 'DDDDDD. DDDDDD. DDDDDD.', {}, young), holidays: ['2027-02-10'] })).toContain('sunday-replacement');
  });
  it('does not take a day for free on which a night shift ends', () => {
    const r = { ...at('hospital', 'N.L.D..'), shifts: [shift('N', '22:00', '07:00'), shift('L', '08:00', '23:00', 420), shift('D', '08:00', '17:00')] };
    expect(rules(r)).not.toContain('span-average');
  });
  it('allows 8 hours of rest next to a long day, as often as the average of 12 permits', () => {
    const r = { ...at('hospital', 'LELE...'), shifts: [shift('L', '06:00', '22:00', 480), shift('E', '06:00', '10:00', 0)] };
    expect(checkRoster(r).errors).toBe(0);
    expect(rules({ ...r, settings: { ...r.settings, business: 'home' } })).toContain('rest-twice');
  });
});

describe('the settings in a file', () => {
  const file = (settings: object) => () => parseRoster(JSON.stringify({ ...roster('D'), settings: { ...roster('D').settings, ...settings } }));
  it('may be missing', () => expect(file({})).not.toThrow());
  it('are checked', () => {
    expect(file({ business: 'home', sundayStart: '00:00' })).not.toThrow();
    expect(file({ business: 'zoo' })).toThrow('settings.business');
    expect(file({ business: 'toString' })).toThrow('settings.business');
    expect(file({ sundayStart: '12:00' })).toThrow('settings.sundayStart');
  });
});
