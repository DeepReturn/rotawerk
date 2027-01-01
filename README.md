# Rotawerk

**Staff rosters that respect Swiss working hours, planned on your own computer. Free and open source.**

![A four-week roster in Rotawerk, with one broken rule marked in red](docs/roster.png)

Rotawerk is an open source alternative to roster programs such as Planik, for care homes, daycare centres, restaurants and shops in Switzerland. It runs in the browser without an account or a server, and staff data never leaves the computer.

- **Checks the Labour Act.** Rest times, weekly hours, breaks, night shifts, Sundays, replacement rest days, the stricter rules for people under 18, and the special rules for hospitals, care homes and restaurants. Every finding names its article.
- **Checks the roster you already have.** Copy it from Excel, paste it, and see what is wrong.
- **Plans the whole period.** It fills the open shifts without breaking a rule, stays within contract hours and shares nights and Sundays fairly. What can't be filled stays open.
- **Finds cover for sick calls.** Everyone is listed, best choice first, with the reason if somebody can't take the shift.
- **Gives it back.** A page to print, a table for Excel, calendars (.ics) and an open JSON format.
- **German, French, Italian and English.** Another language is one file per package.

> **Status: 0.2, an early version.** No business has planned with it yet. It is a helper, not legal advice. See [what it doesn't check](#what-it-doesnt-check).

## Try it

**[Open Rotawerk in your browser](https://deepreturn.github.io/rotawerk/)**, open the example and press **Plan roster**. The page only delivers the app. What you enter stays in your browser.

To run it from the source code, you need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/DeepReturn/rotawerk
cd rotawerk
npm install
npm run dev
```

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

Some types of business have their own rules in ordinance 2. Choose yours under **Rules**:

| Business | What changes | Source |
| --- | --- | --- |
| Hospitals and clinics | No permit needed. Days that span 17 hours, 7 days in a row with 83 free hours after them, 9 hours of rest if the average is 12, nights within 12 hours, 12 free Sundays per year | ArGV 2 Art. 15 |
| Care homes, children's homes | The same, without the 17-hour days | ArGV 2 Art. 16 |
| Spitex | No permit needed | ArGV 2 Art. 17 |
| Bakeries | No permit needed. 12 free Sundays per year, a movable Sunday, replacement days for holidays within the year. The shop needs a permit for nights | ArGV 2 Art. 27 |
| Kiosks, petrol station shops on motorways | No permit needed for Sundays, on motorways also for nights. 26 or 12 free Sundays per year | ArGV 2 Art. 26 |
| Flower shops | No permit needed for Sundays | ArGV 2 Art. 29 |
| Restaurants and hotels | No permit needed. 7 days in a row, 4 free Sundays per year, a Sunday that starts up to 3 hours earlier or later, replacement days for holidays within the year, a half-day of 6 hours | ArGV 2 Art. 23 |

Public holidays can be added by canton. Four cantons are marked because their list is not fully confirmed.

ArG is the [Labour Act](https://www.fedlex.admin.ch/eli/cc/1966/57_57_57/de), ArGV are its ordinances ([1](https://www.fedlex.admin.ch/eli/cc/2000/243/de), [2](https://www.fedlex.admin.ch/eli/cc/2000/244/de), [5](https://www.fedlex.admin.ch/eli/cc/2007/692/de)), and the L-GAV is the collective agreement for hotels and restaurants. [docs/rules.md](docs/rules.md) says exactly how each rule is read where the law leaves room.

## What it doesn't check

- **Other exempt businesses in ordinance 2**, such as theatres, cinemas, museums and kiosks for travellers. Their special rules allow some things that Rotawerk reports.
- The five-day week on average over the year, which some of the special rules ask for.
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

The most useful help right now comes from people who write rosters: a roster it judges wrongly, or a rule your business needs. The next steps are theatres, cinemas and museums from ArGV 2. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to add a rule or a language.

## License

[MIT](LICENSE). Planik is a product of its owner. Rotawerk is an independent project with no connection to it or to any authority.
