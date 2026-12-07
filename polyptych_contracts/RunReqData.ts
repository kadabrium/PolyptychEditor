// Running a snapshot: the request, the streamed events and the final result
// (design §7, §9). Events arrive over SSE from GET /runs/:id/events.
import type { WorkspaceSnapshot } from './WsContentData';

export interface RunRequest {
  requestId: string;            // idempotency key, scoped to user + project
  snapshot: WorkspaceSnapshot;  // unsaved contents of ALL files
  stdin: string;                // sent whole, then closed
}

// Body of the 202 response to POST /runs.
export interface RunAccepted {
  runId: string;
}

// Body of the private Express -> runner job request (RUNNER_URLS.jobs). runId is
// assigned by Express, so the runner's events already carry the public id.
export interface RunnerJob {
  runId: string;
  request: RunRequest;
}

export type RunStatus = 'succeeded' | 'failed' | 'cancelled'
  | "time limit exceeded" | "memory limit exceeded" | "output limit exceeded"
  | 'infrastructure_resource_limit' | 'infrastructure_error';

export interface RunResult {
  status: RunStatus;
  exitCode: number|null;
  signal: string|null;
  snapshotHash: string;
  truncated: boolean;           // output hit the cap; status is then 'resource_limit'
  stdOut?: string;
  stdErr?: string;
  durationMs?: number;
  peakMemoryKiB?: number|null;
}

// seq increases by one per event within a run; it is also the SSE id.
export type RunEvent = { 
  runId: string; 
  seq: number; 
  ts: number 
} & ({ type: 'queued' | 'started' }
  | { type: 'stdout' | 'stderr'; text: string } // independend from "finished" for live output
  | { type: 'gap'; fromSeq: number; toSeq: number } // retained history expired
  | { type: 'finished'; result: RunResult });
