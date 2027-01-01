import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LIMITS, messagesFor, type Roster, checkRoster, demoRoster, emptyRoster, exportCsv, exportHtml, exportIcs, importGrid, locales, parseRoster, solve, validateRoster } from '../src/index.js';
import { roster } from './helpers.js';

describe('roster files', () => {
  it('reads what it writes', () => expect(parseRoster(JSON.stringify(demoRoster()))).toEqual(demoRoster()));
  it('explains what is wrong', () => {
    const r = demoRoster() as unknown as Record<string, unknown>;
    expect(validateRoster({ ...r, start: '2027-02-02' })).toEqual(['start must be a Monday.']);
    expect(validateRoster({ ...r, assignments: [{ person: 'nobody', date: '2027-02-30', shift: 'early' }] })).toHaveLength(2);
    expect(validateRoster({ ...r, assignments: [1, 2].map(() => ({ person: 'anna', date: '2027-02-01', shift: 'early' })) })).toHaveLength(1);
    const ids = { ...r, people: [{ id: '1', name: 'A', percent: 100, weeklyMax: 50 }], absences: [], wishes: [], assignments: [{ person: 1, date: '2027-02-01', shift: 'early', locked: 'false' }] };
    expect(validateRoster(ids)).toHaveLength(2);
    expect(validateRoster({ ...r, holidays: ['0027-01-01', '20277-01-01'] })).toHaveLength(2);
    expect(() => parseRoster('{')).toThrow('not valid JSON');
    expect(validateRoster({ ...r, shifts: [{ id: 'x', code: 'X', name: 'X', start: '8', end: '12:00', breakMinutes: 0, need: [1], color: 'red;' }], people: [], wishes: [], absences: [] })).toHaveLength(3);
  });
});

describe('tables', () => {
  it('reads dates, codes, times and absences', () => {
    const x = importGrid(emptyRoster('T', '2027-02-01'), 'Name;Mo 01.02.;Di 02.02.;Mi 03.02.;Do 04.02.\nAnna;7-16/45;14:00-23:00/45;Ferien;Ferien\n"Beat; B.";frei;07:00 - 16:00/45;???;\n');
    expect(x).toMatchObject({ people: 2, shifts: 2, assignments: 3, unknown: ['Beat; B., 2027-02-03: ???'] });
    expect(x.roster.absences).toEqual([{ person: 'anna', from: '2027-02-03', to: '2027-02-04', kind: 'vacation' }]);
    expect(validateRoster(x.roster)).toEqual([]);
  });
  it('finds the legal problem in a pasted table', () => {
    const x = importGrid(emptyRoster('T', '2027-02-01'), 'Name\t01.02.2027\t02.02.2027\nAnna\t14:00-23:00/60\t06:00-14:00/30');
    expect(checkRoster(x.roster).findings.filter((f) => f.level === 'error').map((f) => f.rule)).toEqual(['rest']);
  });
  it('keeps similar times apart, also after an export', () => {
    const x = importGrid(emptyRoster('T', '2027-02-01'), 'Dienstplan Februar\nName;01.02.;02.02.\nA;7:30-16:00;7-16\nB;07:00-17:00/60;07:00-17:00\nC;constructor;');
    const times = (r: typeof x.roster) => r.assignments.map((a) => { const s = r.shifts.find((y) => y.id === a.shift)!; return `${s.start}-${s.end}/${s.breakMinutes}`; });
    expect(times(x.roster)).toEqual(['07:30-16:00/0', '07:00-16:00/0', '07:00-17:00/60', '07:00-17:00/0']);
    expect(x.unknown).toEqual(['C, 2027-02-01: constructor']);
    expect(times(importGrid(x.roster, exportCsv(x.roster)).roster)).toEqual(times(x.roster));
  });
  it('picks the right year around New Year', () => {
    const x = importGrid(emptyRoster('T', '2026-12-28'), 'Name;31.12.;1.1.\nA;8-12;8-12');
    expect(x.roster.assignments.map((a) => a.date)).toEqual(['2026-12-31', '2027-01-01']);
  });
  it('refuses a table without dates', () => expect(() => importGrid(emptyRoster('T', '2027-02-01'), 'a;b\nc;d')).toThrow('No row with dates'));
  it('reads its own export', () => {
    const r = demoRoster();
    r.assignments = solve(r, { steps: 3000 }).assignments;
    const back = importGrid({ ...r, assignments: [] }, exportCsv(r)).roster;
    const sort = (a: typeof r.assignments) => a.map((x) => `${x.person} ${x.date} ${x.shift}`).sort();
    expect(sort(back.assignments)).toEqual(sort(r.assignments));
    expect(back.absences).toEqual(r.absences);
  });
});

