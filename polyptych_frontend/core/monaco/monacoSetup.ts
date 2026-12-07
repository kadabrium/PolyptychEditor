// Loads Monaco once for the iframe app. build.mjs strips Monaco's built-in
// language services, so this is the core editor plus Monarch tokenizers.
import 'monaco-editor/editor/editor.main';
import * as monaco from 'monaco-editor/editor/editor.api';

self.MonacoEnvironment = {
  // build.mjs emits the worker as editor.worker.js next to main.js.
  getWorker: () => new Worker(new URL('./editor.worker.js', import.meta.url), { type: 'module' }),
};

export { monaco };
