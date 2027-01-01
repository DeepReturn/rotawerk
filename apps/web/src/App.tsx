import { checkRoster, demoRoster, emptyRoster, periodDays, type Roster } from 'rotawerk';
import { Component, useEffect, useMemo, useState } from 'react';
import { FilesPage } from './FilesPage';
import { I18n, languages, put } from './i18n';
import { usePlanner } from './planner';
import { movePeriod, RosterPage, thisMonday } from './RosterPage';
import { RulesPage } from './RulesPage';
import { ShiftsPage } from './ShiftsPage';
import { damaged, download, redo, undo, update, useStore } from './store';
import { TeamPage } from './TeamPage';

const saved = (): string => { try { return localStorage.getItem('rotawerk.language') ?? ''; } catch { return ''; } };
const firstLanguage = () => (Object.hasOwn(languages, saved()) ? saved() : navigator.language.startsWith('de') ? 'de' : navigator.language.startsWith('fr') ? 'fr' : navigator.language.startsWith('it') ? 'it' : 'en');
const pages = ['plan', 'team', 'shifts', 'rules', 'files'] as const;
type Page = (typeof pages)[number];

const Logo = () => (
  <span className="logo"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><g fill="#ff8a5c"><rect x="1" y="3" width="12" height="4" rx="1.5" /><rect x="9" y="9" width="12" height="4" rx="1.5" /><rect x="1" y="15" width="8" height="4" rx="1.5" /></g></svg>Rotawerk</span>
);

export function App() {
  const { roster, canUndo, canRedo, storageFailed } = useStore();
  const [language, setLanguage] = useState(firstLanguage);
  const [page, setPage] = useState<Page>('plan');
  const t = languages[language]!.text;
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem('rotawerk.language', language); } catch { /* the choice lasts until the page closes */ }
  }, [language]);
  const pick = <select aria-label={t.language} value={language} onChange={(e) => setLanguage(e.target.value)}>{Object.entries(languages).map(([k, l]) => <option key={k} value={k}>{l.label}</option>)}</select>;
  return (
    <I18n.Provider value={{ language, t }}>
      {roster ? <Rescue roster={roster} t={t}><Workspace {...{ roster, canUndo, canRedo, storageFailed, page, setPage, pick, t }} /></Rescue> : (
        <main className="welcome">
          <div className="welcome-top"><Logo />{pick}</div>
          <h1>{t.tagline}</h1><p className="lead">{t.lead}</p>
          <div className="row">
            <button className="primary" onClick={() => { update(demoRoster()); setPage('plan'); }}>{t.demo}</button>
            <button onClick={() => { update(emptyRoster(t.plan, thisMonday())); setPage('files'); }}>{t.havePlan}</button>
            <button onClick={() => { update(emptyRoster(t.plan, thisMonday())); setPage('shifts'); }}>{t.blank}</button>
          </div>
          {(canUndo || canRedo) && <div className="row">{canUndo && <button onClick={undo}>{t.undo}</button>}{canRedo && <button onClick={redo}>{t.redo}</button>}</div>}
          {damaged && <div className="notice bad" role="alert"><p>{t.damaged}</p><button onClick={() => download('rotawerk-damaged.json', damaged!, 'application/json')}>{t.save}</button></div>}
          <p className="muted">{t.privacy}</p>
        </main>
      )}
    </I18n.Provider>
  );
}

/** Shown instead of a blank page if a roster breaks the app. */
class Rescue extends Component<{ roster: Roster; t: Props['t']; children: React.ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() {
    const { roster, t, children } = this.props;
    if (!this.state.failed) return children;
    return (
      <main className="welcome"><div className="notice bad" role="alert"><p>{t.damaged}</p><div className="row">
        <button onClick={() => download('rotawerk-damaged.json', JSON.stringify(roster), 'application/json')}>{t.save}</button>
        <button onClick={() => update(undefined)}>{t.fresh}</button>
      </div></div></main>
    );
  }
}

interface Props { roster: Roster; canUndo: boolean; canRedo: boolean; storageFailed: boolean; page: Page; setPage: (p: Page) => void; pick: React.ReactNode; t: (typeof languages)[string]['text'] }
function Workspace({ roster, canUndo, canRedo, storageFailed, page, setPage, pick, t }: Props) {
  const planner = usePlanner();
  const report = useMemo(() => checkRoster(roster), [roster]);
  const days = useMemo(() => new Set(periodDays(roster)), [roster.start, roster.weeks]);
  const planned = roster.assignments.some((a) => days.has(a.date));
  const open = report.open.reduce((n, o) => n + o.missing, 0);
  const warnings = report.warnings - report.open.length;
  const wanted = roster.shifts.some((s) => s.need.some(Boolean)) || roster.needs.some((n) => n.count > 0);
  const ready = roster.people.length > 0 && roster.shifts.length > 0;
  return (
    <>
      <header className="top">
        <Logo />
        <nav>{pages.map((p) => <button key={p} aria-current={p === page ? 'page' : undefined} disabled={planner.running} onClick={() => setPage(p)}>{t[p]}</button>)}</nav>
        <div className="top-end"><button disabled={!canUndo || planner.running} onClick={undo}>{t.undo}</button><button disabled={!canRedo || planner.running} onClick={redo}>{t.redo}</button>{pick}</div>
      </header>
      {ready && (
        <div className="status" data-testid="status">
          {planner.running ? (
            <><progress value={planner.step?.done ?? 0} /><span>{put(t.planning, { n: planner.step?.open ?? open })}</span><button onClick={planner.stop}>{t.stop}</button></>
          ) : (
            <>
              <button aria-label={t.previous} onClick={() => update((r) => movePeriod(r, -1))}>‹</button>
              <button aria-label={t.next} onClick={() => update((r) => movePeriod(r, 1))}>›</button>
              <select aria-label={t.period} value={roster.weeks} onChange={(e) => update((r) => ({ ...r, weeks: +e.target.value }))}>{[...new Set([1, 2, 4, 5, 6, 8, 12, roster.weeks])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? t.week : put(t.weeks, { n })}</option>)}</select>
              <button className={planned ? '' : 'primary'} disabled={!wanted} title={wanted ? undefined : t.noNeed} onClick={() => { setPage('plan'); planner.start(roster, false); }}>{planned ? t.replan : t.planNow}</button>
              {planned && open > 0 && <button className="primary" onClick={() => { setPage('plan'); planner.start(roster, true); }}>{t.fillGaps}</button>}
              <span className="grow" />
              <span className="row" role="status">
              <span className={`chip ${open || !wanted ? 'warn' : 'good'}`}>{!wanted ? t.noNeed : open ? put(t.openPlaces, { n: open }) : t.allFilled}</span>
              <span className={`chip ${report.errors ? 'bad' : 'good'}`}>{report.errors ? put(t.errors, { n: report.errors }) : t.noErrors}</span>
              {warnings > 0 && <span className="chip warn">{put(t.warnings, { n: warnings })}</span>}
              </span>
            </>
          )}
        </div>
      )}
      {storageFailed && <p className="notice bad" role="alert">{t.storage}</p>}
      <main className="page" inert={planner.running}>
        {page === 'plan' && <RosterPage roster={roster} report={report} />}
        {page === 'team' && <TeamPage roster={roster} />}
        {page === 'shifts' && <ShiftsPage roster={roster} report={report} />}
        {page === 'rules' && <RulesPage roster={roster} />}
        {page === 'files' && <FilesPage roster={roster} onRead={() => setPage('plan')} />}
      </main>
    </>
  );
}
