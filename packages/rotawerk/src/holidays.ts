import { toDay, toIso, weekday } from './dates.js';

/** Easter Sunday as a day number, for the Gregorian calendar. */
const easter = (year: number): number => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return toDay(`${year}-03-01`) + h + l - 7 * m + 21;
};
const fixed = (date: string) => (year: number): number => toDay(`${year}-${date}`);
const moving = (offset: number) => (year: number): number => easter(year) + offset;
/** The nth weekday (0 is Monday) of a month. */
const nth = (year: number, month: string, day: number, n: number): number => {
  const first = toDay(`${year}-${month}-01`);
  return first + ((day - weekday(first) + 7) % 7) + 7 * (n - 1);
};

const days = {
  newYear: fixed('01-01'), berchtold: fixed('01-02'), epiphany: fixed('01-06'), republic: fixed('03-01'), joseph: fixed('03-19'),
  goodFriday: moving(-2), easterMonday: moving(1), labour: fixed('05-01'), ascension: moving(39), whitMonday: moving(50), corpusChristi: moving(60),
  national: fixed('08-01'), assumption: fixed('08-15'), allSaints: fixed('11-01'), immaculate: fixed('12-08'), christmas: fixed('12-25'), stephen: fixed('12-26'), restoration: fixed('12-31'),
  /** Näfelser Fahrt: first Thursday in April, or a week later if that is in the week before Easter. */
  naefels: (year: number) => { const d = nth(year, '04', 3, 1); return d === easter(year) - 3 ? d + 7 : d; },
  /** Monday after the third Sunday in September. */
  fastMonday: (year: number) => nth(year, '09', 6, 3) + 1,
  /** Jeûne genevois: Thursday after the first Sunday in September. */
  genevaFast: (year: number) => nth(year, '09', 6, 1) + 4,
  /** Only when Christmas is not on a Monday or Friday, so that no three rest days follow each other. */
  stephenMostly: (year: number) => ([0, 4].includes(weekday(toDay(`${year}-12-25`))) ? NaN : toDay(`${year}-12-26`)),
  berchtoldIfMonday: (year: number) => (weekday(toDay(`${year}-01-02`)) === 0 ? toDay(`${year}-01-02`) : NaN),
  stephenIfMonday: (year: number) => (weekday(toDay(`${year}-12-26`)) === 0 ? toDay(`${year}-12-26`) : NaN),
};
type Day = keyof typeof days;

export interface HolidayArea {
  id: string;
  name: string;
  days: Day[];
  /** The law lists these public holidays, but the source doesn't say that they count as Sundays under the Labour Act. */
  unconfirmed?: true;
  source: string;
}

const common: Day[] = ['newYear', 'goodFriday', 'ascension', 'national', 'christmas'];
const mondays: Day[] = [...common, 'easterMonday', 'whitMonday', 'stephen'];
const catholic: Day[] = [...common, 'corpusChristi', 'assumption', 'allSaints'];
const seco = 'https://www.seco.admin.ch/dam/fr/sd-web/x5LtHPJdNis5/Anhang-Feiertage-Schweiz-Auszug-ArG-ArGV1-5-SECO-SB-2024-FR.pdf';
const area = (id: string, name: string, list: Day[], source: string, unconfirmed?: true): HolidayArea => ({ id, name, days: list, source, ...(unconfirmed && { unconfirmed }) });

/**
 * Holidays that count as Sundays (ArG Art. 20a), read on 1 January 2027. Solothurn also has the afternoon of 1 May, which is not in here.
 */
