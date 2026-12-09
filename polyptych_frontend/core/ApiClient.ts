import axios from "axios";
import { API_URLS, type PageAccessData, type PagePresetData, 
  type UserFilesData,
  type RunAccepted, type RunEvent, type RunRequest, 
  PageWorkspaceData,
  WorkspaceSnapshot,
  SaveUserFilesRequest,
  SavePagePresetRequest} from "polyptych_contracts";

// The importing host supplies the API URL independently of the editor assets.
// fallback keeps direct links to the standalone demo
export const API_BASE = (new URLSearchParams(location.search).get('apiBase')
  ?? location.pathname.replace(/\/assets\/.*$/, '')).replace(/\/+$/, '');

const api = axios.create({ baseURL: API_BASE, withCredentials: true });


export async function postRunRequest(req: RunRequest): Promise<RunAccepted> {
  const res = await api.post<RunAccepted>(API_URLS.runs, req);
  return res.data; 
}

// Reads the run's SSE stream for each RunEvent. resolves when
// the server closes the stream with 'finished'. Raw fetch, because axios in
// the browser can't read a response while it is still arriving.
export async function getRunOutputSSE(runId: string, onNewOutput: (e: RunEvent) => void, signal?: AbortSignal) {
  const res = await fetch(API_BASE + API_URLS.runEvents(runId), 
    { headers: { Accept: "text/event-stream" }, credentials: 'include', signal}
  );
  if (!res.ok || !res.body) throw new Error(`run events streaming error: HTTP ${res.status}`);

  // TextDecoderStream keeps multi-byte characters intact across chunk boundaries
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();

  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    // An SSE message ends with a blank line; a chunk can hold several messages or part of one.
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const message = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = message.split("\n")
        .filter(line => line.startsWith("data:"))
        .map(line => line.slice(5).trimStart())
        .join("\n");
      if (data) onNewOutput(JSON.parse(data) as RunEvent);
    }
  }
}

export async function postRunCancel(runId: string) {
  const res = await api.post(API_URLS.runCancel(runId));
  return res.status;  
}


// ----- workspace files -----

export async function getPageAccessMode(pageId: string, signal?: AbortSignal): Promise<PageAccessData> {
  const res = await api.get<PageAccessData>(API_URLS.pageAccess(pageId), { signal });
  return res.data;
}

// preset files if present (immutable for end users, contents editable by publishers)
// from preset db
export async function getPagePreset(pageId: string, signal?: AbortSignal): Promise<PagePresetData|null> {
  try {
    const res = await api.get<PagePresetData>(API_URLS.pagePreset(pageId), { signal });
    return res.data;
  } 
  catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404
      && error.response.data?.error === 'PRESET_NOT_FOUND') return null;
    throw error;
  }
}

// update also here, distinguished by PagePresetData.manifestFrozen and 
// SavePagePresetRequest.expectedPresetVersion
export async function postNewPreset(pageId: string, preset: SavePagePresetRequest, signal?: AbortSignal) {
  try {
    const res = await api.post<SavePagePresetRequest>(API_URLS.pageUserFiles(pageId), preset, { signal });
    return res.data;
  }
  catch (error) {
    if (axios.isAxiosError(error) && error.response?.status != 200) return null;
    throw error;
  }
}

// get full workspace 
// (mutable files saved under userfiles db and preset files
// are combined in the backend)
export async function getUserWsFiles(pageId: string, signal?: AbortSignal) {
  try {
    const res = await api.get<PageWorkspaceData>(API_URLS.pageUserFiles(pageId), { signal });
    return res.data;
  }
  catch (error) {
    if (axios.isAxiosError(error) && error.response?.status != 200) return null;
    throw error;
  }

}

export async function putUserWsFiles(pageId: string, files: SaveUserFilesRequest, signal?: AbortSignal) {
  try {
    const res = await api.put<SaveUserFilesRequest>(API_URLS.pageUserFiles(pageId), files, { signal });
    return res.data;
  }
  catch (error) {
    if (axios.isAxiosError(error) && error.response?.status != 200) return null;
    throw error;
  }
}

