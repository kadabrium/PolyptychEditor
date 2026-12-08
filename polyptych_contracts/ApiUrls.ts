
// Frontend: prefix the mount URL, e.g. `${base}${API_URLS.runEvents(runId)}`.
// Express: pass ':id' to get the route pattern, e.g. router.get(API_URLS.runEvents(':id'), ...).
// Run/session IDs are opaque UUIDs. Host page IDs are encoded as path segments.
// userId getter is factored out into PolyptychOptions at router launch in the backend.

export const API_URLS = {
  // GET: the editor iframe app and its workers, at versioned, immutable paths.
  assets: '/assets',

  // GET: a template's files, to start an unsaved single-file session from.
  template: (templateId: string) => `/templates/${templateId}`,

  // page/ replaces old /project
  // GET: the current preset for a host page. ':pageId' supplies the Express pattern.
  pagePreset: (pageId: string) => `/pages/${pageId === ':pageId' ? pageId : encodeURIComponent(pageId)}/preset`,

  // GET: the host session's identity and preset-publishing permission for a page.
  pageAccess: (pageId: string) => `/pages/${pageId === ':pageId' ? pageId : encodeURIComponent(pageId)}/access`,



  // POST: authorize a workspace and start its analysis; returns a capability and a one-use WebSocket ticket.
  sessions: '/sessions',

  // WS: LSP traffic, workspace edits and analysis status for one session.
  sessionWs: (sessionId: string) => `/sessions/${sessionId}/ws`,

  // POST: submit a RunRequest (snapshot + stdin); replies 202 with RunAccepted.
  runs: '/runs',

  // GET (SSE): the run's RunEvent stream; the SSE id is seq.
  runEvents: (runId: string) => `/runs/${runId}/events`,

  // POST: cancel a queued or running run.
  runCancel: (runId: string) => `/runs/${runId}/cancel`,
} as const;

// Private runner API (design §5), relative to the runner's base URL. Called only by
// the host's Express with the shared runner secret; never reachable from the browser.
export const RUNNER_URLS = {
  // POST: run a RunnerJob; replies with its RunEvents as NDJSON (one JSON per line),
  // ending with 'finished'. Closing the request early cancels the run.
  jobs: '/jobs',
  jobCancel: (runId: string) => `/jobs/${runId}/cancel`,
} as const;