export const holidayAreas: HolidayArea[] = [
  area('AG-1', 'Aargau: Aarau, Brugg, Kulm, Lenzburg, Zofingen, Bergdietikon', [...mondays, 'berchtold'], seco),
  area('AG-2', 'Aargau: Baden', [...mondays, 'corpusChristi'], seco),
  area('AG-3', 'Aargau: Bremgarten', [...catholic, 'stephen'], seco),
  area('AG-4', 'Aargau: Laufenburg, Muri', [...catholic, 'immaculate'], seco),
  area('AG-5', 'Aargau: Hellikon, Mumpf, Obermumpf, Schupfart, Stein, Wegenstetten', [...catholic, 'immaculate'], seco),
  area('AG-6', 'Aargau: Rheinfelden, Kaiseraugst, Magden, Möhlin, Olsberg, Wallbach, Zeiningen, Zuzgen', [...mondays, 'allSaints'], seco),
  area('AG-7', 'Aargau: Zurzach', [...common, 'berchtold', 'corpusChristi', 'allSaints', 'stephen'], seco),
  area('AI', 'Appenzell Innerrhoden', [...common, 'easterMonday', 'whitMonday', 'corpusChristi', 'stephenMostly'], seco),
  area('AR', 'Appenzell Ausserrhoden', [...common, 'easterMonday', 'whitMonday', 'stephenMostly'], seco),
  area('BE', 'Bern', [...mondays, 'berchtold'], 'https://be.lexwork.naz.ch/de/dta/555.1.pdf', true),
  area('BL', 'Basel-Landschaft', [...mondays, 'labour'], 'https://www.lexfind.ch/tolv/237690/de'),
  area('BS', 'Basel-Stadt', [...mondays, 'labour'], 'https://media.bs.ch/original_file/b134a91a66c8ef2cc8d8d28ee1ac4eae508653b3/04-merkblatt-feiertage-bs-2025.pdf'),
  area('FR-1', 'Fribourg / Freiburg: catholique, katholisch', [...catholic, 'immaculate'], seco),
  area('FR-2', 'Fribourg / Freiburg: réformé, reformiert', [...mondays, 'berchtold'], seco),
  area('GE', 'Genève', [...common, 'easterMonday', 'whitMonday', 'genevaFast', 'restoration'], 'https://silgeneve.ch/legis/data/rsg_j1_45.htm', true),
  area('GL', 'Glarus', [...common, 'easterMonday', 'naefels', 'allSaints', 'stephen'], 'https://www.gl.ch/public/upload/assets/63204/Feiertagsregelung_Kt%20Glarus_2026.pdf?fp=1'),
  area('GR', 'Graubünden', mondays, 'https://www.lexfind.ch/tolv/45099/de'),
  area('JU', 'Jura', [...common, 'easterMonday', 'labour', 'whitMonday', 'corpusChristi'], 'https://www.lexfind.ch/tol/8650/fr'),
  area('LU', 'Luzern', [...catholic, 'stephen'], 'https://www.lexfind.ch/tol/11049/de'),
  area('NE', 'Neuchâtel', [...common, 'republic', 'labour', 'berchtoldIfMonday', 'stephenIfMonday'], seco),
  area('NW', 'Nidwalden', [...catholic, 'immaculate'], 'https://www.lexfind.ch/tolv/209894/de'),
  area('OW', 'Obwalden', [...catholic, 'immaculate'], 'https://www.lexfind.ch/tolv/65952/de'),
  area('SG', 'St. Gallen', [...mondays, 'allSaints'], 'https://www.lexfind.ch/tolv/71971/de'),
  area('SH', 'Schaffhausen', [...mondays, 'labour'], 'https://www.lexfind.ch/tolv/74361/de', true),
  area('SO-1', 'Solothurn', catholic, seco),
  area('SO-2', 'Solothurn: Bucheggberg', common, seco),
  area('SZ', 'Schwyz', [...catholic, 'joseph'], 'https://www.sz.ch/public/upload/assets/36693/Feiertagsregelung_Kanton_Schwyz.pdf?fp=8'),
  area('TG', 'Thurgau', [...mondays, 'berchtold'], 'https://lexfind.ch/tolv/87890/de'),
  area('TI', 'Ticino', ['newYear', 'epiphany', 'easterMonday', 'ascension', 'national', 'assumption', 'allSaints', 'christmas', 'stephen'], 'https://www.lexfind.ch/tolv/121172/it'),
  area('UR', 'Uri', [...catholic, 'immaculate'], 'https://ur.ch/_doc/404812'),
  area('VD', 'Vaud', [...common, 'berchtold', 'easterMonday', 'whitMonday', 'fastMonday'], 'https://www-vali.lausanne.ch/dam/jcr:da44e6c6-d83f-489d-9509-17be9f77cdcb/Tableau%20LTr%20sur%20les%20compensations%20pour%20le%20travail%20de%20nuit%20et%20du%20dimanche.pdf'),
  // The law of Valais says that eight cantonal days count as Sundays, but not which. This contract names eight legal holidays.
  area('VS', 'Valais / Wallis', ['newYear', 'joseph', 'ascension', 'corpusChristi', 'national', 'assumption', 'allSaints', 'immaculate', 'christmas'], 'https://lex.vs.ch/frontend/change_document_file_dictionaries/1130/download_pdf_file?locale=fr', true),
  area('ZG', 'Zug', [...catholic, 'immaculate'], 'https://bgs.zg.ch/frontend/versions/321/download_pdf_file'),
  area('ZH', 'Zürich', [...mondays, 'labour'], 'https://zh.ch/de/wirtschaft-arbeit/arbeitsbedingungen/arbeitsssicherheit-gesundheitsschutz/arbeits-ruhezeiten/feiertage.html'),
];

/** Dates of one year that count as Sundays, sorted. Throws if the area doesn't exist. */
export const holidaysIn = (id: string, year: number): string[] => {
  const found = holidayAreas.find((x) => x.id === id);
  if (!found) throw new Error(`Unknown holiday area "${id}".`);
  return [...new Set(found.days.map((d) => days[d](year)))].filter((d) => !Number.isNaN(d)).sort((a, b) => a - b).map(toIso);
};
