"use client"
import { create } from 'zustand';
import {
  DEFAULT_EDITOR_SETTINGS,
  DEFAULT_EDITOR_LIMITS, LANGUAGES, SHARED_RESERVED_NAMES,
  type EditorSettings, type PageAccessData, type RunEvent, type RunResult, type WorkspaceFile, type WorkspaceSnapshot,
} from 'polyptych_contracts';

// Zustand stores one per contract DTO.
// Plain fields need no setter actions; add actions only where an update has logic.

// ----- Host page access and preset status -----
// Publication comes from the preset record, not from the current editor files.
export interface PageContextState extends PageAccessData {
  pageId: string | null;
  presetVersion: number | null;
  manifestFrozen: boolean | null; // null: unknown; false: missing or draft preset
  metadataError: string | null;
  userFilesVersion: number|null;
}

export const usePageContext = create<PageContextState>()(() => ({
  pageId: null,
  userId: null,
  canPublishPreset: false,
  presetVersion: null,
  manifestFrozen: null,
  userFilesVersion: null,
  metadataError: null,
}));

// ----- WorkspaceSnapshot -----
// The snapshot minus file text and schemaVersion. Monaco models hold the text
// (monaco/models.ts), so typing doesn't update React state; toSnapshot reads
// the text only when a request is built.
export type FileMeta = Omit<WorkspaceFile, 'text'>;
export type WorkspaceState = Omit<WorkspaceSnapshot, 'files'|'schemaVersion'> & 
  { files: FileMeta[]; activeFileId: string };

export const useWorkspace = create<WorkspaceState>()(() => ({
  language: 'python',
  environmentId: 'python-basic-v1',  // M1: one fixed profile; later from GET /environments
  entryFileId: '', // populated from the page preset before rendering the editor
  activeFileId: '',
  files: [],
}));

// Editor Models are populated first by the loader; the store retains metadata only.
export function loadWorkspace(snapshot: WorkspaceSnapshot) {
  const { language, environmentId, entryFileId, templateId } = snapshot;
  useWorkspace.setState({
    language, environmentId, entryFileId, templateId, activeFileId: entryFileId,
    files: snapshot.files.map(({ text, ...meta }) => meta),
  });
}

export function selectFile(fileId: string) {
  if (useWorkspace.getState().files.some(file => file.id === fileId)) {
    useWorkspace.setState({ activeFileId: fileId });
  }
}

function editableFile(fileId: string): FileMeta {
  const file = useWorkspace.getState().files.find(file => file.id === fileId);
  if (!file) throw new Error('This file is no longer in the workspace.');
  if (file.readOnly || useEditorSettings.getState().readOnly) throw new Error('This file is read-only.');
  return file;
}

function validatedFileName(requestedName: string, fileId?: string): string {
  const { files, language, entryFileId } = useWorkspace.getState();
  const descriptor = LANGUAGES[language];
  const name = requestedName.trim();
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name) || name.includes('..')
    || name.length > DEFAULT_EDITOR_LIMITS.maxNameLength) {
    throw new Error('Use a short filename with letters, digits, underscores, hyphens, and a file extension.');
  }
  const extension = name.slice(name.lastIndexOf('.'));
  if (extension !== descriptor.sourceExtension && !descriptor.dataExtensions.includes(extension)) {
    throw new Error(`Allowed extensions: ${[descriptor.sourceExtension, ...descriptor.dataExtensions].join(', ')}.`);
  }
  if (fileId === entryFileId && extension !== descriptor.sourceExtension) {
    throw new Error(`The run entry must keep its ${descriptor.sourceExtension} extension.`);
  }
  if (language === 'python' && extension === '.py' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name.slice(0, -3))) {
    throw new Error('Python filenames must start with a letter or underscore and contain only letters, digits, and underscores.');
  }
  const foldedName = name.toLowerCase();
  if ([...SHARED_RESERVED_NAMES, ...descriptor.reservedNames].some(reserved => reserved.toLowerCase() === foldedName)) {
    throw new Error('This filename is reserved.');
  }
  if (files.some(other => other.id !== fileId && other.name.toLowerCase() === foldedName)) {
    throw new Error('A file with this name already exists.');
  }
  return name;
}

export function addFile(requestedName: string): FileMeta {
  if (useEditorSettings.getState().readOnly) throw new Error('This workspace is read-only.');
  const { files } = useWorkspace.getState();
  if (files.length >= DEFAULT_EDITOR_LIMITS.maxFiles) throw new Error('The workspace file limit has been reached.');
  const file = { id: crypto.randomUUID(), name: validatedFileName(requestedName) };
  useWorkspace.setState({ files: [...files, file], activeFileId: file.id });
  return file;
}

export function renameFile(fileId: string, requestedName: string): FileMeta {
  const file = editableFile(fileId);
  const name = validatedFileName(requestedName, fileId);
  const { files } = useWorkspace.getState();
  const renamed = { ...file, name };
  useWorkspace.setState({ files: files.map(other => other.id === fileId ? renamed : other) });
  return renamed;
}

export function removeFile(fileId: string) {
  editableFile(fileId);
  const { files, activeFileId, entryFileId } = useWorkspace.getState();
  if (fileId === entryFileId) throw new Error('The run entry file cannot be deleted.');
  const index = files.findIndex(file => file.id === fileId);
  const remaining = files.filter(file => file.id !== fileId);
  useWorkspace.setState({
    files: remaining,
    activeFileId: activeFileId === fileId
      ? remaining[Math.min(index, remaining.length - 1)]?.id ?? entryFileId : activeFileId,
  });
}

// currently gets snapshot of all files in one place regardless of which file is active.
// gets file list from store and extracts text using the factored out callback, 
// monaco's getModel().getValue() by default.
export function toSnapshot(textOf: (fileId: string) => string): WorkspaceSnapshot {
  const { language, environmentId, entryFileId, templateId, files } = useWorkspace.getState();
  return {
    schemaVersion: 1, language, environmentId, entryFileId, templateId,
    files: files.map(f => ({ ...f, text: textOf(f.id) })),
  };
}

// ----- EditorSettings -----
export const useEditorSettings = create<EditorSettings>()(() => ({ ...DEFAULT_EDITOR_SETTINGS }));


// ----- RunRequest / RunAccepted / RunEvent -----
export interface RunState {
  stdin: string;  // RunRequest.stdin
  runId: string|null; // RunAccepted.runId of the current run
  output: string;   // stdout/stderr text from RunEvents
  result: RunResult|null;  // from the 'finished' RunEvent
}

export const useRun = create<RunState>()(() => ({
  stdin: '',
  runId: null,
  output: '> Ready',
  result: null,
}));

// Appends a status line, starting a new line if the output doesn't end with one.
export function appendStatus(line: string) {
  const { output } = useRun.getState();
  useRun.setState({ output: output + (output === '' || output.endsWith('\n') ? '' : '\n') + `> ${line}\n` });
}

// applies one streamed RunEvent to the run state & update output pane
export function applyRunEvent(e: RunEvent) {
  switch (e.type) {
    case 'queued':   appendStatus('Queued'); break;
    case 'started':  appendStatus('Running'); break;
    case 'stdout':
    case 'stderr':   useRun.setState(s => ({ output: s.output + e.text })); break;
    case 'gap':      appendStatus(`Output ${e.fromSeq}–${e.toSeq} expired`); break;
    case 'finished':
      useRun.setState({ result: e.result });
      appendStatus(`Finished: ${e.result.status}` + (e.result.exitCode !== null ? ` (exit ${e.result.exitCode})` : ''));
      break;
  }
}
