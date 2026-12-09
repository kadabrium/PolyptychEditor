import express, {type Router, type Request, type Response} from "express";
import {API_URLS, type PageAccessData, type PagePresetData, type RunRequest, type RunEvent, type RunAccepted, UserFilesData, PageWorkspaceData, SaveUserFilesRequest, SavePagePresetRequest} from "polyptych_contracts";
import { UserFilesDao, type PolyptychDatabase, type UserFilesRecord } from '../database';
import { acceptRun, deleteJob, type RunnerConfig } from "./BackendToRunnerClient";
import { hasRun, openRun, publish, subscribe } from "./RunHub";

export interface PolyptychHostAuth {
  getUserId: (req: Request) => string|null| Promise<string|null>;
  canPublishPreset: (req: Request, pageId: string) => boolean|Promise<boolean>;
}

export interface PolyptychOptions {
  runner?: RunnerConfig;  // omitted while integrating the editor without execution
  database: PolyptychDatabase;
  auth?: PolyptychHostAuth;
  editorAssetsDir?: string; // optional absolute directory for single-server hosts
}

export default function PolyptychRouter({ runner, database, auth, editorAssetsDir }: PolyptychOptions): Router {
  // Host express index calls this and concats apiBase there
  const router = express.Router();
  // Split frontend/backend hosts serve assets on the frontend. The standalone
  // development server can explicitly opt into serving its local editor bundle.
  if (editorAssetsDir) router.use('/assets/editor', express.static(editorAssetsDir));
  // JSON bodies for the API routes; parsed here so the host app doesn't have to.
  router.use(express.json({ limit: "1mb" }));

  // ----- Run requests -----

  // accept a run request, return runId and send run task to BackendToRunnerClient 
  // async into background without awaiting here. Async yielded event stream is 
  // forwarded to RunHub with pumpRun and later read on subscribe when the getRunOutputSSE 
  // req arrives from the frontend
  function routePostRunReq(req: Request, res: Response) {
    if (!runner) { res.status(503).json({ error: 'RUNNER_NOT_CONFIGURED' }); return; }
    const body = req.body as RunRequest;
    if (!body?.snapshot) { res.status(400).json({ error: "INVALID_WORKSPACE" }); return; }

    const accepted: RunAccepted = { runId: crypto.randomUUID() };
    openRun(accepted.runId);          

    void pumpRun(acceptRun(runner, body, accepted.runId), accepted.runId); 
    res.status(202).json(accepted);
  }
  router.post(API_URLS.runs, routePostRunReq);

  async function pumpRun(events: AsyncIterable<RunEvent>, runId: string) {
    let lastSeq = -1;
    try {
      for await (const e of events) { lastSeq = e.seq; publish(e); }
    } 
    catch (err) {
      console.error("run failed: ", runId, err);
      publish({ runId, seq: lastSeq + 1, ts: Date.now(), type: "finished",
        result: { status: "infrastructure_error", exitCode: null, signal: null, snapshotHash: "", truncated: false } });
    }
  }

  // stream live outputs/run status via server-sent-events forwarded through RunHub
  function routeGetRunOutputSSE(req: Request, res: Response) {
    const runId = String(req.params.id);
    if (!hasRun(runId)) { res.status(404).json({ error: "RUN_NOT_FOUND" }); return; }
    // set header params corresponding to sse stream and flush to init connection
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache" }).flushHeaders();

    const sendToStream = (e: RunEvent) => {
      res.write(`id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`);
      if (e.type === "finished") res.end();
    };
    // a reconnecting reader sends Last-Event-ID; replay only what it missed
    const header = Number(req.get("Last-Event-ID"));
    const after = Number.isInteger(header) ? header : -1;
    // replays stored events, then listens for live ones
    const unsubscribe = subscribe(runId, after, sendToStream)!;
    // res 'close' fires on res.end() and on client disconnect
    // (req 'close' fires once the request body is read, not when the socket closes)
    res.on("close", unsubscribe);
  }
  router.get(API_URLS.runEvents(":id"), routeGetRunOutputSSE);


  async function routePostRunCancel(req: Request, res: Response) {
    if (!runner) { res.status(503).json({ error: 'RUNNER_NOT_CONFIGURED' }); return; }
    const runId = String(req.params.id);
    if (!hasRun(runId)) {res.sendStatus(404); return;}
    const deleteRes = await deleteJob(runner, runId);
    res.sendStatus(deleteRes? 200: 404);
    
  }
  router.post(API_URLS.runCancel(":id"), routePostRunCancel);

  
  // ----- Workspace and files -----
  async function routeGetPageAccessMode(req: Request, res: Response) {
    const userId = auth ? await auth.getUserId(req) : null;
    const canPublishPreset = userId !== null && !!auth
      && await auth.canPublishPreset(req, String(req.params.pageId));

    const data: PageAccessData = { userId, canPublishPreset };
    res.set('Cache-Control', 'no-store').json(data);
  }
  router.get(API_URLS.pageAccess(':pageId'), routeGetPageAccessMode);

  // preset file
  async function routeGetPagePreset(req: Request, res: Response) {
    const id = String(req.params.pageId);
    const preset = await database.presets.get(id);
    if (!preset) { res.status(404).json({ error: 'PRESET_NOT_FOUND' }); return; }

    const data: PagePresetData = {
      pageId: preset.pageId,
      snapshot: preset.snapshot,
      presetVersion: preset.presetVersion,
      manifestFrozen: preset.manifestFrozen,
      authorIds: preset.authorIds,
    };
    res.json(data);
  }
  router.get(API_URLS.pagePreset(':pageId'), routeGetPagePreset);

  async function routePostNewPreset(req: Request, res: Response) {
    const page = String(req.params.pageId);
    const preset = req.body as SavePagePresetRequest;
    const user = auth ? await auth.getUserId(req) : null;
    if (!user || !auth?.canPublishPreset(req, page)) { 
      res.status(401).json({ error: 'USER_NOT_FOUND' }); return; 
    }
    try {
      const saved = await database.presets.save(page, user, preset);
      res.status(200).json({currentVersion: saved?.presetVersion});
    }
    catch (e) {
      res.status(500).json({ error: 'SAVE_ERROR' });
    }

  
  } 
  router.post(API_URLS.pagePreset(':pageId'), routePostNewPreset);

  // currently covered by post
  /*function routePatchPreset(req: Request, res: Response) {
  
  } 
  router.patch(API_URLS.pagePreset(':pageId'), routePatchPreset);*/

  // user ws file
  async function routeGetUserWsFiles(req: Request, res: Response) {
    const page = String(req.params.pageId);
    const user = auth ? await auth.getUserId(req) : null;
    if (!user) { res.status(401).json({ error: 'USER_NOT_FOUND' }); return; }
    const userFiles: PageWorkspaceData|null = await database.userFiles.getWorkspace(page, user);
    if (!userFiles) { res.status(404).json({ error: 'FILES_NOT_FOUND' }); return; }
    res.json(userFiles);
  } 
  router.get(API_URLS.pageUserFiles(':pageId'), routeGetUserWsFiles);


  async function routePutUserWsFiles(req: Request, res: Response) {
    const page = String(req.params.pageId);
    const files = req.body as SaveUserFilesRequest;
    const user = auth ? await auth.getUserId(req) : null;
    if (!user) { res.status(401).json({ error: 'USER_NOT_FOUND' }); return; }
    try {
      const saved = await database.userFiles.save(page, user, files);
      res.status(200).json({currentVersion: saved?.saveVersion});
    }
    catch (e) {
      res.status(500).json({ error: 'SAVE_ERROR' });
    }

  } 
  router.put(API_URLS.pageUserFiles(':pageId'), routePutUserWsFiles);

  
  
  // ----- environment, lang and libs -----
  
  

  

  return router;
}

