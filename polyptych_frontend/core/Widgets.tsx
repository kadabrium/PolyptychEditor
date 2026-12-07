"use client"
import { useRef, useEffect, useState } from 'react';
import {monaco} from './monaco/monacoSetup';
import { fileText } from './monaco/models';
import { type RunRequest } from 'polyptych_contracts';
import { useWorkspace, useEditorSettings, useRun, toSnapshot, applyRunEvent, appendStatus, selectFile } from './Store';
import { postRunRequest, getRunOutputSSE, postRunCancel } from './ApiClient';
export type Editor = monaco.editor.IStandaloneCodeEditor;

// All UI widgets to be assembled in main

// One editor switches between long-lived file models. Models own text/undo;
// this view retains cursor, selection, and scroll separately for each model.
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


export function MenuBar() {
  //const [runId, setRunId] = use
  // for disabling run button from 202 id received to 'finished' event
  const running = useRun(s => s.runId !== null && s.result === null);

  const stdin = useRun(s => s.stdin);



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

  <button onClick={run} disabled={running}>Run</button>
  <button onClick={stop}>Stop</button>
  <button onClick={editStdin}>Input (stdin)...</button>
  <button onClick={clearTerminal}>Clear Output </button>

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
  const files = useWorkspace(s => s.files);
  const activeFileId = useWorkspace(s => s.activeFileId);
  const entryFileId = useWorkspace(s => s.entryFileId);
  const readOnly = useEditorSettings(s => s.readOnly);
  const [error, setError] = useState<string|null>(null);

  function rename(fileId: string, name: string) {
    const replacement = window.prompt('Rename file (imports are not updated automatically):', name);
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
    <ul>
      {files.map(file => <li key={file.id} className={file.id === activeFileId ? 'active' : undefined}>
        <button type="button" className="file-select" aria-current={file.id === activeFileId ? 'true' : undefined}
          title={file.name} onClick={() => { selectFile(file.id); setError(null); }}>
          <span className="file-name">{file.name}</span>
          {file.readOnly && <span aria-label="Read-only">🔒</span>}
        </button>
        {file.id === activeFileId && !file.readOnly && !readOnly && <div className="file-actions">
          <button type="button" aria-label={`Rename ${file.name}`} onClick={() => rename(file.id, file.name)}>Rename</button>
          <button type="button" aria-label={`Delete ${file.name}`} disabled={file.id === entryFileId}
            title={file.id === entryFileId ? 'The run entry file cannot be deleted.' : `Delete ${file.name}`}
            onClick={() => remove(file.id, file.name)}>Delete</button>
        </div>}
      </li>)}
    </ul>
    {error && <p className="file-error" role="alert">{error}</p>}

</nav>);}



export function OutputPane() {
  const output = useRun(run => run.output);

  return (<pre className="main-output">
    {output}
</pre>);}

