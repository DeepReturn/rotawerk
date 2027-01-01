import { solve, type Assignment, type Roster } from 'rotawerk';

export interface Job { roster: Roster; timeMs: number; keep: boolean; seed: number }
export interface Step { assignments: Assignment[]; open: number; done: number }

addEventListener('message', (e: MessageEvent<Job>) => {
  const { roster, ...options } = e.data;
  const result = solve(roster, { ...options, onProgress: (p) => postMessage(p satisfies Step) });
  postMessage({ assignments: result.assignments, open: result.open, done: 1 } satisfies Step);
});
