import { toDay, toIso } from './dates.js';
import { emptyRoster, type Person, type Roster } from './model.js';

/** A made-up care home with 14 people. start must be a Monday. */
export const demoRoster = (start = '2027-02-01'): Roster => {
  const day = (n: number) => toIso(toDay(start) + n);
  const r = emptyRoster('Haus Lindenhof', start, 4);
  r.settings = { ...r.settings, nightPermit: true, sundayPermit: true, business: 'home' };
  r.shifts = [
    { id: 'early', code: 'F', name: 'Frühdienst', start: '07:00', end: '16:00', breakMinutes: 45, need: [3, 3, 3, 3, 3, 2, 2], color: '#b86a00' },
    { id: 'late', code: 'S', name: 'Spätdienst', start: '14:00', end: '23:00', breakMinutes: 45, need: [2, 2, 2, 2, 2, 2, 2], color: '#2f6fb3' },
    { id: 'night', code: 'N', name: 'Nachtdienst', start: '22:45', end: '07:15', breakMinutes: 30, need: [1, 1, 1, 1, 1, 1, 1], color: '#5b4a9c' },
    { id: 'office', code: 'B', name: 'Büro', start: '08:00', end: '17:00', breakMinutes: 60, need: [1, 1, 1, 1, 1, 0, 0], color: '#4f7a5a' },
  ];
  const person = (id: string, name: string, percent: number, more: Partial<Person> = {}): Person => ({ id, name, percent, weeklyMax: 50, shifts: ['early', 'late', 'night'], ...more });
  r.people = [
    person('anna', 'Anna Meier', 100, { shifts: ['early', 'office'] }),
    person('beat', 'Beat Huber', 100),
    person('chiara', 'Chiara Rossi', 80),
    person('daniel', 'Daniel Frei', 80),
    person('elif', 'Elif Yilmaz', 100),
    person('fabio', 'Fabio Bianchi', 60),
    person('gabi', 'Gabi Steiner', 60, { shifts: ['early', 'late'], weekdaysOff: [2] }),
    person('hannes', 'Hannes Graf', 90),
    person('irina', 'Irina Petrović', 50, { shifts: ['night'] }),
    person('jonas', 'Jonas Keller', 70),
    person('karin', 'Karin Brunner', 50, { shifts: ['early', 'late'], weekdaysOff: [0, 1] }),
    person('luana', 'Luana Costa', 80),
    person('marco', 'Marco Schmid', 60, { shifts: ['early', 'office'] }),
    person('nina', 'Nina Baumann', 80, { shifts: ['early'], birthDate: toIso(toDay(start) - 6390) }),
  ];
  r.absences = [
    { person: 'daniel', from: day(7), to: day(13), kind: 'vacation' },
    { person: 'luana', from: day(21), to: day(25), kind: 'vacation' },
  ];
  r.wishes = [
    { person: 'beat', date: day(12) }, { person: 'beat', date: day(13) }, { person: 'elif', date: day(4) },
    { person: 'hannes', date: day(19) }, { person: 'fabio', date: day(2), shift: 'late' },
  ];
  return r;
};
