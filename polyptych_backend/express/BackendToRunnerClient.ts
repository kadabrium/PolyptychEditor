import { RUNNER_URLS, type RunRequest, type RunEvent, type RunnerJob } from "polyptych_contracts";

// Host-backend side of a run: sends the job to the runner service
// (BackendToRunnerRouter) and yields the RunEvents it streams back, which
// Express iterates and publishes. Knows nothing about Docker.

export interface RunnerConfig {
  url: string;      // runner base URL, e.g. https://runner.internal:4200
  secret: string;   // shared with the runner's BackendToRunnerRouter
}

export async function* acceptRun(runner: RunnerConfig, request: RunRequest, runId: string): AsyncGenerator<RunEvent> {
  const job: RunnerJob = { runId, request };

  // request runner at the url, outputs are streamed into this res
  const res = await fetch(runner.url + RUNNER_URLS.jobs, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${runner.secret}` },
    body: JSON.stringify(job)
  });
  // errors here are displayed as infrastructure_error result to user
  if (!res.ok || !res.body) throw new Error(`runner rejected job: HTTP ${res.status}`);
  
  // stream the RunEvents in res through NDJSON to pumpRun/RunHub
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let end;
      // split one event per line as a chunk can hold several lines or part of one
      while ((end = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!line) continue;
        const e = JSON.parse(line) as RunEvent;
        yield e;
        if (e.type === "finished") return;
      }
    }
    throw new Error("runner stream ended before 'finished'");
  } 
  finally {
    // Also runs if the caller stops iterating early: closing the connection
    // tells the runner to stop the job.
    await reader.cancel().catch(() => {});
  }
}

export async function deleteJob(runner: RunnerConfig, runId: string) {
  const res = await fetch(runner.url + RUNNER_URLS.jobCancel(runId), {
    method: "DELETE",
    headers: { Authorization: `Bearer ${runner.secret}` }
  });
  return res.ok;
}