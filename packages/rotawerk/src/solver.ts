import { compile, OFF, type Compiled } from './compile.js';
import { toDay, toIso, weekday } from './dates.js';
import type { Assignment, Roster } from './model.js';
import { badness, checkLine, checkShift, ruleSources, touchesHoly, type RuleId } from './rules.js';

export interface SolveOptions {
  timeMs?: number;
  /** Stop after this many tries. With a seed the result is then always the same. */
  steps?: number;
  seed?: number;
  /** Keep every shift already in the period and only fill what is open. */
  keep?: boolean;
  onProgress?: (p: { assignments: Assignment[]; open: number; done: number }) => void;
}
export interface SolveResult { assignments: Assignment[]; open: number; steps: number }

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const OPEN = 400;

interface Wanted { off: Uint8Array; shift: Int16Array }

const ruleNumber = Object.fromEntries(Object.keys(ruleSources).map((r, i) => [r, i])) as Record<RuleId, number>;

/** What a person's line costs. errors holds how bad each broken rule is, by rule and day. */
interface Cost { errors: Map<number, number> | undefined; soft: number; over: number }

/** True if nothing is broken that wasn't before, or is broken more than before. */
const noWorse = (next: Cost, now: Cost, limit: number): boolean => {
  if (next.over > limit && next.over > now.over) return false;
  if (!next.errors) return true;
  if (!now.errors) return false;
  for (const [k, bad] of next.errors) { const old = now.errors.get(k); if (old === undefined || bad > old) return false; }
  return true;
};

const lineCost = (c: Compiled, p: number, line: Int16Array, wanted: Wanted): Cost => {
  let errors: Map<number, number> | undefined;
  let soft = 0;
  checkLine(c, p, line, (rule, level, _day, a, _b, at) => {
    if (level === 'error') {
      const k = ruleNumber[rule] * c.days + at;
      errors ??= new Map();
      errors.set(k, Math.max(errors.get(k) ?? -Infinity, badness(rule, a)));
    }
    else if (level === 'warn') soft += rule === 'shift-not-allowed' || rule === 'weekday-off' ? 0 : 60;
    else if (rule === 'sunday-replacement-open') soft += 5;
  });
  const person = c.people[p]!;
  const share = Math.max(0.1, person.person.percent / 100);
  let minutes = 0;
  let nights = 0;
  let sundays = 0;
  for (let d = c.first; d < c.last; d++) {
    const s = line[d]!;
    if (s === OFF) {
      if (wanted.shift[d]! >= 0) soft += 10;
      if (line[d - 1] !== OFF && line[d + 1] !== OFF) soft += 4;
      continue;
    }
    const shift = c.shifts[s]!;
    minutes += shift.work;
    if (shift.night) nights++;
    if (c.holy[d]) sundays++;
    if (wanted.off[d]) soft += 30;
    if (wanted.shift[d]! >= 0 && wanted.shift[d] !== s) soft += 10;
    if (line[d - 1] === OFF && line[d + 1] === OFF) soft += 5;
    if (line[d - 1]! >= 0 && line[d - 1] !== s) soft += 1.5;
  }
  const over = minutes - person.targetMinutes;
  const hours = over / 60;
  soft += (hours * hours * 0.05) / share;
  soft += (nights * nights * 1.5 + sundays * sundays * 4) / share;
  return { errors, soft, over };
};

/**
 * Plans the period with simulated annealing. Shifts that are locked stay. No shift is placed if it
 * breaks a rule, so what can't be filled stays open.
 */
