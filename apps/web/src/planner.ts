import type { Roster } from 'rotawerk';
import { useEffect, useRef, useState } from 'react';
import { update } from './store';
import PlannerWorker from './worker?worker&inline';
import type { Job, Step } from './worker';

export interface Planner { running: boolean; step: Step | undefined; start: (roster: Roster, keep: boolean) => void; stop: () => void }

/** Runs the planner in a worker. Stopping keeps the best plan found so far. */
export function usePlanner(): Planner {
  const worker = useRef<Worker | undefined>(undefined);
  const last = useRef<Step | undefined>(undefined);
  const [step, setStep] = useState<Step>();
  const [running, setRunning] = useState(false);
  const finish = (): void => {
    worker.current?.terminate();
    worker.current = undefined;
    const best = last.current;
    last.current = undefined;
    setStep(undefined);
    setRunning(false);
    if (best) update((r) => ({ ...r, assignments: best.assignments }));
  };
  useEffect(() => () => worker.current?.terminate(), []);
  return {
    running, step, stop: finish,
    start(roster, keep) {
      const w = new PlannerWorker();
      worker.current = w;
      setRunning(true);
      w.onmessage = (e: MessageEvent<Step>) => {
        last.current = e.data;
        setStep(e.data);
        if (e.data.done >= 1) finish();
      };
      w.onerror = finish;
      const job: Job = { roster, keep, timeMs: Math.min(60_000, 6_000 + roster.people.length * roster.weeks * 100), seed: Math.floor(Math.random() * 1e9) };
      w.postMessage(job);
    },
  };
}
