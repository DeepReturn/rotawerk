# rotawerk

Staff rosters that respect Swiss working hours: rule checks from the Labour Act, automatic planning and cover for sick calls. Library and command line tool without dependencies.

```ts
import { checkRoster, demoRoster, explain, solve } from 'rotawerk';

const roster = demoRoster();
const { assignments, open } = solve(roster, { timeMs: 5_000 });
const report = checkRoster({ ...roster, assignments });
console.log(open, report.findings.map((f) => `${f.date} ${explain(f, 'en')} (${f.source})`));
```

`rotawerk --help` lists the commands. It is a helper, not legal advice. MIT license.
