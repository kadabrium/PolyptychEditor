import type { FileContent, WorkspaceSnapshot } from './WsContentData';

// One current preset per host page. User identity is always a single host ID.
export interface PagePresetData {
  pageId: string;
  snapshot: WorkspaceSnapshot;
  presetVersion: number|null;
  manifestFrozen: boolean;
  authorIds: string[];
}

// Complete personal editable files. Locked files always come from the preset.
export type UserFileData = FileContent;

export interface UserFilesData {
  pageId: string;
  userId: string;
  files: FileContent[];
  saveVersion: number;
}

// A composed workspace, ready to load into the editor. null means no personal save.
export interface PageWorkspaceData {
  pageId: string;
  snapshot: WorkspaceSnapshot;
  presetVersion: number;
  saveVersion: number|null;
}


export interface SavePagePresetRequest {
  snapshot: WorkspaceSnapshot;
  expectedPresetVersion: number | null; // null creates the first preset
}


export interface SaveUserFilesRequest {
  files: FileContent[]; // complete editable set; omitted files stay deleted
  expectedSaveVersion: number|null; // null creates the caller's first save
}
