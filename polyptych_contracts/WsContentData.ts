import { Language } from "./LanguageData";

export interface FileContent {
  id: string;  // stable through rename
  name: string;  
  text: string;  // LF-normalized UTF-8
}

export interface WorkspaceFile extends FileContent {
  readOnly?: boolean;  // set during preset publishing
}


export interface WorkspaceSnapshot {
  language: Language;
  environmentId: string;  //  reserved for libs etc
  entryFileId: string;
  files: WorkspaceFile[];  // complete editable and readonly files
  schemaVersion: 1;
  templateId?: string;
}
