import { Language } from "./LanguageData";

export interface FileContent {
  id: string;          // stable through rename
  name: string;        // flat basename, case-sensitive
  text: string;        // LF-normalized UTF-8
}

export interface WorkspaceFile extends FileContent {
  readOnly?: boolean;  // set from a template; enforced by the server
}


export interface WorkspaceSnapshot {
  language: Language;
  environmentId: string;   // immutable published profile ID
  entryFileId: string;
  files: WorkspaceFile[];  // complete editable and read-only file set for this snapshot
  schemaVersion: 1;
  templateId?: string;
}
