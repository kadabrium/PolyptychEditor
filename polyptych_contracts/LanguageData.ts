// Language descriptors (design §2 "Language rules", §7 "File rules", §9 step 5).
// Pure data, so the editor, the server's validation and the runner all agree.

export type Language = 'python' | 'javascript';

export interface LanguageDescriptor {
  id: Language;
  displayName: string;
  monacoLanguage: string;            // Monarch tokenizer id in the editor
  sourceExtension: string;           // the only extension an entry file may have
  dataExtensions: readonly string[]; // other files allowed in the workspace
  defaultEntry: string;
  reservedNames: readonly string[];  // rejected as filenames (besides the shared ones)
  // The runner executes [<environment runtime path>, ...runFlags, <entry>].
  runFlags: readonly string[];
}

const DATA_EXTENSIONS = ['.txt', '.json', '.csv'] as const;

// Reserved in every language: analyzer/package config and lockfiles.
export const SHARED_RESERVED_NAMES = [
  'package.json', 'package-lock.json', 'jsconfig.json', 'tsconfig.json',
  'pyrightconfig.json', 'requirements.lock',
] as const;

export const LANGUAGES: Readonly<Record<Language, LanguageDescriptor>> = {
  python: {
    id: 'python',
    displayName: 'Python',
    monacoLanguage: 'python',
    sourceExtension: '.py',
    dataExtensions: DATA_EXTENSIONS,
    defaultEntry: 'main.py',
    reservedNames: ['__init__.py', 'sitecustomize.py', 'usercustomize.py'],
    runFlags: ['-u', '-B'], // unbuffered, no .pyc; not -I (keeps the script dir on sys.path)
  },
  // Milestone 3; listed now so Language stays exhaustive.
  javascript: {
    id: 'javascript',
    displayName: 'JavaScript (Node ESM)',
    monacoLanguage: 'javascript',
    sourceExtension: '.js',
    dataExtensions: DATA_EXTENSIONS,
    defaultEntry: 'main.js',
    reservedNames: [],
    runFlags: [],
  },
};
