# Rotawerk

**Staff rosters that respect Swiss working hours, planned on your own computer. Free and open source.**

![A four-week roster in Rotawerk, with one broken rule marked in red](docs/roster.png)

Rotawerk is an open source alternative to roster programs such as Planik, for care homes, daycare centres, restaurants and shops in Switzerland. It runs in the browser without an account or a server, and staff data never leaves the computer.

- **Checks the Labour Act.** Rest times, weekly hours, breaks, night shifts, Sundays, replacement rest days and the stricter rules for people under 18. Every finding names its article.
- **Checks the roster you already have.** Copy it from Excel, paste it, and see what is wrong.
- **Plans the whole period.** It fills the open shifts without breaking a rule, stays within contract hours and shares nights and Sundays fairly. What can't be filled stays open.
- **Finds cover for sick calls.** Everyone is listed, best choice first, with the reason if somebody can't take the shift.
- **Gives it back.** A page to print, a table for Excel, calendars (.ics) and an open JSON format.
- **German, French and English.** Another language is one file per package.

> **Status: 0.1, a first version.** No business has planned with it yet. It is a helper, not legal advice, and it doesn't know the special rules for some types of business. See [what it doesn't check](#what-it-doesnt-check).

## Try it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/DeepReturn/rotawerk
cd rotawerk
npm install
npm run dev
```

Open the example and press **Plan roster**.

`npm run build` also writes `apps/web/dist/rotawerk.html`. That one file is the whole app. It works offline with a double click.

## What it checks

| Rule | Source |
| --- | --- |
| Breaks of 15, 30 or 60 minutes for more than 5½, 7 or 9 hours of work | ArG Art. 15 |
| The working day spans at most 14 hours | ArG Art. 10 |
| At most 45 or 50 hours per week | ArG Art. 9 |
| 11 hours of daily rest, once a week 8 if the average over two weeks is 11 | ArG Art. 15a |
| At most 6 days in a row, and 35 hours in one piece around the free Sunday | ArGV 1 Art. 21 |
| Night work: permit, and at most 9 hours within 10 | ArG Art. 16, 17, 17a |
| Sundays and public holidays: permit, one free Sunday in two weeks, replacement rest day | ArG Art. 18 to 20, ArGV 1 Art. 21 |
| A free half-day in weeks with six working days | ArG Art. 21, ArGV 1 Art. 20 |
| Under 18: 12 hours of rest, 9 hours of work within 12, no late evenings, nights or Sundays | ArG Art. 31, ArGV 5 Art. 16 |
| Two rest days per week, if you turn it on | L-GAV Art. 16 |

ArG is the [Labour Act](https://www.fedlex.admin.ch/eli/cc/1966/57_57_57/de), ArGV are its ordinances ([1](https://www.fedlex.admin.ch/eli/cc/2000/243/de), [2](https://www.fedlex.admin.ch/eli/cc/2000/244/de), [5](https://www.fedlex.admin.ch/eli/cc/2007/692/de)), and the L-GAV is the collective agreement for hotels and restaurants. [docs/rules.md](docs/rules.md) says exactly how each rule is read where the law leaves room.

## What it doesn't check

- **Special rules of ordinance 2 (ArGV 2)** for hospitals, care homes, restaurants and other exempt businesses. They allow some things that Rotawerk reports, such as longer runs of working days.
- Pregnancy and breastfeeding, on-call duty, overtime per year, night work supplements and medical checks.
- Whether you really have a permit. You tell Rotawerk in the settings.
- Collective agreements, apart from the one L-GAV rule above.
- The hour that is lost or gained when the clocks change.

One person can have one shift per day. Enter a split shift as one shift with a long break.

## Command line

```sh
npm run build
node packages/rotawerk/dist/cli.js demo -o roster.json
node packages/rotawerk/dist/cli.js plan roster.json -o planned.json
node packages/rotawerk/dist/cli.js check planned.json --lang de
node packages/rotawerk/dist/cli.js who planned.json --date 2027-02-09 --shift N
node packages/rotawerk/dist/cli.js export planned.json -o roster.html
```

`import <table.csv> -o roster.json` reads a spreadsheet. `check` ends with exit code 1 if a legal rule is broken.

## Library

```ts
import { checkRoster, demoRoster, explain, solve } from 'rotawerk';

const roster = demoRoster();
const { assignments, open } = solve(roster, { timeMs: 5_000 });
const report = checkRoster({ ...roster, assignments });
console.log(open, report.findings.map((f) => `${f.date} ${explain(f, 'en')} (${f.source})`));
```

The package has no dependencies and runs in Node.js and in browsers.

## Help build it

The most useful help right now comes from people who write rosters: a roster it judges wrongly, or a rule your business needs. Rules for ArGV 2 and holidays by canton are the next steps. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to add a rule or a language.

## License

[MIT](LICENSE). Planik is a product of its owner. Rotawerk is an independent project with no connection to it or to any authority.
