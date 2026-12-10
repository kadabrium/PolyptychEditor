"use client"
import "./main.css"
import {monaco} from './monaco/monacoSetup';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorPane, MenuBar, OutputPane, FileList, type Editor } from './Widgets';
import { createFileModel, fileModel, fileLanguage } from './monaco/EditorModels';
import { useWorkspace, useEditorSettings, usePageContext, 
  loadWorkspace, addFile, renameFile, removeFile, selectFile } from './Store';
import { getPageAccessMode, getPagePreset, getUserWsFiles } from './ApiClient';
import type { Language, PagePresetData, PageWorkspaceData, WorkspaceSnapshot } from 'polyptych_contracts';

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
  const workspaceModels = useRef(new Set<monaco.editor.ITextModel>()); // editor windows proper
  // WorkspaceSnapshot
  const activeFileId = useWorkspace(s => s.activeFileId);
  const fileReadOnly = useWorkspace(s => s.files.find(file => file.id === s.activeFileId)?.readOnly ?? false);
  // EditorSettings
  const theme = useEditorSettings(s => s.theme);
  const readOnly = useEditorSettings(s => s.readOnly);
  // access/context
  const params = new URLSearchParams(location.search);
  const pageId = params.get('pageId') as string;
  if (!pageId) {
    setLoadError('No page ID was supplied to the editor.');
    setLoading(false);
    return;
  }
  // user id is factored out to be implicitly get from getPageAccessMode & co
  // which reads session info from axiosWithCreds reqs.
  const canPublishPreset = usePageContext(s => s.canPublishPreset);
  
  // ----- methods -----
  function newWorkspaceFile(name: string) {
    const previousFileId = useWorkspace.getState().activeFileId;
    const file = addFile(name);
    try {
      const model = createFileModel(file.id, '', fileLanguage(file.name, useWorkspace.getState().language));
      workspaceModels.current.add(model);
    } catch (error) {
      removeFile(file.id);
      selectFile(previousFileId);
      throw error;
    }
  }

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
      workspaceModels.current.delete(model);
    }
  }

  // ----- init -----
  useEffect(() => {
    if (!pageId) {
      setLoadError('No page ID was supplied to the editor.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const models = workspaceModels.current;
    /* file loading choice:
    if (user) {
      if (userfile) userfile (implies preset)
      else { 
        if (preset) preset
        else emptyfile (saving disabled)
      }
    } 
    else {
      if (preset) preset
      else emptyfile
    }*/
    async function loadAvailableFiles() {
      try {
        const [presetResult, accessResult, userSetResult] = await Promise.allSettled([
          getPagePreset(pageId!, controller.signal),
          getPageAccessMode(pageId!, controller.signal),
          getUserWsFiles(pageId!, controller.signal)
        ]);
        if (controller.signal.aborted) return;
        const access = accessResult.status === 'fulfilled'? accessResult.value : undefined;
        const preset = presetResult.status === 'fulfilled'? presetResult.value : undefined;
        const userSet = userSetResult.status === 'fulfilled'? userSetResult.value : undefined;
    
        const metadataErrors = [
          ...(presetResult.status === 'rejected' ? ['Preset status could not be loaded.'] : []),
          ...(accessResult.status === 'rejected' ? ['Publishing permissions could not be loaded.'] : []),
        ];
        if (!preset?.presetVersion && !access?.canPublishPreset) window.alert("No preset published for this workspace. "
          + "You may still edit and run code, but saving will be disabled. Contact site admin if needed.");

        usePageContext.setState({
          pageId,
          userId: access?.userId ?? null,
          canPublishPreset: access?.canPublishPreset ?? false,
          presetVersion: preset?.presetVersion ?? null,
          manifestFrozen: preset === undefined ? null : preset?.manifestFrozen ?? false,
          metadataError: metadataErrors.length ? metadataErrors.join(' ') : null,
        });
        
        let availableFiles: WorkspaceSnapshot;
        let emptyFile = {
            schemaVersion: 1 as 1, language: 'python' as Language, environmentId: 'python-basic-v1',
            entryFileId: 'main', files: [{ id: 'main', name: 'main.py', text: '' }],
          };
        if (access?.userId) {
          if (userSet?.snapshot) availableFiles = userSet.snapshot;
          else {
            if (preset?.snapshot) availableFiles = preset.snapshot;
            else availableFiles = emptyFile;
          }
        }
        else {
          if (preset?.snapshot) availableFiles = preset.snapshot;
          else availableFiles = emptyFile;
        }
        // create a editor pane in memory for each file, but not state yet.
        // they are only loaded to state on activeFileId call, one at a time
        for (const file of availableFiles.files) {
          models.add(createFileModel(file.id, file.text, fileLanguage(file.name, availableFiles.language)));
        }// load files to state. 
        loadWorkspace(availableFiles);
        setLoading(false);

      } 
      catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : String(error));
        setLoading(false);
      }
    }
    loadAvailableFiles();

    return () => {
      controller.abort();
      for (const model of models) if (!model.isDisposed()) model.dispose();
      models.clear();
    };
  }, []);
  // always editable for publishers
  useEffect(() => {
    editor?.updateOptions({ readOnly: (!canPublishPreset) && (readOnly || fileReadOnly) });
  }, [editor, readOnly, fileReadOnly]);

  // settings -> editor: setTheme is global to Monaco. 'auto' reads the OS 
  // preference once per change of the setting; it doesn't follow later OS switches yet.
  useEffect(() => {
    const dark = theme === 'dark' ||
      (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    monaco.editor.setTheme(dark ? 'vs-dark' : 'vs');
  }, [theme]);


  if (loadError) return <div className="app" role="alert">Error loading workspace: {loadError}</div>;
  if (loading) return <div className="app" role="status">Loading workspace files…</div>;

  return (<div className="app">
    <FileList onRename={renameWorkspaceFile} onDelete={deleteWorkspaceFile}/>
    <div className="main-column">
      <MenuBar page={pageId} onNewFile={newWorkspaceFile}/>
      <EditorPane model={fileModel(activeFileId)!} onReady={setEditor} />
      <OutputPane/>
    </div>
</div>);}

createRoot(document.getElementById('root')!).render(<App/>);
