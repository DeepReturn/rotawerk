#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { candidates, checkRoster, demoRoster, emptyRoster, explain, explainShortage, exportCsv, exportHtml, exportIcs, importGrid, messagesFor, mondayOf, parseRoster, reportText, shortages, solve, toDay, toHours, toIso, type Roster } from './index.js';

const help = `Rotawerk: staff rosters that respect Swiss working hours

  rotawerk demo [-o file.json]                     write an example roster
  rotawerk import <table.csv> [--into r.json] -o file.json
                                                   read a roster from a spreadsheet
  rotawerk check <file.json>                       check rest times, hours, Sundays and staffing
  rotawerk plan <file.json> -o file.json           plan the period (--keep fills only what is open)
  rotawerk who <file.json> --date D --shift CODE   who can take a shift
  rotawerk export <file.json> -o file.html|.csv|.ics   (.ics needs --person NAME)

  --time SECONDS   planning time, default 20
  --seed N         another seed gives another plan
  --lang de|en|fr|it  language of messages, default en

check ends with exit code 1 if a legal rule is broken.`;

/** Names from a file must not be able to control the terminal. */
const clean = (text: string): string => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
const print = (text: string): void => console.log(clean(text));
const warn = (text: string): void => console.error(clean(text));
const fail = (text: string): never => { warn(text); process.exit(2); };

const main = () => {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' }, into: { type: 'string' }, date: { type: 'string' }, shift: { type: 'string' }, person: { type: 'string' },
      time: { type: 'string' }, seed: { type: 'string' }, lang: { type: 'string' }, keep: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, file] = positionals;
  if (!command || o.help) { print(help); return; }
  const lang = o.lang ?? 'en';
  const write = (text: string) => { if (o.out) { writeFileSync(o.out, text); warn(`Wrote ${o.out}`); } else process.stdout.write(text); };
  const json = (r: Roster) => write(JSON.stringify(r, null, 2) + '\n');
  const load = (path = file): Roster => parseRoster(readFileSync(path ?? fail('Name a roster file.'), 'utf8'));
  const number = (v: string | undefined, name: string, fallback: number) => {
    const n = v === undefined ? fallback : Number(v);
    return Number.isFinite(n) && n > 0 ? n : fail(`--${name} must be a positive number.`);
  };

  switch (command) {
    case 'demo': json(demoRoster()); return;
    case 'import': {
      const base = o.into ? load(o.into) : emptyRoster('Roster', toIso(mondayOf(Math.floor(Date.now() / 864e5))));
      const x = importGrid(base, readFileSync(file ?? fail('Name a table.'), 'utf8'));
      json(x.roster);
      warn(`${x.people} people, ${x.assignments} shifts, ${x.shifts} new shift types.`);
      if (x.unknown.length) warn(`Not read:\n  ${x.unknown.join('\n  ')}`);
      return;
    }
    case 'check': {
      const r = load();
      const k = checkRoster(r);
      if (k.findings.length) print(reportText(r, lang));
      print(`${k.errors} errors, ${k.warnings} warnings.`);
      if (k.errors) process.exitCode = 1;
      return;
    }
    case 'plan': {
      const r = load();
      for (const s of shortages(r)) warn(`${s.date ? `${s.date}: ` : ''}${explainShortage(s, lang)}`);
      const x = solve(r, { timeMs: number(o.time, 'time', 20) * 1000, seed: number(o.seed, 'seed', 1), keep: o.keep });
      json({ ...r, assignments: x.assignments });
      if (!r.shifts.some((s) => s.need.some(Boolean)) && !r.needs.some((n) => n.count)) { warn('No shift says how many people it needs, so nothing was planned.'); return; }
      warn(x.open ? `${x.open} places stay open. "rotawerk who" shows why.` : 'Every place is filled.');
      return;
    }
    case 'who': {
      const r = load();
      if (!o.date || Number.isNaN(toDay(o.date))) return fail('--date must look like 2027-02-01.');
      const s = r.shifts.find((x) => x.code === o.shift || x.id === o.shift) ?? fail('--shift must be the code of a shift.');
      for (const c of candidates(r, o.date, s.id)) {
        const why = [...c.findings.map((f) => explain(f, lang)), ...(c.current ? [`${messagesFor(lang).page.now} ${r.shifts.find((x) => x.id === c.current)!.name}`] : []), ...(c.wantsOff ? [messagesFor(lang).page.wantsOff] : [])];
        print(`${c.fit.padEnd(5)} ${r.people.find((p) => p.id === c.person)!.name}  ${c.overMinutes > 0 ? '+' : ''}${toHours(c.overMinutes)} h${why.length ? `  ${why.join('; ')}` : ''}`);
      }
      return;
    }
    case 'export': {
      const r = load();
      const kind = o.out?.split('.').pop();
      if (kind === 'html') write(exportHtml(r, lang));
      else if (kind === 'csv') write(exportCsv(r, lang));
      else if (kind === 'ics') write(exportIcs(r, (r.people.find((p) => p.name === o.person || p.id === o.person) ?? fail('--person must be a name from the roster.')).id));
      else fail('-o must end in .html, .csv or .ics.');
      return;
    }
    default: fail(help);
  }
};
try { main(); } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