describe('exports', () => {
  it('writes night shifts into the next day', () => {
    const ics = exportIcs(roster('N'), 'p', new Date('2027-01-01T00:00:00Z'));
    expect(ics).toContain('DTSTART:20270201T230000\r\nDTEND:20270202T070000');
    expect(Math.max(...ics.split('\r\n').map((l) => Buffer.byteLength(l)))).toBeLessThanOrEqual(75);
  });
  it('folds long lines by bytes', () => {
    const r = roster('D');
    r.name = '漢'.repeat(60) + '\r';
    for (const l of exportIcs(r, 'p').split('\r\n')) { expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75); expect(l).not.toContain('\r'); }
  });
  it('escapes names in pages and tables', () => {
    const r = roster('D', { name: '<img src=x>' });
    expect(exportHtml(r)).not.toContain('<img');
    r.people[0]!.name = '=1+1';
    expect(exportCsv(r)).toContain("'=1+1");
  });
});

it('has the same placeholders in every language', () => {
  const marks = (t: string) => (t.match(/\{[^}]+\}/g) ?? []).sort();
  for (const m of Object.values(locales)) for (const [k, t] of Object.entries(m.rules)) expect([k, marks(t)]).toEqual([k, marks(locales.en!.rules[k as keyof typeof m.rules])]);
});

it('reads French absence words and marks the printed page as Swiss French', () => {
  const x = importGrid(emptyRoster('x', '2027-02-01'), 'Nom;01.02.;02.02.;03.02.;04.02.;05.02.\nAnne;Vacances;Malade;maladie;accident;Congé');
  expect(x.unknown).toEqual([]);
  expect(x.roster.absences.map((a) => [a.kind, a.from, a.to])).toEqual([['vacation', '2027-02-01', '2027-02-01'], ['sick', '2027-02-02', '2027-02-04']]);
  expect(exportHtml(x.roster, 'fr')).toContain('<html lang="fr-CH">');
});

it('reads Italian absence words and marks the printed page as Swiss Italian', () => {
  const x = importGrid(emptyRoster('x', '2027-02-01'), 'Nome;01.02.;02.02.;03.02.;04.02.;05.02.;06.02.;07.02.\nAnna;Vacanze;Malattia;malato;infortunio;Assente;Libero;congedo');
  expect(x.unknown).toEqual([]);
  expect(x.roster.absences.map((a) => [a.kind, a.from, a.to])).toEqual([['vacation', '2027-02-01', '2027-02-01'], ['sick', '2027-02-02', '2027-02-04'], ['other', '2027-02-05', '2027-02-05']]);
  expect(exportHtml(x.roster, 'it')).toContain('<html lang="it-CH">');
});

describe('files that are too large', () => {
  const many = (n: number, x: object) => Array.from({ length: n }, (_, i) => ({ ...x, id: `x${i}` }));
  it('are refused, and the limit itself works', () => {
    const r = roster('D');
    const shifts = [...r.shifts, ...many(LIMITS.shifts - r.shifts.length, r.shifts[0]!)] as Roster['shifts'];
    expect(validateRoster({ ...r, shifts })).toEqual([]);
    expect(validateRoster({ ...r, shifts: [...shifts, { ...shifts[0]!, id: 'more' }] })).toEqual([`shifts has ${LIMITS.shifts + 1} entries, at most ${LIMITS.shifts} are possible.`]);
    expect(validateRoster({ ...r, people: many(40_000, r.people[0]!), assignments: [] })).toHaveLength(1);
  });
  it('are refused as tables, with a clear message', () => {
    const table = (n: number) => `;01.02.2027;02.02.2027\n${Array.from({ length: n }, (_, i) => `P${i};08:00-17:00;`).join('\n')}`;
    const empty = { ...roster(''), people: [], weeks: 1 };
    expect(importGrid(empty, table(LIMITS.people)).people).toBe(LIMITS.people);
    expect(() => importGrid(empty, table(LIMITS.people + 1), 'de')).toThrow('höchstens 300 Personen');
    const times = Array.from({ length: LIMITS.shifts + 1 }, (_, i) => `P${i};${String(i % 24).padStart(2, '0')}:${String(Math.floor(i / 24)).padStart(2, '0')}-12:59;`);
    expect(() => importGrid({ ...empty, shifts: [] }, `;01.02.2027;02.02.2027\n${times.join('\n')}`)).toThrow('200 shift types');
  });
});

describe('the command line', () => {
  it('prints no control characters from a file', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rotawerk-')), 't.csv');
    writeFileSync(file, 'x;01.02.2027;02.02.2027\nEve\u001b]0;bad\u0007;\u001b[31mred;');
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), 'import', file], { encoding: 'utf8' });
    rmSync(dirname(file), { recursive: true });
    expect(run.stderr).toContain('Not read');
    expect(run.stderr).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/);
  });
  it('knows only its own languages', () => expect(messagesFor('constructor')).toBe(messagesFor('en')));
});
