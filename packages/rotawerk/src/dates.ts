/** Days are counted from 1970-01-01, times in minutes. No time zones are involved. */
export const toDay = (iso: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return NaN;
  // Other years are typing mistakes, and two-digit years would be read as 19xx.
  if (+m[1]! < 1900 || +m[1]! > 2200) return NaN;
  const ms = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
  return new Date(ms).toISOString().slice(0, 10) === iso ? ms / 864e5 : NaN;
};
export const toIso = (day: number): string => new Date(day * 864e5).toISOString().slice(0, 10);
/** 0 is Monday, 6 is Sunday. */
export const weekday = (day: number): number => (((day + 3) % 7) + 7) % 7;
export const mondayOf = (day: number): number => day - weekday(day);
export const toMinutes = (time: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  return m && +m[1]! < 24 && +m[2]! < 60 ? +m[1]! * 60 + +m[2]! : NaN;
};
export const toTime = (minutes: number): string => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** 495 becomes "8:15". */
export const toHours = (minutes: number): string => {
  const m = Math.abs(Math.round(minutes));
  return `${minutes < 0 && m ? '-' : ''}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};
/** Full years on the given day. */
export const ageOn = (birth: string, day: number): number => {
  const on = toIso(day);
  return +on.slice(0, 4) - +birth.slice(0, 4) - (on.slice(5) < birth.slice(5) ? 1 : 0);
};
