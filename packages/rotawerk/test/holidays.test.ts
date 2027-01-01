import { describe, expect, it } from 'vitest';
import { holidayAreas, holidaysIn } from '../src/index.js';

const has = (id: string, date: string) => holidaysIn(id, +date.slice(0, 4)).includes(date);

describe('public holidays by canton', () => {
  it('follows Easter', () => {
    // Easter: 5 April 2026, 28 March 2027, 16 April 2028, 1 April 2029, 21 April 2030, 24 April 2011, 23 March 2008.
    for (const monday of ['2026-04-06', '2027-03-29', '2028-04-17', '2029-04-02', '2030-04-22', '2011-04-25', '2008-03-24']) expect(has('ZH', monday), monday).toBe(true);
    expect(holidaysIn('ZH', 2027)).toEqual(['2027-01-01', '2027-03-26', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-17', '2027-08-01', '2027-12-25', '2027-12-26']);
    expect(has('LU', '2027-05-27')).toBe(true);
  });
  it('knows the days that only some cantons have', () => {
    expect(has('GL', '2026-04-09')).toBe(true); // 2 April is in the week before Easter
    expect(has('GL', '2027-04-01')).toBe(true);
    expect(has('VD', '2027-09-20')).toBe(true);
    expect(has('GE', '2026-09-10')).toBe(true);
    expect(has('GE', '2027-09-09')).toBe(true);
    expect(has('NE', '2027-03-01')).toBe(true);
    expect(has('ZH', '2027-01-02')).toBe(false);
  });
  it('leaves out 26 December where it depends on the weekday', () => {
    expect(has('AR', '2026-12-26')).toBe(false); // Christmas is on a Friday
    expect(has('AR', '2029-12-26')).toBe(true); // a Tuesday
    expect(has('NE', '2022-12-26')).toBe(true); // a Monday
    expect(has('NE', '2027-12-26')).toBe(false);
  });
  it('has the national day and at most eight more everywhere, as the law says', () => {
    expect(new Set(holidayAreas.map((a) => a.id)).size).toBe(holidayAreas.length);
    for (const a of holidayAreas) {
      for (let year = 2024; year < 2040; year++) {
        const list = holidaysIn(a.id, year);
        expect(list, a.id).toContain(`${year}-08-01`);
        expect(list.length, `${a.id} ${year}`).toBeLessThanOrEqual(9);
      }
    }
  });
  it('refuses an unknown area', () => expect(() => holidaysIn('XX', 2027)).toThrow('XX'));
});
