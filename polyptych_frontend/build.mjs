import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

// Bundles the browser code into plain static files under _dist/. There is no
// frontend server: the backend serves dist/ (see polyptych_backend/index.ts).

//   dist/editor/  the editor app that runs inside the iframe (Monaco)
//   dist/host/    the debug landing page (dev_host/)

// Usage: node build.mjs [--watch] [--dev] [--reuse] [--editor-only] [--editor-outdir=PATH]
// PATH is relative to this package, so npm workspace commands behave consistently.
// --reuse serves an existing build unchanged; rebuild explicitly after source edits.

// esbuild's native binary crashes (SIGBUS) when executed from the NTFS volume,
// so on macOS use the copy on the Mac drive. Its version must match the esbuild
// package exactly (pinned to 0.28.2 in package.json).
const MAC_ESBUILD = '/usr/local/bin/@esbuild/darwin-x64/bin/esbuild';
if (process.platform === 'darwin' && !process.env.ESBUILD_BINARY_PATH && fs.existsSync(MAC_ESBUILD)) {
  process.env.ESBUILD_BINARY_PATH = MAC_ESBUILD;
}
const { values } = parseArgs({ options: {
  watch: { type: 'boolean', default: false },
  dev: { type: 'boolean', default: false },
  reuse: { type: 'boolean', default: false },
  'editor-only': { type: 'boolean', default: false },
  'editor-outdir': { type: 'string' },
} });
const watch = values.watch;
if (watch && values.reuse) throw new Error('--reuse cannot be combined with --watch');
const development = watch || values.dev;
const root = import.meta.dirname;
const dist = path.join(root, '_dist');
const editorDist = values['editor-outdir']
  ? path.resolve(root, values['editor-outdir']) : path.join(dist, 'editor');

// Set Monaco to only the core editor and the needed Monarch tokenizers.
// Stub out the built-in TS/CSS/HTML/JSON language services and the
// bundled LSP client that editor.main would otherwise pull in.
const monacoCoreOnly = {
  name: 'monaco-core-only',
  setup(build) {
    // editor.main registers every shipped language unless these imports are
    // excluded. Keep the source languages supported by our workspace contracts.
    build.onResolve({ filter: /languages\/definitions\/[^/]+\/register\.js$/ }, (args) => {
      if (!args.importer.includes(`${path.sep}monaco-editor${path.sep}`)) return undefined;
      const language = args.path.match(/definitions\/([^/]+)\/register\.js$/)?.[1];
      return ['python', 'javascript'].includes(language)
        ? undefined : { path: args.path, namespace: 'monaco-stub' };
    });
    build.onResolve({ filter: /languages\/features\/|monaco-lsp-client/ }, (args) =>
      args.importer.includes(`${path.sep}monaco-editor${path.sep}`)
        ? { path: args.path, namespace: 'monaco-stub' }
        : undefined);
    build.onLoad({ filter: /.*/, namespace: 'monaco-stub' }, () => ({ contents: '', loader: 'js' }));
  },
};

// *Machine-specific esbuild I/O reroute*
// esbuild's own (Go) file I/O fails at random on the NTFS volume with "bad file
// descriptor", on reads, directory listings and writes alike. Node's fs is
// reliable there, so this plugin does that I/O instead: relative imports are
// resolved to paths directly (Monaco's imports all carry a file extension),
// sources are read with Node, and outputs (write: false) are written with Node.
// Bare imports like 'react' are still resolved by esbuild; those are few.
// In watch mode, node_modules files are read once, and unchanged outputs are
// not rewritten, which keeps rebuilds fast.
const LOADERS = { '.js': 'js', '.mjs': 'js', '.ts': 'ts', '.tsx': 'tsx', '.jsx': 'jsx', '.css': 'css', '.json': 'json', '.ttf': 'file' };
const NODE_MODULES = `${path.sep}node_modules${path.sep}`;
const nodeFs = {
  name: 'node-fs',
  setup(build) {
    const sources = new Map();  // node_modules path -> contents
    const written = new Map();  // output path -> hash
    const read = (file) => {
      if (!file.includes(NODE_MODULES)) return fs.promises.readFile(file);
      if (!sources.has(file)) sources.set(file, fs.promises.readFile(file));
      return sources.get(file);
    };
    build.onResolve({ filter: /^\.\.?\// }, (args) => {
      if (args.namespace !== 'file' || !args.resolveDir) return undefined;
      // Only Monaco's (thousands of) imports and our own sources. Other packages go
      // to esbuild, which applies package.json "browser" remaps, e.g. axios swapping
      // its Node http adapter for a stub; direct resolution here would skip those.
      if (args.importer.includes(NODE_MODULES) && !args.importer.includes(`${NODE_MODULES}monaco-editor${path.sep}`)) return undefined;
      const resolved = path.resolve(args.resolveDir, args.path);
      // Extensionless imports (our own .ts/.tsx sources) fall back to esbuild.
      return LOADERS[path.extname(resolved)] ? { path: resolved } : undefined;
    });
    build.onLoad({ filter: /.*/ }, async (args) => {
      const loader = LOADERS[path.extname(args.path)];
      if (!loader) return undefined;
      return { contents: await read(args.path), loader };
    });
    build.onEnd(async (result) => {
      for (const file of result.outputFiles ?? []) {
        if (written.get(file.path) === file.hash) continue;
        await fs.promises.mkdir(path.dirname(file.path), { recursive: true });
        await fs.promises.writeFile(file.path, file.contents);
        written.set(file.path, file.hash);
      }
    });
  },
};

