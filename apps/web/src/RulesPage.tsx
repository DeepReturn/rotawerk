import { businesses, holidayAreas, holidaysIn, periodDays, ruleSources, type Business, type Roster, type RuleId, type Settings } from 'rotawerk';
import { useState } from 'react';
import { Field } from './Field';
import { put, useI18n } from './i18n';
import { update } from './store';

export function RulesPage({ roster }: { roster: Roster }) {
  const { t, language } = useI18n();
  const [day, setDay] = useState('');
  const [canton, setCanton] = useState('');
  const area = holidayAreas.find((a) => a.id === canton);
  const days = periodDays(roster);
  const years = [...new Set([days[0]!, days.at(-1)!].map((d) => +d.slice(0, 4)))];
  const s = roster.settings;
  const kind = s.business ?? 'other';
  const special = businesses[kind];
  const set = (change: Partial<Settings>, tag = '') => update((r) => ({ ...r, settings: { ...r.settings, ...change } }), tag);
  const check = (key: 'nightPermit' | 'sundayPermit' | 'everySecondSunday' | 'twoRestDays', label: string, hint?: string) => (
    <div><label className="check"><input type="checkbox" checked={s[key]} onChange={(e) => set({ [key]: e.target.checked })} />{label}</label>{hint && <p className="muted">{hint}</p>}</div>
  );
  const number = (key: 'fullTimeHours' | 'maxOverHours', label: string, min: number, max: number) => (
    <label>{label}<Field className="small" type="number" step="any" min={min} max={max} value={s[key]} onValue={(v) => set({ [key]: +v }, key)} /></label>
  );
  return (
    <div className="narrow-page">
      <section className="box">
        <h2>{t.business}</h2>
        <label>{t.businessType}<select value={kind} onChange={(e) => { const business = e.target.value as Business; set({ business, everySecondSunday: !businesses[business].freeSundays }); }}>{(Object.keys(businesses) as Business[]).map((b) => <option key={b} value={b}>{t.kinds[b]}</option>)}</select></label>
        {special.article ? <>
          <p className="muted">{t.businessHint}</p>
          <ul className="bullets">{(Object.keys(t.specials) as (keyof typeof t.specials)[]).filter((k) => special[k]).map((k) => <li key={k}>{put(t.specials[k], { n: special.freeSundays })}</li>)}</ul>
          <p className="muted">{special.article}</p>
        </> : null}
        {!special.freeNights && check('nightPermit', t.nightPermit, t.nightHint)}
        {!special.freeSundayWork && check('sundayPermit', t.sundayPermit, t.nightHint)}
        {check('everySecondSunday', t.everySecond, t.everySecondHint)}
        {check('twoRestDays', t.twoRest)}
        <div className="fields">
          {number('fullTimeHours', t.fullTime, 1, 50)}
          {number('maxOverHours', `${t.maxOver} (h)`, 0, 500)}
          <label>{t.dayStart}<Field type="time" min="05:00" max="07:00" value={s.dayStart} onValue={(v) => set({ dayStart: v }, 'dayStart')} /></label>
          {special.movableSunday && <label>{t.sundayStart}<select value={s.sundayStart ?? '23:00'} onChange={(e) => set({ sundayStart: e.target.value })}>{[...new Set(['20:00', '21:00', '22:00', '23:00', '00:00', '01:00', '02:00', s.sundayStart ?? '23:00'])].map((x) => <option key={x}>{x}</option>)}</select></label>}
        </div>
        <p className="muted">{t.dayStartHint}</p>
        {special.movableSunday && <p className="muted">{t.sundayStartHint}</p>}
      </section>
      <section className="box">
        <h2>{t.holidays}</h2>
        <p className="muted">{t.holidaysHint}</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); const list = years.flatMap((y) => holidaysIn(canton, y)); update((r) => ({ ...r, holidays: [...new Set([...r.holidays, ...list])] })); }}>
          <select required aria-label={t.canton} value={canton} onChange={(e) => setCanton(e.target.value)}><option value="">{t.canton}</option>{[...holidayAreas].sort((a, b) => a.name.localeCompare(b.name)).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button>{put(t.addCanton, { y: years.join(', ') })}</button>
        </form>
        {area?.unconfirmed && <p className="notice">{t.cantonUnsure}</p>}
        {area && <p className="muted"><a href={area.source} target="_blank" rel="noreferrer">{new URL(area.source).hostname}</a></p>}
        <p className="muted">{t.cantonMissing}</p>
        <div className="chips">{[...roster.holidays].sort().map((d) => <button key={d} title={t.remove} aria-label={`${t.remove}: ${d}`} onClick={() => update((r) => ({ ...r, holidays: r.holidays.filter((x) => x !== d) }))}>{new Date(d).toLocaleDateString(language === 'de' ? 'de-CH' : language === 'fr' ? 'fr-CH' : language === 'it' ? 'it-CH' : 'en-GB', { timeZone: 'UTC', dateStyle: 'medium' })} ×</button>)}</div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); update((r) => ({ ...r, holidays: [...new Set([...r.holidays, day])] })); setDay(''); }}><input type="date" required min="2000-01-01" max="2200-12-31" aria-label={t.holidays} value={day} onChange={(e) => setDay(e.target.value)} /><button>{t.add}</button></form>
      </section>
      <section className="box">
        <h2>{t.checked}</h2>
        <dl className="law">{Object.entries(t.hints).map(([id, text]) => [<dt key={`${id}-t`}>{ruleSources[id as RuleId]}</dt>, <dd key={id}>{text}</dd>])}</dl>
        <h3>{t.notChecked}</h3><p>{t.notCheckedText}</p>
        <p className="notice good">{t.advice}</p>
      </section>
    </div>
  );
}
