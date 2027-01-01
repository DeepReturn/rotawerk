import { emptyRoster, exportCsv, exportHtml, exportIcs, importGrid, parseRoster, type ImportResult, type Roster } from 'rotawerk';
import { useRef, useState } from 'react';
import { put, useI18n } from './i18n';
import { thisMonday } from './RosterPage';
import { currentRoster, download, fileName, update } from './store';

/** Excel often saves tables in the old Windows encoding. */
const decode = (data: ArrayBuffer): string => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return new TextDecoder('windows-1252').decode(data); }
};

export function FilesPage({ roster, onRead }: { roster: Roster; onRead: () => void }) {
  const { t, language } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult>();
  const [who, setWho] = useState('');
  const base = fileName(roster);
  const table = (source: string) => {
    setError('');
    setResult(undefined);
    try {
      const x = importGrid(currentRoster() ?? roster, source, language);
      update(x.roster);
      setResult(x);
    } catch (e) { setError((e as Error).message); }
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    const content = decode(await file.arrayBuffer());
    if (!/\.json$/i.test(file.name)) { table(content); return; }
    setError('');
    try { update(parseRoster(content)); onRead(); } catch (e) { setError(`${t.badFile}\n${(e as Error).message}`); }
  };
  const person = roster.people.find((p) => p.id === who) ?? roster.people[0];
  return (
    <div className="narrow-page">
      {error && <p className="notice bad" role="alert">{error}</p>}
      {result && (
        <div className="notice good" role="status">
          <b>{put(t.readDone, { p: result.people, a: result.assignments })}</b> {result.shifts > 0 && put(t.readNew, { s: result.shifts })}
          {result.unknown.length > 0 && <><br />{t.notRead}:<ul>{result.unknown.slice(0, 20).map((u, i) => <li key={i}>{u}</li>)}</ul></>}
          <div className="row" style={{ marginTop: 8 }}><button className="primary" onClick={onRead}>{t.plan}</button></div>
        </div>
      )}
      <section className="box">
        <h2>{t.paste}</h2><p className="muted">{t.pasteHint}</p>
        <textarea aria-label={t.paste} value={text} placeholder={'Name\t01.02.2027\t02.02.2027\nAnna\t14:00-23:00/45\t07:00-16:00/45'} onChange={(e) => setText(e.target.value)} />
        <div><button className="primary" disabled={!text.trim()} onClick={() => table(text)}>{t.read}</button></div>
      </section>
      <section className="box">
        <h2>{t.open}</h2><p className="muted">{t.openHint}</p>
        <div><button onClick={() => input.current?.click()}>{t.choose}</button><input ref={input} type="file" hidden accept=".json,.csv,.txt" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} /></div>
      </section>
      <section className="box">
        <h2>{t.give}</h2>
        <label style={{ maxWidth: 320 }}>{t.rosterName}<input value={roster.name} onChange={(e) => e.target.value.trim() && update((r) => ({ ...r, name: e.target.value }), 'name')} /></label>
        <div className="row">
          <button onClick={() => download(`${base}.json`, JSON.stringify(roster, null, 2), 'application/json')}>{t.saveFile}</button>
          <button onClick={() => download(`${base}.html`, exportHtml(roster, language), 'text/html')}>{t.print}</button>
          <button onClick={() => download(`${base}.csv`, exportCsv(roster, language), 'text/csv')}>{t.table}</button>
        </div>
        {person && <div className="row"><span>{t.calendar}</span><select aria-label={t.calendar} value={person.id} onChange={(e) => setWho(e.target.value)}>{roster.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><button onClick={() => download(`${base}-${fileName({ ...roster, name: person.name })}.ics`, exportIcs(roster, person.id), 'text/calendar')}>.ics</button></div>}
        <div><button onClick={() => update(emptyRoster(t.plan, thisMonday()))}>{t.fresh}</button></div>
        <p className="muted">{t.privacy}</p>
      </section>
    </div>
  );
}
