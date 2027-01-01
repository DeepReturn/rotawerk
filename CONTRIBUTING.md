# Contributing

```sh
npm install
npm run dev        # the app, with reload
npm test           # rules, planner, files
npm run typecheck
npm run build && npm run e2e   # the app in a real browser, needs the "playwright" package
```

`packages/rotawerk` is the library and command line tool. `apps/web` is the app.

## Report a wrong judgement

The best report is a small example: the shifts with times and breaks, who worked on which day, what Rotawerk says and what you expect, with the article if you know it. Please leave out real names.

## Add a rule

1. Add an id and its article to `ruleSources` in `packages/rotawerk/src/rules.ts`.
2. Check it in `checkLine` for one person's days, or in `checkShift` for the shift alone, and call `emit`. The planner uses the same function, so it follows the new rule without more code.
3. Add the sentence to each file in `packages/rotawerk/src/locales`.
4. Add a test line to `test/rules.test.ts`. `roster('DDDDD.. N......')` writes two weeks, one letter per day.
5. If the law can be read in more than one way, say in `docs/rules.md` what the code does.

Checks run several hundred thousand times per second while planning, so they should stay simple loops.

## Add a language

Copy `packages/rotawerk/src/locales/de.ts`, translate it and add it to `index.ts`. Do the same with the `de` object in `apps/web/src/i18n.ts`. TypeScript reports what is missing.
