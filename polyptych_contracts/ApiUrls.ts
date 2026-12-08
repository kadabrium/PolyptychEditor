
// Frontend: prefix the mount URL, e.g. `${base}${API_URLS.runEvents(runId)}`.
// Express: pass ':id' to get the route pattern, e.g. router.get(API_URLS.runEvents(':id'), ...).
// user Id will be from session ctx, not url params

export const API_URLS = {
  // GET: the editor iframe app and its workers, at versioned, immutable paths.
  assets: '/assets',

  // page/ denotes a single ws, replaces old /project, and /template before lib support?
  // GET: current preset for a host page ws. :pageId supplies the Express pattern.
  // PUT: publish initial preset
  pagePreset: (pageId: string) => `/pages/${pageId === ':pageId' ? pageId : encodeURIComponent(pageId)}/preset`,

  // GET preset-publishing permission for {page, user in curr session}
  pageAccess: (pageId: string) => `/pages/${pageId === ':pageId' ? pageId : encodeURIComponent(pageId)}/access`,
  
  // GET and POST: mutable nonpreset files for a {page, user}
  pageUserFiles: (page: string) =>  `/pages/${page === ':pageId' ? page : encodeURIComponent(page)}/userfile`,

  // POST: submit a RunRequest (snapshot + stdin); replies 202 with RunAccepted.
  runs: '/runs',

  // GET (SSE): the run's RunEvent stream; the SSE id is seq.
  runEvents: (runId: string) => `/runs/${runId}/events`,

  // POST: cancel a queued or running run.
  runCancel: (runId: string) => `/runs/${runId}/cancel`,


 //---deferred lsp and lib--
  //template: (templateId: string) => `/templates/${templateId}`,
  // POST: authorize a workspace and start its analysis; returns a capability and a one-use WebSocket ticket.
  // WS: LSP traffic, workspace edits and analysis status for one session.
} as const;

// Backend to runner routes, relative to the runner's base URL. Called only by
// the host's Express with the shared runner secret; never reachable from the browser.
export const RUNNER_URLS = {
  // POST run a RunnerJob; replies with its RunEvents as per line NDJSON 
  // ending with 'finished'
  jobs: '/jobs',
  // DELETE cancel running or queued run (closing the run request early also cancels)
  jobCancel: (runId: string) => `/jobs/${runId}/cancel`,
} as const;
