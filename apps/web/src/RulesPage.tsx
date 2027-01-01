import { ruleSources, type Roster, type RuleId, type Settings } from 'rotawerk';
import { useState } from 'react';
import { Field } from './Field';
import { useI18n } from './i18n';
import { update } from './store';

export function RulesPage({ roster }: { roster: Roster }) {
  const { t, language } = useI18n();
  const [day, setDay] = useState('');
  const s = roster.settings;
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
        {check('nightPermit', t.nightPermit, t.nightHint)}
        {check('sundayPermit', t.sundayPermit, t.nightHint)}
        {check('everySecondSunday', t.everySecond, t.everySecondHint)}
        {check('twoRestDays', t.twoRest)}
        <div className="fields">
          {number('fullTimeHours', t.fullTime, 1, 50)}
          {number('maxOverHours', `${t.maxOver} (h)`, 0, 500)}
          <label>{t.dayStart}<Field type="time" min="05:00" max="07:00" value={s.dayStart} onValue={(v) => set({ dayStart: v }, 'dayStart')} /></label>
        </div>
        <p className="muted">{t.dayStartHint}</p>
      </section>
      <section className="box">
        <h2>{t.holidays}</h2>
        <p className="muted">{t.holidaysHint}</p>
        <div className="chips">{[...roster.holidays].sort().map((d) => <button key={d} title={t.remove} aria-label={`${t.remove}: ${d}`} onClick={() => update((r) => ({ ...r, holidays: r.holidays.filter((x) => x !== d) }))}>{new Date(d).toLocaleDateString(language === 'de' ? 'de-CH' : language === 'fr' ? 'fr-CH' : 'en-GB', { timeZone: 'UTC', dateStyle: 'medium' })} ×</button>)}</div>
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
