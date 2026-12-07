"use client"
import "./main.css"
import {monaco} from './monaco/monacoSetup';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorPane, MenuBar, OutputPane, FileList, type Editor } from './Widgets';
import { createFileModel, fileModel, fileLanguage } from './monaco/models';
import { useWorkspace, useEditorSettings, loadWorkspace, renameFile, removeFile } from './Store';
import { getPagePreset } from './ApiClient';
import type { WorkspaceSnapshot } from 'polyptych_contracts';

// Entry point of the editor UI inside the iframe. Contains both imported Monaco
// and all support functionality / surrounding widgets eg. output and file tabs.
// After building, this element is imported with createRoot into the template-only
// index.html as dist/editor/index.html, which the exported React element requests
// from the backend into an iframe.


// ------- top-level component -------
function App() {

  // ----- state properties -----
  // core Monaco instance kept local to App, file text lives in the Monaco models,
  // others called from store on widget basis & grouped by the DTO the ybelong.
  const [editor, setEditor] = useState<Editor|null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string|null>(null);
  // WorkspaceSnapshot
  const activeFileId = useWorkspace(s => s.activeFileId);
  const fileReadOnly = useWorkspace(s => s.files.find(file => file.id === s.activeFileId)?.readOnly ?? false);
  // EditorSettings
  const theme = useEditorSettings(s => s.theme);
  const readOnly = useEditorSettings(s => s.readOnly);
  

  // ----- init -----
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const pageId = params.get('pageId');
    if (!pageId) {
      setLoadError('No page ID was supplied to the editor.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const models: monaco.editor.ITextModel[] = [];
    async function loadPreset() {
      try {
        const snapshot: WorkspaceSnapshot = params.get('loadPreset') === 'false'
          ? {
            schemaVersion: 1, language: 'python', environmentId: 'python-basic-v1',
            entryFileId: 'main', files: [{ id: 'main', name: 'main.py', text: '' }],
          }
          : (await getPagePreset(pageId!, controller.signal)).snapshot;
        if (controller.signal.aborted) return;
        if (!snapshot.files.some(file => file.id === snapshot.entryFileId)) {
          throw new Error('The preset entry file is missing.');
        }
        for (const file of snapshot.files) {
          models.push(createFileModel(file.id, file.text, fileLanguage(file.name, snapshot.language)));
        }
        loadWorkspace(snapshot);
        setLoading(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : String(error));
        setLoading(false);
      }
    }
    void loadPreset();

    return () => {
      controller.abort();
      for (const model of models) if (!model.isDisposed()) model.dispose();
    };
  }, []);

  // settings -> editor: setTheme is global to Monaco. 'auto' reads the OS 
  // preference once per change of the setting; it doesn't follow later OS switches yet.
  useEffect(() => {
    const dark = theme === 'dark' ||
      (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    monaco.editor.setTheme(dark ? 'vs-dark' : 'vs');
  }, [theme]);

  useEffect(() => {
    editor?.updateOptions({ readOnly: readOnly || fileReadOnly });
  }, [editor, readOnly, fileReadOnly]);

  function renameWorkspaceFile(fileId: string, name: string) {
    const renamed = renameFile(fileId, name);
    const model = fileModel(fileId);
    if (model) monaco.editor.setModelLanguage(model, fileLanguage(renamed.name, useWorkspace.getState().language));
  }

  function deleteWorkspaceFile(fileId: string) {
    const model = fileModel(fileId);
    removeFile(fileId);
    if (model) {
      if (editor?.getModel() === model) editor.setModel(null);
      model.dispose();
    }
  }

  if (loadError) return <div className="app" role="alert">Could not load preset: {loadError}</div>;
  if (loading) return <div className="app" role="status">Loading preset…</div>;

  return (<div className="app">
    <FileList onRename={renameWorkspaceFile} onDelete={deleteWorkspaceFile}/>
    <div className="main-column">
      <MenuBar/>
      <EditorPane model={fileModel(activeFileId)!} onReady={setEditor} />
      <OutputPane/>
    </div>
</div>);}

createRoot(document.getElementById('root')!).render(<App/>);
