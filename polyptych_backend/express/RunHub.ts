import type { RunEvent } from 'polyptych_contracts';

// In-memory registry of live runs (design §13 runHub): keeps each 
// run's events for replay and fans new ones out to the open SSE 
// responses, with a publish/subscribe (observer) pattern:
// Publishers: DockerRunner/Runner calls publish for each event.
// Subscribers: each SSE stream calls subscribe, then the returned unsubscribe 
// function when the browser closes the stream (req.on('close', …))
// Only works with a single Express process; M2 moves replay to the Mongo run record.

type Listener = (e: RunEvent) => void;

interface LiveRun {
  events: RunEvent[];        // every event so far, in seq order
  listeners: Set<Listener>;  // one per open SSE response
  done: boolean;             // 'finished' has been published
}

const RETAIN_MS = 60_000;    // keep a finished run this long for late readers / reconnects
const runs = new Map<string, LiveRun>();

// Register before the run starts, so no event is published to a missing run.
export function openRun(runId: string) {
  runs.set(runId, { events: [], listeners: new Set(), done: false });
}

export function hasRun(runId: string) {
  return runs.has(runId);
}

export function publish(e: RunEvent) {
  const run = runs.get(e.runId);
  if (!run) return;
  run.events.push(e);
  if (e.type === 'finished') {
    run.done = true;
    setTimeout(() => runs.delete(e.runId), RETAIN_MS);
  }
  for (const l of run.listeners) {
    try { l(e); } 
    catch (err) { console.error('run listener failed', err); } // one bad reader can't block the rest
  }
}

// Flush events after afterSeq, then adds the listener for live ones.
// Returns the unsubscribe function, or null for an unresolved run.
export function subscribe(runId: string, afterSeq: number, l: Listener): (() => void) | null {
  const run = runs.get(runId);
  if (!run) return null;

  for (const e of run.events) { if (e.seq > afterSeq) l(e); }
  if (run.done) return () => {};

  run.listeners.add(l);
  return () => run.listeners.delete(l);
}
