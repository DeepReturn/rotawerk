import { toDay, toIso, type AbsenceKind, type Roster } from 'rotawerk';

const other = (person: string, date: string) => (a: { person: string; date: string }) => a.person !== person || a.date !== date;

export const setShift = (r: Roster, person: string, date: string, shift: string | undefined, locked = false): Roster => {
  const old = r.assignments.find((a) => a.person === person && a.date === date);
  // The same object means that nothing changed, so there is nothing to undo.
  if (old?.shift === shift && !!old?.locked === locked) return r;
  return { ...r, assignments: [...r.assignments.filter(other(person, date)), ...(shift ? [{ person, date, shift, ...(locked && { locked }) }] : [])] };
};
export const setWishOff = (r: Roster, person: string, date: string, on: boolean): Roster => ({ ...r, wishes: [...r.wishes.filter(other(person, date)), ...(on ? [{ person, date }] : [])] });

/** Clears the person's shifts on the days of the absence. */
export const addAbsence = (r: Roster, person: string, from: string, to: string, kind: AbsenceKind): Roster => {
  const clean = cutAbsence(r, person, from, to);
  return { ...clean, absences: [...clean.absences, { person, from, to, kind }], assignments: r.assignments.filter((a) => a.person !== person || a.date < from || a.date > to) };
};
/** Takes days out of a person's absences. A longer absence keeps what is left on both sides. */
export const cutAbsence = (r: Roster, person: string, from: string, to: string): Roster => ({
  ...r,
  absences: r.absences.flatMap((a) => {
    if (a.person !== person || a.to < from || a.from > to) return [a];
    const before = { ...a, to: toIso(toDay(from) - 1) };
    const after = { ...a, from: toIso(toDay(to) + 1) };
    return [before, after].filter((x) => x.from <= x.to);
  }),
});
export const setNeed = (r: Roster, date: string, shift: string, count: number): Roster => ({ ...r, needs: [...r.needs.filter((n) => n.date !== date || n.shift !== shift), { date, shift, count }] });
export const removePerson = (r: Roster, id: string): Roster => ({
  ...r, people: r.people.filter((p) => p.id !== id), absences: r.absences.filter((a) => a.person !== id), wishes: r.wishes.filter((w) => w.person !== id), assignments: r.assignments.filter((a) => a.person !== id),
});
/** Someone who could only work the removed shift can work every shift afterwards, because an empty list means all. */
export const removeShift = (r: Roster, id: string): Roster => ({
  ...r, shifts: r.shifts.filter((s) => s.id !== id), needs: r.needs.filter((n) => n.shift !== id), wishes: r.wishes.filter((w) => w.shift !== id), assignments: r.assignments.filter((a) => a.shift !== id),
  people: r.people.map((p) => (p.shifts ? { ...p, shifts: p.shifts.filter((s) => s !== id) } : p)),
});
