import type { WorkspaceSnapshot } from './WsContentData';

// One current preset per host page. User identity is always a single host ID.
export interface PagePresetData {
  pageId: string;
  snapshot: WorkspaceSnapshot;
  presetVersion: number;
  manifestFrozen: boolean;
  authorIds: string[];
}

// Personal saves contain text only; names and locks belong to the preset.
export interface UserFileData {
  id: string;
  text: string;
}

export interface UserFilesData {
  pageId: string;
  userId: string;
  files: UserFileData[];
  saveVersion: number;
}

export interface SavePagePresetRequest {
  snapshot: WorkspaceSnapshot;
  expectedPresetVersion: number | null; // null creates the first preset
}

export interface SaveUserFilesRequest {
  files: UserFileData[]; // all writable files, including unchanged starter text
  expectedSaveVersion: number | null; // null creates the caller's first save
}
