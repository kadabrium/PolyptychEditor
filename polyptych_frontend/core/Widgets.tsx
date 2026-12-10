"use client"
import { useRef, useEffect, useState } from 'react';
import {monaco} from './monaco/monacoSetup';
import { fileText } from './monaco/EditorModels';
import { VscCloudDownload, VscCloudUpload, 
  VscRunCompact, VscDebugStop, VscTerminalCompact, VscSaveAll, VscNewFile } from "react-icons/vsc";
import { LANGUAGES, type RunRequest } from 'polyptych_contracts';
import { useWorkspace, useEditorSettings, usePageContext, useRun, toSnapshot, 
  applyRunEvent, appendStatus, selectFile } from './Store';
import { postRunRequest, getRunOutputSSE, postRunCancel, putUserWsFiles, postNewPreset } from './ApiClient';
export type Editor = monaco.editor.IStandaloneCodeEditor;

// All UI widgets to be assembled in main

// Main Monaco import. Multi file is implemented as one "editor" switching
// between file "model + viewstate" each with their own text.
// retains undo, cursor, selection, and scroll separately for files.
export function EditorPane({ model, onReady }: { model: monaco.editor.ITextModel; onReady: (editor: Editor|null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const instance = useRef<Editor|null>(null);
  const viewStates = useRef(new Map<string, monaco.editor.ICodeEditorViewState>());

  useEffect(() => {
    const editor: Editor = monaco.editor.create(box.current!,
      { model, automaticLayout: true });
    instance.current = editor;
    onReady(editor);
    return () => {
      instance.current = null;
      viewStates.current.clear();
      onReady(null);
      editor.dispose();
    };
  }, []); 

  useEffect(() => {
    const editor = instance.current;
    if (!editor || editor.getModel() === model) return;
    const previous = editor.getModel();
    if (previous) {
      const state = editor.saveViewState();
      if (state) viewStates.current.set(previous.uri.toString(), state);
    }
    editor.setModel(model);
    const state = viewStates.current.get(model.uri.toString());
    if (state) editor.restoreViewState(state);
    else { editor.setPosition({ lineNumber: 1, column: 1 }); editor.setScrollTop(0); editor.setScrollLeft(0); }
    editor.focus();
  }, [model]);
  
  return <div ref={box} className="editor-pane" />;

}


// Common: New file // Save remote, Save local(download) 
// Conditional: Publish preset, update preset
export function MenuFileDropdown({page, onNewFile}: {page: string, onNewFile: (name: string) => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const readOnly = useEditorSettings(s => s.readOnly);
  const pageId = usePageContext(s => s.pageId);
  const canPublishPreset = usePageContext(s => s.canPublishPreset);
  const manifestFrozen = usePageContext(s => s.manifestFrozen);
  const presetVersion = usePageContext(s => s.presetVersion);
  const userFilesVersion = usePageContext(s => s.userFilesVersion);

  const metadataError = usePageContext(s => s.metadataError);
  const [error, setError] = useState<string|null>(null);
  
  // close menu when clicking blank spot
  function closeMenu() {
    if (menu.current) {
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
    }
  }

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (menu.current && event.target instanceof Node && !menu.current.contains(event.target)) {
        closeMenu();//menu.current.open = false;
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);


  function newFile() {
    const lang = LANGUAGES[useWorkspace.getState().language].sourceExtension;
    const name = window.prompt('New file name:', `untitled${lang}`);
    if (name === null) { closeMenu(); return; }
    try {
      onNewFile(name);
      setError(null);
      closeMenu();
    } 
    catch (e) {
      setError(e instanceof Error? e.message : String(e));
    }
  }
  // ----- file persistence -----

  // guest can run and download to local, but not upload.
  function downloadWorkspace() {
    try {
      const snapshot = toSnapshot(fileText);
      const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(pageId || 'workspace').replace(/[^A-Za-z0-9_.-]/g, '_')}.polyptych.json`;
      document.body.append(link);

      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setError(null);
      closeMenu();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }
  // upload to server and db
  async function uploadWorkspace() {
    try {
      const snapshot = toSnapshot(fileText);
      const res = await putUserWsFiles(page, {
        // locked files reloaded from preset
        files: snapshot.files.filter(file => !file.readOnly), 
        expectedSaveVersion: userFilesVersion});
      if (!res) throw new Error("Unexpected server error");
      if (Number(res!.status) !== 200) setError(`HTTP Error saving files: ${Number(res!.status)}`);
      usePageContext.setState({userFilesVersion: res?.data.currentVersion});
      setError(null);
      closeMenu();
    } 
    catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }
  async function uploadPreset() {
    if (!manifestFrozen) {
      if (!window.confirm("Publish current workspace contents as preset? "
        + "Number and titles of locked files cannot be changed after this action.")) 
        return;
    }
    try {
      const snapshot = toSnapshot(fileText);
      const res = await postNewPreset(page, {snapshot, expectedPresetVersion: presetVersion});
      if (!res) throw new Error("Unexpected server error");
      if (Number(res!.status) !== 200) setError(`HTTP Error saving preset: ${Number(res!.status)}`);
      usePageContext.setState({
        presetVersion: res?.data.currentVersion, 
        manifestFrozen: true
      });
      setError(null);
      closeMenu();
    } 
    catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }

  return <details ref={menu} className="file-menu" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); closeMenu(); }
  }}>
    <summary><VscSaveAll/>File</summary>
    <div className="file-menu-popup" role="group" aria-label="File actions">
      <button type="button" onClick={newFile} disabled={readOnly}>
        <VscNewFile/><span>New file</span></button>
      <hr />
      <button type="button" onClick={uploadWorkspace} title="Save workspace files to server...">
        <VscCloudUpload/><span>Save remote</span></button>
      <button type="button" onClick={downloadWorkspace} title="Download workspace files as JSON...">
        <VscCloudDownload/><span>Save local</span>
      </button>
      {canPublishPreset && /*manifestFrozen !== null&&*/  <>
        <hr />
        <button type="button" onClick={uploadPreset} title={manifestFrozen ? 'Update preset' : 'Publish preset'}>
          {manifestFrozen ? 'Update preset' : 'Publish preset'}
        </button>
      </>}
      {metadataError && <p className="file-menu-error" role="status">{metadataError}</p>}
      {error && <p className="file-menu-error" role="alert">{error}</p>}
    </div>
</details>;}


export function MenuBar({page, onNewFile }: { page: string, onNewFile: (name: string) => void }) {
  // for disabling run button from 202 id received to 'finished' event
  const running = useRun(s => s.runId !== null && s.result === null);

  //const stdin = useRun(s => s.stdin);

  // ----- menu bar methods -----

  async function run() {
    const request: RunRequest = {
      requestId: crypto.randomUUID(),
      snapshot: toSnapshot(fileText),
      stdin: useRun.getState().stdin,
    };
    try {
      const { runId } = await postRunRequest(request);
      useRun.setState({ runId, result: null });
      await getRunOutputSSE(runId, applyRunEvent);
    } 
    catch (err) {
      appendStatus(`Run failed: ${err instanceof Error ? err.message : String(err)}`);
      useRun.setState({ runId: null });  
    }
  }

  async function stop() {
    try {
      const id = useRun.getState()?.runId; if (!id) return;
      const status = await postRunCancel(id);
      if (Number(status) == 200) useRun.setState({ output: useRun.getState().output + "\n"});
      else throw new Error("Server returned error on cancel");
    } 
    catch (err) {
      appendStatus(`Error cancelling run: ${err instanceof Error ? err.message : String(err)}`);
      useRun.setState({ runId: null });  
    }
  }

  function clearTerminal() {
    useRun.setState({ output: "> Ready"});
  }

  const stdinDialog = useRef<HTMLDialogElement>(null);
  const stdinTextArea = useRef<HTMLTextAreaElement>(null);
  function editStdin() {
    stdinTextArea.current!.value = useRun.getState().stdin; 
    stdinDialog.current?.showModal();
  }

return (<div className="menu-bar">

  <MenuFileDropdown page={page} onNewFile={onNewFile} />
  <button onClick={run} disabled={running}><VscRunCompact/><span>Run</span></button>
  <button onClick={stop}><VscDebugStop/><span>Stop</span></button>
  <button onClick={editStdin}><VscTerminalCompact/><span>Input (stdin)...</span></button>
  <button onClick={clearTerminal}>Clear Output </button>
  
  {/* Input dialog */}
  <dialog ref={stdinDialog} className="popup-stdin">
  <form method="dialog">
    <label>
      Program input (each input() call maps to a line)
      <textarea ref={stdinTextArea} autoFocus />
    </label>
    <div className="popup-stdin-buttons">
      <button>Cancel</button>
      <button onClick={() => useRun.setState({ stdin: stdinTextArea.current!.value })}>
        Ok</button>
    </div>
  </form>
</dialog>

</div>);}


export function FileList({ onRename, onDelete }: {
  onRename: (fileId: string, name: string) => void;
  onDelete: (fileId: string) => void;
}) {
  const canPublishPreset = usePageContext(s => s.canPublishPreset);
  const manifestFrozen = usePageContext(s => s.manifestFrozen);
  const files = useWorkspace(s => s.files);
  const activeFileId = useWorkspace(s => s.activeFileId);
  const entryFileId = useWorkspace(s => s.entryFileId);
  const readOnly = useEditorSettings(s => s.readOnly);
  const [error, setError] = useState<string|null>(null);

  function toggleLockForPreset(fileId: string) {
    useWorkspace.setState({files: files.map(
      (f) => {
        if (f.id == fileId) return {...f, readOnly: f.readOnly? false : true};
        else return f;
      }
    )});
  }

  function rename(fileId: string, name: string) {
    // currently out-of-page dialog 
    const replacement = window.prompt('Rename file:', name);
    if (replacement === null) return;
    try { onRename(fileId, replacement); setError(null); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
  }

  function remove(fileId: string, name: string) {
    if (!window.confirm(`Delete "${name}" and its contents from this workspace? This cannot be undone.`)) return;
    try { onDelete(fileId); setError(null); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
  }

  return (<nav className="file-list" aria-label="Workspace files">
    {/* each file name wrapped in button, with focus toggle and readonly marker */}
    <ul>{files.map(file => 
      <li key={file.id} className={file.id === activeFileId ? 'active' : undefined}>
        <button type="button" className="file-select" aria-current={file.id === activeFileId ? 'true' : undefined}
          title={file.name} onClick={() => { 
            selectFile(file.id); 
            setError(null); }}>
          <span className="file-name">{file.name}</span>
          {file.readOnly && <span aria-label="Read-only">🔒</span>}
        </button>
        {/* overlaying rename and delete buttons for focused file */}
        {file.id === activeFileId && !file.readOnly && !readOnly && 
        <div className="file-actions">
          <button type="button" aria-label={`Rename ${file.name}`} onClick={() => rename(file.id, file.name)}>Rename</button>
          <button type="button" aria-label={`Delete ${file.name}`} disabled={file.id === entryFileId}
            title={file.id === entryFileId ? 'The run entry file cannot be deleted.' : `Delete ${file.name}`}
            onClick={() => remove(file.id, file.name)}>Delete</button>
        </div>}
        {file.id === activeFileId && canPublishPreset &&!manifestFrozen && 
        <div className="file-preset-toggle-lock">
          <button type="button" aria-label={`${file.readOnly?"Unlock":"Lock"} `} 
            onClick={() => {toggleLockForPreset(file.id)}}>{file.readOnly?"Unlock":"Lock"}</button>
        </div>}
      </li>
    )}</ul>

    {error && <p className="file-error" role="alert">{error}</p>}

</nav>);}



export function OutputPane() {
  const output = useRun(run => run.output);

  return (<pre className="main-output">
    {output}
</pre>);}

