// Drives the built app in a real browser. Needs `npm run build` first and the "playwright" package.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const server = await preview({ root, preview: { port: 0 } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const shots = process.env.SHOTS;

let failed = 0;
async function test(name, run, { address = url, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'en-GB', acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(address);
    await run(page);
    assert.deepEqual(errors, []);
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n${e.stack}`);
    if (shots) await page.screenshot({ path: `${shots}/fail-${failed}.png` });
  }
  await context.close();
}

const status = (page) => page.getByTestId('status');
// The page scrolls inside, so the boxes are measured as well.
const tooWide = (page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('.box')].map((e) => Math.ceil(e.getBoundingClientRect().right))) - window.innerWidth);
const nav = (page, name) => page.getByRole('navigation').getByRole('button', { name }).click();
async function planDemo(page) {
  await page.getByRole('button', { name: 'Open the example' }).click();
  await page.getByRole('button', { name: 'Plan roster' }).click();
  // The status returns only after the planner has handed over its result.
  await status(page).filter({ hasText: 'All places filled' }).waitFor({ timeout: 40_000 });
  await status(page).filter({ hasText: 'No rule broken' }).waitFor();
}

await Promise.all([
  test('plans the example, finds cover for a sick call and keeps it after a reload', async (page) => {
    await planDemo(page);
    if (shots) await page.screenshot({ path: `${shots}/roster.png` });
    await page.getByRole('button', { name: /^Beat Huber, .*: (Frühdienst|Spätdienst|Nachtdienst)$/ }).nth(3).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await status(page).filter({ hasText: '1 open' }).waitFor();
    if (shots) await page.screenshot({ path: `${shots}/cover.png` });
    await page.getByTestId('candidates').getByRole('button').first().click();
    await status(page).filter({ hasText: 'All places filled' }).waitFor();
    await page.waitForTimeout(700);
    await page.reload();
    await status(page).filter({ hasText: 'All places filled' }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Beat Huber, .*: Sick$/ }).count(), 1);
  }),
  test('fills by keyboard, shows the broken rule, undoes it', async (page) => {
    await page.getByRole('button', { name: 'Open the example' }).click();
    await page.getByRole('button', { name: /^Beat Huber, Monday,? 1 February/ }).click();
    await page.keyboard.press('n');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('f');
    await status(page).filter({ hasText: '1 against the rules' }).waitFor();
    await page.getByRole('complementary').getByText('Overlaps the shift of the day before').first().waitFor();
    await page.keyboard.press('Delete');
    await status(page).filter({ hasText: 'No rule broken' }).waitFor();
    await page.getByRole('button', { name: 'Undo' }).click();
    await status(page).filter({ hasText: '1 against the rules' }).waitFor();
  }),
  test('checks a roster pasted from Excel', async (page) => {
    await page.getByRole('button', { name: 'Check a roster from Excel' }).click();
    await page.getByRole('textbox', { name: 'Paste a roster from Excel' }).fill('Name\t01.02.2027\t02.02.2027\nAnna\t14:00-23:00/45\t06:00-14:30/30\nBen\tFerien\t???');
    await page.getByRole('button', { name: 'Read table' }).click();
    await page.getByText('2 people and 2 shifts read.').waitFor();
    await page.getByText('Ben, 2027-02-02: ???').waitFor();
    await status(page).filter({ hasText: '1 against the rules' }).waitFor();
    await nav(page, 'Roster');
    await page.getByText('Only 7:00 hours of rest before this shift').waitFor();
    if (shots) await page.screenshot({ path: `${shots}/excel.png` });
  }),
  test('edits people, shifts and rules, saves and opens the file', async (page) => {
    await page.getByRole('button', { name: 'Start blank' }).click();
    await page.getByRole('button', { name: 'Add shift' }).click();
    await page.getByLabel('Break (min)').fill('20');
    await page.getByText('Break of 20 minutes, but this shift needs 30').waitFor();
    await page.getByLabel('Break (min)').fill('60');
    await nav(page, 'Team');
    await page.getByRole('button', { name: 'Add person' }).click();
    await page.getByLabel('Name').fill('Zoë');
    await nav(page, 'Rules');
    await page.getByLabel('We may work at night').check();
    await page.getByLabel('Type of business').selectOption('hospitality');
    await page.getByLabel('Sunday starts at').selectOption('01:00');
    assert.equal(await page.getByLabel('One free Sunday in every two weeks').isChecked(), false);
    await page.getByLabel('Canton').selectOption('BE');
    await page.getByText('Please check with the labour inspectorate').waitFor();
    await page.getByRole('button', { name: /^Add holidays for/ }).click();
    await page.getByRole('button', { name: /^Remove: \d{4}-08-01/ }).first().waitFor();
    if (shots) await page.screenshot({ path: `${shots}/rules.png`, fullPage: true });
    await nav(page, 'Shifts');
    await page.getByRole('button', { name: 'Add shift' }).click();
    assert.equal(await page.getByLabel(/, Sun$/).last().inputValue(), '1');
    await nav(page, 'Files');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Rotawerk file' }).click()]);
    const saved = await readFile(await file.path(), 'utf8');
    assert.equal(JSON.parse(saved).people[0].name, 'Zoë');
    assert.deepEqual([JSON.parse(saved).settings.business, JSON.parse(saved).settings.sundayStart], ['hospitality', '01:00']);
    await page.locator('input[type=file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"x"}') });
    await page.getByRole('alert').waitFor();
    await page.locator('input[type=file]').setInputFiles({ name: 'ok.json', mimeType: 'application/json', buffer: Buffer.from(saved) });
    await page.getByRole('button', { name: /^Zoë, / }).first().waitFor();
  }),
  test('accepts retyped numbers and never stores a date it can not read', async (page) => {
    await page.getByRole('button', { name: 'Open the example' }).click();
    await nav(page, 'Team');
    const retype = async (field, text) => { await field.click(); await page.keyboard.press('End'); for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace'); await page.keyboard.type(text); await page.keyboard.press('Tab'); };
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('rotawerk.roster')));
    await retype(page.getByLabel('Workload %'), '80');
    await page.getByLabel('Date of birth').pressSequentially('05120008');
    await page.getByLabel('From').pressSequentially('05020027');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await nav(page, 'Shifts');
    await retype(page.getByLabel('Break (min)').first(), '30');
    await retype(page.getByLabel('Code').first(), 'FD');
    await retype(page.getByLabel('Frühdienst, Mon'), '2');
    await page.waitForTimeout(700);
    const r = await stored();
    assert.deepEqual([r.people[0].percent, r.people[0].birthDate, r.shifts[0].breakMinutes, r.shifts[0].code, r.shifts[0].need[0], r.absences.length], [80, undefined, 30, 'FD', 2, 2]);
    await page.reload();
    await nav(page, 'Roster');
    await page.getByRole('button', { name: /^Anna Meier, Monday/ }).first().click();
    await page.keyboard.type('fd');
    await page.getByRole('button', { name: /^Anna Meier, Monday,? 1 February: Frühdienst/ }).waitFor();
  }),
  test('survives an undo that removes the selected shift, and a redo from the start page', async (page) => {
    await page.getByRole('button', { name: 'Open the example' }).click();
    await nav(page, 'Shifts');
    await page.getByRole('button', { name: 'Add shift' }).click();
    await nav(page, 'Roster');
    await page.getByRole('button', { name: /^New shift, Monday,? 1 February/ }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('button', { name: /^Anna Meier, Monday/ }).first().waitFor();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('button', { name: 'Redo' }).click();
    await status(page).waitFor();
  }),
  test('covers several sick days with the keyboard alone', async (page) => {
    await planDemo(page);
    await page.getByRole('button', { name: /^Beat Huber, Monday,? 1 February/ }).focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'ASIDE');
    await page.getByLabel('until', { exact: true }).fill('2027-02-07');
    await page.getByRole('button', { name: 'Save' }).focus();
    await page.keyboard.press('Enter');
    await page.getByText('Shifts to cover').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'ASIDE');
    if (shots) await page.screenshot({ path: `${shots}/cover-days.png` });
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(() => document.activeElement.dataset.cell));
  }),
  test('follows changes from a second tab and keeps data it can not read', async (page) => {
    await page.getByRole('button', { name: 'Open the example' }).click();
    await page.waitForTimeout(600);
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.getByRole('button', { name: /^Beat Huber, Monday/ }).first().click();
    await other.keyboard.type('n');
    await page.getByRole('button', { name: /^Beat Huber, Monday,? 1 February: Nachtdienst/ }).waitFor();
    await other.close();
    await page.evaluate(() => localStorage.setItem('rotawerk.roster', '{"broken":'));
    // A new page, because leaving this one may still write.
    const next = await page.context().newPage();
    await next.goto(page.url());
    await next.getByRole('alert').getByRole('button', { name: 'Save' }).waitFor();
  }),
  test('works in German on a phone', async (page) => {
    await page.getByLabel('Language').selectOption('de');
    await page.getByRole('button', { name: 'Beispiel öffnen' }).click();
    const lastTab = await page.locator('header nav button').last().evaluate((e) => e.getBoundingClientRect().right - window.innerWidth);
    assert.ok(lastTab <= 0, `the last tab is cut off by ${lastTab}px`);
    for (const name of ['Dienstplan', 'Team', 'Dienste', 'Regeln', 'Dateien']) {
      await nav(page, name);
      const overflow = await tooWide(page);
      assert.ok(overflow <= 0, `${name} is ${overflow}px too wide`);
      if (shots) await page.screenshot({ path: `${shots}/phone-${name}.png` });
    }
    await nav(page, 'Dienstplan');
    await page.getByRole('button', { name: /^Anna Meier, / }).first().click();
    const rows = await page.locator('.sheet').evaluate((e) => e.clientHeight / 33);
    assert.ok(rows > 7, `only ${rows} rows fit`);
    if (shots) await page.screenshot({ path: `${shots}/phone-day.png` });
  }, { viewport: { width: 390, height: 664 } }),
  test('works in French on a phone', async (page) => {
    assert.equal(await page.getByLabel('Langue').inputValue(), 'fr');
    await page.getByRole('button', { name: 'Ouvrir l’exemple' }).click();
    for (const name of ['Planning', 'Équipe', 'Services', 'Règles', 'Fichiers']) {
      await nav(page, name);
      const overflow = await tooWide(page);
      assert.ok(overflow <= 0, `${name} is ${overflow}px too wide`);
      if (shots) await page.screenshot({ path: `${shots}/phone-fr-${name}.png` });
    }
  }, { viewport: { width: 390, height: 664 }, locale: 'fr-CH' }),
  test('works in Italian on a phone', async (page) => {
    assert.equal(await page.getByLabel('Lingua').inputValue(), 'it');
    await page.getByRole('button', { name: 'Aprire l’esempio' }).click();
    for (const name of ['Piano', 'Team', 'Turni', 'Regole', 'File']) {
      await nav(page, name);
      const overflow = await tooWide(page);
      assert.ok(overflow <= 0, `${name} is ${overflow}px too wide`);
      if (shots) await page.screenshot({ path: `${shots}/phone-it-${name}.png` });
    }
  }, { viewport: { width: 390, height: 664 }, locale: 'it-CH' }),
  test('runs from the single file without a server', planDemo, { address: new URL('../dist/rotawerk.html', import.meta.url).href, offline: true }),
]);

await browser.close();
await server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