export const solve = (roster: Roster, options: SolveOptions = {}): SolveResult => {
  const { timeMs = 10_000, steps = Infinity, keep = false, onProgress } = options;
  const first = toDay(roster.start);
  const last = first + roster.weeks * 7;
  const inPeriod = (a: Assignment) => toDay(a.date) >= first && toDay(a.date) < last;
  // A shift that nobody asked for, such as a training day, is not the planner's business and stays.
  const plain = compile(roster);
  const extra = (a: Assignment) => plain.need[(toDay(a.date) - plain.base) * plain.shifts.length + plain.shiftIndex.get(a.shift)!] === 0;
  const fixed = roster.assignments.filter((a) => !inPeriod(a) || a.locked || keep || extra(a));
  const c = compile({ ...roster, assignments: fixed });
  const rnd = random(options.seed ?? 1);
  const int = (n: number) => Math.floor(rnd() * n);
  const P = c.people.length;
  const S = c.shifts.length;

  const pinned = c.lines.map((line) => Uint8Array.from(line, (s) => (s === OFF ? 0 : 1)));
  const wanted: Wanted[] = c.people.map(() => ({ off: new Uint8Array(c.days), shift: new Int16Array(c.days).fill(OFF) }));
  for (const w of roster.wishes) {
    const d = toDay(w.date) - c.base;
    const p = c.personIndex.get(w.person)!;
    if (d < 0 || d >= c.days) continue;
    if (w.shift) wanted[p]!.shift[d] = c.shiftIndex.get(w.shift)!;
    else wanted[p]!.off[d] = 1;
  }
  // Shifts that are not allowed for anybody stay open.
  const limit = roster.settings.maxOverHours * 60;
  const legal = Uint8Array.from(c.need, (_, k) => {
    const s = k % S;
    let ok = roster.settings.sundayPermit || !touchesHoly(c, s, Math.floor(k / S));
    checkShift(c.shifts[s]!, roster.settings.nightPermit, () => { ok = false; });
    return ok ? 1 : 0;
  });
  const allowed = (p: number, d: number, s: number) =>
    !pinned[p]![d] && (s === OFF || (legal[d * S + s] === 1 && !c.people[p]!.absent[d] && c.people[p]!.mayWork[s] === 1 && !c.people[p]!.weekdaysOff[weekday(c.base + d)]));

  // missing[k] is need minus staff, and only positive numbers cost something.
  const missing = Int16Array.from(c.need);
  let open = 0;
  for (const line of c.lines) for (let d = c.first; d < c.last; d++) if (line[d] !== OFF) missing[d * S + line[d]!]!--;
  const slots: number[] = [];
  for (let k = 0; k < missing.length; k++) {
    if (missing[k]! > 0) open += missing[k]!;
    if (missing[k]! > 0) slots.push(k);
  }
  const fixedOpen = open;

  const costs = c.lines.map((line, p) => lineCost(c, p, line, wanted[p]!));
  let total = open * OPEN + costs.reduce((n, x) => n + x.soft, 0);
  let bestLines = c.lines.map((l) => Int16Array.from(l));
  let bestTotal = total;
  let bestOpen = open;

  const assignments = (lines: Int16Array[]): Assignment[] => {
    const out = [...fixed];
    lines.forEach((line, p) => {
      for (let d = c.first; d < c.last; d++) if (line[d] !== OFF && !pinned[p]![d]) out.push({ person: c.people[p]!.person.id, date: toIso(c.base + d), shift: c.shifts[line[d]!]!.id });
    });
    return out;
  };
  if (!P || !S || !slots.length) return { assignments: assignments(c.lines), open: fixedOpen, steps: 0 };

  // A change is a list of cells with their old value, so that it can be undone.
  let changes: [number, number, number][] = [];
  const put = (p: number, d: number, s: number) => {
    const old = c.lines[p]![d]!;
    if (old === s) return;
    changes.push([p, d, old]);
    c.lines[p]![d] = s;
    if (old !== OFF) { const k = d * S + old; if (++missing[k]! > 0) open++; }
    if (s !== OFF) { const k = d * S + s; if (--missing[k]! >= 0) open--; }
  };
  const swap = (p: number, q: number, d: number): boolean => {
    const a = c.lines[p]![d]!;
    const b = c.lines[q]![d]!;
    if (a === b) return true;
    if (!allowed(p, d, b) || !allowed(q, d, a)) return false;
    put(p, d, b);
    put(q, d, a);
    return true;
  };
  const propose = (): boolean => {
    const kind = rnd();
    if (open && kind < 0.45) {
      let k = -1;
      for (let i = 0; i < 40 && k < 0; i++) { const x = slots[int(slots.length)]!; if (missing[x]! > 0) k = x; }
      if (k < 0) return false;
      const d = Math.floor(k / S);
      const s = k % S;
      const p = int(P);
      if (c.lines[p]![d] === s || !allowed(p, d, s)) return false;
      put(p, d, s);
      // Make room on the days around it by handing them to someone else.
      const extra = rnd() < 0.5 ? 0 : 1 + int(2);
      for (let i = 0; i < extra; i++) {
        const e = d + (rnd() < 0.7 ? (rnd() < 0.5 ? 1 : -1) : int(13) - 6);
        if (e === d || e < c.first || e >= c.last || c.lines[p]![e] === OFF) continue;
        if (!swap(p, int(P), e)) return false;
      }
      return true;
    }
    const p = int(P);
    const q = int(P);
    if (kind < 0.93) {
      if (p === q) return false;
      const from = c.first + int(c.last - c.first);
      const length = rnd() < 0.5 ? 1 : 1 + int(7);
      let any = false;
      for (let d = from; d < Math.min(c.last, from + length); d++) any = swap(p, q, d) || any;
      return any;
    }
    const d = c.first + int(c.last - c.first);
    const s = rnd() < 0.5 ? OFF : int(S);
    if (!allowed(p, d, s) || (s !== OFF && missing[d * S + s]! <= 0)) return false;
    put(p, d, s);
    return changes.length > 0;
  };
  const undo = () => {
    const list = changes.reverse();
    changes = [];
    for (const [p, d, old] of list) put(p, d, old);
    changes = [];
  };

  const begin = Date.now();
  let step = 0;
  let done = 0;
  let reported = 0;
  let temperature = 150;
  for (; step < steps; step++) {
    if (step % 64 === 0) {
      const elapsed = Date.now() - begin;
      done = Math.min(1, steps === Infinity ? elapsed / timeMs : Math.max(step / steps, options.timeMs ? elapsed / timeMs : 0));
      if (done >= 1) break;
      temperature = 150 * (0.5 / 150) ** done;
      if (onProgress && elapsed - reported > 300) { reported = elapsed; onProgress({ assignments: assignments(bestLines), open: bestOpen, done }); }
    }
    changes = [];
    if (!propose()) { undo(); continue; }
    const touched = [...new Set(changes.map((x) => x[0]))];
    let next = open * OPEN;
    let worse = false;
    const fresh = new Map<number, Cost>();
    for (const p of touched) {
      const cost = lineCost(c, p, c.lines[p]!, wanted[p]!);
      if (!noWorse(cost, costs[p]!, limit)) { worse = true; break; }
      fresh.set(p, cost);
    }
    if (!worse) {
      for (let p = 0; p < P; p++) next += (fresh.get(p) ?? costs[p]!).soft;
      if (next > total && rnd() >= Math.exp((total - next) / temperature)) worse = true;
    }
    if (worse) { undo(); continue; }
    for (const [p, cost] of fresh) costs[p] = cost;
    total = next;
    if (total < bestTotal - 1e-9) {
      bestTotal = total;
      bestOpen = open;
      bestLines = c.lines.map((l) => Int16Array.from(l));
    }
  }
  return { assignments: assignments(bestLines), open: bestOpen, steps: step };
};
