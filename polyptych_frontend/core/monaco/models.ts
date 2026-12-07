// One Monaco model per workspace file, keyed by file id. A model holds the
// file's text and its own undo history; showing another file is editor.setModel().
// (The URI scheme is internal for now; language servers will want file:// names later.)
import { monaco } from './monacoSetup';
import { LANGUAGES, type Language } from 'polyptych_contracts';

export function fileLanguage(name: string, language: Language): string {
  return name.endsWith(LANGUAGES[language].sourceExtension)
    ? LANGUAGES[language].monacoLanguage : name.endsWith('.json') ? 'json' : 'plaintext';
}

const uriFor = (fileId: string) => monaco.Uri.from({ scheme: 'polyptych', path: `/${fileId}` });

export function createFileModel(fileId: string, text: string, monacoLanguage: string) {
  return monaco.editor.createModel(text, monacoLanguage, uriFor(fileId));
}

export function fileModel(fileId: string) {
  return monaco.editor.getModel(uriFor(fileId));
}

export function fileText(fileId: string): string {
  return fileModel(fileId)?.getValue() ?? '';
}
