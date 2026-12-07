import { createHash, timingSafeEqual } from "node:crypto";
import express, { type Router, type Request, type Response } from "express";
import { RUNNER_URLS, type RunnerJob } from "polyptych_contracts";
import { runJob } from "../runner_core/DockerRunner";

// Runner conceptually runs separately from the backend entry; they may be
// deployed on 2 different domains. This router stays with the runner,
// while BackendToRunnerClient stays with the host site backend and calls this.
// In dev_host mode this set of runner urls are served on the same Express.

export interface RunnerRouterOptions {
  secret: string;   // shared with the host backend's RunnerConfig
}

// Hashing gives both sides the same length, so timingSafeEqual can compare them
// without response timing leaking how much of the secret matched.
const digestHash = (s: string) => createHash("sha256").update(s).digest();

const aborters = new Map<string, AbortController>();

export default function BackendToRunnerRouter({ secret }: RunnerRouterOptions): Router {
  const router = express.Router();
  const expected = digestHash(`Bearer ${secret}`);
  // Every runner route is private: only the host backend holds the secret.
  router.use((req, res, next) => {
    if (timingSafeEqual(digestHash(req.get("Authorization") ?? ""), expected)) { next(); return; }
    res.status(401).json({ error: "UNAUTHORIZED" });
  });
  router.use(express.json({ limit: "1mb" }));


  // calls runJob in endpoint runner and stream writes its events back as NDJSON 
  // in res to BackendToRunnerClient
  async function routePostJob(req: Request, res: Response) {
    const job = req.body as RunnerJob;
    if (typeof job?.runId !== "string" || !job.request?.snapshot?.files) {
      res.status(400).json({ error: "INVALID_JOB" }); return;
    }
    res.set({ "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache" }).flushHeaders();

    // The run lives as long as this response: stops if the backend disconnects
    // ('close' also fires after a normal res.end(); aborting then changes nothing.)
    const abortCtrl = new AbortController();
    aborters.set(job.runId, abortCtrl);
    res.on("close", () => abortCtrl.abort("disconnected"));

    try {
      for await (const e of runJob(job, abortCtrl.signal)) {
        if (abortCtrl.signal.aborted && abortCtrl.signal.reason === "disconnected") break;   // leaving the loop ends the generator
        res.write(JSON.stringify(e) + "\n");
      }
      res.end();
    } 
    catch (err) {
      console.error("job failed", job.runId, err);
      res.destroy();   // the client sees a cut stream and reports infrastructure_error
    }
    finally {
      aborters.delete(job.runId);
    }
  }
  router.post(RUNNER_URLS.jobs, routePostJob);

  async function routeDeleteJob(req: Request, res: Response) {
    const runId = String(req.params.id);
    aborters.get(runId)?.abort("cancelled");
    res.sendStatus(202);
  }
  router.delete(RUNNER_URLS.jobCancel(":id"), routeDeleteJob);


  return router;
}
