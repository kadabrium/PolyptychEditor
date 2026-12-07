import fs from 'node:fs';
import path from 'node:path';

// Bundles the browser code into plain static files under dist/. There is no
// frontend server: the backend serves dist/ (see polyptych_backend/index.ts).

//   dist/editor/  the editor app that runs inside the iframe (Monaco)
//   dist/host/    the debug landing page (dev_host/)

// Usage: node build.mjs [--watch]

// esbuild's native binary crashes (SIGBUS) when executed from the NTFS volume,
// so on macOS use the copy on the Mac drive. Its version must match the esbuild
// package exactly (pinned to 0.28.2 in package.json).
const MAC_ESBUILD = '/usr/local/bin/@esbuild/darwin-x64/bin/esbuild';
if (process.platform === 'darwin' && !process.env.ESBUILD_BINARY_PATH && fs.existsSync(MAC_ESBUILD)) {
  process.env.ESBUILD_BINARY_PATH = MAC_ESBUILD;
}
// Imported only after the variable is set: esbuild reads it when it loads.
const esbuild = await import('esbuild');

const watch = process.argv.includes('--watch');
const root = import.meta.dirname;
const dist = path.join(root, '_dist');

// Design §8: Set Monaco to only the core editor and the Monarch tokenizers. 
// Stub out the built-in TS/CSS/HTML/JSON language services and the
// bundled LSP client that editor.main would otherwise pull in.
const monacoCoreOnly = {
  name: 'monaco-core-only',
  setup(build) {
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
const copyHtml = (from, to) => ({
  name: 'copy-html',
  setup(build) {
    build.onStart(() => console.log(`[polyptych] build started: ${to}`));
    build.onEnd((result) => {
      fs.mkdirSync(path.join(dist, to), { recursive: true });
      fs.copyFileSync(path.join(root, from), path.join(dist, to, 'index.html'));
      console.log(`[polyptych] build finished: ${to} (${result.errors.length} errors)`);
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
  minify: !watch,
  loader: { '.ttf': 'file' },
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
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
    outdir: path.join(dist, 'editor'),
    plugins: [monacoCoreOnly, nodeFs, copyHtml('core/index.html', 'editor')],
  },
  // build dev_host landing page (debug only, not part of the product)
  {
    ...common,
    entryPoints: { main: 'dev_host/main.tsx' },
    outdir: path.join(dist, 'host'),
    plugins: [nodeFs, copyHtml('dev_host/index.html', 'host')],
  },
];


// ----- build driver main ----- 
fs.rmSync(dist, { recursive: true, force: true });
process.chdir(root);

if (watch) {
  for (const options of builds) await (await esbuild.context(options)).watch();
} 
else {
  await Promise.all(builds.map((options) => esbuild.build(options)));
}