// ----- build settings -----

// Copies the template index.html next to its bundle built in /dist, 
// and prints the lines that VS Code task "Polyptych: frontend watch" waits for
// to spawn debug browser
const readyBuilds = new Set();
const copyHtml = (from, to, outdir) => ({
  name: 'copy-html',
  setup(build) {
    let started;
    build.onStart(() => {
      readyBuilds.delete(to);
      started = performance.now();
      console.log(`[polyptych] build started: ${to}`);
    });
    build.onEnd((result) => {
      if (result.errors.length) return;
      fs.mkdirSync(outdir, { recursive: true });
      fs.copyFileSync(path.join(root, from), path.join(outdir, 'index.html'));
      console.log(`[polyptych] build finished: ${to} (${result.errors.length} errors)`);
      console.log(`[polyptych] ${to} build took ${((performance.now() - started) / 1000).toFixed(1)}s`);
      readyBuilds.add(to);
      if (watch && readyBuilds.size === builds.length) console.log('[polyptych] all builds ready');
    });
  },
});

const common = {
  bundle: true,
  format: 'esm',
  splitting: true,
  target: 'es2022',
  jsx: 'automatic',
  sourcemap: true,
  minify: !development,
  loader: { '.ttf': 'file' },
  define: { 'process.env.NODE_ENV': JSON.stringify(development ? 'development' : 'production') },
  logLevel: 'warning',
  write: false, // nodeFs writes the output files
};

const builds = [
  // build core
  {
    ...common,
    entryPoints: {
      main: 'core/main.tsx',
      'editor.worker': 'monaco-editor/editor/editor.worker',
    },
    outdir: editorDist,
    plugins: [monacoCoreOnly, nodeFs, copyHtml('core/index.html', 'editor', editorDist)],
  },
  // build dev_host landing page (debug only, not part of the product)
  ...(values['editor-only'] ? [] : [{
    ...common,
    entryPoints: { main: 'dev_host/main.tsx' },
    outdir: path.join(dist, 'host'),
    plugins: [nodeFs, copyHtml('dev_host/index.html', 'host', path.join(dist, 'host'))],
  }]),
];


// ----- build driver main ----- 
const pending = builds.filter(({ outdir }) => {
  const requiredFiles = ['index.html', 'main.js', ...(outdir === editorDist ? ['main.css', 'editor.worker.js'] : [])];
  if (!values.reuse || !requiredFiles.every(file => fs.existsSync(path.join(outdir, file)))) return true;
  console.log(`[polyptych] reusing build: ${outdir}`);
  return false;
});
if (!pending.length) {
  console.log('[polyptych] Source edits require an explicit frontend rebuild, then a browser refresh.');
  process.exit(0);
}

// Import only when a build is needed. Reuse mode avoids loading the bundler.
const esbuild = await import('esbuild');
// Never clear a host's public directory; remove only each generated bundle folder.
for (const { outdir } of pending) fs.rmSync(outdir, { recursive: true, force: true });
process.chdir(root);

if (watch) {
  await Promise.all(pending.map(async options => (await esbuild.context(options)).watch()));
} 
else {
  await Promise.all(pending.map((options) => esbuild.build(options)));
}
